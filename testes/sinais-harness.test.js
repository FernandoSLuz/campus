import test from "node:test";
import assert from "node:assert/strict";
import { workspaceDirectory } from "../pagina/play-directory.js";
import { buildAtlas, chartEntries } from "../pagina/flight-data.js";
import { findStops } from "../pagina/travel.js";
import { bayIdentity } from "../pagina/play-world-art.js";
import { harnessOf, taskSignal } from "../pagina/world-signals.js";

const host = { aoAbrirTela() {}, aoVerUso() {}, visitLocation() {} };
const world = {
  modo: "projects",
  ambientes: [{ id: "native", nome: "Pi", local: true }, { id: "workspace", nome: "T3 Code", local: true }],
  projetos: [{ id: "p", nome: "Studio", ambiente: "native", salas: 1 }, { id: "q", nome: "Studio", ambiente: "workspace", salas: 1 }],
  provedores: [{ id: "gateway", nome: "OpenRouter", ambiente: "native" },
    { id: "preset", nome: "Night shift", origem: "Claude", ambiente: "workspace" }],
  salas: [
    { id: "a", nome: "Scene", ambiente: "native", projeto: "p", harness: "Pi",
      provedor: "gateway", modelo: "claude-sonnet", estado: "parado", observed: ["terminal"] },
    { id: "b", nome: "Layout", ambiente: "workspace", projeto: "q",
      provedor: "preset", modelo: "claude-sonnet", estado: "trabalhando", ferramenta: { tipo: "edicao" },
      estagiarios: [{ id: "c", harness: "Antigravity", estado: "trabalhando" }] },
  ],
};

test("desks keep the harness identity when a gateway supplies the model", () => {
  const directory = workspaceDirectory(world,host);
  const pi = directory.places.get("room/a"), claude = directory.places.get("room/b");
  assert.equal(bayIdentity(pi).name, "Pi");
  assert.equal(pi.design.key, "pi");
  assert.equal(pi.task.provider, "OpenRouter");
  assert.match(pi.signal, /^Pi · claude-sonnet/);
  assert.equal(directory.places.get("provider/gateway").design.key, "openrouter");
  assert.equal(bayIdentity(claude).name, "Claude Code");
  assert.match(claude.cue, /^Claude Code · Editing files/);
  assert.match(claude.context, /Night shift/);
  assert.equal(claude.design.key, "claude");
  assert.equal(directory.destinations.get("environment/workspace").caption, "Source");
});

test("both destination lists search by source, harness, instance, model and tool", () => {
  const { destinations } = workspaceDirectory(world,host);
  const chart = chartEntries(buildAtlas(world,host));
  for (const list of [destinations,chart]) {
    const ids = (query, filter) => findStops(list,query,filter).items.map(r=>r.id);
    assert.deepEqual(ids("Pi OpenRouter sonnet terminal","thread"), ["room/a"]);
    assert.deepEqual(ids("T3 Claude Code Night shift sonnet","thread"), ["room/b"]);
    assert.equal(ids("T3 Antigravity","project").length,1);
    assert.equal(ids("T3 Claude Code","environment").length,1);
    assert.deepEqual(ids("Pi Night shift","thread"), []);
  }
});

test("a provider alias or a model alone cannot identify a harness", () => {
  const room = { modelo: "claude-opus" };
  for (const mode of ["demo", "snapshot", "t3", "projects"]) {
    assert.equal(harnessOf(room,{ nome: "Pi" },mode),null);
  }
  const native = taskSignal(room,{ nome: "Anthropic" },false,"Pi","pi");
  assert.equal(native.harness,"Pi");
  assert.equal(native.connector,"Pi");
  assert.equal(taskSignal({ ...room, harness:"Codex" },{ origem:"Claude" }).harness,"Codex");
});
