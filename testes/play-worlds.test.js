import test from "node:test";
import assert from "node:assert/strict";
import { createExploreWorld } from "../pagina/play-explore.js";
import { createPlayer, stepPlayer } from "../pagina/play-physics.js";
import { createPlatformWorld } from "../pagina/play-platform.js";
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
