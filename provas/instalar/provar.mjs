#!/usr/bin/env node
// Test the local tarball in rootless Podman. Only the package is mounted.
// Test the demo, a custom pack and a standalone reader. Remove a required
// file from a disposable copy to check that a broken package fails.
// Usage: npm run prova:instalar

import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { abrirNavegador } from "../app/navegador.mjs";
import { readPackReport } from "./pack-report.mjs";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const IMAGEM = process.env.CAMPUS_NODE_IMAGE ?? "docker.io/library/node:24-slim";
const SAIDAS = join(RAIZ, "provas/app/saidas/install");
const COM_ESTRAGO = !process.argv.includes("--sem-estrago");
const COR_ANTES = "#e6e6e6";
const COR_DEPOIS = "#1d3557";
const COR_DEPOIS_RGB = [0x1d, 0x35, 0x57];

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

function portaLivre() {
  return new Promise((ok, falha) => {
    const s = createServer();
    s.once("error", falha);
    s.listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => ok(p));
    });
  });
}

function empacotar(origem, destino) {
  const r = spawnSync("npm", ["pack", "--pack-destination", destino, "--json"], { cwd: origem, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`npm pack falhou em ${origem}: ${r.stderr}`);
  const info = readPackReport(r.stdout);
  return { arquivo: join(destino, info.filename), info };
}

function execPodman(args, { podeFalhar = false } = {}) {
  const r = spawnSync("podman", args, { encoding: "utf8", timeout: 180_000 });
  if (!podeFalhar && r.status !== 0) throw new Error(`podman ${args.slice(0, 3).join(" ")} falhou (${r.status}): ${r.stderr || r.stdout}`);
  return r;
}

async function esperarHttp(url, timeoutMs = 120_000, getLogs = () => "") {
  const fim = Date.now() + timeoutMs;
  while (Date.now() < fim) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (r.ok) return await r.json();
    } catch {
      /* subindo */
    }
    await espera(500);
  }
  throw new Error(`servidor no contêiner não respondeu em ${url}\nlogs:\n${getLogs()}`);
}

/** Confere a página de fora do contêiner com Chromium sem janela, GL de software. */
async function conferirPagina(url, { png, pacoteEsperado, corDeFundoRgb = null }) {
  const nav = await abrirNavegador({ url: `${url}?movimento=parado`, largura: 1280, altura: 720 });
  try {
    await nav.esperarPor("window.campus && document.querySelectorAll('#lista .sala').length > 0", 30_000);
    // Dá tempo para a cena abrir ou publicar erro no aviso.
    await nav.esperarPor("window.campus.cena?.medidas().quadros >= 1 || !document.getElementById('aviso').hidden", 25_000);
    const dados = await nav.avaliar(`(async () => {
      const pj = await (await fetch("/pacote.json", { cache: "no-store" })).json();
      const cena = window.campus?.cena;
      const aviso = document.getElementById("aviso");
      const salasLista = document.querySelectorAll("#lista .sala").length;
      if (!cena) return { ok: false, pj, aviso: aviso.hidden ? null : aviso.textContent, salasLista };
      cena.desenharJa(performance.now(), { inteiro: true });
      const m = cena.medidas();
      const px = cena.lerPixels();
      // Canto superior esquerdo do canvas (WebGL readPixels começa de baixo para cima: última linha = topo).
      const gl = document.getElementById("tela").getContext("webgl2") ?? document.getElementById("tela").getContext("webgl");
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const amostra = [];
      for (const [cx, cy] of [[4, h - 5], [w - 5, h - 5], [4, 4], [w - 5, 4]]) {
        const i = (cy * w + cx) * 4;
        amostra.push([px[i], px[i + 1], px[i + 2]]);
      }
      const distintas = new Set();
      for (let i = 0; i < px.length; i += 4 * 17) distintas.add((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
      return {
        ok: true,
        pj,
        aviso: aviso.hidden ? null : aviso.textContent,
        salasLista,
        salas: m.salas,
        quadros: m.quadros,
        chamadas: m.chamadas,
        triangulos: m.triangulos,
        gl: m.gl,
        coresDistintas: distintas.size,
        cantos: amostra,
      };
    })()`);
    const bytes = png ? await nav.fotografar({ formato: "png" }) : null;
    if (png && bytes) writeFileSync(png, bytes);
    const erros = [];
    if (!dados.ok) erros.push(`cena 3D não abriu (aviso: ${dados.aviso ?? "nenhum"})`);
    else {
      if (!/swiftshader|llvmpipe/i.test(dados.gl)) erros.push(`usou GPU real: ${dados.gl}`);
      if (!(dados.salas > 0) || !(dados.quadros >= 1)) erros.push(`cena não desenhou (${dados.salas} salas, ${dados.quadros} quadros)`);
      if (dados.chamadas > 100 || dados.triangulos > 100_000) erros.push(`acima do peso (${dados.chamadas} chamadas, ${dados.triangulos} triângulos)`);
      if (dados.coresDistintas < 12) erros.push(`quadro quase uniforme (${dados.coresDistintas} cores)`);
      if (dados.aviso) erros.push(`aviso visível na página: ${dados.aviso}`);
      if (pacoteEsperado && dados.pj?.manifesto?.name !== pacoteEsperado) erros.push(`pacote "${dados.pj?.manifesto?.name}", esperado "${pacoteEsperado}"`);
      if (png && (!existsSync(png) || statSync(png).size < 20_000)) erros.push(`foto ausente ou pequena demais`);
      if (corDeFundoRgb) {
        const bate = dados.cantos.filter(([r, g, b]) => Math.abs(r - corDeFundoRgb[0]) <= 4 && Math.abs(g - corDeFundoRgb[1]) <= 4 && Math.abs(b - corDeFundoRgb[2]) <= 4);
        if (bate.length < 2) erros.push(`cor de fundo editada (${COR_DEPOIS} = ${corDeFundoRgb.join(",")}) não apareceu nos cantos: ${JSON.stringify(dados.cantos)}`);
      }
    }
    return { ...dados, bytes: bytes?.length ?? 0, erros };
  } finally {
    await nav.fechar();
  }
}

/** Sobe o contêiner limpo montando só o .tgz (:ro) e uma ponte TCP local dentro do contêiner para 127.0.0.1. */
function iniciarConteiner(nome, tgz, porta) {
  const portaPonte = porta + 1;
  // A ponte TCP dentro do contêiner leva a porta publicada para 127.0.0.1:<porta>, sem tocar no servidor do Campus
  // (que continua escutando só em 127.0.0.1) e sem usar --network host.
  const ponteJs = `const net=require("net");net.createServer(c=>{const u=net.connect(${porta},"127.0.0.1");c.pipe(u).pipe(c);c.on("error",()=>u.destroy());u.on("error",()=>c.destroy());c.on("close",()=>u.destroy());u.on("close",()=>c.destroy());}).listen(${portaPonte},"0.0.0.0");setInterval(()=>{},60000);`;
  const args = [
    "run", "--rm", "--init", "-d",
    "--name", nome,
    "-p", `127.0.0.1:${porta}:${portaPonte}`,
    "-v", `${tgz}:/in/campus.tgz:ro`,
    "-w", "/tmp",
    IMAGEM,
    "node", "-e", ponteJs,
  ];
  execPodman(args);
  return {
    parar: () => execPodman(["rm", "-f", "-t", "1", nome], { podeFalhar: true }),
    exec: (cmd) => execPodman(["exec", nome, "sh", "-lc", cmd]),
    execBg: (cmd) => {
      const p = spawn("podman", ["exec", nome, "sh", "-lc", cmd], { stdio: ["ignore", "pipe", "pipe"] });
      let logs = "";
      p.stdout.on("data", (d) => (logs += d));
      p.stderr.on("data", (d) => (logs += d));
      return { p, logs: () => logs };
    },
  };
}

mkdirSync(SAIDAS, { recursive: true });
const trabalho = mkdtempSync(join(SAIDAS, "run-"));
console.log(`Checking the packaged demo with ${IMAGEM}`);

const { arquivo: tgz, info: packInfo } = empacotar(RAIZ, trabalho);
console.log(`empacotado: ${packInfo.filename} (${packInfo.entryCount} arquivos, ${packInfo.size} bytes)`);
assert.ok(packInfo.files.some((entry) => entry.path === "docs/tools.md"), "Missing tool setup guide");

const porta = await portaLivre();
const nomeConteiner = `campus-instalar-${process.pid}`;
const c = iniciarConteiner(nomeConteiner, tgz, porta);
const resultado = { quando: new Date().toISOString(), imagem: IMAGEM, comandoUnico: `npx --yes --package=/in/campus.tgz campus --demo=small --port ${porta}`, pack: { filename: packInfo.filename, entryCount: packInfo.entryCount, size: packInfo.size } };

try {
  // 1. Instalação e abertura em um único comando numa máquina limpa.
  const passo1 = c.execBg(`setsid npx --yes --package=/in/campus.tgz campus --demo=small --port ${porta} & echo $! > /tmp/campus.pid; wait`);
  await esperarHttp(`http://127.0.0.1:${porta}/pacote.json`, 120_000, passo1.logs);
  const notices = await fetch(`http://127.0.0.1:${porta}/licenses.txt`);
  const text = await notices.text();
  for (const file of ["LICENSE", "THIRD_PARTY_NOTICES.md", "node_modules/three/LICENSE"]) {
    if (!notices.ok || !text.includes(readFileSync(join(RAIZ, file), "utf8").trim())) {
      throw new Error(`The packaged app is missing a notice from ${file}.`);
    }
  }
  console.log("The installed app serves the complete license notices.");
  const demo = await conferirPagina(`http://127.0.0.1:${porta}/`, { png: join(SAIDAS, "demo.png"), pacoteEsperado: "escritorio-facetado" });
  resultado.demo = demo;
  console.log(`passo 1 (--demo num comando): ${demo.erros.length ? "REPROVADO" : "ok"} (${demo.chamadas} chamadas, ${demo.triangulos} triângulos, ${demo.bytes} bytes, cantos=${JSON.stringify(demo.cantos[0])})`);
  if (demo.erros.length) throw new Error(`passo 1 falhou: ${demo.erros.join("; ")}\nlogs:\n${passo1.logs()}`);

  // 2. No mesmo contêiner: new-pack, editar cor por sed, abrir com --pack e conferir a cor na foto.
  c.exec("kill -TERM -$(cat /tmp/campus.pid) 2>/dev/null || true; sleep 0.6");
  const np = c.exec("npx --yes --package=/in/campus.tgz campus new-pack /tmp/meu-pacote");
  console.log("new-pack:", np.stdout.trim().replaceAll("\n", " | "));
  c.exec(`sed -i 's/${COR_ANTES}/${COR_DEPOIS}/' /tmp/meu-pacote/pack.js`);
  const passo2 = c.execBg(`setsid npx --yes --package=/in/campus.tgz campus --demo=small --port ${porta} --pack /tmp/meu-pacote & echo $! > /tmp/campus.pid; wait`);
  await esperarHttp(`http://127.0.0.1:${porta}/pacote.json`, 60_000, passo2.logs);
  const custom = await conferirPagina(`http://127.0.0.1:${porta}/`, { png: join(SAIDAS, "meu-pacote.png"), pacoteEsperado: "meu-pacote", corDeFundoRgb: COR_DEPOIS_RGB });
  resultado.custom = custom;
  console.log(`passo 2 (new-pack + sed ${COR_ANTES}->${COR_DEPOIS} + --pack): ${custom.erros.length ? "REPROVADO" : "ok"} (${custom.chamadas} chamadas, ${custom.triangulos} triângulos, ${custom.bytes} bytes, cantos=${JSON.stringify(custom.cantos[0])})`);
  if (custom.erros.length) throw new Error(`passo 2 falhou: ${custom.erros.join("; ")}\nlogs:\n${passo2.logs()}`);

  // Read a fictional workspace without a T3 token or the source tree.
  c.exec("kill -TERM -$(cat /tmp/campus.pid) 2>/dev/null || true; sleep 0.6");
  const sessionId = "70000000-0000-4000-8000-000000000042";
  c.exec(`mkdir -p /tmp/sample/projects/bridge && cat > /tmp/sample/projects/bridge/${sessionId}.jsonl <<'JSON'
{"sessionId":"${sessionId}","type":"user","cwd":"/hidden/lab/Bridge","message":{"content":"private-message"}}
{"sessionId":"${sessionId}","type":"assistant","timestamp":"2026-01-02T00:00:00Z","message":{"model":"claude-demo","stop_reason":"end_turn"}}
JSON`);
  const standalone = c.execBg(`CLAUDE_CONFIG_DIR=/tmp/sample setsid npx --yes --offline --package=/in/campus.tgz campus --tool claude --port ${porta}`);
  const base = `http://127.0.0.1:${porta}`;
  const catalog = await esperarHttp(base + "/tools.json", 30_000, standalone.logs);
  assert.equal(catalog.defaultId, "claude");
  const world = await esperarHttp(base + "/mundo", 15_000, standalone.logs);
  assert.equal(world.modo, "claude");
  assert.equal(world.salas.length, 1);
  assert.equal(world.salas[0].modelo, "claude-demo");
  assert.ok(world.projetos.some((p) => p.nome === "Bridge"));
  const screen = await esperarHttp(base + "/tela/" + world.salas[0].id, 5_000, standalone.logs);
  assert.equal(screen.session.command, "claude --resume " + sessionId);
  assert.doesNotMatch(JSON.stringify([catalog, world, screen]), /private-message|\/hidden/);
  assert.deepEqual(await esperarHttp(base + "/archive", 5_000, standalone.logs), []);
  assert.equal((await fetch(base + "/mundo?tool=codex")).status, 404);
  resultado.standalone = { tool: world.modo, sessions: world.salas.length };
  console.log("Installed reader, privacy, session details and tool isolation passed.");
  c.exec(`set -e
    npx --offline --yes --package=/in/campus.tgz campus build-embed /tmp/panel --example
    test -s /tmp/panel/host.js
    test -s /tmp/panel/index.html
    npx --offline --yes --package=/in/campus.tgz campus build-embed /tmp/panel
    test -s /tmp/panel/embed.js
    test -s /tmp/panel/pagina/frame.html
    test -s /tmp/panel/three/build/three.module.js
    test ! -e /tmp/panel/workspace.json
    test ! -e /tmp/panel/servidor`);
  console.log("Installed CLI built sample and production embeds offline.");
} finally {
  c.parar();
}

// The same check must fail when the package is missing its loader.
if (COM_ESTRAGO) {
  const copia = join(trabalho, "estrago-src");
  mkdirSync(copia, { recursive: true });
  for (const { path } of packInfo.files) {
    mkdirSync(dirname(join(copia, path)), { recursive: true });
    cpSync(join(RAIZ, path), join(copia, path));
  }
  const pkg = JSON.parse(readFileSync(join(copia, "package.json"), "utf8"));
  pkg.files = pkg.files.filter((f) => f !== "pagina/carregar-pacote.js");
  writeFileSync(join(copia, "package.json"), JSON.stringify(pkg, null, 2));
  const { arquivo: tgzEstragado } = empacotar(copia, trabalho);
  const portaE = await portaLivre();
  const ce = iniciarConteiner(`campus-estrago-${process.pid}`, tgzEstragado, portaE);
  try {
    const passoE = ce.execBg(`setsid npx --yes --package=/in/campus.tgz campus --demo=small --port ${portaE}`);
    await esperarHttp(`http://127.0.0.1:${portaE}/pacote.json`, 120_000, passoE.logs);
    const quebrado = await conferirPagina(`http://127.0.0.1:${portaE}/`, { png: null, pacoteEsperado: "escritorio-facetado" });
    resultado.estrago = { reprovouComoEsperado: quebrado.erros.length > 0, erros: quebrado.erros };
    console.log(`passo 3 (estrago sem pagina/carregar-pacote.js): ${quebrado.erros.length > 0 ? "reprovou como esperado" : "FALHOU EM REPROVAR"} (${quebrado.erros.join("; ")})`);
    if (quebrado.erros.length === 0) throw new Error("estrago sem pagina/carregar-pacote.js passou — a prova não pega arquivo faltando!");
  } finally {
    ce.parar();
  }
}

rmSync(trabalho, { recursive: true, force: true });
writeFileSync(join(SAIDAS, "instalar.json"), `${JSON.stringify(resultado, null, 2)}\n`);
console.log("Install passed for the demo, custom pack, standalone tool and embedded viewer.");
