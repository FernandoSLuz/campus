// Run on the corresponding Windows architecture, with Node installed for this test only.
import { once } from "node:events";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";

const [file, expected, fixture, registered] = process.argv.slice(2);
const next = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version;
assert.equal(process.platform, "win32");
const installer = resolve(file);
assert.equal(createHash("sha256").update(readFileSync(installer)).digest("hex"), expected);
const root = mkdtempSync(join(tmpdir(), "Campus install test "));
const folder = join(root, "Campus desktop");
const registry = () => spawnSync("reg.exe", ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\CampusDesktop"], { encoding: "utf8", windowsHide: true }).stdout;
const shortcuts = join(process.env.APPDATA, "Microsoft", "Windows", "Start Menu", "Programs", "Campus Desktop");
const startMenu = () => existsSync(shortcuts) ? readdirSync(shortcuts).sort() : null;
const previous = [registry(), startMenu()];
const run = (file, args, code = 0) => {
  console.log("Testing", file.split("\\").at(-1), "expected exit", code);
  const result = spawnSync(file, args, { argv0: `"${file}"`, windowsVerbatimArguments: true, windowsHide: true, timeout: 90000 });
  if (result.error) throw result.error;
  assert.equal(result.status, code, "Unexpected exit " + result.status + " for " + file);
};
const setup = (code, executable = installer) => run(executable, ["/S", "/ISOLATED", "/D=" + folder], code);
const ownFile = join(folder, "notes.txt");
try {
  if (registered === "--test-registration") {
    assert.equal(process.env.GITHUB_ACTIONS, "true");
    assert.equal(process.env.RUNNER_ENVIRONMENT, "github-hosted");
    assert.ok(["x64", "arm64"].includes(process.arch));
    const other = process.arch === "arm64" ? "x64" : "arm64";
    const name = `Campus-${next}-Windows-${other}.exe`;
    const wrong = join(dirname(installer), name);
    const digest = createHash("sha256").update(readFileSync(wrong)).digest("hex");
    const sums = readFileSync(join(dirname(installer), "SHA256SUMS"), "utf8").split(/\r?\n/);
    assert.ok(sums.includes(digest + "  " + name));
    setup(2, wrong);
    assert.equal(existsSync(folder), false);
    assert.deepEqual([registry(), startMenu()], previous);
    console.log("PASS rejected the", other, "installer without installing or registering");
  }
  // Start from an absent location, including before an upgrade rehearsal.
  setup(0);
  assert.equal(JSON.parse(readFileSync(join(folder, "app", "package.json"), "utf8")).version, next);
  run(join(folder, "Campus.exe"), ["--self-test"]);
  run(join(folder, "Uninstall.exe"), ["/S", "_?=" + folder]);
  mkdirSync(folder, {recursive:true});
  assert.deepEqual(readdirSync(folder).filter(file => file !== "Uninstall.exe"), []);
  rmSync(join(folder, "Uninstall.exe"), { force: true });
  writeFileSync(ownFile, "Keep this");
  setup(3);
  assert.equal(readFileSync(ownFile, "utf8"), "Keep this");
  assert.deepEqual(readdirSync(folder), ["notes.txt"]);
  rmSync(ownFile);
  const version = () => JSON.parse(readFileSync(join(folder, "app", "package.json"), "utf8")).version;
  if (fixture) {
    const baseline = resolve(fixture);
    const hash = createHash("sha256").update(readFileSync(baseline)).digest("hex");
    const verified = readFileSync(new URL("../previous.sha256", import.meta.url), "utf8").split(/\r?\n/);
    assert.ok(verified.includes(hash + "  Campus-0.1.0-rc.2-Windows-" + process.arch + ".exe"));
    setup(0, baseline);
    assert.equal(version(), "0.1.0-rc.2");
    run(join(folder, "Campus.exe"), ["--self-test"]);
    writeFileSync(ownFile, "Keep this");
    const nested = join(folder, "app", "personal-note.txt");
    writeFileSync(nested, "Keep this too");
    setup(3);
    assert.equal(version(), "0.1.0-rc.2");
    assert.equal(readFileSync(nested, "utf8"), "Keep this too");
    rmSync(nested);
    setup(0);
    assert.equal(readFileSync(ownFile, "utf8"), "Keep this");
    assert.equal(version(), next);
    run(join(folder, "Campus.exe"), ["--self-test"]);
    console.log("PASS verified upgrade from RC2 to", next);
  }
  setup(0);
  assert.equal(version(), next);
  assert.equal(readFileSync(join(folder, ".campus-install"), "utf8"), "Campus isolated");
  const node = join(folder, "runtime", "node.exe");
  assert.equal(execFileSync(node, ["-p", "process.arch"], { encoding: "utf8" }).trim(), process.arch);
  run(join(folder, "Campus.exe"), ["--self-test"]);
  assert.match(execFileSync(node, [join(folder, "app", "desktop", "start.mjs"), "--self-test"], {
    encoding: "utf8", timeout: 30000, windowsHide: true
  }), /Campus desktop self-test passed/);
  setup(0);
  assert.deepEqual([registry(), startMenu()], previous);
  writeFileSync(ownFile, "Keep this");
  const running = spawn(node, ["-e", 'process.stdout.write("ready"); setTimeout(() => {}, 60000);'], {
    windowsHide: true, stdio: ["ignore", "pipe", "ignore"],
  });
  try {
    await once(running.stdout, "data", { signal: AbortSignal.timeout(15_000) });
    setup(6);
    assert.equal(version(), next);
    run(join(folder, "Uninstall.exe"), ["/S", "_?=" + folder], 6);
    assert.ok(existsSync(join(folder, "app", "desktop", "start.mjs")));
    assert.ok(existsSync(join(folder, ".campus-install")));
  } finally {
    const done = once(running, "close");
    running.kill();
    await done;
  }
  // A directory swap must not redirect manifest deletions into another project.
  const owned = join(folder, "app", "desktop");
  const saved = join(root, "saved");
  const foreign = join(root, "other project");
  mkdirSync(foreign);
  writeFileSync(join(foreign, "start.mjs"), "foreign");
  renameSync(owned, saved);
  symlinkSync(foreign, owned, "junction");
  run(join(folder, "Uninstall.exe"), ["/S", "_?=" + folder], 5);
  assert.equal(readFileSync(join(foreign, "start.mjs"), "utf8"), "foreign");
  assert.ok(existsSync(node));
  assert.ok(existsSync(join(folder, ".campus-install")));
  rmSync(owned, { force: true });
  renameSync(saved, owned);
  rmSync(foreign, { recursive: true });
  // _?= runs in place and lets us wait until removal finishes.
  run(join(folder, "Uninstall.exe"), ["/S", "_?=" + folder]);
  assert.equal(readFileSync(ownFile, "utf8"), "Keep this");
  assert.deepEqual(readdirSync(folder).filter(f => f !== "Uninstall.exe"), ["notes.txt"]);
  assert.deepEqual([registry(), startMenu()], previous);
  assert.deepEqual(readdirSync(root), ["Campus desktop"]);
  console.log("PASS Windows " + process.arch + " install, runtime, launcher, overwrite guard, uninstall, user files and isolated registration");
} catch (error) {
  console.error(error.message);
  throw error;
} finally {
  rmSync(root, { recursive: true, force: true, maxRetries: 12, retryDelay: 500 });
}

// The regular installation is separate from the developer's isolated check.
// Never register or remove anything on an existing user profile.
if (registered === "--test-registration") {
  assert.equal(process.env.GITHUB_ACTIONS, "true");
  assert.equal(process.env.RUNNER_ENVIRONMENT, "github-hosted");
  const program = join(process.env.LOCALAPPDATA, "Programs", "Campus Desktop");
  const key = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\CampusDesktop";
  const query = () => {
    const result = spawnSync("reg.exe", ["query", key, "/reg:32"], { encoding: "utf8" });
    assert.ok([0, 1].includes(result.status));
    return result.status === 0 ? result.stdout : null;
  };
  const clean = () => {
    assert.equal(query(), null);
    assert.equal(startMenu(), null);
    assert.equal(existsSync(program), false);
  };
  const registeredSetup = (exe, version) => {
    run(exe, ["/S"]);
    const values = query();
    assert.ok(values?.includes(program) && values.includes(version), "Missing installer registration");
    assert.deepEqual(startMenu(), ["Campus.lnk", "Uninstall Campus.lnk"]);
    const command = '"' + join(program, "Uninstall.exe") + '"';
    const entries = values.split(/\r?\n/).map(line => line.trim().split(/\s+REG_SZ\s+/));
    const entry = name => entries.find(([key]) => key === name)?.[1];
    assert.equal(entry("UninstallString"), command);
    assert.equal(entry("QuietUninstallString"), command + " /S");
    assert.equal(JSON.parse(readFileSync(join(program, "app/package.json"), "utf8")).version, version);
    run(join(program, "Campus.exe"), ["--self-test"]);
  };
  const remove = async () => {
    // The registered command copies NSIS to TEMP. Its first process can
    // exit before the second process has removed the installed files.
    run(join(program, "Uninstall.exe"), ["/S"]);
    const deadline = performance.now() + 60_000;
    while (existsSync(program) && performance.now() < deadline) await delay(200);
    clean();
  };
  clean();
  registeredSetup(installer, next);
  await remove();
  // The isolated run above verifies this exact fixture's digest first.
  registeredSetup(resolve(fixture), "0.1.0-rc.2");
  registeredSetup(installer, next);
  await remove();
  console.log("PASS registered install, upgrade, launcher, Start menu, HKCU and removal");
}
