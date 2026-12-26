import test from "node:test";
import assert from "node:assert/strict";
import { chartPose, moveChart, starMap } from "../pagina/star-map.js";
import { glide, ligarGestos } from "../pagina/orbita.js";

const home = { x: 0, y: 0, span: 1 };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

// Pointer timestamps are in CSS milliseconds. Supplying them explicitly
// lets the same drag be replayed on slow machines without timing thresholds.
function screen() {
  const events = new Map();
  return {
    clientWidth: 390, clientHeight: 522, dataset: {},
    getBoundingClientRect() { return { left: 0, top: 100, width: 390, height: 522 }; },
    addEventListener(type, f) { events.set(type, f); },
    send(type, clientX, timeStamp, pointerId = 1, button = 0) {
      events.get(type)({ type, pointerId, clientX, clientY: 361, timeStamp, button, shiftKey: false });
    },
  };
}

test("the zoom anchor stays under the cursor through the entire easing curve, including near the edge", () => {
  const anchor = { x: .46, y: -.34 };
  const target = moveChart(home, anchor, anchor, .5);
  let last = 1;
  for (const t of [-1, 0, .25, .5, .75, 1, 2]) {
    const v = chartPose(home, target, t);
    assert.ok(v.span <= last && v.span >= target.span);
    last = v.span;
    close(v.x + anchor.x * v.span, anchor.x);
    close(v.y + anchor.y * v.span, anchor.y);
  }
  close(last, target.span);
  const edge = moveChart(target, anchor, { x: -4, y: 3 }, 1e-6);
  assert.ok(edge.span > 0);
  close(edge.x + edge.span / 2, .5);
  close(edge.y - edge.span / 2, -.5);
  const reset = moveChart(edge, anchor, anchor, 1e6);
  close(reset.x, 0);
  close(reset.y, 0);
  close(reset.span, 1);
});

test("pinch can turn into a one-finger pan without selecting a planet and a new tap is still available", () => {
  const canvas = screen();
  const chart = starMap(canvas, { active: () => true, animate: () => false, wake() {} });
  canvas.send("pointerdown", 145, 0);
  canvas.send("pointerdown", 245, 1, 2);
  canvas.send("pointermove", 95, 10);
  canvas.send("pointermove", 295, 15, 2);
  close(chart.pose.span, .5);
  close(chart.pose.x, 0);
  assert.ok(chart.moving);
  canvas.send("pointerup", 295, 20, 2);
  canvas.send("pointermove", 134, 25);
  close(chart.pose.x, -.05);
  canvas.send("pointerup", 134, 30);
  assert.ok(!chart.moving && chart.consumed);
  canvas.send("pointerdown", 100, 40);
  canvas.send("pointerup", 101, 50);
  assert.ok(!chart.consumed);
  assert.equal(chart.target({ x: 90, y: 270, node: { id: "demo" } }, 390, 522), false);
  chart.zoom(0);
  assert.deepEqual(chart.pose, home);
});

test("a chart flight resolves once and a competing gesture cancels the pending visit", () => {
  const canvas = screen();
  const chart = starMap(canvas, { active: () => true, animate: () => true, wake() {} });
  const visit = () => chart.target({ x: 125, y: 185, node: { id: "demo" } }, 390, 522);
  assert.ok(visit());
  canvas.send("pointerdown", 45, 0);
  assert.equal(chart.step(Infinity), undefined);
  chart.reset();
  assert.ok(visit());
  assert.equal(chart.step(Infinity), "demo");
  assert.equal(chart.step(Infinity), undefined);
  assert.ok(!chart.moving);
});

test("inertia is bounded by the narrow edge and only follows a recent, deliberate drag", () => {
  for (const vx of [0, .09, NaN, Infinity]) assert.equal(glide(vx, 0, 390, 522), null);
  const fast = glide(-80, 60, 844, 390);
  assert.ok(fast.duration > 0 && fast.duration < 350);
  assert.ok(Math.hypot(fast.dx, fast.dy) < 390 / 3);
  close(fast.dx / fast.dy, -4 / 3);
  const canvas = screen();
  const coast = [];
  ligarGestos(canvas, { mover() {}, orbitar() {}, solto: (v, turn) => coast.push({ v, turn }),
    selecionar: () => assert.fail("drag became a click") });
  function drag(type, endTime, button) {
    canvas.send("pointerdown", 140, 0, 1, button);
    canvas.send("pointermove", 165, 16);
    canvas.send("pointermove", 194, 32);
    canvas.send(type, 194, endTime);
  }
  drag("pointercancel", 40, 0);
  drag("pointerup", 200, 0);
  drag("pointerup", 40, 0);
  drag("pointerup", 40, 2);
  assert.deepEqual(coast.map(c => c.turn), [false, true]);
  for (const { v } of coast) assert.ok(v.dx > 0 && v.dy === 0);
});
