#!/usr/bin/env node
// Focused flight-mode contract test. The demo data is fictional and the test
// only uses the browser-facing directory, controls and scene measurements.
import assert from "node:assert/strict";
import { abrirNavegador } from "./navegador.mjs";

const nav = await abrirNavegador({
  forma: "real",
  caminho: "/?mode=flight&pack=orbital&motion=off",
  largura: 1400,
  altura: 900,
});

const game = "window.campus?.cena?.medidas()";
const read = (fn, ...args) => nav.avaliar(`(${fn})(...${JSON.stringify(args)})`);
const metrics = () => nav.avaliar(game);
const wait = (expression) => nav.esperarPor(expression, 12000);
const stopSelector = (id) => `[data-stop=${JSON.stringify(id)}]`;

async function key(code, key, virtual, type) {
  for (const phase of type ? [type] : ["rawKeyDown", "keyUp"]) {
    await nav.enviar("Input.dispatchKeyEvent", {
      type: phase,
      key,
      code,
      windowsVirtualKeyCode: virtual,
    });
  }
}

async function point(selector) {
  return read((s) => {
    const element = document.querySelector(s);
    if (!element) throw Error(`${s} is missing`);
    element.scrollIntoView({ block: "nearest" });
    const box = element.getBoundingClientRect();
    if (!box.width || !box.height) throw Error(`${s} is hidden`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }, selector);
}

async function click(selector, finger = false) {
  const pos = await point(selector);
  if (finger) {
    await nav.enviar("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...pos, id: 1 }] });
    await nav.enviar("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    return;
  }
  for (const type of ["mousePressed", "mouseReleased"]) {
    await nav.enviar("Input.dispatchMouseEvent", { type, ...pos, button: "left", clickCount: 1 });
  }
}

async function openTravel() {
  await click("#return-stop");
  await wait("document.querySelector('#travel[open]')");
  await wait("document.activeElement?.id === 'travel-query'");
}

async function travel(id) {
  await openTravel();
  const label = await read((wanted) => {
    while (!document.querySelector("#travel-more").hidden) document.querySelector("#travel-more").click();
    const button = document.querySelector(`[data-stop="${CSS.escape(wanted)}"]`);
    return button?.querySelector("bdi")?.textContent ?? null;
  }, id);
  assert.ok(label, `travel result for ${id}`);
  await nav.enviar("Input.insertText", { text: label });
  await wait(`document.querySelector(${JSON.stringify(stopSelector(id))})`);
  await click(stopSelector(id));
  await wait(`!document.querySelector('#travel[open]') && !${game}.coberta && ${game}.nearby === ${JSON.stringify(id)} && !document.getElementById("play-action").hidden && document.querySelector("#play-action bdi").textContent === ${JSON.stringify(label)}`);
}

function assertFlightMetrics(value) {
  assert.equal(value.mode, "flight");
  assert.equal(value.theme, "orbital");
  assert.ok(value.pilot && ["x", "z", "vx", "vz"].every((key) => Number.isFinite(value.pilot[key])));
  assert.ok(Number.isInteger(value.planetCount) && value.planetCount > 0);
  assert.ok(Number.isInteger(value.draws) && value.draws > 0);
  assert.equal(typeof value.overview, "boolean");
  assert.equal(typeof value.nearby, "string");
  assert.equal(typeof value.coberta, "boolean");
  assert.ok(Number.isInteger(value.calls) && value.calls >= 0);
}

try {
  await wait(`${game}?.mode === 'flight' && ${game}.theme === 'orbital' && ${game}.draws > 0`);
  const initial = await metrics();
  assertFlightMetrics(initial);
  assert.ok(initial.nearby.startsWith("planet/"));
  await read(() => campus.estado.fluxo.close());
  assert.equal(initial.planetCount, await read(() => campus.estado.mundo.ambientes.length));
  assert.ok(initial.calls <= 50);
  assert.equal(await read(() => !!document.querySelector("dialog[open]")), false, "flight starts without auto-opening a stop");

  assert.equal(initial.pulses, 0);

  await read(() => campus.cena.definirMovimento("vivo"));
  await wait(`${game}.pulses > 0`);
  await read(() => campus.cena.definirMovimento("parado"));
  await wait(`${game}.pulses === 0`);
  const idle = (await metrics()).draws;
  await read(() => new Promise((done) => setTimeout(() => done(true), 380)));
  assert.equal((await metrics()).draws, idle);

  // WASD and arrows move the ship; Shift is a measurable boost and Space is a brake.
  const start = initial.pilot;
  await read(() => document.querySelector("#tela").focus({ preventScroll: true }));
  await key("KeyW", "w", 87, "rawKeyDown");
  await wait(`${game}.pilot.vz < -0.05 || ${game}.pilot.z < ${start.z - 0.05}`);
  await key("KeyW", "w", 87, "keyUp");

  await key("ShiftLeft", "Shift", 16, "rawKeyDown");
  await key("ArrowRight", "ArrowRight", 39, "rawKeyDown");
  await wait(`${game}.pilot.vx > 10`);
  const boosted = (await metrics()).pilot;
  assert.ok(initial.systemCount > 1 && initial.orbitSize > initial.route.length);
  await read(() => {
    window.courseButton = document.querySelector(".flight-labels button[data-selected=true]");
    window.crossingLog = [];
    window.watchCrossing = () => {
      const m = campus.cena.medidas();
      const selected = document.querySelector(".flight-labels button[data-selected=true]");
      const pos = selected?.getBoundingClientRect();
      crossingLog.push({ same: courseButton === selected && !!pos?.width, builds: m.orbitBuilds,
        x: pos?.left, y: pos?.top, id: m.systemId });
      if (crossingLog.length < 240 && !window.finishedCrossing) requestAnimationFrame(watchCrossing);
    };
    watchCrossing();
  });
  await wait(`${game}.systemId !== ${JSON.stringify(initial.systemId)}`);
  const crossed = await metrics();
  assert.equal(crossed.orbitSize, initial.orbitSize);
  assert.equal(crossed.orbitBuilds, initial.orbitBuilds, "changing docking range must not replace the scene");
  assert.equal(crossed.selected, initial.selected);
  const crossing = await read(() => {
    window.finishedCrossing = true;
    watchCrossing();
    return crossingLog;
  });
  assert.ok(crossing.length >= 3 && new Set(crossing.map((s) => s.id)).size === 2);
  assert.ok(crossing.every((frame) => frame.same && frame.builds === initial.orbitBuilds &&
    frame.x === crossing[0].x && frame.y === crossing[0].y), "course stayed pinned across the boundary");
  console.log(`System crossing kept ${crossed.orbitSize} orbital bodies and one compass button across ${crossing.length} frames.`);
  await key("Space", " ", 32, "rawKeyDown");
  await wait(`${game}.pilot.vx === 0 && ${game}.pilot.vz === 0`);
  const held = (await metrics()).pilot;
  await read(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
  assert.deepEqual((await metrics()).pilot, held, "Brake overrides a held movement key and boost");
  await key("Space", " ", 32, "keyUp");
  await wait(`${game}.pilot.vx > .1`);
  await key("ArrowRight", "ArrowRight", 39, "keyUp");
  await key("ShiftLeft", "Shift", 16, "keyUp");
  assert.ok(boosted.vx > 9, "Shift changes flight speed");
  await key("Space", " ", 32);
  await wait(`${game}.pilot.vx === 0 && ${game}.pilot.vz === 0`);
  const braked = (await metrics()).pilot;
  assert.equal(braked.vx, 0);
  assert.equal(braked.vz, 0);

  // A selected provider is a persistent focus, even while the pilot moves or
  // switches between chase and cockpit views. This catches the old regression
  // where the HUD selection was replaced by the nearest body after a redraw.
  const providerId = initial.route.find((id) => id.startsWith("provider/"));
  assert.ok(providerId, "flight route exposes a provider target");
  await read((id) => campus.cena.verProvedor(id), providerId.slice("provider/".length));
  await wait(`${game}.selected === ${JSON.stringify(providerId)} && ${game}.nearby === ${JSON.stringify(providerId)}`);
  const marker = JSON.stringify(`.flight-labels button[data-body="${providerId}"]`);
  const visible = `document.querySelector(${marker})?.offsetWidth > 0`;
  await read(() => document.querySelector("#tela").focus({ preventScroll: true }));
  await key("KeyW", "w", 87, "rawKeyDown");
  await wait(`${game}.pilot.z !== ${JSON.stringify((await metrics()).pilot.z)}`);
  await key("KeyW", "w", 87, "keyUp");
  await key("KeyC", "c", 67);
  await wait(`${game}.cockpit === true && ${game}.selected === ${JSON.stringify(providerId)} && ${visible}`);
  await key("KeyC", "c", 67);
  await wait(`${game}.cockpit === false && ${game}.selected === ${JSON.stringify(providerId)} && ${visible}`);

  await key("Space", " ", 32);
  await wait(`${game}.pilot.vx === 0 && ${game}.pilot.vz === 0`);

  // C toggles Inside Cockpit <-> chase view; Q triggers a barrel roll.
  assert.equal(initial.cockpit, false);
  await key("KeyC", "c", 67);
  await wait(`${game}.cockpit === true`);
  await click("#flight-camera");
  await wait(`${game}.cockpit === false`);
  await key("KeyQ", "q", 81);
  await wait(`${game}.pilot.roll > 0`);

  // V toggles the overview. R opens the full chart from either view.
  const overview = initial.overview;
  await key("KeyV", "v", 86);
  await wait(`${game}.overview === ${!overview}`);
  await key("KeyV", "v", 86);
  await wait(`${game}.overview === ${overview}`);
  await key("KeyR", "r", 82);
  await wait("document.querySelector('#travel[open]') && document.activeElement.id === 'travel-query'");
  await key("Escape", "Escape", 27);
  await wait(`!${game}.coberta && !document.querySelector("dialog[open]")`);

  const ids = await read(() => {
    const world = campus.estado.mundo;
    return {
      environment: world.ambientes[0] && `planet/${world.ambientes[0].id}`,
      project: world.projetos[0] && `moon/${world.projetos[0].id}`,
      room: world.salas.find((room) => !room.arquivada && !room.pedido) && `room/${world.salas.find((room) => !room.arquivada && !room.pedido).id}`,
      provider: world.provedores[0] && `provider/${world.provedores[0].id}`,
    };
  });
  for (const id of Object.values(ids)) {
    assert.ok(id);
    await travel(id);
    assert.equal(await read(() => document.querySelector("dialog[open]")?.id ?? null), null);
    if (id === ids.environment || id === ids.project) {
      await click("#play-action");
      await wait('document.querySelector("#travel[open] .all-systems:not([hidden])")');
      await click(".all-systems");
      await wait('document.querySelector("#travel[open] .all-systems[hidden]")');
    } else {
      await key("Enter", "Enter", 13);
      if (id === ids.room) {
        await wait("document.querySelector('dialog.tl[open]')");
        assert.equal(await read(() => "room/" + campus.painel.sala()), id);
      } else await wait("document.querySelector('#uso[open]')");
    }
    await key("Escape", "Escape", 27);
    await wait(`!document.querySelector("dialog[open]") && !${game}.coberta`);
  }

  for (const id of ["archive", "usage"]) {
    await travel(id);
    await click("#play-action");
    await wait(`document.querySelector("#${id === "archive" ? "archive" : "uso"}[open]")`);
    await key("Escape", "Escape", 27);
    await wait(`!document.querySelector("dialog[open]") && !${game}.coberta`);
  }

  // A project archive belongs to that project even if another floor was selected.
  const project = await read(() => campus.estado.mundo.projetos.find((p) => p.arquivo > 0)?.id);
  assert.ok(project);
  await travel("archive/" + project);
  await click("#play-action");
  await wait("document.querySelector('#archive[open]')");
  assert.equal(await read(() => document.querySelector("#archive select").value), project);
  await key("Escape", "Escape", 27);
  await wait(`!${game}.coberta`);

  // A new snapshot must never leave an old screen action on the ship.
  await travel(ids.room);
  await read((target) => {
    const m = structuredClone(campus.estado.mundo);
    m.salas = m.salas.filter((s) => "room/" + s.id !== target);
    campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
  }, ids.room);
  await wait("document.getElementById('play-action').hidden");
  assert.notEqual((await metrics()).nearby, ids.room);
  await key("Enter", "Enter", 13);
  assert.equal(await read(() => !!document.querySelector("dialog[open]")), false);

  await nav.enviar("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
  await nav.enviar("Page.navigate", { url: new URL("/?mode=flight&pack=studio&motion=off", nav.url).href });
  await wait(`${game}?.theme === 'studio' && ${game}.draws > 0 && innerWidth === 390`);
  assert.equal(await read(() => document.documentElement.scrollWidth), 390);
  await click("#perspective", true);
  await wait(`${game}.overview && document.querySelectorAll(".flight-labels [data-kind=planet]").length >= 2`);
  const label = await read(() => document.querySelectorAll(".flight-labels button:not([hidden])")[1].dataset.body);
  await click(".flight-labels button:nth-child(2)", true);
  await wait(`!${game}.overview && ${game}.nearby === ${JSON.stringify(label)}`);
  const stick = await point("#move-stick");
  const beforeTouch = (await metrics()).pilot;
  await nav.enviar("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...stick, id: 1 }] });
  await nav.enviar("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: stick.x + 30, y: stick.y, id: 1 }] });
  await wait(`${game}.pilot.x !== ${beforeTouch.x} || ${game}.pilot.z !== ${beforeTouch.z}`);
  const brake = await point("#play-jump");
  const thumb = { x: stick.x + 30, y: stick.y, id: 1 };
  await nav.enviar("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [thumb, { ...brake, id: 2 }] });
  await wait(`${game}.pilot.vx === 0 && ${game}.pilot.vz === 0`);
  const stopped = (await metrics()).pilot;
  await nav.enviar("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...thumb, x: thumb.x + 6 }, { ...brake, id: 2 }] });
  await read(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));
  assert.deepEqual((await metrics()).pilot, stopped, "A second finger holds the brake while steering");
  await nav.enviar("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await checkInstruments();
  await crossingReplay();
  console.log("Flight passed metrics, keyboard movement/boost/brake, overview, star chart, directory travel, explicit action and mobile touch.");
} catch (error) {
  console.error(await metrics().catch(() => null));
  throw error;
} finally {
  await nav.fechar();
}

// With ambient movement disabled, looking up changes neither heading
// nor engine speed. Check the projected instrument itself in a real canvas.
async function checkInstruments() {
  const result = await read(async () => {
    const { createCockpit } = await import("/flight-cockpit.js");
    const { PerspectiveCamera } = await import("three");
    const camera = new PerspectiveCamera(58, 1.5, .1, 420);
    const cockpit = createCockpit();
    try {
      const rig = cockpit.root.children[0];
      const projection = rig.children.find((m) => m.material.map && m.material.transparent).material.map;
      const panels = rig.children.find((m) => m.material.map && !m.material.transparent).material.map;
      const pilot = { x: 0, y: 0, z: 0, bank: 0, heading: 0, pitch: -.35 };
      function aim(aimY) {
        cockpit.update({ camera, width: 980, pilot, speed: 0, boost: false, rollAngle: 0, aimY, nodes: [] });
      }
      const pixels = () => projection.image.toDataURL();
      aim(0);
      const neutral = pixels(), generation = panels.version;
      aim(-.65);
      const deflected = pixels() !== neutral;
      for (let dy = -.65; Math.abs(dy) > .004; dy *= .86) aim(dy);
      aim(0);
      const centered = pixels() === neutral;
      pilot.pitch = -.15;
      aim(0);
      return { deflected, centered, tilted: pixels() !== neutral, keptPanels: generation === panels.version };
    } finally {
      cockpit.dispose();
    }
  });
  assert.deepEqual(result, { deflected: true, centered: true, tilted: true, keptPanels: true });
  console.log("The cockpit reticle and pitch respond with a frozen clock and leave the provider displays intact.");
}

// Reproduce an archive fly-by followed by a cockpit return leg. Drive the
// application at fixed time steps so short-lived labels fail deterministically
// even on a host where the software GPU only produces a few frames a second.
async function crossingReplay() {
  await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: false });
  await nav.enviar("Emulation.setDeviceMetricsOverride", { width: 1360, height: 681, mobile: false, deviceScaleFactor: 1 });
  const url = new URL("/?tool=demo&motion=off&mode=flight&pack=orbital&camera=chase", nav.url);
  await nav.enviar("Page.navigate", { url: url.href });
  await wait(`location.href === ${JSON.stringify(url.href)} && ${game}?.theme === "orbital" && ${game}.draws > 0`);
  await read(async () => {
    campus.estado.fluxo?.close();
    const canvas = document.querySelector("#tela");
    canvas.focus({ preventScroll: true });
    const native = requestAnimationFrame.bind(window), cancel = cancelAnimationFrame.bind(window);
    await new Promise((done) => native(() => native(done)));
    const pending = new Map();
    let token = 0, clock = performance.now();
    window.requestAnimationFrame = (work) => { pending.set(--token, work); return token; };
    window.cancelAnimationFrame = (id) => id < 0 ? pending.delete(id) : cancel(id);
    window.nextFlightFrame = () => new Promise((done) => native(() => {
      clock += 1000 / 24;
      const tasks = [...pending.values()];
      pending.clear();
      for (const task of tasks) task(clock);
      const { cockpit, selected, orbitSize, orbitBuilds, systemId } = campus.cena.medidas();
      const labels = [...document.querySelectorAll(".flight-labels button:not([hidden])")].map((el) => {
        const { left, right, top, bottom } = el.getBoundingClientRect();
        return { id: el.dataset.body, left, right, top, bottom };
      });
      done({ cockpit, selected, orbitSize, orbitBuilds, systemId, labels });
    }));
    const drag = { pointerType: "touch", bubbles: true, cancelable: true, pointerId: 9, button: 0, clientY: 360 };
    for (const type of ["pointerdown", "pointermove", "pointerup", "lostpointercapture"]) {
      canvas.dispatchEvent(new PointerEvent(type, { ...drag, clientX: type === "pointermove" ? 671 : 420 }));
    }
  });
  const seen = new Map(), systems = [];
  let last;
  for (let i = 0; i < 166; i++) {
    if (i === 0 || i === 52) await key("ShiftLeft", "Shift", 16, i ? "keyUp" : "rawKeyDown");
    if (i === 0 || i === 65) await key("KeyW", "w", 87, i ? "keyUp" : "rawKeyDown");
    if (i === 68 || i === 69) await key("Space", " ", 32, i === 68 ? "rawKeyDown" : "keyUp");
    if (i === 86) await key("KeyC", "c", 67);
    if (i === 91 || i === 150) await key("KeyS", "s", 83, i === 91 ? "rawKeyDown" : "keyUp");
    const frame = await read(() => window.nextFlightFrame());
    if (frame.systemId !== systems.at(-1)) systems.push(frame.systemId);
    assert.equal(frame.cockpit, i >= 86);
    assert.equal(frame.orbitBuilds, 1);
    if (last) assert.equal(frame.orbitSize, last.orbitSize);
    assert.ok(frame.labels.some((label) => label.id === frame.selected), `lost course on frame ${i}`);
    for (const [j, label] of frame.labels.entries()) {
      const { id, left, right, top, bottom } = label;
      assert.ok(left >= 0 && right <= 1360 && top >= 0 && bottom <= 681 && right > left && bottom > top);
      for (const b of frame.labels.slice(j + 1)) {
        assert.ok(right <= b.left || b.right <= left || bottom <= b.top || b.bottom <= top, `${id} overlaps ${b.id} on frame ${i}`);
      }
      const prior = last?.labels.find((p) => p.id === id);
      if (prior && last.cockpit === frame.cockpit) {
        assert.ok(Math.hypot(left - prior.left, top - prior.top) < 64, `${id} switched sides on frame ${i}`);
      } else seen.set(id, i);
    }
    for (const { id } of last?.labels ?? []) {
      if (!frame.labels.some((l) => l.id === id) && seen.get(id) && frame.cockpit === last.cockpit) {
        assert.ok(i - seen.get(id) >= 4, `${id} flashed from frame ${seen.get(id)} to ${i}`);
      }
    }
    last = frame;
  }
  assert.ok(seen.size >= 4 && systems.length === 3 && systems[0] === systems[2]);
  console.log("Archive fly-by and cockpit return kept the course, orbit population and label positions stable for 166 frames.");
}
