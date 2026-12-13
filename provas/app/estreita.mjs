#!/usr/bin/env node
// Prova da página estreita (telefone em pé): com uma sala de título comprido escolhida, a página não
// passa da largura da janela, e os controles do topo e tudo o que está na lista ficam inteiros dentro dela.
// Dois casos: título comprido com espaços (no topo ele fica numa linha só, e empurrava a coluna) e título
// e nome de subagente sem espaço nenhum (um identificador comprido, que não tinha onde quebrar).
// E o painel "Screen" aberto por cima, com palavra sem espaço em todo texto que ele mostra (nos dois
// níveis e no aviso de falha): nada passa da borda da tela do painel nem da seção em que está.
// E a lista de provedores com rótulo de conta sem espaço, duas contas, provedor desligado e a nota da
// cota em obras: nada passa da largura e só os controles do catálogo recebem foco.
// Sem janela, em GL de software.
//   node provas/app/estreita.mjs [forma]        forma: real (padrão), pequena ou cheia
// Grava provas/app/saidas/estreita-<forma>.json; sai com 1 se alguma largura reprovar.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { abrirNavegador } from "./navegador.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const forma = process.argv[2] ?? "real";
const LARGURAS = [412, 360];
const ALTURA = 915;
const TITULO = "Quarterly planning notes for the whole workshop, read the handbook first and then the long checklist at the end of the shared folder";

// Sem espaço nem barra: nada em que quebrar a linha, a não ser em qualquer letra.
const SEM_ESPACO = "Fix_super_long_identifier_without_spaces_or_slashes_1234567890_abcdefghijklmnopqrstuvwxyz";
const AJUDANTE = "worker_identifier_without_spaces_1234567890_abcdefghijklmnopqrstuvwxyz";

/** Troca o nome de uma sala do andar (e, se pedido, põe nela um subagente novo), escolhe a sala e mede. */
const medir = (titulo, ajudante = null) => `JSON.stringify((() => {
  const c = window.campus;
  const sala = c.estado.mundo.salas.find((s) => s.projeto === c.estado.andar) ?? c.estado.mundo.salas[0];
  const ajudante = ${JSON.stringify(ajudante)};
  const nova = (s) => ({ ...s, nome: ${JSON.stringify(titulo)}, ...(ajudante ? { estado: "trabalhando", subagentes: { total: (s.subagentes?.total ?? 0) + 1, ativos: (s.subagentes?.ativos ?? 0) + 1 }, estagiarios: [...(s.estagiarios ?? []), { id: s.id + ":estreita", nome: ajudante, estado: "trabalhando", provedor: s.provedor, modelo: s.modelo, baia: (s.estagiarios ?? []).length }] } : {}) });
  c.receber({ mundo: { ...c.estado.mundo, salas: c.estado.mundo.salas.map((s) => (s.id === sala.id ? nova(s) : s)) }, mudancas: [{ tipo: "tudo" }] });
  c.focar(sala.id);
  const largura = window.innerWidth;
  const fora = [...document.querySelectorAll("header *, .lateral *, canvas")]
    .map((e) => ({ quem: (e.id ? "#" + e.id : e.tagName.toLowerCase() + (e.className ? "." + String(e.className).split(" ")[0] : "")) + " " + (e.textContent ?? "").trim().slice(0, 24), caixa: e.getBoundingClientRect() }))
    .filter((e) => e.caixa.width > 0 && e.quem.indexOf("#onde") !== 0 && (e.caixa.right > largura + 0.5 || e.caixa.left < -0.5))
    .map((e) => e.quem + " (" + Math.round(e.caixa.left) + " a " + Math.round(e.caixa.right) + ")");
  // O texto de uma linha da lista não entra por baixo do botão "Screen" da mesma linha.
  const porBaixo = [...document.querySelectorAll("#lista li")].filter((li) => {
    const a = li.querySelector(".sala")?.getBoundingClientRect();
    const b = li.querySelector("button")?.getBoundingClientRect();
    return a && b && a.right > b.left + 0.5 && a.bottom > b.top && b.bottom > a.top;
  }).length;
  const texto = document.querySelector(".lateral").textContent;
  return { largura, pagina: document.documentElement.scrollWidth, corpo: document.body.scrollWidth, onde: document.getElementById("onde").textContent, naLista: texto.includes(${JSON.stringify(titulo)}), ajudanteNaLista: ajudante ? document.getElementById("lista").textContent.includes(ajudante) : null, ajudanteNoRegistro: ajudante ? [...document.querySelectorAll(".registro li")].some((li) => li.textContent.includes(ajudante)) : null, fora, porBaixo };
})())`;

/**
 * A seção Providers com o que a demonstração não tem: conta com rótulo de 40 letras sem espaço, duas
 * contas no mesmo provedor (a segunda com rótulo de janela sem espaço), provedor desligado e a nota da
 * fonte de cota em obras com um motivo sem espaço. Nada passa da largura, e só os controles do catálogo recebem foco.
 */
const CONTA = "account_label_without_spaces_0123456789_";
const medirProvedores = () => `JSON.stringify((() => {
  const c = window.campus;
  const CONTA = ${JSON.stringify(CONTA)};
  const PALAVRA = ${JSON.stringify(SEM_ESPACO)};
  const m = structuredClone(c.estado.mundo);
  const HORA = 3600 * 1000;
  const janelas = (rotulo) => [
    { id: "five_hour", tipo: "sessao", rotulo: "Session", usado: 0.41, voltaEm: m.agora + 2 * HORA },
    { id: "seven_day", tipo: "semana", rotulo, usado: 0.74, voltaEm: m.agora + 50 * HORA },
  ];
  const [primeiro, segundo] = m.provedores;
  primeiro.cota = { usado: 0.74, voltaEm: m.agora + 50 * HORA, janela: "seven_day", janelas: janelas("Weekly"), creditos: 2, conta: CONTA, outras: [{ usado: 0.74, voltaEm: m.agora + 50 * HORA, janela: "seven_day", janelas: janelas(PALAVRA.slice(0, 24)), creditos: null, conta: CONTA + "b" }] };
  segundo.estado = "desligado";
  segundo.cota = null;
  m.fontes = [...(m.fontes ?? []).filter((f) => f.id !== "cota"), { id: "cota", estado: "erro", motivo: PALAVRA }];
  c.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
  const largura = window.innerWidth;
  const lista = document.querySelector(".lateral .provedores");
  const nota = lista?.nextElementSibling;
  const partes = lista ? [lista, ...lista.querySelectorAll("*"), ...(nota ? [nota] : [])] : [];
  const fora = partes
    .map((e) => ({ quem: e.tagName.toLowerCase() + (e.className ? "." + String(e.className).split(" ")[0] : "") + " " + (e.textContent ?? "").trim().slice(0, 24), caixa: e.getBoundingClientRect() }))
    .filter((e) => e.caixa.width > 0 && (e.caixa.right > largura + 0.5 || e.caixa.left < -0.5))
    .map((e) => e.quem + " (" + Math.round(e.caixa.left) + " a " + Math.round(e.caixa.right) + ")");
  const texto = lista?.textContent ?? "";
  // O que recebe foco: por tabulação (tabIndex >= 0) ou por ser controle.
  const comFoco = partes.filter((e) => e.tabIndex >= 0 || e.matches("a[href], button, input, select, textarea, summary, [contenteditable]"));
  const controlesValidos = comFoco.length > 0 && comFoco.every(e => e.matches("button[data-rack],button[data-uso][aria-haspopup=dialog],select[data-modelos]") && e.tabIndex >= 0 && e.getAttribute("aria-label"));
  return {
    largura, pagina: document.documentElement.scrollWidth, corpo: document.body.scrollWidth, fora, controlesValidos, medidos: partes.length,
    chegou: {
      conta: [...lista.querySelectorAll(".uso-conta")].some((x) => x.textContent === CONTA + " · 2 reset credits"),
      segundaConta: [...lista.querySelectorAll(".uso-conta")].some((x) => x.textContent === CONTA + "b"),
      janelaSemEspaco: texto.includes(PALAVRA.slice(0, 24)),
      desligado: [...(lista?.children ?? [])].some((li) => li.dataset.provedor === segundo.id && li.textContent.includes("turned off")),
      nota: Boolean(nota?.classList.contains("nota") && nota.textContent.startsWith("Usage under construction: ") && nota.textContent.includes(PALAVRA)),
    },
  };
})())`;

/**
 * Abre o painel "Screen" da sala escolhida com a resposta de /tela/<sala> trocada no caminho: todo texto
 * livre da resposta (qualquer campo de texto que não seja de estrutura: tipo, estado, id, datas) vira uma
 * palavra comprida sem espaço, e a resposta ganha o que nem toda sala tem (pedido com pergunta e opções,
 * subagente ativo com modelo, item de tipo desconhecido, saída de comando). `falha`: o servidor responde
 * 500 com um motivo sem espaço. Mede com todas as dobras abertas.
 */
const medirPainel = (nivel, falha = false) => `(async () => {
  const c = window.campus;
  const PALAVRA = ${JSON.stringify(SEM_ESPACO)};
  const FIXAS = new Set(["versao", "nivel", "thread", "id", "tipo", "estado", "quando", "inicio", "fim", "desde", "de"]);
  const trocar = (v, chave) => Array.isArray(v) ? v.map((x) => trocar(x, chave)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, trocar(x, k)])) : typeof v === "string" && !FIXAS.has(chave) ? chave + "_" + PALAVRA : v;
  const sala = c.estado.mundo.salas.find((s) => s.projeto === c.estado.andar) ?? c.estado.mundo.salas[0];
  const buscar = (window.buscarDeVerdade ??= window.fetch);
  const json = (corpo, status) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
  window.fetch = async (url, ...resto) => {
    const r = await buscar(url, ...resto);
    if (!String(url).startsWith("/tela/")) return r;
    if (${falha}) return json({ erro: PALAVRA + PALAVRA }, 500);
    const d = await r.json();
    const agora = new Date().toISOString();
    d.nivel = ${JSON.stringify(nivel)};
    d.sala.subagentes = { total: 3, ativos: [{ id: "prova-sub", nome: "x", estado: "trabalhando", modelo: "x", modeloNome: "x" }] };
    d.sala.esforco = "x";
    d.sala.provedorNome = "x";
    d.pedido = { tipo: "pergunta", desde: agora, de: "prova-sub", perguntas: [{ titulo: "x", texto: "x", varias: true, opcoes: [{ rotulo: "x", descricao: "x" }, { rotulo: "x", descricao: "x" }] }] };
    d.tarefas = { legivel: true, total: 2, feitas: 1, fazendo: 1, passos: [{ estado: "feito", texto: "x" }, { estado: "fazendo", texto: "x" }] };
    const atual = d.turnos.find((t) => t.atual) ?? d.turnos[0];
    atual.itens.unshift(
      { id: "prova-outro", tipo: "outro", estado: "andamento", quando: agora, rotulo: "x", alvo: "x", texto: "x", saida: "x", cortadoPeloT3: true },
      { id: "prova-ferramenta", tipo: "ferramenta", estado: "esperando", quando: agora, ferramenta: "x", alvo: "x", texto: "x" },
      { id: "prova-resposta", tipo: "resposta", estado: "concluido", quando: agora, texto: "x" },
    );
    // Filas de espaços no meio do texto (saída de comando alinhada em colunas): na quebra de linha os
    // espaços não podem pender para fora da caixa.
    atual.itens.unshift(
      { id: "prova-espacos-codigo", tipo: "comando", estado: "concluido", quando: agora, alvo: "x", texto: "x" },
      { id: "prova-espacos-texto", tipo: "raciocinio", estado: "concluido", quando: agora, texto: "x" },
    );
    const trocado = trocar(d);
    for (const t of trocado.turnos) for (const i of t.itens) if (String(i.id).startsWith("prova-espacos")) i.texto = ("coluna" + " ".repeat(37)).repeat(14);
    return json(trocado, 200);
  };
  const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  if (c.painel.aberta()) c.painel.fechar();
  c.painel.abrir(sala.id, { nome: sala.nome });
  const dialogo = document.querySelector("dialog.tl");
  const tela = dialogo.querySelector(".tl-tela");
  const pronto = () => (${falha} ? !dialogo.querySelector(".tl-aviso").hidden : dialogo.querySelectorAll(".tl-secao").length > 0);
  for (let i = 0; i < 100 && !pronto(); i++) await espera(50);
  for (const d of dialogo.querySelectorAll("details")) d.open = true;
  await espera(50);
  const largura = window.innerWidth;
  const borda = tela.getBoundingClientRect();
  const nome = (e) => e.tagName.toLowerCase() + (e.className ? "." + String(e.className).split(" ")[0] : "");
  const fora = [...dialogo.querySelectorAll("*")]
    .map((e) => ({ e, r: e.getBoundingClientRect(), secao: e.closest(".tl-secao")?.getBoundingClientRect() }))
    .filter(({ e, r, secao }) => r.width > 0 && (r.right > largura + 0.5 || r.left < -0.5 || (tela.contains(e) && r.right > borda.right + 0.5) || (secao && r.right > secao.right + 0.5)))
    .map(({ e, r }) => nome(e) + " (" + Math.round(r.left) + " a " + Math.round(r.right) + ")");
  // Onde a palavra apareceu: a prova só vale se ela chegou a cada parte do painel.
  const CLASSES = ["tl-titulo", "tl-sub", "tl-pedido-tipo", "tl-pergunta-titulo", "tl-opcao", "tl-opcoes", "tl-passo-texto", "tl-sub-nome", "tl-sub-modelo", "tl-turno-meta", "tl-tipo", "tl-ferramenta", "tl-alvo", "tl-texto", "tl-codigo", "tl-aviso"];
  const comPalavra = CLASSES.filter((k) => [...dialogo.querySelectorAll("." + k)].some((e) => !e.hidden && e.textContent.includes(PALAVRA)));
  const dobras = [...dialogo.querySelectorAll(".tl-turno > summary")].some((e) => e.textContent.includes(PALAVRA));
  const medida = { largura, dialogo: dialogo.scrollWidth, tela: tela.scrollWidth, cabe: tela.clientWidth, secoes: dialogo.querySelectorAll(".tl-secao").length, fora, comPalavra: dobras ? [...comPalavra, "tl-turno > summary"] : comPalavra, pagina: document.documentElement.scrollWidth };
  return JSON.stringify(medida);
})()`;

// Em que partes do painel a palavra tem de aparecer em cada caso (sem isso a medida não prova nada).
const PARTES_DO_PAINEL = {
  conteudo: ["tl-titulo", "tl-sub", "tl-pedido-tipo", "tl-pergunta-titulo", "tl-opcao", "tl-opcoes", "tl-passo-texto", "tl-sub-nome", "tl-sub-modelo", "tl-turno-meta", "tl-tipo", "tl-ferramenta", "tl-alvo", "tl-texto", "tl-codigo", "tl-turno > summary"],
  resumo: ["tl-titulo", "tl-sub", "tl-pedido-tipo", "tl-pergunta-titulo", "tl-opcao", "tl-opcoes", "tl-passo-texto", "tl-sub-nome", "tl-sub-modelo", "tl-turno-meta", "tl-tipo", "tl-ferramenta", "tl-turno > summary"],
  falha: ["tl-aviso"],
};

const falhas = [];
const saida = { forma, titulo: TITULO, medidas: [], provedores: [], painel: [] };
mkdirSync(join(raiz, "provas/app/saidas"), { recursive: true });
for (const largura of LARGURAS) {
  const nav = await abrirNavegador({ forma, caminho: "/?movimento=parado", largura, altura: ALTURA });
  try {
    // Sem janela, o Chromium não estreita a janela abaixo de 500 px: a largura vem da emulação.
    await nav.enviar("Emulation.setDeviceMetricsOverride", { width: largura, height: ALTURA, deviceScaleFactor: 1, mobile: false });
    await nav.esperarPor("window.campus?.estado.mundo && document.querySelectorAll('#lista .sala').length > 0", 60000);
    for (const [caso, titulo, ajudante] of [["título comprido", TITULO, null], ["título e subagente sem espaço", SEM_ESPACO, AJUDANTE]]) {
      const m = { caso, ...JSON.parse(await nav.avaliar(medir(titulo, ajudante))) };
      saida.medidas.push(m);
      const onde = `em ${largura} px, ${caso}`;
      if (m.largura !== largura) falhas.push(`${onde}: a página não ficou com ${largura} px de largura (ficou com ${m.largura})`);
      if (!m.onde.includes(titulo.slice(0, 12)) || !m.naLista) falhas.push(`${onde}: o título não foi para o topo e para a lista ("${m.onde}")`);
      if (ajudante && !(m.ajudanteNaLista && m.ajudanteNoRegistro)) falhas.push(`${onde}: o nome do subagente não apareceu na lista (${m.ajudanteNaLista}) e no registro (${m.ajudanteNoRegistro})`);
      if (m.pagina > m.largura || m.corpo > m.largura) falhas.push(`${onde}: a página ficou com ${Math.max(m.pagina, m.corpo)} px de largura`);
      if (m.porBaixo) falhas.push(`${onde}: em ${m.porBaixo} linhas da lista o texto entra por baixo do botão`);
      for (const f of m.fora.slice(0, 5)) falhas.push(`${onde}, sai da janela: ${f}`);
      if (m.fora.length > 5) falhas.push(`${onde}, saem da janela mais ${m.fora.length - 5} elementos (lista inteira no .json)`);
    }
    {
      const m = { caso: "provedores", ...JSON.parse(await nav.avaliar(medirProvedores())) };
      saida.provedores.push(m);
      const onde = `em ${largura} px, lista de provedores`;
      const faltam = Object.entries(m.chegou).filter(([, v]) => !v).map(([k]) => k);
      if (faltam.length) falhas.push(`${onde}: não chegou à lista: ${faltam.join(", ")}; a prova não vale`);
      if (m.pagina > m.largura || m.corpo > m.largura) falhas.push(`${onde}: a página ficou com ${Math.max(m.pagina, m.corpo)} px de largura`);
      if (!m.controlesValidos) falhas.push(`${onde}: controles do catálogo ausentes, sem nome ou com foco indevido`);
      for (const f of m.fora.slice(0, 5)) falhas.push(`${onde}, sai da janela: ${f}`);
      if (m.fora.length > 5) falhas.push(`${onde}, saem da janela mais ${m.fora.length - 5} elementos (lista inteira no .json)`);
      if (largura === LARGURAS.at(-1)) {
        await nav.avaliar(`document.querySelector(".lateral .provedores").scrollIntoView({ block: "center" }); true`);
        writeFileSync(join(raiz, "provas/app/saidas", `estreita-provedores-${forma}.png`), await nav.fotografar({ formato: "png" }));
      }
    }
    for (const caso of ["conteudo", "resumo", "falha"]) {
      const m = { caso, ...JSON.parse(await nav.avaliar(medirPainel(caso === "falha" ? "conteudo" : caso, caso === "falha"))) };
      saida.painel.push(m);
      const onde = `em ${largura} px, painel (${caso})`;
      const faltam = PARTES_DO_PAINEL[caso].filter((k) => !m.comPalavra.includes(k));
      if (faltam.length) falhas.push(`${onde}: a palavra sem espaço não chegou a ${faltam.join(", ")}, a prova não vale`);
      if (m.tela > m.cabe) falhas.push(`${onde}: a tela do painel ficou com ${m.tela} px de conteúdo em ${m.cabe} px`);
      if (m.dialogo > m.largura || m.pagina > m.largura) falhas.push(`${onde}: o painel ficou com ${Math.max(m.dialogo, m.pagina)} px de largura`);
      for (const f of m.fora.slice(0, 5)) falhas.push(`${onde}, sai da borda: ${f}`);
      if (m.fora.length > 5) falhas.push(`${onde}, saem da borda mais ${m.fora.length - 5} elementos (lista inteira no .json)`);
      if (largura === LARGURAS.at(-1) && caso === "conteudo") writeFileSync(join(raiz, "provas/app/saidas", `estreita-painel-${forma}.png`), await nav.fotografar({ formato: "png" }));
    }
    await nav.avaliar("window.campus.painel.fechar()");
    if (largura === LARGURAS[0]) writeFileSync(join(raiz, "provas/app/saidas", `estreita-${forma}.png`), await nav.fotografar({ formato: "png" }));
  } finally {
    await nav.fechar();
  }
}
writeFileSync(join(raiz, "provas/app/saidas", `estreita-${forma}.json`), JSON.stringify({ ...saida, falhas }, null, 2));
const resumo = [...saida.medidas.map((m) => `${m.largura} px, ${m.caso}: página ${m.pagina}`), ...saida.provedores.map((m) => `${m.largura} px, provedores: página ${m.pagina}, ${m.medidos} elementos`), ...saida.painel.map((m) => `${m.largura} px, painel (${m.caso}): tela ${m.tela} em ${m.cabe}`)].join("; ");
if (falhas.length) {
  console.log(`REPROVADO estreita/${forma}: ${resumo}`);
  for (const f of falhas) console.log(`  - ${f}`);
  process.exit(1);
}
console.log(`ok estreita/${forma}: ${resumo}`);
