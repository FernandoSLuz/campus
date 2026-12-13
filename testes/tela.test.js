// A tela do computador de cada sala: a leitura sob demanda (adaptadores/t3/tela.js), a rota /tela/<sala>
// com os dois níveis, a demonstração e o painel montado só com nós de texto.
//
// As gravações não têm o texto dos itens (saiu antes de entrarem no repositório). Para provar que o nível
// "resumo" não deixa passar texto, este teste devolve as mesmas gravações com textos marcados (SENTINELA-…)
// em todo campo de texto (texto, título, pergunta pendente, lista de tarefas, tipo desconhecido) e procura a
// marca na saída. O nível "conteudo" tem de trazer as marcas: assim o teste falha nos dois sentidos.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { request } from "node:http";
import test from "node:test";

import { adaptadoresDemo } from "../adaptadores/demo/gerador.js";
import { telaDemo } from "../adaptadores/demo/tela.js";
import { ADAPTADORES_T3 } from "../adaptadores/t3/adaptadores.js";
import { LEITURAS_DA_TELA, TETO_DE_ITENS, TETO_DE_TEXTO, cortar, lerTarefas, lerTela } from "../adaptadores/t3/tela.js";
import { criarLivro } from "../nucleo/registro.js";
import { criarServidor } from "../servidor/http.js";
import { criarMundoVivo } from "../servidor/mundo-vivo.js";
import { fonteGravada, gravacoes } from "./apoio.js";

const AGORA = Date.UTC(2026, 0, 15, 15, 0, 0);
const MARCA = "SENTINELA";
const HOSTIL = '<img src=x onerror="alert(1)"> [x](javascript:alert(1))';

/** O texto que cada tipo de item traria, no formato visto nos dados reais, com a marca dentro. */
function textoDe(item) {
  const m = `${MARCA}-${item.itemId}`;
  switch (item.type) {
    case "command_execution":
      return `$ ${m}-comando --flag\n${m}-saida`;
    case "file_change":
      return `/home/alguem/${m}-caminho.js\n--- a\n+++ b\n+${m}-diff`;
    case "dynamic_tool": {
      const nome = String(item.text).match(/"toolName"\s*:\s*"([^"]+)"/)?.[1] ?? "Read";
      return JSON.stringify({ toolName: nome, input: { file_path: `/x/${m}-entrada`, prompt: `${m}-prompt` }, output: `${m}-resultado` }, null, 2);
    }
    case "user_input_request":
      return JSON.stringify([{ id: `${m}-pergunta`, header: `${m}-cabeca`, question: `${m}-pergunta`, options: [{ label: `${m}-opcao`, description: `${m}-descricao` }], multiSelect: false }], null, 2);
    case "assistant_message":
      return `${m}-resposta ${HOSTIL}`;
    default:
      return `${m}-${item.type}`;
  }
}

/** As gravações com texto: todo item ganha texto e título marcados, mais uma lista de tarefas e um tipo desconhecido. */
function fonteComTexto({ extra = () => [], contar } = {}) {
  const base = fonteGravada();
  return {
    chamadas: base.chamadas,
    async chamar(nome, args = {}) {
      contar?.(nome, args);
      if (nome === "t3_pending_request") {
        base.chamadas.push({ nome, args });
        if (args.action === "list") return { requestIds: [`req-${args.threadId}`] };
        return { requestId: args.requestId, questions: [{ id: "q", header: `${MARCA}-pendente-cabeca`, question: `${MARCA}-pendente-pergunta ${HOSTIL}`, options: [{ label: `${MARCA}-pendente-opcao`, description: "javascript:alert(1)" }], multiSelect: true }] };
      }
      if (nome !== "t3_thread_read" || args.maxCharsPerItem === 120) return base.chamar(nome, args);
      // A leitura da tela pede outro teto de texto; a gravação é a mesma da leitura do mundo.
      const r = await base.chamar(nome, { threadId: args.threadId, view: "activity", limit: 100, maxCharsPerItem: 120 });
      const ultimo = r.items.at(-1);
      for (const i of r.items) {
        i.text = textoDe(i);
        i.title = `${MARCA}-titulo-${i.itemId}`;
      }
      const posicao = (ultimo?.position ?? 0) + 1;
      const runId = r.thread.activeRunId ?? r.thread.latestRunId ?? ultimo?.runId ?? "run-x";
      r.items.push(
        { position: posicao, itemId: "item-tarefas", runId, type: "todo_list", status: "completed", title: `${MARCA}-titulo-tarefas`, text: JSON.stringify([{ content: `${MARCA}-passo-1`, status: "completed" }, { content: `${MARCA}-passo-2`, status: "in_progress" }, { content: `${MARCA}-passo-3`, status: "pending" }]), textTruncated: false, updatedAt: "2026-01-15T14:59:58.000Z" },
        { position: posicao + 1, itemId: "item-estranho", runId, type: "hologram_call", status: "completed", title: `${MARCA}-titulo-estranho`, text: `${MARCA}-estranho`, textTruncated: false, updatedAt: "2026-01-15T14:59:59.000Z" },
        ...extra(r, posicao + 2, runId),
      );
      return r;
    },
  };
}

function pedir(porta, caminho, { metodo = "GET", host } = {}) {
  return new Promise((ok, falha) => {
    const req = request({ host: "127.0.0.1", port: porta, path: caminho, method: metodo, headers: host ? { host } : {} }, (res) => {
      let corpo = "";
      res.on("data", (p) => (corpo += p));
      res.on("end", () => ok({ status: res.statusCode, cabecalhos: res.headers, corpo }));
    });
    req.on("error", falha).end();
  });
}

/** Servidor sobre as gravações, com a tela lida no nível pedido. */
async function subirGravado(t, { nivel = "resumo", fonte = fonteComTexto(), relogio } = {}) {
  const vivo = criarMundoVivo({ adaptadores: ADAPTADORES_T3, fonte, livro: criarLivro(), modo: "t3", relogio: () => AGORA });
  const { abrir, fechar } = criarServidor({ vivo, porta: 0, tela: (sala) => lerTela(fonte, sala.id, { nivel, pedidoDe: sala.pedido?.de ?? null }), ...(relogio ? { relogio } : {}) });
  const porta = await abrir();
  t.after(fechar);
  const mundo = await vivo.atual();
  return { porta, mundo, fonte, vivo };
}

// Salas cuja atividade está gravada (as outras são encerradas: a leitura falha e a rota responde 503).
const LIDAS = new Set(gravacoes().filter((g) => g.pedido.nome === "t3_thread_read" && g.arquivo.startsWith("t3_thread_read")).map((g) => g.pedido.args.threadId));

test("nível resumo: nenhum texto dos chats passa pela rota, só a estrutura", async (t) => {
  const { porta, mundo } = await subirGravado(t, { nivel: "resumo" });
  const salas = mundo.salas.filter((s) => LIDAS.has(s.id));
  assert.ok(salas.length >= 2, "há salas com atividade gravada");
  let comItens = 0;
  for (const s of salas) {
    const r = await pedir(porta, `/tela/${s.id}`);
    assert.equal(r.status, 200, s.id);
    assert.doesNotMatch(r.corpo, new RegExp(MARCA), `texto vazou na sala ${s.id}`);
    assert.doesNotMatch(r.corpo, /onerror|javascript:/);
    const tela = JSON.parse(r.corpo);
    assert.equal(tela.nivel, "resumo");
    assert.equal(tela.sala.nome, s.nome);
    const itens = tela.turnos.flatMap((x) => x.itens);
    if (itens.length) comItens += 1;
    for (const i of itens) {
      for (const campo of ["texto", "alvo", "saida", "titulo"]) assert.equal(i[campo], undefined, `${campo} no resumo`);
      assert.ok(i.tipo && i.estado, "tipo e estado ficam");
    }
    // A lista de tarefas fica com os estados e sem o texto.
    assert.deepEqual(tela.tarefas.passos, [{ estado: "feito" }, { estado: "fazendo" }, { estado: "pendente" }]);
    assert.equal(tela.tarefas.feitas, 1);
    // Tipo desconhecido: linha genérica com o nome do tipo.
    assert.ok(itens.some((i) => i.tipo === "outro" && i.rotulo === "hologram_call"));
  }
  assert.ok(comItens >= 2);
  // O nome da ferramenta passa (é o que o mundo já mostra), lido do começo do JSON.
  const lida = JSON.parse((await pedir(porta, `/tela/${salas.find((s) => s.id === "thr-000002")?.id ?? salas[0].id}`)).corpo);
  assert.ok(lida.turnos.flatMap((x) => x.itens).some((i) => i.ferramenta === "mcp__t3-code__t3_background_wait"));
});

test("nível conteudo: os textos chegam, com teto por campo e o tipo desconhecido como linha genérica", async (t) => {
  const { porta, mundo } = await subirGravado(t, { nivel: "conteudo" });
  const sala = mundo.salas.find((s) => s.id === "thr-000002");
  const r = await pedir(porta, `/tela/${sala.id}`);
  assert.equal(r.status, 200);
  const tela = JSON.parse(r.corpo);
  assert.equal(tela.nivel, "conteudo");
  const itens = tela.turnos.flatMap((x) => x.itens);
  const comando = itens.find((i) => i.tipo === "comando");
  assert.match(comando.texto, /SENTINELA-item-\d+-comando --flag\nSENTINELA-item-\d+-saida/);
  assert.match(comando.alvo, /^SENTINELA-item-\d+-comando --flag$/);
  const ferramenta = itens.find((i) => i.ferramenta === "mcp__t3-code__t3_background_wait");
  assert.match(ferramenta.alvo, /SENTINELA-item-\d+-entrada/);
  assert.match(ferramenta.saida, /SENTINELA-item-\d+-resultado/);
  const resposta = itens.find((i) => i.tipo === "resposta");
  assert.ok(resposta.texto.includes(HOSTIL), "o texto hostil passa como texto no JSON");
  assert.match(itens.find((i) => i.tipo === "raciocinio").titulo, /SENTINELA-titulo/);
  assert.deepEqual(tela.tarefas.passos.map((p) => p.texto), ["SENTINELA-passo-1", "SENTINELA-passo-2", "SENTINELA-passo-3"]);
  const estranho = itens.find((i) => i.tipo === "outro");
  assert.match(estranho.id, /^p\d+$/);
  assert.deepEqual(estranho, { id: estranho.id, tipo: "outro", estado: "concluido", quando: "2026-01-15T14:59:59.000Z", rotulo: "hologram_call", titulo: "SENTINELA-titulo-estranho", texto: "SENTINELA-estranho" });
  // Edição de arquivo: o caminho é o alvo, o resto é a diferença.
  const edicoes = (await Promise.all(mundo.salas.filter((s) => LIDAS.has(s.id)).map(async (s) => JSON.parse((await pedir(porta, `/tela/${s.id}`)).corpo)))).flatMap((x) => x.turnos.flatMap((y) => y.itens)).filter((i) => i.tipo === "edicao");
  assert.ok(edicoes.length);
  for (const e of edicoes) assert.match(e.alvo, /\/home\/alguem\/SENTINELA-item-\d+-caminho\.js/);
  // A resposta é servida como JSON, nunca como página.
  assert.match(r.cabecalhos["content-type"], /^application\/json/);
  assert.equal(r.cabecalhos["x-content-type-options"], "nosniff");
});

test("a pergunta pendente: no resumo só o tipo; no conteudo, a pergunta inteira de t3_pending_request", async (t) => {
  const pendente = gravacoes().find((g) => g.arquivo === "avulsa-pedido-pendente.json").resposta;
  const fonte = {
    async chamar(nome, args) {
      if (nome === "t3_pending_request") return args.action === "list" ? { requestIds: ["r1"] } : { requestId: "r1", questions: [{ header: `${MARCA}-h`, question: `${MARCA}-q ${HOSTIL}`, options: [{ label: `${MARCA}-l`, description: `${MARCA}-d` }], multiSelect: true }] };
      const r = structuredClone(pendente);
      for (const i of r.items) i.text = textoDe(i);
      return r;
    },
  };
  const resumo = await lerTela(fonte, "thr-000762", { nivel: "resumo" });
  assert.deepEqual(resumo.pedido, { tipo: "pergunta", desde: pendente.items.at(-1).updatedAt, de: null });
  assert.doesNotMatch(JSON.stringify(resumo), new RegExp(MARCA));
  const conteudo = await lerTela(fonte, "thr-000762", { nivel: "conteudo" });
  assert.deepEqual(conteudo.pedido.perguntas, [{ titulo: `${MARCA}-h`, texto: `${MARCA}-q ${HOSTIL}`, varias: true, opcoes: [{ rotulo: `${MARCA}-l`, descricao: `${MARCA}-d` }] }]);
  // Sem t3_pending_request, a pergunta sai do texto do item que espera.
  const semLeitura = await lerTela({ chamar: async (nome) => (nome === "t3_pending_request" ? Promise.reject(new Error("x")) : fonte.chamar(nome, {})) }, "thr-000762", { nivel: "conteudo" });
  assert.equal(semLeitura.pedido.perguntas[0].texto, `${MARCA}-item-000162-pergunta`);
});

test("rota: 404 para o que não é sala do mundo atual, e as mesmas travas das outras rotas", async (t) => {
  const { porta, mundo } = await subirGravado(t);
  const subagente = gravacoes().find((g) => g.arquivo === "t3_thread_read-thr-000005.json").pedido.args.threadId;
  assert.ok(!mundo.salas.some((s) => s.id === subagente), "thr-000005 é subagente, não sala");
  for (const caminho of [`/tela/${subagente}`, "/tela/thr-999999", "/tela/", "/tela", "/tela/..%2Fmundo", "/tela/thr-000002/x"]) {
    const r = await pedir(porta, caminho);
    assert.equal(r.status, 404, caminho);
  }
  // "/tela/%2e%2e" é normalizado para "/" pela leitura do endereço: cai na página, não numa leitura de thread.
  assert.doesNotMatch((await pedir(porta, "/tela/%2e%2e")).cabecalhos["content-type"], /json/);
  assert.equal((await pedir(porta, "/tela/thr-000002", { metodo: "POST" })).status, 405);
  assert.equal((await pedir(porta, "/tela/thr-000002", { host: "campus.exemplo.com" })).status, 421);
  const cabeca = await pedir(porta, "/tela/thr-000002", { metodo: "HEAD" });
  assert.equal(cabeca.status, 200);
  assert.equal(cabeca.corpo, "");
  // Sala do mundo cuja leitura falha (encerrada, sem gravação): 503 com o motivo, sem derrubar nada.
  const encerrada = mundo.salas.find((s) => !LIDAS.has(s.id) && !s.arquivada);
  if (encerrada) assert.equal((await pedir(porta, `/tela/${encerrada.id}`)).status, 503);
});

test("rota: guarda de 3 s, duas chamadas seguidas fazem uma leitura só", async (t) => {
  let agora = AGORA;
  const leituras = [];
  const fonte = fonteComTexto({ contar: (nome, args) => nome === "t3_thread_read" && args.maxCharsPerItem !== 120 && leituras.push(args.threadId) });
  const { porta } = await subirGravado(t, { fonte, relogio: () => agora });
  await pedir(porta, "/tela/thr-000002");
  await pedir(porta, "/tela/thr-000002");
  assert.deepEqual(leituras, ["thr-000002"]);
  await Promise.all([pedir(porta, "/tela/thr-000001"), pedir(porta, "/tela/thr-000001")]);
  assert.deepEqual(leituras, ["thr-000002", "thr-000001"], "duas ao mesmo tempo também");
  agora += 2999;
  await pedir(porta, "/tela/thr-000002");
  assert.equal(leituras.length, 2);
  agora += 2;
  await pedir(porta, "/tela/thr-000002");
  assert.deepEqual(leituras, ["thr-000002", "thr-000001", "thr-000002"], "passados 3 s, lê de novo");
});

test("teto de itens (os 60 mais recentes) e de texto por campo; o corte do T3 é dito sem número", async () => {
  const fonte = fonteComTexto({
    extra: (r, pos, runId) => [
      ...Array.from({ length: 90 }, (_, k) => ({ position: pos + k, itemId: `item-novo-${k}`, runId, type: "command_execution", status: "completed", title: null, text: k === 89 ? `$ ${"x".repeat(TETO_DE_TEXTO + 250)}` : `$ passo ${k}`, textTruncated: k === 88, updatedAt: "2026-01-15T15:00:00.000Z" })),
    ],
  });
  const tela = await lerTela(fonte, "thr-000002", { nivel: "conteudo" });
  const itens = tela.turnos.flatMap((x) => x.itens);
  assert.equal(itens.length, TETO_DE_ITENS);
  assert.equal(tela.itensNaTela, TETO_DE_ITENS);
  assert.equal(tela.itensFora, 40 + 2 + 90 - TETO_DE_ITENS);
  assert.ok(tela.turnos[0].itens[0].texto.startsWith("$ xxx"), "o mais recente primeiro");
  assert.ok(tela.turnos[0].itens[0].texto.endsWith("… (252 more characters)"));
  assert.equal(tela.turnos[0].itens[1].cortadoPeloT3, true);
  assert.equal(cortar("abc", 2), "ab… (1 more characters)");
  assert.equal(cortar("ab", 2), "ab");
});

test("tipo e estado que o código não conhece viram rótulos, e só se tiverem cara de identificador", async () => {
  const fonte = {
    chamar: async () => ({
      thread: { threadId: "t", status: "hibernating", activeRunId: "r1", pendingRequestCount: 0 },
      recentRuns: [{ runId: "r1", ordinal: 1, status: "dreaming", model: "m" }],
      items: [
        { position: 1, itemId: "a", runId: "r1", type: "hologram_call", status: "glowing", text: "segredo" },
        { position: 2, itemId: "b", runId: "r1", type: "<b>x</b>", status: "<i>", text: "segredo" },
        { position: 3, itemId: "c", runId: "r-sem-metadados", type: "reasoning", status: "completed", text: "segredo" },
      ],
    }),
  };
  const tela = await lerTela(fonte, "t", { nivel: "resumo" });
  assert.doesNotMatch(JSON.stringify(tela), /segredo|<b>|<i>/);
  assert.equal(tela.situacao, "hibernating");
  const itens = tela.turnos.flatMap((x) => x.itens);
  assert.deepEqual(itens.map((i) => [i.tipo, i.rotulo ?? null, i.estado]), [["outro", "unknown", "unknown"], ["outro", "hologram_call", "glowing"], ["raciocinio", null, "concluido"]]);
  // Item de um turno que não veio em recentRuns vira turno sem metadados, sem erro.
  assert.deepEqual(tela.turnos.map((x) => [x.id, x.estado, x.atual]), [["r1", "dreaming", true], ["x1", null, false]]);
  await assert.rejects(lerTela(fonte, "t", { nivel: "tudo" }), /unknown screen level/);
});

test("ids reais (centenas de caracteres, com %) não viram chave: a chave é a posição, uma por item", async () => {
  const longo = (k) => `turn-item:runtime-request:runtime-request%3Aprovider%3AclaudeAgent%3Aprovider-turn%253A${"x".repeat(300)}%25253A${k}`;
  const fonte = {
    chamar: async () => ({
      thread: { threadId: "t", status: "running", activeRunId: `run%3A${"y".repeat(120)}:2`, pendingRequestCount: 0 },
      recentRuns: [
        { runId: `run%3A${"y".repeat(120)}:2`, ordinal: 2, status: "running" },
        { runId: `run%3A${"y".repeat(120)}:1`, ordinal: 1, status: "completed" },
        { runId: "run-sem-itens", ordinal: 0, status: "completed" },
      ],
      items: [1, 2, 3, 4].map((k) => ({ position: 100 + k, itemId: longo(k), runId: `run%3A${"y".repeat(120)}:${k < 3 ? 1 : 2}`, type: "reasoning", status: "completed", text: "" })),
    }),
  };
  const tela = await lerTela(fonte, "t");
  const itens = tela.turnos.flatMap((x) => x.itens);
  assert.deepEqual(itens.map((i) => i.id), ["p104", "p103", "p102", "p101"]);
  // Turno sem nenhum item na janela lida não aparece como "0 itens"; os ids de turno são curtos.
  assert.deepEqual(tela.turnos.map((x) => [x.id, x.itens.length, x.atual]), [["r2", 2, true], ["r1", 2, false]]);
});

test("rota: id de sala com ':' e '%' (como os reais) chega inteiro e só abre se for sala", async (t) => {
  const id = "thread:delegated-task:command%3Amcp%253Aabc/1";
  const vivo = { atual: async () => ({ salas: [{ id, nome: "x", estado: "trabalhando", subagentes: { total: 0 }, estagiarios: [] }], provedores: [] }) };
  const lidas = [];
  const { abrir, fechar } = criarServidor({ vivo, porta: 0, tela: async (sala) => (lidas.push(sala.id), { nivel: "resumo", turnos: [] }) });
  const porta = await abrir();
  t.after(fechar);
  const r = await pedir(porta, `/tela/${encodeURIComponent(id)}`);
  assert.equal(r.status, 200);
  assert.equal(JSON.parse(r.corpo).sala.id, id);
  assert.deepEqual(lidas, [id]);
  assert.equal((await pedir(porta, `/tela/${encodeURIComponent("thread:delegated-task:command%3Amcp%253Aabc")}`)).status, 404);
});

test("lista de tarefas: formas comuns entendidas; formato estranho fica ilegível, sem erro", () => {
  assert.deepEqual(lerTarefas(JSON.stringify({ todos: [{ content: "a", status: "completed" }, { step: "b", status: "in_progress" }, { text: "c", done: false }] })).passos, [{ estado: "feito", texto: "a" }, { estado: "fazendo", texto: "b" }, { estado: "pendente", texto: "c" }]);
  assert.deepEqual(lerTarefas("- [x] um\n- [ ] dois\n[~] três").passos.map((p) => p.estado), ["feito", "pendente", "fazendo"]);
  assert.deepEqual(lerTarefas("texto solto sem caixinha"), { legivel: false, passos: [] });
  assert.deepEqual(lerTarefas(undefined), { legivel: false, passos: [] });
});

test("lista de tarefas na forma vista no T3: uma linha por passo, estado por extenso entre colchetes", async () => {
  const texto = "[completed] Ler o mapa\n[in_progress] Trocar a placa [da porta]\n[pending] Conferir\n[cancelled] Pintar\n[blocked] Esperar a chave";
  assert.deepEqual(lerTarefas(texto), {
    legivel: true,
    passos: [
      { estado: "feito", texto: "Ler o mapa" },
      { estado: "fazendo", texto: "Trocar a placa [da porta]" },
      { estado: "pendente", texto: "Conferir" },
      { estado: "cancelado", texto: "Pintar" },
      // Estado que o código não conhece não derruba o passo: fica pendente.
      { estado: "pendente", texto: "Esperar a chave" },
    ],
  });
  // Colchetes com frase dentro não são estado: a linha não vira passo.
  assert.deepEqual(lerTarefas("[uma frase comprida demais para ser um estado] texto"), { legivel: false, passos: [] });
  const fonte = { chamar: async () => ({ thread: { threadId: "t", activeRunId: "r1" }, recentRuns: [{ runId: "r1", ordinal: 1, status: "running" }], items: [{ position: 1, runId: "r1", type: "todo_list", status: "completed", text: texto }] }) };
  const cheia = (await lerTela(fonte, "t", { nivel: "conteudo" })).tarefas;
  assert.deepEqual([cheia.legivel, cheia.total, cheia.feitas, cheia.fazendo], [true, 5, 1, 1]);
  assert.equal(cheia.passos[1].texto, "Trocar a placa [da porta]");
  const resumida = (await lerTela(fonte, "t", { nivel: "resumo" })).tarefas;
  assert.deepEqual([resumida.total, resumida.feitas], [5, 1]);
  assert.doesNotMatch(JSON.stringify(resumida), /mapa|placa|chave/);
});

test("resposta cortada pelo T3: a tela lê para trás até o teto de itens, com leituras contadas", async () => {
  // O T3 devolve poucas posições por resposta quando os textos são longos, e diz onde a anterior começa.
  const fonteEmPaginas = ({ total, porPagina, falharNa = null }) => {
    const leituras = [];
    return {
      leituras,
      chamar: async (nome, args) => {
        assert.equal(nome, "t3_thread_read");
        leituras.push(args.beforePosition ?? null);
        if (falharNa !== null && leituras.length === falharNa) throw new Error("fora do ar");
        const fim = args.beforePosition ?? total;
        const inicio = Math.max(0, fim - porPagina);
        const items = [];
        for (let p = inicio; p < fim; p++) items.push({ position: p, runId: "r1", type: "assistant_message", status: "completed", text: `passo ${p}` });
        return { thread: { threadId: "t", activeRunId: "r1", itemCount: total }, recentRuns: [{ runId: "r1", ordinal: 1, status: "running" }], items, earlierPosition: inicio, hasMore: fim < total };
      },
    };
  };
  const posicoes = (tela) => tela.turnos.flatMap((x) => x.itens).map((i) => Number(i.id.slice(1)));
  const decrescente = (n, de) => Array.from({ length: n }, (_, k) => de - k);

  // 12 por resposta: quatro leituras juntam 48 passos, do mais recente para trás, sem repetir nem pular.
  const curta = fonteEmPaginas({ total: 500, porPagina: 12 });
  const tela = await lerTela(curta, "t", { nivel: "conteudo" });
  assert.equal(LEITURAS_DA_TELA, 4);
  assert.deepEqual(curta.leituras, [null, 488, 476, 464]);
  assert.deepEqual(posicoes(tela), decrescente(48, 499));
  assert.deepEqual([tela.itensNaTela, tela.itensFora, tela.maisAntigos], [48, 0, true]);
  assert.equal(tela.turnos[0].itens[0].texto, "passo 499");

  // 25 por resposta: para na terceira leitura, que passa do teto, e a tela fica com os 60 mais recentes.
  const larga = fonteEmPaginas({ total: 500, porPagina: 25 });
  const cheia = await lerTela(larga, "t", { nivel: "resumo" });
  assert.deepEqual(larga.leituras, [null, 475, 450]);
  assert.deepEqual(posicoes(cheia), decrescente(TETO_DE_ITENS, 499));
  assert.equal(cheia.itensFora, 15);

  // Conversa curta: chegou ao começo, não lê mais.
  const pequena = fonteEmPaginas({ total: 7, porPagina: 12 });
  assert.deepEqual(posicoes(await lerTela(pequena, "t", { nivel: "conteudo" })), decrescente(7, 6));
  assert.deepEqual(pequena.leituras, [null]);

  // A leitura para trás falhou: fica o que a primeira trouxe, sem erro.
  const manca = fonteEmPaginas({ total: 500, porPagina: 12, falharNa: 2 });
  assert.deepEqual(posicoes(await lerTela(manca, "t", { nivel: "conteudo" })), decrescente(12, 499));

  // Fonte que devolve sempre a mesma página (como as gravações) não entra em laço nem repete passo.
  let vezes = 0;
  const repetida = { chamar: async () => (vezes++, { thread: { threadId: "t", activeRunId: "r1" }, recentRuns: [], items: [{ position: 5, runId: "r1", type: "reasoning", status: "completed", text: "a" }], earlierPosition: 5 }) };
  assert.equal((await lerTela(repetida, "t", { nivel: "conteudo" })).itensNaTela, 1);
  assert.equal(vezes, 2);
});

test("passo sem posição que volta em outra página com os campos em outra ordem é o mesmo passo", async () => {
  let vezes = 0;
  const trocada = {
    chamar: async () => {
      vezes += 1;
      const item = vezes === 1 ? { runId: "r1", type: "assistant_message", status: "completed", text: "um", extra: { a: 1, b: 2 } } : { extra: { b: 2, a: 1 }, text: "um", status: "completed", type: "assistant_message", runId: "r1" };
      return { thread: { threadId: "t", activeRunId: "r1", itemCount: 1 }, recentRuns: [{ runId: "r1", ordinal: 1, status: "running" }], items: [item], earlierPosition: 40 };
    },
  };
  assert.equal((await lerTela(trocada, "t", { nivel: "conteudo" })).itensNaTela, 1);
  assert.equal(vezes, 2);
});

test("leitura para trás em resposta fora do comum: passo sem posição não repete, e há mais antigos enquanto a posição anterior não chega a zero", async () => {
  // Passos sem `position`: a página lida de novo traz os mesmos, e eles não entram duas vezes.
  let vezes = 0;
  const semPosicao = {
    chamar: async () => (
      vezes++,
      {
        thread: { threadId: "t", activeRunId: "r1", itemCount: 3 },
        recentRuns: [{ runId: "r1", ordinal: 1, status: "running" }],
        items: [
          { runId: "r1", type: "assistant_message", status: "completed", text: "um" },
          { runId: "r1", type: "assistant_message", status: "completed", text: "dois" },
          { runId: "r1", type: "assistant_message", status: "completed", text: "dois" },
        ],
        earlierPosition: 40,
      }
    ),
  };
  const tela = await lerTela(semPosicao, "t", { nivel: "conteudo" });
  assert.deepEqual(tela.turnos.flatMap((x) => x.itens).map((i) => i.texto).sort(), ["dois", "dois", "um"], "dois passos iguais na mesma página são dois passos");
  assert.equal(vezes, 2, "a segunda página não trouxe nada novo: para de ler");

  // Sem `itemCount` e com `hasMore: false`, mas a posição anterior ainda acima de zero depois das leituras: há mais antigos.
  let n = 0;
  const semContagem = {
    chamar: async () => {
      n++;
      const base = 100 - n * 10;
      return { thread: { threadId: "t" }, recentRuns: [], items: Array.from({ length: 10 }, (_, i) => ({ position: base + i, type: "assistant_message", status: "completed", text: `x${base + i}` })), earlierPosition: base, hasMore: false };
    },
  };
  const longa = await lerTela(semContagem, "t", { nivel: "conteudo" });
  assert.equal(n, LEITURAS_DA_TELA);
  assert.equal(longa.itensNaTela, 40);
  assert.equal(longa.maisAntigos, true);
  // Chegou à posição zero: não há mais antigos, com ou sem contagem.
  const inteira = { chamar: async () => ({ thread: { threadId: "t" }, recentRuns: [], items: [{ position: 0, type: "assistant_message", status: "completed", text: "a" }], earlierPosition: 0, hasMore: false }) };
  assert.equal((await lerTela(inteira, "t", { nivel: "conteudo" })).maisAntigos, false);
});

test("busca na web e busca de arquivos: o que foi procurado vira o alvo; no resumo, só o tipo", async () => {
  const itens = [
    { position: 1, runId: "r1", type: "file_search", status: "completed", text: JSON.stringify({ pattern: "placa*.js" }) },
    { position: 2, runId: "r1", type: "web_search", status: "completed", text: JSON.stringify({ patterns: ["farol de neblina", "outra"], results: [{ title: "x" }] }) },
    { position: 3, runId: "r1", type: "web_search", status: "completed", text: "Searched: lanterna\nresultado" },
    { position: 4, runId: "r1", type: "web_search", status: "completed", text: "{}" },
  ];
  const fonte = { chamar: async () => ({ thread: { threadId: "t", activeRunId: "r1" }, recentRuns: [{ runId: "r1", ordinal: 1, status: "running" }], items: itens }) };
  const cheios = (await lerTela(fonte, "t", { nivel: "conteudo" })).turnos[0].itens.reverse();
  assert.deepEqual(cheios.map((i) => [i.tipo, i.alvo ?? null]), [["busca", "placa*.js"], ["busca", "farol de neblina"], ["busca", "Searched: lanterna"], ["busca", null]]);
  assert.match(cheios[1].texto, /farol de neblina/);
  const resumidos = await lerTela(fonte, "t", { nivel: "resumo" });
  assert.deepEqual(resumidos.turnos[0].itens.map((i) => i.tipo), ["busca", "busca", "busca", "busca"]);
  assert.doesNotMatch(JSON.stringify(resumidos), /farol|placa|lanterna/);
});

test("demonstração: tela inventada, sempre com conteúdo, coerente com a sala", async (t) => {
  const { fonte, adaptadores } = adaptadoresDemo({ forma: "real", agora: AGORA });
  const vivo = criarMundoVivo({ adaptadores, fonte, livro: criarLivro(), modo: "demo" });
  const { abrir, fechar } = criarServidor({ vivo, porta: 0, tela: async (sala, mundo) => telaDemo(sala, { agora: mundo.agora }) });
  const porta = await abrir();
  t.after(fechar);
  const mundo = await vivo.atual();
  const vistos = new Set();
  for (const s of mundo.salas) {
    const r = await pedir(porta, `/tela/${s.id}`);
    // Marco 4: a sala do arquivo fica no mundo, fora do andar, e não tem tela.
    if (s.arquivada) {
      assert.equal(r.status, 404, s.id);
      continue;
    }
    assert.equal(r.status, 200);
    const tela = JSON.parse(r.corpo);
    assert.equal(tela.nivel, "conteudo");
    assert.equal(tela.modelo, s.modelo);
    assert.equal(tela.pedido?.tipo ?? null, s.pedido?.tipo ?? null, `pedido da sala ${s.id}`);
    if (s.pedido?.tipo === "pergunta") assert.ok(tela.pedido.perguntas[0].opcoes.length >= 2);
    assert.equal(tela.sala.subagentes.ativos.length, s.estagiarios.length);
    assert.equal(tela.segundoPlano.subagentes, s.estagiarios.length);
    if (s.tela) assert.ok(tela.turnos[0].itens.some((i) => /preview_open|device_open/.test(i.ferramenta ?? "")));
    if (s.estado === "erro") assert.equal(tela.turnos[0].itens[0].tipo, "erro");
    assert.deepEqual(telaDemo(s, { agora: mundo.agora }), telaDemo(s, { agora: mundo.agora }), "a mesma sala dá a mesma tela");
    for (const i of tela.turnos.flatMap((x) => x.itens)) vistos.add(i.tipo);
  }
  assert.ok(vistos.has("outro") && vistos.has("compactacao") && vistos.has("subagente") && vistos.has("pedido"), [...vistos].join(","));
  assert.ok(mundo.salas.some((s) => s.pedido?.tipo === "pergunta") && mundo.salas.some((s) => s.pedido?.tipo === "aprovacao"));
});

// --- O painel, num DOM falso que recusa HTML: innerHTML, outerHTML, insertAdjacentHTML e atributos
// perigosos lançam erro. Se o painel usasse qualquer um deles, o teste quebraria.
class No {
  constructor(tipo, doc) {
    this.nodeType = tipo;
    this.ownerDocument = doc;
    this.childNodes = [];
    this.parentNode = null;
  }
  get textContent() {
    return this.nodeType === 3 ? this.data : this.childNodes.map((c) => c.textContent).join("");
  }
  set textContent(v) {
    if (this.nodeType === 3) this.data = String(v);
    else this.replaceChildren(this.ownerDocument.createTextNode(String(v)));
  }
}
class Elemento extends No {
  constructor(tag, doc) {
    super(1, doc);
    this.tagName = tag.toUpperCase();
    this.atributos = new Map();
  }
  setAttribute(k, v) {
    const nome = String(k).toLowerCase();
    if (nome.startsWith("on") || nome === "style" || nome === "href" || nome === "src" || nome === "srcdoc") throw new Error(`atributo perigoso: ${nome}`);
    this.atributos.set(nome, String(v));
  }
  getAttribute(k) {
    return this.atributos.get(k) ?? null;
  }
  append(...filhos) {
    for (const f of filhos) {
      const n = typeof f === "string" ? this.ownerDocument.createTextNode(f) : f;
      n.parentNode = this;
      this.childNodes.push(n);
    }
  }
  replaceChildren(...filhos) {
    this.childNodes = [];
    this.append(...filhos);
  }
  set innerHTML(_) {
    throw new Error("innerHTML usado");
  }
  set outerHTML(_) {
    throw new Error("outerHTML usado");
  }
  insertAdjacentHTML() {
    throw new Error("insertAdjacentHTML usado");
  }
  *todos() {
    for (const c of this.childNodes) if (c.nodeType === 1) yield c, yield* c.todos();
  }
}
const docFalso = () => {
  const doc = { createElement: (t) => new Elemento(t, doc), createTextNode: (t) => Object.assign(new No(3, doc), { data: String(t) }), write: () => { throw new Error("document.write usado"); } };
  return doc;
};

test("painel: conteúdo hostil (<img onerror>, javascript:) entra só como texto", async () => {
  const { montarSecoes, montarSubtitulo, blocos } = await import("../pagina/tela.js");
  const doc = docFalso();
  const item = (id, tipo, mais = {}) => ({ id, tipo, estado: "concluido", quando: "2026-01-15T14:00:00.000Z", ...mais });
  const tela = {
    nivel: "conteudo",
    pedido: { tipo: "pergunta", desde: null, de: "s1", perguntas: [{ titulo: HOSTIL, texto: HOSTIL, varias: true, opcoes: [{ rotulo: HOSTIL, descricao: "javascript:alert(1)" }] }] },
    tarefas: { legivel: true, total: 1, feitas: 0, fazendo: 1, passos: [{ estado: "fazendo", texto: HOSTIL }] },
    segundoPlano: { subagentes: 1, comandos: 1 },
    turnos: [
      { id: "r2", ordem: 2, estado: "andamento", atual: true, itens: [item("a", "resposta", { texto: `${HOSTIL}\n\n\`\`\`html\n${HOSTIL}\n\`\`\`` }), item("b", "ferramenta", { ferramenta: "WebFetch", alvo: "javascript:alert(1)", texto: HOSTIL, saida: HOSTIL }), item("c", "outro", { rotulo: "hologram_call", texto: HOSTIL })] },
      { id: "r1", ordem: 1, estado: "concluido", atual: false, itens: [item("d", "usuario", { texto: HOSTIL })] },
    ],
    itensFora: 3,
    maisAntigos: true,
    sala: { nome: HOSTIL, estado: "precisa-de-voce", modeloNome: HOSTIL, esforco: "high", provedorNome: HOSTIL, subagentes: { total: 2, ativos: [{ id: "s1", nome: HOSTIL, estado: "trabalhando", modeloNome: HOSTIL }] } },
  };
  const raiz = doc.createElement("div");
  raiz.append(...montarSecoes(doc, tela), montarSubtitulo(doc, tela), blocos(doc, HOSTIL));
  const elementos = [...raiz.todos()];
  const tags = new Set(elementos.map((e) => e.tagName));
  for (const proibida of ["IMG", "SCRIPT", "A", "IFRAME"]) assert.ok(!tags.has(proibida), `${proibida} criado`);
  const texto = raiz.textContent;
  assert.ok(texto.split('<img src=x onerror="alert(1)">').length - 1 >= 12, "o HTML hostil aparece como texto");
  assert.ok(texto.includes("javascript:alert(1)"));
  // O bloco cercado vira <pre><code> com o texto dentro; o resto, parágrafos.
  assert.ok(elementos.some((e) => e.tagName === "PRE" && e.textContent === HOSTIL));
  // Seções na ordem pedida, com títulos de verdade; tipo desconhecido com o nome do tipo.
  assert.deepEqual(elementos.filter((e) => e.tagName === "SECTION").map((e) => e.getAttribute("data-secao")), ["pedido", "tarefas", "subagentes", "atual", "anteriores"]);
  assert.equal(elementos.filter((e) => e.tagName === "H3").length, 5);
  assert.ok(elementos.some((e) => e.getAttribute("data-tipo") === "outro" && e.textContent.includes("hologram_call")));
  assert.ok(texto.includes("Needs input") && texto.includes("High effort") && texto.includes("from subagent"));
});

test("painel no nível resumo: rótulos no lugar dos textos e o aviso de conteúdo oculto existe", async () => {
  const { montarSecoes } = await import("../pagina/tela.js");
  const { T } = await import("../nucleo/textos.js");
  const doc = docFalso();
  const raiz = doc.createElement("div");
  raiz.append(...montarSecoes(doc, { nivel: "resumo", pedido: { tipo: "pergunta", de: null }, tarefas: { legivel: true, total: 2, feitas: 1, passos: [{ estado: "feito" }, { estado: "pendente" }] }, turnos: [{ id: "r", ordem: 3, atual: true, itens: [{ id: "a", tipo: "comando", estado: "concluido" }, { id: "b", tipo: "ferramenta", ferramenta: "Read", estado: "andamento" }] }], sala: { subagentes: { total: 0, ativos: [] } } }));
  const texto = raiz.textContent;
  assert.ok(texto.includes("[command]") && texto.includes("Step 1") && texto.includes("Read") && texto.includes(T.painel.pedidoOculto));
  assert.ok(T.painel.oculto.length > 20);
});

test("linha do turno: o esforço que vem colado ao modelo executado sai com o mesmo nome do cabeçalho", async () => {
  const { montarSecoes } = await import("../pagina/tela.js");
  const doc = docFalso();
  const linha = (modeloExecutado, sala) => {
    const raiz = doc.createElement("div");
    raiz.append(...montarSecoes(doc, { nivel: "resumo", pedido: null, tarefas: null, turnos: [{ id: "r", ordem: 11, estado: "concluido", modelo: "modelo-a", modeloExecutado, atual: true, itens: [] }], sala: { subagentes: { total: 0, ativos: [] }, ...sala } }));
    return raiz.textContent;
  };
  const sala = { modelo: "modelo-a", modeloNome: "Model A" };
  assert.ok(linha("modelo-a-xhigh", sala).includes("Turn 11 · done · Model A · Extra high"), linha("modelo-a-xhigh", sala));
  assert.ok(!linha("modelo-a-xhigh", sala).includes("xhigh"));
  // Sufixo que não é esforço conhecido fica como veio; modelo sem sufixo não ganha nada.
  assert.ok(linha("modelo-a-preview", sala).includes("Model A · preview"));
  assert.ok(linha("modelo-a", sala).includes("Turn 11 · done · Model A · "));
  assert.ok(!linha("modelo-a", sala).includes("Model A · Extra"));
});

test("o código do painel não tem porta de HTML", () => {
  const fonte = readFileSync(new URL("../pagina/tela.js", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(fonte, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\.style\.|href|DOMParser|createContextualFragment/);
});

test("medida: tamanho e tempo de uma leitura nas gravações maiores", async (t) => {
  for (const nivel of ["resumo", "conteudo"]) {
    for (const id of ["thr-000002", "thr-000001", "thr-000042"]) {
      const fonte = fonteComTexto();
      const inicio = performance.now();
      const tela = await lerTela(fonte, id, { nivel });
      const ms = performance.now() - inicio;
      t.diagnostic(`${nivel} ${id}: ${JSON.stringify(tela).length} bytes, ${ms.toFixed(1)} ms, ${tela.itensNaTela} itens`);
    }
  }
});
