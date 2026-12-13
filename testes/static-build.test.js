import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (...parts) => readFileSync(join(...parts), "utf8");
const build = (path) => spawnSync(process.execPath, [join(root, "scripts/montar-site.mjs"), path], { encoding: "utf8" });
function sandbox(t) {
  const folder = mkdtempSync(join(tmpdir(), "campus-site-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

test("the demo build preserves unrelated folders, edited assets and links", (t) => {
  const folder = sandbox(t);
  const other = join(folder, "notes");
  mkdirSync(other);
  writeFileSync(join(other, "draft.txt"), "keep");
  assert.notEqual(build(other).status, 0);
  assert.equal(read(other, "draft.txt"), "keep");
  const link = join(folder, "linked");
  symlinkSync(other, link, "dir");
  assert.notEqual(build(link).status, 0);
  assert.equal(read(link, "draft.txt"), "keep");

  const site = join(folder, "demo");
  assert.equal(build(site).status, 0);
  const original = read(site, "index.html");
  writeFileSync(join(site, "index.html"), "personal edits");
  assert.notEqual(build(site).status, 0);
  assert.equal(read(site, "index.html"), "personal edits");
  writeFileSync(join(site, "index.html"), original);
  writeFileSync(join(site, "unrelated.txt"), "keep");
  assert.notEqual(build(site).status, 0);
  assert.equal(read(site, "unrelated.txt"), "keep");
  rmSync(join(site, "unrelated.txt"));
  symlinkSync(join(other, "draft.txt"), join(site, "link.txt"));
  assert.notEqual(build(site).status, 0);
  assert.equal(read(other, "draft.txt"), "keep");
});

test("a clean static demo rebuild includes the author, third-party terms and a working credits link", (t) => {
  const target = join(sandbox(t), "demo");
  mkdirSync(target);
  for (let i = 0; i < 2; i++) {
    const result = build(target);
    assert.equal(result.status, 0, result.stderr);
    const licenses = read(target, "licenses.txt");
    for (const file of ["LICENSE", "THIRD_PARTY_NOTICES.md", "node_modules/three/LICENSE"]) {
      assert.ok(licenses.includes(read(root, file).trim()), file);
    }
    assert.match(read(target, "index.html"), /href="\.\/licenses\.txt"/);
    assert.equal(existsSync(join(target, "adaptadores", "t3")), false);
    assert.equal(existsSync(join(target, "servidor")), false);
  }
});
