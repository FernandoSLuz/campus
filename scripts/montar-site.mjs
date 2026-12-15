#!/usr/bin/env node
// Monta o site estático de demonstração (Marco 6) em uma pasta pronta para qualquer servidor de arquivos
// estáticos (GitHub Pages, Cloudflare Pages, python3 -m http.server), funcionando na raiz `/` ou em
// subcaminho `/t3-campus/`. Todo dado exibido vem 100% do modo demonstração no navegador (zero servidor Node).
//
// Uso:
//   node scripts/montar-site.mjs [pasta-destino]
//   (padrão: dist-site/)

import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { BUILTIN_STYLES } from "../pagina/pacote.js";
import { MODULOS_DA_BASE } from "../pacotes/base/formato.js";
import { licenseNotices } from "../servidor/credits.js";
import { stageSite } from "./site-output.mjs";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = resolve(process.argv[2] ?? join(RAIZ, "dist-site"));

const PAGINA_ARQUIVOS = [
  "campus.svg",
  "estilo.css",
  "uso.css",
  "uso.js",
  "tela.css",
  "app.js",
  "tools.js",
  "tools.css",
  "source.js",
  "flight.js",
  "flight-art.js",
  "flight-cockpit.js",
  "flight-sky.js",
  "flight-data.js",
  "flight-pilot.js",
  "flight-hud.js",
  "flight-ship.js",
  "play.js",
  "play-host.js",
  "play-route.js",
  "play.css",
  "play-avatar.js",
  "play-directory.js",
  "play-world-art.js",
  "play-furnishings.js",
  "play-boulevard.js",
  "travel.js",
  "waypoint.js",
  "play-explore.js",
  "play-atrium.js",
  "play-physics.js",
  "play-platform.js",
  "play-kit.js",
  "orbital-horizon.js",
  "play-controls.js",
  "play-hud.js",
  "archive.js",
  "carregar-pacote.js",
  "cena.js",
  "juntar.js",
  "orbita.js",
  "sinalizacao.js",
  "steam.js",
  "lista.js",
  "mundo-para-cena.js",
  "pacote.js",
  "passagens.js",
  "perfil.js",
  "composer.js",
  "tela.js",
];

const THREE_ARQUIVOS = [
  "build/three.module.js",
  "build/three.core.js",
  "examples/jsm/environments/RoomEnvironment.js",
  "examples/jsm/postprocessing/EffectComposer.js",
  "examples/jsm/postprocessing/RenderPass.js",
  "examples/jsm/postprocessing/UnrealBloomPass.js",
  "examples/jsm/postprocessing/OutputPass.js",
  "examples/jsm/postprocessing/Pass.js",
  "examples/jsm/postprocessing/ShaderPass.js",
  "examples/jsm/postprocessing/MaskPass.js",
  "examples/jsm/shaders/CopyShader.js",
  "examples/jsm/shaders/LuminosityHighPassShader.js",
  "examples/jsm/shaders/OutputShader.js",
  "examples/jsm/loaders/SVGLoader.js",
  "examples/jsm/utils/BufferGeometryUtils.js",
  "examples/jsm/geometries/RoundedBoxGeometry.js",
  "examples/jsm/geometries/ConvexGeometry.js",
  "examples/jsm/math/ConvexHull.js",
];

const PACOTES = BUILTIN_STYLES.map(({ id }) => id);

const { files: destino, finish } = stageSite(output);
writeFileSync(join(destino, "licenses.txt"), licenseNotices());

// 1. Página (normaliza imports "../nucleo/" para "/nucleo/" para funcionar também sob subcaminho via importmap).
for (const arq of PAGINA_ARQUIVOS) {
  let conteudo = readFileSync(join(RAIZ, "pagina", arq), "utf8");
  if (arq.endsWith(".js")) {
    conteudo = conteudo.replaceAll('from "../nucleo/', 'from "/nucleo/').replaceAll("from '../nucleo/", "from '/nucleo/");
  }
  writeFileSync(join(destino, arq), conteudo, "utf8");
}

// 2. Núcleo + registro em memória puro para o navegador (sem node:fs).
mkdirSync(join(destino, "nucleo"), { recursive: true });
for (const arq of ["mundo.js", "texto.js", "textos.js", "uso.js", "tools.js"]) {
  copyFileSync(join(RAIZ, "nucleo", arq), join(destino, "nucleo", arq));
}
// Extrai apenas a função pura `criarLivro` de nucleo/registro.js (sem imports de node:fs/os/path).
const registroSrc = readFileSync(join(RAIZ, "nucleo/registro.js"), "utf8");
const inicioCriarLivro = registroSrc.indexOf("export const VERSAO_DO_LIVRO");
const inicioAbrirLivro = registroSrc.indexOf("/** Livro guardado em disco.");
const registroBrowser = registroSrc
  .slice(inicioCriarLivro, inicioAbrirLivro)
  .replace(/export function caminhoPadrao[\s\S]*?\n\}\n\n/, "");
writeFileSync(join(destino, "nucleo/registro.js"), `// In-memory browser slot book for static demo mode.\n${registroBrowser}\n`, "utf8");

// 3. Adaptadores de demonstração + normalizador puro de cota para o navegador (100% dados inventados, zero Node).
mkdirSync(join(destino, "adaptadores/demo"), { recursive: true });
mkdirSync(join(destino, "adaptadores/cota"), { recursive: true });
copyFileSync(join(RAIZ, "adaptadores/contrato.js"), join(destino, "adaptadores/contrato.js"));
copyFileSync(join(RAIZ, "adaptadores/demo/gerador.js"), join(destino, "adaptadores/demo/gerador.js"));
copyFileSync(join(RAIZ, "adaptadores/demo/tela.js"), join(destino, "adaptadores/demo/tela.js"));
for (const arq of ["formato.js", "janelas.js"]) {
  copyFileSync(join(RAIZ, "adaptadores/cota", arq), join(destino, "adaptadores/cota", arq));
}

// 4. Base pública dos pacotes e pacotes embutidos (somente .js e pack.json; sem dados-*.json nem palco.js).
mkdirSync(join(destino, "pacotes/base"), { recursive: true });
for (const mod of MODULOS_DA_BASE) {
  copyFileSync(join(RAIZ, "pacotes/base", mod), join(destino, "pacotes/base", mod));
}
for (const nome of PACOTES) {
  const origem = join(RAIZ, "pacotes", nome);
  const alvo = join(destino, "pacotes", nome);
  mkdirSync(alvo, { recursive: true });
  for (const e of readdirSync(origem, { withFileTypes: true })) {
    if (!e.isFile()) continue;
    if (e.name === "pack.json" || (e.name.endsWith(".js") && e.name !== "estilo.js" || nome !== "esqueleto" && e.name.endsWith(".js"))) {
      copyFileSync(join(origem, e.name), join(alvo, e.name));
    }
  }
}

// 5. Three.js mínimo necessário (5 arquivos).
for (const rel of THREE_ARQUIVOS) {
  const alvo = join(destino, "three", rel);
  mkdirSync(dirname(alvo), { recursive: true });
  copyFileSync(join(RAIZ, "node_modules/three", rel), alvo);
}

// 6. Ponte estática no navegador: intercepta /pacote.json, /mundo, /eventos e /tela/<sala> usando apenas o gerador demo.
const demoEstaticoJs = `// Static demo runtime: runs Campus's built-in demo generator 100% in the browser (zero backend server).
import { ler, partida } from "./adaptadores/contrato.js";
import { adaptadoresDemo, FORMAS } from "./adaptadores/demo/gerador.js";
import { telaDemo } from "./adaptadores/demo/tela.js";
import { compor, diferenca } from "./nucleo/mundo.js";
import { criarLivro } from "./nucleo/registro.js";

import { BUILTIN_STYLES, builtInStyle } from "./pacote.js";
const SHAPES = {
  real: { forma: "real", rotulo: "3 buildings" },
  campus: { forma: "campus", rotulo: "6 buildings" },
  small: { forma: "pequena", rotulo: "Small office" },
  full: { forma: "cheia", rotulo: "Busy office" },
};

const params = new URLSearchParams(location.search);
const pack = (builtInStyle(params.get("pack")) ?? BUILTIN_STYLES[0]).id;
const shapeKey = Object.hasOwn(SHAPES, params.get("shape")) ? params.get("shape") : "real";
const forma = SHAPES[shapeKey].forma;

const demo = adaptadoresDemo({ forma: FORMAS[forma] ? forma : "real", agora: Date.now(), comOTempo: true, cenasDoCampus: true });
const livro = criarLivro();
const guardado = new Map();
let fontes = null;
let mundoAtual = null;

async function lerMundo() {
  if (!fontes) fontes = await partida(demo.adaptadores, demo.fonte);
  const agora = Date.now();
  const lido = await ler(demo.adaptadores, demo.fonte, fontes, { guardado, agora });
  const novo = { ...compor(lido.pedacos, { livro, agora, fontes: lido.fontes }), modo: "demo" };
  const mudancas = diferenca(mundoAtual, novo);
  mundoAtual = novo;
  return { mundo: novo, mudancas };
}

const manifestUrl = new URL(\`./pacotes/\${pack}/pack.json\`, document.baseURI);

const fetchOriginal = window.fetch.bind(window);
document.documentElement.dataset.staticDemo = "true";
window.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input?.url ?? "";
  const path = new URL(url, location.href).pathname;
  if (path === "/tools.json" || path.endsWith("/tools.json")) {
    return Response.json({ defaultId: "demo", static: true, tools: [{ id: "demo", state: "ready" }] });
  }
  if (path === "/pacote.json" || path.endsWith("/pacote.json")) {
    const response = await fetchOriginal(manifestUrl);
    if (!response.ok) return response;
    const manifesto = await response.json();
    const alternativas = BUILTIN_STYLES.map(({ id }) => ({ name: id }));
    return new Response(JSON.stringify({ ok: true, manifesto, alternativas }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (path === "/mundo" || path.endsWith("/mundo")) {
    const { mundo } = await lerMundo();
    return new Response(JSON.stringify(mundo), { status: 200, headers: { "content-type": "application/json" } });
  }
  const mTela = /(?:^|\\/)tela\\/([^/?#]+)$/.exec(path);
  if (mTela) {
    const id = decodeURIComponent(mTela[1]);
    if (!mundoAtual) await lerMundo();
    const sala = mundoAtual.salas.find((s) => s.id === id && !s.arquivada);
    if (!sala) return new Response(JSON.stringify({ erro: "thread not found" }), { status: 404, headers: { "content-type": "application/json" } });
    return new Response(JSON.stringify(telaDemo(sala, { agora: mundoAtual.agora })), { status: 200, headers: { "content-type": "application/json" } });
  }
  return fetchOriginal(input, init);
};

const EventSourceOriginal = window.EventSource;
window.EventSource = class StaticDemoEventSource extends EventTarget {
  static OPEN = 1;
  static CLOSED = 2;
  constructor(url) {
    super();
    const path = new URL(url, location.href).pathname;
    if (path !== "/eventos" && !path.endsWith("/eventos")) return new EventSourceOriginal(url);
    this.readyState = 1;
    this._fechado = false;
    const emitir = async (forcar = false) => {
      if (this._fechado) return;
      const { mundo, mudancas } = await lerMundo();
      if (this._fechado) return;
      if (forcar || mudancas.length) {
        this.dispatchEvent(new MessageEvent("mundo", { data: JSON.stringify({ mundo, mudancas: forcar ? [{ tipo: "tudo" }] : mudancas }) }));
      } else {
        this.dispatchEvent(new Event("sinal"));
      }
    };
    emitir(true);
    this._timer = setInterval(() => emitir(false), 5000);
  }
  close() {
    this._fechado = true;
    this.readyState = 2;
    clearInterval(this._timer);
  }
};

// Put both switches in the same View settings as the app. Adding a row
// above the header collapses its grid track at large system font sizes.
const label = document.createElement("label");
label.className = "demo-world";
label.append("World ");
const select = document.createElement("select");
select.id = "demo-world";
for (const [value, shape] of Object.entries(SHAPES)) {
  select.add(new Option(shape.rotulo, value, false, value === shapeKey));
}
select.addEventListener("change", () => {
  const url = new URL(location.href);
  url.searchParams.set("shape", select.value);
  location.assign(url);
});
label.append(select);
document.getElementById("escolha-pacote").after(label);
const note = document.createElement("p");
note.textContent = "This unofficial demo uses fictional data and runs in your browser. Inspired by T3 Office.";
document.getElementById("guia-passos").before(note);
`;
writeFileSync(join(destino, "demo-estatico.js"), demoEstaticoJs, "utf8");

// 7. Match the app's Style picker, including its large-text layout.
const cssExtra = `
.demo-world { color: var(--apagado); }
#demo-world { font-weight: 600; }
#ajustes[popover] :is(.demo-world, #escolha-pacote:not([hidden])) {
  display: flex; align-items: center; justify-content: space-between;
  flex-wrap: wrap; gap: 6px; margin-block: 14px;
}
#ajustes[popover] :is(#demo-world, #estilo-pacote) {
  font-size: 1rem; min-height: 44px; min-width: min(100%, 9em);
}
`;
writeFileSync(join(destino, "estilo.css"), readFileSync(join(destino, "estilo.css"), "utf8") + cssExtra, "utf8");

// 8. index.html com importmap dinâmico (antes de qualquer script module) suportando subcaminho e ?pack=.
const indexOriginal = readFileSync(join(RAIZ, "pagina/index.html"), "utf8");
const bootScript = `<script>
(function () {
  var p = new URLSearchParams(location.search).get("pack");
  var styles = ${JSON.stringify(BUILTIN_STYLES)};
  var pack = (styles.find(function(style) { return p === style.slug || p === style.id; }) || styles[0]).id;
  var s = document.createElement("script");
  s.type = "importmap";
  s.textContent = JSON.stringify({
    imports: {
      three: "./three/build/three.module.js",
      "three/addons/": "./three/examples/jsm/",
      "/nucleo/": "./nucleo/",
      "/base/": "./pacotes/base/",
      "/pacote/": "./pacotes/" + pack + "/"
    }
  });
  document.currentScript.after(s);
})();
</script>`;

// Use the connected app's startup recovery. Install the fictional data
// source before starting the app so the demo never requests a live feed.
const entry = 'await import("./app.js");';
const indexStatic = indexOriginal
  .replace(/<script type="importmap">[\s\S]*?<\/script>/, bootScript)
  .replaceAll('href="/three/', 'href="three/')
  .replace(entry, 'await import("./demo-estatico.js");\n  ' + entry);
if (!indexStatic.includes(bootScript) || !indexStatic.includes('import("./demo-estatico.js")')) {
  throw new Error("Could not find the import map and app module in pagina/index.html");
}
writeFileSync(join(destino, "index.html"), indexStatic, "utf8");

// Relatório de tamanho do site montado.
let totalBytes = 0;
let totalArqs = 0;
const somar = (p) => {
  for (const e of readdirSync(p, { withFileTypes: true })) {
    const f = join(p, e.name);
    if (e.isDirectory()) somar(f);
    else {
      totalArqs++;
      totalBytes += readFileSync(f).byteLength;
    }
  }
};
finish();
somar(output);
console.log(`Static site built in ${output} with ${totalArqs} files (${(totalBytes / 1024).toFixed(1)} KB)`);
