import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const stat = (path) => lstatSync(path, { throwIfNoEntry: false });

// A user may point the builder at an existing project or add personal files
// to an old demo. Replace only a complete, unedited output of this builder.
function fingerprint(folder, marker) {
  const hash = createHash("sha256");
  function visit(dir) {
    for (const name of readdirSync(dir).sort()) {
      if (dir === folder && name === marker) continue;
      const path = join(dir, name);
      const info = lstatSync(path);
      hash.update(name + "\0");
      if (info.isDirectory()) {
        hash.update("dir\0");
        visit(path);
        hash.update("end\0");
      } else if (info.isFile()) {
        hash.update(createHash("sha256").update(readFileSync(path)).digest("hex"));
      } else {
        throw new Error("A Campus output folder cannot contain links or special files.");
      }
    }
  }
  visit(folder);
  return hash.digest("hex") + "\n";
}

function checkDestination(folder, marker) {
  const info = stat(folder);
  if (!info) return false;
  if (info.isDirectory()) {
    if (readdirSync(folder).length === 0) return true;
    const record = join(folder, marker);
    if (stat(record)?.isFile() && readFileSync(record, "utf8") === fingerprint(folder, marker)) return true;
  }
  throw new Error(`Refusing to replace ${folder}. Choose an empty folder or an unchanged Campus build.`);
}

export function stageSite(output, marker = "campus-build.sha256") {
  checkDestination(output, marker);
  const parent = dirname(output);
  mkdirSync(parent, { recursive: true });
  const staging = mkdtempSync(join(parent, ".campus-site-"));
  const files = join(staging, "files");
  const previous = join(staging, "previous");
  mkdirSync(files);
  // If a build or rollback fails, never clean up the previous site.
  process.once("exit", () => {
    if (!stat(previous)) rmSync(staging, { recursive: true, force: true });
  });
  return {
    files,
    finish() {
      writeFileSync(join(files, marker), fingerprint(files, marker));
      if (checkDestination(output, marker)) renameSync(output, previous);
      try {
        renameSync(files, output);
      } catch (error) {
        if (stat(previous) && !stat(output)) renameSync(previous, output);
        throw error;
      }
      rmSync(previous, { recursive: true, force: true });
    },
  };
}
