import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { MAX_BYTES, parseBytes, SNAPSHOT_VERSION, SnapshotError, validateSnapshot } from "./validate.js";
import { snapshotSource } from "./source.js";
import { openViewer, viewerOptions } from "./viewer.js";

const help = `Campus snapshot v${SNAPSHOT_VERSION} · Read-only local workspace

  campus snapshot workspace.json --check
  campus snapshot workspace.json [--mode <view>] [--pack <style>] [--port <n>]
  campus snapshot -              [--mode <view>] [--pack <style>] [--port <n>]

Save this as workspace.json to try it:
  {"version":1,"sessions":[{"id":"s1","title":"Draw the map","status":"running"}]}

  --check    Validate one JSON document and exit without starting a viewer.
  --mode     isometric (default), explore, platform or flight
  --pack     studio (default) or orbital
  --port     0 (default) chooses a free port on 127.0.0.1.

Open the printed URL on this computer. Replace the file to refresh the view.
For a pipe, write one complete JSON document per line and keep stdin open.
Read the URL from the ready event on stdout. Closing stdin stops the viewer.
Export display metadata only. Keep credentials and chat content in your tool.`;

export function snapshotArgs(argv) {
  const [path, ...flags] = argv;
  if (!path || (path !== "-" && path.startsWith("-"))) throw new Error("Usage: campus snapshot <file|-> [--check]");
  if (flags.length === 1 && flags[0] === "--check") return { path, check: true };
  const options = {};
  for (let i = 0; i < flags.length; i += 2) {
    const flag = flags[i], value = flags[i + 1];
    if (!["--mode", "--pack", "--port"].includes(flag) || !value || Object.hasOwn(options, flag.slice(2))) {
      throw new Error("Use --check alone, or choose --port, --mode and --pack once each. Snapshot viewers are isolated.");
    }
    if (flag === "--port" && !/^\d{1,5}$/.test(value)) throw new Error("Expected a port from 0 to 65535");
    options[flag.slice(2)] = flag === "--port" ? Number(value) : value;
  }
  return { path, options: viewerOptions(options) };
}

// Reopen by name so an atomic replacement is picked up. Bound the read even
// if the file changes size between stat and read. Use O_NOFOLLOW where available.
export async function readSnapshotFile(path) {
  let file;
  try {
    file = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    const info = await file.stat();
    if (!info.isFile()) throw new SnapshotError("$", "expected a regular file");
    if (info.size > MAX_BYTES) throw new SnapshotError("$", "snapshot exceeds 1 MiB");
    const bytes = Buffer.allocUnsafe(info.size + 1);
    let size = 0;
    while (size < bytes.length) {
      const { bytesRead } = await file.read(bytes, size, bytes.length - size, size);
      if (!bytesRead) break;
      size += bytesRead;
    }
    if (size !== info.size) throw new SnapshotError("$", "file changed while reading");
    return parseBytes(bytes.subarray(0, size));
  } catch (error) {
    if (error instanceof SnapshotError) throw error;
    throw new SnapshotError("$", "cannot open snapshot. Check the file and read permissions");
  } finally {
    await file?.close();
  }
}

// Streaming hosts send one complete JSON value per line. Keep only one
// bounded frame. Discard through the newline on overflow to resynchronize.
export async function* frames(input, single = false) {
  // Leave space for a CRLF boundary and one byte of overflow. A CR at
  // exactly the size limit must not mask a longer, truncated line.
  const buffer = Buffer.allocUnsafe(MAX_BYTES + 2);
  let size = 0;
  function line(terminated) {
    const end = !single && terminated && buffer[size - 1] === 13 ? size - 1 : size;
    if (!end) return null;
    const bytes = buffer.subarray(0, Math.min(end, MAX_BYTES + 1));
    if (!single && end <= MAX_BYTES && bytes.every((b) => b === 32 || b === 9 || b === 13)) return null;
    return bytes;
  }
  for await (const chunk of input) {
    for (let start = 0; start < chunk.length;) {
      const end = single ? -1 : chunk.indexOf(10, start);
      const stop = end === -1 ? chunk.length : end;
      size += chunk.copy(buffer, size, start, stop);
      if (end === -1) break;
      const row = line(true);
      if (row) yield row;
      size = 0;
      start = stop + 1;
    }
  }
  const row = line(false);
  if (row) yield row;
}

export async function snapshotCommand(argv, { log = console.log, input = process.stdin } = {}) {
  if (argv.length === 1 && ["--help", "-h"].includes(argv[0])) return log(help);
  const { path, options, check } = snapshotArgs(argv);
  const stream = path === "-" ? frames(input, check) : null;
  const read = () => readSnapshotFile(path);
  const initial = stream ? parseBytes((await stream.next()).value ?? Buffer.alloc(0)) : await read();
  if (check) {
    const { sessions } = validateSnapshot(initial);
    log(`Valid Campus snapshot v${SNAPSHOT_VERSION} (${sessions.length} session${sessions.length === 1 ? "" : "s"})`);
    return;
  }
  const source = snapshotSource(initial, stream ? null : read);
  const viewer = await openViewer(source, options);
  let stopping = false;
  const stop = () => {
    stopping = true;
    for (const signal of ["SIGINT", "SIGTERM"]) process.off(signal, stop);
    if (stream) input.destroy();
    return viewer.close();
  };
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, stop);
  if (!stream) log(`Campus · Read-only snapshot · ${viewer.url}`);
  else {
    try {
      log(JSON.stringify({ event: "ready", version: SNAPSHOT_VERSION, url: viewer.url }));
      for await (const bytes of stream) {
        try {
          viewer.update(parseBytes(bytes));
        } catch (error) {
          if (!(error instanceof SnapshotError)) throw error;
          source.failed();
          console.error(`Snapshot rejected: ${error.message}`);
        }
      }
    } catch (error) {
      if (!stopping) throw error;
    } finally {
      await stop();
    }
  }
  return { port: viewer.port, close: stop };
}
