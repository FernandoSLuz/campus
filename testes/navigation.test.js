import assert from "node:assert/strict";
import test from "node:test";
import { compor, diferenca, TETO_DO_ARQUIVO, validar } from "../nucleo/mundo.js";
import { criarLivro } from "../nucleo/registro.js";
import { lista } from "../nucleo/texto.js";
import { motionDensity } from "../pagina/perfil.js";
import { criarServidor } from "../servidor/http.js";
import { criarMundoVivo } from "../servidor/mundo-vivo.js";

const now = Date.UTC(2026, 1, 12);
const thread = (id, props) => ({
  id, nome: "Thread " + id, link: "https://example.test/chats/" + id, projeto: "project", situacao: "trabalhando",
  atualizadaEm: new Date(now - 1000).toISOString(), ...props,
});
const data = (threads, pedidos = []) => ({
  ambientes: [{ id: "station", local: true, nome: "Station" }],
  projetos: [{ id: "project", ambiente: "station", nome: "Project" }],
  threads, pedidos,
});

test("a nested request routes to the owner, including a change of owner or URL without a status change", () => {
  const livro = criarLivro();
  const input = data([
    thread("main"),
    thread("child", { pai: "main", parentesco: "subagente" }),
    thread("leaf", { pai: "child", parentesco: "subagente" }),
  ], [{ thread: "leaf", tipo: "pergunta", desde: now - 500 }]);
  const read = () => compor(input, { livro, agora: now });
  const first = read();
  assert.deepEqual(validar(first), []);
  const view = lista(first);
  assert.equal(view.fila[0].link, input.threads[2].link);
  assert.equal(view.ambientes[0].projetos[0].salas[0].link, input.threads[2].link);
  assert.equal(first.salas[0].link, input.threads[0].link);
  input.pedidos[0].thread = "child";
  const second = read();
  assert.equal(lista(second).fila[0].link, input.threads[1].link);
  assert.ok(diferenca(first, second).some((e) => e.campos?.includes("pedido")));
  input.threads[1].link = "https://example.test/updated";
  const third = read();
  assert.ok(diferenca(second, third).some((e) => e.campos?.includes("pedido")));
  input.threads[1].link = null;
  const noLink = lista(read());
  assert.equal(noLink.fila[0].link, null, "a child without a URL must not inherit the owner’s URL");
  assert.equal(noLink.ambientes[0].projetos[0].salas[0].link, null);
  assert.ok(diferenca(third, read()).some((e) => e.campos?.includes("pedido")));
  input.pedidos[0].thread = "main";
  assert.equal(lista(read()).fila[0].link, input.threads[0].link);
});

async function server(t, pieces) {
  let reads = 0;
  const adapter = { id: "projetos", sondar: async () => ({ ok: true }), ler: async () => {
    reads++;
    return pieces;
  } };
  const vivo = criarMundoVivo({ adaptadores: [adapter], fonte: { agora: now }, livro: criarLivro() });
  const { abrir, fechar } = criarServidor({ vivo, porta: 0 });
  const base = "http://127.0.0.1:" + await abrir();
  t.after(fechar);
  return { get: (path, options) => fetch(base + path, options), live: vivo, reads: () => reads };
}

test("archive search includes older settled chats, excludes active rooms and never reads conversation contents", async (t) => {
  const count = TETO_DO_ARQUIVO + 9;
  const chats = Array.from({ length: count }, (_, index) => thread("ended-" + index, {
    encerrada: true, encerradaEm: new Date(now - (index + 40) * 86400000).toISOString(), message: "PRIVATE",
  }));
  const { get, live, reads } = await server(t, data([thread("active"), ...chats]));
  const initial = await get("/archive");
  assert.equal(initial.status, 200);
  assert.equal(initial.headers.get("cache-control"), "no-store");
  const archive = await initial.json();
  assert.equal(reads(), 1);
  assert.equal(archive.length, count);
  assert.deepEqual(Object.keys(archive[0]).sort(), ["encerradaEm", "id", "link", "nome", "projeto"]);
  assert.equal(archive.at(-1).id, "ended-" + (count - 1));
  assert.equal(archive.at(-1).link, chats.at(-1).link);
  assert.ok(!JSON.stringify(archive).includes("PRIVATE"));
  assert.equal(live.mundo.salas.filter((s) => s.arquivada).length, TETO_DO_ARQUIVO);
  assert.equal(live.mundo.totais.arquivo, count);
  assert.equal((await get("/archive", { method: "POST" })).status, 405);
  assert.equal((await (await get("/archive")).json()).length, count);
  assert.equal(reads(), 1);
  chats[0].encerrada = false;
  await live.atualizar();
  const next = await (await get("/archive")).json();
  assert.equal(next.length, count - 1);
  assert.ok(!next.some((r) => r.id === "ended-0"));
  assert.equal(reads(), 2);
});

test("a rename outside the visible archive page refreshes open searches without streaming older titles", async (t) => {
  const count = TETO_DO_ARQUIVO + 1;
  const chats = Array.from({ length: count }, (_, i) => thread("past-" + i, {
    encerrada: true, encerradaEm: now - (i + 40) * 86400000,
  }));
  const { get, live } = await server(t, data(chats));
  const initial = await (await get("/mundo")).json();
  const sent = [];
  const leave = live.ouvir((update) => sent.push(update));
  t.after(leave);
  await live.atualizar();
  assert.equal(sent.length, 0);
  chats.at(-1).nome = "Renamed old thread";
  await live.atualizar();
  assert.equal(sent.length, 1);
  assert.notEqual(sent[0].mundo.archiveVersion, initial.archiveVersion);
  assert.ok(!JSON.stringify(sent[0]).includes("Renamed old thread"));
  assert.equal((await (await get("/archive")).json()).at(-1).nome, "Renamed old thread");
  await live.atualizar();
  assert.equal(sent.length, 1);
});

test("large static modules support revalidation and gzip. Private data never inherits their cache policy", async (t) => {
  const { get } = await server(t, data([thread("active")]));
  const url = "/three/build/three.module.js";
  const original = await get(url, { headers: { "Accept-Encoding": "gzip;q=0" } });
  const etag = original.headers.get("etag");
  assert.ok(etag);
  assert.equal(original.headers.get("content-encoding"), null);
  const compressed = await get(url, { headers: { "Accept-Encoding": "br, gzip" } });
  assert.equal(compressed.headers.get("content-encoding"), "gzip");
  assert.equal(compressed.headers.get("vary"), "Accept-Encoding");
  assert.equal(await original.text(), await compressed.text());
  const headers = { "If-None-Match": etag };
  assert.equal((await get(url, { headers })).status, 304);
  assert.equal((await get("/archive.js", { headers })).status, 200);
  for (const path of ["/mundo", "/archive"]) {
    const res = await get(path, { headers: { "If-None-Match": "*" } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(res.headers.get("etag"), null);
    assert.equal(res.headers.get("content-encoding"), null);
  }
});

test("motion resolution never upscales and preserves already-small viewports", () => {
  const regular = motionDensity(1280, 720, 1, {});
  assert.equal(regular, 1);
  assert.equal(motionDensity(390, 530, 1, { software: true, light: true }), 1);
  assert.ok(motionDensity(1280, 720, 2, { slow: true }) < regular);
  assert.ok(motionDensity(1280, 720, 2, { software: true }) < regular);
  assert.ok(motionDensity(1280, 720, 2, { software: true, light: true }) < motionDensity(1280, 720, 2, { software: true }));
  assert.ok(motionDensity(1280, 720, 1, { software: true, slow: true }) < motionDensity(1280, 720, 1, { software: true }));
  assert.ok(motionDensity(3840, 2160, 2, { software: true }) >= .45);
});
