import { readFileSync, realpathSync } from "node:fs";
import { extname, join } from "node:path";

const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json" };

// The older style proof runs temporarily on loopback from a development
// checkout. Keep even its own browser restricted to the selected demo.
function allowed(path, style) {
  if (path === "/provas/visual/index.html" || path === "/nucleo/textos.js") return true;
  if (/^\/node_modules\/three\/(?:build|examples\/jsm)\/[\w/-]+(?:\.[\w-]+)*\.js$/.test(path)) return true;
  if (/^\/pacotes\/base\/dados-[a-z-]+\.json$/.test(path)) return true;
  const module = /^\/pacotes\/([\w-]+)\/[\w-]+\.js$/.exec(path);
  return module && (module[1] === "base" || module[1] === style);
}

export function serveFixture(root, style) {
  const dir = realpathSync(root);
  return (request, response) => {
    const host = `127.0.0.1:${request.socket.localPort}`;
    const missing = () => response.writeHead(404).end();
    if (request.method !== "GET" || request.headers.host !== host) return missing();
    try {
      const { pathname, host: target } = new URL(request.url, `http://${host}`);
      if (target !== host || !allowed(pathname, style)) return missing();
      const file = join(dir, pathname);
      if (realpathSync(file) !== file) return missing();
      const body = readFileSync(file);
      response.writeHead(200, { "content-type": types[extname(file)], "cache-control": "no-store" }).end(body);
    } catch {
      missing();
    }
  };
}
