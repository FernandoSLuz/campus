import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { partida } from "../adaptadores/contrato.js";
import { criarAdaptadorCota } from "../adaptadores/cota/cota.js";
import { gerar } from "../adaptadores/demo/gerador.js";
import { criarLivro } from "../nucleo/registro.js";
import { AJUDA, argumentos } from "../servidor/campus.mjs";
import { criarServidor } from "../servidor/http.js";
import { pastaDoPacote, PASTA_DOS_PACOTES } from "../servidor/pacote.js";

test("the help and invalid option messages use English, even with a legacy input", () => {
  assert.doesNotMatch(AJUDA, /--(sem-demo|porta|tela|aceitar-host|cota|pacote)\b/);
  assert.match(AJUDA, /studio.*orbital.*starter/);
  for (const key of ["--screen", "--tela"]) {
    assert.throws(() => argumentos([key, "unknown"], {}), { message: "--screen expects summary or content" });
  }
  assert.deepEqual(argumentos(["--sem-demo", "--porta", "8890", "--tela", "conteudo"], {}),
    argumentos(["--no-demo", "--port", "8890", "--screen", "content"], {}));
});

test("startup, usage and adapter failures have English explanations", async () => {
  assert.throws(() => criarLivro({ versao: 5 }), /registry version 5/);
  assert.throws(() => criarAdaptadorCota(""), /usage source.*file.*URL/);
  assert.throws(() => gerar({ forma: "unknown" }), /unknown demo shape/);
  await assert.rejects(partida([{}], {}), /adapter.*requires/);
});

test("built-in style names work on the command line without overriding existing folders", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "campus-style-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  for (const [alias, id] of [["studio", "escritorio-facetado"], ["orbital", "estacao-orbital"], ["starter", "esqueleto"]]) {
    assert.equal(pastaDoPacote(alias, folder), join(PASTA_DOS_PACOTES, id));
    assert.equal(pastaDoPacote(id, folder), pastaDoPacote(alias, folder));
    mkdirSync(join(folder, alias));
    assert.equal(pastaDoPacote(alias, folder), join(folder, alias));
  }
});

test("English and existing style links resolve to the same built-in content", async (t) => {
  const app = criarServidor({ vivo: {}, porta: 0 });
  const port = await app.abrir();
  t.after(() => app.fechar());
  const url = `http://127.0.0.1:${port}/`;
  const page = await fetch(url);
  assert.match(await page.text(), /<html lang="en">/);
  const pack = async (key) => (await fetch(url + "pacote.json?pack=" + encodeURIComponent(key))).json();
  const orbital = await pack("orbital");
  assert.equal(orbital.manifesto.name, "estacao-orbital");
  assert.deepEqual(orbital, await pack("estacao-orbital"));
  const studio = await pack("studio");
  assert.equal(studio.manifesto.name, "escritorio-facetado");
  assert.deepEqual(studio, await pack("escritorio-facetado"));
  for (const key of ["constructor", "toString", "__proto__", "../orbital", "unknown"]) assert.deepEqual(await pack(key), studio);
});
