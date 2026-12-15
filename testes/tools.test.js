import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, symlinkSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { zstdCompressSync } from "node:zlib";
import test from "node:test";
import { locate } from "../adaptadores/tools/locations.js";
import { findProgram } from "../adaptadores/tools/delivery.js";
import { projectSessions } from "../adaptadores/tools/normalize.js";
import { readTool } from "../adaptadores/tools/reader.js";
import { compor, validar } from "../nucleo/mundo.js";
import { criarLivro } from "../nucleo/registro.js";
import { TOOLS } from "../nucleo/tools.js";
import { dadosDoAndar } from "../pagina/mundo-para-cena.js";
import { sourcePath, toolAddress } from "../pagina/source.js";
import { fixtures, SECRET, SESSION, STAMP } from "../provas/app/tool-fixtures.mjs";
import { argumentos } from "../servidor/campus.mjs";
import { criarServidor } from "../servidor/http.js";
import { createTools, selection } from "../servidor/tools.js";

function setup(t) {
  const stores = fixtures();
  t.after(stores.close);
  return stores;
}
const ids = TOOLS.map((tool) => tool.id).filter((id) => id !== "t3");
const clean = (data) => assert.doesNotMatch(JSON.stringify(data), new RegExp(SECRET + "|/private|private-fleet|session-state|rollout_path|token_file|CAMPUS_ORCA|\\\\\\\\private", "i"));

test("all standalone tools share the world contract and exclude chat bodies, titles and raw paths", (t) => {
  const stores = setup(t);
  const expected = { codex: 71, claude: 1, pi: 1, copilot: 2, cursor: 1, antigravity: 2, opencode: 1, hermes: 1, orca: 1, emdash: 1, paseo: 1, dsh: 1 };
  assert.deepEqual(ids.toSorted(), Object.keys(expected).sort());
  for (const id of ids) {
    const result = readTool(id, { ...stores, now: STAMP });
    const archiveIndex = [];
    const world = compor(result.data, { livro: criarLivro(), agora: STAMP, archiveIndex });
    world.modo = id;
    for (const project of world.projetos.filter((p) => p.salas)) {
      const floor = dadosDoAndar(world, project.id);
      assert.ok(floor.provedores.every((rack) => world.provedores.some((p) => p.id === rack.id)), id);
      for (const room of floor.salas.filter((s) => !s.provedor)) {
        assert.equal(room.cabo, null);
        assert.equal(room.modelo, world.salas.find((s) => s.id === room.id).modelo);
      }
    }
    assert.deepEqual(validar(world), [], id);
    assert.equal(world.totais.threads, expected[id], id);
    assert.equal(archiveIndex.length + result.profiles.size, expected[id], id);
    assert.equal(world.totais.arquivo, archiveIndex.length);
    assert.ok(world.provedores.every((p) => !p.cota), "a local model is not a usage report");
    clean([world, archiveIndex, [...result.profiles]]);
  }
  assert.equal(readTool("claude", stores).data.projetos[0].nome, "Skyline");
  assert.equal(readTool("emdash", stores).data.projetos[0].nome, "Luna");
  assert.equal(readTool("paseo", stores).data.projetos[0].nome, "Orion");
  assert.equal(readTool("dsh", stores).data.projetos[0].nome, "Quasar");
  assert.equal(readTool("opencode", stores).data.provedores[0].modelos[0].id, "gpt-demo");
  assert.equal(readTool("cursor", stores).data.threads[0].modelo, null);
  assert.equal(readTool("orca", stores).data.threads[0].situacao, "parado");
  const [session] = readTool("hermes", stores).profiles.values();
  assert.equal(session.calls, 3);
  assert.equal(session.messages, 12);
  const agy = [...readTool("antigravity", stores).profiles.values()];
  assert.equal(agy.filter((p) => !!p.command).length, 1);
  assert.equal(agy.find((p) => p.steps === 2).command, "agy --conversation " + SESSION);
});

test("DeepSeek Harness discovers default and named profiles and reads the newest v4 header only", async (t) => {
  const stores = setup(t);
  const { home, write, path, lines } = stores;
  const session = "session-" + SESSION;
  const header = { type: "session", version: 4, id: session, cwd: "/private/Delta", createdAt: STAMP,
    isSeeded: false, delegationDepth: 0 };
  const location = "--demo--/" + session + "/session.v4.jsonl.zstd";
  const archive = zstdCompressSync(lines(header, { text: SECRET }));
  write(".dsh/sessions/" + location, archive);
  write("profile two/sessions/" + location, archive);
  write("local/sessions/--private--/one/session.v4.jsonl.zstd", archive);
  for (const env of [{ HOME: home }, { HOME: home, DSH_HOME: path("profile two") }, stores.env]) {
    const targets = new Map();
    const read = readTool("dsh", { env, home, targets });
    assert.equal(read.data.threads.length, 1);
    assert.equal(read.data.projetos[0].nome, "Delta");
    assert.equal([...targets.values()][0].session, session);
    clean([read.data, [...read.profiles]]);
  }
  // The background worker receives the named profile. Never substitute the default profile.
  rmSync(path(".dsh"), { recursive: true });
  const tools = createTools({ initial: "dsh", allowed: ["dsh"], home, env: { HOME: home, DSH_HOME: path("profile two") } });
  t.after(() => tools.close());
  const source = tools.source("dsh");
  assert.equal((await source.vivo.atual()).projetos[0].nome, "Delta");
  assert.equal(locate("dsh", { CAMPUS_DSH_SESSIONS: path("missing"), DSH_HOME: path("profile two") }, home), null);
  write("local/sessions/--private--/one/session.v5.jsonl", lines({ ...header, version: 5 }));
  assert.throws(() => readTool("dsh", stores), /unreadable/);
});

test("SQLite reads see the current WAL, preserve closed databases and handle different schemas", (t) => {
  const stores = setup(t);
  const path = stores.path(".codex/state_10.sqlite");
  const before = statSync(path).mtimeMs;
  const closed = readdirSync(stores.path(".codex"));
  assert.equal(readTool("codex", stores).data.threads.length, 71);
  assert.equal(statSync(path).mtimeMs, before);
  assert.deepEqual(readdirSync(stores.path(".codex")), closed);
  const writer = new DatabaseSync(path);
  try {
    writer.exec("PRAGMA journal_mode=WAL; INSERT INTO threads (id, cwd, updated_at) VALUES ('test-added','/private/Harbor',1720000000)");
    assert.ok(existsSync(path + "-wal"));
    assert.equal(readTool("codex", stores).data.threads.length, 72);
    writer.exec("BEGIN; DELETE FROM threads");
    assert.equal(readTool("codex", stores).data.threads.length, 72);
    writer.exec("ROLLBACK");
  } finally { writer.close(); }
  stores.db(".codex/state_11.sqlite", "CREATE TABLE unsupported(id TEXT)");
  assert.throws(() => readTool("codex", stores), /unsupported/);
  stores.db("local/sessions/.segments/sessions.sqlite", `CREATE TABLE sessions(session_id TEXT, header TEXT,
    created_at INTEGER GENERATED ALWAYS AS (json_extract(header, '$.createdAt')) VIRTUAL,
    cwd TEXT GENERATED ALWAYS AS (json_extract(header, '$.cwd')) VIRTUAL, last_opened_at INTEGER);
    INSERT INTO sessions VALUES ('entry', '{"createdAt":500000000,"cwd":"/private/Lake"}',501000000)`);
  assert.equal(readTool("dsh", stores).data.projetos[0].nome, "Lake");
});

test("torn JSONL, cache changes, symlinks, duplicate IDs and untrusted resume IDs", (t) => {
  const stores = setup(t);
  const cache = new Map();
  const read = () => readTool("claude", { ...stores, cache });
  const original = read();
  assert.equal(original.data.threads[0].situacao, "concluido");
  assert.deepEqual(read().data, original.data);
  const file = stores.write(".claude/projects/next/other.jsonl", stores.lines({ type: "user", cwd: "/private/Other", sessionId: "--unsafe;echo" }));
  stores.write(".claude/projects/next/incomplete.jsonl", "{");
  const second = read();
  assert.equal(second.skipped, 1);
  assert.equal(second.data.threads.length, 2);
  assert.equal([...second.profiles.values()].filter((s) => s.command).length, 1);
  clean(second.data);
  rmSync(file);
  if (process.platform !== "win32") {
    const other = stores.write("elsewhere/no.jsonl", stores.lines({ type: "user", sessionId: "forbidden" }));
    symlinkSync(other, stores.path(".claude/projects/next/symlink.jsonl"));
    symlinkSync(stores.path("elsewhere"), stores.path(".claude/projects/outside"));
  }
  assert.equal(read().data.threads.length, 1);
  assert.equal(cache.size, 1);
  const result = projectSessions("pi", { rows: [
    { id: "hello1234", model: "alpha", updated: STAMP }, { id: "hello1234", model: "beta", updated: STAMP - 3 },
  ] });
  assert.equal(result.data.threads.length, 1);
  assert.equal(result.data.threads[0].modelo, "alpha");
});

test("long paths and IDs remain distinct without exposing ancestor directories", () => {
  const prefix = "/private/" + "ancestor/".repeat(80);
  const { data, profiles } = projectSessions("pi", { rows: ["north", "south", "west"].map((side) =>
    ({ id: prefix + side, cwd: prefix + side + (side === "west" ? "/Bay" : "/Bridge") })) });
  assert.equal(data.threads.length, 3);
  assert.equal(new Set(data.threads.map((r) => r.projeto)).size, 3);
  assert.equal(new Set(data.projetos.map((p) => p.nome)).size, 3);
  assert.equal(data.projetos.filter((p) => /^Bridge · [0-9a-f]{4}$/.test(p.nome)).length, 2);
  assert.ok(data.projetos.some((p) => p.nome === "Bay"));
  assert.doesNotMatch(JSON.stringify(data), /private|ancestor|north|south|west/);
  assert.ok([...profiles.values()].every((p) => !p.command));
});

test("only explicit in-progress signals show activity and pending signals expire", (t) => {
  const s = setup(t);
  assert.equal(readTool("copilot", { ...s, now: STAMP + 3000 }).data.threads[0].situacao, "trabalhando");
  assert.ok(readTool("copilot", { ...s, now: STAMP + 120_000 }).data.threads.every((r) => r.situacao === "parado"));
  const env = { CODEX_HOME: s.path("custom") };
  const head = { type: "session_meta", payload: { id: SESSION, cwd: "/private/Tide", model_provider: "openai" } };
  const start = { type: "event_msg", payload: { type: "task_started" }, timestamp: STAMP };
  s.write("custom/sessions/2026/01/15/one.jsonl", s.lines(head, start));
  assert.equal(readTool("codex", { env, now: STAMP }).data.threads[0].situacao, "trabalhando");
  s.write("custom/sessions/2026/01/15/one.jsonl", s.lines(head, start, { type: "event_msg", payload: { type: "task_complete" } }));
  assert.equal(readTool("codex", { env, now: STAMP }).data.threads[0].situacao, "concluido");
});

test("standard locations and optional host overrides stay scoped to the server", (t) => {
  const s = setup(t);
  assert.equal(locate("emdash", {}, s.home, "linux").file, s.env.EMDASH_DB_FILE);
  const apple = s.write("Library/Application Support/emdash/emdash3.db", "");
  assert.equal(locate("emdash", {}, s.home, "darwin").file, apple);
  const pc = s.write("AppData/Roaming/emdash/emdash4.db", "");
  assert.equal(locate("emdash", {}, s.home, "win32").file, pc);
  const redirected = s.path("other");
  mkdirSync(redirected);
  assert.equal(locate("claude", { CLAUDE_CONFIG_DIR: redirected }, s.home), null);
  assert.equal(locate("../anything", {}, s.home), null);
  assert.ok(!locate("orca", { PATH: "." }, s.home));
});

test("Paseo keeps both layouts, current model and workspace identity without internal agents or launch settings", (t) => {
  const s = setup(t);
  const row = { id: "external", cwd: "/private/Orion", provider: "codex", workspaceId: "second",
    config: { model: "base", systemPrompt: SECRET }, launchEnv: { key: SECRET },
    runtimeInfo: { sessionId: SECRET, model: "runtime" }, attentionReason: "finished", updatedAt: STAMP };
  s.write(".paseo/agents/earlier.json", JSON.stringify(row));
  s.write(".paseo/agents/hidden.json", JSON.stringify({ ...row, id: "internal", internal: true }));
  const result = readTool("paseo", s);
  assert.equal(result.profiles.size, 2);
  assert.equal(result.data.projetos.length, 2);
  assert.equal(result.skipped, 0);
  assert.equal(result.data.threads.find((r) => r.modelo === "runtime").situacao, "concluido");
  clean([result.data, [...result.profiles]]);
});

test("Linux reads and sends with orca-ide and ignores the orca screen reader", { skip: process.platform === "win32" }, (t) => {
  const s = setup(t);
  const env = { PATH: s.path("bin") };
  const other = s.write("bin/orca", "#!/bin/sh\nexit 1\n");
  chmodSync(other, 0o755);
  assert.equal(locate("orca", env, s.home, "linux"), null);
  assert.equal(findProgram("orca", env, "linux"), null);
  const cli = s.write("server/bin/orca-ide", "#!/bin/sh\nexit 1\n");
  chmodSync(cli, 0o755);
  symlinkSync(cli, s.path("bin/orca-ide"));
  assert.equal(locate("orca", env, s.home, "linux").command, cli);
  assert.deepEqual(findProgram("orca", env, "linux"), [cli]);
  assert.equal(locate("orca", env, s.home, "darwin").command, other);
  assert.deepEqual(findProgram("orca", env, "darwin"), [other]);
});

test("Orca's read-only command has fixed arguments, never a shell and never receives API keys", { skip: process.platform === "win32" }, (t) => {
  const s = setup(t);
  const file = s.write("cli/with spaces/orca", `#!/bin/sh
[ "$*" = "worktree ps --json" ] || exit 2
[ -z "$FAKE_CREDENTIAL" ] || exit 3
printf '%s' '{"result":{"worktrees":[{"worktreeId":"w","repo":"Atlas","agents":[{"state":"working","paneKey":"one","agentType":"codex","prompt":"${SECRET}"},{"state":"done","orcaSessionId":"chat-one","structuredHostOwned":true,"lastAssistantMessage":"${SECRET}"},{"state":"done","orcaSessionId":"terminal-two"}]}]}}'
`);
  chmodSync(file, 0o700);
  const targets = new Map();
  const result = readTool("orca", { home: s.home, targets, env: { CAMPUS_ORCA_BIN: file, FAKE_CREDENTIAL: SECRET } });
  assert.equal(result.data.threads[0].situacao, "trabalhando");
  assert.deepEqual([...targets.values()].filter((x) => x.kind === "Chat").map((x) => x.agent), ["chat-one"]);
  clean(result.data);
});

test("CLI keeps demos disconnected and requires a host allowlist before exposing local tools", () => {
  assert.equal(argumentos(["--t3-project=./demo"]).t3Project, "./demo");
  assert.throws(() => argumentos(["--t3-project="]));
  assert.deepEqual(selection(argumentos(["--tool=codex"])), { initial: "codex", allowed: ["codex"], t3: false });
  assert.deepEqual(selection(argumentos(["--tool=codex"], { T3_CAMPUS_TOOLS: "all" })).allowed, ["codex"]);
  assert.deepEqual(selection(argumentos(["--tools", "claude,codex,claude"])).allowed, ["claude", "codex"]);
  assert.deepEqual(selection(argumentos(["--demo"], { T3_CAMPUS_TOOLS: "all" })).allowed, []);
  assert.deepEqual(selection(argumentos(["--allow-host", "private.invalid"])).allowed, ["t3"]);
  assert.ok(!selection(argumentos([])).allowed.includes("orca"));
  assert.ok(selection(argumentos(["--tools=all"])).allowed.includes("orca"));
  assert.throws(() => argumentos(["--tools", "t3,", "--tool", "t3"]));
  assert.throws(() => argumentos(["--tool", "constructor"]));
  assert.throws(() => argumentos(["--demo", "--tool=pi"]));
  assert.throws(() => argumentos(["--tool=pi", "--tools=codex"]));
  assert.throws(() => argumentos(["--tools=../file"]));
  assert.equal(sourcePath("/archive", "?mode=flight&tool=pi"), "/archive?tool=pi");
  assert.equal(sourcePath("/eventos", "?tool=pi&tool=t3"), "/eventos?tool=invalid");
  assert.equal(toolAddress("https://example.invalid/?mode=flight&tool=pi&pack=orbital&view=archive#room", "codex"),
    "https://example.invalid/?mode=flight&tool=codex&pack=orbital");
});

test("profile links, unsafe sidecars and live rollback journals cannot redirect a read", (t) => {
  const s = setup(t);
  const db = s.path(".codex/state_10.sqlite");
  const journal = s.write(".codex/state_10.sqlite-journal", "writer");
  assert.throws(() => readTool("codex", s), /busy/);
  rmSync(journal);
  const writer = new DatabaseSync(db);
  writer.exec("PRAGMA journal_mode=PERSIST; UPDATE threads SET model='gpt-next'");
  writer.close();
  assert.ok(statSync(journal).size > 0);
  const saved = statSync(journal).mtimeMs;
  assert.equal(readTool("codex", s).data.threads[0].modelo, "gpt-next");
  assert.equal(statSync(journal).mtimeMs, saved);
  rmSync(journal);
  if (process.platform !== "win32") {
    const target = s.write("closed/index", "");
    for (const name of ["-wal", "-shm", "-journal"]) {
      symlinkSync(target, db + name);
      assert.throws(() => readTool("codex", s), /unavailable/);
      rmSync(db + name);
    }
    const link = s.path("linked");
    symlinkSync(s.path(".claude"), link);
    assert.equal(locate("claude", { CLAUDE_CONFIG_DIR: link }, s.home), null);
  }
  assert.equal(readTool("codex", s).data.threads.length, 71);
});

test("large headers are bounded, malformed IDs never become shell hints and the map keeps its budget", (t) => {
  const s = setup(t);
  const head = { type: "session_meta", payload: { id: SESSION, cwd: "/private/Tide", instructions: SECRET.repeat(6000) } };
  s.write("extended/sessions/2026/01/09/start.jsonl", s.lines(head, { type: "event_msg", payload: { type: "task_complete" } }));
  const result = readTool("codex", { home: s.home, env: { CODEX_HOME: s.path("extended") } });
  assert.equal(result.data.threads[0].situacao, "concluido");
  clean(result.data);
  head.payload.instructions = SECRET.repeat(10_000);
  s.write("extended/sessions/2026/01/09/start.jsonl", s.lines(head));
  assert.throws(() => readTool("codex", { home: s.home, env: { CODEX_HOME: s.path("extended") } }), /unreadable/);
  const rows = Array.from({ length: 144 }, (_, i) => ({
    id: "running-" + i, project: "Floor-" + (i % 4), state: "running", live: true, updated: STAMP - i,
    model: "constructor", provider: "hasOwnProperty",
  }));
  const projected = projectSessions("codex", { rows });
  assert.equal(projected.profiles.size, 36);
  assert.equal(projected.data.threads.filter((x) => x.history?.running && !x.history.archived).length, 108);
  assert.equal(projected.data.provedores.length, 0);
  assert.ok(projected.data.threads.every((x) => !x.modelo));
  const oneFloor = projectSessions("codex", { rows: rows.map((row) => ({ ...row, project: "Lab" })) });
  assert.equal(oneFloor.profiles.size, 12);
  const unsafe = projectSessions("codex", { rows: ["foo123\n", "github_pat_test", "ghu_test", "--invalid"]
    .map((id) => ({ id, provider: "sk-test", updated: { toString: null } })) });
  assert.ok([...unsafe.profiles.values()].every((p) => !p.command && !p.provider && !p.updated));
});

test("parallel browsers isolate worlds, screens, history and SSE, reject disabled IDs and never use a fallback", async (t) => {
  const stores = setup(t);
  const tools = createTools({ ...stores, initial: "codex", allowed: ids.filter((id) => id !== "dsh") });
  const server = criarServidor({ tools, porta: 0, provas: false });
  const base = "http://127.0.0.1:" + await server.abrir();
  t.after(() => server.fechar());
  const get = async (url) => {
    const response = await fetch(base + url);
    assert.equal(response.status, 200, url);
    const data = await response.json();
    clean(data);
    return data;
  };
  const catalog = await get("/tools.json");
  for (const endpoint of ["/tools.json", "/mundo", "/archive", "/eventos", "/tela/one"]) {
    for (const site of ["same-site", "cross-site"]) {
      const external = await fetch(base + endpoint, { headers: { "Sec-Fetch-Site": site } });
      assert.equal(external.status, 403);
    }
  }
  assert.equal(catalog.defaultId, "codex");
  assert.equal(catalog.tools.find((x) => x.id === "t3").state, "disabled");
  assert.equal(catalog.tools.find((x) => x.id === "dsh").state, "disabled");
  const [first, second] = await Promise.all([get("/mundo"), get("/mundo?tool=claude")]);
  assert.equal(first.modo, "codex");
  assert.equal(second.modo, "claude");
  assert.equal(first.salas.length, 12);
  const one = first.salas[0].id, two = second.salas[0].id;
  const [oneScreen, twoScreen] = await Promise.all([get("/tela/" + one), get("/tela/" + two + "?tool=claude")]);
  assert.equal(oneScreen.session.tool, "codex");
  assert.equal(twoScreen.session.tool, "claude");
  assert.equal(oneScreen.session.project, "Atlas");
  assert.equal(twoScreen.session.project, "Skyline");
  assert.equal((await fetch(base + "/tela/" + one + "?tool=claude")).status, 404);
  assert.equal((await fetch(base + "/tela/" + two + "?tool=codex")).status, 404);
  assert.equal((await get("/archive")).length, 59);
  assert.equal((await get("/archive?tool=claude")).length, 0);
  assert.equal((await fetch(base + "/mundo?tool=pi", { method: "HEAD" })).status, 200);
  for (const path of ["/mundo", "/archive", "/eventos", "/tela/" + one]) {
    for (const id of ["", "t3", "unknown", "dsh", "__proto__", "..%2Foutside"]) {
      assert.equal((await fetch(base + path + "?tool=" + id)).status, 404);
    }
    assert.equal((await fetch(base + path + "?tool=claude&tool=codex")).status, 400);
  }
  await Promise.all(["codex", "claude"].map(async (id) => {
    const stream = await fetch(base + "/eventos?tool=" + id);
    const reader = stream.body.getReader();
    try {
      let frames = "";
      while (!frames.includes("\n\n")) {
        const { value, done } = await reader.read();
        assert.ok(!done);
        frames += new TextDecoder().decode(value);
      }
      const world = JSON.parse(frames.split("\ndata: ")[1].split("\n")[0]).mundo;
      assert.equal(world.modo, id);
      clean(world);
    } finally { await reader.cancel(); }
  }));
  assert.equal((await get("/mundo")).modo, "codex");
  assert.equal((await fetch(base + "/adaptadores/tools/reader.js")).status, 404);
});

test("missing and damaged stores recover on refresh without exposing their path or the previous source", async (t) => {
  const stores = setup(t);
  const missing = stores.path("not-there/" + SECRET + "/agent");
  const tools = createTools({ ...stores, initial: "pi", allowed: ["pi"], env: { PI_CODING_AGENT_SESSION_DIR: missing } });
  t.after(() => tools.close());
  const source = tools.source();
  assert.equal(tools.list().tools.find((x) => x.id === "pi").state, "missing");
  const before = await source.vivo.atual();
  assert.equal(before.modo, "pi");
  assert.equal(before.fontes[0].estado, "em-obras");
  clean(before);
  stores.write("not-there/" + SECRET + "/agent/project/one.jsonl", "invalid");
  assert.equal((await source.vivo.atualizar()).fontes[0].estado, "em-obras");
  stores.write("not-there/" + SECRET + "/agent/project/one.jsonl", stores.lines({ type: "session", id: SESSION, cwd: "/private/Atlas" }));
  const after = await source.vivo.atualizar();
  assert.equal(after.salas.length, 1);
  assert.equal(after.fontes[0].estado, "ok");
  clean(after);
});
