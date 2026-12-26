import test from "node:test";
import assert from "node:assert/strict";
import { projectSignal, providerSignal, taskSignal } from "../pagina/world-signals.js";
import { workspaceDirectory } from "../pagina/play-directory.js";

const provider = {
  id: "local/codex", ambiente: "local", nome: "Codex", aceitaSubagentes: true,
  modelos: [{ id: "m1", nome: "Example", niveis: ["high", "high", "future", "xhigh"] }],
};
const running = {
  id: "a", nome: "Build", projeto: "app", ambiente: "local", provedor: provider.id,
  modelo: "m1", esforco: "high", estado: "trabalhando", ferramenta: { tipo: "terminal", rotulo: "npm test" },
  subagentes: { ativos: 2, total: 4 },
};
const pending = { ...running, id: "b", estado: "precisa-de-voce", pedido: { tipo: "aprovacao" } };

test("catalog, observed tools and live crew remain separate, even for homonymous providers", () => {
  const report = providerSignal(provider, [
    running, pending, { ...running, ferramenta: { tipo: "leitura" } },
    ...[{ arquivada: true }, { provedor: "remote/codex" }, { estado: "concluido" }].map((patch) =>
      ({ ...running, ...patch, ferramenta: { tipo: "busca" } })),
  ]);
  assert.deepEqual(report.models, [{ name: "Example", levels: ["High", "Extra high"] }]);
  assert.deepEqual(report.tools, ["Terminal", "Reading code"]);
  assert.equal(report.agents, true);
  assert.equal(providerSignal({ id: provider.id }, [running]).agents, null);
  assert.equal(providerSignal({ ...provider, aceitaSubagentes: false }, []).agents, false);
  assert.deepEqual(providerSignal({ id: provider.id }, [running]).models, []);
});

test("desks expose pending work and active agents, without claiming a stale tool is running", () => {
  const signal = taskSignal(pending, provider);
  assert.equal(signal.model, "Example");
  assert.equal(signal.effort, "High");
  assert.equal(signal.agents, 2);
  assert.match(signal.title, /Approval.*Terminal/);
  assert.match(signal.detail, /npm test/);
  assert.match(signal.signal, /2 agents/);
  for (const old of [taskSignal(pending, provider, true), taskSignal({ ...running, estado: "concluido" }, provider)]) {
    assert.equal(old.task, null);
    assert.equal(old.agents, 0);
    assert.doesNotMatch(old.detail, /npm test|Terminal/);
  }
  for (const report of [providerSignal(provider, [running], true),
    providerSignal({ ...provider, estado: "deslogado" }, [running])]) {
    assert.equal(report.disabled, true);
    assert.deepEqual(report.tools, []);
    assert.doesNotMatch(report.detail, /In use/);
  }
  const other = taskSignal({ ...running, modelo: "custom", ferramenta: { tipo: "constructor" }, esforco: "unknown" });
  assert.equal(other.model, "custom");
  assert.equal(other.task, "Tool");
  assert.equal(other.effort, null);
});

test("the directory links a project to its own active desks and preserves the request action", () => {
  const opened = [];
  const directory = workspaceDirectory({
    ambientes: [{ id: "local", nome: "Home" }],
    projetos: [{ id: "app", nome: "Studio", ambiente: "local" }, { id: "lab", nome: "Lab", ambiente: "local" }],
    provedores: [provider],
    salas: [running, pending, { ...running, id: "c", estado: "erro" },
      { ...pending, id: "d", projeto: "lab" }, { ...running, id: "e", arquivada: true }],
  }, { aoAbrirTela() {}, aoVerUso() {}, visitLocation() {}, openRequest: id => opened.push(id) });
  const stats = directory.destinations.get("project/app").stats;
  assert.deepEqual([stats.active, stats.requests, stats.failed], [1, 1, 1]);
  assert.deepEqual(projectSignal([]), { active: 0, requests: 0, failed: 0, summary: "" });
  const desk = directory.places.get("room/b");
  assert.match(desk.context, /Example/);
  assert.equal(desk.design, directory.places.get("provider/local/codex").design);
  assert.deepEqual(opened, []);
  desk.activate();
  assert.deepEqual(opened, ["b"]);
});

test("a paused worker is not running, but a pending approval still reaches the user", () => {
  const paused = { ...running, processing: false };
  const question = { ...pending, processing: false };
  assert.equal(projectSignal([paused, question]).active, 0);
  assert.equal(projectSignal([paused, question]).requests, 1);
  assert.equal(taskSignal(paused, provider).task, null);
  assert.deepEqual(providerSignal(provider, [paused]).tools, []);
  assert.equal(taskSignal(question, provider).request, "Approval");
});
