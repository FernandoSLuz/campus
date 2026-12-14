import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Vector3 } from "three";
import { createShip } from "../pagina/flight-ship.js";
import { createAvatar } from "../pagina/play-avatar.js";
import { movementBudget } from "../pagina/perfil.js";

test("a sustained slowdown reduces mobile resolution once, then restores it at rest", () => {
  const draw = movementBudget(false);
  const move = (ms) => draw(390, 523, 1, true, true, ms);
  for (const ms of [0, 39, 16, 32, 32]) assert.equal(move(ms), 1);
  for (const ms of [32, 16, 16, 42]) assert.equal(move(ms), .8);
  assert.equal(draw(390, 523, 1, true, false, 17), 1);
  assert.equal(move(32), 1);
  assert.equal(move(32), 1);
  assert.equal(move(0), 1, "a pause starts a fresh gesture");
  assert.equal(move(32), 1);
});

for (const theme of ["studio", "orbital"]) {
  test(`${theme} articulates the limbs in five batches and keeps a foot planted`, () => {
    const avatar = createAvatar({ theme });
    let count = 0;
    avatar.root.traverse((part) => { if (part.isMesh) count++; });
    assert.equal(count, 5);
    const body = avatar.root.children[0];
    const limbs = body.children.filter((part) => part.isGroup);
    const vertices = limbs.map((limb) => limb.children[0].geometry.attributes.position);
    const rest = vertices.map((a) => a.array.slice());
    const bounds = new Box3();
    for (let i = 0; i < 84; i++) {
      avatar.animate({ time: i / 60, speed: i < 3 ? 0 : i < 44 ? 4.8 : 7.6 });
      bounds.setFromObject(avatar.root, true);
      assert.ok(Math.abs(bounds.min.y) < .001, "a grounded boot stays on the surface");
      assert.ok(bounds.max.y > 1.5 && bounds.max.y < 1.86);
    }
    assert.equal(limbs.length, 4);
    for (const attr of vertices) assert.ok(attr.version > 20);
    avatar.animate({ time: 2, speed: 0 });
    for (const i of [0, 1]) assert.deepEqual(vertices[i].array, rest[i], "knees return to the rest pose without drift");
  });

  test(`${theme} flight keeps one shared exhaust draw and no collapsed triangles`, () => {
    const ship = createShip({ theme });
    const parts = [];
    const a = new Vector3(), b = new Vector3(), c = new Vector3();
    ship.root.traverse((part) => {
      if (!part.isMesh) return;
      parts.push(part);
      const source = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
      const positions = source.attributes.position;
      for (let i = 0; i < positions.count; i += 3) {
        a.fromBufferAttribute(positions, i);
        b.fromBufferAttribute(positions, i + 1);
        c.fromBufferAttribute(positions, i + 2);
        const area = a.sub(c).cross(b.sub(c)).lengthSq();
        assert.ok(Number.isFinite(area) && area > 0);
      }
    });
    assert.equal(parts.length, 3);
    const plumes = parts.filter((part) => part.material.transparent);
    assert.equal(plumes.length, 1);
    ship.animate({ time: 0, throttle: 0, turn: 0, boost: false });
    const idle = plumes[0].scale.z;
    ship.animate({ time: 1, throttle: 1, turn: -1, boost: true });
    assert.ok(plumes[0].scale.z > idle);
    assert.equal(plumes[0].scale.x, 1, "boost keeps the exhaust aligned with the nozzles");
    ship.root.updateMatrixWorld();
    for (const part of parts) assert.ok(part.matrixWorld.elements.every(Number.isFinite));
  });

  test(`${theme} avatar keeps rounded authored surfaces in the same five draws`, () => {
    const avatar = createAvatar({ theme });
    const body = avatar.root.children[0];
    const arms = body.children.filter((part) => part.isGroup).slice(2);
    avatar.animate({ time: 1, speed: 0 });
    assert.ok(arms.every((arm) => Number.isFinite(arm.rotation.x)), "arm transforms remain finite");
    let meshes = 0;
    avatar.root.traverse((part) => {
      if (!part.isMesh) return;
      meshes += 1;
      if (!part.material.transparent) assert.equal(part.material.flatShading, false, "opaque character surfaces keep soft normals");
    });
    assert.equal(meshes, 5);
  });
}

test("short software camera movements keep full detail before sustained pressure", () => {
  const budget = movementBudget(true);
  const move = ms => budget(1100, 850, 1, false, true, ms);
  for (const ms of [0, 33, 17, 36, 31]) assert.equal(move(ms), 1);
  const sustained = move(32);
  assert.ok(sustained > .68 && sustained < .72);
  assert.equal(move(16), sustained);
  assert.equal(budget(1100, 850, 1, false, false, 0), 1);
});
