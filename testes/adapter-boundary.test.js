import test from "node:test";
import assert from "node:assert/strict";
import { ler, partida } from "../adaptadores/contrato.js";
import { adaptadoresDemo } from "../adaptadores/demo/gerador.js";
import { criarLivro } from "../nucleo/registro.js";
import { criarMundoVivo } from "../servidor/mundo-vivo.js";

test("an invalid record isolates its adapter, leaves other rooms usable and recovers on the next read", async () => {
  const { fonte, adaptadores } = adaptadoresDemo({ forma: "real", agora: Date.UTC(2026, 0, 15, 15) });
  let data = {};
  const extra = { id: "extra", sondar: () => ({ ok: true }), ler: () => data };
  const world = criarMundoVivo({ fonte, adaptadores: [...adaptadores, extra], livro: criarLivro(), modo: "demo" });
  const rooms = (world) => world.salas.map((s) => s.id);
  const original = rooms(await world.atualizar());
  assert.ok(original.length > 0);
  data = { threads: [null] };
  const partial = await world.atualizar();
  assert.deepEqual(rooms(partial), original);
  assert.equal(partial.fontes.find((s) => s.id === "extra").estado, "em-obras");
  data = {};
  const next = await world.atualizar();
  assert.deepEqual(rooms(next), original);
  assert.equal(next.fontes.find((s) => s.id === "extra").estado, "ok");
});

test("bad adapter output cannot reach caches, downstream readers or diagnostics as raw data", async () => {
  const guardado = new Map();
  let data;
  const first = { id: "source", sondar: () => ({ ok: true }), ler: () => data, cadaMs: 5000 };
  const dependent = { id: "summary", depois: ["source"], sondar: first.sondar,
    ler: (_source, { pedacos }) => ({ sinais: pedacos.threads.map((item) => ({ thread: item.id })) }) };
  const readers = [first, dependent];
  const status = await partida(readers, {});
  const read = () => ler(readers, {}, status, { guardado, agora: 100 });
  for (const bad of [[], false, 5, { threads: [null] }, { threads: new Array(1) },
    { threads: [[]] }, { threads: ["private-example"] }, { threads: [undefined] }]) {
    data = bad;
    const { fontes, pedacos } = await read();
    assert.equal(fontes[0].estado, "em-obras");
    assert.equal(fontes[1].estado, "ok");
    assert.doesNotMatch(JSON.stringify(fontes), /private-example/);
    assert.deepEqual(pedacos.threads, []);
    assert.equal(guardado.size, 0);
  }
  data = { threads: [{ id: "valid" }] };
  assert.deepEqual((await read()).pedacos.sinais, [{ thread: "valid" }]);
  assert.equal(guardado.size, 1);
});
