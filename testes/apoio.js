// Fonte de teste: responde às chamadas com as gravações de testes/gravacoes/t3, feitas a partir de
// respostas reais do T3 com ids, nomes e horários trocados. Pedido sem gravação é erro, para o teste
// acusar chamada que o adaptador não fazia antes.

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const PASTA_DAS_GRAVACOES = join(dirname(fileURLToPath(import.meta.url)), "gravacoes", "t3");

const chave = (nome, args) => `${nome} ${JSON.stringify(Object.fromEntries(Object.entries(args ?? {}).sort(([a], [b]) => (a < b ? -1 : 1))))}`;

export function gravacoes() {
  return readdirSync(PASTA_DAS_GRAVACOES).filter((a) => a.endsWith(".json")).map((a) => ({ arquivo: a, ...JSON.parse(readFileSync(join(PASTA_DAS_GRAVACOES, a), "utf8")) }));
}

export function fonteGravada({ mexer = (g) => g } = {}) {
  const porPedido = new Map(gravacoes().map((g) => [chave(g.pedido.nome, g.pedido.args), g]));
  const chamadas = [];
  return {
    chamadas,
    async chamar(nome, args = {}) {
      chamadas.push({ nome, args });
      // As sondas pedem um item só; servem-se da mesma gravação da leitura cheia.
      const tentativas = [args, { ...args, limit: 100 }, Object.fromEntries(Object.entries(args).filter(([k]) => k !== "limit"))];
      const g = tentativas.map((a) => porPedido.get(chave(nome, a))).find(Boolean);
      if (!g) throw new Error(`sem gravação para ${chave(nome, args)}`);
      const pronto = mexer(structuredClone(g), { nome, args });
      if (pronto.erro) throw new Error(`${nome} failed: ${pronto.erro.code}`);
      return pronto.resposta;
    },
  };
}
