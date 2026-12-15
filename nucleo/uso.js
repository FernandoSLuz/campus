import { capabilitiesFor, isSessionView } from "./tools.js";

// Teto por conta para o mundo e os adaptadores, independente da quantidade de mostradores 3D.
export const TETO_DE_JANELAS = 64;

// Uma instância pode ter várias contas e vários orçamentos independentes.
// Os percentuais são de cada limite. Nunca se somam janelas, máquinas ou contas.
const emOrdem = (a, b) => b.usado - a.usado || (b.voltaEm ?? -Infinity) - (a.voltaEm ?? -Infinity);

/** Preserva a medida na comparação e no desenho. Só o texto é arredondado. */
export function fracaoDeUso(n) {
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : null;
}

// Uma fonte pode distinguir o produto ("Studio models") do prazo ("5-hour").
// Reconhecer apenas períodos explícitos. Não adivinhar o grupo pelo nome do
// provedor, pela posição na lista ou a partir de quanto falta até o reset.
const periodo = /^(?:session|weekly|monthly|daily|[0-9]+(?:[ -]?(?:hours?|hrs?|h|days?|d|minutes?|min)))$/i;
export function escopoDaJanela(j) {
  const nome = j.rotulo?.trim() || "";
  const partes = nome.split(/\s*[·|]\s*|\s+[–—-]\s+/u);
  let prazo = null;
  if (periodo.test(partes.at(-1))) prazo = partes.pop();
  else if (partes.length > 1 && periodo.test(partes[0])) prazo = partes.shift();
  const grupo = partes.join(" · ") || null;
  const tipos = { daily: "dia", weekly: "semana", monthly: "mes", session: "sessao" };
  const tipo = j.tipo === "outra" ? tipos[prazo?.toLowerCase()] ?? j.tipo : j.tipo;
  return { grupo, prazo, tipo };
}

/** Agrupa dentro de cada conta. Duplicatas sem nome continuam distinguíveis.
 * A primeira janela vigente de cada grupo é a mais próxima do limite. */
export function gruposDeUso(janelas) {
  const grupos = new Map();
  for (const j of janelas) {
    const { grupo } = escopoDaJanela(j);
    const chave = JSON.stringify([j.indiceConta, grupo]);
    if (!grupos.has(chave)) grupos.set(chave, { grupo, janelas: [], atual: null });
    const g = grupos.get(chave);
    g.janelas.push(j);
    if (!j.vencida && j.anteriorEm == null && (!g.atual || emOrdem(j, g.atual) < 0)) g.atual = j;
  }
  const result = [...grupos.values()];
  // A shared weekly allowance and a named weekly allowance describe
  // different scopes. Present the overall figure first, keeping the
  // limiting window (used for ranking and alerts) independent of order.
  // Expired and cached windows remain in the details, but cannot change
  // the presentation order of the current limits.
  const current = result.map((g) => g.atual).filter(Boolean);
  if (current.length > 1 && result.some((g) => !g.grupo && g.atual) &&
      current.every((j) => j.indiceConta === current[0].indiceConta && j.tipo === current[0].tipo)) {
    result.sort((a, b) => Number(!!a.grupo) - Number(!!b.grupo));
  }
  return result;
}

/** O apelido de uma instância pode ser o nome de outro produto. */
export function nomeDoCentro(p) {
  if (!p.origem) return p.nome;
  const name = p.nome.toLowerCase(), product = p.origem.toLowerCase();
  return !name.startsWith(product) || name.startsWith(product + "_") ? p.origem : p.nome;
}

// Match a product across environments only for a clearly attributed preview.
// Never copy an allowance into another instance, combine accounts or change rankings.
export function otherReports(provider, rows = []) {
  if (!provider?.origem || !provider.ambiente) return [];
  return rows.filter((r) => r.atual && r.maquina?.alcancavel && r.p.ambiente && r.p.ambiente !== provider.ambiente
    && r.p.origem === provider.origem);
}

/** Todas as janelas, inclusive as já vencidas, para explicar de onde veio o valor da placa.
 * A virada do relógio não prova que um limite voltou a 100%. Esperamos uma nova medição.
 */
export function limitesDaCota(cota, agora, tipo = null) {
  const janelas = [];
  const contas = cota ? [cota, ...(cota.outras ?? [])] : [];
  for (const [indiceConta, conta] of contas.entries()) {
    const medidas = conta.janelas?.length ? conta.janelas : [{ tipo: "outra", usado: conta.usado, voltaEm: conta.voltaEm }];
    for (const j of medidas) {
      if (!Number.isFinite(j.usado)) continue;
      const categoria = escopoDaJanela(j).tipo;
      if (tipo && categoria !== tipo) continue;
      janelas.push({
        ...j, tipo: categoria, indiceConta, conta: conta.conta, creditos: conta.creditos,
        vencida: Number.isFinite(j.voltaEm) && j.voltaEm <= agora,
        anteriorEm: cota.anteriorEm ?? null,
      });
    }
  }
  janelas.sort((a, b) => Number(a.vencida) - Number(b.vencida) || emOrdem(a, b));
  const atual = janelas.find((j) => !j.vencida && j.anteriorEm == null) ?? null;
  // Os limites globais simples de sessão e semana da mesma conta se aplicam juntos.
  // Com grupos nomeados, tipos repetidos ou várias contas a fonte não atribui
  // a cota ao modelo. Uma janela cheia não basta para desligar todos os racks.
  const globais = !cota?.outras?.length && janelas.every((j) => !escopoDaJanela(j).grupo)
    && new Set(janelas.map((j) => j.tipo)).size === janelas.length;
  const esgotou = atual?.usado >= 1 && (globais || janelas.every((j) => !j.vencida && j.usado >= 1));
  return { janelas, grupos: gruposDeUso(janelas), atual, esgotou, parcial: atual?.usado >= 1 && !esgotou };
}

/** Sum independent output samples, keeping incomplete coverage explicit. */
export function outputSummary(tasks) {
  let count = 0, sum = 0;
  for (const { outputRate: rate } of tasks) {
    if (!Number.isFinite(rate) || rate < 0 || rate > Number.MAX_SAFE_INTEGER) continue;
    sum += rate;
    count++;
  }
  return { count, total: tasks.length, rate: count ? Math.round(sum * 10) / 10 : null };
}

/** Each running task belongs to its own provider, including subagents. */
export function atividadePorProvedor(salas) {
  const porId = new Map();
  const contar = (t, sala) => {
    if (t.estado !== "trabalhando" || t.processing === false) return;
    const id = t.provedor || null;
    if (!porId.has(id)) porId.set(id, []);
    porId.get(id).push({ sala: sala.id, ambiente: sala.ambiente, modelo: t.modelo ?? null, subagente: t !== sala,
      ...(t.outputRate != null ? { outputRate: t.outputRate } : {}) });
  };
  for (const s of salas) {
    if (s.arquivada || s.estado === "encerrada") continue;
    contar(s, s);
    for (const t of s.estagiarios ?? []) contar(t, s);
  }
  return porId;
}

/** Ordena por maior fração consumida dentre os limites atuais no recorte, com atividade em separado.
 * Uma leitura ausente não entra na classificação, nem mesmo empatada com 0% usado.
 */
export function compararUso(mundo, { ambiente = null, tipo = null } = {}) {
  const maquinas = new Map(mundo.ambientes.map((a) => [a.id, a]));
  const filtro = maquinas.get(ambiente);
  // A catalog outage can leave real work with no named provider. A room
  // outage cannot certify even a zero. Apply this before grouping either.
  const roomSource = (id) => id === "threads" || id === "projetos";
  const localMissing = mundo.fontes?.some((f) => roomSource(f.id) && f.estado !== "ok");
  const readable = (a) => !mundo.disconnected && a?.alcancavel !== false &&
    !(a?.local === false ? a.faltam?.some(roomSource) : localMissing);
  const history = isSessionView(mundo);
  const mapped = new Map();
  if (history) for (const room of mundo.salas) {
    if (!room.provedor || room.arquivada || (ambiente && room.ambiente !== ambiente)) continue;
    mapped.set(room.provedor, (mapped.get(room.provedor) ?? 0) + 1);
  }
  // The host snapshot describes the current visible workload. Passive
  // session indexes cannot certify an idle provider just from its history.
  const activityFeed = !history || capabilitiesFor(mundo).isolated;
  const hasFeed = (a) => activityFeed && readable(a) && (a.local !== false || a.conversasLidas === true);
  const anyFeed = mundo.ambientes.some(hasFeed);
  const atividade = atividadePorProvedor(mundo.salas.filter((s) => (!ambiente || s.ambiente === ambiente)
    && readable(maquinas.get(s.ambiente))));
  // A lista de conversas e o catálogo são leituras independentes. Um catálogo
  // incompleto não apaga uma tarefa nem a transfere para outra máquina.
  const catalogo = new Map(mundo.provedores.map((p) => [p.id, p]));
  const semCatalogo = new Map();
  for (const [id, tarefas] of atividade) {
    const p = catalogo.get(id);
    const atribuidas = [];
    for (const t of tarefas) {
      if (p && (p.ambiente == null || p.ambiente === t.ambiente)) atribuidas.push(t);
      else {
        if (!semCatalogo.has(t.ambiente)) semCatalogo.set(t.ambiente, { maquina: maquinas.get(t.ambiente), tarefas: [] });
        semCatalogo.get(t.ambiente).tarefas.push({ ...t, provedor: id });
      }
    }
    atividade.set(id, atribuidas);
  }
  const semProvedor = [...semCatalogo.values()];
  const todas = [];
  for (const p of mundo.provedores) {
    if (ambiente && p.ambiente != null && p.ambiente !== ambiente) continue;
    // Os catálogos sem ambiente são compartilhados no demo.
    const maquina = p.ambiente == null ? filtro ?? (maquinas.size === 1 ? mundo.ambientes[0] : null) : maquinas.get(p.ambiente);
    const uso = limitesDaCota(maquina?.alcancavel === false ? null : p.cota, mundo.agora, tipo);
    const tarefas = atividade.get(p.id) ?? [];
    const lida = (maquina ? hasFeed(maquina) : p.ambiente == null && anyFeed) ||
      ((history || p.ambiente == null) && tarefas.length > 0);
    todas.push({ p, maquina, ...uso, tarefas: lida ? tarefas : [], trabalhando: lida ? tarefas.length : null,
      ...(history ? { mapped: mapped.get(p.id) ?? 0 } : {}) });
  }
  // Um filtro de período só seleciona janelas. A contagem de trabalho e o
  // universo de provedores continuam sendo os do ambiente escolhido.
  const linhas = todas.filter((l) => !tipo || l.janelas.length);
  linhas.sort((a, b) => (b.atual?.usado ?? -1) - (a.atual?.usado ?? -1)
    || (b.trabalhando ?? -1) - (a.trabalhando ?? -1) || a.p.nome.localeCompare(b.p.nome));
  const medidas = linhas.filter((l) => l.atual);
  const emAtividade = todas.filter((l) => l.trabalhando > 0)
    .sort((a, b) => b.trabalhando - a.trabalhando || a.p.nome.localeCompare(b.p.nome));
  const total = emAtividade.reduce((n, l) => n + l.trabalhando, 0)
    + semProvedor.reduce((n, grupo) => n + grupo.tarefas.length, 0);
  const temLeitura = total > 0 || todas.some((l) => l.trabalhando != null);
  const totalEmCurso = temLeitura ? total : null;
  return { linhas, medidas, emAtividade, semProvedor, totalEmCurso, totalProvedores: todas.length };
}
