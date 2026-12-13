import test from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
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
  test(`${theme} uses a bounded number of rigid character batches`, () => {
    const avatar = createAvatar({ theme });
    let count = 0;
    avatar.root.traverse((part) => { if (part.isMesh) count++; });
    assert.ok(count >= 5 && count <= 7);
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
    ship.root.updateMatrixWorld();
    for (const part of parts) assert.ok(part.matrixWorld.elements.every(Number.isFinite));
  });
}
