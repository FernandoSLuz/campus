import assert from "node:assert/strict";
import test from "node:test";
import { appendFileSync, mkdirSync, symlinkSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { observations } from "../adaptadores/tools/observations.js";
import { readDatabase } from "../adaptadores/tools/databases.js";
import { readSessions } from "../adaptadores/tools/sessions.js";
import { fixtures, SECRET, SESSION, STAMP } from "../provas/app/tool-fixtures.mjs";

const event = (type, extra = {}) => ({ type: "event_msg", timestamp: STAMP, payload: { type, ...extra } });
const call = (name, id, status) => ({ type: "response_item", timestamp: new Date(STAMP).toISOString(),
  payload: { type: "function_call", name, call_id: id, arguments: SECRET, status } });
const result = (id) => ({ type: "response_item", timestamp: STAMP,
  payload: { type: "function_call_output", call_id: id, output: SECRET } });
const inspect = (...events) => observations("codex", events, SESSION);

test("parallel tools close independently and a completed item is only history", () => {
  const first = [event("task_started"), call("apply_patch", "a"), call("exec_command", "b")];
  assert.equal(inspect(...first).activity, "terminal");
  assert.deepEqual(inspect(...first, result("b")), {
    state: "running", since: STAMP, activity: "edicao", observed: ["edicao", "terminal"],
  });
  const done = inspect(...first, event("task_complete"), result("b"));
  assert.deepEqual(done, { state: "done", observed: ["edicao", "terminal"] });
  assert.equal(inspect(...first, event("turn_aborted")).state, "idle");
  assert.deepEqual(inspect(event("item_completed", { item: { type: "CommandExecution" } }),
    event("item_started", { thread_id: "other", item: { type: "WebSearch", id: "wrong" } })),
    { state: "idle", observed: ["terminal"] });
  assert.deepEqual(inspect(call("shell", "pending", "queued")), { state: "idle" });
  assert.equal(inspect({ ...call("shell", "bad"), timestamp: null }).state, "idle");
});

test("file readers expose only tool categories, with a fresh result closing each pending call", (t) => {
  const s = fixtures();
  t.after(s.close);
  const assistant = (part) => ({ type: "assistant", sessionId: SESSION, timestamp: STAMP,
    message: { content: [part], model: "alpha" } });
  for (const [tool, path, start, end, kind] of [
    ["claude", ".claude/projects/extra", assistant({ type: "tool_use", id: "x", name: "Read", input: SECRET }),
      { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "x", content: SECRET }] } }, "leitura"],
    ["pi", ".pi/extra", { type: "message", message: { role: "assistant", timestamp: STAMP,
      content: [{ type: "toolCall", id: "x", name: "write", arguments: SECRET }] } },
      { type: "message", message: { role: "toolResult", toolCallId: "x", content: SECRET } }, "edicao"],
    ["copilot", ".copilot/extra", { type: "tool.execution_start", timestamp: STAMP,
      data: { toolName: "mcp__playwright__browser_click", toolCallId: "x", arguments: SECRET } },
      { type: "tool.execution_complete", data: { toolCallId: "x", result: SECRET } }, "navegador"],
  ]) {
    const header = tool === "pi" ? { type: "session", id: SESSION } : { type: "session.start", data: { sessionId: SESSION } };
    const file = s.write(path + "/demo/" + (tool === "copilot" ? "events" : SESSION) + ".jsonl", s.lines(header, start));
    const cache = new Map();
    const read = () => readSessions(tool, { dir: s.path(path) }, cache).rows[0];
    const active = read();
    assert.equal(active.activity, kind);
    assert.equal(active.since, STAMP);
    appendFileSync(file, s.lines(end));
    const finished = read();
    assert.deepEqual(finished.observed, [kind]);
    assert.equal(finished.activity, undefined);
    assert.equal(finished.state, "idle");
    assert.doesNotMatch(JSON.stringify([active, finished, ...cache.values()]), new RegExp(SECRET));
  }
});

function indexed(t, path = "sessions/2026/01/15/rollout-2026-01-15T15-30-00-" + SESSION + ".jsonl") {
  const s = fixtures();
  t.after(s.close);
  const dir = s.path(".codex"), file = join(dir, "state_10.sqlite");
  const db = new DatabaseSync(file);
  const rollout = join(dir, path);
  try {
    db.exec(`ALTER TABLE threads ADD COLUMN rollout_path TEXT;
      ALTER TABLE threads ADD COLUMN reasoning_effort TEXT;
      ALTER TABLE threads ADD COLUMN agent_nickname TEXT;
      CREATE TABLE thread_spawn_edges(parent_thread_id TEXT, child_thread_id TEXT);
      INSERT INTO thread_spawn_edges VALUES ('history-1', '${SESSION}');
      CREATE TABLE thread_dynamic_tools(thread_id TEXT, name TEXT, description TEXT);
      INSERT INTO thread_dynamic_tools VALUES ('${SESSION}', 'WebSearch', '${SECRET}');`);
    db.prepare("UPDATE threads SET rollout_path=?, reasoning_effort='high', agent_nickname='Scout' WHERE id=?").run(rollout, SESSION);
  } finally { db.close(); }
  const cache = new Map();
  const read = () => readDatabase("codex", { file, dir }, cache).rows[0];
  const save = (...events) => s.write(".codex/" + path, s.lines(...events));
  return { s, dir, save, cache, read, rollout };
}
const meta = { type: "session_meta", payload: { id: SESSION, base_instructions: SECRET } };

test("SQLite keeps provider declarations separate from the actual tools of a child", (t) => {
  const { save, cache, read, rollout, s } = indexed(t);
  save(meta, event("task_started"), call("custom_" + SECRET, "x"), result("x"), call("spawn_agent", "child"));
  const active = read();
  assert.equal(active.parentId, "history-1");
  assert.equal(active.agentName, "Scout");
  assert.equal(active.effort, "high");
  assert.deepEqual(active.available, ["busca"]);
  assert.deepEqual(active.observed, ["generico", "delegacao"]);
  assert.equal(active.activity, "delegacao");
  assert.equal(active.since, STAMP);
  appendFileSync(rollout, s.lines(event("task_complete")));
  assert.equal(read().state, "done");
  assert.doesNotMatch(JSON.stringify([active, ...cache.values()]), new RegExp(SECRET + "|rollout-"));
  // The matching result lies across the read gap inside one long record.
  save(meta, call("exec_command", "x"), { ...result("x"), padding: "x".repeat(85000) });
  assert.equal(read().state, "idle");
  save({ ...meta, payload: { id: "another" } }, call("exec_command", "x"));
  assert.equal(read().state, undefined);
});

test("a Codex index cannot redirect activity reads outside its session tree", (t) => {
  const escaped = indexed(t, "../rollout-2026-01-15T15-30-00-" + SESSION + ".jsonl");
  escaped.save(meta, call("bash", "x"));
  assert.equal(escaped.read().state, undefined);
  if (process.platform === "win32") return;
  const { dir, s, read } = indexed(t);
  mkdirSync(join(dir, "sessions"));
  s.write("elsewhere/01/15/rollout-2026-01-15T15-30-00-" + SESSION + ".jsonl", s.lines(meta, call("bash", "x")));
  symlinkSync(s.path("elsewhere"), join(dir, "sessions", "2026"));
  assert.equal(read().state, undefined);
});
