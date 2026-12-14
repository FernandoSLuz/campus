#!/usr/bin/env node
// First-launch proof. It deliberately starts without a primary world so a
// browser cannot inherit a demo or live source before the user chooses one.
import assert from "node:assert/strict";
import { criarServidor } from "../../servidor/http.js";
import { createTools } from "../../servidor/tools.js";
import { abrirNavegador } from "./navegador.mjs";
import { fixtures } from "./tool-fixtures.mjs";

const allowed = ["codex", "claude"];
const stores = fixtures();
const sourceTools = createTools({ initial: "codex", allowed, ...stores });
const server = criarServidor({ porta: 0, tools: sourceTools });
let nav;
const read = (expression) => nav.avaliar(expression);
const wait = (expression) => nav.esperarPor(expression, 18_000);
const click = (selector) => read(`document.querySelector(${JSON.stringify(selector)}).click()`);

try {
  const base = `http://127.0.0.1:${await server.abrir()}`;
  nav = await abrirNavegador({ url: `${base}/?mode=platform&pack=studio`, largura: 1100, altura: 760 });
  await wait("document.getElementById('tool-picker')?.open");
  await wait("document.querySelector('#tool-list [data-tool=codex]')");
  await read("document.dispatchEvent(new Event('visibilitychange'))");
  await nav.enviar("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await nav.enviar("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  assert.ok(await read("document.getElementById('tool-picker').open"));
  const openedSource = () => read(`performance.getEntriesByType("resource").some(({ name }) => {
    const path = new URL(name).pathname;
    return path.startsWith("/three/") || ["/mundo", "/eventos", "/carregar-pacote.js"].includes(path);
  })`);
  assert.equal(await openedSource(), false, "the catalog must not preload a world or renderer");
  const before = await read(`({
    world: Boolean(window.campus?.estado?.mundo),
    stream: Boolean(window.campus?.estado?.fluxo),
    renderer: Boolean(window.campus?.cena),
    checked: document.querySelectorAll('[role=radio][aria-checked=true]').length,
    connectDisabled: document.getElementById('tool-connect').disabled
  })`);
  assert.deepEqual(before, { world: false, stream: false, renderer: false, checked: 0, connectDisabled: true });
  assert.equal(await read("document.querySelector('#tool-list [data-tool=codex]').dataset.state"), "detected");
  assert.equal(await read("document.querySelector('#tool-list [data-tool=claude]').dataset.state"), "detected");
  assert.equal(await read("document.querySelector('#tool-list [data-tool=orca]').dataset.state"), "disabled");
  await read("document.querySelector('#tool-list [data-tool=claude]').focus()");
  for (const type of ["rawKeyDown", "keyUp"]) {
    await nav.enviar("Input.dispatchKeyEvent", { type, key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  }
  assert.equal(await read("document.activeElement.dataset.tool"), "codex");
  assert.equal(await read("document.querySelectorAll('[aria-checked=true][role=radio]').length"), 1);
  assert.ok(await read("document.getElementById('tool-detail').hidden"));
  await click("#tool-list [data-tool=codex]");
  assert.equal(await openedSource(), false, "selecting a card must not connect yet");
  assert.equal(await read("document.getElementById('tool-connect').disabled"), false);
  await click("#tool-connect");
  await wait("window.campus?.estado?.mundo?.modo === 'codex' && window.campus.cena");
  assert.equal(await read("new URL(location.href).searchParams.get('tool')"), "codex");
  assert.equal(await read("window.campus.estado.fluxo !== null"), true);
  console.log("first launch: no world, stream or renderer before Connect; one source selected; connected Codex successfully");
} finally {
  await nav?.fechar();
  await server.fechar();
  stores.close();
}
