#!/usr/bin/env node
// Follow one fictional destination through all renders, without opening a
// real tab or using a T3 session. Check the text fallback separately.
import assert from "node:assert/strict";
import { abrirNavegador } from "./navegador.mjs";

const nav = await abrirNavegador({ forma: "real", caminho: "/?motion=off", largura: 1380, altura: 854 });
const run = (fn, ...args) => nav.avaliar(`(${fn})(...${JSON.stringify(args)})`);
const wait = (expr) => nav.esperarPor(expr, 12_000);
const scene = "window.campus?.cena";
const game = `${scene}?.medidas()`;
async function key(code, key, virtual, phase) {
  for (const type of phase ? [phase] : ["rawKeyDown", "keyUp"]) {
    await nav.enviar("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: virtual });
  }
}
const enter = () => key("Enter", "Enter", 13);
const close = async () => {
  await key("Escape", "Escape", 27);
  await wait(`!document.querySelector("dialog[open]") && !${game}.coberta`);
};
async function change(id, value) {
  await run((id, value) => {
    const select = document.getElementById(id);
    select.value = value;
    if (select.value !== value) throw Error("Missing option " + value);
    select.dispatchEvent(new Event("change"));
  }, id, value);
}
async function ready(mode, theme) {
  const rendered = mode === "isometric" ? `${game}?.quadros >= 1` : `${game}?.mode === "${mode}" && ${game}.draws > 0`;
  await wait(`document.documentElement.dataset.gameplay === "${mode}" && ${rendered}` +
    (theme ? ` && ${game}.theme === "${theme}"` : ""));
  await run(() => campus.estado.fluxo.close());
  assert.equal(await run(() => document.querySelector("dialog[open]") === null), true);
  assert.equal(await run(() => Object.keys(sessionStorage).some((k) => k.startsWith("campus.arrival:"))), false);
}
async function switchTo(mode, theme) {
  await change("gameplay", mode);
  await ready(mode, theme);
}
async function point(selector) {
  return run((selector) => {
    const node = document.querySelector(selector);
    if (!node) throw Error("Missing " + selector);
    node.scrollIntoView({ block: "center" });
    const r = node.getBoundingClientRect();
    if (!r.width || !r.height || !node.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))) {
      throw Error("Obscured " + selector);
    }
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }, selector);
}
async function click(selector, touch = false) {
  const p = await point(selector);
  if (touch) {
    await nav.enviar("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ id: 1, ...p }] });
    await nav.enviar("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    for (const type of ["mousePressed", "mouseReleased"]) {
      await nav.enviar("Input.dispatchMouseEvent", { type, button: "left", clickCount: 1, ...p });
    }
  }
}
async function find(filter, touch = false) {
  if (touch) await click("#find", true);
  else await key("Slash", "/", 191);
  await wait('document.activeElement?.id === "travel-query"');
  if (filter) await change("travel-kind", filter);
}
async function choose(id, kind, touch = false) {
  await find(kind, touch);
  const selector = await run((id) => {
    while (!document.getElementById("travel-more").hidden) document.getElementById("travel-more").click();
    return `#travel-results button[data-stop="${CSS.escape(id)}"]`;
  }, id);
  await click(selector, touch);
  await wait('!document.getElementById("travel").open');
}
const nearby = async (id) => wait(`${game}.nearby === ${JSON.stringify(id)} && !${game}.coberta &&
  document.getElementById("play-action").dataset.arrival === ${JSON.stringify(id)}`);

try {
  await ready("isometric");
  await find("thread");
  await nav.enviar("Input.insertText", { text: "migration aurora" });
  await wait('document.querySelectorAll("#travel-results button").length === 1');
  await key("ArrowDown", "ArrowDown", 40);
  assert.equal(await run(() => document.activeElement.dataset.stop), "room/chat-002");
  await key("ArrowUp", "ArrowUp", 38);
  assert.equal(await run(() => document.activeElement.id), "travel-query");
  await enter();
  await wait('campus.estado.atual === "chat-002" && !document.querySelector("dialog[open]")');
  await switchTo("explore", "studio");
  await nearby("room/chat-002");
  await change("estilo-pacote", "estacao-orbital");
  await ready("explore", "orbital");
  await nearby("room/chat-002");
  for (const mode of ["platform", "flight"]) {
    await switchTo(mode, "orbital");
    await nearby("room/chat-002");
    assert.ok(!await run(() => location.href.includes("chat-002")));
  }
  await switchTo("isometric");
  assert.equal(await run(() => campus.estado.atual), "chat-002");
  await nav.enviar("Page.reload");
  await wait(`window.campus?.estado?.mundo && !campus.estado.atual && ${game}?.quadros > 0`);
  await ready("isometric");
  console.log("A keyboard destination survived four mode changes and one style change, then expired on reload.");

  await choose("project/proj-002", "project");
  await wait('campus.estado.andar === "proj-002"');
  await switchTo("platform");
  await nearby("transit");
  assert.equal(await run(() => campus.estado.andar), "proj-002");
  await run(() => campus.receber({ mundo: structuredClone(campus.estado.mundo), mudancas: [{ tipo: "tudo" }] }));
  assert.equal(await run(() => campus.estado.andar), "proj-002");
  assert.equal(await run(() => campus.cena.medidas().route.some((id) => id.startsWith("room/"))), false);
  await choose("archive/proj-001", "archive");
  await nearby("archive/proj-001");
  assert.equal(await run(() => document.getElementById("archive").open), false);
  await enter();
  await wait('document.getElementById("archive").open && document.getElementById("archive-project").value === "proj-001"');
  await close();
  await choose("archive", "archive");
  await nearby("archive");
  await run(() => campus.receber({ mundo: structuredClone(campus.estado.mundo), mudancas: [{ tipo: "tudo" }] }));
  await nearby("archive");
  await enter();
  await wait('document.getElementById("archive").open && document.getElementById("archive-project").value === ""');
  await close();
  await choose("archive/proj-001", "archive");
  await nearby("archive/proj-001");
  await switchTo("flight");
  await nearby("archive/proj-001");
  await enter();
  await wait('document.getElementById("archive").open && document.getElementById("archive-project").value === "proj-001"');
  await close();
  await click("#perspective");
  await wait(`${game}.overview`);
  assert.equal(await run(() => document.getElementById("voltar-campus").disabled), false);
  await click("#voltar-campus");
  await ready("isometric");
  console.log("An empty floor and a scoped archive remained reachable. Flight overview returned to the map.");

  await switchTo("explore");
  await run(() => {
    const m = structuredClone(campus.estado.mundo);
    m.ambientes.push({ ...m.ambientes[0], id: "spare", nome: "Quiet terminal", local: false });
    m.provedores.push({ ...m.provedores[0], id: "reserve", nome: "Reserve", ambiente: "spare" });
    const base = m.projetos[1];
    for (let i = 0; i < 37; i++) m.projetos.push({ ...base, id: "test/" + i, nome: "Café <b>map</b> " + i });
    campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
  });
  await find("project");
  await nav.enviar("Input.insertText", { text: "cafe map" });
  assert.equal(await run(() => document.querySelectorAll("#travel-results button").length), 36);
  assert.equal(await run(() => document.querySelectorAll("#travel-results b").length), 0);
  await click("#travel-more");
  await wait('document.activeElement.dataset.stop === "project/test/36" && document.getElementById("travel-more").hidden');
  await run(() => {
    const m = structuredClone(campus.estado.mundo);
    m.projetos.at(-1).nome += " Updated";
    campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
  });
  assert.equal(await run(() => document.activeElement.dataset.stop), "project/test/36");
  await run(() => {
    const m = structuredClone(campus.estado.mundo);
    m.projetos.pop();
    campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
  });
  await wait('document.activeElement.id === "travel-query"');
  await click("#travel form button");
  await wait(`!${game}.coberta`);
  await choose("environment/spare", "environment");
  await nearby("transit");
  assert.ok(await run(() => document.getElementById("onde").textContent.includes("Quiet terminal")));
  assert.ok(await run(() => campus.cena.medidas().route.includes("provider/reserve")));
  assert.equal(await run(() => campus.cena.medidas().route.some((id) => id.startsWith("room/"))), false);
  await choose("provider/reserve", "provider");
  await nearby("provider/reserve");
  await enter();
  await wait('document.getElementById("uso").open');
  await close();
  console.log("A provider-only environment, a 37th match, literal markup and focus during live edits passed.");

  await choose("room/chat-002", "thread");
  await nearby("room/chat-002");
  const slot = await run(() => campus.cena.medidas().checkpoint);
  await run(() => {
    const m = structuredClone(campus.estado.mundo);
    [m.salas[0], m.salas[1]] = [m.salas[1], m.salas[0]];
    campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
  });
  assert.equal(await run(() => campus.cena.medidas().checkpoint), slot);
  await nearby("room/chat-002");
  const pos = await point("#play-action");
  await nav.enviar("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, ...pos });
  await run(() => {
    const m = structuredClone(campus.estado.mundo);
    m.salas = m.salas.filter((s) => s.id !== "chat-002");
    campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
  });
  await nearby("transit");
  await nav.enviar("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, ...pos });
  assert.equal(await run(() => document.querySelector("dialog[open]") === null), true);
  console.log("Reordering kept the occupied desk and a disappearing desk could not redirect a held click.");

  await nav.enviar("Emulation.setDeviceMetricsOverride", { width: 320, height: 568, deviceScaleFactor: 2, mobile: true });
  await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 3 });
  await run(() => {
    const m = structuredClone(campus.estado.mundo);
    m.provedores.find((p) => p.id === "claude").cota = { janelas: [
      { rotulo: "Weekly", tipo: "semana", usado: .84 },
      { rotulo: "Weekly · Fable", tipo: "semana", usado: .92 },
    ] };
    campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
  });
  await find("provider", true);
  assert.deepEqual(await run(() => {
    const result = document.querySelector('[data-stop="provider/claude"]');
    return [...result.querySelectorAll(".limit-row")].map((row) =>
      [row.firstElementChild.textContent, row.children[1].textContent, row.scrollWidth <= row.clientWidth + 1]);
  }), [["Weekly", "16% left", true], ["Weekly · Fable", "8% left", true]]);
  await click('[data-stop="provider/claude"]', true);
  await nearby("provider/claude");
  assert.deepEqual(await run(() => {
    const signal = document.querySelector("#play-action small");
    return [signal.textContent, signal.scrollHeight <= signal.clientHeight + 1];
  }), ["8% left · Weekly · Fable", true]);
  await choose("provider/codex", "provider", true);
  await nearby("provider/codex");
  await switchTo("flight");
  await nearby("provider/codex");
  await find("environment", true);
  assert.ok(await run(() => {
    const panel = document.getElementById("travel");
    return panel.scrollWidth <= panel.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth;
  }));
  await click("#travel form button", true);
  await wait(`!${game}.coberta`);
  await switchTo("isometric");
  assert.equal(await run(() => campus.estado.rack?.provedor), "codex");
  console.log("Touch navigation carried a provider through Flight and back to the map at 320 CSS pixels.");
} catch (error) {
  console.error(await run(() => ({
    mode: document.documentElement.dataset.gameplay, focus: document.activeElement?.id,
    floor: campus?.estado.andar, room: campus?.estado.atual, sceneError: campus?.estado.erroDaCena,
    location: document.getElementById("onde").textContent, nearby: campus?.cena?.medidas().nearby,
    open: document.querySelector("dialog[open]")?.id,
  })).catch(() => "Page unavailable"));
  throw error;
} finally {
  await nav.fechar();
}

const fallback = await abrirNavegador({ forma: "real", caminho: "/?mode=platform", bandeiras: ["--disable-webgl"] });
try {
  await fallback.esperarPor("window.campus?.estado?.mundo && !campus.cena");
  await fallback.avaliar('document.getElementById("find").click()');
  await fallback.esperarPor('document.activeElement?.id === "travel-query"');
  await fallback.avaliar('document.querySelector(\'[data-stop="room/chat-002"]\').click()');
  await fallback.esperarPor('document.querySelector("dialog.tl[open]") && campus.painel.sala() === "chat-002"');
  console.log("The text directory opened the matching screen without WebGL.");
} finally {
  await fallback.fechar();
}
