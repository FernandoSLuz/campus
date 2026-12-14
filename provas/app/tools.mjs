#!/usr/bin/env node
// Actual HTTP routes, a disposable local store per format, no external host.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { TOOLS } from "../../nucleo/tools.js";
import { criarServidor } from "../../servidor/http.js";
import { createTools } from "../../servidor/tools.js";
import { abrirNavegador } from "./navegador.mjs";
import { fixtures, SECRET } from "./tool-fixtures.mjs";

const stores = fixtures();
const allowed = TOOLS.map((tool) => tool.id).filter((id) => id !== "t3");
const allViews = process.argv.includes("--all-views");
const tools = createTools({ initial: "codex", allowed, ...stores });
const server = criarServidor({ porta: 0, tools });
let nav;
const wait = (expression) => nav.esperarPor(expression, 18_000);
const read = (expression) => nav.avaliar(expression);
const shot = async (name) => {
  if (!process.env.CAMPUS_PROOF_DIR) return;
  await read("new Promise(resolve => setTimeout(()=>requestAnimationFrame(()=>resolve(true)), 260))");
  writeFileSync(join(process.env.CAMPUS_PROOF_DIR, name + ".png"), await nav.fotografar());
};
const click = (selector) => read(`document.querySelector(${JSON.stringify(selector)}).click()`);
const ready = (id) => wait(`window.campus?.estado?.mundo?.modo === "${id}" && window.campus.cena && !document.getElementById('opening').offsetHeight`);
// Keep the usual browser run short. The release pass crosses every local
// reader with both styles in every mode. Each pair visits both viewport sizes
// and both cameras, rotating their assignment to each style across readers.
function* viewCases() {
  if (!allViews) {
    yield* [
      ["antigravity", "explore"], ["cursor", "flight"], ["pi", "isometric"],
      ["copilot", "isometric", "studio"], ["opencode", "platform"], ["hermes", "explore", "studio"],
      ["orca", "flight", "studio"], ["emdash", "isometric", "studio"], ["paseo", "explore"], ["dsh", "platform"],
    ];
    return;
  }
  const views = {
    isometric: ["", ""], explore: ["camera=third", "camera=first"],
    flight: ["camera=chase", "camera=cockpit"], platform: ["dimension=2d", "dimension=3d"],
  };
  for (const [i, id] of allowed.entries()) {
    for (const [j, mode] of Object.keys(views).entries()) {
      for (const [k, pack] of ["studio", "orbital"].entries()) {
        yield [id, mode, pack, views[mode][(i + k) % 2], (Math.floor(i / 2) + j + k) % 2 === 0];
      }
    }
  }
}
async function verifyView(mode, pack, variant) {
  await wait("campus.cena.medidas().draws > 0 || campus.cena.medidas().quadros > 0");
  const view = await read(`(() => {
    const metrics = campus.cena.medidas();
    const world = campus.estado.mundo;
    return {
      style: document.documentElement.dataset.pacote,
      first: metrics.first, cockpit: metrics.cockpit, side: metrics.side,
      rooms: world.salas.filter(s => !s.arquivada).map(s => "room/" + s.id).sort(),
      providers: world.provedores.map(p => "provider/" + p.id).sort(),
    };
  })()`);
  assert.equal(view.style, pack === "studio" ? "escritorio-facetado" : "estacao-orbital");
  if (mode === "explore") assert.equal(view.first, variant === "camera=first");
  if (mode === "platform") assert.equal(view.side, variant === "dimension=2d");
  if (mode === "flight") assert.equal(view.cockpit, variant === "camera=cockpit");
  assert.ok(view.rooms.length);
  await click("#find");
  await wait("document.querySelector('#travel[open] [data-stop]')");
  const stops = await read(`(() => {
    const el = id => document.getElementById(id);
    const list = kind => {
      const select = el("travel-kind");
      select.value = kind;
      select.dispatchEvent(new Event("change"));
      for (let i = 0; !el("travel-more").hidden && i < 10; i++) el("travel-more").click();
      return [...el("travel-results").children].map(b => b.dataset.stop).sort();
    };
    return { rooms: list("thread"), providers: list("provider") };
  })()`);
  assert.deepEqual(stops.rooms, view.rooms);
  // The provider filter includes one additional "Data centers" destination.
  assert.deepEqual(stops.providers, view.providers.length ? [...view.providers, "usage"] : []);
  await read("document.getElementById('travel').close()");
  if (view.providers.length) {
    await click("#abrir-uso");
    await wait("document.querySelector('#uso[open] .session-rows .uso-sala')");
    assert.equal(await read("document.querySelectorAll('#uso [role=meter]').length"), 0);
    await read("document.getElementById('uso').close()");
  }
}
async function viewport(width, height, scale = 1) {
  await nav.enviar("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 900 });
  await read(`new Promise(resolve => {document.documentElement.style.fontSize = "${scale * 100}%";requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))})`);
}
async function tap(selector) {
  const point = await read(`(() => {
    const item = document.querySelector(${JSON.stringify(selector)});
    item.scrollIntoView({ block: "center" });
    const { left, top, width, height } = item.getBoundingClientRect();
    if (!width || !height) throw new Error("Control is hidden");
    return {x:left + width/2, y:top+height/2};
  })()`);
  for (const type of ["touchStart", "touchEnd"]) {
    const r = await nav.enviar("Input.dispatchTouchEvent", { type, touchPoints: type === "touchStart" ? [point] : [] });
    assert.ok(!r.error);
  }
}
try {
  const base = "http://127.0.0.1:" + await server.abrir();
  // This proof exercises switching after a known initial source. The normal
  // first-launch path is covered by prova:entry.mjs.
  nav = await abrirNavegador({ url: base + "/?mode=platform&pack=studio&dimension=2d&motion=off&tool=codex", largura: 1360, altura: 850 });
  await ready("codex");
  assert.equal(await read("document.getElementById('resumo').textContent"), "71 sessions · 12 on map");
  assert.equal(await read("document.querySelector('#proximo span').textContent"), "Switch tool");
  await click("#proximo");
  await wait("document.getElementById('tool-picker').open");
  // Reopen in the same event turn. A queued close from the first dialog
  // must never cancel the new lookup or release the camera controls.
  await read("document.getElementById('tool-picker').close(); document.getElementById('choose-tool').click()");
  await wait(`document.querySelectorAll('#tool-list [data-tool]').length === ${TOOLS.length}`);
  assert.equal(await read("document.querySelectorAll('[data-state=detected][data-tool]').length"), allowed.length);
  await shot("tools");
  for (const [w, h, scale] of [[390, 844, 1], [320, 568, 1], [360, 720, 2], [740, 360, 1], [1280, 820, 1]]) {
    await viewport(w, h, scale);
    const metrics = await read(`(() => {
      const dialog = document.getElementById("tool-picker");
      const cards = [...document.querySelectorAll(".tool-card")];
      return {page:document.documentElement.scrollWidth - innerWidth,dialog:dialog.scrollWidth - dialog.clientWidth,
        card:Math.max(...cards.map(c=>c.scrollWidth-c.clientWidth)),small:cards.some(c=>c.getBoundingClientRect().height<44)};
    })()`);
    console.log("Tool picker", w, h, scale, metrics);
    assert.ok(metrics.page <= 1 && metrics.dialog <= 1 && metrics.card <= 1 && !metrics.small);
    if (w === 390) await shot("tools-mobile");
  }
  await click("[data-tool=t3]");
  assert.equal(await read("document.getElementById('tool-connect').hidden"), true);
  await click("#tool-back");
  await read("document.querySelector('#tool-filter').focus()");
  await nav.enviar("Input.insertText", { text: "Claude" });
  await wait("document.querySelectorAll('.tool-card').length===1");
  await click("[data-tool=claude]");
  await click("#tool-connect");
  await ready("claude");
  assert.ok(await read("['mode=platform','pack=studio','dimension=2d','tool=claude'].every(s=>location.search.includes(s))"));
  await click("[data-abrir-tela]");
  await wait("document.querySelector('dialog.tl[open] .session-command code')?.textContent.startsWith('claude --resume')");
  assert.equal(await read("document.querySelector('.session-facts').textContent.includes('Skyline')"), true);
  assert.ok(await read("document.querySelector('dialog.tl').clientHeight < innerHeight * .85"));
  await shot("session");
  await read("document.querySelector('dialog.tl').close()");
  await viewport(390, 844);
  await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await tap("#choose-tool");
  await wait("document.querySelector('#tool-picker[open] [data-tool=codex]')");
  await tap("[data-tool=codex]");
  await wait("!document.querySelector('#tool-detail').hidden");
  await tap("#tool-connect");
  await ready("codex");
  await tap("#abrir-uso");
  await wait("document.querySelectorAll('#uso[open] .uso-sala').length === 12");
  const stamps = await read("[...document.querySelectorAll('#uso .session-rows time')].map(t=>t.dateTime)");
  assert.equal(stamps.length, 12);
  assert.deepEqual(stamps, stamps.slice().sort().reverse());
  assert.equal(await read("document.querySelector('#uso-atividade').hidden"), true);
  assert.equal(await read("document.querySelector('#uso-periodo').hidden"), true);
  await shot("model-sessions");
  await tap("#uso .uso-sala");
  await wait("document.querySelector('dialog.tl[open] .session-command code')?.textContent.startsWith('codex resume')");
  for (const [width, height, scale] of [[320, 568, 1], [740, 360, 1], [360, 720, 2], [390, 844, 1]]) {
    await viewport(width, height, scale);
    assert.ok(await read(`(() => {
      const frame = document.querySelector('dialog.tl[open]'), body = frame.querySelector('.tl-tela');
      const copy = body.querySelector('.session-command button');
      copy.scrollIntoView({block:'nearest', behavior:'instant'});
      const r = copy.getBoundingClientRect(), b = body.getBoundingClientRect();
      return frame.clientHeight <= innerHeight && body.scrollWidth <= body.clientWidth + 1 &&
        r.top >= b.top - 1 && r.bottom <= b.bottom + 1 && r.right <= b.right + 1;
    })()`), "Session action must be reachable at " + width + "px");
  }
  await shot("session-mobile");
  await read("document.querySelector('dialog.tl').close()");
  await click("#open-archive");
  await wait("document.querySelectorAll('#archive-list [data-chat]').length === 40");
  assert.equal(await read("document.querySelector('#archive-title').textContent"), "Session history");
  await shot("history");
  await click("#archive-more");
  await wait("document.querySelectorAll('#archive-list [data-chat]').length === 59");
  assert.equal(await read("document.querySelectorAll('#archive-list .session-command').length"), 9);
  await read("document.getElementById('archive').close()");
  let checked = 0;
  for (const [id, mode, pack = "orbital", variant, phone] of viewCases()) {
    const query = `?mode=${mode}&tool=${id}&pack=${pack}&motion=off` + (variant ? "&" + variant : "");
    if (allViews) {
      console.log(id, mode, pack, variant, phone ? "phone" : "desktop");
      await nav.enviar("Emulation.setDeviceMetricsOverride", {
        width: phone ? 390 : 1366, height: phone ? 844 : 820, deviceScaleFactor: 1, mobile: phone,
      });
    }
    await nav.enviar("Page.navigate", { url: base + "/" + query });
    await wait(`location.search === ${JSON.stringify(query)}`);
    await ready(id);
    await wait(`document.querySelector("#gameplay").value === "${mode}" && !document.getElementById("aviso").textContent`);
    assert.equal(await read("campus.estado.mundo.salas.every(s=>s.id.startsWith('" + id + "-'))"), true);
    assert.equal(await read("document.body.textContent.includes('" + SECRET + "')"), false);
    assert.equal(await read("document.documentElement.scrollWidth<=innerWidth+1"), true);
    assert.equal(await read("document.querySelector('#abrir-uso').hidden"), await read("!campus.estado.mundo.provedores.length"));
    assert.ok(await read(`(() => {
      const noProviders = !campus.estado.mundo.provedores.length;
      return document.querySelector('[data-destino="catalogo"]').hidden === noProviders &&
        document.querySelector('#travel-kind [value="provider"]').hidden === noProviders &&
        !document.getElementById('secao-catalogo') === noProviders &&
        !document.getElementById('lista').textContent.includes('No provider list.');
    })()`));
    assert.equal(await read("document.querySelector('#abrir-uso').textContent.includes('0 running')"), false);
    assert.equal(await read("document.querySelector('#guide-source').textContent.includes('local metadata')"), true);
    if (mode !== "isometric") assert.equal(await read("!document.querySelector('#guia-passos').hidden && document.querySelector('#guia-passos').childElementCount > 2"), true);
    if (allViews) await verifyView(mode, pack, variant);
    else await shot("local-" + id);
    await click("[data-abrir-tela]");
    await wait("document.querySelector('dialog.tl[open] .session-facts')");
    assert.equal(await read("document.querySelector('.session-facts dd').textContent"), TOOLS.find((t) => t.id === id).name);
    assert.ok(await read("document.querySelector('.tl-tela').scrollWidth <= document.querySelector('.tl-tela').clientWidth + 1"));
    await read("document.querySelector('dialog.tl').close()");
    checked++;
  }
  if (allViews) {
    assert.equal(checked, allowed.length * 4 * 2);
    console.log("Verified", checked, "tool, view and style combinations.");
  }
  for (const [width, height, scale] of [[390, 844, 1], [320, 568, 1], [360, 720, 2], [740, 360, 1]]) {
    await viewport(width, height, scale);
    const header = await read(`(() => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect();
      return {width:box("#choose-tool").width, map:box("#voltar-campus").width,
        gap:box("#voltar-campus").left-box(".assinatura").right, find:box("#find").left-box("#voltar-campus").right};
    })()`);
    assert.ok(header.width > 0 && header.map >= 36 && header.gap >= 3 && header.find >= 3, JSON.stringify({width,height,scale,header}));
  }
  await nav.enviar("Page.navigate", { url: base + "/?tool=unavailable" });
  await wait("document.getElementById('tool-picker')?.open && document.getElementById('tool-status').textContent.includes('unavailable')");
  assert.ok(!await read("window.campus?.estado?.mundo"));
  await nav.enviar("Page.navigate", { url: base + "/?tool=codex&view=tools" });
  await ready("codex");
  await wait("document.querySelector('#tool-picker[open] [data-tool=pi]')");
  await read("document.getElementById('tool-picker').close()");
  await click("#abrir-guia");
  await click("#guide-choose");
  await wait("document.querySelector('#tool-picker[open] [data-tool=claude]')");
  assert.equal(await read("document.querySelectorAll('dialog[open]').length"), 1);
  // Activity can arrive without a provider identity. The one meaningful
  // tab must open directly and the session must still be addressable.
  stores.write(".copilot/session-state/active-session/events.jsonl", stores.lines(
    { type: "session.start", data: { sessionId: "active-session", context: { cwd: "/private/Dunes" } } },
    { type: "assistant.turn_start", timestamp: Date.now() }));
  await nav.enviar("Page.navigate", { url: base + "/?tool=copilot&view=usage&motion=off" });
  await ready("copilot");
  await wait("document.querySelector('#uso[open] .uso-sem-provedor .uso-sala')");
  assert.equal(await read("document.querySelector('#uso-atividade').getAttribute('aria-pressed')"), "true");
  assert.equal(await read("document.querySelector('#uso-limites').hidden"), true);
  await click("#uso .uso-sem-provedor .uso-sala");
  await wait("document.querySelector('dialog.tl[open] .session-command code')?.textContent.endsWith('active-session')");

  // Exercise the complete life cycle in a single tab. The database here
  // lives exclusively in the throwaway fixture directory.
  const refresh = async (sql) => {
    stores.db(".codex/state_10.sqlite", sql);
    await tools.source("codex").vivo.atualizar();
  };
  await refresh("UPDATE threads SET archived = 1");
  await nav.enviar("Page.navigate", { url: base + "/?tool=codex&mode=platform&motion=off" });
  await ready("codex");
  await wait("document.getElementById('aviso').textContent.includes('All sessions are in History')");
  await click("#open-archive");
  await wait("document.querySelectorAll('#archive-list [data-chat]').length === 40");
  await click("#archive-more");
  await wait("document.querySelectorAll('#archive-list [data-chat]').length === 71");
  await refresh("DELETE FROM threads");
  await wait("document.getElementById('aviso').textContent.includes('No saved sessions')");
  await wait("!document.querySelector('#archive-list [data-chat]')");
  await read("document.getElementById('archive').close()");
  await refresh("INSERT INTO threads VALUES ('fresh-session','/private/Delta','gpt-demo','openai',1760000000,0,NULL)");
  await wait("document.querySelector('[data-abrir-tela]') && document.getElementById('aviso').hidden");
  assert.equal(await read("document.getElementById('resumo').textContent"), "1 session · 1 on map");
  assert.equal(await read("campus.estado.erroDaCena == null && !document.getElementById('abrir-uso').hidden"), true);
  console.log("PASS selection, isolated tools, metadata, touch, history-only, empty and reactivated stores");
} catch (error) {
  if (nav) {
    await shot("tool-failure");
    console.error(await read("[document.title,window.campus?.estado?.mundo?.modo,document.querySelector('dialog[open]')?.id,document.getElementById('aviso')?.textContent,document.getElementById('tool-result')?.textContent]").catch(() => []));
  }
  throw error;
} finally {
  await nav?.fechar();
  await server.fechar();
  stores.close();
}
