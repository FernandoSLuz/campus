import contract from "./snapshot-v1.schema.json" with { type: "json" };

const schema = structuredClone(contract);
const utf8 = new TextEncoder();
export const SNAPSHOT_VERSION = schema.properties.version.const;
export const MAX_BYTES = 1024 * 1024;
const MAX_VISIBLE = 128;
const patterns = new Map();

export class SnapshotError extends Error {
  constructor(path, reason) {
    super(`${path}: ${reason}`);
    this.name = "SnapshotError";
    this.path = path;
  }
}

function fail(path, reason) {
  throw new SnapshotError(path, reason);
}

// Read only own data properties. Don't run a host's getters, toJSON hooks
// or accessors while copying the fields we accept into the viewer.
function field(object, key, path) {
  const desc = Object.getOwnPropertyDescriptor(object, key);
  if (!desc?.enumerable || !Object.hasOwn(desc, "value")) fail(path, "expected a plain JSON value");
  return desc.value;
}

// Just the closed set of keywords used by the bundled schema. The contract
// comes from the package, never from a field in an incoming workspace.
function copy(value, rule, path) {
  if (rule.$ref) rule = schema.$defs[rule.$ref.slice("#/$defs/".length)];
  if (rule.const !== undefined) {
    if (value !== rule.const) fail(path, `expected snapshot version ${rule.const}`);
  } else if (rule.enum) {
    if (!rule.enum.includes(value)) fail(path, `expected one of ${rule.enum.join(", ")}`);
  } else if (rule.type === "object") {
    if (!value || typeof value !== "object" || ![null, Object.prototype].includes(Object.getPrototypeOf(value))) {
      fail(path, "expected a plain object");
    }
    // Read in schema order so a future version always gets a version
    // diagnostic before we apply v1's other required fields.
    const result = {};
    let present = 0;
    for (const [key, property] of Object.entries(rule.properties)) {
      const here = `${path}.${key}`;
      const required = rule.required.includes(key);
      if (Object.hasOwn(value, key)) {
        present++;
        const item = field(value, key, here);
        // JavaScript optional properties can be explicitly undefined.
        if (item !== undefined || required) result[key] = copy(item, property, here);
      } else if (required) fail(here, "required");
    }
    if (Reflect.ownKeys(value).length !== present) {
      fail(path, `unknown field. Allowed fields are ${Object.keys(rule.properties).join(", ")}`);
    }
    return result;
  } else if (rule.type === "array") {
    const min = rule.minItems ?? 0;
    if (!Array.isArray(value) || value.length < min || value.length > rule.maxItems) {
      fail(path, `expected an array of ${min}–${rule.maxItems} items`);
    }
    const result = [];
    for (let i = 0; i < value.length; i++) {
      const here = `${path}[${i}]`;
      result.push(copy(field(value, i, here), rule.items, here));
    }
    if (Reflect.ownKeys(value).length !== value.length + 1) fail(path, "unexpected array property");
    return result;
  } else if (rule.type === "string") {
    if (!patterns.has(rule.pattern)) patterns.set(rule.pattern, new RegExp(rule.pattern, "u"));
    if (typeof value !== "string" || value.length > 2 * rule.maxLength || Array.from(value).length > rule.maxLength ||
        /[\p{Cc}\p{Cs}\u2028-\u202e\u2066-\u2069]/u.test(value) || !patterns.get(rule.pattern).test(value)) {
      fail(path, rule.pattern.startsWith("^") ? `expected an opaque ID up to ${rule.maxLength} characters (letters, numbers, . _ : -)`
        : `expected a nonblank single line up to ${rule.maxLength} characters`);
    }
  } else if (rule.type === "number" || rule.type === "integer") {
    if (!Number.isFinite(value) || (rule.type === "integer" && !Number.isInteger(value)) ||
        value < rule.minimum || value > rule.maximum) {
      fail(path, `expected ${rule.type} between ${rule.minimum} and ${rule.maximum}`);
    }
  } else throw new Error("Unsupported bundled schema rule");
  return value;
}

function index(records, path) {
  const map = new Map();
  for (const [i, row] of records.entries()) {
    if (map.has(row.id)) fail(`${path}[${i}].id`, "duplicate ID");
    map.set(row.id, row);
  }
  return map;
}

function resolve(map, id, path) {
  if (id === undefined && map.size === 1) return map.values().next().value;
  if (!map.has(id)) fail(path, id === undefined ? "required unless exactly one target exists" : "unknown ID");
  return map.get(id);
}

// Resolve defaults on a detached copy. Never infer a provider, activity,
// usage or time from a title, a missing field or earlier host data.
export function prepareSnapshot(input) {
  const snapshot = copy(input, schema, "$");
  const serialized = JSON.stringify(snapshot);
  if (utf8.encode(serialized).length > MAX_BYTES) fail("$", "snapshot exceeds 1 MiB");
  const { name = "Workspace", environments = [{ id: "local", name }], providers = [], sessions } = snapshot;
  const projects = snapshot.projects ?? (environments.length === 1 ? [{ id: "main", name: "Sessions" }] : []);
  const env = index(environments, "$.environments");
  const project = index(projects, "$.projects");
  const provider = index(providers, "$.providers");
  const session = index(sessions, "$.sessions");
  const environmentOf = (row, path) => resolve(env, row.environmentId, path + ".environmentId").id;
  const projectEnv = new Map(projects.map((row, i) => [row.id, environmentOf(row, `$.projects[${i}]`)]));
  const providerEnv = new Map(providers.map((row, i) => {
    index(row.limits ?? [], `$.providers[${i}].limits`);
    return [row.id, environmentOf(row, `$.providers[${i}]`)];
  }));
  const sessionProject = new Map(sessions.map((row, i) =>
    [row.id, resolve(project, row.projectId, `$.sessions[${i}].projectId`).id]));
  let visible = 0;
  for (const [i, row] of sessions.entries()) {
    const at = `$.sessions[${i}]`;
    const projectId = sessionProject.get(row.id);
    if (row.status !== "archived" && ++visible > MAX_VISIBLE) fail("$.sessions", `at most ${MAX_VISIBLE} non-archived sessions`);
    if (row.providerId !== undefined) {
      resolve(provider, row.providerId, at + ".providerId");
      if (providerEnv.get(row.providerId) !== projectEnv.get(projectId)) fail(at + ".providerId", "provider belongs to another environment");
    }
    if (row.model && Object.hasOwn(Object.prototype, row.model)) fail(at + ".model", "reserved model name");
    if (row.status !== "running") {
      for (const key of ["activity", "tokensPerSecond"]) if (Object.hasOwn(row, key)) fail(at + "." + key, "only available while running");
    }
    if (row.parentId !== undefined) {
      if (row.status === "archived") fail(at + ".parentId", "archived sessions must be top-level");
      if (row.activity) fail(at + ".activity", "only top-level sessions have a tool station");
      const seen = new Set([row.id]);
      for (let item = row; item.parentId !== undefined;) {
        item = resolve(session, item.parentId, at + ".parentId");
        if (seen.has(item.id)) fail(at + ".parentId", "cycle in session parents");
        if (sessionProject.get(item.id) !== projectId || item.status === "archived") fail(at + ".parentId", "expected a non-archived parent in the same project");
        if (seen.size > 32) fail(at + ".parentId", "at most 32 levels of parents");
        seen.add(item.id);
      }
    }
  }
  return { snapshot, serialized, name, environments, projects, providers, sessions, projectEnv, providerEnv, sessionProject };
}

/** Return a detached v1 value, or throw SnapshotError without echoing any supplied data. */
export function validateSnapshot(input) {
  return prepareSnapshot(input).snapshot;
}

export function parseBytes(bytes) {
  if (bytes.length > MAX_BYTES) fail("$", "snapshot exceeds 1 MiB");
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    fail("$", "expected UTF-8 JSON");
  }
}
