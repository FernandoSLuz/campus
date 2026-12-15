// A project chosen on this device can use the installed CLI. This route
// never requests credentials or modifies the T3 allowlist. It only knows
// the selected project's list and, at content level, one room's messages.
import { execFile } from "node:child_process";
import { realpathSync, statSync } from "node:fs";
import { basename } from "node:path";
import { promisify } from "node:util";
import { findProgram, toolEnvironment } from "../tools/delivery.js";
import { thread, nomeDoModelo } from "./mapear.js";
import { lerTela } from "./tela.js";

const execute = promisify(execFile);
const usable = (s) => typeof s === "string" && /^[\w][\w.:/%-]{0,511}$/.test(s);
const label = (s) => String(s ?? "").replace(/[\p{Cc}\p{Cf}]/gu, "").slice(0, 240);
const providerNames = new Map([["codex", "Codex"], ["claudeAgent", "Claude Code"], ["antigravity", "Antigravity"]]);

export function projectReader(folder, { env = process.env, level = "resumo" } = {}) {
  const directory = realpathSync(folder);
  if (!statSync(directory).isDirectory()) throw new Error("--t3-project requires a project folder");
  const program = findProgram("t3", env);
  if (!program) throw new Error("The local T3 executable was not found");
  const [exe, ...prefix] = program;
  const safeEnv = toolEnvironment(env);
  async function read(...args) {
    try {
      const { stdout } = await execute(exe, [...prefix, "thread", ...args, "--json"], {
        env: safeEnv, cwd: directory, timeout: 15_000, maxBuffer: 4 * 1024 * 1024, windowsHide: true, shell: false,
      });
      return JSON.parse(stdout);
    } catch { throw new Error("Could not read the selected project. Check the local T3 app and folder."); }
  }

  let index = new Map();
  const adapter = {
    id: "threads",
    sondar: async () => ({ ok: true }),
    async ler() {
      // Keep the last complete index for concurrent screens until the next list validates.
      const list = await read("list", "--project", directory);
      if (!Array.isArray(list) || list.some((row) => !usable(row?.threadId) || !usable(row.projectId)) ||
          new Set(list.map((row) => row.projectId)).size > 1 || new Set(list.map((row) => row.threadId)).size !== list.length) {
        throw new Error("Unexpected T3 project response");
      }
      const environment = list.map((row) => row.link?.match?.(/t3-thread:\/\/v2\/([\w-]+)\//)?.[1]).find(Boolean) ?? "local-t3";
      const project = list[0]?.projectId ?? "selected-project";
      const providers = new Map();
      const requests = [];
      const threads = list.map((row) => {
        const entry = thread({ ...row, title: label(row.title) || "Untitled thread" }, environment);
        if (row.waitingForInput || row.pendingRequestCount > 0) requests.push({ thread: entry.id, tipo: "pergunta", desde: row.updatedAt });
        if (entry.provedor) {
          const name = providerNames.get(entry.provedor) ?? label(entry.provedor);
          if (!providers.has(entry.provedor)) providers.set(entry.provedor, { id: entry.provedor, nome: name, modelos: [] });
          const models = providers.get(entry.provedor).modelos;
          if (entry.modelo && !models.some((model) => model.id === entry.modelo)) {
            models.push({ id: entry.modelo, nome: nomeDoModelo(entry.modelo), niveis: [] });
          }
        }
        return entry;
      });
      index = new Map(list.map((row) => [row.threadId, row]));
      return {
        ambientes: [{ id: environment, nome: "This device", local: true, alcancavel: true, conversasLidas: true }],
        projetos: [{ id: project, ambiente: environment, nome: label(basename(directory)) || "Selected folder" }],
        threads, provedores: [...providers.values()], pedidos: requests,
      };
    },
  };
  function targetFor(room) {
    const row = index.get(room.id);
    if (!row || row.settled || row.archived || row.readOnly || row.waitingForInput || row.pendingRequestCount > 0 ||
        row.projectId !== room.projeto || row.relationshipToParent === "subagent" || row.delegatedFrom?.threadId ||
        row.pendingQuestionRequestIds?.length ||
        !["completed", "failed", "idle", "interrupted", "cancelled", "rolled_back", "running", "queued", "starting", "preparing", "waiting"].includes(row.status)) return null;
    return { session: row.threadId, project: row.projectId, cwd: directory, updated: row.activeRunId ?? row.latestRunId ?? row.updatedAt, allowQueue: true };
  }
  async function tela(room) {
    const row = index.get(room.id);
    if (!row || row.projectId !== room.projeto) throw new Error("The T3 session moved.");
    const result = level === "conteudo" ? await read("show", room.id, "--messages", "16") : { thread: row };
    if (result.thread?.threadId !== room.id || result.thread.projectId !== room.projeto) throw new Error("The T3 session changed.");
    const items = (result.messages ?? []).filter((msg) => ["user", "assistant"].includes(msg.role)).map((msg, position) => ({
      type: msg.role + "_message", text: typeof msg.text === "string" ? msg.text : "",
      position, runId: msg.runId, status: "completed",
    }));
    return lerTela({ chamar: async () => ({ thread: result.thread, items }) }, room.id, { nivel: level });
  }
  return { adapter, targetFor, tela, restrict() { level = "resumo"; } };
}
