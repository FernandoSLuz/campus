import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { abrirNavegador } from "./navegador.mjs";

const nav = await abrirNavegador({ forma: "real", largura: 960, altura: 740, caminho: "/?motion=off" });
const state = "window.campus?.cena?.medidas()";
const read = (fn, ...args) => nav.avaliar("(" + fn + ")(..." + JSON.stringify(args) + ")");
const wait = expression => nav.esperarPor(expression, 32000);
const metrics = () => nav.avaliar(state);
const click = selector => read(s => document.querySelector(s).click(), selector);
const touch = (type, ...points) => nav.enviar("Input.dispatchTouchEvent", {
  type, touchPoints: points.map(([x, y], id) => ({ id, x, y })),
});
async function photo(name) {
  if (!process.env.CAMPUS_PROOF_DIR) return;
  await nav.avaliar("document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))))");
  writeFileSync(process.env.CAMPUS_PROOF_DIR + "/" + name + ".png", await nav.fotografar());
}
async function open(query) {
  await nav.enviar("Page.navigate", { url: new URL("/" + query, nav.url).href });
  await wait("location.search===" + JSON.stringify(query) + " && (" + state + "?.draws || " + state + "?.quadros || window.faults?.length)");
  assert.deepEqual(await nav.avaliar("window.faults"), []);
  await read(() => { campus.estado.fluxo.close(); window.scrollTo(0, 0); });
}
async function guide(name) {
  await click("#abrir-guia");
  await wait("document.querySelector('#guia[open] #world-key button')?.getBoundingClientRect().width > 0");
  assert.ok(await read(() => {
    const key = document.querySelector("#world-key");
    return key.scrollWidth <= key.clientWidth + 1 && key.innerText.includes("Claude");
  }), "The guide should fit on a phone and include a provider from the workspace");
  await photo(name);
}

try {
  await nav.enviar("Page.enable");
  await nav.enviar("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.faults=[];
    addEventListener("error",e=>faults.push(e.message));
    addEventListener("unhandledrejection",e=>faults.push(String(e.reason)))` });
  await nav.enviar("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, mobile: true, deviceScaleFactor: 1 });
  await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 3 });
  await nav.enviar("Emulation.setEmulatedMedia", { features: [{name: "prefers-reduced-motion", value: "no-preference"}] });

  await open("?mode=flight&pack=orbital&motion=off");
  await click("#perspective");
  await wait(state + ".overview && " + state + ".projected.length===" + state + ".planetCount");
  const initial = await metrics();
  assert.equal(initial.chart.span, 1);
  await click('.chart-zoom [title="Zoom in"]');
  await wait(state + ".chart.span<.72 && " + state + ".draws>" + initial.draws);
  await click('.chart-zoom [title="Zoom out"]');
  await wait(state + ".chart.span>.999");

  // Pinch just below the first planet, then drag the enlarged system into view.
  await touch("touchStart", [70, 324], [130, 324]);
  await touch("touchMove", [40, 324], [160, 324]);
  await touch("touchMove", [10, 324], [190, 324]);
  await touch("touchEnd");
  await wait(state + ".chart.span<.48 && !" + state + ".chart.moving");
  const zoomed = await metrics();
  const point = await read(() => {
    for (const y of [392, 431, 363, 459]) for (const x of [162, 199, 117, 231]) {
      if (document.elementFromPoint(x, y)?.id === "tela") return [x, y];
    }
  });
  assert.ok(point, "Missing clear space to pan the chart");
  const [x, y] = point;
  await touch("touchStart", point);
  await touch("touchMove", [x + 60, y + 40]);
  await touch("touchMove", [x + 120, y + 80]);
  await touch("touchEnd");
  await wait(state + ".chart.x<" + (zoomed.chart.x - .04) + " && !" + state + ".chart.moving && " + state + ".draws>" + zoomed.draws);
  const panned = await metrics();
  assert.ok(panned.overview && panned.projected.some(id => id.startsWith("provider/")), "Zoom should reveal stations");
  assert.equal(panned.selected, initial.selected, "Dragging must not start a flight");
  await photo("chart");
  assert.ok(await read(()=>document.querySelector(".flight-labels [data-kind=provider]:not([hidden]) bdi")?.innerText),
    "A projected station needs a readable, clickable name");
  await click('.chart-zoom [title="Fit all systems"]');
  await wait(state + ".chart.span===1 && " + state + ".projected.length===" + initial.planetCount);
  assert.deepEqual((await metrics()).chart, initial.chart);
  await guide("guide-flight");
  assert.deepEqual(await nav.avaliar("window.faults"), []);
  console.log("PASS flight zoom, pinch, pan, stations, fit, guide");

  await open("?mode=explore&motion=off");
  await read(() => { campus.cena.verProvedor("claude"); });
  await wait(state + ".nearby==='provider/claude' && document.querySelector('#play-action').dataset.arrival==='provider/claude'");
  await click("#play-action");
  await wait('document.querySelector(\'#uso[open] [data-instancia="claude"] .provider-spec\')');
  const catalog = await read(() => {
    const provider = campus.estado.mundo.provedores.find(p => p.id === "claude");
    const panel = document.querySelector('#uso [data-instancia="claude"] .provider-spec');
    return {
      models: provider.modelos.map(m => m.nome || m.id),
      shown: [...panel.querySelectorAll(".provider-model bdi")].map(el => el.innerText),
      effort: panel.querySelector(".provider-model span")?.innerText,
      tools: panel.querySelector(".provider-observed")?.innerText,
    };
  });
  assert.ok(catalog.models.length);
  assert.deepEqual(catalog.shown, catalog.models);
  assert.match(catalog.effort, /Low.*Medium.*High/);
  assert.match(catalog.tools, /Terminal/);
  await photo("capabilities");
  await read(() => document.querySelector("#uso").close());
  await wait("!" + state + ".coberta");
  await guide("guide");
  await read(() => [...document.querySelectorAll("#world-key button")].find(b => b.innerText.includes("Codex")).click());
  await wait("!document.querySelector('#guia').open && " + state + ".nearby==='provider/codex'");
  await guide("guide-codex");
  assert.ok(await read(() => {
    const [environment, floor, thread, provider] = [...document.querySelectorAll("#world-key li bdi")].map(b => b.innerText);
    const m = campus.estado.mundo;
    return provider === "Codex" && m.salas.some(r => r.provedor === "codex" && r.nome === thread &&
      m.projetos.some(p => p.id === r.projeto && p.nome === floor &&
        m.ambientes.some(a => a.id === p.ambiente && a.nome === environment)));
  }), "Provider, thread, project and machine must form one coherent path");
  assert.deepEqual(await nav.avaliar("window.faults"), []);
  console.log("PASS provider models, effort, current tool and guide shortcut");

  await read(()=>document.querySelector("#guia").close());
  await wait("!" + state + ".coberta");
  await click("#return-stop");
  await wait(state + ".nearby==='transit'");
  await click("#board-tram");
  const extension = await read(()=>{
    const pick=document.querySelector('#travel-results [data-platform="Extension"][data-stop^="room/"]');
    pick.click();
    return pick.dataset.stop;
  });
  const chosen = JSON.stringify(extension);
  const refresh = () => read(()=>campus.receber({mundo:structuredClone(campus.estado.mundo),mudancas:[{tipo:"tudo"}]}));
  await wait(state + ".tram.destination===" + chosen);
  await refresh();
  assert.equal((await metrics()).tram.destination,extension);
  await click("#play-action");
  await wait(state + ".nearby===" + chosen);
  await refresh();
  assert.equal((await metrics()).nearby,extension);
  assert.equal(await read(()=>document.querySelector("#play-action").dataset.arrival),extension);
  console.log("PASS extension bay survives a live refresh in transit and after arrival");

  await open("?mode=isometric&motion=events");
  await wait("!" + state + ".deslizando");
  // A fixed timing trace makes the release velocity independent of how long
  // software rendering takes between commands. The scene still advances on RAF.
  const coast = await read(() => {
    const canvas = document.querySelector("#tela");
    function send(type, x, t) {
      const event = new PointerEvent(type, { pointerId: 55, pointerType: "touch", clientX: x, clientY: 343 });
      Object.defineProperty(event, "timeStamp", { value: t });
      canvas.dispatchEvent(event);
    }
    send("pointerdown", 120, 10);
    send("pointermove", 142, 27);
    send("pointermove", 165, 44);
    const before = campus.cena.medidas().camera;
    send("pointerup", 165, 48);
    const { inertia, camera } = campus.cena.medidas();
    return { inertia, before, goal: camera };
  });
  assert.ok(coast.inertia);
  assert.notDeepEqual(coast.goal, coast.before);
  await wait("!" + state + ".inertia");
  assert.deepEqual((await metrics()).camera, coast.goal);
  assert.deepEqual(await nav.avaliar("window.faults"), []);
  console.log("PASS isometric pan continues on release and comes to rest");
} catch (e) {
  console.error(await nav.avaliar("[location.search, window.faults, " + state + "?.chart, " + state + "?.projected, document.querySelector('dialog[open]')?.innerText.slice(0,360)]"));
  throw e;
} finally {
  await nav.fechar();
}
