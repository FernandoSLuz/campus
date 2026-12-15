import { basename, join } from "node:path";
import { entries, folders, info, json, prefix, readFiles, records, sessionHeader } from "./files.js";

const events = (dir, scope) => entries(dir, false, (name) => name.endsWith(".jsonl"), scope)
  .map((name) => ({ path: join(dir, name), id: basename(name, ".jsonl") }));

function* candidates(tool, dir, scope) {
  // Current Paseo writes one directory per project. Its storage layer also
  // accepts existing root records during a migration.
  if (tool === "paseo") {
    for (const root of [dir, ...folders(dir, scope)]) {
      for (const name of entries(root, false, (name) => name.endsWith(".json"), scope)) {
        yield { path: join(root, name) };
      }
    }
    return;
  }
  if (tool === "codex") {
    for (const year of folders(join(dir, "sessions"), scope)) {
      for (const month of folders(year, scope)) for (const day of folders(month, scope)) yield* events(day, scope);
    }
    for (const file of events(join(dir, "archived_sessions"), scope)) yield { ...file, archived: true };
    return;
  }
  for (const project of folders(dir, scope)) {
    if (tool === "dsh") {
      for (const folder of folders(project, scope)) {
        // Pick the newest generation before checking support. A future
        // format must never silently re-enable an obsolete session.
        const generations = entries(folder, false, (name) => /^session(?:\.v[1-9]\d*)?\.jsonl(?:\.zstd)?$/.test(name), scope);
        const latest = generations.sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1);
        if (latest) yield { path: join(folder, latest) };
      }
    } else if (tool === "copilot") {
      const meta = join(project, "workspace.yaml");
      const file = join(project, "events.jsonl");
      const workspace = info(meta);
      const path = info(file)?.isFile() ? file : meta;
      yield { path, meta: workspace?.isFile() ? meta : null, revision: workspace?.mtimeMs, id: basename(project) };
    } else if (tool === "cursor") {
      const root = join(project, "agent-transcripts");
      // Cursor used both <id>.jsonl and <id>/<id>.jsonl. Do not descend
      // into <id>/subagents or treat a sidechain as a separate room.
      if (!info(root)?.isDirectory()) continue;
      const key = basename(project);
      for (const file of events(root, scope)) yield { ...file, key };
      for (const folder of folders(root, scope)) {
        const id = basename(folder);
        yield { path: join(folder, id + ".jsonl"), id, key };
      }
    } else {
      for (const file of events(project, scope)) yield { ...file, key: basename(project) };
    }
  }
}

function workspace(file) {
  // Read just the flat scalars Copilot emits. No YAML tags, aliases or loads.
  const data = {};
  for (const line of prefix(file).split(/\r?\n/)) {
    const match = /^(cwd|id|created_at|updated_at):\s+([^#]+)$/.exec(line);
    if (!match) continue;
    const value = match[2].trim();
    if (!/^[!&*|>]/.test(value)) data[match[1]] = value.startsWith('"') ? json(value) : value.replace(/^'|'$/g, "");
  }
  return data;
}

function copilot(file, rows) {
  const meta = file.meta ? workspace(file.meta) : {};
  const start = rows.find((r) => r.type === "session.start")?.data;
  if (!start && !meta.id && !rows.some((r) => r.type?.startsWith("assistant."))) return null;
  const session = { id: start?.sessionId ?? meta.id ?? file.id, cwd: start?.context?.cwd ?? meta.cwd,
    created: meta.created_at ?? rows[0]?.timestamp, updated: rows.at(-1)?.timestamp ?? meta.updated_at };
  for (const { type, data, timestamp } of rows) {
    if (type === "session.model_change") session.model = data?.newModel;
    if (type === "session.error") session.state = "error";
    if (type === "assistant.turn_start") { session.state = "running"; session.since = timestamp; }
    if (type === "assistant.turn_end") session.state = "done";
    if (type === "session.shutdown" && session.state === "running") session.state = "idle";
  }
  return session;
}
function codex(file, rows) {
  const start = rows.find((r) => r.type === "session_meta")?.payload;
  if (!start?.id) return null;
  const session = { id: start.id, cwd: start.cwd, created: start.timestamp,
    updated: rows.at(-1)?.timestamp, archived: file.archived, provider: start.model_provider };
  for (const { type, payload, timestamp } of rows) {
    if (type === "turn_context" && payload?.model) session.model = payload.model;
    if (type !== "event_msg") continue;
    if (payload?.type === "task_started") { session.state = "running"; session.since = timestamp; }
    if (payload?.type === "task_complete") session.state = "done";
    if (payload?.type === "turn_aborted") session.state = "idle";
  }
  return session;
}

function parse(tool, file) {
  if (tool === "dsh") {
    const header = sessionHeader(file.path);
    if (header?.type !== "session" || !header.id || ![0, 1, 2, 3, 4].includes(header.version)) return null;
    const generation = /^session\.v(\d+)\./.exec(basename(file.path));
    if (generation && Number(generation[1]) !== header.version) return null;
    return { id: header.id, cwd: header.cwd, created: header.createdAt };
  }
  if (tool === "paseo") {
    if (file.stat.size > 1024 * 1024) return null;
    const agent = json(prefix(file.path, 1024 * 1024));
    if (!agent?.id || !agent.cwd) return null;
    if (agent.internal === true) return false;
    return { id: agent.id, cwd: agent.cwd, projectId: agent.workspaceId, provider: agent.provider,
      model: agent.runtimeInfo?.model ?? agent.config?.model ?? agent.model,
      state: agent.attentionReason === "error" ? "error" : agent.attentionReason === "finished" ? "done" : "idle",
      created: agent.createdAt, updated: agent.lastActivityAt ?? agent.updatedAt, archived: !!agent.archivedAt };
  }
  const rows = file.path === file.meta ? [] : records(file.path);
  if (tool === "copilot") return copilot(file, rows);
  if (tool === "codex") return codex(file, rows);
  const last = rows.at(-1);
  const base = { id: file.id, projectId: file.key, created: rows[0]?.timestamp, updated: last?.timestamp };
  if (tool === "cursor") {
    if (!rows.some((r) => ["user", "assistant"].includes(r.role ?? r.type))) return null;
    // Project folder names can be encoded absolute paths. Never use one
    // verbatim as a display name.
    return { ...base, project: "Cursor project", state: (last.role ?? last.type) === "turn_ended" ? "done" : "idle" };
  }
  if (tool === "claude") {
    const first = rows.find((r) => r.sessionId || r.cwd);
    if (!first && !rows.some((r) => ["assistant", "user"].includes(r.type))) return null;
    const message = rows.findLast((r) => r.type === "assistant" || r.type === "user");
    const model = rows.findLast((r) => r.type === "assistant" && r.message?.model)?.message.model;
    return { ...base, id: first?.sessionId ?? file.id, cwd: rows.findLast((r) => r.cwd)?.cwd,
      model, state: message?.type === "assistant" && message.message?.stop_reason === "end_turn" ? "done" : "idle" };
  }
  const header = rows.find((r) => r.type === "session");
  if (!header?.id) return null;
  const change = rows.findLast((r) => r.type === "model_change" || r.message?.role === "assistant");
  const message = rows.findLast((r) => r.type === "message")?.message;
  return { ...base, id: header.id, cwd: header.cwd, sessionFile: file.path, model: change?.modelId ?? change?.message?.model,
    provider: change?.provider ?? change?.message?.provider,
    state: message?.stopReason === "error" ? "error" : message?.stopReason === "stop" ? "done" : "idle" };
}

export function readSessions(tool, { dir }, cache) {
  const scope = {};
  return readFiles(candidates(tool, dir, scope), (file) => {
    const session = parse(tool, file);
    if (session) session.updated ??= file.stat.mtimeMs;
    return session;
  }, cache, scope);
}
