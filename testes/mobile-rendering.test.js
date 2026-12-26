import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Scene, Vector3 } from "three";
import { sky } from "../pagina/flight-sky.js";
import { createSkyDome } from "../pagina/play-world-art.js";
import { SHIP_RADIUS } from "../pagina/flight-pilot.js";
import { createShip } from "../pagina/flight-ship.js";
import { HEIGHT, RADIUS } from "../pagina/play-physics.js";
import { createAvatar } from "../pagina/play-avatar.js";
import { buildingPlan } from "../pagina/play-boulevard.js";
import { movementBudget } from "../pagina/perfil.js";

test("sky shading follows solid geometry and leaves depth intact for glass and halos", () => {
  for (const theme of ["studio", "orbital"]) {
    const scene = new Scene();
    const background = sky(null, scene, theme);
    const dome = createSkyDome(theme);
    try {
      const flight = scene.children.find((child) => child.isMesh);
      for (const mesh of [dome, flight]) {
        assert.ok(mesh.renderOrder > 6, "draw after buildings, hull and cockpit displays");
        assert.ok(mesh.material.depthTest);
        assert.equal(mesh.material.depthWrite, false);
        assert.equal(mesh.material.transparent, false);
        assert.equal(mesh.frustumCulled, false);
      }
    } finally {
      dome.geometry.dispose();
      dome.material.dispose();
      background.dispose();
    }
  }
});

test("a sustained slowdown reduces larger buffers once, then restores them at rest", () => {
  const draw = movementBudget(false);
  const move = (ms) => draw(820, 650, 1, true, true, ms);
  for (const ms of [0, 39, 16, 32, 32]) assert.equal(move(ms), 1);
  for (const ms of [32, 16, 16, 42]) assert.equal(move(ms), .8);
  assert.equal(draw(820, 650, 1, true, false, 17), 1);
  assert.equal(move(32), 1);
  assert.equal(move(32), 1);
  assert.equal(move(0), 1, "a pause starts a fresh gesture");
  assert.equal(move(32), 1);
});

test("a hardware phone keeps full detail at 30 Hz and sheds work only after sustained stalls", () => {
  const draw = movementBudget(false);
  const move = ms => draw(390, 523, 1, true, true, ms);
  for (const ms of [0, 17, 42, 42, 42, 63, 16, 61, 49]) assert.equal(move(ms), 1);
  for (const ms of [66, 16, 32, 51]) assert.equal(move(ms), .8);
  assert.equal(draw(390, 523, 1, true, false, 16), 1);
  assert.equal(move(16), 1);
});

test("software WebGL responds to real frame pressure even in a phone-sized viewport", () => {
  for (const light of [true, false]) {
    const draw = movementBudget(true);
    const move = ms => draw(390, 523, 1, light, true, ms);
    for (const ms of [0, 33, 16, 45, 500, 33, 50]) assert.equal(move(ms), 1);
    for (const ms of [34, 17, 50]) assert.equal(move(ms), light ? .8 : 1);
    assert.equal(draw(390, 523, 1, light, false, 33), 1);
    for (const ms of [0, 51, 51, 51, 35]) assert.equal(draw(320, 352, 1, light, true, ms), 1);
  }
});

for (const theme of ["studio", "orbital"]) {
  test(`${theme} articulates the limbs in five batches and keeps a foot planted`, () => {
    const avatar = createAvatar({ theme });
    const restBox = new Box3().setFromObject(avatar.root, true);
    assert.ok(Math.max(-restBox.min.x, restBox.max.x) <= RADIUS);
    assert.ok(restBox.max.y <= HEIGHT);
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
      assert.ok(bounds.max.y > 1.5 && bounds.max.y < HEIGHT);
    }
    assert.equal(limbs.length, 4);
    for (const attr of vertices) assert.ok(attr.version > 20);
    avatar.animate({ time: 2, speed: 0 });
    for (const i of [0, 1]) assert.deepEqual(vertices[i].array, rest[i], "knees return to the rest pose without drift");
  });

  test(`${theme} flight keeps the hull and glazing closed with one shared exhaust draw`, () => {
    const ship = createShip({ theme });
    const parts = [];
    const a = new Vector3(), b = new Vector3(), c = new Vector3();
    ship.root.traverse((part) => {
      if (!part.isMesh) return;
      parts.push(part);
      const source = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
      const positions = source.attributes.position;
      const edges = new Map();
      for (let i = 0; i < positions.count; i += 3) {
        a.fromBufferAttribute(positions, i);
        b.fromBufferAttribute(positions, i + 1);
        c.fromBufferAttribute(positions, i + 2);
        if (!part.material.transparent) {
          for (const v of [a, b, c]) {
            const sweptZ = v.z + Math.max(0, Math.abs(v.x) - .88) * .26;
            assert.ok(Math.hypot(v.x, v.y, sweptZ) * .92 <= SHIP_RADIUS, "boost stays in the flight envelope");
          }
          const keys = [a, b, c].map((v) => v.toArray().join(","));
          for (let edge = 0; edge < 3; edge++) {
            const from = keys[edge], to = keys[(edge + 1) % 3];
            const key = from < to ? `${from}/${to}` : `${to}/${from}`;
            edges.set(key, (edges.get(key) ?? 0) + (from < to ? 1 : -1));
          }
        }
        const area = a.sub(c).cross(b.sub(c)).lengthSq();
        assert.ok(Number.isFinite(area) && area > 0);
      }
      for (const [edge, winding] of edges) assert.equal(winding, 0, `open or inverted rim at ${edge}`);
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

test("on both stair directions each boot clears every riser and a sole contacts the tread", () => {
  const { stair } = buildingPlan([{ kind: "travel" }], 0);
  const run = (stair.bottomX - stair.topX) / stair.steps;
  const rise = stair.rise / stair.steps;
  const v = new Vector3();
  for (const theme of ["studio", "orbital"]) for (const ascending of [true, false]) {
    const avatar = createAvatar({ theme });
    const feet = avatar.root.children[0].children.filter((a) => a.name.endsWith("boot")).map((pivot) => {
      const mesh = pivot.children[0], position = mesh.geometry.attributes.position;
      const sole = [];
      for (let i = 0; i < position.count; i++) if (position.getY(i) < -.776) sole.push(i);
      return { mesh, position, sole };
    });
    assert.equal(feet.length, 2);
    for (let frame = 0; frame < stair.steps * 20; frame++) {
      const step = frame / 20;
      avatar.animate({ stairs: stair, trip: { step, ascending } });
      avatar.root.updateMatrixWorld();
      let gap = Infinity;
      for (const { mesh, position, sole } of feet) {
        assert.ok(sole.length > 12);
        for (const i of sole) {
          v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
          const tread = Math.floor(step + v.z / run) + .5;
          const surface = Math.min(stair.steps, Math.max(0, tread));
          const stepY = (surface - step) * rise * (ascending ? 1 : -1);
          gap = Math.min(gap, v.y - stepY);
        }
      }
      assert.ok(gap >= -.001 && gap < .001, `${theme}, up=${ascending}, step=${step}, boot gap ${gap}`);
    }
  }
});

test("a planted foot stays in place through a walk, jog and sprint", () => {
  const point = new Vector3();
  for (const theme of ["studio", "orbital"]) for (const speed of [1.5, 4.8, 7.6]) {
    const avatar = createAvatar({ theme });
    const feet = avatar.root.children[0].children.filter((a) => a.name.endsWith("boot")).map((pivot) => {
      const mesh = pivot.children[0], attr = mesh.geometry.attributes.position;
      const sole = [];
      for (let i = 0; i < attr.count; i++) if (attr.getY(i) < -.879) sole.push(i);
      assert.ok(sole.length >= 12);
      return { mesh, attr, sole, planted: 0 };
    });
    assert.equal(feet.length, 2);
    for (let i = 0; i <= 240; i++) {
      const time = i / 120;
      avatar.root.position.z = speed * time;
      avatar.animate({ time, speed });
      avatar.root.updateMatrixWorld(true);
      for (const foot of feet) {
        const onFloor = foot.sole.every((index) =>
          Math.abs(point.fromBufferAttribute(foot.attr, index).applyMatrix4(foot.mesh.matrixWorld).y) < .0001);
        if (onFloor && foot.last != null) {
          assert.ok(Math.abs(foot.last - point.z) < .0004, `${theme} slips at ${speed} m/s on frame ${i}`);
          foot.planted++;
        }
        foot.last = onFloor ? point.z : null;
      }
    }
    assert.ok(feet.every((foot) => foot.planted > 36), "both feet take weight through the stride");
  }
});

test("a CPU renderer with consecutive long frames recovers during movement and restores a sharp idle frame", () => {
  const move = movementBudget(true);
  const frame = (dt, moving = true) => move(1050, 800, 1, false, moving, dt);
  for (const dt of [0, 460, 22, 390, 370]) assert.equal(frame(dt), 1);
  const scale = frame(410);
  assert.ok(scale >= .45 && scale * scale * 1050 * 800 < 300000);
  assert.equal(frame(17), scale);
  assert.equal(frame(0, false), 1);
  assert.equal(frame(450), 1);
  assert.equal(frame(2200), 1);
  assert.equal(frame(2100), scale, "very slow frames must not reset the counter");
  const device = movementBudget(false);
  for (const dt of [0, 350, 370, 400]) assert.equal(device(1050, 800, 1, false, true, dt), 1);
});
