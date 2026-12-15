#!/usr/bin/env node
// First-launch proof. It deliberately starts without a primary world so a
// browser cannot inherit a demo or live source before the user chooses one.
import assert from "node:assert/strict";
import { criarServidor } from "../../servidor/http.js";
import { createTools } from "../../servidor/tools.js";
import { abrirNavegador } from "./navegador.mjs";
import { fixtures } from "./tool-fixtures.mjs";

const allowed = ["codex", "claude", "pi", "paseo", "opencode"];
const stores = fixtures();
stores.write("empty/.keep", "");
stores.env.PI_CODING_AGENT_SESSION_DIR = stores.path("empty");
stores.env.PASEO_HOME = stores.path("no-profile");
stores.env.OPENCODE_DB = stores.write("damaged.sqlite", "fictional damaged database");
const sourceTools = createTools({ initial: "codex", allowed, ...stores });
const server = criarServidor({ porta: 0, tools: sourceTools });
const [serve] = server.servidor.listeners("request");
let outages = 1;
server.servidor.off("request", serve).on("request", (req, res) => {
  if (outages && req.url === "/eventos?tool=codex") {
    outages--;
    return res.writeHead(503).end();
  }
  return serve(req, res);
});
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
  for (const id of ["orca", "t3"]) {
    await click(`#tool-list [data-tool=${id}]`);
    const command = await read("document.getElementById('tool-command').textContent");
    assert.equal(command, "npm start -- --tool " + id + (id === "t3" ? ' --t3-project "/path/to/project"' : ""));
    assert.match(await read("document.getElementById('tool-result').textContent"), /Campus source folder/);
    assert.ok(await read("document.getElementById('tool-connect').hidden"));
    await click("#tool-back");
  }
  await read("document.querySelector('#tool-list [data-tool=claude]').focus()");
  for (const type of ["rawKeyDown", "keyUp"]) {
    await nav.enviar("Input.dispatchKeyEvent", { type, key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  }
  assert.equal(await read("document.activeElement.dataset.tool"), "codex");
  assert.equal(await read("document.querySelectorAll('[aria-checked=true][role=radio]').length"), 1);
  assert.ok(await read("document.getElementById('tool-detail').hidden"));
  await click("#tool-list [data-tool=codex]");
  assert.equal(await openedSource(), false, "selecting a card must not connect yet");
  assert.ok(await read("document.getElementById('tool-command').hidden"));
  assert.equal(await read("document.getElementById('tool-command').textContent"), "");
  assert.equal(await read("document.getElementById('tool-connect').disabled"), false);
  await read("document.getElementById('tool-connect').disabled=true; dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))");
  await wait("document.querySelector('#tool-list [data-tool=pi]') && document.getElementById('tool-detail').hidden");
  for (const [id, pattern] of [["pi", /No saved sessions/], ["paseo", /No local data/], ["opencode", /read this workspace/]]) {
    await click(`#tool-list [data-tool=${id}]`);
    await click("#tool-connect");
    await wait("document.getElementById('tool-connect').textContent === 'Try again'");
    assert.match(await read("document.getElementById('tool-result').textContent"), pattern);
    assert.equal(await read("Boolean(window.campus?.estado?.mundo)"), false);
    await click("#tool-back");
    assert.equal(await read("document.activeElement.dataset.tool"), id);
  }
  await click("#tool-list [data-tool=codex]");
  await click("#tool-connect");
  await wait("window.campus?.estado?.mundo?.modo === 'codex' && window.campus.cena");
  assert.equal(await read("new URL(location.href).searchParams.get('tool')"), "codex");
  assert.equal(outages, 0, "the first stream connection must have received 503");
  assert.equal(await read("window.campus.estado.fluxo !== null"), true);
  assert.equal(await read("document.getElementById('tool-picker').open"), false);
  console.log("first launch: no world, stream or renderer before Connect; one source selected; connected Codex successfully");
} finally {
  await nav?.fechar();
  await server.fechar();
  stores.close();
}
