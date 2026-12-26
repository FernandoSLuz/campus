// Opt-in local index for the combined project view. No T3 process, network,
// credentials, messages or executable destinations are needed for this read.
import { isAbsolute, join } from "node:path";
import { columns, query } from "./databases.js";
import { info, MAX_ROWS } from "./files.js";
import { projectSessions, sessionKey } from "./normalize.js";

const harnesses = new Map(Object.entries({
  claudeAgent: "Claude Code", codex: "Codex", pi: "Pi", antigravity: "Antigravity",
  cursor: "Cursor", kiro: "Kiro", fx: "fx", dsh: "DeepSeek Harness",
  "deepseek-harness": "DeepSeek Harness", opencode: "OpenCode", grok: "Grok",
  muse: "Muse", gemini: "Gemini", copilot: "GitHub Copilot",
}));
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const sensitive = /^(?:sk-|gh[pousr]_|github_pat_|bearer )/i;
const safeProject = value => typeof value === "string" && !sensitive.test(value) &&
  /^[\p{L}\p{N}_][\p{L}\p{M}\p{N} .+#()_-]{0,63}$/u.test(value) ? value : "Workspace";
const safeModel = value => typeof value === "string" && !sensitive.test(value) &&
  /^[\w.-]+(?:\/[\w.-]+)?(?::[\w.-]+)?$/u.test(value) && value.length <= 96 ? value : null;

// T3's provider session ID can describe a runtime, not a native conversation.
// A Pi path is only hashed for comparison with an independently read local file.
// Never open it, resolve it, or take a UUID out of its filename.
function nativeKey({ driver, refDriver, strength, nativeId }) {
  if (strength !== "strong" || driver !== refDriver || typeof nativeId !== "string") return;
  if (driver === "pi" && isAbsolute(nativeId) && nativeId.endsWith(".jsonl")) {
    return sessionKey("pi-file", nativeId);
  }
  if (!uuid.test(nativeId)) return;
  if (driver === "antigravity") return sessionKey("antigravity", "CLI/" + nativeId);
  if (driver === "claudeAgent") return sessionKey("claude", nativeId);
  if (driver === "codex" || driver === "pi") return sessionKey(driver, nativeId);
}

const threads = "orchestration_v2_projection_threads";
const providers = "orchestration_v2_projection_provider_threads";
const runs = "orchestration_v2_projection_runs";
const sessions = "orchestration_v2_projection_provider_sessions";

// Only project the fields we need, never an entire JSON payload. A malformed
// native reference loses the link and leaves the enclosing session visible.
function readIndex(db) {
  columns(db, "projection_projects", ["project_id", "title", "deleted_at", "archived_at"]);
  columns(db, threads, ["thread_id", "project_id", "deleted_at", "archived_at", "active_provider_thread_id",
    "default_provider", "provider_instance_id", "updated_at", "payload_json"]);
  columns(db, providers, ["thread_id", "provider_thread_id", "provider_session_id", "provider_instance_id",
    "driver", "updated_at", "payload_json", "status", "last_run_ordinal"]);
  columns(db, sessions, ["provider_session_id", "thread_id", "driver", "provider_instance_id", "model"]);
  columns(db, runs, ["thread_id", "provider_thread_id", "provider_instance_id", "ordinal", "payload_json"]);
  const projects = db.prepare(`
    SELECT project_id, title, archived_at FROM projection_projects
    WHERE deleted_at IS NULL ORDER BY archived_at IS NOT NULL, project_id LIMIT ?
  `).all(MAX_ROWS + 1);
  const records = db.prepare(`
    SELECT t.thread_id, t.project_id, t.archived_at, t.default_provider,
     p.driver, p.status, p.provider_thread_id, COALESCE(p.updated_at,t.updated_at) AS updated,
     p.provider_thread_id = t.active_provider_thread_id AS current, s.model,
     CASE WHEN json_valid(p.payload_json) THEN json_extract(p.payload_json,'$.nativeThreadRef.driver') END AS refDriver,
     CASE WHEN json_valid(p.payload_json) THEN json_extract(p.payload_json,'$.nativeThreadRef.strength') END AS strength,
     CASE WHEN json_valid(p.payload_json) THEN json_extract(p.payload_json,'$.nativeThreadRef.nativeId') END AS nativeId,
     CASE WHEN json_valid(r.payload_json) THEN json_extract(r.payload_json,'$.modelSelection.model') END AS runModel,
     CASE WHEN (p.provider_thread_id IS NULL OR (p.provider_thread_id = t.active_provider_thread_id AND p.provider_instance_id = t.provider_instance_id))
     AND json_valid(t.payload_json) THEN json_extract(t.payload_json,'$.modelSelection.model') END AS selectedModel
    FROM ${threads} t
     LEFT JOIN ${providers} p ON p.thread_id=t.thread_id
     LEFT JOIN ${sessions} s ON s.provider_session_id=p.provider_session_id AND s.thread_id=t.thread_id
     AND s.driver=p.driver AND s.provider_instance_id=p.provider_instance_id
     LEFT JOIN ${runs} r ON r.provider_thread_id=p.provider_thread_id AND r.thread_id=t.thread_id
     AND r.ordinal=p.last_run_ordinal AND r.provider_instance_id=p.provider_instance_id
    WHERE t.deleted_at IS NULL
    ORDER BY t.archived_at IS NOT NULL, current DESC, updated DESC, t.thread_id, p.provider_thread_id LIMIT ?
  `).all(MAX_ROWS + 1);
  return { projects, records };
}

export function readT3Index({ home, now = Date.now() }) {
  const root = join(home, ".t3");
  const dir = join(root, "userdata");
  if (!info(root)?.isDirectory() || !info(dir)?.isDirectory()) throw new Error("missing");
  const { projects, records } = query(join(dir, "statev2.sqlite"), readIndex);
  const limited = projects.length > MAX_ROWS || records.length > MAX_ROWS;
  const byProject = new Map(), names = new Map();
  function addProject(key, nome, archived) {
    const project = { id: sessionKey("p", "local-t3/" + key), nome, ambiente: "local-t3", arquivado: archived };
    byProject.set(key, project);
    names.set(nome, (names.get(nome) ?? 0) + 1);
  }
  for (const p of projects.slice(0, MAX_ROWS)) {
    if (typeof p.project_id === "string" && p.project_id.trim()) {
      addProject(p.project_id.trim(), safeProject(p.title), p.archived_at != null);
    }
  }
  let skipped = 0;
  const rows = [], links = new Map();
  for (const record of records.slice(0, MAX_ROWS)) {
    const scratch = record.project_id == null;
    const projectId = scratch ? "scratch/t3" : record.project_id;
    if (scratch && !byProject.has(projectId)) addProject(projectId, "Without a project", false);
    const project = byProject.get(projectId);
    if (!project || !record.thread_id) { skipped++; continue; }

    const linked = nativeKey(record);
    const harness = harnesses.get(record.provider_thread_id ? record.driver : record.default_provider);
    // Prefer the current, non-archived record if a session was rebound.
    const id = linked ? "native/" + linked : record.provider_thread_id ?
      "provider/" + record.provider_thread_id : "thread/" + record.thread_id;
    const key = sessionKey("t3", id);
    if (links.has(key)) continue;
    links.set(key, { harness, nativeKey:linked, archived:project.arquivado || record.archived_at != null });
    rows.push({ id, projectId, project: project.nome, provider: harness,
      updated: record.updated, state: record.status,
      model: safeModel(record.model) ?? safeModel(record.runModel) ?? safeModel(record.selectedModel),
      archived: project.arquivado || record.archived_at != null || (!!record.provider_thread_id && !record.current) });
  }
  const result = projectSessions("t3", { rows, limited, skipped }, { home, now });
  // projectSessions normally discovers projects from sessions. The T3 registry
  // also contains empty projects that should remain selectable in the directory.
  result.data.projetos = [...byProject.values()];
  for (const p of result.data.projetos) if (names.get(p.nome) > 1) p.nome += " · " + p.id.slice(-4);
  for (const p of result.data.provedores) p.origem = p.nome;
  for (const thread of result.data.threads) {
    const {harness,nativeKey,archived}=links.get(thread.id);
    if (nativeKey) thread.nativeKey=nativeKey;
    if (harness) thread.harness=harness;
    // Prior harnesses can be off the map while the T3 thread is still open.
    if (thread.history) thread.history.archived=archived;
  }
  return result;
}
