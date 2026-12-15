#!/usr/bin/env node
// Campus: interactive worlds for local coding tools.
//
//   campus                               reads local T3 Code (needs a read-only session in T3_CAMPUS_TOKEN_FILE)
//   campus --demo[=shape]                demo world with made-up data (small, real, full, campus)
//   campus new-pack <folder>             scaffolds a minimal content pack ready to edit
//
// All legacy Portuguese flags (--sem-demo, --porta, --tela, --cota, --aceitar-host) remain accepted as synonyms
// so existing service units (e.g. --sem-demo --porta 8890 --tela conteudo) keep working unchanged.

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { criarAdaptadorCota, origemDaCota, origemParaLog } from "../adaptadores/cota/cota.js";
import { adaptadoresDemo, FORMAS } from "../adaptadores/demo/gerador.js";
import { telaDemo } from "../adaptadores/demo/tela.js";
import { ADAPTADORES_T3, ambientes, localEnvironment } from "../adaptadores/t3/adaptadores.js";
import { URL_PADRAO, criarCliente, createThreadSender } from "../adaptadores/t3/cliente.js";
import { projectReader } from "../adaptadores/t3/project.js";
import { withLinkedUsage } from "../adaptadores/t3/linked-usage.js";
import { criarAdaptadorCotaCache } from "../adaptadores/t3/cota-cache.js";
import { createOutputSampler } from "../adaptadores/t3/output-rate.js";
import { ADAPTADORES_SENSOR } from "../adaptadores/t3/sensor.js";
import { discoverLinks, telaDoAmbiente, verifiedThreadTarget, vinculados } from "../adaptadores/t3/vinculados.js";
import { NIVEIS, lerTela } from "../adaptadores/t3/tela.js";
import { abrirLivro, caminhoPadrao, criarLivro } from "../nucleo/registro.js";
import { builtInStyle } from "../pagina/pacote.js";
import { criarServidor } from "./http.js";
import { criarMundoVivo } from "./mundo-vivo.js";
import { createDelivery } from "../adaptadores/tools/delivery.js";
import { createPrompts } from "./prompts.js";
import { createTools, selection, toolList } from "./tools.js";
import { findTool, TOOLS } from "../nucleo/tools.js";
import { lerPacote, PACOTE_PADRAO, PASTA_DOS_PACOTES, pastaDoPacote } from "./pacote.js";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const PKG = JSON.parse(readFileSync(join(RAIZ, "package.json"), "utf8"));
export const VERSAO = PKG.version;

const FORMAS_DEMO = {
  small: "pequena",
  pequena: "pequena",
  real: "real",
  full: "cheia",
  cheia: "cheia",
  campus: "campus",
};

const TELAS = {
  summary: "resumo",
  resumo: "resumo",
  content: "conteudo",
  conteudo: "conteudo",
};

export const COMANDO_SESSAO_T3 = "t3 auth session issue --scope orchestration:read --subject mcp-client --ttl 1h --label campus --token-only";

export const MENSAGEM_SEM_SESSAO = [
  "No T3 session found (T3_CAMPUS_TOKEN_FILE is not set). Campus is starting in demo mode.",
  "To connect, supply an existing read-only session or issue one yourself in a POSIX shell.",
  "The example creates a new file and refuses to replace an existing token.",
  "  (",
  "    umask 077",
  "    set -C",
  "    mkdir -p ~/.config/campus &&",
  `    ${COMANDO_SESSAO_T3} > ~/.config/campus/token &&`,
  "    chmod 600 ~/.config/campus/token",
  "  )",
  "  T3_CAMPUS_TOKEN_FILE=~/.config/campus/token campus --no-demo",
  "Or pass --demo to start directly in demo mode.",
].join("\n");

export const AJUDA = [
  `Campus ${VERSAO} — interactive worlds for your coding tools`,
  "",
  "Usage:",
  "  campus [options]",
  "  campus new-pack <folder>",
  "  campus build-embed <folder> [--example]",
  "                         Build static assets for an in-app Campus panel",
  "  campus snapshot <file|-> [--check | --port <n> --mode <mode> --pack <style>]",
  "                         View a read-only export. Try campus snapshot --help for an example.",
  "",
  "Options:",
  "  --tool <id>            Open this tool directly, without a T3 session for standalone tools",
  "  --tools <ids>          Enable a comma-separated selection or all (T3_CAMPUS_TOOLS)",
  "                         " + TOOLS.map((tool) => tool.id).join(", "),
  "  --demo[=shape]         Run with made-up data (shapes: small, real, full, campus)",
  "  --no-demo              Refuse to start without a T3 session",
  "  --t3-project <path>    Read this project via the local T3 CLI instead of the full session",
  "  --prompts <ids>        Allow reviewed follow-ups from localhost for these tools (off by default)",
  "  --prompt-root <path>   Trusted folder for local CLI sessions and their subfolders",
  "  --port <n>             Port on 127.0.0.1 (default: 4317)",
  "  --pack <folder|name>   Content pack folder or built-in style (studio, orbital, starter)",
  "  --screen <level>       Thread screen level: summary (default) or content",
  "  --linked               Include projects, threads and providers of reachable linked environments",
  "  --usage <file|url>     Provider usage JSON source, or T3_CAMPUS_USAGE",
  "  --usage-cache          Opt in to local ~/.t3/caches provider usage and status (off by default)",
  "                         With --linked, optionally set T3_CAMPUS_USAGE_SSH=environment-id=ssh-alias",
  "  --token-rate           Sample local T3 output counters read-only (off by default)",
  "  --allow-host <host>    Extra Host header to accept, repeatable",
  "  -h, --help             Show this help",
  "  -v, --version          Show version",
  "",
  "Session:",
  "  Set T3_CAMPUS_TOKEN_FILE to a chmod 600 file holding a read-only T3 session token.",
  "  See the README for a one-hour example that writes the token to a private file.",
].join("\n");

function proximoValor(lista, i, bandeira) {
  if (i + 1 >= lista.length) throw new Error(`option ${bandeira} requires a value`);
  return lista[i + 1];
}

export function argumentos(lista, env = {}) {
  if (lista[0] === "new-pack") {
    if (lista.includes("--help") || lista.includes("-h")) return { comando: "ajuda" };
    const destino = lista[1];
    if (!destino || destino.startsWith("-")) throw new Error("usage: campus new-pack <folder>");
    if (lista.length > 2) throw new Error(`unexpected argument for new-pack: ${lista[2]}`);
    return { comando: "new-pack", destino };
  }

  const saida = { comando: "servir", porta: 4317, demo: null, semDemo: false, aceitar: [], tela: "resumo", cota: null, cotaCache: false, pack: null };
  for (let i = 0; i < lista.length; i++) {
    const a = lista[i];
    if (a === "--help" || a === "-h") return { comando: "ajuda" };
    if (a === "--version" || a === "-v") return { comando: "versao" };
    if (a === "--demo") saida.demo = "real";
    else if (a.startsWith("--demo=")) {
      const forma = FORMAS_DEMO[a.slice(7)];
      if (!forma || !FORMAS[forma]) throw new Error(`unknown --demo shape: ${a.slice(7)} (use small, real, full or campus)`);
      saida.demo = forma;
    } else if (a === "--no-demo" || a === "--sem-demo") saida.semDemo = true;
    else if (a === "--tool") saida.tool = proximoValor(lista, i++, a);
    else if (a.startsWith("--tool=")) saida.tool = a.slice(7);
    else if (a === "--tools") saida.tools = toolList(proximoValor(lista, i++, a));
    else if (a.startsWith("--tools=")) saida.tools = toolList(a.slice(8));
    else if (a === "--t3-project") saida.t3Project = proximoValor(lista, i++, a);
    else if (a.startsWith("--t3-project=")) {
      saida.t3Project = a.slice("--t3-project=".length);
      if (!saida.t3Project) throw new Error("Choose a folder for --t3-project");
    }
    else if (a === "--prompts") saida.prompts = toolList(proximoValor(lista, i++, a));
    else if (a.startsWith("--prompts=")) saida.prompts = toolList(a.slice(10));
    else if (a === "--prompt-root") saida.promptRoot = proximoValor(lista, i++, a);
    else if (a.startsWith("--prompt-root=")) saida.promptRoot = a.slice(14);
    else if (a === "--port" || a === "--porta") saida.porta = Number(proximoValor(lista, i++, a));
    else if (a.startsWith("--port=")) saida.porta = Number(a.slice(7));
    else if (a.startsWith("--porta=")) saida.porta = Number(a.slice(8));
    else if (a === "--pack" || a === "--pacote") saida.pack = proximoValor(lista, i++, a);
    else if (a.startsWith("--pack=")) saida.pack = a.slice(7);
    else if (a.startsWith("--pacote=")) saida.pack = a.slice(9);
    else if (a === "--allow-host" || a === "--aceitar-host") saida.aceitar.push(proximoValor(lista, i++, a));
    else if (a.startsWith("--allow-host=")) saida.aceitar.push(a.slice(13));
    else if (a.startsWith("--aceitar-host=")) saida.aceitar.push(a.slice(15));
    else if (a === "--screen" || a === "--tela") saida.tela = proximoValor(lista, i++, a);
    else if (a.startsWith("--screen=")) saida.tela = a.slice(9);
    else if (a.startsWith("--tela=")) saida.tela = a.slice(7);
    else if (a === "--linked") saida.ambientesVinculados = true;
    else if (a === "--token-rate") saida.tokenRate = true;
    else if (a === "--usage" || a === "--cota") saida.cota = proximoValor(lista, i++, a);
    else if (a.startsWith("--usage=")) saida.cota = a.slice(8);
    else if (a.startsWith("--cota=")) saida.cota = a.slice(7);
    else if (a === "--usage-cache" || a === "--cota-cache") saida.cotaCache = true;
    else throw new Error(`unknown option: ${a}`);
  }
  if (!saida.demo && !saida.prompts && env.CAMPUS_PROMPTS) saida.prompts = toolList(env.CAMPUS_PROMPTS);
  if (saida.demo && saida.prompts) throw new Error("--demo and --prompts cannot be used together");
  if (saida.prompts && saida.aceitar.length) throw new Error("Use a separate loopback server for --prompts");
  if (saida.prompts && saida.pack && !builtInStyle(saida.pack)) throw new Error("Use a built-in style with --prompts");
  if (!saida.demo && !saida.tools && !saida.tool && env.T3_CAMPUS_TOOLS) saida.tools = toolList(env.T3_CAMPUS_TOOLS);
  if (saida.tool !== undefined && (!findTool(saida.tool) || saida.tool === "demo")) throw new Error("unknown --tool, see --help");
  if (saida.tool && saida.tools && !saida.tools.includes(saida.tool)) throw new Error("--tool must be included in --tools");
  if (saida.demo && (saida.tool || saida.tools)) throw new Error("--demo and tool connections cannot be used together");
  if (env.T3_CAMPUS_LINKED === "1") saida.ambientesVinculados = true;
  if (!saida.demo && env.T3_CAMPUS_TOKEN_RATE === "1") saida.tokenRate = true;
  if (saida.demo && saida.tokenRate) throw new Error("--demo and --token-rate cannot be used together");
  if (saida.semDemo && saida.demo) throw new Error("--no-demo and --demo cannot be used together");
  const telaNormalizada = TELAS[saida.tela];
  if (!telaNormalizada || !NIVEIS.includes(telaNormalizada)) throw new Error("--screen expects summary or content");
  saida.tela = telaNormalizada;
  if (!saida.cotaCache && (env.T3_CAMPUS_USAGE_CACHE === "1" || env.T3_CAMPUS_USAGE_CACHE === "true")) saida.cotaCache = true;
  if (saida.cota === null && (env.T3_CAMPUS_USAGE || env.T3_CAMPUS_COTA)) saida.cota = env.T3_CAMPUS_USAGE || env.T3_CAMPUS_COTA;
  if (saida.cota !== null && saida.cotaCache) throw new Error("--usage and --usage-cache cannot be used together");
  if (saida.demo && saida.cotaCache) throw new Error("--demo and --usage-cache cannot be used together");
  if (saida.cota !== null) saida.cota = origemDaCota(saida.cota);
  if (saida.t3Project && (saida.demo || !selection(saida).t3 || saida.ambientesVinculados || saida.aceitar.length)) {
    throw new Error("--t3-project requires local T3 access without --demo, --linked or --allow-host");
  }
  if (!Number.isInteger(saida.porta) || saida.porta < 0 || saida.porta > 65535) throw new Error("invalid port");
  return saida;
}

/** Cria um pacote mínimo editável a partir de pacotes/esqueleto/. */
export function criarNovoPacote(destino, { cwd = process.cwd() } = {}) {
  const pasta = resolve(cwd, destino);
  if (existsSync(pasta)) {
    const info = statSync(pasta);
    if (!info.isDirectory()) throw new Error(`target exists and is not a folder: ${destino}`);
    if (readdirSync(pasta).length > 0) throw new Error(`target folder is not empty: ${destino}`);
  }
  const modelo = join(PASTA_DOS_PACOTES, "esqueleto", "pack.js");
  if (!existsSync(modelo)) throw new Error("minimal starter pack (pacotes/esqueleto/pack.js) is missing");
  const slug = basename(pasta)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  const nome = /^[a-z0-9][a-z0-9-]{0,63}$/.test(slug) ? slug : "my-pack";
  mkdirSync(pasta, { recursive: true });
  const manifesto = {
    name: nome,
    version: "0.1.0",
    license: "MIT",
    author: "Your Name",
    description: "Custom content pack for Campus.",
    entry: "pack.js",
    format: 1,
  };
  writeFileSync(join(pasta, "pack.json"), `${JSON.stringify(manifesto, null, 2)}\n`, "utf8");
  copyFileSync(modelo, join(pasta, "pack.js"));
  return { pasta, nome, manifesto };
}

function lerToken(env) {
  const arquivo = env.T3_CAMPUS_TOKEN_FILE;
  if (!arquivo) return null;
  const modo = statSync(arquivo).mode & 0o077;
  if (process.platform !== "win32" && modo) throw new Error(`session token file (${arquivo}) is readable by others; run: chmod 600 ${arquivo}`);
  const token = readFileSync(arquivo, "utf8").trim();
  if (!token) throw new Error(`session token file (${arquivo}) is empty`);
  return token;
}

export async function principal(argv = process.argv.slice(2), env = process.env, { desktop = null, quiet = false } = {}) {
  const log = quiet ? () => {} : console.log;
  // Parse before reading host settings. No discovery, credentials, delivery,
  // extra hosts or external scripts are available to a snapshot viewer.
  if (argv[0] === "build-embed") {
    if (desktop) throw new Error("Build embed assets with the Campus CLI");
    const { buildEmbed } = await import("../scripts/build-embed.mjs");
    return buildEmbed(argv.slice(1), log);
  }
  if (argv[0] === "snapshot" || argv[0] === "--snapshot") {
    if (desktop) throw new Error("Use the Campus CLI or Node API for snapshots");
    const { snapshotCommand } = await import("../api/cli.js");
    return snapshotCommand(argv.slice(1), { log });
  }
  const args = argumentos(argv, env);
  if (args.comando === "ajuda") {
    log(AJUDA);
    return;
  }
  if (args.comando === "versao") {
    log(`Campus ${VERSAO}`);
    return;
  }
  if (args.comando === "new-pack") {
    const criado = criarNovoPacote(args.destino);
    log(`Created pack "${criado.nome}" in ${criado.pasta}`);
    log(`Edit ${join(criado.pasta, "pack.js")} and preview it with:`);
    log(`  campus --demo --pack ${args.destino}`);
    return;
  }

  const packFolder = pastaDoPacote(args.pack);
  if (args.prompts) {
    // Read-only previews prefer a local folder with the same name. An
    // editable session must never load that folder's JavaScript.
    const expected = join(PASTA_DOS_PACOTES, args.pack ? builtInStyle(args.pack).id : PACOTE_PADRAO);
    if (packFolder !== expected || realpathSync(packFolder) !== expected) {
      throw new Error("Use a built-in style with --prompts. A local folder shadows this style.");
    }
  }
  const plan = selection(args);
  const project = args.t3Project ? projectReader(args.t3Project, { env, level: args.tela }) : null;
  const token = plan.t3 && !project ? lerToken(env) : null;
  if (plan.t3 && !token && !project && (args.semDemo || args.tool === "t3" || args.tools?.length === 1)) {
    throw new Error(`no T3 session (T3_CAMPUS_TOKEN_FILE is not set).${args.semDemo ? " --no-demo requested." : ""}\nSee the README for private read-only session setup.`);
  }

  // Shipped styles are checked at build time. Avoid a subprocess per
  // module each time a desktop window opens a project.
  const pacote = lerPacote(packFolder, { sintaxe: !quiet || !!args.pack });
  if (!pacote.ok) {
    console.error(`Pack error: ${pacote.erro}`);
    console.error("The server will start with the text list. Fix the pack and reload.");
  } else {
    for (const aviso of pacote.avisos ?? []) console.error(`Pack notice: ${aviso}`);
  }

  let vivo;
  let modo;
  let tela;
  let targetFor;
  if (project) {
    modo = "t3";
    const adaptadores = [project.adapter];
    if (args.cota) adaptadores.push(criarAdaptadorCota(args.cota));
    if (args.cotaCache) adaptadores.push(criarAdaptadorCotaCache());
    vivo = criarMundoVivo({ adaptadores, fonte: {}, livro: criarLivro(), modo, intervaloMs: 15_000 });
    tela = project.tela;
    targetFor = project.targetFor;
  } else if (plan.initial && plan.initial !== "demo" && !token) {
    modo = plan.initial;
  } else if (args.demo || !token) {
    const demo = adaptadoresDemo({ forma: args.demo ?? "real", agora: Date.now(), comOTempo: true, cenasDoCampus: true });
    const { fonte } = demo;
    const adaptadores = args.cota ? [...demo.adaptadores.filter((a) => a.id !== "cota"), criarAdaptadorCota(args.cota)] : demo.adaptadores;
    const livro = quiet ? criarLivro() : abrirLivro(caminhoPadrao(env).replace(/livro\.json$/, "livro-demo.json"));
    modo = "demo";
    vivo = criarMundoVivo({ adaptadores, fonte, livro, modo });
    tela = async (sala, mundo) => telaDemo(sala, { agora: mundo?.agora ?? Date.now() });
  } else {
    const fonte = criarCliente({ token, ambientesVinculados: args.ambientesVinculados, url: env.T3_CAMPUS_URL || URL_PADRAO });
    targetFor = verifiedThreadTarget(fonte);
    if (args.tokenRate) {
      fonte.outputSampler = createOutputSampler();
      log("Output rates enabled for local active runs (read-only)");
    }
    modo = "t3";
    const doT3 = [...ADAPTADORES_T3, ...ADAPTADORES_SENSOR].map((a) =>
      args.ambientesVinculados && a === ambientes ? localEnvironment : a);
    if (args.ambientesVinculados) {
      const ssh = args.cotaCache && env.T3_CAMPUS_USAGE_SSH?.trim();
      doT3.push(discoverLinks(ssh ? withLinkedUsage(ssh) : vinculados));
    }
    const adaptadorCota = args.cota ? criarAdaptadorCota(args.cota) : args.cotaCache ? criarAdaptadorCotaCache() : null;
    vivo = criarMundoVivo({ adaptadores: adaptadorCota ? [...doT3, adaptadorCota] : doT3, fonte, livro: abrirLivro(caminhoPadrao(env)), modo });
    tela = args.ambientesVinculados
      ? (sala, mundo) => telaDoAmbiente(fonte, sala, mundo, args.tela)
      : (sala) => lerTela(fonte, sala.id, { nivel: args.tela, pedidoDe: sala.pedido?.de ?? null });
  }

  const primary = vivo ? { id: modo, vivo, tela, targetFor, restrict: project?.restrict } : null;
  const tools = createTools({ primary, ...plan, prompts: args.prompts, env });
  let prompts;
  if (args.prompts) {
    const allowed = args.prompts.filter((id) => plan.allowed.includes(id) && (id !== "t3" || modo === "t3"));
    if (!allowed.length) throw new Error("No enabled tool matches --prompts");
    const file = !project && allowed.includes("t3") && env.CAMPUS_T3_SEND_TOKEN_FILE;
    const operation = file && lerToken({ T3_CAMPUS_TOKEN_FILE: file });
    if (operation && operation === token) throw new Error("Choose a separate T3 send session");
    const url = env.T3_CAMPUS_URL || URL_PADRAO;
    const t3Send = operation && createThreadSender({ token: operation, url, ambientesVinculados: args.ambientesVinculados });
    if (allowed.includes("t3") && !operation && !project && !env.CAMPUS_PROMPT_BRIDGE) {
      if (allowed.length === 1) throw new Error("Full T3 prompt review needs CAMPUS_T3_SEND_TOKEN_FILE or CAMPUS_PROMPT_BRIDGE.");
      allowed.splice(allowed.indexOf("t3"), 1);
      log("T3 stays read-only without a separate send session or bridge.");
    }
    const delivery = createDelivery({ allowed, t3Send, t3CLI: !!project, env,
      root: args.promptRoot ?? args.t3Project ?? env.CAMPUS_PROMPT_ROOT });
    prompts = createPrompts({ delivery, reviewTools: allowed });
    log("Local prompt review enabled for " + allowed.map((id) => findTool(id).name).join(", "));
  }
  // Keep the picker open if this project cannot be read. Avoid switching
  // the browser to an empty window or leaking an unused local server.
  if (desktop && args.tool) {
    try {
      const selected = tools.source(args.tool);
      const world = await selected.vivo.atual();
      if (selected.vivo.emFalha || !world.fontes?.some((f) => f.id === "threads" && f.estado === "ok")) {
        throw new Error("Unreadable project");
      }
      if (!world.totais.threads && !world.totais.arquivo) {
        throw Object.assign(new Error("No saved sessions"), { code: "CAMPUS_EMPTY" });
      }
    } catch (error) {
      prompts?.close();
      tools.close();
      if (error?.code === "CAMPUS_EMPTY") throw error;
      throw new Error("Check the selected project and its installed tool.");
    }
  }
  const { abrir, fechar, servidor } = criarServidor({ tools, prompts, desktop, porta: args.porta, aceitar: args.aceitar, provas: false, pacote });
  const porta = await abrir();
  const opening = tools.defaultId;
  const address = args.tool || project ? `?tool=${opening}` : "";
  log(`Campus at http://127.0.0.1:${porta}/${address} · ${opening === "demo" ? "demo mode (made-up data)" : "reading local " + findTool(opening).name + (prompts?.reviewTools.includes(opening) ? " (prompt review)" : " (read-only)")}`);
  if (plan.allowed.some((id) => id !== "t3")) log(`Choose a tool at http://127.0.0.1:${porta}/?view=tools`);
  if (pacote.ok) {
    const style = builtInStyle(pacote.manifesto.name);
    const label = style && pacote.raiz === join(PASTA_DOS_PACOTES, style.id) ? style.label : pacote.manifesto.name;
    log(`Pack: ${label} ${pacote.manifesto.version}`);
  }
  if (modo === "t3") log(`Thread screen: ${args.tela === "resumo" ? "summary (no chat text)" : "content (with chat text)"}`);
  if (modo === "t3" && args.ambientesVinculados) log(prompts?.reviewTools.includes("t3")
    ? "Linked environments enabled (review before sending)" : "Linked environments enabled (read-only)");
  if (args.cota) log(`Usage: ${origemParaLog(args.cota)}`);
  else if (args.cotaCache && modo === "t3") {
    log("Usage: local T3 cache (~/.t3/caches, opt-in)");
    if (args.ambientesVinculados && env.T3_CAMPUS_USAGE_SSH?.trim()) log("Usage: selected linked caches over SSH (read-only)");
  }
  if (args.aceitar.length) log(`Allowed extra hosts: ${args.aceitar.join(", ")}`);
  if (modo === "demo" && !args.demo) log(MENSAGEM_SEM_SESSAO);
  const stop = () => fechar().then(() => process.exit(0));
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, stop);
  servidor.once("close", () => {
    for (const signal of ["SIGINT", "SIGTERM"]) process.off(signal, stop);
  });
  return { port: porta, close: fechar, server: servidor };
}

let direto = false;
try {
  direto = Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
} catch {
  direto = false;
}
if (direto) {
  principal().catch((erro) => {
    console.error(`Campus could not start: ${erro.message}`);
    process.exit(1);
  });
}
