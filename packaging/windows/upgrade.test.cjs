// Exercise the installer transaction without launching Windows binaries.
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { install, fingerprint } = require("./upgrade.cjs");

function sample(t) {
  const base = fs.mkdtempSync(join(tmpdir(), "Campus setup "));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const source = join(base, "incoming"), target = join(base, "Campus desktop");
  fs.mkdirSync(join(source, "runtime"), { recursive: true });
  fs.mkdirSync(join(source, "app"));
  for (const path of ["runtime/node.exe", "app/main.js", "Campus.exe", "Uninstall.exe"]) {
    fs.writeFileSync(join(source, path), path);
  }
  const run = (check = () => {}, mode = "isolated", path = "") => install(source, target, mode, path, check);
  return { base, source, target, run };
}

test("fresh install and repair retain unrelated files", (t) => {
  const { base, source, target, run } = sample(t);
  run();
  fs.writeFileSync(join(target, "Notes.txt"), "Personal");
  run(dir => assert.equal(fingerprint(dir), fingerprint(source)));
  assert.equal(fs.readFileSync(join(target, "Notes.txt"), "utf8"), "Personal");
  assert.deepEqual(fs.readdirSync(base).sort(), ["Campus desktop", "incoming"]);
});

test("a failed verification restores the original tree and leaves no scratch files", (t) => {
  const { target, run, base } = sample(t);
  const fail = () => { throw Error("forced startup failure"); };
  assert.throws(() => run(fail), /forced startup/);
  assert.equal(fs.existsSync(target), false);
  run();
  fs.writeFileSync(join(target, "notes.txt"), "Original");
  const before = fingerprint(target);
  assert.throws(() => run(dir => {
    fs.writeFileSync(join(dir, "app/main.js"), "Damaged");
    fail();
  }), /forced startup/);
  assert.equal(fingerprint(target), before);
  assert.equal(fs.readFileSync(join(target, "notes.txt"), "utf8"), "Original");
  assert.equal(fs.readFileSync(join(target, ".campus-install"), "utf8"), "Campus isolated");
  assert.deepEqual(fs.readdirSync(base).sort(), ["Campus desktop", "incoming"]);
});

test("never overlay another installation or changed files", (t) => {
  const { target, run } = sample(t);
  fs.mkdirSync(target);
  const own = join(target, "private");
  fs.writeFileSync(own, "Personal");
  assert.throws(() => run(), {exitCode: 3});
  assert.deepEqual(fs.readdirSync(target), ["private"]);
  fs.unlinkSync(own);
  run(undefined, "desktop");
  assert.throws(() => run(), {exitCode: 3});
  assert.throws(() => run(undefined, "desktop", target + " other"), {exitCode: 3});
  run(undefined, "desktop", target);
  for (const entry of ["app/other", "runtime/other", "Campus.exe"]) {
    const path = join(target, entry);
    fs.writeFileSync(path, "Mine");
    assert.throws(() => run(undefined, "desktop", target), {exitCode: 3});
    assert.equal(fs.readFileSync(path, "utf8"), "Mine");
    fs.unlinkSync(path);
  }
});

test("reject redirected installation roots and managed subfolders", (t) => {
  const { target, base, run } = sample(t);
  const other = join(base, "Other folder");
  fs.mkdirSync(other);
  fs.symlinkSync(other, target, "junction");
  assert.throws(() => run(), {exitCode: 3});
  fs.unlinkSync(target);
  run();
  fs.renameSync(join(target, "app"), join(other, "app"));
  fs.symlinkSync(join(other, "app"), join(target, "app"), "junction");
  assert.throws(() => run(), {exitCode: 3});
  assert.equal(fs.readFileSync(join(other, "app/main.js"), "utf8"), "app/main.js");
});

test("a persistent lock in an application folder reports a busy update after restoring the old install", t => {
  const { base, run, target } = sample(t);
  run();
  const before = fingerprint(target);
  fs.writeFileSync(join(target, "notes.txt"), "Personal");
  const rename = fs.renameSync;
  let attempts = 0;
  t.mock.method(Atomics, "wait", () => "timed-out");
  t.mock.method(fs, "renameSync", (from, to) => {
    if (from === join(target, "app")) {
      attempts++;
      throw Object.assign(Error("In use"), { code: "EBUSY" });
    }
    return rename(from, to);
  });
  assert.throws(() => run(), { exitCode: 6 });
  assert.ok(attempts > 1);
  assert.equal(fingerprint(target), before);
  assert.equal(fs.readFileSync(join(target, "notes.txt"), "utf8"), "Personal");
  assert.deepEqual(fs.readdirSync(base).sort(), ["Campus desktop", "incoming"]);
});

test("a temporary rename lock retries rollback before removing the uninstaller", (t) => {
  const { target, run } = sample(t);
  run();
  const original = fingerprint(target);
  const rename = fs.renameSync;
  let remaining = 2;
  try {
    assert.throws(() => run(() => {
      fs.renameSync = (from, to) => {
        if (from === join(target, "runtime") && remaining > 0) {
          remaining--;
          assert.ok(fs.existsSync(join(target, "Uninstall.exe")));
          throw Object.assign(Error("Busy"), {code:"EBUSY"});
        }
        rename(from, to);
      };
      throw Error("rollback requested");
    }), /rollback requested/);
  } finally { fs.renameSync = rename; }
  assert.equal(remaining, 0);
  assert.equal(fingerprint(target), original);
});

test("a cleanup error preserves a verified install and allows Windows registration on retry", (t) => {
  const { target, source, run } = sample(t);
  const remove = fs.rmSync;
  try {
    fs.rmSync = () => { throw Error("failed to clean scratch directory"); };
    assert.equal(run(undefined, "desktop"), false);
  } finally { fs.rmSync = remove; }
  assert.equal(fingerprint(target), fingerprint(source));
  assert.equal(run(undefined, "desktop"), true);
});

test("a failed recovery retains both program copies and never removes an unrelated file", t => {
  const { base, target, run } = sample(t);
  run();
  fs.writeFileSync(join(target, "notes.txt"), "Keep this");
  const original = fingerprint(target);
  const rename = fs.renameSync;
  try {
    assert.throws(() => run(() => {
      fs.renameSync = () => { throw Error("forced failure"); };
      throw Error("rollback requested");
    }), {exitCode:7});
  } finally { fs.renameSync = rename; }
  const kept = fs.readdirSync(base).filter(name => name.startsWith(".campus-update-"));
  assert.equal(kept.length, 1);
  assert.equal(fingerprint(join(base, kept[0], "previous")), original);
  assert.equal(fingerprint(target), original);
  assert.equal(fs.readFileSync(join(target, "notes.txt"), "utf8"), "Keep this");
});
