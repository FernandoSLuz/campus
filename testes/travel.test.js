import test from "node:test";
import assert from "node:assert/strict";
import { findStops } from "../pagina/travel.js";
import { leaveFor, takeArrival } from "../pagina/waypoint.js";
import { workspaceDirectory } from "../pagina/play-directory.js";
import { keepPositions, routeFor } from "../pagina/play-route.js";

const world = {
  ambientes: [{ id: "island", nome: "Île", local: true }, { id: "quiet", nome: "Remote", alcancavel: false }],
  projetos: [{ id: "work", nome: "Atelier", ambiente: "island", salas: 1 },
    { id: "empty", nome: "Observatory", ambiente: "island", salas: 0, arquivo: 4 }],
  provedores: [{ id: "lab", nome: "Lab", ambiente: "island", cota: { janelas: [
    { rotulo: "Session", tipo: "sessao", usado: 1, voltaEm: 10 },
    { rotulo: "Weekly", tipo: "semana", usado: .84, voltaEm: 90 },
    { rotulo: "Weekly · Blue", tipo: "semana", usado: .92, voltaEm: 90 },
  ] } }],
  salas: [
    { id: "a", nome: "Résumé review", pedido: { tipo: "pergunta" }, projeto: "work", ambiente: "island", estado: "precisa-de-voce" },
    { id: "b", nome: "Old chat", arquivada: true, projeto: "empty", ambiente: "island" },
  ],
  agora: 20,
};
const actions = { aoAbrirTela() {}, openArchive() {}, aoVerUso() {}, visitLocation() {}, openRequest() {} };

test("Find matches multiple fields, accent variants and named limits while respecting host capabilities", () => {
  const { destinations } = workspaceDirectory(world, actions);
  const search = (words, filter) => findStops(destinations, words, filter).items.map((s) => s.id);
  assert.deepEqual(search("  atELier  resume   ile  ", "request"), ["room/a"]);
  assert.deepEqual(search("review", "thread"), ["room/a"]);
  assert.deepEqual(search("Old chat"), []);
  assert.deepEqual(search("8% blue", "provider"), ["provider/lab"]);
  assert.deepEqual(search("Atelier", "project"), ["project/work"]);
  assert.deepEqual(search("Offline", "environment"), ["environment/quiet"]);
  assert.deepEqual(search("observatory", "archive"), ["archive/empty"]);
  assert.equal(workspaceDirectory(world, {}).destinations.size, 0);
  assert.equal(destinations.has("room/b"), false);
});

test("saved provider stops distinguish mapped sessions from explicit activity", () => {
  const local = { ...world, modo: "pi", provedores: [{ id: "lab", nome: "Lab", ambiente: "island" }],
    salas: world.salas.map((r) => ({ ...r, estado: "parado", provedor: "lab", pedido: null })) };
  const { places } = workspaceDirectory(local, actions);
  assert.equal(places.get("room/a").caption, "Saved");
  assert.equal(places.get("provider/lab").signal, "1 session on map");
  local.salas[0].estado = "trabalhando";
  assert.equal(workspaceDirectory(local, actions).places.get("provider/lab").signal, "1 running");
});

test("the last entry on each exact one-over-page boundary is reachable", () => {
  for (const length of [37, 73, 109]) {
    const places = new Map(Array.from({ length }, (_, i) => [i, { id: i, kind: "room", label: String(i) }]));
    const first = findStops(places, "", "all", length - 1);
    assert.equal(first.items.length, length - 1);
    assert.ok(first.more);
    const next = findStops(places, "", "all", length + 35);
    assert.equal(next.items.at(-1).id, length - 1);
    assert.equal(next.more, false);
  }
});

test("arrival at a project archive is distinct from opening it and keeps a bounded scene", () => {
  const calls = [];
  const directory = workspaceDirectory(world, { ...actions, visitLocation: (...args) => calls.push(args),
    openArchive: (id) => calls.push(["open", id]) });
  const archive = directory.destinations.get("archive/empty");
  archive.arrive();
  assert.deepEqual(calls, [["island", "empty", "archive/empty"]]);
  const route = routeFor(directory, "empty", archive.id, "orbital");
  assert.equal(route[0].caption, "Observatory");
  assert.deepEqual(route.filter((p) => p.kind === "archive"), [archive]);
  assert.ok(route.every((p) => !["project", "environment", "room"].includes(p.kind)));
  archive.activate();
  assert.deepEqual(calls.at(-1), ["open", "empty"]);
  assert.equal(routeFor(directory, null, null, "studio", "quiet").some((p) => p.kind === "provider"), false);
});

test("no stale, expired or disconnected quota in the directory, exact exhaustion remains visible", () => {
  const sample = structuredClone(world);
  const caption = () => workspaceDirectory(sample, actions).places.get("provider/lab").caption;
  assert.match(caption(), /Weekly · Blue · 8% left/);
  sample.provedores[0].cota.janelas[2].usado = 1;
  assert.match(caption(), /Blue · 0% left/);
  sample.disconnected = true;
  assert.doesNotMatch(caption(), /% left/);
  sample.disconnected = false;
  sample.provedores[0].cota.anteriorEm = 15;
  assert.doesNotMatch(caption(), /% left/);
  delete sample.provedores[0].cota.anteriorEm;
  sample.agora = 90;
  assert.doesNotMatch(caption(), /% left/);
});

test("a linked preview keeps named windows, attribution and local activity separate", () => {
  const snapshot = structuredClone(world);
  snapshot.ambientes[0].alcancavel = true;
  snapshot.ambientes.push({ id: "relay", nome: "Coast", alcancavel: true, conversasLidas: true, local: false });
  const [lab] = snapshot.provedores;
  lab.origem = "Lab";
  snapshot.provedores.push({ id: "second", nome: "Lab", origem: "Lab", ambiente: "relay" });
  snapshot.salas.push({ id: "run", provedor: "second", estado: "trabalhando", ambiente: "relay", outputRate: 24.7 });
  const read = () => workspaceDirectory(snapshot, actions).places.get("provider/second");
  assert.deepEqual(read().balances.map((b) => [b.window, b.left]), [["Weekly", "16% left"], ["Weekly · Blue", "8% left"]]);
  assert.equal(read().signal, "From Île · 8% left");
  assert.equal(read().mainBalance.left, "8% left");
  assert.equal(read().mainBalance.window, "Weekly · Blue");
  assert.ok(Math.abs(read().mainBalance.fraction - .08) < 1e-10);
  assert.equal(read().mainBalance.from, "From Île");
  assert.match(read().detail, /1 running · ~24.7 tok\/s · From Île/);
  assert.equal(snapshot.provedores.at(-1).cota, undefined);
  snapshot.provedores.at(-1).cota = { usado: 0 };
  assert.match(read().signal, /^100% left/);
  assert.doesNotMatch(read().detail, /From/);
  snapshot.disconnected = true;
  assert.equal(read().balances, undefined);
  assert.equal(read().mainBalance, undefined);
});

test("live changes preserve surviving positions, replace stale records and bound the route", () => {
  const route = (ids) => [...ids].map((id) => ({ id }));
  const prior = route("TABCDEF");
  for (const ids of ["TB", "TACBDEF", "TDBGHFE", "T", "TABCDEFH", "TDFG"]) {
    const next = route(ids);
    const fixed = keepPositions(prior, next);
    assert.equal(fixed.length, next.length);
    assert.deepEqual(new Set(fixed), new Set(next));
    for (const [i, old] of prior.entries()) {
      if (i >= next.length || !ids.includes(old.id)) continue;
      assert.equal(fixed[i].id, old.id);
      assert.notEqual(fixed[i], old);
    }
  }
});

test("mode and style switches issue a one-shot, short-lived, path-scoped stop key", () => {
  const cache = new Map();
  const page = { sessionStorage: { setItem: (k, v) => cache.set(k, v), getItem: (k) => cache.get(k), removeItem: (k) => cache.delete(k) } };
  const url = new URL("https://example.org/demo/?mode=flight&pack=orbital&secret=private");
  const save = (id = "room/x:1/2") => leaveFor(page, url, id, "demo", 1000);
  save();
  assert.ok(![...cache.values()][0].includes("private"));
  assert.deepEqual(takeArrival(page, url, 1010), { id: "room/x:1/2", source: "demo" });
  assert.equal(takeArrival(page, url, 1010), null);
  for (const changed of ["mode", "pack", "shape", "view"]) {
    const target = new URL(url);
    target.searchParams.set(changed, "different");
    save();
    assert.equal(takeArrival(page, target, 1010), null);
    assert.equal(cache.size, 0);
  }
  for (const time of [999, 31001]) {
    save();
    assert.equal(takeArrival(page, url, time), null);
  }
  for (const id of ["usage", "archive", "https://example.org/", "", null, "room/" + "x".repeat(4100)]) {
    save(id);
    assert.equal(cache.size, 0);
  }
  const locked = { get sessionStorage() { throw Error("Storage denied"); } };
  leaveFor(locked, url, "room/1", "demo");
  assert.equal(takeArrival(locked, url), null);
});
