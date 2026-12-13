import test from "node:test";
import assert from "node:assert/strict";
import { routeFor } from "../pagina/play-route.js";
import { workspaceDirectory, providerKey, roomKey } from "../pagina/play-directory.js";

const sample = {
  ambientes: [{ id: "home", nome: "Home" }, { id: "remote", nome: "Notebook" }],
  projetos: [{ id: "floor", ambiente: "home", nome: "Workshop" }, { id: "other", ambiente: "remote", nome: "Lab" }],
  provedores: [{ id: "same", nome: "Cloud", ambiente: "home" }, { id: "away", nome: "Cloud", ambiente: "remote" }],
  salas: [
    { id: "same", nome: "Readme", projeto: "floor", ambiente: "home", outputRate: 42, estado: "trabalhando", provedor: "same" },
    { id: "archived", nome: "History", projeto: "floor", arquivada: true },
    { id: "ask", nome: "<img onerror=alert(1)>", projeto: "other", pedido: { de: "child" } },
  ],
};
test("only available tool actions become destinations, including a tool with no chat", () => {
  const empty = workspaceDirectory(sample, {});
  assert.deepEqual(routeFor(empty, null, null, "studio").map((p) => p.kind), ["travel"]);
  const readings = [];
  const usage = workspaceDirectory(sample, { aoVerUso: (...args) => readings.push(args) });
  assert.deepEqual([...usage.places.keys()], ["provider/same", "provider/away", "usage"]);
  usage.places.get("provider/away").activate("v2");
  assert.deepEqual(readings, [["away", "v2"]]);
  const alternate = { floors: new Map(), places: new Map([["notes", { id: "notes", label: "Notebook", kind: "room", activate: () => 42 }]]) };
  const route = routeFor(alternate, null, null, "orbital");
  assert.equal(route[1].activate(), 42);
  assert.equal(route[0].label, "Transport beacon");
});

test("arrivals and actions are distinct, preserve the source ID and never expose archived rooms", () => {
  const calls = [];
  const host = Object.fromEntries(["aoEscolher", "aoAbrirTela", "openRequest", "visitProvider", "aoVerUso", "openArchive"]
    .map((name) => [name, (...args) => calls.push([name, ...args])]));
  const { places } = workspaceDirectory(sample, host);
  assert.equal(places.has(roomKey("archived")), false);
  assert.equal(places.get(providerKey("same")).status, "active");
  assert.equal(places.get(providerKey("same")).output.rate, 42);
  const unavailable = workspaceDirectory({ ...sample, disconnected: true }, host).places.get(providerKey("same"));
  assert.equal(unavailable.output.total, 0);
  assert.equal(unavailable.caption, "Activity unavailable");
  assert.equal(places.get(roomKey("ask")).path, "Notebook › Lab");
  assert.equal(places.get(roomKey("ask")).label, sample.salas[2].nome);
  places.get(roomKey("same")).arrive();
  places.get(providerKey("same")).arrive();
  places.get(roomKey("ask")).arrive();
  assert.deepEqual(calls, [["aoEscolher", "same"], ["visitProvider", "same"], ["aoEscolher", "ask"]]);
  calls.length = 0;
  for (const id of ["room/ask", "room/same", "archive", "usage"]) places.get(id).activate();
  assert.deepEqual(calls, [["openRequest", "ask"], ["aoAbrirTela", "same"], ["openArchive"], ["aoVerUso"]]);
});

test("a bounded scene keeps every remote and overflow destination addressable", () => {
  const many = Array.from({ length: 720 }, (_, i) => ({ ...sample.salas[0], id: String(i) }));
  const directory = workspaceDirectory({ ...sample, salas: many }, { aoAbrirTela() {}, openArchive() {}, aoVerUso() {} });
  for (const id of [null, roomKey("719"), providerKey("away")]) {
    const route = routeFor(directory, "floor", id, "studio");
    assert.equal(route.length, 10);
    assert.equal(new Set(route.map((place) => place.id)).size, 10);
    if (id) assert.ok(route.some((place) => place.id === id));
    if (!id) assert.ok(!route.some((place) => place.id === providerKey("away")));
    assert.ok(route.some((place) => place.id === "archive"));
  }
  assert.equal(directory.places.size, 724);
});
