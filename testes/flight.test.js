import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { buildAtlas, chartEntries, moonKey, planetKey, sector } from "../pagina/flight-data.js";
import { advance, approach, dockable, flightBounds } from "../pagina/flight-pilot.js";
import { createSector, updateSectorStatus } from "../pagina/flight-art.js";

const world = {
  ambientes: [
    { id: "home", nome: "Home", local: true },
    { id: "away", nome: "Away", alcancavel: false },
    { id: "quiet", nome: "Quiet", conversasLidas: false },
  ],
  projetos: [
    { id: "project", ambiente: "home", nome: "Project", arquivo: 2 },
    { id: "away-project", ambiente: "away", nome: "Away project", arquivo: 0 },
    { id: "servidores:home", ambiente: "home", nome: "Servers" },
  ],
  provedores: [
    { id: "provider-home", ambiente: "home", nome: "Home provider" },
    { id: "provider-away", ambiente: "away", nome: "Away provider" },
  ],
  salas: [
    { id: "chat", projeto: "project", nome: "Chat", estado: "trabalhando", subagentes: { total: 2 } },
    { id: "request", projeto: "project", nome: "Needs help", pedido: { tipo: "pergunta" } },
    { id: "archived", projeto: "project", nome: "Old chat", arquivada: true },
  ],
};

const host = {
  aoAbrirTela() {},
  openRequest() {},
  openArchive() {},
};

test("braking takes priority over a held boost, without drift or turning", () => {
  const pilot = { ...approach(null, []), vx: 19, vz: 5, bank: .7 };
  const hold = { x: 1, z: 1, jump: true, run: true };
  const bounds = flightBounds([]);
  for (let i = 0; i < 30; i++) assert.equal(advance(pilot, hold, 1 / 30, [], bounds), false);
  assert.deepEqual(pilot, approach(null, []));
  assert.ok(advance(pilot, { ...hold, jump: false }, 1 / 30, [], bounds));
  assert.ok(pilot.vx > 0 && pilot.vz > 0);
});

test("atlas maps environments, unavailable capabilities, requests and project archives", () => {
  const atlas = buildAtlas(world, host);
  assert.deepEqual(atlas.planets.map((p) => [p.environment, p.offline, p.caption]), [
    ["home", false, "Environment"],
    ["away", true, "Offline"],
    ["quiet", false, "Threads unavailable"],
  ]);
  assert.equal(atlas.home, "home");
  assert.equal(atlas.bodies.get(planetKey("away")).offline, true);
  assert.equal(atlas.bodies.get(moonKey("project")).belt.label, "Project archive");
  assert.equal(atlas.bodies.has(moonKey("servidores:home")), false);
  assert.equal(atlas.bodies.get("room/request").kind, "request");
  assert.equal(atlas.bodies.get("room/request").status, "waiting");
  assert.equal(atlas.bodies.has("room/archived"), false);

  const withoutCapabilities = buildAtlas(world, {});
  assert.equal(withoutCapabilities.bodies.has("room/chat"), false);
  assert.equal(withoutCapabilities.bodies.get(moonKey("project")).belt, undefined);
});

test("chart entries keep a selected busy destination visible after overflow", () => {
  const many = Array.from({ length: 10 }, (_, i) => ({
    id: `p-${i}`, ambiente: "home", nome: `Project ${i}`,
  }));
  const atlas = buildAtlas({ ...world, projetos: many, salas: [], provedores: [] }, host);
  const target = atlas.bodies.get(moonKey("p-9"));
  const nodes = sector(atlas.bodies.get(planetKey("home")), target);
  assert.ok(nodes.some((node) => node.id === target.id));
  assert.equal(nodes.filter((node) => node.kind === "moon").length, 7);
  const entries = chartEntries(atlas, { kind: "planet", environment: "home" });
  assert.equal(entries.get(target.id).caption, "Moon · Project");
});

test("approach chooses a finite spawn outside solid obstacles and dockable finds the nearest stop", () => {
  const planet = { id: "planet/home", kind: "planet", x: 0, z: 0, radius: 4.35 };
  const satellite = { id: "room/chat", kind: "room", x: 10, z: 0, radius: .58 };
  const pilot = approach(satellite, [planet, satellite]);
  assert.ok(Number.isFinite(pilot.x) && Number.isFinite(pilot.z));
  assert.ok(Math.hypot(pilot.x - planet.x, pilot.z - planet.z) > planet.radius + 1.58);
  assert.equal(dockable({ x: 10, z: 2.9 }, [satellite]), satellite);
});

test("advance reaches capped running speed, is deterministic, and stays within finite bounds", () => {
  const bounds = { left: -3, right: 3, back: -2, front: 2 };
  const input = { x: 1, z: 0, run: true };
  const a = { x: 0, z: 0, vx: 0, vz: 0, heading: 0, bank: 0 };
  const b = structuredClone(a);
  advance(a, input, .5, [], bounds);
  advance(b, input, .5, [], bounds);
  assert.deepEqual(a, b);
  assert.ok(Math.hypot(a.vx, a.vz) <= 19 + 1e-9);
  assert.ok(a.vx > 18);

  const edge = { x: 0, z: 0, vx: 0, vz: 0, heading: 0, bank: 0 };
  advance(edge, { x: -1, z: -1, run: true }, 20, [], bounds);
  assert.ok(edge.x >= bounds.left && edge.x <= bounds.right);
  assert.ok(edge.z >= bounds.back && edge.z <= bounds.front);
  for (const value of Object.values(edge)) assert.ok(Number.isFinite(value));
});

test("advance resolves planet collision without allowing inward velocity", () => {
  const planet = { kind: "planet", x: 0, z: 0, radius: 4.35 };
  const pilot = { x: 7, z: 0, vx: 0, vz: 0, heading: 0, bank: 0 };
  advance(pilot, { x: -1, z: 0 }, .5, [planet], flightBounds([{ x: 0, z: 0 }]));
  const clearance = planet.radius + 1.58;
  assert.ok(Math.hypot(pilot.x, pilot.z) >= clearance - 1e-9);
  assert.ok(pilot.x >= 0);
});

test("project archives and requests act on the selected item only after docking", () => {
  const calls = [];
  const atlas = buildAtlas(world, {
    ...host, aoEscolher: (id) => calls.push(["select", id]),
    openRequest: (id) => calls.push(["request", id]), openArchive: (id) => calls.push(["archive", id]),
  });
  const request = atlas.bodies.get("room/request");
  request.arrive();
  assert.deepEqual(calls, [["select", "request"]]);
  request.activate();
  atlas.bodies.get("archive/project").activate();
  assert.deepEqual(calls.slice(1), [["request", "request"], ["archive", "project"]]);
  assert.equal(request.crew, 0);
  assert.equal(atlas.bodies.get("room/chat").crew, 2);
  const local = chartEntries(atlas, atlas.bodies.get("planet/home"));
  assert(!local.has("moon/away-project"));
  assert(!local.has("archive"));
  assert(local.has("archive/project"));
});

test("docking clears both the flight plane and the camera view of each target", () => {
  const atlas = buildAtlas(world, host);
  const nodes = sector(atlas.planets[0]);
  for (const node of nodes) {
    const p = approach(node, nodes);
    const projected = (36 * (p.z - node.z) - 29 * (2.8 - node.y)) / Math.hypot(36, 29);
    assert(Math.hypot(p.x - node.x, projected) > node.radius + 2, node.id);
    for (const solid of nodes.filter((n) => ["planet", "moon"].includes(n.kind))) {
      assert(Math.hypot(p.x - solid.x, p.z - solid.z) > solid.radius + 1.58, node.id);
    }
  }
});

test("the chart retains every satellite and restores a selected item beyond the visible orbit", () => {
  const chats = Array.from({ length: 300 }, (_, i) => ({ id: String(i), projeto: "project", nome: `Chat ${i}` }));
  const atlas = buildAtlas({ ...world, salas: chats }, host);
  const moon = atlas.bodies.get("moon/project");
  const all = chartEntries(atlas, moon);
  assert.equal(all.size, 301);
  const nodes = sector(atlas.planets[0], all.get("room/299"));
  assert.equal(nodes.filter((n) => n.kind === "room").length, 3);
  assert(nodes.some((n) => n.id === "room/299"));
});

test("sector status updates recolor provider beacons without replacing geometry", () => {
  const nodes = [
    { id: "planet/home", kind: "planet", x: 0, y: 0, z: 0, radius: 4, moons: [] },
    { id: "provider/home", kind: "provider", x: 8, y: 0, z: 0, radius: .6, orbit: 8, status: "waiting", satellites: [] },
  ];
  const root = createSector(nodes, "orbital", { value: null });
  const lights = root.children.at(-1).children.find(m => m.material.isMeshBasicMaterial);
  const colors = lights.geometry.attributes.color;
  const first = colors.array.slice();
  const providers = nodes.filter((node) => node.kind === "provider");
  assert.ok(providers.length > 0);
  const active = providers[0];
  const next = nodes.map((node) => node.id === active.id ? { ...node, status: "active" } : node);
  updateSectorStatus(root, next);
  assert.strictEqual(lights.geometry.attributes.color, colors);
  assert.notDeepEqual(colors.array, first, "the station trim must follow its beacon");
  const version = colors.version;
  updateSectorStatus(root, next);
  assert.equal(colors.version, version, "unchanged trim stays on the GPU");
  const beacon = root.children.find((child) => child.isInstancedMesh && child.instanceColor);
  assert.ok(beacon, "provider beacon batch is present");
  const color = beacon.getColorAt(0, new THREE.Color());
  assert.ok(color.b > color.r, "active provider beacon is cool and visible");
  const belt = root.children.find((child) => child.material?.uniforms?.activeLanes);
  assert.ok(belt, "provider rings expose live status lanes");
  assert.equal(belt.material.uniforms.activeLanes.value[0], 1);
});
