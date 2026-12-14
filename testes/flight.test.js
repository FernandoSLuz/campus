import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { buildAtlas, chartEntries, moonKey, planetKey, sector, nearestPlanet, orbitalScene, inPlanetShadow, bearingTo } from "../pagina/flight-data.js";
import { createCockpit } from "../pagina/flight-cockpit.js";
import { createPlanets } from "../pagina/flight-sky.js";
import { advance, approach, chaseLift, dockable, flightBounds, SHIP_RADIUS, upcomingDock } from "../pagina/flight-pilot.js";
import { createSector, createSignals, updateSectorStatus } from "../pagina/flight-art.js";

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

test("reserving a future reticle on a fast approach cannot grant a docking action", () => {
  const nodes = [{ kind: "moon", id: "moon", x: 0, y: 1, z: 0, radius: 1.4 }];
  const pilot = { x: -6, y: 1, z: 0, vx: 14 };
  assert.equal(upcomingDock(pilot, nodes), nodes[0]);
  assert.equal(dockable(pilot, nodes), undefined);
  assert.equal(upcomingDock({ ...pilot, vx: -14 }, nodes), undefined);
  assert.equal(upcomingDock({ ...pilot, y: 9 }, nodes), undefined);
  assert.equal(dockable({ ...pilot, x: -3.7, vx: 0 }, nodes), nodes[0]);
});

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
  const belt = root.children.find((child) => child.name === "provider-rings");
  assert.ok(belt, "provider rings expose live status lanes");
  assert.equal(belt.geometry.attributes.laneInfo.getY(0), 1);
});

test("the scene spans a whole approach while docking remains local", () => {
  const atlas = buildAtlas(world, { ...host, aoVerUso() {} });
  const { systems, bodies } = orbitalScene(atlas);
  assert.equal(systems.size, 3);
  const nodes = new Set(bodies.map((n) => n.id));
  for (const id of ["moon/project", "moon/away-project", "provider/provider-home", "provider/provider-away"]) {
    assert.ok(nodes.has(id), id);
  }
  const field = { value: null };
  const sectorRoot = createSector(bodies, "studio", field);
  const globes = createPlanets(atlas.planets, "studio", field);
  const planet = globes.getObjectByName("planet-surfaces"), air = globes.getObjectByName("planet-atmospheres");
  assert.ok(planet.isInstancedMesh && air.isInstancedMesh);
  assert.equal(planet.count, 3);
  assert.equal(planet.geometry.attributes.identity.getY(1), 1, "the offline world keeps its own appearance");
  let calls = 0;
  sectorRoot.traverse((object) => { if (object.isMesh) calls++; });
  assert.ok(calls <= 5, "the second system costs no extra draws");
  const belt = sectorRoot.getObjectByName("provider-rings");
  assert.equal(belt.count, 2);
  const transform = new THREE.Matrix4();
  const masks = belt.geometry.attributes.laneInfo;
  const awake = bodies.map((n) => ({ ...n, status: n.id === "provider/provider-away" ? "active" : "idle" }));
  updateSectorStatus(sectorRoot, awake);
  assert.equal(masks.getY(0), 0);
  assert.equal(masks.getY(1), 1, "activity on the second world cannot light the first");
  const signals = createSignals();
  assert.equal(signals.update(awake, 0, true), true);
  signals.mesh.getMatrixAt(0, transform);
  assert.ok(transform.elements[12] > 36, "the moving glow uses the matching planet's orbit");
  let last, changes = 0;
  for (let x = 0; x <= 44; x += .25) {
    const current = nearestPlanet(atlas.planets, { x, z: .35 });
    if (last && last !== current) changes++;
    last = current;
    assert.ok(systems.get(current.id).every((n) => n.environment === current.environment));
    for (const i of [0, 1]) {
      belt.getMatrixAt(i, transform);
      assert.equal(transform.elements[12], atlas.planets[i].x);
      air.getMatrixAt(i, transform);
      assert.equal(transform.elements[12], atlas.planets[i].x);
    }
  }
  assert.equal(changes, 1);
});



test("labels cannot shine through distant planets and the compass stays relative to the ship", () => {
  const eye = { x: 0, y: 0, z: 14, heading: 0 };
  const near = { id: "world", x: 0, y: 0, z: 0, radius: 4 };
  const other = { id: "far", x: 0, y: 0, z: -42, radius: 4 };
  const bodies = [other, near];
  assert.equal(inPlanetShadow(eye, other, bodies), true);
  assert.equal(inPlanetShadow(eye, near, bodies), false);
  assert.equal(inPlanetShadow(eye, { x: 0, y: 0, z: 7 }, bodies), false);
  assert.equal(inPlanetShadow(eye, { x: 0, y: 19, z: -10 }, bodies), false);
  assert.equal(inPlanetShadow(eye, { x: 0, y: 0, z: -10 }, bodies), true);
  assert.deepEqual(bearingTo(eye, other), { degrees: 0, range: 56 });
  assert.deepEqual(bearingTo(eye, { x: 10, y: 0, z: 14 }), { degrees: 90, range: 10 });
  assert.equal(bearingTo({ ...eye, heading: Math.PI * 1.5 }, other).degrees, -90);
  assert.equal(bearingTo({ ...eye, heading: Math.PI / 2 }, other).degrees, 90);
});

test("docking uses altitude as well as horizontal distance", () => {
  const target = { kind: "provider", x: 2, y: -2.3, z: 0, radius: .78 };
  assert.equal(dockable({ x: 2, y: 9.5, z: 0 }, [target]), undefined);
  assert.equal(dockable({ x: 2, y: -1, z: 1 }, [target]), target);
});

test("turning away from a world at low altitude keeps the entire chase arm outside its surface", () => {
  const node = { kind: "planet", x: 0, y: -1.6, z: 0, radius: 4.35 };
  const moon = { kind: "moon", x: 0, y: 0, z: 0, radius: 1.18 };
  const arm = new THREE.Vector3(), axis = new THREE.Vector3();
  for (const n of [node, moon]) for (const y of [-6.5, -3.5, -.9, 0, 2.4, 9.5]) for (const back of [6.4, 8.55]) {
    const pilot = { x: 0, y, z: n.radius + 2 };
    const ray = new THREE.Line3(new THREE.Vector3(0, y, pilot.z), new THREE.Vector3());
    const centre = new THREE.Vector3(0, n.y, 0), sample = new THREE.Vector3();
    let last = 0;
    for (let i = 0; i <= 1440; i++) {
      const yaw = i * Math.PI / 720;
      arm.set(Math.sin(yaw) * back, 2.38, Math.cos(yaw) * back);
      const turn = chaseLift(pilot, arm, [n]);
      assert.ok(Math.abs(turn - last) < .054, "no abrupt elevation change");
      last = turn;
      arm.applyAxisAngle(axis.set(-arm.z, 0, arm.x).normalize(), turn);
      ray.end.copy(ray.start).add(arm);
      ray.closestPointToPoint(centre, true, sample);
      assert.ok(sample.distanceTo(centre) > n.radius + .22, `camera collision at bearing ${i / 4}`);
    }
    assert.equal(last, 0, "looking at a planet needs no camera adjustment");
  }
});

test("boosted turns and chart arrivals clear the actual hardware, including the underside of an archive", () => {
  const planet = { id: "base", kind: "planet", x: 0, y: -1.6, z: 0, radius: 4.35, moons: [], providers: [] };
  // Measure the artwork separately. Include the mast beacon, exclude the
  // flat orbit graphic which is a guide, not a solid.
  const boxes = new Map();
  for (const kind of ["room", "request", "archive", "provider"]) {
    const art = createSector([planet, { kind, id: kind, x: 0, y: 0, z: 0, crew: 3, orbit: 5.65 }], "orbital");
    const box = new THREE.Box3();
    art.updateMatrixWorld();
    art.traverse((o) => { if (o.isMesh && o.name !== "provider-rings") box.expandByObject(o); });
    assert.ok(!box.isEmpty());
    boxes.set(kind, box);
  }

  planet.moons = Array.from({ length: 7 }, (_, i) => ({
    id: `moon-${i}`, kind: "moon", belt: { id: `belt-${i}`, kind: "archive" },
    satellites: ["room", "request", "room"].map((kind, j) => ({ id: `sat-${i}-${j}`, kind, crew: 3 })),
  }));
  planet.providers = Array.from({ length: 5 }, (_, i) => ({ id: `station-${i}`, kind: "provider" }));
  const nodes = sector(planet), bounds = flightBounds([planet]);
  const offset = new THREE.Vector3();
  function clear(pilot) {
    for (const n of nodes) {
      offset.set(pilot.x - n.x, pilot.y - n.y, pilot.z - n.z);
      const d = boxes.get(n.kind)?.distanceToPoint(offset) ?? offset.length() - n.radius;
      assert.ok(d >= SHIP_RADIUS - 1e-4, `${n.id} clearance ${d}`);
    }
  }
  for (const target of nodes) clear(approach(target, nodes));
  for (let i = 0; i < 90; i += 2) {
    const angle = i * Math.PI / 90;
    const pilot = { x: 22 * Math.sin(angle), y: i % 9 - 3, z: 22 * Math.cos(angle),
      vx: 0, vy: 0, vz: 0, bank: 0, heading: angle };
    for (let frame = 0; frame < 126; frame++) {
      const { x, y, z } = pilot;
      if (frame === 84) pilot.heading += 1.94;
      pilot.pitch = Math.sin(.049 * frame + i) * .57;
      advance(pilot, { x: Math.cos(frame * .047 + i) * .52, z: -1, run: true }, 1 / 24, nodes, bounds);
      assert.ok(Math.hypot(pilot.x - x, pilot.y - y, pilot.z - z) < .86, "no teleport after a glancing impact");
      clear(pilot);
    }
  }
});

test("a passing satellite does not flash an action as the pilot crosses a docking zone", () => {
  const room = { id: "sat", kind: "room", x: 0, y: 0, z: 0, radius: .58 };
  const moving = { x: 0, y: 2.72, z: 0, vx: 19, vy: 0, vz: 0 };
  assert.equal(dockable(moving, [room]), undefined);
  assert.equal(dockable(moving, [room], room.id), room, "an existing prompt stays until physically out of reach");
  assert.equal(dockable({ ...moving, vx: 0 }, [room]), room, "braking enables the action right away");
  assert.equal(dockable({ ...moving, x: 10 }, [room], room.id), undefined);
});

test("the cockpit stays fixed at rest and moves by elapsed time across frame rates", () => {
  const camera = new THREE.PerspectiveCamera(58, 1.52, .1, 420);
  function run(hz) {
    const cockpit = createCockpit();
    try {
      const rig = cockpit.root.children[0];
      const pilot = { x: 0, y: 0, z: 0, heading: 0, bank: .3, pitch: -.35 };
      function draw(dt) {
        cockpit.update({ camera, width: 980, pilot, speed: 0, boost: false, rollAngle: 0, nodes: [], dt });
        return [...rig.position, rig.rotation.z];
      }
      const base = draw(0);
      assert.deepEqual(draw(0), base, "a static redraw must leave the display anchored");
      assert.ok(Math.abs(base[1]) > .001, "the initial pose reflects pilot pitch");
      pilot.pitch = .42;
      pilot.bank = -.8;
      let end;
      for (let i = 0; i < hz / 10; i++) end = draw(1 / hz);
      const stopped = draw(0);
      assert.deepEqual(draw(0), stopped);
      assert.ok(stopped[1] < end[1] && end[1] < base[1], "damp motion, then settle at rest");
      return end;
    } finally {
      cockpit.dispose();
    }
  }
  const reference = run(60);
  for (const hz of [20, 30, 120]) {
    const actual = run(hz);
    for (let i = 0; i < actual.length; i++) assert.ok(Math.abs(actual[i] - reference[i]) < 1e-8);
  }
});
