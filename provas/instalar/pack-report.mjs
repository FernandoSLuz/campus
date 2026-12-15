// npm 11 returns an array. npm 12 keys the same records by package name.
// Both the dry run and the container test must inspect one complete tarball.
export function readPackReport(stdout) {
  const report = JSON.parse(stdout);
  const packages = Array.isArray(report) ? report : Object.values(report ?? {});
  const [entry] = packages;
  if (packages.length !== 1 || entry?.name !== "campus" ||
      !/^campus-[\w.+-]+\.tgz$/.test(entry.filename) ||
      !Array.isArray(entry.files) || !entry.files.length || entry.entryCount !== entry.files.length) {
    throw new Error("Expected one complete Campus package from npm pack --json");
  }
  return entry;
}
