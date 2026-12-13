import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { criarAdaptadorCotaCache, extrairDoCache } from "../adaptadores/t3/cota-cache.js";
import { gerar } from "../adaptadores/demo/gerador.js";
import { normalizar } from "../adaptadores/cota/cota.js";
import { compor, diferenca } from "../nucleo/mundo.js";
import { criarLivro } from "../nucleo/registro.js";
import { provedorEmTexto } from "../nucleo/texto.js";
import { percentual } from "../nucleo/textos.js";
import { atividadePorProvedor, compararUso, limitesDaCota } from "../nucleo/uso.js";
import { andarEmFoco, dadosDoAndar } from "../pagina/mundo-para-cena.js";
import { criarMundoVivo } from "../servidor/mundo-vivo.js";

const agora = Date.UTC(2026, 1, 15, 15);
const minuto = 60_000;
const janela = (id, tipo, usado, minutos, rotulo) => ({ id, tipo, usado, rotulo, voltaEm: minutos == null ? null : agora + minutos * minuto });
const mundoCom = (janelas) => {
  const { pedacos } = gerar({ forma: "pequena", agora });
  pedacos.cotas = [{ conta: "one", provedor: "claude", janelas }];
  return compor(pedacos, { livro: criarLivro(), agora });
};

test("an expired session cannot reorder weekly groups or replace the most constrained window", () => {
  const limits = { janelas: [
    janela("prior", "sessao", 1, 0, "Session"),
    janela("team", "semana", .92, 100, "Weekly · Team"),
    janela("all", "semana", .84, 100, "Weekly"),
  ] };
  const report = limitesDaCota(limits, agora);
  assert.deepEqual(report.grupos.map((g) => g.atual.id), ["all", "team"]);
  assert.deepEqual(report.janelas.map((j) => j.id), ["team", "all", "prior"]);
  assert.equal(report.atual.id, "team");
  const separate = limitesDaCota({ ...limits, outras: [{ janelas: [janela("other", "semana", .94, 200, "Weekly · Trial")] }] }, agora);
  assert.deepEqual(separate.grupos.map((g) => g.atual.id), ["other", "team", "all"]);
});

test("uso separado por grupo, conta e período não desliga o provedor inteiro", () => {
  const mundo = mundoCom([
    janela("a", "semana", 1, 55, "Blue · Weekly"),
    janela("b", "sessao", 0, null, "Blue · Session"),
    janela("c", "semana", 0.72, 260, "Gold · Weekly"),
    janela("d", "sessao", 0.14, 260, "Gold · Session"),
  ]);
  const { linhas, medidas } = compararUso(mundo);
  assert.equal(medidas.length, 1);
  assert.equal(linhas[0].atual.rotulo, "Blue · Weekly");
  assert.equal(linhas[0].parcial, true);
  const sessao = compararUso(mundo, { tipo: "sessao" });
  assert.equal(sessao.linhas.length, 1);
  assert.equal(sessao.linhas[0].atual.usado, 0.14);
  assert.deepEqual(linhas[0].janelas.map((j) => j.usado), [1, 0.72, 0.14, 0]);
  const d = dadosDoAndar(mundo, andarEmFoco(mundo));
  const p = d.provedores.find((p) => p.id === "claude");
  assert.equal(p.parcial, true);
  assert.equal(p.cota, 0);
  assert.equal(d.salas.some((s) => s.semUso), false);
  const contas = { janelas: [janela("s", "sessao", 1)], outras: [{ janelas: [janela("s", "sessao", 0.2)] }] };
  assert.equal(limitesDaCota(contas, agora).parcial, true);
  assert.equal(limitesDaCota({ janelas: [janela("s", "sessao", 1), janela("w", "semana", 0.7)] }, agora).esgotou, true);
});

test("passou o reset: troca para a maior janela vigente e exclui as vencidas do ranking e da cena", () => {
  const m = mundoCom([janela("a", "sessao", 1, 1), janela("b", "semana", 0.35, 2)]);
  const depois = { ...m, agora: agora + minuto };
  assert.equal(compararUso(depois).medidas[0].atual.id, "b");
  const p = dadosDoAndar(depois, andarEmFoco(m)).provedores.find((p) => p.id === "claude");
  assert.equal(p.janela, "Weekly");
  assert.equal(p.cota, 0.65);
  assert.match(provedorEmTexto(m.provedores.find((p) => p.id === "claude"), depois.agora).principal, /65% usage left/);
  assert.ok(diferenca(m, depois).some((d) => d.campos?.includes("prazo")));
  assert.equal(compararUso({ ...m, agora: agora + 2 * minuto }).medidas.length, 0);
});

test("uso: nem o arredondamento nem a falta de percentual inventam um zero ou um saldo cheio", () => {
  const dados = [0, 0.1, 1, 99, 99.9, 100, null].map((usedPercent, i) => ({ id: String(i), windows: [{ usedPercent }] }));
  const { cotas } = normalizar({ version: 1, accounts: dados });
  const m = compor({ provedores: dados, cotas }, { livro: criarLivro(), agora });
  assert.deepEqual(m.provedores.map((p) => p.cota && percentual(1 - p.cota.usado)), ["100", "99.9", "99", "1", "0.1", "0", null]);
  assert.deepEqual(compararUso(m).medidas.map((l) => l.p.id), ["5", "4", "3", "2", "1", "0"]);
  assert.ok(provedorEmTexto(m.provedores[4], agora).texto.includes("0.1% usage left"));
});

test("atividade segue quem trabalha, inclusive subagente em outro provedor, sem contar espera nem arquivo", () => {
  const s = { id: "x", provedor: "a", modelo: "t", estado: "trabalhando", ambiente: "one" };
  const salas = [
    { ...s, estagiarios: [{ ...s, id: "y", provedor: "b" }, { ...s, id: "z", estado: "precisa-de-voce" }] },
    { ...s, arquivada: true }, { ...s, id: "w", provedor: "b" },
  ];
  const atividades = atividadePorProvedor(salas);
  assert.equal(atividades.get("a").length, 1);
  assert.deepEqual(atividades.get("b").map((t) => [t.sala, t.subagente]), [["x", true], ["w", false]]);
  const m = { ambientes: [{ id: "one", local: true }, { id: "two", local: false, alcancavel: false }], agora, salas,
    provedores: ["a", "b", "c"].map((id) => ({ id, nome: "Duplicate", ambiente: id === "c" ? "two" : "one" })) };
  assert.deepEqual(compararUso(m).emAtividade.map((l) => l.p.id), ["b", "a"]);
  assert.equal(compararUso(m, { ambiente: "two" }).linhas[0].trabalhando, null);
  assert.equal(compararUso(m, { ambiente: "one" }).linhas.length, 2);
});

test("cache: ausência temporária, arquivo quebrado, recuperação e saída da conta", async (t) => {
  const pasta = mkdtempSync(join(tmpdir(), "campus-uso-"));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  let tempo = agora;
  const gravar = (id, usedPercent) => writeFileSync(join(pasta, id + ".json"), JSON.stringify({
    instanceId: id, status: "ready", usageLimits: { windows: usedPercent == null ? [] : [{ usedPercent }] },
  }));
  gravar("a", 90);
  gravar("b", 20);
  const provedores = { id: "provedores", sondar: async () => ({ ok: true }), ler: async () => ({ provedores: [{ id: "a" }, { id: "b" }] }) };
  const cota = criarAdaptadorCotaCache({ pasta, relogio: () => tempo });
  const vivo = criarMundoVivo({ adaptadores: [provedores, cota], fonte: {}, livro: criarLivro(), relogio: () => tempo });
  const ler = async () => { const m = await vivo.atualizar(); tempo += minuto; return m; };
  assert.equal(compararUso(await ler()).medidas.length, 2);
  writeFileSync(join(pasta, "a.json"), "{");
  const falhou = await ler();
  assert.equal(falhou.provedores[0].cota.anteriorEm, agora);
  assert.equal(compararUso(falhou).medidas[0].p.id, "b");
  writeFileSync(join(pasta, "b.json"), "{}");
  const fora = await ler();
  assert.equal(compararUso(fora).medidas.length, 0);
  assert.equal(fora.fontes.find((f) => f.id === "cota").estado, "em-obras");
  assert.equal(fora.provedores[0].cota.anteriorEm, agora);
  gravar("a", 30);
  const voltou = await ler();
  assert.equal(voltou.provedores[0].cota.usado, 0.3);
  assert.equal(voltou.provedores[0].cota.anteriorEm, undefined);
  gravar("a", null);
  tempo += 16 * minuto;
  assert.ok((await ler()).provedores.every((p) => p.cota === null));
});

test("catálogo sobrevive à falha temporária da fonte e respeita a remoção confirmada", async () => {
  let leitura = [{ id: "a", modelos: [{ id: "m" }] }];
  let tempo = agora;
  const prov = { id: "provedores", sondar: async () => ({ ok: true }), ler: async () => {
    if (!leitura) throw new Error("offline");
    return { provedores: leitura };
  } };
  const vivo = criarMundoVivo({ adaptadores: [prov], fonte: {}, livro: criarLivro(), relogio: () => tempo });
  await vivo.atualizar();
  tempo += minuto;
  leitura = null;
  assert.equal((await vivo.atualizar()).provedores[0].catalogoAnteriorEm, agora);
  tempo += minuto;
  leitura = [];
  assert.equal((await vivo.atualizar()).provedores.length, 0);
});

test("a primeira leitura depois de uma falha na partida já usa o cache restaurado", async (t) => {
  const pasta = mkdtempSync(join(tmpdir(), "campus-uso-"));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  let tempo = agora;
  const adaptador = criarAdaptadorCotaCache({ pasta, relogio: () => tempo });
  assert.equal((await adaptador.sondar()).ok, false);
  writeFileSync(join(pasta, "p.json"), JSON.stringify({ instanceId: "p", usageLimits: { windows: [{ usedPercent: 42 }] } }));
  tempo += minuto;
  assert.equal((await adaptador.sondar()).ok, true);
  assert.equal((await adaptador.ler()).cotas[0].janelas[0].usado, 0.42);
});

test("um subagente em modelo omitido pode ser focado sem mexer no catálogo original", () => {
  const m = mundoCom([janela("a", "sessao", 0.5, 20)]);
  const projeto = andarEmFoco(m);
  const alvo = m.salas.find((s) => s.projeto === projeto && s.estagiarios.length);
  const t = alvo.estagiarios[0];
  Object.assign(t, { provedor: "claude", modelo: "novo", estado: "trabalhando" });
  const d = dadosDoAndar(m, projeto, { destaque: { provedor: t.provedor, modelo: t.modelo, marcar: true } });
  const p = d.provedores.find((p) => p.id === t.provedor);
  assert.ok(p.emCurso.includes(t.modelo));
  assert.ok(p.modelos.some((mod) => mod.id === t.modelo && mod.rack));
  assert.equal(p.selecionado, t.modelo);
  assert.equal(m.provedores.find((p) => p.id === t.provedor).modelos.some((mod) => mod.id === t.modelo), false);
});

test("uma falha prolongada expira a cota em vez de renovar a retenção a cada giro", async (t) => {
  const pasta = mkdtempSync(join(tmpdir(), "campus-uso-"));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  let tempo = agora;
  const provedores = { id: "provedores", sondar: async () => ({ ok: true }), ler: async () => ({ provedores: [{ id: "p" }] }) };
  const cota = criarAdaptadorCotaCache({ pasta, relogio: () => tempo });
  const vivo = criarMundoVivo({ adaptadores: [provedores, cota], fonte: {}, livro: criarLivro(), relogio: () => tempo });
  writeFileSync(join(pasta, "p.json"), JSON.stringify({ instanceId: "p", usageLimits: { windows: [{ usedPercent: 8 }] } }));
  assert.equal((await vivo.atualizar()).provedores[0].cota.usado, 0.08);
  writeFileSync(join(pasta, "p.json"), "{");
  for (let i = 1; i <= 15; i++) {
    tempo += minuto;
    assert.equal((await vivo.atualizar()).provedores[0].cota.anteriorEm, agora);
  }
  tempo += minuto;
  assert.equal((await vivo.atualizar()).provedores[0].cota, null);
});

test("a abreviação preserva o período de cada limite de um grupo com nome comprido", () => {
  for (const [id, tipo, sufixo] of [["ww", "semana", "Weekly"], ["hh", "sessao", "5-hour"]]) {
    const m = mundoCom([janela(id, tipo, 0.27, 42, "Blue and orange models · " + sufixo)]);
    const p = dadosDoAndar(m, andarEmFoco(m)).provedores.find((p) => p.id === "claude");
    assert.ok(p.janela.endsWith(" " + sufixo) && p.janela.length <= 12, p.janela);
    assert.equal(p.cota, 0.73);
  }
});

test("um modelo usado só por um subagente acende seu rack livre sem tomar o de uma sala", () => {
  const m = mundoCom([janela("a", "sessao", 0.5, 20)]);
  const projeto = andarEmFoco(m);
  const alvo = m.salas.find((s) => s.projeto === projeto && s.estagiarios.length);
  m.provedores.push({ id: "other", nome: "Cloud", ambiente: alvo.ambiente, modelos: [] });
  Object.assign(alvo.estagiarios[0], { provedor: "other", modelo: "trial", estado: "trabalhando" });
  const d = dadosDoAndar(m, projeto);
  const outro = d.provedores.find((p) => p.id === "other");
  assert.deepEqual(outro.emCurso, ["trial"]);
  assert.equal(outro.modelos[0].rack, true);
  assert.ok(d.salas.find((s) => s.id === alvo.id).cabo);
});

test("o período filtra limites sem apagar a atividade nem reduzir o universo de provedores", () => {
  const m = mundoCom([janela("a", "semana", 0.5, 30)]);
  const todos = compararUso(m);
  const recorte = compararUso(m, { tipo: "mes" });
  assert.deepEqual(recorte.linhas, []);
  assert.equal(recorte.totalProvedores, m.provedores.length);
  assert.ok(todos.totalEmCurso > 0);
  assert.equal(recorte.totalEmCurso, todos.totalEmCurso);
  assert.deepEqual(recorte.emAtividade.map((l) => l.p.id), todos.emAtividade.map((l) => l.p.id));
});

test("a atividade continua visível sem catálogo, sem misturar máquinas nem inventar saldo", () => {
  const s = { id: "a", provedor: "p", modelo: "m1", ambiente: "one", estado: "trabalhando" };
  const m = {
    agora, ambientes: [{ id: "one", local: true }, { id: "two", local: false, alcancavel: true, conversasLidas: true },
      { id: "fora", local: false, alcancavel: false }],
    provedores: [{ id: "p", nome: "Example", ambiente: "one" }],
    salas: [s, { ...s, id: "b", ambiente: "two", estagiarios: [
      { provedor: null, modelo: null, estado: "trabalhando" }, { provedor: "retirado", modelo: "m2", estado: "trabalhando" },
    ] }, { ...s, id: "c", ambiente: "fora" }],
  };
  const todos = compararUso(m);
  assert.equal(todos.emAtividade[0].trabalhando, 1);
  assert.equal(todos.totalEmCurso, 4);
  assert.equal(todos.semProvedor.length, 1);
  assert.equal(todos.semProvedor[0].maquina.id, "two");
  assert.deepEqual(todos.semProvedor[0].tarefas.map((t) => t.sala), ["b", "b", "b"]);
  assert.equal(compararUso(m, { ambiente: "one" }).semProvedor.length, 0);
  assert.equal(compararUso(m, { ambiente: "two" }).totalEmCurso, 3);
  const semCatalogo = compararUso({ ...m, provedores: [] });
  assert.equal(semCatalogo.totalEmCurso, 4);
  assert.equal(semCatalogo.semProvedor.length, 2);
  assert.equal(semCatalogo.totalProvedores, 0);
  assert.deepEqual(semCatalogo.medidas, []);
});

test("a fração menor e a maior continuam complementares, inclusive nas bordas", () => {
  for (const pct of [0, 0.1, 0.005, 1.26, 7.465, 49.99, 50.555, 88.125, 99.9, 100]) {
    const f = pct / 100;
    assert.ok(Math.abs(+percentual(f) + +percentual(1 - f) - 100) < 1e-6);
  }
  assert.equal(percentual(0.000001), "<0.01");
  assert.equal(percentual(0.999999), ">99.99");
});

test("limites em grupos: uma placa por grupo, o período e a renovação da própria conta", () => {
  const janelas = [
    janela("a","sessao",0.012,10,"Blue · 5-hour"), janela("b","semana",0.812,20,"Blue · Weekly"),
    janela("c","sessao",1,100,"Gold · 5-hour"), janela("d","semana",0.27,45,"Gold · Weekly"),
  ];
  const m = mundoCom(janelas);
  const l = compararUso(m).medidas[0];
  assert.deepEqual(l.grupos.map((g) => [g.grupo, g.atual.id, g.janelas.length]), [["Gold","c",2],["Blue","b",2]]);
  const visor = dadosDoAndar(m, andarEmFoco(m)).provedores.find((p) => p.id === "claude");
  assert.deepEqual(visor.saldos.map((s) => [s.nome, percentual(s.livre)]), [["Gold","0"],["Blue","18.8"]]);
  assert.equal(l.esgotou, false);
  const mensal = mundoCom([janela("m","mes",0.214,100,"Overall"),janela("n","mes",0.451,100,"Cloud Models")]);
  assert.equal(compararUso(mensal).medidas[0].grupos.length,2);
  const dia = mundoCom([janela("d","outra",0.45,30,"Daily")]);
  assert.equal(compararUso(dia,{tipo:"dia"}).medidas.length,1);
  assert.equal(compararUso(dia,{tipo:"outra"}).medidas.length,0);
});

test("um limite vigente até o segundo exato e um crédito sem saldo percentual", () => {
  const m = mundoCom([{...janela("a","semana",.912,null,"Weekly"),voltaEm:agora+15000}]);
  assert.equal(compararUso({ ...m, agora: agora + 14999 }).medidas.length,1);
  assert.equal(compararUso({ ...m, agora: agora + 15000 }).medidas.length,0);
  const v = compor({provedores:[{id:"p",nome:"Test"}],cotas:[{conta:"p",creditos:3,janelas:[]}]},{livro:criarLivro(),agora});
  assert.equal(compararUso(v).medidas.length,0);
  assert.equal(v.provedores[0].cota,null);
  assert.match(provedorEmTexto(v.provedores[0], agora).texto, /3 reset credits/);
});

test("apelido da instância não troca a origem da leitura", async () => {
  const mapear = await import("../adaptadores/t3/mapear.js");
  const provedores = mapear.provedores({ providers: [{driverKind:"cursor", providerInstanceId:"p", displayName:"Example", models:[]}] });
  const m = compor({provedores,cotas:[{conta:"p",janelas:[janela("w","mes",.332,15)]}]},{livro:criarLivro(),agora});
  assert.equal(m.provedores[0].nome,"Example");
  assert.equal(m.provedores[0].origem,"Cursor");
  assert.match(provedorEmTexto(m.provedores[0],agora).texto,/Cursor · T3 name · Example · 66.8%/);
});

test("o período diário do conector funciona sem um rótulo e o mensal do rótulo funciona sem um tipo", () => {
  const dados = [{ id: "a", windows: [{ kind: "daily", usedPercent: 4.223 }, { kind: "other", label: "Gold · Monthly", usedPercent: 78 }] }];
  const { cotas } = normalizar({ version: 1, accounts: dados });
  const m = compor({ provedores: dados, cotas }, { livro: criarLivro(), agora });
  assert.equal(compararUso(m, { tipo: "dia" }).medidas[0].atual.usado, 4.223 / 100);
  assert.equal(compararUso(m, { tipo: "mes" }).medidas[0].atual.usado, 0.78);
  assert.equal(compararUso(m, { tipo: "outra" }).medidas.length, 0);
});

test("período no visor e na descrição, inclusive quando a fonte só rotula pelo produto", () => {
  const m = mundoCom([
    janela("geral", "mes", .073, 60, "Overall"),
    janela("grupo", "mes", .335, 90, "Studio Models"),
  ]);
  const p = m.provedores.find((p) => p.id === "claude");
  assert.match(provedorEmTexto(p, agora).texto, /66.5% usage left \(Studio Models · Monthly\).*92.7% usage left \(Overall · Monthly\)/);
  const rack = dadosDoAndar(m, andarEmFoco(m)).provedores.find((p) => p.id === "claude");
  assert.deepEqual(rack.saldos.map((g) => [g.nome, g.periodo, g.janela]), [
    ["Studio Models", "Monthly", "Studio Models · Monthly"],
    ["Overall", "Monthly", "Overall · Monthly"],
  ]);
  assert.ok(rack.janela.endsWith("Monthly"));
  const s = mundoCom([janela("s", "sessao", .3, 14, "Set · 5-hour")]);
  const v = dadosDoAndar(s, andarEmFoco(s)).provedores.find((p) => p.id === "claude");
  assert.equal(v.saldos[0].janela, "Set · 5-hour");
  assert.equal(v.saldos[0].periodo, "5-hour");
  const limite = limitesDaCota({ janelas: [janela("s", "sessao", 1, 2, "5-hour"), janela("w", "semana", .2, 40, "Weekly")] }, agora);
  assert.equal(limite.esgotou, true, "5-hour é um período, não um grupo de modelos");
});

test("um crédito de outra conta não passa para o galão junto da bateria em uso", () => {
  const medir = (contas) => {
    const { pedacos } = gerar({ forma: "pequena", agora });
    pedacos.cotas = contas.map((c) => ({ ...c, provedor: "claude" }));
    const m = compor(pedacos, { livro: criarLivro(), agora });
    return {
      rack: dadosDoAndar(m, andarEmFoco(m)).provedores.find((p) => p.id === "claude"),
      texto: provedorEmTexto(m.provedores.find((p) => p.id === "claude"), agora).texto,
    };
  };
  const a = { conta: "work", janelas: [janela("w", "semana", .76)] };
  const b = { conta: "other", creditos: 3, janelas: [] };
  assert.equal(medir([b]).rack.creditos, 3);
  assert.equal(medir([{ ...a, creditos: 1 }]).rack.creditos, 1);
  const r = medir([a, b]);
  assert.equal(r.rack.creditos, null);
  assert.match(r.texto, /other · 3 reset credits/);
  const duas = medir([{ ...a, creditos: 1 }, { ...b, janelas: [janela("s", "sessao", .06)] }]);
  assert.equal(duas.rack.creditos, null);
  assert.match(duas.texto, /1 reset credit.*3 reset credits/);
});

test("o sétimo limite conta no ranking e no rack, seja do cache ou da fonte externa", () => {
  const windows = Array.from({ length: 8 }, (_, i) => ({
    id: "w" + i, kind: i % 2 ? "session" : "weekly",
    label: "Pool " + Math.floor(i / 2) + (i % 2 ? " · 5-hour" : " · Weekly"),
    usedPercent: i === 6 ? 100 : 10 + i,
  }));
  const peloCache = extrairDoCache({ instanceId: "claude", usageLimits: { windows } });
  const externa = normalizar({ version: 1, accounts: [{ id: "one", providerInstanceId: "claude", windows }] }).cotas[0];
  assert.deepEqual(externa.janelas, peloCache.janelas);
  for (const fonte of [peloCache, externa]) {
    const m = mundoCom(fonte.janelas);
    const limite = compararUso(m).medidas[0];
    assert.equal(limite.janelas.length, 8);
    assert.equal(limite.atual.id, "w6");
    assert.ok(limite.parcial && !limite.esgotou);
    assert.equal(compararUso(m, { tipo: "sessao" }).medidas[0].atual.id, "w7");
    const rack = dadosDoAndar(m, andarEmFoco(m)).provedores.find((p) => p.id === "claude");
    assert.equal(rack.cota, 0);
    assert.deepEqual(rack.saldos.map((g) => [g.nome, percentual(g.livre)]),
      [["Pool 3", "0"], ["Pool 2", "85"], ["Pool 1", "87"], ["Pool 0", "89"]]);
  }
});

test("abrir outra vista durante o intervalo confere saldo, créditos e renovação sem reler os ambientes", async (t) => {
  const pasta = mkdtempSync(join(tmpdir(), "campus-reabrir-"));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  let tempo = agora, consultas = 0;
  const arquivo = join(pasta, "local.json");
  const gravar = (usedPercent, resetsAt, availableCount) => writeFileSync(arquivo, JSON.stringify({
    instanceId: "local", status: "ready",
    usageLimits: { windows: [{ kind: "weekly", usedPercent, resetsAt }], resetCredits: { availableCount } },
  }));
  gravar(35, agora + minuto, 2);
  const provedor = { id: "provedores", sondar: async () => ({ ok: true }), ler: async () => {
    consultas++;
    return { provedores: [{ id: "local", modelos: [{ id: "m" }] }, { id: "outra", ambiente: "ali" }] };
  } };
  const cota = criarAdaptadorCotaCache({ pasta, relogio: () => tempo });
  const vivo = criarMundoVivo({ adaptadores: [provedor, cota], fonte: {}, livro: criarLivro(), relogio: () => tempo });
  const antes = await vivo.atual();
  const avisos = [];
  const sair = vivo.ouvir((e) => avisos.push(e));
  t.after(sair);
  tempo += 1000;
  gravar(35, agora + minuto + 1000, 2);
  const mudouPrazo = await vivo.atual();
  assert.equal(mudouPrazo.provedores[0].cota.voltaEm, agora + minuto + 1000);
  assert.equal(antes.provedores[0].cota.voltaEm, agora + minuto);
  assert.equal(avisos.length, 1);
  assert.ok(avisos[0].mudancas.some((d) => d.tipo === "provedor" && d.campos.includes("cota")));
  tempo += 500;
  gravar(70, agora + minuto + 1000, 1);
  const juntas = await Promise.all([vivo.atual(), vivo.atual(), vivo.atual()]);
  for (const m of juntas) {
    assert.equal(m.provedores[0].cota.usado, .7);
    assert.equal(m.provedores[0].cota.creditos, 1);
    assert.equal(m.provedores[0].estado, "pronto");
    assert.deepEqual(m.provedores[0].modelos, antes.provedores[0].modelos);
    assert.deepEqual(m.provedores[1], antes.provedores[1]);
  }
  assert.equal(avisos.length, 2);
  await vivo.atual();
  assert.equal(avisos.length, 2);
  assert.equal(consultas, 1);
  writeFileSync(arquivo, "{");
  const falhou = await vivo.atual();
  assert.equal(falhou.fontes.find((f) => f.id === "cota").estado, "em-obras");
  assert.equal(falhou.provedores[0].cota.anteriorEm, tempo);
  assert.equal(compararUso(falhou).medidas.length, 0);
  gravar(41, agora + minuto, 0);
  assert.equal((await vivo.atual()).provedores[0].cota.usado, .41);
  writeFileSync(arquivo, JSON.stringify({ instanceId: "local", auth: { status: "signed_out" } }));
  const saiu = await vivo.atual();
  assert.equal(saiu.provedores[0].cota, null);
  assert.equal(saiu.provedores[0].estado, "deslogado");
  assert.equal(consultas, 1);
  tempo = agora + 10_000;
  await vivo.atual();
  assert.equal(consultas, 2, "conferir o cache não adia a próxima leitura dos ambientes");
});

test("se o limite mudar enquanto uma máquina vinculada responde, a primeira visita já recebe o novo saldo", async (t) => {
  const pasta = mkdtempSync(join(tmpdir(), "campus-vinculo-"));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const gravar = (usedPercent) => writeFileSync(join(pasta, "local.json"), JSON.stringify({
    instanceId: "local", usageLimits: { windows: [{ kind: "daily", usedPercent }] },
  }));
  gravar(33);
  const provedor = { id: "provedores", sondar: async () => ({ ok: true }), ler: async () => ({ provedores: [{ id: "local" }] }) };
  const cota = criarAdaptadorCotaCache({ pasta });
  const lento = { id: "vinculados", depois: ["provedores"], sondar: async () => ({ ok: true }), ler: async () => {
    await cota.emCurso;
    gravar(46);
    return {};
  } };
  const vivo = criarMundoVivo({ adaptadores: [provedor, cota, lento], fonte: {}, livro: criarLivro() });
  const mundo = await vivo.atual();
  assert.equal(mundo.provedores[0].cota.usado, .46);
  assert.deepEqual(mundo.fontes.map((f) => f.id), ["provedores", "cota", "vinculados"]);
});

test("uma leitura antiga de cota não pode desfazer um catálogo mais novo", async () => {
  let consultas = 0, iniciou, continuar;
  const sinal = new Promise((r) => { iniciou = r; });
  const espera = new Promise((r) => { continuar = r; });
  const provedor = { id: "provedores", sondar: async () => ({ ok: true }), ler: async () => ({
    provedores: [{ id: "a", nome: consultas ? "Novo" : "Antes" }],
  }) };
  const cota = { id: "cota", sobDemanda: true, porInstancia: true, ler: async () => {
    const usado = ++consultas / 10;
    if (consultas === 2) {
      iniciou();
      await espera;
    }
    return { cotas: [{ provedor: "a", janelas: [janela("w", "semana", usado, 12)] }] };
  } };
  const vivo = criarMundoVivo({ adaptadores: [provedor, cota], fonte: {}, livro: criarLivro(), relogio: () => agora });
  assert.equal((await vivo.atual()).provedores[0].nome, "Antes");
  const antiga = vivo.conferirCota();
  await sinal;
  const nova = await vivo.atualizar();
  continuar();
  assert.equal(await antiga, nova);
  assert.equal(vivo.mundo.provedores[0].nome, "Novo");
  assert.equal(vivo.mundo.provedores[0].cota.usado, .3);
});

test("a virada de uma janela não depende de o arquivo já ter sido atualizado", async (t) => {
  const pasta = mkdtempSync(join(tmpdir(), "campus-virada-"));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  let tempo = agora;
  const provedor = { id: "provedores", sondar: async () => ({ ok: true }), ler: async () => ({ provedores: [{ id: "a" }] }) };
  const cota = criarAdaptadorCotaCache({ pasta, relogio: () => tempo });
  writeFileSync(join(pasta, "a.json"), JSON.stringify({ instanceId: "a", usageLimits: { windows: [{ usedPercent: 78, resetsAt: agora + 2000 }] } }));
  const vivo = criarMundoVivo({ adaptadores: [provedor, cota], fonte: {}, livro: criarLivro(), relogio: () => tempo });
  assert.equal(compararUso(await vivo.atual()).medidas.length, 1);
  tempo += 2000;
  const novo = await vivo.atual();
  assert.equal(compararUso(novo).medidas.length, 0);
  assert.equal(vivo.leituras, 1);
});

test("o vencimento avisa a aba aberta mesmo durante uma leitura remota lenta e para com a última aba", async (t) => {
  let tempo = agora, leituras = 0, leiturasDoCache = 0, soltar;
  const atraso = new Promise((r) => { soltar = r; });
  const provedor = { id: "provedores", sondar: async () => ({ ok: true }), ler: async () => {
    if (++leituras > 1) await atraso;
    return { provedores: [{ id: "a" }] };
  } };
  const cota = { id: "cota", sobDemanda: true, porInstancia: true, ler: async () => {
    leiturasDoCache++;
    const janelas = [100, 200].map((delta) => ({ id: String(delta), tipo: "dia", usado: .5, voltaEm: agora + delta }));
    return { cotas: [{ provedor: "a", janelas }] };
  } };
  const vivo = criarMundoVivo({ adaptadores: [provedor, cota], fonte: {}, livro: criarLivro(), relogio: () => tempo });
  await vivo.atual();
  let saiu;
  const virada = new Promise((ok, falha) => {
    const limite = setTimeout(() => falha(new Error("a cota não avisou a virada")), 2000);
    saiu = vivo.ouvir((evento) => {
      clearTimeout(limite);
      ok(evento);
    });
  });
  t.after(() => { saiu(); soltar(); });
  const lenta = vivo.atualizar();
  tempo += 100;
  const { mundo, mudancas } = await virada;
  assert.equal(mundo.agora, tempo);
  assert.equal(mundo.provedores[0].cota.janelas.length, 2);
  assert.ok(mudancas.some((d) => d.tipo === "provedor" && d.campos.includes("prazo")));
  saiu();
  const antes = leiturasDoCache;
  tempo += 100;
  await new Promise((ok) => setTimeout(ok, 180));
  assert.equal(leiturasDoCache, antes, "sem aba, nenhum temporizador de uso ativo");
  soltar();
  await lenta;
  assert.equal(compararUso(vivo.mundo).medidas.length, 0);
});

test("uma conta só de créditos pode ganhar uma janela mesmo que o relógio local atrase", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let tempo = agora, chamadas = 0;
  const provedor = { id: "provedores", sondar: async () => ({ ok: true }), ler: async () => ({ provedores: [{ id: "a" }] }) };
  const cota = { id: "cota", sobDemanda: true, porInstancia: true, ler: async () => {
    const conta = { provedor: "a", creditos: 4 };
    if (++chamadas > 1) conta.janelas = [{ id: "w", tipo: "semana", usado: .5, voltaEm: agora + 100 }];
    return { cotas: [conta] };
  } };
  const vivo = criarMundoVivo({ adaptadores: [provedor, cota], fonte: {}, livro: criarLivro(), relogio: () => tempo });
  assert.equal((await vivo.atual()).provedores[0].reservas[0].creditos, 4);
  const avisos = [];
  t.after(vivo.ouvir(({ mundo }) => avisos.push(compararUso(mundo).medidas.length)));
  await vivo.conferirCota();
  assert.ok(!vivo.mundo.provedores[0].reservas, "o crédito agora pertence à janela");
  tempo += 99;
  t.mock.timers.tick(100);
  await new Promise(setImmediate);
  assert.deepEqual(avisos, [1], "o temporizador não pode antecipar o fim da janela");
  tempo += 1;
  t.mock.timers.tick(1);
  await new Promise(setImmediate);
  assert.deepEqual(avisos, [1, 0], "o vencimento não ficou esquecido até a próxima rodada");
  assert.equal(chamadas, 3);
});
