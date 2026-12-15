import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";

import { ler, partida } from "../adaptadores/contrato.js";
import { ADAPTADORES_T3, provedores } from "../adaptadores/t3/adaptadores.js";
import { ErroDeSessao, criarCliente, permitido } from "../adaptadores/t3/cliente.js";
import { fabricanteDoModelo } from "../pacotes/base/marcas.js";
import { verifiedThreadTarget } from "../adaptadores/t3/vinculados.js";
import * as mapear from "../adaptadores/t3/mapear.js";
import { compor, noAndar, validar } from "../nucleo/mundo.js";
import { criarLivro } from "../nucleo/registro.js";
import { lista } from "../nucleo/texto.js";
import { fonteGravada, gravacoes } from "./apoio.js";

// As gravações foram deslocadas no tempo: a leitura mais recente cai nesta data.
const AGORA = Date.UTC(2026, 0, 15, 15, 0, 0);
// Dos 151 subagentes com dono na lista, os que pertencem a conversas que ainda têm sala.
const SUBAGENTES_NAS_SALAS = 132;

async function mundoGravado(opcoes = {}) {
  const fonte = fonteGravada(opcoes);
  const fontes = await partida(ADAPTADORES_T3, fonte);
  const lido = await ler(ADAPTADORES_T3, fonte, fontes);
  return { fonte, fontes: lido.fontes, pedacos: lido.pedacos, mundo: compor(lido.pedacos, { livro: criarLivro(), agora: AGORA, fontes: lido.fontes }) };
}

test("as 720 threads gravadas viram um mundo inteiro", async () => {
  const { fontes, pedacos, mundo } = await mundoGravado();
  assert.deepEqual(fontes.map((f) => f.estado), ["ok", "ok", "ok", "ok", "ok"]);
  assert.equal(pedacos.threads.length, 720);
  // 694 subagentes e 16 conversas delegadas por um chat de outra máquina (`delegatedFrom`), que o T3 não
  // mostra como conversas de topo: sobram 10, as mesmas que `includeSubagents: false` devolveu na prova.
  assert.equal(pedacos.threads.filter((t) => t.parentesco === "subagente").length, 710);
  assert.deepEqual(validar(mundo), []);
  assert.equal(mundo.totais.threads, 720);
  assert.equal(mundo.totais.subagentes, 710);
  // 408 subagentes têm o pai fora da lista (thread arquivada ou apagada), outros 135 descendem deles, e as
  // 16 delegadas, com os 11 subagentes delas, têm o pai noutra máquina.
  assert.equal(mundo.totais.orfaos, 570);
  assert.equal(noAndar(mundo).reduce((n, s) => n + s.subagentes.total, 0), SUBAGENTES_NAS_SALAS);
  assert.equal(mundo.totais.salas + mundo.totais.arquivo, 10);
  assert.equal(mundo.salas.filter((s) => s.estado !== "encerrada").length, 4);
  assert.equal(mundo.ambientes.length, 6);
  assert.equal(mundo.ambientes.filter((a) => a.alcancavel).length, 4);
  assert.equal(mundo.ambientes.filter((a) => a.local).length, 1);
  assert.equal(mundo.projetos.length, 12);
  assert.equal(mundo.provedores.length, 10);
  assert.deepEqual(mundo.genericos, []);
  const texto = lista(mundo);
  assert.equal(texto.ambientes.flatMap((a) => a.projetos).flatMap((p) => p.salas).length, noAndar(mundo).length);
  // O arquivo está no mundo: as encerradas que saíram do andar, com a contagem por projeto.
  assert.equal(mundo.salas.filter((s) => s.arquivada).length, mundo.totais.arquivo);
});

test("ambiente vinculado que não responde fica de pé, fora de alcance e sem carga", async () => {
  const { mundo } = await mundoGravado();
  const fora = mundo.ambientes.filter((a) => !a.alcancavel);
  assert.equal(fora.length, 2);
  for (const a of fora) assert.equal(a.carga, null);
  const semMaquina = mundo.ambientes.filter((a) => a.alcancavel && a.carga === null);
  assert.equal(semMaquina.length, 1, "um vinculado respondeu sem o bloco da máquina");
});

test("precisa de você sai de pendingRequestCount, com a thread ainda rodando", () => {
  const g = gravacoes().find((x) => x.arquivo === "avulsa-pedido-pendente.json");
  assert.equal(g.resposta.thread.status, "running");
  const lida = mapear.atividade(g.resposta);
  assert.deepEqual(lida.pedidos, [{ thread: g.resposta.thread.threadId, tipo: "pergunta", desde: g.resposta.items.at(-1).updatedAt }]);
  const semItem = mapear.atividade({ ...g.resposta, items: [] });
  assert.equal(semItem.pedidos[0].tipo, "aprovacao");
  const semPedido = mapear.atividade({ ...g.resposta, thread: { ...g.resposta.thread, pendingRequestCount: 0 } });
  assert.deepEqual(semPedido.pedidos, []);
});

test("um pedido pendente numa thread viva chega à fila da sua mesa", async () => {
  const gravado = await mundoGravado();
  assert.equal(gravado.mundo.fila.length, 0);
  const [primeira, segunda] = gravado.mundo.salas.filter((s) => s.estado === "trabalhando");
  const { mundo } = await mundoGravado({
    mexer: (g, { nome, args }) => {
      if (nome === "t3_thread_read" && args.threadId === segunda.id) g.resposta.thread.pendingRequestCount = 1;
      return g;
    },
  });
  assert.deepEqual(mundo.fila.map((f) => f.sala), [segunda.id]);
  assert.equal(mundo.salas.find((s) => s.id === segunda.id).estado, "precisa-de-voce");
  assert.equal(mundo.salas.find((s) => s.id === primeira.id).estado, "trabalhando");
});

test("conversa delegada por outra não é sala: é filha de quem a lançou, e o pedido dela sobe para essa sala", async () => {
  // A gravação traz um caso real: uma conversa cancelada com uma pergunta sem resposta, delegada por um
  // chat de outra máquina. O T3 não a mostra na barra lateral; aqui ela não vira sala nem vai para a mesa.
  const { pedacos, mundo } = await mundoGravado();
  const delegadas = gravacoes().filter((g) => g.pedido.nome === "t3_thread_list" && g.pedido.args.settled === undefined).flatMap((g) => g.resposta.threads).filter((t) => t.delegatedFrom);
  assert.equal(delegadas.length, 16);
  const comPedido = gravacoes().filter((g) => g.pedido.nome === "t3_thread_read" && g.resposta?.thread?.delegatedFrom && g.resposta.thread.pendingRequestCount > 0);
  assert.equal(comPedido.length, 1);
  for (const d of delegadas) {
    assert.equal(pedacos.threads.find((t) => t.id === d.threadId).parentesco, "subagente");
    assert.equal(pedacos.threads.find((t) => t.id === d.threadId).pai, d.delegatedFrom.threadId);
    assert.ok(!mundo.salas.some((s) => s.id === d.threadId));
  }
  assert.equal(mundo.fila.length, 0);
  // Quando quem delegou está na lista, a filha conta na sala dele e a pergunta dela chega à mesa por essa sala.
  const dona = mundo.salas.find((s) => s.estado === "trabalhando");
  const idDaFilha = comPedido[0].resposta.thread.threadId;
  const perto = await mundoGravado({
    mexer: (g, { nome }) => {
      if (nome === "t3_thread_list") for (const t of g.resposta.threads) if (t.threadId === idDaFilha) t.delegatedFrom.threadId = dona.id;
      return g;
    },
  });
  assert.deepEqual(perto.mundo.fila.map((f) => f.sala), [dona.id]);
  const sala = perto.mundo.salas.find((s) => s.id === dona.id);
  assert.deepEqual([sala.estado, sala.pedido.tipo], ["precisa-de-voce", "pergunta"]);
  assert.equal(sala.subagentes.total, mundo.salas.find((s) => s.id === dona.id).subagentes.total + 1);
});

test("esforço e tela aberta saem da atividade, e o texto dos itens não passa", () => {
  const item = (ferramenta, runId = "r2") => ({ type: "dynamic_tool", status: "completed", runId, text: JSON.stringify({ toolName: ferramenta, input: { url: "http://segredo.exemplo/painel" } }, null, 2) });
  const base = { thread: { threadId: "t", status: "running", activeRunId: "r2", pendingRequestCount: 0 }, recentRuns: [{ ordinal: 1, model: "gemini-4-neon", executedModel: "gemini-4-neon-high" }, { ordinal: 2, model: "gemini-4-neon", executedModel: "gemini-4-neon-medium" }] };
  const aberta = mapear.atividade({ ...base, items: [item("mcp__t3-code__preview_open"), item("Read")] });
  assert.deepEqual(aberta.sinal, { thread: "t", esforco: "medium", tela: { tipo: "navegador", titulo: "Navegador" } });
  assert.doesNotMatch(JSON.stringify(aberta), /segredo/);
  assert.equal(mapear.atividade({ ...base, items: [item("mcp__t3-code__preview_open"), item("mcp__t3-code__t3_preview_close")] }).sinal.tela, undefined);
  assert.equal(mapear.atividade({ ...base, items: [item("mcp__t3-code__preview_open", "r1")] }).sinal.tela, undefined, "tela de um turno antigo não conta");
  assert.deepEqual(mapear.atividade({ ...base, items: [item("mcp__t3-code__device_open")] }).sinal.tela, { tipo: "aparelho", titulo: "Aparelho" });
  // A outra grafia do nome, vista nos dados reais: servidor e ferramenta separados por ponto.
  assert.deepEqual(mapear.atividade({ ...base, items: [item("t3-code.preview_evaluate")] }).sinal.tela, { tipo: "navegador", titulo: "Navegador" });
  assert.equal(mapear.atividade({ ...base, items: [item("t3-code.preview_open"), item("t3-code.t3_preview_close")] }).sinal.tela, undefined);
  assert.equal(mapear.atividade({ ...base, items: [item("t3-code.preview_status")] }).sinal.tela, undefined, "consultar o estado não abre tela");
  assert.equal(mapear.atividade({ ...base, items: [item("outra_preview_open")] }).sinal.tela, undefined, "nome parecido de outra ferramenta não conta");
  assert.equal(mapear.atividade({ ...base, thread: { ...base.thread, status: "completed", activeRunId: null }, items: [item("mcp__t3-code__preview_open")] }).sinal.tela, undefined);
  assert.equal(mapear.atividade({ ...base, recentRuns: [{ ordinal: 1, model: "claude-opus-5-5", executedModel: "claude-opus-5-5" }], items: [] }).sinal.esforco, undefined);
});

test("estado de thread que o código não conhece vira rótulo genérico, sem erro", async () => {
  const { mundo } = await mundoGravado({
    mexer: (g, { nome }) => {
      if (nome === "t3_thread_list") for (const t of g.resposta.threads) if (t.status === "running" && !t.parentThreadId) t.status = "hibernating";
      return g;
    },
  });
  assert.deepEqual(validar(mundo), []);
  assert.ok(mundo.genericos.some((x) => x.tipo === "situacao" && x.rotulo === "hibernating"));
});

test("fonte que sumiu numa atualização do T3 deixa só o distrito dela em obras", async () => {
  const { fontes, mundo } = await mundoGravado({
    mexer: (g, { nome }) => (nome === "orchestrator_capabilities" ? { ...g, resposta: undefined, erro: { code: "tool_not_found" } } : g),
  });
  assert.deepEqual(fontes.filter((f) => f.estado !== "ok").map((f) => f.id), ["provedores"]);
  assert.deepEqual(validar(mundo), []);
  assert.equal(mundo.provedores.length, 0);
  assert.ok(mundo.salas.length > 0);
  assert.ok(mundo.salas.every((s) => Number.isInteger(mundo.tonsDeModelo[s.modelo])), "sem a lista de provedores, cada modelo ainda tem o seu tom");
});

test("o cliente só chama ferramenta de leitura", async () => {
  assert.equal(permitido("t3_thread_list", {}), true);
  assert.equal(permitido("t3_pending_request", { action: "list" }), true);
  assert.equal(permitido("t3_pending_request", { action: "respond" }), false);
  for (const nome of ["t3_thread_send", "t3_thread_update", "t3_mcp_servers_read", "t3_project_delete", "delegate_task"]) assert.equal(permitido(nome, {}), false, nome);
  let pedidos = 0;
  const cliente = criarCliente({ token: "t", fetch: async () => (pedidos++, new Response("{}")) });
  await assert.rejects(cliente.chamar("t3_thread_send", { threadId: "x", message: "oi" }), /Campus only reads: t3_thread_send is not on the read list/);
  assert.equal(pedidos, 0, "a recusa acontece antes de qualquer pedido de rede");
  assert.throws(() => criarCliente({}), ErroDeSessao);
});

test("o cliente fala MCP com um servidor de verdade e não deixa o token escapar", async (t) => {
  const TOKEN = "token-de-teste-que-nao-pode-aparecer";
  const vistos = [];
  const servidor = createServer(async (req, res) => {
    let corpo = "";
    for await (const parte of req) corpo += parte;
    const pedido = JSON.parse(corpo);
    vistos.push({ metodo: pedido.method, origem: req.headers.origin, sessao: req.headers["mcp-session-id"] });
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return res.writeHead(401).end('{"error":"invalid_mcp_credential"}');
    if (pedido.method === "initialize") return res.writeHead(200, { "content-type": "application/json", "mcp-session-id": "s1" }).end(JSON.stringify({ jsonrpc: "2.0", id: pedido.id, result: { protocolVersion: "2025-06-18", serverInfo: { name: "t3", version: "0.1" } } }));
    if (pedido.method === "notifications/initialized") return res.writeHead(202).end();
    const { name, arguments: args } = pedido.params;
    const resultado = name === "t3_thread_read" ? { isError: true, content: [{ type: "text", text: JSON.stringify({ code: "not_found", message: `nada em ${args.threadId}` }) }] } : { content: [{ type: "text", text: JSON.stringify({ environmentId: "amb", label: "Casa" }) }] };
    // Uma resposta em JSON e outra em fluxo, como o servidor pode escolher.
    if (name === "t3_environment_read") return res.writeHead(200, { "content-type": "text/event-stream" }).end(`event: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", id: pedido.id, result: resultado })}\n\n`);
    return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: pedido.id, result: resultado }));
  });
  await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
  t.after(() => servidor.close());
  const url = `http://127.0.0.1:${servidor.address().port}/mcp`;

  const cliente = criarCliente({ token: TOKEN, url });
  assert.deepEqual(await cliente.chamar("t3_environment_read", {}), { environmentId: "amb", label: "Casa" });
  assert.deepEqual(vistos.map((v) => v.metodo), ["initialize", "notifications/initialized", "tools/call"]);
  assert.equal(vistos[2].sessao, "s1");
  assert.ok(vistos.every((v) => v.origem === undefined), "pedido com Origin seria recusado pelo T3");
  const falha = await cliente.chamar("t3_thread_read", { threadId: "x" }).catch((e) => e);
  assert.match(falha.message, /t3_thread_read failed: not_found/);

  const recusado = await criarCliente({ token: "outro", url }).chamar("t3_environment_read", {}).catch((e) => e);
  assert.ok(recusado instanceof ErroDeSessao);
  for (const erro of [falha, recusado]) assert.doesNotMatch(`${erro.message} ${erro.stack}`, /token-de-teste|outro/);

  const mudo = await criarCliente({ token: TOKEN, url: "http://127.0.0.1:9/mcp", prazoMs: 2000 }).chamar("t3_environment_read", {}).catch((e) => e);
  assert.match(mudo.message, /T3 did not respond at 127\.0\.0\.1:9/);
});

test("nomes de modelo ficam legíveis", () => {
  assert.equal(mapear.nomeDoModelo("claude-opus-5-5"), "Opus 5.5");
  assert.equal(mapear.nomeDoModelo("gemini-4-neon"), "Neon");
  assert.equal(mapear.nomeDoModelo("gpt-6-luna"), "Luna");
  assert.equal(mapear.nomeDoModelo("modelo-local-03"), "modelo-local-03");
});

test("uma volta de leitura é pequena: o que muda devagar só é relido de minuto em minuto", async () => {
  const fonte = fonteGravada();
  const fontes = await partida(ADAPTADORES_T3, fonte);
  const guardado = new Map();
  const porVolta = [];
  // Sete voltas de 10 em 10 segundos: a primeira lê tudo; as cinco seguintes, só as conversas não
  // encerradas (uma página) e a atividade delas; a sétima, um minuto depois, relê tudo.
  for (let volta = 0; volta < 7; volta++) {
    const antes = fonte.chamadas.length;
    const lido = await ler(ADAPTADORES_T3, fonte, fontes, { guardado, agora: AGORA + volta * 10_000 });
    assert.ok(lido.fontes.every((f) => f.estado === "ok"));
    // O que não foi relido continua no mundo: os pedaços são os mesmos em toda volta.
    assert.deepEqual([lido.pedacos.ambientes.length, lido.pedacos.projetos.length, lido.pedacos.provedores.length, lido.pedacos.threads.length], [6, 12, 10, 720]);
    const feitas = fonte.chamadas.slice(antes);
    porVolta.push({
      total: feitas.length,
      lentas: feitas.filter((c) => !/^t3_thread_/.test(c.nome)).length,
      listas: feitas.filter((c) => c.nome === "t3_thread_list").map((c) => (c.args.settled === false ? "vivas" : "todas")).join(" "),
    });
  }
  // Projetos a cada 30 s. A busca de GPTs omitidos só roda com a lista a cada minuto.
  assert.deepEqual(fonte.chamadas.filter(c => c.args.search).map(c => c.args.search), ["gpt-", "gpt-"]);
  assert.deepEqual(porVolta.map((v) => v.lentas), [10, 0, 0, 2, 0, 0, 10]);
  const cheia = Array(8).fill("todas").join(" ");
  assert.deepEqual(porVolta.map((v) => v.listas), [cheia, "vivas", "vivas", "vivas", "vivas", "vivas", cheia]);
  // Uma leitura de atividade por conversa não encerrada (12 nas gravações).
  assert.deepEqual(porVolta.map((v) => v.total), [30, 13, 13, 15, 13, 13, 30]);
});

test("entre duas leituras da lista inteira, o que muda numa conversa viva aparece na volta seguinte", async () => {
  const viva = gravacoes().find((g) => g.pedido.args?.settled === false).resposta.threads;
  const alvo = viva.find((t) => !t.relationshipToParent && !t.delegatedFrom && t.status === "idle");
  const nova = { ...alvo, threadId: "thr-nova", title: "Conversa aberta agora", status: "running" };
  let passo = 0;
  const fonte = fonteGravada({
    mexer: (g, { nome, args }) => {
      if (nome !== "t3_thread_list" || args.settled !== false) return g;
      if (passo >= 1) for (const t of g.resposta.threads) if (t.threadId === alvo.threadId) t.status = "running";
      if (passo >= 2) g.resposta.threads.push(structuredClone(nova));
      if (passo >= 3) g.resposta.threads = g.resposta.threads.filter((t) => t.threadId !== viva[0].threadId);
      return g;
    },
  });
  const fontes = await partida(ADAPTADORES_T3, fonte);
  const guardado = new Map();
  const volta = async (n) => {
    passo = n;
    const antes = fonte.chamadas.length;
    const lido = await ler(ADAPTADORES_T3, fonte, fontes, { guardado, agora: AGORA + n * 10_000 });
    return { threads: lido.pedacos.threads, paginas: fonte.chamadas.slice(antes).filter((c) => c.nome === "t3_thread_list").length };
  };
  const inicio = await volta(0);
  assert.equal(inicio.threads.find((t) => t.id === alvo.threadId).situacao, "parado");
  // Mudou de estado: uma página basta.
  const mudou = await volta(1);
  assert.deepEqual([mudou.paginas, mudou.threads.find((t) => t.id === alvo.threadId).situacao], [1, "trabalhando"]);
  assert.equal(mudou.threads.length, inicio.threads.length);
  // Conversa nova: entra sem reler a lista inteira.
  const entrou = await volta(2);
  assert.deepEqual([entrou.paginas, entrou.threads.length], [1, inicio.threads.length + 1]);
  assert.equal(entrou.threads.find((t) => t.id === "thr-nova").nome, "Conversa aberta agora");
  // Uma conversa viva saiu da página (encerrada, arquivada ou apagada): sai do andar na hora, como encerrada,
  // sem reler a lista inteira. Um minuto depois a lista inteira é relida e o que ela disser é o que vale
  // (aqui, a gravação, que não traz a conversa nova e ainda dá a outra como viva).
  const saiu = await volta(3);
  assert.equal(saiu.paginas, 1);
  assert.deepEqual([inicio, saiu].map((v) => v.threads.find((t) => t.id === viva[0].threadId).encerrada), [false, true]);
  assert.equal(saiu.threads.find((t) => t.id === viva[0].threadId).encerradaEm, new Date(AGORA + 30_000).toISOString());
  const minutoDepois = await volta(6);
  assert.equal(minutoDepois.paginas, 8);
  assert.equal(minutoDepois.threads.length, inicio.threads.length);
  assert.equal(minutoDepois.threads.find((t) => t.id === viva[0].threadId).encerrada, false);
});


test("a família OpenAI preserva versão do Astra, origem qualificada e esforço Ultra", () => {
  for (const id of ["gpt-6.3-astra", "openai/gpt-6.3-astra", "openai-api/gpt-6.3-astra"]) {
    assert.equal(mapear.nomeDoModelo(id), "Astra 6.3");
    assert.equal(fabricanteDoModelo(id), "openai");
    const r = mapear.atividade({ recentRuns: [{ model: id, executedModel: id + "-ultra" }] });
    assert.equal(r.sinal.esforco, "ultra");
  }
  assert.notEqual(fabricanteDoModelo("gemini-4-neon"), "openai");
});

test("a busca complementar junta GPTs por instância e conserva as restrições da lista inicial", async () => {
  const instancia = (id, modelos, omitidos, aceita = true) => ({
    providerInstanceId: id, models: modelos.map(id => ({ id })), omittedModels: omitidos, canRunChildTask: aceita,
  });
  const consultas = [];
  const fonte = { async chamar(nome, { search }) {
    assert.equal(nome, "orchestrator_capabilities");
    consultas.push(search);
    if (!search) return { providers: [instancia("a", ["gpt-6.3-astra"], 2, false), instancia("b", [], 3)] };
    if (search === "gpt-") return { providers: [
      instancia("a", ["gpt-6.3-astra", "gpt-6-sol"], 1), instancia("b", ["openai-api/gpt-6.2-sol", "outro"], 0),
      instancia("nao-listado", ["gpt-6-sol"], 0),
    ] };
    return { providers: [instancia("a", ["gpt-5.6-luna"], 0)] };
  }};
  const resultado = await provedores.ler(fonte);
  const m = compor(resultado, { livro: criarLivro(), agora: AGORA });
  assert.deepEqual(m.provedores.map(p => p.modelos.map(x => x.id)), [
    ["gpt-6.3-astra", "gpt-6-sol", "gpt-5.6-luna"], ["openai-api/gpt-6.2-sol"],
  ]);
  assert.deepEqual(consultas, [undefined, "gpt-", "gpt-5"]);
  assert.deepEqual(m.provedores.map(p => p.omitidos), [undefined, 2]);
  assert.match(lista(m).provedores[0].texto, /Unavailable for subagent tasks/);
  assert.match(lista(m).provedores[1].texto, /Accepts subagent tasks/);
  const parcial = await provedores.ler({ chamar(nome, args) {
    if (args.search) throw new Error("search unavailable");
    return fonte.chamar(nome, args);
  }});
  assert.equal(parcial.provedores[0].omitidos, 2);
  assert.equal(parcial.provedores[0].modelos.length, 1);
});

test("link web da conversa vinculada confere ambiente e id e não usa o título como endereço", () => {
  const link = (valor) => mapear.thread({ threadId: "t:1", link: valor }, "norte").link;
  const web = "https://app.t3.codes/threads/norte/t%3A1";
  assert.equal(link(web), web);
  assert.equal(link("[Title [test]](t3-thread://v2/norte/t:1)"), web);
  assert.equal(link("t3-thread://v2/norte/t%3A1"), web);
  assert.equal(link("[Title](t3-thread://v2/sul/t:1)"), null);
  assert.equal(link("[Title](t3-thread://v2/norte/t:2)"), null);
  assert.equal(link("[Title](data:text/plain,test)"), null);
});

test("recorded T3 projects can verify one exact active run without exposing activity or relying on the sample", async () => {
  const { fonte, mundo } = await mundoGravado();
  const room = mundo.salas.find(s => s.id === "thr-000001");
  const target = await verifiedThreadTarget(fonte, () => AGORA)(room, mundo);
  assert.equal(target?.session, room.id);
  assert.equal(target.updated, "run-000001");
  assert.ok(!Object.hasOwn(target, "items"));
  assert.equal(fonte.chamadas.at(-1).args.limit, 1);
  assert.equal(mapear.thread({ archived: true, settled: false }, "current").encerrada, true);
});
