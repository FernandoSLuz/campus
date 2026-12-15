import assert from "node:assert/strict";
import test from "node:test";
import { chmodSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { EventEmitter } from "node:events";
import { projectReader } from "../adaptadores/t3/project.js";
import { projectHost, desktopEnvironment, windowsBrowserPaths } from "../desktop/host.mjs";
import { startDesktop } from "../desktop/start.mjs";
import { findProgram } from "../adaptadores/tools/delivery.js";
import { fixtures, SESSION } from "../provas/app/tool-fixtures.mjs";

test("desktop launch strips ambient prompt settings and relative PATH entries", () => {
  const env = desktopEnvironment({ CAMPUS_PROMPTS: "all", CAMPUS_PROMPT_ROOT: "broad", PATH: "." });
  assert.equal(env.CAMPUS_PROMPTS, undefined);
  assert.equal(env.CAMPUS_PROMPT_ROOT, undefined);
  assert.ok(!env.PATH.startsWith("."));
});

test("Windows desktop finds a native browser when ProgramFiles points to the x86 directory", () => {
  const x86 = "C:\\Program Files (x86)", native = "C:\\Program Files";
  const local = "D:\\User applications";
  const roots = { "ProgramFiles(x86)": x86, ProgramFiles: x86, ProgramW6432: native, LOCALAPPDATA: local };
  const paths = windowsBrowserPaths(roots);
  assert.equal(paths.length, 6);
  assert.equal(paths.find(file => file.startsWith(native + "\\")), native + "\\Microsoft\\Edge\\Application\\msedge.exe");
  assert.ok(paths.includes(native + "\\Google\\Chrome\\Application\\chrome.exe"));
  assert.ok(paths.includes(local + "\\Google\\Chrome\\Application\\chrome.exe"));
  assert.deepEqual(windowsBrowserPaths({ ...roots, ProgramFiles: native }), paths);
  assert.deepEqual(windowsBrowserPaths({ ProgramFiles: "relative", LOCALAPPDATA: "" }), []);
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
  const headers = { origin: base, "x-campus-access": "review", "x-campus-project": tools.desktop.nonce, "x-campus-tool": "pi" };
  function open(extra, body) {
    return fetch(base + "/desktop/project", { method: "POST", headers: { ...headers, ...extra }, body });
  }
  for (const changes of [{ origin: "null" }, { "x-campus-project": "wrong" },
    { "x-forwarded-host": "untrusted" }, { "x-campus-tool": "demo" },
    { "x-campus-access": "read" }, { "x-campus-access": "invalid" }]) {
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
  const issued = await fetch(instance + path).then(r => r.json());
  assert.ok(issued.prompt.ticket);
  const inventory = await fetch(instance + "/tools.json").then(r => r.json());
  const disable = extra => fetch(instance + "/desktop/project", { method: "POST", headers: {
    origin: instance, "x-campus-project": inventory.desktop.nonce, "x-campus-tool": "pi", "x-campus-access": "off", ...extra,
  } });
  assert.equal((await disable({ "x-campus-tool": "codex" })).status, 403);
  assert.equal((await disable({ "x-campus-project": tools.desktop.nonce })).status, 403);
  assert.equal((await disable({ origin: "null" })).status, 403);
  assert.equal((await disable()).status, 200);
  assert.equal((await fetch(instance + path).then(r => r.json())).prompt, undefined);
  assert.equal((await fetch(instance + "/tools.json").then(r => r.json())).reviewTools, undefined);
  assert.equal((await fetch(instance + "/prompt", {
    method: "POST", body: JSON.stringify({ ticket: issued.prompt.ticket, message: "test" }),
    headers: { origin: instance, "content-type": "application/json", "x-campus-action": "send" },
  })).status, 405);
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
  const req = { headers: { "x-campus-access": "review", host: "127.0.0.1:4231", origin: "http://127.0.0.1:4231", "x-campus-tool": "pi",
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
  const headers = { origin, "x-campus-project": tools.desktop.nonce, "x-campus-tool": "t3", "x-campus-access": "read" };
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

test("a T3 project needs an explicit access choice and browsing never enables prompts or loads messages", async (t) => {
  const f = fixtures();
  t.after(f.close);
  const calls = [];
  const env = { ...f.env, CAMPUS_PROMPTS: "all", CAMPUS_T3_BIN: f.write("project.mjs", `
    const thread = { threadId: "${SESSION}", projectId: "project", title: "Review", providerInstanceId: "codex",
      status: "running", model: "codex", latestRunId: "abc", createdAt: 1000, updatedAt: 1100 };
    const [command, action, ...args] = process.argv.slice(2);
    if (command !== "thread" || args.at(-1) !== "--json") process.exit(2);
    if (action === "list" && args[0] === "--project" && args[1] === process.cwd()) console.log(JSON.stringify([thread]));
    else if (action === "show") console.log(JSON.stringify({ thread, messages: [
      { role: "assistant", text: "a fictional reply", runId: "abc" }] }));
    else process.exit(3);
  `) };
  const app = await startDesktop({ env, show: () => {}, choose: async access => { calls.push(access); return f.home; } });
  t.after(app.close);
  const origin = new URL(app.url).origin;
  const tools = await fetch(origin + "/tools.json").then(r => r.json());
  const headers = { origin, "x-campus-project": tools.desktop.nonce, "x-campus-tool": "t3" };
  const open = (access) => fetch(origin + "/desktop/project", {
    method: "POST", headers: { ...headers, ...(access ? { "x-campus-access": access } : {}) },
  });
  for (const value of ["", "send", "read, review"]) assert.equal((await open(value)).status, 403);
  assert.deepEqual(calls, []);
  for (const access of ["read", "review"]) {
    const target = await open(access).then(r => r.json());
    assert.equal(target.status, 200);
    const base = "http://127.0.0.1:" + target.port;
    const catalog = await fetch(base + "/tools.json").then(r => r.json());
    assert.deepEqual(catalog.reviewTools ?? [], access === "read" ? [] : ["t3"]);
    const screen = await fetch(base + "/tela/" + SESSION + "?tool=t3").then(r => r.json());
    if (access === "read") {
      assert.equal(screen.nivel, "resumo");
      assert.equal(screen.prompt, undefined);
      assert.doesNotMatch(JSON.stringify(screen), /a fictional reply/);
      assert.equal((await fetch(base + "/prompt", { method: "POST" })).status, 405);
    } else {
      assert.match(JSON.stringify(screen), /a fictional reply/);
      assert.ok(screen.prompt?.ticket);
      const off = await fetch(base + "/desktop/project", { method: "POST", headers: {
        origin: base, "x-campus-access": "off", "x-campus-tool": "t3", "x-campus-project": catalog.desktop.nonce,
      } });
      assert.equal(off.status, 200);
      const after = await fetch(base + "/tela/" + SESSION + "?tool=t3").then(r => r.json());
      assert.equal(after.nivel, "resumo");
      assert.equal(after.prompt, undefined);
      assert.doesNotMatch(JSON.stringify(after), /a fictional reply/);
      assert.equal((await fetch(base + "/tools.json").then(r => r.json())).reviewTools, undefined);
      assert.equal((await fetch(base + "/prompt", { method: "POST" })).status, 405);
    }
    assert.ok(!JSON.stringify(catalog).includes(f.home));
  }
  assert.deepEqual(calls, ["read", "review"]);
});

test("a project without threads leaves the user in the picker with a recoverable reason", async (t) => {
  const f = fixtures();
  t.after(f.close);
  const env = { ...f.env, CAMPUS_T3_BIN: f.write("empty.mjs", "console.log('[]')") };
  const app = await startDesktop({ env, show: () => {}, choose: async () => f.home });
  t.after(app.close);
  const origin = new URL(app.url).origin;
  const catalog = await fetch(origin + "/tools.json").then(r => r.json());
  const result = await fetch(origin + "/desktop/project", { method: "POST", headers: {
    origin, "x-campus-project": catalog.desktop.nonce, "x-campus-tool": "t3", "x-campus-access": "read",
  } });
  assert.equal(result.status, 422);
  assert.deepEqual(await result.json(), { status: 422, reason: "empty" });
});

test("desktop ignores CLI-only secrets and linked settings while preserving installed tool paths", async (t) => {
  const f = fixtures();
  t.after(f.close);
  const env = { ...f.env, T3_CAMPUS_LINKED: "1", T3_CAMPUS_TOKEN_FILE: "bad-path",
    T3_CAMPUS_USAGE_CACHE: "1", T3_CAMPUS_USAGE: "file", T3_CAMPUS_TOOLS: "nonexistent",
    T3_CAMPUS_TOKEN_RATE: "1", CAMPUS_T3_SEND_TOKEN_FILE: "secret", T3_CAMPUS_URL: "not a URL",
    CAMPUS_T3_BIN: f.write("t3.mjs", "console.log('[]')"), CAMPUS_PROMPT_ROOT: "unsafe" };
  const sanitized = desktopEnvironment(env);
  assert.deepEqual(Object.keys(sanitized).filter(k => /^(?:T3_CAMPUS_|CAMPUS_T3_SEND)/i.test(k)), []);
  assert.equal(sanitized.CAMPUS_T3_BIN, env.CAMPUS_T3_BIN);
  const app = await startDesktop({ env, show: () => {} });
  t.after(app.close);
  assert.ok((await fetch(app.url)).ok);
});

function connection(host, tool = "pi", access = "review") {
  return { headers: { host: "127.0.0.1:4231", origin: "http://127.0.0.1:4231", "x-campus-tool": tool,
    "x-campus-access": access, "x-campus-project": host.catalog().nonce },
    socket: Object.assign(new EventEmitter(), { remoteAddress: "127.0.0.1" }) };
}

test("closing a picker or losing its socket aborts the chooser and frees the next selection", async (t) => {
  const calls = [];
  const host = projectHost({
    env: { CAMPUS_PI_BIN: process.execPath },
    choose: async (access, signal) => {
      calls.push(signal);
      if (!signal) return;
      await new Promise(resolve => signal.addEventListener("abort", resolve, { once: true }));
      return null;
    },
    open: () => assert.fail("cancelled"),
  });
  t.after(() => host.dispose());
  const first = connection(host);
  const request = host.connect(first, 4231);
  first.socket.emit("close");
  assert.equal(calls[0]?.aborted, true);
  assert.equal((await request).cancelled, true);
  assert.equal(first.socket.listenerCount("close"), 0);
  const second = host.connect(connection(host), 4231);
  host.dispose();
  assert.equal(calls[1]?.aborted, true);
  assert.equal((await second).cancelled, true);
});

test("a cancelled project launch closes the new port instead of retaining a prompt window", async (t) => {
  let finish, ready, closes = 0;
  const opened = new Promise(resolve => { ready = resolve; });
  const host = projectHost({
    env: { CAMPUS_PI_BIN: process.execPath }, choose: async () => "/fictional",
    open: () => new Promise(resolve => { finish = resolve; ready(); }),
  });
  t.after(() => host.dispose());
  const req = connection(host);
  const job = host.connect(req, 4231);
  await opened;
  req.socket.destroyed = true;
  req.socket.emit("close");
  finish({ port: 4567, close: async () => { closes++; } });
  assert.deepEqual(await job, { status: 200, cancelled: true });
  assert.equal(closes, 1);
});

test("a refresh keeps the last validated T3 index until a replacement is ready", async (t) => {
  const f = fixtures();
  t.after(f.close);
  const env = { CAMPUS_T3_BIN: f.write("refresh.mjs", `
    console.log(JSON.stringify([{threadId:"${SESSION}", projectId:"project", status:"idle", title:"Example"}]));
  `) };
  const project = projectReader(f.home, { env });
  const room = { id: SESSION, projeto: "project" };
  await project.adapter.ler();
  assert.ok(project.targetFor(room));
  const fresh = project.adapter.ler();
  const available = project.targetFor(room);
  await fresh;
  assert.equal(available?.session, SESSION);
  assert.equal((await project.tela(room)).nivel, "resumo");
  f.write("refresh.mjs", "console.log('[]')");
  await project.adapter.ler();
  assert.equal(project.targetFor(room), null, "a completed refresh must still invalidate removed sessions");
});

test("an invalid custom bridge never offers a native prompt fallback", async t => {
  const host = projectHost({ env: { CAMPUS_PI_BIN: process.execPath, CAMPUS_PROMPT_BRIDGE: "relative" },
    choose: () => assert.fail("unavailable"), open: () => assert.fail("unavailable") });
  t.after(() => host.dispose());
  assert.equal(host.catalog().bridgeIssue, true);
  assert.equal((await host.connect(connection(host), 4231)).status, 403);
});
