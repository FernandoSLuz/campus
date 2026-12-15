// Exercise the supported API, normal installed routes and the same controls
// available to the user. No tool stores, third-party services or sender.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startCampus, SnapshotError } from "campus/api";
import { abrirNavegador } from "./navegador.mjs";
import { principal } from "../../servidor/campus.mjs";

const fixture = JSON.parse(readFileSync(new URL("../../examples/snapshot/workspace.json", import.meta.url)));
const host = await startCampus(fixture);
let nav;
const read = (value) => nav.avaliar(value);
const wait = (value) => nav.esperarPor(value, 18_000);
const click = (selector) => read(`document.querySelector(${JSON.stringify(selector)}).click()`);
const close = () => read("document.querySelector('dialog[open]').close()");
async function shot(name) {
  if (process.env.CAMPUS_PROOF_DIR) writeFileSync(join(process.env.CAMPUS_PROOF_DIR, name + ".png"), await nav.fotografar());
}
const variants = {
  isometric: ["", ""], explore: ["camera=third", "camera=first"],
  platform: ["dimension=2d", "dimension=3d"], flight: ["camera=chase", "camera=cockpit"],
};
async function checkView(mode, pack, mobile) {
  const variant = variants[mode][Number(mobile)];
  const url = host.urlFor({ mode, pack }) + "&motion=off&" + variant;
  await nav.enviar("Emulation.setDeviceMetricsOverride", {
    width: mobile ? 390 : 1360, height: mobile ? 844 : 850, deviceScaleFactor: 1, mobile,
  });
  await nav.enviar("Page.navigate", { url });
  await wait(`location.href === ${JSON.stringify(url)} && window.campus?.estado?.mundo?.modo === "snapshot" &&
    (campus.cena?.medidas().draws > 0 || campus.cena?.medidas().quadros > 0) && !document.getElementById("opening").offsetHeight`);
  const view = await read(`(() => {
    const metrics = campus.cena.medidas();
    return { pack: document.documentElement.dataset.pacote, first: metrics.first, cockpit: metrics.cockpit,
      side: metrics.side, source: document.getElementById("current-tool").textContent,
      queue: document.querySelectorAll("#fila [data-sala]").length,
      overflow: document.documentElement.scrollWidth - innerWidth,
      error: campus.estado.erroDaCena, requests: !document.getElementById("proximo").disabled };
  })()`);
  assert.equal(view.pack, pack === "studio" ? "escritorio-facetado" : "estacao-orbital");
  assert.equal(view.source, "Field Notes");
  assert.equal(view.queue, 2);
  assert.equal(view.requests, true);
  assert.ok(view.overflow <= 1, "Page overflow");
  assert.ok(!view.error);
  if (mode === "explore") assert.equal(view.first, mobile);
  if (mode === "platform") assert.equal(view.side, !mobile);
  if (mode === "flight") assert.equal(view.cockpit, mobile);
  await shot(`${mode}-${pack}-${mobile ? "phone" : "desktop"}`);
  await click("#find");
  await wait("document.querySelector('#travel[open] [data-stop]')");
  const stops = await read(`(() => {
    const select = document.getElementById("travel-kind");
    select.value = "request";
    select.dispatchEvent(new Event("change"));
    return [...document.querySelectorAll("#travel-results [data-stop]")].map(b => b.dataset.stop).sort();
  })()`);
  assert.deepEqual(stops, ["room/session:design", "room/session:paths"]);
  await close();
  await click('#fila [data-abrir-tela="session:design"]');
  await wait("document.querySelector('dialog.tl[open] .session-facts')");
  assert.match(await read("document.querySelector('dialog.tl').innerText"), /approval/i);
  assert.equal(await read("document.querySelector('dialog.tl .tl-toggle, dialog.tl .session-command, dialog.tl a')"), null);
  await close();
  await click("#abrir-uso");
  await wait("document.querySelector('#uso[open] [role=meter]')");
  const limits = await read(`[...document.querySelectorAll('#uso [role=meter]')].map(b => +b.getAttribute('aria-valuenow')).sort((a,b)=>a-b)`);
  assert.deepEqual(limits, [8, 16]);
  await close();
  await click("#open-archive");
  await wait(`document.querySelector('#archive-list [data-chat="session:old"]')?.textContent.includes('Autumn survey')`);
  await close();
  await click("#choose-tool");
  await wait("document.querySelector('#guia[open]') && document.getElementById('guide-choose').hidden");
  assert.ok(await read("document.querySelector('#guide-source').innerText.includes('Read-only')"));
  await close();
  console.log("PASS", mode, pack, mobile ? "phone" : "desktop", variant);
}

try {
  nav = await abrirNavegador({ url: "about:blank", largura: 1360, altura: 850 });
  for (const mode of Object.keys(variants)) for (const pack of ["studio", "orbital"]) {
    for (const mobile of [false, true]) await checkView(mode, pack, mobile);
  }
  // A bare URL on the same host stays isolated even without a tool selector.
  const base = new URL("/", host.url).href;
  await nav.enviar("Page.navigate", { url: base });
  await wait(`location.href === ${JSON.stringify(base)} && window.campus?.estado?.mundo?.modo === "snapshot" && campus.cena`);
  assert.ok(await read("!document.getElementById('tool-picker').open && !document.querySelector('.tl-toggle')"));
  await click("#proximo");
  await wait("campus.estado.atual?.startsWith('session:')");
  assert.throws(() => host.update({ ...fixture, sessions: [null] }), SnapshotError);
  await wait("campus.estado.desconectado");
  assert.equal(await read("campus.estado.mundo.salas.length"), 4);
  host.update(fixture);
  await wait("!campus.estado.desconectado");
  const changed = structuredClone(fixture);
  changed.name = "Test <strong>host</strong>";
  changed.sessions[0].title = "<b>Canopy</b>";
  changed.providers[0].limits[0].usedPercent = 0;
  host.update(changed);
  await wait("document.getElementById('lista').textContent.includes('<b>Canopy</b>')");
  assert.equal(await read("document.querySelector('#current-tool strong')"), null);
  assert.equal(await read("document.getElementById('current-tool').textContent"), changed.name);
  await click("#abrir-uso");
  await wait("document.querySelector('#uso [role=meter][aria-valuenow=\"100\"]')");
  const noLimits = structuredClone(changed);
  delete noLimits.providers[0].limits;
  host.update(noLimits);
  await wait("document.getElementById('uso-limites').textContent === 'On the map' && !document.querySelector('#uso [role=meter]')");
  host.update(changed);
  await wait("document.getElementById('uso-limites').textContent === 'Usage limits' && document.querySelector('#uso [role=meter]')");
  assert.ok(await read("!document.getElementById('uso-periodo').hidden"));
  await close();
  await click('[data-abrir-tela="session:trees"]');
  await wait("document.querySelector('dialog.tl[open] .session-facts')");
  host.update({ version: 1, sessions: [{ id: "trees", title: "Filed", status: "archived" }] });
  await wait("!document.querySelector('dialog.tl[open]')");
  await wait("document.getElementById('aviso').textContent.includes('All sessions are in History')");
  host.update({ version: 1, sessions: [] });
  await wait("document.getElementById('aviso').textContent.includes('No sessions in this workspace')");
  host.update(fixture);
  await wait("!document.getElementById('aviso').offsetHeight && document.querySelectorAll('#fila [data-sala]').length === 2");
  console.log("PASS isolated launch, request navigation, validation, recovery, inert labels, limits, history and empty workspace");
} catch (error) {
  if (nav) {
    await shot("snapshot-failure");
    console.error(await read(`[location.search,document.title,document.querySelector("dialog[open]")?.id,
      document.getElementById("aviso")?.textContent, window.campus?.estado?.erroDaCena]`).catch(() => []));
  }
  throw error;
} finally {
  await nav?.fechar();
  await host.close();
}

// A second host uses the file transport with WebGL disabled. There are no
// manual reloads or direct calls to the page's internal receive function.
const dir = mkdtempSync(join(tmpdir(), "campus-api-browser-"));
const file = join(dir, "workspace.json");
const replace = (raw) => {
  writeFileSync(file + ".new", raw, { mode: 0o600 });
  renameSync(file + ".new", file);
};
let child;
nav = null;
try {
  replace(JSON.stringify({ ...fixture, name: "A".repeat(80) }));
  child = await principal(["snapshot", file], {}, { quiet: true });
  nav = await abrirNavegador({ url: "http://127.0.0.1:" + child.port + "/?mode=platform",
    largura: 320, altura: 695, bandeiras: ["--disable-webgl"] });
  await wait("window.campus?.estado?.mundo?.modo === 'snapshot' && !campus.cena");
  assert.ok(await read("document.documentElement.scrollWidth <= innerWidth + 1"));
  await click("#find");
  await wait("document.activeElement?.id === 'travel-query'");
  await click('[data-stop="room/session:trees"]');
  await wait("document.querySelector('dialog.tl[open] .session-facts') && campus.painel.sala() === 'session:trees'");
  assert.ok(await read("!document.querySelector('dialog.tl .tl-toggle')"));
  await close();
  replace('{"version":1,"sessions":[null]}');
  await wait("campus.estado.desconectado");
  assert.equal(await read("campus.estado.mundo.salas.length"), 4);
  replace(JSON.stringify({ version: 1, name: "Sketchbook", sessions: [{ id: "new", title: "New drawing" }] }));
  await wait("!campus.estado.desconectado && document.getElementById('lista').textContent.includes('New drawing')");
  assert.equal(await read("campus.estado.mundo.salas.length"), 1);
  await nav.enviar("Page.navigate", { url: "http://127.0.0.1:" + child.port + "/?tool=old&mode=platform" });
  await wait("document.querySelector('#tool-picker[open] #tool-home:not([hidden])')");
  assert.equal(await read("document.querySelectorAll('.tool-card').length"), 0);
  await click("#tool-home");
  await wait("window.campus?.estado?.mundo?.modo === 'snapshot' && !campus.cena");
  assert.equal(await read("new URL(location.href).searchParams.get('tool')"), "snapshot");
  console.log("PASS live file export, text-only navigation at 320px, bad bookmark recovery, rejected update and atomic recovery");
} finally {
  await nav?.fechar();
  await child?.close();
  rmSync(dir, { recursive: true, force: true });
}
