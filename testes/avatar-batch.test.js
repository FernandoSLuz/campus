import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createAvatar, createBatchedAvatar } from "../pagina/play-avatar.js";
import { buildingPlan } from "../pagina/play-boulevard.js";

for (const theme of ["studio", "orbital"]) {
  test(`${theme} single avatar draw preserves positions, normals and colours through each pose`, () => {
    const original = createAvatar({ theme }), batch = createBatchedAvatar({ theme });
    const parts = [], draws = [];
    original.root.traverse(o => { if (o.isMesh) parts.push(o); });
    batch.root.traverse(o => { if (o.isMesh) draws.push(o); });
    assert.equal(draws.length, 1);
    const mesh = draws[0], { geometry } = mesh;
    const { position, normal, color } = geometry.attributes;
    assert.equal(geometry.index.count, parts.reduce((n, p) => n + p.geometry.index.count, 0));
    assert.equal(geometry.groups.length, 0);
    const { stair } = buildingPlan([{ kind: "travel" }], 0);
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    let time = 0;
    for (const state of [{}, { speed: 1.4 }, { speed: 4.8 }, { speed: 7.6 },
      { grounded: false, verticalVelocity: 5 }, { grounded: false, verticalVelocity: -3 },
      { stairs: stair, trip: { step: 2.31, ascending: true } },
      { stairs: stair, trip: { step: 5.87, ascending: false } }, {}]) {
      time += .06;
      for (const avatar of [original, batch]) {
        avatar.root.position.set(1, 2, -4);
        avatar.root.rotation.y = 1.2 * time;
        avatar.animate({ ...state, time });
        avatar.root.updateMatrixWorld(true);
      }
      let k = 0, error = 0;
      for (const part of parts) {
        const src = part.geometry.attributes;
        for (let i = 0; i < src.position.count; i++, k++) {
          a.fromBufferAttribute(src.position, i).applyMatrix4(part.matrixWorld);
          b.fromBufferAttribute(position, k);
          assert.ok(geometry.boundingSphere.containsPoint(b) && geometry.boundingBox.containsPoint(b));
          error = Math.max(error, a.distanceTo(b.applyMatrix4(mesh.matrixWorld)));
          a.fromBufferAttribute(src.normal, i).transformDirection(part.matrixWorld);
          b.fromBufferAttribute(normal, k).transformDirection(mesh.matrixWorld);
          error = Math.max(error, a.distanceTo(b));
          if (time === .06) assert.ok(a.fromBufferAttribute(src.color, i).equals(b.fromBufferAttribute(color, k)));
        }
      }
      assert.equal(k, position.count);
      assert.ok(error < 1e-6, `maximum discrepancy ${error}`);
    }
    const torsoStart = 3 * (position.count - parts.at(-1).geometry.attributes.position.count);
    for (const attribute of [position, normal]) {
      assert.ok(attribute.updateRanges.length > 0 && attribute.updateRanges.length <= 4);
      assert.ok(attribute.updateRanges.every(range => range.start + range.count <= torsoStart));
      attribute.clearUpdateRanges();
    }
    const versions = [position.version, normal.version];
    batch.animate({ time: 1 });
    assert.deepEqual([position.version, normal.version], versions, "no upload while stationary");
    assert.equal(position.updateRanges.length + normal.updateRanges.length, 0);
    assert.equal(color.version + geometry.index.version, 0);
  });
}
