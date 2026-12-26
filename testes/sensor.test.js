// Marco 3, os dados do sensor: a ferramenta em uso, a doca de PRs, a sala de máquinas, os visitantes, as
// salas-irmãs, o mundo (campos, validar, diferença, fontes), o espelho em texto, a demonstração e o teto de
// leitura do servidor. As respostas do T3 aqui são feitas à mão, com nomes inventados, na forma das que a
// prova de acesso gravou (só os campos que os adaptadores leem).
import assert from "node:assert/strict";
import test from "node:test";

import { ler, partida } from "../adaptadores/contrato.js";
import { CENAS_DO_SENSOR, FERRAMENTA_INVENTADA, FERRAMENTAS_DA_DEMO, VOLTA_MS, adaptadoresDemo, gerar } from "../adaptadores/demo/gerador.js";
import { ADAPTADORES_T3 } from "../adaptadores/t3/adaptadores.js";
import { EVENTOS, LEITURA, criarCliente, eventoPermitido, permitido } from "../adaptadores/t3/cliente.js";
import * as mapear from "../adaptadores/t3/mapear.js";
import { ADAPTADORES_SENSOR, PRS_POR_VOLTA, VISITA_MS, agenda, prs, visitantes } from "../adaptadores/t3/sensor.js";
import { FERRAMENTAS, TETO_DE_PRS, TETO_DE_TAREFAS, compor, diferenca, noAndar, validar } from "../nucleo/mundo.js";
import { criarLivro } from "../nucleo/registro.js";
import { detalheDaSala, lista } from "../nucleo/texto.js";
import { T } from "../nucleo/textos.js";

const AGORA = Date.UTC(2026, 0, 15, 15, 0, 0);
const MIN = 60_000;
const iso = (t) => new Date(t).toISOString();

// ── Item 1: o sensor de ferramentas ─────────────────────────────────────────────────────────────────

// Os nomes medidos em 2026-12-10 (907 conversas; tabela no relatório), com o tipo esperado. Servidor MCP
// particular trocado por um inventado (`weather-station`, `mailbox`, `notes-hub`); os do T3 são `t3-code`.
const MEDIDOS = [
  // Claude: mcp__servidor__nome e nativas.
  ["Read", "leitura", "Read"],
  ["advisor", "delegacao", "advisor"],
  ["StructuredOutput", "generico", "StructuredOutput"],
  ["mcp__t3-code__t3_background_wait", "terminal", "t3_background_wait"],
  ["ToolSearch", "generico", "ToolSearch"],
  ["mcp__t3-code__t3_thread_read", "delegacao", "t3_thread_read"],
  ["mcp__weather-station__forecast_release", "mcp", "weather-station"],
  ["TaskStop", "terminal", "TaskStop"],
  ["mcp__mailbox__search_threads", "mcp", "mailbox"],
  ["Monitor", "terminal", "Monitor"],
  ["mcp__t3-code__t3_thread_send", "delegacao", "t3_thread_send"],
  ["mcp__t3-code__delegate_task", "delegacao", "delegate_task"],
  ["mcp__t3-code__send_to_user", "visual", "send_to_user"],
  ["mcp__t3-code__t3_thread_list", "delegacao", "t3_thread_list"],
  ["Artifact", "visual", "Artifact"],
  ["AskUserQuestion", "pergunta", "AskUserQuestion"],
  ["tool", "generico", "tool"],
  // Um separador só depois de "mcp__": o servidor não se lê; genérico com o nome cortado em 24.
  ["mcp__mailbox-search_threads", "generico", "mailbox-search_threads"],
  // Antigravity: "servidor.nome", "Run nome" e "Run mcp_servidor_tool_call" (a ferramenta fica escondida).
  ["Run mcp_t3-code_tool_call", "mcp", "t3-code"],
  ["generate_image", "visual", "generate_image"],
  ["send_message", "generico", "send_message"],
  ["Run manage_task", "terminal", "manage_task"],
  ["write_file", "edicao", "write_file"],
  ["t3-code.preview_evaluate", "navegador", "preview_evaluate"],
  ["t3-code.t3_thread_read", "delegacao", "t3_thread_read"],
  ["t3-code.preview_status", "navegador", "preview_status"],
  ["t3-code.preview_open", "navegador", "preview_open"],
  ["t3-code.t3_preview_close", "navegador", "t3_preview_close"],
  ["Run schedule", "agenda", "schedule"],
  ["Run exit_plan_mode", "pergunta", "exit_plan_mode"],
  ["notes-hub.bucket_info", "mcp", "notes-hub"],
  // Codex: nativas, três segmentos e nome de arquivo.
  ["view_image", "leitura", "view_image"],
  ["t3-code.preview_snapshot", "navegador", "preview_snapshot"],
  ["t3-code.preview_wait_for", "navegador", "preview_wait_for"],
  ["cua_repl.js", "generico", "cua_repl.js"],
  ["apps_hub.search_service.web_run", "busca", "search_service.web_run"],
  ["apps_hub.mailbox.read_email", "mcp", "apps_hub"],
  ["t3-code.orchestrator_capabilities", "delegacao", "orchestrator_capabilitie"],
];
// Nativas que a medida não viu como `dynamic_tool` (o T3 as entrega como comando ou arquivo) e as do T3 de cada tipo.
const NATIVAS = [
  ["code_interpreter", "codigo"],
  ["Bash", "terminal"], ["Edit", "edicao"], ["Write", "edicao"], ["MultiEdit", "edicao"], ["apply_patch", "edicao"], ["Grep", "leitura"], ["Glob", "leitura"],
  ["WebSearch", "busca"], ["WebFetch", "busca"], ["Agent", "delegacao"], ["Task", "delegacao"], ["shell", "terminal"],
  ["mcp__t3-code__html_render", "visual"], ["mcp__t3-code__device_open", "aparelho"], ["mcp__t3-code__device_screenshot", "aparelho"],
  ["mcp__t3-code__ci_logs", "pr"], ["mcp__t3-code__pull_request_create", "pr"], ["mcp__t3-code__create_issue", "pr"], ["t3-code.link_pull_request", "pr"],
  ["mcp__t3-code__schedule_task", "agenda"], ["mcp__t3-code__list_scheduled_tasks", "agenda"], ["mcp__t3-code__request_secret", "pergunta"],
  ["mcp__code-forge__create_pull_request", "pr"], ["mcp__github__get_file_contents", "pr"], ["mcp__playwright__browser_click", "navegador"],
];

test("sensor: a tabela dá o tipo e o rótulo de cada nome medido, nas formas de cada provedor", () => {
  for (const [nome, tipo, rotulo] of MEDIDOS) assert.deepEqual(mapear.tipoDaFerramenta(nome), { tipo, rotulo }, nome);
  for (const [nome, tipo] of NATIVAS) assert.equal(mapear.tipoDaFerramenta(nome).tipo, tipo, nome);
  // Nome desconhecido: genérico com o nome sem o servidor, até 24 letras; servidor sem tipo: mcp com o servidor.
  assert.deepEqual(mapear.tipoDaFerramenta("uma_ferramenta_que_ninguem_conhece_ainda"), { tipo: "generico", rotulo: "uma_ferramenta_que_ningu" });
  assert.deepEqual(mapear.tipoDaFerramenta("mcp__estacao-de-nomes-muito-comprido-mesmo__x"), { tipo: "mcp", rotulo: "estacao-de-nomes-muito-c" });
  assert.deepEqual(mapear.tipoDaFerramenta(""), { tipo: "generico", rotulo: null });
  assert.deepEqual(mapear.tipoDaFerramenta(null), { tipo: "generico", rotulo: null });
  // Emoji composto não é partido ao meio no corte das 24 letras.
  assert.equal(mapear.tipoDaFerramenta("a".repeat(21) + "👨‍👩‍👧‍👦" + "bcd").rotulo, "a".repeat(21) + "👨‍👩‍👧‍👦" + "bc");
  // Nome comprido (ou cortado pelo T3 antes das aspas de fechamento) ainda dá o rótulo.
  const comprido = "ferramenta_" + "x".repeat(180);
  assert.equal(mapear.ferramentaDoItem({ type: "dynamic_tool", text: JSON.stringify({ toolName: comprido }) }), comprido);
  assert.equal(mapear.ferramentaDoItem({ type: "dynamic_tool", text: `{"toolName":"${"y".repeat(110)}` }), "y".repeat(110));
  // Os tipos da tabela são os do mundo, e cada tipo do mundo tem quem chegue a ele.
  const usados = new Set([...mapear.PADROES_DE_FERRAMENTA.map(([, t]) => t), ...mapear.SERVIDORES_COM_TIPO.map(([, t]) => t), ...Object.values(mapear.FERRAMENTA_POR_TIPO_DE_ITEM)]);
  for (const t of usados) assert.ok(FERRAMENTAS.includes(t), `tipo fora da lista do mundo: ${t}`);
  const alcancados = new Set([...MEDIDOS.map(([, t]) => t), ...NATIVAS.map(([, t]) => t), ...Object.values(mapear.FERRAMENTA_POR_TIPO_DE_ITEM)]);
  assert.deepEqual(FERRAMENTAS.filter((t) => !alcancados.has(t)), []);
});

const item = (tipo, extra = {}) => ({ type: tipo, status: "completed", runId: "r2", ...extra });
const ferramenta = (nome, runId = "r2") => item("dynamic_tool", { runId, text: JSON.stringify({ toolName: nome, input: { command: "segredo --senha 123" } }) });
const leitura = (itens, thread = {}) => ({ thread: { threadId: "t", status: "running", activeRunId: "r2", pendingRequestCount: 0, ...thread }, items: itens, recentRuns: [] });

test("sensor: a ferramenta é a última do turno em curso, pelo tipo do item ou pelo nome; texto nenhum passa", () => {
  const casos = [
    [[item("command_execution", { text: "rm -rf segredo" })], { tipo: "terminal", rotulo: null }],
    [[item("file_change", { text: "segredo.txt" })], { tipo: "edicao", rotulo: null }],
    [[item("web_search", { text: '{"patterns":["segredo"]}' })], { tipo: "busca", rotulo: null }],
    [[item("file_search", { text: '{"pattern":"segredo"}' })], { tipo: "leitura", rotulo: null }],
    [[item("subagent", { text: "segredo" })], { tipo: "delegacao", rotulo: null }],
    [[item("user_input_request", { status: "waiting", text: "segredo?" })], { tipo: "pergunta", rotulo: null }],
    [[ferramenta("Read"), item("reasoning", { text: "segredo" }), item("assistant_message", { text: "segredo" })], { tipo: "leitura", rotulo: "Read" }],
    [[item("command_execution"), ferramenta("t3-code.preview_open")], { tipo: "navegador", rotulo: "preview_open" }],
    [[ferramenta("mcp__weather-station__forecast"), item("todo_list"), item("checkpoint")], { tipo: "mcp", rotulo: "weather-station" }],
    // Item de ferramenta sem o nome no texto (cortado): é ferramenta, sem rótulo.
    [[item("dynamic_tool", { text: "" })], { tipo: "generico", rotulo: null }],
  ];
  for (const [itens, esperado] of casos) {
    const lida = mapear.atividade(leitura(itens));
    assert.deepEqual(lida.ferramenta, esperado, JSON.stringify(itens.map((i) => i.type)));
    assert.doesNotMatch(JSON.stringify(lida), /segredo/);
  }
  // Ferramenta de um turno antigo não conta; sala que não trabalha não tem ferramenta.
  assert.equal(mapear.atividade(leitura([ferramenta("Read", "r1")])).ferramenta, undefined);
  assert.equal(mapear.atividade(leitura([ferramenta("Read")], { status: "completed", activeRunId: null })).ferramenta, undefined);
  assert.equal(mapear.atividade(leitura([item("reasoning"), item("assistant_message")])).ferramenta, undefined);
  // O sinal de tela continua com a forma de antes (a ferramenta fica ao lado dele).
  assert.deepEqual(mapear.atividade(leitura([ferramenta("mcp__t3-code__preview_open")])).sinal, { thread: "t", tela: { tipo: "navegador", titulo: "Navegador" } });
});

// ── Uma fonte do T3 feita à mão, para os adaptadores do sensor ──────────────────────────────────────

const ROTULO_DO_STATUS = { trabalhando: "running", concluido: "completed", erro: "failed", parado: "idle" };

/**
 * Responde às ferramentas de leitura e a `eventos()` como o T3, a partir de pedaços neutros (os da
 * demonstração ou feitos à mão). `mexer(nome, args, resposta)` muda uma resposta; `eventosPor[nome]` são os
 * eventos a entregar depois do cursor de partida. Conta cada chamada com o relógio de quem lê.
 */
function fonteDoT3(pedacos, { mexer = (_n, _a, r) => r, eventosPor = {}, relogio = () => AGORA } = {}) {
  const chamadas = [];
  const linha = (t) => ({
    threadId: t.id, projectId: t.projeto, title: t.nome, status: ROTULO_DO_STATUS[t.situacao] ?? t.situacao, settled: t.encerrada, settledAt: t.encerradaEm,
    providerInstanceId: t.provedor, model: t.modelo, parentThreadId: t.parentesco === "subagente" ? t.pai : null, relationshipToParent: t.parentesco === "subagente" ? "subagent" : null,
    updatedAt: t.atualizadaEm, createdAt: t.criadaEm, link: t.link,
  });
  const estadoDoT3 = { aberto: "open", rascunho: "open", mesclado: "merged", fechado: "closed" };
  const responder = (nome, args) => {
    if (nome === "t3_environment_read") return { environmentId: pedacos.ambientes[0].id, label: pedacos.ambientes[0].nome };
    if (nome === "t3_environment_links") return { links: [] };
    if (nome === "t3_project_list") return { projects: pedacos.projetos.map((p) => ({ id: p.id, title: p.nome })).slice(0, args.limit ?? 100) };
    if (nome === "orchestrator_capabilities") return { providers: [] };
    if (nome === "t3_thread_list") {
      const todas = pedacos.threads.filter((t) => args.settled !== false || !t.encerrada).map(linha);
      const de = Number(args.cursor ?? 0);
      const ate = de + (args.limit ?? 100);
      return { threads: todas.slice(de, ate), nextCursor: ate < todas.length ? String(ate) : null };
    }
    if (nome === "t3_thread_read") {
      const t = pedacos.threads.find((x) => x.id === args.threadId);
      return { thread: { threadId: t.id, status: ROTULO_DO_STATUS[t.situacao], activeRunId: "r", pendingRequestCount: 0 }, items: [{ type: "command_execution", status: "running", runId: "r" }], recentRuns: [] };
    }
    if (nome === "list_thread_pull_requests") {
      return { pullRequests: (pedacos.prs ?? []).filter((p) => p.thread === args.threadId).map((p) => ({ host: "code.example", repository: "acme/widgets", number: p.numero, url: "https://code.example/x", source: "created", watching: p.vigia, state: estadoDoT3[p.estado] ?? p.estado, title: p.titulo, headBranch: "b", baseBranch: "main", isDraft: p.estado === "rascunho", stack: null })), chains: [], nextCursor: null };
    }
    if (nome === "list_scheduled_tasks") {
      const ultimo = { ok: "succeeded", falhou: "failed", rodando: "running", null: "never" };
      return { tasks: (pedacos.agenda ?? []).filter((t) => t.projeto === args.projectId).map((t) => ({ scheduledTaskId: t.id, title: t.titulo, prompt: "PROMPT-SECRETO do agendamento", enabled: t.ligada, projectId: t.projeto, boundThreadId: t.thread, freshSession: false, schedule: { type: "interval", everyMs: 3_600_000 }, nextRunAt: t.proxima, lastRunStatus: ultimo[t.ultimo] })) };
    }
    throw new Error(`sem resposta para ${nome}`);
  };
  const cursores = {};
  return {
    chamadas,
    async chamar(nome, args = {}) {
      chamadas.push({ t: relogio(), nome, args });
      if (!permitido(nome, args)) throw new Error(`fora da lista de leitura: ${nome}`);
      return mexer(nome, args, structuredClone(responder(nome, args)));
    },
    async eventos(nome, { cursor = null } = {}) {
      chamadas.push({ t: relogio(), nome: `eventos:${nome}`, args: { cursor } });
      if (!eventoPermitido(nome)) throw new Error(`evento fora da lista: ${nome}`);
      const lista = eventosPor[nome] ?? [];
      const n = cursores[nome] ?? 0;
      if (cursor === null) return { events: [], cursor: `c.${lista.length}`, truncated: false, hasMore: false, nextPollMs: 30_000 };
      const desde = /^c\.\d+$/.test(cursor) ? Number(cursor.slice(2)) : 0;
      cursores[nome] = n;
      return { events: lista.slice(desde), cursor: `c.${lista.length}`, truncated: !/^c\.\d+$/.test(cursor), hasMore: false, nextPollMs: 30_000 };
    },
  };
}

const th = (id, mais = {}) => ({ id, projeto: "p1", ambiente: "a1", nome: `Thread ${id}`, situacao: "trabalhando", encerrada: false, encerradaEm: null, provedor: "x", modelo: "m1", pai: null, parentesco: null, link: null, criadaEm: iso(AGORA - 3 * 60 * MIN), atualizadaEm: iso(AGORA - 5 * MIN), ...mais });
const base = (mais = {}) => ({
  ambientes: [{ id: "a1", nome: "Box", local: true }],
  projetos: [{ id: "p1", ambiente: "a1", nome: "Atlas" }, { id: "p2", ambiente: "a1", nome: "Comet" }, { id: "p3", ambiente: "a1", nome: "Delta" }],
  threads: [th("t1"), th("t2", { situacao: "concluido" }), th("t3", { encerrada: true, encerradaEm: iso(AGORA - 10 * MIN), atualizadaEm: iso(AGORA - 10 * MIN) }), th("t4", { encerrada: true, encerradaEm: iso(AGORA - 5 * 60 * MIN), atualizadaEm: iso(AGORA - 5 * 60 * MIN) }), th("s1", { parentesco: "subagente", pai: "t1" }), th("t5", { projeto: "p3", encerrada: true, encerradaEm: iso(AGORA - 50 * 60 * MIN), atualizadaEm: iso(AGORA - 50 * 60 * MIN) })],
  prs: [],
  agenda: [],
  ...mais,
});

/** Lê só os adaptadores do sensor (com as threads já mapeadas pela própria fonte) em voltas de 10 s. */
async function voltas(fonte, n, { adaptadores = [...ADAPTADORES_T3, ...ADAPTADORES_SENSOR], guardado = new Map(), inicio = AGORA, relogio = null } = {}) {
  const fontes = await partida(adaptadores, fonte);
  const saida = [];
  for (let v = 0; v < n; v++) {
    const agora = inicio + v * 10_000;
    if (relogio) relogio.agora = agora;
    const antes = fonte.chamadas.length;
    const lido = await ler(adaptadores, fonte, fontes, { guardado, agora });
    saida.push({ agora, lido, chamadas: fonte.chamadas.slice(antes) });
  }
  return { fontes, saida };
}

// ── Item 2: PRs ─────────────────────────────────────────────────────────────────────────────────────

test("PRs: estado, rascunho, vigia e título saem da lista do T3; checagens ficam nulas; estado novo vira genérico", () => {
  const r = { pullRequests: [
    { host: "code.example", repository: "acme/widgets", number: 7, state: "open", isDraft: false, watching: true, title: "Abrir a porta" },
    { host: "code.example", repository: "acme/widgets", number: 8, state: "open", isDraft: true, watching: false, title: null },
    { host: "code.example", repository: "acme/widgets", number: 9, state: "merged", isDraft: false, watching: false, title: "x".repeat(90) },
    { host: "code.example", repository: "acme/widgets", number: 10, state: "closed", isDraft: null, watching: false, title: "Fechado" },
    { host: "code.example", repository: "acme/widgets", number: 11, state: "reverted", isDraft: false, watching: false, title: "Novo" },
  ], chains: [], nextCursor: null };
  const lidos = mapear.prs(r, "t1");
  assert.deepEqual(lidos.map((p) => [p.id, p.numero, p.estado, p.vigia, p.checks]), [
    ["code.example/acme/widgets#7", 7, "aberto", true, null], ["code.example/acme/widgets#8", 8, "rascunho", false, null], ["code.example/acme/widgets#9", 9, "mesclado", false, null], ["code.example/acme/widgets#10", 10, "fechado", false, null], ["code.example/acme/widgets#11", 11, "reverted", false, null],
  ]);
  const mundo = compor({ ...base(), prs: lidos }, { livro: criarLivro(), agora: AGORA });
  assert.deepEqual(validar(mundo), []);
  const doca = mundo.projetos.find((p) => p.id === "p1").prs;
  assert.deepEqual(doca.map((p) => p.numero), [7, 8, 9, 10], "com vigia primeiro, depois aberto, rascunho, mesclado, fechado");
  assert.equal(doca.find((p) => p.numero === 9).titulo.length, 60);
  assert.equal(doca[0].sala, "t1");
  assert.deepEqual(mundo.genericos, [{ tipo: "estado-do-pr", rotulo: "reverted", onde: "t1" }]);
});

test("PRs: só das salas vivas ou mexidas há 30 min, 1 por sala por minuto, 8 por volta, e a última leitura fica", async () => {
  // 12 salas vivas: a primeira volta lê 8, a segunda as outras 4, e ninguém de novo antes de um minuto.
  const muitas = Array.from({ length: 12 }, (_, i) => th(`v${String(i).padStart(2, "0")}`));
  const pedacos = base({ threads: [...base().threads, ...muitas], prs: [{ id: "pr-1", thread: "v00", numero: 1, titulo: "Um", estado: "aberto", vigia: false, checks: null }] });
  const fonte = fonteDoT3(pedacos);
  const { saida } = await voltas(fonte, 13, { adaptadores: [ADAPTADORES_T3[2], prs] });
  const porVolta = saida.map((v) => v.chamadas.filter((c) => c.nome === "list_thread_pull_requests").map((c) => c.args.threadId));
  assert.ok(porVolta.every((l) => l.length <= PRS_POR_VOLTA), JSON.stringify(porVolta.map((l) => l.length)));
  // Candidatas: as 12 vivas, t1 e t2 (vivas) e t3 (encerrada há 10 min). t4 (5 h) e t5 (outro dia) não.
  const lidas = new Set(porVolta.flat());
  assert.deepEqual([...lidas].sort(), ["t1", "t2", "t3", ...muitas.map((t) => t.id)].sort());
  for (let v = 0; v < saida.length; v++) {
    const doMinuto = porVolta.slice(Math.max(0, v - 5), v + 1).flat();
    assert.equal(doMinuto.length, new Set(doMinuto).size, `uma sala lida duas vezes no mesmo minuto (volta ${v})`);
  }
  assert.deepEqual(porVolta.map((l) => l.length), [8, 7, 0, 0, 0, 0, 8, 7, 0, 0, 0, 0, 8]);
  // Entre as leituras, o PR continua no pedaço (nada pisca).
  for (const v of saida) assert.deepEqual(v.lido.pedacos.prs.map((p) => p.id), ["code.example/acme/widgets#1"]);
});

test("PRs: o evento pr.watch_wake adianta a leitura da sala; T3 reiniciado não vira rajada; sem eventos segue no minuto", async () => {
  const pedacos = base({ prs: [{ id: "pr-1", thread: "t1", numero: 1, titulo: "Um", estado: "aberto", vigia: true, checks: null }] });
  const acordar = { id: "e1", type: "pr.watch_wake", threadId: "t1", pullRequests: [{ host: "code.example", repository: "acme/widgets", number: 1 }], outcome: "failed", summary: "x", watchEnded: false };
  const eventosPor = { "pr.watch_wake": [] };
  const fonte = fonteDoT3(pedacos, { eventosPor });
  const guardado = new Map();
  const leituras = async (n, inicio) => (await voltas(fonte, n, { adaptadores: [ADAPTADORES_T3[2], prs], guardado, inicio })).saida.map((v) => v.chamadas.filter((c) => c.nome === "list_thread_pull_requests" && c.args.threadId === "t1").length);
  // Volta 0 lê t1; o evento chega; a volta dos 30 s (primeira leitura de eventos depois do cursor) acorda t1.
  assert.deepEqual(await leituras(1, AGORA), [1]);
  eventosPor["pr.watch_wake"].push({ eventId: "x1", name: "pr.watch_wake", timestamp: iso(AGORA + 5000), data: acordar });
  assert.deepEqual(await leituras(4, AGORA + 10_000), [0, 0, 1, 0], "acordada aos 30 s, antes do minuto");
  // T3 reiniciado: o cursor guardado volta com truncated (e todo o buffer). Não acorda ninguém.
  guardado.get("prs:estado").cursor = "outra-partida.9";
  eventosPor["pr.watch_wake"].push({ eventId: "x2", name: "pr.watch_wake", timestamp: iso(AGORA), data: acordar });
  assert.deepEqual(await leituras(4, AGORA + 70_000), [0, 0, 1, 0], "só a do minuto (aos 90 s, 60 s depois da última)");
  // Fonte sem eventos (a demonstração, um T3 antigo): os PRs seguem de minuto em minuto, sem erro.
  const semEventos = { ...fonteDoT3(pedacos), eventos: undefined };
  const sem = await voltas(semEventos, 7, { adaptadores: [ADAPTADORES_T3[2], prs] });
  assert.deepEqual(sem.saida.map((v) => v.chamadas.filter((c) => c.nome === "list_thread_pull_requests" && c.args.threadId === "t1").length), [1, 0, 0, 0, 0, 0, 1]);
  assert.ok(sem.saida.every((v) => v.lido.fontes.every((f) => f.estado === "ok")));
});

test("PRs: ferramenta que o T3 não tem deixa a doca em obras com o motivo, e o resto do mundo de pé", async () => {
  const fonte = fonteDoT3(base(), { mexer: (nome, _a, r) => { if (nome === "list_thread_pull_requests") throw new Error("list_thread_pull_requests failed: tool_not_found"); return r; } });
  const { fontes, saida } = await voltas(fonte, 1);
  const doca = fontes.find((f) => f.id === "prs");
  assert.deepEqual([doca.estado, doca.motivo], ["em-obras", T.sensor.semFerramenta("pull requests")]);
  const mundo = compor(saida[0].lido.pedacos, { livro: criarLivro(), agora: AGORA, fontes: saida[0].lido.fontes });
  assert.deepEqual(validar(mundo), []);
  assert.ok(mundo.projetos.every((p) => Array.isArray(p.prs) && p.prs.length === 0));
  assert.ok(lista(mundo).obras.some((o) => o.texto.startsWith("Pull requests · under construction")));
  // Uma sala que falha (e as outras não) não derruba a doca.
  let n = 0;
  // (A sonda lê a primeira thread, t1; a que falha é t2.)
  const umaFalha = fonteDoT3(base({ prs: [{ id: "a", thread: "t1", numero: 2, titulo: "Dois", estado: "aberto", vigia: false, checks: null }] }), { mexer: (nome, args, r) => { if (nome === "list_thread_pull_requests" && args.threadId === "t2") { n++; throw new Error("x"); } return r; } });
  const parcial = await voltas(umaFalha, 1, { adaptadores: [ADAPTADORES_T3[2], prs] });
  assert.equal(n, 1);
  assert.deepEqual(parcial.saida[0].lido.fontes.map((f) => f.estado), ["ok", "ok"]);
  assert.deepEqual(parcial.saida[0].lido.pedacos.prs.map((p) => p.numero), [2]);
});

// ── Item 3: tarefas agendadas ───────────────────────────────────────────────────────────────────────

test("agenda: uma leitura por projeto com sala, por minuto; o prompt nunca passa; o último resultado do T3 vira o neutro", async () => {
  const tarefas = [
    { id: "tk-1", projeto: "p1", titulo: "Backup da noite", ligada: true, proxima: iso(AGORA + 20 * MIN), ultimo: "ok", thread: "t1" },
    { id: "tk-2", projeto: "p1", titulo: "Relatório", ligada: false, proxima: null, ultimo: "falhou", thread: "t9" },
    { id: "tk-3", projeto: "p1", titulo: "Rodando agora", ligada: true, proxima: iso(AGORA + 3 * MIN), ultimo: "rodando", thread: null },
    { id: "tk-4", projeto: "p1", titulo: "Nunca rodou", ligada: true, proxima: iso(AGORA + 90 * MIN), ultimo: null, thread: null },
    { id: "tk-5", projeto: "p3", titulo: "Projeto sem sala", ligada: true, proxima: null, ultimo: "ok", thread: null },
  ];
  const fonte = fonteDoT3(base({ agenda: tarefas }));
  const { saida } = await voltas(fonte, 13);
  const porVolta = saida.map((v) => v.chamadas.filter((c) => c.nome === "list_scheduled_tasks").map((c) => c.args.projectId));
  // p1 tem salas; p2 não tem thread; p3 só tem uma encerrada há mais de um dia: não é lido.
  assert.deepEqual(porVolta, [["p1"], [], [], [], [], [], ["p1"], [], [], [], [], [], ["p1"]]);
  const mundo = compor(saida.at(-1).lido.pedacos, { livro: criarLivro(), agora: AGORA, fontes: saida.at(-1).lido.fontes });
  assert.deepEqual(validar(mundo), []);
  assert.doesNotMatch(JSON.stringify(mundo), /PROMPT-SECRETO/);
  assert.doesNotMatch(JSON.stringify(saida.at(-1).lido.pedacos), /PROMPT-SECRETO/);
  const maquinas = mundo.projetos.find((p) => p.id === "p1").agenda;
  assert.deepEqual(maquinas.map((t) => [t.id, t.ligada, t.ultimo, t.sala]), [["tk-3", true, "rodando", null], ["tk-1", true, "ok", "t1"], ["tk-4", true, null, null], ["tk-2", false, "falhou", null]]);
  assert.equal(maquinas[1].proxima, AGORA + 20 * MIN);
  assert.deepEqual(mapear.agenda({ tasks: [{ scheduledTaskId: "x", lastRunStatus: "skipped", prompt: "p" }] }, "p1")[0].ultimo, "skipped");
  const estranho = compor({ ...base(), agenda: [{ id: "x", projeto: "p1", titulo: "X", ligada: true, proxima: null, ultimo: "skipped", thread: null }] }, { livro: criarLivro(), agora: AGORA });
  assert.deepEqual([estranho.projetos[0].agenda[0].ultimo, estranho.genericos[0].tipo, estranho.genericos[0].rotulo], [null, "resultado-da-tarefa", "skipped"]);
});

// ── Item 4: visitantes (só contra o formato: nenhum caso real gravado) ─────────────────────────────

test("visitantes: pedido pendente até a resolução; resolução antes do pedido; T3 reiniciado recomeça; 24 h depois some", async () => {
  const pedido = (id, quando, thread = "t1") => ({ eventId: `ev-${id}`, name: "thread.guest_request", timestamp: iso(quando), data: { id: `guest:${id}`, occurredAt: iso(quando), projectId: "p1", threadId: thread, parentThreadId: null, actor: { type: "guest" }, isSubagentChild: false, type: "thread.guest_request", shareId: "share-1", guestMessageId: id } });
  const resolvido = (id, quando) => ({ eventId: `evr-${id}`, name: "thread.guest_request_resolved", timestamp: iso(quando), data: { id: `guest-r:${id}`, occurredAt: iso(quando), projectId: "p1", threadId: "t1", parentThreadId: null, actor: { type: "user" }, isSubagentChild: false, type: "thread.guest_request_resolved", shareId: "share-1", guestMessageId: id, resolution: "sent" } });
  const eventosPor = { "thread.guest_request": [pedido("g1", AGORA - 5 * MIN)], "thread.guest_request_resolved": [] };
  const fonte = fonteDoT3(base(), { eventosPor });
  const guardado = new Map();
  const ver = async (agora) => (await ler([visitantes], fonte, [{ id: "visitantes", estado: "ok" }], { guardado, agora })).pedacos.visitantes;
  // A primeira leitura pega o que o T3 guardou desde que subiu.
  assert.deepEqual(await ver(AGORA), [{ id: "g1", thread: "t1", desde: iso(AGORA - 5 * MIN), ate: null }]);
  const mundo = compor({ ...base(), visitantes: await ver(AGORA + 1000) }, { livro: criarLivro(), agora: AGORA });
  assert.deepEqual(validar(mundo), []);
  assert.deepEqual(mundo.voce.visitantes, [{ id: "g1", sala: "t1", desde: AGORA - 5 * MIN, ate: null }]);
  // Chegam a resolução de g1 e, na mesma leitura, a resolução de g2 antes do pedido dele.
  eventosPor["thread.guest_request_resolved"].push(resolvido("g1", AGORA + MIN), resolvido("g2", AGORA + MIN));
  assert.deepEqual(await ver(AGORA + 10_000), [{ id: "g1", thread: "t1", desde: iso(AGORA - 5 * MIN), ate: null }], "antes do ritmo do T3 (30 s), não relê");
  assert.deepEqual(await ver(AGORA + 30_000), []);
  eventosPor["thread.guest_request"].push(pedido("g2", AGORA + 2 * MIN), pedido("g3", AGORA + 2 * MIN, "t2"));
  assert.deepEqual((await ver(AGORA + 60_000)).map((v) => v.id), ["g3"]);
  // T3 reiniciado: o cursor guardado é de outra partida, a resposta vem truncada com o buffer novo inteiro.
  guardado.get("visitantes:estado").cursores["thread.guest_request"] = "outra.3";
  eventosPor["thread.guest_request"].push(pedido("g4", AGORA + 3 * MIN));
  assert.deepEqual((await ver(AGORA + 90_000)).map((v) => v.id), ["g3", "g4"]);
  // Sem resolução, o pedido some quando o link de 24 h vence.
  assert.deepEqual((await ver(AGORA + 2 * MIN + VISITA_MS + MIN)).map((v) => v.id), ["g4"]);
  // Sem eventos na fonte: em obras, com o motivo dito pelo Campus.
  const [sonda] = await partida([visitantes], { chamar: async () => ({}) });
  assert.deepEqual([sonda.estado, sonda.motivo], ["em-obras", T.sensor.semEventos]);
});

// ── Item 5: irmãs ───────────────────────────────────────────────────────────────────────────────────

test("irmãs: com o T3 nenhum adaptador as declara (a medida não as sustenta); a demonstração tem três, em três racks de provedores com uso", async () => {
  const fonte = fonteDoT3(base({ threads: [...base().threads, th("d1", { nome: "Mesmo pedido", pai: "t1", parentesco: "subagente", modelo: "m1" }), th("d2", { nome: "Mesmo pedido", pai: "t1", parentesco: "subagente", modelo: "m2" })] }));
  const { saida } = await voltas(fonte, 1);
  assert.deepEqual(saida[0].lido.pedacos.irmas, []);
  const mundo = compor(saida[0].lido.pedacos, { livro: criarLivro(), agora: AGORA });
  assert.ok(mundo.salas.every((s) => s.irmas === null));
  const demo = adaptadoresDemo({ forma: "real", agora: AGORA, comOTempo: true });
  const fontes = await partida(demo.adaptadores, demo.fonte);
  const m = compor((await ler(demo.adaptadores, demo.fonte, fontes, { agora: AGORA + 20_000 })).pedacos, { livro: criarLivro(), agora: AGORA });
  const irmas = m.salas.filter((s) => s.irmas);
  assert.deepEqual(irmas.map((s) => s.irmas.ordem), [0, 1, 2]);
  assert.equal(new Set(irmas.map((s) => s.irmas.grupo)).size, 1);
  assert.equal(new Set(irmas.map((s) => `${s.provedor}/${s.modelo}`)).size, 3, "cada irmã num modelo: cada cabo acende um rack");
  // Nenhuma irmã num provedor sem uso: a cena 2 não pode mostrar cabo pulsando até um vão escuro.
  const semUso = new Set(m.provedores.filter((p) => p.cota && p.cota.usado >= 1).map((p) => p.id));
  assert.ok(irmas.every((s) => !semUso.has(s.provedor)), "irmã em provedor sem uso");
});

// ── Item 6: o mundo ─────────────────────────────────────────────────────────────────────────────────

test("mundo: ferramenta só em quem trabalha; tipo desconhecido vira genérico com rótulo; validar cobra cada campo novo", () => {
  const sinais = [
    { thread: "t1", ferramenta: { tipo: "terminal", rotulo: null } },
    { thread: "t2", ferramenta: { tipo: "leitura", rotulo: "Read" } },
    { thread: "t6", ferramenta: { tipo: "espectrometro", rotulo: "spectrum_scan_with_a_very_long_name" } },
    { thread: "t7", ferramenta: { tipo: "teleporte" } },
  ];
  const mundo = compor({ ...base({ threads: [...base().threads, th("t6"), th("t7")] }), sinais }, { livro: criarLivro(), agora: AGORA });
  assert.deepEqual(validar(mundo), []);
  const f = Object.fromEntries(noAndar(mundo).map((s) => [s.id, s.ferramenta]));
  assert.deepEqual(f, { t1: { tipo: "terminal", rotulo: null }, t2: null, t3: null, t4: null, t6: { tipo: "generico", rotulo: "spectrum_scan_with_a_ver" }, t7: { tipo: "generico", rotulo: "teleporte" } });
  assert.ok(mundo.salas.every((s) => s.irmas === null));
  assert.deepEqual(mundo.voce, { visitantes: [] });
  // Cada estrago num campo novo é cobrado.
  const estragos = [
    [(m) => (m.salas[0].ferramenta = { tipo: "teleporte", rotulo: null }), /tool type off the list/],
    [(m) => (m.salas[0].ferramenta = { tipo: "terminal", rotulo: "x".repeat(25) }), /tool label too long/],
    [(m) => (m.salas.find((s) => s.estado === "concluido").ferramenta = { tipo: "terminal", rotulo: null }), /has a tool but is not working/],
    [(m) => delete m.salas[0].ferramenta, /has no tool field/],
    [(m) => (m.salas[0].irmas = { grupo: 3, ordem: -1 }), /malformed sibling group/],
    [(m) => delete m.projetos[0].prs, /no pull request list/],
    [(m) => (m.projetos[0].prs = Array.from({ length: TETO_DE_PRS + 1 }, (_, i) => ({ id: `p${i}`, sala: null, numero: i, titulo: null, estado: "aberto", vigia: false, checks: null }))), /over 12/],
    [(m) => (m.projetos[0].prs = [{ id: "a", sala: null, numero: 1, titulo: null, estado: "aberto", vigia: false, checks: null }, { id: "a", sala: null, numero: 2, titulo: null, estado: "aberto", vigia: false, checks: null }]), /repeated: a/],
    [(m) => (m.projetos[0].prs = [{ id: "a", sala: null, numero: 1, titulo: null, estado: "revertido", vigia: false, checks: null }]), /state off the list/],
    [(m) => (m.projetos[0].prs = [{ id: "a", sala: null, numero: 1, titulo: null, estado: "aberto", vigia: false, checks: "amarelo" }]), /checks off the list/],
    [(m) => (m.projetos[0].prs = [{ id: "a", sala: null, numero: 1, titulo: "x".repeat(61), estado: "aberto", vigia: false, checks: null }]), /title too long/],
    [(m) => (m.projetos[0].prs = [{ id: "a", sala: "nenhuma", numero: 1, titulo: null, estado: "aberto", vigia: false, checks: null }]), /points to a missing thread/],
    [(m) => (m.projetos[0].prs = [{ id: "a", sala: null, numero: 1, titulo: null, estado: "aberto", vigia: "sim", checks: null }]), /watch is not true or false/],
    [(m) => delete m.projetos[0].agenda, /no scheduled task list/],
    [(m) => (m.projetos[0].agenda = Array.from({ length: TETO_DE_TAREFAS + 1 }, (_, i) => ({ id: `k${i}`, titulo: null, ligada: true, proxima: null, ultimo: null, sala: null }))), /over 8/],
    [(m) => (m.projetos[0].agenda = [{ id: "k", titulo: null, ligada: true, proxima: "amanhã", ultimo: null, sala: null }]), /next run is not a time/],
    [(m) => (m.projetos[0].agenda = [{ id: "k", titulo: null, ligada: true, proxima: null, ultimo: "pulou", sala: null }]), /last result off the list/],
    [(m) => (m.projetos[0].agenda = [{ id: "k", titulo: null, ligada: 1, proxima: null, ultimo: null, sala: null }]), /on is not true or false/],
    [(m) => delete m.voce, /no guest list/],
    [(m) => (m.voce = { visitantes: [{ id: "v", sala: null, desde: null, ate: null }] }), /no start time/],
    [(m) => (m.voce = { visitantes: [{ id: "v", sala: "nenhuma", desde: AGORA, ate: null }] }), /points to a missing thread/],
  ];
  for (const [estragar, erro] of estragos) {
    const m = structuredClone(mundo);
    estragar(m);
    assert.match(validar(m).join("; "), erro, estragar.toString());
  }
});

test("mundo: a diferença conta só o que a cena desenha", () => {
  const pr = (mais = {}) => ({ id: "pr-1", thread: "t1", numero: 1, titulo: "Um", estado: "aberto", vigia: true, checks: "rodando", ...mais });
  const tarefa = (mais = {}) => ({ id: "tk-1", projeto: "p1", titulo: "Backup", ligada: true, proxima: iso(AGORA + 10 * MIN), ultimo: "ok", thread: null, ...mais });
  const mundo = (mais = {}) => {
    const p = { ...base(), sinais: [{ thread: "t1", ferramenta: { tipo: "leitura", rotulo: "Read" } }], prs: [pr()], agenda: [tarefa()], visitantes: [], ...mais };
    return compor(p, { livro: criarLivro(), agora: AGORA });
  };
  const resumo = (m) => diferenca(mundo(), m).map((d) => `${d.tipo}:${(d.campos ?? [d.o]).join("+")}`);
  assert.deepEqual(resumo(mundo()), []);
  assert.deepEqual(resumo(mundo({ sinais: [{ thread: "t1", ferramenta: { tipo: "leitura", rotulo: "Grep" } }] })), [], "rótulo no mesmo tipo não redesenha");
  assert.deepEqual(resumo(mundo({ sinais: [{ thread: "t1", ferramenta: { tipo: "terminal", rotulo: null } }] })), ["sala:ferramenta"]);
  assert.deepEqual(resumo(mundo({ sinais: [] })), ["sala:ferramenta"]);
  assert.deepEqual(resumo(mundo({ prs: [pr({ titulo: "Outro título" })] })), [], "título não conta");
  assert.deepEqual(resumo(mundo({ prs: [pr({ checks: "falhou" })] })), ["projeto:prs"]);
  assert.deepEqual(resumo(mundo({ prs: [pr({ estado: "mesclado" })] })), ["projeto:prs"]);
  assert.deepEqual(resumo(mundo({ prs: [pr({ vigia: false })] })), ["projeto:prs"]);
  assert.deepEqual(resumo(mundo({ prs: [] })), ["projeto:prs"]);
  assert.deepEqual(resumo(mundo({ agenda: [tarefa({ proxima: iso(AGORA + 70 * MIN), titulo: "Outro" })] })), [], "próxima execução e título não contam");
  assert.deepEqual(resumo(mundo({ agenda: [tarefa({ ligada: false })] })), ["projeto:agenda"]);
  assert.deepEqual(resumo(mundo({ agenda: [tarefa({ ultimo: "rodando" })] })), ["projeto:agenda"]);
  assert.deepEqual(resumo(mundo({ visitantes: [{ id: "g", thread: "t1", desde: iso(AGORA), ate: null }] })), ["voce:visitantes"]);
  assert.deepEqual(resumo(mundo({ irmas: [{ thread: "t1", grupo: "g", ordem: 0 }] })), ["sala:irmas"]);
});

// ── Item 7: o espelho em texto ──────────────────────────────────────────────────────────────────────

test("lista: a sala diz a ferramenta, o andar diz PRs e tarefas, a sua mesa diz o visitante", () => {
  const m = compor(
    {
      ...base(),
      sinais: [{ thread: "t1", ferramenta: { tipo: "mcp", rotulo: "weather-station" } }],
      prs: [
        { id: "pr-1", thread: "t1", numero: 12, titulo: "Abrir a porta", estado: "aberto", vigia: true, checks: null },
        { id: "pr-2", thread: "t4", numero: 13, titulo: null, estado: "mesclado", vigia: false, checks: "passou" },
        { id: "pr-3", thread: "t2", numero: 14, titulo: "Checar", estado: "rascunho", vigia: false, checks: "falhou" },
      ],
      agenda: [{ id: "tk-1", projeto: "p1", titulo: "Backup", ligada: true, proxima: iso(AGORA + 5 * MIN), ultimo: "falhou", thread: "t1" }, { id: "tk-2", projeto: "p1", titulo: null, ligada: false, proxima: iso(AGORA + 5 * MIN), ultimo: null, thread: null }],
      visitantes: [{ id: "g1", thread: "t1", desde: iso(AGORA - 3 * MIN), ate: null }, { id: "g2", thread: "fora", desde: iso(AGORA), ate: null }],
    },
    { livro: criarLivro(), agora: AGORA },
  );
  assert.deepEqual(validar(m), []);
  assert.equal(detalheDaSala(m, m.salas.find((s) => s.id === "t1")), "Working · m1, effort not reported · via x · MCP tool (weather-station) · 1 active subagent: Thread s1 (Working)");
  const t = lista(m);
  const andar = t.ambientes[0].projetos.find((p) => p.id === "p1");
  assert.deepEqual(andar.prs.map((x) => [x.texto, x.sala]), [
    ["#12 Abrir a porta · Open · watched · Checks not reported", "t1"],
    ["#14 Checar · Draft · Checks failed", "t2"],
    ["#13 Untitled pull request · Merged", "t4"],
  ]);
  assert.deepEqual(andar.agenda.map((x) => [x.texto, x.sala]), [["Backup · On · Next run in 5 min · Last run failed", "t1"], ["Untitled task · Off", null]]);
  assert.deepEqual(t.visitantes.map((v) => [v.texto, v.sala]), [["Guest waiting · 24 h link · Thread t1 · 3 min ago", "t1"], ["Guest waiting · 24 h link · a shared thread · now", null]]);
  for (const tipo of FERRAMENTAS) assert.ok(T.sensor.ferramenta[tipo], `tipo sem nome: ${tipo}`);
});

// ── Item 8: a demonstração ──────────────────────────────────────────────────────────────────────────

/** Uma volta inteira da demonstração, de 5 em 5 s, com o mundo de cada instante. */
async function voltaDaDemo(forma) {
  const { fonte, adaptadores } = adaptadoresDemo({ forma, agora: AGORA, comOTempo: true });
  const fontes = await partida(adaptadores, fonte);
  const livro = criarLivro();
  const instantes = [];
  for (let s = 0; s <= VOLTA_MS / 1000; s += 5) {
    const lido = await ler(adaptadores, fonte, fontes, { agora: AGORA + s * 1000 });
    instantes.push({ s, mundo: compor(lido.pedacos, { livro, agora: AGORA, fontes: lido.fontes }) });
  }
  return instantes;
}

test("demonstração: cada tipo da tabela aparece numa sala da forma real ao longo da volta, e a ferramenta inventada vira genérico", async () => {
  const instantes = await voltaDaDemo("real");
  for (const { s, mundo } of instantes) assert.deepEqual(validar(mundo), [], `segundo ${s}`);
  const vistos = new Set(instantes.flatMap(({ mundo }) => mundo.salas.filter((x) => x.ferramenta).map((x) => x.ferramenta.tipo)));
  assert.deepEqual(FERRAMENTAS.filter((t) => !vistos.has(t)), []);
  const inventada = instantes.flatMap(({ mundo }) => mundo.salas.map((x) => x.ferramenta)).filter((f) => f?.rotulo === FERRAMENTA_INVENTADA.rotulo);
  assert.ok(inventada.length > 0);
  assert.ok(inventada.every((f) => f.tipo === "generico"));
  assert.ok(!FERRAMENTAS.includes(FERRAMENTA_INVENTADA.tipo), "o tipo inventado não pode estar na lista do mundo");
  assert.equal(FERRAMENTAS_DA_DEMO.length, FERRAMENTAS.length + 1);
  // Sem o relógio, a forma real já mostra ferramentas nas salas que trabalham.
  const parado = compor(gerar({ forma: "real", agora: AGORA }).pedacos, { livro: criarLivro(), agora: AGORA });
  assert.ok(parado.salas.filter((x) => x.estado === "trabalhando" || x.estado === "precisa-de-voce").every((x) => x.ferramenta));
});

test("demonstração: as cenas 2, 3, 4 e 6 acontecem nos tempos do roteiro, e a volta se repete", async () => {
  const instantes = await voltaDaDemo("real");
  const em = (s) => instantes.find((i) => i.s === s).mundo;
  const C = CENAS_DO_SENSOR;
  // Cena 2: nascem juntas, em três provedores; concluem; saem.
  const irmas = (m) => m.salas.filter((x) => x.irmas);
  assert.equal(irmas(em(0)).length, 0);
  assert.deepEqual(irmas(em(C.irmas.nascem)).map((x) => [x.estado, x.modelo]), C.irmas.modelos.map((m) => ["trabalhando", m]));
  assert.ok(irmas(em(C.irmas.concluem)).every((x) => x.estado === "concluido"));
  assert.equal(irmas(em(C.irmas.saem)).length, 0);
  // Cena 3: com a sessão do Claude em 100%, as salas do Claude que trabalhavam param; no reset voltam.
  const doClaude = (m) => m.salas.filter((x) => x.provedor === "claude" && !x.irmas).map((x) => `${x.id}:${x.estado}`);
  const claude = (m) => m.provedores.find((p) => p.id === "claude").cota;
  assert.equal(claude(em(85)).usado, 1);
  assert.ok(doClaude(em(75)).some((x) => x.endsWith(":trabalhando")));
  assert.ok(!doClaude(em(85)).some((x) => x.endsWith(":trabalhando")), doClaude(em(85)).join(" "));
  assert.deepEqual(doClaude(em(C.cota.ate)), doClaude(em(75)));
  // Cena 4: o PR vigiado roda, falha, a sala acorda, passa, é mesclado (sai da doca como mesclado e sem vigia).
  const vigiado = (m) => m.projetos[0].prs.find((p) => p.id === "demo-pr-101");
  const sala = (m) => m.salas.find((x) => x.id === vigiado(m).sala);
  const linha = [0, 15, 25, 30, 45, 60].map((s) => [s, vigiado(em(s)).estado, vigiado(em(s)).checks, vigiado(em(s)).vigia, sala(em(s)).estado, sala(em(s)).ferramenta?.tipo ?? null]);
  assert.deepEqual(linha, [
    [0, "aberto", "rodando", true, "concluido", null],
    [15, "aberto", "falhou", true, "concluido", null],
    [25, "aberto", "falhou", true, "trabalhando", "pr"],
    [30, "aberto", "rodando", true, "trabalhando", "pr"],
    [45, "aberto", "passou", true, "trabalhando", "pr"],
    [60, "mesclado", "passou", false, "concluido", null],
  ]);
  // Cena 6: o visitante chega e vai embora.
  assert.deepEqual([0, C.visitante.de, C.visitante.ate - 5, C.visitante.ate].map((s) => em(s).voce.visitantes.length), [0, 1, 1, 0]);
  // Sala de máquinas: a primeira tarefa roda e volta.
  assert.deepEqual([0, 20, 35].map((s) => em(s).projetos[0].agenda.find((t) => t.id === "demo-tarefa-1").ultimo), ["ok", "rodando", "ok"]);
  // A volta se repete, e o mesmo instante lido duas vezes é o mesmo mundo.
  assert.deepEqual(em(VOLTA_MS / 1000), em(0));
  assert.deepEqual((await voltaDaDemo("real")).map((i) => i.mundo), instantes.map((i) => i.mundo));
});

test("demonstração: as formas têm doca, máquinas e visitante, a cheia passa dos tetos e o mundo corta", () => {
  const contar = (forma) => {
    const m = compor(gerar({ forma, agora: AGORA }).pedacos, { livro: criarLivro(), agora: AGORA });
    assert.deepEqual(validar(m), [], forma);
    return [m.projetos[0].prs.length, m.projetos[0].agenda.length, m.voce.visitantes.length, m.projetos[0].prs.filter((p) => !p.sala).length];
  };
  assert.deepEqual(contar("pequena"), [3, 2, 0, 0]);
  assert.deepEqual(contar("real"), [5, 4, 0, 1]);
  assert.deepEqual(contar("cheia"), [TETO_DE_PRS, TETO_DE_TAREFAS, 1, 1]);
  assert.equal(gerar({ forma: "cheia", agora: AGORA }).pedacos.prs.length, 14);
});

// ── Item 9: o teto de leitura do servidor ───────────────────────────────────────────────────────────

/** Leituras por minuto dos adaptadores do servidor contra um T3 na forma dada, em voltas de 10 s. */
async function custo(pedacos, minutos, { eventosPor = {} } = {}) {
  const relogio = { agora: AGORA };
  const fonte = fonteDoT3(pedacos, { eventosPor, relogio: () => relogio.agora });
  const { saida } = await voltas(fonte, minutos * 6, { relogio });
  return { saida, porMinuto: Array.from({ length: minutos }, (_, m) => saida.slice(m * 6, m * 6 + 6).flatMap((v) => v.chamadas)) };
}

test("teto de leitura: com a forma cheia, PRs, tarefas e eventos ficam no teto do contrato em cada minuto", async () => {
  const { pedacos } = gerar({ forma: "cheia", agora: AGORA });
  const { saida, porMinuto } = await custo(pedacos, 4);
  const salasCandidatas = new Set(pedacos.threads.filter((t) => !t.parentesco && (!t.encerrada || AGORA - Date.parse(t.atualizadaEm) <= 30 * MIN)).map((t) => t.id));
  const projetosComSala = new Set(pedacos.threads.filter((t) => !t.parentesco && (!t.encerrada || AGORA - Date.parse(t.encerradaEm) <= 24 * 60 * MIN)).map((t) => t.projeto));
  for (const v of saida) assert.ok(v.chamadas.filter((c) => c.nome === "list_thread_pull_requests").length <= PRS_POR_VOLTA);
  const medida = porMinuto.map((chamadas) => {
    const prsPorSala = {};
    for (const c of chamadas.filter((c) => c.nome === "list_thread_pull_requests")) prsPorSala[c.args.threadId] = (prsPorSala[c.args.threadId] ?? 0) + 1;
    const tarefasPorProjeto = {};
    for (const c of chamadas.filter((c) => c.nome === "list_scheduled_tasks")) tarefasPorProjeto[c.args.projectId] = (tarefasPorProjeto[c.args.projectId] ?? 0) + 1;
    return {
      prs: Object.values(prsPorSala).reduce((a, b) => a + b, 0),
      prsMaxPorSala: Math.max(0, ...Object.values(prsPorSala)),
      prsFora: Object.keys(prsPorSala).filter((id) => !salasCandidatas.has(id)).length,
      tarefas: Object.values(tarefasPorProjeto).reduce((a, b) => a + b, 0),
      tarefasMaxPorProjeto: Math.max(0, ...Object.values(tarefasPorProjeto)),
      tarefasFora: Object.keys(tarefasPorProjeto).filter((id) => !projetosComSala.has(id)).length,
      eventos: chamadas.filter((c) => c.nome.startsWith("eventos:")).length,
    };
  });
  for (const m of medida) {
    assert.ok(m.prs <= 6 * PRS_POR_VOLTA && m.prsMaxPorSala <= 1 && m.prsFora === 0, JSON.stringify(m));
    assert.ok(m.tarefas <= projetosComSala.size && m.tarefasMaxPorProjeto <= 1 && m.tarefasFora === 0, JSON.stringify(m));
    // Eventos no ritmo do T3 (30 s): o vigia de PR e os dois de visitante, 2 vezes por minuto cada.
    assert.ok(m.eventos <= 6, JSON.stringify(m));
  }
  // Nada redesenha se nada mudou: a hora de cada leitura fica fora do mundo.
  const livro = criarLivro();
  const mundos = saida.map((v) => compor(v.lido.pedacos, { livro, agora: v.agora, fontes: v.lido.fontes }));
  // Na partida a doca se enche em lotes de 8 (as 23 salas em 3 voltas); depois disso, a releitura de minuto
  // em minuto não muda nada.
  const enchendo = saida.findIndex((v) => v.chamadas.filter((c) => c.nome === "list_thread_pull_requests").length < PRS_POR_VOLTA);
  assert.equal(enchendo, Math.ceil(salasCandidatas.size / PRS_POR_VOLTA) - 1);
  for (let i = enchendo + 1; i < mundos.length; i++) assert.deepEqual(diferenca(mundos[i - 1], mundos[i]), [], `volta ${i}`);
  // O número medido (vai ao relatório).
  console.log(JSON.stringify({ salasCandidatas: salasCandidatas.size, projetosComSala: projetosComSala.size, medida }));
});

test("teto de leitura: o despertar de PR lê a sala na hora, sem passar das 8 da volta", async () => {
  const { pedacos } = gerar({ forma: "cheia", agora: AGORA });
  const alvo = pedacos.prs[0].thread;
  const eventosPor = { "pr.watch_wake": [] };
  const relogio = { agora: AGORA };
  const fonte = fonteDoT3(pedacos, { eventosPor, relogio: () => relogio.agora });
  const guardado = new Map();
  await voltas(fonte, 2, { relogio, guardado });
  eventosPor["pr.watch_wake"].push({ eventId: "w", name: "pr.watch_wake", timestamp: iso(AGORA), data: { threadId: alvo, pullRequests: [], outcome: "failed", summary: "", watchEnded: false } });
  const { saida } = await voltas(fonte, 2, { relogio, guardado, inicio: AGORA + 30_000 });
  const lidasNaVolta = saida[0].chamadas.filter((c) => c.nome === "list_thread_pull_requests").map((c) => c.args.threadId);
  assert.ok(lidasNaVolta.includes(alvo), "a sala acordada não foi lida na volta do evento");
  assert.ok(lidasNaVolta.length <= PRS_POR_VOLTA);
});

test("o cliente lê PRs, tarefas e só os três eventos, nunca outro método", async () => {
  assert.equal(permitido("list_thread_pull_requests", {}), true);
  assert.equal(permitido("list_scheduled_tasks", {}), true);
  for (const nome of ["schedule_task", "delete_scheduled_task", "run_scheduled_task_now", "pull_request_merge", "watch_pull_request", "pull_request_read", "ci_rerun"]) assert.equal(permitido(nome, {}), false, nome);
  assert.deepEqual(EVENTOS, ["pr.watch_wake", "thread.guest_request", "thread.guest_request_resolved"]);
  assert.ok(Object.keys(LEITURA).every((n) => !/schedule_task$|merge|update|send|delete/.test(n)));
  const vistos = [];
  const cliente = criarCliente({
    token: "token-que-nao-aparece",
    fetch: async (_url, pedido) => {
      vistos.push({ cabecalhos: pedido.headers, corpo: JSON.parse(pedido.body) });
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { events: [], cursor: "c.1", truncated: false, hasMore: false, nextPollMs: 30_000 } }), { headers: { "content-type": "application/json" } });
    },
  });
  await assert.rejects(cliente.eventos("thread.needs_input"), /event thread.needs_input is not on the read list/);
  assert.equal(vistos.length, 0, "a recusa acontece antes de qualquer pedido de rede");
  const r = await cliente.eventos("pr.watch_wake", { cursor: "c.0", args: { includeSubagentChildren: true } });
  assert.equal(r.cursor, "c.1");
  assert.equal(vistos[0].corpo.method, "events/poll");
  assert.equal(vistos[0].corpo.params.name, "pr.watch_wake");
  assert.equal(vistos[0].cabecalhos["mcp-protocol-version"], "2026-07-28");
  assert.ok(vistos[0].corpo.params._meta["io.modelcontextprotocol/clientCapabilities"].extensions["io.modelcontextprotocol/events"]);
  assert.equal(vistos[0].cabecalhos.origin, undefined);
});

test("as fontes novas têm nome na tabela, na demonstração e no T3, com os mesmos ids", () => {
  const ids = ADAPTADORES_SENSOR.map((a) => a.id);
  assert.deepEqual(ids, ["prs", "agenda", "visitantes"]);
  const daDemo = adaptadoresDemo().adaptadores.map((a) => a.id);
  for (const id of ids) {
    assert.ok(T.fonte[id], id);
    assert.ok(daDemo.includes(id), id);
  }
  assert.equal(prs.id, "prs");
  assert.equal(agenda.cadaMs, 60_000);
});
