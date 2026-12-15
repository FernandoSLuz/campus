import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, symlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createThreadSender, criarCliente } from "../adaptadores/t3/cliente.js";
import { prefixo, threadTarget, verifiedThreadTarget } from "../adaptadores/t3/vinculados.js";
import { createDelivery } from "../adaptadores/tools/delivery.js";
import { readTool } from "../adaptadores/tools/reader.js";
import { projectSessions } from "../adaptadores/tools/normalize.js";
import { TOOLS } from "../nucleo/tools.js";
import { fixtures, SESSION, SECRET } from "../provas/app/tool-fixtures.mjs";
import { argumentos, principal } from "../servidor/campus.mjs";
import { criarServidor } from "../servidor/http.js";
import { createPrompts } from "../servidor/prompts.js";
import { createTools } from "../servidor/tools.js";

const all = TOOLS.map((item) => item.id);
const message = "Line one\n!stay literal $(never) <svg> & 'quotes' \"ok\" ☀";
const id = "00134057-77aa-4fab-93fa-f8e68663556a";
const json = (response) => response.json();
const headers = (origin) => ({ origin, "content-type": "application/json", "x-campus-action": "send" });
const send = (base, ticket, text = message, overrides = {}, extras = {}) => fetch(base + "/prompt", {
  method: "POST", headers: { ...headers(base), ...overrides }, body: JSON.stringify({ ticket, message: text, ...extras }),
});

function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), "campus-routing-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

async function start(t, tools, delivery, now) {
  const srv = criarServidor({ porta: 0, tools, prompts: delivery && createPrompts({ delivery, now }) });
  const base = "http://127.0.0.1:" + await srv.abrir();
  t.after(srv.fechar);
  return base;
}

async function fixture(t, run = () => ({ status: "submitted" })) {
  const room = { id, nome: "A room", projeto: "proj", ambiente: "host", estado: "parado" };
  const host = { id: "host", nome: "Local", local: true, alcancavel: true, conversasLidas: true };
  const project = { id: "proj", ambiente: "host", nome: "One" };
  const world = { modo: "t3", salas: [room], ambientes: [host], projetos: [project], provedores: [] };
  const vivo = { atual: async () => world, atualizar: async () => world };
  const primary = { id: "t3", vivo, targetFor: threadTarget, tela: async () => ({ nivel: "resumo" }) };
  const clock = { ms: 1 };
  const calls = [];
  const tools = createTools({ primary, allowed: ["t3"] });
  const base = await start(t, tools, (target) => ({
    route: "Test", send: (...args) => { calls.push({ target, args }); return run(...args); },
  }), () => clock.ms);
  const screen = () => fetch(base + "/tela/" + encodeURIComponent(room.id)).then(json);
  const ticket = async () => (await screen()).prompt.ticket;
  return { room, host, world, vivo, primary, project, clock, base, calls, screen, ticket };
}

test("prompt mode is explicit and separate from demo, third-party packs and private proxy servers", async (t) => {
  assert.equal(argumentos([]).prompts, undefined);
  assert.equal(argumentos(["--demo"], { CAMPUS_PROMPTS: "all" }).prompts, undefined);
  assert.deepEqual(argumentos(["--prompts=pi,claude", "--prompt-root=/tmp"]).prompts, ["pi", "claude"]);
  assert.equal(argumentos(["--prompts=pi", "--prompt-root=/tmp"]).promptRoot, "/tmp");
  for (const args of [["--demo"], ["--allow-host", "remote"], ["--pack", "./other"]]) {
    assert.throws(() => argumentos(["--prompts", "all", ...args]));
  }
  const base = await start(t, createTools({ initial: "pi", allowed: ["pi"] }));
  assert.equal((await send(base, "none")).status, 405);
});

test("prompt startup rejects local folders shadowing built-in pack aliases and IDs", (t) => {
  const cwd = temp(t);
  const bin = fileURLToPath(new URL("../bin/campus.mjs", import.meta.url));
  for (const name of ["studio", "estacao-orbital", "starter"]) {
    mkdirSync(join(cwd, name));
    const result = spawnSync(process.execPath, [bin, "--tool", "pi", "--prompts", "pi", "--pack", name, "--port", "0"], {
      cwd, encoding: "utf8", timeout: 5000, env: { ...process.env, T3_CAMPUS_TOOLS: "" },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /local folder shadows/);
  }
});

test("POST requires direct host, exact origin, custom header, no proxy and bounded JSON", async (t) => {
  const { calls, base, ticket } = await fixture(t);
  const key = await ticket();
  assert.ok(key);
  for (const h of [{ origin: "null" }, { origin: "https://elsewhere.invalid" }, { "x-campus-action": "" },
    { "content-type": "text/plain" }, { "x-forwarded-host": "127.0.0.1" }, { "x-real-ip": "client" },
    { "content-encoding": "gzip" }]) {
    const response = await send(base, key, message, h);
    assert.equal(response.status, 403);
    assert.equal(response.headers.has("access-control-allow-origin"), false);
  }
  assert.equal((await send(base, key, "a".repeat(70000))).status, 413);
  for (const wrong of ["   ", "x\0", "x".repeat(8001), {}, null, 1, "\ud800"]) {
    assert.equal((await send(base, key, wrong)).status, 400);
  }
  for (const extra of ["tool", "environment", "room", "cwd", "url", "args"]) {
    assert.equal((await send(base, key, message, {}, { [extra]: "other" })).status, 400);
  }
  assert.equal((await fetch(base + "/prompt?tool=t3", { method: "POST" })).status, 405);
  assert.equal(calls.length, 0);
  assert.equal((await send(base, key)).status, 200);
  assert.equal(calls.length, 1);
});

test("the same cached screen issues independent, single-use offers and invalidates siblings on send", async (t) => {
  const { base, ticket, calls } = await fixture(t);
  const keys = await Promise.all([ticket(), ticket()]);
  assert.notEqual(keys[0], keys[1]);
  const results = await Promise.all([...keys, keys[0]].map((key) => send(base, key)));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].args[0], message);
  assert.equal(calls[0].target.session, id);
  assert.equal(results[0].headers.get("cache-control"), "no-store");
});

test("fresh lookup rejects moved, stale, offline, archived, pending, busy or retargeted rooms", async (t) => {
  const f = await fixture(t);
  for (const [object, key, value] of [[f.room, "arquivada", true], [f.room, "estado", "trabalhando"],
    [f.room, "pedido", { tipo: "aprovacao" }], [f.room, "atualizadaEm", 88], [f.room, "provedor", "other"],
    [f.host, "alcancavel", false], [f.host, "nome", "Different"], [f.project, "ambiente", "elsewhere"],
    [f.world, "salas", []], [f.world, "modo", "demo"], [f.vivo, "emFalha", true],
    [f.vivo, "atualizar", async () => { throw new Error("private error"); }]]) {
    const keyBefore = await f.ticket();
    assert.ok(keyBefore, key);
    const previous = object[key];
    object[key] = value;
    assert.equal((await send(f.base, keyBefore)).status, 409, key);
    object[key] = previous;
  }
  const old = await f.ticket();
  f.clock.ms += 181000;
  assert.equal((await send(f.base, old)).status, 409);
  assert.equal(f.calls.length, 0);
});

test("linked T3 sessions use the actual host scope and never fall through to a local thread", async (t) => {
  const f = await fixture(t);
  f.host.local = false;
  f.host.vinculo = { expiraEm: 400 };
  assert.equal(await f.ticket(), undefined);
  const prefix = prefixo(f.host.id);
  f.room.id = prefix + "same:room%id";
  f.room.projeto = f.project.id = prefix + "proj";
  const ticket = await f.ticket();
  assert.equal((await send(f.base, ticket)).status, 200);
  assert.deepEqual(f.calls[0].target, { tool: "t3", environment: "host", local: false, project: "proj", session: "same:room%id", allowQueue: true });
  const expiring = await f.ticket();
  f.clock.ms = 401;
  assert.equal((await send(f.base, expiring)).status, 409);
});

test("a failure after dispatch has no automatic retry or error body leak", async (t) => {
  const f = await fixture(t, () => { throw new Error(message); });
  const key = await f.ticket();
  const res = await send(f.base, key);
  assert.equal(res.status, 502);
  assert.match((await res.json()).error, /unconfirmed/);
  assert.equal((await send(f.base, key)).status, 409);
  assert.equal(f.calls.length, 1);
});

test("an operating T3 connection only queues a scoped message, checks receipts and never retries a 404", async () => {
  const requests = [];
  let fail = false;
  const fetch = async (_, init) => {
    const body = JSON.parse(init.body);
    requests.push(body);
    assert.equal(init.redirect, "error");
    if (body.method === "initialize") return Response.json({ result: {} }, { headers: { "mcp-session-id": "session" } });
    if (body.method === "notifications/initialized") return new Response(null, { status: 202 });
    if (fail) return new Response(null, { status: 404 });
    return Response.json({ result: { structuredContent: { threadId: id, messageId: "ok", delivery: "queued" } } });
  };
  const sender = createThreadSender({ token: "operating-test", ambientesVinculados: true, fetch });
  const reader = criarCliente({ token: "reading-test", fetch });
  await assert.rejects(reader.chamar("t3_thread_send"), /only reads/);
  const args = { session: id, environment: "branch", local: false, requestId: "unique", message };
  assert.deepEqual(await sender(args), { status: "queued" });
  assert.deepEqual(requests.at(-1).params, { name: "t3_thread_send", arguments: {
    message, threadId: id, clientRequestId: "unique", mode: "queue", environmentId: "branch" } });
  fail = true;
  await assert.rejects(sender(args));
  assert.equal(requests.filter((call) => call.method === "tools/call").length, 2);
});


test("worker-backed rooms for all standalone tools reach their own indexed session through a host bridge", async (t) => {
  const stores = fixtures();
  t.after(stores.close);
  const file = stores.write("local-bridge.mjs", `
    import { readFileSync } from "node:fs";
    const p = JSON.parse(readFileSync(0, "utf8"));
    if (!p.requestId || !p.local || p.environment !== "local-" + p.tool || p.version !== 1 ||
        !p.session || p.message !== ${JSON.stringify(message)} || process.env.T3_CAMPUS_TOKEN_FILE ||
        process.env.OPENAI_API_KEY || process.argv.length > 2) process.exit(2);
    console.log(JSON.stringify({ requestId: p.requestId, status: "completed", reply: p.tool + "-accepted" }));
  `);
  const env = { ...stores.env, CAMPUS_PROMPT_BRIDGE: file, OPENAI_API_KEY: SECRET, T3_CAMPUS_TOKEN_FILE: SECRET };
  const tools = createTools({ initial: "pi", allowed: all, prompts: all, ...stores });
  const base = await start(t, tools, createDelivery({ allowed: all, env }));
  for (const tool of all.filter((id) => id !== "t3")) {
    const world = await fetch(base + "/mundo?tool=" + tool).then(json);
    const room = world.salas.find((r) => !r.arquivada);
    assert.ok(room, tool);
    const screen = await fetch(base + "/tela/" + encodeURIComponent(room.id) + "?tool=" + tool).then(json);
    assert.ok(screen.prompt?.ticket, tool + " " + screen.prompt?.reason);
    assert.doesNotMatch(JSON.stringify(screen), /\/private\/|FICTIONAL-CONTENT|local-bridge|sessionFile|linkedSession|workspacePath/);
    const result = await send(base, screen.prompt.ticket).then(json);
    assert.deepEqual(result, { status: "completed", reply: tool + "-accepted" }, tool);
  }
});

test("native delivery routes each driver to exact arguments, folders and input, without a shell or implicit permissions", async (t) => {
  const root = temp(t);
  const file = join(root, "fixture.mjs");
  writeFileSync(file, `
    import { readFileSync } from "node:fs";
    const args = process.argv.slice(2);
    const content = args.includes("--prompt-file") ? readFileSync(args.at(-1), "utf8")
      : args[0] === "agent" ? args.at(-1).slice("--text=".length) : readFileSync(0, "utf8");
    if (content !== ${JSON.stringify(message)} || process.env.T3_CAMPUS_TOKEN_FILE ||
        process.env.API_KEY || process.env.NODE_OPTIONS || args.some((a) => /--allow-all|bypass|--yolo/.test(a))) process.exit(4);
    if (!args.some((s) => s.includes("${id}"))) process.exit(3);
    if (args[0] === "chat" && (!args.includes("--quiet") || !args.includes("--no-restore-cwd") ||
        args.at(-2) !== "--query-file" || args.at(-1) !== "-")) process.exit(6);
    if (args.includes("--prompt-file")) {
      if (!args.includes("--json") || !args.includes("--no-wait") || args[args.indexOf("--behavior") + 1] !== "queue") process.exit(5);
      console.log(JSON.stringify({ agentId: args[2], status: "sent" }));
    } else if (args[0] === "agent") {
      if (!args.includes("--json") || !args.at(-1).startsWith("--text=") || args.includes("--")) process.exit(7);
      console.log(JSON.stringify({ ok: true, result: { status: "accepted", receipt: {
        v: 1, kind: "chat", orcaSessionId: "${id}", requestId: "test", delivery: "admitted_submitted",
      } } }));
    } else console.log(args.includes("--json") ? JSON.stringify({ threadId: args[2], messageId: "m1", delivery: "started" }) : "ack");
  `);
  const env = { HOME: root, NODE_OPTIONS: "--unknown", API_KEY: SECRET, T3_CAMPUS_TOKEN_FILE: SECRET };
  for (const tool of all) env["CAMPUS_" + tool.toUpperCase() + "_BIN"] = file;
  const delivery = createDelivery({ allowed: all, root, env, t3CLI: true });
  for (const tool of all) {
    const target = { tool, session: id, cwd: root, local: true, kind: tool === "orca" ? "Chat" : "CLI", live: true,
      agent: id, file: join(root, id + ".jsonl"), driver: "codex", linkedSession: id };
    const handler = delivery(target);
    assert.ok(handler.send, tool + " " + (handler.reason ?? ""));
    if (["cursor", "antigravity", "emdash"].includes(tool)) assert.match(handler.note, /unverified|Experimental/);
    const result = await handler.send(message, "example");
    assert.equal(result.status, ["t3", "paseo", "orca"].includes(tool) ? "submitted" : "completed");
    if (result.status === "completed") assert.equal(result.reply, "ack");
    const fake = { ...target, agent: "--switch", session: "--switch", linkedSession: "--switch" };
    assert.equal(delivery(fake).send, undefined, tool);
  }
  assert.equal(delivery({ tool: "t3", local: false, session: id }).send, undefined);
  assert.equal(delivery({ tool: "pi", cwd: root, session: id }).send, undefined);
  assert.equal(delivery({ tool: "hermes", cwd: root, session: "latest" }).send, undefined);
  assert.equal(delivery({ tool: "antigravity", kind: "IDE", cwd: root, session: id }).send, undefined);
  assert.equal(delivery({ tool: "claude", cwd: tmpdir(), session: id }).send, undefined);
  if (process.platform !== "win32") {
    symlinkSync(tmpdir(), join(root, "escape"));
    assert.equal(delivery({ tool: "claude", cwd: join(root, "escape"), session: id }).send, undefined);
  }
});

test("Orca sends flag-like text literally to a live chat and validates the nested receipt", async (t) => {
  const root = temp(t);
  const file = join(root, "orca.mjs");
  const target = { tool: "orca", session: "tree/" + id, cwd: root, local: true, kind: "Chat", live: true, agent: id };
  const example = "--now\n--environment test";
  const receipt = { v: 1, kind: "chat", requestId: "fake", orcaSessionId: id, delivery: "admitted_queued" };
  function respond(changes = {}) {
    writeFileSync(file, `const args = process.argv.slice(2);
      if (args.at(-1) !== ${JSON.stringify("--text=" + example)} || !args.includes("orca_session_id:${id}")) process.exit(7);
      console.log(JSON.stringify(${JSON.stringify({ ok: true, result: { status: "accepted", receipt: { ...receipt, ...changes } } })}));`);
  }
  respond();
  const resolve = createDelivery({ root, allowed: ["orca"], env: { CAMPUS_ORCA_BIN: file } });
  for (const wrong of [{ kind: "Agent" }, { kind: "Worktree" }, { live: false }]) {
    assert.equal(resolve({ ...target, ...wrong }).send, undefined);
  }
  assert.deepEqual(await resolve(target).send(example), { status: "queued" });
  for (const change of [{ kind: "terminal" }, { orcaSessionId: "another" }, { delivery: "pending" }, { requestId: "" }]) {
    respond(change);
    await assert.rejects(resolve(target).send(example));
  }
});

test("Emdash v1 can resume only a recognized recorded provider pointer", (t) => {
  const stores = fixtures();
  t.after(stores.close);
  stores.env.EMDASH_DB_FILE = stores.db("alt.db", `CREATE TABLE conversation_records(
    id TEXT, provider TEXT, provider_link TEXT, cwd TEXT, updated_at INTEGER, created_at INTEGER);
    INSERT INTO conversation_records VALUES
      ('one', 'codex', '{"version":"1","providerSessionId":"${id}"}', '/private/Moon', 40, 20),
      ('two', 'claude', '{"version":"2","providerSessionId":"${id}"}', '/private/Moon', 30, 20);`);
  const targets = new Map();
  const result = readTool("emdash", { ...stores, targets });
  assert.equal(result.profiles.size, 2);
  const [one, two] = [...targets.values()];
  assert.equal(one.linkedSession, id);
  assert.equal(one.driver, "codex");
  assert.equal(two.linkedSession, undefined);
  assert.equal(JSON.stringify(result.data).includes(id), false);
});

test("an ambiguous or archived session and an actively running agent cannot get a native target", () => {
  for (const rows of [[{ id }, { id }], [{ id, archived: true }], [{ id, state: "running", live: true }]]) {
    const targets = new Map();
    projectSessions("codex", { rows }, { targets });
    assert.equal(targets.size, 0);
  }
});

test("missing programs, failed commands, malformed receipts, large output and hanging tools fail closed", async (t) => {
  const root = temp(t);
  const target = { tool: "pi", session: SESSION, cwd: root, file: join(root, "session") };
  assert.equal(createDelivery({ allowed: all, root, env: {} })(target).send, undefined);
  assert.throws(() => createDelivery({ allowed: all, root, env: { CAMPUS_PROMPT_BRIDGE: "relative" } }));
  for (const script of ["process.exit(4)", 'console.log("{}")', 'console.log("a".repeat(70000))', "setInterval(() => {}, 2000)"]) {
    const bridge = join(root, "receiver.mjs");
    writeFileSync(bridge, script);
    const delivery = createDelivery({ root, env: { CAMPUS_PROMPT_BRIDGE: bridge }, allowed: all, timeoutMs: 450 });
    await assert.rejects(delivery(target).send(message, "example"));
  }
});

test("project-mode T3 uses only its CLI, projects chat safely and queues on the correct active thread", async (t) => {
  const root = temp(t);
  const file = join(root, "t3.mjs");
  writeFileSync(file, `
    import { readFileSync } from "node:fs";
    const args = process.argv.slice(2);
    const thread = { threadId: "${id}", projectId: "project", title: "Review", providerInstanceId: "codex",
      status: "running", model: "codex", latestRunId: "abc", createdAt: 1200, updatedAt: 1234 };
    if (process.env.T3_CAMPUS_TOKEN_FILE || args[0] !== "thread" || args.at(-1) !== "--json") process.exit(2);
    if (args[1] === "list" && args[2] === "--project" && args[3] === process.cwd()) console.log(JSON.stringify([thread]));
    else if (args[1] === "show" && args[2] === thread.threadId) console.log(JSON.stringify({thread, messages: [
      {role:"assistant", text:"fictional reply", runId:"abc"}, {role:"system", text:"${SECRET}"}]}));
    else if (args[1] === "send" && args[2] === thread.threadId && args[3] === "-" &&
      readFileSync(0, "utf8") === ${JSON.stringify(message)}) console.log(JSON.stringify({ threadId: thread.threadId, delivery: "queued", messageId: "m1" }));
    else process.exit(3);
  `);
  const service = await principal(["--tool", "t3", "--t3-project", root, "--port", "0", "--screen", "content", "--prompts", "t3"],
    { CAMPUS_T3_BIN: file, T3_CAMPUS_TOKEN_FILE: "must-not-be-read" });
  t.after(service.close);
  const base = "http://127.0.0.1:" + service.port;
  const world = await fetch(base + "/mundo").then(json);
  assert.equal(world.salas.length, 1);
  assert.equal(world.salas[0].id, id);
  assert.ok(!JSON.stringify(world).includes("fictional reply"));
  const screen = await fetch(base + "/tela/" + id).then(json);
  assert.doesNotMatch(JSON.stringify(screen), new RegExp(SECRET));
  assert.match(JSON.stringify(screen), /fictional reply/);
  assert.match(screen.prompt.note, /queue/);
  assert.equal((await send(base, screen.prompt.ticket)).status, 200);
});
test("Paseo confirms the exact agent and queue state, even when an unsuccessful command exits zero", async (t) => {
  const root = temp(t);
  const file = join(root, "paseo.mjs");
  const target = { tool: "paseo", local: true, session: id, cwd: root };
  writeFileSync(file, "");
  const local = createDelivery({ root, allowed: ["paseo"], env: { CAMPUS_PASEO_BIN: file } });
  for (const data of [{ agentId: "other", status: "sent" }, { agentId: id, status: "permission" },
    { agentId: id, status: "unknown" }, { agentId: id, status: "timeout" }]) {
    writeFileSync(file, `console.log(JSON.stringify(${JSON.stringify(data)}))`);
    await assert.rejects(local(target).send("test", "request"));
  }
  writeFileSync(file, `console.log(JSON.stringify({ agentId: "${id}", status: "queued" }))`);
  assert.deepEqual(await local(target).send("test", "request"), { status: "queued" });
});

test("a bridge respects a selected local folder and a CLI cannot acknowledge a different T3 thread", async (t) => {
  const root = temp(t);
  const path = join(root, "tool.mjs");
  const target = { tool: "t3", local: true, session: id, cwd: root };
  writeFileSync(path, 'console.log("{}")');
  const bridge = createDelivery({ root, allowed: all, env: { CAMPUS_PROMPT_BRIDGE: path } });
  assert.ok(bridge(target).send);
  assert.equal(bridge({ ...target, cwd: tmpdir() }).send, undefined);
  const local = createDelivery({ allowed: all, env: { CAMPUS_T3_BIN: path }, t3CLI: true });
  for (const json of [{}, { ok: false }, { error: "failed" }, { threadId: "other" },
    { foo: "bar" }, { delivery: "queued" }, { threadId: id }, { threadId: id, messageId: "m", delivery: "unknown" },
    { threadId: id, delivery: "queued", status: "cancelled" }, { threadId: id, delivery: "failed" }]) {
    writeFileSync(path, `console.log(${JSON.stringify(JSON.stringify(json))})`);
    await assert.rejects(local(target).send("test", "request"));
  }
  writeFileSync(path, `console.log(JSON.stringify({ threadId: "${id}", delivery: "queued", messageId: "m" }))`);
  assert.deepEqual(await local(target).send("test", "request"), { status: "queued" });
});

test("two visible wrappers, or a hidden one, may not share a delivery target", () => {
  for (const [tool, pointer] of [
    ["emdash", { driver: "codex", linkedSession: id }],
    ["orca", { agent: id, live: true, kind: "Chat" }],
  ]) {
    for (const conflict of [{}, { archived: true }, { state: "running", live: true }]) {
      const targets = new Map();
      const rows = [{ id: "first", ...pointer }, { id: "second", ...pointer, ...conflict }];
      const projected = projectSessions(tool, { rows }, { targets });
      assert.equal(projected.data.threads.length, 2);
      assert.equal(targets.size, 0, tool);
      assert.doesNotMatch(JSON.stringify(projected.data), new RegExp(id));
    }
    const targets = new Map();
    projectSessions(tool, { rows: [{ id: "first", ...pointer }] }, { targets });
    assert.equal(targets.size, 1);
  }
  const targets = new Map();
  projectSessions("emdash", { rows: [
    { id: "one", driver: "codex", linkedSession: id },
    { id: "two", driver: "codex", linkedSession: id.toUpperCase() },
    { id: "three", driver: "claude", linkedSession: id },
  ] }, { targets });
  assert.deepEqual([...targets.values()].map(t => t.session), ["three"]);
});

test("a legacy project label stays a label when the host chooses a trusted bridge folder", (t) => {
  const f = fixtures();
  t.after(f.close);
  const targets = new Map();
  const read = readTool("emdash", { ...f, targets });
  assert.equal(read.data.projetos[0].nome, "Luna");
  const [row] = targets.values();
  assert.equal(row.cwd, undefined);
  const bridge = f.write("bridge.mjs", "process.exit(1)");
  const delivery = createDelivery({ root: f.home, allowed: ["emdash"], env: { CAMPUS_PROMPT_BRIDGE: bridge } });
  assert.equal(delivery({ ...row, tool: "emdash", local: true }).route, "bridge");
});

test("a child session cannot replace a parent in the directory or receive a direct prompt", (t) => {
  const f = fixtures();
  t.after(f.close);
  f.env.OPENCODE_DB = f.db("children/open.db", `CREATE TABLE session(id TEXT, directory TEXT, time_updated INTEGER, parent_id TEXT);
    INSERT INTO session VALUES ('parent', '/home/Atlas', 1, NULL), ('child', '/home/Atlas', 2, 'parent');`);
  f.env.HERMES_HOME = f.path("children");
  f.db("children/state.db", `CREATE TABLE sessions(id TEXT, started_at INTEGER, parent_session_id TEXT);
    INSERT INTO sessions VALUES ('parent', 1, NULL), ('child', 2, 'parent');`);
  for (const tool of ["opencode", "hermes"]) {
    const targets = new Map();
    const read = readTool(tool, { ...f, targets });
    assert.equal(read.data.threads.length, 1, tool);
    assert.deepEqual([...targets.values()].map(t => t.session), ["parent"]);
  }
});

test("a long successful text reply is drained, capped and marked, while receipts must fit in full", async (t) => {
  const root = temp(t);
  const script = join(root, "receiver.mjs");
  writeFileSync(script, 'process.stdin.resume(); process.stdout.write("☀".repeat(300000));');
  const env = { CAMPUS_CODEX_BIN: script, CAMPUS_T3_BIN: script };
  const local = createDelivery({ allowed: all, root, env, t3CLI: true });
  const target = { local: true, session: id, cwd: root };
  const reply = await local({ ...target, tool: "codex" }).send(message);
  assert.equal(reply.status, "completed");
  assert.ok(reply.reply.startsWith("☀"));
  assert.doesNotMatch(reply.reply, /�/);
  assert.match(reply.reply, /truncated/i);
  assert.ok(Buffer.byteLength(reply.reply) < 66000);
  await assert.rejects(local({ ...target, tool: "t3" }).send(message));
});

test("an already cancelled request cannot start a receiver", async (t) => {
  const root = temp(t);
  const script = join(root, "receiver.mjs");
  writeFileSync(script, 'console.log("ok")');
  const local = createDelivery({ allowed: all, root, env: { CAMPUS_CODEX_BIN: script } });
  await assert.rejects(local({ tool: "codex", session: id, cwd: root }).send(message, id, AbortSignal.abort()), { name: "AbortError" });
});

test("a wrapper and a native tab cannot send into the same conversation concurrently", async (t) => {
  const root = temp(t);
  const receiver = join(root, "receiver.mjs");
  writeFileSync(receiver, "process.exit(1)");
  const deliver = createDelivery({ root, allowed: all, env: { CAMPUS_CODEX_BIN: receiver } });
  const started = Promise.withResolvers();
  const done = Promise.withResolvers();
  t.after(() => done.resolve({ status: "submitted" }));
  const sources = new Map();
  for (const tool of ["codex", "emdash"]) {
    const room = { id: tool + "-one", projeto: "one", ambiente: tool + "-local", estado: "parado" };
    const world = { modo: tool, salas: [room], ambientes: [{ id: room.ambiente, local: true }],
      projetos: [{ id: room.projeto, ambiente: room.ambiente }], provedores: [] };
    sources.set(tool, { id: tool, vivo: { atual: () => world, atualizar: () => world }, tela: () => ({}),
      targetFor: () => ({ session: tool === "codex" ? id : "wrapper", driver: "codex", linkedSession: id, cwd: root }) });
  }
  const base = await start(t, { source: tool => sources.get(tool), close() {} }, target => {
    const route = deliver(target);
    assert.ok(route.send);
    return { ...route, send: () => { started.resolve(); return done.promise; } };
  });
  const offer = async tool => (await fetch(base + "/tela/" + tool + "-one?tool=" + tool).then(json)).prompt;
  const one = await offer("codex");
  const two = await offer("emdash");
  assert.ok(one?.ticket && two?.ticket);
  const first = send(base, one.ticket);
  try {
    await Promise.race([started.promise, first.then(() => assert.fail("sender never started"))]);
    assert.equal((await offer("emdash")).ticket, undefined);
    assert.equal((await send(base, two.ticket)).status, 409);
  } finally {
    done.resolve({ status: "submitted" });
    assert.equal((await first).status, 200);
  }
});

async function fullConnection(t, remote = false) {
  const f = await fixture(t);
  const row = { threadId: id, projectId: "proj", title: "A room", status: "running", model: "model", providerInstanceId: "driver",
    activeRunId: "current", latestRunId: "current", pendingRequestCount: 0, archived: false, settled: false };
  Object.assign(f.room, { estado: "trabalhando", modelo: row.model, provedor: row.providerInstanceId, atualizadaEm: 100 });
  const project = { id: row.projectId, title: f.project.nome };
  const link = { environmentId: "branch", label: "Cloud", status: "reachable", access: "approval-required",
    expiresAt: new Date(400000).toISOString() };
  if (remote) {
    f.world.ambientes.push({ id: "branch", nome: "Cloud", local: false, alcancavel: true, conversasLidas: true,
      vinculo: { expiraEm: 400000, acesso: link.access } });
    f.room.id = prefixo("branch") + id;
    f.room.provedor = prefixo("branch") + row.providerInstanceId;
    f.project.id = f.room.projeto = prefixo("branch") + "proj";
    f.room.ambiente = f.project.ambiente = "branch";
  }
  const reads = [];
  const source = { async chamar(name, args) {
    reads.push({ name, args });
    if (name === "t3_environment_links") return { environmentId: "host", links: [{ ...link }] };
    if (name === "t3_environment_read") return { environmentId: args.environmentId ?? "host", label: "Local" };
    if (name === "t3_project_list") return { projects: [{ ...project }] };
    if (name === "t3_thread_read") return { thread: { ...row }, items: [] };
    throw new Error("Unexpected call");
  } };
  f.primary.targetFor = verifiedThreadTarget(source, () => f.clock.ms);
  return { ...f, row, reads, link, projectRow: project, source };
}

test("full T3 checks this exact thread at review and dispatch even outside the activity sample", async t => {
  const f = await fullConnection(t);
  for (const [object, field, next] of [
    ...Object.entries({ pendingRequestCount: 1, pendingQuestionRequestIds: ["q"], waitingForInput: true, readOnly: true,
      archived: true, settled: true, projectId: "new", threadId: "another", relationshipToParent: "subagent",
      delegatedFrom: { threadId: "parent" }, activeRunId: "new", status: "unknown", providerInstanceId: "other", model: "other",
      title: "Moved" }).map(([key, value]) => [f.row, key, value]),
    [f.row, "pendingRequestCount", undefined], [f.projectRow, "archivedAt", "now"], [f.projectRow, "deletedAt", "now"],
    [f.projectRow, "title", "Changed"], [f.world, "fontes", [{ id: "atividade", estado: "em-obras" }]],
    [f.world, "fontes", [{ id: "threads", estado: "em-obras" }]], [f.source, "chamar", () => { throw new Error(SECRET); }],
  ]) {
    const token = await f.ticket();
    assert.ok(token, field);
    const saved = object[field];
    object[field] = next;
    assert.equal((await send(f.base, token)).status, 409, field);
    if (field !== "activeRunId") assert.equal(await f.ticket(), undefined, field);
    object[field] = saved;
  }
  assert.equal(f.calls.length, 0);
  const before = f.reads.length;
  const ticket = await f.ticket();
  f.room.atualizadaEm++;
  assert.equal((await send(f.base, ticket)).status, 200);
  assert.equal(f.calls.length, 1);
  const checks = f.reads.slice(before).filter(read => read.name === "t3_thread_read");
  assert.equal(checks.length, 2);
  assert.ok(checks.every(({ args }) => args.threadId === id && !args.environmentId && args.limit === 1));
});

test("a refreshed linked route must still be reachable, writable, scoped and unexpired", async t => {
  const f = await fullConnection(t, true);
  for (const change of [{ status: "unreachable" }, { access: "read-only" }, { access: "full-access" },
    { expiresAt: "invalid" }, { expiresAt: new Date(0).toISOString() }, { environmentId: "moved" }]) {
    const ticket = await f.ticket();
    assert.ok(ticket);
    const original = { ...f.link };
    Object.assign(f.link, change);
    assert.equal((await send(f.base, ticket)).status, 409);
    Object.assign(f.link, original);
  }
  assert.equal(f.calls.length, 0);
  assert.equal((await send(f.base, await f.ticket())).status, 200);
  assert.equal(f.calls[0].target.environment, "branch");
  assert.equal(f.calls[0].target.session, id);
  assert.ok(f.reads.filter(r => r.name === "t3_thread_read" || r.name === "t3_project_list")
    .every(({ args }) => args.environmentId === "branch"));
});

test("disabling desktop access drops cached screens and discards an in-flight content response", async t => {
  const gate = Promise.withResolvers(), started = Promise.withResolvers();
  const room = { id, projeto: "proj", ambiente: "host", estado: "parado" };
  const world = { modo: "t3", salas: [room], ambientes: [{ id: "host", local: true }], projetos: [], provedores: [] };
  let level = "conteudo";
  const primary = { id: "t3", vivo: { atual: () => world }, restrict() { level = "resumo"; },
    async tela() {
      if (level === "resumo") return { nivel: level };
      started.resolve();
      await gate.promise;
      return { nivel: "conteudo", message: SECRET };
    } };
  const server = criarServidor({ porta: 0, tools: createTools({ primary, allowed: ["t3"] }),
    desktop: { connect: (_, port, stop) => stop("t3"), dispose() {} },
    prompts: createPrompts({ delivery: () => ({}), reviewTools: ["t3"] }) });
  const base = "http://127.0.0.1:" + await server.abrir();
  t.after(server.fechar);
  const pending = fetch(base + "/tela/" + id).then(json);
  await Promise.race([started.promise, pending.then(() => assert.fail("missing screen"))]);
  const off = await fetch(base + "/desktop/project", { method: "POST" });
  gate.resolve();
  assert.equal(off.status, 200);
  assert.doesNotMatch(JSON.stringify(await pending), new RegExp(SECRET));
  assert.deepEqual((await fetch(base + "/tela/" + id).then(json)).nivel, "resumo");
});

test("a cancellation reaches an in-flight T3 operation without retry", async t => {
  const started = Promise.withResolvers();
  const controller = new AbortController();
  let signal, sends = 0;
  const t3Send = createThreadSender({ token: "fake", prazoMs: 1200, async fetch(_, init) {
    const { method } = JSON.parse(init.body);
    if (method === "initialize") return Response.json({ result: {} });
    if (method === "notifications/initialized") return new Response(null, { status: 202 });
    sends++;
    signal = init.signal;
    started.resolve();
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
  } });
  const route = createDelivery({ allowed: ["t3"], env: {}, t3Send })({ tool: "t3", session: id, local: true });
  const request = route.send(message, "test", controller.signal);
  await started.promise;
  controller.abort();
  assert.equal(signal.aborted, true);
  await assert.rejects(request);
  await assert.rejects(route.send(message, "test2", controller.signal));
  assert.equal(sends, 1);
});

test("full T3 needs a separate delivery transport, including in a mixed picker", async t => {
  const root = temp(t);
  const file = join(root, "fictional");
  writeFileSync(file, "fictional-reader", { mode: 0o600 });
  const env = { T3_CAMPUS_TOKEN_FILE: file, T3_CAMPUS_URL: "http://127.0.0.1:1/mcp", HOME: root };
  const options = { quiet: true };
  const args = ["--tool", "t3", "--prompts", "t3", "--port", "0"];
  await assert.rejects(principal(args, env, options), /CAMPUS_T3_SEND_TOKEN_FILE/);
  await assert.rejects(principal(args, { ...env, CAMPUS_T3_SEND_TOKEN_FILE: file }, options), /separate/);
  const service = await principal(["--tools", "t3,pi", "--prompts", "t3,pi", "--port", "0"], env, options);
  t.after(service.close);
  const catalog = await fetch("http://127.0.0.1:" + service.port + "/tools.json").then(json);
  assert.deepEqual(catalog.reviewTools, ["pi"]);
});

test("screen polling cannot evict a reviewed prompt, extend its lifetime or change its route", async t => {
  const f = await fixture(t);
  const offer = (screen = id) => fetch(f.base + "/tela/" + id, { headers: { "X-Campus-Screen": screen } }).then(json).then(r => r.prompt);
  const first = await offer();
  const sibling = await offer(SESSION);
  assert.ok(first.ticket);
  assert.notEqual(first.ticket, sibling.ticket);
  for (let i = 0; i < 270; i++) {
    const active = await offer();
    assert.equal(active.ticket, first.ticket);
    assert.equal(active.expiresAt, first.expiresAt);
  }
  assert.equal((await send(f.base, sibling.ticket)).status, 200);
  assert.equal((await send(f.base, first.ticket)).status, 409);
  const busy = await offer();
  f.room.estado = "trabalhando";
  const queued = await offer();
  assert.notEqual(busy.ticket, queued.ticket);
  assert.match(queued.note, /queue/);
  f.room.estado = "parado";
  assert.equal((await send(f.base, busy.ticket)).status, 409);
  const last = await offer();
  f.clock.ms += 180000;
  const next = await offer();
  assert.notEqual(last.ticket, next.ticket);
  assert.equal(next.expiresAt, f.clock.ms + 180000);
  assert.equal((await send(f.base, last.ticket)).status, 409);
  assert.equal(f.calls.length, 1);
});
