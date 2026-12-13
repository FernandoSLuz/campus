#!/usr/bin/env node
// Captura a cena de um estilo sem abrir janela e sem usar a placa de vídeo (GL de software).
//   node provas/visual/capturar.mjs <estilo> [vista ...]
// Grava provas/visual/saidas/<estilo>-<vista>.png e .json; sai com 1 se alguma regra do kit falhar.
// DADOS=variante usa base/dados-variante.json (mesma cena, estados em outros lugares); DADOS=seis, seis provedores.

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serveFixture } from "./fixture.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const saidas = join(raiz, "provas/visual/saidas");
const [estilo, ...vistasPedidas] = process.argv.slice(2);
const vistas = vistasPedidas.length ? vistasPedidas : ["geral", "perto"];
const NAVEGADOR = process.env.CHROMIUM ?? "/usr/bin/chromium";
const DADOS = process.env.DADOS ?? "falsos";
// Perfil descartável do navegador: criado aqui e apagado no fim.
const PERFIL = mkdtempSync(join(tmpdir(), "campus-captura-"));
process.on("exit", () => rmSync(PERFIL, { recursive: true, force: true }));
// TEMPO=0.4 captura a cena 0,4 s depois de uma troca de modelo; MOVIMENTO=reduzido liga o "reduzir movimento".
const TEMPO = process.env.TEMPO ?? "";
const MOVIMENTO = process.env.MOVIMENTO ?? "";
const sufixo = (DADOS === "falsos" ? "" : `-${DADOS}`) + (TEMPO ? `-t${TEMPO}` : "") + (MOVIMENTO ? `-${MOVIMENTO}` : "");
const [LARGURA, ALTURA] = (process.env.TAMANHO ?? "1680x900").split("x").map(Number);

if (!estilo || ![estilo, ...vistas, DADOS].every((name) => /^[\w-]+$/.test(name)) ||
    (TEMPO && !/^\d+(?:\.\d+)?$/.test(TEMPO)) || (MOVIMENTO && !/^[\w-]+$/.test(MOVIMENTO))) {
  console.error("Usage: capturar.mjs <style> [view ...] (use file names without paths)");
  process.exit(64);
}
if (!existsSync(join(raiz, "pacotes", estilo, "estilo.js"))) {
  console.error(`não existe pacotes/${estilo}/estilo.js`);
  process.exit(66);
}
mkdirSync(saidas, { recursive: true });

const servidor = createServer(serveFixture(raiz, estilo));
await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
const porta = servidor.address().port;

const navegador = (argumentos) =>
  new Promise((ok, falha) => {
    const filho = spawn(
      NAVEGADOR,
      [
        "--headless=new",
        "--disable-gpu",
        "--use-angle=swiftshader",
        "--enable-unsafe-swiftshader",
        "--hide-scrollbars",
        "--force-device-scale-factor=1",
        `--window-size=${LARGURA},${ALTURA}`,
        "--virtual-time-budget=8000",
        `--user-data-dir=${PERFIL}`,
        ...argumentos,
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    let saida = "";
    filho.stdout.on("data", (d) => (saida += d));
    filho.stderr.resume();
    const limite = setTimeout(() => filho.kill("SIGKILL"), 90_000);
    filho.on("error", falha);
    filho.on("close", () => {
      clearTimeout(limite);
      ok(saida);
    });
  });

let reprovou = false;
for (const vista of vistas) {
  const url = `http://127.0.0.1:${porta}/provas/visual/index.html?estilo=${encodeURIComponent(estilo)}&vista=${vista}&dados=${DADOS}&l=${LARGURA}&a=${ALTURA}${TEMPO ? `&t=${TEMPO}` : ""}${MOVIMENTO ? `&movimento=${MOVIMENTO}` : ""}`;
  const png = join(saidas, `${estilo}-${vista}${sufixo}.png`);
  const dom = await navegador(["--dump-dom", url]);
  const achado = dom.match(/<pre id="conferencia">([\s\S]*?)<\/pre>/);
  const texto = achado?.[1].replaceAll("&quot;", '"').replaceAll("&amp;", "&").replaceAll("&lt;", "<").replaceAll("&gt;", ">") ?? "";
  let conferencia;
  try {
    conferencia = JSON.parse(texto);
  } catch {
    conferencia = { falhas: ["a página não publicou a conferência (não terminou de montar)"] };
  }
  // A failed browser must never pass on the previous run's screenshot.
  rmSync(png, { force: true });
  await navegador([`--screenshot=${png}`, url]);
  const bytes = existsSync(png) ? statSync(png).size : 0;
  if (bytes < 20_000) conferencia.falhas.push(`captura ausente ou vazia (${bytes} bytes)`);
  // A imagem gravada tem de ter o tamanho do quadro desenhado; se não, saiu esticada.
  const cabecalho = bytes >= 24 ? readFileSync(png).subarray(16, 24) : null;
  const [larguraPng, alturaPng] = cabecalho ? [cabecalho.readUInt32BE(0), cabecalho.readUInt32BE(4)] : [0, 0];
  const quadro = conferencia.quadro;
  if (quadro && (quadro.largura !== larguraPng || quadro.altura !== alturaPng)) {
    conferencia.falhas.push(`quadro desenhado em ${quadro.largura}x${quadro.altura}, imagem gravada em ${larguraPng}x${alturaPng}`);
  }
  if (conferencia.gl && !/swiftshader|llvmpipe/i.test(conferencia.gl)) conferencia.falhas.push(`a captura usou a placa de vídeo: ${conferencia.gl}`);
  writeFileSync(join(saidas, `${estilo}-${vista}${sufixo}.json`), JSON.stringify({ ...conferencia, png, bytes }, null, 2));
  const resumo = `${conferencia.chamadas ?? "?"} chamadas, ${conferencia.triangulos ?? "?"} triângulos, ${bytes} bytes, ${conferencia.gl ?? "GL ?"}`;
  if (conferencia.falhas.length) {
    reprovou = true;
    console.log(`REPROVADO ${estilo}/${vista}: ${resumo}`);
    for (const falha of conferencia.falhas) console.log(`  - ${falha}`);
  } else {
    console.log(`ok ${estilo}/${vista}: ${resumo}`);
  }
}
servidor.close();
process.exit(reprovou ? 1 : 0);
