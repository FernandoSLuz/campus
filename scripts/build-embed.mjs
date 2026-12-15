// Build a self-hosted viewer from the same assets as the static demo. Never
// scan an operator's project, installed tools or a local pack for files.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, posix, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { licenseNotices } from "../servidor/credits.js";
import { stageSite } from "./site-output.mjs";
import { PAGINA_ARQUIVOS, THREE_ARQUIVOS } from "./view-assets.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const three = fileURLToPath(new URL("../", import.meta.resolve("three")));
const read = (path) => readFileSync(join(root, path), "utf8");
const { files } = JSON.parse(read("package.json"));
const shared = [
  "embed.js", "api/panel.js", "api/frame.js", "api/source.js", "api/views.js", "api/validate.js", "api/snapshot-v1.schema.json",
  "adaptadores/snapshot.js", "nucleo/livro.js", "nucleo/mundo.js", "nucleo/screen.js", "nucleo/texto.js",
  "nucleo/textos.js", "nucleo/uso.js", "nucleo/tools.js",
  ...PAGINA_ARQUIVOS.map((name) => "pagina/" + name),
  ...files.filter((path) => /^pacotes\/(?:base|escritorio-facetado|estacao-orbital)\//.test(path)),
];

// Static modules use relative imports, even for a nested public directory.
// A host with script-src 'self' needs neither inline code nor an import map.
function localImports(path, source) {
  return source.replace(/(\bfrom\s+)(["'])(three(?:\/addons\/[^"']+)?|\/(?:base|nucleo)\/[^"']+)\2/g,
    (_, prefix, quote, id) => {
      const target = id === "three" ? "three/build/three.module.js" :
        id.replace(/^three\/addons\//, "three/examples/jsm/").replace(/^\/base\//, "pacotes/base/").replace(/^\//, "");
      const relative = posix.relative(posix.dirname(path), target);
      return prefix + quote + (relative.startsWith(".") ? relative : "./" + relative) + quote;
    });
}

function frameDocument() {
  const entry = '<script type="module" src="../api/frame.js"></script>';
  const html = read("pagina/index.html")
    .replace(/<script type="importmap">[\s\S]*?<\/script>/, "")
    .replace(/<script type="module" id="startup">[\s\S]*?<\/script>/, entry)
    .replace('<html lang="en">', '<html lang="en" data-embedded>')
    .replace('<meta charset="utf-8">', `<meta charset="utf-8">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">`)
    .replace('href="./licenses.txt"', 'href="../licenses.txt"');
  if (!html.includes(entry) || !html.includes("data-embedded") || (html.match(/<script\b/g) ?? []).length !== 1) {
    throw new Error("Unexpected Campus page template. Check the embed entry point.");
  }
  return html;
}

export function buildEmbed(args, log = console.log) {
  const usage = "Usage: campus build-embed <empty-output-folder> [--example]";
  const [folder, example] = args;
  if (args.length === 1 && ["-h", "--help"].includes(folder)) return log(usage);
  if (!folder || folder.startsWith("-") || args.length > 2 || (example !== undefined && example !== "--example")) {
    throw new Error(usage);
  }
  const output = resolve(folder);
  const stage = stageSite(output, "campus-embed.sha256");
  const write = (path, content) => {
    const target = join(stage.files, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, path.endsWith(".js") ? localImports(path, content) : content);
  };
  for (const path of shared) write(path, read(path));
  for (const path of THREE_ARQUIVOS) write("three/" + path, readFileSync(join(three, path), "utf8"));
  write("licenses.txt", licenseNotices());
  write("pagina/frame.html", frameDocument());
  if (example) {
    write("workspace.json", read("examples/snapshot/workspace.json"));
    for (const name of ["index.html", "host.css", "host.js"]) write(name, read("examples/embed/" + name));
  }
  stage.finish();
  log(`Campus embed built in ${output}. Serve this folder from your application's origin.${example ? " Open index.html for the example." : ""}`);
}
