// Run using each installed runtime. Only touch the disposable profile supplied by the test.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { pathToFileURL } from "node:url";

const [profile, phase] = process.argv.slice(2);
assert.ok(isAbsolute(profile) && ["seed", "check"].includes(phase));
const app = join(dirname(process.execPath), "..", "app");
const { abrirLivro, caminhoPadrao } = await import(pathToFileURL(join(app, "nucleo", "registro.js")));
const path = caminhoPadrao({ XDG_STATE_HOME: profile });
assert.equal(path, join(profile, "campus", "livro.json"));
assert.equal(existsSync(path), phase === "check");
const rooms = abrirLivro(path);

if (phase === "seed") {
  rooms.vaga("studio", "library");
  rooms.vaga("studio", "observatory");
  rooms.soltar("studio", "library");
  assert.equal(rooms.gravar(), true);
} else {
  const before = readFileSync(path);
  assert.deepEqual(rooms.ocupantes("studio"), ["observatory"]);
  assert.equal(rooms.vaga("studio", "observatory"), 1);
  assert.equal(rooms.gravar(), false);
  assert.equal(rooms.vaga("studio", "library"), 0);
  assert.deepEqual(readFileSync(path), before);
  console.log("PASS installed upgrade recovered active and archived room positions without rewriting user state");
}
