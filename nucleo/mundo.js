// Modelo neutro do mundo: uma árvore de dados simples (ambiente → projeto → sala → subagente, mais
// provedor → modelo), sem nada de 3D e sem nada do T3. Os adaptadores entregam "pedaços" soltos;
// `compor` junta os pedaços, decide o estado de cada sala e quem ganha sala, e pede ao livro
// (`registro.js`) as vagas e os tons que não mudam entre execuções.

import { fracaoDeUso, TETO_DE_JANELAS } from "./uso.js";

export const VERSAO = 1;

/** Estados de uma sala. Os quatro primeiros têm cor reservada; os outros são neutros. */
export const ESTADOS = ["precisa-de-voce", "erro", "trabalhando", "concluido", "dormindo", "parado", "encerrada"];

/** Situações que um adaptador pode declarar para uma thread. Qualquer outra vira "desconhecida". */
export const SITUACOES = ["trabalhando", "concluido", "erro", "parado"];

export const PEDIDOS = ["pergunta", "aprovacao"];

/**
 * Tipos neutros de ferramenta (o sensor do marco 3). Os adaptadores traduzem o nome que a fonte dá para um
 * destes; tipo fora da lista vira `generico` com o que veio de rótulo.
 */
export const FERRAMENTAS = ["terminal", "edicao", "leitura", "busca", "navegador", "aparelho", "visual", "pr", "agenda", "delegacao", "pergunta", "mcp", "codigo", "generico"];
/** Estados de um PR, de uma checagem e do último resultado de uma tarefa agendada. */
export const ESTADOS_DE_PR = ["aberto", "rascunho", "mesclado", "fechado"];
export const CHECKS = ["rodando", "falhou", "passou"];
export const RESULTADOS_DE_TAREFA = ["ok", "falhou", "rodando"];
/** Tetos por andar: PRs na doca e tarefas na sala de máquinas. */
export const TETO_DE_PRS = 12;
export const TETO_DE_TAREFAS = 8;
/** Tamanho máximo, em letras, do título de PR e de tarefa e do rótulo de uma ferramenta. */
export const TETO_DO_TITULO = 60;
export const TETO_DO_ROTULO_DA_FERRAMENTA = 24;

// Only the shared taxonomy crosses into the scene. A tool observed in
// history must never silently turn into a grant or a live action.
function toolFacts(source) {
  const facts = {};
  for (const field of ["available", "observed"]) {
    if (!Array.isArray(source?.[field])) continue;
    const valid = [...new Set(source[field].filter(k => FERRAMENTAS.includes(k)))];
    if (valid.length) facts[field] = valid;
  }
  return facts;
}
/** A sala trabalha (e então tem ferramenta em uso) nestes estados. */
const TRABALHA = new Set(["trabalhando", "precisa-de-voce"]);

/** Quanto tempo uma sala encerrada continua no andar antes de ir para o arquivo. */
export const JANELA_RECENTE_MS = 24 * 60 * 60 * 1000;

/** Teto de salas por andar. Sala viva nunca é cortada; as encerradas mais antigas saem primeiro. */
export const TETO_DE_SALAS = 24;

/**
 * O arquivo do prédio (marco 4): a sala encerrada que sai do andar continua no mundo, em `salas[]` com
 * `arquivada: true`. A lista leva no máximo este tanto por projeto (as encerradas mais recentes); a contagem em
 * `projeto.arquivo` é a de todas.
 */
export const TETO_DO_ARQUIVO = 48;

/** Tipos de alarme de um prédio, da pressão da máquina; com mais de um tipo ao mesmo tempo, "varios". */
export const ALARMES = ["memoria", "cpu", "disco", "es"];
export const ALARME_VARIOS = "varios";
/** Tamanho máximo do motivo de um vínculo fora de alcance. */
export const TETO_DO_ERRO_DO_VINCULO = 80;

/** As salas do andar (quem desenha o andar usa estas): as de `mundo.salas` que não estão no arquivo. */
export const noAndar = (mundo) => (mundo?.salas ?? []).filter((s) => !s.arquivada);

const lista = (v) => (Array.isArray(v) ? v : []);
const tempo = (v) => {
  const t = typeof v === "number" ? v : Date.parse(v ?? "");
  return Number.isFinite(t) ? t : null;
};
const porId = (itens) => new Map(itens.map((i) => [i.id, i]));

// A work state can include a queue or a wait. Never retain a previous
// model's speed on a paused, settled or input-blocked desk.
function outputOf(task, state) {
  if (state !== "trabalhando") return {};
  if (task.processing === false) return { processing: false };
  const rate = task.outputRate;
  return Number.isFinite(rate) && rate >= 0 && rate <= Number.MAX_SAFE_INTEGER ? { outputRate: rate } : {};
}

/**
 * Estado de uma sala, do sinal mais urgente para o menos. Uma thread com pedido pendente precisa de
 * você mesmo que continue rodando, e uma encerrada continua em erro se terminou em erro e é recente.
 */
export function estadoDaSala(thread, pedido, agora) {
  if (pedido) return "precisa-de-voce";
  if (thread.encerrada) return "encerrada";
  const adiada = tempo(thread.adiadaAte);
  // Keep an indefinite pause when the source omits the wake-up time.
  // A valid deadline still wakes the desk between source refreshes.
  if (adiada === null ? thread.paused === true : adiada > agora) return "dormindo";
  if (thread.situacao === "erro") return "erro";
  if (thread.situacao === "trabalhando") return "trabalhando";
  if (thread.situacao === "concluido") return "concluido";
  return "parado";
}

/** Sobe pelos pais até a thread que não é subagente: é ela que tem (ou teria) a sala. */
function donoDaSala(thread, threads, promovidas = null) {
  let atual = thread;
  for (let i = 0; i < 32 && atual.parentesco === "subagente" && atual.pai; i++) {
    const pai = threads.get(atual.pai);
    if (!pai) return null;
    atual = pai;
    if (promovidas?.has(atual.id)) return atual;
  }
  return atual.parentesco === "subagente" ? null : atual;
}

/** Quantas baias uma sala tem. Vaga de baia daqui para cima é "fora das baias" (quem desenha mostra como "+N"). */
export const BAIAS_POR_SALA = 4;

/**
 * A baia de cada subagente ativo de uma sala (id → vaga), escrita no livro (grupo `baia:<sala>`):
 *  1. quem saiu solta a baia (sem guardar: ninguém volta para ela de propósito);
 *  2. quem estava fora das baias passa para a que vagou, em ordem de id (alguém de fora ao lado de baia
 *     vazia seria mentira, e é aqui, no livro que todas as páginas leem, que a mudança fica escrita);
 *  3. quem chega pega a menor vaga livre, em ordem de id.
 * Quem tem baia não troca nem perde a baia enquanto está ativo, e o resultado não depende de quem lê.
 */
export function baiasNoLivro(livro, sala, ids, baias = BAIAS_POR_SALA) {
  const grupo = `baia:${sala}`;
  const emOrdem = [...ids].sort();
  const ativos = new Set(emOrdem);
  const tinham = new Set(livro.ocupantes?.(grupo) ?? []);
  for (const id of [...tinham].sort()) if (!ativos.has(id)) livro.soltar(grupo, id, { esquecer: true });
  const vagas = new Map(emOrdem.filter((id) => tinham.has(id)).map((id) => [id, livro.vaga(grupo, id)]));
  const tomadas = new Set(vagas.values());
  const haBaiaLivre = () => Array.from({ length: baias }, (_, i) => i).some((i) => !tomadas.has(i));
  for (const id of emOrdem) {
    const vaga = vagas.get(id);
    if (vaga === undefined || vaga < baias) continue;
    if (!haBaiaLivre()) break;
    // Solta sem guardar e pede de novo: o livro dá a menor vaga livre, que é uma baia.
    livro.soltar(grupo, id, { esquecer: true });
    const nova = livro.vaga(grupo, id);
    tomadas.delete(vaga);
    tomadas.add(nova);
    vagas.set(id, nova);
  }
  for (const id of emOrdem) vagas.set(id, livro.vaga(grupo, id));
  return vagas;
}

/**
 * Junta os pedaços dos adaptadores no mundo.
 *
 * @param {object} pedacos  { ambientes, projetos, threads, pedidos, provedores, sinais }, cada um opcional
 * @param {object} opcoes   { livro, agora, fontes, janelaRecenteMs, tetoDeSalas }
 */
export function compor(pedacos, { livro, agora = Date.now(), fontes = [], janelaRecenteMs = JANELA_RECENTE_MS, tetoDeSalas = TETO_DE_SALAS, archiveIndex } = {}) {
  if (!livro) throw new Error("a room registry is required to build the world");
  const threads = porId(lista(pedacos.threads));
  const sinais = new Map(lista(pedacos.sinais).map((s) => [s.thread, s]));
  const genericos = [];

  // Pedidos pendentes: o mais antigo de cada thread decide o tipo e a espera.
  const pedidoDe = new Map();
  for (const p of lista(pedacos.pedidos)) {
    if (!threads.has(p.thread)) continue;
    const tipo = PEDIDOS.includes(p.tipo) ? p.tipo : "pergunta";
    if (!PEDIDOS.includes(p.tipo)) genericos.push({ tipo: "pedido", rotulo: String(p.tipo), onde: p.thread });
    const desde = tempo(p.desde) ?? agora;
    const atual = pedidoDe.get(p.thread);
    if (!atual || desde < atual.desde) pedidoDe.set(p.thread, { tipo, desde, quantos: (atual?.quantos ?? 0) + 1 });
    else atual.quantos += 1;
  }

  // Subagentes contam na sala de quem os lançou, por mais fundo que estejam.
  // Subagente cujo pai não veio na lista (thread arquivada ou apagada) fica órfão: entra só na conta.
  // Uma exceção: filha sem pai na lista (delegada por um chat de outra máquina, por exemplo) que está
  // trabalhando e esperando você. O pedido é com você e não há sala de pai para onde subir, então ela
  // ganha sala própria enquanto espera; respondido o pedido, volta a contar só no total.
  const promovidas = new Set();
  for (const t of threads.values()) {
    if (t.parentesco !== "subagente" || t.encerrada || t.situacao !== "trabalhando" || !pedidoDe.has(t.id)) continue;
    if (!donoDaSala(t, threads)) promovidas.add(t.id);
  }
  const filhos = new Map();
  let subagentes = 0;
  let orfaos = 0;
  for (const t of threads.values()) {
    if (t.parentesco !== "subagente" || promovidas.has(t.id)) continue;
    subagentes += 1;
    const dono = donoDaSala(t, threads, promovidas);
    if (!dono) {
      orfaos += 1;
      continue;
    }
    if (!filhos.has(dono.id)) filhos.set(dono.id, []);
    filhos.get(dono.id).push(t);
  }

  const leituras = new Map(lista(pedacos.leituras).map((l) => [l.ambiente, l]));
  const ambientes = lista(pedacos.ambientes).map((a) => ({
    id: a.id,
    nome: a.nome ?? a.id,
    local: Boolean(a.local),
    ...(a.partial && {partial:true}),
    ...(Array.isArray(a.integrations) && { integrations: a.integrations.filter(k=>["AWS MCP","Compute Hub","Node REPL"].includes(k)) }),
    alcancavel: a.alcancavel !== false,
    carga: a.carga ?? null,
    tom: livro.ordinal("tom:ambiente", a.id),
    vinculo: vinculoSaneado(a.vinculo),
    alarme: alarmeDaCarga(a.carga, a.id, genericos),
    // Quem diz se as conversas do ambiente são lidas é o adaptador; sem dizer, não são.
    conversasLidas: leituras.get(a.id)?.conversasLidas ?? (a.conversasLidas === true),
    ...(leituras.get(a.id)?.faltam.length ? { faltam: leituras.get(a.id).faltam } : {}),
    atualizando: a.atualizando && typeof a.atualizando === "object" ? { ate: tempo(a.atualizando.ate) } : null,
  }));
  // A posição de cada prédio no campus, pelo livro (grupo "predio"): o local primeiro, depois em ordem de id.
  // Nenhum prédio solta a vaga: o que some e volta fica no mesmo lugar, e o que entra pega a menor livre.
  for (const a of [...ambientes].sort((x, y) => Number(y.local) - Number(x.local) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))) a.vaga = livro.vaga("predio", a.id);
  const ambientePorId = porId(ambientes);

  const projetos = lista(pedacos.projetos).map((p) => ({
    id: p.id,
    ambiente: p.ambiente,
    nome: p.nome ?? p.id,
    fixado: Boolean(p.fixado),
    arquivado: Boolean(p.arquivado),
    ...(p.aliases?.length && {aliases:p.aliases}),
    ...(p.harnesses?.length && {harnesses:p.harnesses}),
    ...(p.historyByHarness && {historyByHarness:p.historyByHarness}),
    tom: livro.ordinal("tom:projeto", p.id),
    salas: 0,
    arquivo: 0,
  }));
  const projetoPorId = porId(projetos);

  // Candidatas a sala: toda thread que não é subagente (ou foi promovida) e pertence a um projeto conhecido.
  const candidatas = [];
  for (const t of threads.values()) {
    if (t.parentesco === "subagente" && !promovidas.has(t.id)) continue;
    const projeto = projetoPorId.get(t.projeto);
    if (!projeto) {
      genericos.push({ tipo: "thread-sem-projeto", rotulo: t.nome ?? t.id, onde: t.projeto ?? null });
      continue;
    }
    const pedido = pedidoDe.get(t.id) ?? null;
    // O pedido de um subagente também é com você: sobe para a sala de quem o lançou.
    let pedidoDaSala = pedido;
    for (const f of filhos.get(t.id) ?? []) {
      const pf = pedidoDe.get(f.id);
      if (pf && (!pedidoDaSala || pf.desde < pedidoDaSala.desde)) pedidoDaSala = { ...pf, de: f.id };
    }
    const estado = estadoDaSala(t, pedidoDaSala, agora);
    const encerradaEm = tempo(t.encerradaEm) ?? tempo(t.atualizadaEm);
    const viva = estado !== "encerrada";
    // A session browser can file older rows as history even when the last
    // update was today. It has its own recency window and scene budget.
    const recente = !viva && !t.history && encerradaEm !== null && agora - encerradaEm <= janelaRecenteMs;
    candidatas.push({ t, projeto, estado, pedido: pedidoDaSala, viva, fica: viva || recente || Boolean(t.fixada), encerradaEm });
  }

  // Teto por andar: quem está viva ou fixada fica sempre; das encerradas recentes, as mais novas.
  const porProjeto = new Map();
  for (const c of candidatas) {
    if (!porProjeto.has(c.projeto.id)) porProjeto.set(c.projeto.id, []);
    porProjeto.get(c.projeto.id).push(c);
  }
  for (const grupo of porProjeto.values()) {
    const garantidas = grupo.filter((c) => c.viva || c.t.fixada);
    const recentes = grupo.filter((c) => c.fica && !c.viva && !c.t.fixada).sort((a, b) => (b.encerradaEm ?? 0) - (a.encerradaEm ?? 0) || (a.t.id < b.t.id ? -1 : 1));
    const sobra = Math.max(0, tetoDeSalas - garantidas.length);
    for (const c of recentes.slice(sobra)) c.fica = false;
  }

  // Vagas: primeiro solta as de quem saiu, depois dá vaga a quem chegou, em ordem de id. Assim o
  // resultado não depende da ordem em que as threads vieram.
  candidatas.sort((a, b) => (a.t.id < b.t.id ? -1 : a.t.id > b.t.id ? 1 : 0));
  for (const c of candidatas) {
    if (c.fica) continue;
    livro.soltar(`sala:${c.projeto.id}`, c.t.id);
    // Sala que sai do andar leva junto as baias dos subagentes.
    livro.esvaziar?.(`baia:${c.t.id}`);
  }
  // Quem tinha vaga neste andar e não está mais nele também solta a vaga: a sala que mudou de andar (ou de
  // máquina) guarda a lembrança, para voltar ao mesmo lugar; a que sumiu da fonte (arquivada ou apagada lá) não.
  const ficam = new Set(candidatas.filter((c) => c.fica).map((c) => `${c.projeto.id}\u0000${c.t.id}`));
  for (const p of projetos) {
    for (const id of livro.ocupantes?.(`sala:${p.id}`) ?? []) {
      if (ficam.has(`${p.id}\u0000${id}`)) continue;
      livro.soltar(`sala:${p.id}`, id, { esquecer: !threads.has(id) });
      livro.esvaziar?.(`baia:${id}`);
    }
  }

  // Salas-irmãs (o mesmo pedido em modelos diferentes): quem a fonte diz, como veio.
  const irmaDe = new Map();
  for (const i of lista(pedacos.irmas)) {
    if (!i || typeof i.thread !== "string" || typeof i.grupo !== "string" || !Number.isInteger(i.ordem) || i.ordem < 0) continue;
    irmaDe.set(i.thread, { grupo: i.grupo, ordem: i.ordem });
  }

  const salas = [];
  const arquivadas = [];
  for (const c of candidatas) {
    const { t, projeto } = c;
    if (!c.fica) {
      projeto.arquivo += 1;
      if (t.history) projeto.history = (projeto.history ?? 0) + 1;
      arquivadas.push(c);
      continue;
    }
    projeto.salas += 1;
    const sinal = sinais.get(t.id) ?? {};
    const meus = filhos.get(t.id) ?? [];
    // Ativo é quem está trabalhando ou esperando você. Filha parada e ainda não encerrada conta só no total.
    const estagiarios = meus
      .filter((f) => !f.encerrada)
      .map((f) => {
        const estado = estadoDaSala(f, pedidoDe.get(f.id) ?? null, agora);
        const signal = sinais.get(f.id);
        const tool = TRABALHA.has(estado) && f.processing !== false && ferramentaSaneada(signal?.ferramenta);
        return { id: f.id, nome: f.nome ?? f.id, estado, ...(f.harness && {harness:f.harness}),
          ...(f.alsoIn && {alsoIn:f.alsoIn}), provedor: f.provedor ?? null, modelo: f.modelo ?? null,
          ...outputOf(f, estado), ...toolFacts(signal), ...(tool && { ferramenta: tool }),
          ...(signal?.esforco && { esforco: signal.esforco }),
          ...(pedidoDe.has(f.id) && { pedido: { tipo: pedidoDe.get(f.id).tipo } }) };
      })
      .filter((f) => f.estado === "trabalhando" || f.estado === "precisa-de-voce")
      .sort((a, b) => (a.id < b.id ? -1 : 1));
    // Baia de cada subagente ativo, escrita no livro: toda página desenha a mesma, também depois de recarregar.
    const baias = baiasNoLivro(livro, t.id, estagiarios.map((e) => e.id));
    for (const e of estagiarios) e.baia = baias.get(e.id);
    if (t.situacao && !SITUACOES.includes(t.situacao)) genericos.push({ tipo: "situacao", rotulo: String(t.situacao), onde: t.id });
    salas.push({
      id: t.id,
      projeto: projeto.id,
      ambiente: t.ambiente ?? projeto.ambiente,
      nome: t.nome ?? t.id,
      estado: c.estado,
      ...outputOf(t, c.estado),
      pedido: c.pedido ? { tipo: c.pedido.tipo, desde: c.pedido.desde, quantos: c.pedido.quantos, de: c.pedido.de ?? null,
        // A child can ask for input even when its desk is outside the visible bays.
        ...(c.pedido.de && threads.get(c.pedido.de)?.link ? { link: threads.get(c.pedido.de).link } : {}),
      } : null,
      provedor: t.provedor ?? null,
      modelo: t.modelo ?? null,
      ...(t.harness && {harness:t.harness}),
      ...(t.alsoIn && {alsoIn:t.alsoIn}),
      ...(t.inference && {inference:t.inference}),
      ...toolFacts(sinal),
      modeloAnterior: sinal.modeloAnterior ?? null,
      esforco: sinal.esforco ?? t.esforco ?? null,
      tela: sinal.tela ?? null,
      ferramenta: TRABALHA.has(c.estado) ? ferramentaSaneada(sinal.ferramenta) : null,
      irmas: irmaDe.get(t.id) ?? null,
      fixada: Boolean(t.fixada),
      adiadaAte: tempo(t.adiadaAte),
      encerradaEm: c.viva ? null : c.encerradaEm,
      atualizadaEm: tempo(t.atualizadaEm),
      origem: t.parentesco === "delegada" || promovidas.has(t.id) ? (t.pai ?? null) : null,
      link: t.link ?? null,
      subagentes: { total: meus.length, ativos: estagiarios.length },
      estagiarios,
      vaga: livro.vaga(`sala:${projeto.id}`, t.id, { teto: tetoDeSalas }),
      arquivada: false,
    });
  }
  const andar = [...salas];

  // O arquivo do prédio: a sala que saiu do andar continua no mundo, sem vaga e sem gente. Por projeto, as
  // encerradas mais recentes primeiro, até o teto da lista.
  const arquivoPorProjeto = new Map();
  for (const c of arquivadas) {
    if (!arquivoPorProjeto.has(c.projeto.id)) arquivoPorProjeto.set(c.projeto.id, []);
    arquivoPorProjeto.get(c.projeto.id).push(c);
  }
  for (const grupo of arquivoPorProjeto.values()) {
    grupo.sort((a, b) => (b.encerradaEm ?? -Infinity) - (a.encerradaEm ?? -Infinity) || (a.t.id < b.t.id ? -1 : 1));
    // Keep the full directory out of the live scene and its event stream.
    if (archiveIndex) for (const { t, projeto, encerradaEm } of grupo) {
      archiveIndex.push({ id: t.id, projeto: projeto.id, nome: t.nome ?? t.id, encerradaEm, link: t.link ?? null,
        ...(t.history ? { session: t.history } : {}) });
    }
    for (const { t, projeto, encerradaEm } of grupo.filter(({ t }) => !t.history).slice(0, TETO_DO_ARQUIVO)) {
      salas.push({
        id: t.id,
        projeto: projeto.id,
        ambiente: t.ambiente ?? projeto.ambiente,
        nome: t.nome ?? t.id,
        estado: "encerrada",
        pedido: null,
        provedor: t.provedor ?? null,
        modelo: t.modelo ?? null,
        modeloAnterior: null,
        esforco: null,
        tela: null,
        ferramenta: null,
        irmas: null,
        fixada: false,
        adiadaAte: null,
        encerradaEm,
        atualizadaEm: tempo(t.atualizadaEm),
        origem: null,
        link: t.link ?? null,
        subagentes: { total: (filhos.get(t.id) ?? []).length, ativos: 0 },
        estagiarios: [],
        vaga: null,
        arquivada: true,
      });
    }
  }

  // Tons de modelo: todo modelo que aparece numa sala, mesmo que o provedor não o anuncie.
  // Um catálogo sem escopo é compartilhado nas demonstrações. Na leitura por ambiente
  // a instância local continua local mesmo quando todos os vínculos estão fora do ar.
  const porAmbiente = leituras.size > 0 || fontes.some((f) => f.id === "vinculados");
  const local = porAmbiente ? ambientes.find((a) => a.local)?.id : null;
  const catalogo = lista(pedacos.provedores).map((p) => {
    return {
      id: p.id,
      nome: p.nome ?? p.id,
      ...toolFacts(p),
      ...(p.omitidos ? { omitidos: p.omitidos } : {}),
      ...(p.origem ? { origem: p.origem } : {}),
      ...(Number.isFinite(p.catalogoAnteriorEm) ? { catalogoAnteriorEm: p.catalogoAnteriorEm } : {}),
      ...(typeof p.aceitaSubagentes === "boolean" ? { aceitaSubagentes: p.aceitaSubagentes } : {}),
      ...(p.ambiente != null || local ? { ambiente: p.ambiente ?? local } : {}),
      estado: p.estado,
      cota: p.cota,
      modelos: lista(p.modelos).map((m) => ({ id: m.id, nome: m.nome ?? m.id, niveis: lista(m.niveis), tom: livro.ordinal("tom:modelo", m.id) })),
    };
  });
  const provedores = aplicarCotas(catalogo, pedacos.cotas, genericos);
  const tonsDeModelo = {};
  const usados = new Set();
  for (const s of salas) for (const m of [s.modelo, s.modeloAnterior, ...s.estagiarios.map((e) => e.modelo)]) if (m) usados.add(m);
  for (const p of provedores) for (const m of p.modelos) tonsDeModelo[m.id] = m.tom;
  for (const m of [...usados].sort()) tonsDeModelo[m] ??= livro.ordinal("tom:modelo", m);

  // A fila da sua mesa: quem espera há mais tempo vem primeiro.
  const fila = andar
    .filter((s) => s.pedido)
    .sort((a, b) => a.pedido.desde - b.pedido.desde || (a.id < b.id ? -1 : 1))
    .map((s) => ({ sala: s.id, tipo: s.pedido.tipo, desde: s.pedido.desde }));

  // A doca, a sala de máquinas e os visitantes. Cada coisa vai para a sala da thread (ou de quem a lançou).
  const idsDeSala = new Set(andar.map((s) => s.id));
  const salaDe = (id) => {
    if (typeof id !== "string") return null;
    if (idsDeSala.has(id)) return id;
    const t = threads.get(id);
    const dono = t ? donoDaSala(t, threads, promovidas) : null;
    return dono && idsDeSala.has(dono.id) ? dono.id : null;
  };
  for (const p of projetos) {
    p.prs = [];
    p.agenda = [];
  }
  const ORDEM_DO_PR = Object.fromEntries(ESTADOS_DE_PR.map((e, i) => [e, i]));
  for (const pr of lista(pedacos.prs)) {
    if (!pr || typeof pr !== "object") continue;
    const t = threads.get(pr.thread);
    const projeto = t ? (projetoPorId.get(t.projeto) ?? projetoPorId.get(donoDaSala(t, threads, promovidas)?.projeto)) : null;
    if (!projeto || !Number.isInteger(pr.numero) || typeof pr.id !== "string" || !pr.id) continue;
    if (!ESTADOS_DE_PR.includes(pr.estado)) {
      genericos.push({ tipo: "estado-do-pr", rotulo: curto(String(pr.estado)) ?? "?", onde: t.id });
      continue;
    }
    if (projeto.prs.some((x) => x.id === pr.id)) continue;
    projeto.prs.push({ id: pr.id, sala: salaDe(pr.thread), numero: pr.numero, titulo: curto(pr.titulo, TETO_DO_TITULO), estado: pr.estado, vigia: pr.vigia === true, checks: CHECKS.includes(pr.checks) ? pr.checks : null });
  }
  for (const tarefa of lista(pedacos.agenda)) {
    if (!tarefa || typeof tarefa !== "object" || typeof tarefa.id !== "string" || !tarefa.id) continue;
    const projeto = projetoPorId.get(tarefa.projeto);
    if (!projeto) continue;
    if (tarefa.ultimo != null && !RESULTADOS_DE_TAREFA.includes(tarefa.ultimo)) genericos.push({ tipo: "resultado-da-tarefa", rotulo: curto(String(tarefa.ultimo)) ?? "?", onde: projeto.id });
    if (projeto.agenda.some((x) => x.id === tarefa.id)) continue;
    projeto.agenda.push({ id: tarefa.id, titulo: curto(tarefa.titulo, TETO_DO_TITULO), ligada: tarefa.ligada === true, proxima: noMinuto(tarefa.proxima), ultimo: RESULTADOS_DE_TAREFA.includes(tarefa.ultimo) ? tarefa.ultimo : null, sala: salaDe(tarefa.thread) });
  }
  for (const p of projetos) {
    // Doca: com vigia primeiro, depois aberto, rascunho, mesclado, fechado; número maior primeiro. Teto por andar.
    p.prs = p.prs.sort((a, b) => Number(b.vigia) - Number(a.vigia) || ORDEM_DO_PR[a.estado] - ORDEM_DO_PR[b.estado] || b.numero - a.numero || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, TETO_DE_PRS);
    // Sala de máquinas: rodando, ligadas, a próxima execução mais perto. Teto por andar.
    p.agenda = p.agenda.sort((a, b) => Number(b.ultimo === "rodando") - Number(a.ultimo === "rodando") || Number(b.ligada) - Number(a.ligada) || (a.proxima ?? Infinity) - (b.proxima ?? Infinity) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)).slice(0, TETO_DE_TAREFAS);
  }
  const visitantes = [];
  for (const v of lista(pedacos.visitantes)) {
    if (!v || typeof v.id !== "string" || !v.id || visitantes.some((x) => x.id === v.id)) continue;
    visitantes.push({ id: v.id, sala: salaDe(v.thread), desde: tempo(v.desde) ?? agora, ate: tempo(v.ate) });
  }
  visitantes.sort((a, b) => a.desde - b.desde || (a.id < b.id ? -1 : 1));

  for (const a of ambientes) a.projetos = projetos.filter((p) => p.ambiente === a.id).map((p) => p.id);
  for (const p of projetos) if (!ambientePorId.has(p.ambiente)) genericos.push({ tipo: "projeto-sem-ambiente", rotulo: p.nome, onde: p.ambiente ?? null });

  // Quem atravessa a ponte (cena 1 da demonstração): uma sala do mundo, de um ambiente para outro.
  const salaPorId = porId(salas);
  const passagens = [];
  for (const x of lista(pedacos.passagens)) {
    if (!x || typeof x !== "object" || !salaPorId.has(x.sala) || salaPorId.get(x.sala).arquivada) continue;
    if (!ambientePorId.has(x.de) || !ambientePorId.has(x.para) || x.de === x.para || passagens.some((p) => p.sala === x.sala)) continue;
    passagens.push({ sala: x.sala, de: x.de, para: x.para, desde: tempo(x.desde) ?? agora });
  }
  passagens.sort((a, b) => a.desde - b.desde || (a.sala < b.sala ? -1 : 1));

  return {
    versao: VERSAO,
    agora,
    fontes: lista(fontes),
    ambientes,
    projetos,
    // Por projeto: o andar pela vaga, depois o arquivo (encerradas mais recentes primeiro).
    salas: salas.sort((a, b) => (a.projeto < b.projeto ? -1 : a.projeto > b.projeto ? 1 : Number(a.arquivada) - Number(b.arquivada) || (a.arquivada ? (b.encerradaEm ?? -Infinity) - (a.encerradaEm ?? -Infinity) || (a.id < b.id ? -1 : 1) : a.vaga - b.vaga))),
    passagens,
    provedores,
    tonsDeModelo,
    fila,
    voce: { visitantes },
    genericos,
    totais: { threads: threads.size, salas: andar.length, arquivo: projetos.reduce((n, p) => n + p.arquivo, 0), subagentes, orfaos },
  };
}

/** A ponte de um ambiente vinculado, saneada: acesso (texto), prazo (ms) e o motivo de estar fora de alcance. */
function vinculoSaneado(v) {
  if (!v || typeof v !== "object") return null;
  return { acesso: curto(v.acesso), expiraEm: tempo(v.expiraEm), erro: curto(v.erro, TETO_DO_ERRO_DO_VINCULO) };
}

/**
 * O alarme do prédio, da pressão da máquina (`carga.pressao`: `[{ tipo, nivel }]`): o tipo da pressão, ou "varios"
 * com mais de uma. Tipo que o mundo não conhece entra nos genéricos com o rótulo e conta para "varios" ao lado de
 * outro; sozinho, não acende alarme (o prédio não diz um tipo que não sabe desenhar).
 */
function alarmeDaCarga(carga, onde, genericos) {
  const conhecidos = new Set();
  let desconhecidos = 0;
  for (const p of lista(carga?.pressao)) {
    const tipo = typeof p === "string" ? p : p?.tipo;
    if (typeof tipo !== "string" || !tipo) continue;
    if (ALARMES.includes(tipo)) conhecidos.add(tipo);
    else {
      desconhecidos += 1;
      genericos.push({ tipo: "alarme", rotulo: curto(tipo) ?? "?", onde });
    }
  }
  if (!conhecidos.size) return null;
  return conhecidos.size + desconhecidos > 1 ? ALARME_VARIOS : [...conhecidos][0];
}

/** Estados de um provedor. Sem fonte que diga (hoje, com dado real, sempre), fica null. */
export const ESTADOS_DO_PROVEDOR = ["pronto", "aviso", "desligado", "deslogado", "ausente"];
export const TIPOS_DE_JANELA = ["sessao", "dia", "semana", "mes", "outra"];
export { TETO_DE_JANELAS };
/** Tamanho máximo de um rótulo de conta ou de janela, em letras. */
export const TETO_DO_ROTULO = 40;
const MINUTO = 60 * 1000;

/** Texto aparado e cortado em `teto` letras inteiras (grafemas: um emoji composto não fica pela metade); vazio vira null. */
// Este módulo também roda na página: navegador sem Intl.Segmenter corta por pontos de código.
const LETRAS = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
const letras = (texto) => (LETRAS ? Array.from(LETRAS.segment(texto), (s) => s.segment) : Array.from(texto));
const curto = (v, teto = TETO_DO_ROTULO) => (typeof v === "string" && v.trim() ? letras(v.trim()).slice(0, teto).join("") : null);
/** A ferramenta de uma sala: tipo da lista (outro vira `generico`) e rótulo cortado. */
function ferramentaSaneada(f) {
  if (!f || typeof f !== "object") return null;
  if (FERRAMENTAS.includes(f.tipo)) return { tipo: f.tipo, rotulo: curto(f.rotulo, TETO_DO_ROTULO_DA_FERRAMENTA) };
  // Tipo que o mundo não conhece: genérico, com o rótulo que veio (ou, sem rótulo, o próprio tipo).
  return { tipo: "generico", rotulo: curto(f.rotulo, TETO_DO_ROTULO_DA_FERRAMENTA) ?? curto(typeof f.tipo === "string" ? f.tipo : null, TETO_DO_ROTULO_DA_FERRAMENTA) };
}

const noMinuto = (v) => {
  const t = tempo(v);
  return t === null ? null : Math.round(t / MINUTO) * MINUTO;
};

// Nunca expirar uma janela antes do instante informado. Datas fora dos
// limites do calendário não devem derrubar a formatação no navegador.
const instanteDoReset = (v) => {
  const t = tempo(v);
  return t != null && Math.abs(t) <= 8.64e15 ? t : null;
};

/**
 * Quanto falta até `quando`, na unidade em que o texto diz: minutos até 1 h (arredondados para cima,
 * para nunca dizer menos do que falta), horas até 48 h, depois dias. Hora que já passou, ou sem hora: null.
 * É também a medida do envelhecimento: o mundo só muda por causa do relógio quando este valor muda.
 */
export function faltaAte(quando, agora) {
  const t = tempo(quando);
  if (t === null || !(t > agora)) return null;
  const min = Math.ceil((t - agora) / MINUTO);
  if (min < 60) return { n: min, unidade: "min" };
  const h = Math.round(min / 60);
  return h < 48 ? { n: h, unidade: "h" } : { n: Math.round(h / 24), unidade: "dia" };
}

/** A janela que está mais perto de acabar: maior uso; empate, a que reinicia mais tarde (sem data perde); depois, a ordem. */
function maisPerto(janelas) {
  let melhor = null;
  for (const j of janelas) {
    if (!melhor || j.usado > melhor.usado || (j.usado === melhor.usado && (j.voltaEm ?? -Infinity) > (melhor.voltaEm ?? -Infinity))) melhor = j;
  }
  return melhor;
}

/** Uma conta saneada: rótulo, janelas válidas (até o teto), créditos. Sem nenhuma janela válida, null. */
function contaSaneada(c) {
  const janelas = lista(c.janelas)
    .filter((j) => j && typeof j === "object")
    .map((j, i) => ({ id: curto(String(j.id ?? "")) ?? `janela-${i + 1}`, tipo: TIPOS_DE_JANELA.includes(j.tipo) ? j.tipo : "outra", rotulo: curto(j.rotulo), usado: fracaoDeUso(j.usado), voltaEm: instanteDoReset(j.voltaEm) }))
    .filter((j) => j.usado !== null);
  const escolhida = maisPerto(janelas);
  if (!escolhida) return null;
  const creditos = Number.isInteger(c.creditos) && c.creditos >= 0 ? c.creditos : null;
  return { usado: escolhida.usado, voltaEm: escolhida.voltaEm, janela: escolhida.id, janelas, creditos, conta: curto(c.rotulo) ?? curto(String(c.conta ?? "")) };
}

/** Aplica o saldo e o estado ao catálogo sem alterar a leitura original.
 * A revalidação local usa a mesma junção e as mesmas regras da leitura completa. */
export function aplicarCotas(catalogo, cotas, genericos) {
  const { porProvedor, estados, reservas } = contasPorProvedor(cotas, new Set(catalogo.map((p) => p.id)), genericos);
  return catalogo.map((p) => {
    const estado = p.estado ?? estados.get(p.id) ?? null;
    if (estado != null && !ESTADOS_DO_PROVEDOR.includes(estado)) genericos.push({ tipo: "estado-do-provedor", rotulo: curto(String(estado)) ?? "?", onde: p.id });
    return {
      ...p,
      ...(reservas.has(p.id) ? { reservas: reservas.get(p.id) } : {}),
      estado: ESTADOS_DO_PROVEDOR.includes(estado) ? estado : null,
      cota: cotaDoProvedor(porProvedor.get(p.id), p.cota),
    };
  });
}

/**
 * As contas de cota de cada provedor, na ordem da fonte. Conta sem `provedor` casa pelo próprio id;
 * a que não casa com nenhum provedor vira objeto genérico com o rótulo dela, sem derrubar as outras.
 */
function contasPorProvedor(cotas, ids, genericos) {
  const porProvedor = new Map();
  const reservas = new Map();
  const estados = new Map();
  for (const c of lista(cotas)) {
    if (!c || typeof c !== "object") continue;
    const alvo = typeof c.provedor === "string" && c.provedor ? c.provedor : String(c.conta ?? "");
    if (!ids.has(alvo)) {
      if ((Array.isArray(c.janelas) && c.janelas.length) || c.estado == null) {
        genericos.push({ tipo: "cota-sem-provedor", rotulo: curto(c.rotulo) ?? (curto(String(c.conta ?? "")) || "?"), onde: typeof c.provedor === "string" ? c.provedor : null });
      }
      continue;
    }
    if (c.estado != null && !estados.has(alvo)) estados.set(alvo, c.estado);
    const excesso = c.excessoDeJanelas || lista(c.janelas).length > TETO_DE_JANELAS;
    if (excesso) genericos.push({ tipo: "cota-excessiva", rotulo: curto(c.rotulo) ?? curto(alvo), onde: alvo });
    const conta = excesso ? null : contaSaneada(c);
    if (!conta) {
      // Um crédito de reset é uma quantidade, não uma porcentagem.
      if (Number.isInteger(c.creditos) && c.creditos >= 0) {
        if (!reservas.has(alvo)) reservas.set(alvo, []);
        reservas.get(alvo).push({ conta: curto(c.rotulo) ?? curto(String(c.conta ?? "")), creditos: c.creditos });
      }
      continue;
    }
    if (!porProvedor.has(alvo)) porProvedor.set(alvo, []);
    porProvedor.get(alvo).push(conta);
  }
  return { porProvedor, estados, reservas };
}

/**
 * A cota de um provedor: a da conta com a janela de maior uso (mesmo desempate das janelas), com as
 * outras contas em `outras`. Sem conta, vale a cota antiga do próprio pedaço `provedores`, se houver.
 */
function cotaDoProvedor(contas, antiga) {
  if (contas?.length) {
    const escolhida = maisPerto(contas);
    return { ...escolhida, outras: contas.filter((c) => c !== escolhida) };
  }
  const usado = fracaoDeUso(antiga?.usado);
  return usado === null ? null : { usado, voltaEm: instanteDoReset(antiga.voltaEm), janela: null, janelas: [], creditos: null, conta: null, outras: [] };
}

/** Confere a forma do mundo. Devolve a lista de problemas; vazia quer dizer que está inteiro. */
export function validar(mundo) {
  const erros = [];
  const ids = (itens, nome) => {
    const vistos = new Set();
    for (const i of itens) {
      if (typeof i.id !== "string" || !i.id) erros.push(`${nome} without id`);
      else if (vistos.has(i.id)) erros.push(`repeated ${nome}: ${i.id}`);
      vistos.add(i.id);
    }
    return vistos;
  };
  if (mundo.versao !== VERSAO) erros.push(`version ${mundo.versao}, expected ${VERSAO}`);
  const ambientes = ids(mundo.ambientes, "environment");
  const projetos = ids(mundo.projetos, "project");
  const salas = ids(mundo.salas, "thread");
  for (const p of mundo.projetos) if (!ambientes.has(p.ambiente)) erros.push(`project ${p.id} points to a missing environment`);
  const vagasDosPredios = new Set();
  for (const a of mundo.ambientes) {
    if (!Number.isInteger(a.vaga) || a.vaga < 0) erros.push(`environment ${a.id} has no place on the campus`);
    else if (vagasDosPredios.has(a.vaga)) erros.push(`repeated place on the campus: ${a.vaga}`);
    vagasDosPredios.add(a.vaga);
    if (a.alarme !== null && a.alarme !== ALARME_VARIOS && !ALARMES.includes(a.alarme)) erros.push(`environment ${a.id} has an alarm off the list: ${a.alarme}`);
    if (typeof a.conversasLidas !== "boolean") erros.push(`environment ${a.id}: conversations read is not true or false`);
    if (a.vinculo !== null && (typeof a.vinculo !== "object" || (a.vinculo.expiraEm !== null && !Number.isFinite(a.vinculo.expiraEm)) || (a.vinculo.erro !== null && (typeof a.vinculo.erro !== "string" || letras(a.vinculo.erro).length > TETO_DO_ERRO_DO_VINCULO)))) erros.push(`environment ${a.id}: malformed link`);
    if (a.atualizando !== null && (typeof a.atualizando !== "object" || (a.atualizando.ate !== null && !Number.isFinite(a.atualizando.ate)))) erros.push(`environment ${a.id}: malformed update`);
  }
  const vagas = new Set();
  const arquivoPorProjeto = new Map();
  for (const s of mundo.salas) {
    if (!projetos.has(s.projeto)) erros.push(`thread ${s.id} points to a missing project`);
    if (!ESTADOS.includes(s.estado)) erros.push(`thread ${s.id} has a state off the list: ${s.estado}`);
    if ((s.estado === "precisa-de-voce") !== Boolean(s.pedido)) erros.push(`thread ${s.id}: state and request do not match`);
    if (typeof s.arquivada !== "boolean") erros.push(`thread ${s.id}: archived is not true or false`);
    if (s.arquivada) {
      // No arquivo: encerrada, sem vaga, sem gente.
      if (s.estado !== "encerrada" || s.vaga !== null || s.estagiarios?.length) erros.push(`archived thread ${s.id} is not settled, has a slot or has people`);
      arquivoPorProjeto.set(s.projeto, (arquivoPorProjeto.get(s.projeto) ?? 0) + 1);
      continue;
    }
    if (!Number.isInteger(s.vaga) || s.vaga < 0) erros.push(`thread ${s.id} has no slot`);
    const chave = `${s.projeto}#${s.vaga}`;
    if (vagas.has(chave)) erros.push(`repeated slot in project ${s.projeto}: ${s.vaga}`);
    vagas.add(chave);
    if (s.modelo && !Number.isInteger(mundo.tonsDeModelo[s.modelo])) erros.push(`thread ${s.id}: model ${s.modelo} has no tone`);
  }
  for (const p of mundo.projetos) {
    const listadas = arquivoPorProjeto.get(p.id) ?? 0;
    const history = p.history ?? 0;
    if (!Number.isInteger(history) || history < 0 || history > p.arquivo ||
        listadas !== Math.min(TETO_DO_ARQUIVO, p.arquivo - history)) erros.push(`project ${p.id}: ${listadas} archived threads listed for an archive of ${p.arquivo}`);
    if (p.salas !== mundo.salas.filter((s) => s.projeto === p.id && !s.arquivada).length) erros.push(`project ${p.id}: thread count does not match the floor`);
  }
  if (!Array.isArray(mundo.passagens)) erros.push("the world has no crossing list");
  else for (const x of mundo.passagens) if (!salas.has(x.sala) || !ambientes.has(x.de) || !ambientes.has(x.para) || !Number.isFinite(x.desde)) erros.push(`malformed crossing: ${x.sala}`);
  const letrasDe = (v) => (typeof v === "string" ? letras(v).length : 0);
  const salaPorId = new Map(mundo.salas.map((s) => [s.id, s]));
  for (const s of mundo.salas) {
    const f = s.ferramenta;
    if (f !== null && f !== undefined) {
      if (typeof f !== "object" || !FERRAMENTAS.includes(f.tipo)) erros.push(`thread ${s.id} has a tool type off the list: ${f?.tipo}`);
      else if (f.rotulo !== null && (typeof f.rotulo !== "string" || letrasDe(f.rotulo) > TETO_DO_ROTULO_DA_FERRAMENTA)) erros.push(`thread ${s.id}: tool label too long or not text`);
      if (!TRABALHA.has(s.estado)) erros.push(`thread ${s.id} has a tool but is not working`);
    } else if (f === undefined) erros.push(`thread ${s.id} has no tool field`);
    if (s.irmas === undefined) erros.push(`thread ${s.id} has no sibling field`);
    else if (s.irmas !== null && (typeof s.irmas.grupo !== "string" || !Number.isInteger(s.irmas.ordem) || s.irmas.ordem < 0)) erros.push(`thread ${s.id}: malformed sibling group`);
  }
  const salaOuNada = (id) => id === null || salaPorId.has(id);
  for (const p of mundo.projetos) {
    if (!Array.isArray(p.prs)) erros.push(`project ${p.id} has no pull request list`);
    else {
      if (p.prs.length > TETO_DE_PRS) erros.push(`project ${p.id} has ${p.prs.length} pull requests, over ${TETO_DE_PRS}`);
      const vistos = new Set();
      for (const pr of p.prs) {
        if (typeof pr.id !== "string" || !pr.id || vistos.has(pr.id)) erros.push(`project ${p.id}: pull request without id or repeated: ${pr.id}`);
        vistos.add(pr.id);
        if (!Number.isInteger(pr.numero)) erros.push(`pull request ${pr.id} has no number`);
        if (!ESTADOS_DE_PR.includes(pr.estado)) erros.push(`pull request ${pr.id} has a state off the list: ${pr.estado}`);
        if (typeof pr.vigia !== "boolean") erros.push(`pull request ${pr.id}: watch is not true or false`);
        if (pr.checks !== null && !CHECKS.includes(pr.checks)) erros.push(`pull request ${pr.id} has checks off the list: ${pr.checks}`);
        if (pr.titulo !== null && (typeof pr.titulo !== "string" || letrasDe(pr.titulo) > TETO_DO_TITULO)) erros.push(`pull request ${pr.id}: title too long or not text`);
        if (!salaOuNada(pr.sala)) erros.push(`pull request ${pr.id} points to a missing thread`);
        else if (pr.sala !== null && salaPorId.get(pr.sala).projeto !== p.id) erros.push(`pull request ${pr.id} is on another floor than its thread`);
      }
    }
    if (!Array.isArray(p.agenda)) erros.push(`project ${p.id} has no scheduled task list`);
    else {
      if (p.agenda.length > TETO_DE_TAREFAS) erros.push(`project ${p.id} has ${p.agenda.length} scheduled tasks, over ${TETO_DE_TAREFAS}`);
      const vistos = new Set();
      for (const t of p.agenda) {
        if (typeof t.id !== "string" || !t.id || vistos.has(t.id)) erros.push(`project ${p.id}: scheduled task without id or repeated: ${t.id}`);
        vistos.add(t.id);
        if (typeof t.ligada !== "boolean") erros.push(`scheduled task ${t.id}: on is not true or false`);
        if (t.proxima !== null && !Number.isFinite(t.proxima)) erros.push(`scheduled task ${t.id}: next run is not a time`);
        if (t.ultimo !== null && !RESULTADOS_DE_TAREFA.includes(t.ultimo)) erros.push(`scheduled task ${t.id} has a last result off the list: ${t.ultimo}`);
        if (t.titulo !== null && (typeof t.titulo !== "string" || letrasDe(t.titulo) > TETO_DO_TITULO)) erros.push(`scheduled task ${t.id}: title too long or not text`);
        if (!salaOuNada(t.sala)) erros.push(`scheduled task ${t.id} points to a missing thread`);
      }
    }
  }
  if (!mundo.voce || !Array.isArray(mundo.voce.visitantes)) erros.push("the world has no guest list");
  else {
    const vistos = new Set();
    for (const v of mundo.voce.visitantes) {
      if (typeof v.id !== "string" || !v.id || vistos.has(v.id)) erros.push(`guest without id or repeated: ${v.id}`);
      vistos.add(v.id);
      if (!Number.isFinite(v.desde)) erros.push(`guest ${v.id} has no start time`);
      if (v.ate !== null && !Number.isFinite(v.ate)) erros.push(`guest ${v.id}: end is not a time`);
      if (!salaOuNada(v.sala ?? null)) erros.push(`guest ${v.id} points to a missing thread`);
    }
  }
  for (const f of mundo.fila) if (!salas.has(f.sala)) erros.push(`the queue points to a missing thread: ${f.sala}`);
  if (mundo.fila.length !== mundo.salas.filter((s) => s.pedido).length) erros.push("the queue and the threads with a request do not match");
  return erros;
}

const CAMPOS_DA_SALA = ["harness", "alsoIn", "inference", "observed", "available", "nome", "estado", "provedor", "modelo", "esforco", "fixada", "vaga", "adiadaAte", "arquivada", "projeto", "link", "encerradaEm", "processing", "outputRate"];
const igual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * O que mudou entre dois mundos. É o que decide se a página desenha de novo: lista vazia, nenhum
 * quadro. A troca de modelo vem marcada, porque é ela que dispara a animação do letreiro, e só
 * aparece aqui, numa mudança vista ao vivo, nunca na primeira carga.
 */
export function diferenca(antes, depois) {
  const mudancas = [];
  if (!antes) return [{ tipo: "tudo" }];
  const comparar = (tipo, a, b, campos) => {
    const velho = porId(a);
    const novo = porId(b);
    for (const [id, n] of novo) {
      const v = velho.get(id);
      if (!v) mudancas.push({ tipo, id, o: "entrou" });
      else {
        const quais = campos(v, n);
        if (quais.length) mudancas.push({ tipo, id, o: "mudou", campos: quais, ...(tipo === "sala" && quais.includes("modelo") ? { troca: { de: v.modelo, para: n.modelo } } : {}) });
      }
    }
    for (const id of velho.keys()) if (!novo.has(id)) mudancas.push({ tipo, id, o: "saiu" });
  };
  // Do prédio, só o que a cena desenha: a carga crua muda a cada leitura e não conta; conta a faixa de alarme. Da
  // ponte, o acesso, o motivo e o prazo como o texto o diz ("expires in 3 days" ou "expired" vs sem prazo).
  const prazoDaPonte = (expiraEm, agora) => (expiraEm == null ? null : expiraEm <= agora ? "expirado" : faltaAte(expiraEm, agora));
  const ponte = (a, agora) => (a.vinculo ? [a.vinculo.acesso, a.vinculo.erro, prazoDaPonte(a.vinculo.expiraEm, agora)] : null);
  comparar("ambiente", antes.ambientes, depois.ambientes, (v, n) => [
    ...["partial", "integrations", "nome", "alcancavel", "alarme", "conversasLidas", "faltam", "atualizando", "vaga", "tom"].filter((c) => !igual(v[c], n[c])),
    ...(igual(ponte(v, antes.agora), ponte(n, depois.agora)) ? [] : ["vinculo"]),
  ]);
  // Da doca e da sala de máquinas, só o que a cena desenha: título e próxima execução não contam.
  const docaDesenhada = (p) => (p.prs ?? []).map((x) => [x.id, x.sala, x.estado, x.vigia, x.checks]);
  const maquinasDesenhadas = (p) => (p.agenda ?? []).map((x) => [x.id, x.sala, x.ligada, x.ultimo]);
  comparar("projeto", antes.projetos, depois.projetos, (v, n) => [
    ...["aliases", "harnesses", "historyByHarness", "nome", "fixado", "arquivado", "salas", "arquivo", "tom"].filter((c) => !igual(v[c], n[c])),
    ...(igual(docaDesenhada(v), docaDesenhada(n)) ? [] : ["prs"]),
    ...(igual(maquinasDesenhadas(v), maquinasDesenhadas(n)) ? [] : ["agenda"]),
  ]);
  comparar("sala", antes.salas, depois.salas, (v, n) => [
    ...CAMPOS_DA_SALA.filter((c) => !igual(v[c], n[c])),
    ...(igual(v.pedido && [v.pedido.tipo, v.pedido.quantos, v.pedido.de, v.pedido.link], n.pedido && [n.pedido.tipo, n.pedido.quantos, n.pedido.de, n.pedido.link]) ? [] : ["pedido"]),
    ...(igual(v.tela, n.tela) ? [] : ["tela"]),
    // Da ferramenta, só o tipo redesenha: o rótulo trocado dentro do mesmo tipo é a mesma bancada.
    ...(igual(v.ferramenta?.tipo, n.ferramenta?.tipo) ? [] : ["ferramenta"]),
    ...(igual(v.irmas, n.irmas) ? [] : ["irmas"]),
    ...(igual(v.estagiarios, n.estagiarios) ? [] : ["estagiarios"]),
    ...(v.subagentes.total === n.subagentes.total ? [] : ["subagentes"]),
  ]);
  // O prazo é o que o texto do reset diz ("in 45 min"): a fonte parada não muda a cota, mas o relógio muda o texto.
  // Só o que o texto diz: cada janela das contas, e, na forma antiga (sem janelas), o reset da conta principal quando o uso acabou.
  const prazos = (p, agora) => (p.cota ? [p.cota, ...(p.cota.outras ?? [])].flatMap((c, i) => (c.janelas?.length ? c.janelas.map((j) => faltaAte(j.voltaEm, agora)) : i === 0 && c.voltaEm != null ? [c.usado >= 1 ? faltaAte(c.voltaEm, agora) : c.voltaEm <= agora] : [])) : null);
  comparar("provedor", antes.provedores, depois.provedores, (v, n) => [
    ...["observed", "available", "nome", "origem", "ambiente", "estado", "cota", "reservas", "modelos", "omitidos", "aceitaSubagentes", "catalogoAnteriorEm"].filter((c) => !igual(v[c], n[c])),
    ...(igual(v.cota, n.cota) && !igual(prazos(v, antes.agora), prazos(n, depois.agora)) ? ["prazo"] : []),
  ]);
  if (!igual(antes.fila.map((f) => f.sala), depois.fila.map((f) => f.sala))) mudancas.push({ tipo: "fila", o: "mudou" });
  const travessias = (m) => (m.passagens ?? []).map((x) => [x.sala, x.de, x.para, x.desde]);
  if (!igual(travessias(antes), travessias(depois))) mudancas.push({ tipo: "passagens", o: "mudou" });
  const visitas = (m) => (m.voce?.visitantes ?? []).map((v) => [v.id, v.sala ?? null]);
  if (!igual(visitas(antes), visitas(depois))) mudancas.push({ tipo: "voce", o: "mudou", campos: ["visitantes"] });
  if (!igual(antes.fontes, depois.fontes)) mudancas.push({ tipo: "fontes", o: "mudou" });
  if (!igual(antes.genericos, depois.genericos)) mudancas.push({ tipo: "genericos", o: "mudou" });
  return mudancas;
}
