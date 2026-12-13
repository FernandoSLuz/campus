import assert from "node:assert/strict";
import test from "node:test";

import { ler, partida } from "../adaptadores/contrato.js";
import { ADAPTADORES_T3 } from "../adaptadores/t3/adaptadores.js";
import { criarCliente, ErroDeSessao } from "../adaptadores/t3/cliente.js";
import { fonteGravada } from "./apoio.js";

// O identificador de transporte pode desaparecer bem antes de vencer a
// credencial. A simulação permite atrasar respostas de um transporte antigo.
function simular(responder, { comId = true, notificar = () => 202 } = {}) {
  const inicios = [], avisos = [], chamadas = [], autorizacoes = new Set();
  const cliente = criarCliente({
    token: "teste-local", ambientesVinculados: true,
    fetch: async (_, { body, headers }) => {
      const { method, id, params } = JSON.parse(body);
      const sessao = headers["mcp-session-id"];
      autorizacoes.add(headers.authorization);
      if (method === "initialize") {
        inicios.push(sessao);
        const nome = "canal-" + inicios.length;
        return Response.json({ id, result: { serverInfo: { name: nome } } }, { headers: comId ? { "mcp-session-id": nome } : {} });
      }
      if (method === "notifications/initialized") {
        avisos.push(sessao);
        return new Response(null, { status: notificar(avisos.length) });
      }
      chamadas.push({ sessao, ...params });
      const r = await responder(sessao, params.name, params.arguments);
      if (typeof r === "number") return new Response(null, { status: r });
      return Response.json({ id, result: { structuredContent: r } });
    },
  });
  return { cliente, inicios, avisos, chamadas, autorizacoes };
}

test("404 do transporte na leitura dos distritos não apaga o campus nem o catálogo", async () => {
  const gravada = fonteGravada();
  let caiu = false;
  const s = simular((canal, nome, args) => caiu && canal === "canal-1" ? 404 : gravada.chamar(nome, args));
  const fontes = await partida(ADAPTADORES_T3, s.cliente);
  assert.ok(fontes.every((f) => f.estado === "ok"));
  caiu = true;
  const lido = await ler(ADAPTADORES_T3, s.cliente, fontes);
  assert.ok(lido.fontes.every((f) => f.estado === "ok"));
  assert.equal(lido.pedacos.ambientes.length, 6);
  assert.equal(lido.pedacos.provedores.length, 10);
  assert.equal(lido.pedacos.threads.length, 720);
  assert.deepEqual(s.inicios, [undefined, undefined]);
  assert.deepEqual(s.avisos, ["canal-1", "canal-2"]);
  assert.deepEqual([...s.autorizacoes], ["Bearer teste-local"]);
  assert.equal((await s.cliente.servidor()).name, "canal-2");
});

test("404 tardio compartilha o novo canal e preserva o escopo de cada máquina", async () => {
  let soltar;
  const atrasada = new Promise((ok) => { soltar = ok; });
  const s = simular((canal, nome, args) => {
    if (canal === "canal-1") return args.environmentId === "norte" ? atrasada : 404;
    return { id: args.environmentId };
  });
  await s.cliente.servidor();
  const ler = (environmentId) => s.cliente.chamar("t3_environment_read", { environmentId });
  const primeira = ler("norte");
  const segunda = await ler("sul");
  soltar(404);
  assert.deepEqual(segunda, { id: "sul" });
  assert.deepEqual(await primeira, { id: "norte" });
  assert.deepEqual(await ler("centro"), { id: "centro" });
  assert.equal(s.inicios.length, 2);
  assert.deepEqual(s.chamadas.map((c) => c.sessao), ["canal-1", "canal-1", "canal-2", "canal-2", "canal-2"]);
});

test("limita a uma repetição, descarta o segundo 404 e tenta de novo na próxima leitura", async () => {
  const s = simular((canal) => canal === "canal-3" ? { ok: true } : 404);
  await assert.rejects(s.cliente.chamar("t3_environment_read"), /HTTP 404/);
  assert.equal(s.chamadas.length, 2);
  assert.deepEqual(await s.cliente.chamar("t3_environment_read"), { ok: true });
  assert.equal(s.chamadas.length, 3);
  assert.equal(s.inicios.length, 3);
});

test("recusa de acesso, erro da rota e 404 sem sessão não repetem o pedido", async () => {
  for (const status of [401, 403, 404, 503]) {
    const s = simular(() => status, { comId: status !== 404 });
    await assert.rejects(s.cliente.chamar("t3_environment_read"), status === 401 || status === 403 ? ErroDeSessao : new RegExp("HTTP " + status));
    assert.equal(s.chamadas.length, 1);
    assert.equal(s.inicios.length, 1);
  }
});

test("se o início falhar, descarta o identificador incompleto antes da próxima leitura", async () => {
  const s = simular(() => ({ ok: true }), { notificar: (i) => i === 1 ? 503 : 202 });
  await assert.rejects(s.cliente.chamar("t3_environment_read"), /HTTP 503/);
  assert.equal(s.chamadas.length, 0);
  assert.deepEqual(await s.cliente.chamar("t3_environment_read"), { ok: true });
  assert.deepEqual(s.inicios, [undefined, undefined]);
  assert.deepEqual(s.avisos, ["canal-1", "canal-2"]);
});
