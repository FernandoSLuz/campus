// Only the generated, same-origin panel installs this before the app starts.
// Each frame has a distinct module graph and its own in-memory preferences.
export let embedded = null;
export function attachEmbed(host) {
  if (embedded || !document.documentElement.hasAttribute("data-embedded") || !window.frameElement) {
    throw new Error("Expected a new Campus embed");
  }
  embedded = host;
}

// These URLs contain only public tool IDs. Keep project names and session IDs
// out of the location bar. A static build always stays in its demo sandbox.
export function sourcePath(path, search = globalThis.location?.search ?? "") {
  if (globalThis.document?.documentElement?.dataset?.staticDemo) return path;
  const ids = new URLSearchParams(search).getAll("tool");
  if (!ids.length) return path;
  return path + (path.includes("?") ? "&" : "?") + new URLSearchParams([["tool", ids.length === 1 ? ids[0] : "invalid"]]);
}

export function toolAddress(url, id) {
  const target = new URL(url);
  target.searchParams.set("tool", id);
  target.searchParams.delete("view");
  target.hash = "";
  return target.href;
}

export { isSessionView } from "../nucleo/tools.js";

// A shell is never opened. The server supplies a fixed resume hint for
// recognized session IDs only. Manual selection works on insecure origins.
export function resumeHint(doc, value) {
  const box = doc.createElement("div");
  box.className = "session-command";
  const code = doc.createElement("code");
  code.textContent = value;
  const button = doc.createElement("button");
  button.type = "button";
  button.textContent = "Copy resume command";
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(value);
      button.textContent = "Copied";
    } catch {
      const range = doc.createRange();
      range.selectNodeContents(code);
      const selection = doc.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      button.textContent = "Select and copy the command";
    }
  });
  box.append(code, button);
  return box;
}
