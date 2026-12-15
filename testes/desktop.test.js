import assert from "node:assert/strict";
import test from "node:test";
import { chmodSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { projectHost, desktopEnvironment } from "../desktop/host.mjs";
import { startDesktop } from "../desktop/start.mjs";
import { findProgram } from "../adaptadores/tools/delivery.js";
import { fixtures, SESSION } from "../provas/app/tool-fixtures.mjs";

test("desktop launch strips ambient prompt settings and relative PATH entries", () => {
  const env = desktopEnvironment({ CAMPUS_PROMPTS: "all", CAMPUS_PROMPT_ROOT: "broad", PATH: "." });
  assert.equal(env.CAMPUS_PROMPTS, undefined);
  assert.equal(env.CAMPUS_PROMPT_ROOT, undefined);
  assert.ok(!env.PATH.startsWith("."));
});

test("Windows shims resolve only a matching installed entry inside its npm package", (t) => {
  const f = fixtures();
  t.after(f.close);
  const dir = "node_modules/@openai/codex/";
  const path = f.write(dir + "bin/codex.js", "// cli fixture");
  f.write("codex.cmd", "exit 12");
  const env = { PATH: f.home };
  f.write(dir + "package.json", JSON.stringify({ name: "@openai/codex", bin: { codex: "bin/codex.js" } }));
  assert.deepEqual(findProgram("codex", env, "win32"), [process.execPath, path]);
  f.write("other.js", "");
  for (const bin of ["../../../other.js", "../../../codex.cmd"]) {
    f.write(dir + "package.json", JSON.stringify({ name: "@openai/codex", bin }));
    assert.equal(findProgram("codex", env, "win32"), null);
  }
});

test("Windows recognizes the published Harness, Paseo and OpenCode launchers without executing batch scripts", (t) => {
  const f = fixtures();
  t.after(f.close);
  const env = { PATH: f.home };
  for (const [id, name, file, content] of [
    ["dsh", "@deepseek-ai/dsh", "lib/bin.js", "// entry"],
    ["paseo", "@getpaseo/cli", "bin/paseo", "#!/usr/bin/env -S node --disable-warning=DEP0040\nimport '../dist/index.js'\n"],
    ["opencode", "opencode-ai", "bin/opencode.exe", "MZ"],
  ]) {
    const dir = "node_modules/" + name + "/";
    f.write(dir + "package.json", JSON.stringify({ name, bin: { [id]: file } }));
    const entry = f.write(dir + file, content);
    chmodSync(entry, 0o755);
    assert.deepEqual(findProgram(id, env, "win32"), file.endsWith(".exe") ? [entry] : [process.execPath, entry]);
    if (id === "paseo") {
      f.write(dir + file, "#!/bin/sh\nexit 0");
      assert.equal(findProgram(id, env, "win32"), null);
    }
  }
});

test("desktop opens a separate loopback project only after native selection, then exits when the last window closes", async (t) => {
  const stores = fixtures();
  t.after(stores.close);
  const env = { ...stores.env, CAMPUS_PROMPTS: "all" };
  env.CAMPUS_PI_BIN = stores.write("pi.mjs", `
    import {readFileSync} from "node:fs";
    if (!process.argv.some((v) => v.endsWith("${SESSION}.jsonl"))) process.exit(1);
    console.log("Reply to " + readFileSync(0, "utf8"));
  `);
  stores.write(".pi/agent/sessions/unused/" + SESSION + ".jsonl",
    stores.lines({ type: "session", id: SESSION, cwd: stores.home }, { type: "message", message: { role: "assistant", stopReason: "stop" } }));
  const choices = [];
  let appUrl;
  const app = await startDesktop({
    env, show: (url) => { appUrl = url; }, choose: async () => choices.shift(),
    idle: 65, startIdle: 15_000,
  });
  t.after(app.close);
  assert.equal(app.url, appUrl);
  const base = new URL(appUrl).origin;
  const first = await fetch(base + "/desktop/presence");
  const tools = await fetch(base + "/tools.json").then((r) => r.json());
  assert.ok(tools.desktop.tools.includes("pi"));
  const headers = { origin: base, "x-campus-project": tools.desktop.nonce, "x-campus-tool": "pi" };
  function open(extra, body) {
    return fetch(base + "/desktop/project", { method: "POST", headers: { ...headers, ...extra }, body });
  }
  for (const changes of [{ origin: "null" }, { "x-campus-project": "wrong" },
    { "x-forwarded-host": "untrusted" }, { "x-campus-tool": "demo" }]) {
    assert.equal((await open(changes)).status, 403);
  }
  assert.equal((await open({}, "/etc")).status, 403);
  choices.push(null, stores.home);
  assert.equal((await open().then((r) => r.json())).cancelled, true);
  const next = await open().then((r) => r.json());
  assert.equal(next.status, 200);
  const instance = "http://127.0.0.1:" + next.port;
  assert.notEqual(instance, base);
  const second = await fetch(instance + "/desktop/presence");
  const world = await fetch(instance + "/mundo?tool=pi").then((r) => r.json());
  const path = "/tela/" + world.salas[0].id + "?tool=pi";
  assert.equal((await fetch(base + path).then((r) => r.json())).prompt, undefined);
  const screen = await fetch(instance + path).then((r) => r.json());
  assert.ok(screen.prompt.ticket, screen.prompt.reason);
  assert.ok(!JSON.stringify(screen).includes(stores.home));
  const response = await fetch(instance + "/prompt", {
    method: "POST", body: JSON.stringify({ ticket: screen.prompt.ticket, message: "test" }),
    headers: { origin: instance, "content-type": "application/json", "x-campus-action": "send" },
  });
  assert.deepEqual(await response.json(), { status: "completed", reply: "Reply to test" });
  await first.body.cancel();
  await delay(250);
  await assert.rejects(fetch(base + "/tools.json"));
  assert.equal((await fetch(instance + "/tools.json")).status, 200);
  await second.body.cancel();
  await delay(250);
  await assert.rejects(fetch(instance + "/tools.json"));
});

test("a chooser in progress cannot create multiple sessions, and a cancelled picker grants nothing", async () => {
  let finish;
  const picker = new Promise((resolve) => { finish = resolve; });
  const host = projectHost({
    env: { CAMPUS_PI_BIN: process.execPath }, choose: async () => picker,
    open: async () => assert.fail("should not open"),
  });
  const req = { headers: { host: "127.0.0.1:4231", origin: "http://127.0.0.1:4231", "x-campus-tool": "pi",
    "x-campus-project": host.catalog().nonce }, socket: { remoteAddress: "127.0.0.1" } };
  const one = host.connect(req, 4231);
  assert.equal((await host.connect(req, 4231)).status, 409);
  finish(null);
  assert.equal((await one).cancelled, true);
  host.dispose();
});

test("an unreadable T3 project stays in the original window and releases its picker", async (t) => {
  const f = fixtures();
  t.after(f.close);
  const env = { ...f.env, CAMPUS_T3_BIN: f.write("no-project.mjs", "process.exit(3)") };
  const app = await startDesktop({ env, show: async () => {}, choose: async () => f.home });
  t.after(app.close);
  const origin = new URL(app.url).origin;
  const tools = await fetch(origin + "/tools.json").then(r => r.json());
  const headers = { origin, "x-campus-project": tools.desktop.nonce, "x-campus-tool": "t3" };
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch(origin + "/desktop/project", { method: "POST", headers });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).port, undefined);
  }
});
test("Windows desktop detection confines the T3 pointer and selects the newest unambiguous Claude build", (t) => {
  const f = fixtures();
  t.after(f.close);
  const env = { USERPROFILE: f.home, APPDATA: f.home, PATH: "" };
  function executable(name) {
    const file = f.write(name, "fixture");
    chmodSync(file, 0o755);
    return file;
  }
  const t3 = executable(".t3/runtime/versions/0.1.0-nightly.1/t3.exe");
  const other = executable("outside/t3.exe");
  const script = (program) => `@echo off\r\n"${program}" %*\r\n`;
  f.write(".local/bin/t3.cmd", script(t3));
  assert.deepEqual(findProgram("t3", env, "win32"), [t3]);
  for (const bad of [script(other), script(t3) + "other", script(t3).replace("%*", "other %*")]) {
    f.write(".local/bin/t3.cmd", bad);
    assert.equal(findProgram("t3", env, "win32"), null);
  }
  const first = executable("Claude/claude-code/2.1.9/abc123abc123/claude.exe");
  const last = executable("Claude/claude-code/2.1.10/abc123abc123/claude.exe");
  assert.deepEqual(findProgram("claude", env, "win32"), [last]);
  executable("Claude/claude-code/2.1.10/def456def456/claude.exe");
  assert.deepEqual(findProgram("claude", env, "win32"), [first]);
});
