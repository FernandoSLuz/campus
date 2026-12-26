import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createBatchedAvatar } from "../pagina/play-avatar.js";
import { createSurfaces } from "../pagina/surfaces.js";
import { pincel } from "../pacotes/base/kit.js";
import { desenharPessoa as employee } from "../pacotes/escritorio-facetado/gente.js";
import { desenharPessoa as robot } from "../pacotes/estacao-orbital/gente.js";
import { modelador as studioBuilder } from "../pacotes/escritorio-facetado/formas.js";
import { modelador as orbitalBuilder } from "../pacotes/estacao-orbital/formas.js";

for (const [theme, draw, builder] of [["studio", employee, studioBuilder], ["orbital", robot, orbitalBuilder]]) {
  test(`${theme} rider stays on the seat, reaches the rail and returns to the exact walking rig`, () => {
    const avatar = createBatchedAvatar({ theme });
    const body = avatar.root.children[0], mesh = body.children[0];
    const { position, finish } = mesh.geometry.attributes;
    const standing = position.array.slice();
    const surfaces = createSurfaces({ theme, mode: "explore" });
    surfaces.prepare(avatar.root);
    const shader = { ...THREE.ShaderLib.standard };
    mesh.material.onBeforeCompile(shader);
    assert.match(shader.vertexShader, /vFinish = finish/);
    assert.match(shader.fragmentShader, /vFinish\.x/);
    assert.equal(finish.count, position.count);
    assert.ok(finish.normalized);
    avatar.seat(true);
    const version = position.version;
    avatar.animate({ time: 2, speed: 7 });
    avatar.seat(true);
    assert.equal(position.version, version);
    avatar.root.updateMatrixWorld(true);
    const p = new THREE.Vector3();
    let floor = Infinity, toes = -Infinity, left = Infinity, right = Infinity;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      floor = Math.min(floor, p.y);
      if (p.y < -.28) toes = Math.max(toes, p.z);
      const distance = Math.hypot(p.y - .396, p.z - .408);
      if (p.x < -.21) left = Math.min(left, distance);
      if (p.x > .21) right = Math.min(right, distance);
    }
    assert.ok(Math.abs(floor + .396) < .002, `foot plane ${floor}`);
    assert.ok(toes > .54 && toes < .61);
    assert.ok(left < .04 && right < .04, `hands ${left}, ${right}`);
    avatar.seat(false);
    avatar.root.updateMatrixWorld(true);
    assert.deepEqual(position.array, standing);
    assert.ok(Math.abs(new THREE.Box3().setFromObject(avatar.root, true).min.y) < 1e-5);
    surfaces.dispose();
  });

  test(`${theme} repeated miniatures keep their appearance across poses and deterministic rebuilds`, () => {
    function actor(key, pose, simples) {
      const model = builder(pincel());
      draw(model, { aparencia: key, s: 1, rotY: 0, cabeloTipo: "bone", tipo: "subagente" },
        { pose, simples, sentado: true }, { y: 0 });
      return model.p.malha().geometry.attributes;
    }
    const a = actor("sub-a", "digitando", false);
    const b = actor("sub-b", "digitando", false);
    const same = actor("sub-a", "digitando", false);
    const light = actor("sub-a", "digitando", true);
    assert.deepEqual(a.position.array, same.position.array);
    assert.deepEqual(a.color.array, same.color.array);
    assert.notDeepEqual(a.position.array, b.position.array);
    assert.ok(a.position.count < 3 * 1450);
    assert.ok(light.position.count < 3 * 265);
    assert.notDeepEqual(a.position.array, actor("sub-a", "dormindo", false).position.array);
  });
}
