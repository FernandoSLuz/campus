// Runs only with Setup's freshly extracted Node, never the previous runtime.
// Existing installations are data. Never run their uninstallers or manifests.
const fs = require("node:fs");
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { dirname, join, resolve } = require("node:path");

const managed = ["runtime", "app", "Campus.exe", "Uninstall.exe"];
const marker = ".campus-install";
// Hashes of the managed entries from verified Windows installers, x64 and ARM64.
const previous = new Set([
  // 0.1.0-rc.3
  "505bac3780ddfa57ae01edc2c65f46ce7422b1e336763062f56b78231afcc008",
  "01c6ad95fbc4f6482b489bf66755ac547e8f6d0c8aa382f9a9f44c5377de57ee",
  // 0.1.0-rc.2
  "4d3ef5f2254040be73aa7b308d1c4151276547f2bda2ec2f08a11453e520f782",
  "357c9475034cfb6625af821acbc6655e5d91a045820bec6809cdfb5ebe431b91",
]);

function stop(code, message) {
  throw Object.assign(new Error(message), { exitCode: code });
}

const stat = path => fs.lstatSync(path, { throwIfNoEntry: false });

function requirePlain(path, directory) {
  const item = stat(path);
  if (!item || item.isSymbolicLink() || !(directory ? item.isDirectory() : item.isFile())) {
    stop(3, "Unexpected installation entry.");
  }
}

// Both names and bytes matter. This excludes extra files, edited copies,
// directory junctions and symbolic links inside folders we would replace.
function fingerprint(root) {
  const hash = createHash("sha256");
  function visit(name) {
    const path = join(root, name);
    const directory = stat(path)?.isDirectory();
    requirePlain(path, directory);
    hash.update(name + "\0");
    if (directory) {
      hash.update("dir\0");
      for (const entry of fs.readdirSync(path).sort()) visit(name + "/" + entry);
    } else {
      hash.update(createHash("sha256").update(fs.readFileSync(path)).digest());
    }
  }
  for (const name of managed) visit(name);
  return hash.digest("hex");
}

function selfTest(root) {
  execFileSync(join(root, "runtime", "node.exe"), [join(root, "app", "desktop", "start.mjs"), "--self-test"], {
    cwd: root, windowsHide: true, timeout: 30_000,
  });
}

// Setup runs in a dedicated process. A scanner can hold an executable open
// briefly even after its self-test exits. Give it time to release the handle.
function move(from, to) {
  for (let attempt = 0; ; attempt++) {
    try {
      if (stat(to)) stop(3, "Destination changed.");
      fs.renameSync(from, to);
      return;
    } catch (error) {
      if (!["EPERM", "EBUSY", "EACCES"].includes(error.code)) throw error;
      if (attempt >= 8) stop(6, "A program file is in use or inaccessible.");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * (attempt + 1));
    }
  }
}

function install(payload, target, mode, registered, test = selfTest) {
  if (dirname(target) === target || !["isolated", "desktop"].includes(mode)) {
    stop(3, "Invalid installation target.");
  }
  if (mode === "desktop" && registered && resolve(registered).toLowerCase() !== target.toLowerCase()) {
    stop(3, "Another installation is registered for this account.");
  }
  const label = "Campus " + mode;
  const incoming = fingerprint(payload);
  const exists = !!stat(target);
  if (exists) requirePlain(target, true);
  const upgrade = exists && fs.readdirSync(target).length > 0;
  if (upgrade) {
    const record = join(target, marker);
    requirePlain(record, false);
    if (fs.readFileSync(record, "utf8") !== label) {
      stop(3, "Not an installation for this account.");
    }
    const prior = fingerprint(target);
    // An identical copy can finish a registration interrupted after verification.
    if (prior !== incoming && (!previous.has(prior) || (mode === "desktop" && !registered))) {
      stop(3, "Unknown or modified installation.");
    }
    try {
      fs.closeSync(fs.openSync(join(target, "runtime", "node.exe"), "r+"));
    } catch {
      stop(6, "Close Campus before updating.");
    }
  }

  // All moves stay on the destination volume. Leave unrelated top-level
  // entries in place. A failed rollback must keep the recovery files.
  fs.mkdirSync(dirname(target), { recursive: true });
  const work = fs.mkdtempSync(join(dirname(target), ".campus-update-"));
  const ready = join(work, "ready");
  const backup = join(work, "previous");
  const moved = [], added = [];
  let created = false;
  let keep = false, cleaned = true;
  try {
    fs.mkdirSync(ready);
    for (const name of managed) fs.cpSync(join(payload, name), join(ready, name), { recursive: true });
    if (fingerprint(ready) !== incoming) stop(4, "Incomplete copy.");
    fs.writeFileSync(join(ready, marker), label, { flag: "wx" });
    if (!exists) {
      fs.mkdirSync(target);
      created = true;
    }
    if (upgrade) {
      fs.mkdirSync(backup);
      for (const name of [...managed, marker]) {
        move(join(target, name), join(backup, name));
        moved.push(name);
      }
      const saved = fingerprint(backup);
      if ((saved !== incoming && !previous.has(saved)) || fs.readFileSync(join(backup, marker), "utf8") !== label) {
        stop(3, "The installation changed during the update.");
      }
    }
    for (const name of [...managed, marker]) {
      move(join(ready, name), join(target, name));
      added.push(name);
    }
    test(target);
  } catch (error) {
    try {
      // Try the runtime first. A lasting lock leaves a complete installed
      // copy plus the recovery directory, with the uninstaller still present.
      for (const name of added) move(join(target, name), join(ready, name));
      for (const name of moved) move(join(backup, name), join(target, name));
      if (created && !fs.readdirSync(target).length) fs.rmdirSync(target);
    } catch {
      keep = true;
      stop(7, "Recovery files retained.");
    }
    throw error;
  } finally {
    if (!keep) {
      // A temporary cleanup issue cannot undo a successful commit or mask
      // the original error. Setup must still finish registering the app.
      try { fs.rmSync(work, { recursive: true, force: true, maxRetries: 5 }); }
      catch { cleaned = false; }
    }
  }
  return cleaned;
}

module.exports = { fingerprint, install };

if (require.main === module) {
  const [, , payload, target, mode, registered] = process.argv;
  try {
    if (!install(resolve(payload), resolve(target), mode, registered)) process.exitCode = 8;
  } catch (error) {
    process.exitCode = error.exitCode || 4;
  }
}
