import assert from "node:assert/strict";
import { EventEmitter, once } from "node:events";
import { createServer } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import test from "node:test";
import { connectToBrowser, waitForDevTools } from "../provas/app/navegador.mjs";

function setup(t) {
  const profile = mkdtempSync(join(tmpdir(), "campus-browser-fixture-"));
  t.after(() => rmSync(profile, { recursive: true, force: true }));
  const child = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null, stderr: new PassThrough() });
  return { child, profile, write: (value) => writeFileSync(join(profile, "DevToolsActivePort"), value) };
}

test("the browser handshake waits for both lines and never accepts a partial port", async (t) => {
  const { child, profile, write } = setup(t);
  write("42");
  const ready = waitForDevTools(child, profile);
  write("42607\n/devtools/browser/2cde2282-b93a-4dda-9e00-c2eea6c69b61");
  assert.deepEqual(await ready, ["42607", "/devtools/browser/2cde2282-b93a-4dda-9e00-c2eea6c69b61"]);
  assert.equal(child.stderr.listenerCount("data"), 0);
});

test("a missing browser or early exit reports the cause without echoing profile errors", async (t) => {
  const { child, profile } = setup(t);
  const missing = waitForDevTools(child, profile);
  child.emit("error", Object.assign(new Error("sensitive path"), { code: "ENOENT" }));
  await assert.rejects(missing, { message: "Chrome could not start (ENOENT)" });
  const { child: second } = setup(t);
  const early = waitForDevTools(second, profile);
  second.stderr.write("sensitive path\nFATAL: No usable sandbox!\n");
  second.exitCode = 1;
  await assert.rejects(early, { message: "Chrome exited before DevTools was ready (exit 1, sandbox unavailable)" });
  assert.equal(second.stderr.listenerCount("data"), 0);
});

test("an incomplete browser endpoint times out with the profile still owned by the caller", async (t) => {
  const { child, profile, write } = setup(t);
  write("65536\n/devtools/browser/34");
  await assert.rejects(waitForDevTools(child, profile, 1), /Chrome did not expose a DevTools endpoint/);
  write("still owned");
});

async function loopback(t, response) {
  const server = createServer(response);
  const sockets = new Set();
  server.on("connection", socket => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });
  t.after(() => {
    server.close();
    for (const socket of sockets) socket.destroy();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server;
}

test("the target list can be incomplete before Chrome opens the test page", async t => {
  let calls = 0;
  let target;
  const server = await loopback(t, (req, res) => {
    calls++;
    if (calls === 1) return req.socket.destroy();
    if (calls === 2) return res.end("[");
    if (calls === 3) return res.end("[]");
    res.end(JSON.stringify([{type:"page",url:"about:blank",
      webSocketDebuggerUrl:"ws://127.0.0.1:" + server.address().port + "/devtools/page/ready"}]));
  });
  server.on("upgrade", (req, socket) => {
    target = req.url;
    socket.destroy();
  });
  await assert.rejects(connectToBrowser(server.address().port, "", "about:blank", 5000), /test connection/);
  assert.equal(target, "/devtools/page/ready");
  assert.equal(calls, 4);
});

test("stalled target discovery and WebSocket negotiation have deadlines", async t => {
  const server = await loopback(t, () => {});
  server.on("upgrade", () => {});
  const port = server.address().port;
  await assert.rejects(connectToBrowser(port, "", "about:blank", 200), /requested test page/);
  await assert.rejects(connectToBrowser(port, "/devtools/browser/stalled", null, 200), /test connection/);
});
