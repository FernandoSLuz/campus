import { execFileSync } from "node:child_process";
import { info, json, MAX_ROWS, prefix } from "./files.js";

const LIMIT = 8 * 1024 * 1024;

// This is the only executable connector. Enable it explicitly on the host.
// No arbitrary CLI arguments, shell, remote selectors, prompt or agent wait.
// The CLI may emit conversation text. Project the allowlist before returning.
export function readOrca({ file, command }, env = process.env) {
  const raw = file ? (info(file)?.size <= LIMIT ? prefix(file, LIMIT) : null) :
    execFileSync(command, ["worktree", "ps", "--json"], {
      timeout: 4000, maxBuffer: LIMIT, windowsHide: true, encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      env: Object.fromEntries(["HOME", "PATH", "XDG_CONFIG_HOME", "XDG_RUNTIME_DIR", "APPDATA", "USERPROFILE",
        "LOCALAPPDATA", "SystemRoot", "TMPDIR"].filter((key) => env[key]).map((key) => [key, env[key]])),
    });
  const response = json(raw);
  const worktrees = (response?.result ?? response)?.worktrees;
  if (!Array.isArray(worktrees) || response.ok === false) throw new Error("unsupported");
  const rows = [];
  for (const tree of worktrees) {
    if (!tree?.worktreeId || !Array.isArray(tree.agents)) continue;
    const agents = tree.agents.length ? tree.agents : [null];
    for (const agent of agents) {
      if (rows.length >= MAX_ROWS) return { rows, limited: true };
      const state = agent?.state;
      const live = !file && !agent?.restoredUnconfirmed && !agent?.interrupted;
      rows.push({
        id: [tree.worktreeId, agent?.orcaSessionId ?? agent?.paneKey].join("/"),
        projectId: tree.repoId ?? tree.worktreeId, project: tree.repo, cwd: tree.path,
        provider: agent?.agentType, updated: agent?.updatedAt ?? tree.lastActivityAt ?? tree.createdAt,
        archived: !!tree.isArchived, created: tree.createdAt,
        state: state === "done" ? "done" : live && state === "working" ? "running" : "idle",
        // Only host-owned chats accept "agent send". A terminal agent can
        // have its own session ID and still has no chat destination.
        live, agent: agent?.orcaSessionId, kind: !agent ? "Worktree" : agent.structuredHostOwned === true ? "Chat" : "Agent",
      });
    }
  }
  return { rows };
}
