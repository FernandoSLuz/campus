// Real static files at a nested path. The host has no Campus API routes.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { tmpdir } from "node:os";
import { buildEmbed } from "../../scripts/build-embed.mjs";
import { abrirNavegador } from "./navegador.mjs";

const sample = JSON.parse(readFileSync(new URL("../../examples/snapshot/workspace.json", import.meta.url)));
const passed = process.argv[2];
const root = passed || mkdtempSync(join(tmpdir(), "campus-embed-"));
if (!passed) buildEmbed([root,"--example"]);
const paths = new Set(readdirSync(root, { recursive: true }).map((file) => file.replaceAll("\\", "/")));
const base = "/editor/assets/campus/";
const requests = [], unexpected = [];
const [production, installed] = process.argv.slice(3);
const types = { ".txt":"text/plain", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".html": "text/html", ".svg": "image/svg+xml" };
const server = createServer((request, response) => {
  const { pathname } = new URL(request.url, "http://test.invalid");
  const prefix = production && pathname.startsWith("/campus/") ? "/campus/" :
    installed && pathname.startsWith("/sdk/") ? "/sdk/" : base;
  const folder = prefix === base ? root : prefix === "/campus/" ? production : installed;
  const file = pathname.slice(prefix.length);
  requests.push(request.url);
  response.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'self'");
  response.setHeader("X-Content-Type-Options", "nosniff");
  if (pathname === "/editor" || pathname === "/missing/pagina/frame.html") {
    return response.writeHead(200, { "Content-Type": "text/html" }).end(`<!doctype html><title>Host</title>
      <style>body{margin:0}button{color:red}main{display:flex}section{width:50%;height:670px}</style>
      <input id="editor" aria-label="Editor"><main><section id="left"><span hidden>Keep me</span></section><section id="right"></section></main>`);
  }
  if (pathname === "/favicon.ico") return response.writeHead(204).end();
  const allowed = paths.has(file) || (prefix === "/sdk/" && file === "api/embed.js");
  if (request.method !== "GET" || !pathname.startsWith(prefix) || !allowed || !types[extname(file)]) {
    unexpected.push(request.url);
    return response.writeHead(404).end();
  }
  response.writeHead(200, { "Content-Type": types[extname(file)] }).end(readFileSync(join(folder, file)));
});

let nav;
const read = (expr) => nav.avaliar(expr);
const check = async (expr) => assert.equal(await read(expr), true, expr);
const wait = (expr) => nav.esperarPor(expr, 12_000);
async function shot(name) {
  if (process.env.CAMPUS_PROOF_DIR) writeFileSync(join(process.env.CAMPUS_PROOF_DIR, name + ".png"), await nav.fotografar());
}

try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  nav = await abrirNavegador({ url: origin + "/editor", largura: 1440, altura: 760 });
  await wait("document.getElementById('left')");
  const loaded = await read(`(async () => {
    window.host = document.getElementById("editor");
    host.focus();
    window.original = [window.fetch, window.EventSource, document.title, location.href, history.length];
    localStorage.setItem("campus.resolution", "detail");
    window.sdk = await import("${base}embed.js");
    window.workspace = ${JSON.stringify(sample)};
    window.simple = {version:1,name:"Birdwatch",sessions:[{id:"trees",title:"Find the owl"}]};
    window.opened = [];
    window.LEFT = document.getElementById("left");
    window.RIGHT = document.getElementById("right");
    window.child = (el = LEFT) => el.querySelector("iframe").contentWindow;
    window.inside = (s, el) => child(el).document.querySelector(s);
    window.leftPanel = sdk.mountCampus(LEFT,workspace,{ title:"Garden desks", onOpenSession:id=>opened.push(id) });
    window.rightPanel = sdk.mountCampus(RIGHT,simple,{ title:"Birdwatch desks",assets:"${base}",mode:"platform",pack:"orbital" });
    return Promise.all([leftPanel.ready,rightPanel.ready]);
  })()`);
  assert.deepEqual(loaded, [{mode:"isometric", pack:"studio", rendering:"webgl"}, {mode:"platform", pack:"orbital", rendering:"webgl"}]);
  await check("document.activeElement === host && child().campus.estado.mundo.sourceName === 'Field Notes' && child(RIGHT).campus.estado.mundo.sourceName === 'Birdwatch'");
  await shot("two-panels");
  console.log("PASS two independent hosts, default and explicit assets, styles and untouched keyboard focus");
  assert.deepEqual(await read(`(() => {
    const bad = [];
    for (const attempt of [
      () => sdk.mountCampus(LEFT,simple),
      () => sdk.mountCampus(document.createElement("div"),simple),
      () => sdk.mountCampus(document.body,workspace,{assets:"https://example.invalid/"}),
      () => sdk.mountCampus(document.body,workspace,{assets:"data:text/html,empty"}),
      () => sdk.mountCampus(document.body,workspace,{assets:"/assets/?private=1"}),
      () => sdk.mountCampus(document.body,workspace,{onOpenSession:"javascript:alert()"}),
      () => sdk.mountCampus(document.body,workspace,{send:()=>{}}),
      () => sdk.mountCampus(document.body,{version:2}),
      () => leftPanel.setView({pack:"starter"}),
      () => leftPanel.setView({mode:"unknown"}),
      () => leftPanel.focusSession("trees", {detail:true}),
    ]) {
      try { attempt(); bad.push(String(attempt)); } catch {}
    }
    return bad;
  })()`), []);
  await check(`LEFT.querySelector('iframe').title==="Garden desks" && RIGHT.querySelector('iframe').title==="Birdwatch desks" &&
    document.querySelectorAll("iframe").length===2 && child().fetch !== fetch &&
    inside('#resolution').value==="auto" && inside("#resolution",RIGHT).value==="auto" &&
    leftPanel.focusSession("unknown")===false && leftPanel.focusSession("water")===false &&
    leftPanel.focusSession("old")===false && leftPanel.focusSession("design",{details:true})`);
  await wait("inside('dialog.tl[open] button.tl-request')");
  await check(`inside('dialog.tl').innerText.includes("Review the legend") && !inside(".tl-toggle") &&
    inside("button.tl-request").innerText.includes("Open request in Field Notes") && !opened.length`);
  await read(`inside("button.tl-request").focus()`);
  const key = async (key, code, keyCode) => {
    const fields = { key, code, windowsVirtualKeyCode:keyCode, nativeVirtualKeyCode:keyCode };
    await nav.enviar("Input.dispatchKeyEvent", { type:"rawKeyDown", ...fields });
    if (key === "Enter") await nav.enviar("Input.dispatchKeyEvent", { type:"char", ...fields, text:"\r" });
    await nav.enviar("Input.dispatchKeyEvent", { type:"keyUp", ...fields });
  };
  await key("Enter", "Enter", 13);
  assert.deepEqual(await read("opened"), ["design"]);
  await key("Escape", "Escape", 27);
  await wait("!inside('dialog[open]')");
  // Scrolling the iframe's own list past its canvas leaves the host panel visible.
  await read(`(async () => {
    const view = child();
    view.scrollTo(0, view.document.body.scrollHeight);
    await new Promise(resolve => view.requestAnimationFrame(() => view.requestAnimationFrame(() => resolve(true))));
  })()`);
  await check("child().scrollY > child().innerHeight && !!child().campus.estado.fluxo");
  await check(`(() => {
    const next = structuredClone(workspace);
    next.sessions[1].status="approval"; delete next.sessions[1].tokensPerSecond;
    leftPanel.update(next);
    return leftPanel.focusSession("trees",{details:true});
  })()`);
  await check("inside('dialog.tl').innerText.includes('Check irrigation')");
  await read("inside('button.tl-request').click()");
  assert.deepEqual(await read("opened"), ["design","water"]);
  await read(`window.edited = structuredClone(workspace); edited.sessions[0].title="<i>Updated</i>";
    edited.sessions[0].tokensPerSecond=75.25; leftPanel.update(edited)`);
  await check(`inside("dialog.tl").innerText.includes("<i>Updated</i>") &&
    inside("dialog.tl").innerText.includes("75.25") && !inside("dialog.tl i") &&
    !inside("body",RIGHT).innerText.includes("Updated")`);
  const rejected = await read(`(() => {
    try { leftPanel.update({version:1,sessions:[null]}); return false } catch (e) {
      return e instanceof sdk.SnapshotError && e.path==="$.sessions[0]" && child().campus.estado.desconectado &&
        !inside("button.tl-request") && child().campus.estado.mundo.salas.length===4;
    }
  })()`);
  assert.ok(rejected);
  await check(`leftPanel.focusSession("trees",{details:true}) && !inside("button.tl-request") &&
    inside("dialog.tl [role=status].tl-no-link").textContent.includes("last valid workspace")`);
  await read("leftPanel.update(edited); inside('button.tl-request').click()");
  assert.deepEqual(await read("opened"), ["design","water","trees"]);
  await read(`window.retired = inside("button.tl-request"); leftPanel.update({version:1,sessions:[]}); retired.click()`);
  await check("!inside('dialog.tl[open]') && opened.length===3 && child().campus.estado.mundo.salas.length===0");
  await read(`window.historyData = structuredClone(workspace);
    for(let i=0;i<85;i++)historyData.sessions.push({id:"archived"+i,title:"Earlier run "+i,status:"archived",projectId:"garden"});
    leftPanel.update(historyData); inside("#open-archive").click()`);
  assert.equal(await read(`inside("#archive-list").children.length`), 40);
  await read(`inside("#archive-search").value="Earlier run 81";
    inside("#archive-search").dispatchEvent(new Event("input"));`);
  assert.equal(await read("inside('#archive-list').children.length"),1);
  await read(`window.oldRow=inside('#archive-list button');
    try { leftPanel.update({version:2,sessions:[]}) } catch {}
    oldRow.click()`);
  await check(`opened.length===3 && !inside('#archive-list button:enabled') &&
    inside('#archive-status').textContent.includes("last valid workspace")`);
  await read(`leftPanel.update(historyData); oldRow.click(); inside('#archive-list button').click();
    inside('#archive').close(); leftPanel.update(workspace)`);
  assert.deepEqual(await read("opened"),["design","water","trees","archived81"]);
  console.log("PASS session, child request and long History callbacks, live details, inert names, invalid update and recovery");

  await read(`rightPanel.focusSession("trees",{details:true})`);
  await check(`inside("dialog.tl",RIGHT).innerText.includes("Find the owl") && !inside(".tl-request",RIGHT)`);
  await read(`inside("dialog.tl",RIGHT).close();
    const resolution=inside("#resolution"); resolution.value="economy"; resolution.dispatchEvent(new Event("change"));
    host.focus()`);
  await key("/", "Slash", 191);
  await check(`document.activeElement===host && !inside('dialog[open]') &&
    !inside('dialog[open]', RIGHT) && localStorage.getItem('campus.resolution')==="detail" &&
    inside("#resolution",RIGHT).value==="auto"`);

  await read(`leftPanel.update({...workspace,name:"New host"})`);
  await check(`inside("#secao-mesa").textContent.includes("New host")`);
  await read("leftPanel.update(workspace)");
  for (const [mode,pack] of [["explore","studio"],["platform","orbital"],["flight","orbital"],["isometric","studio"]]) {
    const expected = {mode,pack,rendering:"webgl"};
    await read('window.retiredGL=inside("#tela").getContext("webgl2");void 0');
    const ready = await read(`leftPanel.setView(${JSON.stringify({mode,pack})})`);
    await check(`retiredGL.isContextLost() && inside("#guide-switch").hidden && inside("#guide-choose").hidden &&
      !inside("#guia-teclas").textContent.includes("T3") &&
      (inside("#guia-passos").hidden || !inside("#guia-passos").textContent.includes("T3"))`);
    assert.deepEqual(ready,expected);
    assert.deepEqual(await read(`[document.activeElement.tagName,inside("#resolution").value,
      inside("#gameplay").value,child().campus.estado.mundo.sourceName,
      child(RIGHT).campus.estado.mundo.sourceName,leftPanel.focusSession("paths")]`),
      ["INPUT","economy",mode,"Field Notes","Birdwatch",true]);
  }
  const switched = await read(`(() => {
    const select=inside("#gameplay");
    if (!select.getClientRects().length) inside("#abrir-ajustes").click();
    select.focus(); select.value="flight"; select.dispatchEvent(new Event("change"));
    return leftPanel.ready;
  })()`);
  assert.deepEqual(switched,{mode:"flight",pack:"studio",rendering:"webgl"});
  await check('document.activeElement===LEFT.querySelector("iframe") && ["gameplay","abrir-ajustes"].includes(child().document.activeElement.id)');
  await read("host.focus()");
  await read(`inside("#estilo-pacote").value="estacao-orbital"; inside("#estilo-pacote").dispatchEvent(new Event("change"));`);
  assert.deepEqual(await read("leftPanel.ready"), {mode:"flight",pack:"orbital",rendering:"webgl"});
  await check(`[window.fetch,window.EventSource,document.title,location.href,history.length].every((x,i)=>x===original[i]) &&
    !sessionStorage.length && localStorage.length===1 && document.querySelectorAll("iframe").length===2`);
  console.log("PASS all four views, local view and style menus, private preferences, no host history or keyboard interference");

  await read(`LEFT.style.cssText="width:320px;height:480px";
    leftPanel.update({...simple,name:"Host".repeat(20)}); leftPanel.focusSession("trees",{details:true})`);
  await wait("inside('dialog.tl[open] button.tl-request')?.textContent.includes('Host')");
  await check(`inside("dialog.tl").scrollWidth <= inside("dialog.tl").clientWidth+1 &&
    inside("button.tl-request").getBoundingClientRect().right <= child().innerWidth &&
    child().document.documentElement.scrollWidth <= child().innerWidth+1`);
  await read("inside('dialog.tl').close(); LEFT.removeAttribute('style')");
  console.log("PASS narrow sidebar with an 80-character host name");
  await read("LEFT.hidden=true");
  await wait("!child().campus.estado.fluxo");
  await read('child().document.dispatchEvent(new Event("visibilitychange")); leftPanel.update(workspace)');
  await check("!child().campus.estado.fluxo && !leftPanel.focusSession('trees',{details:true}) && !inside('dialog[open]')");
  await read('leftPanel.update(simple); LEFT.hidden=false');
  await wait("child().campus.estado.mundo.sourceName==='Birdwatch' && child().campus.estado.fluxo");
  await read(`window.oldDocument=child().document; LEFT.parentElement.append(LEFT); void 0`);
  await wait(`child().document!==oldDocument && child().campus?.estado?.mundo?.sourceName==='Birdwatch'`);
  await read("leftPanel.ready");
  await check("leftPanel.focusSession('trees') && child(RIGHT).campus.estado.mundo.sourceName==='Birdwatch'");
  await read(`window.loss=inside("#tela").getContext("webgl2").getExtension("WEBGL_lose_context");
    try { leftPanel.update({version:2,sessions:[]}); } catch {}
    loss.loseContext()`);
  await wait("child().campus.estado.suspensa");
  await check(`!leftPanel.focusSession("trees") && !inside("#aviso").textContent.includes("local Campus server")`);
  await read("loss.restoreContext()");
  await wait("!child().campus.estado.suspensa");
  console.log("PASS pane reparenting, context release, stale feedback, hidden tabs and suspended focus");
  await read(`leftPanel.update(workspace); leftPanel.focusSession("design",{details:true});
    window.oldAction=inside(".tl-request"); window.leftScene=child().campus.estado;
    leftPanel.dispose(); leftPanel.dispose(); oldAction.click()`);
  await check(`document.activeElement===host && !LEFT.querySelector("iframe") &&
    LEFT.firstElementChild.textContent==="Keep me" && !leftScene.fluxo && !leftScene.cena &&
    opened.length===4 && !!child(RIGHT).campus.cena`);
  const life = await read(`(async () => {
    let after;
    try { leftPanel.update(simple); } catch(e) { after = e.message; }
    const pending = sdk.mountCampus(LEFT,workspace);
    const startup = pending.ready.catch(e=>e.name);
    pending.dispose();
    const missing = sdk.mountCampus(LEFT,workspace,{assets:"/missing"});
    const failure = await missing.ready.catch(e=>e.message);
    const warned = !!LEFT.querySelector('[role="alert"]');
    missing.dispose();
    const latest = sdk.mountCampus(LEFT,workspace);
    const skipped = latest.ready.catch(e=>e.name);
    const finish = latest.setView({mode:"explore"});
    latest.update(simple);
    const ready = await finish;
    const data = child().campus.estado.mundo.sourceName;
    latest.dispose();
    rightPanel.dispose();
    return {after,startup:await startup,skipped:await skipped,warned,failure,mode:ready.mode,data,count:document.querySelectorAll("iframe").length};
  })()`);
  assert.match(life.after,/disposed/);
  assert.equal(life.startup,"AbortError");
  assert.equal(life.skipped,"AbortError");
  assert.ok(life.warned && /assets directory/.test(life.failure));
  assert.equal(life.mode,"explore");
  assert.equal(life.data,"Birdwatch");
  assert.equal(life.count,0);
  console.log("PASS hidden panels, teardown, stale actions, missing assets, fast replacement and pre-ready updates");
  if (installed && production) {
    await check(`(async () => {
      const client = await import("/sdk/api/embed.js");
      const panel = client.mountCampus(LEFT,workspace);
      try {
        const first = await panel.ready;
        const href = inside('a[href$="licenses.txt"]').href;
        const license = await fetch(href);
        panel.update(simple);
        return first.rendering === "webgl" && child().location.pathname === "/campus/pagina/frame.html" &&
          child().campus.estado.mundo.sourceName === simple.name && panel.focusSession("trees") &&
          license.ok && (await license.text()).includes("MIT");
      } finally { panel.dispose(); }
    })()`);
    console.log("PASS installed browser entry, default path, production ZIP, license and host update");
  }
  async function checkExample(mobile, textOnly = false, width = 390) {
    const dims = mobile ? { width, height:844 } : { width:1440, height:900 };
    const size = mobile ? (width < 390 ? "narrow" : "phone") : "desktop";
    const label = textOnly ? size + "-fallback" : size;
    await nav.enviar("Emulation.setDeviceMetricsOverride",{...dims,deviceScaleFactor:1,mobile});
    await nav.enviar("Page.navigate",{url:origin+base+"index.html"});
    await wait("document.getElementById('details') && !document.getElementById('details').disabled");
    await read(`window.view = () => document.querySelector("iframe").contentWindow;
      window.byId = id=>document.getElementById(id); window.query = selector=>view().document.querySelector(selector)`);
    if (textOnly) {
      await check("view().campus.cena===null && byId('show').hidden");
      await check("query('#tela').getBoundingClientRect().height===0 && query('#lista-lateral').getBoundingClientRect().top < view().innerHeight * .45");
    } else {
      await wait("view().campus?.cena?.medidas().chamadas > 0 || view().campus?.cena?.medidas().quadros > 0");
      await check("!byId('show').hidden");
      await read("byId('session').value='paths'; byId('show').click()");
      await wait("view().campus.estado.atual==='session:paths'");
    }
    await check("document.documentElement.scrollWidth<=innerWidth+1 && view().document.documentElement.scrollWidth<=view().innerWidth+1");
    await shot(label);
    await read("byId('session').value='design'; byId('details').click()");
    await wait("query('dialog.tl[open] .tl-request')?.textContent.includes('Open request')");
    await read("query('.tl-request').click()");
    await wait("byId('source').open && byId('topic').textContent==='Review the legend'");
    await shot(label + "-action");
    await read("byId('change').click()");
    await wait("!byId('source').open && byId('message').textContent.includes('Completed') && view().campus.estado.mundo.fila.length===1");
    await check("view().campus.estado.mundo.salas.find(r=>r.id==='session:design').estado==='concluido' && query('.tl-request').textContent==='Open session in Field Notes'");
    console.log("PASS example host navigation, explicit handoff and callback to updated scene",dims,textOnly ? "text only" : "WebGL");
  }
  await checkExample(false);
  await checkExample(true);
  await checkExample(true,false,320);
  await nav.fechar();
  nav = await abrirNavegador({ url: origin+"/editor", largura:390, altura:844, bandeiras:["--disable-webgl"] });
  await checkExample(true,true);
  await checkExample(false,true);
  assert.deepEqual(unexpected, []);
  assert.ok(requests.every(url=>!/(trees|session:|Birdwatch|Field%20Notes|archived81|prompt|api\/t3)/i.test(url)));
} catch (error) {
  if (nav) {
    console.error("Focus", await read(`[document.activeElement.outerHTML.slice(0,140), ...Array.from(document.querySelectorAll('iframe'),frame=>frame.contentDocument?.activeElement?.outerHTML.slice(0,128))]`).catch(()=>""));
    console.error("Panel", await read(`[document.body.innerText.slice(0,400), ...[...document.querySelectorAll("iframe")].map(f=>f.contentDocument?.body.innerText.slice(0,500))]`).catch(() => ""));
    console.error("Unexpected requests", unexpected, "last assets", requests.slice(-6));
    await shot("failed").catch(() => {});
  }
  throw error;
} finally {
  await nav?.fechar();
  server.closeAllConnections();
  server.close();
  if (!passed) rmSync(root, { recursive:true,force:true });
}
