import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { mountCampus, validateSnapshot, SNAPSHOT_VERSION, SnapshotError } from "campus/embed";
import { validateSnapshot as validateServer } from "campus/api";
import { buildEmbed } from "../scripts/build-embed.mjs";
import { stageSite } from "../scripts/site-output.mjs";
import { principal } from "../servidor/campus.mjs";
import { licenseNotices } from "../servidor/credits.js";

const silent = () => {};
const read = (path) => readFileSync(path, "utf8");
function temp(t) {
  const root = mkdtempSync(join(tmpdir(), "campus-panel-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test("campus/embed can load before hydration and shares the v1 validator", () => {
  assert.equal(SNAPSHOT_VERSION, 1);
  assert.equal(validateSnapshot, validateServer);
  const input = { version: 1, sessions: [{ id: "a", title: "Map" }] };
  const detached = validateSnapshot(input);
  input.sessions[0].title = "Changed";
  assert.equal(detached.sessions[0].title, "Map");
  assert.throws(() => validateSnapshot({ ...input, commands: [] }), SnapshotError);
  assert.throws(() => mountCampus(null, input), /connected HTML element/);
  assert.equal(globalThis.document, undefined);
});

test("build-embed runs independently of host settings and builds a relocatable browser tree", async (t) => {
  const root = temp(t);
  const output = join(root, "nested", "workspace assets");
  const env = new Proxy({}, { get() { throw new Error("Unexpected access to runtime settings"); } });
  await principal(["build-embed", output], env, { quiet: true });
  const paths = new Set(readdirSync(output, { recursive: true }).map((path) => path.replaceAll("\\", "/")));
  const get = (path) => read(join(output, path));
  for (const name of ["embed.js", "api/frame.js", "api/snapshot-v1.schema.json", "pagina/frame.html",
    "pacotes/estacao-orbital/pack.json", "pacotes/escritorio-facetado/pack.json",
    "three/build/three.module.js", "campus-embed.sha256"]) assert.ok(paths.has(name), name);
  for (const name of ["index.html","host.js","workspace.json","pagina/index.html","desktop","servidor","interno",
    "api/viewer.js","nucleo/registro.js","adaptadores/t3","pacotes/esqueleto","campus-build.sha256"]) {
    assert.ok(!paths.has(name), name);
  }
  assert.equal(get("licenses.txt"), licenseNotices());
  const frame = get("pagina/frame.html");
  assert.match(frame, /<html [^>]*data-embedded/);
  assert.match(frame, /script-src 'self';/);
  assert.deepEqual(frame.match(/<script[^>]*>[\s\S]*?<\/script>/g), ['<script type="module" src="../api/frame.js"></script>']);
  assert.doesNotMatch(frame, /type="importmap"|src="\/|href="\//);
  // Also check modules in packs and views that a particular host may never select.
  for (const path of paths) {
    if (!path.endsWith(".js")) continue;
    const source = get(path);
    assert.doesNotMatch(source, /(?:from\s*|import\()["']node:/, path);
    for (const [, id] of source.matchAll(/^\s*(?:import\s+|export\s+(?=[{*]))(?:[^;"'`]*?\sfrom\s*)?["']([^"']+)["']/gm)) {
      assert.match(id, /^\.\.?\//, `${path} imports ${id}`);
      const file = resolve(output, dirname(path), id);
      assert.ok(file.startsWith(output), file);
      assert.ok(readFileSync(file).length > 0, file);
    }
  }
  assert.equal(get("api/snapshot-v1.schema.json"), read(new URL("../api/snapshot-v1.schema.json", import.meta.url)));
});

test("sample data is opt-in and production rebuilds never overwrite host files", (t) => {
  const root = temp(t), output = join(root, "campus");
  mkdirSync(output);
  buildEmbed([output, "--example"], silent);
  const marker = read(join(output, "campus-embed.sha256"));
  assert.match(read(join(output, "index.html")), /host\.js/);
  assert.match(read(join(output, "host.js")), /mountCampus/);
  validateSnapshot(JSON.parse(read(join(output, "workspace.json"))));
  assert.throws(() => stageSite(output), /Refusing to replace/);
  buildEmbed([output], silent);
  assert.notEqual(read(join(output, "campus-embed.sha256")), marker);
  for (const file of ["workspace.json", "host.js", "host.css", "index.html"]) {
    assert.ok(!readdirSync(output).includes(file), file);
  }
  const host = join(output, "user.txt");
  writeFileSync(host, "Do not overwrite");
  assert.throws(() => buildEmbed([output], silent), /Refusing to replace/);
  assert.equal(read(host), "Do not overwrite");
  rmSync(host);
  const entry = join(output, "embed.js");
  writeFileSync(entry, "local changes");
  assert.throws(() => buildEmbed([output, "--example"], silent), /Refusing to replace/);
  assert.equal(read(entry), "local changes");
  const site = stageSite(join(root, "demo"));
  writeFileSync(join(site.files, "index.html"), "other Campus builder");
  site.finish();
  assert.throws(() => buildEmbed([join(root, "demo")], silent), /Refusing to replace/);
});

test("a symlink cannot redirect a rebuild to another folder", (t) => {
  const root = temp(t);
  const target = join(root, "target");
  mkdirSync(target);
  const link = join(root, "link");
  symlinkSync(target, link, "junction");
  assert.throws(() => buildEmbed([link], silent), /Refusing to replace/);
  assert.deepEqual(readdirSync(target), []);
});

test("build-embed rejects unrelated operations and malformed options", async () => {
  const messages = [];
  buildEmbed(["--help"], (text) => messages.push(text));
  assert.match(messages[0], /campus build-embed/);
  for (const args of [[], ["--example"], ["out", "--prompts"], ["out", "--example", "--linked"]]) {
    assert.throws(() => buildEmbed(args, silent), /Usage: campus build-embed/);
  }
  await assert.rejects(principal(["build-embed", "out"], {}, { desktop: {} }), /Campus CLI/);
});
