// Marco 3, o lado da cena do sensor: o que `dadosDoAndar` entrega para o laboratório, a doca e a sala de
// máquinas, a ferramenta de cada sala, a sala sem uso de provedor, e as vagas estáveis de `arrumarSensor`.
import assert from "node:assert/strict";
import test from "node:test";

import { gerar } from "../adaptadores/demo/gerador.js";
import { compor } from "../nucleo/mundo.js";
import { criarLivro } from "../nucleo/registro.js";
import { TETO_DA_AGENDA, TETO_DA_DOCA, TETO_DE_BANCADAS, TETO_DO_ROTULO, arrumarSensor, dadosDoAndar, ferramentaDaSala } from "../pagina/mundo-para-cena.js";

const AGORA = Date.UTC(2026, 0, 15, 15, 0, 0);
const mundoDemo = (forma = "cheia") => compor(gerar({ forma, agora: AGORA }).pedacos, { livro: criarLivro(), agora: AGORA });
/** O andar com mais salas (o da forma cheia tem 24). */
const andarCheio = (mundo) => {
  const conta = new Map();
  for (const s of mundo.salas) conta.set(s.projeto, (conta.get(s.projeto) ?? 0) + 1);
  return [...conta].sort((a, b) => b[1] - a[1])[0][0];
};
const dadosDe = (mundo) => dadosDoAndar(mundo, andarCheio(mundo));

/** Um mundo da demonstração com as ferramentas, os PRs e as tarefas que o teste quiser, no andar em foco. */
function mundoCom({ ferramentas = [], prs = null, agenda = null, fontes = null, cotaCheia = null } = {}) {
  const mundo = structuredClone(mundoDemo());
  const andar = andarCheio(mundo);
  const salas = mundo.salas.filter((s) => s.projeto === andar && s.estado !== "encerrada");
  salas.forEach((s, i) => {
    const f = ferramentas[i];
    s.ferramenta = f === undefined ? null : f;
    if (f) s.estado = "trabalhando";
  });
  const projeto = mundo.projetos.find((p) => p.id === andar);
  if (prs) projeto.prs = prs;
  if (agenda) projeto.agenda = agenda;
  if (fontes) mundo.fontes = [...(mundo.fontes ?? []).filter((f) => !fontes.some((n) => n.id === f.id)), ...fontes];
  if (cotaCheia) {
    const p = mundo.provedores.find((x) => x.id === cotaCheia);
    const cheia = { usado: 1, voltaEm: AGORA + 2 * 3600_000 };
    const janelas = (p.cota?.janelas ?? []).map((j) => j.id === p.cota.janela ? { ...j, ...cheia } : j);
    p.cota = { ...p.cota, ...cheia, janelas };
  }
  return { mundo, salas };
}

test("tipo de ferramenta desconhecido vira o aparelho genérico, com o nome que veio no rótulo (até o teto)", () => {
  assert.deepEqual(ferramentaDaSala({ tipo: "leitura", rotulo: "Read" }), { tipo: "leitura", rotulo: "Read" });
  assert.deepEqual(ferramentaDaSala({ tipo: "frobnicador", rotulo: null }), { tipo: "generico", rotulo: "frobnicador" });
  assert.deepEqual(ferramentaDaSala({ tipo: "frobnicador", rotulo: "frob_scan" }), { tipo: "generico", rotulo: "frob_scan" });
  const longo = ferramentaDaSala({ tipo: "generico", rotulo: "x".repeat(60) });
  assert.ok(longo.rotulo.length <= TETO_DO_ROTULO, longo.rotulo);
  assert.equal(ferramentaDaSala(null), null);
});

test("uma bancada por tipo em uso, acesa com as salas que o usam; o que passa de seis e o desconhecido vão para a genérica", () => {
  const tipos = ["terminal", "leitura", "busca", "edicao", "navegador", "pr", "mcp", "agenda"];
  const { mundo, salas } = mundoCom({ ferramentas: [...tipos.map((tipo) => ({ tipo, rotulo: null })), { tipo: "holografo", rotulo: "hologram_scan" }, { tipo: "terminal", rotulo: null }] });
  const dados = dadosDe(mundo);
  const usadas = salas.slice(0, tipos.length + 2).filter((s) => dados.salas.some((d) => d.id === s.id && d.ferramenta));
  assert.ok(usadas.length >= 8, `salas com ferramenta: ${usadas.length}`);
  const bancadas = dados.laboratorio.bancadas;
  const especificas = bancadas.filter((b) => b.tipo !== "generico");
  assert.equal(especificas.length, Math.min(TETO_DE_BANCADAS, new Set(usadas.map((s) => dados.salas.find((d) => d.id === s.id).ferramenta.tipo).filter((t) => t !== "generico")).size));
  // Cada sala que usa uma ferramenta aparece em exatamente uma bancada, a do tipo dela ou a genérica.
  for (const sala of dados.salas.filter((s) => s.ferramenta)) {
    const onde = bancadas.filter((b) => b.salas.includes(sala.id));
    assert.equal(onde.length, 1, `${sala.id} em ${onde.length} bancadas`);
    assert.ok(onde[0].tipo === sala.ferramenta.tipo || onde[0].tipo === "generico");
  }
  const generica = bancadas.find((b) => b.tipo === "generico");
  assert.ok(generica, "sem bancada genérica");
  assert.match(generica.rotulo, /hologram_scan/);
});

test("a sala que espera você continua com a ferramenta na cena, como na lista (a bancada da pergunta acende)", () => {
  const { mundo, salas } = mundoCom({ ferramentas: [{ tipo: "pergunta", rotulo: "AskUserQuestion" }] });
  salas[0].estado = "precisa-de-voce";
  const dados = dadosDe(mundo);
  assert.deepEqual(dados.salas.find((s) => s.id === salas[0].id).ferramenta, { tipo: "pergunta", rotulo: "AskUserQuestion" });
  const pergunta = dados.laboratorio.bancadas.find((b) => b.tipo === "pergunta");
  assert.ok(pergunta?.salas.includes(salas[0].id), "a bancada da pergunta tem de acender com a sala que espera");
});

test("a sala só mostra ferramenta enquanto trabalha", () => {
  const { mundo, salas } = mundoCom({ ferramentas: [{ tipo: "terminal", rotulo: null }] });
  salas[0].estado = "parado";
  const dados = dadosDe(mundo);
  assert.equal(dados.salas.find((s) => s.id === salas[0].id).ferramenta, null);
  assert.equal(dados.laboratorio.bancadas.length, 0);
});

test("a doca e a sala de máquinas trazem até o teto, com estado, vigia e checks; sem fonte, ficam em obras", () => {
  const estados = ["aberto", "rascunho", "mesclado", "fechado", "esquisito"];
  const prs = Array.from({ length: 15 }, (_, i) => ({ id: `pr-${i}`, sala: null, numero: 100 + i, estado: estados[i % 5], vigia: i % 3 === 0, checks: [null, "rodando", "falhou", "passou", "?"][i % 5] }));
  const agenda = Array.from({ length: 10 }, (_, i) => ({ id: `t-${i}`, ligada: i % 2 === 0, ultimo: [null, "ok", "falhou", "rodando"][i % 4], sala: null }));
  let dados = dadosDe(mundoCom({ prs, agenda }).mundo);
  assert.equal(dados.doca.prs.length, TETO_DA_DOCA);
  assert.equal(dados.doca.semFonte, false);
  assert.deepEqual(dados.doca.prs.slice(0, 5).map((p) => p.estado), ["aberto", "rascunho", "mesclado", "fechado", "aberto"]);
  assert.deepEqual(dados.doca.prs.slice(0, 5).map((p) => p.checks), [null, "rodando", "falhou", "passou", null]);
  assert.equal(dados.doca.prs[3].vigia, true);
  assert.equal(dados.maquinas.tarefas.length, TETO_DA_AGENDA);
  assert.deepEqual(dados.maquinas.tarefas.slice(0, 4).map((t) => [t.ligada, t.rodando, t.ultimo]), [[true, false, null], [false, false, "ok"], [true, false, "falhou"], [false, true, null]]);

  dados = dadosDe(mundoCom({ prs, agenda, fontes: [{ id: "prs", estado: "erro", motivo: "no answer" }, { id: "agenda", estado: "erro", motivo: "no answer" }] }).mundo);
  assert.deepEqual([dados.doca.semFonte, dados.doca.prs.length, dados.doca.motivo], [true, 0, "no answer"]);
  assert.deepEqual([dados.maquinas.semFonte, dados.maquinas.tarefas.length], [true, 0]);
});

test("provedor sem uso: as salas dele que não trabalham dizem quando volta; a que o T3 dá como trabalhando continua", () => {
  const base = mundoCom({ ferramentas: [{ tipo: "terminal", rotulo: null }] });
  const provedor = base.salas[0].provedor;
  assert.equal(dadosDe(base.mundo).salas.find((s) => s.id === base.salas[0].id).semUso, null, "a sala já começa sem uso");
  const { mundo, salas } = mundoCom({ ferramentas: [{ tipo: "terminal", rotulo: null }], cotaCheia: provedor });
  // A cena 3: a sala do provedor que acabou para (o roteiro a põe parada) e espera o reset.
  const parada = salas.find((s, i) => i > 0 && s.provedor === provedor) ?? salas[0];
  const trabalhando = salas[0] === parada ? null : salas[0];
  mundo.salas.find((s) => s.id === parada.id).estado = "parado";
  const cheios = new Set(mundo.provedores.filter((p) => p.cota?.usado >= 1).map((p) => p.id));
  const dados = dadosDe(mundo);
  const sala = dados.salas.find((s) => s.id === parada.id);
  assert.ok(sala.semUso, "sala parada sem a marca de sem uso");
  assert.match(sala.semUso.volta, /2 h/);
  assert.equal(sala.ferramenta, null);
  assert.equal(sala.cabo?.pulsa ?? false, false);
  if (trabalhando) {
    const viva = dados.salas.find((s) => s.id === trabalhando.id);
    assert.equal(viva.semUso, null, "a cota venceu o estado de quem trabalha");
    if (viva.cabo) assert.equal(viva.cabo.pulsa, true, "quem o T3 dá como trabalhando pulsa, mesmo com o provedor sem uso");
    assert.equal(viva.ferramenta?.tipo, "terminal");
  }
  for (const s of dados.salas) assert.equal(Boolean(s.semUso), cheios.has(s.provedor) && s.estado !== "encerrada" && s.estado !== "trabalhando", s.id);
});

test("as bancadas e os contêineres não mudam de lugar: tipo novo pega vaga vazia, PR mesclado solta a dele", () => {
  const bancada = (tipo) => ({ tipo, salas: ["s"], rotulo: null });
  const pr = (id, estado = "aberto") => ({ id, sala: null, numero: 1, estado, vigia: false, checks: null });
  const quadro = (tipos, prs) => ({ laboratorio: { bancadas: tipos.map(bancada) }, doca: { prs, semFonte: false } });
  const vagaDe = (r, tipo) => r.dados.laboratorio.bancadas.find((b) => b.tipo === tipo)?.vaga;
  const docaDe = (r, id) => r.dados.doca.prs.find((p) => p.id === id)?.vaga;

  let r = arrumarSensor(quadro(["terminal", "leitura"], [pr("a"), pr("b"), pr("c")]), null);
  assert.deepEqual([vagaDe(r, "terminal"), vagaDe(r, "leitura")], [0, 1]);
  assert.equal(r.dados.laboratorio.bancadas.find((b) => b.tipo === "generico").vaga, TETO_DE_BANCADAS);
  // Um tipo que vem antes na ordem fixa entra depois: não empurra ninguém.
  r = arrumarSensor(quadro(["busca", "terminal", "leitura"], [pr("a"), pr("b", "mesclado"), pr("c")]), r.memoria);
  assert.deepEqual([vagaDe(r, "terminal"), vagaDe(r, "leitura"), vagaDe(r, "busca")], [0, 1, 2]);
  // O PR mesclado leva a vaga antiga (é dela que o caminhão sai) e solta a vaga para depois.
  assert.equal(docaDe(r, "b"), 1);
  assert.deepEqual([docaDe(r, "a"), docaDe(r, "c")], [0, 2]);
  assert.equal(r.memoria.prs[1], null);
  // O tipo que ninguém usa fica apagado na vaga dele; o PR novo não cai na vaga que acabou de vagar.
  r = arrumarSensor(quadro(["leitura", "busca"], [pr("a"), pr("c"), pr("d")]), r.memoria);
  const terminal = r.dados.laboratorio.bancadas.find((b) => b.tipo === "terminal");
  assert.deepEqual([terminal.vaga, terminal.aceso], [0, false]);
  assert.equal(docaDe(r, "d"), 3);
  // Com as seis vagas cheias, o tipo novo pega a de um tipo que ninguém usa.
  const seis = ["terminal", "leitura", "busca", "edicao", "navegador", "aparelho"];
  r = arrumarSensor(quadro(seis, []), null);
  r = arrumarSensor(quadro(["leitura", "busca", "edicao", "navegador", "aparelho", "visual"], []), r.memoria);
  assert.equal(vagaDe(r, "visual"), 0);
  assert.equal(vagaDe(r, "aparelho"), 5);
});
