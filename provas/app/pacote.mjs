// Ajudante das provas genéricas e testes para `--pack <pasta>` (marco 5).
// Lê `--pack` da linha de comando (ou `CAMPUS_PACK`), valida o pacote sem executá-lo no servidor
// e, quando os testes no Node precisam importar um pacote de fora do repositório, registra o gancho
// de resolução (`module.register`, sem biblioteca) que mapeia `../base/*` e `three`.

import { register, registerHooks } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { lerPacote, pastaDoPacote } from "../../servidor/pacote.js";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
let ganchoRegistrado = false;

/** Registra uma vez o gancho do Node para importar pacotes de qualquer pasta fora do repositório. */
export function registrarGanchoDoPacote() {
  if (ganchoRegistrado) return;
  ganchoRegistrado = true;
  const baseDir = join(RAIZ, "pacotes/base");
  const raizUrl = pathToFileURL(join(RAIZ, "package.json")).href;
  if (typeof registerHooks === "function") {
    registerHooks({
      resolve(specifier, context, nextResolve) {
        if (specifier.startsWith("../base/")) {
          try {
            return nextResolve(specifier, context);
          } catch {
            return nextResolve(pathToFileURL(join(baseDir, specifier.slice("../base/".length))).href, context);
          }
        }
        if (specifier === "three" || specifier.startsWith("three/")) {
          try {
            return nextResolve(specifier, context);
          } catch {
            return nextResolve(specifier, { ...context, parentURL: raizUrl });
          }
        }
        return nextResolve(specifier, context);
      },
    });
  } else {
    register(new URL("./gancho-node.mjs", import.meta.url), { data: { baseDir, raizUrl } });
  }
}

/**
 * Separa `--pack <pasta>` (ou `--pack=<pasta>`) dos demais argumentos.
 * Devolve `{ pack, pacote, resto, sufixo }`. Falha se o pacote pedido estiver quebrado.
 */
export function lerOpcaoPacote(argv = process.argv.slice(2)) {
  let pack = null;
  const resto = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--pack" || a === "--pacote") {
      if (i + 1 >= argv.length) throw new Error(`${a} requires a pack folder or name`);
      pack = argv[++i];
    } else if (a.startsWith("--pack=")) {
      pack = a.slice(7);
    } else if (a.startsWith("--pacote=")) {
      pack = a.slice(9);
    } else {
      resto.push(a);
    }
  }
  if (!pack && process.env.CAMPUS_PACK) pack = process.env.CAMPUS_PACK;
  const pacote = pack ? lerPacote(pastaDoPacote(pack)) : null;
  if (pacote && !pacote.ok) throw new Error(`invalid pack (${pack}): ${pacote.erro}`);
  const sufixo = pacote ? `-${pacote.manifesto.name}` : "";
  return { pack, pacote, resto, sufixo };
}

/** Importa a entrada de um pacote no Node (inclusive de fora do repositório) e devolve `{ pacote, modulo }`. */
export async function importarPacoteNoNode(pedido) {
  registrarGanchoDoPacote();
  const pacote = lerPacote(pastaDoPacote(pedido));
  if (!pacote.ok) throw new Error(pacote.erro);
  const entrada = pathToFileURL(join(pacote.raiz, pacote.manifesto.entry)).href;
  const modulo = await import(entrada);
  return { pacote, modulo };
}
