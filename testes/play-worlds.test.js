import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Matrix4, OrthographicCamera, PerspectiveCamera, Raycaster, Triangle, Vector3, Vector4 } from "three";
import { routeFor } from "../pagina/play-route.js";
import { createExploreWorld } from "../pagina/play-explore.js";
import { createPlayer, stepPlayer, cameraDistance, clearApproach, reconcilePlayer, RADIUS, HEIGHT } from "../pagina/play-physics.js";
import { createPlatformWorld } from "../pagina/play-platform.js";
import { createSignAtlas, rackReadout } from "../pagina/play-world-art.js";
import { ringedWorld, stationStars } from "../pagina/orbital-horizon.js";

const themes = ["studio", "orbital"];
const dimensions = ["2d", "3d"];
const counts = [1, 5, 10];
const kinds = ["travel", "room", "provider", "archive", "request", "usage"];
const MAX_JUMP_HEIGHT = (8.6 ** 2) / (2 * 21);

function destinations(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `destination-${i + 1}`, kind: kinds[i % kinds.length], label: `Destination ${i + 1}`,
    caption: "test", status: "active",
  }));
}

function contains(surface, x, z, radius = 0) {
  return x >= surface.minX - radius && x <= surface.maxX + radius &&
    z >= surface.minZ - radius && z <= surface.maxZ + radius;
}

function overlaps(solid, point) {
  const horizontal = point.x > solid.minX - RADIUS && point.x < solid.maxX + RADIUS &&
    point.z > solid.minZ - RADIUS && point.z < solid.maxZ + RADIUS;
  const vertical = point.y < solid.maxY && point.y + HEIGHT > solid.minY;
  return horizontal && vertical;
}

function finiteGeometry(root) {
  root.traverse((object) => {
    if (!object.geometry) return;
    for (const attribute of Object.values(object.geometry.attributes)) {
      for (const value of attribute.array) assert(Number.isFinite(value), `non-finite ${attribute.name}`);
    }
    if (object.geometry.index) for (const value of object.geometry.index.array) assert(Number.isFinite(value));
  });
}

function nearestSurface(world, anchor) {
  return world.surfaces.find((surface) => contains(surface, anchor.x, anchor.z, RADIUS) && Math.abs(surface.y - anchor.y) < 1e-5);
}

test("station stars use one point each, and the planet and rings share a single mesh", () => {
  const stars = stationStars(0);
  assert.ok(stars.isPoints);
  assert.equal(stars.geometry.attributes.position.count, 650);
  finiteGeometry(stars);
  const planet = ringedWorld(7, 9.45, -41, 7, [1.25, .24, -.3]);
  assert.equal(planet.children.length, 0);
  assert.ok(planet.isMesh && planet.material.forceSinglePass);
  assert.ok(planet.geometry.index.count / 3 < 2100);
  assert.ok(Math.abs(planet.material.uniforms.sun.value.length() - 1) < 1e-6);
  finiteGeometry(planet);
});

test("explore worlds satisfy the shared walkable-world contract", () => {
  for (const theme of themes) for (const dimension of dimensions) for (const count of counts) {
    const world = createExploreWorld({ theme, dimension, destinations: destinations(count) });
    assert.equal(world.anchors.length, count, `${theme}/${dimension}/${count} anchors`);
    assert(world.surfaces.length > 0);
    assert(nearestSurface(world, world.spawn), `${theme}/${dimension}: spawn surface`);
    for (const point of [world.spawn, ...world.anchors]) {
      assert(nearestSurface(world, point), `${theme}/${dimension}: point off surface`);
      for (const solid of world.solids) assert(!overlaps(solid, point), `${theme}/${dimension}: solid overlaps point`);
    }
    finiteGeometry(world.root);
  }
});

test("both views share one floor plan with headroom, aligned studios and a separate equipment gallery", () => {
  for (const theme of themes) for (const count of counts) {
    const places = destinations(count);
    const world = createPlatformWorld({ theme, dimension: "2d", destinations: places });
    const other = createPlatformWorld({ theme, dimension: "3d", destinations: places });
    assert.deepEqual(world.anchors, other.anchors);
    assert.deepEqual(world.surfaces, other.surfaces);
    assert.deepEqual(world.stair, other.stair);
    assert.equal(world.anchors.length, count);
    assert.ok(world.spawn.x + RADIUS < world.anchors[0].labelX - .99, "neither shoulder obscures the map");
    assert.equal(world.lanes.length, 2);
    assert.ok(world.lanes[1].y - .48 > HEIGHT + MAX_JUMP_HEIGHT);
    for (const [i, point] of world.anchors.entries()) {
      assert(nearestSurface(world, point));
      assert.equal(point.z, 0);
      assert.ok(world.solids.every((s) => !overlaps(s, point)));
      if (["provider", "usage", "archive"].includes(places[i].kind)) assert.equal(point.y, world.lanes[1].y);
      if (["request", "room"].includes(places[i].kind)) assert.equal(point.y, 0);
      const floor = world.lanes.find((s) => s.y === point.y);
      for (const z of [floor.minZ + RADIUS, floor.maxZ - RADIUS]) {
        assert.ok(world.solids.every((s) => !overlaps(s, { ...point, z })));
      }
    }
    finiteGeometry(world.root);
    finiteGeometry(other.root);
  }
});

test("a full walking circuit reaches every stop and returns via the other vertical route", () => {
  for (const theme of themes) for (const side of [false, true]) for (const run of [false, true]) {
    const world = createPlatformWorld({ theme, dimension: side ? "2d" : "3d", destinations: destinations(10) });
    const player = createPlayer(world.spawn);
    player.grounded = true;
    const seen = new Set();
    const step = (input = {}) => {
      assert.equal(stepPlayer(player, input, world, 1 / 120, { platform: true, side }), false);
      assert.ok(player.y >= 0 && player.y <= world.stair.rise);
      assert.ok(world.solids.every((s) => !overlaps(s, player)), "body clear of furniture, including on stairs");
      for (const stop of world.anchors) {
        if (player.grounded && Math.abs(stop.x - player.x) < .36 && player.y === stop.y) seen.add(stop.id);
      }
    };
    function walkTo(x) {
      const direction = Math.sign(x - player.x);
      for (let i = 0; i < 1900 && (x - player.x) * direction > .31; i++) {
        step({ x: direction, run });
        assert.ok(player.grounded, "no unsupported step between doors");
      }
      for (let i = 0; i < 40; i++) step();
      assert.ok(Math.abs(x - player.x) < .63);
    }
    const stair = world.portals.find((p) => p.id === "stairs/up");
    const lift = world.portals.find((p) => p.id === "lift");
    walkTo(stair.x);
    step({ up: true });
    assert.ok(player.stairTrip);
    for (let i = 0; i < 660; i++) {
      const y = player.y;
      step();
      assert.ok(player.y >= y && player.y - y < .025);
      if (player.y > 0 && player.y < world.stair.rise) {
        const { topX, bottomX, z, rise } = world.stair;
        assert.ok(Math.abs((bottomX - player.x) / (bottomX - topX) - player.y / rise) < 1e-6);
        assert.equal(player.z, z);
      }
    }
    assert.ok(player.grounded && player.y === world.stair.rise);
    walkTo(lift.x);
    step({ down: true });
    for (let i = 0; i < 145; i++) step();
    assert.ok(player.grounded && player.y === 0);
    assert.equal(seen.size, world.anchors.length);
    step({ up: true });
    for (let i = 0; i < 145; i++) step();
    walkTo(world.portals.find((p) => p.id === "stairs/down").x);
    step({ down: true });
    for (let i = 0; i < 660; i++) step();
    assert.ok(player.grounded && player.y === 0 && player.z === 0);
    walkTo(0);
  }
});

test("the filmed orbital run, held depth keys, diagonal sprints and jumps cannot leave either deck", () => {
  for (const theme of themes) for (const side of [false, true]) {
    const world = createPlatformWorld({ theme, dimension: side ? "2d" : "3d", destinations: destinations(10) });
    for (const lane of world.lanes) {
      const player = createPlayer({ x: 0, y: lane.y });
      player.grounded = true;
      const step = (input) => {
        assert.equal(stepPlayer(player, input, world, 1 / 120, { platform: true, side }), false);
        assert.ok(player.y >= lane.y, "never drop below the floor even for one frame");
        assert.ok(player.z >= lane.minZ + RADIUS && player.z <= lane.maxZ - RADIUS);
        assert.ok(player.x >= lane.minX + RADIUS && player.x <= lane.maxX - RADIUS);
        assert.ok(world.solids.every((s) => !overlaps(s, player)));
      };
      for (let i = 0; i < 72 * 5; i++) step({ x: Number(i < 58 * 5), jump: i === 10 * 5 || i === 31 * 5 });
      assert.ok(player.grounded && player.y === lane.y);
      for (const z of [-1, 1]) for (const x of [0, 1, -1]) {
        for (let i = 0; i < 1040; i++) step({ x, z, run: true, jump: i % 139 === 0 });
        for (let i = 0; i < 133; i++) step({});
        assert.ok(player.grounded && player.y === lane.y);
        assert.equal(player.vx, 0);
        assert.equal(player.vz, 0);
      }
    }
  }
});


test("a rider boards from either edge before the lift leaves the landing", () => {
  const world = createPlatformWorld({ theme: "studio", destinations: destinations(6) });
  const [shaft] = world.elevators;
  for (const ascending of [true, false]) for (const approach of [-1, 1]) {
    const { boardX, minY, maxY } = shaft;
    const player = { ...createPlayer({ x: boardX + approach * .91, y: ascending ? minY : maxY, z: .51 }), grounded: true };
    const target = ascending ? maxY : minY;
    for (let frame = 0; frame < 110; frame++) {
      const before = { ...player };
      stepPlayer(player, frame ? {} : { up: ascending, down: !ascending }, world, 1 / 60, { platform: true });
      assert.ok(Math.hypot(before.x - player.x, before.z - player.z) < .065, "no teleport onto the car");
      if (frame === 0) assert.ok(Math.abs(player.vx) > 0 && player.vz < 0, "the boarding step animates");
      if (before.y !== player.y) {
        assert.ok(Math.abs(player.x - boardX) < 1e-6 && Math.abs(player.z) < 1e-6);
        assert.equal(player.vx, 0);
        assert.equal(player.vz, 0);
      }
    }
    assert.ok(player.grounded && player.y === target);
  }
});

test("a tap drives the lift to a stable landing and successive projects cycle", () => {
  const floors = ["a", "b", "c"].map((id) => ({ id, key: "project/" + id, label: id }));
  for (const dimension of dimensions) for (const [index, current] of floors.entries()) {
    const campus = { currentFloor: current.id, currentEnvironment: "main",
      environments: [{ id: "main", label: "Lab", floors, floorCount: 3 }] };
    const world = createPlatformWorld({ theme: "orbital", dimension, destinations: destinations(5), campus });
    const [lift] = world.elevators;
    const start = world.portals.find((p) => p.kind === "lift");
    const end = world.portals.find((p) => p.kind === "project");
    assert.equal(end.id, floors[(index + 1) % floors.length].key);
    assert.equal(start.targetY, lift.maxY);
    const down = world.portals.find((p) => p.id === "lift/down");
    assert.equal(down.targetY, lift.minY);
    assert.equal(down.x, start.x);
    assert.ok(end.x - end.radius > lift.maxX, "the project and descent actions have separate landings");
    const player = createPlayer(start);
    const step = (input) => stepPlayer(player, input, world, 1 / 60, { platform: true, side: dimension === "2d" });
    step({});
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 75; i++) {
        const moving = i === 0 || index === 1;
        const result = step(moving ? { up: sign < 0, down: sign > 0, z: sign } : {});
        assert.equal(result, false);
        assert.ok(world.solids.every((s) => !overlaps(s, player)));
        assert.equal(player.z, 0);
      }
      assert.equal(player.grounded, true);
      assert.equal(player.y, sign < 0 ? end.y : start.y);
    }
    step({ jump: true, up: true });
    assert.ok(player.vy > 6 && player.liftTarget == null);
  }
});

test("rendered beams and canopies leave headroom for the full jump and lift ride", () => {
  for (const theme of themes) {
    const world = createPlatformWorld({ theme, destinations: destinations(10) });
    const clearances = world.lanes.map((lane) => new Box3(
      new Vector3(lane.minX + .045, lane.y + .08, lane.minZ + .07),
      new Vector3(lane.maxX - .045, lane.y + HEIGHT + MAX_JUMP_HEIGHT, lane.maxZ - .07)));
    const { boardX, maxY } = world.elevators[0];
    clearances.push(new Box3(new Vector3(boardX - .32, .08, -.31), new Vector3(boardX + .32, maxY + HEIGHT, .31)));
    world.root.updateMatrixWorld(true);
    const triangle = new Triangle();
    let tested = 0;
    world.root.traverse((part) => {
      if (!part.isMesh || !part.name.startsWith("arch-")) return;
      const { index, attributes: { position } } = part.geometry;
      for (let i = 0; i < index.count; i += 3) {
        triangle.a.fromBufferAttribute(position, index.getX(i)).applyMatrix4(part.matrixWorld);
        triangle.b.fromBufferAttribute(position, index.getX(i + 1)).applyMatrix4(part.matrixWorld);
        triangle.c.fromBufferAttribute(position, index.getX(i + 2)).applyMatrix4(part.matrixWorld);
        tested++;
        for (const box of clearances) {
          if (box.intersectsTriangle(triangle)) assert.fail(`${theme} ${part.name} intrudes into a route`);
        }
      }
    });
    assert.ok(tested > 100, "the check must cover real architecture");
  }
});

test("street and atrium clipping never omit a triangle that can enter either projection", () => {
  // Verify the vertices directly in clip space, independently of the batch
  // bounds. Long beams can reach a visible room from several bays away.
  const pos = new Vector4(), transform = new Matrix4();
  const places = new Map(destinations(14).map((item) =>
    [item.id, { ...item, floor: "main", kind: "room", activate() {} }]));
  const route = routeFor({ places, floors: new Map() }, "main", "destination-14", "studio");
  assert.ok(route.some((place) => place.id === "destination-14"));
  for (const build of [createPlatformWorld, createExploreWorld]) {
    const world = build({ theme: "studio", destinations: route });
    assert.equal(world.anchors.length, route.length);
    let kept = 0, skipped = 0;
    const perspective = new PerspectiveCamera(58, .6, .06, 180);
    const flat = new OrthographicCamera(-5, 5, 5, -5, .05, 180);
    for (const [camera, x, z, yaw] of [
      [perspective, 0, 11, 0], [flat, 27, 16, 0], [perspective, -2.2, -1, 1.67],
      [perspective, 0, -8, Math.PI], [flat, -3.48, 16, 0],
    ]) {
      camera.position.set(x, 2.7, z);
      camera.rotation.set(-.17, yaw, 0, "YXZ");
      camera.setViewOffset(480, 800, 0, 68, 480, 800);
      camera.updateMatrixWorld();
      world.clipToView(camera);
      transform.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      for (const part of world.root.children) {
        if (!part.name.startsWith("arch-")) continue;
        const { drawRange: { start, count }, attributes: { position }, index } = part.geometry;
        if (!Number.isFinite(count)) continue;
        assert.ok(start % 3 === 0 && count % 3 === 0 && start + count <= index.count);
        kept += count;
        const mask = (i) => {
          const j = index.getX(i);
          pos.set(position.getX(j), position.getY(j), position.getZ(j), 1).applyMatrix4(transform);
          const { x, y, z, w } = pos;
          return (x < -w ? 1 : 0) | (x > w ? 2 : 0) | (y < -w ? 4 : 0) |
            (y > w ? 8 : 0) | (z < -w ? 16 : 0) | (z > w ? 32 : 0);
        };
        for (let i = 0; i < index.count; i += 3) {
          if (i >= start && i < start + count) continue;
          skipped += 3;
          if (!(mask(i) & mask(i + 1) & mask(i + 2))) assert.fail(`Visible triangle omitted from ${part.name}`);
        }
      }
    }
    assert.ok(kept > 0 && skipped > 0, "exercise visible and culled rooms");
  }
});

test("each riser has exactly one visible tread at its physical step height", () => {
  for (const theme of themes) {
    const { root, stair } = createPlatformWorld({ theme, destinations: destinations(6) });
    root.updateMatrixWorld(true);
    const parts = root.children.filter((mesh) => mesh.name.startsWith("arch-"));
    const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0), 0, .08);
    for (let i = 0; i < stair.steps; i++) {
      const t = (i + .5) / stair.steps;
      const y = stair.rise * (1 - t);
      ray.ray.origin.set(stair.topX + t * (stair.bottomX - stair.topX), y + .04, stair.z + .13);
      const hits = ray.intersectObjects(parts, false);
      assert.equal(hits.length, 1, `${theme} stair ${i + 1} must have only one top surface`);
      assert.ok(Math.abs(hits[0].point.y - y) < 1e-5);
    }
  }
});

test("walking around either front corner keeps the follow camera clear of the facade", () => {
  for (const theme of themes) {
    const world = createExploreWorld({ theme, destinations: destinations(3) });
    const walls = world.solids.concat(world.cameraWalls);
    for (const sign of [-1, 1]) {
      const visitor = { x: sign * 10.78, z: 6.22, y: 0 };
      assert.ok(world.solids.every((solid) => !overlaps(solid, visitor)));
      const pivot = { ...visitor, y: 1.56 };
      assert.equal(cameraDistance(pivot, { x: 0, y: 0, z: 1 }, 5.2, walls), 5.2);
      const intoBuilding = cameraDistance(pivot, { x: 0, y: 0, z: -1 }, 5.2, walls);
      assert.ok(intoBuilding > .25 && intoBuilding < .9, "only the real corner post blocks the arm");
    }
  }
});

test("fast travel looks into the selected studio and partitions block walking", () => {
  const world = createExploreWorld({ theme: "studio", destinations: destinations(8) });
  for (const a of world.anchors.slice(1)) {
    const dx = a.labelX - a.x, dz = a.labelZ - a.z;
    assert.ok((Math.sin(a.yaw) * dx - Math.cos(a.yaw) * dz) / Math.hypot(dx, dz) > .95);
  }
  const player = createPlayer({ x: -4.52, z: 1.21 });
  for (let i = 0; i < 60; i++) stepPlayer(player, { z: 1 }, world, 1 / 120);
  assert.ok(player.z <= 1.59 - RADIUS + 1e-6);
});

test("every building entrance is reachable on foot on a single uninterrupted street", () => {
  for (const dimension of dimensions) for (let n = 1; n <= 10; n++) {
    const campus = { currentEnvironment: "a", environments: ["a","b","c"].map((id) => ({
      id, key: "environment/" + id, label: id, floorCount: 1, floors: [],
    })) };
    const world = createPlatformWorld({ theme: "studio", dimension, destinations: destinations(n), campus });
    const street = world.lanes[0];
    assert.equal(street.y, 0);
    assert.ok(contains(street, world.spawn.x, world.spawn.z));
    assert.equal(world.portals.filter((p) => p.kind === "environment").length, 2);
    for (const entrance of world.portals.filter((p) => p.kind === "environment")) {
      assert.ok(nearestSurface(world, entrance));
      assert.ok(world.solids.every((s) => !overlaps(s, entrance)));
    }
    for (const entry of world.portals.filter((p) => p.kind === "environment")) {
      const player = createPlayer(world.spawn);
      for (let n = 0; player.x < entry.x && n < 1800; n++) {
        assert.equal(stepPlayer(player, { x: 1 }, world, 1 / 120, { platform: true, side: dimension === "2d" }), false);
        assert.equal(player.y, 0);
        assert.equal(player.grounded, true);
      }
      assert.ok(Math.abs(entry.x - player.x) < .1);
    }
  }
});


test("additional signage never overwrites a previously assigned atlas rectangle", () => {
  const atlas = createSignAtlas("studio");
  for (let i = 0; i < 130; i++) atlas.addSign({ title: String(i), x: i * 2, y: 1, z: 0, width: 1, height: .5 });
  let count = 0;
  const root = atlas.buildMesh();
  assert.ok(root.children.length > 1);
  root.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const uv = mesh.geometry.attributes.uv;
    const used = new Set();
    for (let i = 0; i < uv.count; i += 4) {
      const slot = [uv.getX(i), uv.getY(i)].join("/");
      assert.ok(!used.has(slot));
      used.add(slot);
      count++;
    }
  });
  assert.equal(count, 130);
});

test("the directory terminal and session-only readers never impersonate a quota meter", () => {
  const index = { kind: "usage", id: "usage", label: "Data centers", path: "All environments", action: "Compare usage" };
  const shared = rackReadout(index, [{ id: "usage", fraction: .4 }]);
  assert.equal(shared.signal, "All environments");
  assert.equal(shared.detail, "Compare usage");
  assert.equal(shared.fraction, null);
  const sessions = rackReadout({ ...index, action: "See providers" });
  assert.equal(sessions.detail, "See providers");
  const entry = { id: "provider/a", label: "A", kind: "provider", signal: "3 on map", action: "See sessions" };
  const single = rackReadout(entry);
  assert.equal(single.fraction, null);
  assert.equal(single.detail, "See sessions");
  assert.equal(single.signal, "3 on map");
  const known = { ...entry, mainBalance: { window: "Weekly", fraction: 0 } };
  const empty = rackReadout(known, [{ id: entry.id, fraction: .8 }]);
  assert.equal(empty.fraction, 0);
  assert.equal(empty.detail, "Weekly");
  const atlas = createSignAtlas("studio");
  atlas.addRackDisplay({ ...empty, x: 0, y: 1, z: 2, width: 2, height: 1 });
  assert.equal(atlas.updateRacks([known]), 0);
  known.mainBalance.from = "From North";
  assert.equal(rackReadout(known).detail, "From North");
  assert.equal(atlas.updateRacks([known]), 1, "an attributed reading repaints even if its value did not change");
  assert.equal(atlas.updateRacks([entry]), 1);
  assert.equal(atlas.updateRacks([entry]), 0);
});

test("a rack reuses its atlas page as reported balances change or disappear", () => {
  const atlas = createSignAtlas("studio");
  const rack = { id: "rack/main", label: "Main", status: "active", signal: "RUNNING", fraction: .42 };
  atlas.addRackDisplay({ ...rack, x: 0, y: 1, z: 2, width: 2, height: 1 });
  const refresh = (fraction) => atlas.updateRacks([{ ...rack, mainBalance: { fraction } }]);
  assert.equal(refresh(.42), 0);
  assert.equal(refresh(0), 1, "zero is a reported balance");
  assert.equal(refresh(0), 0);
  assert.equal(refresh(null), 1, "unknown must clear an older value");
  assert.equal(atlas.updateRacks([rack], [{ id: rack.id, fraction: .72 }]), 1);
  assert.equal(refresh(.72), 0);
});

test("a walk from the courtyard follows the central aisle to every station, lift and linked door", () => {
  const campus = { currentEnvironment: "a", environments: ["a", "b", "c", "d", "e"].map((id) => ({
    id, key: "environment/" + id, label: id, floorCount: 2, offline: id === "c", alarm: id === "d",
    floors: [{ key: "project/one", id: "one", label: "One" }, { key: "project/two", id: "two", label: "Two" }],
  })), currentFloor: "one" };
  for (const theme of themes) for (let count = 1; count <= 10; count++) {
    const world = createExploreWorld({ theme, destinations: destinations(count), campus });
    assert.equal(world.portals.filter((p) => p.kind === "environment").length, 4);
    assert.ok(world.portals.some((p) => p.id === "project/two"));
    for (const stop of [...world.anchors, ...world.portals]) {
      const p = createPlayer(world.spawn);
      function walk(axis) {
        for (let t = 0; t < 960; t++) {
          const gap = stop[axis] - p[axis];
          const input = Math.min(1, Math.abs(gap) * 2.5) * Math.sign(gap);
          assert.equal(stepPlayer(p, { [axis]: input }, world, 1 / 120), false);
          assert.ok(p.grounded);
          if (Math.abs(gap) < .01) return;
        }
        assert.fail(`${theme} ${count} ${stop.id} blocked on ${axis} at ${p.x},${p.z} going to ${stop.x},${stop.z}`);
      }
      walk("z");
      walk("x");
      assert.ok(Math.hypot(p.x - stop.x, p.z - stop.z) < .035);
      assert.ok(clearApproach(p, stop, world.solids));
      assert.ok(world.solids.every((s) => !overlaps(s, p)));
    }
  }
});

test("partitions block actions from the wrong room even at interaction distance", () => {
  const w = createExploreWorld({ theme: "studio", destinations: destinations(10) });
  const desk = w.anchors[1];
  const otherSide = { ...desk, x: desk.x - .8, z: desk.z - 1.98 };
  assert.ok(Math.hypot(desk.x - otherSide.x, desk.z - otherSide.z) < 2.15);
  assert.equal(clearApproach(otherSide, desk, w.solids), false);
  assert.equal(clearApproach({ ...desk, x: desk.x + 1.5 }, desk, w.solids), true);
});

test("a live change preserves walking, flight through a jump, the car and the current tread", () => {
  const build = (n) => createPlatformWorld({ theme: "studio", dimension: "3d", destinations: destinations(n) });
  const full = build(10), small = build(2);
  const step = (p, world, input) => stepPlayer(p, input, world, 1 / 120, { platform: true, side: true });
  const p = { ...createPlayer({ x: 2.7, yaw: -1.3 }), grounded: true };
  for (const input of [{ x: 1 }, { jump: true }, { x: -1 }]) {
    step(p, full, input);
    const snapshot = { ...p };
    reconcilePlayer(p, full, small, "removed");
    assert.deepEqual(p, snapshot);
  }
  for (const id of ["stairs/up", "lift"]) {
    const portal = full.portals.find((item) => item.id === id);
    const rider = { ...createPlayer(portal), grounded: true };
    for (let t = 0; t < (id === "lift" ? 60 : 180); t++) step(rider, full, { up: !t });
    const prev = structuredClone(rider);
    reconcilePlayer(rider, full, small, "removed");
    assert.equal(rider.y, prev.y);
    if (id === "lift") assert.deepEqual(rider, prev);
    else assert.ok(Math.abs(rider.x - small.stair.topX - (prev.x - full.stair.topX)) < 1e-6);
    for (let t = 0; t < 720; t++) assert.equal(step(rider, small, {}), false);
    assert.equal(rider.y, small.stair.rise);
    assert.ok(rider.grounded);
  }
});
