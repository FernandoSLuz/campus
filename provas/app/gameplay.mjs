#!/usr/bin/env node
// Use the same browser as the isometric navigation suite. All data is fictional.
import assert from "node:assert/strict";
import { RADIUS } from "../../pagina/play-physics.js";
import { buildingPlan } from "../../pagina/play-boulevard.js";
import { abrirNavegador } from "./navegador.mjs";

const nav = await abrirNavegador({ forma: "real", caminho: "/?mode=explore&motion=off", largura: 1400, altura: 900 });
const read = (fn, ...args) => nav.avaliar(`(${fn})(...${JSON.stringify(args)})`);
const wait = (expr) => nav.esperarPor(expr, 22000);
const game = "window.campus?.cena?.medidas()";
const metrics = () => nav.avaliar(game);
async function key(code, key, virtual, type) {
  for (const phase of type ? [type] : ["rawKeyDown", "keyUp"]) {
    await nav.enviar("Input.dispatchKeyEvent", { type: phase, key, code, windowsVirtualKeyCode: virtual });
  }
}
async function point(selector) {
  return read((selector) => {
    const element = document.querySelector(selector);
    element.scrollIntoView({ block: "nearest" });
    const { x, y, width, height } = element.getBoundingClientRect();
    if (!width || !height) throw Error(selector + " is hidden");
    return { x: x + width / 2, y: y + height / 2 };
  }, selector);
}
async function touch(type, points) {
  const message = await nav.enviar("Input.dispatchTouchEvent", { type, touchPoints: points });
  assert.equal(message.error, undefined);
}
async function tap(selector, finger = false) {
  const pos = await point(selector);
  if (finger) {
    await touch("touchStart", [pos]);
    await touch("touchEnd", []);
  } else {
    for (const type of ["mousePressed", "mouseReleased"]) {
      await nav.enviar("Input.dispatchMouseEvent", { type, ...pos, button: "left", clickCount: 1 });
    }
  }
}
async function close() {
  await key("Escape", "Escape", 27);
  await wait(`!document.querySelector('dialog[open]') && !${game}.coberta`);
}
async function ready(mode) {
  await wait(`${game}?.mode === "${mode}" && ${game}.draws && ${game}.nearby === 'transit'`);
  await read(() => campus.estado.fluxo.close());
  assert.ok((await metrics()).calls <= 55);
  assert.equal(await read(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.equal(await read(() => document.getElementById("gameplay").value), mode);
  assert.ok(await read(() => !performance.getEntriesByType("resource").some((e) => e.name.endsWith("/cena.js"))));
}
async function travel(id) {
  await tap("#return-stop");
  await wait(`${game}.nearby === "transit"`);
  await key("Enter", "Enter", 13);
  await wait("document.activeElement.id === 'travel-query'");
  const label = await read((id) => [...document.querySelectorAll("[data-stop]")].find((b) => b.dataset.stop === id)?.firstChild.textContent, id);
  assert.ok(label);
  await nav.enviar("Input.insertText", { text: label });
  const selector = await read((id) => '[data-stop="' + CSS.escape(id) + '"]', id);
  await tap(selector);
  await wait(`!document.querySelector("dialog[open]") && !${game}.coberta && ${game}.nearby === ${JSON.stringify(id)}`);
  await wait(`document.querySelector("#play-action bdi").textContent === ${JSON.stringify(label)}`);
}

async function lockedMouse() {
  await tap("#return-stop");
  await wait(`${game}.nearby === "transit" && ${game}.player.yaw === 0`);
  const origin = await point("#tela");
  const mouse = (x, y) => nav.enviar("Input.dispatchMouseEvent", {
    type: "mouseMoved", button: "none", x: Math.round(origin.x) + x, y: Math.round(origin.y) + y,
  });
  await mouse(0, 0);
  await tap("#tela");
  await wait(`${game}.pointerLocked`);
  for (const first of [false, true]) {
    if ((await metrics()).first !== first) await key("KeyV", "v", 86);
    await wait(`${game}.first === ${first}`);
    await mouse(0, 0);
    await wait(`Math.abs(${game}.player.yaw) < .005 && Math.abs(${game}.viewDirection[0]) < .005`);
    const start = await metrics();
    assert.equal(await read(() => document.querySelector("#perspective").textContent),
      first ? "Switch to third person" : "Switch to first person", "the camera button identifies the next view");
    assert.equal(await read(() => !document.querySelector(".game-reticle").hidden), first,
      "only the first-person view uses a centre reticle");
    await mouse(75, -34);
    await wait(`${game}.draws > ${start.draws} && ${game}.viewDirection[0] > .12`);
    const right = await metrics();
    assert.ok(right.player.yaw > .15 && right.viewDirection[1] > start.viewDirection[1] + .045,
      "moving the locked mouse up and right looks up and right");
    await mouse(-35, 29);
    await wait(`${game}.draws > ${right.draws} && ${game}.viewDirection[0] < -.05`);
    const left = await metrics();
    assert.ok(left.player.yaw < -.05 && left.viewDirection[1] < start.viewDirection[1] - .04,
      "continuing down and left turns back past the original heading");
    assert.ok(left.pointerLocked);
  }
  await key("Escape", "Escape", 27);
  await wait(`!${game}.pointerLocked`);
  console.log("Native pointer lock turns left, right, up and down with the mouse in both cameras.");
}

// Check actual camera vectors, not only the sign of a stored bearing. A
// reversed pointer used to pass every keyboard test at the starting angle.
async function checkBearings() {
  await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
  const c = await point("#tela");
  const lookRight = async () => {
    const origin = { x: Math.round(c.x) - 130, y: Math.round(c.y) + 52 };
    const before = await metrics();
    await touch("touchStart", [origin]);
    await touch("touchMove", [{ x: origin.x + 262, y: origin.y - 10 }]);
    await touch("touchEnd", []);
    await wait(`${game}.player.yaw > ${before.player.yaw + 1.52} && ${game}.draws > ${before.draws}`);
    const { viewDirection: [x, , z], player } = await metrics();
    const forward = (Math.sin(player.yaw) * x - Math.cos(player.yaw) * z) / Math.hypot(x, z);
    assert.ok(forward > .999, "projection faces the same direction as the controls");
    assert.ok(Math.abs(player.yaw - before.player.yaw - Math.PI / 2) < .015);
  };
  for (const first of [true, false]) {
    await tap("#return-stop", true);
    await wait(`${game}.nearby === "transit" && ${game}.player.yaw === 0`);
    if ((await metrics()).first !== first) await tap("#perspective", true);
    await wait(`${game}.first === ${first}`);
    for (let i = 0; i < 4; i++) await lookRight();
    await lookRight();
    for (const [code, axis, sign] of [["W", "vx", 1], ["S", "vx", -1], ["D", "vz", 1], ["A", "vz", -1]]) {
      await key(`Key${code}`, code.toLowerCase(), code.charCodeAt(0), "rawKeyDown");
      await wait(`${game}.player.${axis} * ${sign} > 1`);
      const { player: { vx, vz }, viewDirection: [x, , z] } = await metrics();
      const projection = axis === "vx" ? vx * x + vz * z : vz * x - vx * z;
      assert.ok(sign * projection > .999 * Math.hypot(vx, vz) * Math.hypot(x, z),
        `${code} follows the displayed ${first ? "first" : "third"}-person view`);
      await key(`Key${code}`, code.toLowerCase(), code.charCodeAt(0), "keyUp");
      await wait(`${game}.player.vx === 0 && ${game}.player.vz === 0`);
    }
    const yaw = (await metrics()).player.yaw;
    await tap("#perspective", true);
    await wait(`${game}.first !== ${first}`);
    assert.equal((await metrics()).player.yaw, yaw, "perspective switch preserves heading");
  }
  await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: false });
  console.log("Both Explore cameras turn right on a right swipe and preserve screen-relative walking after a full turn.");
}
try {
  await ready("explore");
  const initial = await metrics();
  assert.equal(initial.theme, "studio");
  assert.equal(initial.steam.puffs, 0);
  await read(() => campus.cena.definirMovimento("vivo"));
  await wait(`${game}.steam.puffs > 0`);
  await read(() => campus.cena.definirMovimento("parado"));
  await wait(`${game}.steam.puffs === 0`);
  await tap("#tela");
  await key("KeyA", "a", 65, "rawKeyDown");
  await wait(`${game}.player.x < -0.35`);
  await key("KeyA", "a", 65, "keyUp");
  assert.equal(await read(() => document.querySelector("#archive").open), false);
  await key("ShiftLeft", "Shift", 16, "rawKeyDown");
  await key("KeyW", "w", 87, "rawKeyDown");
  await wait(`${game}.player.vz < -5`);
  await key("KeyW", "w", 87, "keyUp");
  await key("ShiftLeft", "Shift", 16, "keyUp");
  await key("KeyV", "v", 86);
  await wait(`${game}.first && ${game}.calls <= 12`);
  const wasLocked = (await metrics()).pointerLocked;
  assert.equal(typeof wasLocked, "boolean");
  await key("KeyQ", "q", 81, "rawKeyDown");
  await wait(`${game}.player.yaw < -.08`);
  await key("KeyQ", "q", 81, "keyUp");
  if (wasLocked) {
    await key("Escape", "Escape", 27);
    await wait(`!${game}.pointerLocked`);
  }
  await lockedMouse();
  await checkBearings();
  await tap("#perspective");
  await wait(`!${game}.first`);
  await tap("#return-stop");
  await wait("!document.getElementById('play-action').hidden");
  await tap("#play-action");
  await wait("document.activeElement.id === 'travel-query'");
  await key("KeyW", "w", 87);
  assert.equal((await metrics()).player.z, initial.player.z);
  await close();

  const question = await read(() => {
    const m = structuredClone(campus.estado.mundo);
    const owner = m.salas.find((s) => s.id === m.fila.find((r) => r.tipo === "pergunta").sala);
    owner.pedido.link = "https://example.test/child";
    owner.link = "https://example.test/main";
    owner.nome = "Review <b>input</b>";
    window.outbound = [];
    document.addEventListener("click", (event) => {
      const link = event.target.closest("a");
      if (!link || !link.href.startsWith("https://example.test/")) return;
      event.preventDefault();
      window.outbound.push(link.href);
    }, true);
    campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
    return "room/" + owner.id;
  });
  await travel(question);
  assert.equal(await read(() => document.querySelector("#play-action bdi").childElementCount), 0);
  assert.deepEqual(await read(() => window.outbound), []);
  await tap("#play-action");
  assert.deepEqual(await read(() => window.outbound), ["https://example.test/child"]);
  const target = await read(() => {
    const room = campus.estado.mundo.salas.find((s) => !s.arquivada && !s.pedido && s.projeto !== campus.estado.andar);
    return room && "room/" + room.id;
  });
  assert.ok(target);
  await travel(target);
  await tap("#play-action");
  await wait("document.querySelector('dialog.tl[open]')");
  assert.equal(await read(() => "room/" + campus.painel.sala()), target);
  await close();
  await travel("archive");
  await tap("#play-action");
  await wait("document.querySelector('#archive[open]')");
  await close();
  await travel(initial.route.find((id) => id.startsWith("provider/")));
  await tap("#play-action");
  await wait("document.querySelector('#uso[open]')");
  await close();
  await tap("#return-stop");
  await key("Enter", "Enter", 13);
  await wait("document.activeElement.id === 'travel-query'");
  await nav.enviar("Input.insertText", { text: "Review <b>input</b>" });
  assert.equal(await read(() => document.querySelectorAll("#travel-results button").length), 1);
  await read((question) => {
    const m = structuredClone(campus.estado.mundo);
    m.salas = m.salas.filter((s) => "room/" + s.id !== question);
    m.fila = m.fila.filter((f) => "room/" + f.sala !== question);
    campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
  }, question);
  assert.equal(await read(() => document.querySelectorAll("#travel-results button").length), 0);
  // Escape clears a non-empty native search before closing the dialog.
  await tap("#travel form button");
  await wait(`!${game}.coberta && !document.querySelector("dialog[open]")`);
  await wait(`${game}.player.grounded`);
  const idle = (await metrics()).draws;
  await read(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))));
  assert.ok((await metrics()).draws <= idle + 1);
  console.log("Explore passed sprint, camera, modal focus, travel, delegated requests, live removal, screens, archive, usage and idle rendering.");

  await read(() => {
    const control = document.getElementById("gameplay");
    control.value = "platform";
    control.dispatchEvent(new Event("change"));
  });
  await ready("platform");
  assert.equal((await metrics()).side, true);
  // The plaza is allowed to settle after navigation. Once the camera and
  // avatar are still, the renderer must stop scheduling frames instead of
  // consuming a continuous mobile/desktop render loop.
  await wait(`${game}.player.grounded && ${game}.nearby === "transit"`);
  await read(() => new Promise((done) => setTimeout(done, 420)));
  const platformIdle = (await metrics()).draws;
  await read(() => new Promise((done) => setTimeout(done, 380)));
  assert.equal((await metrics()).draws, platformIdle, "platform plaza stops drawing while idle");
  const markerSelector = ".stop-marker:not([hidden])";
  await wait(`document.querySelector(${JSON.stringify(markerSelector)})`);
  const chosen = await read((markerSelector) => document.querySelector(markerSelector).dataset.target, markerSelector);
  await tap(markerSelector);
  await wait(`${game}.nearby === ${JSON.stringify(chosen)}`);
  await tap("#return-stop");
  await wait(`${game}.nearby === "transit"`);
  await tap("#tela");
  await key("KeyA", "a", 65, "rawKeyDown");
  await wait(`${game}.nearby === "lift"`);
  await key("KeyA", "a", 65, "keyUp");
  await tap("#play-action");
  await wait(`${game}.player.grounded && ${game}.player.y > 3 && ${game}.nearby === "lift/down"`);
  await wait('document.querySelector("#play-action strong").textContent === "Ride down"');
  await tap("#play-action");
  await wait(`${game}.nearby === "lift" && ${game}.player.grounded`);
  await tap("#play-action");
  await wait(`${game}.player.grounded && ${game}.nearby === "lift/down"`);
  // Both events land before the next redraw on purpose. A tap should
  // survive a long rendering frame, even if the key is no longer held.
  await read(() => {
    for (const type of ["keydown", "keyup"]) document.getElementById("tela").dispatchEvent(
      new KeyboardEvent(type, { key: "s", code: "KeyS", bubbles: true, cancelable: true }));
  });
  await wait(`${game}.player.y < 2.9`);
  await wait(`${game}.nearby === "lift" && ${game}.player.grounded`);
  await key("KeyR", "r", 82);
  await wait(`${game}.nearby === "transit"`);
  assert.equal((await metrics()).respawns, 0);
  console.log("Project lift reached both landings and returned to transit.");
  await key("KeyD", "d", 68, "rawKeyDown");
  await wait(`${game}.player.x > .09`);
  await key("Space", " ", 32);
  await wait(`${game}.player.y > .4`);
  await wait(`${game}.player.x > 3.35`);
  await key("KeyD", "d", 68, "keyUp");
  await wait(`${game}.checkpoint === 1 && ${game}.player.grounded`);
  assert.equal((await metrics()).player.z, 0);
  await key("KeyV", "v", 86);
  await wait(`!${game}.side && ${game}.checkpoint === 1`);
  const pad = (await metrics()).player;
  assert.equal(pad.z, 0);
  await key("KeyS", "s", 83, "rawKeyDown");
  const limit = buildingPlan([{ kind: "travel" }], 0).lanes[0].maxZ - RADIUS;
  await wait(`Math.abs(${game}.player.z - ${limit}) < 1e-6 && ${game}.player.vz === 0`);
  await key("KeyS", "s", 83, "keyUp");
  const edge = await metrics();
  assert.equal(edge.respawns, 0);
  assert.equal(edge.player.y, pad.y);
  assert.ok(edge.player.grounded);
  await key("KeyV", "v", 86);
  await wait(`${game}.side`);
  assert.equal((await metrics()).player.z, edge.player.z, "switching views must not teleport to a checkpoint");
  // In side view there is no depth control. A player left at the near edge
  // of the lane must still be able to board the same car with Enter.
  await key("KeyA", "a", 65, "rawKeyDown");
  // Require progress on every leg of the longest walk. A stalled player
  // still times out even if the host takes seconds per software GL frame.
  for (let x = Math.floor(edge.player.x) - 1; x >= -1; x--) {
    await wait(`${game}.player.x <= ${x}`);
  }
  await wait(`${game}.nearby === "lift"`);
  await key("KeyA", "a", 65, "keyUp");
  await wait(`${game}.player.vx === 0`);
  await key("Enter", "Enter", 13);
  await wait(`${game}.nearby === "lift/down" && ${game}.player.grounded`);
  assert.equal((await metrics()).player.z, 0);
  assert.equal((await metrics()).respawns, 0);
  await key("KeyV", "v", 86);
  await wait(`!${game}.side`);
  await travel("usage");
  await tap("#play-action");
  await wait("document.querySelector('#uso[open]')");
  await close();
  console.log("Platform passed a keyboard jump, a bounded corridor, camera continuity and usage.");

  await nav.enviar("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 3 });
  for (const mode of ["explore", "platform"]) {
    const url = new URL(`/?mode=${mode}&pack=orbital&motion=off&dimension=3d`, nav.url);
    // Independent fixtures. Caching a previous document after a CDP
    // two-finger gesture can suppress the next page's pointer events,
    // even on an empty HTTP page. Keep full touch input for both runs.
    await read((href) => { location.replace(href); return true; }, url.href);
    await wait(`location.search === "${url.search}" && ${game}?.theme === "orbital"`);
    await ready(mode);
    await tap("#play-action", true);
    await wait("document.querySelector('#travel[open]')");
    await tap("#travel form button", true);
    await wait(`!${game}.coberta`);
    const stick = await point("#move-stick");
    await touch("touchStart", [{ ...stick, id: 0 }]);
    const push = { x: stick.x + 29, y: stick.y, id: 0 };
    await touch("touchMove", [push]);
    const startX = (await metrics()).player.x;
    await wait(`${game}.player.x > ${startX + .1}`);
    if (mode === "platform") {
      await touch("touchStart", [push, { ...await point("#play-jump"), id: 1 }]);
      await wait(`${game}.player.y > .2`);
    }
    await touch("touchEnd", []);
    await tap("#return-stop", true);
    await wait(`${game}.nearby === 'transit'`);
    await tap("#perspective", true);
    await wait(`${game}.${mode === "explore" ? "first" : "side"}`);
    if (mode === "explore") {
      // Walk down the aisle on a compact phone. A 44px hit area alone did
      // not catch an ellipsis cutting off the end of the archive sign.
      await nav.enviar("Emulation.setDeviceMetricsOverride", { width: 320, height: 568, deviceScaleFactor: 1, mobile: true });
      await wait("innerWidth === 320 && document.querySelector('#tela').clientWidth === 320");
      const forward = { ...await point("#move-stick"), id: 0 };
      await touch("touchStart", [forward]);
      await touch("touchMove", [{ ...forward, y: forward.y - 50 }]);
      await wait(`${game}.player.z < .85`);
      await touch("touchEnd", []);
      await wait(`${game}.player.vz === 0 && document.querySelector('.stop-marker[data-target="archive"]:not([hidden])')`);
      assert.ok(await read(() => {
        const sign = document.querySelector('.stop-marker[data-target="archive"]');
        const label = sign.querySelector("bdi") ?? sign;
        const fits = () => sign.textContent === "Archived chats" && sign.offsetHeight === 44 &&
          sign.scrollWidth <= sign.clientWidth && sign.scrollHeight <= sign.clientHeight &&
          label.scrollWidth <= label.clientWidth && label.scrollHeight <= label.clientHeight;
        if (!fits()) return false;
        // Reproduce wider system fonts even on machines with narrow defaults.
        sign.style.letterSpacing = ".12em";
        try { return fits(); }
        finally { sign.style.removeProperty("letter-spacing"); }
      }), "The full archive sign fits at 320px");
      await nav.enviar("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      await wait("innerWidth === 390 && document.querySelector('#tela').clientWidth === 390");
      console.log("The archive sign stays readable at 320px.");
      // Look with the right finger while the other thumb stays on the
      // stick. After a quarter turn, pushing up must travel along +X.
      for (const first of [true, false]) {
        await tap("#return-stop", true);
        if (!first) await tap("#perspective", true);
        await wait(`${game}.first === ${first} && ${game}.player.yaw === 0`);
        const { x, y } = await point("#tela");
        const thumb = { ...await point("#move-stick"), id: 0 };
        await touch("touchStart", [thumb]);
        await touch("touchStart", [thumb, { x: x - 131, y, id: 1 }]);
        await touch("touchMove", [thumb, { x: x + 131, y: y - 32, id: 1 }]);
        await wait(`${game}.player.yaw > 1.54 && ${game}.viewDirection[0] > .95`);
        await touch("touchMove", [{ ...thumb, y: thumb.y - 40 }, { x: x + 131, y: y - 32, id: 1 }]);
        await wait(`${game}.player.vx > 1`);
        const { player, viewDirection } = await metrics();
        assert.ok(Math.abs(player.vz) < .08 && Math.abs(viewDirection[2]) < .015,
          "simultaneous touch look and walk follow the new direction");
        await touch("touchEnd", []);
        await wait(`${game}.player.vx === 0 && ${game}.player.vz === 0`);
      }
      console.log("Two-finger look and walk follow both Explore cameras at phone width.");
    }
    await tap("#camera-lista", true);
    await wait("document.body.classList.contains('sem-lista')");
    console.log("Orbital touch controls passed", mode);
  }
  await tap("#voltar-campus", true);
  await wait("window.campus?.cena && campus.cena.medidas().quadros > 0 && document.getElementById('gameplay').value === 'isometric'");
  console.log("Map returned to Isometric.");
} catch (error) {
  console.error(await metrics().catch(() => null), await nav.avaliar("document.activeElement?.id"));
  throw error;
} finally {
  await nav.fechar();
}
