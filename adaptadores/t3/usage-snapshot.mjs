// Runs on the selected host via "node --input-type=module -". No installation,
// credentials, configuration, conversation data or raw cache files cross the link.
import { constants } from "node:fs";
import { open, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

const dir = join(homedir(), ".t3", "caches");
const entries = (await readdir(dir, { withFileTypes: true }))
  .filter((e) => e.isFile() && e.name.endsWith(".json") && !e.name.startsWith("."))
  .map((e) => e.name).sort().slice(0, 64);
const results = [];
const label = (s) => typeof s === "string" ? s.slice(0, 160) : undefined;
const bool = (v) => typeof v === "boolean" ? v : undefined;
const known = (value, options) => options.includes(value) ? value : undefined;
function reset(value) {
  if (typeof value !== "string" && !Number.isFinite(value)) return;
  const date = new Date(value);
  if (Number.isFinite(date.getTime())) return date.toISOString();
}
for (const name of entries) {
  let file;
  try {
    file = await open(join(dir, name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const info = await file.stat();
    if (!info.isFile() || info.size > 1024 * 1024) continue;
    const bytes = Buffer.alloc(info.size + 1);
    const { bytesRead } = await file.read(bytes);
    if (bytesRead !== info.size || (await file.stat()).mtimeMs !== info.mtimeMs) continue;
    const p = JSON.parse(bytes.subarray(0, bytesRead).toString("utf8"));
    if (typeof p?.instanceId !== "string" || !/^[A-Za-z0-9._-]{1,64}$/.test(p.instanceId)) continue;
    const limits = p.usageLimits;
    const windows = Array.isArray(limits?.windows) ? limits.windows.filter((w) => Number.isFinite(w?.usedPercent))
      .slice(0, 65).map((w) => ({
        id: label(w.id), label: label(w.label), usedPercent: w.usedPercent,
        kind: known(w.kind, ["session", "daily", "weekly", "monthly", "other"]), resetsAt: reset(w.resetsAt),
      })) : [];
    const credits = limits?.resetCredits?.availableCount;
    results.push({
      instanceId: p.instanceId, enabled: bool(p.enabled), installed: bool(p.installed),
      status: known(p.status, ["ready", "warning", "error", "disabled"]),
      auth: { status: known(p.auth?.status, ["authenticated", "unauthenticated", "expired", "signed_out"]) },
      usageLimits: { windows, resetCredits: { availableCount: Number.isSafeInteger(credits) && credits >= 0 ? credits : undefined } },
    });
  } catch {
    // A file mid-refresh must not hide the other instances.
  } finally {
    await file?.close();
  }
}
process.stdout.write(JSON.stringify(results));
