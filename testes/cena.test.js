import assert from "node:assert/strict";
import test from "node:test";

import { gerar } from "../adaptadores/demo/gerador.js";
import { compor } from "../nucleo/mundo.js";
import { criarLivro } from "../nucleo/registro.js";
import { TETO_DA_FILA, TETO_DE_ESTAGIARIOS, TETO_DO_NOME, andarEmFoco, andares, dadosDoAndar, encurtar, plantaDoAndar } from "../pagina/mundo-para-cena.js";

const AGORA = Date.UTC(2026, 0, 15, 15, 0, 0);
const mundoDemo = (livro = criarLivro(), mexer = (p) => p) => {
  const { pedacos } = gerar({ forma: "real", agora: AGORA });
  return compor(mexer(pedacos), { livro, agora: AGORA });
};

test("a planta sai das vagas: a mesma sala cai no mesmo lugar quando outras entram e saem", () => {
  const livro = criarLivro();
  const antes = mundoDemo(livro);
  const projeto = andarEmFoco(antes);
  const plantaAntes = plantaDoAndar(dadosDoAndar(antes, projeto));
  assert.equal(Object.keys(plantaAntes.SALAS).length, 14);
  // Duas conversas vivas a mais e uma encerrada antiga que sai: quem ficou não se mexe.
  const depois = mundoDemo(livro, (p) => {
    const modelo = p.threads.find((t) => t.id === "chat-002");
    p.threads.push({ ...modelo, id: "chat-000", nome: "Nova A" }, { ...modelo, id: "chat-zzz", nome: "Nova B" });
    p.threads.find((t) => t.id === "chat-009").encerradaEm = new Date(AGORA - 90 * 3600 * 1000).toISOString();
    return p;
  });
  const plantaDepois = plantaDoAndar(dadosDoAndar(depois, projeto));
  for (const [id, sala] of Object.entries(plantaAntes.SALAS)) {
    if (id === "chat-009") continue;
    assert.deepEqual(plantaDepois.SALAS[id], sala, `a sala ${id} mudou de lugar`);
  }
  assert.equal(plantaDepois.SALAS["chat-009"], undefined);
  const lugares = Object.values(plantaDepois.SALAS).map((s) => s.centro.join(","));
  assert.equal(new Set(lugares).size, lugares.length, "duas salas no mesmo lugar");
});

test("os dados do andar dizem o que a sala mostra e nada além do andar", () => {
  const mundo = mundoDemo();
  const projeto = andarEmFoco(mundo);
  const dados = dadosDoAndar(mundo, projeto, { fabricanteDoModelo: (id) => (id.startsWith("claude") ? "anthropic" : null), trocas: { "chat-002": "gemini-4-neon" } });
  assert.equal(dados.andar.nome, "Aurora");
  assert.equal(dados.ambiente.nome, "Lyra Station");
  assert.equal(dados.voce.nome, "You");
  assert.deepEqual(dados.voce.fila.map((f) => f.sala), mundo.fila.map((f) => f.sala));
  assert.deepEqual(dados.salas.find((s) => s.id === "chat-002").troca, { de: "gemini-4-neon" });
  assert.ok(dados.salas.every((s) => s.subagentes <= TETO_DE_ESTAGIARIOS));
  // Todo modelo que uma sala usa, ou de que acabou de sair, tem nome para a placa.
  for (const s of dados.salas) for (const id of [s.modelo, s.troca?.de].filter(Boolean)) assert.ok(dados.provedores.some((p) => p.modelos.some((m) => m.id === id)), `modelo ${id} sem provedor na cena`);
  assert.equal(dados.provedores.find((p) => p.id === "codex").cota, 0);
  assert.equal(dados.provedores.find((p) => p.id === "codex").reset, "resets in 2 h");
  // Reset que já passou: aguardamos a leitura seguinte, sem supor um saldo.
  const vencido = dadosDoAndar({ ...mundo, agora: mundo.agora + 3 * 3600 * 1000 }, projeto);
  assert.equal(vencido.provedores.find((p) => p.id === "codex").cota, null);
  assert.equal(vencido.provedores.find((p) => p.id === "codex").aguardando, true);
  assert.equal(vencido.provedores.find((p) => p.id === "codex").reset, null);
  assert.equal(dados.provedores.find((p) => p.id === "claude").modelos[0].fabricante, "anthropic");
  const planta = plantaDoAndar(dados);
  assert.equal(planta.VAGAS.length, dados.provedores.length);
  assert.equal(planta.VAOS.length, planta.colunas - 1);
});

test("o andar em foco segue a sala escolhida, depois a fila, depois o andar mais cheio", () => {
  const mundo = mundoDemo();
  assert.equal(andarEmFoco(mundo, mundo.salas[3].id), mundo.salas[3].projeto);
  assert.equal(andarEmFoco(mundo), mundo.salas.find((s) => s.id === mundo.fila[0].sala).projeto);
  assert.equal(andarEmFoco({ ...mundo, fila: [], salas: [] }), [...mundo.projetos].sort((a, b) => b.salas - a.salas || (a.id < b.id ? -1 : 1))[0].id);
  assert.equal(dadosDoAndar(mundo, "não-existe"), null);
});

const mundoCheio = (mexer = (p) => p) => {
  const { pedacos } = gerar({ forma: "cheia", agora: AGORA });
  return compor(mexer(pedacos), { livro: criarLivro(), agora: AGORA });
};

test("os andares: só projetos com sala, na ordem do livro, com os pedidos de cada um", () => {
  const mundo = mundoCheio();
  const { andares: lista, vazios } = andares(mundo);
  // Desde o marco 4 os prédios vinculados também têm andar (Atlas e Sextant, 3 conversas cada, nenhum pedido).
  assert.deepEqual(lista.map((a) => [a.nome, a.salas, a.pedidos]), [["Aurora", 24, 9], ["Comet", 3, 1], ["Atlas", 3, 0], ["Sextant", 3, 0]]);
  assert.equal(vazios, mundo.projetos.length - 4);
  assert.equal(lista.reduce((n, a) => n + a.pedidos, 0), mundo.fila.length);
});

test("os botões de andar são os do prédio do andar atual: os andares dos prédios vinculados ficam no campus", () => {
  const mundo = mundoCheio();
  const [aurora] = andares(mundo).andares;
  const doPredio = andares(mundo, { andar: aurora.id });
  const ambiente = mundo.projetos.find((p) => p.id === aurora.id).ambiente;
  assert.deepEqual(doPredio.andares.map((a) => a.nome), ["Aurora", "Comet"]);
  assert.equal(doPredio.vazios, mundo.projetos.filter((p) => p.ambiente === ambiente).length - 2);
  const atlas = andares(mundo).andares.find((a) => a.nome === "Atlas");
  assert.deepEqual(andares(mundo, { andar: atlas.id }).andares.map((a) => a.nome), ["Atlas"]);
});

test("a fila da sua mesa é uma só: quem espera em outro andar aparece com o nome do andar e sem sala no andar", () => {
  const mundo = mundoCheio();
  const [aurora, comet] = andares(mundo).andares.map((a) => a.id);
  for (const andar of [aurora, comet]) {
    const dados = dadosDoAndar(mundo, andar);
    // A fila do desenho é a fila do mundo, na mesma ordem, em qualquer andar.
    assert.deepEqual(dados.voce.fila.map((f) => f.sala), mundo.fila.slice(0, TETO_DA_FILA).map((f) => f.sala));
    assert.equal(dados.voce.mais, mundo.fila.length - TETO_DA_FILA);
    const daqui = new Set(dados.salas.map((s) => s.id));
    for (const item of dados.voce.fila) {
      const sala = mundo.salas.find((s) => s.id === item.sala);
      if (daqui.has(item.sala)) assert.equal(item.fora, undefined);
      else assert.deepEqual([item.fora.nome, item.fora.andar], [sala.nome, mundo.projetos.find((p) => p.id === sala.projeto).nome]);
      // O modelo de quem espera tem nome na sala dos servidores deste andar, para a camiseta levar a marca.
      assert.ok(dados.provedores.some((p) => p.modelos.some((m) => m.id === sala.modelo)), `${sala.modelo} sem provedor no andar`);
    }
    assert.ok(dados.voce.fila.some((f) => f.fora) && dados.voce.fila.some((f) => !f.fora));
    // A praça cresce com a fila inteira, não só com os pedidos do andar.
    assert.ok(plantaDoAndar(dados).PRACA.tamanho[0] > plantaDoAndar({ ...dados, voce: { ...dados.voce, fila: [] } }).PRACA.tamanho[0]);
  }
});

test("fila mais comprida que o teto: as figuras param no teto e o resto vira número", () => {
  const mundo = mundoCheio();
  assert.equal(mundo.fila.length, 10);
  const dados = dadosDoAndar(mundo, andares(mundo).andares[0].id);
  assert.equal(dados.voce.fila.length, TETO_DA_FILA);
  assert.equal(dados.voce.mais, mundo.fila.length - TETO_DA_FILA);
});

test("nome comprido é cortado na placa da cena e fica inteiro no mundo", () => {
  assert.equal(encurtar("Sala de testes"), "Sala de testes");
  const comprido = "Episódio dois, fase B · Assumir a máquina alugada (cabeças falantes + render + desmontagem + montagem)";
  const cortado = encurtar(comprido);
  assert.ok([...cortado].length <= TETO_DO_NOME && cortado.endsWith("…"), cortado);
  assert.ok(comprido.startsWith(cortado.slice(0, -1)), "o corte é um começo do nome");
  assert.ok(!/[\s·(+]…$/u.test(cortado), "não sobra pontuação solta antes das reticências");
  assert.equal([...encurtar("x".repeat(200))].length, TETO_DO_NOME, "sem espaço para cortar, corta no teto");
  assert.equal(encurtar("  muitos   espaços  "), "muitos espaços");

  const mundo = compor(gerar({ forma: "pequena", agora: AGORA }).pedacos, { livro: criarLivro(), agora: AGORA });
  const alvo = mundo.salas[0];
  const longo = { ...mundo, salas: mundo.salas.map((s) => (s.id === alvo.id ? { ...s, nome: comprido } : s)) };
  const dados = dadosDoAndar(longo, alvo.projeto);
  assert.equal(dados.salas.find((s) => s.id === alvo.id).nome, cortado);
  assert.equal(longo.salas.find((s) => s.id === alvo.id).nome, comprido);
});
