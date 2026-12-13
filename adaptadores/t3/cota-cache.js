// Optional local T3 usage adapter (~/.t3/caches/*.json).
// DESLIGADO por padrão para quem instala o Campus; só roda com opt-in explícito (--usage-cache / --cota-cache).
//
// Regra rígida de privacidade (lista positiva de campos):
//   Lê SOMENTE arquivos .json diretamente dentro da pasta de cache (nunca subpastas, nunca symlinks para fora,
//   nunca outros arquivos de ~/.t3) e extrai SOMENTE:
//     - instanceId (identificador do provedor)
//     - enabled, installed, status, auth.status -> estado neutro do provedor
//     - usageLimits.windows[].{ id, kind, label, usedPercent, resetsAt }
//     - usageLimits.resetCredits.availableCount
//   Nunca lê nem devolve auth.email, auth.workspaceId, auth.label, displayName, continuation, skills, paths ou mensagens.
//
// Precisa do catálogo para filtrar arquivos órfãos. No servidor, a leitura sob demanda vem depois
// dos vínculos e pode ser refeita de forma isolada entre duas leituras completas.
// Sem observadores permanentes e sem consultas ao provedor.

import { constants } from "node:fs";
import { lstat, open, readdir, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

import { lerJanelas } from "../cota/janelas.js";

export const TETO_DE_BYTES = 1024 * 1024;
export const TETO_DE_ARQUIVOS = 64;
export const RITMO_MS = 60_000;
const ID_VALIDO = /^[A-Za-z0-9._-]{1,64}$/;

export const MOTIVOS_CACHE = {
  ausente: "the local T3 cache folder was not found",
  vazio: "no provider status was found in the local T3 cache",
  leitura: "the local T3 cache could not be read",
};

/** Caminho padrão do cache local do T3 nesta máquina (~/.t3/caches). */
export const pastaPadraoCache = (casa = homedir()) => join(casa, ".t3", "caches");

/**
 * Converte apenas os quatro campos autorizados (enabled, installed, status, auth.status)
 * para um dos cinco estados neutros de provedor, ou null quando desconhecido.
 */
export function estadoDoCache({ enabled, installed, status, authStatus }) {
  if (enabled === false || status === "disabled") return "desligado";
  if (installed === false) return "ausente";
  if (authStatus === "unauthenticated" || authStatus === "expired" || authStatus === "signed_out") return "deslogado";
  if (status === "warning" || status === "error") return "aviso";
  if (status === "ready") return "pronto";
  return null;
}

/**
 * Extrai de um JSON bruto do cache do T3 SOMENTE os campos da lista positiva.
 * Devolve null para arquivos que não representam uma instância de provedor (ex.: acp-model-options-*.json).
 */
export function extrairDoCache(bruto) {
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return null;
  const id = typeof bruto.instanceId === "string" && ID_VALIDO.test(bruto.instanceId) ? bruto.instanceId : null;
  if (!id) return null;

  const enabled = typeof bruto.enabled === "boolean" ? bruto.enabled : null;
  const installed = typeof bruto.installed === "boolean" ? bruto.installed : null;
  const status = typeof bruto.status === "string" ? bruto.status : null;
  const authStatus = typeof bruto.auth?.status === "string" ? bruto.auth.status : null;
  const estado = estadoDoCache({ enabled, installed, status, authStatus });

  const disponiveis = bruto.usageLimits?.resetCredits?.availableCount;
  const creditos = Number.isInteger(disponiveis) && disponiveis >= 0 ? disponiveis : null;

  return {
    conta: id,
    rotulo: null,
    provedor: id,
    estado,
    ...lerJanelas(bruto.usageLimits?.windows),
    creditos,
  };
}

// Um refresh pode gravar no mesmo arquivo ou substituí-lo por renomeação.
// O identificador e a data de troca distinguem até gravações do mesmo tamanho.
function versao(info) {
  return [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join("/");
}

/** Mantém só os campos filtrados. Uma leitura instável volta a ser tentada na próxima passada. */
async function lerItem(caminho, anterior) {
  let arquivo;
  try {
    if (anterior) {
      const info = await lstat(caminho, { bigint: true });
      if (!info.isFile()) return null;
      if (versao(info) === anterior.versao) return anterior;
    }
    // O T3 pode trocar o arquivo entre a listagem e a abertura. Só aceitamos arquivos diretos.
    arquivo = await open(caminho, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const info = await arquivo.stat({ bigint: true });
    if (!info.isFile() || info.size > TETO_DE_BYTES) return null;
    const caixa = Buffer.alloc(Number(info.size) + 1);
    let lidos = 0;
    for (;;) {
      const { bytesRead } = await arquivo.read(caixa, lidos, caixa.length - lidos, null);
      if (!bytesRead) break;
      lidos += bytesRead;
      if (lidos >= caixa.length) return null;
    }
    if (lidos !== Number(info.size) || versao(info) !== versao(await arquivo.stat({ bigint: true }))) return null;
    const item = extrairDoCache(JSON.parse(caixa.subarray(0, lidos).toString("utf8")));
    return { versao: versao(info), item };
  } catch {
    return null;
  } finally {
    await arquivo?.close();
  }
}

/**
 * Lê os arquivos .json diretamente dentro de `pasta` (~/.t3/caches) e devolve `{ cotas }`.
 * Ignora subpastas, links simbólicos, arquivos fora de formato ou malformados.
 */
export async function lerCacheT3(pasta = pastaPadraoCache()) {
  const { cotas } = await lerPasta(pasta);
  return { cotas };
}

async function lerPasta(pasta, anteriores) {
  let raizReal;
  let entradas;
  try {
    raizReal = await realpath(resolve(pasta));
    entradas = await readdir(raizReal, { withFileTypes: true });
  } catch (erro) {
    throw new Error(erro?.code === "ENOENT" ? MOTIVOS_CACHE.ausente : MOTIVOS_CACHE.leitura);
  }

  const arquivos = entradas
    .filter((e) => e.isFile() && e.name.endsWith(".json") && !e.name.startsWith("."))
    .map((e) => e.name)
    .sort()
    .slice(0, TETO_DE_ARQUIVOS);

  const cotas = [];
  const vistos = new Set();
  const guardados = new Map();
  for (const nome of arquivos) {
    const caminho = join(raizReal, nome);
    const leitura = await lerItem(caminho, anteriores?.get(caminho));
    if (!leitura) continue;
    guardados.set(caminho, leitura);
    const { item } = leitura;
    if (!item || vistos.has(item.provedor)) continue;
    vistos.add(item.provedor);
    cotas.push(item);
  }

  if (!cotas.length) throw new Error(MOTIVOS_CACHE.vazio);
  return { cotas, guardados };
}

/**
 * A cada leitura do mundo só reabre arquivos alterados. A cada minuto relê também
 * os demais, para sistemas de arquivos com datas de baixa resolução.
 * `depois: ["provedores"]` evita gerar genéricos para arquivos antigos de provedores que o T3 não anuncia.
 */
export function criarAdaptadorCotaCache({ pasta = pastaPadraoCache(), ritmoMs = RITMO_MS, relogio = () => Date.now() } = {}) {
  let ultima = null; // { quando, cotas } ou { quando, motivo }
  let emCurso = null;
  let guardados = null;
  let completaEm = -Infinity;
  async function atualizar() {
    const agora = relogio();
    const completa = !guardados || agora - completaEm >= ritmoMs || agora < completaEm;
    try {
      const leitura = await lerPasta(pasta, completa ? null : guardados);
      guardados = leitura.guardados;
      if (completa) completaEm = agora;
      ultima = { cotas: leitura.cotas, quando: agora };
    } catch (erro) {
      guardados = null;
      ultima = { motivo: erro?.message || MOTIVOS_CACHE.leitura, quando: agora };
    } finally {
      emCurso = null;
    }
    return ultima;
  }
  const buscar = () => (emCurso ??= atualizar());

  return {
    id: "cota",
    depois: ["provedores"],
    origem: pasta,
    porInstancia: true,
    sobDemanda: true,
    get ultima() {
      return ultima;
    },
    get emCurso() {
      return emCurso;
    },
    async sondar() {
      await buscar();
      return ultima.motivo ? { ok: false, motivo: ultima.motivo } : { ok: true };
    },
    async ler(_fonte, contexto = {}) {
      // A pasta é local e limitada em tamanho. Ao voltar de uma aba fechada, a
      // primeira resposta já leva a nova leitura, mesmo sem uma segunda volta.
      await buscar();
      if (ultima.motivo) throw new Error(ultima.motivo);
      const anunciados = contexto?.pedacos?.provedores;
      if (Array.isArray(anunciados) && anunciados.length) {
        const ids = new Set(anunciados.map((p) => p?.id).filter(Boolean));
        return { cotas: ultima.cotas.filter((c) => ids.has(c.provedor)) };
      }
      return { cotas: ultima.cotas };
    },
  };
}
