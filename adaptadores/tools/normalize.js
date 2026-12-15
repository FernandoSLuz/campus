import { createHash } from "node:crypto";
import { deliveryIdentity } from "./identity.js";
import { findTool } from "../../nucleo/tools.js";

// Independent limits for the interactive scene and the searchable directory.
// Keep a large archive out of hot paths on phones and embedded webviews.
const SCENE_ROOMS = 36;
const PER_FLOOR = 12;
const ACTIVE_FOR = 120_000;
const digest = (value) => createHash("sha256").update(value).digest("hex").slice(0, 20);
const identity = (value) => typeof value === "string" ? value.trim() : "";
const short = (value) => identity(value).slice(0, 512);
const text = (value) => short(value).replace(/[\p{Cc}\p{Cf}]/gu, "").trim();
const sensitive = /^(?:sk-|gh[pousr]_|github_pat_|bearer |[a-z]:[/\\])/i;
const field = (value) => {
  const clean = text(value);
  return /^[\p{L}\p{N}][\p{L}\p{N}_.:+ /-]{0,95}$/u.test(clean) &&
    !Object.hasOwn(Object.prototype, clean) && !sensitive.test(clean) && !clean.includes("://") ? clean : null;
};
const count = (x) => Number.isSafeInteger(x) && x >= 0 ? x : undefined;
function date(value) {
  if (!value || !["number", "string"].includes(typeof value)) return null;
  const t = typeof value === "number" ? (value < 1e11 ? value * 1000 : value)
    : Date.parse(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value) ? value.replace(" ", "T") + "Z" : value);
  return Number.isFinite(t) && t > 0 && t < 8.64e15 ? Math.round(t) : null;
}

// A copyable hint, never a shell action. Identifiers are untrusted and
// cannot be flags. Some tools can resume only from the original directory.
const resume = new Map([
  ["codex", "codex resume "], ["claude", "claude --resume "], ["copilot", "copilot --resume="],
  ["antigravity", "agy --conversation "], ["cursor", "cursor-agent --resume "],
  ["pi", "pi --session "], ["opencode", "opencode --session "], ["hermes", "hermes --resume "],
]);
const products = new Map([
  ["openai", "OpenAI"], ["codex", "Codex"], ["anthropic", "Anthropic"], ["claude", "Claude"],
  ["github-copilot", "GitHub Copilot"], ["opencode", "OpenCode"], ["google", "Google"],
  ["gemini", "Gemini"], ["antigravity", "Antigravity"], ["azure", "Azure"], ["cursor", "Cursor"],
  ["openrouter", "OpenRouter"], ["google-vertex", "Vertex AI"],
]);
const states = new Map([["running", "trabalhando"], ["done", "concluido"], ["error", "erro"]]);

function projectLabel(row, home) {
  const path = identity(row.project) || identity(row.cwd);
  const leaf = text(path.split(/[/\\]/).filter(Boolean).at(-1));
  if (!leaf || leaf === "." || leaf === ".." || path === home || sensitive.test(leaf) ||
      /^(?:[A-Z]:)?[/\\](?:home|users)[/\\][^/\\]+[/\\]?$/i.test(path)) return "Workspace";
  return leaf.slice(0, 64);
}

export function projectSessions(tool, result, { now = Date.now(), home, targets } = {}) {
  const name = findTool(tool).name;
  const environment = "local-" + tool;
  const profiles = new Map();
  const projects = new Map();
  const providers = new Map();
  const threads = [];
  const seen = new Set();
  // Include off-floor, busy and archived rows when checking for aliases.
  const destinations = new Map();
  if (targets) {
    for (const row of result.rows) {
      const key = deliveryIdentity(tool, row);
      destinations.set(key, (destinations.get(key) ?? 0) + 1);
    }
  }
  let onFloor = 0;
  const sorted = result.rows.map((row) => {
    const updated = date(row.updated) ?? date(row.created);
    const since = date(row.since) ?? updated;
    const recent = since && since <= now + 30_000 && since > now - ACTIVE_FOR;
    const active = row.state === "running" && (row.live || recent) && !row.archived;
    return { row, updated, active };
  }).sort((a, b) => Number(b.active) - Number(a.active) || Number(!!a.row.archived) - Number(!!b.row.archived) ||
    b.updated - a.updated || short(a.row.id).localeCompare(short(b.row.id)));
  for (const { row, updated, active } of sorted) {
    const identifier = identity(row.id);
    if (!identifier) continue;
    const id = tool + "-" + digest((tool === "antigravity" ? row.kind + "/" : "") + identifier);
    if (seen.has(id)) {
      // An ambiguous identifier is fine for browsing, never for delivery.
      targets?.delete(id);
      continue;
    }
    seen.add(id);
    const key = identity(row.projectId) || identity(row.cwd) || identity(row.project) || name;
    const project = "p-" + digest(environment + "/" + key);
    if (!projects.has(project)) {
      projects.set(project, { id: project, ambiente: environment, nome: projectLabel(row, home), count: 0 });
    }
    const floor = projects.get(project);
    const history = Boolean(row.archived) || onFloor >= SCENE_ROOMS || floor.count >= PER_FLOOR;
    const model = field(row.model);
    const providerKey = field(row.provider)?.toLowerCase();
    const providerName = providerKey ? products.get(providerKey) ?? field(row.provider) : null;
    const provider = providerName ? "provider-" + digest(providerKey) : null;
    if (!history) {
      onFloor++;
      floor.count++;
      if (provider) {
        if (!providers.has(provider)) providers.set(provider, { id: provider, nome: providerName, ambiente: environment, modelos: [] });
        const models = providers.get(provider).modelos;
        if (model && !models.some((m) => m.id === model)) models.push({ id: model, nome: model, niveis: [] });
      }
    }
    const safeId = identifier === row.id && /^[a-z0-9][a-z0-9_-]{5,99}$/i.test(identifier) && !sensitive.test(identifier);
    const command = safeId && resume.has(tool) && (tool !== "antigravity" || row.kind === "CLI") &&
      !row.archived ? resume.get(tool) + identifier : null;
    const suffix = safeId ? identifier.slice(-6) : id.slice(-6);
    const label = [row.kind || model || providerName || "Session", suffix].join(" · ");
    const profile = { tool, updated, created: date(row.created), archived: !!row.archived, model, provider: providerName,
      ...(history && active ? { running: true } : {}),
      messages: count(row.messages), steps: count(row.steps), calls: count(row.calls), command };
    if (!history) {
      profiles.set(id, profile);
      // The host keeps this separate from the public profile and the event stream.
      if (targets && !active && destinations.get(deliveryIdentity(tool, row)) === 1 &&
          !(result.limited && (tool === "emdash" || tool === "orca")) &&
          identifier === row.id && identifier.length <= 256 &&
          !/[\p{Cc}\p{Cf}]/u.test(identifier) && !sensitive.test(identifier)) {
        targets.set(id, {
          session: identifier, cwd: row.cwd, workspace: key, kind: row.kind,
          file: row.sessionFile, live: row.live, agent: row.agent, project, updated,
          linkedSession: row.linkedSession, driver: row.driver,
        });
      }
    }
    threads.push({ id, projeto: project, ambiente: environment, nome: label,
      situacao: active ? "trabalhando" : row.state === "running" ? "parado" : states.get(row.state) ?? "parado",
      provedor: provider, modelo: model, atualizadaEm: updated, encerradaEm: history ? updated : null,
      encerrada: history, ...(history ? { history: profile } : {}) });
  }
  const labels = new Map();
  for (const p of projects.values()) labels.set(p.nome, (labels.get(p.nome) ?? 0) + 1);
  for (const p of projects.values()) {
    if (labels.get(p.nome) > 1) p.nome += " · " + p.id.slice(-4);
    delete p.count;
  }
  return {
    profiles,
    data: {
      ambientes: [{ id: environment, nome: name, local: true, alcancavel: true, conversasLidas: true }],
      projetos: [...projects.values()], threads, provedores: [...providers.values()],
    },
    skipped: result.skipped ?? 0, limited: !!result.limited,
  };
}
