// Local desktop integration. A browser can request the native chooser but
// never provides a path, command, executable, server URL or credentials.
import { execFile, spawn } from "node:child_process";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { existsSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import { findProgram } from "../adaptadores/tools/delivery.js";
import { findTool, TOOLS } from "../nucleo/tools.js";
import { directRequest } from "../servidor/prompts.js";

const execute = promisify(execFile);
const systemRoot = () => process.env.SystemRoot ?? "C:\\Windows";

// A GUI launcher often starts without the user's terminal PATH.
export function desktopEnvironment(env = process.env, home = env.USERPROFILE ?? env.HOME ?? homedir()) {
  const dirs = process.platform === "win32"
    ? [join(env.APPDATA ?? join(home, "AppData", "Roaming"), "npm"), join(home, ".local", "bin")]
    : [join(home, ".local", "bin"), join(home, ".bun", "bin"), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"];
  const paths = [...(env.PATH ?? env.Path ?? "").split(delimiter), ...dirs].filter(isAbsolute);
  // Drop inherited automatic writes. Opening a project is a per-window choice.
  const { Path, CAMPUS_PROMPTS, CAMPUS_PROMPT_ROOT, ...rest } = env;
  return { ...rest, PATH: [...new Set(paths)].join(delimiter) };
}

const title = "Campus — choose a trusted project folder to allow reviewed prompts";
export async function chooseFolder() {
  const platforms = {
    win32: [[join(systemRoot(), "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
      ["-NoProfile", "-NonInteractive", "-STA", "-Command",
        `Add-Type -AssemblyName System.Windows.Forms; [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); ` +
        `$d=New-Object Windows.Forms.FolderBrowserDialog; $d.ShowNewFolderButton=$false; $d.Description='${title}'; ` +
        `if($d.ShowDialog() -eq [Windows.Forms.DialogResult]::OK){[Console]::Write($d.SelectedPath)}`]]],
    darwin: [["/usr/bin/osascript", ["-e", `POSIX path of (choose folder with prompt "${title}")`]]],
    linux: [
      ["/usr/bin/zenity", ["--file-selection", "--directory", "--title=" + title]],
      ["/usr/bin/kdialog", ["--title", title, "--getexistingdirectory", homedir()]],
    ],
  };
  const picker = platforms[process.platform]?.find(([file]) => existsSync(file));
  if (!picker) throw new Error("No supported folder chooser");
  try {
    const { stdout } = await execute(picker[0], picker[1], { windowsHide: true, timeout: 180_000, maxBuffer: 16_384 });
    const path = stdout.replace(/[\r\n]+$/, "");
    return path && isAbsolute(path) && statSync(path).isDirectory() ? realpathSync(path) : null;
  } catch (error) {
    if (error.code === 1 || error.killed) return null;
    throw error;
  }
}

export async function showWindow(url) {
  const windows = process.platform === "win32";
  const mac = process.platform === "darwin";
  const options = windows
    ? [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean)
      .flatMap((root) => [join(root, "Microsoft", "Edge", "Application", "msedge.exe"), join(root, "Google", "Chrome", "Application", "chrome.exe")])
    : mac ? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"]
      : ["/usr/bin/chromium", "/usr/bin/google-chrome-stable", "/usr/bin/microsoft-edge-stable"];
  const preferred = options.find(existsSync);
  const fallback = windows ? [join(systemRoot(), "System32", "rundll32.exe"), "url.dll,FileProtocolHandler", url]
    : [mac ? "/usr/bin/open" : "/usr/bin/xdg-open", url];
  const [file, ...args] = preferred ? [preferred, "--app=" + url] : fallback;
  return new Promise((ok, fail) => {
    const child = spawn(file, args, { detached: true, windowsHide: false, stdio: "ignore", shell: false });
    child.once("spawn", () => { child.unref(); ok(); });
    child.once("error", fail);
  });
}

export function projectHost({ open, env, choose = chooseFolder, idle = 30_000, startIdle = 180_000 }) {
  const tools = TOOLS.filter((tool) => {
    if (tool.id !== "t3" && env.CAMPUS_PROMPT_BRIDGE) return true;
    if (tool.id === "emdash") return ["codex", "claude", "opencode", "cursor", "copilot"].some((id) => findProgram(id, env));
    return !!findProgram(tool.id, env);
  }).map((tool) => tool.id);
  const nonce = randomUUID();
  let busy = false, viewers = 0, timer, closed = false, close;
  const arm = (duration = idle) => {
    clearTimeout(timer);
    if (!viewers && !busy && !closed) timer = setTimeout(() => { closed = true; close?.(); }, duration);
  };

  return {
    start(shutdown) { close = shutdown; arm(startIdle); },
    dispose() { clearTimeout(timer); closed = true; },
    catalog() { return { tools, nonce }; },
    view(res) {
      clearTimeout(timer);
      viewers++;
      res.once("close", () => { viewers--; arm(); });
      // No heartbeat, polling, background process or service after exit.
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
      res.write(": Campus\n\n");
    },
    async connect(req, port) {
      const h = req.headers;
      const token = Buffer.from(h["x-campus-project"] ?? "");
      const tool = h["x-campus-tool"];
      if (closed || !directRequest(req, port) || h.origin !== "http://" + h.host ||
          token.length !== nonce.length || !timingSafeEqual(token, Buffer.from(nonce)) ||
          h["transfer-encoding"] || Number(h["content-length"] ?? 0) !== 0 ||
          !tools.includes(tool) || !findTool(tool)) return { status: 403 };
      if (busy) return { status: 409 };
      busy = true;
      clearTimeout(timer);
      try {
        const folder = await choose();
        if (!folder || req.socket.destroyed || closed) return { status: 200, cancelled: true };
        const next = await open(tool, folder);
        return { status: 200, port: next.port };
      } catch {
        return { status: 503 };
      } finally {
        busy = false;
        arm();
      }
    },
  };
}
