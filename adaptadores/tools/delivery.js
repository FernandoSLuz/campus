// Only fixed executables and options go into this registry. The caller passes a
// freshly resolved host record. Never evaluate a resume hint from the browser.
import { spawn } from "node:child_process";
import { accessSync, constants, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, isAbsolute, join, relative, resolve, sep } from "node:path";
import { deliveryIdentity } from "./identity.js";
import { orcaName } from "./locations.js";

const binary = {
  t3: "t3", orca: orcaName(), paseo: "paseo", claude: "claude", copilot: "copilot",
  codex: "codex", antigravity: "agy", cursor: "cursor-agent", opencode: "opencode",
  hermes: "hermes", pi: "pi", dsh: "dsh",
};
const safe = (id) => typeof id === "string" && /^[a-z0-9][a-z0-9_-]{5,127}$/i.test(id);
const uuid = (id) => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
const scripts = /\.(?:mjs|cjs|js)$/i;
const limit = 64 * 1024;
const clean = (s) => s.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "")
  .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "").trim();

function executable(path) {
  if (!path || !isAbsolute(path) || path.includes("\0")) return null;
  try {
    const file = realpathSync(path);
    if (!statSync(file).isFile()) return null;
    if (scripts.test(file)) return [process.execPath, file];
    if (process.platform === "win32" && !/\.exe$/i.test(file)) return null;
    accessSync(file, constants.X_OK);
    return [file];
  } catch { return null; }
}

// Windows npm shims are batch files. Resolve the installed package's
// declared JS entry instead of passing a session or prompt through cmd.exe.
const npmPackages = {
  codex: ["@openai/codex"], claude: ["@anthropic-ai/claude-code"], copilot: ["@github/copilot"],
  pi: ["@earendil-works/pi-coding-agent", "@mariozechner/pi-coding-agent"],
  opencode: ["opencode-ai", "@opencode/cli"], paseo: ["@getpaseo/cli"],
  t3: ["t3"], dsh: ["@deepseek-ai/dsh"],
};
function installedScript(dir, tool) {
  for (const name of npmPackages[tool] ?? []) {
    try {
      const root = realpathSync(join(dir, "node_modules", name));
      const meta = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
      const script = typeof meta.bin === "string" ? meta.bin : meta.bin?.[binary[tool]];
      if (meta.name !== name || typeof script !== "string") continue;
      const file = realpathSync(join(root, script));
      if (!file.startsWith(root + sep)) continue;
      if (scripts.test(file) || /\.exe$/i.test(file)) return executable(file);
      // Some CLIs ship a short, extensionless Node entry. Never run it
      // through a shell, or treat a batch launcher as JavaScript.
      if (file === join(root, "bin", binary[tool])) {
        const stat = statSync(file);
        if (stat.isFile() && stat.size <= 64 * 1024 &&
            /^#!\/usr\/bin\/env (?:-S )?node(?: [^\r\n]*)?\r?\n/.test(readFileSync(file, "utf8"))) {
          return [process.execPath, file];
        }
      }
    } catch { /* Not installed in this prefix. */ }
  }
  return null;
}

// Desktop clients can install a versioned CLI outside PATH. Recognize only
// the exact official layout. Do not evaluate any part of a batch script.
function windowsClient(tool, env) {
  const home = env.USERPROFILE ?? env.HOME;
  try {
    if (tool === "t3" && isAbsolute(home ?? "")) {
      const shim = join(home, ".local", "bin", "t3.cmd");
      if (!statSync(shim).isFile() || statSync(shim).size > 2048) return null;
      const match = /^@echo off\r?\n"([^"\r\n]+)" %\*$/i.exec(readFileSync(shim, "utf8").trim());
      if (!match || !isAbsolute(match[1])) return null;
      const root = realpathSync(join(home, ".t3", "runtime", "versions"));
      const file = realpathSync(match[1]);
      const parts = relative(root, file).split(sep);
      if (parts.length !== 2 || !/^\d[\w.-]{0,143}$/.test(parts[0]) || parts[1] !== "t3.exe") return null;
      return executable(file);
    }
    if (tool === "claude" && isAbsolute(env.APPDATA ?? "")) {
      const root = realpathSync(join(env.APPDATA, "Claude", "claude-code"));
      const versions = readdirSync(root).filter(name => /^\d+\.\d+\.\d+$/.test(name))
        .sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
      for (const version of versions.slice(0, 4)) {
        const parent = join(root, version);
        if (realpathSync(parent) !== parent) continue;
        const builds = readdirSync(parent).filter(name => /^[a-f0-9]{12}$/i.test(name));
        if (builds.length !== 1) continue;
        const file = join(parent, builds[0], "claude.exe");
        const program = executable(file);
        if (program?.[0] === file) return program;
      }
    }
  } catch { /* Client not installed, unreadable or being upgraded. */ }
  return null;
}

export function findProgram(tool, env, platform = process.platform) {
  const override = env["CAMPUS_" + tool.toUpperCase() + "_BIN"];
  if (override) return executable(override);
  const name = tool === "orca" ? orcaName(platform) : binary[tool];
  for (const dir of (env.PATH ?? env.Path ?? "").split(delimiter)) {
    if (!isAbsolute(dir)) continue;
    const program = executable(join(dir, name + (platform === "win32" ? ".exe" : "")));
    if (program) return program;
    if (platform === "win32") {
      const npm = installedScript(dir, tool);
      if (npm) return npm;
    }
  }
  return platform === "win32" ? windowsClient(tool, env) : null;
}

function canonicalDirectory(root, cwd) {
  if (!root) return null;
  if (!cwd) return root;
  if (!isAbsolute(cwd)) return null;
  try {
    const dir = realpathSync(cwd);
    const path = relative(root, dir);
    if (isAbsolute(path) || path === ".." || path.startsWith(".." + sep)) return null;
    return statSync(dir).isDirectory() ? dir : null;
  } catch { return null; }
}

function native(tool, target) {
  const id = target.session;
  if (tool === "t3") {
    if (!target.local || !/^[\w][\w:./%-]{0,511}$/.test(id)) return null;
    return { args: ["thread", "send", id, "-", "--json"], receipt: true };
  }
  if (tool === "orca") {
    if (!target.live || target.kind !== "Chat" || !safe(target.agent)) return null;
    return { args: ["agent", "send", "--id", "orca_session_id:" + target.agent, "--json"], textFlag: true, receipt: true };
  }
  if (!safe(id)) return null;
  switch (tool) {
    case "paseo": return { args: ["agent", "send", id, "--json", "--behavior", "queue", "--no-wait", "--prompt-file"], file: true, receipt: true };
    case "codex": return uuid(id) && { args: ["exec", "--sandbox", "read-only", "resume", id, "-"] };
    case "claude": return uuid(id) && { args: ["--resume", id, "--print", "--permission-mode", "plan", "--disable-slash-commands"] };
    case "copilot": return uuid(id) && { args: ["--resume=" + id, "--mode", "plan"] };
    case "antigravity": return target.kind === "CLI" &&
      { args: ["--conversation", id, "--print", "--mode", "plan", "--disable-slash-commands"] };
    case "cursor": return { args: ["--resume", id, "--print", "--mode", "ask"] };
    case "opencode": return { args: ["run", "--session", id] };
    case "hermes": return id.toLowerCase() !== "latest" &&
      { args: ["chat", "--resume", id, "--quiet", "--no-restore-cwd", "--query-file", "-"] };
    case "pi": return target.file && isAbsolute(target.file) &&
      { args: ["--session", target.file, "--print", "--no-extensions", "--no-tools", "--no-skills", "--no-prompt-templates"] };
    case "dsh": return { args: ["--profile", "headless", "--session-id", id, "-"] };
    default: return null;
  }
}

// Keep CLI output private to the sending tab. An exit, invalid receipt, lost
// response or timeout is never treated as permission to retry a prompt.
function run(program, args, input, { cwd, env, timeoutMs, signal, text = false }) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const [file, ...prefix] = program;
    const child = spawn(file, [...prefix, ...args], {
      cwd, env, windowsHide: true, shell: false, stdio: ["pipe", "pipe", "ignore"],
    });
    const buffers = [];
    let bytes = 0;
    let aborted = false;
    let truncated = false;
    let fallback;
    function stop() {
      if (aborted) return;
      aborted = true;
      // Keep the destination locked until close. An inherited pipe in a
      // descendant may outlive the receiver, so bound the final drain.
      fallback = setTimeout(() => {
        child.stdout.destroy();
        child.stdin.destroy();
        finish(false);
      }, 2000);
      child.kill("SIGKILL");
    }
    const timer = setTimeout(stop, timeoutMs);
    function finish(ok) {
      clearTimeout(timer);
      clearTimeout(fallback);
      signal?.removeEventListener("abort", stop);
      if (!ok || aborted) return reject(new Error("The tool did not confirm delivery"));
      const data = Buffer.concat(buffers);
      if (!truncated) return resolve(data.toString("utf8"));
      // Keep incomplete trailing code points out of the preview.
      const preview = new TextDecoder().decode(data, { stream: true });
      resolve(preview + "\n\n[Reply truncated. Open the original session for the full text.]");
    }
    child.on("error", stop);
    child.stdin.on("error", () => {}); // A tool can exit before reading its pipe.
    child.stdout.on("error", stop);
    child.stdout.on("data", (chunk) => {
      if (aborted || truncated) return;
      if (bytes + chunk.length > limit) {
        if (!text) return stop();
        truncated = true;
        chunk = chunk.subarray(0, limit - bytes);
      }
      buffers.push(chunk);
      bytes += chunk.length;
    });
    child.once("close", (code) => finish(code === 0));
    signal?.addEventListener("abort", stop, { once: true });
    child.stdin.end(input);
  });
}

export function toolEnvironment(env) {
  // Tool CLIs use their own existing login. Do not pass the Campus session,
  // account secrets, proxy variables or alternate interpreter flags along.
  const pass = /^(HOME|USERPROFILE|PATH|APPDATA|LOCALAPPDATA|SystemRoot|PROGRAMDATA|HOMEDRIVE|HOMEPATH|TEMP|TMP|TMPDIR|LANG|LC_ALL|USER|LOGNAME|XDG_(?:CONFIG|DATA|RUNTIME|STATE|CACHE)_HOME|XDG_RUNTIME_DIR|CODEX_HOME|CLAUDE_CONFIG_DIR|COPILOT_HOME|PI_CODING_AGENT_(?:DIR|SESSION_DIR)|PASEO_HOME|HERMES_HOME|OPENCODE_DB|DSH_HOME|T3CODE_HOME)$/i;
  const base = Object.fromEntries(Object.entries(env).filter(([key]) => pass.test(key)));
  return { ...base, NO_COLOR: "1", TERM: "dumb" };
}

export function validBridge(path) {
  return !!executable(path);
}

export function createDelivery({ env = process.env, root, allowed, t3Send, t3CLI = false, timeoutMs = 180_000 }) {
  const directory = root ? realpathSync(resolve(root)) : null;
  if (directory && !statSync(directory).isDirectory()) throw new Error("Choose a directory for --prompt-root");
  const bridge = executable(env.CAMPUS_PROMPT_BRIDGE);
  if (env.CAMPUS_PROMPT_BRIDGE && !bridge) throw new Error("CAMPUS_PROMPT_BRIDGE must point to an executable or a Node script");
  const programs = new Map(Object.keys(binary).map((id) => [id, findProgram(id, env)]));
  const childEnv = toolEnvironment(env);
  return function resolveDelivery(target) {
    const { tool } = target;
    const identity = deliveryIdentity(tool, target);
    if (!allowed.includes(tool)) return { reason: "Sending is off for this tool." };
    if (bridge) {
      if (directory && target.local && target.cwd && !canonicalDirectory(directory, target.cwd)) {
        return { reason: "Choose the trusted folder for this session." };
      }
      return {
        route: "bridge", identity,
        async send(message, requestId, signal) {
          const { environment, local, project, session, workspace, cwd, kind } = target;
          const data = { version: 1, requestId, tool, environment, local, project, session, workspace, cwd, kind, message };
          const raw = await run(bridge, [], JSON.stringify(data) + "\n", {
            cwd: directory ?? process.cwd(), env: childEnv, timeoutMs, signal,
          });
          const receipt = JSON.parse(raw);
          if (receipt.requestId !== requestId || !["submitted", "queued", "completed"].includes(receipt.status)) {
            throw new Error("Invalid receipt");
          }
          const reply = typeof receipt.reply === "string" ? clean(receipt.reply) : "";
          return { status: receipt.status, ...(reply && { reply }) };
        },
      };
    }
    if (tool === "t3" && t3Send) return {
      route: "T3 connection", identity,
      send: (message, requestId, signal) => t3Send({ ...target, message, requestId, signal }),
    };
    if (tool === "t3" && (!t3CLI || !target.local)) return { reason: "This environment needs a separate T3 send connection." };
    const driver = tool === "emdash" ? target.driver : tool;
    const command = driver && native(driver, tool === "emdash" ? { ...target, session: target.linkedSession } : target);
    if (!command) return { reason: "No exact resume target. Use the original app or a host bridge." };
    const program = programs.get(driver);
    if (!program) return { reason: "The session CLI is missing on this host." };
    const cwd = tool === "t3" ? target.cwd ?? process.cwd() : canonicalDirectory(directory, target.cwd);
    if (!cwd) return { reason: directory
      ? "This session is outside the trusted folder or its working directory is unavailable."
      : "This workspace needs a trusted prompt folder on the host." };
    const detail = command.textFlag ? "Orca puts the prompt in the local process list."
      : command.file ? "Paseo reads the prompt from a temporary local file."
      : !target.cwd && tool !== "t3" ? "This tool uses the selected host folder." : undefined;
    const review = tool === "emdash" ? "Experimental provider link. Check the session in Emdash first."
      : ["cursor", "antigravity"].includes(tool) ? "Signed-in delivery is unverified for this tool." : "";
    const note = [detail, review].filter(Boolean).join(" ") || undefined;
    return {
      route: binary[driver], note, identity,
      async send(message, requestId, signal) {
        let tmp;
        try {
          const args = [...command.args];
          if (command.file) {
            tmp = await mkdtemp(join(tmpdir(), "campus-"));
            const path = join(tmp, "prompt.txt");
            await writeFile(path, message, { mode: 0o600, flag: "wx" });
            args.push(path);
          } else if (command.textFlag) args.push("--text=" + message);
          const raw = await run(program, args, command.file || command.textFlag ? "" : message,
            { cwd, env: childEnv, timeoutMs, signal, text: !command.receipt });
          if (command.receipt) {
            const receipt = JSON.parse(raw);
            if (!receipt || typeof receipt !== "object" || Array.isArray(receipt) ||
                receipt.error || receipt.ok === false || receipt.success === false || receipt.accepted === false ||
                ["error", "failed", "rejected", "permission", "timeout", "cancelled"].includes(receipt.status) ||
                (driver === "paseo" && (receipt.agentId !== target.session || !["queued", "sent"].includes(receipt.status))) ||
                (driver === "t3" && (receipt.threadId !== target.session ||
                  !["started", "queued", "steered", "restarted"].includes(receipt.delivery) ||
                  typeof receipt.messageId !== "string" || !receipt.messageId.trim() ||
                  (receipt.status != null && !["preparing", "queued", "starting", "running", "waiting", "completed"].includes(receipt.status)))) ||
                !Object.keys(receipt).length) throw new Error("Invalid submission receipt");
            if (driver === "orca") {
              const accepted = receipt.result?.receipt;
              if (receipt.ok !== true || receipt.result?.status !== "accepted" ||
                  accepted?.v !== 1 || accepted.kind !== "chat" || accepted.orcaSessionId !== target.agent ||
                  typeof accepted.requestId !== "string" || !accepted.requestId ||
                  !["admitted_queued", "admitted_submitted"].includes(accepted.delivery)) {
                throw new Error("Invalid Orca receipt");
              }
              return { status: accepted.delivery === "admitted_queued" ? "queued" : "submitted" };
            }
            const queued = receipt.delivery === "queued" || receipt.status === "queued";
            return { status: queued ? "queued" : "submitted" };
          }
          const reply = clean(raw);
          if (!reply) throw new Error("No response");
          return { status: "completed", reply };
        } finally {
          if (tmp) await rm(tmp, { recursive: true, force: true });
        }
      },
    };
  };
}
