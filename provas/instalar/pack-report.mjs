import { spawnSync } from "node:child_process";
import { isAbsolute } from "node:path";

// npm 11 returns an array. npm 12 keys the same records by package name.
// Both the dry run and the container test must inspect one complete tarball.
export function readPackReport(stdout) {
  const report = JSON.parse(stdout);
  const packages = Array.isArray(report) ? report
    : report && Object.keys(report).length === 1 ? [report.campus] : [];
  const [entry] = packages;
  if (packages.length !== 1 || entry?.name !== "campus" ||
      typeof entry.filename !== "string" || !/^campus-[\w.+-]+\.tgz$/.test(entry.filename) ||
      !Array.isArray(entry.files) || !entry.files.length || entry.entryCount !== entry.files.length) {
    throw new Error("Expected one complete Campus package from npm pack --json");
  }
  // The installation proof copies these paths into a disposable package.
  const seen = new Set();
  for (const file of entry.files) {
    const path = file?.path;
    if (typeof path !== "string" || seen.has(path) ||
        path.split("/").some(part => !/^[\w.-]+$/.test(part) || part === "." || part === "..")) {
      throw new Error("Expected unique relative file paths from npm pack --json");
    }
    seen.add(path);
  }
  return entry;
}

export function packCampus(cwd, destination) {
  // npm scripts expose the running CLI, including on Windows where npm.cmd
  // cannot be executed directly with spawnSync and shell mode is unnecessary.
  const cli = process.env.npm_execpath;
  const args = ["pack", "--ignore-scripts", "--json",
    ...(destination ? ["--pack-destination", destination] : ["--dry-run"])];
  const viaNode = cli && isAbsolute(cli) && /[/\\]npm-cli\.js$/i.test(cli);
  const result = spawnSync(viaNode ? process.execPath : "npm", viaNode ? [cli, ...args] : args,
    { cwd, encoding: "utf8" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`npm pack failed in ${cwd}: ${result.stderr}`);
  return readPackReport(result.stdout);
}
