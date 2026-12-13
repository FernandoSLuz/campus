// Adaptador da cota: lê o JSON que o T3 define para uma fonte externa de cota (o formato de
// `usageLimitSources`, fonte de tipo http) de um arquivo local ou de um endereço http(s), e devolve o
// pedaço `cotas` do contrato. Não sabe nada do T3 além desse formato:
//
//   { "version": 1, "accounts": [ { "id", "label", "providerInstanceId"?, "resetCredits"?: { "availableCount" },
//       "windows": [ { "id", "kind": "session" | "daily" | "weekly" | "monthly" | "other", "label", "usedPercent", "resetsAt"? } ] } ] }
//
// Tolerante: campo a mais é ignorado, conta malformada sai sem derrubar as outras, `usedPercent` fora de
// 0 a 100 é cortado para a faixa, `kind` desconhecido vira "outra", rótulos cortados em 40 letras inteiras.
// Limites: 1 MB lidos no máximo (arquivo ou resposta), 10 s de prazo no endereço, só http: e https:, sem
// usuário e senha no endereço, só a versão 1 do formato.
//
// Ritmo: relê de minuto em minuto, e a leitura nunca segura o resto do mundo. Só a sonda da partida
// espera a fonte (é ela que diz se a fonte responde); depois, quem pede recebe na hora a última leitura
// e a seguinte corre por trás. Uma falha fica guardada até a próxima tentativa, um minuto depois.

import { open } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve, sep } from "node:path";

import { FalhaDaCota, MOTIVOS_DO_FORMATO, normalizar } from "./formato.js";
export { normalizar };

export const TETO_DE_BYTES = 1024 * 1024;
export const PRAZO_MS = 10_000;
export const RITMO_MS = 60_000;
const TETO_DE_REDIRECIONAMENTOS = 3;

/** Erro com motivo fixo, em inglês, sem caminho nem endereço: é o que a página mostra em "em obras". */
const falha = (motivo) => new FalhaDaCota(motivo);
export const MOTIVOS = {
  ausente: "the usage source was not found",
  grande: "the usage source is larger than 1 MB",
  json: "the usage source is not valid JSON",
  ...MOTIVOS_DO_FORMATO,
  credenciais: "the usage source address must not carry a user or password",
  prazo: "the usage source did not answer within 10 s",
  esquema: "the usage source must be a file or an http(s) address",
  redireciona: "the usage source redirected outside http(s)",
  rede: "the usage source could not be reached",
  status: (n) => `the usage source answered HTTP ${n}`,
  leitura: "the usage source could not be read",
};

const ehEndereco = (origem) => /^[a-z][a-z0-9+.-]*:\/\//i.test(origem);

const temCredenciais = (url) => Boolean(url.username || url.password);

/**
 * A origem dada na linha de comando ou em T3_CAMPUS_COTA: endereço http(s) como veio; arquivo pelo caminho
 * inteiro. Recusa outro esquema, endereço com usuário e senha (o pedido não os envia; a recusa não os
 * repete) e a pasta interna do T3 (~/.t3), cuja leitura depende de uma decisão pendente.
 */
export function origemDaCota(origem, { casa = homedir() } = {}) {
  if (typeof origem !== "string" || !origem) throw new Error("--usage requires a file path or an http(s) URL");
  if (ehEndereco(origem)) {
    if (!/^https?:\/\//i.test(origem)) throw new Error("--usage only accepts http: or https: URLs");
    let url;
    try {
      url = new URL(origem);
    } catch {
      throw new Error("--usage received an unreadable URL");
    }
    if (temCredenciais(url)) throw new Error("--usage does not accept a user or password in the URL");
    return origem;
  }
  const caminho = resolve(origem);
  const interna = resolve(casa, ".t3");
  if (caminho === interna || caminho.startsWith(interna + sep)) throw new Error("--usage does not read T3's internal folder (~/.t3); use --usage-cache to opt in to ~/.t3/caches");
  return caminho;
}

/** A origem como pode aparecer num log: endereço sem usuário, senha, consulta nem âncora. */
export function origemParaLog(origem) {
  if (!ehEndereco(origem)) return origem;
  try {
    const url = new URL(origem);
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    return url.toString();
  } catch {
    return "(invalid address)";
  }
}

async function lerArquivo(caminho) {
  let arquivo;
  try {
    arquivo = await open(caminho, "r");
  } catch {
    throw falha(MOTIVOS.ausente);
  }
  try {
    // Conta os bytes lidos (não o tamanho anunciado): lê no máximo 1 MB + 1.
    const caixa = Buffer.alloc(TETO_DE_BYTES + 1);
    let lidos = 0;
    for (;;) {
      const { bytesRead } = await arquivo.read(caixa, lidos, caixa.length - lidos, null);
      if (!bytesRead) break;
      lidos += bytesRead;
      if (lidos > TETO_DE_BYTES) throw falha(MOTIVOS.grande);
    }
    return caixa.subarray(0, lidos).toString("utf8");
  } catch (erro) {
    throw erro instanceof FalhaDaCota ? erro : falha(MOTIVOS.leitura);
  } finally {
    await arquivo.close();
  }
}

async function lerEndereco(origem, prazoMs) {
  // O prazo vale para tudo: redirecionamentos, cabeçalho e corpo.
  const sinal = AbortSignal.timeout(prazoMs);
  let url = new URL(origem);
  try {
    for (let saltos = 0; ; saltos++) {
      if (url.protocol !== "http:" && url.protocol !== "https:") throw falha(saltos ? MOTIVOS.redireciona : MOTIVOS.esquema);
      // O pedido não leva usuário e senha do endereço (o Node recusa): dizer isso, em vez de "sem rede".
      if (temCredenciais(url)) throw falha(MOTIVOS.credenciais);
      const resposta = await fetch(url, { redirect: "manual", signal: sinal, headers: { accept: "application/json" } });
      if (resposta.status >= 300 && resposta.status < 400 && resposta.headers.get("location")) {
        await resposta.body?.cancel();
        if (saltos >= TETO_DE_REDIRECIONAMENTOS) throw falha(MOTIVOS.rede);
        url = new URL(resposta.headers.get("location"), url);
        continue;
      }
      if (!resposta.ok) {
        await resposta.body?.cancel();
        throw falha(MOTIVOS.status(resposta.status));
      }
      const partes = [];
      let lidos = 0;
      for await (const parte of resposta.body ?? []) {
        lidos += parte.byteLength;
        if (lidos > TETO_DE_BYTES) throw falha(MOTIVOS.grande);
        partes.push(parte);
      }
      return Buffer.concat(partes).toString("utf8");
    }
  } catch (erro) {
    if (erro instanceof FalhaDaCota) throw erro;
    if (sinal.aborted) throw falha(MOTIVOS.prazo);
    throw falha(MOTIVOS.rede);
  }
}

/** Lê a origem (arquivo ou endereço) e devolve o pedaço. Toda falha sai com um dos MOTIVOS. */
export async function lerCota(origem, { prazoMs = PRAZO_MS } = {}) {
  if (ehEndereco(origem) && !/^https?:\/\//i.test(origem)) throw falha(MOTIVOS.esquema);
  const texto = ehEndereco(origem) ? await lerEndereco(origem, prazoMs) : await lerArquivo(origem);
  let json;
  try {
    json = JSON.parse(texto);
  } catch {
    throw falha(MOTIVOS.json);
  }
  return normalizar(json);
}

const motivoDe = (erro) => (erro instanceof FalhaDaCota ? erro.message : MOTIVOS.leitura);

/**
 * O adaptador `cota` para uma origem dada na linha de comando.
 * `relogio`, `prazoMs` e `ritmoMs` existem para os testes.
 */
export function criarAdaptadorCota(origem, { prazoMs = PRAZO_MS, ritmoMs = RITMO_MS, relogio = () => Date.now() } = {}) {
  if (typeof origem !== "string" || !origem) throw new Error("the usage source must be a file or a URL");
  let ultima = null; // { quando, cotas } ou { quando, motivo }
  let emCurso = null;
  const buscar = () =>
    (emCurso ??= lerCota(origem, { prazoMs })
      .then(
        (r) => ({ cotas: r.cotas }),
        (erro) => ({ motivo: motivoDe(erro) }),
      )
      .then((r) => {
        ultima = { ...r, quando: relogio() };
        emCurso = null;
        return ultima;
      }));
  const vencida = () => !ultima || relogio() - ultima.quando >= ritmoMs;
  return {
    id: "cota",
    origem,
    /** Última leitura terminada, para os testes. */
    get ultima() {
      return ultima;
    },
    /** A leitura que está correndo por trás, se houver (os testes esperam por ela). */
    get emCurso() {
      return emCurso;
    },
    async sondar() {
      // A primeira sonda espera a fonte; as seguintes (fonte em obras) tentam de novo por trás, no ritmo.
      if (!ultima) await buscar();
      else if (vencida()) buscar();
      return ultima.motivo ? { ok: false, motivo: ultima.motivo } : { ok: true };
    },
    async ler() {
      if (vencida()) buscar();
      if (!ultima) await buscar();
      if (ultima.motivo) throw new Error(ultima.motivo);
      return { cotas: ultima.cotas };
    },
  };
}
