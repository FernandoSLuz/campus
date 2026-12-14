import test from "node:test";
import assert from "node:assert/strict";
import { createExploreWorld } from "../pagina/play-explore.js";
import { createPlayer, stepPlayer } from "../pagina/play-physics.js";
import { createPlatformWorld } from "../pagina/play-platform.js";
import { createSignAtlas } from "../pagina/play-world-art.js";
import { ringedWorld, stationStars } from "../pagina/orbital-horizon.js";

const themes = ["studio", "orbital"];
const dimensions = ["2d", "3d"];
const counts = [1, 5, 10];
const kinds = ["travel", "room", "provider", "archive", "request", "usage"];
const RADIUS = 0.33;
const HEIGHT = 1.75;
const MAX_JUMP_HEIGHT = (8.6 ** 2) / (2 * 21);
const MAX_JUMP_GAP = 7.6 * ((2 * 8.6) / 21) + 0.25;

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

function gapBetween(a, b) {
  const x = Math.max(0, a.minX - b.maxX, b.minX - a.maxX);
  const z = Math.max(0, a.minZ - b.maxZ, b.minZ - a.maxZ);
  return Math.hypot(x, z);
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

test("platform worlds keep anchors on platforms and jumps feasible both ways", () => {
  for (const theme of themes) for (const dimension of dimensions) for (const count of counts) {
    const world = createPlatformWorld({ theme, dimension, destinations: destinations(count) });
    assert.equal(world.anchors.length, count, `${theme}/${dimension}/${count} anchors`);
    const platforms = world.anchors.map((anchor) => {
      if (dimension === "2d") assert.equal(anchor.z, 0, `${theme}/${count}: 2D anchor depth`);
      const surface = nearestSurface(world, anchor);
      assert(surface, `${theme}/${dimension}/${count}: anchor off platform`);
      for (const solid of world.solids) assert(!overlaps(solid, anchor), `${theme}/${dimension}: solid overlaps anchor`);
      return surface;
    });
    assert(nearestSurface(world, world.spawn), `${theme}/${dimension}: spawn platform`);
    for (const solid of world.solids) assert(!overlaps(solid, world.spawn), `${theme}/${dimension}: solid overlaps spawn`);
    for (let i = 1; i < platforms.length; i += 1) {
      const previous = platforms[i - 1];
      const current = platforms[i];
      assert(gapBetween(previous, current) <= MAX_JUMP_GAP, `${theme}/${dimension}: jump gap`);
      assert(Math.abs(current.y - previous.y) <= MAX_JUMP_HEIGHT, `${theme}/${dimension}: jump rise`);
    }
    finiteGeometry(world.root);
  }
});

test("platform entrance reveals the atrium with a stable inside state", () => {
  const world = createPlatformWorld({ theme: "studio", dimension: "3d", destinations: destinations(6) });
  assert.equal(world.inside, false);
  assert.equal(world.cutaway.name, "platform-entry-cutaway");
  const before = world.cutaway.position.y;
  const entryX = world.anchors[1].x - 2.45;
  assert.equal(world.updateCutaway({ x: entryX }), false);
  assert.ok(world.cutaway.position.y > before);
  assert.equal(world.updateCutaway({ x: world.anchors[1].x }), true);
  assert.equal(world.inside, true);
  assert.equal(world.cutaway.visible, false);
  assert.equal(world.cutaway.children.length, 1);
  assert.equal(world.updateCutaway(world.spawn), false);
  assert.equal(world.cutaway.visible, true);
});

test("every checkpoint is reachable in both directions at walking speed", () => {
  for (const dimension of dimensions) {
    const world = createPlatformWorld({ theme: "studio", dimension, destinations: destinations(10) });
    const side = dimension === "2d";
    // Run the real physics controller at the game's substep rate. When the
    // next landing is behind the desk, steer into depth after clearing it.
    for (const [i, start] of world.anchors.entries()) for (const offset of [-1, 1]) {
      const end = world.anchors[i + offset];
      if (!end) continue;
      const reached = [0, 20, 40].some((delay) => {
        const player = createPlayer(start);
        player.grounded = true;
        for (let frame = 0; frame < 160; frame++) {
          const dx = end.x - player.x, dz = end.z - player.z;
          const x = Math.abs(dx) > .45 ? Math.sign(dx) : 0;
          const z = frame >= 13 + delay && Math.abs(dz) > .25 ? Math.sign(dz) : 0;
          stepPlayer(player, { x, z, jump: frame === 13 }, world, 1 / 120, { platform: true, side });
          if (frame > 27 && player.grounded) {
            return player.y === end.y && Math.hypot(end.x - player.x, end.z - player.z) < 1.7;
          }
        }
        return false;
      });
      assert.ok(reached, `${dimension} from ${i} to ${i + offset}`);
    }
  }
});

test("the side route has continuous stairs in both directions, even at sprint speed", () => {
  for (const theme of themes) for (const run of [false, true]) for (const direction of [-1, 1]) {
    const world = createPlatformWorld({ theme, dimension: "2d", destinations: destinations(10) });
    const player = createPlayer(direction < 0 ? world.anchors.at(-1) : world.spawn);
    player.grounded = true;
    const seen = new Set();
    for (let i = 0; i < 1300; i++) {
      const fell = stepPlayer(player, { x: direction, run }, world, 1 / 120, { platform: true, side: true });
      assert.ok(!fell);
      for (const { id, x, y } of world.anchors) {
        if (player.grounded && Math.abs(x - player.x) < .56 && Math.abs(y - player.y) < .001) seen.add(id);
      }
      if (direction > 0 ? player.x > world.anchors.at(-1).x + 1 : player.x < -.9) break;
    }
    assert.equal(seen.size, world.anchors.length, `${theme} ${direction} run=${run} · ${[...seen]}`);
  }
});

test("dropping from any mezzanine lands on a lower route with an exit", () => {
  for (const dimension of dimensions) for (const count of [4, 5, 6, 10]) {
    const world = createPlatformWorld({ theme: "studio", dimension, destinations: destinations(count) });
    const walk = world.surfaces.find((s) => s.concourse);
    assert.ok(walk);
    const side = dimension === "2d";
    for (const pad of world.surfaces.filter((s) => s.oneWay)) {
      const player = createPlayer({ x: (pad.minX + pad.maxX) / 2, y: pad.y, z: side ? 0 : (pad.minZ + pad.maxZ) / 2 + .45 });
      player.grounded = true;
      for (let i = 0; i < 120; i++) {
        assert.equal(stepPlayer(player, { jump: !i, down: !i }, world, 1 / 120, { platform: true, side }), false);
      }
      assert.ok(player.grounded && player.y === walk.y);
      assert.ok(pad.y - .31 > walk.y + HEIGHT);
    }
    const exit = world.anchors[2];
    const player = createPlayer({ x: walk.minX + .55, z: side ? 0 : -1.36, y: walk.y });
    player.grounded = true;
    for (let i = 0; i < 118; i++) {
      assert.equal(stepPlayer(player, { jump: !i, x: i < 66 ? -1 : 0 }, world, 1 / 120, { platform: true, side }), false);
    }
    assert.ok(player.grounded && player.y === exit.y, "can jump back to the west landing");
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

test("fast travel looks into the selected studio and partitions block walking", () => {
  const world = createExploreWorld({ theme: "studio", destinations: destinations(8) });
  for (const a of world.anchors.slice(1)) {
    const dx = a.labelX - a.x, dz = a.labelZ - a.z;
    assert.ok((Math.sin(a.yaw) * dx - Math.cos(a.yaw) * dz) / Math.hypot(dx, dz) > .95);
  }
  const player = createPlayer({ x: -4.52, z: 1.21 });
  for (let i = 0; i < 60; i++) stepPlayer(player, { z: 1 }, world, 1 / 120);
  assert.ok(player.z <= 1.29);
});

test("every street connects to the last landing, even with one room or a top-floor exit", () => {
  for (const dimension of dimensions) for (let n = 1; n <= 10; n++) {
    const campus = { currentEnvironment: "a", environments: ["a","b","c"].map((id) => ({
      id, key: "environment/" + id, label: id, floorCount: 1, floors: [],
    })) };
    const world = createPlatformWorld({ theme: "studio", dimension, destinations: destinations(n), campus });
    const last = world.anchors.at(-1);
    const exit = nearestSurface(world, last);
    const route = [exit, ...world.surfaces.filter((s) => s.minX > exit.minX && s !== exit).sort((a,b) => a.minX - b.minX)];
    assert.equal(world.portals.filter((p) => p.kind === "environment").length, 2);
    for (const entrance of world.portals.filter((p) => p.kind === "environment")) {
      assert.ok(nearestSurface(world, entrance));
      assert.ok(world.solids.every((s) => !overlaps(s, entrance)));
    }
    for (let i = 1; i < route.length; i++) {
      const before = route[i - 1], step = route[i];
      assert.ok(gapBetween(before, step) < 1, `${dimension} ${n} jumpable street gap`);
      assert.ok(Math.abs(before.y - step.y) < 1.6, `${dimension} ${n} reversible exit`);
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
