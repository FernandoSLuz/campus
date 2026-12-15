import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { request } from "node:http";
import { startCampus, SnapshotError } from "campus/api";
import { compararUso, outputSummary } from "../nucleo/uso.js";
import { snapshotSource } from "../api/source.js";

const sample = JSON.parse(readFileSync(new URL("../examples/snapshot/workspace.json", import.meta.url)));
const empty = { version: 1, sessions: [] };
async function start(t, data = sample, options) {
  const app = await startCampus(data, options);
  t.after(app.close);
  return app;
}
async function get(app, path) {
  const res = await fetch(new URL(path, app.url));
  assert.equal(res.status, 200, path);
  assert.equal(res.headers.get("cache-control"), "no-store");
  return res.json();
}
function status(app, path, headers = {}, method = "GET") {
  return new Promise((resolve, reject) => {
    request(new URL(path, app.url), { headers, method }, (res) => {
      res.resume();
      assert.equal(res.headers["access-control-allow-origin"], undefined);
      resolve(res.statusCode);
    }).on("error", reject).end();
  });
}

test("isolated viewers expose only their own workspace and release the port and streams on close", async (t) => {
  const first = await start(t, sample, { mode: "flight", pack: "orbital" });
  const second = await start(t, empty);
  assert.notEqual(first.port, second.port);
  const target = new URL(first.url);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(+target.port, first.port);
  assert.deepEqual(Object.fromEntries(target.searchParams), { tool: "snapshot", mode: "flight", pack: "orbital" });
  assert.doesNotMatch(first.url, /Field|garden|maps|trees/);
  assert.equal(new URL(first.urlFor({ mode: "isometric" })).searchParams.get("pack"), "orbital");
  for (const mode of ["isometric", "explore", "platform", "flight"]) for (const pack of ["studio", "orbital"]) {
    const url = new URL(second.urlFor({ mode, pack }));
    assert.deepEqual(Object.fromEntries(url.searchParams), { tool: "snapshot", mode, pack });
  }
  for (const options of [{ mode: "../../" }, { pack: "starter" }, { port: 33 }, { tool: "t3" }]) {
    assert.throws(() => first.urlFor(options), TypeError);
  }
  await assert.rejects(startCampus(empty, { port: first.port }), { code: "EADDRINUSE" });
  assert.equal((await get(first, "/mundo")).salas.length, 4);
  assert.equal((await get(second, "/mundo")).salas.length, 0);
  const events = await fetch(new URL("/eventos", first.url));
  assert.equal(events.status, 200);
  const reader = events.body.getReader();
  await reader.read();
  await Promise.all([first.close(), first.close()]);
  assert.throws(() => first.update(sample), /closed/);
  assert.ok(await reader.read().then((frame) => frame.done, () => true));
  const replacement = await start(t, empty, { port: first.port });
  replacement.update(sample);
  assert.equal((await get(replacement, "/mundo")).sourceName, sample.name);
  assert.equal((await get(second, "/mundo")).salas.length, 0);
});

test("an isolated source has no selection, delivery, cross-site data or custom pack path", async (t) => {
  for (const options of [{ port: -1 }, { port: 65536 }, { port: 1.5 }, { host: "0.0.0.0" },
    { prompts: true }, { pack: "./local" }, { mode: "new-mode" }, { tool: "demo" }]) {
    await assert.rejects(startCampus(empty, options), TypeError);
  }
  await assert.rejects(startCampus({ version: 3 }), SnapshotError);
  const host = await start(t);
  assert.deepEqual(await get(host, "/tools.json"), { defaultId: "snapshot", singleSource: true,
    tools: [{ id: "snapshot", state: "ready" }] });
  const home = await fetch(host.url);
  assert.match(home.headers.get("content-security-policy"), /frame-ancestors 'self'/);
  assert.equal(await status(host, "/", { host: "other.test" }), 421);
  for (const path of ["/tools.json", "/mundo", "/tela/session:trees", "/archive", "/eventos"]) {
    assert.equal(await status(host, path, { "sec-fetch-site": "cross-site" }), 403);
  }
  for (const path of ["/archive?tool=t3", "/mundo?tool=pi", "/eventos?tool=demo", "/tela/session:water",
    "/tela/session:old", "/tela/session:trees?tool=codex", "/api/index.js", "/api/snapshot-v1.schema.json",
    "/examples/snapshot/workspace.json", "/desktop/presence", "/prova-recorte.js"]) {
    assert.equal(await status(host, path), 404, path);
  }
  assert.equal(await status(host, "/mundo?tool=snapshot&tool=snapshot"), 400);
  for (const path of ["/prompt", "/desktop/project", "/mundo", "/snapshot"]) {
    assert.equal(await status(host, path, {}, "POST"), 405);
  }
  assert.equal(await status(host, "/mundo", {}, "PUT"), 405);
  assert.equal(await status(host, "/mundo", {}, "OPTIONS"), 405);
});

test("host metadata reaches rooms, requests, history, measured throughput and independent limits", async (t) => {
  const original = structuredClone(sample);
  const app = await start(t, original);
  original.sessions[0].title = "Mutated";
  original.providers[0].limits.length = 0;
  const world = await get(app, "/mundo?tool=snapshot");
  assert.equal(world.modo, "snapshot");
  assert.deepEqual(world.totais, { threads: 6, salas: 4, arquivo: 1, subagentes: 1, orfaos: 0 });
  assert.deepEqual(world.genericos, []);
  assert.equal(world.fila.length, 2);
  const atlas = compararUso(world).linhas.find((l) => l.p.nome === "Atlas");
  assert.deepEqual(outputSummary(atlas.tarefas), { count: 2, total: 2, rate: 47.5 });
  assert.deepEqual(atlas.janelas.map((l) => Math.round(100 * (1 - l.usado))).sort((a, b) => a - b), [8, 16]);
  assert.equal(compararUso(world).linhas.find((l) => l.p.nome === "Beacon").janelas.length, 0);
  const trees = await get(app, "/tela/session%3Atrees");
  assert.equal(trees.sala.nome, "Map the canopy");
  assert.equal(trees.session.activity, "Read survey");
  assert.equal(trees.session.tokensPerSecond, 35.5);
  assert.equal(trees.session.model, "Elm");
  assert.equal(trees.session.project, "Garden");
  assert.equal(trees.session.provider, "Atlas");
  assert.equal(trees.session.command, undefined);
  assert.equal(trees.prompt, undefined);
  const [archived] = await get(app, "/archive");
  assert.equal(archived.nome, "Autumn survey");
  assert.equal(archived.session.archived, true);
  assert.ok(!JSON.stringify(world).includes(archived.nome));

  const next = structuredClone(sample);
  const parent = next.sessions[0];
  delete next.providers[0].limits;
  delete parent.activity;
  delete parent.tokensPerSecond;
  delete parent.model;
  next.sessions = [parent, { ...next.sessions[1], status: "approval" }];
  delete next.sessions[1].tokensPerSecond;
  app.update(next);
  const changed = await get(app, "/mundo");
  assert.equal(changed.salas[0].pedido.de, "session:water");
  assert.equal(changed.salas[0].estado, "precisa-de-voce");
  assert.equal(changed.fila[0].sala, "session:trees");
  assert.equal(changed.salas[0].vaga, world.salas.find((s) => s.id === "session:trees").vaga);
  assert.ok(changed.provedores.every((p) => !p.cota));
  const refreshed = await get(app, "/tela/session:trees");
  assert.equal(refreshed.session.activity, undefined);
  assert.equal(refreshed.session.tokensPerSecond, undefined);
  assert.equal(refreshed.session.model, null);
  assert.deepEqual(await get(app, "/archive"), []);
  assert.equal(await status(app, "/tela/session:paths"), 404);
  app.update(empty);
  assert.deepEqual((await get(app, "/mundo")).salas, []);
});

test("rejected updates leave the view, registry and archive intact. One identical update clears staleness", (t) => {
  const tools = snapshotSource(sample);
  t.after(() => tools.close());
  const { vivo } = tools.source();
  const saved = structuredClone(vivo.mundo);
  const events = [];
  const leave = vivo.ouvir((e) => events.push(e.mundo), () => events.push("stale"));
  tools.update(structuredClone(sample));
  assert.deepEqual(events, []);
  for (const bad of [{ version: 2 }, { ...sample, sessions: [null] }]) assert.throws(() => tools.update(bad), SnapshotError);
  assert.equal(vivo.emFalha, true);
  assert.deepEqual(vivo.mundo, saved);
  assert.deepEqual(events, ["stale"]);
  tools.update(sample);
  assert.equal(vivo.emFalha, false);
  assert.equal(events.length, 2);
  assert.deepEqual(events[1].fila, saved.fila);
  const next = structuredClone(sample);
  next.sessions[0].activity.label = "Updated tool";
  next.sessions[0].updatedAt = 1700000000000;
  tools.update(next);
  assert.equal(events.length, 3);
  assert.equal(events[2].archiveVersion, saved.archiveVersion);
  next.sessions.at(-1).title = "Renamed";
  tools.update(next);
  assert.equal(vivo.archive[0].nome, "Renamed");
  assert.equal(events[3].archiveVersion, saved.archiveVersion + 1);
  leave();
  tools.update(empty);
  assert.equal(events.length, 4);
});

test("changing a project's environment and removing providers cannot strand a room", async (t) => {
  const app = await start(t, empty);
  const states = { idle: "parado", running: "trabalhando", error: "erro", paused: "dormindo",
    question: "precisa-de-voce", approval: "precisa-de-voce", completed: "concluido" };
  const sessions = Object.keys(states).map((status) => ({ id: status, title: status, status }));
  for (let i = 0; i < 20; i++) {
    const id = "host" + i;
    app.update({ version: 1, environments: [{ id, name: id }], sessions });
    const world = await get(app, "/mundo");
    assert.equal(world.ambientes[0].vaga, 0);
    for (const room of world.salas) {
      assert.equal(room.ambiente, "env:" + id);
      assert.equal(room.estado, states[room.nome]);
      assert.equal(room.provedor, null);
    }
  }
});

test("reopening after a quiet period expires a limit and advances a request without new host data", async (t) => {
  let clock = 1760000000000;
  const initial = structuredClone(sample);
  const end = clock + 60_000;
  for (const l of initial.providers[0].limits) l.resetsAt = end;
  const source = snapshotSource(initial, null, () => clock);
  t.after(() => source.close());
  const { vivo } = source.source();
  assert.ok(compararUso(await vivo.atual()).medidas.length);
  const [first] = vivo.mundo.fila;
  assert.equal(first.desde, clock);
  clock = end;
  const reopened = await vivo.atual();
  assert.equal(reopened.agora, clock);
  assert.deepEqual(compararUso(reopened).medidas, []);
  assert.ok(reopened.provedores[0].cota.janelas.every((l) => l.usado > 0));
  assert.deepEqual(reopened.fila[0], first);
  clock += 5 * 60_000;
  assert.equal((await vivo.atual()).agora, clock);
});

test("idle file hosts poll only while viewed, coalesce concurrent reads and never publish after close", async () => {
  let reads = 0, updates = 0;
  let release;
  const wait = new Promise((resolve) => { release = resolve; });
  const source = snapshotSource(empty, async () => { reads++; return wait; });
  const { vivo } = source.source();
  assert.equal(reads, 0);
  const pending = [vivo.atual(), vivo.atual(), vivo.atual()];
  assert.equal(reads, 1);
  vivo.ouvir(() => updates++);
  source.close();
  release(sample);
  await Promise.all(pending);
  assert.equal(updates, 0);
  assert.equal(vivo.mundo, null);
});

test("a slow viewer receives the latest complete replacement without queuing an entire burst", async (t) => {
  const app = await start(t, empty);
  const stream = await fetch(new URL("/eventos", app.url), { signal: AbortSignal.timeout(10_000) });
  const reader = stream.body.pipeThrough(new TextDecoderStream()).getReader();
  t.after(() => reader.cancel().catch(() => {}));
  let buffer = "";
  async function read() {
    while (!buffer.includes("\n\n")) {
      const { value, done } = await reader.read();
      assert.ok(!done);
      buffer += value;
    }
    const split = buffer.indexOf("\n\n");
    const event = buffer.slice(0, split);
    buffer = buffer.slice(split + 2);
    return JSON.parse(event.split("\ndata: ")[1]).mundo;
  }
  assert.equal((await read()).salas.length, 0);
  const sessions = Array.from({ length: 128 }, (_, i) => ({ id: String(i), title: "🌳".repeat(165), status: "running" }));
  const count = 48;
  for (let i = 1; i <= count; i++) app.update({ version: 1, name: "Burst " + i, sessions });
  let received = 0;
  while (true) {
    const world = await read();
    received++;
    assert.equal(world.salas.length, 128);
    if (world.sourceName === "Burst " + count) break;
  }
  assert.ok(received < count, "An unread connection must coalesce obsolete full worlds");
});

test("an idle snapshot reports zero active sessions, without guessing across an outage", () => {
  const input = {
    version: 1,
    environments: [{id:"e1", name:"First"}, {id:"e2", name:"Second"}],
    projects: [{id:"p1", name:"Work", environmentId:"e1"}],
    providers: [{id:"a", name:"A", environmentId:"e1"}, {id:"b", name:"B", environmentId:"e2"}],
    sessions: [{id:"s", title:"Plan", providerId:"a", status:"completed"}],
  };
  const source = snapshotSource(input);
  const world = source.source().vivo.mundo;
  assert.equal(compararUso(world).totalEmCurso, 0);
  assert.deepEqual(compararUso(world).linhas.map(l => l.trabalhando), [0, 0]);
  assert.equal(compararUso({...world, disconnected: true}).totalEmCurso, null);
  assert.equal(compararUso({...world, modo:"pi"}).totalEmCurso, null);
  source.close();
});

test("an update during initial SSE acquisition is in the first committed world", async (t) => {
  const { openViewer } = await import("../api/viewer.js");
  const source = snapshotSource({ ...empty, name: "Initial" });
  const { vivo } = source.source();
  const read = vivo.atual;
  vivo.atual = async () => {
    const before = await read();
    source.update({ ...empty, name: "Replacement" });
    return before;
  };
  const app = await openViewer(source, {port: 0, mode: "flight", pack: "studio"});
  t.after(app.close);
  const response = await fetch(new URL("/eventos", app.url), { signal: AbortSignal.timeout(5000) });
  const stream = response.body.getReader();
  let body = "";
  try {
    while (!body.includes("data: ")) body += new TextDecoder().decode((await stream.read()).value);
    const data = JSON.parse(body.split("data: ")[1].split("\n")[0]);
    assert.equal(data.mundo.sourceName, "Replacement");
  } finally {
    await stream.cancel();
  }
});

test("details identify the requester, activity type and epoch timestamps", async t => {
  const app = await start(t, {version: 1, sessions: [
    {id:"parent", title:"Publish", status:"running", activity:{type:"edit"}, updatedAt:0},
    {id:"child", parentId:"parent", title:"Check spelling", status:"approval"},
  ]});
  const {session} = await get(app, "/tela/session:parent");
  assert.equal(session.activity, "Editing files");
  assert.equal(session.updated, 0);
  assert.equal(session.requestFrom, "Check spelling");
});
