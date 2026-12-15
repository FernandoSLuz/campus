import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { ler, partida } from "../adaptadores/contrato.js";
import { FORMAS, adaptadoresDemo, gerar } from "../adaptadores/demo/gerador.js";
import { TETO_DE_SALAS, compor, diferenca, noAndar, validar } from "../nucleo/mundo.js";
import { abrirLivro, caminhoPadrao, criarLivro } from "../nucleo/registro.js";
import { fraseDaSala, lista } from "../nucleo/texto.js";

const AGORA = Date.UTC(2026, 0, 15, 15, 0, 0);
const HORA = 3600 * 1000;
const base = (threads, extra = {}) => ({
  ambientes: [{ id: "a1", nome: "Ambiente", local: true }],
  projetos: [{ id: "p1", ambiente: "a1", nome: "Projeto" }],
  provedores: [{ id: "x", nome: "X", modelos: [{ id: "m1", nome: "Um", niveis: ["low", "high"] }, { id: "m2", nome: "Dois", niveis: [] }] }],
  threads,
  ...extra,
});
const th = (id, mais = {}) => ({ id, projeto: "p1", nome: `Conversa ${id}`, situacao: "trabalhando", encerrada: false, provedor: "x", modelo: "m1", parentesco: null, atualizadaEm: new Date(AGORA - HORA).toISOString(), ...mais });
const posicoes = (mundo) => Object.fromEntries(noAndar(mundo).map((s) => [s.id, `${s.projeto}#${s.vaga}`]));
const tons = (mundo) => ({ a: Object.fromEntries(mundo.ambientes.map((a) => [a.id, a.tom])), p: Object.fromEntries(mundo.projetos.map((p) => [p.id, p.tom])), m: mundo.tonsDeModelo });

test("o estado da sala segue a urgência: pedido, erro, trabalho, conclusão, adiada, parada, encerrada", () => {
  const mundo = compor(
    base(
      [
        th("t1"),
        th("t2", { situacao: "erro" }),
        th("t3", { situacao: "concluido" }),
        th("t4", { situacao: "parado" }),
        th("t5", { situacao: "parado", adiadaAte: new Date(AGORA + HORA).toISOString() }),
        th("t6", { situacao: "concluido", encerrada: true, encerradaEm: new Date(AGORA - HORA).toISOString() }),
        th("t7"),
        th("t8", { situacao: "parado", adiadaAte: new Date(AGORA - HORA).toISOString() }),
      ],
      { pedidos: [{ thread: "t7", tipo: "aprovacao", desde: new Date(AGORA - 600000).toISOString() }] },
    ),
    { livro: criarLivro(), agora: AGORA },
  );
  assert.deepEqual(Object.fromEntries(mundo.salas.map((s) => [s.id, s.estado])), { t1: "trabalhando", t2: "erro", t3: "concluido", t4: "parado", t5: "dormindo", t6: "encerrada", t7: "precisa-de-voce", t8: "parado" });
  assert.deepEqual(validar(mundo), []);
});

test("thread rodando com pedido pendente precisa de você, e o pedido de um subagente sobe para a sala", () => {
  const mundo = compor(
    base([th("t1"), th("t2"), th("s1", { pai: "t2", parentesco: "subagente" }), th("s2", { pai: "s1", parentesco: "subagente" })], {
      pedidos: [
        { thread: "t1", tipo: "pergunta", desde: new Date(AGORA - 5 * 60000).toISOString() },
        { thread: "s2", tipo: "pergunta", desde: new Date(AGORA - 30 * 60000).toISOString() },
      ],
    }),
    { livro: criarLivro(), agora: AGORA },
  );
  assert.equal(mundo.salas.length, 2);
  assert.deepEqual(mundo.fila.map((f) => f.sala), ["t2", "t1"], "quem espera há mais tempo vem primeiro");
  assert.equal(mundo.salas.find((s) => s.id === "t2").pedido.de, "s2");
  assert.equal(mundo.salas.find((s) => s.id === "t2").subagentes.total, 2);
  assert.deepEqual(validar(mundo), []);
});

test("encerrada antiga vai para o arquivo; recente, fixada ou com pedido fica", () => {
  const velha = new Date(AGORA - 30 * HORA).toISOString();
  const mundo = compor(
    base([
      th("t1", { encerrada: true, encerradaEm: velha }),
      th("t2", { encerrada: true, encerradaEm: new Date(AGORA - 2 * HORA).toISOString() }),
      th("t3", { encerrada: true, encerradaEm: velha, fixada: true }),
      th("t4"),
    ]),
    { livro: criarLivro(), agora: AGORA },
  );
  assert.deepEqual(noAndar(mundo).map((s) => s.id).sort(), ["t2", "t3", "t4"]);
  assert.equal(mundo.projetos[0].arquivo, 1);
  assert.equal(mundo.totais.arquivo, 1);
  // A do arquivo não sai do mundo: fica em `salas` marcada, encerrada, sem vaga e sem gente.
  const t1 = mundo.salas.find((s) => s.id === "t1");
  assert.deepEqual([t1.arquivada, t1.estado, t1.vaga, t1.estagiarios.length], [true, "encerrada", null, 0]);
  assert.equal(mundo.totais.salas, 3);
  assert.deepEqual(validar(mundo), []);
});

test("o teto do andar corta as encerradas mais antigas e nunca uma sala viva", () => {
  const threads = [];
  for (let i = 0; i < 6; i++) threads.push(th(`viva${i}`));
  for (let i = 0; i < 6; i++) threads.push(th(`fim${i}`, { encerrada: true, encerradaEm: new Date(AGORA - (i + 1) * HORA).toISOString() }));
  const mundo = compor(base(threads), { livro: criarLivro(), agora: AGORA, tetoDeSalas: 8 });
  assert.equal(noAndar(mundo).length, 8);
  assert.deepEqual(noAndar(mundo).filter((s) => s.estado === "encerrada").map((s) => s.id).sort(), ["fim0", "fim1"]);
  // As cortadas pelo teto vão para o arquivo, a mais recente primeiro.
  assert.deepEqual(mundo.salas.filter((s) => s.arquivada).map((s) => s.id), ["fim2", "fim3", "fim4", "fim5"]);
  const apertado = compor(base(threads), { livro: criarLivro(), agora: AGORA, tetoDeSalas: 3 });
  assert.equal(noAndar(apertado).length, 6, "as seis vivas ficam mesmo acima do teto");
  assert.equal(apertado.projetos[0].arquivo, 6);
});

test("situação desconhecida não derruba nada: a sala fica parada e o rótulo aparece nos genéricos", () => {
  const mundo = compor(base([th("t1", { situacao: "hibernando" })]), { livro: criarLivro(), agora: AGORA });
  assert.equal(mundo.salas[0].estado, "parado");
  assert.deepEqual(mundo.genericos, [{ tipo: "situacao", rotulo: "hibernando", onde: "t1" }]);
  assert.deepEqual(validar(mundo), []);
});

test("new state lives in campus while existing room registries stay in use", (t) => {
  const base = mkdtempSync(join(tmpdir(), "campus-state-"));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const env = { XDG_STATE_HOME: base };
  const old = join(base, "t3-campus", "livro.json");
  const current = join(base, "campus", "livro.json");
  assert.equal(caminhoPadrao(env), current);
  mkdirSync(join(base, "t3-campus"));
  writeFileSync(old, "keep");
  assert.equal(caminhoPadrao(env), old);
  mkdirSync(join(base, "campus"));
  writeFileSync(current, "new");
  assert.equal(caminhoPadrao(env), current);
  assert.equal(caminhoPadrao({ ...env, CAMPUS_ESTADO: base }), join(base, "livro.json"));
  assert.equal(readFileSync(old, "utf8"), "keep");
});

function temporaryRegistry(t) {
  const folder = mkdtempSync(join(tmpdir(), "campus-livro-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return join(folder, "livro.json");
}

test("restarting and changing the thread list preserves positions and colors", (t) => {
  const caminho = temporaryRegistry(t);
  const threads = ["d", "b", "a", "c", "e"].map((id) => th(id));
  const extra = { ambientes: [{ id: "a1", nome: "A" }, { id: "a0", nome: "Z" }], projetos: [{ id: "p1", ambiente: "a1", nome: "P" }, { id: "p0", ambiente: "a0", nome: "Q" }] };

  let livro = abrirLivro(caminho);
  const primeiro = compor(base(threads, extra), { livro, agora: AGORA });
  assert.equal(livro.gravar(), true);

  // Reinício com os mesmos dados em outra ordem: tudo igual, e nada a gravar.
  livro = abrirLivro(caminho);
  const segundo = compor(base([...threads].reverse(), { ambientes: [...extra.ambientes].reverse(), projetos: [...extra.projetos].reverse() }), { livro, agora: AGORA });
  assert.deepEqual(posicoes(segundo), posicoes(primeiro));
  assert.deepEqual(tons(segundo), tons(primeiro));
  assert.equal(livro.gravar(), false);

  // Entra uma thread com id menor que todos, um projeto, um ambiente e um modelo novos; sai a "b".
  livro = abrirLivro(caminho);
  const novas = [th("0-nova"), th("zz", { modelo: "m0-novo" }), ...threads.filter((t) => t.id !== "b"), th("b", { encerrada: true, encerradaEm: new Date(AGORA - 90 * HORA).toISOString() })];
  const terceiro = compor(
    base(novas, { ambientes: [{ id: "a-novo", nome: "N" }, ...extra.ambientes], projetos: [{ id: "p-novo", ambiente: "a-novo", nome: "N" }, ...extra.projetos] }),
    { livro, agora: AGORA },
  );
  livro.gravar();
  for (const id of ["a", "c", "d", "e"]) assert.equal(posicoes(terceiro)[id], posicoes(primeiro)[id], `a sala ${id} mudou de lugar`);
  // A "b" foi para o arquivo: a vaga dela fica lembrada, e quem chega pega outra (há vaga livre abaixo do teto).
  assert.notEqual(posicoes(terceiro)["0-nova"], posicoes(primeiro).b, "quem chegou tomou a vaga da sala arquivada");
  assert.equal(terceiro.salas.find((s) => s.id === "b")?.arquivada, true);
  for (const [id, tom] of Object.entries(tons(primeiro).a)) assert.equal(tons(terceiro).a[id], tom);
  for (const [id, tom] of Object.entries(tons(primeiro).p)) assert.equal(tons(terceiro).p[id], tom);
  for (const [id, tom] of Object.entries(tons(primeiro).m)) assert.equal(tons(terceiro).m[id], tom);
  assert.equal(new Set(Object.values(tons(terceiro).m)).size, Object.keys(tons(terceiro).m).length, "dois modelos com o mesmo tom");
  assert.deepEqual(validar(terceiro), []);

  // A "b" acorda: volta para a vaga dela, sem tirar ninguém do lugar.
  livro = abrirLivro(caminho);
  const quarto = compor(base([...novas.filter((t) => t.id !== "b"), th("b")]), { livro, agora: AGORA });
  for (const s of noAndar(terceiro)) assert.equal(posicoes(quarto)[s.id], posicoes(terceiro)[s.id]);
  assert.equal(posicoes(quarto).b, posicoes(primeiro).b, "a sala que acordou não voltou para a vaga dela");
  assert.deepEqual(validar(quarto), []);

  // O livro em disco não guarda nome de nada, só ids e números.
  assert.doesNotMatch(readFileSync(caminho, "utf8"), /Conversa|Projeto|Ambiente/);
});

test("a damaged registry raises an error instead of silently starting over", (t) => {
  const caminho = temporaryRegistry(t);
  writeFileSync(caminho, "{ meio arquivo");
  assert.throws(() => abrirLivro(caminho), /could not read the room registry/);
});

test("diferença: mundo igual não pede desenho; troca de modelo vem marcada", () => {
  const livro = criarLivro();
  const a = compor(base([th("t1"), th("t2")]), { livro, agora: AGORA });
  const b = compor(base([th("t1"), th("t2")]), { livro, agora: AGORA + 60000 });
  assert.deepEqual(diferenca(a, b), []);
  const c = compor(base([th("t1", { modelo: "m2" }), th("t2", { situacao: "erro" }), th("t3")]), { livro, agora: AGORA });
  const d = diferenca(a, c);
  assert.deepEqual(d.find((m) => m.id === "t1"), { tipo: "sala", id: "t1", o: "mudou", campos: ["modelo"], troca: { de: "m1", para: "m2" } });
  assert.deepEqual(d.find((m) => m.id === "t2").campos, ["estado"]);
  assert.equal(d.find((m) => m.id === "t3").o, "entrou");
  assert.deepEqual(diferenca(null, a), [{ tipo: "tudo" }]);
});

test("fonte que falha deixa o distrito em obras e o resto do mundo de pé", async () => {
  const { fonte, adaptadores } = adaptadoresDemo({ forma: "pequena", agora: AGORA });
  adaptadores.find((a) => a.id === "provedores").sondar = async () => ({ ok: false, motivo: "ferramenta ausente" });
  adaptadores.find((a) => a.id === "sinais").sondar = async () => {
    throw new Error("caiu");
  };
  const fontes = await partida(adaptadores, fonte);
  assert.deepEqual(fontes.filter((f) => f.estado !== "ok"), [{ id: "provedores", estado: "em-obras", motivo: "ferramenta ausente" }, { id: "sinais", estado: "em-obras", motivo: "caiu" }]);
  adaptadores.find((a) => a.id === "pedidos").ler = async () => ({ pedidos: "não é lista" });
  const lido = await ler(adaptadores, fonte, fontes);
  assert.equal(lido.fontes.find((f) => f.id === "pedidos").estado, "em-obras");
  const mundo = compor(lido.pedacos, { livro: criarLivro(), agora: AGORA, fontes: lido.fontes });
  assert.deepEqual(validar(mundo), []);
  assert.ok(mundo.salas.length > 0);
  assert.equal(mundo.fila.length, 0);
  const texto = lista(mundo);
  assert.deepEqual(texto.obras.map((o) => o.id), ["pedidos", "provedores", "sinais"]);
  assert.equal(texto.obras[1].texto, "Providers · under construction · ferramenta ausente");
  assert.equal(fraseDaSala(mundo, mundo.salas[0]), "Login route · Working · claude-fable-5-2, effort not reported · via claude · 1 active subagent: Write the summary 1 (Working)");
});

test("a demonstração tem a forma medida e é sempre a mesma", async () => {
  const { fonte, adaptadores } = adaptadoresDemo({ forma: "real", agora: AGORA });
  const fontes = await partida(adaptadores, fonte);
  const { pedacos } = await ler(adaptadores, fonte, fontes);
  const topo = pedacos.threads.filter((t) => t.parentesco !== "subagente");
  // As 720 medidas, mais os andares dos dois prédios vinculados (3 conversas em cada, desde o marco 4).
  assert.equal(pedacos.threads.length, 720 + 2 * FORMAS.real.salasFora);
  assert.equal(topo.length, FORMAS.real.topo + 2 * FORMAS.real.salasFora);
  assert.equal(pedacos.threads.filter((t) => t.encerrada).length, 707);
  const mundo = compor(pedacos, { livro: criarLivro(), agora: AGORA, fontes });
  assert.deepEqual(validar(mundo), []);
  assert.equal(mundo.totais.salas, 14 + 2 * FORMAS.real.salasFora);
  assert.equal(mundo.projetos.find((p) => p.id === "proj-001").salas, 14);
  assert.equal(mundo.totais.arquivo, 12);
  assert.deepEqual([...new Set(noAndar(mundo).filter((s) => s.projeto === "proj-001").map((s) => s.estado))].sort(), ["concluido", "dormindo", "encerrada", "erro", "precisa-de-voce", "trabalhando"]);
  assert.equal(mundo.fila.length, 2);
  assert.deepEqual(gerar({ forma: "real", agora: AGORA }), gerar({ forma: "real", agora: AGORA }));
  assert.notDeepEqual(gerar({ forma: "real", agora: AGORA, semente: 8 }).pedacos.threads, fonte.pedacos.threads);
});

test("o espelho em texto diz tudo o que a sala mostra", () => {
  const { pedacos } = gerar({ forma: "pequena", agora: AGORA });
  const mundo = compor(pedacos, { livro: criarLivro(), agora: AGORA });
  const texto = lista(mundo);
  assert.equal(texto.fila[0].texto, "Approval · Login route · Aurora · 7 min ago");
  // Desde o marco 3 a sala que trabalha ou espera você diz também a ferramenta em uso.
  const frases = texto.ambientes[0].projetos[0].salas.map((s) => s.texto);
  assert.ok(frases.includes("Search · Working · Hydrogen, Low effort · via Antigravity · screen open: Device · Browser (preview_open)"), frases.join("\n"));
  assert.ok(frases.includes("Login route · Needs input (approval, 7 min ago) · Fable 5.2, Medium effort · via Claude · Terminal · 1 active subagent: Write the summary 1 (Working)"), frases.join("\n"));
  assert.ok(frases.includes("Database migration · Working · Opus 5.5, Extra high effort · via Claude · Editing files · pinned"), frases.join("\n"));
  // A demonstração dá os cinco casos da cota: duas janelas, crédito de reset, sem cota com reset, não informada e desligado.
  assert.deepEqual(texto.provedores.map((p) => p.texto), [
    "Claude · 26% usage left (Weekly) · resets in 4 days · 59% usage left (Session) · resets in 3 h",
    "Antigravity · 35% usage left (Daily) · resets in 5 h · 1 reset credit",
    "Codex · out of usage (Monthly) · resets in 2 h",
    "Cursor · usage not reported",
    "OpenCode · turned off · usage not reported",
  ]);
  for (const s of mundo.salas) assert.match(fraseDaSala(mundo, s), /, ((Minimal|Low|Medium|High|Extra high|Max) effort|effort not reported) · via /);
});

test("subagente ativo é o que trabalha ou espera você; parado e não encerrado conta só no total", () => {
  const sub = (id, mais) => th(id, { parentesco: "subagente", pai: "t1", ...mais });
  const mundo = compor(
    base([th("t1", { situacao: "concluido" }), sub("s1"), sub("s2", { situacao: "parado" }), sub("s3", { situacao: "concluido" }), sub("s4", { situacao: "parado", encerrada: true }), sub("s5", { situacao: "parado" })], {
      pedidos: [{ thread: "s5", tipo: "pergunta", desde: new Date(AGORA - 60000).toISOString() }],
    }),
    { livro: criarLivro(), agora: AGORA },
  );
  const sala = mundo.salas.find((s) => s.id === "t1");
  assert.deepEqual(sala.subagentes, { total: 5, ativos: 2 });
  assert.deepEqual(sala.estagiarios.map((e) => [e.id, e.estado]), [["s1", "trabalhando"], ["s5", "precisa-de-voce"]]);
});

test("filha sem pai na lista que trabalha e espera você ganha sala enquanto espera; pedido velho de filha parada não", () => {
  const orfa = (id, mais) => th(id, { parentesco: "subagente", pai: "de-outra-maquina", ...mais });
  const pedidos = [
    { thread: "viva", tipo: "pergunta", desde: new Date(AGORA - 120000).toISOString() },
    { thread: "velha", tipo: "pergunta", desde: new Date(AGORA - 30 * HORA).toISOString() },
  ];
  const threads = [th("t1"), orfa("viva"), orfa("velha", { situacao: "parado" }), orfa("quieta"), th("neta", { parentesco: "subagente", pai: "viva" })];
  const livro = criarLivro();
  const mundo = compor(base(threads, { pedidos }), { livro, agora: AGORA });
  assert.deepEqual(validar(mundo), []);
  assert.deepEqual(mundo.salas.map((s) => s.id).sort(), ["t1", "viva"]);
  const sala = mundo.salas.find((s) => s.id === "viva");
  assert.deepEqual([sala.estado, sala.pedido.tipo, sala.origem, sala.subagentes.total], ["precisa-de-voce", "pergunta", "de-outra-maquina", 1]);
  assert.deepEqual(mundo.fila.map((f) => f.sala), ["viva"]);
  // "velha" e "quieta" continuam só na conta; "viva" e a filha dela deixaram de ser órfãs.
  assert.deepEqual([mundo.totais.subagentes, mundo.totais.orfaos], [3, 2]);
  // Respondido o pedido, a sala some e a mesa esvazia.
  const depois = compor(base(threads, { pedidos: pedidos.slice(1) }), { livro, agora: AGORA });
  assert.deepEqual(depois.salas.map((s) => s.id), ["t1"]);
  assert.deepEqual(depois.fila, []);
});

test("thread que some da lista solta a vaga: o livro não guarda vaga de quem não existe mais", () => {
  const livro = criarLivro();
  compor(base([th("t1"), th("t2")]), { livro, agora: AGORA });
  const depois = compor(base([th("t2"), th("t3")]), { livro, agora: AGORA });
  assert.deepEqual(posicoes(depois), { t2: "p1#1", t3: "p1#0" });
  assert.deepEqual(Object.keys(livro.exportar().grupos["sala:p1"].vagas).sort(), ["t2", "t3"]);
  // Se voltar e ninguém ocupou o lugar dela, volta para o mesmo lugar.
  const livro2 = criarLivro();
  compor(base([th("t1"), th("t2")]), { livro: livro2, agora: AGORA });
  compor(base([th("t2")]), { livro: livro2, agora: AGORA });
  assert.deepEqual(posicoes(compor(base([th("t2"), th("t1")]), { livro: livro2, agora: AGORA })), { t1: "p1#0", t2: "p1#1" });
});
