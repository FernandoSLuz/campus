#!/usr/bin/env node
// Exercise real WebGL scenes in mobile Chromium emulation. Only the demo
// adapter is used. Frame counts are work budgets, not device benchmarks.
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { abrirNavegador } from "./navegador.mjs";

const nav = await abrirNavegador({ forma: "real", caminho: "/?motion=off", largura: 390, altura: 844 });
const metrics = "window.campus?.cena?.medidas()";
const draws = `(${metrics}?.draws ?? ${metrics}?.quadros)`;
const read = (fn) => nav.avaliar(`(${fn})()`);
const size = (width, height) => nav.enviar("Emulation.setDeviceMetricsOverride", {
  width, height, deviceScaleFactor: 3, mobile: true,
});

function inspect() {
  const canvas = document.querySelector("#tela"), scene = canvas.getBoundingClientRect();
  const controls = Array.from(document.querySelectorAll(".play-hud button, #move-stick, #camera-lista, .camera button[data-acao]"));
  const visible = controls.filter((c) => c.getClientRects().length && c.offsetWidth);
  const problems = [];
  const ship = campus.cena.medidas().ship;
  const speed = document.querySelector(".flight-speed");
  for (const item of visible) {
    const name = item.id || item.dataset.body || item.dataset.acao;
    const box = item.getBoundingClientRect();
    if (box.width < 43 || box.height < 43) problems.push([name, "small", box.width, box.height]);
    if (item.matches("#play-jump, #return-stop, #perspective, #flight-camera, #play-action") &&
      (item.scrollWidth > item.clientWidth + 1 || item.scrollHeight > item.clientHeight + 1)) problems.push([name, "text overflow"]);
    if (ship && item.id === "play-action" && scene.top + ship.y + ship.r > box.top + 1) problems.push([name, "ship covered"]);
    if (item.dataset.body) {
      const kind = item.querySelector("small").getBoundingClientRect();
      if (kind.left < box.left || kind.right > box.right) problems.push([name, "clipped type"]);
    }
    if (speed?.offsetWidth) {
      const s = speed.getBoundingClientRect();
      if (box.left < s.right && box.right > s.left && box.top < s.bottom && box.bottom > s.top) problems.push([name, "speed covered"]);
    }
    if (box.left < scene.left - 1 || box.right > scene.right + 1 ||
      box.top < scene.top - 1 || box.bottom > scene.bottom + 1) problems.push([name, "clipped"]);
    if (!item.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))) problems.push([name, "obscured"]);
    for (const other of visible.slice(visible.indexOf(item) + 1)) {
      const b = other.getBoundingClientRect();
      if (box.left < b.right - 1 && box.right > b.left + 1 && box.top < b.bottom - 1 && box.bottom > b.top + 1)
        problems.push([name, "overlaps", other.id || other.dataset.body || other.dataset.acao]);
    }
  }
  return { problems, count: visible.length, labels: visible.filter((c) => c.dataset.body).length,
    width: document.documentElement.scrollWidth, pixels: canvas.width * canvas.height, css: scene.width * scene.height };
}

async function checkResume() {
  await read(() => { campus.cena.definirMovimento("vivo"); window.scrollTo(0, document.body.scrollHeight); });
  await nav.esperarPor("document.querySelector('#tela').getBoundingClientRect().bottom < 0");
  await wait(450);
  const atRest = await nav.avaliar(draws);
  // Trigger a new decision even in a quiet world with no sources of motion.
  await read(() => { campus.cena.definirMovimento("parado"); campus.cena.definirMovimento("vivo"); });
  await wait(640);
  assert.equal(await nav.avaliar(draws), atRest, "offscreen work");
  await read(() => window.scrollTo(0, 0));
  await nav.esperarPor(`${draws} > ${atRest}`, 4000);
  await read(() => campus.cena.definirMovimento("parado"));
}

// A context restore recreates texture handles. Check pixels from the very
// next redraw as well as the scene counter so a black shader cannot pass.
async function skyPixels() {
  return read(() => new Promise((resolve) => {
    const canvas = document.getElementById("tela");
    campus.cena.definirMovimento("vivo");
    requestAnimationFrame(() => {
      const probe = document.createElement("canvas");
      probe.width = 48;
      probe.height = 64;
      const ctx = probe.getContext("2d");
      ctx.drawImage(canvas, 0, 0, 48, 64);
      const rgba = ctx.getImageData(0, 0, 48, 64).data;
      let bright = 0, dark = 0, blue = 0;
      for (let i = 0; i < rgba.length; i += 4) {
        if (rgba[i + 1] > 145) bright++;
        if (rgba[i + 2] > 5 && rgba[i + 2] < 48) dark++;
        if (rgba[i + 2] > rgba[i] + 35) blue++;
      }
      campus.cena.definirMovimento("parado");
      resolve({ bright, dark, blue });
    });
  }));
}

try {
  // Three reports shader link failures to the console and continues drawing
  // the rest of the scene. A frame counter alone would miss a broken sky.
  await nav.enviar("Page.enable");
  const hook = await nav.enviar("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.renderErrors = [];
    const report = console.error.bind(console);
    console.error = (...args) => {
      if (/shader|webgl/i.test(args.join(" "))) window.renderErrors.push(args.join(" ").slice(0, 1024));
      report(...args);
    };
  ` });
  assert.ok(hook.result?.identifier, hook.error?.message);
  await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 3 });
  for (const mode of ["flight", "cockpit", "platform", "explore", "isometric"]) {
    await size(390, 844);
    const query = "?pack=orbital&mode=" + (mode === "cockpit" ? "flight&camera=cockpit" : mode) + "&dimension=3d&motion=off";
    await nav.enviar("Page.navigate", { url: new URL("/" + query, nav.url).href });
    await nav.esperarPor(`location.search === ${JSON.stringify(query)} && ${draws} > 0`);
    await read(() => { campus.estado.fluxo.close(); window.scrollTo(0, 0); });
    await wait(300);
    const calls = await nav.avaliar(`${metrics}.calls ?? ${metrics}.chamadas`);
    assert.ok(calls > 0 && calls <= (mode === "isometric" ? 68 : 16), `${mode} submitted ${calls} draws`);
    await checkResume();
    if (mode === "flight") {
      await wait(150);
      const before = await skyPixels();
      const lens = await nav.avaliar(`${metrics}.fov`);
      assert.ok(Number.isFinite(lens));
      assert.ok(before.bright > 10 && before.dark > 500 && before.blue > 60, JSON.stringify(before));
      await read(() => {
        window.loss = document.querySelector("#tela").getContext("webgl2").getExtension("WEBGL_lose_context");
        window.loss.loseContext();
      });
      await nav.esperarPor(`${metrics}.suspended`);
      const count = await nav.avaliar(draws);
      await read(() => window.loss.restoreContext());
      await nav.esperarPor(`!${metrics}.suspended && ${draws} > ${count}`);
      const after = await skyPixels();
      assert.equal(await nav.avaliar(`${metrics}.fov`), lens, "a stationary camera must not drift after recovery");
      for (const field of Object.keys(before)) {
        assert.ok(Math.abs(after[field] - before[field]) < Math.max(5, before[field] * .08),
          `${field} changed after WebGL recovery ${JSON.stringify({ before, after })}`);
      }
      const frozen = await nav.avaliar(`${metrics}.effectTime`);
      await read(() => campus.cena.definirMovimento("parado"));
      await wait(120);
      assert.equal(await nav.avaliar(`${metrics}.effectTime`), frozen, "Off must preserve shader time");
    }
    for (const [width, height, standard = 16] of [
      [390, 844], [320, 568], [844, 390], [390, 844, 24], [320, 568, 32], [844, 390, 32],
    ]) {
      await nav.enviar("Page.setFontSizes", { fontSizes: { standard } });
      await size(width, height);
      await nav.esperarPor(`innerWidth === ${width} && innerHeight === ${height}`);
      await wait(280);
      const layout = await read(inspect);
      assert.equal(layout.width, width);
      assert.ok(layout.count >= 5, "missing touch controls");
      assert.ok(layout.pixels <= layout.css * 1.02, "Light mode should cap the buffer at one pixel per CSS pixel");
      assert.deepEqual(layout.problems, [], `${mode} at ${width}, ${standard}px type · ${JSON.stringify(layout.problems)}`);
      if (mode === "flight" || mode === "cockpit") {
        assert.equal(await read(() => !!document.querySelector(".cockpit-active")), mode === "cockpit");
        assert.ok(await read(() => !!document.querySelector(".flight-labels [data-selected=true]:not([hidden])")),
          `${mode} lost its course at ${width} and ${standard}px`);
      }
    }
    await nav.enviar("Page.setFontSizes", { fontSizes: { standard: 16 } });
    assert.deepEqual(await nav.avaliar("window.renderErrors"), []);
    console.log(`${mode} passed touch geometry, drawing budget and offscreen resume (${calls} calls)`);
  }
} finally {
  await nav.fechar();
}
