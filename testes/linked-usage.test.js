import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { extrairDoCache, RITMO_MS } from "../adaptadores/t3/cota-cache.js";
import { withLinkedUsage } from "../adaptadores/t3/linked-usage.js";
import { discoverLinks, prefixo } from "../adaptadores/t3/vinculados.js";
import { localEnvironment } from "../adaptadores/t3/adaptadores.js";
import { compararUso, nomeDoCentro, otherReports } from "../nucleo/uso.js";
import { validar } from "../nucleo/mundo.js";
import { criarLivro } from "../nucleo/registro.js";
import { criarMundoVivo } from "../servidor/mundo-vivo.js";

const now = Date.UTC(2026, 10, 1);
const weekly = (label, usedPercent) => ({
  id: label, kind: "weekly", label, usedPercent, resetsAt: new Date(now + 86400000).toISOString(),
});
const snapshot = (weeklyUsed = 84, fableUsed = 92) => ({
  instanceId: "claudeAgent", enabled: true, installed: true, status: "ready", auth: { status: "authenticated" },
  usageLimits: { windows: [weekly("Weekly", weeklyUsed), weekly("Weekly · Fable", fableUsed)], resetCredits: { availableCount: 2 } },
});
const environment = (id, props = {}) => ({ id, nome: id, local: id === "desk", alcancavel: true, ...props });
const source = {
  async chamar(method, { environmentId }) {
    const reply = { environmentId };
    if (method === "orchestrator_capabilities") return { ...reply, providers: [
      { providerInstanceId: "claudeAgent", driverKind: "claudeAgent", displayName: "Claude", models: [] },
    ] };
    if (method === "t3_project_list") return { ...reply, projects: [] };
    if (method === "t3_thread_list") return { ...reply, threads: [] };
    if (method === "list_thread_pull_requests") return { ...reply, pullRequests: [] };
    if (method === "list_scheduled_tasks") return { ...reply, tasks: [] };
    throw new Error("unexpected call: " + method);
  },
};

test("the remote reader emits the allowlist only and ignores symlinks, folders and partial caches", (t) => {
  const home = mkdtempSync(join(tmpdir(), "campus-reader-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const dir = join(home, ".t3", "caches");
  mkdirSync(join(dir, "nested"), { recursive: true });
  const raw = snapshot();
  raw.auth.email = "PRIVATE";
  raw.auth.workspaceId = "PRIVATE";
  raw.displayName = raw.continuation = raw.usageLimits.message = "PRIVATE";
  raw.usageLimits.windows[0].account = "PRIVATE";
  raw.usageLimits.resetCredits.private = "PRIVATE";
  const put = (file, value) => writeFileSync(join(dir, file), JSON.stringify(value));
  put("provider.json", raw);
  put("unexpected.json", { instanceId: "unknown", status: "PRIVATE", auth: { status: "PRIVATE" },
    usageLimits: { windows: [{ kind: "PRIVATE", resetsAt: "PRIVATE", usedPercent: 15 }] } });
  put(".hidden.json", raw);
  put("nested/not-read.json", raw);
  put("old.bak", raw);
  put("not-provider.json", { instanceId: "../invalid" });
  put("oversized.json", { ...raw, extra: "x".repeat(1024 * 1024) });
  writeFileSync(join(dir, "partial.json"), "{");
  if (process.platform !== "win32") symlinkSync(join(dir, "provider.json"), join(dir, "copy.json"));
  const probe = fileURLToPath(new URL("../adaptadores/t3/usage-snapshot.mjs", import.meta.url));
  const result = execFileSync(process.execPath, [probe], {
    encoding: "utf8", env: { HOME: home, USERPROFILE: home, SystemRoot: process.env.SystemRoot },
  });
  assert.ok(!result.includes("PRIVATE"));
  assert.deepEqual(JSON.parse(result), [snapshot(), { instanceId: "unknown", auth: {},
    usageLimits: { windows: [{ usedPercent: 15 }], resetCredits: {} } }]);
});

test("only mapped, connected, unexpired remote environments are read and results stay scoped", async () => {
  for (const invalid of ["", "x=-oHostName=bad", "x=host;echo", "x=a,x=b", "x=user@host", "x=a b", "x=../../spy"]) {
    assert.throws(() => withLinkedUsage(invalid), /T3_CAMPUS_USAGE_SSH/);
  }
  const calls = [];
  const adapter = withLinkedUsage("desk=home,west=laptop,east=studio,old=expired,off=offline", async (host) => {
    calls.push(host);
    if (host === "studio") throw new Error("PRIVATE");
    return [snapshot(), snapshot(0, 0), { instanceId: "orphan" }];
  });
  const active = [environment("desk"), environment("west"), environment("east"), environment("unmapped"),
    environment("off", { alcancavel: false }), environment("old", { vinculo: { expiraEm: now } })];
  const read = (agora, ambientes = active) => adapter.ler(source, { pedacos: { ambientes }, agora });
  const first = await read(now);
  assert.deepEqual(calls.sort(), ["laptop", "studio"]);
  assert.equal(first.provedores.length, 3);
  assert.ok(!JSON.stringify(first).includes("PRIVATE"));
  assert.deepEqual(first.cotas, [{ ...extrairDoCache(snapshot()), conta: null, provedor: prefixo("west") + "claudeAgent" }]);
  await read(now + RITMO_MS - 1);
  assert.equal(calls.length, 2);
  await read(now + RITMO_MS);
  assert.equal(calls.length, 4);
  assert.deepEqual((await read(now + RITMO_MS + 1, [environment("desk")])).cotas, []);
  await read(now + RITMO_MS + 2);
  assert.equal(calls.length, 6, "a removed link cannot reuse data when reconnected");
});

test("linked and local refreshes keep independent weekly and named limits without claiming the same account", async () => {
  let clock = now, reads = 0, failed = false, signedOut = false;
  const linked = withLinkedUsage("west=laptop,east=studio", async (host) => {
    reads++;
    if (failed) throw new Error("connection failed");
    if (signedOut) return [{ instanceId: "claudeAgent", auth: { status: "signed_out" }, usageLimits: { windows: [] } }];
    return [host === "laptop" ? snapshot() : snapshot(73, 65)];
  });
  const local = { id: "ambientes", sondar: async () => ({ ok: true }), ler: async () => ({
    ambientes: ["desk", "west", "east"].map((id) => environment(id)),
    provedores: [{ id: "claudeAgent", nome: "claude_studio", origem: "Claude", ambiente: "desk", modelos: [] }],
  }) };
  let current = { ...snapshot(), usageLimits: { windows: [] } };
  const usage = { id: "cota", porInstancia: true, sobDemanda: true, ler: async () => {
    if (!current) throw new Error("local cache unavailable");
    return { cotas: [extrairDoCache(current)] };
  } };
  const live = criarMundoVivo({ adaptadores: [local, linked, usage], fonte: source, livro: criarLivro(), relogio: () => clock });
  const world = await live.atual();
  assert.deepEqual(validar(world), []);
  const desktop = world.provedores.find((p) => p.ambiente === "desk");
  assert.equal(nomeDoCentro(desktop), "Claude");
  assert.equal(desktop.cota, null);
  const rows = compararUso(world).medidas;
  const others = otherReports(desktop, rows);
  assert.deepEqual(others.map((row) => row.maquina.id), ["west", "east"]);
  assert.deepEqual(others[0].grupos.map((g) => [g.atual.rotulo, Math.round((1 - g.atual.usado) * 100)]),
    [["Weekly", 16], ["Weekly · Fable", 8]]);
  assert.equal(others[0].atual.usado, .92, "ranking still uses the most constrained limit");
  assert.equal(others[1].atual.usado, .73);
  assert.equal(others[0].atual.creditos, 2);
  assert.deepEqual(otherReports({ ...desktop, origem: "Codex" }, rows), []);
  assert.deepEqual(compararUso(world, { ambiente: "desk" }).medidas, []);
  current = snapshot(32, 12);
  clock++;
  await live.conferirCota();
  assert.equal(reads, 2);
  const fresh = compararUso(live.mundo).medidas;
  assert.deepEqual(fresh.map((r) => [r.maquina.id, r.atual.usado]), [["west", .92], ["east", .73], ["desk", .32]]);
  assert.ok(fresh.every((r) => r.janelas.length === 2));
  failed = true;
  clock += RITMO_MS;
  const outage = await live.atualizar();
  assert.equal(reads, 4);
  assert.deepEqual(compararUso(outage).medidas.map((r) => r.maquina.id), ["desk"]);
  assert.equal(outage.provedores.filter((p) => p.cota?.anteriorEm).length, 2);
  failed = false;
  clock += RITMO_MS;
  assert.equal(compararUso(await live.atualizar()).medidas.length, 3);
  // A successful empty report takes precedence even when another source fails.
  signedOut = true;
  current = null;
  clock += RITMO_MS;
  const changed = await live.atualizar();
  assert.ok(changed.provedores.filter((p) => p.ambiente !== "desk").every((p) => !p.cota));
  assert.equal(changed.provedores.filter((p) => p.cota?.anteriorEm).length, 1);
  signedOut = false;
  current = snapshot();
  clock += 86400000;
  assert.deepEqual(compararUso(await live.atualizar()).medidas, []);
});

test("the first visitor gets fresh local rooms while slow links load without replacing the shared world", { timeout: 3000 }, async () => {
  const gate = Promise.withResolvers(), initial = Promise.withResolvers();
  let clock = now, discoveries = 0, snapshots = 0, localReads = 0;
  const fixture = { async chamar(method, args) {
    if (method === "t3_environment_read") return { environmentId: args.environmentId ?? "desk" };
    if (method === "t3_environment_links") {
      discoveries++;
      await gate.promise;
      return { links: ["desk", "west", "offline"].map((id) => ({
        environmentId: id, status: id === "offline" ? "unreachable" : "reachable",
      })) };
    }
    return source.chamar(method, args);
  } };
  const linked = discoverLinks(withLinkedUsage("west=laptop,offline=away", async (alias) => {
    snapshots++;
    assert.equal(alias, "laptop");
    return [snapshot()];
  }));
  const tasks = { id: "threads", sondar: async () => ({ ok: true }), ler: async () => {
    localReads++;
    return {
      projetos: [{ id: "floor", ambiente: "desk", nome: "Starlight" }],
      threads: [{ id: "one", nome: "Station log", projeto: "floor", ambiente: "desk", situacao: "trabalhando" }],
      provedores: [{ id: "claudeAgent", ambiente: "desk", nome: "Claude", origem: "Claude", modelos: [] }],
    };
  } };
  let current = snapshot(11, 22);
  const cache = { id: "cota", sobDemanda: true, porInstancia: true, ler: async () => ({ cotas: [extrairDoCache(current)] }) };
  const book = criarLivro();
  book.vaga("buildings", "reserved");
  const previous = book.exportar({ markSaved: false });
  const live = criarMundoVivo({ adaptadores: [localEnvironment, tasks, linked, cache],
    fonte: fixture, livro: book, relogio: () => clock });
  const messages = [];
  const stop = live.ouvir((m) => messages.push(m));
  try {
    const first = live.atual(initial.resolve);
    const local = await initial.promise;
    assert.deepEqual(validar(local), []);
    assert.ok(local.loadingLinked);
    assert.deepEqual(local.ambientes.map((a) => a.id), ["desk"]);
    assert.equal(local.salas[0].id, "one");
    assert.equal(compararUso(local).medidas[0].atual.usado, .22);
    assert.ok(book.sujo);
    assert.deepEqual(book.exportar({ markSaved: false }), previous);
    assert.equal(live.mundo, null);
    assert.equal(live.leituras, 0);
    assert.equal(messages.length, 0);
    const seen = [];
    const second = live.atual((w) => seen.push(w));
    assert.deepEqual(seen, [local]);
    current = snapshot(31, 42);
    gate.resolve();
    const world = await first;
    assert.equal(await second, world);
    assert.equal(messages.length, 1);
    assert.equal(live.leituras, 1);
    assert.deepEqual(world.ambientes.map((a) => a.id), ["desk", "west", "offline"]);
    assert.deepEqual(compararUso(world).medidas.map((r) => r.atual.usado), [.92, .42]);
    assert.equal(world.salas[0].vaga, local.salas[0].vaga);
    assert.ok(!world.loadingLinked);
    assert.equal(localReads, 1);
    await live.atual((w) => seen.push(w));
    assert.deepEqual(seen, [local], "a fresh complete world never shows a local-only preview");
    clock += 11000;
    await live.atualizar();
    assert.deepEqual([discoveries, snapshots, localReads], [1, 1, 2]);
  } finally {
    gate.resolve();
    stop();
  }
});
