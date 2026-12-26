// Only the operator chooses roots. No request supplies a filename, a SQL
// fragment or a program. A broken or half-written row cannot block its peers.
import { closeSync, constants, fstatSync, lstatSync, openSync, opendirSync, readSync } from "node:fs";
import { join } from "node:path";
import { constants as zlib, zstdDecompressSync } from "node:zlib";

export const MAX_ROWS = 5000;
const MAX_CANDIDATES = 20_000;
export function info(file, { regular = false } = {}) {
  try {
    const stat = lstatSync(file);
    if (regular && !stat.isFile()) throw new Error("unavailable");
    return stat.isSymbolicLink() ? null : stat;
  } catch (error) {
    if (["ENOENT", "ENOTDIR"].includes(error.code)) return null;
    throw error;
  }
}
export function entries(dir, folders = false, test = () => true, scope) {
  if (!info(dir)?.isDirectory()) return [];
  const handle = opendirSync(dir);
  const names = [];
  try {
    for (let count = 0; ; count++) {
      const item = handle.readSync();
      if (!item) break;
      if (count === MAX_CANDIDATES) {
        if (scope) scope.limited = true;
        break;
      }
      if ((folders ? item.isDirectory() : item.isFile()) && test(item.name)) names.push(item.name);
    }
  } finally {
    handle.closeSync();
  }
  return names;
}
export const folders = (dir, scope) => entries(dir, true, undefined, scope).map((name) => join(dir, name));

function read(file, max, tail = 0) {
  const fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const { size, mode } = fstatSync(fd);
    if ((mode & constants.S_IFMT) !== constants.S_IFREG) return [];
    const block = (at, length) => {
      const chunk = Buffer.allocUnsafe(length);
      return chunk.toString("utf8", 0, readSync(fd, chunk, 0, length, at));
    };
    if (size <= max + tail) return [block(0, size)];
    const first = block(0, max);
    if (!tail) return [first];
    const last = block(size - tail, tail);
    // Drop the two partial lines at the cut.
    return [first.slice(0, first.lastIndexOf("\n") + 1), last.includes("\n") ? last.slice(last.indexOf("\n") + 1) : ""];
  } finally {
    closeSync(fd);
  }
}
export const prefix = (file, max = 4096) => read(file, max)[0] ?? "";
export function sessionHeader(path) {
  if (!path.endsWith(".zstd")) return json(prefix(path, 16_384).split("\n", 1)[0]);
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    if (!fstatSync(fd).isFile()) return null;
    const chunk = Buffer.allocUnsafe(4096);
    const bytes = readSync(fd, chunk, 0, chunk.length, 0);
    // The first frame starts with the header. Never decompress the archive.
    const output = zstdDecompressSync(chunk.subarray(0, bytes), { finishFlush: zlib.ZSTD_e_flush, maxOutputLength: 256 * 1024 });
    return json(output.toString("utf8").split("\n", 1)[0]);
  } finally {
    closeSync(fd);
  }
}
export function json(raw) {
  try { return JSON.parse(raw); } catch { return null; }
}
export function sessionSample(file) {
  const result = [];
  const chunks = read(file, 16_384, 49_152);
  // A session header can include long instructions. Retry only the first
  // record in that case, keeping the common path and the tail bounded.
  if (chunks.length === 2 && !chunks[0]) chunks[0] = prefix(file, 256 * 1024).split("\n", 1)[0];
  let recentStart = 0;
  for (const chunk of chunks) {
    recentStart = result.length;
    for (const line of chunk.split("\n")) {
      const event = json(line);
      if (event && typeof event === "object" && !Array.isArray(event)) result.push(event);
    }
  }
  // The samples can have an arbitrary gap. An unmatched tool call from
  // the first block cannot be considered live after that gap.
  return { rows: result, recent: recentStart ? result.slice(recentStart) : result };
}

// One cache per worker. It retains only the projected metadata, never the raw
// file data. Vanished files disappear at the next scan.
export function readFiles(candidates, parse, cache, scope = {}) {
  const rows = [];
  let skipped = 0;
  const current = new Map();
  const files = [];
  let visited = 0;
  for (const entry of candidates) {
    if (++visited > MAX_CANDIDATES) { scope.limited = true; break; }
    try {
      const stat = info(entry.path);
      if (stat?.isFile()) files.push({ ...entry, stat });
    } catch { skipped++; }
  }
  files.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs || a.path.localeCompare(b.path));
  for (const file of files.slice(0, MAX_ROWS)) {
    try {
      const { size, mtimeMs, ino } = file.stat;
      const key = [size, mtimeMs, ino, file.revision].join("-");
      const prior = cache.get(file.path);
      const row = prior?.key === key ? prior.row : parse(file);
      // Explicitly excluded internal records are valid but invisible.
      if (row === false) { current.set(file.path, { key, row }); continue; }
      if (!row) { skipped++; continue; }
      current.set(file.path, { key, row });
      rows.push(row);
    } catch { skipped++; }
  }
  if (files.length && !current.size) throw new Error("unreadable");
  cache.clear();
  for (const [key, value] of current) cache.set(key, value);
  return { rows, skipped, limited: !!scope.limited || files.length > MAX_ROWS };
}
