import { lstatSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// These are the same files in a checkout, a standalone build and an npm
// installation where Three.js may be hoisted alongside Campus.
const files = [
  new URL("../LICENSE", import.meta.url),
  new URL("../THIRD_PARTY_NOTICES.md", import.meta.url),
  new URL("../LICENSE", import.meta.resolve("three")),
];

let notices;
export function licenseNotices() {
  if (notices) return notices;
  const parts = files.map((url) => {
    const file = fileURLToPath(url);
    if (!lstatSync(file).isFile()) throw new Error("Expected a regular license file.");
    return readFileSync(file, "utf8").trim();
  });
  notices = parts.join("\n\n") + "\n";
  return notices;
}
