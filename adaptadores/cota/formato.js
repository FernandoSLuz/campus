// O servidor e a demonstração estática interpretam a mesma fonte v1.
// Este módulo não faz leitura de disco, rede nem credenciais.
import { lerJanelas, limitarRotulo } from "./janelas.js";

export class FalhaDaCota extends Error {}
export const MOTIVOS_DO_FORMATO = {
  forma: "the usage source has no list of accounts",
  versao: "the usage source is not in format version 1",
};

/** Do JSON do T3 para o pedaço `cotas`. Lança quando não há lista de contas ou a versão do formato não é a 1. */
export function normalizar(json) {
  if (!json || typeof json !== "object" || !Array.isArray(json.accounts)) throw new FalhaDaCota(MOTIVOS_DO_FORMATO.forma);
  // Outra versão pode manter `accounts` e mudar o sentido dos campos: não é lida como se fosse a 1.
  if (json.version !== 1) throw new FalhaDaCota(MOTIVOS_DO_FORMATO.versao);
  const cotas = [];
  for (const a of json.accounts) {
    if (!a || typeof a !== "object" || !Array.isArray(a.windows)) continue;
    const conta = typeof a.id === "string" && a.id ? a.id : typeof a.id === "number" ? String(a.id) : null;
    if (!conta) continue;
    const disponiveis = a.resetCredits?.availableCount;
    cotas.push({
      conta,
      rotulo: limitarRotulo(a.label) ?? limitarRotulo(conta),
      provedor: typeof a.providerInstanceId === "string" && a.providerInstanceId ? a.providerInstanceId : null,
      ...lerJanelas(a.windows),
      creditos: Number.isInteger(disponiveis) && disponiveis >= 0 ? disponiveis : null,
    });
  }
  return { cotas };
}
