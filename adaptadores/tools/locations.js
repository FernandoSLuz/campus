import { homedir } from "node:os";
import { accessSync, constants, realpathSync } from "node:fs";
import { delimiter, isAbsolute, join, relative, resolve, sep } from "node:path";
import { entries, info } from "./files.js";

const sql = (base, names) => names.map((name) => join(base, name)).find((file) => info(file)?.isFile());
const directory = (path) => info(path)?.isDirectory() ? path : null;
const config = (value, fallback) => resolve(value || fallback);
// On Linux the bare "orca" binary belongs to the GNOME screen reader.
export const orcaName = (platform = process.platform) => platform === "linux" ? "orca-ide" : "orca";

// Check just the nominated tool's public storage locations. Discovery does
// not start clients, enumerate the contents of sessions or open a database.
export function locate(id, env = process.env, home = homedir(), platform = process.platform) {
  const result = findStore(id, env, home, platform);
  if (!result) return null;
  // Never follow an intermediate symlink out of a discovered profile.
  // Home itself and explicit roots on other volumes are operator choices.
  for (const path of Object.values(result)) {
    if (!path) continue;
    const part = relative(home, path);
    if (isAbsolute(part) || part === ".." || part.startsWith(".." + sep)) continue;
    let prefix = home;
    for (const name of part.split(sep).slice(0, -1)) {
      prefix = join(prefix, name);
      if (!info(prefix)?.isDirectory()) return null;
    }
  }
  return result;
}

function findStore(id, env, home, platform) {
  const local = (...parts) => join(home, ...parts);
  const sessions = (path) => directory(path) && { dir: path };
  const database = (file) => file && info(file)?.isFile() && { file };
  switch (id) {
    case "codex": {
      const dir = config(env.CODEX_HOME, local(".codex"));
      const indexes = entries(dir, false, (name) => /^state_\d+\.sqlite$/.test(name));
      const file = sql(dir, indexes.sort((a, b) => b.localeCompare(a, "en", { numeric: true })));
      if (file) return { file, dir };
      return (directory(join(dir, "sessions")) || directory(join(dir, "archived_sessions"))) && { dir };
    }
    case "claude": return sessions(join(config(env.CLAUDE_CONFIG_DIR, local(".claude")), "projects"));
    case "copilot": return sessions(join(config(env.COPILOT_HOME, local(".copilot")), "session-state"));
    case "antigravity": {
      const root = config(env.CAMPUS_ANTIGRAVITY_HOME, local(".gemini"));
      const cli = directory(join(root, "antigravity-cli", "conversations"));
      const ide = directory(join(root, "antigravity", "conversations"));
      return (cli || ide) && { cli, ide };
    }
    case "cursor": return sessions(config(env.CAMPUS_CURSOR_PROJECTS, local(".cursor", "projects")));
    case "pi": return sessions(config(env.PI_CODING_AGENT_SESSION_DIR,
      join(config(env.PI_CODING_AGENT_DIR, local(".pi", "agent")), "sessions")));
    case "opencode": return database(config(env.OPENCODE_DB,
      join(config(env.XDG_DATA_HOME, local(".local", "share")), "opencode", "opencode.db")));
    case "hermes": return database(join(config(env.HERMES_HOME, local(".hermes")), "state.db"));
    case "paseo": return sessions(join(config(env.PASEO_HOME, local(".paseo")), "agents"));
    case "dsh": {
      // The shipped profiles share this store. A custom profile can mount
      // either backend elsewhere. Never fall back from an explicit root.
      const dir = config(env.CAMPUS_DSH_SESSIONS, join(config(env.DSH_HOME, local(".dsh")), "sessions"));
      if (!directory(dir)) return null;
      const sqlDir = directory(join(dir, ".segments"));
      const file = sqlDir && sql(sqlDir, ["sessions.sqlite"]);
      return file ? { file } : { dir };
    }
    case "emdash": {
      const root = platform === "darwin" ? local("Library", "Application Support")
        : platform === "win32" ? config(env.APPDATA, local("AppData", "Roaming"))
        : config(env.XDG_CONFIG_HOME, local(".config"));
      return database(env.EMDASH_DB_FILE ? resolve(env.EMDASH_DB_FILE)
        : sql(join(root, "emdash"), ["emdash4.db", "emdash3.db"]));
    }
    case "orca": {
      if (env.CAMPUS_ORCA_FILE) return database(resolve(env.CAMPUS_ORCA_FILE));
      // Resolve only from absolute PATH entries, never the project or cwd.
      const program = platform === "win32" ? "orca.exe" : orcaName(platform);
      const options = env.CAMPUS_ORCA_BIN ? [env.CAMPUS_ORCA_BIN]
        : (env.PATH ?? env.Path ?? "").split(delimiter).filter(isAbsolute).map((dir) => join(dir, program));
      for (const path of options) {
        if (!isAbsolute(path)) continue;
        try {
          const command = realpathSync(path);
          if (!info(command)?.isFile() || (platform === "win32" && !/\.exe$/i.test(command))) continue;
          accessSync(command, constants.X_OK);
          return { command };
        } catch { /* Skip stale registrations and non-executable entries. */ }
      }
      return null;
    }
    default: return null;
  }
}
