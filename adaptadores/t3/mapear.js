// Tradução do que o T3 responde para os pedaços neutros do contrato. Funções puras: recebem a
// resposta já decodificada de uma ferramenta e devolvem listas. Só este diretório conhece os nomes
// de campo do T3.
//
// Regra de privacidade: da atividade de uma thread só saem tipo, estado e nome de ferramenta. O
// texto dos itens (comandos, raciocínio, mensagens) nunca passa daqui.

const SITUACAO = {
  preparing: "trabalhando",
  queued: "trabalhando",
  starting: "trabalhando",
  running: "trabalhando",
  // "waiting" é a thread esperando comando ou subagente em segundo plano, não esperando você.
  waiting: "trabalhando",
  completed: "concluido",
  failed: "erro",
  idle: "parado",
  interrupted: "parado",
  cancelled: "parado",
  rolled_back: "parado",
};

const OPCOES_DE_ESFORCO = ["effort", "reasoningEffort", "reasoning_effort", "thought_level", "thinking"];
const NIVEIS = ["minimal", "low", "medium", "high", "xhigh", "max", "ultra"];

const fracao = (usado, total) => (Number.isFinite(usado) && Number.isFinite(total) && total > 0 ? Math.min(1, Math.max(0, usado / total)) : null);

// Pressão da máquina: o nome que o T3 dá → o tipo neutro do alarme. Chave que esta tabela não conhece passa como veio
// (o mundo a mostra como genérica). Qualquer nível diferente de "none" é pressão: os níveis do T3 não são enumerados aqui.
const PRESSAO = { memory: "memoria", cpu: "cpu", disk: "disco", io: "es" };

/** O ambiente, de `t3_environment_read`. As conversas só são lidas no local. */
export function ambiente(resposta, { local = false, alcancavel = true } = {}) {
  const m = resposta.machine;
  return {
    id: resposta.environmentId,
    nome: resposta.label ?? resposta.environmentId,
    local,
    alcancavel,
    conversasLidas: local,
    vinculo: null,
    carga: m
      ? {
          cpu: Number.isFinite(m.cpuUsedPercent) ? m.cpuUsedPercent / 100 : null,
          memoria: fracao(m.memoryTotalGb - m.memoryAvailableGb, m.memoryTotalGb),
          pressao: Object.entries(m.pressure ?? {}).filter(([, v]) => v && v !== "none").map(([k, v]) => ({ tipo: PRESSAO[k] ?? String(k), nivel: String(v) })),
        }
      : null,
  };
}

/** Tamanho máximo do motivo de um vínculo fora de alcance, em letras. */
export const TETO_DO_MOTIVO = 80;

/**
 * O motivo de um vínculo fora de alcance, curto e sem endereço: o T3 diz "<máquina> did not answer at https://…,
 * https://…. It may be offline…"; os endereços (relé, rede privada) não saem daqui, e fica a primeira frase.
 */
export function motivoCurto(texto) {
  if (typeof texto !== "string" || !texto.trim()) return null;
  let t = texto.replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s,;)]*[^\s,;).]/gi, "");
  // Nome de máquina com domínio (máquina.rede.ts.net:443) ou local com porta (máquina.local:3773) também é endereço.
  t = t.replace(/\b[\w-]+(?:\.[\w-]+){2,}(?::\d+)?\b|\b[\w-]+\.[\w-]+:\d+\b/g, "");
  t = t.replace(/\s+at(?:[\s,]*)(?=\.|$)/g, "").replace(/\s*,\s*(?=[,.]|$)/g, "").replace(/\s+([.!?])/g, "$1").replace(/\s+/g, " ").trim();
  const primeira = t.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? t;
  const letras = Array.from(primeira.trim());
  return letras.length ? (letras.length > TETO_DO_MOTIVO ? `${letras.slice(0, TETO_DO_MOTIVO - 1).join("")}…` : letras.join("")) : null;
}

/** Motivo de um vínculo que o T3 lista fora de alcance sem dizer erro nenhum. */
export const FORA_SEM_ERRO = "T3 lists the link as unreachable, with no error";

/**
 * Os ambientes vinculados, de `t3_environment_links`: a ponte (acesso, prazo, erro) e o alcance. A carga vem depois,
 * de uma leitura por ambiente alcançável. O leitor de vínculos informa à parte o resultado da leitura das conversas.
 */
export function vinculos(resposta) {
  return (resposta.links ?? []).map((l) => {
    const alcancavel = l.status === "reachable";
    const expira = Date.parse(l.expiresAt ?? "");
    return {
      id: l.environmentId,
      nome: l.label ?? l.environmentId,
      local: false,
      alcancavel,
      conversasLidas: false,
      carga: null,
      vinculo: { acesso: typeof l.access === "string" && l.access ? l.access : null, expiraEm: Number.isFinite(expira) ? expira : null, erro: motivoCurto(l.lastError) ?? (alcancavel ? null : FORA_SEM_ERRO) },
    };
  });
}

/** Projetos de um ambiente, de `t3_project_list`. Projeto apagado não entra. */
export function projetos(resposta, idDoAmbiente) {
  return (resposta.projects ?? [])
    .filter((p) => !p.deletedAt)
    .map((p) => ({ id: p.id, ambiente: idDoAmbiente, nome: p.title ?? p.id, fixado: Boolean(p.pinnedAt), arquivado: Boolean(p.archivedAt) }));
}

// O leitor local fornece uma URL web. Os vínculos podem trazer Markdown com o
// protocolo interno do T3, que o navegador externo não abre. Usamos a rota web
// apenas se ambos os ids do destino conferem com os da sala.
function linkDaThread(link, ambiente, id) {
  if (typeof link !== "string") return null;
  const destino = link.match(/^\[.*\]\(([^\s]+)\)$/s)?.[1] ?? link;
  try {
    const url = new URL(destino);
    if (url.username || url.password) return null;
    if (url.protocol === "https:" || url.protocol === "http:") return url.href;
    if (url.protocol !== "t3-thread:" || url.host !== "v2" || url.search || url.hash) return null;
    const partes = url.pathname.split("/");
    if (partes.length !== 3 || decodeURIComponent(partes[1]) !== ambiente || decodeURIComponent(partes[2]) !== id) return null;
    return `https://app.t3.codes/threads/${encodeURIComponent(ambiente)}/${encodeURIComponent(id)}`;
  } catch {
    return null;
  }
}

/**
 * Uma linha de `t3_thread_list` (ou o objeto `thread` de `t3_thread_read`).
 * Conversa delegada por outra vem sem `relationshipToParent` e sem `parentThreadId`: quem a lançou está em
 * `delegatedFrom`, muitas vezes numa conversa de outra máquina. O T3 não a mostra como conversa de topo
 * (conferido com 830 conversas reais: a lista `includeSubagents: false` é exatamente quem não tem nem um
 * nem outro), então aqui ela é filha de quem a lançou; se o pai não está na lista, conta só no total.
 */
export function thread(t, idDoAmbiente) {
  const filha = t.relationshipToParent === "subagent" || Boolean(t.delegatedFrom?.threadId);
  return {
    id: t.threadId,
    projeto: t.projectId,
    ambiente: idDoAmbiente,
    nome: t.title ?? t.threadId,
    // Estado que este código não conhece passa adiante com o nome que veio: vira rótulo genérico.
    situacao: SITUACAO[t.status] ?? String(t.status),
    // A queued thread or a parent waiting on a tool still owns a desk.
    // Only a running task can be doing work at the provider.
    ...(SITUACAO[t.status] === "trabalhando" && (t.status !== "running" || t.blockedOnThreadWait === true) ? { processing: false } : {}),
    encerrada: Boolean(t.settled || t.archived),
    encerradaEm: t.settledAt ?? null,
    ...(t.snoozed ? { paused: true } : {}),
    adiadaAte: t.snoozed ? (t.snoozedUntil ?? null) : null,
    fixada: Boolean(t.pinned),
    provedor: t.providerInstanceId ?? null,
    modelo: t.model ?? null,
    pai: t.parentThreadId ?? t.delegatedFrom?.threadId ?? null,
    parentesco: filha ? "subagente" : t.parentThreadId ? "delegada" : null,
    link: linkDaThread(t.link, idDoAmbiente, t.threadId),
    criadaEm: t.createdAt ?? null,
    atualizadaEm: t.updatedAt ?? null,
  };
}

// A instância pode ser renomeada. Somente o tipo público do catálogo
// identifica o conector. O título configurado continua disponível como nome.
const CONECTORES = new Map(Object.entries({
  codex: "Codex", claudeAgent: "Claude", cursor: "Cursor", antigravity: "Antigravity",
  kiro: "Kiro", fx: "fx", dsh: "DeepSeek Harness", "deepseek-harness": "DeepSeek Harness",
  opencode: "OpenCode", grok: "Grok", muse: "Muse", pi: "Pi", gemini: "Gemini",
}));
export function provedores(resposta) {
  return (resposta.providers ?? []).map((p) => ({
    id: p.providerInstanceId,
    nome: p.displayName || p.providerInstanceId,
    ...(CONECTORES.has(p.driverKind) ? { origem: CONECTORES.get(p.driverKind) } : {}),
    ...(typeof p.canRunChildTask === "boolean" ? { aceitaSubagentes: p.canRunChildTask } : {}),
    ...(Number.isInteger(p.omittedModels) && p.omittedModels > 0 ? { omitidos: p.omittedModels } : {}),
    cota: null,
    modelos: (p.models ?? []).map((m) => ({ id: m.id, nome: nomeDoModelo(m.id), niveis: (m.options ?? []).find((o) => OPCOES_DE_ESFORCO.includes(o.id))?.values ?? [] })),
  }));
}

/** "claude-opus-5-5" → "Opus 5.5"; "gemini-4-neon" → "Neon"; o que não reconhece fica como veio. */
export function nomeDoModelo(id) {
  const texto = String(id);
  const astra = texto.match(/^(?:openai(?:-api)?\/)?gpt-([\d.]+)-astra$/i);
  if (astra) return `Astra ${astra[1]}`;
  const claude = texto.match(/^claude-([a-z]+)-(\d+)-(\d+)$/);
  if (claude) return `${claude[1][0].toUpperCase()}${claude[1].slice(1)} ${claude[2]}.${claude[3]}`;
  const gemini = texto.match(/^gemini-[\d.]+-([a-z]+)$/);
  if (gemini) return gemini[1][0].toUpperCase() + gemini[1].slice(1);
  const gpt = texto.match(/^gpt-[\d.]+-([a-z]+)$/);
  if (gpt) return gpt[1][0].toUpperCase() + gpt[1].slice(1);
  return texto;
}

/** O nome da ferramenta de um item `dynamic_tool`: vem no começo do texto, dentro de um JSON. */
export function ferramentaDoItem(item) {
  if (item?.type !== "dynamic_tool") return null;
  // O T3 corta o texto do item (maxCharsPerItem): nome comprido chega sem as aspas de fechamento, e vale
  // até onde chegou (o rótulo leva só o começo).
  return String(item.text ?? "").match(/^\s*\{\s*"toolName"\s*:\s*"([^"\\]{1,200})/)?.[1] ?? null;
}

// O nome vem com o servidor na frente, e o separador muda com o provedor: "mcp__t3-code__preview_open"
// num, "t3-code.preview_open" noutro (visto nos dados reais em 2026-12-09).
const ABRE_TELA = [
  [/(^|__|\.)preview_(open|navigate|snapshot|act|evaluate|resize|wait_for|recording_start)$/, { tipo: "navegador", titulo: "Navegador" }],
  [/(^|__|\.)device_(open|screenshot)$/, { tipo: "aparelho", titulo: "Aparelho" }],
];
const FECHA_TELA = /(^|__|\.)(t3_preview_close|device_close)$/;

// O sensor de ferramentas (marco 3). A tabela saiu da medida de 2026-12-10: a atividade das 907 conversas de
// uma instalação de uso diário (Claude, Antigravity, Codex, Cursor), mais as gravações da prova de acesso.
// Só este arquivo conhece nomes de ferramenta; o mundo recebe os tipos neutros de `FERRAMENTAS` (nucleo/mundo.js).

/** Itens da atividade que já dizem a ferramenta pelo tipo (o texto deles, que traz o comando, nunca é lido). */
export const FERRAMENTA_POR_TIPO_DE_ITEM = {
  command_execution: "terminal",
  file_change: "edicao",
  web_search: "busca",
  file_search: "leitura",
  subagent: "delegacao",
  user_input_request: "pergunta",
};

/**
 * Padrões do nome da ferramenta, já sem o servidor (e, em nome de vários segmentos, o último segmento:
 * "search_service.web_run" casa por "web_run"). O primeiro que casa decide. Nativas de cada provedor e as
 * do próprio T3 (servidor `t3-code`, que aparece como `mcp__t3-code__nome` ou `t3-code.nome`).
 */
export const PADROES_DE_FERRAMENTA = [
  [/^(code_interpreter|run_code|execute_code)$/, "codigo"],
  // Tela: as mesmas famílias do sinal de tela aberta, mas larguíssimas de propósito (status, fechar, listar
  // também são o agente mexendo no navegador). O sinal de tela continua com os padrões de `ABRE_TELA`.
  [/^(preview_[a-z_]+|t3_preview_[a-z_]+|browser_[a-z_]+)$/, "navegador"],
  [/^device_[a-z_]+$/, "aparelho"],
  // Respostas visuais: a página que o T3 mostra, a mensagem mostrada no meio do turno, a imagem gerada.
  [/^(html_render|html_preview|send_to_user|generate_image|Artifact)$/, "visual"],
  // Pergunta a você (antes de delegação: "t3_pending_request" não é thread).
  [/^(AskUserQuestion|request_secret|t3_pending_request|ask_user[a-z_]*|exit_plan_mode|ExitPlanMode)$/, "pergunta"],
  // PR, issue, CI e git remoto.
  [/(^|_)(pull_requests?|issues?)(_|$)|^ci_(logs|rerun)$|^(git_push|create_branch|push_files)$/, "pr"],
  // Tarefas agendadas.
  [/^(schedule|schedule_task|list_scheduled_tasks|delete_scheduled_task|run_scheduled_task_now|CronCreate|CronDelete|CronList|ScheduleWakeup)$/, "agenda"],
  // Subagentes, delegação, thread nova, conselho de outro modelo.
  [/^(Agent|Task|advisor|delegate_task|task_status|task_cancel|create_threads|orchestrator_capabilities|spawn_agent|Workflow|t3_thread_[a-z_]+|t3_workflow_[a-z_]+)$/, "delegacao"],
  // Terminal: shells e processos em segundo plano ("manage_task" do Antigravity cuida dos comandos em segundo
  // plano, como TaskStop; subagente lá é outra ferramenta).
  [/^(Bash|BashOutput|KillShell|KillBash|Monitor|TaskStop|manage_task|shell|exec_command|write_stdin|run_command|run_terminal_cmd|t3_background_wait)$/, "terminal"],
  // Escrever arquivo.
  [/^(Edit|Write|MultiEdit|NotebookEdit|apply_patch|edit_file|write_file|write_to_file|replace_file_content|search_replace|delete_file)$/, "edicao"],
  // Ler e procurar no código.
  [/^(Read|Grep|Glob|LS|NotebookRead|view_image|view_file|read_file|list_dir|grep_search|codebase_search|find_by_name)$/, "leitura"],
  // Pesquisa e leitura na web.
  [/^(WebSearch|WebFetch|web_search|web_fetch|web_run|search_web|read_url_content|fetch)$/, "busca"],
];

/** Servidores MCP inteiros com tipo: qualquer ferramenta deles que nenhum padrão pegou fica com o tipo do servidor. */
export const SERVIDORES_COM_TIPO = [
  [/^github([-_].*)?$/i, "pr"],
  [/^(playwright|puppeteer|chrome|claude-in-chrome|Claude_Browser)$/i, "navegador"],
];

/** Teto do rótulo de uma ferramenta, em letras. */
export const TETO_DO_ROTULO_DA_FERRAMENTA = 24;
// Corta por letra como a pessoa vê (emoji composto inteiro), como `nucleo/`.
const GRAFEMAS = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
const letras = (v) => (GRAFEMAS ? Array.from(GRAFEMAS.segment(v), (g) => g.segment) : Array.from(v));
const rotuloCurto = (v) => (typeof v === "string" && v.trim() ? letras(v.trim()).slice(0, TETO_DO_ROTULO_DA_FERRAMENTA).join("") : null);

/**
 * Separa o servidor do nome. Formas medidas: "mcp__servidor__nome" (Claude), "servidor.nome" (Antigravity,
 * Codex; "codex_apps.search_service.web_run" tem três segmentos), "Run nome" (nativas do Antigravity),
 * "Run mcp_servidor_tool_call" (Antigravity esconde a ferramenta MCP: fica só o servidor), nome de arquivo
 * ("cua_repl.js", do Codex: não é servidor) e "mcp__" com um separador só ("mcp__x_y-nome": servidor ilegível).
 */
export function partesDaFerramenta(bruto) {
  let n = String(bruto ?? "").trim().replace(/^Run\s+/, "");
  let m = n.match(/^mcp__(.+?)__(.+)$/);
  if (m) return { servidor: m[1], nome: m[2] };
  m = n.match(/^mcp_(.+)_tool_call$/);
  if (m) return { servidor: m[1], nome: null };
  if (n.startsWith("mcp__")) return { servidor: null, nome: n.slice(5) };
  m = n.match(/^([A-Za-z0-9_-]+)\.(.+)$/);
  if (m && !/\.(js|mjs|cjs|ts|py|sh|rb|lua)$/i.test(n)) return { servidor: m[1], nome: m[2] };
  return { servidor: null, nome: n || null };
}

/**
 * O tipo neutro e o rótulo de uma ferramenta pelo nome. Nome desconhecido → `generico` com o nome sem o
 * servidor; servidor MCP sem tipo conhecido → `mcp` com o nome do servidor. Nunca lança erro.
 */
export function tipoDaFerramenta(bruto) {
  const { servidor, nome } = partesDaFerramenta(bruto);
  const ultimo = nome?.split(".").at(-1);
  if (ultimo) for (const [padrao, tipo] of PADROES_DE_FERRAMENTA) if (padrao.test(ultimo)) return { tipo, rotulo: rotuloCurto(nome) };
  if (servidor) {
    const doServidor = SERVIDORES_COM_TIPO.find(([padrao]) => padrao.test(servidor))?.[1];
    if (doServidor) return { tipo: doServidor, rotulo: rotuloCurto(nome ?? servidor) };
    return { tipo: "mcp", rotulo: rotuloCurto(servidor) };
  }
  return { tipo: "generico", rotulo: rotuloCurto(nome) };
}

/** A ferramenta de um item da atividade: pelo tipo do item, ou pelo nome quando é `dynamic_tool`. Outro item: null. */
export function ferramentaDeItem(item) {
  const porTipo = FERRAMENTA_POR_TIPO_DE_ITEM[item?.type];
  if (porTipo) return { tipo: porTipo, rotulo: null };
  if (item?.type !== "dynamic_tool") return null;
  const nome = ferramentaDoItem(item);
  // Item de ferramenta cujo nome não veio no texto (cortado): é uma ferramenta, sem nome.
  return nome ? tipoDaFerramenta(nome) : { tipo: "generico", rotulo: null };
}

/**
 * O que a leitura de atividade de uma thread (`t3_thread_read`, vista `activity`) diz dela:
 *  - pedido pendente: `pendingRequestCount` maior que zero. O tipo sai do item que está esperando;
 *  - esforço: quando o modelo que rodou de fato traz o nível no fim do nome ("…-neon-medium");
 *  - tela aberta: a última ferramenta de navegador ou de aparelho usada no turno em curso, se nenhuma
 *    ferramenta de fechar veio depois. O título é genérico de propósito: o endereço fica no T3;
 *  - ferramenta (em `saida.ferramenta`, fora do `sinal`): a última ferramenta do turno em curso
 *    (`ferramentaDeItem`), com o tipo neutro e o rótulo.
 */
export function atividade(resposta) {
  const t = resposta.thread ?? {};
  const itens = resposta.items ?? [];
  const saida = { pedidos: [], sinal: { thread: t.threadId } };

  if ((t.pendingRequestCount ?? 0) > 0) {
    const esperando = [...itens].reverse().find((i) => i.type === "user_input_request" && ["waiting", "pending", "running"].includes(i.status));
    saida.pedidos.push({ thread: t.threadId, tipo: esperando ? "pergunta" : "aprovacao", desde: esperando?.updatedAt ?? t.updatedAt ?? null });
  }

  const turnos = resposta.recentRuns ?? [];
  const ultimo = turnos.reduce((a, b) => (a && a.ordinal > b.ordinal ? a : b), null);
  if (ultimo?.executedModel && ultimo.model && ultimo.executedModel.startsWith(`${ultimo.model}-`)) {
    const fim = ultimo.executedModel.slice(ultimo.model.length + 1);
    if (NIVEIS.includes(fim)) saida.sinal.esforco = fim;
  }

  if (t.activeRunId || SITUACAO[t.status] === "trabalhando") {
    let tela = null;
    let ferramenta = null;
    for (const i of itens) {
      if (t.activeRunId && i.runId && i.runId !== t.activeRunId) continue;
      ferramenta = ferramentaDeItem(i) ?? ferramenta;
      const nome = ferramentaDoItem(i);
      if (!nome) continue;
      if (FECHA_TELA.test(nome)) tela = null;
      else for (const [padrao, valor] of ABRE_TELA) if (padrao.test(nome)) tela = valor;
    }
    if (tela) saida.sinal.tela = tela;
    // Fica ao lado do sinal (o adaptador junta os dois): o sinal de tela continua com a forma de antes.
    if (ferramenta) saida.ferramenta = ferramenta;
  }
  return saida;
}

const ESTADO_DO_PR = { open: "aberto", merged: "mesclado", closed: "fechado" };

/**
 * Os PRs de uma thread, de `list_thread_pull_requests`. O id junta servidor, repositório e número (o mesmo PR
 * em duas threads é um PR só). Aberto e rascunho saem de `state` + `isDraft`; estado que este código não
 * conhece passa adiante com o nome que veio (o mundo o põe nos genéricos). O T3 não entrega checagens a uma
 * sessão de leitura: `checks` é sempre null. Ramos, endereço e pilha ficam aqui.
 */
export function prs(resposta, idDaThread) {
  return (resposta?.pullRequests ?? [])
    .filter((p) => p && Number.isInteger(p.number))
    .map((p) => ({
      id: `${p.host ?? "?"}/${p.repository ?? "?"}#${p.number}`,
      thread: idDaThread,
      numero: p.number,
      titulo: typeof p.title === "string" ? p.title : null,
      estado: p.state === "open" && p.isDraft ? "rascunho" : (ESTADO_DO_PR[p.state] ?? String(p.state)),
      vigia: p.watching === true,
      checks: null,
    }));
}

const RESULTADO_DA_TAREFA = { succeeded: "ok", failed: "falhou", running: "rodando", never: null };

/**
 * As tarefas agendadas de um projeto, de `list_scheduled_tasks`. O `prompt` nunca sai daqui (nem a agenda
 * exata, o webhook ou a sessão): só título, ligada, próxima execução, último resultado e a thread ligada.
 */
export function agenda(resposta, idDoProjeto) {
  return (resposta?.tasks ?? [])
    .filter((t) => t && typeof t.scheduledTaskId === "string")
    .map((t) => ({
      id: t.scheduledTaskId,
      projeto: t.projectId ?? idDoProjeto,
      titulo: typeof t.title === "string" ? t.title : null,
      ligada: t.enabled === true,
      proxima: t.nextRunAt ?? null,
      ultimo: t.lastRunStatus == null ? null : Object.hasOwn(RESULTADO_DA_TAREFA, t.lastRunStatus) ? RESULTADO_DA_TAREFA[t.lastRunStatus] : String(t.lastRunStatus),
      thread: t.boundThreadId ?? null,
    }));
}
