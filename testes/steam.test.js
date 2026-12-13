import test from "node:test";
import assert from "node:assert/strict";
import { thread } from "../adaptadores/t3/mapear.js";
import { gerar } from "../adaptadores/demo/gerador.js";
import { criarLivro } from "../nucleo/registro.js";
import { compor, diferenca, estadoDaSala } from "../nucleo/mundo.js";
import { compararUso, outputSummary } from "../nucleo/uso.js";
import { dadosDoAndar } from "../pagina/mundo-para-cena.js";
import { createSteam, steamLevel } from "../pagina/steam.js";
import { Box3, OrthographicCamera, Vector3 } from "three";

const start = Date.UTC(2026, 1, 11, 13);
const task = { threadId: "a", providerInstanceId: "engine", latestRunId: "work", status: "running", model: "Blue" };

test("a snoozed task without a usable end time still sleeps and a pending request stays visible", () => {
  for (const snoozedUntil of [null, undefined, "unknown", new Date(start + 1000).toISOString()]) {
    const paused = thread({ ...task, snoozed: true, snoozedUntil });
    assert.equal(estadoDaSala(paused, null, start), "dormindo");
    assert.equal(estadoDaSala(paused, { tipo: "pergunta" }, start), "precisa-de-voce");
  }
  const timed = thread({ ...task, snoozed: true, snoozedUntil: new Date(start).toISOString() });
  assert.equal(estadoDaSala(timed, null, start), "trabalhando");
  assert.equal(estadoDaSala(thread({ ...task, snoozed: false }), null, start), "trabalhando");
});

test("running means provider work, not a queue, a waiting parent or a paused thread", () => {
  for (const status of ["preparing", "queued", "starting", "waiting"]) {
    assert.equal(thread({ ...task, status }).processing, false);
  }
  assert.equal(thread({ ...task, blockedOnThreadWait: true }).processing, false);
  assert.notEqual(thread(task).processing, false);
  const { pedacos: p } = gerar({ forma: "pequena", agora: start });
  const first = p.threads.find((t) => !t.parentesco);
  const item = (id, extras) => ({ ...first, id, situacao: "trabalhando", encerrada: false, adiadaAte: null, ...extras });
  p.threads = [
    item("parent", { processing: false, outputRate: 900 }),
    item("kid", { pai: "parent", parentesco: "subagente", provedor: "codex", modelo: "test", outputRate: 12 }),
    item("other", { provedor: "codex", outputRate: 18 }),
    item("waiting", { outputRate: 120 }),
    item("finished", { situacao: "concluido", outputRate: 440 }),
  ];
  p.pedidos = [{ thread: "waiting", tipo: "pergunta", desde: start }];
  const world = () => compor(p, { livro: criarLivro(), agora: start });
  const m = world(), usage = compararUso(m);
  assert.equal(usage.totalEmCurso, 2);
  assert.deepEqual(outputSummary(usage.emAtividade[0].tarefas), { count: 2, total: 2, rate: 30 });
  assert.deepEqual(m.salas.filter((s) => s.outputRate != null).map((s) => s.id), ["other"]);
  assert.equal(dadosDoAndar(m, first.projeto).provedores.find((p) => p.id === "codex").output.rate, 30);
  p.threads[2].outputRate = 51;
  assert.ok(diferenca(m, world()).some((d) => d.id === "other" && d.campos.includes("outputRate")));
  const disconnected = { ...m, disconnected: true };
  assert.equal(compararUso(disconnected).totalEmCurso, null);
  assert.ok(dadosDoAndar(disconnected, first.projeto).provedores.every((p) => !p.output.total));
});

test("no rate, zero output, partial coverage and parallel output are distinct", () => {
  const summary = (...numbers) => outputSummary(numbers.map((outputRate) => ({ outputRate })));
  assert.deepEqual(summary(null, NaN, Infinity, "10", -1), { rate: null, count: 0, total: 5 });
  assert.deepEqual(summary(0, undefined), { rate: 0, count: 1, total: 2 });
  assert.deepEqual(summary(22.5, 11.2, undefined), { rate: 33.7, count: 2, total: 3 });
});

test("steam uses one bounded mesh, a visible roof and a stopped clock outside Live", () => {
  const smoke = createSteam();
  const bounds = new Box3(new Vector3(-.4, 0, -.4), new Vector3(.4, 1.7, .4));
  const cabinets = [{ provedor: "engine", tipo: "rack", modelo: "test", caixa: bounds }];
  const update = (rate, light = false, total = 1) => smoke.sync([{ id: "engine", output: { rate, total }, emCurso: ["test"] }], cabinets, light);
  const camera = new OrthographicCamera(-5, 5, 5, -5, .1, 30);
  camera.position.set(0, 0, 10);
  camera.updateMatrixWorld();
  const frame = (enabled = true, now = 500, version = 1, sparse = false) => {
    const dirty = [];
    const running = smoke.frame({ enabled, sparse, now, camera, version, width: 500, height: 500, px: 50, dirty });
    return [running, dirty.length];
  };
  assert.ok(steamLevel(5) < steamLevel(50) && steamLevel(50) < steamLevel(500) && steamLevel(500) < 1);
  assert.equal(steamLevel(Infinity), 0);
  assert.equal(update(null), true);
  assert.ok(smoke.vents[0].y > bounds.max.y);
  assert.deepEqual(frame(), [true, 1]);
  assert.deepEqual(frame(), [true, 0]);
  assert.equal(smoke.stats().puffs, 3);
  assert.deepEqual(frame(true, 630, 1, true), [true, 0]);
  assert.deepEqual(frame(true, 756, 1, true), [true, 1]);
  assert.deepEqual(frame(true, 875), [true, 1]);
  assert.equal(smoke.mesh.material.depthWrite, false);
  assert.equal(update(600), true);
  assert.equal(update(600), false);
  frame();
  assert.equal(smoke.stats().puffs, 7);
  assert.equal(smoke.mesh.geometry.drawRange.count, 7 * 6);
  update(600, true);
  frame();
  assert.equal(smoke.stats().puffs, 4);
  assert.deepEqual(frame(false), [false, 1]);
  assert.deepEqual(frame(false), [false, 0]);
  camera.position.x = 20;
  camera.updateMatrixWorld();
  assert.deepEqual(frame(true, 800, 2), [false, 0]);
  assert.equal(smoke.stats().visible, 0);
  update(50, false, 0);
  assert.deepEqual(frame(), [false, 0]);
  assert.equal(smoke.mesh.geometry.drawRange.count, 0);
  smoke.mesh.geometry.dispose();
  smoke.mesh.material.dispose();
});

test("a building shares current provider work across floors, never across machines", () => {
  const { pedacos } = gerar({ forma: "pequena", agora: start });
  const m = compor(pedacos, { livro: criarLivro(), agora: start });
  const home = m.projetos[0], away = { ...home, id: "upstairs", nome: "Upstairs" };
  m.projetos.push(away);
  m.ambientes.push({ id: "other", local: false, alcancavel: true, conversasLidas: true });
  const task = { ...m.salas[0], estado: "trabalhando", provedor: "codex", estagiarios: [],
    arquivada: false, pedido: null, processing: true, outputRate: 31, projeto: away.id };
  m.salas = [task, { ...task, id: "remote-only", ambiente: "other", projeto: "remote-floor", outputRate: 84 }];
  const local = () => dadosDoAndar(m, home.id).provedores.find((p) => p.id === "codex")?.output;
  assert.deepEqual(local(), { count: 1, total: 1, rate: 31 });
  assert.equal(outputSummary(compararUso(m).emAtividade[0].tarefas).rate, 115);
  m.ambientes[0].alcancavel = false;
  assert.ok(!local()?.total);
  assert.equal(outputSummary(compararUso(m).emAtividade[0].tarefas).rate, 84);
  m.ambientes[0].alcancavel = true;
  m.fontes = [{ id: "threads", estado: "unavailable" }];
  assert.ok(!local()?.total);
});

test("offline and incomplete sources never turn old tasks into a live reading or a confirmed zero", () => {
  const { pedacos } = gerar({ forma: "pequena", agora: start });
  const m = compor(pedacos, { livro: criarLivro(), agora: start });
  const floor = m.projetos[0].id, host = m.ambientes[0];
  const task = { ...m.salas[0], estado: "trabalhando", provedor: "codex",
    pedido: null, modelo: "blue", estagiarios: [], outputRate: 20, arquivada: false };
  m.salas = [task];
  host.alcancavel = false;
  assert.equal(compararUso(m).totalEmCurso, null);
  m.ambientes.push({ id: "second", local: false, alcancavel: false });
  assert.equal(compararUso(m).totalEmCurso, null);
  host.alcancavel = true;
  m.provedores = [];
  const rack = () => dadosDoAndar(m, floor).provedores.find((p) => p.id === "codex");
  assert.equal(rack().output.rate, 20);
  m.fontes = [{ id: "threads", estado: "em-obras" }];
  assert.equal(compararUso(m).semProvedor.length, 0);
  assert.equal(rack().output.total, 0);
  m.fontes = [];
  Object.assign(host, { local: false, conversasLidas: false, faltam: ["threads"] });
  assert.equal(compararUso(m).semProvedor.length, 0);
  assert.equal(rack().output.total, 0);
  Object.assign(host, { conversasLidas: true, faltam: ["provedores"] });
  assert.equal(compararUso(m).totalEmCurso, 1);
  assert.equal(rack().output.rate, 20);
});
