import { homedir } from "node:os";
import { Worker } from "node:worker_threads";
import { locate } from "../adaptadores/tools/locations.js";
import { findTool, TOOLS } from "../nucleo/tools.js";
import { criarLivro } from "../nucleo/registro.js";
import { criarMundoVivo } from "./mundo-vivo.js";

const localTools = TOOLS.map((t) => t.id).filter((id) => id !== "t3");
export function toolList(value) {
  const ids = value === "all" ? ["t3", ...localTools] : value.split(",").map((s) => s.trim());
  if (ids.some((id) => !findTool(id) || id === "demo")) {
    throw new Error("Choose tools from " + TOOLS.map((tool) => tool.id).join(", "));
  }
  return [...new Set(ids)];
}

export function selection(args) {
  if (args.demo) return { allowed: [], initial: "demo", t3: false };
  const defaults = args.aceitar.length ? ["t3"] : ["t3", ...localTools.filter((id) => id !== "orca")];
  const allowed = args.tools ?? (args.tool ? [args.tool] : defaults);
  const initial = args.tool ?? (allowed.includes("t3") ? undefined : allowed[0]);
  return { allowed, initial, t3: allowed.includes("t3") };
}

// Only pass location hints to the isolated local reader. In particular, no
// T3 session, provider API keys or connection details for linked machines.
const hints = [
  "HOME", "USERPROFILE", "PATH", "APPDATA", "LOCALAPPDATA", "SystemRoot", "TMPDIR",
  "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_RUNTIME_DIR", "CODEX_HOME", "CLAUDE_CONFIG_DIR",
  "COPILOT_HOME", "CAMPUS_ANTIGRAVITY_HOME", "CAMPUS_CURSOR_PROJECTS", "PI_CODING_AGENT_DIR",
  "PI_CODING_AGENT_SESSION_DIR", "PASEO_HOME", "HERMES_HOME", "OPENCODE_DB", "EMDASH_DB_FILE",
  "CAMPUS_ORCA_FILE", "CAMPUS_ORCA_BIN", "DSH_HOME", "CAMPUS_DSH_SESSIONS",
];

// Synchronous SQLite and bounded JSONL reads never run on the HTTP loop.
// Reuse one worker while viewed. An idle world keeps no worker or file handles.
function backgroundReader(id, env, home, prompts) {
  let worker, idle, pending;
  function close() {
    clearTimeout(idle);
    worker?.terminate();
    worker = null;
  }
  function read() {
    if (pending) return pending;
    clearTimeout(idle);
    const current = worker ??= new Worker(new URL("../adaptadores/tools/reader.js", import.meta.url), {
      workerData: { campusTool: id, home, prompts }, env, execArgv: [],
    });
    pending = new Promise((resolve, reject) => {
      const failed = () => finish({ reason: "The reader did not respond. Campus will retry." });
      const timer = setTimeout(failed, 12_000);
      function finish({ reading, reason }) {
        clearTimeout(timer);
        current.off("error", failed).off("exit", failed).off("message", finish);
        if (reason) {
          if (current === worker) close();
          reject(new Error(reason));
        } else {
          idle = setTimeout(close, 25_000);
          idle.unref();
          resolve(reading);
        }
      }
      current.once("message", finish).once("error", failed).once("exit", failed);
      current.postMessage("read");
    }).finally(() => { pending = null; });
    return pending;
  }
  return { read, close };
}

function localSource(id, env, home, prompts) {
  const reader = backgroundReader(id, env, home, prompts);
  let targets;
  let profiles = new Map();
  const adapter = {
    id: "threads",
    sondar: async () => ({ ok: true }),
    async ler() {
      const reading = await reader.read();
      profiles = reading.profiles;
      targets = reading.targets;
      adapter.coverage = { limited: reading.limited, skipped: reading.skipped };
      return reading.data;
    },
  };
  const vivo = criarMundoVivo({ adaptadores: [adapter], fonte: {}, livro: criarLivro(), modo: id });
  const tela = async (room, world) => {
    const profile = profiles.get(room.id);
    if (!profile) throw new Error("This session has moved. Refresh the map.");
    const project = world?.projetos.find((p) => p.id === room.projeto)?.nome;
    return { nivel: "resumo", session: { ...profile, project } };
  };
  return { id, vivo, tela, targetFor: (room) => targets?.get(room.id), close: reader.close };
}

// One immutable default per host, one independently cached world per tool.
// The selection lives in the tab's URL. It never changes another visitor's
// stream, room registry, screen, history or linked machine settings.
export function createTools({ primary, initial, allowed, prompts = [], env = process.env, home = env.HOME || env.USERPROFILE || homedir() }) {
  const base = primary?.id;
  const defaultId = initial ?? base;
  const active = new Map(primary ? [[base, primary]] : []);
  const locations = Object.fromEntries(hints.filter((key) => env[key]).map((key) => [key, env[key]]));
  const available = new Set(allowed.filter((id) => localTools.includes(id)));
  if (!active.has(defaultId) && !available.has(defaultId)) throw new Error("The default tool is not enabled");
  return {
    defaultId,
    list() {
      const tools = TOOLS.map(({ id }) => {
        if (id === base) return { id, state: "ready" };
        if (!available.has(id)) return { id, state: "disabled" };
        try {
          return { id, state: locate(id, locations, home) ? "detected" : "missing" };
        } catch {
          return { id, state: "unreadable" };
        }
      });
      if (base === "demo") tools.push({ id: base, state: "ready" });
      // A server started explicitly in demo mode is safe to open directly.
      // The browser uses this marker instead of trusting a query parameter.
      return { defaultId, demoOnly: base === "demo" && !available.size, tools };
    },
    source(id = defaultId) {
      if (!active.has(id) && available.has(id)) active.set(id, localSource(id, locations, home, prompts.includes(id)));
      return active.get(id);
    },
    close() {
      for (const entry of active.values()) entry.close?.();
      active.clear();
    },
  };
}

// Restricted to the indexes explicitly named by the host. No executable
// connectors, send targets, API clients or automatic profile discovery.
export function projectReaders(ids, env, home) {
  if (!ids.length || ids.some(id => id === "orca" || (id !== "t3" && !localTools.includes(id)))) {
    throw new Error("Specify local session indexes, e.g. codex claude pi");
  }
  const locations = Object.fromEntries(hints.filter(k => env[k]).map(k => [k, env[k]]));
  return new Map([...new Set(ids)].map(id => [id, backgroundReader(id, locations, home, false)]));
}
