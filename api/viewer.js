import { criarServidor } from "../servidor/http.js";
import { snapshotSource } from "./source.js";
import { checkOptions, selection } from "./views.js";

export function viewerOptions(options = {}) {
  checkOptions(options, ["port", "mode", "pack"]);
  const { port = 0 } = options;
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new TypeError("Expected an integer port from 0 to 65535");
  return { port, ...selection(options, { mode: "isometric", pack: "studio" }) };
}

/** An isolated loopback viewer. No discovery, custom scripts or prompt sender. */
export async function startCampus(initial, options) {
  return openViewer(snapshotSource(initial), viewerOptions(options));
}

// Kept internal to the package. CLI and Node hosts share this listener.
export async function openViewer(source, { port, ...defaults }) {
  const host = criarServidor({ tools: source, porta: port, guardaTelaMs: 0, provas: false });
  const bound = await host.abrir();
  let closing;
  function urlFor(view = {}) {
    checkOptions(view, ["mode", "pack"]);
    const url = new URL(`http://127.0.0.1:${bound}/`);
    url.search = new URLSearchParams({ tool: "snapshot", ...selection(view, defaults) }).toString();
    return url.href;
  }
  return Object.freeze({ port: bound, url: urlFor(), urlFor, update: source.update, close: () => closing ??= host.fechar() });
}
