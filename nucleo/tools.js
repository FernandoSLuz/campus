// Shared vocabulary only. Host paths, credentials and reader implementations
// stay on the server. A tool owns a workspace, a provider runs a model.
export const TOOLS = [
  { id: "t3", name: "T3 Code", group: "Workspaces", reads: "Project workspace with harnesses, conversations and provider limits", setup: "Use a read-only T3 session on the Campus host." },
  { id: "orca", name: "Orca", group: "Workspaces", reads: "Worktrees and current agent status", setup: "Open Orca and register its CLI in Settings. Use orca-ide on Linux and orca on macOS or Windows." },
  { id: "paseo", name: "Paseo", group: "Workspaces", reads: "Saved agents by working directory", setup: "Start a Paseo agent on this host. Use PASEO_HOME for a custom profile." },
  { id: "emdash", name: "Emdash", group: "Workspaces", reads: "Projects, tasks and local conversations", setup: "Open an Emdash project or set EMDASH_DB_FILE on the Campus host." },
  { id: "claude", name: "Claude Code", group: "Coding tools", reads: "Claude Code harness, saved sessions by project and reported models", setup: "Save a Claude Code session here or set CLAUDE_CONFIG_DIR on the host." },
  { id: "copilot", name: "GitHub Copilot", group: "Coding tools", reads: "Copilot CLI sessions and turn events", setup: "Start Copilot CLI on this host. IDE-only chats are separate." },
  { id: "codex", name: "Codex", group: "Coding tools", reads: "Local threads, models and archive", setup: "Open a local Codex session or set CODEX_HOME on the host." },
  { id: "antigravity", name: "Antigravity", group: "Coding tools", reads: "IDE and CLI conversation indexes", setup: "Save a local conversation in the Antigravity IDE or CLI." },
  { id: "cursor", name: "Cursor", group: "Coding tools", reads: "Local agent transcripts by project", setup: "Start a Cursor agent with local transcripts enabled." },
  { id: "opencode", name: "OpenCode", group: "Coding tools", reads: "Sessions, providers and models", setup: "Open a project in OpenCode or set OPENCODE_DB on the host." },
  { id: "hermes", name: "Hermes Agent", group: "Agent frameworks", reads: "Saved sessions, models and tool counts", setup: "Save a Hermes session here or set HERMES_HOME on the host." },
  { id: "pi", name: "Pi", group: "Agent frameworks", reads: "Pi harness, sessions and model changes by project", setup: "Start a saved Pi coding session on this host." },
  { id: "dsh", name: "DeepSeek Harness", group: "Agent frameworks", reads: "Local session headers and projects", setup: "Save a session in DeepSeek Harness. For custom storage, set CAMPUS_DSH_SESSIONS on the host." },
];
export const DEMO = { id: "demo", name: "Demo", reads: "Explore a fictional workspace" };
export const findTool = (id) => id === "demo" ? DEMO : TOOLS.find((tool) => tool.id === id);

// Snapshots have a session index and can also report requests and limits.
// They are started by a host, never offered for discovery or native sends.
const workspace = Object.freeze({ sessions: false, requests: true, usage: true, isolated: false });
const index = Object.freeze({ sessions: true, requests: false, usage: false, isolated: false });
const projects = Object.freeze({ ...index, isolated:true });
const snapshot = Object.freeze({ sessions: true, requests: true, usage: true, isolated: true });
export function capabilitiesFor(world) {
  if (world?.modo === "projects") return projects;
  if (world?.modo === "snapshot") return snapshot;
  return !world?.modo || ["demo", "t3"].includes(world.modo) ? workspace : index;
}
export function toolFor(world) {
  if (world?.modo === "projects") return {id:"projects", name:world.frozen ? "Saved view" : "My projects",
    reads:"Read-only session metadata grouped by source. Providers and tools appear when reported"};
  if (!capabilitiesFor(world).isolated) return findTool(world?.modo);
  return { id: "snapshot", name: world.sourceName || "Workspace", reads: "Read-only workspace supplied by the host" };
}
export const isSessionView = (world) => capabilitiesFor(world).sessions;
export const sessionCount = (n) => `${n} session${n === 1 ? "" : "s"}`;
export const historyCount = (n) => `History · ${n}`;
// Show dates in the viewer's time zone. A session ID suffix alone gives
// little context when most sessions use the same project and model.
const dateTime = new Intl.DateTimeFormat("en", {
  month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
export const sessionStamp = (ms) => Number.isFinite(ms) && ms >= 0 && ms < 8.64e15 ? dateTime.format(ms) : "";
