import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mkdtempSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { readT3Index } from "../adaptadores/tools/t3-index.js";
import { sessionKey } from "../adaptadores/tools/normalize.js";

const stamp = "2026-09-14T09:00:00Z";
const now = Date.parse(stamp);
const native = "11111111-2222-4333-8444-555555555555";
const filepath = join(tmpdir(), "private-fixture", native + ".jsonl");
const ref = (driver, nativeId = native, strength = "strong") =>
  JSON.stringify({ nativeThreadRef: { driver, nativeId, strength }, nativeMetadata: { title: "PRIVATE" } });

function fixture(t, fill) {
  const home = mkdtempSync(join(tmpdir(), "campus-index-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const dir = join(home, ".t3", "userdata");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "statev2.sqlite");
  const db = new DatabaseSync(file);
  try {
    db.exec([
      "CREATE TABLE projection_projects(project_id, title, deleted_at, archived_at)",
      "CREATE TABLE orchestration_v2_projection_threads(thread_id, project_id, deleted_at, archived_at, active_provider_thread_id, default_provider, provider_instance_id, updated_at, payload_json, title)",
      "CREATE TABLE orchestration_v2_projection_provider_threads(thread_id, provider_thread_id, provider_session_id, provider_instance_id, driver, updated_at, payload_json, status, last_run_ordinal)",
      "CREATE TABLE orchestration_v2_projection_provider_sessions(provider_session_id, thread_id, driver, provider_instance_id, model)",
      "CREATE TABLE orchestration_v2_projection_runs(thread_id, provider_thread_id, provider_instance_id, ordinal, payload_json)",
      "INSERT INTO projection_projects VALUES ('p1','Lab',NULL,NULL), ('p2','Empty',NULL,NULL), ('p3','Removed',1,NULL), ('p4','/home/PRIVATE',NULL,1)",
    ].join(";\n"));
    const addThread = db.prepare("INSERT INTO orchestration_v2_projection_threads VALUES (?, 'p1', NULL, ?, ?, 'pi', 'PRIVATE', ?, ?, 'PRIVATE')");
    const addProvider = db.prepare("INSERT INTO orchestration_v2_projection_provider_threads VALUES (?, ?, ?, 'PRIVATE', ?, ?, ?, 'idle', 1)");
    fill(db, (id, archived = null) => addThread.run(id, archived, id, stamp, '{"modelSelection":{"model":"pi-current"}}'),
      (thread, driver, metadata, id = thread) => addProvider.run(thread, id, id, driver, stamp, metadata));
  } finally { db.close(); }
  const before = statSync(file).mtimeMs;
  const result = readT3Index({ home, now });
  assert.deepEqual(readdirSync(dir), ["statev2.sqlite"]);
  assert.equal(statSync(file).mtimeMs, before);
  assert.doesNotMatch(JSON.stringify([result.data, ...result.profiles]), /PRIVATE|private-fixture|11111111-2222|555555555555|Removed|\/home\/|raw-id/);
  return result.data;
}

test("T3 v2 keeps empty projects, current and past harnesses, and one record per strong native session", t => {
  const data = fixture(t, (db, thread, provider) => {
    thread("raw-id");
    provider("raw-id", "pi", ref("pi", filepath));
    provider("raw-id", "pi", ref("pi", filepath), "rebound");
    provider("raw-id", "antigravity", ref("antigravity"), "past");
    db.exec("INSERT INTO orchestration_v2_projection_runs VALUES ('raw-id','past','PRIVATE',1,'{\"modelSelection\":{\"model\":\"old-model\"}}')");
    thread("no-harness-yet");
  });
  assert.equal(data.ambientes[0].id, "local-t3");
  assert.deepEqual(data.projetos.map(p => p.nome), ["Lab", "Empty", "Workspace"]);
  assert.equal(data.projetos[2].arquivado, true);
  assert.ok(data.threads.every(s => s.projeto === data.projetos[0].id));
  assert.equal(data.threads.length, 3);
  const pi = data.threads.find(s => s.nativeKey === sessionKey("pi-file", filepath));
  assert.deepEqual([pi.harness, pi.modelo, pi.encerrada], ["Pi", "pi-current", false]);
  const past = data.threads.find(s => s.harness === "Antigravity");
  assert.equal(past.nativeKey, sessionKey("antigravity", "CLI/" + native));
  assert.equal(past.history.model, "old-model");
  assert.equal(past.encerrada, true);
  assert.equal(past.history.archived, false);
  assert.deepEqual(data.provedores.map(p => p.origem), ["Pi"]);
});

test("T3 v2 isolates weak, malformed and mismatched references and never guesses by model", t => {
  const data = fixture(t, (db, thread, provider) => {
    for (const [id, driver, metadata] of [
      ["one", "claudeAgent", ref("claudeAgent")], ["two", "codex", ref("codex")],
      ["three", "codex", ref("codex", native, "weak")], ["four", "pi", ref("codex")],
      ["five", "custom", "{"], ["six", "pi", ref("pi", "relative/" + native + ".jsonl")],
    ]) {
      thread(id, id === "one" ? stamp : null);
      provider(id, driver, metadata);
    }
    db.exec("INSERT INTO orchestration_v2_projection_provider_sessions VALUES ('two','two','codex','PRIVATE','gpt-demo')");
  });
  assert.equal(data.threads.length, 6);
  const linked = data.threads.filter(s => s.nativeKey);
  assert.deepEqual(linked.map(s => s.nativeKey).sort(), [sessionKey("claude", native), sessionKey("codex", native)]);
  assert.equal(linked.find(s => s.harness === "Claude Code").encerrada, true);
  assert.equal(linked.find(s => s.harness === "Codex").modelo, "gpt-demo");
  assert.equal(data.threads.filter(s => !s.harness).length, 1);
});
