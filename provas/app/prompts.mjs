#!/usr/bin/env node
// Exercise the production monitor, its real loopback HTTP gate and session
// reader. The last step is a receipt from a fixture, never an agent account.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { createTools } from "../../servidor/tools.js";
import { criarServidor } from "../../servidor/http.js";
import { createPrompts } from "../../servidor/prompts.js";
import { abrirNavegador } from "./navegador.mjs";
import { fixtures, SESSION } from "./tool-fixtures.mjs";

const stores = fixtures();
const tools = createTools({ initial: "codex", allowed: ["codex", "pi"], prompts: ["codex"], ...stores });
const deliveries = [];
let note, clockSkew = 0;
const prompts = createPrompts({
  now: () => Date.now() + clockSkew,
  delivery: (target) => ({ route: "codex", note, async send(message) {
    deliveries.push({ target, message });
    return { status: "completed", reply: "Received <img src=x> & <script>plain text</script>" };
  } }),
});
const server = criarServidor({ porta: 0, tools, prompts });
const draft = "How do the two services share a cache?\nUse <code> and keep it short.";
let browser;
const read = (expression) => browser.avaliar(expression);
const wait = (expression) => browser.esperarPor(expression, 20_000);
const click = (selector) => read(`document.querySelector(${JSON.stringify(selector)}).click()`);
async function shot(name) {
  if (process.env.CAMPUS_PROOF_DIR) writeFileSync(join(process.env.CAMPUS_PROOF_DIR, name + ".png"), await browser.fotografar());
}
const input = "document.querySelector('.tl-message')";
const open = (i) => read(`document.querySelectorAll('[data-abrir-tela]')[${i}].click()`);
const visible = (selector) => `document.querySelector("${selector}")?.getClientRects().length > 0`;
async function viewport(width, height) {
  await browser.enviar("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width <= 420 });
  await read("new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(() => ok(true))))");
  assert.equal(await read(`[...document.querySelectorAll(".tl-moldura, .tl-write, .tl-write-actions, .tl-rodape")]
    .every(node => node.scrollWidth <= node.clientWidth + 1)`), true, "horizontal overflow at " + width);
  assert.equal(await read(`document.querySelector(".tl-toggle").getBoundingClientRect().bottom <= innerHeight + 1`), true);
}
try {
  const base = "http://127.0.0.1:" + await server.abrir();
  browser = await abrirNavegador({ url: base + "/?mode=platform&dimension=2d&motion=off&tool=codex", largura: 1280, altura: 800 });
  await wait("window.campus?.estado?.mundo?.modo === 'codex' && !document.getElementById('opening').offsetHeight");
  await wait("document.querySelectorAll('[data-abrir-tela]').length > 1");
  const rooms = await read("[...document.querySelectorAll('[data-abrir-tela]')].map(b => b.dataset.abrirTela)");
  const index = rooms.findIndex((room) => tools.source("codex").targetFor({ id: room })?.session === SESSION);
  assert.ok(index >= 0);
  await open(index);
  await wait("document.querySelector('dialog.tl[open] .session-command')");
  await click(".tl-toggle");
  await wait(visible(".tl-submit:not([hidden])"));
  assert.ok(await read(`document.activeElement === ${input}`));
  await browser.enviar("Input.insertText", { text: draft });
  await read(`${input}.setSelectionRange(2, 6); ${input}.dispatchEvent(new KeyboardEvent("keydown",
    { key: "Enter", ctrlKey: true, isComposing: true, bubbles: true }))`);
  assert.equal(await read(`${input}.readOnly`), false, "IME must not review or send");
  await shot("editor");
  const stamp = await read('document.querySelector(".tl-atualizado").textContent');
  await wait(`document.querySelector(".tl-atualizado").textContent !== ${JSON.stringify(stamp)}`);
  assert.deepEqual(await read(`[${input}.selectionStart, ${input}.selectionEnd, ${input}.value]`), [2, 6, draft]);
  await click(".tl-fechar");
  await open(index === 0 ? 1 : 0);
  await wait("document.querySelector('.tl-secoes').textContent.length > 0");
  await click(".tl-toggle");
  assert.equal(await read(input + ".value"), "");
  await click(".tl-fechar");
  await open(index);
  await wait("document.querySelector('dialog.tl[open] .session-command')");
  await click(".tl-toggle");
  assert.equal(await read(input + ".value"), draft);
  assert.equal(await read("JSON.stringify([localStorage, sessionStorage]).includes('How do the')"), false);
  await browser.enviar("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, modifiers: 2 });
  await wait(input + ".readOnly");
  assert.equal(deliveries.length, 0);
  assert.equal(await read('document.activeElement.textContent'), "Edit");
  const reviewTime = await read('document.querySelector(".tl-atualizado").textContent');
  await wait(`document.querySelector(".tl-atualizado").textContent !== ${JSON.stringify(reviewTime)}`);
  assert.ok(await read(input + ".readOnly"), "passive polling preserves the reviewed ticket");
  note = "This will queue behind the active turn.";
  await wait("!" + input + ".readOnly");
  assert.equal(await read(input + ".value"), draft);
  assert.equal(deliveries.length, 0);
  await click(".tl-submit:not([hidden])");
  assert.ok(await read("document.querySelector('.tl-write').textContent.includes('queue behind')"));
  clockSkew = 181000;
  await wait("!" + input + ".readOnly");
  assert.equal(await read(input + ".value"), draft);
  assert.equal(deliveries.length, 0);
  await click(".tl-submit:not([hidden])");
  assert.ok(await read(input + ".readOnly"));
  await viewport(390, 844);
  await shot("mobile-review");
  await viewport(320, 568);
  await viewport(740, 360);
  await viewport(390, 844);
  await click(".tl-submit:not([hidden])");
  await wait("document.querySelector('.tl-write-status').textContent === 'Reply received.'");
  assert.equal(deliveries.length, 1);
  assert.equal(deliveries[0].target.session, SESSION);
  assert.equal(deliveries[0].message, draft);
  assert.equal(await read("document.querySelectorAll('.tl-exchange :is(script, img, code)').length"), 0);
  assert.ok(await read("document.querySelector('.tl-exchange').textContent.includes('<img src=x>')"));
  await click(".tl-toggle");
  await wait(visible(".tl-tela"));
  await click(".tl-fechar");
  await browser.enviar("Page.navigate", { url: base + "/?mode=flight&tool=pi&motion=off" });
  await wait("window.campus?.estado?.mundo?.modo === 'pi' && document.querySelector('[data-abrir-tela]')");
  await open(0);
  await wait("document.querySelector('dialog.tl[open] .session-command')");
  await click(".tl-toggle");
  await browser.enviar("Input.insertText", { text: draft });
  assert.equal(await read('document.querySelectorAll(".tl-submit:not([hidden])").length'), 0);
  assert.equal(deliveries.length, 1);
  await shot("mobile-draft");
  console.log("Prompt editor OK. Stable focus, queue changes, expired reviews, room isolation, mobile sizes, draft-only access and one verified receipt.");
} finally {
  await browser?.fechar();
  await server.fechar();
  stores.close();
}
