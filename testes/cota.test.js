// A cota dos provedores (marco 2): o pedaço `cotas` no formato do T3, a junção no mundo, o
// preservação das frações, os limites do adaptador e a linha de comando. Dados inventados.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { ler, partida } from "../adaptadores/contrato.js";
import { MOTIVOS, PRAZO_MS, RITMO_MS, TETO_DE_BYTES, criarAdaptadorCota, lerCota, normalizar, origemDaCota, origemParaLog } from "../adaptadores/cota/cota.js";
import { RESET_DA_SESSAO_S, adaptadoresDemo, cotaDemo, gerar } from "../adaptadores/demo/gerador.js";
import { compor, diferenca, TETO_DE_JANELAS, validar } from "../nucleo/mundo.js";
import { criarLivro } from "../nucleo/registro.js";
import { emQuanto, lista, motivoSemLeitura, nomeDaJanela, provedorEmTexto } from "../nucleo/texto.js";
import { T } from "../nucleo/textos.js";
import { criarMundoVivo } from "../servidor/mundo-vivo.js";

const AGORA = Date.UTC(2026, 0, 15, 15, 0, 0);
const HORA = 3600 * 1000;
const iso = (t) => new Date(t).toISOString();
const PROVEDORES = [
  { id: "alfa", nome: "Alfa", modelos: [{ id: "a1", nome: "A1", niveis: [] }] },
  { id: "beta", nome: "Beta", modelos: [] },
];
const mundoDe = (cotas, mais = {}) => compor({ provedores: PROVEDORES, cotas, ...mais }, { livro: criarLivro(), agora: AGORA });
const janela = (id, kind, usedPercent, resetsAt, mais = {}) => ({ id, kind, label: { session: "Session", weekly: "Weekly", monthly: "Monthly" }[kind] ?? "Other", usedPercent, ...(resetsAt === undefined ? {} : { resetsAt }), ...mais });
const conta = (id, providerInstanceId, windows, mais = {}) => ({ id, label: `Account ${id}`, ...(providerInstanceId ? { providerInstanceId } : {}), windows, ...mais });
const json = (...accounts) => ({ version: 1, accounts });
const doJson = (j, mais) => mundoDe(normalizar(j).cotas, mais);

function pastaTemporaria(t) {
  const pasta = mkdtempSync(join(tmpdir(), "campus-cota-"));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  return pasta;
}

/** Servidor local para os testes do endereço. `responder(req, res)` decide; devolve a origem e quantas vezes foi pedido. */
async function servidor(t, responder) {
  const pedidos = [];
  const s = createServer((req, res) => {
    pedidos.push(req.url);
    responder(req, res);
  });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  t.after(() => {
    s.closeAllConnections();
    return new Promise((ok) => s.close(ok));
  });
  return { origem: `http://127.0.0.1:${s.address().port}`, pedidos };
}
const responderJson = (corpo) => (req, res) => {
  res.writeHead(200, { "content-type": "application/json" });
  res.end(typeof corpo === "string" ? corpo : JSON.stringify(corpo));
};

// ── Item 1: o pedaço, a junção e o mundo ─────────────────────────────────────────────────────────────

test("forma do pedaço: o JSON do T3 vira `cotas` com tipo, rótulo, uso em fração, reset em ms e créditos", () => {
  const { cotas } = normalizar(json(conta("c1", "alfa", [janela("five_hour", "session", 41, "2026-01-15T18:00:00.000Z"), janela("seven_day", "weekly", 74, "2026-01-19T12:00:00.000Z")], { resetCredits: { availableCount: 2 } })));
  assert.deepEqual(cotas, [
    {
      conta: "c1",
      rotulo: "Account c1",
      provedor: "alfa",
      janelas: [
        { id: "five_hour", tipo: "sessao", rotulo: "Session", usado: 0.41, voltaEm: Date.UTC(2026, 0, 15, 18) },
        { id: "seven_day", tipo: "semana", rotulo: "Weekly", usado: 0.74, voltaEm: Date.UTC(2026, 0, 19, 12) },
      ],
      creditos: 2,
    },
  ]);
});

test("junção pelo id do provedor: a cota do mundo traz a janela de maior uso, todas as janelas, créditos e conta", () => {
  const mundo = doJson(json(conta("c1", "alfa", [janela("five_hour", "session", 41, iso(AGORA + 3 * HORA)), janela("seven_day", "weekly", 74, iso(AGORA + 96 * HORA))])));
  assert.deepEqual(validar(mundo), []);
  const [alfa, beta] = mundo.provedores;
  assert.deepEqual(alfa.cota, {
    usado: 0.74,
    voltaEm: AGORA + 96 * HORA,
    janela: "seven_day",
    janelas: [
      { id: "five_hour", tipo: "sessao", rotulo: "Session", usado: 0.41, voltaEm: AGORA + 3 * HORA },
      { id: "seven_day", tipo: "semana", rotulo: "Weekly", usado: 0.74, voltaEm: AGORA + 96 * HORA },
    ],
    creditos: null,
    conta: "Account c1",
    outras: [],
  });
  assert.equal(alfa.estado, null, "sem fonte de estado, o estado fica null");
  assert.equal(beta.cota, null);
  // Sem o pedaço `cotas`, tudo como antes.
  assert.ok(mundoDe(undefined).provedores.every((p) => p.cota === null && p.estado === null));
});

test("a porcentagem e o instante do reset entram no mundo sem arredondamento", () => {
  const um = (pct, resetsAt) => doJson(json(conta("c1", "alfa", [janela("w", "weekly", pct, resetsAt)]))).provedores[0].cota;
  assert.equal(um(41.4).usado, 0.414);
  assert.equal(um(41.6).usado, 41.6 / 100);
  assert.equal(um(99.6).usado, 0.996, "ainda sobra uma fração de uso");
  assert.equal(um(50, iso(AGORA + 20 * 1000)).voltaEm, AGORA + 20_000);
  assert.equal(um(50, iso(AGORA + 40 * 1000)).voltaEm, AGORA + 40_000);
  // Também quando o pedaço vem de outro adaptador, já em fração e com mais casas.
  const direto = mundoDe([{ conta: "c1", provedor: "alfa", janelas: [{ id: "w", tipo: "semana", usado: 0.41499, voltaEm: AGORA + 59_999 }] }]).provedores[0].cota;
  assert.equal(direto.usado, 0.41499);
  assert.equal(direto.janelas[0].usado, 0.41499);
  assert.equal(direto.voltaEm, AGORA + 59_999);
});

test("só há empate com percentuais iguais. Ganha quem reinicia mais tarde, reset desconhecido perde, depois a ordem", () => {
  const escolhida = (...ws) => doJson(json(conta("c1", "alfa", ws))).provedores[0].cota.janela;
  // O maior uso ganha apesar do reset mais próximo.
  assert.equal(escolhida(janela("a", "session", 74.4, iso(AGORA + HORA)), janela("b", "weekly", 73.6, iso(AGORA + 9 * HORA))), "a");
  assert.equal(escolhida(janela("a", "session", 60, iso(AGORA + 9 * HORA)), janela("b", "weekly", 60, iso(AGORA + HORA))), "a");
  assert.equal(escolhida(janela("a", "session", 60), janela("b", "weekly", 60, iso(AGORA + HORA))), "b");
  assert.equal(escolhida(janela("a", "session", 60, iso(AGORA + HORA)), janela("b", "weekly", 60, iso(AGORA + HORA))), "a");
  assert.equal(escolhida(janela("a", "session", 60), janela("b", "weekly", 60)), "a");
  // E o maior uso sempre ganha.
  assert.equal(escolhida(janela("a", "session", 10, iso(AGORA + 99 * HORA)), janela("b", "weekly", 11, iso(AGORA + HORA))), "b");
});

test("duas contas no mesmo provedor: a cota é a da conta com a janela de maior uso; a outra fica em `outras` e a lista diz as duas", () => {
  const mundo = doJson(
    json(
      conta("pessoal", "alfa", [janela("s", "session", 30, iso(AGORA + HORA))]),
      conta("trabalho", "alfa", [janela("s", "session", 80, iso(AGORA + 2 * HORA)), janela("w", "weekly", 20, iso(AGORA + 50 * HORA))], { resetCredits: { availableCount: 1 } }),
    ),
  );
  const cota = mundo.provedores[0].cota;
  assert.equal(cota.conta, "Account trabalho");
  assert.equal(cota.usado, 0.8);
  assert.equal(cota.creditos, 1);
  assert.deepEqual(cota.outras.map((o) => [o.conta, o.usado, o.janela]), [["Account pessoal", 0.3, "s"]]);
  const texto = lista(mundo).provedores[0];
  assert.equal(texto.principal, "Alfa · Account trabalho: 20% usage left (Session) · resets in 2 h");
  assert.deepEqual(texto.detalhes, ["80% usage left (Weekly) · resets in 2 days", "1 reset credit", "Account pessoal: 70% usage left (Session) · resets in 1 h"]);
});

test("conta sem provedor: sem providerInstanceId casa pelo id; sem casar com nenhum, vira genérico com o rótulo, sem derrubar as outras", () => {
  const mundo = doJson(json(conta("beta", null, [janela("m", "monthly", 100, iso(AGORA + 2 * HORA))]), conta("c9", "gama", [janela("s", "session", 10)]), conta("c1", "alfa", [janela("s", "session", 50)])));
  assert.deepEqual(validar(mundo), []);
  assert.equal(mundo.provedores.find((p) => p.id === "beta").cota.usado, 1);
  assert.equal(mundo.provedores.find((p) => p.id === "alfa").cota.usado, 0.5);
  assert.deepEqual(mundo.genericos, [{ tipo: "cota-sem-provedor", rotulo: "Account c9", onde: "gama" }]);
  assert.ok(T.generico["cota-sem-provedor"], "o tipo genérico tem nome na tabela");
  assert.ok(lista(mundo).genericos.some((g) => g.texto === `${T.generico["cota-sem-provedor"]} · Account c9`));
});

test("lixo no pedaço não derruba o mundo: o que não é conta é ignorado, janela sem uso numérico sai", () => {
  const mundo = mundoDe([null, 5, "x", { janelas: "não" }, { conta: "alfa", janelas: [{ id: "w", usado: "muito" }, null, 7] }, { conta: "beta", janelas: [{ usado: 2, tipo: "anual", rotulo: 3 }] }]);
  assert.deepEqual(validar(mundo), []);
  assert.equal(mundo.provedores[0].cota, null);
  assert.deepEqual(mundo.provedores[1].cota.janelas, [{ id: "janela-1", tipo: "outra", rotulo: null, usado: 1, voltaEm: null }]);
});

test("nenhuma mudança quando só a hora da leitura muda; mudança de cota de verdade é mudança de `provedor`", () => {
  const leitura = (pct, resetsAt, checkedAt) => ({ ...json(conta("c1", "alfa", [janela("s", "session", pct, resetsAt, { checkedAt })])), checkedAt });
  const antes = doJson(leitura(41.2, iso(AGORA + 3 * HORA), iso(AGORA)));
  // Somente o horário da leitura não conta como mudança.
  const depois = compor({ provedores: PROVEDORES, cotas: normalizar(leitura(41.2, iso(AGORA + 3 * HORA), iso(AGORA + 60_000))).cotas }, { livro: criarLivro(), agora: AGORA + 60_000 });
  assert.deepEqual(diferenca(antes, depois), []);
  assert.deepEqual({ ...depois, agora: 0 }, { ...antes, agora: 0 }, "o mundo é o mesmo, fora o relógio");
  assert.ok(!JSON.stringify(depois).includes("checkedAt"));
  const decimal = doJson(leitura(40.8, iso(AGORA + 3 * HORA), iso(AGORA)));
  assert.deepEqual(diferenca(antes, decimal), [{ tipo: "provedor", id: "alfa", o: "mudou", campos: ["cota"] }]);
  const mudou = doJson(leitura(60, iso(AGORA + 3 * HORA), iso(AGORA)));
  assert.deepEqual(diferenca(antes, mudou), [{ tipo: "provedor", id: "alfa", o: "mudou", campos: ["cota"] }]);
});

test("quanto falta para o reset: minutos até 1 h, horas até 48 h, depois dias; reset que já passou não é dito", () => {
  const em = (ms) => emQuanto(AGORA + ms, AGORA);
  assert.equal(em(30 * 60 * 1000), "in 30 min");
  assert.equal(em(20 * 1000), "in 1 min", "menos de um minuto ainda é futuro: não vira zero");
  assert.equal(em(59 * 60 * 1000 + 1), "in 1 h", "o minuto 60 já é hora");
  assert.equal(em(2 * HORA), "in 2 h");
  assert.equal(em(47 * HORA), "in 47 h");
  assert.equal(em(48 * HORA), "in 2 days");
  assert.equal(em(96 * HORA), "in 4 days");
  assert.equal(em(7 * 24 * HORA), "in 7 days");
  assert.equal(em(0), null);
  assert.equal(em(-HORA), null);
  const texto = (pct, ms) => provedorEmTexto(doJson(json(conta("c1", "alfa", [janela("s", "session", pct, iso(AGORA + ms))]))).provedores[0], AGORA).texto;
  assert.equal(texto(100, -HORA), "Alfa · awaiting new limits (Session)");
  assert.equal(texto(40, -HORA), "Alfa · awaiting new limits (Session)");
  assert.equal(texto(100, 96 * HORA), "Alfa · out of usage (Session) · resets in 4 days");
  // A forma antiga (só uso e reset) segue a mesma regra.
  const antiga = (voltaEm) => provedorEmTexto({ id: "alfa", nome: "Alfa", estado: null, cota: { usado: 1, voltaEm, janelas: [] } }, AGORA).texto;
  assert.equal(antiga(AGORA - HORA), "Alfa · awaiting new limits");
  assert.equal(antiga(AGORA + 72 * HORA), "Alfa · out of usage · resets in 3 days");
});

test("o texto do reset envelhece: com a fonte parada, o relógio vira mudança de `provedor` quando o texto muda, e só então", () => {
  const em = (janelas, agora) => compor({ provedores: PROVEDORES, cotas: normalizar(json(conta("c1", "alfa", janelas))).cotas }, { livro: criarLivro(), agora });
  const perto = [janela("s", "session", 100, iso(AGORA + 45 * 60 * 1000))];
  const m0 = em(perto, AGORA);
  assert.deepEqual(diferenca(m0, em(perto, AGORA + 20_000)), [], "dentro do mesmo minuto o texto é o mesmo");
  for (const min of [5, 40, 120]) {
    assert.deepEqual(diferenca(m0, em(perto, AGORA + min * 60_000)), [{ tipo: "provedor", id: "alfa", o: "mudou", campos: ["prazo"] }], `${min} min depois`);
  }
  // Longe do reset o texto muda devagar: uma hora a mais não muda "in 4 days", um dia muda.
  const longe = [janela("w", "weekly", 10, iso(AGORA + 100 * HORA))];
  assert.deepEqual(diferenca(em(longe, AGORA), em(longe, AGORA + HORA)), []);
  assert.deepEqual(diferenca(em(longe, AGORA), em(longe, AGORA + 24 * HORA)), [{ tipo: "provedor", id: "alfa", o: "mudou", campos: ["prazo"] }]);
  // A janela da outra conta também é dita na lista: conta para o prazo.
  const duas = (agora) =>
    compor({ provedores: PROVEDORES, cotas: normalizar(json(conta("c1", "alfa", [janela("s", "session", 80)]), conta("c2", "alfa", [janela("s", "session", 10, iso(AGORA + 30 * 60 * 1000))]))).cotas }, { livro: criarLivro(), agora });
  assert.deepEqual(diferenca(duas(AGORA), duas(AGORA + 10 * 60_000)), [{ tipo: "provedor", id: "alfa", o: "mudou", campos: ["prazo"] }]);
  // A forma antiga só diz o reset quando o uso acabou: com uso sobrando, o relógio não muda texto nenhum.
  const antiga = (usado, agora) => ({ ...m0, agora, provedores: m0.provedores.map((p) => (p.id === "alfa" ? { ...p, cota: { usado, voltaEm: AGORA + 5 * 60_000, janelas: [] } } : p)) });
  assert.deepEqual(diferenca(antiga(0.5, AGORA), antiga(0.5, AGORA + 2 * 60_000)), []);
  assert.deepEqual(diferenca(antiga(1, AGORA), antiga(1, AGORA + 2 * 60_000)), [{ tipo: "provedor", id: "alfa", o: "mudou", campos: ["prazo"] }]);
  // Sem data de reset, nada envelhece.
  const semData = [janela("s", "session", 100)];
  assert.deepEqual(diferenca(em(semData, AGORA), em(semData, AGORA + 24 * HORA)), []);
});

test("estado do provedor: entra no mundo, muda o `diferenca`, e texto desconhecido vira genérico", () => {
  const com = (estado) => compor({ provedores: [{ ...PROVEDORES[0], estado }] }, { livro: criarLivro(), agora: AGORA });
  assert.equal(com("desligado").provedores[0].estado, "desligado");
  assert.deepEqual(diferenca(com("pronto"), com("desligado")), [{ tipo: "provedor", id: "alfa", o: "mudou", campos: ["estado"] }]);
  const estranho = com("hibernando");
  assert.equal(estranho.provedores[0].estado, null);
  assert.deepEqual(estranho.genericos, [{ tipo: "estado-do-provedor", rotulo: "hibernando", onde: "alfa" }]);
  assert.ok(T.generico["estado-do-provedor"]);
});

// ── Item 2: o adaptador ──────────────────────────────────────────────────────────────────────────────

test("tolerante: campo a mais ignorado, conta malformada sai sozinha, uso cortado em 0..100, kind desconhecido é outra, rótulo em 40 letras", () => {
  const longo = "Conta com um nome comprido demais para caber 😀 inteiro";
  const { cotas } = normalizar({
    version: 1,
    extra: { qualquer: true },
    accounts: [
      null,
      { id: "sem-janelas" },
      { label: "sem id", windows: [] },
      { id: "c1", label: longo, providerInstanceId: "alfa", plano: "pro", windows: [{ id: "a", kind: "session", label: "S", usedPercent: -5 }, { id: "b", kind: "anual", label: "Annual", usedPercent: 140 }, { id: "c", kind: "weekly", usedPercent: "41" }, { id: "d", kind: "weekly", usedPercent: 10, resetsAt: "ontem" }] },
    ],
  });
  assert.equal(cotas.length, 1);
  const [c] = cotas;
  assert.equal(Array.from(c.rotulo).length, 40);
  assert.equal(c.rotulo, Array.from(longo).slice(0, 40).join(""));
  assert.deepEqual(c.janelas.map((j) => [j.id, j.tipo, j.usado, j.voltaEm]), [["a", "sessao", 0, null], ["b", "outra", 1, null], ["d", "semana", 0.1, null]]);
  // Conserva a ordem de todas as janelas válidas até o teto de entrada.
  const muitas = Array.from({ length: TETO_DE_JANELAS }, (_, i) => janela(`w${i}`, "other", i));
  const aceitas = normalizar(json(conta("c1", "alfa", muitas))).cotas[0].janelas;
  assert.deepEqual(aceitas.map((j) => j.id), muitas.map((j) => j.id));
  const excesso = doJson(json(conta("c1", "alfa", [...muitas, janela("extra", "weekly", 100)]),
    conta("c2", "beta", [janela("m", "monthly", 55)])));
  assert.equal(excesso.provedores[0].cota, null, "não anuncia saldo parcial se a última janela não coube");
  assert.equal(excesso.provedores[1].cota.usado, .55);
  assert.deepEqual(excesso.genericos.map((g) => g.tipo), ["cota-excessiva"]);
});

test("fonte ausente: a cota fica em obras com o motivo em texto, e o resto do mundo segue", async (t) => {
  const pasta = pastaTemporaria(t);
  const { fonte, adaptadores } = adaptadoresDemo({ forma: "pequena", agora: AGORA });
  const comCota = [...adaptadores.filter((a) => a.id !== "cota"), criarAdaptadorCota(join(pasta, "nao-existe.json"))];
  const fontes = await partida(comCota, fonte);
  const daCota = fontes.find((f) => f.id === "cota");
  assert.deepEqual(daCota, { id: "cota", estado: "em-obras", motivo: MOTIVOS.ausente });
  assert.ok(!daCota.motivo.includes(pasta), "o motivo não traz o caminho");
  const lido = await ler(comCota, fonte, fontes, {});
  const mundo = compor(lido.pedacos, { livro: criarLivro(), agora: AGORA, fontes: lido.fontes });
  assert.deepEqual(validar(mundo), []);
  assert.ok(mundo.salas.length > 0, "as salas continuam");
  assert.ok(mundo.provedores.length > 0 && mundo.provedores.every((p) => p.cota === null));
  const texto = lista(mundo);
  assert.equal(texto.notaDaCota, `Usage under construction: ${MOTIVOS.ausente}.`);
  assert.ok(texto.obras.some((o) => o.texto === `Usage · under construction · ${MOTIVOS.ausente}`));
  assert.ok(texto.provedores.every((p) => p.texto.endsWith(T.usoNaoInformado)));
});

test("arquivo: JSON quebrado, sem lista de contas e grande demais ficam em obras; 1 MB exato passa", async (t) => {
  const pasta = pastaTemporaria(t);
  const arquivo = (nome, conteudo) => {
    const caminho = join(pasta, nome);
    writeFileSync(caminho, conteudo);
    return caminho;
  };
  const motivo = async (caminho) => (await criarAdaptadorCota(caminho).sondar()).motivo ?? "ok";
  assert.equal(await motivo(arquivo("quebrado.json", '{"version":1,"accounts":[')), MOTIVOS.json);
  assert.equal(await motivo(arquivo("forma.json", '{"version":1,"contas":[]}')), MOTIVOS.forma);
  const valido = JSON.stringify(json(conta("c1", "alfa", [janela("s", "session", 5)])));
  assert.equal(await motivo(arquivo("exato.json", valido + " ".repeat(TETO_DE_BYTES - Buffer.byteLength(valido)))), "ok");
  assert.equal(await motivo(arquivo("grande.json", valido + " ".repeat(TETO_DE_BYTES - Buffer.byteLength(valido) + 1))), MOTIVOS.grande);
  assert.equal(await motivo(pasta), MOTIVOS.leitura, "uma pasta não é fonte");
});

test("endereço: lê o JSON, segue redirecionamento http, recusa outro esquema, HTTP de erro e resposta grande demais", async (t) => {
  const corpo = json(conta("c1", "alfa", [janela("s", "session", 33)]));
  const { origem } = await servidor(t, (req, res) => {
    if (req.url === "/cota") return responderJson(corpo)(req, res);
    if (req.url === "/volta") return res.writeHead(302, { location: "/cota" }).end();
    if (req.url === "/fuga") return res.writeHead(302, { location: "file:///etc/hostname" }).end();
    if (req.url === "/erro") return res.writeHead(500).end("falhou");
    if (req.url === "/grande") {
      // Sem content-length: o teto conta os bytes que chegam.
      res.writeHead(200, { "content-type": "application/json" });
      const pedaco = " ".repeat(64 * 1024);
      for (let i = 0; i < 17; i++) res.write(pedaco);
      return res.end();
    }
    res.writeHead(404).end();
  });
  assert.equal((await lerCota(`${origem}/cota`)).cotas[0].janelas[0].usado, 0.33);
  assert.equal((await lerCota(`${origem}/volta`)).cotas[0].conta, "c1");
  await assert.rejects(lerCota(`${origem}/fuga`), { message: MOTIVOS.redireciona });
  await assert.rejects(lerCota(`${origem}/erro`), { message: MOTIVOS.status(500) });
  await assert.rejects(lerCota(`${origem}/grande`), { message: MOTIVOS.grande });
  await assert.rejects(lerCota("ftp://127.0.0.1/cota.json"), { message: MOTIVOS.esquema });
  await assert.rejects(lerCota("file:///etc/hostname"), { message: MOTIVOS.esquema });
  await assert.rejects(lerCota("http://127.0.0.1:1/cota"), { message: MOTIVOS.rede });
});

test("endereço que não responde: em obras pelo prazo, e o mundo vivo não espera por ele depois da partida", async (t) => {
  assert.equal(PRAZO_MS, 10_000);
  const { origem } = await servidor(t, () => {
    /* aceita e nunca responde */
  });
  await assert.rejects(lerCota(origem, { prazoMs: 150 }), { message: MOTIVOS.prazo });
  let relogio = AGORA;
  // Os limites de tempo são frações do prazo, para a máquina ocupada (o Chromium do outro lado) não decidir o teste.
  const PRAZO = 1500;
  const cota = criarAdaptadorCota(origem, { prazoMs: PRAZO, relogio: () => relogio });
  const { fonte, adaptadores } = adaptadoresDemo({ forma: "pequena", agora: AGORA });
  const vivo = criarMundoVivo({ adaptadores: [...adaptadores.filter((a) => a.id !== "cota"), cota], fonte, livro: criarLivro(), relogio: () => relogio });
  let inicio = performance.now();
  const primeiro = await vivo.atualizar();
  assert.ok(performance.now() - inicio >= PRAZO * 0.9, "a sonda da partida espera a fonte");
  assert.deepEqual(primeiro.fontes.find((f) => f.id === "cota"), { id: "cota", estado: "em-obras", motivo: MOTIVOS.prazo });
  // Passado o ritmo, a fonte é tentada de novo, por trás: a volta do mundo não espera o prazo.
  relogio += RITMO_MS;
  inicio = performance.now();
  const segundo = await vivo.atualizar();
  assert.ok(performance.now() - inicio < PRAZO / 2, `a volta esperou a fonte muda (${Math.round(performance.now() - inicio)} ms)`);
  assert.ok(segundo.salas.length > 0);
  assert.ok(cota.emCurso, "a nova tentativa corre por trás");
  await cota.emCurso;
});

test("ritmo: relê de minuto em minuto, entrega a última leitura na hora e troca quando a seguinte chega", async (t) => {
  let pct = 20;
  const { origem, pedidos } = await servidor(t, (req, res) => responderJson(json(conta("c1", "alfa", [janela("s", "session", pct)])))(req, res));
  let relogio = AGORA;
  const cota = criarAdaptadorCota(origem, { relogio: () => relogio });
  assert.deepEqual(await cota.sondar(), { ok: true });
  for (let i = 0; i < 5; i++) {
    relogio += 10_000;
    assert.equal((await cota.ler()).cotas[0].janelas[0].usado, 0.2);
    assert.equal(cota.emCurso, null, "dentro do minuto, nenhuma leitura começa");
  }
  await new Promise((ok) => setTimeout(ok, 50));
  assert.equal(pedidos.length, 1, "dentro do minuto, nenhuma ida à fonte");
  pct = 55;
  relogio += RITMO_MS;
  assert.equal((await cota.ler()).cotas[0].janelas[0].usado, 0.2, "a leitura vencida entrega a anterior e busca por trás");
  await cota.emCurso;
  assert.equal((await cota.ler()).cotas[0].janelas[0].usado, 0.55);
  assert.equal(pedidos.length, 2);
});

test("fonte em obras é sondada de novo sozinha: as que estão de pé não são sondadas a cada volta", async (t) => {
  const pasta = pastaTemporaria(t);
  const { fonte, adaptadores } = adaptadoresDemo({ forma: "pequena", agora: AGORA });
  const sondas = new Map();
  const contando = adaptadores.filter((a) => a.id !== "cota").map((a) => ({ ...a, sondar: async (f) => (sondas.set(a.id, (sondas.get(a.id) ?? 0) + 1), a.sondar(f)) }));
  let relogio = AGORA;
  const cota = criarAdaptadorCota(join(pasta, "falta.json"), { relogio: () => relogio });
  const vivo = criarMundoVivo({ adaptadores: [...contando, cota], fonte, livro: criarLivro(), relogio: () => relogio });
  for (let i = 0; i < 4; i++) {
    relogio += 10_000;
    await vivo.atualizar();
  }
  assert.deepEqual([...sondas.values()], contando.map(() => 1), "cada fonte de pé foi sondada uma vez só");
  // A fonte aparece depois: na volta seguinte ao ritmo, a cota sai de obras.
  writeFileSync(join(pasta, "falta.json"), JSON.stringify(json(conta("c1", "claude", [janela("s", "session", 12)]))));
  relogio += RITMO_MS;
  await vivo.atualizar();
  await cota.emCurso;
  relogio += 10_000;
  const mundo = await vivo.atualizar();
  assert.equal(mundo.fontes.find((f) => f.id === "cota").estado, "ok");
  assert.equal(mundo.provedores.find((p) => p.id === "claude").cota.usado, 0.12);
});

test("origem da linha de comando: arquivo pelo caminho inteiro, só http(s), e nunca a pasta interna do T3", () => {
  assert.equal(origemDaCota("https://cota.example.invalid/v1"), "https://cota.example.invalid/v1");
  assert.equal(origemDaCota("/tmp/x.json"), "/tmp/x.json");
  assert.throws(() => origemDaCota("ftp://cota.example.invalid/x"), /--usage.*http/);
  assert.throws(() => origemDaCota(""), /--usage.*file/);
  assert.throws(() => origemDaCota("/casa/.t3/caches/alfa.json", { casa: "/casa" }), /--usage.*~\/\.t3/);
  assert.throws(() => origemDaCota("/casa/.t3", { casa: "/casa" }), /--usage.*~\/\.t3/);
  assert.equal(origemDaCota("/casa/.t3x/a.json", { casa: "/casa" }), "/casa/.t3x/a.json");
  // No log, o endereço sai sem usuário, senha, consulta nem âncora.
  assert.equal(origemParaLog("https://quem:senha@cota.example.invalid/v1?chave=abc#x"), "https://cota.example.invalid/v1");
  assert.equal(origemParaLog("/tmp/x.json"), "/tmp/x.json");
});

// ── Item 3: a linha de comando, de ponta a ponta ────────────────────────────────────────────────────

/** Sobe o servidor de verdade (modo demonstração, porta livre) e devolve o /mundo, ou a saída do erro. */
function campus(t, args, estado, ambiente = {}) {
  return new Promise((ok, falha) => {
    const filho = spawn(process.execPath, ["servidor/campus.mjs", "--demo=pequena", "--porta", "0", ...args], { cwd: new URL("..", import.meta.url), env: { ...process.env, T3_CAMPUS_COTA: "", CAMPUS_ESTADO: estado, ...ambiente } });
    t.after(() => filho.kill());
    let saida = "";
    const prazo = setTimeout(() => falha(new Error(`o servidor não subiu: ${saida}`)), 15_000);
    filho.stdout.on("data", async (p) => {
      saida += p;
      const porta = /127\.0\.0\.1:(\d+)/.exec(saida)?.[1];
      if (!porta || prazo._feito) return;
      prazo._feito = true;
      clearTimeout(prazo);
      try {
        const resposta = await fetch(`http://127.0.0.1:${porta}/mundo`);
        ok({ mundo: await resposta.json(), saida });
      } catch (erro) {
        falha(erro);
      }
    });
    filho.stderr.on("data", (p) => (saida += p));
    filho.on("exit", (codigo) => {
      clearTimeout(prazo);
      if (!prazo._feito) ok({ codigo, saida });
    });
  });
}

test("versão do formato: só a 1 é lida; outra, ou nenhuma, é recusada com motivo próprio em vez de lida como se fosse a 1", async (t) => {
  const contas = [conta("c1", "alfa", [janela("s", "session", 12)])];
  assert.equal(normalizar({ version: 1, accounts: contas }).cotas.length, 1);
  for (const version of [2, 0, "1", null, undefined]) {
    assert.throws(() => normalizar({ ...(version === undefined ? {} : { version }), accounts: contas }), { message: MOTIVOS.versao }, `version ${JSON.stringify(version)}`);
  }
  // Sem lista de contas, o motivo continua sendo o da forma, qualquer que seja a versão.
  assert.throws(() => normalizar({ version: 2, contas: [] }), { message: MOTIVOS.forma });
  // Pelo adaptador, a versão errada deixa a fonte em obras com esse motivo, sem derrubar o mundo.
  const pasta = pastaTemporaria(t);
  const arquivo = join(pasta, "v2.json");
  writeFileSync(arquivo, JSON.stringify({ version: 2, accounts: contas }));
  assert.deepEqual(await criarAdaptadorCota(arquivo).sondar(), { ok: false, motivo: MOTIVOS.versao });
});

test("rótulo cortado por letras inteiras: emoji composto não fica pela metade, no adaptador e no mundo", () => {
  const familia = "\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}";
  const longo = "\u{1F525}".repeat(38) + familia + familia + familia + " fim";
  const inteiro = "\u{1F525}".repeat(38) + familia + familia;
  const { cotas } = normalizar(json({ id: "c1", label: longo, providerInstanceId: "alfa", windows: [{ id: longo, kind: "session", label: longo, usedPercent: 10 }] }));
  assert.equal(cotas[0].rotulo, inteiro);
  assert.equal(cotas[0].janelas[0].rotulo, inteiro);
  assert.equal(cotas[0].janelas[0].id, inteiro);
  // O mundo corta de novo o que vier de outro adaptador: a mesma regra.
  const cota = mundoDe([{ conta: "alfa", rotulo: longo, janelas: [{ id: "s", tipo: "sessao", rotulo: longo, usado: 0.5 }] }]).provedores[0].cota;
  assert.equal(cota.conta, inteiro);
  assert.equal(cota.janelas[0].rotulo, inteiro);
  assert.ok(!cota.conta.endsWith("\u200D"));
});

test("endereço com usuário e senha: recusado na partida e na leitura, com motivo próprio (nunca vira \"sem rede\")", async (t) => {
  assert.throws(() => origemDaCota("https://quem:senha@cota.example.invalid/v1"), /user or password/);
  assert.throws(() => origemDaCota("https://quem@cota.example.invalid/v1"), /user or password/);
  let erro = null;
  try {
    origemDaCota("https://quem:senha-secreta@cota.example.invalid/v1");
  } catch (e) {
    erro = e;
  }
  assert.ok(erro && !erro.message.includes("senha-secreta") && !erro.message.includes("quem"), "a recusa não repete a credencial");
  const { origem, pedidos } = await servidor(t, responderJson(json(conta("c1", "alfa", [janela("s", "session", 12)]))));
  await assert.rejects(lerCota(origem.replace("http://", "http://quem:senha@")), { message: MOTIVOS.credenciais });
  assert.equal(pedidos.length, 0);
  // Redirecionamento para endereço com credenciais: o mesmo motivo.
  const salto = await servidor(t, (req, res) => {
    res.writeHead(302, { location: origem.replace("http://", "http://quem:senha@") });
    res.end();
  });
  await assert.rejects(lerCota(salto.origem), { message: MOTIVOS.credenciais });
});

test("linha de comando: T3_CAMPUS_COTA dá a origem sem passar pela linha de comando; --cota ganha quando vêm as duas; origem ruim não sobe", async (t) => {
  const pasta = pastaTemporaria(t);
  const escrever = (nome, provedor, pct) => {
    const arquivo = join(pasta, nome);
    writeFileSync(arquivo, JSON.stringify(json(conta("c1", provedor, [janela("s", "session", pct, iso(Date.now() + 3 * HORA))]))));
    return arquivo;
  };
  const doAmbiente = escrever("ambiente.json", "codex", 12);
  const daLinha = escrever("linha.json", "codex", 34);
  const so = await campus(t, [], pasta, { T3_CAMPUS_COTA: doAmbiente });
  assert.match(so.saida, /Usage: /);
  assert.equal(so.mundo.provedores.find((p) => p.id === "codex").cota.usado, 0.12);
  const duas = await campus(t, ["--cota", daLinha], pasta, { T3_CAMPUS_COTA: doAmbiente });
  assert.equal(duas.mundo.provedores.find((p) => p.id === "codex").cota.usado, 0.34);
  const ruim = await campus(t, [], pasta, { T3_CAMPUS_COTA: "https://quem:senha-secreta@127.0.0.1/x" });
  assert.equal(ruim.codigo, 1);
  assert.match(ruim.saida, /user or password/);
  assert.ok(!ruim.saida.includes("senha-secreta"));
});

test("linha de comando: --cota troca a cota inventada pela do arquivo; sem a opção, a da demonstração; esquema errado não sobe", async (t) => {
  const pasta = pastaTemporaria(t);
  const arquivo = join(pasta, "cota.json");
  writeFileSync(arquivo, JSON.stringify(json(conta("c1", "codex", [janela("s", "session", 12, iso(Date.now() + 3 * HORA))]))));
  const com = await campus(t, ["--cota", arquivo], pasta);
  assert.match(com.saida, /Usage: /);
  assert.equal(com.mundo.fontes.find((f) => f.id === "cota").estado, "ok");
  assert.equal(com.mundo.provedores.find((p) => p.id === "codex").cota.usado, 0.12);
  assert.equal(com.mundo.provedores.find((p) => p.id === "claude").cota, null, "a cota inventada saiu");
  const sem = await campus(t, [], pasta);
  assert.equal(sem.mundo.provedores.find((p) => p.id === "codex").cota.usado, 1);
  const ruim = await campus(t, ["--cota", "ftp://127.0.0.1/x"], pasta);
  assert.equal(ruim.codigo, 1);
  assert.match(ruim.saida, /--usage.*http:/);
});

// ── Item 4: a demonstração ──────────────────────────────────────────────────────────────────────────

test("demonstração: duas janelas, sem cota com reset, 1 crédito, cota não informada e desligado; determinística com relógio fixo", () => {
  for (const forma of ["pequena", "real", "cheia"]) assert.deepEqual(gerar({ forma, agora: AGORA }), gerar({ forma, agora: AGORA }), forma);
  const mundo = compor(gerar({ forma: "pequena", agora: AGORA }).pedacos, { livro: criarLivro(), agora: AGORA });
  const p = Object.fromEntries(mundo.provedores.map((x) => [x.id, x]));
  assert.deepEqual(p.claude.cota.janelas.map((j) => j.tipo), ["sessao", "semana"]);
  assert.deepEqual([p.codex.cota.usado, p.codex.cota.voltaEm], [1, AGORA + 2 * HORA]);
  assert.equal(p.antigravity.cota.creditos, 1);
  assert.deepEqual([p.cursor.cota, p.cursor.estado], [null, "pronto"]);
  assert.deepEqual([p.opencode.cota, p.opencode.estado], [null, "desligado"]);
  assert.deepEqual(normalizar(cotaDemo(AGORA)).cotas, gerar({ forma: "pequena", agora: AGORA }).pedacos.cotas, "a demonstração passa pelo mesmo leitor do formato do T3");
});

test("demonstração com o tempo: a sessão gasta, passa a semanal, acaba, reinicia, e a volta se repete", async () => {
  const { fonte, adaptadores } = adaptadoresDemo({ forma: "pequena", agora: AGORA, comOTempo: true });
  const fontes = await partida(adaptadores, fonte);
  const cotaEm = async (s) => compor((await ler(adaptadores, fonte, fontes, { agora: AGORA + s * 1000 })).pedacos, { livro: criarLivro(), agora: AGORA }).provedores.find((p) => p.id === "claude").cota;
  const sessao = (c) => c.janelas.find((j) => j.tipo === "sessao");
  const usos = [];
  for (let s = 0; s < 120; s += 5) usos.push(sessao(await cotaEm(s)).usado);
  assert.deepEqual([...new Set(usos)], [0.41, 0.67, 0.92, 1, 0.04]);
  assert.equal((await cotaEm(10)).janela, "seven_day");
  assert.equal((await cotaEm(70)).janela, "five_hour", "com 92% a sessão vira a janela da bateria");
  // A virada é no segundo 95.
  assert.equal(sessao(await cotaEm(70)).voltaEm, AGORA + RESET_DA_SESSAO_S * 1000);
  // Do segundo 80 ao 95 a sessão acabou: a cota do provedor é a dela, cheia, com a hora do reset.
  assert.deepEqual([(await cotaEm(85)).usado, (await cotaEm(85)).janela, (await cotaEm(85)).voltaEm], [1, "five_hour", AGORA + RESET_DA_SESSAO_S * 1000]);
  assert.equal(sessao(await cotaEm(100)).voltaEm, AGORA + RESET_DA_SESSAO_S * 1000 + 5 * HORA, "reiniciada, o reset passa para 5 h depois");
  assert.deepEqual(await cotaEm(120 + 70), await cotaEm(70));
  // Cada fase dura mais que uma volta de leitura (10 s): o mundo muda no máximo 5 vezes por volta.
  let mudancas = 0;
  let antes = await cotaEm(0);
  for (let s = 10; s <= 120; s += 10) {
    const agora = await cotaEm(s);
    if (JSON.stringify(agora) !== JSON.stringify(antes)) mudancas += 1;
    antes = agora;
  }
  assert.equal(mudancas, 5);
});

// ── Item 5: o espelho em texto ──────────────────────────────────────────────────────────────────────

test("texto do provedor: estado quando não é pronto, janela mais perto de acabar com o nome, as outras, créditos", () => {
  const p = (estado, cota) => provedorEmTexto({ id: "alfa", nome: "Alfa", estado, cota }, AGORA);
  assert.equal(p(null, null).texto, "Alfa · usage not reported");
  assert.equal(p("pronto", null).texto, "Alfa · usage not reported");
  assert.equal(p("deslogado", null).texto, "Alfa · signed out · usage not reported");
  assert.equal(p("ausente", null).texto, "Alfa · not installed · usage not reported");
  assert.equal(p("aviso", null).texto, "Alfa · needs attention · usage not reported");
  const cota = doJson(json(conta("c1", "alfa", [janela("s", "session", 100, iso(AGORA + 30 * 60 * 1000)), janela("x", "other", 10, undefined, { label: undefined })], { resetCredits: { availableCount: 3 } }))).provedores[0].cota;
  const t = p("pronto", cota);
  assert.equal(t.principal, "Alfa · out of usage (Session) · resets in 30 min");
  assert.deepEqual(t.detalhes, ["90% usage left (Usage)", "3 reset credits"]);
  assert.equal(nomeDaJanela({ tipo: "mes", rotulo: null }), "Monthly");
  assert.equal(nomeDaJanela({ tipo: "semana", rotulo: "Weekly (Opus)" }), "Weekly (Opus)");
  assert.equal(T.creditosDeReset(1), "1 reset credit");
  assert.equal(T.usoRestanteNaJanela(72, "Weekly"), "72% usage left (Weekly)");
  // A cota antiga (sem janelas) continua dita como antes.
  assert.equal(p(null, { usado: 0.28, voltaEm: null, janelas: [] }).texto, "Alfa · 72% usage left");
});

test("sem leitura do T3: a cota de pé não esconde que as fontes do T3 caíram", () => {
  const fontes = [{ id: "threads", estado: "em-obras", motivo: "session expired" }, { id: "provedores", estado: "em-obras", motivo: "x" }, { id: "cota", estado: "ok" }];
  assert.equal(motivoSemLeitura({ fontes }), "session expired");
  assert.equal(motivoSemLeitura({ fontes: [...fontes.slice(0, 1), { id: "provedores", estado: "ok" }] }), null);
  assert.equal(motivoSemLeitura({ fontes: [] }), null);
});
