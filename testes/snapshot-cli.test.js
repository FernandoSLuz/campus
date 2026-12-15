import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { frames, readSnapshotFile, snapshotArgs } from "../api/cli.js";
import { MAX_BYTES, parseBytes, SnapshotError } from "../api/validate.js";
import { principal } from "../servidor/campus.mjs";

const bin = fileURLToPath(new URL("../bin/campus.mjs", import.meta.url));
const env = { ...process.env, T3_CAMPUS_TOOLS: "invalid-tool", T3_CAMPUS_TOKEN_FILE: "/private/never-open",
  T3_CAMPUS_USAGE_CACHE: "1", T3_CAMPUS_LINKED: "1", T3_CAMPUS_USAGE: "unknown://not-for-logs" };
const workspace = (title, status = "idle") => ({ version: 1, sessions: [{ title, id: "one", status }] });
async function directory(t) {
  const dir = await mkdtemp(join(tmpdir(), "campus-snapshot-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
async function until(check) {
  for (let i = 0; i < 160; i++) {
    if (await check()) return;
    await delay(25);
  }
  assert.fail("The host did not receive the expected update");
}
const json = async (url, path = "/mundo") => (await fetch(new URL(path, url))).json();

test("snapshot help describes only the isolated viewer and includes a valid first document", () => {
  for (const flag of ["-h", "--help"]) {
    const result = spawnSync(process.execPath, [bin, "snapshot", flag], { env, encoding: "utf8", timeout: 5000 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /free port/);
    assert.match(result.stdout, /stdin.*open/);
    assert.match(result.stdout, /--check/);
    assert.doesNotMatch(result.stdout, /--prompts|--linked|--allow-host|T3_CAMPUS|starter/);
    const sample = result.stdout.split("\n").map(line => line.trim()).find(line => line.startsWith("{"));
    const check = spawnSync(process.execPath, [bin, "snapshot", "-", "--check"],
      { env, input: sample ?? "", encoding: "utf8", timeout: 5000 });
    assert.ifError(check.error);
    assert.equal(check.status, 0, check.stderr);
    assert.match(check.stdout, /1 session\)/);
  }
});

test("file and stdin validation ignore local tool configuration and fail without logging data", async (t) => {
  const dir = await directory(t);
  const file = join(dir, "test.json");
  const data = JSON.stringify(workspace("not-for-logs"), null, 2);
  await writeFile(file, data);
  const check = (path, input, flag = "snapshot") => spawnSync(process.execPath, [bin, flag, path, "--check"],
    { env, input, encoding: "utf8", timeout: 5000 });
  for (const result of [check(file), check("-", data), check(file, undefined, "--snapshot")]) {
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Valid Campus snapshot v1/);
    assert.doesNotMatch(result.stdout + result.stderr, /not-for-logs|http:|private/);
  }
  for (const result of [check("-", '{"content":"not-for-logs","version":2}'), check("-", "not-for-logs"),
    check(join(dir, "not-for-logs.json")), check(dir)]) {
    assert.equal(result.status, 1);
    assert.match(result.stderr, /\$/);
    assert.doesNotMatch(result.stdout + result.stderr, /not-for-logs|never-open/);
  }
  for (const flag of ["--prompts", "--tool", "--linked", "--allow-host", "--usage-cache", "--desktop", "--screen", "--demo"]) {
    assert.throws(() => snapshotArgs([file, flag, "value"]));
  }
  for (const args of [[], ["--check"], [file, "--check", "--pack", "studio"], [file, "--port", "-1"],
    ["-", "--pack", "custom"], ["-", "--mode", "unknown"], ["-", "--port", "65536"],
    [file, "--port", "1", "--port", "2"], [file, "--mode"]]) assert.throws(() => snapshotArgs(args));
});

test("regular file reads are bounded and do not follow a replaced symlink on POSIX", async (t) => {
  const dir = await directory(t);
  const file = join(dir, "current.json");
  await writeFile(file, Buffer.alloc(MAX_BYTES + 1));
  await assert.rejects(readSnapshotFile(file), /1 MiB/);
  await writeFile(file, Buffer.from([255]));
  await assert.rejects(readSnapshotFile(file), /UTF-8/);
  if (process.platform !== "win32") {
    const link = join(dir, "link");
    await writeFile(file, JSON.stringify(workspace("Test")));
    await symlink(file, link);
    await assert.rejects(readSnapshotFile(link), SnapshotError);
  }
});

test("the CLI serves atomic replacements and preserves the last view for malformed or missing files", async (t) => {
  const dir = await directory(t);
  const file = join(dir, "current.json");
  const replace = async (content) => {
    await writeFile(file + ".tmp", JSON.stringify(content));
    await rename(file + ".tmp", file);
  };
  await replace(workspace("First"));
  const host = await principal(["snapshot", file, "--port", "0"], env, { quiet: true });
  t.after(host.close);
  const url = "http://127.0.0.1:" + host.port;
  const first = await json(url);
  assert.equal(first.salas[0].nome, "First");
  await writeFile(file, '{"version":1,"sessions":[');
  assert.deepEqual(await json(url), first);
  await rm(file);
  assert.deepEqual(await json(url), first);
  await replace(workspace("Repaired", "running"));
  assert.equal((await json(url, "/tela/session:one")).sala.nome, "Repaired");
  await replace(workspace("Filed", "archived"));
  assert.equal((await json(url, "/archive"))[0]?.nome, "Filed");
  await replace({ version: 1, sessions: [] });
  assert.deepEqual(await json(url, "/archive"), []);
  assert.equal((await json(url)).salas.length, 0);
});

test("bounded pipe framing handles split UTF-8, CRLF, oversize rows and an unterminated last line", async () => {
  const value = JSON.stringify(workspace("絵 🌱"));
  const bytes = Buffer.from("\n" + value + "\r\n");
  const chunks = [...[...bytes].map((b) => Buffer.from([b])), Buffer.alloc(MAX_BYTES + 8),
    Buffer.from("partial\n" + value + "\n" + value)];
  const result = [];
  for await (const frame of frames(Readable.from(chunks))) {
    if (frame.length > MAX_BYTES) {
      assert.equal(frame.length, MAX_BYTES + 1);
      assert.throws(() => parseBytes(frame), SnapshotError);
      result.push(null);
    } else result.push(parseBytes(frame).sessions[0].title);
  }
  assert.deepEqual(result, ["絵 🌱", null, "絵 🌱", "絵 🌱"]);
});

test("a separate process sends live JSON lines, recovers after rejection and closes on EOF", async (t) => {
  const child = spawn(process.execPath, [bin, "snapshot", "-", "--mode", "platform", "--pack", "orbital"], { env });
  const exit = once(child, "exit");
  t.after(() => { if (child.exitCode === null) child.kill(); });
  let out = "", err = "";
  child.stdout.on("data", (chunk) => { out += chunk; });
  child.stderr.on("data", (chunk) => { err += chunk; });
  const send = (value) => child.stdin.write(JSON.stringify(value) + "\n");
  send(workspace("First"));
  await until(() => out.includes("\n"));
  const ready = JSON.parse(out);
  assert.equal(ready.event, "ready");
  assert.equal(ready.version, 1);
  assert.match(ready.url, /^http:\/\/127\.0\.0\.1:\d+\/\?tool=snapshot&mode=platform&pack=orbital$/);
  assert.equal((await json(ready.url)).salas[0].nome, "First");
  send({ version: 1, sessions: [null], extra: "not-for-logs" });
  await until(() => err.includes("Snapshot rejected"));
  assert.equal((await json(ready.url)).salas[0].nome, "First");
  send(workspace("Second", "running"));
  await until(async () => (await json(ready.url)).salas[0].nome === "Second");
  assert.doesNotMatch(out + err, /not-for-logs|never-open|First|Second/);
  child.stdin.end();
  assert.deepEqual(await exit, [0, null]);
  await assert.rejects(fetch(ready.url));
});

test("Windows and whitespace-only separators never interrupt a pipe, including maximum-size rows", async () => {
  const valid = JSON.stringify(workspace("Office"));
  const full = Buffer.from(valid.padEnd(MAX_BYTES, " "));
  const input = Readable.from([
    Buffer.from(" \t\r\n\r"), Buffer.from("\n" + valid + "\r\n\t\n"), full,
    Buffer.from("\r"), Buffer.from("\n" + valid + "\n\r\t "),
  ]);
  const titles = [];
  for await (const frame of frames(input)) titles.push(parseBytes(frame).sessions[0].title);
  assert.deepEqual(titles, ["Office", "Office", "Office"]);
  const invalid = Readable.from([full, Buffer.from("\rX\n" + valid)]);
  const sizes = [];
  for await (const frame of frames(invalid)) sizes.push(frame.length);
  assert.deepEqual(sizes, [MAX_BYTES + 1, valid.length]);
});
