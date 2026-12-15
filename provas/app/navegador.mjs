// Ajudante das provas do app: sobe o Campus em modo demonstração numa porta alta livre e abre a página
// num Chromium sem janela (GL de software, nunca a placa de vídeo), falando com ele pelo protocolo de
// depuração. Sem tempo virtual: o relógio da página é o de verdade, como no uso.
//   const nav = await abrirNavegador({ forma: "real", caminho: "/?movimento=vivo" });
//   await nav.avaliar("1 + 1"); await nav.fechar();

import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { adaptadoresDemo } from "../../adaptadores/demo/gerador.js";
import { telaDemo } from "../../adaptadores/demo/tela.js";
import { criarLivro } from "../../nucleo/registro.js";
import { criarServidor } from "../../servidor/http.js";
import { criarMundoVivo } from "../../servidor/mundo-vivo.js";
import { lerPacote, pastaDoPacote } from "../../servidor/pacote.js";

export const NAVEGADOR = process.env.CHROMIUM ?? "/usr/bin/chromium";
export const BANDEIRAS_SEM_PLACA = ["--headless=new", "--no-first-run", "--disable-extensions", "--disable-gpu", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--hide-scrollbars", "--force-device-scale-factor=1"];
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Only classify startup failures. Raw Chrome logs can contain profile paths
// and URLs, so never include them in the public job log.
function browserFailure(log) {
  if (/no usable sandbox|failed to move to new namespace|running as root without/i.test(log)) return ", sandbox unavailable";
  if (/cannot open shared object file/i.test(log)) return ", missing library";
  if (/processsingleton|profile appears to be in use/i.test(log)) return ", profile unavailable";
  if (/no space left on device/i.test(log)) return ", disk full";
  if (/resource temporarily unavailable|cannot allocate memory/i.test(log)) return ", insufficient resources";
  if (/remote debugging is disallowed|devtools.*disabled by policy/i.test(log)) return ", remote debugging disabled";
  return "";
}

export async function waitForDevTools(child, profile, timeout = 30_000) {
  const path = join(profile, "DevToolsActivePort");
  const deadline = performance.now() + timeout;
  let error, log = "";
  const failed = (cause) => { error = cause; };
  const capture = (chunk) => { log = (log + chunk).slice(-8192); };
  child.once("error", failed);
  child.stderr.on("data", capture);
  try {
    for (;;) {
      if (error) throw new Error(`Chrome could not start (${error.code ?? "unknown error"})`);
      const reason = child.signalCode || (child.exitCode === null ? "" : `exit ${child.exitCode}`);
      if (reason) throw new Error(`Chrome exited before DevTools was ready (${reason}${browserFailure(log)})`);
      try {
        const [port, socket = ""] = readFileSync(path, "utf8").split(/\r?\n/);
        if (/^[1-9]\d{0,4}$/.test(port) && Number(port) <= 65535 &&
            /^\/devtools\/browser\/[a-f\d-]{36}$/i.test(socket)) return [port, socket];
      } catch (err) {
        if (err.code !== "ENOENT") throw err;
      }
      if (performance.now() >= deadline) {
        throw new Error(`Chrome did not expose a DevTools endpoint in ${timeout} ms${browserFailure(log)}`);
      }
      await espera(100);
    }
  } finally {
    child.off("error", failed);
    child.stderr.off("data", capture);
    child.stderr.resume();
  }
}

// The port file can appear before the target list or the page is ready.
export async function connectToBrowser(port, browserPath, url, timeout = 15_000) {
  const deadline = performance.now() + timeout;
  const origin = `127.0.0.1:${port}`;
  let endpoint = `ws://${origin}${browserPath}`;
  if (url) {
    endpoint = null;
    const prefix = url.split("?")[0];
    while (!endpoint && performance.now() < deadline) {
      const remaining = Math.max(1, Math.ceil(deadline - performance.now()));
      try {
        const response = await fetch(`http://${origin}/json`, {
          redirect: "error", signal: AbortSignal.timeout(Math.min(remaining, 2000)),
        });
        const targets = await response.json();
        if (response.ok && Array.isArray(targets)) {
          endpoint = targets.find(t => t?.type === "page" && t.url?.startsWith(prefix)
            && t.webSocketDebuggerUrl?.startsWith(`ws://${origin}/devtools/page/`))?.webSocketDebuggerUrl;
        }
      } catch {
        // A partial response is expected during a cold browser start.
      }
      if (!endpoint) await espera(Math.min(100, Math.max(0, deadline - performance.now())));
    }
    if (!endpoint) throw new Error("Chrome started without opening the requested test page");
  }
  const ws = new WebSocket(endpoint);
  return new Promise((resolve, reject) => {
    const fail = () => {
      clearTimeout(timer);
      reject(new Error("Chrome did not open the test connection"));
    };
    const timer = setTimeout(() => {
      fail();
      ws.close();
    }, Math.max(1, deadline - performance.now()));
    ws.onerror = ws.onclose = fail;
    ws.onopen = () => {
      clearTimeout(timer);
      ws.onopen = ws.onerror = ws.onclose = null;
      resolve(ws);
    };
  });
}

/**
 * @param forma pequena | real | cheia
 * @param agora relógio do mundo de demonstração (ms)
 * @param demo opções a mais para o gerador (ex.: { comOTempo: true })
 * @param servidor false: não sobe servidor (a página vem de `url`)
 * @param escondida true: a página nasce numa aba de fundo (escondida de verdade, `visibilityState`
 *   "hidden" desde o primeiro script) e só fica visível com `nav.trazerParaFrente()`.
 */
export async function abrirNavegador({ forma = "real", agora = Date.UTC(2026, 0, 15, 15), demo = {}, caminho = "/", largura = 1680, altura = 900, url = null, bandeiras = [], escondida = false, pack = null, pacote = null } = {}) {
  let fechar = async () => {};
  let porta = null;
  if (!url) {
    const { fonte, adaptadores } = adaptadoresDemo({ forma, agora, ...demo });
    const vivo = criarMundoVivo({ adaptadores, fonte, livro: criarLivro(), modo: "demo" });
    const pacoteResolvido = pacote ?? (pack ? lerPacote(pastaDoPacote(pack)) : null);
    // A tela do computador da sala (/tela/<id>) vem inventada, como no `campus.mjs --demo`.
    const servidor = criarServidor({ vivo, porta: 0, tela: async (sala, mundo) => telaDemo(sala, { agora: mundo?.agora ?? agora }), pacote: pacoteResolvido });
    porta = await servidor.abrir();
    fechar = servidor.fechar;
    // Marco 4: o modo leve liga sozinho em tela estreita ou com pouco núcleo; as provas pedem o que medem
    // (`?leve=1`), e o resto desenha como sempre (`?leve=0`).
    const comLeve = /[?&]leve=/.test(caminho) ? caminho : `${caminho}${caminho.includes("?") ? "&" : "?"}leve=0`;
    url = `http://127.0.0.1:${porta}${comLeve}`;
  }
  const perfil = mkdtempSync(join(tmpdir(), "campus-nav-"));
  const filho = spawn(NAVEGADOR, [...BANDEIRAS_SEM_PLACA, `--window-size=${largura},${altura}`, `--user-data-dir=${perfil}`, "--remote-debugging-port=0", ...bandeiras, escondida ? "about:blank" : url], { stdio: ["ignore", "ignore", "pipe"], detached: true });
  // Chromium owns a separate process group. An interrupted capture must
  // also close that group and remove only this fixture's temporary profile.
  let closing;
  const encerrar = () => closing ??= (async () => {
    try {
      if (filho.pid && filho.exitCode === null && filho.signalCode === null) {
        const exited = new Promise((done) => filho.once("exit", done));
        try { process.kill(-filho.pid, "SIGKILL"); }
        catch { filho.kill("SIGKILL"); }
        await exited;
      }
      await fechar();
    } finally {
      process.off("SIGINT", interrupt);
      process.off("SIGTERM", terminate);
      rmSync(perfil, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  })();
  const interrupt = () => encerrar().finally(() => process.exit(130));
  const terminate = () => encerrar().finally(() => process.exit(143));
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", terminate);
  try {
    const [portaCdp, caminhoCdp] = await waitForDevTools(filho, perfil);
    const ws = await connectToBrowser(portaCdp, caminhoCdp, escondida ? null : url);
    let n = 0;
    const pendentes = new Map();
    // O processo pode fechar ou perder o contexto durante uma captura. Não
    // deixar uma prova sem resposta segurar a fila de todos os navegadores.
    function terminar(id, resposta, erro) {
      const pedido = pendentes.get(id);
      if (!pedido) return;
      clearTimeout(pedido.prazo);
      pendentes.delete(id);
      if (erro) pedido.falha(erro);
      else pedido.ok(resposta);
    }
    ws.addEventListener("message", (e) => {
      const m = JSON.parse(e.data);
      if (m.id) terminar(m.id, m);
    });
    ws.addEventListener("close", () => {
      for (const id of pendentes.keys()) terminar(id, null, new Error("navegador desconectado durante a prova"));
    });
    let sessao;
    const enviar = (method, params = {}, timeout = 120_000) =>
      new Promise((ok, falha) => {
        if (ws.readyState !== WebSocket.OPEN) return falha(new Error("navegador sem conexão"));
        const id = ++n;
        const prazo = setTimeout(() => terminar(id, null, new Error(`Chrome did not respond to ${method} within ${timeout} ms`)), timeout);
        pendentes.set(id, { ok, falha, prazo });
        ws.send(JSON.stringify({ id, method, params, ...(sessao ? { sessionId: sessao } : {}) }));
      });
    // Sem janela, o Chromium dá a página por escondida depois de uns 10 s (e a cena, com razão, para de
    // desenhar). Com o foco emulado ela continua visível, como numa janela à frente.
    const trazerParaFrente = async () => {
      await enviar("Emulation.setFocusEmulationEnabled", { enabled: true });
      await enviar("Page.bringToFront");
    };
    if (escondida) {
      const criado = await enviar("Target.createTarget", { url, background: true });
      sessao = (await enviar("Target.attachToTarget", { targetId: criado.result.targetId, flatten: true })).result.sessionId;
    } else await trazerParaFrente();
    /** Avalia uma expressão na página (promessas são esperadas) e devolve o valor. */
    const avaliar = async (expressao, timeout) => {
      const r = await enviar("Runtime.evaluate", { expression: expressao, returnByValue: true, awaitPromise: true }, timeout);
      if (r.result?.exceptionDetails) throw new Error(`na página: ${r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text}`);
      return r.result?.result?.value;
    };
    /** Espera uma expressão ficar verdadeira. */
    const esperarPor = async (expressao, ms = 20000) => {
      const deadline = performance.now() + ms;
      while (performance.now() < deadline) {
        const remaining = Math.max(1, Math.ceil(deadline - performance.now()));
        if (await avaliar(expressao, remaining).catch(() => false)) return true;
        await espera(Math.min(100, Math.max(0, deadline - performance.now())));
      }
      throw new Error(`a página não chegou a: ${expressao}`);
    };
    /** Fotografa a página (jpeg ou png) e devolve os bytes. */
    const fotografar = async ({ formato = "png", qualidade = 90 } = {}) => {
      const r = await enviar("Page.captureScreenshot", { format: formato, ...(formato === "jpeg" ? { quality: qualidade } : {}) });
      return Buffer.from(r.result.data, "base64");
    };
    return {
      porta,
      url,
      pid: filho.pid,
      enviar,
      trazerParaFrente,
      avaliar,
      esperarPor,
      fotografar,
      async fechar() {
        ws.close();
        await encerrar();
      },
    };
  } catch (erro) {
    await encerrar();
    throw erro;
  }
}
