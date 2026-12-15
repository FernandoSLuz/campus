#!/usr/bin/env node
// Real browser, isolated home, injected folder chooser, fictional Pi executable.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { startDesktop } from "../../desktop/start.mjs";
import { abrirNavegador } from "./navegador.mjs";
import { fixtures, SESSION } from "./tool-fixtures.mjs";

const f = fixtures();
const choices = [null, f.home, null, f.home];
const requests = [];
const env = { ...f.env, PATH: "", CAMPUS_PI_BIN: f.write("pi-fixture.mjs", `
  import {readFileSync} from "node:fs";
  if (process.cwd() !== ${JSON.stringify(f.home)} || !process.argv.some(x => x.endsWith("${SESSION}.jsonl"))) process.exit(1);
  console.log("Local reply to " + readFileSync(0, "utf8"));
`) };
f.write(".pi/agent/sessions/unused/" + SESSION + ".jsonl", f.lines(
  { type: "session", id: SESSION, cwd: f.home },
  { type: "message", message: { role: "assistant", stopReason: "stop" } }
));
env.CAMPUS_T3_BIN = f.write("t3-fixture.mjs", `
  const args = process.argv.slice(2);
  if (args[0] !== "thread" || args[1] !== "list" || args[2] !== "--project" || args[3] !== process.cwd()) process.exit(1);
  console.log(JSON.stringify([{ threadId: "${SESSION}", projectId: "project", title: "Harbor lights",
    status: "running", providerInstanceId: "codex", latestRunId: "open", createdAt: 1200, updatedAt: 1234 }]));
`);
const app = await startDesktop({ env, choose: async access => { requests.push(access); return choices.shift(); }, show: async () => {} });
let page;
const read = (expression) => page.avaliar(expression);
const wait = (expression) => page.esperarPor(expression, 20_000);
const select = (s) => `document.querySelector(${JSON.stringify(s)})`;
const click = (s) => read(`${select(s)}.click()`);
const visible = (s) => `${select(s)}?.getClientRects().length > 0`;
const shot = async (name) => {
  if (process.env.CAMPUS_PROOF_DIR) writeFileSync(join(process.env.CAMPUS_PROOF_DIR, name + ".png"), await page.fotografar());
};
const canvas = select("#tela");
const resolution = select("#resolution");
async function density(choice) {
  await read(`${resolution}.value = "${choice}"; ${resolution}.dispatchEvent(new Event('change'))`);
  await read("new Promise(ok => requestAnimationFrame(() => requestAnimationFrame(() => ok(true))))");
  return read(`${canvas}.width`);
}

try {
  page = await abrirNavegador({ url: app.url + "&motion=off", largura: 1420, altura: 920 });
  const pi = ".tool-card[data-tool='pi']";
  await wait(visible(pi));
  await shot("source-list");
  await click(".tool-card[data-tool='t3']");
  await wait(visible("#tool-connect"));
  assert.match(await read(`${select("#tool-access")}.textContent`), /Read-only/);
  assert.match(await read(`${select("#tool-connect")}.textContent`), /Browse a T3 project/);
  await shot("t3-read");
  await click("#tool-connect");
  await wait(`${select("#tool-result")}.textContent === "No folder selected."`);
  assert.equal(await read(`${select("#tool-connect")}.disabled`), false);
  await click("#tool-connect");
  await wait("window.campus?.estado?.mundo?.modo === 't3' && document.querySelector('[data-abrir-tela]')");
  assert.equal(new URL(await read("location.href")).searchParams.get("desktop"), "1");
  assert.equal(await read("fetch('/prompt', {method:'POST'}).then(r => r.status)"), 405);
  await click("#choose-tool");
  await wait(visible(pi));
  await click(pi);
  await wait(visible("#project-connect"));
  await shot("trusted-project");
  await click("#project-connect");
  await wait(`${select("#tool-result")}.textContent === "No folder selected."`);
  assert.equal(await read("window.campus.estado.mundo.modo"), "t3");
  await click("#project-connect");
  await wait("window.campus?.estado?.mundo?.modo === 'pi' && document.querySelector('[data-abrir-tela]')");
  const next = new URL(await read("location.href"));
  assert.notEqual(next.origin, new URL(app.url).origin);
  assert.equal(next.searchParams.get("desktop"), "1");
  assert.ok(!next.href.includes(f.home));
  assert.deepEqual(choices, []);
  assert.deepEqual(requests, ["read", "read", "review", "review"]);
  assert.ok(await read(`${select("#onde")}.clientWidth >= 180`), "preserve session title on laptops");
  await click("[data-abrir-tela]");
  await wait("document.querySelector('dialog.tl[open] .session-command')");
  await click(".tl-toggle");
  await wait(visible(".tl-submit:not([hidden])"));
  await page.enviar("Input.insertText", { text: "the current project" });
  await click(".tl-submit:not([hidden])");
  await wait(`${select(".tl-message")}.readOnly`);
  await click(".tl-submit:not([hidden])");
  await wait(`${select(".tl-exchange")}?.textContent.includes('Local reply to the current project')`);
  await shot("trusted-reply");
  await click(".tl-fechar");

  await page.enviar("Emulation.setDeviceMetricsOverride", { width: 1760, height: 1024, deviceScaleFactor: 1, mobile: false });
  await wait(`${canvas}.clientWidth >= 1330 && ${canvas}.width >= 1330`);
  for (const mode of ["isometric", "explore", "platform", "flight"]) {
    next.searchParams.set("mode", mode);
    next.searchParams.set("resolution", "auto");
    if (mode !== "isometric") await page.enviar("Page.navigate", { url: next.href });
    await wait(`window.campus?.estado?.mundo?.modo === 'pi' && ${select("#gameplay")}.value === "${mode}" &&
      !${select("#opening")}.offsetHeight && ${canvas}.width >= 1000`);
    const normal = await density("auto");
    const low = await density("economy");
    const high = await density("detail");
    assert.ok(low < normal && high >= normal, `${mode} density ${low} ${normal} ${high}`);
    assert.equal(await read("new URL(location.href).searchParams.get('resolution')"), "detail");
    assert.equal(await read("localStorage.getItem('campus.resolution')"), "detail");
    assert.equal(await read("window.campus.estado.mundo.modo"), "pi");
    console.log(mode, "drawing widths at economy, adaptive and high detail", low, normal, high);
  }
  await click("#choose-tool");
  await wait(visible(pi));
  await click(pi);
  await wait(visible("#project-disable"));
  await click("#project-disable");
  await wait("window.campus?.estado?.mundo?.modo === 'pi' && !document.getElementById('tool-picker').open");
  assert.equal(await read("fetch('/prompt', {method:'POST'}).then(r => r.status)"), 405);
  await click("#choose-tool");
  await wait(visible(pi));
  await click(pi);
  assert.ok(await read("document.getElementById('project-disable').hidden"));
  assert.match(await read("document.getElementById('tool-access').textContent"), /Read-only/);
  const missing = await startDesktop({
    env: { ...env, CAMPUS_T3_BIN: f.path("missing-t3") },
    show: async () => {},
  });
  try {
    await page.enviar("Page.navigate", { url: missing.url });
    await wait(`location.origin === ${JSON.stringify(new URL(missing.url).origin)} && ${visible(".tool-card[data-tool=t3]")}`);
    await click(".tool-card[data-tool=t3]");
    assert.ok(await read(`${select("#tool-connect")}.hidden && ${select("#tool-command")}.hidden`));
    const help = await read(`${select("#tool-detail")}.innerText`);
    assert.match(help, /T3 CLI/);
    assert.match(help, /restart Campus/);
    assert.match(help, /one T3 project/);
    assert.doesNotMatch(help, /read-only T3 session|provider limits/i);
    await shot("t3-unavailable");
  } finally {
    await missing.close();
  }
  console.log("Desktop chooser, missing T3 CLI, cancellation, project switch, reviewed prompt, access revocation and resolution checks passed");
} catch (err) {
  if (page) await shot("desktop-failure").catch(() => {});
  throw err;
} finally {
  await page?.fechar();
  await app.close();
  f.close();
}
