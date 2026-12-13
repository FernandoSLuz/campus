import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { argumentos } from "../servidor/campus.mjs";
import { criarMundoVivo } from "../servidor/mundo-vivo.js";
import { threads } from "../adaptadores/t3/adaptadores.js";
import { createOutputSampler, readOutputSteps } from "../adaptadores/t3/output-rate.js";
import { criarLivro } from "../nucleo/registro.js";

const start = Date.UTC(2026, 1, 11, 13);
const task = { threadId: "a", providerInstanceId: "engine", latestRunId: "work", status: "running", model: "Blue" };
const step = (tokens, now) => ({ tokens, updated: new Date(now).toISOString() });

test("reading output rates requires a separate opt-in and cannot open a real database in a demo", () => {
  assert.ok(!argumentos([]).tokenRate);
  assert.ok(!argumentos(["--usage-cache", "--linked"]).tokenRate);
  assert.equal(argumentos(["--token-rate"]).tokenRate, true);
  assert.equal(argumentos([], { T3_CAMPUS_TOKEN_RATE: "1" }).tokenRate, true);
  assert.throws(() => argumentos(["--demo", "--token-rate"]), /cannot be used/);
  assert.ok(!argumentos(["--demo"], { T3_CAMPUS_TOKEN_RATE: "1" }).tokenRate);
});

test("distinct step counts, decreasing values, repeated timestamps, stale gaps and changed runs", () => {
  let now = start, current, reads = 0;
  const sampler = createOutputSampler({ clock: () => now, read: () => { reads++; return [current]; } });
  const rate = (tokens, ms, t = task, at = ms) => {
    now = start + ms;
    current = step(tokens, start + at);
    return sampler.collect([t]).get("a");
  };
  assert.equal(rate(900, 0), undefined);
  assert.equal(rate(10, 1000), undefined);
  assert.equal(rate(20, 2000), 15);
  assert.equal(rate(20, 3000, task, 2000), 10);
  assert.equal(rate(2, 4000), 8);
  assert.equal(rate(9, 26000), undefined);
  assert.equal(rate(0, 28000), 0);
  assert.equal(rate(70, 31000, { ...task, latestRunId: "other" }), undefined);
  assert.equal(rate(90, 34000), undefined);
  assert.equal(rate(100, 36000, { ...task, providerInstanceId: "different" }), undefined);
  assert.equal(reads, 10);
  for (const fields of [{ settled: true }, { snoozed: true }, { blockedOnThreadWait: true }, { latestRunId: null }, { status: "waiting" }]) {
    assert.equal(rate(5, 37000, { ...task, ...fields }), undefined);
  }
  assert.equal(reads, 10);
  assert.equal(rate(15, 39000), undefined);
  assert.equal(rate(15, 42000, task, 43000), undefined);
  assert.equal(rate(11, 43000), undefined);
  assert.equal(rate(15, 44000, task, 42300), undefined);
  for (const bad of [NaN, -1, "134", Infinity, Number.MAX_VALUE, 2.1]) assert.equal(rate(bad, 45000), undefined);
});

test("a locked or missing source discards old samples without losing the task", async () => {
  let now = start, locked = false;
  const outputSampler = createOutputSampler({ clock: () => now, read() {
    if (locked) throw Error("unavailable");
    return [step(120, now)];
  } });
  const source = { outputSampler, chamar: async (name) => name === "t3_environment_read" ?
    { environmentId: "home" } : { threads: [{ ...task, settled: false }] } };
  const guardado = new Map();
  const read = async () => (await threads.ler(source, { agora: now, guardado })).threads[0];
  assert.equal((await read()).outputRate, undefined);
  now += 4000;
  const out = await read();
  assert.equal(out.outputRate, 30);
  assert.ok(!JSON.stringify(out).includes("latestRunId"));
  locked = true;
  now += 4000;
  assert.equal((await read()).outputRate, undefined);
  locked = false;
  now += 4000;
  assert.equal((await read()).outputRate, undefined);
  assert.equal((await read()).situacao, "trabalhando");
});

test("the last viewer tears down the sampler and re-entry starts from a clean baseline", (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "Date"], now: start });
  let reads = 0;
  const sampler = createOutputSampler({ read() { reads++; return [step(32, Date.now())]; } });
  const live = criarMundoVivo({ adaptadores: [], fonte: { outputSampler: sampler }, livro: criarLivro() });
  sampler.collect([task]);
  t.mock.timers.tick(2000);
  assert.equal(reads, 1);
  const leave = live.ouvir(() => {}), leaveOther = live.ouvir(() => {});
  t.mock.timers.tick(1000);
  assert.equal(reads, 2);
  leave();
  t.mock.timers.tick(1000);
  assert.equal(reads, 3);
  leaveOther();
  t.mock.timers.tick(2000);
  assert.equal(reads, 3);
  assert.equal(sampler.collect([task]).size, 0);
});

test("SQLite reads only the matching active run and instance, with no step payload or symlink traversal", (t) => {
  const sqlite = process.getBuiltinModule("node:sqlite");
  if (!sqlite) return t.skip("Optional local sampling needs node:sqlite");
  const folder = mkdtempSync(join(tmpdir(), "campus-steps-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const path = join(folder, "steps.sqlite");
  const db = new sqlite.DatabaseSync(path);
  const turns = "orchestration_v2_projection_provider_turns";
  const attempts = "orchestration_v2_projection_run_attempts";
  db.exec(`CREATE TABLE ${attempts} (attempt_id TEXT PRIMARY KEY, thread_id, run_id, provider_instance_id, status, provider);
    CREATE TABLE ${turns} (thread_id TEXT, run_attempt_id TEXT, status, payload_json);
    CREATE INDEX ${turns}_thread_idx ON ${turns} (thread_id);`);
  function add(id, { tid = "a", run = "work", provider = "engine", status = "running", driver = "codex" } = {}) {
    db.prepare(`INSERT INTO ${attempts} VALUES(?,?,?,?,?,?)`).run(id, tid, run, provider, "running", driver);
    db.prepare(`INSERT INTO ${turns} VALUES(?,?,?,?)`).run(tid, id, status,
      JSON.stringify({ private: "do not return", tokenUsage: { updatedAt: new Date(start).toISOString(),
        inputTokens: 8123, cachedInputTokens: 5017, outputTokens: id, reasoningOutputTokens: 1 } }));
  }
  add(2);
  add(3, { provider: "unknown" });
  add(4, { run: "other" });
  add(5, { driver: "no-step-data" });
  add(6, { status: "completed" });
  add(7, { tid: "elsewhere" });
  db.close();
  const [r, other] = readOutputSteps([task, { ...task, threadId: "' OR 1=1" }], path);
  assert.deepEqual({ ...r }, step(2, start));
  assert.equal(other, undefined);
  const link = join(folder, "other.sqlite");
  symlinkSync(path, link);
  assert.deepEqual(readOutputSteps([task], link), []);
});

test("sampling is bounded, drops interrupted work and tolerates a driver restart", () => {
  let now = start, calls = 0;
  const sampler = createOutputSampler({ clock: () => now, read(active) {
    calls++;
    assert.ok(active.length <= 40);
    return active.map(() => step(70, now));
  } });
  const all = Array.from({ length: 101 }, (_, i) => ({ ...task, threadId: String(i) }));
  assert.equal(sampler.collect(all).size, 0);
  now += 2000;
  assert.equal(sampler.collect(all).size, 40);
  now += 1000;
  assert.equal(sampler.collect([]).size, 0);
  now += 1000;
  assert.equal(sampler.collect(all).size, 0);
  assert.equal(calls, 3);
});
