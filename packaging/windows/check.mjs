// Run on the corresponding Windows architecture, with Node installed for this test only.
import { once } from "node:events";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";

const [file, expected] = process.argv.slice(2);
assert.equal(process.platform, "win32");
const installer = resolve(file);
assert.equal(createHash("sha256").update(readFileSync(installer)).digest("hex"), expected);
const root = mkdtempSync(join(tmpdir(), "Campus install test "));
const folder = join(root, "Campus desktop");
const registry = () => spawnSync("reg.exe", ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\CampusDesktop"], { encoding: "utf8", windowsHide: true }).stdout;
const startMenu = () => existsSync(join(process.env.APPDATA, "Microsoft", "Windows", "Start Menu", "Programs", "Campus Desktop", "Campus.lnk"));
const previous = [registry(), startMenu()];
const run = (file, args, code = 0) => {
  console.log("Testing", file.split("\\").at(-1), "expected exit", code);
  const result = spawnSync(file, args, { argv0: `"${file}"`, windowsVerbatimArguments: true, windowsHide: true, timeout: 90000 });
  if (result.error) throw result.error;
  assert.equal(result.status, code, "Unexpected exit " + result.status + " for " + file);
};
const setup = (code) => run(installer, ["/S", "/ISOLATED", "/D=" + folder], code);
const ownFile = join(folder, "notes.txt");
try {
  mkdirSync(folder);
  writeFileSync(ownFile, "Keep this");
  setup(3);
  assert.equal(readFileSync(ownFile, "utf8"), "Keep this");
  assert.deepEqual(readdirSync(folder), ["notes.txt"]);
  rmSync(ownFile);
  setup(0);
  assert.equal(readFileSync(join(folder, ".campus-install"), "utf8"), "Campus isolated");
  const node = join(folder, "runtime", "node.exe");
  assert.equal(execFileSync(node, ["-p", "process.arch"], { encoding: "utf8" }).trim(), process.arch);
  run(join(folder, "Campus.exe"), ["--self-test"]);
  assert.match(execFileSync(node, [join(folder, "app", "desktop", "start.mjs"), "--self-test"], {
    encoding: "utf8", timeout: 30000, windowsHide: true
  }), /Campus desktop self-test passed/);
  setup(3);
  assert.deepEqual([registry(), startMenu()], previous);
  writeFileSync(ownFile, "Keep this");
  const running = spawn(node, ["-e", 'process.stdout.write("ready"); setTimeout(() => {}, 60000);'], {
    windowsHide: true, stdio: ["ignore", "pipe", "ignore"],
  });
  try {
    await once(running.stdout, "data", { signal: AbortSignal.timeout(15_000) });
    run(join(folder, "Uninstall.exe"), ["/S", "_?=" + folder], 6);
    assert.ok(existsSync(join(folder, "app", "desktop", "start.mjs")));
    assert.ok(existsSync(join(folder, ".campus-install")));
  } finally {
    const done = once(running, "close");
    running.kill();
    await done;
  }
  // _?= runs in place and lets us wait until removal finishes.
  run(join(folder, "Uninstall.exe"), ["/S", "_?=" + folder]);
  assert.equal(readFileSync(ownFile, "utf8"), "Keep this");
  assert.deepEqual(readdirSync(folder).filter(f => f !== "Uninstall.exe"), ["notes.txt"]);
  assert.deepEqual([registry(), startMenu()], previous);
  console.log("PASS Windows " + process.arch + " install, runtime, launcher, overwrite guard, uninstall, user files and isolated registration");
} catch (error) {
  console.error(error.message);
  throw error;
} finally {
  rmSync(root, { recursive: true, force: true, maxRetries: 12, retryDelay: 500 });
}
