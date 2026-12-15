// O servidor da página. Fica só em 127.0.0.1: ele entrega títulos de conversas e nomes de projetos,
// então abrir para a rede é decisão de quem usa, não padrão. Por padrão só responde GET, confere o cabeçalho
// Host (uma página de fora que aponte um nome para 127.0.0.1 é recusada) e não envia CORS.

import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { pipeline } from "node:stream";
import { createGzip } from "node:zlib";
import { basename, dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { directRequest } from "./prompts.js";
import { licenseNotices } from "./credits.js";
import { builtInStyle } from "../pagina/pacote.js";
import { PASTA_DOS_PACOTES, PACOTE_PADRAO, dentro, estadoDoPacote, lerPacote } from "./pacote.js";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml" };
// O que a página pode pedir: a própria pasta, o núcleo que ela divide com o servidor, a base do formato de
// pacote (/base/), o pacote de conteúdo escolhido (/pacote/) e o three.js instalado. Só arquivos .js, .css,
// .html, .json e .svg saem; da base só .js, do pacote só .js, .json, .css e .svg. Nada sai de fora da pasta
// montada, nem por "..", nem por link simbólico (o arquivo é conferido pelo caminho real).
/** Arquivos de `pagina/` que só servem às provas. */
const DE_PROVA = /^(prova-[^/]*|tela-prova\.[^/]*)$/;
// O three.js de onde o Node o acha: no repositório, node_modules/three; instalado do pacote do npm, ao lado.
const THREE = join(dirname(fileURLToPath(import.meta.resolve("three"))), "..");
/** Que extensões cada montagem deixa sair (sem a lista, as de TIPOS). */
const SO = { "/base/": [".js"], "/pacote/": [".js", ".json", ".css", ".svg"] };
/** O pacote padrão, lido uma vez só (os testes sobem muitos servidores). */
let padrao = null;
// Only the import map and startup module have permission to run inline.
const html = readFileSync(join(RAIZ, "pagina", "index.html"), "utf8").replaceAll("\r\n", "\n");
const inlineHashes = [...html.matchAll(/<script (?:type="importmap"|type="module" id="startup")>([\s\S]*?)<\/script>/g)]
  .map(([, code]) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`).join(" ");
const SEGURANCA = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "content-security-policy": `default-src 'self'; script-src 'self' ${inlineHashes}; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'self'`,
};

/**
 * `aceitar` são nomes a mais que o servidor aceita no cabeçalho Host (por exemplo o nome que um túnel
 * da sua rede privada dá a esta máquina). O servidor continua escutando só em 127.0.0.1: quem leva o
 * pedido até ele é o túnel. Sem essa lista, só 127.0.0.1 e localhost entram.
 */
/** O que o painel precisa saber da sala e o mundo já mostra: nome, estado, modelo, esforço, subagentes ativos. */
function cabecalhoDaSala(sala, mundo) {
  const nomeDoModelo = (id, provedor) => mundo.provedores.find((p) => p.id === provedor)?.modelos.find((m) => m.id === id)?.nome
    ?? mundo.provedores.flatMap((p) => p.modelos).find((m) => m.id === id)?.nome ?? id ?? null;
  return {
    id: sala.id,
    nome: sala.nome,
    estado: sala.estado,
    modelo: sala.modelo ?? null,
    modeloNome: nomeDoModelo(sala.modelo, sala.provedor),
    provedorNome: (mundo?.provedores ?? []).find((p) => p.id === sala.provedor)?.nome ?? sala.provedor ?? null,
    provedor: sala.provedor ?? null,
    esforco: sala.esforco ?? null,
    pedido: sala.pedido ? { tipo: sala.pedido.tipo, de: sala.pedido.de ?? null } : null,
    tela: sala.tela ? { tipo: sala.tela.tipo } : null,
    subagentes: { total: sala.subagentes?.total ?? 0, ativos: (sala.estagiarios ?? []).map((e) => ({ id: e.id, nome: e.nome, estado: e.estado, modelo: e.modelo ?? null, modeloNome: nomeDoModelo(e.modelo, e.provedor) })) },
  };
}

/**
 * `tela` é `async (sala, mundo) => objeto`: lê a tela do computador de uma sala (a atividade de uma thread)
 * sob demanda. Sem ela, /tela/<id> responde 404. A resposta é guardada por `guardaTelaMs`: duas chamadas
 * seguidas (ou ao mesmo tempo) fazem uma leitura só.
 */
/**
 * `pacote`: o pacote de conteúdo, como `lerPacote` (servidor/pacote.js) devolve; sem ele, o padrão. Pacote
 * com erro não derruba o servidor: /pacote.json diz o erro, a página o mostra, e a lista continua.
 */
export function criarServidor({ vivo: primaryWorld, porta = 4317, aceitar = [], tela: primaryScreen = null, tools = null, prompts = null, desktop = null, guardaTelaMs = 3000, sinalMs = 25000, relogio = () => Date.now(), provas = true, pacote = null }) {
  pacote ??= padrao ??= lerPacote(join(PASTA_DOS_PACOTES, PACOTE_PADRAO), { sintaxe: false });
  const nomes = ["escritorio-facetado", "estacao-orbital"];
  const embutidos = new Map();
  if (pacote.ok && nomes.some((nome) => pacote.raiz === join(PASTA_DOS_PACOTES, nome))) {
    for (const nome of nomes) {
      const p = nome === pacote.manifesto.name ? pacote : lerPacote(join(PASTA_DOS_PACOTES, nome), { sintaxe: false });
      if (p.ok) embutidos.set(nome, p);
    }
  }
  const pacoteDoPedido = (pedido) => embutidos.get(builtInStyle(pedido)?.id) ?? pacote;
  const montagens = [
    ["/nucleo/", join(RAIZ, "nucleo")],
    ["/base/", join(PASTA_DOS_PACOTES, "base")],
    ...(pacote.ok ? [["/pacote/", pacote.raiz]] : []),
    ...(embutidos.size ? [["/pacotes/base/", join(PASTA_DOS_PACOTES, "base")]] : []),
    ...[...embutidos].map(([nome, p]) => [`/pacotes/${nome}/`, p.raiz]),
    ["/three/", THREE],
    ["/", join(RAIZ, "pagina")],
  ].map(([prefixo, pasta]) => [prefixo, realpathSync(pasta)]);
  const alternativas = [...embutidos.keys()].map((name) => ({ name }));
  const primary = { vivo: primaryWorld, tela: primaryScreen };
  const screens = new WeakMap();
  const lerTela = async (sala, mundo, source) => {
    if (!screens.has(source)) screens.set(source, new Map());
    const telas = screens.get(source);
    const { tela } = source;
    const antes = telas.get(sala.id);
    if (antes && relogio() - antes.quando < guardaTelaMs) return antes.promessa;
    // Guarda a promessa, não o resultado: quem chega durante a leitura recebe a mesma.
    const promessa = Promise.resolve().then(() => tela(sala, mundo)).then((corpo) => JSON.stringify({ ...corpo, sala: cabecalhoDaSala(sala, mundo) }));
    telas.set(sala.id, { quando: relogio(), promessa });
    promessa.catch(() => telas.get(sala.id)?.promessa === promessa && telas.delete(sala.id));
    // Sem crescer para sempre: some quem passou da guarda.
    for (const [id, g] of telas) if (relogio() - g.quando >= guardaTelaMs && id !== sala.id) telas.delete(id);
    return promessa;
  };
  const aMais = aceitar.map((h) => String(h).trim().toLowerCase()).filter(Boolean);
  const hospedeiros = () => new Set([`127.0.0.1:${servidor.address().port}`, `localhost:${servidor.address().port}`, ...aMais]);
  const servidor = createServer(async (req, res) => {
    const responder = (status, corpo, tipo = "text/plain; charset=utf-8") => res.writeHead(status, { "content-type": tipo, "cache-control": "no-store", ...SEGURANCA }).end(corpo);
    if (!hospedeiros().has((req.headers.host ?? "").toLowerCase())) return responder(421, "address not accepted");
    if (desktop && req.method === "POST" && req.url === "/desktop/project") {
      const result = await desktop.connect(req, servidor.address().port);
      return responder(result.status, JSON.stringify(result), TIPOS[".json"]);
    }
    if (prompts && req.method === "POST" && req.url === "/prompt") {
      try {
        const { status, body } = await prompts.accept(req, servidor.address().port,
          (source, id) => screens.get(source)?.delete(id));
        return responder(status, JSON.stringify(body), TIPOS[".json"]);
      } catch { return responder(503, "delivery unavailable"); }
    }
    if (req.method !== "GET" && req.method !== "HEAD") return responder(405, "read only");
    if (desktop && req.method === "GET" && req.url === "/desktop/presence" && directRequest(req, servidor.address().port)) {
      return desktop.view(res);
    }
    let caminho, url;
    try {
      url = new URL(req.url, "http://x");
      caminho = decodeURIComponent(url.pathname);
    } catch {
      return responder(400, "malformed address");
    }

    if (caminho === "/licenses.txt") {
      try {
        return responder(200, licenseNotices());
      } catch {
        return responder(503, "Credits are unavailable in this installation.");
      }
    }

    if (caminho === "/pacote.json") {
      const pedido = new URL(req.url, "http://x").searchParams.get("pack");
      const escolhido = pacoteDoPedido(pedido);
      const estado = estadoDoPacote(escolhido);
      if (estado.ok && embutidos.has(estado.manifesto.name)) {
        estado.base = `/pacotes/${estado.manifesto.name}/`;
        estado.alternativas = alternativas;
      }
      return responder(200, JSON.stringify(estado), TIPOS[".json"]);
    }

    const dataPath = ["/archive", "/mundo", "/eventos"].includes(caminho) || caminho.startsWith("/tela/");
    if (dataPath || caminho === "/tools.json") {
      const site = req.headers["sec-fetch-site"];
      if (site && !["none", "same-origin"].includes(site)) return responder(403, "same origin only");
    }
    if (caminho === "/tools.json") {
      const id = primaryWorld?.mundo?.modo ?? "demo";
      const catalog = tools?.list() ?? { defaultId: id, demoOnly: id === "demo", tools: [{ id, state: "ready" }] };
      if (desktop && directRequest(req, servidor.address().port)) catalog.desktop = desktop.catalog();
      return responder(200, JSON.stringify(catalog), TIPOS[".json"]);
    }
    let source = primary;
    if (dataPath) {
      const ids = url.searchParams.getAll("tool");
      if (ids.length > 1) return responder(400, "choose one tool");
      if (tools) source = tools.source(ids[0]);
      else if (ids.length && ids[0] !== (primaryWorld?.mundo?.modo ?? "demo")) source = null;
      if (!source) return responder(404, "tool not enabled");
    }
    const { vivo, tela } = source;
    if (caminho === "/archive") {
      // The same immutable snapshot that supplied the counters. Never load chat
      // content or make a separate tour of the linked environments for a search.
      try {
        if (!vivo.mundo || source.refreshArchive) await vivo.atual();
        return responder(200, JSON.stringify(vivo.archive ?? []), TIPOS[".json"]);
      } catch {
        return responder(503, "archive unavailable");
      }
    }
    if (caminho === "/mundo") {
      try {
        // O painel já recebe as diferenças pelo fluxo. Ao abri-lo, basta
        // conferir a fonte local sem consultar novamente os vínculos.
        if (req.method === "HEAD" && vivo.mundo) {
          await vivo.conferirCota?.();
          return responder(200, "", TIPOS[".json"]);
        }
        return responder(200, JSON.stringify(await vivo.atual()), TIPOS[".json"]);
      } catch (erro) {
        return responder(503, JSON.stringify({ erro: String(erro.message).slice(0, 200) }), TIPOS[".json"]);
      }
    }

    if (caminho.startsWith("/tela/")) {
      const id = caminho.slice("/tela/".length);
      const json = (status, corpo) => (req.method === "HEAD" ? res.writeHead(status, { "content-type": TIPOS[".json"], "cache-control": "no-store", ...SEGURANCA }).end() : responder(status, corpo, TIPOS[".json"]));
      // O id real de uma thread pode ter ":" e "%" (e, em tese, "/"): vale o que casar com uma sala do mundo.
      if (!tela || !id) return json(404, JSON.stringify({ erro: "not a thread on the floor" }));
      let mundo;
      try {
        mundo = await vivo.atual();
      } catch (erro) {
        return json(503, JSON.stringify({ erro: String(erro.message).slice(0, 200) }));
      }
      // Só abre a tela de quem é sala do andar no mundo atual: a rota não lê thread por id solto, e a sala do
      // arquivo (marco 4) fica no mundo sem estar no andar.
      const sala = (mundo?.salas ?? []).find((s) => s.id === id && !s.arquivada);
      if (!sala) return json(404, JSON.stringify({ erro: "not a thread on the floor" }));
      try {
        const body = await lerTela(sala, mundo, source);
        // Never cache a capability with the shared conversation snapshot.
        if (prompts && req.method === "GET" && directRequest(req, servidor.address().port)) {
          return json(200, JSON.stringify({ ...JSON.parse(body), prompt: prompts.offer(source, sala, mundo) }));
        }
        return json(200, body);
      } catch (erro) {
        return json(503, JSON.stringify({ erro: String(erro?.message ?? erro).slice(0, 200) }));
      }
    }

    if (caminho === "/eventos") {
      res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", connection: "keep-alive", ...SEGURANCA });
      const enviar = (nome, dados) => res.write(`event: ${nome}\ndata: ${JSON.stringify(dados)}\n\n`);
      let fechado = false;
      let sair = () => {};
      // Uma conexão aberta pode ficar silenciosa mesmo depois de perder a rede.
      // O sinal só verifica o transporte. Não lê a fonte nem envia dados do mundo.
      const sinal = setInterval(() => {
        if (!res.writableNeedDrain) enviar("sinal", null);
      }, sinalMs);
      sinal.unref();
      res.on("close", () => {
        fechado = true;
        clearInterval(sinal);
        sair();
      });
      const falhou = () => enviar("falha", { erro: "no fresh data" });
      try {
        // Quem chega recebe o mundo inteiro uma vez; só depois entra na roda das mudanças.
        const mundo = await vivo.atual((local) => {
          if (!fechado) enviar("local", { mundo: local, mudancas: [{ tipo: "tudo" }] });
        });
        if (fechado) return;
        enviar("mundo", { mundo, mudancas: [{ tipo: "tudo" }] });
        if (vivo.emFalha) falhou();
      } catch {
        if (!fechado) falhou();
      }
      // A push host may replace the entire workspace faster than one tab
      // can read it. Bound that tab's queue and resync from the committed
      // world on drain. Other readers keep their normal incremental events.
      let waiting = false;
      function deliver(notice) {
        if (fechado || waiting) return;
        if (source.replaceable && res.writableNeedDrain) {
          waiting = true;
          res.once("drain", () => {
            waiting = false;
            if (fechado) return;
            enviar("mundo", { mundo: vivo.mundo, mudancas: [{ tipo: "tudo" }] });
            if (vivo.emFalha) falhou();
          });
        } else if (notice) enviar("mundo", notice);
        else falhou();
      }
      if (!fechado) sair = vivo.ouvir(deliver, () => deliver(null));
      return;
    }

    for (const [prefixo, pasta] of montagens) {
      if (!caminho.startsWith(prefixo)) continue;
      const relativo = caminho.slice(prefixo.length) || "index.html";
      // Caminho absoluto, "..", barra invertida ou byte nulo depois do prefixo: não é arquivo desta pasta.
      if (relativo.includes("\0") || relativo.includes("\\") || relativo.startsWith("/") || relativo.split("/").includes("..")) break;
      const pedido = normalize(join(pasta, relativo));
      if (!pedido.startsWith(pasta + sep) || !existsSync(pedido)) continue;
      // O caminho real: um link simbólico que aponta para fora da pasta não sai.
      const arquivo = realpathSync(pedido);
      if (!dentro(pasta, arquivo)) break;
      const info = statSync(arquivo);
      if (!info.isFile()) break;
      const tipo = TIPOS[extname(arquivo)];
      const extensoes = prefixo === "/pacotes/base/" ? SO["/base/"] : prefixo.startsWith("/pacotes/") ? SO["/pacote/"] : SO[prefixo];
      if (!tipo || (extensoes && !extensoes.includes(extname(arquivo)))) break;
      // As páginas e os módulos de prova (pagina/prova-*.js, pagina/tela-prova.*) só saem quando quem sobe o
      // servidor pede (as provas pedem; o Campus de verdade não).
      // Confere o nome do arquivo já resolvido: o caminho pedido pode chegar ao mesmo arquivo por outra grafia.
      if (!provas && prefixo === "/" && DE_PROVA.test(basename(arquivo))) break;
      // Revalidate static files after upgrades without downloading Three.js
      // again. Private snapshots and event streams always bypass this path.
      const etag = `W/"${info.ino}-${info.size}-${info.mtimeMs}"`;
      const headers = { "content-type": tipo, "cache-control": "no-cache", vary: "Accept-Encoding", etag, ...SEGURANCA };
      const known = req.headers["if-none-match"]?.split(",").some((tag) => tag.trim() === etag || tag.trim() === "*");
      if (known) return res.writeHead(304, headers).end();
      const gzip = info.size >= 2048 && req.headers["accept-encoding"]?.split(",").some((s) => {
        const offer = /^gzip(?:\s*;\s*q=([\d.]+))?$/i.exec(s.trim());
        return offer && Number(offer[1] ?? 1) > 0;
      });
      if (gzip) headers["content-encoding"] = "gzip";
      else headers["content-length"] = info.size;
      res.writeHead(200, headers);
      if (req.method === "HEAD") return res.end();
      // A tab may close before its imports finish. Release the file and
      // compressor together instead of leaving an unconsumed read stream.
      const streams = [createReadStream(arquivo)];
      if (gzip) streams.push(createGzip({ level: 3 }));
      return pipeline(...streams, res, () => {});
    }
    return responder(404, "not found");
  });
  return {
    servidor,
    abrir: () => new Promise((ok, falha) => servidor.once("error", falha).listen(porta, "127.0.0.1", () => ok(servidor.address().port))),
    fechar: () => new Promise((ok) => {
      desktop?.dispose();
      prompts?.close();
      servidor.closeAllConnections?.();
      tools?.close();
      servidor.close(ok);
    }),
  };
}
