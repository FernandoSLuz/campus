import test from "node:test";
import assert from "node:assert/strict";

import { criarServidor } from "../servidor/http.js";

const vivo = { atual: async () => ({ salas: [] }), ouvir: () => () => {} };

async function servidor() {
  const criado = criarServidor({ vivo, porta: 0, provas: true });
  const porta = await criado.abrir();
  return { criado, url: `http://127.0.0.1:${porta}` };
}

test("o servidor escolhe apenas pacotes embutidos pedidos e monta a entrada correspondente", async (t) => {
  const { criado, url } = await servidor();
  t.after(() => criado.fechar());
  const resposta = await fetch(`${url}/pacote.json?pack=estacao-orbital`);
  const estado = await resposta.json();
  assert.equal(estado.manifesto.name, "estacao-orbital");
  assert.equal(estado.base, "/pacotes/estacao-orbital/");
  assert.deepEqual(estado.alternativas.map((m) => m.name).sort(), ["escritorio-facetado", "estacao-orbital"]);
  const entrada = await fetch(`${url}${estado.base}${estado.manifesto.entry}`);
  assert.equal(entrada.status, 200);
  assert.match(await entrada.text(), /export/);
  const invasao = await fetch(`${url}/pacote.json?pack=../segredo`);
  assert.equal((await invasao.json()).manifesto.name, "escritorio-facetado");
});
