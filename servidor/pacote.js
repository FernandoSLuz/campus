// O pacote de conteúdo do lado do servidor (marco 5): acha a pasta, lê o manifesto e confere o que dá para
// conferir sem rodar o pacote. Pacote é código que roda na página; aqui ele nunca é importado nem executado
// (docs/packs.md). O que se confere: o manifesto (pagina/pacote.js), a entrada dentro da pasta, a sintaxe de
// cada .js da pasta (`node --check`, que só analisa) e, lendo o texto da entrada, se os ganchos obrigatórios
// estão exportados. A página confere de novo, de verdade, ao importar.

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { builtInStyle, conferirManifesto, OBRIGATORIOS } from "../pagina/pacote.js";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
/** A pasta dos pacotes que vêm com o Campus. */
export const PASTA_DOS_PACOTES = join(RAIZ, "pacotes");
/** O pacote que abre quando ninguém pede outro. */
export const PACOTE_PADRAO = "escritorio-facetado";
/** Quantos arquivos .js a conferência de sintaxe lê, no máximo (um pacote não precisa de mais). */
const TETO_DE_ARQUIVOS = 200;

/** `caminho` fica dentro de `raiz` (as duas já resolvidas)? */
export const dentro = (raiz, caminho) => caminho === raiz || caminho.startsWith(raiz + sep);

/**
 * Onde está o pacote pedido: um nome de `pacotes/` (sem barra) ou uma pasta (relativa ao diretório de
 * trabalho ou absoluta). Sem pedido, o padrão.
 */
export function pastaDoPacote(pedido, cwd = process.cwd()) {
  if (!pedido) return join(PASTA_DOS_PACOTES, PACOTE_PADRAO);
  const id = builtInStyle(pedido)?.id ?? pedido;
  if (/^[a-z0-9][a-z0-9-]*$/.test(id) && !existsSync(resolve(cwd, pedido)) && existsSync(join(PASTA_DOS_PACOTES, id))) return join(PASTA_DOS_PACOTES, id);
  return resolve(cwd, pedido);
}

/** Tira comentários de um texto de JavaScript (aproximado: basta para achar as exportações). */
function semComentarios(texto) {
  let saida = "";
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (c === '"' || c === "'" || c === "`") {
      // Texto entre aspas passa inteiro (um "//" dentro de uma URL não é comentário).
      let j = i + 1;
      while (j < texto.length && texto[j] !== c) j += texto[j] === "\\" ? 2 : 1;
      saida += texto.slice(i, j + 1);
      i = j;
    } else if (c === "/" && texto[i + 1] === "/") {
      while (i < texto.length && texto[i] !== "\n") i++;
      saida += "\n";
    } else if (c === "/" && texto[i + 1] === "*") {
      const fim = texto.indexOf("*/", i + 2);
      i = fim < 0 ? texto.length : fim + 1;
      saida += " ";
    } else saida += c;
  }
  return saida;
}

/**
 * Os nomes que um módulo exporta, lidos do texto (sem rodar). Segue `export * from "./x.js"` dentro da
 * pasta do pacote. Devolve { nomes: Set, certo }: `certo` é false quando alguma forma não deu para ler
 * (`export *` de fora da pasta, por exemplo); aí quem decide é a página.
 */
export function nomesExportados(arquivo, raiz, vistos = new Set()) {
  const nomes = new Set();
  let certo = true;
  if (vistos.has(arquivo)) return { nomes, certo };
  vistos.add(arquivo);
  let texto;
  try {
    texto = semComentarios(readFileSync(arquivo, "utf8"));
  } catch {
    return { nomes, certo: false };
  }
  const juntar = (outro) => {
    for (const n of outro.nomes) nomes.add(n);
    certo &&= outro.certo;
  };
  for (const m of texto.matchAll(/\bexport\s+(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/g)) nomes.add(m[1]);
  for (const m of texto.matchAll(/\bexport\s+class\s+([A-Za-z_$][\w$]*)/g)) nomes.add(m[1]);
  for (const m of texto.matchAll(/\bexport\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g)) nomes.add(m[1]);
  // export const { a, b: c, ...d } = x;
  for (const m of texto.matchAll(/\bexport\s+(?:const|let|var)\s*\{([^}]*)\}\s*=/g)) {
    for (const parte of m[1].split(",")) {
      const p = parte.trim().replace(/^\.\.\./, "").replace(/=.*$/, "").trim();
      if (!p) continue;
      const nome = p.includes(":") ? p.split(":")[1].trim() : p;
      if (/^[A-Za-z_$][\w$]*$/.test(nome)) nomes.add(nome);
      else certo = false;
    }
  }
  if (/\bexport\s+(?:const|let|var)\s*\[/.test(texto)) certo = false;
  if (/\bexport\s+default\b/.test(texto)) nomes.add("default");
  // export { a, b as c } [from "..."]
  for (const m of texto.matchAll(/\bexport\s*\{([^}]*)\}/g)) {
    for (const parte of m[1].split(",")) {
      const p = parte.trim();
      if (!p) continue;
      const nome = p.split(/\s+as\s+/).at(-1).trim().replace(/^["']|["']$/g, "");
      nomes.add(nome);
    }
  }
  for (const m of texto.matchAll(/\bexport\s*\*\s*as\s+([A-Za-z_$][\w$]*)\s+from/g)) nomes.add(m[1]);
  for (const m of texto.matchAll(/\bexport\s*\*\s*from\s*["']([^"']+)["']/g)) {
    const alvo = m[1].startsWith(".") ? resolve(dirname(arquivo), m[1]) : null;
    if (alvo && dentro(raiz, alvo)) {
      try {
        const real = realpathSync(alvo);
        if (dentro(raiz, real) && statSync(real).isFile()) juntar(nomesExportados(real, raiz, vistos));
        else certo = false;
      } catch {
        certo = false;
      }
    } else certo = false;
  }
  return { nomes, certo };
}

/** Os .js da pasta (recursivo, sem node_modules nem pastas escondidas), até o teto. */
function arquivosJs(raiz) {
  const lista = [];
  const andar = (pasta) => {
    for (const e of readdirSync(pasta, { withFileTypes: true })) {
      if (lista.length >= TETO_DE_ARQUIVOS) return;
      if (e.name.startsWith(".") || e.name === "node_modules") continue;
      const caminho = join(pasta, e.name);
      if (e.isDirectory()) andar(caminho);
      else if (e.isFile() && e.name.endsWith(".js")) lista.push(caminho);
    }
  };
  andar(raiz);
  return lista.sort();
}

/** O erro de sintaxe de um arquivo, numa linha (ou null). Só analisa: `node --check` não roda o código. */
function erroDeSintaxe(arquivo) {
  const r = spawnSync(process.execPath, ["--check", arquivo], { encoding: "utf8", timeout: 15_000, windowsHide: true });
  if (r.status === 0) return null;
  const linhas = `${r.stderr ?? ""}`.split("\n");
  const onde = linhas.find((l) => l.startsWith(arquivo))?.slice(arquivo.length) ?? "";
  const qual = linhas.find((l) => /^\w*Error:/.test(l)) ?? (r.error ? String(r.error.message) : "could not be parsed");
  return `${onde.replace(/^:/, "line ")}: ${qual}`.replace(/^: /, "");
}

/**
 * Lê e confere o pacote da `pasta`. Devolve { ok: true, pasta, raiz, manifesto, avisos } ou
 * { ok: false, pasta, erro } (uma frase em inglês: o que está errado e o que fazer). Nunca lança.
 * `sintaxe: false` pula a conferência de sintaxe (os testes que sobem muitos servidores).
 */
export function lerPacote(pasta, { sintaxe = true } = {}) {
  const falha = (erro) => ({ ok: false, pasta, erro });
  let raiz;
  try {
    if (!existsSync(pasta) || !statSync(pasta).isDirectory()) return falha(`no pack folder at ${pasta}`);
    raiz = realpathSync(pasta);
  } catch {
    return falha(`no pack folder at ${pasta}`);
  }
  const arquivoDoManifesto = join(raiz, "pack.json");
  let manifestoReal;
  try {
    if (!existsSync(arquivoDoManifesto)) return falha(`${pasta} has no pack.json (create one with: campus new-pack <folder>)`);
    manifestoReal = realpathSync(arquivoDoManifesto);
    if (!dentro(raiz, manifestoReal)) return falha(`pack.json in ${pasta} points outside the pack folder`);
    if (!statSync(manifestoReal).isFile()) return falha(`pack.json in ${pasta} is not a file`);
  } catch (erro) {
    return falha(`pack.json in ${pasta} could not be read (${erro.code ?? erro.message})`);
  }
  let texto;
  try {
    texto = readFileSync(manifestoReal, "utf8");
  } catch (erro) {
    return falha(`pack.json in ${pasta} could not be read (${erro.code ?? erro.message})`);
  }
  const conferido = conferirManifesto(texto);
  if (!conferido.ok) return falha(conferido.erro);
  const { manifesto } = conferido;
  const entrada = resolve(raiz, manifesto.entry);
  let entradaReal;
  try {
    if (!existsSync(entrada) || !statSync(entrada).isFile()) return falha(`pack "${manifesto.name}": the entry "${manifesto.entry}" named in pack.json does not exist in ${pasta}`);
    entradaReal = realpathSync(entrada);
  } catch {
    return falha(`pack "${manifesto.name}": the entry "${manifesto.entry}" named in pack.json does not exist in ${pasta}`);
  }
  if (!dentro(raiz, entradaReal)) return falha(`pack "${manifesto.name}": the entry "${manifesto.entry}" points outside the pack folder`);
  if (sintaxe) {
    for (const arquivo of arquivosJs(raiz)) {
      const erro = erroDeSintaxe(arquivo);
      if (erro) return falha(`pack "${manifesto.name}": syntax error in ${relative(raiz, arquivo)} (${erro})`);
    }
  }
  const { nomes, certo } = nomesExportados(entrada, raiz);
  const faltam = Object.keys(OBRIGATORIOS).filter((g) => !nomes.has(g));
  if (certo && faltam.length) return falha(`pack "${manifesto.name}": the entry ${manifesto.entry} does not export the required hook${faltam.length > 1 ? "s" : ""} ${faltam.map((f) => `"${f}"`).join(", ")} (see docs/packs.md)`);
  const avisos = certo ? [] : [`pack "${manifesto.name}": some exports of ${manifesto.entry} could not be read without running it; the page checks the hooks when it loads`];
  return { ok: true, pasta, raiz, manifesto, avisos };
}

/** O que /pacote.json responde: o manifesto, ou o erro que a página mostra. */
export const estadoDoPacote = (p) => (p.ok ? { ok: true, manifesto: p.manifesto } : { ok: false, erro: p.erro });
