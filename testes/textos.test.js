// A tabela de textos e o que o espelho em texto diz a partir dela: provedor que roda o modelo,
// subagentes ativos pelo nome, a tela pelo tipo e o esforço que a conferência da cena reconhece.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { adaptadoresDemo } from "../adaptadores/demo/gerador.js";
import { ADAPTADORES_T3 } from "../adaptadores/t3/adaptadores.js";

import { compor, ESTADOS, PEDIDOS } from "../nucleo/mundo.js";
import { criarLivro } from "../nucleo/registro.js";
import { camposDaSala, detalheDaSala, fraseDaSala, lista } from "../nucleo/texto.js";
import { INGLES, T } from "../nucleo/textos.js";
import { ESFORCO_DITO, MARCA_DE_TELA, esforco, telaDaSala } from "../pacotes/base/modelos.js";

const AGORA = Date.UTC(2026, 0, 15, 15, 0, 0);
const HORA = 3600 * 1000;
const th = (id, mais = {}) => ({ id, projeto: "p1", nome: `Thread ${id}`, situacao: "trabalhando", encerrada: false, provedor: "x", modelo: "m1", parentesco: null, atualizadaEm: new Date(AGORA - HORA).toISOString(), ...mais });
const mundoCom = (threads, extra = {}) =>
  compor(
    {
      ambientes: [{ id: "a1", nome: "Box", local: true }, { id: "a2", nome: "Far box", alcancavel: false }],
      projetos: [{ id: "p1", ambiente: "a1", nome: "Atlas" }],
      provedores: [{ id: "x", nome: "Provider X", modelos: [{ id: "m1", nome: "One", niveis: ["low", "xhigh"] }] }],
      threads,
      ...extra,
    },
    { livro: criarLivro(), agora: AGORA },
  );
const sub = (id, mais) => th(id, { parentesco: "subagente", pai: "t1", nome: `Step ${id}`, ...mais });

test("a ficha separa provedor, modelo e estado mesmo se os nomes contêm separadores", () => {
  const m = mundoCom([th("t1", { esforco: "low" })], {
    provedores: [{ id: "x", nome: "X › Y", modelos: [{ id: "m1", nome: "X · One", niveis: ["low"] }] }],
  });
  const campos = new Map(camposDaSala(m, m.salas[0]));
  assert.equal(campos.get(T.status), "Working");
  assert.equal(campos.get(T.nomeModelo), "X · One, Low effort");
  assert.equal(campos.get(T.provedorGenerico), "X › Y");
  assert.equal(detalheDaSala(m, m.salas[0]), "Working · X · One, Low effort · via X › Y");
});

test("a tabela tem nome para todo estado e todo pedido do mundo, e a página usa a tabela em uso", () => {
  assert.equal(T, INGLES);
  for (const e of ESTADOS) assert.ok(T.estado[e], `estado sem nome: ${e}`);
  for (const p of PEDIDOS) assert.ok(T.pedido[p], `pedido sem nome: ${p}`);
  assert.deepEqual(T.estado, { "precisa-de-voce": "Needs input", erro: "Failed", trabalhando: "Working", concluido: "Completed", dormindo: "Snoozed", parado: "Idle", encerrada: "Settled" });
  assert.deepEqual(T.pedido, { pergunta: "Question", aprovacao: "Approval" });
});

test("toda fonte e todo tipo genérico que o mundo pode mostrar tem nome na tabela (sem id interno na tela)", () => {
  const fontes = [...ADAPTADORES_T3, ...adaptadoresDemo().adaptadores].map((a) => a.id);
  for (const id of fontes) assert.ok(T.fonte[id], `fonte sem nome: ${id}`);
  // Os tipos genéricos são lidos do próprio modelo, para um tipo novo lá reprovar aqui.
  const tipos = [...readFileSync(new URL("../nucleo/mundo.js", import.meta.url), "utf8").matchAll(/genericos\.push\(\{ tipo: "([^"]+)"/g)].map((m) => m[1]);
  assert.ok(tipos.length >= 4, `achei só ${tipos.length} tipos genéricos em mundo.js`);
  for (const tipo of tipos) assert.ok(T.generico[tipo], `tipo genérico sem nome: ${tipo}`);
});

test("a linha da sala diz o provedor que roda o modelo e nomeia os 3 primeiros subagentes ativos, com +N more", () => {
  const mundo = mundoCom([th("t1"), sub("s1"), sub("s2"), sub("s3", { situacao: "parado" }), sub("s4"), sub("s5"), sub("s6"), sub("s7", { situacao: "concluido", encerrada: true })], {
    pedidos: [{ thread: "s2", tipo: "pergunta", desde: new Date(AGORA - 5 * 60000).toISOString() }],
    sinais: [{ thread: "t1", esforco: "xhigh" }],
  });
  const sala = mundo.salas.find((s) => s.id === "t1");
  assert.equal(sala.subagentes.ativos, 5);
  assert.equal(
    detalheDaSala(mundo, sala),
    "Needs input (question, 5 min ago) · One, Extra high effort · via Provider X · 5 active subagents: Step s1 (Working), Step s2 (Needs input), Step s4 (Working) +2 more",
  );
  assert.equal(fraseDaSala(mundo, sala), `Thread t1 · ${detalheDaSala(mundo, sala)}`);
});

test("até 3 subagentes ativos, todos pelo nome e sem +N more; sem ativos, nada", () => {
  const dois = mundoCom([th("t1"), sub("s1"), sub("s2"), sub("s3", { situacao: "parado" })]);
  assert.equal(detalheDaSala(dois, dois.salas[0]), "Working · One, effort not reported · via Provider X · 2 active subagents: Step s1 (Working), Step s2 (Working)");
  const nenhum = mundoCom([th("t1"), sub("s3", { situacao: "parado" })]);
  assert.equal(detalheDaSala(nenhum, nenhum.salas[0]), "Working · One, effort not reported · via Provider X");
});

test("tela pelo tipo, modelo sem fonte, sala fixada, ambiente fora de alcance, projeto vazio e fonte em obras", () => {
  const mundo = mundoCom([th("t1", { modelo: null, fixada: true })], { sinais: [{ thread: "t1", tela: { tipo: "navegador", titulo: "Navegador" } }] });
  const campos = new Map(camposDaSala(mundo, mundo.salas[0]));
  assert.equal(campos.get(T.provedorGenerico), "Provider X");
  assert.equal(campos.get(T.telaGenerica), "Browser");
  assert.equal(campos.get(T.naLista), "pinned");
  assert.equal(detalheDaSala(mundo, mundo.salas[0]), "Working · model not reported · via Provider X · screen open: Browser · pinned");
  const texto = lista({ ...mundo, fontes: [{ id: "sinais", estado: "em-obras", motivo: "down" }], genericos: [{ tipo: "situacao", rotulo: "weird", onde: "t1" }] });
  assert.deepEqual(texto.ambientes.map((a) => a.texto), ["Box", "Far box · unreachable"]);
  assert.equal(texto.ambientes[0].projetos[0].texto, "Atlas · 1 thread");
  assert.deepEqual(texto.obras.map((o) => o.texto), ["Activity · under construction · down"]);
  assert.deepEqual(texto.genericos.map((g) => g.texto), ["Unknown status · weird"]);
  assert.equal(texto.titulo, "1 thread · 0 requests on your desk");
  assert.deepEqual(texto.provedores.map((p) => p.texto), ["Provider X · usage not reported"]);
});

test("a cena diz o esforço e a tela com as mesmas palavras, e a conferência acha cada esforço dito", () => {
  assert.deepEqual(esforco("xhigh", ["low", "xhigh"]), { informado: true, valor: "xhigh", nivel: 2, de: 2, curto: "Extra high", texto: "Extra high effort" });
  assert.deepEqual(esforco(null, ["low"]), { informado: false, valor: null, nivel: 0, de: 1, curto: "not reported", texto: "effort not reported" });
  assert.deepEqual(telaDaSala({ tela: { tipo: "aparelho", titulo: "Aparelho" } }), { tipo: "aparelho", titulo: "Device", texto: "screen open: Device" });
  assert.equal(MARCA_DE_TELA, "screen open: ");
  // "Extra high effort" é um esforço só, não "High effort" dentro dele.
  assert.deepEqual("A · One · Extra high effort · Low effort · effort not reported".match(ESFORCO_DITO), ["Extra high effort", "Low effort", "effort not reported"]);
  for (const nome of Object.values(T.esforco)) assert.deepEqual(`x · ${T.esforcoEmFrase(nome)}`.match(ESFORCO_DITO), [T.esforcoEmFrase(nome)]);
});
