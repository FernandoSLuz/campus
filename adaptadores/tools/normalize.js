import { createHash } from "node:crypto";
import { FERRAMENTAS } from "../../nucleo/mundo.js";
import { deliveryIdentity } from "./identity.js";
import { findTool } from "../../nucleo/tools.js";

// Independent limits for the interactive scene and the searchable directory.
// Keep a large archive out of hot paths on phones and embedded webviews.
const SCENE_ROOMS = 36;
const PER_FLOOR = 12;
const ACTIVE_FOR = 120_000;
const digest = (value) => createHash("sha256").update(value).digest("hex").slice(0, 20);
export const sessionKey = (tool, id) => tool + "-" + digest(id);
const categories = values => Array.isArray(values) ? [...new Set(values.filter(v => FERRAMENTAS.includes(v)))] : [];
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
  if (/[/\\]Documents[/\\]Codex[/\\]\d{4}-\d{2}-\d{2}[/\\][^/\\]+[/\\]?$/i.test(path) ||
      /^https?-/i.test(leaf)) return "Workspace";
  if (!leaf || leaf === "." || leaf === ".." || path === home || sensitive.test(leaf) ||
      /^(?:[A-Z]:)?[/\\](?:home|users)[/\\][^/\\]+[/\\]?$/i.test(path)) return "Workspace";
  return leaf.slice(0, 64);
}

export function projectSessions(tool, result, { now = Date.now(), home, targets } = {}) {
  const name = findTool(tool).name;
  const environment = "local-" + tool;
  const profiles = new Map();
  // Compare Pi files we already enumerated. Never follow a path from T3.
  const piFiles = new Map();
  const projects = new Map();
  const providers = new Map();
  const threads = [], sinais = [];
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
  // Only join active children to an unambiguous, non-archived parent in
  // the same feed. Keep previous work in history. Promote a busy family
  // ahead of the scene limit without counting children as separate desks.
  const roots = new Map();
  const ambiguous = new Set();
  for (const {row} of sorted) {
    const id = identity(row.id);
    if (roots.has(id)) ambiguous.add(id);
    roots.set(id,row);
  }
  const busy = new Set();
  const owners = new Map();
  for (const {row,active} of sorted) {
    if (!active || !row.parentId || tool !== "codex") continue;
    let head = row;
    const chain = new Set();
    while (head?.parentId && !chain.has(head) && !ambiguous.has(head.parentId) && chain.size < 32) {
      chain.add(head);
      head = roots.get(head.parentId);
    }
    if (!head || head.parentId || head.archived || ambiguous.has(row.id) || head.cwd !== row.cwd) continue;
    busy.add(head);
    owners.set(row, head);
  }
  if (busy.size) sorted.sort((a,b) => Number(busy.has(b.row)) - Number(busy.has(a.row)));
  const mapped = new Set();
  for (const { row, updated, active } of sorted) {
    const identifier = identity(row.id);
    if (!identifier) continue;
    const id = sessionKey(tool, (tool === "antigravity" ? row.kind + "/" : "") + identifier);
    if (tool === "pi" && row.sessionFile) {
      const pathKey = sessionKey("pi-file",row.sessionFile);
      if (piFiles.has(id) && piFiles.get(id) !== pathKey) piFiles.set(id, null);
      else piFiles.set(id,pathKey);
    }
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
    const owner = owners.get(row);
    const child = owner && mapped.has(owner);
    const history = !child && (Boolean(row.archived) || onFloor >= SCENE_ROOMS || floor.count >= PER_FLOOR);
    const model = field(row.model);
    const providerKey = field(row.provider)?.toLowerCase();
    const providerName = providerKey ? products.get(providerKey) ?? field(row.provider) : null;
    const provider = providerName ? "provider-" + digest(providerKey) : null;
    if (!history) {
      if (!child) { onFloor++; floor.count++; mapped.add(row); }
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
      if (targets && !active && !busy.has(row) && destinations.get(deliveryIdentity(tool, row)) === 1 &&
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
    const observed = categories(row.observed), available = categories(row.available);
    const current = active && FERRAMENTAS.includes(row.activity) ? row.activity : null;
    const effort = ["minimal","low","medium","high","xhigh","ultra","max"].includes(row.effort) ? row.effort : null;
    if (!history && (observed.length || available.length || current || effort)) {
      sinais.push({ thread: id, ...(current && { ferramenta: { tipo: current } }),
        ...(observed.length && { observed }), ...(available.length && { available }), ...(effort && { esforco: effort }) });
    }
    const nickname = child && /^[\p{L}\d_-]{1,25}$/u.test(row.agentName ?? "") && field(row.agentName);
    threads.push({ id, projeto: project, ambiente: environment, nome: nickname ? nickname + " · " + suffix : label,
      ...(child && { parentesco: "subagente", pai: sessionKey(tool,identity(owner.id)) }),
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
    ...(piFiles.size && {piFiles}),
    data: {
      ambientes: [{ id: environment, nome: name, local: true, alcancavel: true, conversasLidas: true }],
      projetos: [...projects.values()], threads, provedores: [...providers.values()], ...(sinais.length && { sinais }),
    },
    skipped: result.skipped ?? 0, limited: !!result.limited,
  };
}
