// Modo demonstração: um mundo inventado, sempre o mesmo para a mesma semente. Todo material público
// sai daqui. Nenhum nome é de máquina, projeto ou conversa de alguém.
//
// A forma "real" repete as proporções medidas numa instalação de uso diário: centenas de threads,
// quase todas subagentes já encerrados, e poucas dezenas de conversas de topo num projeto só.

import { normalizar } from "../cota/formato.js";

// Os nomes inventados ficam em inglês, como o resto do que o usuário lê. Nenhum é parte de outro: a
// conferência das placas acha cada nome por "contém".
const AMBIENTES = ["Lyra Station", "Vega Laptop", "Orion Server", "Hydra Workshop", "Cygnus Studio", "Draco Rack"];
/** Os nomes de prédio da demonstração (para as provas conferirem que nenhum veio de fora da lista inventada). */
export const AMBIENTES_DA_DEMO = Object.freeze([...AMBIENTES]);
const PROJETOS = ["Aurora", "Comet", "Beacon", "Quasar", "Tide", "Zenith", "Boreal", "Delta", "Prism", "Atlas", "Sextant", "Nimbus"];
const TAREFAS = [
  "Login route", "Database migration", "Load tests", "Pricing page", "Search", "Weekly report",
  "CSV export", "Image cache", "Sign-up screen", "Message queue", "Metrics dashboard", "Spreadsheet importer",
  "App translation", "Log cleanup", "List pagination", "File upload", "Dark mode", "Billing notice",
  "Permission review", "Date filter", "Keyboard shortcuts", "Install guide", "Checkout error", "Release notes",
  "Slow indexes", "Payment webhook", "Invite by link", "Nightly backup", "Heat map", "Time zone fix",
];
const PASSOS = ["Read the code", "Run the tests", "Check the result", "Find the bug", "Write the summary", "Compare versions", "Review the text", "Measure the time"];
const TELAS = [
  { tipo: "navegador", titulo: "Site preview" },
  { tipo: "aparelho", titulo: "Test phone" },
  { tipo: "navegador", titulo: "Metrics dashboard" },
];

export const PROVEDORES = [
  {
    id: "claude", nome: "Claude",
    modelos: [
      { id: "claude-fable-5-2", nome: "Fable 5.2", niveis: ["low", "medium", "high", "xhigh", "max"] },
      { id: "claude-opus-5-5", nome: "Opus 5.5", niveis: ["low", "medium", "high", "xhigh", "max"] },
      { id: "claude-sonnet-5-5", nome: "Sonnet 5.5", niveis: ["low", "medium", "high", "xhigh", "max"] },
    ],
  },
  { id: "antigravity", nome: "Antigravity", modelos: [{ id: "gemini-4-neon", nome: "Neon", niveis: ["low", "medium", "high", "xhigh"] }, { id: "gemini-4-hydrogen", nome: "Hydrogen", niveis: ["low", "medium", "high"] }] },
  { id: "codex", nome: "Codex", modelos: [{ id: "gpt-5.6-luna", nome: "Luna", niveis: ["low", "medium", "high"] }] },
];

// Provedores que nenhuma conversa usa: aparecem só na lista de provedores (um sem cota informada e um
// desligado). Ficam fora do sorteio de modelos, para as conversas da demonstração não mudarem.
export const PROVEDORES_SEM_SALA = [
  { id: "cursor", nome: "Cursor", modelos: [{ id: "cursor-composer-2", nome: "Composer 2", niveis: [] }] },
  { id: "opencode", nome: "OpenCode", modelos: [{ id: "opencode-sonic", nome: "Sonic", niveis: [] }] },
];

/**
 * A cota da demonstração, no formato que o T3 define para uma fonte externa (o mesmo que `--cota` lê):
 * Claude com duas janelas (sessão e semana), Antigravity com 1 crédito de reset, Codex sem cota com o
 * reset marcado (conta sem providerInstanceId, que casa pelo id). Cursor não informa; OpenCode está desligado.
 */
export function cotaDemo(agora) {
  const HORA = 3600 * 1000;
  const iso = (t) => new Date(t).toISOString();
  return {
    version: 1,
    accounts: [
      {
        id: "conta-claude", label: "Work account", providerInstanceId: "claude",
        windows: [
          { id: "five_hour", kind: "session", label: "Session", usedPercent: 41, resetsAt: iso(agora + 3 * HORA) },
          { id: "seven_day", kind: "weekly", label: "Weekly", usedPercent: 74, resetsAt: iso(agora + 4 * 24 * HORA) },
        ],
      },
      { id: "conta-antigravity", label: "Studio account", providerInstanceId: "antigravity", resetCredits: { availableCount: 1 }, windows: [{ id: "daily", kind: "other", label: "Daily", usedPercent: 65, resetsAt: iso(agora + 5 * HORA) }] },
      { id: "codex", label: "Team plan", windows: [{ id: "monthly", kind: "monthly", label: "Monthly", usedPercent: 100, resetsAt: iso(agora + 2 * HORA) }] },
    ],
  };
}

export const FORMAS = {
  // A cena pequena das imagens: um andar com poucas salas, todos os estados à mostra.
  pequena: { ambientes: 1, projetos: 1, topo: 8, subagentes: 3, vivas: 6, recentes: 2, prs: 3, tarefas: 2, visitantes: 0 },
  // As proporções medidas: 720 threads, 26 de topo (7 vivas), 694 subagentes (6 vivos), 5 projetos.
  // Da doca e da sala de máquinas, o que se mediu numa instalação de uso diário: poucos PRs por andar e poucas tarefas.
  real: { ambientes: 3, projetos: 12, topo: 26, subagentes: 694, vivas: 7, recentes: 7, prs: 5, tarefas: 4, visitantes: 0 },
  // O pior caso que a página tem de aguentar: um andar no teto de salas (24 de 30 conversas), a fila
  // mais comprida que as figuras da sua mesa, e um segundo andar com um pedido esperando. Mais PRs e
  // tarefas do que cabem (o mundo corta em 12 e 8) e um visitante esperando.
  cheia: { ambientes: 3, projetos: 12, topo: 30, subagentes: 240, vivas: 20, recentes: 10, outroAndar: 3, filaMinima: 10, prs: 14, tarefas: 10, visitantes: 1 },
  // O pior caso do campus (marco 4): 6 ambientes com 24 salas vivas cada, o andar mais cheio com 4 subagentes em
  // cada sala (96 de uma vez), alarmes de todos os tipos, um prédio fora de alcance e arquivo em todos os andares.
  campus: { campus: true, ambientes: 6, salasPorAndar: 24, subagentesNoCheio: 4, arquivadasPorAndar: 6, prs: 5, tarefas: 4, visitantes: 0 },
};
// real e cheia: além das conversas de hoje (todas no ambiente local), cada prédio vinculado ganha um andar com estas
// conversas, para todos os prédios terem andares na demonstração. Entram depois de tudo o que usa o sorteio: as
// conversas que já existiam não mudam.
FORMAS.real.salasFora = 3;
FORMAS.cheia.salasFora = 3;

/**
 * A ponte e o alarme de cada ambiente da demonstração (o índice é a posição na lista): o local sem ponte; o
 * segundo alcançável pedindo aprovação, com pressão de memória; o terceiro fora de alcance, com o motivo; no campus,
 * os outros com os outros alarmes. Nada aqui usa o sorteio.
 */
const DIA_MS = 24 * 3600 * 1000;
const PONTES = [
  { pressao: [{ tipo: "es", nivel: "high" }] },
  { vinculo: { acesso: "approval-required", dias: 12 }, pressao: [{ tipo: "memoria", nivel: "high" }] },
  { vinculo: { acesso: "full-access", dias: 9, erro: (nome) => `${nome} did not answer.` }, fora: true },
  { vinculo: { acesso: "approval-required", dias: 2 }, pressao: [{ tipo: "cpu", nivel: "high" }] },
  { vinculo: { acesso: "full-access", dias: 27 }, pressao: [{ tipo: "disco", nivel: "critical" }] },
  { vinculo: { acesso: "full-access", dias: 30 }, pressao: [{ tipo: "memoria", nivel: "high" }, { tipo: "es", nivel: "high" }] },
];
/** A ponte do ambiente `i` (null no local) e a pressão dele. No real e no cheio, o local fica sem pressão (como antes). */
function ponteDoAmbiente(i, nome, agora, { campus = false } = {}) {
  const p = PONTES[i] ?? { vinculo: { acesso: "full-access", dias: 30 } };
  const vinculo = p.vinculo ? { acesso: p.vinculo.acesso, expiraEm: agora + p.vinculo.dias * DIA_MS, erro: p.vinculo.erro ? p.vinculo.erro(nome) : null } : null;
  return { vinculo, pressao: i === 0 && !campus ? [] : (p.pressao ?? []), fora: Boolean(p.fora) };
}

// O sensor na demonstração (marco 3). Uma ferramenta de cada tipo neutro (FERRAMENTAS em nucleo/mundo.js),
// com rótulos inventados para MCP e genérico, e um tipo que nenhuma tabela conhece: o mundo o recebe como
// genérico com o rótulo (é a prova do marco). As salas que trabalham passam por elas em rodízio, de 10 em 10 s.
export const FERRAMENTAS_DA_DEMO = [
  { tipo: "terminal", rotulo: null },
  { tipo: "edicao", rotulo: null },
  { tipo: "leitura", rotulo: "Read" },
  { tipo: "busca", rotulo: null },
  { tipo: "navegador", rotulo: "preview_open" },
  { tipo: "aparelho", rotulo: "device_open" },
  { tipo: "visual", rotulo: "html_render" },
  { tipo: "pr", rotulo: "ci_logs" },
  { tipo: "agenda", rotulo: "schedule_task" },
  { tipo: "delegacao", rotulo: "delegate_task" },
  { tipo: "pergunta", rotulo: "AskUserQuestion" },
  { tipo: "mcp", rotulo: "weather-station" },
  { tipo: "generico", rotulo: "quantum_lint" },
  { tipo: "codigo", rotulo: "code_interpreter" },
  { tipo: "holografo", rotulo: "hologram_scan" },
];
/** O tipo inventado (fora da lista do mundo): tem de aparecer como `generico` com este rótulo. */
export const FERRAMENTA_INVENTADA = FERRAMENTAS_DA_DEMO.at(-1);
const PASSOS_DO_RODIZIO = 12;

/** A ferramenta da k-ésima conversa de topo viva no passo j do rodízio. Não usa o sorteio. */
const ferramentaDaVez = (k, j) => ({ ...FERRAMENTAS_DA_DEMO[(k + (j % PASSOS_DO_RODIZIO)) % FERRAMENTAS_DA_DEMO.length] });

const TITULOS_DE_PR = [
  "Retry the payment webhook", "Add the CSV export button", "Cache resized images", "Fix the time zone in reports",
  "Paginate the invoice list", "Split the search index", "Dark mode for settings", "Guard the upload size",
  "Move the queue to batches", "Translate the sign-up screen", "Speed up the heat map", "Clean old preview builds",
  "Rename the billing notice", "Document the install steps",
];
const TITULOS_DE_TAREFA = [
  "Nightly backup check", "Weekly report digest", "Dependency audit", "Clean preview builds", "Morning inbox triage",
  "Hourly uptime ping", "Rotate test fixtures", "Monthly usage summary", "Prune stale branches", "Refresh the demo data",
];
// Estados dos PRs depois do primeiro (o do vigia): aberto com checagem passando, rascunho, mesclado, fechado...
const ROTEIRO_DE_PR = [["aberto", "passou"], ["rascunho", null], ["mesclado", "passou"], ["fechado", null], ["aberto", "falhou"], ["aberto", "rodando"]];

/**
 * A doca, a sala de máquinas e os visitantes de uma forma. Tudo no primeiro andar, sem o sorteio (para as
 * conversas da demonstração não mudarem). O primeiro PR é o do vigia, na primeira conversa viva concluída:
 * é ele que a cena 4 conta. Um PR fica numa conversa encerrada há muito (sem sala: a lista o diz sem link).
 */
function sensorDaForma(f, threads, projetos, agora) {
  const MIN = 60 * 1000;
  const iso = (t) => new Date(t).toISOString();
  const topo = threads.filter((t) => !t.parentesco && t.projeto === projetos[0].id);
  const vivas = topo.filter((t) => !t.encerrada);
  const vigiada = vivas.find((t) => t.situacao === "concluido") ?? vivas[0];
  const antiga = topo.filter((t) => t.encerrada).at(-1) ?? null;
  const prs = [];
  for (let i = 0; i < (f.prs ?? 0); i++) {
    const [estado, checks] = i === 0 ? ["aberto", "rodando"] : ROTEIRO_DE_PR[(i - 1) % ROTEIRO_DE_PR.length];
    const dono = i === 0 ? vigiada : i === 3 && antiga ? antiga : vivas[i % vivas.length];
    prs.push({ id: `demo-pr-${101 + i}`, thread: dono.id, numero: 101 + i, titulo: TITULOS_DE_PR[i % TITULOS_DE_PR.length], estado, vigia: i === 0, checks });
  }
  const agenda = [];
  for (let i = 0; i < (f.tarefas ?? 0); i++) {
    const ligada = i % 3 !== 2;
    agenda.push({ id: `demo-tarefa-${i + 1}`, projeto: projetos[0].id, titulo: TITULOS_DE_TAREFA[i % TITULOS_DE_TAREFA.length], ligada, proxima: ligada ? iso(agora + (i + 1) * 15 * MIN) : null, ultimo: [ "ok", "falhou", null, "ok"][i % 4], thread: i % 2 === 0 ? (vivas[i % vivas.length]?.id ?? null) : null });
  }
  const visitantes = Array.from({ length: f.visitantes ?? 0 }, (_, i) => ({ id: `demo-visitante-${i + 1}`, thread: vivas[(i + 1) % vivas.length].id, desde: iso(agora - (i + 2) * 7 * MIN), ate: iso(agora - (i + 2) * 7 * MIN + 24 * 60 * MIN) }));
  return { prs, agenda, visitantes };
}

function sorteio(semente) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Gera os pedaços de um mundo de demonstração.
 * @param {object} opcoes { forma: "pequena" | "real" | objeto, semente, agora }
 */
export function gerar({ forma = "real", semente = 7, agora = Date.UTC(2026, 0, 15, 15, 0, 0) } = {}) {
  const f = typeof forma === "string" ? FORMAS[forma] : forma;
  if (!f) throw new Error(`unknown demo shape: ${forma}`);
  if (f.campus) return gerarCampus(f, { semente, agora });
  const r = sorteio(semente);
  const escolher = (itens) => itens[Math.floor(r() * itens.length)];
  const HORA = 3600 * 1000;
  const iso = (t) => new Date(t).toISOString();
  const numero = (n) => String(n).padStart(3, "0");

  const ambientes = Array.from({ length: f.ambientes }, (_, i) => {
    const nome = AMBIENTES[i % AMBIENTES.length] + (i >= AMBIENTES.length ? ` ${Math.floor(i / AMBIENTES.length) + 1}` : "");
    const ponte = ponteDoAmbiente(i, nome, agora);
    return {
      id: `amb-${numero(i + 1)}`,
      nome,
      local: i === 0,
      alcancavel: i !== 2,
      // Na demonstração todos os prédios têm andares (as conversas de todos são "lidas").
      conversasLidas: true,
      vinculo: ponte.vinculo,
      carga: i === 2 ? null : { cpu: Math.round(r() * 60) / 100, memoria: Math.round((0.3 + r() * 0.5) * 100) / 100, disco: Math.round((0.2 + r() * 0.6) * 100) / 100, pressao: ponte.pressao },
    };
  });
  // Os projetos ficam quase todos no ambiente local; as conversas de topo, no primeiro projeto.
  const projetos = Array.from({ length: f.projetos }, (_, i) => ({
    id: `proj-${numero(i + 1)}`,
    ambiente: ambientes[i < Math.ceil(f.projetos * 0.75) ? 0 : 1 + (i % Math.max(1, f.ambientes - 1))]?.id ?? ambientes[0].id,
    nome: PROJETOS[i % PROJETOS.length] + (i >= PROJETOS.length ? ` ${Math.floor(i / PROJETOS.length) + 1}` : ""),
    fixado: i === 0,
    arquivado: false,
  }));

  const modelos = PROVEDORES.flatMap((p) => p.modelos.map((m) => ({ provedor: p.id, ...m })));
  const threads = [];
  const pedidos = [];
  const sinais = [];
  // Estados das salas vivas, na ordem em que aparecem: o primeiro é sempre quem precisa de você.
  const ROTEIRO = ["pedido-aprovacao", "trabalhando", "erro", "concluido", "trabalhando-tela", "dormindo", "pedido-pergunta", "parado", "trabalhando", "concluido"];

  // As conversas de `outroAndar` vêm depois das do primeiro projeto e moram no segundo, todas vivas.
  const ROTEIRO_DO_OUTRO = ["pedido-pergunta", "trabalhando", "concluido"];
  for (let i = 0; i < f.topo + (f.outroAndar ?? 0); i++) {
    const m = modelos[i % modelos.length];
    const id = `chat-${numero(i + 1)}`;
    const noOutro = i >= f.topo;
    const projeto = projetos[noOutro ? Math.min(1, projetos.length - 1) : 0];
    const viva = noOutro || i < f.vivas;
    const recente = !viva && i < f.vivas + f.recentes;
    const papel = noOutro ? ROTEIRO_DO_OUTRO[(i - f.topo) % ROTEIRO_DO_OUTRO.length] : viva ? ROTEIRO[i % ROTEIRO.length] : "encerrada";
    const idade = viva ? r() * 2 * HORA : recente ? (2 + r() * 18) * HORA : (30 + r() * 400) * HORA;
    const t = {
      id,
      projeto: projeto.id,
      ambiente: projeto.ambiente,
      nome: TAREFAS[i % TAREFAS.length] + (i >= TAREFAS.length ? ` ${Math.floor(i / TAREFAS.length) + 1}` : ""),
      situacao: { erro: "erro", concluido: "concluido", parado: "parado", dormindo: "parado", encerrada: i % 9 === 8 ? "erro" : "concluido" }[papel] ?? "trabalhando",
      encerrada: !viva,
      encerradaEm: viva ? null : iso(agora - idade),
      adiadaAte: papel === "dormindo" ? iso(agora + 3 * HORA) : null,
      fixada: i === 1,
      provedor: m.provedor,
      modelo: m.id,
      pai: null,
      parentesco: null,
      link: `https://example.invalid/chat/${id}`,
      criadaEm: iso(agora - idade - 5 * HORA),
      atualizadaEm: iso(agora - idade),
    };
    threads.push(t);
    if (papel.startsWith("pedido-")) pedidos.push({ thread: id, tipo: papel.slice(7), desde: iso(agora - (i + 1) * 7 * 60 * 1000) });
    const sinal = { thread: id, esforco: i % 6 === 5 ? null : m.niveis[(i * 2 + 1) % m.niveis.length] };
    if (papel === "trabalhando-tela") sinal.tela = TELAS[i % TELAS.length];
    // A ferramenta em uso: toda conversa viva tem uma (o mundo só a mostra em quem trabalha ou espera você).
    if (viva) sinal.ferramenta = ferramentaDaVez(i, 0);
    sinais.push(sinal);
  }

  // `filaMinima` completa a fila com pedidos de aprovação nas conversas vivas que ainda não pedem nada.
  for (const t of threads) {
    if (pedidos.length >= (f.filaMinima ?? 0)) break;
    if (t.encerrada || t.situacao !== "trabalhando" || pedidos.some((p) => p.thread === t.id)) continue;
    pedidos.push({ thread: t.id, tipo: "aprovacao", desde: iso(agora - (pedidos.length + 1) * 11 * 60 * 1000) });
  }

  // Subagentes: muitos por conversa nas mais movimentadas, espalhados por alguns projetos, quase
  // todos encerrados. Os poucos vivos ficam nas salas que estão trabalhando.
  const trabalhando = threads.filter((t) => !t.encerrada && t.situacao === "trabalhando");
  const vivosAlvo = Math.min(f.subagentes, trabalhando.length ? Math.max(1, Math.round(f.subagentes / 115)) : 0);
  for (let i = 0; i < f.subagentes; i++) {
    const vivo = i < vivosAlvo;
    const pai = vivo ? trabalhando[i % trabalhando.length] : threads[Math.floor(r() * r() * f.topo)];
    const m = escolher(modelos);
    const idade = vivo ? r() * HORA : (1 + r() * 400) * HORA;
    threads.push({
      id: `sub-${numero(i + 1)}`,
      projeto: i % 3 === 0 ? pai.projeto : projetos[Math.min(projetos.length - 1, 1 + (i % 4))].id,
      ambiente: pai.ambiente,
      nome: `${escolher(PASSOS)} ${i + 1}`,
      situacao: vivo ? "trabalhando" : i % 40 === 39 ? "erro" : i % 5 < 3 ? "parado" : "concluido",
      encerrada: !vivo,
      encerradaEm: vivo ? null : iso(agora - idade),
      adiadaAte: null,
      fixada: false,
      provedor: m.provedor,
      modelo: m.id,
      pai: pai.id,
      parentesco: "subagente",
      link: null,
      criadaEm: iso(agora - idade - HORA),
      atualizadaEm: iso(agora - idade),
    });
  }

  // Os andares dos prédios vinculados (sem o sorteio, depois de tudo): no primeiro projeto de cada um.
  if (f.salasFora) {
    const PAPEIS_FORA = ["trabalhando", "concluido", "parado"];
    let k = 0;
    for (const a of ambientes.slice(1)) {
      const projeto = projetos.find((p) => p.ambiente === a.id);
      if (!projeto) continue;
      for (let j = 0; j < f.salasFora; j++, k++) {
        const m = modelos[(k + 1) % modelos.length];
        const papel = PAPEIS_FORA[j % PAPEIS_FORA.length];
        const id = `chat-${a.id.slice(4)}-${numero(j + 1)}`;
        threads.push({
          id, projeto: projeto.id, ambiente: a.id, nome: TAREFAS[(TAREFAS.length - 1 - k) % TAREFAS.length],
          situacao: papel, encerrada: false, encerradaEm: null, adiadaAte: null, fixada: false, provedor: m.provedor, modelo: m.id,
          pai: null, parentesco: null, link: `https://example.invalid/chat/${id}`, criadaEm: iso(agora - (3 + k) * HORA), atualizadaEm: iso(agora - (k + 1) * 9 * 60 * 1000),
        });
        sinais.push({ thread: id, esforco: m.niveis[k % Math.max(1, m.niveis.length)] ?? null, ...(papel === "trabalhando" ? { ferramenta: ferramentaDaVez(k + 3, 0) } : {}) });
      }
    }
  }

  const provedores = [...PROVEDORES, ...PROVEDORES_SEM_SALA].map((p) => ({ ...p, estado: p.id === "opencode" ? "desligado" : "pronto" }));
  const { cotas } = normalizar(cotaDemo(agora));
  const { prs, agenda, visitantes } = sensorDaForma(f, threads, projetos, agora);
  return { agora, pedacos: { ambientes, projetos, threads, pedidos, provedores, cotas, sinais, prs, agenda, visitantes, irmas: [], passagens: [] } };
}

/**
 * A forma `campus`: o pior caso de vários prédios. Cada ambiente tem um andar (um projeto) com `salasPorAndar` conversas
 * vivas em todos os estados e `arquivadasPorAndar` encerradas há dias (o arquivo); o primeiro andar tem
 * `subagentesNoCheio` subagentes trabalhando em cada sala. Determinista pela semente.
 */
function gerarCampus(f, { semente, agora }) {
  const r = sorteio(semente);
  const HORA = 3600 * 1000;
  const MIN = 60 * 1000;
  const iso = (t) => new Date(t).toISOString();
  const numero = (n) => String(n).padStart(3, "0");
  const modelos = PROVEDORES.flatMap((p) => p.modelos.map((m) => ({ provedor: p.id, ...m })));
  const ambientes = [];
  const projetos = [];
  const threads = [];
  const pedidos = [];
  const sinais = [];
  const ESTADOS = ["trabalhando", "trabalhando", "concluido", "erro", "parado", "trabalhando", "dormindo", "concluido"];
  for (let i = 0; i < f.ambientes; i++) {
    const nome = AMBIENTES[i % AMBIENTES.length];
    const id = `amb-${numero(i + 1)}`;
    const ponte = ponteDoAmbiente(i, nome, agora, { campus: true });
    ambientes.push({
      id, nome, local: i === 0, alcancavel: !ponte.fora, conversasLidas: true, vinculo: ponte.vinculo,
      carga: ponte.fora ? null : { cpu: Math.round((0.2 + r() * 0.7) * 100) / 100, memoria: Math.round((0.3 + r() * 0.6) * 100) / 100, pressao: ponte.pressao },
    });
    const projeto = { id: `proj-${numero(i + 1)}`, ambiente: id, nome: PROJETOS[i % PROJETOS.length], fixado: i === 0, arquivado: false };
    projetos.push(projeto);
    for (let j = 0; j < f.salasPorAndar + f.arquivadasPorAndar; j++) {
      const m = modelos[(i * 7 + j) % modelos.length];
      const tid = `chat-${numero(i + 1)}-${numero(j + 1)}`;
      const viva = j < f.salasPorAndar;
      const papel = viva ? ESTADOS[(i + j) % ESTADOS.length] : "encerrada";
      const idade = viva ? r() * 2 * HORA : (40 + r() * 200) * HORA;
      threads.push({
        id: tid, projeto: projeto.id, ambiente: id, nome: TAREFAS[(i * 5 + j) % TAREFAS.length] + (j >= TAREFAS.length ? ` ${i + 1}` : ""),
        situacao: { erro: "erro", concluido: "concluido", parado: "parado", dormindo: "parado", encerrada: "concluido" }[papel] ?? "trabalhando",
        encerrada: !viva, encerradaEm: viva ? null : iso(agora - idade), adiadaAte: papel === "dormindo" ? iso(agora + 2 * HORA) : null, fixada: j === 1,
        provedor: m.provedor, modelo: m.id, pai: null, parentesco: null, link: `https://example.invalid/chat/${tid}`,
        criadaEm: iso(agora - idade - 4 * HORA), atualizadaEm: iso(agora - idade),
      });
      // Um pedido em cada andar (dois no primeiro), em salas que trabalham.
      if (viva && papel === "trabalhando" && (j === 5 || (i === 0 && j === 13))) pedidos.push({ thread: tid, tipo: j === 5 ? "aprovacao" : "pergunta", desde: iso(agora - (i + 2) * 6 * MIN) });
      if (viva) sinais.push({ thread: tid, esforco: m.niveis[(i + j) % Math.max(1, m.niveis.length)] ?? null, ferramenta: ferramentaDaVez(i * f.salasPorAndar + j, 0) });
      // O andar mais cheio: `subagentesNoCheio` subagentes trabalhando em cada sala viva do primeiro andar.
      const quantos = viva ? (i === 0 ? f.subagentesNoCheio : j % 6 === 0 ? 1 : 0) : 2;
      for (let k = 0; k < quantos; k++) {
        const ms = modelos[(i + j + k) % modelos.length];
        threads.push({
          id: `sub-${numero(i + 1)}-${numero(j + 1)}-${k + 1}`, projeto: projeto.id, ambiente: id, nome: `${PASSOS[(j + k) % PASSOS.length]} ${k + 1}`,
          situacao: viva ? "trabalhando" : "concluido", encerrada: !viva, encerradaEm: viva ? null : iso(agora - idade), adiadaAte: null, fixada: false,
          provedor: ms.provedor, modelo: ms.id, pai: tid, parentesco: "subagente", link: null, criadaEm: iso(agora - idade - HORA), atualizadaEm: iso(agora - idade),
        });
      }
    }
  }
  const provedores = [...PROVEDORES, ...PROVEDORES_SEM_SALA].map((p) => ({ ...p, estado: p.id === "opencode" ? "desligado" : "pronto" }));
  const { cotas } = normalizar(cotaDemo(agora));
  const { prs, agenda, visitantes } = sensorDaForma(f, threads, projetos, agora);
  return { agora, pedacos: { ambientes, projetos, threads, pedidos, provedores, cotas, sinais, prs, agenda, visitantes, irmas: [], passagens: [] } };
}

// O roteiro da demonstração com o tempo: uma volta de VOLTA_MS que se repete. Cada linha diz o que
// acontece entre dois instantes da volta (em segundos), sempre nas mesmas salas, escolhidas pela ordem
// das conversas: a primeira que trabalha recebe e despede subagentes; a segunda conclui, volta ao
// trabalho e depois para e pede você.
export const VOLTA_MS = 120_000;
export const ROTEIRO_COM_O_TEMPO = [
  { sala: 0, sub: "demo-sub-1", nome: "Draft tests", de: 10, ate: 70 },
  { sala: 0, sub: "demo-sub-2", nome: "Read the logs", de: 30, ate: 90 },
  { sala: 0, sub: "demo-sub-3", nome: "Check types", de: 50, ate: 110 },
  { sala: 1, situacao: "concluido", de: 45, ate: 75 },
  { sala: 1, pedido: "pergunta", de: 85, ate: 110 },
];

// A janela de sessão do Claude gasta e reinicia a cada volta: [de, uso]. Do segundo 95 em diante ela
// reinicia (o reset passa para 5 h depois). Entre 60 e 95 s ela passa da semanal e vira a da bateria;
// entre 80 e 95 s ela acabou (100%): a bateria apaga e mostra em quanto tempo volta.
export const SESSAO_COM_O_TEMPO = [[0, 41], [30, 67], [60, 92], [80, 100], [95, 4]];
export const RESET_DA_SESSAO_S = 95;

/**
 * As cenas do vídeo de lançamento que entram no marco 3, na mesma volta de 120 s (segundos da volta):
 *  - 2, irmãs: três salas com o mesmo pedido nascem em três modelos, de três provedores; trabalham, concluem e saem;
 *  - 3, cota: a sessão do Claude chega a 100% (SESSAO_COM_O_TEMPO) e as salas do Claude que trabalhavam param
 *    até o reset;
 *  - 4, vigia de PR: o check do PR vigiado roda, falha, a sala dele acorda, o check roda de novo, passa e o PR
 *    é mesclado (o contêiner sai); na volta seguinte ele recomeça aberto;
 *  - 6, visitante: um pedido de visitante (link de 24 h) chega e é resolvido;
 *  - e a sala de máquinas: a primeira tarefa roda e volta com "ok".
 */
export const CENAS_DO_SENSOR = {
  irmas: { nascem: 5, concluem: 40, saem: 55, titulo: "Parser benchmark", modelos: ["claude-opus-5-5", "gemini-4-neon", "gemini-4-hydrogen"] },
  cota: { de: 80, ate: RESET_DA_SESSAO_S, provedor: "claude" },
  pr: { rodando: [0, 15], falhou: [15, 30], acordada: [25, 55], rodaDeNovo: [30, 45], passou: [45, 60], mesclado: [60, 120] },
  visitante: { de: 60, ate: 105 },
  tarefa: { rodando: [20, 35] },
};

/**
 * Os pedaços da demonstração num instante: `decorridoMs` depois do começo. O mesmo instante dá sempre
 * os mesmos pedaços (relógio parado, nada muda). Não mexe nos pedaços recebidos.
 */
export function pedacosNoTempo(pedacos, decorridoMs, inicio, { cenasDoCampus = false } = {}) {
  const s = (((decorridoMs % VOLTA_MS) + VOLTA_MS) % VOLTA_MS) / 1000;
  const dentro = (l) => s >= l.de && s < l.ate;
  const iso = (t) => new Date(t).toISOString();
  const salas = pedacos.threads.filter((t) => !t.encerrada && !t.parentesco && t.situacao === "trabalhando" && !pedacos.pedidos.some((p) => p.thread === t.id));
  const threads = pedacos.threads.map((t) => ({ ...t }));
  const pedidos = [...pedacos.pedidos];
  const porId = new Map(threads.map((t) => [t.id, t]));
  for (const l of ROTEIRO_COM_O_TEMPO) {
    const sala = salas[l.sala];
    if (!sala) continue;
    if (l.sub) {
      const m = threads.find((t) => t.parentesco === "subagente" && t.pai === sala.id) ?? sala;
      threads.push({
        ...m,
        id: `${l.sub}-${sala.id}`,
        nome: l.nome,
        situacao: dentro(l) ? "trabalhando" : "concluido",
        encerrada: false,
        encerradaEm: null,
        pai: sala.id,
        parentesco: "subagente",
        link: null,
        criadaEm: iso(inicio - 3600 * 1000),
        atualizadaEm: iso(inicio),
      });
    } else if (l.situacao && dentro(l)) {
      porId.get(sala.id).situacao = l.situacao;
    } else if (l.pedido && dentro(l)) {
      pedidos.push({ thread: sala.id, tipo: l.pedido, desde: iso(inicio - 60 * 1000) });
    }
  }
  const entre = ([de, ate]) => s >= de && s < ate;
  const C = CENAS_DO_SENSOR;
  // Cena 2: as irmãs entram depois das conversas que já existem (o rodízio das outras não muda).
  const irmas = [];
  if (s >= C.irmas.nascem && s < C.irmas.saem && pedacos.projetos[0]) {
    const modelos = PROVEDORES.flatMap((p) => p.modelos.map((m) => ({ provedor: p.id, ...m })));
    C.irmas.modelos.forEach((idDoModelo, ordem) => {
      const m = modelos.find((x) => x.id === idDoModelo);
      const id = `demo-irma-${ordem + 1}`;
      threads.push({
        id, projeto: pedacos.projetos[0].id, ambiente: pedacos.projetos[0].ambiente, nome: `${C.irmas.titulo} ${ordem + 1}`,
        situacao: s < C.irmas.concluem ? "trabalhando" : "concluido", encerrada: false, encerradaEm: null, adiadaAte: null, fixada: false,
        provedor: m.provedor, modelo: m.id, pai: null, parentesco: null, link: `https://example.invalid/chat/${id}`,
        criadaEm: iso(inicio + C.irmas.nascem * 1000), atualizadaEm: iso(inicio + C.irmas.nascem * 1000),
      });
      irmas.push({ thread: id, grupo: "demo-irmas-1", ordem });
    });
  }
  // Cena 3: com a sessão do Claude acabada, as salas dele que trabalhavam param até o reset.
  if (s >= C.cota.de && s < C.cota.ate) for (const t of threads) if (!t.parentesco && !t.encerrada && t.provedor === C.cota.provedor && t.situacao === "trabalhando") t.situacao = "parado";
  // Cena 4: o PR vigiado (o primeiro da doca) e a sala dele.
  const [vigiado, ...outrosPrs] = pedacos.prs ?? [];
  const prs = vigiado
    ? [
        { ...vigiado, estado: s >= C.pr.mesclado[0] ? "mesclado" : "aberto", checks: entre(C.pr.falhou) ? "falhou" : entre(C.pr.passou) || s >= C.pr.mesclado[0] ? "passou" : "rodando", vigia: s < C.pr.mesclado[0] },
        ...outrosPrs,
      ]
    : [];
  const acordada = vigiado && entre(C.pr.acordada) ? porId.get(vigiado.thread) : null;
  if (acordada) acordada.situacao = "trabalhando";
  // A ferramenta de cada conversa de topo viva, em rodízio de 10 em 10 s (a sala acordada pelo PR usa a de PR).
  const passo = Math.floor(s / 10);
  // As do prédio local primeiro (as conversas de antes do marco 4 e as irmãs), depois as dos andares vinculados:
  // os andares novos não mudam o rodízio do andar local.
  const local = pedacos.ambientes?.find((a) => a.local)?.id;
  const todasVivas = threads.filter((t) => !t.parentesco && !t.encerrada);
  const vivas = [...todasVivas.filter((t) => !local || t.ambiente === local), ...todasVivas.filter((t) => local && t.ambiente !== local)];
  const sinais = (pedacos.sinais ?? []).map((x) => ({ ...x }));
  const sinalDe = new Map(sinais.map((x) => [x.thread, x]));
  vivas.forEach((t, k) => {
    let sinal = sinalDe.get(t.id);
    if (!sinal) sinais.push((sinal = { thread: t.id }));
    sinal.ferramenta = t === acordada ? { tipo: "pr", rotulo: "ci_logs" } : ferramentaDaVez(k, passo);
  });
  // Cena 6: o visitante chega e vai embora.
  const visitantes = [...(pedacos.visitantes ?? [])];
  if (entre([C.visitante.de, C.visitante.ate]) && salas[0]) visitantes.push({ id: "demo-visitante-cena", thread: salas[0].id, desde: iso(inicio - 2 * 60 * 1000), ate: iso(inicio - 2 * 60 * 1000 + 24 * 3600 * 1000) });
  // Sala de máquinas: a primeira tarefa roda e volta com "ok".
  const agenda = (pedacos.agenda ?? []).map((t, i) => (i === 0 && entre(C.tarefa.rodando) ? { ...t, ultimo: "rodando" } : t));

  // A sessão do Claude, com o reset no segundo RESET_DA_SESSAO_S. A hora conta do começo (`inicio`), como
  // o `agora` do mundo da demonstração, para toda volta ser igual à primeira.
  const reset = inicio + RESET_DA_SESSAO_S * 1000;
  const uso = SESSAO_COM_O_TEMPO.filter(([de]) => s >= de).at(-1)[1];
  const cotas = (pedacos.cotas ?? []).map((c) =>
    c.conta !== "conta-claude" ? c : { ...c, janelas: c.janelas.map((j) => (j.tipo !== "sessao" ? j : { ...j, usado: uso / 100, voltaEm: s >= RESET_DA_SESSAO_S ? reset + 5 * 3600 * 1000 : reset })) },
  );
  // Use the same loop clock as the staged events. These illustrative
  // output rates exist only in the animated, fictional demo.
  const rates = [6, 23, 74, 145, 35];
  for (const [i, t] of threads.entries()) {
    if (!t.encerrada && t.situacao === "trabalhando") t.outputRate = rates[(i + Math.floor(s / 10)) % rates.length];
  }
  const saida = { ...pedacos, threads, pedidos, cotas, sinais, prs, agenda, visitantes, irmas };
  // A sala que viaja sai dos pedaços sem o tempo: as outras cenas mudam estados no meio da volta.
  return cenasDoCampus ? cenasDoCampusNoTempo(saida, s, inicio, viagemDaCena1(pedacos)) : saida;
}

/**
 * As cenas do vídeo que entram no marco 4, na mesma volta de 120 s (segundos da volta):
 *  - 1, a conversa muda de máquina: a sala que viaja (a primeira conversa viva parada, sem pedido, do primeiro prédio
 *    vinculado alcançável com andar) atravessa a ponte desse prédio para o prédio local (`ida`): durante a travessia
 *    ela está em `passagens` e ainda no andar de onde sai; depois mora no andar principal do local (o primeiro
 *    projeto dele com conversa); na `volta` atravessa de novo e volta para o andar e a vaga dela;
 *  - 5, atualizar tudo: o prédio vinculado de onde ela saiu fica `atualizando` (com a hora em que acaba) e as
 *    conversas e subagentes dele que trabalhavam param durante a contagem, e voltam.
 * As horas contam do `agora` do mundo da demonstração (o relógio dele fica parado no começo): `atualizando.ate` é
 * `agora` + o que falta, e `passagens[].desde` é `agora` − o tempo já andado, para quem lê fazer a conta com o agora.
 */
export const CENAS_DO_CAMPUS = {
  passagem: { ida: [10, 22], volta: [70, 82] },
  atualizacao: { de: 30, ate: 50 },
};

/** A sala que viaja na cena 1, o prédio de origem, o de destino e o andar de destino; null se a forma não tem. */
export function viagemDaCena1(pedacos) {
  const vivaDeTopo = (t) => !t.parentesco && !t.encerrada;
  const destino = pedacos.ambientes.find((a) => a.local);
  const origem = pedacos.ambientes.find((a) => !a.local && a.alcancavel !== false && pedacos.threads.some((t) => t.ambiente === a.id && vivaDeTopo(t)));
  if (!origem || !destino) return null;
  const andar = pedacos.threads.find((t) => t.ambiente === destino.id && vivaDeTopo(t))?.projeto;
  const comPedido = new Set(pedacos.pedidos.map((p) => p.thread));
  const sala = pedacos.threads.find((t) => t.ambiente === origem.id && vivaDeTopo(t) && t.situacao === "parado" && !t.adiadaAte && !t.fixada && !comPedido.has(t.id));
  return sala && andar ? { sala: sala.id, de: origem.id, para: destino.id, andar } : null;
}

function cenasDoCampusNoTempo(pedacos, s, inicio, viagem) {
  const { passagem, atualizacao } = CENAS_DO_CAMPUS;
  const entre = ([de, ate]) => s >= de && s < ate;
  if (!viagem) return pedacos;
  let threads = pedacos.threads;
  const passagens = [];
  // Cena 1: na ida e na volta, a passagem; entre as duas, a sala mora no andar do outro prédio.
  if (entre(passagem.ida)) passagens.push({ sala: viagem.sala, de: viagem.de, para: viagem.para, desde: inicio - (s - passagem.ida[0]) * 1000 });
  if (entre(passagem.volta)) passagens.push({ sala: viagem.sala, de: viagem.para, para: viagem.de, desde: inicio - (s - passagem.volta[0]) * 1000 });
  if (s >= passagem.ida[1] && s < passagem.volta[1]) threads = threads.map((t) => (t.id === viagem.sala ? { ...t, projeto: viagem.andar, ambiente: viagem.para } : t));
  // Cena 5: o prédio vinculado de onde a sala saiu atualiza; quem trabalhava nele para durante a contagem.
  let ambientes = pedacos.ambientes;
  if (entre([atualizacao.de, atualizacao.ate])) {
    ambientes = ambientes.map((a) => (a.id === viagem.de ? { ...a, atualizando: { ate: inicio + (atualizacao.ate - s) * 1000 } } : a));
    const doPredio = new Set(threads.filter((t) => t.ambiente === viagem.de && !t.parentesco).map((t) => t.id));
    threads = threads.map((t) => ((doPredio.has(t.id) || doPredio.has(t.pai)) && !t.encerrada && t.situacao === "trabalhando" ? { ...t, situacao: "parado" } : t));
  }
  return { ...pedacos, ambientes, threads, passagens };
}

/**
 * Os adaptadores da demonstração: um por distrito, como os de verdade, para o resto não notar a diferença.
 * Com `comOTempo`, a demonstração segue o roteiro acima pelo relógio de quem lê (`contexto.agora`, ou
 * `relogio()`), contado a partir de `agora`; sem ele, é sempre o mesmo mundo. `cenasDoCampus` liga as cenas 1 e 5
 * (`CENAS_DO_CAMPUS`); fica desligado nas provas do marco 3, para os filmes delas não mudarem.
 */
export function adaptadoresDemo({ comOTempo = false, cenasDoCampus = false, relogio = () => Date.now(), ...opcoes } = {}) {
  const pedacosDe = (fonte, contexto) => (comOTempo ? pedacosNoTempo(fonte.pedacos, (contexto?.agora ?? relogio()) - fonte.agora, fonte.agora, { cenasDoCampus }) : fonte.pedacos);
  const um = (id, chaves) => ({
    id,
    sondar: async () => ({ ok: true }),
    ler: async (fonte, contexto) => {
      const pedacos = pedacosDe(fonte, contexto);
      return Object.fromEntries(chaves.map((c) => [c, pedacos[c]]));
    },
  });
  return {
    fonte: gerar(opcoes),
    adaptadores: [
      um("ambientes", ["ambientes"]), um("projetos", ["projetos"]), um("threads", ["threads", "irmas", "passagens"]), um("pedidos", ["pedidos"]), um("provedores", ["provedores"]), um("cota", ["cotas"]), um("sinais", ["sinais"]),
      // O sensor, com os mesmos ids das fontes do T3 (`adaptadores/t3/sensor.js`).
      um("prs", ["prs"]), um("agenda", ["agenda"]), um("visitantes", ["visitantes"]),
    ],
  };
}
