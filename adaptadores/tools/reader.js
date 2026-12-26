import { readT3Index } from "./t3-index.js";
import { parentPort, workerData } from "node:worker_threads";
import { homedir } from "node:os";
import { antigravity, readDatabase } from "./databases.js";
import { locate } from "./locations.js";
import { projectSessions } from "./normalize.js";
import { readOrca } from "./orca.js";
import { readSessions } from "./sessions.js";

export function readTool(id, { env = process.env, home = homedir(), cache = new Map(), now = Date.now(), targets } = {}) {
  const at = locate(id, env, home);
  if (!at) throw new Error("missing");
  const result = id === "orca" ? readOrca(at, env)
    : id === "antigravity" ? antigravity(at, cache)
    : at.file ? readDatabase(id, at, cache) : readSessions(id, at, cache);
  return projectSessions(id, result, { now, home, targets });
}

if (parentPort && workerData?.campusTool) {
  const cache = new Map();
  parentPort.on("message", () => {
    try {
      const targets = workerData.prompts ? new Map() : undefined;
      const reading = workerData.campusTool === "t3"
        ? readT3Index({ home: workerData.home })
        : readTool(workerData.campusTool, { cache, home: workerData.home, targets });
      parentPort.postMessage({ reading: { ...reading, targets } });
    } catch (error) {
      // Do not expose filenames, SQL, tool output or environment values.
      const reason = error.message === "missing" ? "No local store found."
        : error.code === "EACCES" ? "The local store is not readable."
        : error.message === "busy" ? "The database is busy."
        : "This session format is unavailable or could not be read.";
      parentPort.postMessage({ reason });
    }
  });
}
