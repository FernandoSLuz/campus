import test from "node:test";
import assert from "node:assert/strict";
import { cameraDistance, createPlayer, stepPlayer } from "../pagina/play-physics.js";

const floor = (minX = -20, maxX = 20, minZ = -20, maxZ = 20, y = 0) => ({ minX, maxX, minZ, maxZ, y });
const world = (surfaces = [floor()], solids = [], fallY = -8) => ({ surfaces, solids, fallY });

test("walk accelerates, caps at run speed, and stops with responsive friction", () => {
  const player = createPlayer({ y: 0 });
  stepPlayer(player, { x: 0, z: 0 }, world(), 0.016);
  assert.equal(player.grounded, true);
  for (let i = 0; i < 60; i++) stepPlayer(player, { x: 1, z: 0, run: true }, world(), 0.08);
  assert.ok(player.vx <= 7.6 + 1e-9);
  assert.ok(player.vx > 7.4);
  stepPlayer(player, { x: 0, z: 0 }, world(), 0.08);
  assert.ok(player.vx < 7.6);
});

test("2D side mode locks depth even when the input asks for depth", () => {
  const player = createPlayer({ y: 0, z: 4 });
  stepPlayer(player, { x: 0, z: 1 }, world(), 0.08, { platform: true, side: true });
  assert.equal(player.z, 0);
  assert.equal(player.vz, 0);
});

test("explore mode clamps a capsule inside its only walkable rectangle", () => {
  const surface = floor(-1, 1, -1, 1);
  const player = createPlayer({ x: 0, y: 0, z: 0 });
  for (let i = 0; i < 30; i++) stepPlayer(player, { x: 1, z: 1, run: true }, world([surface], [], -100), 0.08);
  assert.ok(player.x <= 1 - 0.33 + 1e-9);
  assert.ok(player.z <= 1 - 0.33 + 1e-9);
  assert.equal(player.y, 0);
});

test("jump is buffered and coyote time permits a jump just after leaving a ledge", () => {
  const ledge = floor(-2, 2, -2, 2, 0);
  const player = createPlayer({ x: 1.5, y: 0, z: 0 });
  stepPlayer(player, {}, world([ledge]), 0.016, { platform: true });
  assert.equal(player.grounded, true);
  // Walk beyond the ledge, then press jump on the grace frame.
  for (let i = 0; i < 3; i++) stepPlayer(player, { x: 1 }, world([ledge]), 0.08, { platform: true });
  assert.equal(player.grounded, false);
  stepPlayer(player, { x: 0, jump: true }, world([ledge]), 0.016, { platform: true });
  assert.ok(player.vy > 8);
  assert.equal(player.jumpBuffer, 0);
});

test("jump input is buffered until a landing and cannot jump in explore mode", () => {
  const player = createPlayer({ y: 3 });
  for (let i = 0; i < 60 && !player.grounded; i++) stepPlayer(player, {}, world(), 0.016, { platform: true });
  stepPlayer(player, { jump: true }, world(), 0.016, { platform: true });
  assert.ok(player.vy > 8);
  player.vy = -1;
  for (let i = 0; i < 20 && !player.grounded; i++) stepPlayer(player, {}, world(), 0.016, { platform: true });
  assert.equal(player.grounded, true);
  assert.equal(player.y, 0);
  stepPlayer(player, { jump: true }, world(), 0.016, { platform: false });
  assert.equal(player.vy, 0);
});

test("landing chooses an overlapping platform up to 0.55m above the feet", () => {
  const lower = floor(-4, 4, -4, 4, 0);
  const upper = floor(-2, 2, -2, 2, 0.4);
  const player = createPlayer({ x: 0, y: 0 });
  stepPlayer(player, {}, world([lower]), 0.016, { platform: true });
  stepPlayer(player, {}, world([lower, upper]), 0.016, { platform: true });
  assert.equal(player.grounded, true);
  assert.equal(player.y, 0.4);
});

test("solid walls stop the player without allowing tunnelling", () => {
  const wall = { minX: 1, maxX: 2, minY: 0, maxY: 3, minZ: -2, maxZ: 2 };
  const player = createPlayer({ y: 0, z: 0 });
  for (let i = 0; i < 30; i++) stepPlayer(player, { x: 1, run: true }, world([floor(-20, 20, -20, 20)], [wall]), 0.08);
  assert.ok(player.x <= 1 - 0.33 + 1e-6);
  assert.equal(player.vx, 0);
});

test("falling below fallY reports respawn without mutating the checkpoint", () => {
  const player = createPlayer({ y: 2 });
  const fell = stepPlayer(player, {}, world([], [], 0), 0.08, { platform: true });
  assert.equal(fell, false);
  for (let i = 0; i < 20 && !stepPlayer(player, {}, world([], [], 0), 0.08, { platform: true }); i++);
  assert.ok(player.y < 0);
});

test("camera distance stops before an expanded solid and handles parallel rays", () => {
  const box = { minX: -1, maxX: 1, minY: -1, maxY: 1, minZ: -5, maxZ: -4 };
  assert.ok(cameraDistance({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 }, 10, [box]) < 4);
  assert.equal(cameraDistance({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, 10, [box]), 10);
  assert.equal(cameraDistance({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, 10, [box]), 10);
});
