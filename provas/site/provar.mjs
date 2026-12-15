#!/usr/bin/env node
// Serve the generated demo at a nested path with no backend.
// Verify the map, accessible settings, older links, screen reader list,
// data center balances and Screen. Run via npm run prova:site.

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { abrirNavegador } from "../app/navegador.mjs";

async function checkSettings(nav, mobile) {
  const open = 'document.querySelector("#ajustes").matches(":popover-open")';
  const popover = await nav.avaliar('document.querySelector("#ajustes").hasAttribute("popover")');
  if (mobile && !popover) throw new Error("Small screens need the View button");
  const tap = async (id) => {
    const point = await nav.avaliar(`(() => {
      const r = document.getElementById("${id}").getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    await nav.enviar("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    await nav.enviar("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  if (popover) {
    await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: true });
    await tap("abrir-ajustes");
    await nav.esperarPor(open, 3000);
  }
  const fits = await nav.avaliar(`(() => {
    const panel = document.getElementById("ajustes");
    if (panel.scrollWidth > panel.clientWidth + 1) return false;
    return ["demo-world", "estilo-pacote", "gameplay"].every(id => {
      const field = document.getElementById(id);
      const rect = field.getBoundingClientRect();
      return rect.left >= 0 && rect.right <= innerWidth + 1 && rect.height >= 40 &&
        field.labels.length === 1 && field.labels[0].textContent.includes(({ "demo-world": "World", "estilo-pacote": "Style", gameplay: "Gameplay" })[id]);
    });
  })()`);
  if (!fits) throw new Error("View settings are clipped or missing labels");
  if (popover) {
    await tap("fechar-ajustes");
    await nav.esperarPor("!" + open, 3000);
    await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: false });
  }
}

// Native select changes reload the page. Check the URL and the rendered result.
async function checkSwitches(nav) {
  for (const [field, key, expected] of [["estilo-pacote", "pack", "orbital"], ["demo-world", "shape", "campus"]]) {
    await nav.avaliar(`document.getElementById("abrir-ajustes").click(); document.getElementById("${field}").focus()`);
    for (const type of ["rawKeyDown", "keyUp"]) {
      await nav.enviar("Input.dispatchKeyEvent", { type, key: "ArrowDown", code: "ArrowDown", windowsVirtualKeyCode: 40 });
    }
    await nav.esperarPor(`new URL(location.href).searchParams.get("${key}") === "${expected}" &&
      window.campus?.cena?.medidas().quadros > 0 && document.documentElement.dataset.pacote === "estacao-orbital"`, 15000);
  }
  if (!await nav.avaliar(`document.getElementById("demo-world").value === "campus" &&
    document.querySelectorAll("#lista .sala").length > 140 && campus.estado.movimento === "parado"`)) {
    throw new Error("Could not open the six-building campus with the keyboard");
  }
  console.log("ok touch, keyboard, style changes, world changes and persistent motion preference");
}

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const supplied = process.argv[2];
const SAIDA = supplied ? resolve(supplied) : mkdtempSync(join(tmpdir(), "campus-site-proof-"));
const PREFIXO = "/t3-campus/";
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
};

if (!supplied) {
  const rBuild = spawnSync(process.execPath, [join(RAIZ, "scripts/montar-site.mjs"), SAIDA], { encoding: "utf8" });
  if (rBuild.status !== 0) throw new Error(`Static build failed: ${rBuild.stderr || rBuild.stdout}`);
  console.log(rBuild.stdout.trim());
}

let pedidosApiNoServidor = 0;
const interrupted = new Set();
const servidor = createServer((req, res) => {
  const path = new URL(req.url, "http://127.0.0.1").pathname;
  if (/\/(eventos|mundo|pacote\.json)$|\/tela\//.test(path)) {
    pedidosApiNoServidor++;
    res.writeHead(404).end("static only");
    return;
  }
  if (!path.startsWith(PREFIXO)) {
    res.writeHead(404).end("not found");
    return;
  }
  const rel = path.slice(PREFIXO.length) || "index.html";
  if (interrupted.delete(rel)) {
    res.writeHead(503, { "cache-control": "no-store" }).end();
    return;
  }
  const arq = resolve(SAIDA, rel);
  if (!arq.startsWith(SAIDA + sep) || !existsSync(arq) || !statSync(arq).isFile()) {
    res.writeHead(404).end("not found");
    return;
  }
  res.writeHead(200, { "content-type": MIME[extname(arq)] ?? "application/octet-stream" });
  res.end(readFileSync(arq));
});

await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
const porta = servidor.address().port;
const baseUrl = `http://127.0.0.1:${porta}${PREFIXO}`;

try {
  for (const caso of [
    { nome: "Studio, three buildings under /t3-campus/", query: "?movimento=parado", packEsperado: "escritorio-facetado", abrirTela: true },
    { nome: "Orbital with English settings", query: "?pack=orbital&motion=off&light=1", packEsperado: "estacao-orbital", abrirTela: false },
    { nome: "Starter with English settings", query: "?pack=starter&motion=off", packEsperado: "esqueleto", abrirTela: false },
    { nome: "Orbital with an existing six-building link", query: "?pack=estacao-orbital&shape=campus&movimento=parado", packEsperado: "estacao-orbital", abrirTela: false },
  ]) {
    if (caso.packEsperado === "esqueleto") {
      interrupted.add("demo-estatico.js");
      interrupted.add("pacotes/esqueleto/pack.json");
    }
    const nav = await abrirNavegador({ url: `${baseUrl}${caso.query}`, largura: 1280, altura: 720 });
    try {
      await nav.esperarPor("window.campus?.cena?.medidas().quadros >= 1 && document.querySelectorAll('#lista .sala').length > 0", 30_000);
      if (interrupted.size) throw new Error("The static startup proof missed its interrupted requests.");
      const creditUrl = await nav.avaliar("document.querySelector('a[href=\"./licenses.txt\"]')?.href");
      if (creditUrl !== baseUrl + "licenses.txt" || !(await (await fetch(creditUrl)).text()).includes(readFileSync(join(RAIZ, "LICENSE"), "utf8").trim())) {
        throw new Error("The demo credits must resolve from a subdirectory and identify the original author.");
      }
      if (caso.abrirTela) {
        const viewports = [[1280, 720, 16], [1440, 900, 16], [1680, 900, 16], [390, 844, 16], [320, 568, 32], [568, 320, 24], [1280, 720, 16]];
        for (const [width, height, standard] of viewports) {
          await nav.enviar("Page.setFontSizes", { fontSizes: { standard } });
          await nav.enviar("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 760 });
          const layout = await nav.avaliar(`(async () => {
            await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
            const canvas = document.getElementById("tela").getBoundingClientRect();
            const header = document.querySelector(".topo").getBoundingClientRect();
            const visible = Math.min(innerHeight, canvas.bottom) - Math.max(0, canvas.top);
            const camera = document.querySelector(".camera").getBoundingClientRect();
            const clipped = Array.from(document.querySelectorAll(".topo > button:not([hidden])"))
              .filter(button => {
                const rect = button.getBoundingClientRect();
                return rect.top < header.top - 1 || rect.bottom > header.bottom + 1 ||
                  rect.left < -1 || rect.right > innerWidth + 1 || button.scrollWidth > button.clientWidth + 1;
              }).map(button => button.id);
            return {
              width: innerWidth, height: innerHeight, text: getComputedStyle(document.documentElement).fontSize,
              clipped, overflow: document.documentElement.scrollWidth - innerWidth, header: Math.round(header.height),
              visible: Math.round(visible), canvas: Math.round(canvas.height),
              cameraBottom: Math.round(camera.bottom), scroll: document.documentElement.scrollHeight - innerHeight,
            };
          })()`);
          console.log("Static map layout", JSON.stringify(layout));
          await checkSettings(nav, width < 760);
          if (layout.clipped.length || layout.width !== width || layout.overflow > 1 || layout.visible < Math.min(160, height * 0.32) || layout.canvas < 100 ||
              (width >= 761 && (layout.scroll > 1 || layout.cameraBottom > height + 1))) {
            throw new Error("Static demo does not leave enough room for the map " + JSON.stringify(layout));
          }
        }
      }
      const r = await nav.avaliar(`(async () => {
        const cena = window.campus.cena;
        cena.desenharJa(performance.now(), { inteiro: true });
        const m = cena.medidas();
        const pj = cena.pacote().manifesto;
        const uso = document.querySelector("#uso");
        document.querySelector("#abrir-uso").click();
        const saldos = [...uso.querySelectorAll("[role=meter]")].map((e) => Number(e.getAttribute("aria-valuenow")));
        const limites = uso.open && saldos.sort((a, b) => a - b).join(",") === "0,26,35,59"
          && uso.querySelector('[data-instancia="antigravity"]')?.textContent.includes("1 reset credit");
        document.querySelector("#uso-atividade").click();
        const atividade = Boolean(uso.querySelector("[data-ir-sala]"));
        uso.close();
        await new Promise((ok) => requestAnimationFrame(ok));
        let painelOk = null;
        if (${caso.abrirTela}) {
          const btn = document.querySelector('#lista button[data-abrir-tela]');
          if (btn) {
            btn.click();
            await new Promise((ok) => setTimeout(ok, 350));
            const dlg = document.querySelector('dialog[open]');
            painelOk = Boolean(dlg && dlg.textContent.length > 40);
          }
        }
        return {
          pack: pj?.name,
          style: document.querySelector("#estilo-pacote")?.selectedOptions[0]?.textContent.toLowerCase(),
          options: Array.from(document.querySelectorAll("#estilo-pacote option"), option => option.textContent).join(" "),
          language: document.documentElement.lang,
          motion: campus.estado.movimento,
          avisoHidden: document.getElementById("aviso").hidden,
          avisoTexto: document.getElementById("aviso").textContent,
          salasLista: document.querySelectorAll("#lista .sala").length,
          salasCena: m.salas,
          chamadas: m.chamadas,
          triangulos: m.triangulos,
          world: document.getElementById("demo-world")?.value,
          limites, atividade, painelOk,
        };
      })()`);
      if (r.pack !== caso.packEsperado) throw new Error(`${caso.nome}: pack ${r.pack}, expected ${caso.packEsperado}`);
      const style = { "escritorio-facetado": "studio", "estacao-orbital": "orbital", esqueleto: "starter" }[caso.packEsperado];
      if (r.style !== style || r.language !== "en" || r.motion !== "parado" || r.options !== "Studio Orbital Starter") {
        throw new Error("Static demo settings did not match the link " + JSON.stringify(r));
      }
      if (!r.avisoHidden) throw new Error(`${caso.nome}: unexpected warning: ${r.avisoTexto}`);
      if (!(r.salasLista > 0 && r.salasCena > 0)) throw new Error(`${caso.nome}: no rooms: ${JSON.stringify(r)}`);
      if (r.world !== (new URLSearchParams(caso.query).get("shape") ?? "real")) throw new Error(`${caso.nome}: incorrect world`);
      if (!r.limites || !r.atividade) throw new Error(`${caso.nome} missing usage or activity in static mode`);
      if (caso.abrirTela && !r.painelOk) throw new Error(`${caso.nome}: Screen failed to open in static mode`);
      if (caso.abrirTela) {
        await nav.avaliar('document.querySelector("dialog[open]")?.close()');
        await checkSwitches(nav);
      }
      console.log(`ok static demo (${caso.nome}): ${r.chamadas} draw calls, ${r.triangulos} triangles, ${r.salasLista} listed rooms${caso.abrirTela ? ", Screen opened" : ""}`);
    } finally {
      await nav.fechar();
    }
  }
  for (const [mode, theme] of [["explore", "studio"], ["platform", "orbital"], ["flight", "orbital"]]) {
    const nav = await abrirNavegador({ url: `${baseUrl}?mode=${mode}&pack=${theme}&shape=campus&motion=off`, largura: 1280, altura: 720 });
    try {
      await nav.esperarPor(`window.campus?.cena?.medidas().mode === "${mode}" && campus.cena.medidas().draws > 0`, 15000);
      await nav.avaliar(`document.getElementById("${mode === "flight" ? "return-stop" : "play-action"}").click()`);
      await nav.esperarPor('document.querySelector("#travel[open] [data-stop]")');
      const count = await nav.avaliar(`(() => {
        const before = document.querySelectorAll("[data-stop]").length;
        const more = document.getElementById("travel-more");
        if (more.hidden) return 0;
        more.click();
        return document.querySelectorAll("[data-stop]").length - before;
      })()`);
      if (count <= 0) throw new Error("Large static world lost its other destinations");
      console.log(`ok static ${mode} in ${theme} with paged travel`);
    } finally {
      await nav.fechar();
    }
  }
  if (pedidosApiNoServidor > 0) throw new Error(`Static site made ${pedidosApiNoServidor} backend requests`);
  console.log("ok static demo in /t3-campus/ with no API requests, 3 styles, old links, Data centers and Screen");
} finally {
  servidor.closeAllConnections();
  await new Promise((ok) => servidor.close(ok));
  if (!supplied) rmSync(SAIDA, { recursive: true, force: true });
}
