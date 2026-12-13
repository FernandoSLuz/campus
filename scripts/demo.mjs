// npm run demo is the recording and contribution entry point. Never inherit
// provider sources from a shell that also launches a live Campus session.
import { principal } from "../servidor/campus.mjs";

try {
  await principal(["--demo", ...process.argv.slice(2)], {});
} catch (error) {
  console.error(`Could not start the demo. ${error.message}`);
  process.exitCode = 1;
}
