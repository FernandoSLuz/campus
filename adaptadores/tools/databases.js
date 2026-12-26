import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { entries, info, json, MAX_ROWS, prefix, readFiles, sessionSample } from "./files.js";
import { join, relative, sep } from "node:path";
import { category, declaredTools, observations } from "./observations.js";

// A normal SQLite read of a closed WAL database can create a -wal and
// -shm. Use an immutable snapshot when closed. With a live WAL both files
// must already exist, otherwise retry on the next refresh.
export function query(path, read) {
  if (!info(path)?.isFile()) throw new Error("unavailable");
  const sidecar = (suffix) => info(path + suffix, { regular: true });
  const wal = sidecar("-wal"), shm = sidecar("-shm");
  const journal = sidecar("-journal");
  // PERSIST leaves a non-empty file after a commit with its header cleared.
  // Let SQLite acquire a shared lock for rollback mode. The immutable flag is
  // only needed to avoid creating sidecars on a closed WAL-mode database.
  if ((wal?.size && !shm) || (journal?.size && prefix(path + "-journal", 8) !== "\0".repeat(8))) throw new Error("busy");
  const closedWal = !wal?.size && prefix(path, 20).slice(18) === "\x02\x02";
  const url = pathToFileURL(path).href + (closedWal ? "?immutable=1" : "?mode=ro");
  const db = new DatabaseSync(url, { readOnly: true, timeout: 250 });
  try {
    db.exec("PRAGMA query_only = ON; PRAGMA trusted_schema = OFF; BEGIN");
    return read(db);
  } finally {
    db.close();
  }
}

// Identifiers come from fixed lists below. Optional columns become null on
// older releases. Never select a free-form transcript, title or settings.
export function columns(db, table, required) {
  const type = db.prepare("SELECT type FROM sqlite_schema WHERE name = ?").get(table)?.type;
  if (type !== "table") throw new Error("unsupported");
  const names = new Set(db.prepare(`PRAGMA table_info("${table}")`).all().map((field) => field.name));
  if (!required.every((key) => names.has(key))) throw new Error("unsupported");
  return names;
}
function select(db, table, keys, order, optional = [], parent) {
  const names = columns(db, table, keys);
  const fields = [...keys, ...optional.filter((key) => names.has(key))];
  // Apply the filter before the row limit so child sessions cannot evict their parent.
  const filter = parent && names.has(parent) ? ` WHERE ${parent} IS NULL` : "";
  return db.prepare(`SELECT ${fields.join(", ")} FROM ${table}${filter} ORDER BY ${order} DESC, id LIMIT ?`).all(MAX_ROWS + 1);
}

function optionalTable(db, name, required) {
  try { columns(db, name, required); return true; } catch { return false; }
}

function codex(db) {
  const indexed = select(db, "threads", ["id", "cwd", "updated_at"], "updated_at",
    ["created_at", "updated_at_ms", "created_at_ms", "model", "model_provider", "archived", "archived_at",
      "rollout_path", "reasoning_effort", "agent_nickname"]);
  const rows = indexed.map((row) => ({
    id: row.id, cwd: row.cwd, model: row.model, provider: row.model_provider,
    updated: row.updated_at_ms ?? row.updated_at, created: row.created_at_ms ?? row.created_at,
    archived: Boolean(row.archived || row.archived_at),
    ...(["minimal", "low", "medium", "high", "xhigh", "ultra", "max"].includes(row.reasoning_effort)
      && { effort: row.reasoning_effort }),
  }));
  const byId = new Map(rows.map((row) => [row.id, row]));
  if (optionalTable(db, "thread_spawn_edges", ["parent_thread_id", "child_thread_id"])) {
    const parents = new Map();
    for (const { parent, child } of db.prepare(`SELECT parent_thread_id AS parent, child_thread_id AS child
        FROM thread_spawn_edges LIMIT ?`).all(MAX_ROWS)) {
      if (child === parent || !byId.has(parent)) continue;
      parents.set(child, parents.has(child) && parents.get(child) !== parent ? null : parent);
    }
    for (const [i, row] of rows.entries()) {
      const parent = parents.get(row.id);
      if (!parent) continue;
      row.parentId = parent;
      const nick = indexed[i].agent_nickname;
      if (typeof nick === "string" && !/^(sk-|gh[pousr]_|github_pat_|bearer )/i.test(nick)
          && /^[\p{L}][\p{L}\p{M}\p{N}_ -]{0,31}$/u.test(nick)) row.agentName = nick;
    }
  }
  if (optionalTable(db, "thread_dynamic_tools", ["thread_id", "name"])) {
    for (const { thread_id, name } of db.prepare(`SELECT thread_id, name FROM thread_dynamic_tools
        WHERE length(name) BETWEEN 1 AND 200 LIMIT ?`).all(MAX_ROWS)) {
      const row = byId.get(thread_id);
      if (!row || row.archived) continue;
      const kind = category(name);
      row.available ??= [];
      if (!row.available.includes(kind)) row.available.push(kind);
    }
  }
  // Finish the read transaction before touching the filesystem. The private
  // index path is discarded before returning any row to the caller.
  return { rows, indexed };
}

// The index is untrusted. Accept only the known dated layout below this
// profile, with the exact thread UUID in both the name and session header.
// Nothing from a path, prompt, command or response is kept in a reading.
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
function rollout(dir, id, path) {
  if (!dir || typeof id !== "string" || !uuid.test(id) || typeof path !== "string" || path.length > 4096) return;
  const parts = relative(dir, path).split(sep);
  if (parts.length !== 5 || parts[0] !== "sessions" || !/^\d{4}$/.test(parts[1]) ||
      !/^\d\d$/.test(parts[2]) || !/^\d\d$/.test(parts[3]) || join(dir, ...parts) !== path ||
      !/^rollout-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-[a-f\d-]{36}\.jsonl$/i.test(parts[4]) ||
      !parts[4].endsWith("-" + id + ".jsonl")) return;
  if (!info(dir)?.isDirectory()) return;
  let current = dir;
  for (const name of parts.slice(0, -1)) {
    current = join(current, name);
    if (!info(current)?.isDirectory()) return;
  }
  return { id, path };
}

function attachActivity(rows, indexed, dir, cache) {
  const files = [];
  let considered = 0;
  for (const [i, row] of rows.entries()) {
    if (row.archived) continue;
    // Enough for the 36 rooms and their recent children, independent of
    // archive size. A failed sample never removes the underlying session.
    if (++considered > 64) break;
    try {
      const file = rollout(dir, row.id, indexed[i].rollout_path);
      if (file) files.push(file);
    } catch { /* moved or inaccessible profile */ }
  }
  try {
    const samples = readFiles(files, ({ id, path }) => {
      const { rows, recent } = sessionSample(path);
      if (rows[0]?.type !== "session_meta" || rows[0]?.payload?.id !== id) return false;
      return { id, ...declaredTools(rows[0].payload.dynamic_tools), ...observations("codex", recent, id) };
    }, cache);
    const byId = new Map(samples.rows.map((s) => [s.id, s]));
    for (const row of rows) {
      if (row.archived || !byId.has(row.id)) continue;
      const { available, ...signal } = byId.get(row.id);
      Object.assign(row, signal);
      if (available && !row.available) row.available = available;
    }
  } catch { cache.clear(); }
}

function opencode(db) {
  return select(db, "session", ["id", "directory", "time_updated"], "time_updated",
    ["model", "time_created", "time_archived"], "parent_id").map((row) => {
    const model = json(row.model);
    return { id: row.id, cwd: row.directory, provider: model?.providerID,
      model: model?.id ?? model?.modelID ?? (model === null ? row.model : null),
      created: row.time_created, updated: row.time_updated, archived: !!row.time_archived };
  });
}
function hermes(db) {
  return select(db, "sessions", ["id", "started_at"], "started_at",
    ["cwd", "model", "ended_at", "message_count", "tool_call_count", "archived"], "parent_session_id").map((row) => ({
    id: row.id, cwd: row.cwd, model: row.model, created: row.started_at, updated: row.ended_at ?? row.started_at,
    archived: !!row.archived, messages: row.message_count, calls: row.tool_call_count,
  }));
}

function emdash(db) {
  // Current Emdash records its own conversation id separately from the
  // provider session. Never use a conversation id to resume a provider.
  if (db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'conversation_records'").get()) {
    columns(db, "conversation_records", ["id", "provider", "provider_link", "cwd", "updated_at", "created_at"]);
    return db.prepare(`SELECT id, provider, cwd, created_at AS created, updated_at AS updated,
        CASE WHEN length(provider_link) <= 4096 THEN provider_link END AS link
      FROM conversation_records ORDER BY updated_at DESC, id LIMIT ?`).all(MAX_ROWS + 1).map(({ link, ...row }) => {
      const pointer = json(link);
      const driver = new Map([["claude", "claude"], ["claude-code", "claude"], ["codex", "codex"],
        ["cursor", "cursor"], ["opencode", "opencode"], ["copilot", "copilot"]]).get(row.provider);
      return { ...row, ...(driver && pointer?.version === "1" && typeof pointer.providerSessionId === "string"
        ? { driver, linkedSession: pointer.providerSessionId } : {}) };
    });
  }
  const projects = columns(db, "projects", ["id", "name"]);
  const tasks = columns(db, "tasks", ["id", "project_id"]);
  const chats = columns(db, "conversations", ["id", "task_id", "updated_at"]);
  const project = chats.has("project_id") ? "coalesce(c.project_id, t.project_id)" : "t.project_id";
  const visible = [
    tasks.has("deleted_at") && "t.deleted_at IS NULL",
    chats.has("untracked_at") && "c.untracked_at IS NULL",
    chats.has("deletion_tombstone") && "c.deletion_tombstone IS NULL",
    projects.has("deleted_at") && "p.deleted_at IS NULL",
  ].filter(Boolean).join(" AND ");
  const rows = db.prepare(`SELECT c.id, c.updated_at AS updated, p.name AS project, p.id AS projectId,
      ${chats.has("provider") ? "c.provider" : "NULL"} AS provider,
      ${tasks.has("archived_at") ? "t.archived_at" : "NULL"} AS archived
    FROM conversations c LEFT JOIN tasks t ON t.id = c.task_id
    LEFT JOIN projects p ON p.id = ${project} ${visible ? "WHERE " + visible : ""}
    ORDER BY c.updated_at DESC, c.id LIMIT ?`).all(MAX_ROWS + 1);
  return rows;
}

function dsh(db) {
  columns(db, "sessions", ["session_id", "header", "last_opened_at"]);
  return db.prepare(`SELECT session_id AS id, cwd, created_at AS created,
    MAX(created_at, last_opened_at) AS updated FROM sessions ORDER BY updated DESC, id LIMIT ?`).all(MAX_ROWS + 1);
}

const sources = { codex, opencode, hermes, emdash, dsh };
export function readDatabase(id, { file, dir }, cache = new Map()) {
  const read = query(file, sources[id]);
  const rows = id === "codex" ? read.rows : read;
  if (id === "codex") attachActivity(rows, read.indexed, dir, cache);
  return { rows: rows.slice(0, MAX_ROWS), limited: rows.length > MAX_ROWS };
}

export function antigravity({ cli, ide }, cache) {
  const files = [];
  const scope = {};
  for (const [dir, kind] of [[cli, "CLI"], [ide, "IDE"]]) {
    if (!dir) continue;
    const names = entries(dir, false, (name) => /^[a-z0-9_-]{6,96}\.(db|pb)$/i.test(name), scope);
    const seen = new Set();
    for (const name of names.sort()) {
      const id = name.slice(0, -3);
      if (seen.has(id)) continue; // .db supersedes legacy .pb for the same conversation
      seen.add(id);
      const path = join(dir, name);
      const revision = info(path + "-wal")?.mtimeMs;
      files.push({ path, kind, id, revision });
    }
  }
  return readFiles(files, ({ path, stat, kind, id, revision }) => {
    const row = { id, project: "Antigravity " + kind, kind, updated: Math.max(stat.mtimeMs, revision ?? 0) };
    if (path.endsWith(".pb")) return stat.size ? row : null;
    return query(path, (db) => {
      columns(db, "trajectory_meta", ["cascade_id"]);
      columns(db, "steps", ["idx"]);
      const meta = db.prepare("SELECT cascade_id FROM trajectory_meta LIMIT 1").get();
      if (meta?.cascade_id && meta.cascade_id !== id) return null;
      return { ...row, steps: db.prepare("SELECT count(*) AS n FROM steps").get().n };
    });
  }, cache, scope);
}
