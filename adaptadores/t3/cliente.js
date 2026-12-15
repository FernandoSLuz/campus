// Cliente da porta que o T3 oferece a agentes de fora: MCP sobre HTTP em /mcp, com uma sessão só de
// leitura. Roda no processo Node local; o navegador não fala com /mcp (pedido com Origin é recusado).
//
// Duas travas ficam aqui, do lado de quem chama:
//  - só passam as ferramentas de leitura da lista abaixo. O T3 já recusa escrita a uma sessão de
//    leitura; a lista garante que este app nem tenta, com sessão nenhuma;
//  - as ferramentas de leitura aceitam `environmentId` quando o T3 suporta escopo por ambiente;
//  - o token entra por parâmetro, vive na memória e nunca vai para log, erro ou resposta.

import metadata from "../../package.json" with { type: "json" };

const clientInfo = { name: "campus", version: metadata.version };
export const URL_PADRAO = "http://127.0.0.1:3773/mcp";
const PROTOCOLO = "2025-06-18";

/** Ferramentas que o Campus chama. Para as que agem de mais de um jeito, as ações permitidas. */
export const LEITURA = {
  t3_environment_read: null,
  t3_environment_links: null,
  t3_project_list: null,
  t3_thread_list: null,
  t3_thread_read: null,
  orchestrator_capabilities: null,
  t3_pending_request: ["list", "read"],
  // A doca e a sala de máquinas (marco 3): PRs de uma thread e tarefas agendadas de um projeto.
  list_thread_pull_requests: null,
  list_scheduled_tasks: null,
};

/**
 * Eventos que o Campus lê do T3 (só `events/poll`, nunca assinatura nem webhook): o vigia de PR que acorda
 * a thread e o pedido de visitante numa thread compartilhada, com a resolução dele.
 */
export const EVENTOS = ["pr.watch_wake", "thread.guest_request", "thread.guest_request_resolved"];
const PROTOCOLO_DE_EVENTOS = "2026-07-28";

export class ErroDeSessao extends Error {}

/**
 * Ferramentas que o T3 escopa por ambiente. O identificador é sempre passado explicitamente, nunca inferido de
 * texto ou URL, mantendo projetos, conversas, telas, pedidos e tarefas isolados por máquina.
 */
export const LE_OUTRA_MAQUINA = [
  "t3_environment_read", "t3_project_list", "t3_thread_list", "t3_thread_read",
  "t3_pending_request", "list_thread_pull_requests", "list_scheduled_tasks",
  "orchestrator_capabilities",
];

export function permitido(nome, args = {}, ambientesVinculados = false) {
  if (!Object.hasOwn(LEITURA, nome)) return false;
  if (args && Object.hasOwn(args, "environmentId")) {
    if (!ambientesVinculados && nome !== "t3_environment_read") return false;
    if (!LE_OUTRA_MAQUINA.includes(nome) || typeof args.environmentId !== "string" || !args.environmentId.trim()) return false;
  }
  const acoes = LEITURA[nome];
  return acoes === null || acoes.includes(args.action);
}

export const eventoPermitido = (nome) => EVENTOS.includes(nome);

export function criarCliente(options) {
  return transport(options, false);
}

// This capability is created only with a separate, explicitly supplied
// operating session. It cannot access the reader or repeat a failed send.
export function createThreadSender(options) {
  return transport(options, true);
}

function transport({ token, url = URL_PADRAO, fetch = globalThis.fetch, prazoMs = 30_000, ambientesVinculados = false } = {}, writeOnly) {
  if (!token) throw new ErroDeSessao("no T3 session");
  let proximoId = 1;
  let atual = null;

  async function rpc(canal, metodo, params, { notificacao = false, repetir = true, signal } = {}) {
    signal?.throwIfAborted();
    const cabecalhos = { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": PROTOCOLO, authorization: `Bearer ${token}` };
    if (canal.sessao) cabecalhos["mcp-session-id"] = canal.sessao;
    const pedido = { jsonrpc: "2.0", method: metodo, ...(params === undefined ? {} : { params }), ...(notificacao ? {} : { id: proximoId++ }) };
    let resposta;
    try {
      const deadline = AbortSignal.timeout(params?.name === "t3_environment_read" && params.arguments?.environmentId ? Math.min(8_000, prazoMs) : prazoMs);
      resposta = await fetch(url, { method: "POST", redirect: "error", headers: cabecalhos, body: JSON.stringify(pedido),
        signal: signal ? AbortSignal.any([signal, deadline]) : deadline });
    } catch (erro) {
      throw new Error(`T3 did not respond at ${new URL(url).host}: ${erro.name === "TimeoutError" ? "timed out" : "connection refused"}`);
    }
    if (!resposta.ok || notificacao) {
      await resposta.body?.cancel().catch(() => {});
      if (resposta.status === 401 || resposta.status === 403) throw new ErroDeSessao(`T3 refused the session (HTTP ${resposta.status})`);
      // MCP Streamable HTTP: um 404 com identificador encerra o transporte.
      // Só a leitura em curso é repetida, uma vez, com a mesma credencial.
      // Uma resposta atrasada nunca invalida o canal que outra leitura abriu.
      if (resposta.status === 404 && canal.sessao && metodo === "tools/call") {
        if (atual === canal) atual = null;
        if (repetir) return rpc(await iniciar(), metodo, params, { repetir: false });
      }
      if (!resposta.ok) throw new Error(`unexpected response from T3 (HTTP ${resposta.status}) to ${metodo}`);
      return null;
    }
    if (metodo === "initialize") canal.sessao = resposta.headers.get("mcp-session-id");
    const texto = await resposta.text();
    let corpo;
    if ((resposta.headers.get("content-type") ?? "").includes("text/event-stream")) {
      // Resposta em fluxo: fica com a última mensagem que tem resultado ou erro.
      for (const bloco of texto.split(/\r?\n\r?\n/)) {
        const dados = bloco.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
        if (!dados) continue;
        try {
          const m = JSON.parse(dados);
          if ("result" in m || "error" in m) corpo = m;
        } catch {
          /* bloco que não é JSON: ignora */
        }
      }
    } else {
      try {
        corpo = JSON.parse(texto);
      } catch {
        corpo = undefined;
      }
    }
    if (!corpo) throw new Error(`unexpected response from T3 (HTTP ${resposta.status}) to ${metodo}`);
    if (corpo.error) throw new Error(`T3 returned an error to ${metodo}: ${String(corpo.error.message ?? corpo.error.code).slice(0, 160)}`);
    return corpo.result;
  }

  async function apresentar(canal) {
    const r = await rpc(canal, "initialize", { protocolVersion: PROTOCOLO, capabilities: {}, clientInfo });
    await rpc(canal, "notifications/initialized", undefined, { notificacao: true });
    canal.serverInfo = r.serverInfo;
    return canal;
  }

  function iniciar() {
    if (atual) return atual.pronto;
    const canal = { sessao: null };
    canal.pronto = apresentar(canal).catch((erro) => {
      if (atual === canal) atual = null;
      throw erro;
    });
    atual = canal;
    return canal.pronto;
  }

  /**
   * `events/poll` no protocolo de eventos do T3: pedido sem sessão MCP, que declara a extensão de eventos no
   * `_meta` (o `initialize` de 2025-06-18 nem anuncia eventos). Mesma credencial, mesmo prazo, mesmas recusas.
   */
  async function sondarEventos(nome, { cursor = null, maxEvents = 200, args = {} } = {}) {
    const params = {
      name: nome,
      cursor,
      maxEvents,
      arguments: args,
      _meta: {
        "io.modelcontextprotocol/protocolVersion": PROTOCOLO_DE_EVENTOS,
        "io.modelcontextprotocol/clientCapabilities": { extensions: { "io.modelcontextprotocol/events": {} } },
        "io.modelcontextprotocol/clientInfo": clientInfo,
      },
    };
    const cabecalhos = { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": PROTOCOLO_DE_EVENTOS, "mcp-method": "events/poll", "mcp-name": nome, authorization: `Bearer ${token}` };
    let resposta;
    try {
      resposta = await fetch(url, { method: "POST", redirect: "error", headers: cabecalhos, body: JSON.stringify({ jsonrpc: "2.0", id: proximoId++, method: "events/poll", params }), signal: AbortSignal.timeout(prazoMs) });
    } catch (erro) {
      throw new Error(`T3 did not respond at ${new URL(url).host}: ${erro.name === "TimeoutError" ? "timed out" : "connection refused"}`);
    }
    if (resposta.status === 401 || resposta.status === 403) throw new ErroDeSessao(`T3 refused the session (HTTP ${resposta.status})`);
    let corpo;
    try {
      corpo = JSON.parse(await resposta.text());
    } catch {
      corpo = undefined;
    }
    if (!resposta.ok || !corpo) throw new Error(`unexpected response from T3 (HTTP ${resposta.status}) to events/poll`);
    if (corpo.error) throw new Error(`T3 returned an error to events/poll: ${String(corpo.error.message ?? corpo.error.code).slice(0, 160)}`);
    return corpo.result;
  }

  if (writeOnly) return async ({ session, environment, local, message, requestId, signal }) => {
    signal?.throwIfAborted();
    if (!local && (!ambientesVinculados || !environment)) throw new Error("Linked delivery is disabled");
    const args = { threadId: session, clientRequestId: requestId, message, mode: "queue",
      ...(!local ? { environmentId: environment } : {}) };
    const result = await rpc(await iniciar(), "tools/call",
      { name: "t3_thread_send", arguments: args }, { repetir: false, signal });
    signal?.throwIfAborted();
    let receipt = result?.structuredContent;
    if (!receipt && !result?.isError) {
      receipt = JSON.parse(result?.content?.find((part) => part.type === "text")?.text);
    }
    if (result?.isError || receipt?.threadId !== session || typeof receipt.messageId !== "string" ||
        !receipt.messageId.trim() || !["started", "queued"].includes(receipt.delivery) ||
        (receipt.status != null && !["preparing", "queued", "starting", "running", "waiting", "completed"].includes(receipt.status))) {
      throw new Error("No delivery receipt");
    }
    return { status: receipt.delivery === "queued" ? "queued" : "submitted" };
  };

  return {
    /**
     * Lê os eventos guardados de um tipo depois de `cursor` (`null`: só o cursor de agora). Só os da lista
     * `EVENTOS`. Devolve `{ events, cursor, truncated, hasMore, nextPollMs }` como o T3 respondeu.
     */
    async eventos(nome, opcoes = {}) {
      if (!eventoPermitido(nome)) throw new Error(`Campus only reads: event ${nome} is not on the read list`);
      return sondarEventos(nome, opcoes);
    },
    /** Versão e nome do servidor, para a tela de estado. */
    async servidor() {
      return (await iniciar()).serverInfo ?? null;
    },
    /** Chama uma ferramenta de leitura e devolve a resposta decodificada. */
    async chamar(nome, args = {}) {
      if (!permitido(nome, args, ambientesVinculados)) throw new Error(`Campus only reads: ${nome}${args.action ? ` (${args.action})` : ""}${args.environmentId !== undefined && Object.hasOwn(LEITURA, nome) ? " from another environment" : ""} is not on the read list`);
      const r = await rpc(await iniciar(), "tools/call", { name: nome, arguments: args });
      const texto = r?.content?.find((c) => c.type === "text")?.text;
      let dados = r?.structuredContent;
      if (dados === undefined && typeof texto === "string") {
        try {
          dados = JSON.parse(texto);
        } catch {
          dados = texto;
        }
      }
      if (r?.isError) throw new Error(`${nome} failed: ${String(dados?.code ?? dados?.message ?? "error").slice(0, 80)}`);
      return dados;
    },
  };
}
