import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { serveFixture } from "../provas/visual/fixture.mjs";

test("the local style preview only serves the selected demo and its dependencies", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "campus-preview-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const include = ["provas/visual/index.html", "pacotes/dawn/estilo.js", "pacotes/base/dados-falsos.json",
    "node_modules/three/build/three.module.js", "node_modules/three/examples/jsm/loaders/SVGLoader.js", "nucleo/textos.js"];
  const exclude = ["notes.txt", "package.json", ".git/config", "pacotes/dusk/estilo.js", "pacotes/dawn/notes.json"];
  for (const name of [...include, ...exclude]) {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, name);
  }
  symlinkSync(join(root, "notes.txt"), join(root, "pacotes/dawn/link.js"));
  const server = createServer(serveFixture(root, "dawn"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/`;
  for (const file of include) {
    const result = await fetch(url + file + "?demo=1");
    assert.equal(result.status, 200, file);
    assert.equal(await result.text(), file);
  }
  for (const file of [...exclude, "pacotes/dawn/link.js", "pacotes/dawn/missing.js", "%"]) {
    assert.equal((await fetch(url + file)).status, 404, file);
  }
  assert.equal((await fetch(url + include[0], { method: "POST" })).status, 404);
});
