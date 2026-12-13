// Os adaptadores do T3. Cada um cobre um distrito e fala com a fonte só por `fonte.chamar(nome, args)`,
// que devolve a resposta decodificada de uma ferramenta de leitura ou lança erro. A fonte de verdade
// é o cliente de `cliente.js`; nos testes, as respostas gravadas.
//
// Por padrão só se lê o estado das máquinas vinculadas. Com --linked, vinculados.js
// reutiliza estes leitores separadamente para cada ambiente acessível.

import * as mapear from "./mapear.js";

const PAGINA = 100;
const TETO_DE_PAGINAS = 50;
/** Quantas threads vivas têm a atividade lida a cada volta. As atualizadas há menos tempo primeiro. */
export const TETO_DE_ATIVIDADE = 40;
export const ARGS_DE_ATIVIDADE = { view: "activity", limit: 100, maxCharsPerItem: 120 };

const tem = (resposta, campo) => resposta && typeof resposta === "object" && campo in resposta;

// Máquinas, projetos e provedores mudam devagar: são relidos de minuto em minuto, não a cada volta.
// Conversas e pedidos são relidos sempre, porque é deles que sai o "precisa de você".
export const localEnvironment = {
  id: "ambientes",
  cadaMs: 60_000,
  async sondar(fonte) {
    const r = await fonte.chamar("t3_environment_read", {});
    return tem(r, "environmentId") ? { ok: true } : { ok: false, motivo: "t3_environment_read returned no environmentId" };
  },
  async ler(fonte) {
    const local = mapear.ambiente(await fonte.chamar("t3_environment_read", {}), { local: true });
    return { ambientes: [local] };
  },
};

export async function readLinks(fonte, localId) {
  let others;
  try {
    others = mapear.vinculos(await fonte.chamar("t3_environment_links", {})).filter((a) => a.id !== localId);
  } catch {
    return [];
  }
  await Promise.all(others.filter((a) => a.alcancavel).map(async (a) => {
    try {
      a.carga = mapear.ambiente(await fonte.chamar("t3_environment_read", { environmentId: a.id })).carga;
    } catch (error) {
      a.alcancavel = false;
      a.vinculo = { ...a.vinculo, erro: mapear.motivoCurto(String(error?.message ?? "")) ?? mapear.FORA_SEM_ERRO };
    }
  }));
  return others;
}

export const ambientes = {
  ...localEnvironment,
  async ler(fonte) {
    const { ambientes: [local] } = await localEnvironment.ler(fonte);
    return { ambientes: [local, ...await readLinks(fonte, local.id)] };
  },
};

export const projetos = {
  id: "projetos",
  cadaMs: 30_000,
  async sondar(fonte) {
    const r = await fonte.chamar("t3_project_list", { limit: 1 });
    return Array.isArray(r?.projects) ? { ok: true } : { ok: false, motivo: "t3_project_list returned no project list" };
  },
  async ler(fonte) {
    const local = await fonte.chamar("t3_environment_read", {});
    const projetos = new Map();
    let cursor;
    for (let i = 0; i < TETO_DE_PAGINAS; i++) {
      const r = await fonte.chamar("t3_project_list", { limit: PAGINA, ...(cursor == null ? {} : { cursor }) });
      if (!Array.isArray(r?.projects)) throw new Error("no project list");
      for (const p of mapear.projetos(r, local.environmentId)) projetos.set(p.id, p);
      if (r.nextCursor == null) return { projetos: [...projetos.values()] };
      cursor = r.nextCursor;
    }
    throw new Error("too many project pages");
  },
};

const LISTA_CHEIA = "threads:lista-cheia";
export const LISTA_CHEIA_CADA_MS = 60_000;

function currentThreads(source, rows, environment) {
  const rates = source.outputSampler?.collect(rows);
  return { threads: rows.map((row) => {
    const task = mapear.thread(row, environment);
    const rate = rates?.get(task.id);
    if (rate != null) task.outputRate = rate;
    return task;
  }) };
}

export const threads = {
  id: "threads",
  async sondar(fonte) {
    const r = await fonte.chamar("t3_thread_list", { allProjects: true, limit: 1 });
    return Array.isArray(r?.threads) ? { ok: true } : { ok: false, motivo: "t3_thread_list returned no thread list" };
  },
  /**
   * A lista inteira (centenas de threads, quase todas encerradas) é relida de minuto em minuto. Entre uma
   * e outra, cada volta pede só as não encerradas, que cabem numa página, e as encaixa na lista guardada.
   * Quem era não encerrada e sumiu dessa página foi encerrada, arquivada ou apagada: sai do andar já, como
   * encerrada agora, e a leitura inteira seguinte (em até um minuto) diz qual das três foi. Reler tudo na
   * hora custaria nove páginas a cada subagente que termina.
   */
  async ler(fonte, contexto = {}) {
    const paginar = async (extra) => {
      const linhas = [];
      let cursor;
      for (let pagina = 0; pagina < TETO_DE_PAGINAS; pagina++) {
        const r = await fonte.chamar("t3_thread_list", { allProjects: true, ...extra, limit: PAGINA, ...(cursor === undefined ? {} : { cursor }) });
        linhas.push(...r.threads);
        if (r.nextCursor === null || r.nextCursor === undefined) return linhas;
        cursor = r.nextCursor;
      }
      throw new Error(`the thread list went past ${TETO_DE_PAGINAS} pages`);
    };
    const memoria = contexto.guardado;
    const agora = contexto.agora ?? Date.now();
    const antes = memoria?.get(LISTA_CHEIA);
    if (antes && agora - antes.quando < LISTA_CHEIA_CADA_MS) {
      const vivas = await paginar({ settled: false });
      const ids = new Set(vivas.map((t) => t.threadId));
      const porId = new Map(antes.linhas.map((t) => [t.threadId, t.settled || ids.has(t.threadId) ? t : { ...t, settled: true, settledAt: new Date(agora).toISOString() }]));
      for (const t of vivas) porId.set(t.threadId, t);
      const linhas = [...porId.values()];
      memoria.set(LISTA_CHEIA, { ...antes, linhas });
      return currentThreads(fonte, linhas, antes.ambiente);
    }
    const local = await fonte.chamar("t3_environment_read", {});
    const linhas = await paginar({});
    memoria?.set(LISTA_CHEIA, { quando: agora, ambiente: local.environmentId, linhas });
    return currentThreads(fonte, linhas, local.environmentId);
  },
};

export const provedores = {
  id: "provedores",
  cadaMs: 60_000,
  async sondar(fonte) {
    const r = await fonte.chamar("orchestrator_capabilities", {});
    return Array.isArray(r?.providers) ? { ok: true } : { ok: false, motivo: "orchestrator_capabilities returned no providers" };
  },
  async ler(fonte) {
    const r = await fonte.chamar("orchestrator_capabilities", {});
    if (!Array.isArray(r?.providers)) throw new Error("no provider list");
    const provedores = mapear.provedores(r);
    if (!provedores.some((p) => p.omitidos)) return { provedores };

    // O catálogo resumido omite até modelos da mesma família. A própria busca também
    // tem teto. Quando ela o atinge, uma segunda consulta recupera a geração anterior.
    // Um servidor sem busca mantém a lista inicial. Nunca somamos instâncias de fora dela.
    for (const search of ["gpt-", "gpt-5"]) {
      try {
        const extras = mapear.provedores(await fonte.chamar("orchestrator_capabilities", { search }));
        for (const p of provedores) {
          if (!p.omitidos) continue;
          const extra = extras.find((e) => e.id === p.id);
          for (const m of extra?.modelos ?? []) {
            if (!/^(?:openai(?:-api)?\/)?gpt-/i.test(m.id) || p.modelos.some((antigo) => antigo.id === m.id)) continue;
            p.modelos.push(m);
            p.omitidos -= 1;
            if (!p.omitidos) {
              delete p.omitidos;
              break;
            }
          }
        }
        if (!extras.some((e) => e.omitidos && provedores.some((p) => p.id === e.id && p.omitidos))) break;
      } catch {
        break;
      }
    }
    return { provedores };
  },
};

/**
 * O sensor de atividade: uma leitura por thread viva. É daqui que saem "precisa de você" (o campo
 * `pendingRequestCount` não vem na lista), o esforço, a tela aberta e a ferramenta em uso. Thread que falha na leitura
 * fica sem esses sinais; as outras seguem.
 */
export const atividade = {
  id: "atividade",
  depois: ["threads"],
  async sondar(fonte) {
    const r = await fonte.chamar("t3_thread_list", { allProjects: true, limit: 1 });
    const uma = r?.threads?.[0];
    if (!uma) return { ok: true };
    const lida = await fonte.chamar("t3_thread_read", { threadId: uma.threadId, ...ARGS_DE_ATIVIDADE, limit: 1 });
    return tem(lida?.thread, "pendingRequestCount") ? { ok: true } : { ok: false, motivo: "t3_thread_read returned no pendingRequestCount" };
  },
  async ler(fonte, contexto) {
    const vivas = (contexto.pedacos?.threads ?? [])
      .filter((t) => !t.encerrada)
      .sort((a, b) => String(b.atualizadaEm).localeCompare(String(a.atualizadaEm)))
      .slice(0, TETO_DE_ATIVIDADE);
    const pedidos = [];
    const sinais = [];
    let falhas = 0;
    await Promise.all(
      vivas.map(async (t) => {
        try {
          const lida = mapear.atividade(await fonte.chamar("t3_thread_read", { threadId: t.id, ...ARGS_DE_ATIVIDADE }));
          pedidos.push(...lida.pedidos);
          sinais.push(lida.ferramenta ? { ...lida.sinal, ferramenta: lida.ferramenta } : lida.sinal);
        } catch {
          falhas += 1;
        }
      }),
    );
    if (vivas.length && falhas === vivas.length) throw new Error("no open thread answered the activity read");
    const porId = (a, b) => (a.thread < b.thread ? -1 : 1);
    return { pedidos: pedidos.sort(porId), sinais: sinais.sort(porId) };
  },
};

export const ADAPTADORES_T3 = [ambientes, projetos, threads, provedores, atividade];
