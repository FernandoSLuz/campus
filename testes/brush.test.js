import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, IcosahedronGeometry, Matrix4 } from "three";
import { pincel, sombra } from "../pacotes/base/kit.js";

test("the brush transforms separate copies and preserves the source geometry", () => {
  for (const shape of [new BoxGeometry(1, 2, 3), new IcosahedronGeometry(1, 1)]) {
    const reference = shape.index ? shape.toNonIndexed() : shape.clone();
    const original = shape.attributes.position.array.slice();
    const normals = shape.attributes.normal.array.slice();
    const brush = pincel({ suave: true });
    brush.geometria(shape, "#57849c", { x: 4, escala: [2, 1, .75] });
    brush.geometria(shape, "#57849c");
    const { geometry } = brush.malha();
    const first = reference.clone().applyMatrix4(new Matrix4().makeScale(2, 1, .75).setPosition(4, 0, 0));
    for (const key of ["position", "normal"]) {
      const a = first.attributes[key].array, b = reference.attributes[key].array;
      assert.deepEqual(geometry.attributes[key].array, new Float32Array([...a, ...b]));
    }
    assert.deepEqual(shape.attributes.position.array, original);
    assert.deepEqual(shape.attributes.normal.array, normals);
    assert.equal(geometry.hasAttribute("uv"), false);
  }
});

test("equal shadows reuse a gradient while keeping independent texture lifetimes", (t) => {
  const original = globalThis.document;
  t.after(() => {
    if (original === undefined) delete globalThis.document;
    else globalThis.document = original;
  });
  globalThis.document = { createElement: () => ({
    getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
  }) };
  const map = (alpha, w) => sombra(w, 1, { opacidade: alpha }).material.map;
  const a = map(.28, 2), b = map(.28, 4);
  assert.notEqual(a, b);
  assert.equal(a.image, b.image);
  assert.notEqual(a.image, map(.42, 2).image);
  let released = false;
  b.addEventListener("dispose", () => { released = true; });
  a.dispose();
  assert.equal(released, false);
});
