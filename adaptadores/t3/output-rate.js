// Opt-in only. The agent API currently identifies a run but omits its output
// count. The local projection keeps the LAST step, not a cumulative counter.
// Never read the event log, messages, tools, provider sessions or account data.
import { lstatSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const WINDOW = 20_000;
const MAX_ACTIVE = 40;
const SAMPLE_MS = 1_000;

// Fail closed on a different schema. In particular, never scan the database
// after a migration drops the thread index. Keys come from the local MCP list.
const STEP = `
  SELECT json_extract(t.payload_json, '$.tokenUsage.outputTokens') AS tokens,
         json_extract(t.payload_json, '$.tokenUsage.updatedAt') AS updated
  FROM orchestration_v2_projection_provider_turns AS t
       INDEXED BY orchestration_v2_projection_provider_turns_thread_idx
  JOIN orchestration_v2_projection_run_attempts AS a
    ON a.attempt_id = t.run_attempt_id AND a.thread_id = t.thread_id
  WHERE t.thread_id = ? AND a.run_id = ? AND a.provider_instance_id = ?
    AND t.status = 'running' AND a.status = 'running'
    AND a.provider IN ('codex', 'opencode')
    AND json_type(t.payload_json, '$.tokenUsage.outputTokens') = 'integer'
  ORDER BY t.rowid DESC LIMIT 1`;

export function readOutputSteps(active, path = join(homedir(), ".t3", "userdata", "statev2.sqlite")) {
  if (!active.length || !lstatSync(path).isFile()) return [];
  // Keep older Node installations working without the optional SQLite module.
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(path, { readOnly: true, timeout: 0 });
  try {
    db.exec("PRAGMA query_only = ON; PRAGMA trusted_schema = OFF");
    const stmt = db.prepare(STEP);
    return active.map(({ threadId, latestRunId, providerInstanceId }) =>
      stmt.get(threadId, latestRunId, providerInstanceId));
  } finally {
    db.close();
  }
}

// A baseline plus distinct completed steps. Include tool time and gaps in
// the denominator. Steps missed between reads can only lower this estimate.
function observed(steps, now) {
  if (steps.length < 2 || now - steps[0].at < 2_000) return null;
  const total = steps.slice(1).reduce((sum, s) => sum + s.tokens, 0);
  return Math.round(total * 10000 / (now - steps[0].at)) / 10;
}

export function createOutputSampler({ read = readOutputSteps, clock = Date.now } = {}) {
  let active = [], timer, watching = false, refreshed = 0;
  let history = new Map();
  function stop() {
    clearInterval(timer);
    timer = null;
    history.clear();
  }
  function sample() {
    if (!active.length || clock() - refreshed > WINDOW || clock() < refreshed) return stop();
    try {
      const rows = read(active);
      const now = clock();
      for (const [i, task] of active.entries()) {
        const row = rows[i];
        const at = Date.parse(row?.updated);
        const tokens = row?.tokens;
        const steps = task.steps;
        const last = steps.at(-1)?.at;
        if (!Number.isSafeInteger(tokens) || tokens < 0 || !Number.isFinite(at)
          || at > now || now - at > WINDOW || at < last) {
          steps.length = 0;
          continue;
        }
        if (at !== last) steps.push({ at, tokens });
        while (steps.length && steps[0].at < now - WINDOW) steps.shift();
      }
    } catch {
      // No database, a locked writer or unsupported driver must not affect
      // normal status, quotas, requests or any linked environment.
      for (const task of active) task.steps.length = 0;
    }
  }
  function schedule() {
    if (!watching || !active.length || timer) return;
    timer = setInterval(sample, SAMPLE_MS);
    timer.unref();
  }
  return {
    onViewing(present) {
      watching = present;
      if (watching) schedule();
      else { stop(); active = []; }
    },
    collect(threads) {
      const next = new Map();
      for (const { threadId, latestRunId, providerInstanceId, status, settled, snoozed, blockedOnThreadWait } of threads) {
        if (status !== "running" || settled || snoozed || blockedOnThreadWait === true || !threadId || !latestRunId || !providerInstanceId) continue;
        const old = history.get(threadId);
        const steps = old?.latestRunId === latestRunId && old.providerInstanceId === providerInstanceId ? old.steps : [];
        next.set(threadId, { threadId, latestRunId, providerInstanceId, steps });
        if (next.size >= MAX_ACTIVE) break;
      }
      history = next;
      active = [...history.values()];
      refreshed = clock();
      sample();
      schedule();
      const rates = new Map();
      for (const task of active) {
        const rate = observed(task.steps, clock());
        if (rate !== null) rates.set(task.threadId, rate);
      }
      return rates;
    },
  };
}
