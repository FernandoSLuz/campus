import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { entries, info, json, MAX_ROWS, prefix, readFiles } from "./files.js";
import { join } from "node:path";

// A normal SQLite read of a closed WAL database can create a -wal and
// -shm. Use an immutable snapshot when closed. With a live WAL both files
// must already exist, otherwise retry on the next refresh.
function query(path, read) {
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
function columns(db, table, required) {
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

function codex(db) {
  return select(db, "threads", ["id", "cwd", "updated_at"], "updated_at",
    ["created_at", "updated_at_ms", "created_at_ms", "model", "model_provider", "archived", "archived_at"]).map((row) => ({
    id: row.id, cwd: row.cwd, model: row.model, provider: row.model_provider,
    updated: row.updated_at_ms ?? row.updated_at, created: row.created_at_ms ?? row.created_at,
    archived: Boolean(row.archived || row.archived_at),
  }));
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
export function readDatabase(id, { file }) {
  const rows = query(file, sources[id]);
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
