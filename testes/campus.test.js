// Marco 4, dados: vínculos e alarmes, leitura opcional por máquina, arquivo do prédio, livro dos prédios,
// diferença só do que a cena desenha. Respostas feitas à mão, com nomes inventados.

import assert from "node:assert/strict";
import test from "node:test";

import { ler, partida } from "../adaptadores/contrato.js";
import { AMBIENTES_DA_DEMO, CENAS_DO_CAMPUS, FORMAS, VOLTA_MS, adaptadoresDemo, gerar, viagemDaCena1 } from "../adaptadores/demo/gerador.js";
import { ADAPTADORES_T3 } from "../adaptadores/t3/adaptadores.js";
import { LEITURA, criarCliente, permitido } from "../adaptadores/t3/cliente.js";
import { motivoCurto } from "../adaptadores/t3/mapear.js";
import { ADAPTADORES_SENSOR } from "../adaptadores/t3/sensor.js";
import { vinculados, telaDoAmbiente } from "../adaptadores/t3/vinculados.js";
import { argumentos } from "../servidor/campus.mjs";
import { lerTela } from "../adaptadores/t3/tela.js";
import { JANELA_RECENTE_MS, TETO_DE_SALAS, TETO_DO_ARQUIVO, compor, diferenca, noAndar, validar } from "../nucleo/mundo.js";
import { criarLivro } from "../nucleo/registro.js";
import { lista } from "../nucleo/texto.js";

const AGORA = Date.UTC(2026, 0, 15, 15, 0, 0);
const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;
const iso = (t) => new Date(t).toISOString();

// ---------------------------------------------------------------------------------------------------------------
// Uma fonte do T3 feita à mão: uma máquina local e quatro vinculadas. Responde a tudo o que o T3 responde a uma
// sessão de leitura, inclusive conversas de outra máquina (o T3 responde, medido em 10/12): é o Campus que não pede.

const LOCAL = "env-casa";
const maquina = (cpu, livre, pressao = {}) => ({ pressure: { memory: "none", cpu: "none", io: "none", disk: "none", ...pressao }, cpuCount: 8, cpuUsedPercent: cpu, memoryAvailableGb: livre, memoryTotalGb: 16, diskFreeGb: 200 });
function fonteDoCampus({ cargas = {}, links = null, falhaNaLeitura = new Set() } = {}) {
  const chamadas = [];
  const ambientes = {
    [LOCAL]: { environmentId: LOCAL, label: "Kestrel Desk", machine: maquina(12, 9) },
    "env-norte": { environmentId: "env-norte", label: "Heron Laptop", machine: maquina(30, 2, { memory: "high" }) },
    "env-leste": { environmentId: "env-leste", label: "Ibis Tower", machine: maquina(5, 12) },
    "env-oeste": { environmentId: "env-oeste", label: "Plover Box" },
  };
  for (const [id, m] of Object.entries(cargas)) ambientes[id] = { ...ambientes[id], machine: m };
  const vinculos = links ?? [
    { environmentId: "env-norte", label: "Heron Laptop", status: "reachable", access: "full-access", expiresAt: iso(AGORA + 27 * DIA), lastError: null },
    { environmentId: "env-leste", label: "Ibis Tower", status: "reachable", access: "approval-required", expiresAt: iso(AGORA + 3 * HORA), lastError: null },
    { environmentId: "env-oeste", label: "Plover Box", status: "reachable", access: "full-access", expiresAt: null, lastError: null },
    { environmentId: "env-sul", label: "Wren Server", status: "unreachable", access: "full-access", expiresAt: iso(AGORA + 9 * DIA), lastError: "Wren Server did not answer at https://relay-0000.example.invalid, https://wren.tailnet-fake.ts.net:9443. It may be offline or asleep." },
  ];
  const threads = (amb) => [
    { threadId: `${amb}-t1`, projectId: `${amb}-p1`, title: "Sorting fix", status: "running", settled: false, providerInstanceId: "claudeAgent", model: "claude-opus-5-5", createdAt: iso(AGORA - HORA), updatedAt: iso(AGORA - MIN) },
    { threadId: `${amb}-t2`, projectId: `${amb}-p1`, title: "Old chore", status: "completed", settled: true, settledAt: iso(AGORA - 3 * DIA), providerInstanceId: "claudeAgent", model: "claude-opus-5-5", createdAt: iso(AGORA - 4 * DIA), updatedAt: iso(AGORA - 3 * DIA) },
  ];
  const responder = (nome, args) => {
    const amb = args.environmentId ?? LOCAL;
    if (nome === "t3_environment_read") {
      if (falhaNaLeitura.has(amb)) throw new Error("t3_environment_read failed: orchestration_error");
      if (!ambientes[amb]) throw new Error("t3_environment_read failed: orchestration_error");
      return ambientes[amb];
    }
    if (nome === "t3_environment_links") return { environmentId: LOCAL, links: vinculos };
    if (nome === "t3_project_list") return { projects: [{ id: `${amb}-p1`, title: "Comet" }] };
    if (nome === "t3_thread_list") return { threads: threads(amb).filter((t) => args.settled === undefined || t.settled === args.settled), nextCursor: null };
    if (nome === "t3_thread_read") return { thread: { threadId: args.threadId, pendingRequestCount: 0, status: "running" }, items: [] };
    if (nome === "orchestrator_capabilities") return { providers: [{ providerInstanceId: "claudeAgent", displayName: "Claude", models: [{ id: "claude-opus-5-5" }] }] };
    if (nome === "list_thread_pull_requests") return { pullRequests: [] };
    if (nome === "list_scheduled_tasks") return { tasks: [] };
    if (nome === "t3_pending_request") return args.action === "list" ? { requests: [] } : { questions: [] };
    throw new Error(`ferramenta que a fonte de teste não conhece: ${nome}`);
  };
  return {
    chamadas,
    async chamar(nome, args = {}) {
      chamadas.push({ nome, args });
      return structuredClone(responder(nome, args));
    },
    async eventos(nome, { cursor } = {}) {
      chamadas.push({ nome: `events/poll ${nome}`, args: { cursor } });
      return { events: [], cursor: "c.1", truncated: false, nextPollMs: 30_000 };
    },
  };
}

const TODOS = [...ADAPTADORES_T3, ...ADAPTADORES_SENSOR];
async function lerCampus(fonte, { livro = criarLivro(), agora = AGORA, guardado = new Map(), adaptadores = TODOS } = {}) {
  const fontes = await partida(adaptadores, fonte);
  const lido = await ler(adaptadores, fonte, fontes, { guardado, agora });
  return compor(lido.pedacos, { livro, agora, fontes: lido.fontes });
}

// ---------------------------------------------------------------------------------------------------------------
// Item 1: vínculos e alarmes.

test("vínculos: cada ambiente vinculado é um prédio com a ponte (acesso, prazo), o alcance, o alarme e conversas não lidas", async () => {
  const fonte = fonteDoCampus();
  const mundo = await lerCampus(fonte);
  assert.deepEqual(validar(mundo), []);
  const a = Object.fromEntries(mundo.ambientes.map((x) => [x.id, x]));
  assert.deepEqual(Object.keys(a).sort(), [LOCAL, "env-leste", "env-norte", "env-oeste", "env-sul"]);
  // O local: sem ponte, conversas lidas.
  assert.deepEqual([a[LOCAL].local, a[LOCAL].vinculo, a[LOCAL].conversasLidas, a[LOCAL].alarme], [true, null, true, null]);
  // Alcançável com pressão de memória: alarme de memória, ponte de acesso total que vence em 27 dias.
  assert.deepEqual(a["env-norte"].vinculo, { acesso: "full-access", expiraEm: AGORA + 27 * DIA, erro: null });
  assert.equal(a["env-norte"].alarme, "memoria");
  assert.equal(a["env-norte"].alcancavel, true);
  assert.ok(a["env-norte"].carga && a["env-norte"].carga.cpu === 0.3);
  // Pede aprovação, sem pressão.
  assert.deepEqual([a["env-leste"].vinculo.acesso, a["env-leste"].alarme], ["approval-required", null]);
  // Respondeu sem o bloco da máquina: alcançável, sem carga e sem alarme.
  assert.deepEqual([a["env-oeste"].alcancavel, a["env-oeste"].carga, a["env-oeste"].alarme, a["env-oeste"].vinculo.expiraEm], [true, null, null, null]);
  // Fora de alcance: de pé, sem carga, com o motivo curto e sem endereço nenhum.
  assert.equal(a["env-sul"].alcancavel, false);
  assert.equal(a["env-sul"].carga, null);
  assert.equal(a["env-sul"].vinculo.erro, "Wren Server did not answer.");
  assert.doesNotMatch(JSON.stringify(mundo.ambientes), /https?:|ts\.net|relay-0000/);
  // Toda máquina que não é a local: conversas não lidas.
  for (const x of mundo.ambientes) assert.equal(x.conversasLidas, x.local, x.id);
  // Fora de alcance não é lido (nenhuma chamada para env-sul).
  assert.ok(!fonte.chamadas.some((c) => c.args.environmentId === "env-sul"));
});

test("vínculos: a ponte diz que alcança mas a leitura falha: fora de alcance, com o motivo da leitura", async () => {
  const mundo = await lerCampus(fonteDoCampus({ falhaNaLeitura: new Set(["env-leste"]) }));
  const leste = mundo.ambientes.find((x) => x.id === "env-leste");
  assert.deepEqual([leste.alcancavel, leste.carga, leste.vinculo.acesso], [false, null, "approval-required"]);
  assert.equal(leste.vinculo.erro, "t3_environment_read failed: orchestration_error");
  // Fora de alcance sem erro nenhum do T3: o motivo diz isso, em vez de vazio.
  const semErro = await lerCampus(fonteDoCampus({ links: [{ environmentId: "env-sul", label: "Wren Server", status: "unreachable", access: "full-access", expiresAt: null, lastError: null }] }));
  assert.equal(semErro.ambientes.find((x) => x.id === "env-sul").vinculo.erro, "T3 lists the link as unreachable, with no error");
  assert.deepEqual(validar(semErro), []);
});

test("alarme: o tipo da pressão; mais de uma vira 'varios'; nível qualquer diferente de none conta; tipo desconhecido é genérico", async () => {
  const comPressao = async (pressao) => {
    const mundo = await lerCampus(fonteDoCampus({ cargas: { "env-leste": maquina(5, 12, pressao) } }), { adaptadores: [ADAPTADORES_T3[0]] });
    return { alarme: mundo.ambientes.find((x) => x.id === "env-leste").alarme, genericos: mundo.genericos, problemas: validar(mundo) };
  };
  assert.equal((await comPressao({})).alarme, null);
  assert.equal((await comPressao({ cpu: "some" })).alarme, "cpu");
  assert.equal((await comPressao({ disk: "critical" })).alarme, "disco");
  assert.equal((await comPressao({ io: "high" })).alarme, "es");
  assert.equal((await comPressao({ memory: "moderate", cpu: "high" })).alarme, "varios");
  const estranho = await comPressao({ thermal: "high" });
  assert.equal(estranho.alarme, null, "pressão que o mundo não conhece não acende um alarme de tipo inventado");
  assert.deepEqual(estranho.genericos, [{ tipo: "alarme", rotulo: "thermal", onde: "env-leste" }]);
  assert.equal((await comPressao({ thermal: "high", io: "high" })).alarme, "varios");
  for (const p of [{}, { thermal: "x" }, { memory: "y", cpu: "z" }]) assert.deepEqual((await comPressao(p)).problemas, []);
});

// ---------------------------------------------------------------------------------------------------------------
// Item 2: leitura opcional por máquina.

const LEITURA_DO_MARCO_3 = {
  t3_environment_read: null,
  t3_environment_links: null,
  t3_project_list: null,
  t3_thread_list: null,
  t3_thread_read: null,
  orchestrator_capabilities: null,
  t3_pending_request: ["list", "read"],
  list_thread_pull_requests: null,
  list_scheduled_tasks: null,
};

test("leitura opcional por máquina: em várias voltas, com a tela de cada sala, só o estado da máquina leva environmentId", async () => {
  assert.deepEqual(LEITURA, LEITURA_DO_MARCO_3, "a lista de leitura do cliente mudou");
  const fonte = fonteDoCampus();
  const livro = criarLivro();
  const guardado = new Map();
  let mundo;
  // Seis voltas de 10 s e mais duas depois de um minuto: as leituras de minuto em minuto entram também.
  for (const t of [0, 10, 20, 30, 40, 50, 61, 125].map((s) => AGORA + s * 1000)) mundo = await lerCampus(fonte, { livro, guardado, agora: t });
  for (const s of noAndar(mundo)) await lerTela(fonte, s.id, { nivel: "conteudo", pedidoDe: s.id });
  const deFora = fonte.chamadas.filter((c) => c.args && Object.hasOwn(c.args, "environmentId"));
  assert.ok(deFora.length > 0, "a prova não exercitou a leitura de outra máquina");
  assert.deepEqual([...new Set(deFora.map((c) => c.nome))], ["t3_environment_read"]);
  // Nenhuma conversa, projeto, PR, tarefa ou pedido veio de outra máquina.
  const nomes = new Set(fonte.chamadas.map((c) => c.nome));
  for (const n of ["t3_thread_list", "t3_thread_read", "t3_project_list", "list_thread_pull_requests", "list_scheduled_tasks"]) assert.ok(nomes.has(n), `a prova não exercitou ${n}`);
  assert.ok(noAndar(mundo).every((s) => s.ambiente === LOCAL));
});

test("o cliente recusa, antes da rede, conversa, projeto, PR, tarefa ou pedido com environmentId; o estado da máquina passa", async () => {
  for (const [nome, args] of [
    ["t3_thread_list", { allProjects: true }],
    ["t3_thread_read", { threadId: "x" }],
    ["t3_project_list", {}],
    ["list_thread_pull_requests", { threadId: "x" }],
    ["list_scheduled_tasks", { projectId: "p" }],
    ["t3_pending_request", { action: "list", threadId: "x" }],
    ["t3_environment_links", {}],
  ]) {
    assert.equal(permitido(nome, args), true, `${nome} local`);
    assert.equal(permitido(nome, { ...args, environmentId: "env-norte" }), false, `${nome} de outra máquina`);
  }
  assert.equal(permitido("t3_environment_read", { environmentId: "env-norte" }), true);
  let pedidos = 0;
  const cliente = criarCliente({ token: "t", fetch: async () => (pedidos++, new Response("{}")) });
  await assert.rejects(cliente.chamar("t3_thread_list", { allProjects: true, environmentId: "env-norte" }), /from another environment is not on the read list/);
  assert.equal(pedidos, 0);
});

// ---------------------------------------------------------------------------------------------------------------
// Item 3: o arquivo do prédio, com o relógio andando.

const base = (threads, extra = {}) => ({
  ambientes: [{ id: "a1", nome: "Kestrel Desk", local: true, conversasLidas: true }],
  projetos: [{ id: "p1", ambiente: "a1", nome: "Comet" }],
  provedores: [{ id: "x", nome: "X", modelos: [{ id: "m1", nome: "One", niveis: [] }] }],
  threads,
  ...extra,
});
const th = (id, mais = {}) => ({ id, projeto: "p1", nome: `Thread ${id}`, situacao: "trabalhando", encerrada: false, provedor: "x", modelo: "m1", parentesco: null, atualizadaEm: iso(AGORA - HORA), ...mais });
const encerrada = (id, quando) => th(id, { situacao: "concluido", encerrada: true, encerradaEm: iso(quando), atualizadaEm: iso(quando) });
const vagaDe = (mundo, id) => noAndar(mundo).find((s) => s.id === id)?.vaga;

test("arquivo: a encerrada fica no andar por 24 h, depois vai para o arquivo (sem sair do mundo) e, ao acordar, volta à mesma vaga", () => {
  const livro = criarLivro();
  const vivas = ["a", "b", "c", "d"].map((id) => th(id));
  let agora = AGORA;
  const m0 = compor(base(vivas), { livro, agora });
  const vagaB = vagaDe(m0, "b");
  // b encerra agora: fica no andar, na mesma vaga.
  const fim = agora;
  agora += 23 * HORA;
  const m1 = compor(base([...vivas.filter((t) => t.id !== "b"), encerrada("b", fim)]), { livro, agora });
  assert.equal(vagaDe(m1, "b"), vagaB);
  assert.equal(m1.projetos[0].arquivo, 0);
  // Passou da janela de 24 h: arquivo, com a contagem, ainda no mundo, sem vaga.
  agora = fim + JANELA_RECENTE_MS + MIN;
  const m2 = compor(base([...vivas.filter((t) => t.id !== "b"), encerrada("b", fim)]), { livro, agora });
  const b2 = m2.salas.find((s) => s.id === "b");
  assert.deepEqual([b2?.arquivada, b2?.vaga, m2.projetos[0].arquivo, m2.projetos[0].salas], [true, null, 1, 3]);
  assert.deepEqual(validar(m2), []);
  assert.deepEqual(diferenca(m1, m2).filter((d) => d.id === "b").map((d) => d.campos), [["vaga", "arquivada"]]);
  // Chega uma sala nova enquanto b está no arquivo: não toma a vaga de b.
  agora += HORA;
  const m3 = compor(base([...vivas.filter((t) => t.id !== "b"), encerrada("b", fim), th("0-nova")]), { livro, agora });
  assert.notEqual(vagaDe(m3, "0-nova"), vagaB);
  // b acorda: volta para a vaga dela; ninguém mais se mexe.
  agora += HORA;
  const m4 = compor(base([...vivas, th("0-nova")]), { livro, agora });
  assert.equal(vagaDe(m4, "b"), vagaB);
  for (const s of noAndar(m3)) assert.equal(vagaDe(m4, s.id), s.vaga, `${s.id} mudou de lugar`);
  assert.equal(m4.projetos[0].arquivo, 0);
  assert.deepEqual(validar(m4), []);
});

test("arquivo: além do teto de 24 vão para o arquivo as encerradas mais antigas; a lista leva as mais recentes até o teto dela", () => {
  const livro = criarLivro();
  const threads = [];
  for (let i = 0; i < 20; i++) threads.push(th(`viva${String(i).padStart(2, "0")}`));
  for (let i = 0; i < 70; i++) threads.push(encerrada(`fim${String(i).padStart(2, "0")}`, AGORA - (i + 1) * 10 * MIN));
  const mundo = compor(base(threads), { livro, agora: AGORA });
  assert.equal(noAndar(mundo).length, TETO_DE_SALAS);
  assert.deepEqual(noAndar(mundo).filter((s) => s.estado === "encerrada").map((s) => s.id), ["fim00", "fim01", "fim02", "fim03"]);
  assert.equal(mundo.projetos[0].arquivo, 66);
  const arquivadas = mundo.salas.filter((s) => s.arquivada);
  assert.equal(arquivadas.length, TETO_DO_ARQUIVO);
  assert.equal(arquivadas[0].id, "fim04", "a mais recente do arquivo primeiro");
  assert.deepEqual(validar(mundo), []);
  // A lista em texto: contagem de todas, as listadas pelo nome e "and N more".
  const andar = lista(mundo).ambientes[0].projetos[0];
  assert.equal(andar.arquivo.total, 66);
  assert.equal(andar.arquivo.salas.length, TETO_DO_ARQUIVO);
  assert.equal(andar.arquivo.mais, 66 - TETO_DO_ARQUIVO);
  assert.equal(andar.salas.length, TETO_DE_SALAS);
});

test("arquivo: com o andar cheio até o teto, quem chega pega a vaga lembrada (o andar não cresce sem fim)", () => {
  const livro = criarLivro();
  const vivas = Array.from({ length: 3 }, (_, i) => th(`v${i}`));
  compor(base([...vivas, th("velha")]), { livro, agora: AGORA, tetoDeSalas: 4 });
  // "velha" vai para o arquivo; com o teto de 4 e três vivas, a nova só tem a vaga dela abaixo do teto.
  const depois = compor(base([...vivas, encerrada("velha", AGORA - 2 * DIA), th("nova")]), { livro, agora: AGORA, tetoDeSalas: 4 });
  assert.equal(vagaDe(depois, "nova"), 3);
  assert.ok(Math.max(...noAndar(depois).map((s) => s.vaga)) < 4);
  // Sumiu da fonte (arquivada ou apagada lá): a vaga não é lembrada.
  const livro2 = criarLivro();
  compor(base([th("x"), th("y")]), { livro: livro2, agora: AGORA });
  const m = compor(base([th("y"), th("z")]), { livro: livro2, agora: AGORA });
  assert.equal(vagaDe(m, "z"), 0);
  assert.deepEqual(Object.keys(livro2.exportar().grupos["sala:p1"].ultimas), []);
});

test("arquivo: a sala que muda de andar guarda a vaga do andar de onde saiu e volta para ela", () => {
  const livro = criarLivro();
  const extra = { projetos: [{ id: "p1", ambiente: "a1", nome: "Comet" }, { id: "p2", ambiente: "a1", nome: "Tide" }] };
  const threads = ["a", "b", "c"].map((id) => th(id));
  const m0 = compor(base(threads, extra), { livro, agora: AGORA });
  const fora = compor(base([...threads.filter((t) => t.id !== "b"), th("b", { projeto: "p2" }), th("d")], extra), { livro, agora: AGORA });
  assert.equal(noAndar(fora).find((s) => s.id === "b").projeto, "p2");
  assert.notEqual(vagaDe(fora, "d"), vagaDe(m0, "b"));
  // Fora do andar, a sala não segura vaga nele (só a lembrança): ninguém ocupa duas vagas em dois andares.
  assert.deepEqual(livro.ocupantes("sala:p1").sort(), ["a", "c", "d"]);
  assert.deepEqual(livro.ocupantes("sala:p2"), ["b"]);
  const volta = compor(base([...threads, th("d")], extra), { livro, agora: AGORA });
  assert.equal(vagaDe(volta, "b"), vagaDe(m0, "b"));
  assert.deepEqual(validar(volta), []);
});

// ---------------------------------------------------------------------------------------------------------------
// Item 4: o livro dos prédios.

test("livro dos prédios: a posição no campus é a do livro, estável entre execuções; ambiente novo entra sem mover os outros", () => {
  const amb = (id, local = false) => ({ id, nome: id, local });
  const pedacos = (ambientes) => ({ ambientes, projetos: [], threads: [] });
  const vagas = (m) => Object.fromEntries(m.ambientes.map((a) => [a.id, a.vaga]));
  const livro = criarLivro();
  const primeiro = vagas(compor(pedacos([amb("env-z"), amb("env-b"), amb("env-m", true)]), { livro, agora: AGORA }));
  // O local primeiro, depois em ordem de id.
  assert.deepEqual(primeiro, { "env-m": 0, "env-b": 1, "env-z": 2 });
  // Outra execução, com o livro salvo e a lista em outra ordem: o mesmo campus.
  const salvo = livro.exportar();
  const livro2 = criarLivro(salvo);
  assert.deepEqual(vagas(compor(pedacos([amb("env-m", true), amb("env-z"), amb("env-b")]), { livro: livro2, agora: AGORA })), primeiro);
  // Entra um ambiente com id menor que todos: pega a próxima vaga, ninguém se mexe.
  const com = vagas(compor(pedacos([amb("env-a"), amb("env-m", true), amb("env-z"), amb("env-b")]), { livro: livro2, agora: AGORA }));
  assert.deepEqual(com, { ...primeiro, "env-a": 3 });
  // Um some e volta: o mesmo lugar (a vaga de prédio nunca é solta).
  compor(pedacos([amb("env-m", true), amb("env-a")]), { livro: livro2, agora: AGORA });
  const voltou = vagas(compor(pedacos([amb("env-m", true), amb("env-a"), amb("env-z"), amb("env-b"), amb("env-novo")]), { livro: livro2, agora: AGORA }));
  assert.deepEqual(voltou, { ...com, "env-novo": 4 });
});

// ---------------------------------------------------------------------------------------------------------------
// Item 7: a diferença conta só o que a cena desenha.

test("diferença do prédio: carga dentro da mesma faixa de alarme não muda nada; alarme, ponte, alcance e prazo dito mudam", () => {
  const amb = (mais = {}) => ({ id: "a2", nome: "Heron Laptop", local: false, alcancavel: true, conversasLidas: false, carga: { cpu: 0.2, memoria: 0.5, pressao: [] }, vinculo: { acesso: "full-access", expiraEm: AGORA + 27 * DIA, erro: null }, ...mais });
  const mundo = (a, agora = AGORA) => compor({ ambientes: [{ id: "a1", nome: "Kestrel Desk", local: true, conversasLidas: true }, a], projetos: [], threads: [] }, { livro: criarLivro(), agora });
  const so = (antes, depois) => diferenca(antes, depois).filter((d) => d.tipo === "ambiente").map((d) => d.campos.join(","));
  const m0 = mundo(amb());
  assert.deepEqual(so(m0, mundo(amb({ carga: { cpu: 0.9, memoria: 0.8, pressao: [] } }))), [], "carga crua redesenhou");
  const comAlarme = mundo(amb({ carga: { cpu: 0.9, memoria: 0.95, pressao: [{ tipo: "memoria", nivel: "high" }] } }));
  assert.deepEqual(so(m0, comAlarme), ["alarme"]);
  assert.deepEqual(so(comAlarme, mundo(amb({ carga: { cpu: 0.3, memoria: 0.97, pressao: [{ tipo: "memoria", nivel: "critical" }] } }))), [], "nível dentro do mesmo alarme redesenhou");
  assert.deepEqual(so(m0, mundo(amb({ alcancavel: false, carga: null, vinculo: { acesso: "full-access", expiraEm: AGORA + 27 * DIA, erro: "Heron Laptop did not answer." } }))), ["alcancavel,vinculo"]);
  // O prazo da ponte: muda quando o que o texto diz muda, não a cada minuto.
  assert.deepEqual(so(m0, mundo(amb(), AGORA + 5 * MIN)), []);
  assert.deepEqual(so(m0, mundo(amb(), AGORA + 2 * DIA)), ["vinculo"]);
  assert.deepEqual(so(m0, mundo(amb({ atualizando: { ate: AGORA + 20_000 } }))), ["atualizando"]);
});

test("diferença: quem atravessa a ponte e quem vai para o arquivo é mudança; nada mais muda", () => {
  const livro = criarLivro();
  const p = { ambientes: [{ id: "a1", nome: "A", local: true, conversasLidas: true }, { id: "a2", nome: "B", conversasLidas: true }], projetos: [{ id: "p1", ambiente: "a1", nome: "P" }], threads: [th("t1")] };
  const m0 = compor(p, { livro, agora: AGORA });
  const m1 = compor({ ...p, passagens: [{ sala: "t1", de: "a1", para: "a2", desde: iso(AGORA) }] }, { livro, agora: AGORA });
  assert.deepEqual(diferenca(m0, m1), [{ tipo: "passagens", o: "mudou" }]);
  assert.deepEqual(m1.passagens, [{ sala: "t1", de: "a1", para: "a2", desde: AGORA }]);
  assert.deepEqual(diferenca(m1, compor({ ...p, passagens: [{ sala: "t1", de: "a1", para: "a2", desde: iso(AGORA) }] }, { livro, agora: AGORA })), []);
  // Passagem de sala que não existe, ou para o mesmo prédio, não entra.
  const torta = compor({ ...p, passagens: [{ sala: "nada", de: "a1", para: "a2" }, { sala: "t1", de: "a1", para: "a1" }] }, { livro, agora: AGORA });
  assert.deepEqual(torta.passagens, []);
});

// ---------------------------------------------------------------------------------------------------------------
// Item 6: a demonstração do campus.


const mundoDaForma = (forma) => {
  const g = gerar({ forma, agora: AGORA });
  return compor(g.pedacos, { livro: criarLivro(), agora: g.agora });
};

test("demonstração: real e cheia têm 3 prédios (local; vinculado com alarme de memória; fora de alcance), pontes, todos com andares", () => {
  for (const forma of ["real", "cheia"]) {
    const mundo = mundoDaForma(forma);
    assert.deepEqual(validar(mundo), [], forma);
    const [local, perto, longe] = [...mundo.ambientes].sort((a, b) => a.vaga - b.vaga);
    assert.deepEqual([local.local, local.vinculo, local.alarme], [true, null, null], forma);
    assert.deepEqual([perto.alcancavel, perto.alarme, perto.vinculo.acesso, perto.vinculo.expiraEm > AGORA], [true, "memoria", "approval-required", true], forma);
    assert.deepEqual([longe.alcancavel, longe.carga, typeof longe.vinculo.erro], [false, null, "string"], forma);
    // Na demonstração todo prédio tem andar com sala (e as conversas "lidas").
    for (const a of mundo.ambientes) {
      assert.equal(a.conversasLidas, true, `${forma} ${a.id}`);
      assert.ok(mundo.projetos.some((p) => p.ambiente === a.id && p.salas > 0), `${forma}: ${a.nome} sem andar`);
    }
    assert.ok(AMBIENTES_DA_DEMO.includes(local.nome) && AMBIENTES_DA_DEMO.includes(perto.nome) && AMBIENTES_DA_DEMO.includes(longe.nome), "nome de prédio fora da lista inventada");
  }
  // O arquivo com salas, na real.
  const real = mundoDaForma("real");
  assert.equal(real.salas.filter((s) => s.arquivada).length, 12);
});

test("demonstração: a forma campus é o pior caso: 6 prédios × 24 salas, 96 subagentes no andar mais cheio, todos os alarmes, arquivo", () => {
  const mundo = mundoDaForma("campus");
  assert.deepEqual(validar(mundo), []);
  assert.equal(mundo.ambientes.length, 6);
  for (const a of mundo.ambientes) {
    const andares = mundo.projetos.filter((p) => p.ambiente === a.id && p.salas > 0);
    assert.deepEqual(andares.map((p) => [p.salas, p.arquivo]), [[24, 6]], a.nome);
    assert.equal(a.conversasLidas, true);
  }
  const porAndar = mundo.projetos.map((p) => noAndar(mundo).filter((s) => s.projeto === p.id).reduce((n, s) => n + s.estagiarios.length, 0));
  assert.equal(Math.max(...porAndar), 96);
  assert.ok(noAndar(mundo).filter((s) => s.projeto === "proj-001").every((s) => s.estagiarios.length === FORMAS.campus.subagentesNoCheio));
  assert.deepEqual([...new Set(mundo.ambientes.map((a) => a.alarme).filter(Boolean))].sort(), ["cpu", "disco", "es", "memoria", "varios"]);
  assert.equal(mundo.ambientes.filter((a) => !a.alcancavel).length, 1);
  assert.equal(mundo.ambientes.filter((a) => a.vinculo).length, 5);
  assert.deepEqual(gerar({ forma: "campus", agora: AGORA }), gerar({ forma: "campus", agora: AGORA }));
  assert.notDeepEqual(gerar({ forma: "campus", agora: AGORA, semente: 8 }).pedacos.ambientes, gerar({ forma: "campus", agora: AGORA }).pedacos.ambientes);
});

async function voltaDoCampus(forma, { cenasDoCampus, passoS = 1, voltas = 1 } = {}) {
  // Sem a chave (undefined), como as provas do marco 3 chamam.
  const { fonte, adaptadores } = adaptadoresDemo({ forma, agora: AGORA, comOTempo: true, ...(cenasDoCampus === undefined ? {} : { cenasDoCampus }) });
  const fontes = await partida(adaptadores, fonte);
  const livro = criarLivro();
  const instantes = [];
  for (let s = 0; s < (voltas * VOLTA_MS) / 1000; s += passoS) {
    const lido = await ler(adaptadores, fonte, fontes, { agora: AGORA + s * 1000 });
    instantes.push({ s, mundo: compor(lido.pedacos, { livro, agora: AGORA, fontes: lido.fontes }) });
  }
  return { instantes, viagem: viagemDaCena1(fonte.pedacos) };
}

for (const forma of ["real", "campus"]) {
  test(`demonstração (${forma}): cena 1, a sala atravessa a ponte nos tempos do roteiro e volta para a mesma vaga`, async () => {
    const { instantes, viagem } = await voltaDoCampus(forma, { cenasDoCampus: true });
    assert.ok(viagem, "a forma não tem quem viaje");
    const { ida, volta } = CENAS_DO_CAMPUS.passagem;
    const salaEm = (m) => noAndar(m).find((x) => x.id === viagem.sala);
    const casa = salaEm(instantes[0].mundo);
    for (const { s, mundo } of instantes) {
      assert.deepEqual(validar(mundo), [], `segundo ${s}`);
      const sala = salaEm(mundo);
      const naIda = s >= ida[0] && s < ida[1];
      const naVolta = s >= volta[0] && s < volta[1];
      const fora = s >= ida[1] && s < volta[1];
      assert.deepEqual(mundo.passagens.map((p) => [p.sala, p.de, p.para]), naIda ? [[viagem.sala, viagem.de, viagem.para]] : naVolta ? [[viagem.sala, viagem.para, viagem.de]] : [], `passagens no segundo ${s}`);
      assert.equal(sala.ambiente, fora ? viagem.para : viagem.de, `prédio da sala no segundo ${s}`);
      if (!fora) assert.deepEqual([sala.projeto, sala.vaga], [casa.projeto, casa.vaga], `a sala não voltou à vaga dela no segundo ${s}`);
      // `desde` conta do agora do mundo (o relógio da demonstração fica parado no começo): o tempo já andado.
      for (const p of mundo.passagens) assert.equal(mundo.agora - p.desde, (s - (naIda ? ida[0] : volta[0])) * 1000);
    }
  });

  test(`demonstração (${forma}): cena 5, o prédio atualiza com a contagem, quem trabalhava nele para e volta`, async () => {
    const { instantes, viagem } = await voltaDoCampus(forma, { cenasDoCampus: true });
    const { de, ate } = CENAS_DO_CAMPUS.atualizacao;
    const trabalhando = (m) => noAndar(m).filter((x) => x.ambiente === viagem.de && x.estado === "trabalhando").length + noAndar(m).filter((x) => x.ambiente === viagem.de).reduce((n, x) => n + x.estagiarios.length, 0);
    const antes = trabalhando(instantes[de - 1].mundo);
    assert.ok(antes > 0, "ninguém trabalhava no prédio antes da atualização");
    for (const { s, mundo } of instantes) {
      const a = mundo.ambientes.find((x) => x.id === viagem.de);
      const dentro = s >= de && s < ate;
      assert.equal(Boolean(a.atualizando), dentro, `atualizando no segundo ${s}`);
      if (dentro) {
        assert.equal(a.atualizando.ate - mundo.agora, (ate - s) * 1000, `contagem no segundo ${s}`);
        assert.equal(trabalhando(mundo), 0, `alguém trabalhou durante a atualização, segundo ${s}`);
      }
      // Os outros prédios não atualizam.
      assert.ok(mundo.ambientes.every((x) => x.id === viagem.de || !x.atualizando));
    }
    assert.equal(trabalhando(instantes[ate].mundo), antes, "não voltaram ao trabalho");
  });
}

test("demonstração: as cenas do campus são deterministas, a volta se repete, e sem a chave nada muda nas provas do marco 3", async () => {
  const a = await voltaDoCampus("real", { cenasDoCampus: true, passoS: 5, voltas: 2 });
  const b = await voltaDoCampus("real", { cenasDoCampus: true, passoS: 5, voltas: 2 });
  assert.deepEqual(a.instantes.map((i) => i.mundo), b.instantes.map((i) => i.mundo));
  const meia = a.instantes.length / 2;
  for (let i = 0; i < meia; i++) assert.deepEqual(a.instantes[i + meia].mundo.passagens, a.instantes[i].mundo.passagens);
  const sem = await voltaDoCampus("real", { cenasDoCampus: undefined, passoS: 2 });
  for (const { s, mundo } of sem.instantes) {
    assert.deepEqual(mundo.passagens, [], `segundo ${s}`);
    assert.ok(mundo.ambientes.every((x) => !x.atualizando), `segundo ${s}`);
  }
});

test("diferenca: transição entre vínculo sem prazo e vínculo já expirado dispara mudança de vínculo", () => {
  const base = compor({
    ambientes: [
      { id: LOCAL, nome: "Kestrel Desk", local: true, alcancavel: true, conversasLidas: true, carga: null, vinculo: null },
      { id: "env-oeste", nome: "Plover Box", local: false, alcancavel: true, conversasLidas: false, carga: null, vinculo: { acesso: "full-access", expiraEm: null, erro: null } },
    ],
    projetos: [],
    threads: [],
    pedidos: [],
    provedores: [],
  }, { livro: criarLivro(), agora: AGORA });
  const expirado = structuredClone(base);
  expirado.ambientes[1].vinculo.expiraEm = AGORA - 1000;
  const d1 = diferenca(base, expirado);
  assert.deepEqual(d1, [{ tipo: "ambiente", id: "env-oeste", o: "mudou", campos: ["vinculo"] }]);
  const d2 = diferenca(expirado, base);
  assert.deepEqual(d2, [{ tipo: "ambiente", id: "env-oeste", o: "mudou", campos: ["vinculo"] }]);
  // Dois instantes já expirados não disparam redesenho à toa.
  const expirado2 = structuredClone(expirado);
  expirado2.agora = AGORA + 60_000;
  assert.deepEqual(diferenca(expirado, expirado2), []);
});

test("motivoCurto: remove hostname local de dois rótulos com porta sem cortar frases normais", () => {
  assert.equal(motivoCurto("Wren Server did not answer at myhost.local:3773. It may be offline."), "Wren Server did not answer.");
  assert.equal(motivoCurto("Box failed on box.lan:8080, https://relay.example.invalid."), "Box failed on.");
});

const COM_VINCULOS = [...TODOS, vinculados];

test("--linked libera apenas operações de leitura, conserva o padrão e respeita o fim do vínculo", async () => {
  assert.ok(!argumentos([]).ambientesVinculados);
  assert.ok(argumentos(["--linked"]).ambientesVinculados);
  assert.ok(argumentos([], { T3_CAMPUS_LINKED: "1" }).ambientesVinculados);
  const isolado = await lerCampus(fonteDoCampus({ links: [] }), { adaptadores: COM_VINCULOS });
  assert.equal(isolado.provedores[0].ambiente, LOCAL);
  const args = { environmentId: "env-norte" };
  assert.ok(permitido("t3_thread_read", args, true));
  assert.ok(!permitido("t3_thread_read", args));
  assert.ok(!permitido("t3_pending_request", { ...args, action: "respond" }, true));
  assert.ok(!permitido("t3_thread_read", { environmentId: "" }, true));
  const fonte = fonteDoCampus();
  const mundo = await lerCampus(fonte, { adaptadores: COM_VINCULOS, agora: AGORA + 4 * HORA });
  assert.deepEqual(validar(mundo), []);
  assert.equal(mundo.ambientes.filter(a => a.conversasLidas).length, 3);
  for (const id of ["env-leste", "env-sul"]) assert.ok(!fonte.chamadas.some(c => c.args.environmentId === id && c.nome !== "t3_environment_read"));
});

test("ids iguais de quatro máquinas preservam salas, telas, contas, pedidos e cache separados", async () => {
  const fonte = fonteDoCampus();
  const original = fonte.chamar;
  let falha = true;
  fonte.chamar = async (nome, args = {}) => {
    const r = await original(nome, args);
    const env = args.environmentId;
    if (falha && env === "env-leste" && nome === "t3_thread_list") throw new Error("offline");
    if (falha && env === "env-norte" && nome === "orchestrator_capabilities") return {};
    if (nome === "t3_project_list") return { projects: [{ id: args.cursor ? "p" : "q" }], nextCursor: args.cursor ? null : 1 };
    if (nome === "t3_thread_list") return { threads: ["sala", "filha"].map((threadId, i) => ({
      threadId, projectId: "p", status: "running", providerInstanceId: "codex", model: "gpt-6.3-astra",
      ...(i ? { parentThreadId: "sala", relationshipToParent: "subagent" } : {}),
    })) };
    if (nome === "t3_thread_read") return { ...r, thread: { ...r.thread, pendingRequestCount: Number(env === "env-oeste" && args.threadId === "filha") } };
    if (nome === "orchestrator_capabilities") return { providers: [{providerInstanceId:"codex", models:[{id:"gpt-6.3-astra"}]}] };
    return r;
  };
  const guardado = new Map();
  const cota = { id:"cota", sondar:async()=>({ok:true}), ler:async()=>({cotas:[{conta:"codex", janelas:[{id:"w", tipo:"semana", usado:0.3}]}]}) };
  const opcoes = { adaptadores: [...COM_VINCULOS, cota], guardado };
  const parcial = await lerCampus(fonte, opcoes);
  assert.deepEqual(validar(parcial), []);
  assert.deepEqual(parcial.ambientes.find(a=>a.id === "env-norte").faltam, ["provedores"]);
  assert.equal(parcial.ambientes.find(a=>a.id === "env-leste").conversasLidas, false);
  assert.equal(noAndar(parcial).length, 3);
  falha = false;
  const mundo = await lerCampus(fonte, {...opcoes, agora: AGORA + 10_000});
  assert.deepEqual(validar(mundo), []);
  assert.equal(noAndar(mundo).length, 4);
  assert.equal(mundo.projetos.length, 8);
  assert.equal(mundo.provedores.length, 4);
  assert.equal(lista(mundo).provedores.filter(p => p.principal.includes("remote usage not reported")).length, 3);
  assert.equal(mundo.fila.length, 1);
  for (const s of noAndar(mundo)) {
    const p = mundo.provedores.find((p) => p.id === s.provedor);
    assert.equal(p.ambiente, s.ambiente);
    assert.equal(p.modelos[0].nome, "Astra 6.3");
    assert.equal(Boolean(p.cota), s.ambiente === LOCAL);
    assert.equal(s.estagiarios.length, 1);
    assert.equal(mundo.projetos.find(p=>p.id === s.projeto).ambiente, s.ambiente);
    const antes = fonte.chamadas.length;
    const painel = await telaDoAmbiente(fonte, s, mundo, "conteudo", mundo.agora);
    const chamadas = fonte.chamadas.slice(antes);
    assert.equal(painel.thread, s.id);
    assert.equal(chamadas[0].args.threadId, "sala");
    assert.ok(chamadas.every(c => (c.args.environmentId ?? LOCAL) === s.ambiente));
    if (s.ambiente === "env-leste") {
      const validade = mundo.ambientes.find(a => a.id === s.ambiente).vinculo.expiraEm;
      const feitas = fonte.chamadas.length;
      await assert.rejects(telaDoAmbiente(fonte, s, mundo, "conteudo", validade), /environment unavailable/);
      assert.equal(fonte.chamadas.length, feitas);
    }
    if (s.ambiente === "env-oeste") {
      assert.equal(painel.pedido.de, s.estagiarios[0].id);
      assert.ok(chamadas.some(c => c.args.threadId === "filha"));
      await assert.rejects(telaDoAmbiente(fonte, {...s, id:"sala"}, mundo, "conteudo", mundo.agora), /wrong environment/);
    }
  }
});
