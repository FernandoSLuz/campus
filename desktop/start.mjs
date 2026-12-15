#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { principal } from "../servidor/campus.mjs";
import { desktopEnvironment, projectHost, showWindow } from "./host.mjs";

export async function startDesktop({ env = process.env, choose, show = showWindow, idle, startIdle } = {}) {
  const config = desktopEnvironment(env);
  const sessions = new Set();

  async function start(tool, folder, access = "read") {
    if (sessions.size >= 8) throw Object.assign(new Error("Too many windows"), { code: "CAMPUS_LIMIT" });
    const args = ["--port", "0", "--tools", "all"];
    if (tool) {
      args.push("--tool", tool);
      if (access === "review") args.push("--prompts", tool, "--prompt-root", folder);
      if (tool === "t3") args.push("--t3-project", folder, "--screen", access === "review" ? "content" : "summary");
    }
    const desktop = projectHost({ open: start, env: config, choose, idle, startIdle });
    const session = await principal(args, config, { desktop, quiet: true });
    sessions.add(session);
    session.server.once("close", () => { desktop.dispose(); sessions.delete(session); });
    desktop.start(session.close);
    return session;
  }
  const initial = await start();
  const url = "http://127.0.0.1:" + initial.port + "/?desktop=1&view=tools";
  try { await show(url); } catch (error) { await initial.close(); throw error; }
  return { url, close: () => Promise.all([...sessions].map((s) => s.close())) };
}

// CI can verify the shipped runtime, static files and demo without reading
// a user's stores or launching a browser, even on a headless builder.
async function selfTest() {
  const app = await principal(["--demo=small", "--port", "0"], {}, { quiet: true });
  try {
    const base = "http://127.0.0.1:" + app.port;
    for (const file of ["/", "/campus.svg", "/app.js", "/composer.js", "/pacote/pack.js", "/three/build/three.module.js", "/licenses.txt"]) {
      const response = await fetch(base + file);
      if (!response.ok || !(await response.text()).length) throw new Error("Missing runtime component " + file);
    }
    const world = await fetch(base + "/mundo").then((r) => r.json());
    if (!world.salas?.length || world.modo !== "demo") throw new Error("Demo unavailable");
    if ((await fetch(base + "/prompt", { method: "POST" })).status !== 405) throw new Error("Unexpected write capability");
    console.log("Campus desktop self-test passed");
  } finally { await app.close(); }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    if (process.argv.includes("--self-test")) await selfTest();
    else await startDesktop();
  } catch (error) {
    console.error("Campus could not start. " + error.message);
    process.exitCode = 1;
  }
}
