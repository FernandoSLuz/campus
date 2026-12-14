#!/usr/bin/env node
// Exercise projected cards, input and the actual canvas. The fixtures are
// fictional. No connection to T3 or a hardware-specific FPS threshold.
import assert from "node:assert/strict";
import { abrirNavegador } from "./navegador.mjs";

const runIn = (browser) => (fn, ...args) => browser.avaliar("(" + fn + ")(..." + JSON.stringify(args) + ")");
const ready = "window.campus?.cena?.medidas().salas > 0";
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))));

async function emptyBuilding(pack) {
  const nav = await abrirNavegador({ forma: "campus", caminho: "/?motion=off", largura: 1440, altura: 900, pack });
  const run = runIn(nav);
  try {
    await nav.esperarPor(ready, 15000);
    const id = await run(() => {
      campus.estado.fluxo.close();
      const m = structuredClone(campus.estado.mundo);
      const empty = m.ambientes.at(-1);
      Object.assign(empty, { nome: "North Star", alcancavel: true, conversasLidas: true });
      m.salas = m.salas.filter((s) => s.ambiente !== empty.id);
      for (const p of m.projetos) if (p.ambiente === empty.id) p.salas = 0;
      m.provedores.push({ ...m.provedores[0], id: "other-office", ambiente: empty.id });
      campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
      return empty.id;
    });
    function read(id) {
      const c = campus.cena, m = c.campus();
      const box = document.querySelector("#tela").getBoundingClientRect();
      const point = ({ placaNaTela: r }) => r && [box.x + (r[0] + r[2]) / 2, box.y + (r[1] + r[3] - 6) / 2];
      return {
        building: point(m.predios.find((p) => p.id === id)),
        bridge: point(m.pontes.find((p) => p.para === id)),
        visible: [...m.predios, ...m.pontes].filter((p) => p.placaNaTela).map((p) => p.id).sort(),
        marked: [...document.querySelectorAll('.sinal[data-ativo="true"]')].map((el) => el.dataset.tipo).sort(),
        selected: c.nivel().campus && c.nivel().predio === id && !document.querySelector("#acao-local").hidden,
        action: document.querySelector('.sinal[data-tipo="predio"][data-ativo="true"] .sinal-detalhe')?.textContent,
        camera: [...c.medidas().camera, c.medidas().zoom],
      };
    }
    for (const width of [1440, 390]) {
      const mobile = width < 600;
      await nav.enviar("Emulation.setDeviceMetricsOverride", { width, height: mobile ? 844 : 900, mobile, deviceScaleFactor: 1 });
      if (mobile) await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
      const tap = async ([x, y]) => {
        if (mobile) {
          await nav.enviar("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
          await nav.enviar("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        } else for (const type of ["mousePressed", "mouseReleased"]) {
          await nav.enviar("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
        }
      };
      await run(nextFrame);
      for (const kind of ["building", "bridge"]) {
        await run(() => {
          campus.cena.irPara({ nivel: "campus" });
          campus.cena.desenharJa();
          window.scrollTo(0, 0);
        });
        const before = await run(read, id);
        assert.equal(before.visible.length, 11);
        await tap(before[kind]);
        await run(nextFrame);
        const after = await run(read, id);
        const where = JSON.stringify({ pack, width, kind, after });
        assert.deepEqual(after.visible, before.visible, where);
        assert.deepEqual(after.camera, before.camera, where);
        assert.deepEqual(after.marked, ["ponte", "predio"], where);
        assert.ok(after.selected && after.action?.includes("View usage"), where);
        await tap(after[kind]);
        await nav.esperarPor('document.querySelector("#uso").open', 3000);
        assert.equal(await run(() => document.querySelector("#uso-ambiente").value), id);
        await run(() => document.querySelector("#uso").close());
        await nav.esperarPor("!campus.cena.medidas().coberta", 3000);
      }
    }

    await run(() => document.querySelector("#localizar").click());
    await nav.esperarPor('document.querySelector("#local").open', 3000);
    await run(() => document.querySelector("#acao-local").click());
    await nav.esperarPor('document.querySelector("#uso").open', 3000);
    assert.equal(await run(() => document.querySelector("#uso-ambiente").value), id);
    await run(() => document.querySelector("#uso").close());
    await nav.esperarPor("!campus.cena.medidas().coberta", 3000);

    // A linked machine can stop reporting providers, then leave the map.
    // The location action must change on that update, even with no camera input.
    const changes = await run((id) => {
      const update = (mundo) => {
        campus.receber({ mundo, mudancas: [{ tipo: "tudo" }] });
        const view = campus.cena.nivel();
        return [view.nivel, view.mapUsage, !document.querySelector("#acao-local").hidden];
      };
      const m = campus.estado.mundo;
      const withoutProviders = { ...m, provedores: m.provedores.filter((p) => p.ambiente !== id) };
      return [
        update(withoutProviders),
        update(m),
        update({ ...withoutProviders, ambientes: m.ambientes.filter((a) => a.id !== id),
          projetos: m.projetos.filter((p) => p.ambiente !== id) }),
      ];
    }, id);
    assert.deepEqual(changes, [["predio", null, false], ["predio", id, true], ["campus", null, false]]);
  } finally { await nav.fechar(); }
}

function fourProviders() {
  campus.estado.fluxo.close();
  const m = structuredClone(campus.estado.mundo);
  const local = m.ambientes.find((a) => a.local), remote = m.ambientes.find((a) => !a.local && a.alcancavel);
  remote.nome = "Starlight Workstation";
  const provider = (id) => m.provedores.find((p) => p.id === id);
  function limits(p, rows) {
    const janelas = rows.map(([rotulo, usado, tipo], i) =>
      ({ id: "limit" + i, rotulo, usado, tipo, voltaEm: m.agora + 3600000 * (i + 1) }));
    p.cota = { janela: janelas[0].id, usado: janelas[0].usado, conta: null, creditos: null, janelas, outras: [] };
  }
  for (const p of m.provedores) {
    Object.assign(p, { ambiente: local.id, origem: p.nome, cota: null, reservas: [] });
    while (p.modelos.length && p.modelos.length < 3) {
      p.modelos.push({ ...p.modelos[0], id: p.id + "-extra-" + p.modelos.length, nome: "Model " + p.modelos.length });
    }
  }
  limits(provider("codex"), [["Weekly", .68, "semana"]]);
  limits(provider("cursor"), [["Cursor Models · Monthly", 0, "mes"], ["Overall · Monthly", 0, "mes"]]);
  limits(provider("antigravity"), [["Gemini Models · 5-hour", .0087, "sessao"], ["Claude and GPT models · 5-hour", 0, "sessao"]]);
  const linked = { ...provider("claude"), id: "linked:station:claude", ambiente: remote.id };
  limits(linked, [["Weekly", .84, "semana"], ["Weekly · Fable", .92, "semana"]]);
  m.provedores.push(linked);
  campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
  campus.cena.desenharJa();
}

function view(px, angle, pan) {
  const c = campus.cena, canvas = document.querySelector("#tela");
  c.girar();
  if (angle) c.girar(angle * Math.PI / 180);
  c.verServidores(5);
  c.desenharJa();
  c.zoomJa(c.medidas().porModulo / px);
  while (pan-- > 0) canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", shiftKey: true, cancelable: true, bubbles: true }));
  c.desenharJa();
  const blockers = [document.querySelector("[data-camera]").getBoundingClientRect()];
  const errors = [], labels = {}, box = canvas.getBoundingClientRect();
  for (const el of document.querySelectorAll('.sinal[data-tipo="rack"]')) {
    const b = el.getBoundingClientRect(), title = el.querySelector("b")?.textContent;
    if (b.left < box.left || b.right > box.right || b.top < box.top || b.bottom > box.bottom) errors.push(["outside", title]);
    if (blockers.some((r) => b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top)) errors.push(["overlap", title]);
    blockers.push(b);
    for (const n of el.querySelectorAll("b, strong, .sinal-limite, .sinal-detalhe")) {
      if (n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1) errors.push(["clipped", n.textContent]);
    }
    labels[title] = [...el.querySelectorAll(".sinal-saldo")].map((row) =>
      [row.querySelector(".sinal-limite").textContent, row.querySelector("strong").textContent]);
  }
  return { errors, labels };
}

function exerciseZoom() {
  const c = campus.cena, el = document.querySelector("#tela"), box = el.getBoundingClientRect();
  c.girar();
  c.girar(.71);
  c.verTudo();
  c.zoomJa(.74);
  c.desenharJa();
  const room = campus.estado.mundo.salas.find((s) => s.projeto === campus.estado.andar && !s.arquivada);
  const mark = () => c.meioDaSalaNaTela(room.id);
  const start = mark(), zoom = () => c.medidas().zoom;
  const wheel = (deltaY) => el.dispatchEvent(new WheelEvent("wheel", {
    deltaY, clientX: start[0] + box.x, clientY: start[1] + box.y, bubbles: true, cancelable: true,
  }));
  const sample = (time) => { c.desenharJa(time); return zoom(); };
  const original = zoom();
  c.definirMovimento("eventos");
  // All events in this burst arrive before the next animation frame.
  for (let i = 0; i < 6; i++) wheel(-25);
  const now = performance.now(), steps = [original], errors = [];
  for (const dt of [25, 55, 85, 250]) {
    steps.push(sample(now + dt));
    const [x, y] = mark();
    errors.push(Math.hypot(x - start[0], y - start[1]));
  }
  wheel(150);
  sample(performance.now() + 250);
  const roundTrip = { zoom: zoom() / original, error: Math.hypot(...mark().map((p, i) => p - start[i])) };
  wheel(-260);
  const mid = sample(performance.now() + 34);
  el.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", shiftKey: true, cancelable: true }));
  const interrupted = sample(performance.now() + 350);
  c.definirMovimento("parado");
  wheel(-80);
  const immediate = zoom() / interrupted;
  c.desenharJa();
  return { steps, errors, roundTrip, cancelled: mid === interrupted, immediate };
}

// Real pinch and wheel gestures settle on either side of the threshold.
// Check semantic detail, DOM identity and the painted positions together.
function zoomReversals() {
  const c = campus.cena;
  c.girar();
  c.verServidores(5);
  c.desenharJa();
  const sample = (px) => {
    c.zoomJa(c.medidas().porModulo / px);
    c.desenharJa();
    return [...document.querySelectorAll('.sinal[data-tipo="rack"],.sinal[data-tipo="centros"]')].map((el) => {
      const { left, top, width, height } = el.getBoundingClientRect();
      return { el, left, top, width, height, type: el.dataset.tipo, limits: el.querySelectorAll(".sinal-saldo").length };
    });
  };
  const changes = [];
  for (const threshold of [39, 31]) for (const direction of [1, -1]) {
    sample(threshold + direction * 4);
    const baseline = sample(threshold + direction * .34);
    for (let i = 0; i < 6; i++) {
      const next = sample(threshold + direction * (i % 2 ? .31 : -.31));
      if (!next.length || next.length !== baseline.length || next.some((item) => {
        const old = baseline.find((b) => b.el === item.el);
        return !old || item.limits !== old.limits || item.type !== old.type ||
          Math.hypot(old.left - item.left, old.top - item.top) > 24;
      })) changes.push([threshold, direction, i]);
    }
  }
  const summary = sample(24), detail = sample(50);
  return { changes, summary: summary.some((m) => m.type === "centros"),
    detail: detail.filter((m) => m.limits).length };
}

async function camera(pack) {
  const nav = await abrirNavegador({ forma: "real", caminho: "/?motion=off", largura: 1440, altura: 900, pack });
  const run = runIn(nav);
  try {
    await nav.esperarPor(ready, 15000);
    await run(fourProviders);
    await run(nextFrame);
    for (const pose of [[50, 0, 0], [50, 0, 1], [61, 0, 2], [57, 95, 0], [59, 180, 0], [55, 315, 0]]) {
      const { errors, labels } = await run(view, ...pose);
      const where = JSON.stringify({ pack, pose, labels });
      assert.deepEqual(errors, [], where);
      assert.deepEqual(Object.keys(labels).sort(), ["Antigravity", "Claude", "Codex", "Cursor"], where);
      assert.deepEqual(labels.Claude, [["Weekly", "16% left"], ["Weekly · Fable", "8% left"]], where);
      assert.ok(labels.Antigravity.some(([name, value]) => name === "Claude and GPT models · 5-hour" && value === "100% left"), where);
      assert.equal(labels.Cursor.length, 2, where);
      assert.equal(labels.Codex.length, 1, where);
    }
    const stability = await run(zoomReversals);
    assert.deepEqual(stability, { changes: [], summary: true, detail: 4 }, JSON.stringify({ pack, stability }));
    const result = await run(exerciseZoom);
    const { steps, errors, roundTrip, cancelled, immediate } = result;
    const where = JSON.stringify(result);
    assert.ok(steps.every((z, i) => !i || z < steps[i - 1]), where);
    assert.ok(Math.abs(steps.at(-1) / steps[0] - Math.exp(-.225)) < 1e-7, where);
    assert.ok(Math.max(...errors) < 1 && roundTrip.error < .01 && Math.abs(roundTrip.zoom - 1) < 1e-7, where);
    assert.ok(cancelled && Math.abs(immediate - Math.exp(-.12)) < 1e-7, where);

    // The regular animation loop must advance the camera and then go quiet.
    const button = await run(async () => {
      const c = campus.cena, canvas = document.querySelector("#tela");
      c.definirMovimento("eventos");
      const width = canvas.width, sizes = new Set(), zooms = new Set([c.medidas().zoom]);
      document.querySelector("#camera-mais").click();
      // Wait for the actual native-size repaint. A slow software renderer
      // can consume the entire old fixed delay before that frame arrives.
      const start = performance.now(), target = c.medidas().zoom * .8;
      let settled = 0;
      do {
        await new Promise(requestAnimationFrame);
        sizes.add(canvas.width);
        zooms.add(c.medidas().zoom);
        settled = canvas.width === width && c.medidas().zoom === target ? settled + 1 : 0;
      } while (settled < 3 && performance.now() - start < 4000);
      const count = c.medidas().quadros;
      await new Promise((resolve) => setTimeout(resolve, 220));
      return { zooms: [...zooms], width, end: canvas.width, quiet: count === c.medidas().quadros, sizes: [...sizes] };
    });
    assert.ok(button.zooms.length > 2 && button.zooms.at(-1) === button.zooms[0] * .8, JSON.stringify(button));
    assert.ok(button.width === button.end && button.quiet, JSON.stringify(button));
    await nav.enviar("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    assert.equal(await run(() => {
      const c = campus.cena, from = c.medidas().zoom;
      document.querySelector("#camera-menos").click();
      return c.medidas().zoom === from * 1.25;
    }), true, "Reduced motion should zoom immediately");

    // At this width the two outside rows are only partially visible. Keep
    // their signs within the canvas and route real taps to the matching rack.
    await nav.enviar("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, mobile: true, deviceScaleFactor: 2 });
    await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
    await run(nextFrame);
    const phone = await run(view, 50, 0, 0);
    assert.deepEqual(phone.errors, []);
    assert.deepEqual(Object.keys(phone.labels).sort(), ["Antigravity", "Claude", "Codex", "Cursor"]);
    for (const name of ["Cursor", "Antigravity"]) {
      const point = await run((name) => {
        const card = [...document.querySelectorAll('.sinal[data-tipo="rack"]')].find((el) => el.querySelector("b")?.textContent === name);
        const r = card.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }, name);
      await nav.enviar("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
      await nav.enviar("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await nav.esperarPor('document.querySelector("#uso").open', 3000);
      assert.equal(await run(() => document.querySelector("#uso article")?.dataset.instancia), name.toLowerCase());
      await run(() => document.querySelector("#uso").close());
      await nav.esperarPor("!campus.cena.medidas().coberta", 3000);
    }
  } finally { await nav.fechar(); }
}

for (const pack of ["escritorio-facetado", "estacao-orbital"]) {
  await camera(pack);
  await emptyBuilding(pack);
  console.log("ok", pack, "· zoom anchoring and cancellation, readable limits, empty buildings and bridge selection");
}
