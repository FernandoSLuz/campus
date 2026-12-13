// Gancho de resolução do Node (module.register, sem biblioteca) para carregar um pacote de conteúdo
// que está fora do repositório (ex.: --pack /var/tmp/campus-m5/estacao-orbital):
//   - `../base/<arquivo>.js` de dentro de um pacote externo resolve para `pacotes/base/<arquivo>.js` do Campus;
//   - `three` e `three/...` resolvem a partir do `node_modules` do Campus quando a pasta externa não tem `three`.

import { join } from "node:path";
import { pathToFileURL } from "node:url";

let baseDir = "";
let raizUrl = "";

export function initialize(dados) {
  baseDir = dados.baseDir;
  raizUrl = dados.raizUrl;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("../base/") && baseDir) {
    try {
      return await nextResolve(specifier, context);
    } catch {
      const arquivo = specifier.slice("../base/".length);
      return nextResolve(pathToFileURL(join(baseDir, arquivo)).href, context);
    }
  }
  if ((specifier === "three" || specifier.startsWith("three/")) && raizUrl) {
    try {
      return await nextResolve(specifier, context);
    } catch {
      return nextResolve(specifier, { ...context, parentURL: raizUrl });
    }
  }
  return nextResolve(specifier, context);
}
