// Fictional stores for the same readers used by the CLI. Never point a test
// at a developer's home, provider binary, API key or running daemon.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { zstdCompressSync } from "node:zlib";

export const SECRET = "FICTIONAL-CONTENT-MUST-STAY-LOCAL";
export const SESSION = "12345678-00aa-0000-1111-123456abcdef";
export const STAMP = Date.UTC(2026, 0, 15, 15, 30);

export function fixtures() {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "campus-tools-")));
  const path = (file) => join(home, file);
  function write(file, content) {
    mkdirSync(dirname(path(file)), { recursive: true });
    writeFileSync(path(file), content);
    return path(file);
  }
  const lines = (...events) => events.map((e) => JSON.stringify(e) + "\n").join("");
  function db(file, sql) {
    mkdirSync(dirname(path(file)), { recursive: true });
    const store = new DatabaseSync(path(file));
    try { store.exec(sql); } finally { store.close(); }
    return path(file);
  }
  const env = { HOME: home, XDG_CONFIG_HOME: path(".config") };
  db(".codex/state_9.sqlite", "CREATE TABLE old(id)");
  db(".codex/state_10.sqlite", `
    PRAGMA journal_mode=WAL;
    CREATE TABLE threads(id TEXT, cwd TEXT, model TEXT, model_provider TEXT, updated_at INTEGER, archived INTEGER, title TEXT);
    INSERT INTO threads VALUES ('${SESSION}', '/private/fleet/Atlas', 'gpt-demo', 'openai', ${STAMP / 1000}, 0, '${SECRET}');
    WITH RECURSIVE series(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM series WHERE i<70)
    INSERT INTO threads SELECT 'history-' || i, '/private/fleet/Atlas', 'gpt-demo', 'openai', ${STAMP / 1000}-i, i>20, '${SECRET}' FROM series;
  `);
  write(".claude/projects/project/" + SESSION + ".jsonl", lines(
    { type: "user", cwd: "C:\\\\private\\\\Skyline", sessionId: SESSION, message: { content: SECRET } },
    { type: "assistant", sessionId: SESSION, timestamp: STAMP, message: { model: "claude-demo", content: SECRET, stop_reason: "end_turn" } },
  ) + '{"type":');
  write(".claude/projects/project/" + SESSION + "/subagents/agent-child.jsonl", lines({ type: "user", sessionId: "child123" }));
  write(".cursor/projects/private-fleet/agent-transcripts/" + SESSION + "/" + SESSION + ".jsonl", lines(
    { role: "user", message: { content: SECRET } }, { role: "turn_ended" }));
  write(".pi/agent/sessions/unused/" + SESSION + ".jsonl", lines(
    { type: "session", id: SESSION, cwd: "/private/Sundial" },
    { type: "model_change", provider: "openai", modelId: "gpt-demo" },
    { type: "message", message: { role: "user", content: SECRET } }));
  write(".copilot/session-state/" + SESSION + "/events.jsonl", lines(
    { type: "session.start", data: { sessionId: SESSION, context: { cwd: "/private/Aurora" } } },
    { type: "session.model_change", data: { newModel: "gpt-demo" } },
    { type: "assistant.turn_start", timestamp: STAMP, data: { text: SECRET } }));
  write(".copilot/session-state/workspace-only/workspace.yaml", `id: workspace-only\ncwd: "/private/Marina"\nsummary: ${SECRET}`);
  db(".gemini/antigravity-cli/conversations/" + SESSION + ".db", `
    CREATE TABLE trajectory_meta(cascade_id TEXT); INSERT INTO trajectory_meta VALUES ('${SESSION}');
    CREATE TABLE steps(idx INTEGER, payload TEXT); INSERT INTO steps VALUES (1,'${SECRET}'), (2,'${SECRET}');
  `);
  write(".gemini/antigravity/conversations/" + SESSION + ".pb", SECRET);
  db(".local/share/opencode/opencode.db", `
    CREATE TABLE session(id TEXT, directory TEXT, time_updated INTEGER, model TEXT, title TEXT);
    INSERT INTO session VALUES ('ses_manual123', '/private/Harbor', ${STAMP}, '{"id":"gpt-demo","providerID":"openai"}', '${SECRET}');
  `);
  db(".hermes/state.db", `
    CREATE TABLE sessions(id TEXT, started_at INTEGER, model TEXT, cwd TEXT, message_count INTEGER, tool_call_count INTEGER, title TEXT);
    INSERT INTO sessions VALUES ('20260101_121212_abc12345', ${STAMP / 1000}, 'gpt-demo', '/private/Vista', 12, 3, '${SECRET}');
  `);
  env.EMDASH_DB_FILE = db(".config/emdash/emdash4.db", `
    CREATE TABLE projects(id TEXT, name TEXT); INSERT INTO projects VALUES ('p', 'Luna');
    CREATE TABLE tasks(id TEXT, project_id TEXT, archived_at INTEGER, deleted_at INTEGER);
    INSERT INTO tasks VALUES ('a', 'p', NULL, NULL), ('b', 'p', NULL, 12);
    CREATE TABLE conversations(id TEXT, task_id TEXT, updated_at INTEGER, provider TEXT, title TEXT);
    INSERT INTO conversations VALUES ('chat-1', 'a', ${STAMP}, 'codex', '${SECRET}'), ('chat-2', 'b', ${STAMP}, 'cursor', '${SECRET}');
  `);
  write(".paseo/agents/private/" + SESSION + ".json", JSON.stringify({ id: SESSION, provider: "codex", cwd: "/private/Orion", title: SECRET, createdAt: STAMP }));
  env.CAMPUS_ORCA_FILE = write("local/worktrees.json", JSON.stringify({ ok: true, result: {
    worktrees: [{ repoId: "1", repo: "Comet", worktreeId: "w", agents: [{ agentType: "codex", paneKey: "x", updatedAt: STAMP, state: "working", prompt: SECRET }] }],
  } }));
  env.CAMPUS_DSH_SESSIONS = path("local/sessions");
  const header = { id: SESSION, version: 3, type: "session", cwd: "/private/Quasar", createdAt: STAMP, isSeeded: false, delegationDepth: 0 };
  write("local/sessions/--private--/one/session.v1.jsonl", lines({ ...header, version: 1, id: "obsolete" }));
  write("local/sessions/--private--/one/session.v3.jsonl.zstd", zstdCompressSync(lines(header, { text: SECRET })));
  return { home, env, write, db, path, lines, close: () => rmSync(home, { recursive: true, force: true }) };
}
