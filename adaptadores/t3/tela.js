// A "tela do computador" de uma sala: o que uma thread está fazendo, lido sob demanda (só quando alguém
// abre o painel) e traduzido para um objeto neutro. Só este diretório conhece os nomes do T3.
//
// Dois níveis:
//  - "resumo": só estrutura. Tipo, estado e hora de cada item, nome da ferramenta (pelo mesmo leitor que
//    o mundo já usa), turnos, contagens, passos da lista de tarefas com estado e sem texto, pedido
//    pendente só com o tipo. O objeto é montado por uma lista do que PODE sair: nenhum campo de texto
//    do T3 (mensagem, comando, caminho, entrada ou saída de ferramenta, título de item) é copiado.
//  - "conteudo": o mesmo, mais os textos, com teto por campo e teto de itens.
//
// See lerTela for the output contract.

import { ferramentaDoItem, thread as threadNeutra } from "./mapear.js";

export const NIVEIS = ["resumo", "conteudo"];
/** Teto de caracteres de cada campo de texto no nível "conteudo". */
export const TETO_DE_TEXTO = 4000;
/** Quantos itens, dos mais recentes, entram na tela. */
export const TETO_DE_ITENS = 60;
// Lê largo nos dois níveis: a lista de tarefas e a pergunta pendente vêm em JSON dentro do texto, e cortado
// em 120 caracteres o JSON não dá nem os estados dos passos. O corte do que sai é feito aqui.
export const ARGS_DA_TELA = { view: "activity", limit: 100, maxCharsPerItem: TETO_DE_TEXTO };
/**
 * Quantas leituras, no máximo, uma tela faz. O T3 corta cada resposta pelo tamanho (medido em 2026-12-10:
 * perto de 29 KB, de 9 a 19 passos quando os textos são longos), então uma leitura só mostra pouco: a tela
 * lê para trás (`beforePosition`) até juntar o teto de itens ou gastar estas leituras (15 ms cada, medido).
 */
export const LEITURAS_DA_TELA = 4;

const TIPO = {
  user_message: "usuario",
  assistant_message: "resposta",
  reasoning: "raciocinio",
  command_execution: "comando",
  file_change: "edicao",
  dynamic_tool: "ferramenta",
  file_search: "busca",
  web_search: "busca",
  subagent: "subagente",
  todo_list: "tarefas",
  compaction: "compactacao",
  user_input_request: "pedido",
  system_notice: "aviso",
  notification: "notificacao",
  error: "erro",
  checkpoint: "checkpoint",
};
export const TIPOS_DE_ITEM = [...Object.values(TIPO), "outro"];

const ESTADO_DO_ITEM = { completed: "concluido", failed: "erro", running: "andamento", pending: "pendente", waiting: "esperando", cancelled: "cancelado" };
const ESTADO_DO_TURNO = { ...ESTADO_DO_ITEM, interrupted: "cancelado", queued: "pendente", starting: "andamento", preparing: "pendente" };

// Nome de tipo ou estado que este código não conhece: passa só se tiver cara de identificador, para não
// virar porta de texto livre.
const identificador = (v) => (typeof v === "string" && /^[A-Za-z0-9_.:-]{1,40}$/.test(v) ? v : "unknown");
const nomeDeFerramenta = (v) => (typeof v === "string" && /^[A-Za-z0-9_.:\-/]{1,120}$/.test(v) ? v : null);
const quando = (v) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);

/** Corta um texto no teto, dizendo quanto ficou de fora. */
export function cortar(texto, teto = TETO_DE_TEXTO) {
  if (typeof texto !== "string") return null;
  if (texto.length <= teto) return texto;
  return `${texto.slice(0, teto)}… (${texto.length - teto} more characters)`;
}

function json(texto) {
  if (typeof texto !== "string") return undefined;
  try {
    return JSON.parse(texto);
  } catch {
    return undefined;
  }
}

// Onde cada ferramenta costuma dizer em que mexe. O primeiro que aparecer na entrada é o alvo.
const CAMPOS_DE_ALVO = ["file_path", "path", "notebook_path", "url", "pattern", "query", "command", "description", "prompt", "threadId", "name"];
function alvoDe(entrada) {
  if (!entrada || typeof entrada !== "object") return null;
  for (const c of CAMPOS_DE_ALVO) if (typeof entrada[c] === "string" && entrada[c].trim()) return entrada[c].trim().split("\n")[0];
  return null;
}
const primeiraLinha = (texto) => (typeof texto === "string" ? texto.trim().split("\n")[0] : "") || null;

// --- Lista de tarefas. O formato visto com dado (2026-12-10) é uma linha por passo com o estado por extenso
// entre colchetes: `[completed] texto`, `[in_progress] texto`, `[pending] texto`. O leitor aceita também as
// formas comuns (JSON em lista ou em objeto, linhas com caixinha) e, se não entender, devolve a lista sem
// passos, marcada como ilegível.
const ESTADO_DO_PASSO = {
  completed: "feito", complete: "feito", done: "feito", finished: "feito", x: "feito", "✓": "feito", "✔": "feito", "☑": "feito",
  in_progress: "fazendo", inprogress: "fazendo", active: "fazendo", running: "fazendo", doing: "fazendo", started: "fazendo", "~": "fazendo", ">": "fazendo", "▶": "fazendo", "→": "fazendo",
  pending: "pendente", todo: "pendente", not_started: "pendente", open: "pendente", " ": "pendente", "": "pendente", "☐": "pendente", "◻": "pendente", "•": "pendente",
  cancelled: "cancelado", canceled: "cancelado", skipped: "cancelado", "-": "cancelado",
};
const estadoDoPasso = (v) => ESTADO_DO_PASSO[String(v ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_")] ?? ESTADO_DO_PASSO[String(v ?? "")] ?? "pendente";

export function lerTarefas(texto) {
  const j = json(texto);
  const lista = Array.isArray(j) ? j : j && typeof j === "object" ? (j.todos ?? j.items ?? j.plan ?? j.steps ?? j.entries ?? j.tasks) : undefined;
  if (Array.isArray(lista)) {
    const passos = lista
      .filter((e) => e && (typeof e === "object" || typeof e === "string"))
      .map((e) => {
        if (typeof e === "string") return { estado: "pendente", texto: e };
        const feito = e.completed === true || e.done === true || e.checked === true;
        return { estado: feito ? "feito" : estadoDoPasso(e.status ?? e.state), texto: [e.content, e.text, e.step, e.title, e.description, e.activeForm].find((v) => typeof v === "string") ?? "" };
      });
    return { legivel: true, passos };
  }
  const passos = [];
  for (const linha of String(texto ?? "").split("\n")) {
    const caixa = linha.match(/^\s*(?:[-*]\s*)?\[([ xX~>-]?|[A-Za-z_ -]{2,20})\]\s*(.+)$/);
    const marca = linha.match(/^\s*([✓✔☑☐◻▶→•])\s*(.+)$/);
    if (caixa) passos.push({ estado: estadoDoPasso(caixa[1].toLowerCase()), texto: caixa[2] });
    else if (marca) passos.push({ estado: estadoDoPasso(marca[1]), texto: marca[2] });
  }
  return { legivel: passos.length > 0, passos };
}

// --- Perguntas de um pedido: vêm como JSON em `t3_pending_request` (read) e no texto do item que espera.
function lerPerguntas(dados) {
  const lista = Array.isArray(dados) ? dados : Array.isArray(dados?.questions) ? dados.questions : null;
  if (!lista) return null;
  return lista
    .filter((q) => q && typeof q === "object")
    .map((q) => ({
      titulo: cortar(typeof q.header === "string" ? q.header : ""),
      texto: cortar(typeof q.question === "string" ? q.question : typeof q.id === "string" ? q.id : ""),
      varias: Boolean(q.multiSelect),
      opcoes: (Array.isArray(q.options) ? q.options : []).filter((o) => o && typeof o === "object").map((o) => ({ rotulo: cortar(String(o.label ?? "")), descricao: cortar(String(o.description ?? "")) })),
    }));
}

/**
 * Um item da atividade, no nível pedido. A chave do item é a posição dele na thread: o `itemId` real tem
 * centenas de caracteres com `%` (medido em 2026-12-09: 331 de 331 assim), não serve de chave na página.
 */
function item(bruto, nivel, indice) {
  const tipo = TIPO[bruto.type] ?? "outro";
  const saida = {
    id: Number.isInteger(bruto.position) ? `p${bruto.position}` : `i${indice}`,
    tipo,
    estado: ESTADO_DO_ITEM[bruto.status] ?? identificador(bruto.status),
    quando: quando(bruto.updatedAt),
    turno: typeof bruto.runId === "string" ? bruto.runId : null,
  };
  if (tipo === "outro") saida.rotulo = identificador(bruto.type);
  const ferramenta = nomeDeFerramenta(ferramentaDoItem(bruto));
  if (ferramenta) saida.ferramenta = ferramenta;
  if (nivel !== "conteudo") return saida;

  // Daqui para baixo, só no nível "conteudo".
  const texto = typeof bruto.text === "string" ? bruto.text : "";
  if (bruto.textTruncated) saida.cortadoPeloT3 = true;
  if (typeof bruto.title === "string" && bruto.title.trim()) saida.titulo = cortar(bruto.title.trim(), 300);
  if (tipo === "ferramenta") {
    const j = json(texto);
    if (!saida.ferramenta && saida.titulo) saida.ferramenta = saida.titulo;
    const alvo = alvoDe(j?.input) ?? texto.match(/"(?:file_path|path|url|pattern|query|command|description)"\s*:\s*"((?:[^"\\]|\\.){1,300})/)?.[1] ?? null;
    if (alvo) saida.alvo = cortar(alvo, 300);
    saida.texto = cortar(j && typeof j === "object" && j.input !== undefined ? JSON.stringify(j.input, null, 2) : texto);
    const resultado = j?.output ?? j?.result;
    if (resultado !== undefined) saida.saida = cortar(typeof resultado === "string" ? resultado : JSON.stringify(resultado, null, 2));
  } else if (tipo === "comando") {
    const linha = primeiraLinha(texto);
    if (linha) saida.alvo = cortar(linha.replace(/^\$\s*/, ""), 300);
    saida.texto = cortar(texto);
  } else if (tipo === "edicao") {
    const [caminho, ...resto] = texto.split("\n");
    if (caminho.trim()) saida.alvo = cortar(caminho.trim(), 300);
    saida.texto = cortar(resto.join("\n"));
  } else if (tipo === "busca" || tipo === "subagente") {
    const j = json(texto);
    // A busca diz o que procurou em `pattern` (arquivos) ou em `patterns` (web, uma lista).
    const procurado = Array.isArray(j?.patterns) ? j.patterns.find((v) => typeof v === "string" && v.trim()) : null;
    const alvo = alvoDe(j) ?? procurado?.trim().split("\n")[0] ?? (j && typeof j === "object" ? null : primeiraLinha(texto));
    if (alvo) saida.alvo = cortar(alvo, 300);
    saida.texto = cortar(texto);
  } else if (tipo === "pedido") {
    const perguntas = lerPerguntas(json(texto));
    saida.texto = perguntas?.length ? perguntas.map((p) => p.texto).join("\n\n") : cortar(texto);
  } else if (tipo !== "tarefas" && tipo !== "checkpoint") {
    saida.texto = cortar(texto);
  }
  if (saida.texto === "") delete saida.texto;
  return saida;
}

/** O mesmo valor com as chaves dos objetos em ordem: dois objetos iguais dão o mesmo texto, venham como vierem. */
const emOrdem = (v) => (Array.isArray(v) ? v.map(emOrdem) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, emOrdem(v[k])])) : v);

/**
 * Lê a tela de uma thread.
 * @param fonte    o cliente de leitura (`chamar(nome, args)`)
 * @param threadId a thread (o id da sala)
 * @param opcoes   { nivel: "resumo" | "conteudo", pedidoDe: id do subagente cujo pedido sobe para esta sala }
 * @returns {Promise<object>} a tela:
 *   { versao, nivel, thread, situacao, modelo, modeloExecutado, provedor,
 *     pedido: null | { tipo: "pergunta" | "aprovacao", desde, de, perguntas? },
 *     tarefas: null | { total, feitas, fazendo, legivel, passos: [{ estado, texto? }] },
 *     segundoPlano: { subagentes, comandos, outros },
 *     turnos: [{ id, ordem, estado, modelo, modeloExecutado, inicio, fim, atual, itens: [item] }],   do mais recente ao mais antigo
 *     contagens: { [tipo]: n }, itensNaTela, itensFora, maisAntigos }
 *   item: { id, tipo, estado, quando, turno, rotulo?, ferramenta?, alvo?, texto?, saida?, titulo?, cortadoPeloT3? }
 */
export async function lerTela(fonte, threadId, { nivel = "resumo", pedidoDe = null } = {}) {
  if (!NIVEIS.includes(nivel)) throw new Error(`unknown screen level: ${nivel}`);
  const r = await fonte.chamar("t3_thread_read", { threadId, ...ARGS_DA_TELA });
  const t = r?.thread ?? {};
  // Junta pela posição: uma página lida de novo, ou um passo que mudou entre duas leituras, não entra duas vezes.
  // Passo sem posição (não visto no T3, mas possível) vale pelo conteúdo e pela vez em que aparece na página:
  // dois iguais na mesma página são dois passos; os mesmos numa página lida de novo, não.
  const porPosicao = new Map();
  const juntar = (lista) => {
    const vezes = new Map();
    for (const i of Array.isArray(lista) ? lista : []) {
      if (!i || typeof i !== "object") continue;
      let chave = i.position;
      if (chave === undefined || chave === null) {
        const conteudo = JSON.stringify(emOrdem(i));
        const vez = (vezes.get(conteudo) ?? 0) + 1;
        vezes.set(conteudo, vez);
        chave = `sem posição ${vez}: ${conteudo}`;
      }
      if (!porPosicao.has(chave)) porPosicao.set(chave, i);
    }
  };
  juntar(r?.items);
  let antes = r?.earlierPosition;
  for (let k = 1; k < LEITURAS_DA_TELA && porPosicao.size < TETO_DE_ITENS && Number.isInteger(antes) && antes > 0; k++) {
    let pagina;
    try {
      pagina = await fonte.chamar("t3_thread_read", { threadId, ...ARGS_DA_TELA, beforePosition: antes });
    } catch {
      break; // Sem a página mais antiga, a tela fica com o que já leu.
    }
    const tinha = porPosicao.size;
    juntar(pagina?.items);
    if (porPosicao.size === tinha) break;
    antes = pagina?.earlierPosition;
  }
  const brutos = [...porPosicao.values()];
  // A descrição da ferramenta diz "newest first", mas as respostas vêm em posição crescente: ordena aqui.
  brutos.sort((a, b) => (Number(a.position) || 0) - (Number(b.position) || 0));

  const contagens = {};
  for (const b of brutos) {
    const tipo = TIPO[b.type] ?? "outro";
    contagens[tipo] = (contagens[tipo] ?? 0) + 1;
  }
  const recentes = brutos.slice(-TETO_DE_ITENS);
  const itens = recentes.map((b, k) => item(b, nivel, brutos.length - recentes.length + k));

  // Turnos: os que o T3 lista em `recentRuns`, mais os que só aparecem nos itens (sem metadados).
  const atualId = t.activeRunId ?? t.latestRunId ?? null;
  const runs = (Array.isArray(r?.recentRuns) ? r.recentRuns : []).filter((x) => x && typeof x.runId === "string");
  const porId = new Map();
  for (const x of runs)
    porId.set(x.runId, {
      id: x.runId,
      ordem: Number.isFinite(x.ordinal) ? x.ordinal : null,
      estado: ESTADO_DO_TURNO[x.status] ?? identificador(x.status),
      modelo: nomeDeFerramenta(x.model),
      modeloExecutado: nomeDeFerramenta(x.executedModel),
      inicio: quando(x.startedAt ?? x.requestedAt),
      fim: quando(x.completedAt),
      atual: x.runId === atualId,
      itens: [],
    });
  for (const i of itens) {
    const id = i.turno ?? "sem-turno";
    if (!porId.has(id)) porId.set(id, { id, ordem: null, estado: null, modelo: null, modeloExecutado: null, inicio: null, fim: null, atual: id === atualId, itens: [] });
    porId.get(id).itens.push(i);
  }
  // Mais recente primeiro: pelo número do turno quando há, senão pela hora do último item.
  const ultimaHora = (x) => x.itens.at(-1)?.quando ?? x.inicio ?? "";
  // Turno anterior sem nenhum item na janela lida fica de fora (os itens dele estão no T3, e "0 itens" seria falso).
  const turnos = [...porId.values()]
    .filter((x) => x.itens.length || x.atual)
    .sort((a, b) => (a.ordem !== null && b.ordem !== null ? b.ordem - a.ordem : String(ultimaHora(b)).localeCompare(String(ultimaHora(a)))));
  // O id do turno no T3 também é longo: a chave é o número do turno, ou a ordem na tela.
  turnos.forEach((x, k) => {
    x.id = x.ordem !== null ? `r${x.ordem}` : `x${k}`;
    x.itens.reverse();
    for (const i of x.itens) delete i.turno;
  });
  // Sem turno ativo, o mais recente é o que a tela abre.
  if (!turnos.some((x) => x.atual) && turnos.length) turnos[0].atual = true;

  // A lista de tarefas é a última que o agente escreveu, mesmo de um turno anterior.
  const brutoDasTarefas = [...brutos].reverse().find((b) => b.type === "todo_list");
  let tarefas = null;
  if (brutoDasTarefas) {
    const lida = lerTarefas(brutoDasTarefas.text);
    tarefas = {
      legivel: lida.legivel,
      total: lida.passos.length,
      feitas: lida.passos.filter((p) => p.estado === "feito").length,
      fazendo: lida.passos.filter((p) => p.estado === "fazendo").length,
      passos: lida.passos.map((p) => (nivel === "conteudo" ? { estado: p.estado, texto: cortar(p.texto) } : { estado: p.estado })),
    };
  }

  // Pedido pendente: o tipo sai como no mundo; a pergunta, só no nível "conteudo".
  let pedido = null;
  const esperando = (lista) => [...lista].reverse().find((i) => i.type === "user_input_request" && ["waiting", "pending", "running"].includes(i.status));
  if ((t.pendingRequestCount ?? 0) > 0) {
    const item = esperando(brutos);
    pedido = { tipo: item ? "pergunta" : "aprovacao", desde: quando(item?.updatedAt ?? t.updatedAt), de: null };
    if (nivel === "conteudo" && item) pedido.perguntas = await perguntasDe(fonte, threadId, item);
  } else if (pedidoDe) {
    // O pedido é de um subagente desta sala: a pergunta está na atividade dele.
    pedido = { tipo: "pergunta", desde: null, de: pedidoDe };
    try {
      const filha = await fonte.chamar("t3_thread_read", { threadId: pedidoDe, view: "activity", limit: 20, maxCharsPerItem: TETO_DE_TEXTO });
      const item = esperando(filha?.items ?? []);
      if ((filha?.thread?.pendingRequestCount ?? 0) > 0 && !item) pedido.tipo = "aprovacao";
      pedido.desde = quando(item?.updatedAt ?? filha?.thread?.updatedAt);
      if (nivel === "conteudo" && item) pedido.perguntas = await perguntasDe(fonte, pedidoDe, item);
    } catch {
      // Sem a leitura da filha, o pedido fica só com o tipo.
    }
  }

  const tarefasEmSegundoPlano = Array.isArray(t.pendingBackgroundTasks) ? t.pendingBackgroundTasks : [];
  const neutra = threadNeutra(t, null);
  return {
    versao: 1,
    nivel,
    thread: neutra.id ?? threadId,
    situacao: neutra.situacao ? identificador(neutra.situacao) : null,
    modelo: nomeDeFerramenta(t.model),
    modeloExecutado: nomeDeFerramenta(runs.find((x) => x.runId === atualId)?.executedModel ?? runs[0]?.executedModel),
    provedor: nomeDeFerramenta(t.providerInstanceId),
    pedido,
    tarefas,
    segundoPlano: {
      subagentes: tarefasEmSegundoPlano.filter((x) => x?.kind === "subagent").length,
      comandos: tarefasEmSegundoPlano.filter((x) => x?.kind === "command").length,
      outros: tarefasEmSegundoPlano.filter((x) => x?.kind !== "subagent" && x?.kind !== "command").length,
    },
    turnos,
    contagens,
    itensNaTela: itens.length,
    itensFora: brutos.length - itens.length,
    // Há mais antigos quando a fonte diz, quando a contagem passa do que foi lido, ou quando a leitura
    // para trás parou (teto de leituras ou de itens, falha) antes de a posição anterior chegar a zero.
    maisAntigos: Boolean(r?.hasMore) || (Number(t.itemCount) || 0) > brutos.length || (Number.isInteger(antes) && antes > 0),
  };
}

// A pergunta inteira vem de `t3_pending_request` (read); se a leitura falhar, do texto do item que espera.
async function perguntasDe(fonte, threadId, item) {
  try {
    const lista = await fonte.chamar("t3_pending_request", { action: "list", threadId });
    const requestId = lista?.requestIds?.[0];
    if (typeof requestId === "string") {
      const lidas = lerPerguntas(await fonte.chamar("t3_pending_request", { action: "read", threadId, requestId }));
      if (lidas?.length) return lidas;
    }
  } catch {
    // segue para o texto do item
  }
  return lerPerguntas(json(item.text)) ?? (typeof item.text === "string" && item.text ? [{ titulo: "", texto: cortar(item.text), varias: false, opcoes: [] }] : []);
}
