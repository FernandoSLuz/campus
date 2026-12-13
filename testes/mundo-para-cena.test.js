// O contrato "Dados da cena" do marco 2: o que `dadosDoAndar` entrega sobre provedores (estado, cota, reset,
// janela, créditos) e salas (cabo), inclusive quando o mundo vem sem esses campos.
import assert from "node:assert/strict";
import test from "node:test";

import { CENAS_DO_CAMPUS, gerar } from "../adaptadores/demo/gerador.js";
import { compor, validar } from "../nucleo/mundo.js";
import { lista, provedorEmTexto } from "../nucleo/texto.js";
import { criarLivro } from "../nucleo/registro.js";
import { TETO_DE_RACKS, TETO_DO_NOME_DA_JANELA, andarEmFoco, campusDoMundo, dadosDoAndar, DURACAO_DA_PASSAGEM, salasNoAndar } from "../pagina/mundo-para-cena.js";
import { TETO_DE_RACKS as TETO_DO_PACOTE, modeloDaSala, modeloPorId, racksDoProvedor } from "../pacotes/base/modelos.js";

const AGORA = Date.UTC(2026, 0, 15, 15, 0, 0);
const mundoDemo = () => compor(gerar({ forma: "real", agora: AGORA }).pedacos, { livro: criarLivro(), agora: AGORA });
const dadosDe = (mundo) => dadosDoAndar(mundo, andarEmFoco(mundo));
const CAMPOS_DO_PROVEDOR = ["id", "nome", "modelos", "estado", "cota", "reset", "janela", "creditos"];

test("todo provedor da cena traz os campos do contrato, e o valor de cada um vem da cota do mundo", () => {
  const mundo = mundoDemo();
  const dados = dadosDe(mundo);
  assert.ok(dados.provedores.length > 0);
  for (const p of dados.provedores) {
    for (const campo of CAMPOS_DO_PROVEDOR) assert.ok(campo in p, `${p.id} sem ${campo}`);
    const doMundo = mundo.provedores.find((x) => x.id === p.id);
    assert.equal(p.estado, doMundo.estado ?? null);
    if (!doMundo.cota) {
      assert.deepEqual([p.cota, p.reset, p.janela, p.creditos], [null, null, null, null]);
      continue;
    }
    assert.equal(p.cota, Math.max(0, 1 - doMundo.cota.usado));
    const janela = doMundo.cota.janelas.find((j) => j.id === doMundo.cota.janela);
    assert.equal(p.janela, janela.rotulo);
    assert.equal(p.creditos, doMundo.cota.creditos ?? null);
    // O reset só aparece quando não resta nada: é o que a placa escura diz.
    assert.equal(p.reset !== null, doMundo.cota.usado >= 1);
  }
});

test("toda sala com provedor e modelo na sala dos servidores ganha cabo, e ele pulsa só enquanto ela trabalha", () => {
  const dados = dadosDe(mundoDemo());
  assert.ok(dados.salas.some((s) => s.cabo?.pulsa) && dados.salas.some((s) => s.cabo && !s.cabo.pulsa));
  for (const s of dados.salas) {
    assert.ok(s.cabo, `${s.id} sem cabo`);
    assert.deepEqual(s.cabo, { provedor: s.provedor, modelo: s.modelo, pulsa: s.estado === "trabalhando" });
    const dono = dados.provedores.find((p) => p.id === s.cabo.provedor);
    assert.ok(dono?.modelos.some((m) => m.id === s.cabo.modelo), `${s.id}: o rack ${s.cabo.modelo} não existe`);
  }
});

test("campos ausentes ou estranhos viram null, sem erro", () => {
  const mundo = mundoDemo();
  const [a, b, c] = mundo.provedores.filter((p) => p.cota);
  // Sem estado, sem janelas e sem créditos.
  delete a.estado;
  a.cota = { usado: 0.3 };
  // Estado que a cena não conhece, janela que não está na lista, créditos que não são inteiros ≥ 0.
  b.estado = "em-manutencao";
  b.cota = { ...b.cota, janela: "nenhuma", creditos: -1 };
  c.cota = { ...c.cota, creditos: 1.5 };
  const dados = dadosDe(mundo);
  const pa = dados.provedores.find((p) => p.id === a.id);
  const pb = dados.provedores.find((p) => p.id === b.id);
  const pc = dados.provedores.find((p) => p.id === c.id);
  assert.deepEqual([pa.estado, pa.cota, pa.janela, pa.creditos], [null, 0.7, null, null]);
  assert.deepEqual([pb.estado, pb.janela, pb.creditos], [null, null, null]);
  assert.equal(pc.creditos, null);
});

test("janela sem rótulo leva o nome do tipo; rótulo comprido é cortado para a placa", () => {
  const mundo = mundoDemo();
  const [a, b] = mundo.provedores.filter((p) => p.cota);
  a.cota = { usado: 0.5, janela: "x", janelas: [{ id: "x", tipo: "semana", rotulo: null, usado: 0.5, voltaEm: null }], creditos: 0 };
  b.cota = { usado: 0.5, janela: "y", janelas: [{ id: "y", tipo: "outra", rotulo: "Pacote de horas extras do trimestre", usado: 0.5, voltaEm: null }], creditos: 4 };
  const dados = dadosDe(mundo);
  assert.equal(dados.provedores.find((p) => p.id === a.id).janela, "Weekly");
  assert.equal(dados.provedores.find((p) => p.id === a.id).creditos, 0);
  const longa = dados.provedores.find((p) => p.id === b.id).janela;
  assert.ok([...longa].length <= TETO_DO_NOME_DA_JANELA, longa);
  assert.ok(longa.endsWith("…"));
});

test("sala com provedor que o mundo não anuncia ganha vão genérico, rack e cabo", () => {
  const mundo = mundoDemo();
  const sala = mundo.salas.find((s) => s.estado === "trabalhando");
  sala.provedor = "heron";
  sala.modelo = "heron-wing-1";
  const dados = dadosDe(mundo);
  const vao = dados.provedores.find((p) => p.id === "heron");
  assert.ok(vao, "sem vão para o provedor desconhecido");
  assert.deepEqual([vao.estado, vao.cota, vao.reset, vao.janela, vao.creditos], [null, null, null, null, null]);
  assert.ok(vao.modelos.some((m) => m.id === "heron-wing-1"));
  assert.deepEqual(dados.salas.find((s) => s.id === sala.id).cabo, { provedor: "heron", modelo: "heron-wing-1", pulsa: true });
});

test("provedor que o código não conhece, vindo pelos adaptadores: passa pelo núcleo e chega à cena e à lista só pelos dados", () => {
  // Tudo inventado: id, nome, modelo e nível de esforço que nenhuma tabela do código tem.
  const pedacos = gerar({ forma: "pequena", agora: AGORA }).pedacos;
  pedacos.provedores.push({ id: "heron", nome: "Heron", estado: "pronto", modelos: [{ id: "heron-wing-1", nome: "Wing 1", niveis: ["low", "turbo"] }] });
  const thread = pedacos.threads.find((t) => t.situacao === "trabalhando" && !t.pai);
  Object.assign(thread, { provedor: "heron", modelo: "heron-wing-1" });
  const mundo = compor(pedacos, { livro: criarLivro(), agora: AGORA });
  assert.deepEqual(validar(mundo), []);
  const doMundo = mundo.provedores.find((p) => p.id === "heron");
  assert.deepEqual([doMundo.nome, doMundo.estado, doMundo.cota, doMundo.modelos.map((m) => m.id)], ["Heron", "pronto", null, ["heron-wing-1"]]);
  const sala = mundo.salas.find((x) => x.id === thread.id);
  assert.deepEqual([sala.provedor, sala.modelo], ["heron", "heron-wing-1"]);
  // A cena: vão com um rack, sem medidor (cota desconhecida), e o cabo da sala até o rack do modelo.
  const dados = dadosDoAndar(mundo, sala.projeto);
  const vao = dados.provedores.find((p) => p.id === "heron");
  assert.deepEqual([vao.nome, vao.estado, vao.cota, vao.modelos.map((m) => m.id)], ["Heron", "pronto", null, ["heron-wing-1"]]);
  assert.deepEqual(racksDoProvedor(vao).map((m) => m.id), ["heron-wing-1"]);
  assert.deepEqual(dados.salas.find((x) => x.id === sala.id).cabo, { provedor: "heron", modelo: "heron-wing-1", pulsa: sala.estado === "trabalhando" });
  assert.equal(modeloDaSala(dados, dados.salas.find((x) => x.id === sala.id))?.nome, "Wing 1");
  // A lista em texto: a linha do provedor e a da sala dizem os nomes que vieram nos dados.
  const texto = lista(mundo);
  assert.equal(texto.provedores.find((p) => p.id === "heron").texto, "Heron · usage not reported");
  assert.match(JSON.stringify(texto), /Wing 1/);
  assert.match(JSON.stringify(texto), /via Heron/);
});

test("quatro modelos usados num provedor: três racks, e a sala do quarto fica sem cabo (nunca aponta para o nada)", () => {
  const mundo = mundoDemo();
  const p = mundo.provedores.find((x) => x.modelos.length > 0);
  const extras = ["a", "b", "c", "d"].map((l) => ({ id: `${p.id}-teste-${l}`, nome: `Teste ${l}`, niveis: [] }));
  p.modelos = extras;
  const salas = mundo.salas.filter((s) => s.projeto === andarEmFoco(mundo)).slice(0, 4);
  salas.forEach((s, i) => Object.assign(s, { provedor: p.id, modelo: extras[i].id }));
  const dados = dadosDe(mundo);
  const vao = dados.provedores.find((x) => x.id === p.id);
  // Todos continuam com nome (a placa da sala diz o modelo), mas só três têm rack.
  for (const m of extras) assert.ok(vao.modelos.some((x) => x.id === m.id), `${m.id} sem nome`);
  const racks = new Set(vao.modelos.filter((m) => m.rack).map((m) => m.id));
  assert.equal(racks.size, TETO_DE_RACKS);
  for (const s of dados.salas.filter((x) => x.provedor === p.id)) assert.equal(Boolean(s.cabo), racks.has(s.modelo), s.id);
  const minhas = new Set(salas.map((s) => s.id));
  assert.equal(dados.salas.filter((s) => minhas.has(s.id) && !s.cabo).length, 1);
  // O pacote desenha os mesmos três.
  assert.deepEqual(new Set(racksDoProvedor(vao).map((m) => m.id)), racks);
});

test("a cena e o pacote de conteúdo usam o mesmo teto de racks", () => assert.equal(TETO_DE_RACKS, TETO_DO_PACOTE));

test("provedor sem sala no andar e sem cota não ocupa vão, mesmo desligado: fica na lista em texto, com o estado", () => {
  const mundo = mundoDemo();
  const ids = dadosDe(mundo).provedores.map((p) => p.id);
  // Um quarto vão abre a segunda coluna da sala dos servidores e encolhe o andar inteiro (prova:app real
  // reprova a letra das placas): quem ninguém usa e não informa uso não paga esse preço.
  assert.deepEqual(ids, ["antigravity", "claude", "codex"]);
  const desligado = mundo.provedores.find((p) => p.id === "opencode");
  assert.equal(provedorEmTexto(desligado, AGORA).texto, "OpenCode · turned off · usage not reported");
});

test("provedor desligado que uma sala do andar usa ganha vão com o estado", () => {
  const mundo = mundoDemo();
  const sala = mundo.salas.find((s) => s.projeto === andarEmFoco(mundo));
  Object.assign(sala, { provedor: "opencode", modelo: "opencode-sonic" });
  const p = dadosDe(mundo).provedores.find((x) => x.id === "opencode");
  assert.deepEqual([p?.estado, p?.cota], ["desligado", null]);
  assert.deepEqual(dadosDe(mundo).salas.find((s) => s.id === sala.id).cabo, { provedor: "opencode", modelo: "opencode-sonic", pulsa: sala.estado === "trabalhando" });
});

test("sete provedores usados no andar: seis vãos, e a sala do sétimo fica sem cabo mas com o nome do modelo e do provedor na placa", () => {
  const mundo = mundoDemo();
  const doAndar = mundo.salas.filter((s) => s.projeto === andarEmFoco(mundo));
  const novos = Array.from({ length: 7 }, (_, i) => ({ id: `prov-${i + 1}`, nome: `Prov ${i + 1}`, estado: "pronto", cota: null, modelos: [{ id: `prov-${i + 1}-m`, nome: `Model ${i + 1}`, niveis: [], tom: i }] }));
  mundo.provedores = novos;
  doAndar.forEach((s, i) => Object.assign(s, { provedor: novos[i % 7].id, modelo: novos[i % 7].modelos[0].id, troca: null }));
  for (const s of mundo.salas) if (!doAndar.includes(s)) Object.assign(s, { provedor: novos[0].id, modelo: novos[0].modelos[0].id, troca: null });
  const dados = dadosDe(mundo);
  assert.equal(dados.provedores.length, 6, `vãos: ${dados.provedores.map((p) => p.id)}`);
  const semVao = dados.salas.filter((s) => !dados.provedores.some((p) => p.id === s.provedor));
  assert.ok(semVao.length > 0, "a prova precisa de uma sala cujo provedor ficou sem vão");
  for (const s of semVao) {
    assert.equal(s.cabo, null);
    const m = modeloDaSala(dados, s);
    assert.deepEqual([m.nome, m.provedor.nome], ["Model 7", "Prov 7"]);
    assert.equal(modeloPorId(dados, s.modelo).nome, "Model 7");
  }
  // Duas salas no mesmo modelo de um provedor sem vão: o modelo entra uma vez só.
  assert.ok(semVao.length > 1, "a prova precisa de duas salas no provedor sem vão");
  for (const p of dados.semVao) assert.equal(new Set(p.modelos.map((m) => m.id)).size, p.modelos.length, `modelos repetidos em ${p.id}`);
});

test("sala em troca vinda do modelo de um provedor sem vão: o modelo antigo não ganha rack no vão do provedor novo, e o provedor sem vão continua com nome", () => {
  const mundo = mundoDemo();
  const doAndar = mundo.salas.filter((s) => s.projeto === andarEmFoco(mundo));
  const novos = Array.from({ length: 8 }, (_, i) => ({ id: `prov-${i + 1}`, nome: `Prov ${i + 1}`, estado: "pronto", cota: null, modelos: [{ id: `prov-${i + 1}-m`, nome: `Model ${i + 1}`, niveis: [], tom: i }] }));
  mundo.provedores = novos;
  doAndar.forEach((s, i) => Object.assign(s, { provedor: novos[i % 8].id, modelo: novos[i % 8].modelos[0].id, troca: null }));
  for (const s of mundo.salas) if (!doAndar.includes(s)) Object.assign(s, { provedor: novos[0].id, modelo: novos[0].modelos[0].id, troca: null });
  const dados = dadosDoAndar(mundo, andarEmFoco(mundo), { trocas: { [doAndar[0].id]: "prov-8-m" } });
  assert.deepEqual(dados.provedores.find((p) => p.id === "prov-1").modelos.map((m) => m.id), ["prov-1-m"]);
  const oitava = dados.salas.find((s) => s.provedor === "prov-8");
  assert.deepEqual([modeloDaSala(dados, oitava).nome, modeloDaSala(dados, oitava).provedor.nome], ["Model 8", "Prov 8"]);
  assert.equal(modeloPorId(dados, "prov-8-m").nome, "Model 8");
});

test("sala com provedor que o mundo não anuncia, com os seis vãos já tomados: não abre o sétimo", () => {
  const mundo = mundoDemo();
  // Só as salas do andar (as do arquivo também estão em mundo.salas desde o marco 4).
  const doAndar = salasNoAndar(mundo).filter((s) => s.projeto === andarEmFoco(mundo));
  mundo.provedores = Array.from({ length: 6 }, (_, i) => ({ id: `prov-${i + 1}`, nome: `Prov ${i + 1}`, estado: "pronto", cota: null, modelos: [{ id: `prov-${i + 1}-m`, nome: `Model ${i + 1}`, niveis: [], tom: i }] }));
  for (const [i, s] of mundo.salas.entries()) Object.assign(s, { provedor: `prov-${(i % 6) + 1}`, modelo: `prov-${(i % 6) + 1}-m`, troca: null });
  Object.assign(doAndar.at(-1), { provedor: "fantasma", modelo: "fantasma-1" });
  const dados = dadosDe(mundo);
  assert.equal(dados.provedores.length, 6);
  const sala = dados.salas.find((s) => s.id === doAndar.at(-1).id);
  assert.equal(sala.cabo, null);
  assert.deepEqual([modeloDaSala(dados, sala).nome, modeloDaSala(dados, sala).provedor.nome], ["fantasma-1", "fantasma"]);
});

test("modelo da sala que só outro provedor anuncia: o rack e o cabo ficam no provedor da sala", () => {
  const prov = (id, nome, modelos) => ({ id, nome, estado: "pronto", cota: null, modelos: modelos.map((m) => ({ id: m, nome: m.toUpperCase(), niveis: [], tom: 0 })) });
  const mundo = mundoDemo();
  mundo.provedores = [prov("a", "Aa", ["m"]), prov("b", "Bb", ["outro"])];
  for (const s of mundo.salas) Object.assign(s, { provedor: "b", modelo: "m", troca: null });
  const dados = dadosDe(mundo);
  assert.deepEqual(dados.provedores.map((p) => [p.id, p.modelos.map((m) => m.id)]), [["b", ["outro", "m"]]], "o provedor que não é usado e não tem cota não ganha vão");
  const sala = dados.salas[0];
  assert.deepEqual(sala.cabo, { provedor: "b", modelo: "m", pulsa: sala.estado === "trabalhando" });
  assert.deepEqual([modeloDaSala(dados, sala).nome, modeloDaSala(dados, sala).provedor.nome], ["M", "Bb"]);
});

test("modelo que outro provedor em uso anuncia e o da sala não: a sala continua com rack e cabo no provedor dela", () => {
  const prov = (id, nome, modelos) => ({ id, nome, estado: "pronto", cota: null, modelos: modelos.map((m) => ({ id: m, nome: m.toUpperCase(), niveis: [], tom: 0 })) });
  const mundo = mundoDemo();
  mundo.provedores = [prov("a", "Aa", ["m"]), prov("b", "Bb", ["outro"])];
  for (const [i, s] of mundo.salas.entries()) Object.assign(s, { provedor: i % 2 ? "a" : "b", modelo: "m", troca: null });
  const dados = dadosDe(mundo);
  assert.deepEqual(dados.provedores.map((p) => [p.id, p.modelos.map((m) => m.id)]), [["a", ["m"]], ["b", ["outro", "m"]]]);
  for (const sala of dados.salas) {
    assert.deepEqual(sala.cabo, { provedor: sala.provedor, modelo: "m", pulsa: sala.estado === "trabalhando" }, sala.id);
    assert.deepEqual([modeloDaSala(dados, sala).nome, modeloDaSala(dados, sala).provedor.id], ["M", sala.provedor]);
  }
});

test("bateria do vão: resta uso, pelo menos um gomo aceso; só vazia ela apaga toda", async () => {
  const { GOMOS_DA_BATERIA, gomosAcesos } = await import("../pacotes/escritorio-facetado/pecas.js");
  assert.equal(GOMOS_DA_BATERIA.quantos, 6);
  assert.equal(gomosAcesos(0), 0);
  // De 1% a 8% de uso restante o arredondamento dava zero gomos: a bateria parecia vazia antes de acabar.
  for (const pct of [1, 4, 8]) assert.equal(gomosAcesos(pct / 100), 1, `${pct}% de uso restante`);
  assert.deepEqual([0.09, 0.25, 0.5, 0.75, 0.92, 1].map(gomosAcesos), [1, 2, 3, 5, 6, 6]);
  assert.equal(gomosAcesos(null), 0);
});

test("a travessia da cena dura o mesmo que a passagem do roteiro da demonstração, na ida e na volta", () => {
  for (const [de, ate] of [CENAS_DO_CAMPUS.passagem.ida, CENAS_DO_CAMPUS.passagem.volta]) assert.equal(ate - de, DURACAO_DA_PASSAGEM);
});

test("campus: um prédio por ambiente na vaga do livro, pontes do local a cada vinculado, nenhum lote encosta em outro", () => {
  const mundo = mundoDemo();
  const c = campusDoMundo(mundo);
  assert.equal(c.predios.length, mundo.ambientes.length);
  for (const a of mundo.ambientes) assert.equal(c.predios.find((p) => p.id === a.id).vaga, a.vaga);
  assert.deepEqual(c.pontes.map((p) => p.para).sort(), mundo.ambientes.filter((a) => !a.local).map((a) => a.id).sort());
  const lotes = c.predios.map((p) => [p.ancora[0] + p.pegada.x0, p.ancora[0] + p.pegada.x1, p.ancora[1] + p.pegada.z0, p.ancora[1] + p.pegada.z1]);
  for (let i = 0; i < lotes.length; i++) for (let j = i + 1; j < lotes.length; j++) {
    const [a, b] = [lotes[i], lotes[j]];
    assert.ok(a[1] <= b[0] || b[1] <= a[0] || a[3] <= b[2] || b[3] <= a[2], `lotes ${i} e ${j} se cruzam`);
  }
  // O fora de alcance fica apagado e diz por quê; o de outra máquina lido tem andar (nunca vazio).
  const fora = c.predios.find((p) => !p.alcancavel);
  assert.ok(fora.erro);
});

test("campus: prédio com mais de 6 andares conta todas as salas na placa e mantém todos os andares navegáveis", () => {
  const projetos = Array.from({ length: 8 }, (_, i) => ({ id: `p-${i + 1}`, ambiente: "env-1", nome: `Projeto ${i + 1}`, fixado: false, arquivado: false }));
  const threads = projetos.map((p, i) => ({
    id: `t-${i + 1}`,
    projeto: p.id,
    ambiente: "env-1",
    nome: `Sala ${i + 1}`,
    situacao: "trabalhando",
    encerrada: false,
    fixada: false,
    adiadaAte: null,
    parentesco: null,
    provedor: "claude",
    modelo: "opus",
    criadaEm: AGORA - 3600_000,
    atualizadaEm: AGORA - 60_000,
  }));
  const mundo = compor(
    {
      ambientes: [{ id: "env-1", nome: "Mesa Local", local: true, alcancavel: true, conversasLidas: true, carga: null, vinculo: null }],
      projetos,
      threads,
      pedidos: [],
      provedores: [{ id: "claude", nome: "Claude", estado: "pronto", cota: null, modelos: [{ id: "opus", nome: "Opus", niveis: [] }] }],
    },
    { livro: criarLivro(), agora: AGORA },
  );
  const c = campusDoMundo(mundo);
  const p = c.predios[0];
  assert.equal(p.andares.length, 6, "a fachada empilha no máximo 6 andares");
  assert.equal(p.maisAndares, 2);
  assert.equal(p.totalDeSalas, 8, "a contagem de threads inclui todos os andares, batendo com a lista");
  assert.equal(p.contagem.trabalhando, 8, "a contagem por estado inclui os andares além do 6º");
  assert.equal(p.todosOsAndares.length, 8, "as setas do canvas alcançam do 7º andar em diante");
});
