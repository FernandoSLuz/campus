import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import test from "node:test";
import { waitForDevTools } from "../provas/app/navegador.mjs";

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
