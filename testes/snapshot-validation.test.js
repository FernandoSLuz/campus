import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateSnapshot, SnapshotError, SNAPSHOT_VERSION } from "campus/api";
import { MAX_BYTES, parseBytes } from "../api/validate.js";
import { TETO_DE_JANELAS } from "../nucleo/mundo.js";

const example = JSON.parse(readFileSync(new URL("../examples/snapshot/workspace.json", import.meta.url)));
const schema = JSON.parse(readFileSync(new URL(import.meta.resolve("campus/snapshot-v1.schema.json"))));
const session = { id: "room", title: "Draft" };
const workspace = { version: 1, sessions: [session] };
function invalid(input, path) {
  assert.throws(() => validateSnapshot(input), (err) => {
    assert.ok(err instanceof SnapshotError);
    assert.equal(err.path, path);
    assert.doesNotMatch(err.message, /not-for-logs|hidden-content/);
    return true;
  });
}
function badRoom(extra, key, partial = {}) {
  invalid({ ...workspace, ...partial, sessions: [{ ...session, ...extra }] }, "$.sessions[0]" + (key ? "." + key : ""));
}

test("the published schema covers the bundled snapshot and only supported validation rules", () => {
  assert.equal(SNAPSHOT_VERSION, 1);
  assert.equal(schema.properties.version.const, SNAPSHOT_VERSION);
  assert.ok(schema.$defs.provider.properties.limits.maxItems <= TETO_DE_JANELAS);
  const keywords = new Set(["$schema", "$defs", "title", "description", "type", "required", "properties",
    "additionalProperties", "minItems", "maxItems", "items", "pattern", "maxLength", "minimum", "maximum",
    "const", "$ref", "enum"]);
  function check(rule) {
    for (const key of Object.keys(rule)) assert.ok(keywords.has(key), "Implement schema keyword " + key);
    if (rule.$ref) assert.ok(schema.$defs[rule.$ref.slice("#/$defs/".length)]);
    if (rule.type === "object") assert.equal(rule.additionalProperties, false);
    if (rule.items) check(rule.items);
    for (const value of Object.values(rule.properties ?? {})) check(value);
  }
  check(schema);
  Object.values(schema.$defs).forEach(check);
  const copy = validateSnapshot(example);
  assert.deepEqual(copy, example);
  copy.providers[0].limits[0].usedPercent = 0;
  assert.equal(example.providers[0].limits[0].usedPercent, 84);
  for (const sessions of [[], [session]]) assert.deepEqual(validateSnapshot({ version: 1, sessions }), { version: 1, sessions });
});

test("reject malformed shapes, commands, content, unsupported versions and dangerous keys without echoing data", () => {
  for (const value of [null, false, [], 42, new Date(), "not-for-logs"]) invalid(value, "$");
  invalid({}, "$.version");
  invalid({ version: 1 }, "$.sessions");
  invalid({ future: [], version: 2 }, "$.version");
  for (const version of [2, null, "1", true, NaN, 1.2]) invalid({ ...workspace, version }, "$.version");
  for (const sessions of [false, {}, null, new Array(1001)]) invalid({ ...workspace, sessions }, "$.sessions");
  for (const sessions of [[null], [false], new Array(1), [[]], ["not-for-logs"]]) invalid({ ...workspace, sessions }, "$.sessions[0]");
  for (const key of ["token", "not-for-logs", "__proto__", "command", "content", "messages", "link", "path", "url"]) {
    badRoom({ [key]: "hidden-content" });
  }
  invalid({ ...workspace, [Symbol("not-for-logs")]: true }, "$");
  const withGetter = { version: 1, get sessions() { throw new Error("not-for-logs"); } };
  invalid(withGetter, "$.sessions");
  const cyclic = { ...workspace };
  cyclic.sessions = [cyclic];
  invalid(cyclic, "$.sessions[0].id");
  invalid({ ...workspace, toJSON() { throw new Error("not-for-logs"); } }, "$");
  for (const title of ["", " ".repeat(10), "\u202e", "\ud800", "ok\nbad", "🦋".repeat(181)]) badRoom({ title }, "title");
  for (const id of ["", "__proto__", "../x", "x?y", "not-for-logs/", "a".repeat(97), "🌱"]) badRoom({ id }, "id");
  for (const model of ["__proto__", "constructor", "toString"]) badRoom({ model }, "model");
  badRoom({ status: "not-for-logs" }, "status");
  badRoom({ updatedAt: "2026-01-01" }, "updatedAt");
  badRoom({ updatedAt: -1 }, "updatedAt");
  badRoom({ updatedAt: 42.5 }, "updatedAt");
  badRoom({ updatedAt: 253402300800000 }, "updatedAt");
  for (const title of ["🌱".repeat(180), "🗺️ Survey", "<img src=x onerror=alert(1)>"]) {
    const value = validateSnapshot({ version: 1, sessions: [{ ...session, title }] });
    assert.equal(value.sessions[0].title, title);
  }
});

test("resolve unambiguous targets only and prevent cross-environment mixing", () => {
  const env = [{ id: "north", name: "North" }, { id: "south", name: "South" }];
  const projects = env.map((e) => ({ ...e, environmentId: e.id }));
  const providers = [{ ...projects[1] }];
  const refs = { environments: env, projects, providers };
  invalid({ ...workspace, environments: [] }, "$.environments");
  for (const key of ["environments", "projects", "providers", "sessions"]) {
    invalid({ ...example, [key]: [example[key][0], example[key][0]] }, `$.${key}[1].id`);
  }
  invalid({ ...workspace, ...refs, projects: [env[0]] }, "$.projects[0].environmentId");
  invalid({ ...workspace, ...refs, providers: [env[0]] }, "$.providers[0].environmentId");
  invalid({ ...workspace, ...refs }, "$.sessions[0].projectId");
  badRoom({ projectId: "missing" }, "projectId");
  badRoom({ providerId: "missing" }, "providerId");
  badRoom({ projectId: "north", providerId: "south" }, "providerId", refs);
  badRoom({ parentId: "missing" }, "parentId");
  badRoom({ parentId: "room" }, "parentId");
  invalid({ version: 1, sessions: [
    { ...session, parentId: "child" }, { ...session, id: "child", parentId: "room" },
  ] }, "$.sessions[0].parentId");
  invalid({ version: 1, ...refs, sessions: [
    { ...session, projectId: "north" }, { ...session, id: "a", projectId: "south", parentId: "room" },
  ] }, "$.sessions[1].parentId");
  for (const [parent, child] of [["archived", "idle"], ["idle", "archived"]]) {
    invalid({ version: 1, sessions: [
      { ...session, status: parent }, { ...session, id: "a", parentId: "room", status: child },
    ] }, "$.sessions[1].parentId");
  }
  const chain = Array.from({ length: 34 }, (_, i) => ({
    id: String(i), title: "Work", ...(i ? { parentId: String(i - 1) } : {}),
  }));
  invalid({ version: 1, sessions: chain }, "$.sessions[33].parentId");
  validateSnapshot({ version: 1, sessions: chain.slice(0, 33) });
});

test("a reported limit is a percentage consumed and activity requires a running session", () => {
  const cap = { id: "week", label: "Week", usedPercent: 100 };
  const withLimits = (limits) => ({ ...workspace, providers: [{ id: "p", name: "One", limits }] });
  const path = "$.providers[0].limits";
  invalid(withLimits([cap, cap]), path + "[1].id");
  invalid(withLimits([null]), path + "[0]");
  invalid(withLimits([{ ...cap, key: "hidden-content" }]), path + "[0]");
  for (const usedPercent of [NaN, -1, 100.01, "16", Infinity]) {
    invalid(withLimits([{ ...cap, usedPercent }]), path + "[0].usedPercent");
  }
  for (const usedPercent of [0, 0.01, 100]) validateSnapshot(withLimits([{ ...cap, usedPercent }]));
  for (const tokensPerSecond of [Infinity, -1, "12", 10_000_001]) badRoom({ status: "running", tokensPerSecond }, "tokensPerSecond");
  badRoom({ tokensPerSecond: 0 }, "tokensPerSecond");
  badRoom({ activity: { type: "edit" } }, "activity");
  badRoom({ status: "running", activity: { type: "not-for-logs" } }, "activity.type");
  badRoom({ status: "running", activity: { type: "read", args: "not-for-logs" } }, "activity");
});

test("bounded JSON, strict UTF-8, render budget and history budget", () => {
  assert.throws(() => parseBytes(Buffer.alloc(MAX_BYTES + 1)), /1 MiB/);
  assert.throws(() => parseBytes(Buffer.from([34, 255, 34])), /UTF-8/);
  assert.throws(() => parseBytes(Buffer.from('{"s":"not-for-logs"')), (e) => e instanceof SnapshotError && !e.message.includes("not-for-logs"));
  const sessions = Array.from({ length: 1000 }, (_, i) => ({ ...session, id: String(i), status: i < 128 ? "running" : "archived" }));
  validateSnapshot({ version: 1, sessions });
  sessions[128].status = "idle";
  invalid({ version: 1, sessions }, "$.sessions");
});

test("omit undefined optional fields but never discard unknown keys or required values", () => {
  const row = { id:"s", title:"Work" };
  const input = { version:1, name:undefined, sessions:[{...row, model:undefined, activity:undefined}] };
  assert.deepEqual(validateSnapshot(input), {version:1, sessions:[row]});
  assert.throws(() => validateSnapshot({...input, extra:undefined}), /unknown field/);
  assert.throws(() => validateSnapshot({...input, sessions:[{id:undefined, title:"Work"}]}));
});
