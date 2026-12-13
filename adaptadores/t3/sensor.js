// Os adaptadores do sensor (marco 3): a doca de PRs, a sala de máquinas (tarefas agendadas) e os visitantes.
// Ficam fora de `ADAPTADORES_T3` (o servidor soma as duas listas) para as provas de leitura do marco 1 e 2
// continuarem medindo o mesmo que mediam. Cada um tem teto de leitura (decisão 5 do contrato do marco 3):
//  - PRs: só das salas vivas ou que mudaram nos últimos 30 min, no máximo 1 leitura por sala por minuto e 8
//    por volta; o evento `pr.watch_wake` da sala adianta a leitura dela (ainda dentro das 8);
//  - tarefas agendadas: 1 leitura por projeto com sala, por minuto;
//  - eventos: no ritmo que o T3 pede (`nextPollMs`, 30 s medido), nunca mais que a cada 10 s.
// O estado entre voltas (o que já foi lido, cursores) fica em `contexto.guardado`, o mesmo mapa do mundo vivo.

import { JANELA_RECENTE_MS } from "../../nucleo/mundo.js";
import { T } from "../../nucleo/textos.js";
import * as mapear from "./mapear.js";

export const PRS_POR_VOLTA = 8;
export const PRS_CADA_MS = 60_000;
export const JANELA_DOS_PRS_MS = 30 * 60_000;
export const AGENDA_CADA_MS = 60_000;
export const EVENTOS_NO_MINIMO_MS = 10_000;
const EVENTOS_PADRAO_MS = 30_000;

const tempo = (v) => {
  const t = typeof v === "number" ? v : Date.parse(v ?? "");
  return Number.isFinite(t) ? t : null;
};
const ritmo = (r) => Math.max(EVENTOS_NO_MINIMO_MS, Number.isFinite(r?.nextPollMs) ? r.nextPollMs : EVENTOS_PADRAO_MS);
/** Erro de ferramenta que o T3 não oferece vira o motivo dito pelo Campus; o resto passa como veio. */
const motivo = (erro, nome) => (/tool_not_found|unknown tool|not found/i.test(String(erro?.message)) ? new Error(T.sensor.semFerramenta(nome)) : erro);
const estadoEm = (contexto, chave, novo) => {
  const g = contexto?.guardado;
  let e = g?.get(chave);
  if (!e) {
    e = novo();
    g?.set(chave, e);
  }
  return e;
};

/** Threads que podem ter sala e que valem a leitura de PRs agora: vivas, ou mexidas nos últimos 30 min. */
export function salasDosPrs(threads, agora) {
  return (threads ?? []).filter((t) => t.parentesco !== "subagente" && (!t.encerrada || agora - (tempo(t.atualizadaEm) ?? tempo(t.encerradaEm) ?? -Infinity) <= JANELA_DOS_PRS_MS));
}

export const prs = {
  id: "prs",
  depois: ["threads"],
  async sondar(fonte) {
    const r = await fonte.chamar("t3_thread_list", { allProjects: true, limit: 1 });
    const uma = r?.threads?.[0];
    if (!uma) return { ok: true };
    try {
      const lida = await fonte.chamar("list_thread_pull_requests", { threadId: uma.threadId });
      return Array.isArray(lida?.pullRequests) ? { ok: true } : { ok: false, motivo: "list_thread_pull_requests returned no pull request list" };
    } catch (erro) {
      return { ok: false, motivo: motivo(erro, "pull requests").message };
    }
  },
  async ler(fonte, contexto = {}) {
    const agora = contexto.agora ?? Date.now();
    const e = estadoEm(contexto, "prs:estado", () => ({ porThread: new Map(), acordar: new Set(), cursor: null, proximoEvento: -Infinity }));
    const threads = contexto.pedacos?.threads ?? [];
    const candidatas = salasDosPrs(threads, agora);
    const ids = new Set(candidatas.map((t) => t.id));

    // O vigia de PR: o evento acorda a sala, e a leitura dela passa à frente. Sem eventos, segue no minuto.
    if (typeof fonte.eventos === "function" && agora >= e.proximoEvento) {
      try {
        const r = await fonte.eventos("pr.watch_wake", { cursor: e.cursor, args: { includeSubagentChildren: true } });
        // Primeira leitura (cursor nulo) só pega o cursor; `truncated` com cursor guardado é o T3 que
        // reiniciou: o que vier é o buffer inteiro, não uma rajada de despertares.
        if (e.cursor !== null && !r?.truncated) for (const ev of r?.events ?? []) if (typeof ev?.data?.threadId === "string") e.acordar.add(ev.data.threadId);
        if (typeof r?.cursor === "string") e.cursor = r.cursor;
        e.proximoEvento = agora + ritmo(r);
      } catch {
        e.proximoEvento = agora + EVENTOS_PADRAO_MS;
      }
    }

    const ultima = (id) => e.porThread.get(id)?.quando ?? -Infinity;
    const devidas = candidatas
      .filter((t) => e.acordar.has(t.id) || agora - ultima(t.id) >= PRS_CADA_MS)
      .sort((a, b) => Number(e.acordar.has(b.id)) - Number(e.acordar.has(a.id)) || ultima(a.id) - ultima(b.id) || (a.id < b.id ? -1 : 1))
      .slice(0, PRS_POR_VOLTA);
    let falhas = 0;
    let ultimoErro = null;
    await Promise.all(
      devidas.map(async (t) => {
        try {
          const r = await fonte.chamar("list_thread_pull_requests", { threadId: t.id });
          e.porThread.set(t.id, { quando: agora, prs: mapear.prs(r, t.id) });
          e.acordar.delete(t.id);
        } catch (erro) {
          falhas += 1;
          ultimoErro = erro;
        }
      }),
    );
    if (devidas.length && falhas === devidas.length && !candidatas.some((t) => e.porThread.has(t.id))) throw motivo(ultimoErro, "pull requests");
    // Esquece quem saiu da lista ou ficou velho demais para ter sala; quem saiu das candidatas mas ainda pode
    // estar no andar (encerrada há menos de um dia) fica com a última leitura.
    const existe = new Map(threads.map((t) => [t.id, t]));
    for (const id of e.porThread.keys()) {
      const t = existe.get(id);
      const fim = t ? (tempo(t.encerradaEm) ?? tempo(t.atualizadaEm)) : null;
      if (!t || (t.encerrada && !ids.has(id) && (fim === null || agora - fim > JANELA_RECENTE_MS))) e.porThread.delete(id);
    }
    for (const id of e.acordar) if (!ids.has(id)) e.acordar.delete(id);
    return { prs: [...e.porThread.keys()].sort().flatMap((id) => e.porThread.get(id).prs) };
  },
};

/** Projetos que têm (ou podem ter) sala: os de threads de topo vivas, fixadas ou encerradas há menos de um dia. */
export function projetosComSala(threads, agora) {
  const ids = new Set();
  for (const t of threads ?? []) {
    if (t.parentesco === "subagente" || !t.projeto) continue;
    const fim = tempo(t.encerradaEm) ?? tempo(t.atualizadaEm);
    if (!t.encerrada || t.fixada || (fim !== null && agora - fim <= JANELA_RECENTE_MS)) ids.add(t.projeto);
  }
  return [...ids].sort();
}

export const agenda = {
  id: "agenda",
  depois: ["threads"],
  cadaMs: AGENDA_CADA_MS,
  async sondar(fonte) {
    const r = await fonte.chamar("t3_project_list", { limit: 1 });
    const um = r?.projects?.[0];
    if (!um) return { ok: true };
    try {
      const lida = await fonte.chamar("list_scheduled_tasks", { projectId: um.id });
      return Array.isArray(lida?.tasks) ? { ok: true } : { ok: false, motivo: "list_scheduled_tasks returned no task list" };
    } catch (erro) {
      return { ok: false, motivo: motivo(erro, "scheduled tasks").message };
    }
  },
  async ler(fonte, contexto = {}) {
    const agora = contexto.agora ?? Date.now();
    const projetos = projetosComSala(contexto.pedacos?.threads, agora);
    const tarefas = [];
    let falhas = 0;
    let ultimoErro = null;
    await Promise.all(
      projetos.map(async (id) => {
        try {
          tarefas.push(...mapear.agenda(await fonte.chamar("list_scheduled_tasks", { projectId: id }), id));
        } catch (erro) {
          falhas += 1;
          ultimoErro = erro;
        }
      }),
    );
    if (projetos.length && falhas === projetos.length) throw motivo(ultimoErro, "scheduled tasks");
    return { agenda: tarefas.sort((a, b) => (a.id < b.id ? -1 : 1)) };
  },
};

/** Quanto um pedido de visitante sem resolução fica no mundo: o tempo do link de convidado. */
export const VISITA_MS = 24 * 60 * 60 * 1000;
const PEDIDO = "thread.guest_request";
const RESOLVIDO = "thread.guest_request_resolved";
// Cursor de outra partida: o T3 responde com tudo o que guardou desde que subiu (e `truncated`).
const PARTIDA = "campus-partida.0";

export const visitantes = {
  id: "visitantes",
  async sondar(fonte) {
    if (typeof fonte.eventos !== "function") return { ok: false, motivo: T.sensor.semEventos };
    const r = await fonte.eventos(PEDIDO, { cursor: null });
    return typeof r?.cursor === "string" ? { ok: true } : { ok: false, motivo: "events/poll returned no cursor" };
  },
  /**
   * Pedido de visitante pendente: `thread.guest_request` sem o `_resolved` do mesmo `guestMessageId`. A primeira
   * leitura pede o que o T3 guardou desde que subiu (cursor de outra partida); as seguintes, só o que veio
   * depois. `truncated` com cursor guardado é o T3 que reiniciou: os dois são relidos do começo e o estado
   * recomeça do que veio. Pedido sem resolução some depois de 24 h (o link de visitante vence).
   */
  async ler(fonte, contexto = {}) {
    if (typeof fonte.eventos !== "function") throw new Error(T.sensor.semEventos);
    const agora = contexto.agora ?? Date.now();
    const e = estadoEm(contexto, "visitantes:estado", () => ({ cursores: { [PEDIDO]: PARTIDA, [RESOLVIDO]: PARTIDA }, proximo: -Infinity, pendentes: new Map(), resolvidos: new Set() }));
    if (agora >= e.proximo) {
      // Lê os dois antes de avançar qualquer cursor: uma falha no meio não perde eventos.
      const lerOsDois = async (cursores) => {
        const r = {};
        for (const nome of [PEDIDO, RESOLVIDO]) r[nome] = await fonte.eventos(nome, { cursor: cursores[nome], args: { includeSubagentChildren: true } });
        return r;
      };
      let lidos = await lerOsDois(e.cursores);
      // Um dos dois voltou truncado com cursor guardado: o T3 reiniciou. Relê os dois do começo, para que
      // pedidos e resoluções venham do mesmo buffer (senão um pedido já resolvido voltaria como pendente).
      if ([PEDIDO, RESOLVIDO].some((n) => lidos[n]?.truncated && e.cursores[n] !== PARTIDA)) lidos = await lerOsDois({ [PEDIDO]: PARTIDA, [RESOLVIDO]: PARTIDA });
      for (const nome of [PEDIDO, RESOLVIDO]) if (typeof lidos[nome]?.cursor === "string") e.cursores[nome] = lidos[nome].cursor;
      e.proximo = agora + Math.max(ritmo(lidos[PEDIDO]), ritmo(lidos[RESOLVIDO]));
      if (lidos[PEDIDO]?.truncated || lidos[RESOLVIDO]?.truncated) {
        e.pendentes.clear();
        e.resolvidos.clear();
      }
      for (const ev of lidos[RESOLVIDO]?.events ?? []) {
        const id = ev?.data?.guestMessageId ?? ev?.data?.id;
        if (typeof id !== "string") continue;
        e.pendentes.delete(id);
        e.resolvidos.add(id);
      }
      for (const ev of lidos[PEDIDO]?.events ?? []) {
        const d = ev?.data;
        const id = d?.guestMessageId ?? d?.id;
        if (typeof id !== "string" || e.resolvidos.has(id)) continue;
        e.pendentes.set(id, { id, thread: typeof d.threadId === "string" ? d.threadId : null, desde: d.occurredAt ?? ev.timestamp ?? null, ate: null });
      }
      // O conjunto dos resolvidos só serve para casar com pedido que ainda não chegou: não cresce para sempre.
      if (e.resolvidos.size > 500) e.resolvidos = new Set([...e.resolvidos].slice(-250));
    }
    for (const [id, v] of e.pendentes) if (agora - (tempo(v.desde) ?? agora) > VISITA_MS) e.pendentes.delete(id);
    return { visitantes: [...e.pendentes.values()].sort((a, b) => (a.id < b.id ? -1 : 1)).map((v) => ({ ...v })) };
  },
};

export const ADAPTADORES_SENSOR = [prs, agenda, visitantes];
