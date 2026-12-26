// A tela do computador de uma sala: um painel com cara de monitor que mostra o que a thread está fazendo,
// lido do servidor (/tela/<sala>) a cada 5 s enquanto está aberto e a aba está visível.
//
// Segurança: todo texto que vem do servidor é texto de terceiros (mensagens, saída de ferramenta, página
// da web) e entra só por nós de texto (`createTextNode`). Este arquivo não usa innerHTML, não monta
// href nem style a partir do conteúdo e não interpreta Markdown: no máximo separa parágrafos e blocos de
// código cercados por ```, e os monta com nós de texto.
//
//   const painel = criarTela({ aoFechar });
//   painel.abrir(idDaSala, { nome });   painel.fechar();   painel.aberta();

import { createComposer } from "./composer.js";
import { T } from "../nucleo/textos.js";
import { findTool } from "../nucleo/tools.js";
import { resumeHint, sourcePath } from "./source.js";

const P = T.painel;
export const INTERVALO_MS = 5000;

// --- Montagem: funções puras sobre um `document` (o de verdade, ou um falso nos testes).

/** Cria um elemento. `atributos` são só valores fixos deste código ou ids; filhos em texto viram nós de texto. */
export function el(doc, tag, atributos = {}, filhos = []) {
  const e = doc.createElement(tag);
  for (const [k, v] of Object.entries(atributos)) if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v === true ? "" : String(v));
  for (const f of [].concat(filhos)) if (f !== null && f !== undefined && f !== false) e.append(typeof f === "string" ? doc.createTextNode(f) : f);
  return e;
}

/** Texto de terceiros em parágrafos e blocos de código cercados por ```. Só nós de texto. */
export function blocos(doc, texto, classe = "tl-texto") {
  const caixa = el(doc, "div", { class: classe });
  const partes = String(texto ?? "").split(/^```[^\n]*\n?/m);
  partes.forEach((parte, i) => {
    if (i % 2 === 1) {
      caixa.append(el(doc, "pre", { class: "tl-codigo" }, [el(doc, "code", {}, [parte.replace(/\n$/, "")])]));
      return;
    }
    for (const p of parte.split(/\n{2,}/)) if (p.trim()) caixa.append(el(doc, "p", {}, [p.replace(/^\n+|\n+$/g, "")]));
  });
  return caixa;
}

const hora = (iso) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
};
const MARCA_DO_PASSO = { feito: "✓", fazendo: "▶", pendente: "○", cancelado: "✕" };
const MARCA_DO_TIPO = { usuario: "›", resposta: "◆", raciocinio: "…", comando: "$", edicao: "±", ferramenta: "⊙", busca: "⌕", subagente: "⑂", tarefas: "☰", compactacao: "⇊", pedido: "?", aviso: "!", notificacao: "•", erro: "✕", checkpoint: "◇", outro: "·" };

function estadoDaSala(doc, estado, label) {
  return el(doc, "span", { class: "tl-estado" }, [el(doc, "span", { class: "estado", "data-estado": estado, "aria-hidden": "true" }), label ?? T.estado[estado] ?? String(estado ?? "")]);
}

function secao(doc, chave, titulo, filhos, assinatura) {
  const s = el(doc, "section", { class: "tl-secao", "data-chave": chave, "data-secao": chave, "aria-labelledby": `tl-h-${chave}` }, [el(doc, "h3", { id: `tl-h-${chave}` }, titulo), ...filhos]);
  s.assinatura = assinatura;
  return s;
}

function linhaDoItem(doc, item, nivel) {
  const tipo = P.tipo[item.tipo] ? item.tipo : "outro";
  const nomeDoTipo = tipo === "outro" ? String(item.rotulo ?? "unknown") : P.tipo[tipo];
  const cabeca = el(doc, "p", { class: "tl-item-cabeca" }, [
    el(doc, "span", { class: "tl-marca", "aria-hidden": "true" }, MARCA_DO_TIPO[tipo]),
    el(doc, "span", { class: "tl-tipo" }, nomeDoTipo),
    item.ferramenta ? el(doc, "code", { class: "tl-ferramenta" }, item.ferramenta) : null,
    item.estado && item.estado !== "concluido" ? el(doc, "span", { class: "tl-item-estado", "data-estado": item.estado }, P.estadoDoItem[item.estado] ?? String(item.estado)) : null,
    hora(item.quando) ? el(doc, "time", { class: "tl-hora", datetime: item.quando }, hora(item.quando)) : null,
  ]);
  const li = el(doc, "li", { class: "tl-item", "data-tipo": tipo, "data-chave": `item-${item.id}` }, [cabeca]);
  if (nivel !== "conteudo") {
    const como = P.ocultoComo[tipo];
    if (como) li.append(el(doc, "p", { class: "tl-oculto-item" }, `[${como}]`));
    return li;
  }
  if (item.alvo && tipo !== "usuario" && tipo !== "resposta") li.append(el(doc, "p", { class: "tl-alvo" }, [el(doc, "code", {}, item.alvo)]));
  const dobravel = { comando: true, edicao: true, ferramenta: true, raciocinio: true, busca: true, subagente: true, outro: true };
  if (item.texto) {
    if (dobravel[tipo]) {
      const corpo = tipo === "raciocinio" || tipo === "outro" ? blocos(doc, item.texto) : el(doc, "pre", { class: "tl-codigo" }, [el(doc, "code", {}, item.texto)]);
      li.append(el(doc, "details", { "data-chave": `det-${item.id}` }, [el(doc, "summary", {}, P.mostrar[tipo] ?? P.mostrar.outro), corpo]));
    } else li.append(blocos(doc, item.texto));
  }
  if (item.saida) li.append(el(doc, "details", { "data-chave": `saida-${item.id}` }, [el(doc, "summary", {}, P.mostrar.saida), el(doc, "pre", { class: "tl-codigo" }, [el(doc, "code", {}, item.saida)])]));
  if (item.cortadoPeloT3) li.append(el(doc, "p", { class: "tl-nota" }, P.cortadoPeloT3));
  return li;
}

function listaDeItens(doc, itens, nivel) {
  return el(doc, "ol", { class: "tl-linha", reversed: true }, itens.map((i) => linhaDoItem(doc, i, nivel)));
}

function metaDoTurno(turno, sala = {}) {
  // O modelo do turno pelo nome que o mundo dá, quando é o da sala; outro modelo (troca no meio) fica pelo id.
  const modelo = turno.modeloExecutado ?? turno.modelo;
  // O que sobra depois do id (o T3 cola o esforço ao modelo executado) sai com o nome do esforço, como no cabeçalho.
  const doMesmo = modelo && (modelo === sala.modelo || turno.modelo === sala.modelo) && modelo.startsWith(sala.modelo ?? "\0");
  const sufixo = doMesmo ? modelo.slice(sala.modelo.length).replace(/^-/, "") : "";
  const nome = doMesmo ? (sala.modeloNome ?? modelo) + (sufixo ? ` · ${T.esforco[sufixo] ?? sufixo}` : "") : modelo;
  return [P.turno(turno.ordem), turno.estado ? (P.estadoDoItem[turno.estado] ?? String(turno.estado)) : null, nome, hora(turno.inicio), P.itens(turno.itens.length)].filter(Boolean).join(" · ");
}

/** As seções da tela, de cima para baixo. Cada uma leva `data-chave` e uma assinatura do que mostra. */
export function montarSecoes(doc, tela) {
  const nivel = tela.nivel === "conteudo" ? "conteudo" : "resumo";
  const sala = tela.sala ?? {};
  const secoes = [];

  if (tela.session) {
    const s = tela.session;
    const when = (stamp) => stamp != null ? new Date(stamp).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : null;
    const facts = el(doc, "dl", { class: "session-facts" });
    for (const [term, value] of [[s.indexOnly ? "Source" : "Tool", s.source ?? findTool(s.tool)?.name], ["Project", s.project],
      ["Harness",s.harness], ["Also in",s.alsoIn], [s.tool==="t3" && s.indexOnly ? "Reported model" : "Model", s.model],
      [s.indexOnly ? "Model provider" : "Provider", s.provider ?? (s.indexOnly ? "Not reported" : null)], ["Last update", when(s.updated)], ["Created", when(s.created)],
      ["Steps", s.steps], ["Messages", s.messages], ["Tool calls", s.calls],
      ["Request", s.request && T.pedido[s.request]], ["Requested by", s.requestFrom], ["Activity", s.activity],
      ["Observed",s.observed], ["Available here",s.available], ["Output (tokens/s)", s.tokensPerSecond]]) {
      if (value != null) facts.append(el(doc, "dt", {}, term), el(doc, "dd", {}, String(value)));
    }
    const parts = [facts];
    if (s.command) parts.push(el(doc, "p", { class: "resume-intro" }, "Run in the original working directory to resume."), resumeHint(doc, s.command));
    else parts.push(el(doc, "p", { class: "tl-nota" }, s.request ? "Respond in the original tool. This workspace is read-only." : "Open the original tool for the conversation."));
    return [secao(doc, "session", "Session details", parts, JSON.stringify(s))];
  }

  if (tela.pedido) {
    const p = tela.pedido;
    const filhos = [];
    const de = p.de ? (sala.subagentes?.ativos ?? []).find((s) => s.id === p.de)?.nome : null;
    filhos.push(el(doc, "p", { class: "tl-pedido-tipo" }, [T.pedido[p.tipo] ?? T.pedidoDesconhecido, de ? ` · ${P.pedidoDe(de)}` : "", hora(p.desde) ? ` · ${hora(p.desde)}` : ""]));
    if (p.tipo === "aprovacao") filhos.push(el(doc, "p", {}, P.aprovacaoNoT3));
    else if (nivel !== "conteudo") filhos.push(el(doc, "p", { class: "tl-nota" }, P.pedidoOculto));
    for (const q of p.perguntas ?? []) {
      filhos.push(
        el(doc, "div", { class: "tl-pergunta" }, [
          q.titulo ? el(doc, "p", { class: "tl-pergunta-titulo" }, q.titulo) : null,
          blocos(doc, q.texto),
          q.opcoes?.length ? el(doc, "ul", { class: "tl-opcoes" }, q.opcoes.map((o) => el(doc, "li", {}, [el(doc, "span", { class: "tl-opcao" }, o.rotulo), o.descricao ? ` — ${o.descricao}` : ""]))) : null,
          q.varias ? el(doc, "p", { class: "tl-nota" }, P.variasRespostas) : null,
        ]),
      );
    }
    secoes.push(secao(doc, "pedido", P.secao.pedido, filhos, JSON.stringify([p, de])));
  }

  if (tela.tarefas) {
    const t = tela.tarefas;
    const filhos = [];
    if (!t.legivel) filhos.push(el(doc, "p", { class: "tl-nota" }, P.tarefasIlegiveis));
    else {
      filhos.push(el(doc, "p", { class: "tl-progresso" }, [el(doc, "progress", { max: Math.max(1, t.total), value: t.feitas, "aria-label": P.tarefasFeitas(t.feitas, t.total) }), ` ${P.tarefasFeitas(t.feitas, t.total)}`]));
      filhos.push(
        el(doc, "ol", { class: "tl-tarefas" }, t.passos.map((p, i) => el(doc, "li", { "data-estado": p.estado }, [el(doc, "span", { class: "tl-passo-marca", "aria-hidden": "true" }, MARCA_DO_PASSO[p.estado] ?? "○"), el(doc, "span", { class: "tl-passo-texto" }, p.texto ?? P.passo(i + 1)), el(doc, "span", { class: "so-leitor" }, ` (${P.estadoDoPasso[p.estado] ?? p.estado})`)]))),
      );
    }
    secoes.push(secao(doc, "tarefas", P.secao.tarefas, filhos, JSON.stringify(t)));
  }

  const ativos = sala.subagentes?.ativos ?? [];
  const total = sala.subagentes?.total ?? 0;
  const fundo = tela.segundoPlano ?? {};
  if (ativos.length || total || fundo.subagentes || fundo.comandos) {
    const filhos = [];
    if (ativos.length)
      filhos.push(el(doc, "ul", { class: "tl-subagentes" }, ativos.map((s) => el(doc, "li", {}, [el(doc, "span", { class: "tl-sub-nome" }, s.nome ?? s.id), " ", estadoDaSala(doc, s.estado), s.modeloNome || s.modelo ? el(doc, "span", { class: "tl-sub-modelo" }, s.modeloNome ?? s.modelo) : null]))));
    else filhos.push(el(doc, "p", { class: "tl-nota" }, P.semSubagentes));
    const extras = [total > ativos.length ? P.outrosSubagentes(total - ativos.length) : null, fundo.subagentes || fundo.comandos ? P.segundoPlano(fundo.subagentes ?? 0, fundo.comandos ?? 0) : null].filter(Boolean);
    if (extras.length) filhos.push(el(doc, "p", { class: "tl-nota" }, extras.join(" · ")));
    secoes.push(secao(doc, "subagentes", P.secao.subagentes, filhos, JSON.stringify([ativos, total, fundo])));
  }

  const turnos = tela.turnos ?? [];
  const atual = turnos.find((x) => x.atual) ?? turnos[0];
  if (!atual) secoes.push(secao(doc, "atual", P.secao.atual, [el(doc, "p", { class: "tl-nota" }, P.semTurnos)], "vazio"));
  else
    secoes.push(
      secao(doc, "atual", P.secao.atual, [el(doc, "p", { class: "tl-turno-meta" }, metaDoTurno(atual, sala)), atual.itens.length ? listaDeItens(doc, atual.itens, nivel) : el(doc, "p", { class: "tl-nota" }, P.semItens)], JSON.stringify([nivel, atual])),
    );

  const anteriores = turnos.filter((x) => x !== atual);
  const notas = [tela.itensFora ? P.foraDaTela(tela.itensFora) : null, tela.maisAntigos ? P.maisAntigos : null].filter(Boolean);
  if (anteriores.length || notas.length)
    secoes.push(
      secao(
        doc,
        "anteriores",
        P.secao.anteriores,
        [
          ...anteriores.map((x) => el(doc, "details", { class: "tl-turno", "data-chave": `turno-${x.id}` }, [el(doc, "summary", {}, metaDoTurno(x, sala)), x.itens.length ? listaDeItens(doc, x.itens, nivel) : el(doc, "p", { class: "tl-nota" }, P.semItens)])),
          notas.length ? el(doc, "p", { class: "tl-nota" }, notas.join(" ")) : null,
        ],
        JSON.stringify([nivel, anteriores, notas]),
      ),
    );
  return secoes;
}

/** A linha sob o título: estado, modelo e esforço, com as palavras do mundo. */
export function montarSubtitulo(doc, tela) {
  const sala = tela.sala ?? {};
  if (tela.session) return el(doc, "p", { class: "tl-sub" },
    [estadoDaSala(doc, sala.estado, sala.estado === "parado" && (!tela.session.source || tela.session.indexOnly) ? "Saved" : null),
      " · " + (tela.session.source ?? findTool(tela.session.tool).name)]);
  const modelo = sala.modeloNome ?? sala.modelo ?? tela.modelo;
  const partes = [modelo ? ` · ${modelo}` : ` · ${T.modeloNaoInformado}`, ` · ${T.esforcoEmFrase(sala.esforco ? (T.esforco[sala.esforco] ?? sala.esforco) : null)}`];
  if (sala.provedorNome) partes.push(` · ${T.via(sala.provedorNome)}`);
  return el(doc, "p", { class: "tl-sub" }, [estadoDaSala(doc, sala.estado), ...partes]);
}

// --- O painel vivo.

/**
 * @param opcoes { aoFechar(idDaSala), buscar = fetch, raiz = document.body, intervaloMs }
 */
export function criarTela({ projectScreen = data => data, readSession = null, compose = false, aoFechar = () => {}, actions = null, buscar = (...a) => fetch(...a), raiz = document.body, intervaloMs = INTERVALO_MS } = {}) {
  const doc = raiz.ownerDocument ?? document;
  const titulo = el(doc, "h2", { id: "tl-titulo", class: "tl-titulo" });
  const sub = el(doc, "div", { class: "tl-sub-caixa" });
  const fechar = el(doc, "button", { type: "button", class: "tl-fechar" }, [el(doc, "span", { "aria-hidden": "true" }, "✕"), el(doc, "span", { class: "tl-fechar-texto" }, P.fechar)]);
  const aviso = el(doc, "p", { class: "tl-aviso", role: "status" });
  aviso.hidden = true;
  const oculto = el(doc, "p", { class: "tl-oculto" }, P.oculto);
  oculto.hidden = true;
  const secoes = el(doc, "div", { class: "tl-secoes" });
  const tela = el(doc, "div", { class: "tl-tela", tabindex: "0", role: "region", "aria-label": P.rotuloDaTela, autofocus: true }, [aviso, actions, oculto, secoes]);
  const atualizado = el(doc, "span", { class: "tl-atualizado" });
  const mode = el(doc, "span", {}, P.soLeitura);
  const footer = el(doc, "footer", { class: "tl-rodape" }, [mode, atualizado]);
  const dialogo = el(doc, "dialog", { class: "tl", "aria-labelledby": "tl-titulo", closedby: "any" }, [
    el(doc, "div", { class: "tl-moldura" }, [
      el(doc, "header", { class: "tl-barra" }, [el(doc, "div", { class: "tl-ident" }, [titulo, sub]), fechar]),
      tela,
      footer,
    ]),
    el(doc, "div", { class: "tl-pe", "aria-hidden": "true" }),
  ]);
  raiz.append(dialogo);
  const composer = compose ? createComposer({
    doc, activity: tela, footer, mode, request: buscar, refresh: () => { clearTimeout(temporizador); ler(); },
  }) : null;

  let sala = null;
  let ultimo = null;
  let temporizador = null;
  let controlador = null;
  let geracao = 0;
  const screenId = composer && globalThis.crypto?.randomUUID?.();

  const parar = () => {
    clearTimeout(temporizador);
    temporizador = null;
    controlador?.abort();
    controlador = null;
  };

  function agendar() {
    clearTimeout(temporizador);
    if (!dialogo.open || doc.visibilityState === "hidden") return;
    temporizador = setTimeout(ler, intervaloMs);
  }

  function mostrarAviso(texto) {
    aviso.textContent = texto ?? "";
    aviso.hidden = !texto;
    if (texto) composer?.receive(null);
  }

  /** Troca só as seções que mudaram, sem roubar o foco nem a posição de leitura. */
  function aplicar(dados) {
    sub.replaceChildren(montarSubtitulo(doc, dados));
    oculto.hidden = dados.nivel === "conteudo" || !!dados.session;
    const novas = montarSecoes(doc, dados);
    // Âncora de leitura: o primeiro elemento com chave que começa dentro da tela (o que está sendo lido), e
    // onde ele estava. Com a tela no topo não há âncora: o que entra novo aparece em cima.
    const caixa = tela.getBoundingClientRect();
    let ancora = null;
    if (tela.scrollTop > 0)
      for (const e of tela.querySelectorAll("[data-chave]")) {
        const r = e.getBoundingClientRect();
        if (r.top >= caixa.top - 1 && r.top < caixa.bottom) {
          ancora = { chave: e.dataset.chave, y: r.top - caixa.top };
          break;
        }
      }
    const abertos = new Set([...secoes.querySelectorAll("details[open][data-chave]")].map((d) => d.dataset.chave));
    const focado = doc.activeElement && secoes.contains(doc.activeElement) ? doc.activeElement.closest("[data-chave]")?.dataset.chave : null;
    const velhas = new Map([...secoes.children].map((s) => [s.dataset.chave, s]));
    const mantidas = novas.map((n) => {
      const v = velhas.get(n.dataset.chave);
      return v && v.assinatura === n.assinatura ? v : n;
    });
    // Insere na ordem, mexendo só no que mudou.
    mantidas.forEach((s, i) => {
      if (secoes.children[i] !== s) secoes.insertBefore(s, secoes.children[i] ?? null);
    });
    while (secoes.children.length > mantidas.length) secoes.lastElementChild.remove();
    for (const d of secoes.querySelectorAll("details[data-chave]")) if (abertos.has(d.dataset.chave)) d.open = true;
    if (focado && !secoes.contains(doc.activeElement)) {
      const alvo = secoes.querySelector(`[data-chave="${CSS.escape(focado)}"]`);
      (alvo?.matches("details") ? alvo.querySelector("summary") : alvo)?.focus({ preventScroll: true });
      if (!secoes.contains(doc.activeElement)) tela.focus({ preventScroll: true });
    }
    if (ancora) {
      const e = tela.querySelector(`[data-chave="${CSS.escape(ancora.chave)}"]`);
      if (e) tela.scrollTop += e.getBoundingClientRect().top - tela.getBoundingClientRect().top - ancora.y;
    }
  }

  async function ler() {
    if (!dialogo.open || !sala) return;
    if (readSession) {
      // In-process snapshots push replacements. Match the live screen without
      // starting an HTTP request or a five-second polling timer.
      const data = readSession(sala);
      if (!data) return mostrarAviso(P.semSala);
      const text = JSON.stringify(data);
      if (text !== ultimo) {
        ultimo = text;
        mostrarAviso(null);
        titulo.textContent = data.sala.nome;
        aplicar(data);
        atualizado.textContent = P.atualizado(new Date().toLocaleTimeString("en-GB"));
      }
      return;
    }
    const minha = geracao;
    controlador?.abort();
    controlador = new AbortController();
    try {
      const resposta = await buscar(sourcePath(`/tela/${encodeURIComponent(sala)}`), {
        signal: controlador.signal, cache: "no-store",
        ...(screenId && { headers: { "X-Campus-Screen": screenId } }),
      });
      if (minha !== geracao) return;
      if (resposta.status === 404) {
        mostrarAviso(P.semSala);
      } else if (!resposta.ok) {
        let motivo = `HTTP ${resposta.status}`;
        try {
          motivo = (await resposta.json()).erro ?? motivo;
        } catch {
          /* corpo sem JSON */
        }
        if (minha !== geracao) return;
        mostrarAviso(P.falha(String(motivo).slice(0, 160)));
      } else {
        let texto = await resposta.text();
        if (minha !== geracao) return;
        mostrarAviso(null);
        const dados = projectScreen(JSON.parse(texto));
        if (composer) {
          composer.receive(doc.documentElement?.dataset?.staticDemo ? null : dados.prompt);
          if (dados.prompt) {
            delete dados.prompt;
            texto = JSON.stringify(dados);
          }
        }
        if (texto !== ultimo) {
          ultimo = texto;
          if (dados.sala?.nome) titulo.textContent = dados.sala.nome;
          aplicar(dados);
        }
        atualizado.textContent = P.atualizado(new Date().toLocaleTimeString("en-GB"));
      }
    } catch (erro) {
      if (erro?.name === "AbortError" || minha !== geracao) return;
      mostrarAviso(P.falha(String(erro?.message ?? erro).slice(0, 160)));
    }
    if (minha === geracao) agendar();
  }

  const aoMudarVisibilidade = () => {
    if (!dialogo.open) return;
    if (doc.visibilityState === "hidden") parar();
    else ler();
  };
  doc.addEventListener("visibilitychange", aoMudarVisibilidade);
  // Fechar faz a limpeza e a devolução do foco uma vez por abertura: na hora, quando é o painel que fecha
  // (botão ou fechar()), e pelo evento "close" quando é o navegador (Esc, clique fora).
  let fechou = true;
  function aoFecharDialogo() {
    if (fechou) return;
    fechou = true;
    const fechada = sala;
    geracao += 1;
    parar();
    sala = null;
    composer?.close();
    aoFechar(fechada);
    // O navegador devolve o foco a quem abriu. Se quem abriu sumiu (a lista foi redesenhada com o painel
    // aberto), o foco fica no corpo da página ou preso dentro do painel fechado (visto no Chromium): vai
    // para o botão da mesma sala, ou para a sala.
    // Logo depois de fechar a página ainda pode contar como inerte e o focus() falha calado: tenta de novo
    // nos quadros seguintes, até o foco estar fora do painel.
    const devolver = (tentativas) => {
      // A host action may have already moved focus into the outer editor.
      if (readSession && !doc.hasFocus()) return;
      const ativo = doc.activeElement;
      if (!fechada || dialogo.open || (ativo && ativo !== doc.body && !dialogo.contains(ativo))) return;
      const id = CSS.escape(fechada);
      (doc.querySelector(`[data-abrir-tela="${id}"]`) ?? doc.querySelector(`[data-sala="${id}"]`))?.focus();
      if (tentativas > 0) setTimeout(() => devolver(tentativas - 1), 16);
    };
    devolver(10);
  }
  const fecharPainel = () => {
    if (dialogo.open) dialogo.close();
    aoFecharDialogo();
  };
  fechar.addEventListener("click", fecharPainel);
  // Um "close" atrasado de um fechamento anterior pode chegar com o painel já reaberto (visto no Chromium):
  // só vale se o diálogo estiver fechado de fato.
  dialogo.addEventListener("close", () => {
    if (!dialogo.open) aoFecharDialogo();
  });

  return {
    elemento: dialogo,
    /** Abre a tela de uma sala (ou troca de sala com o painel aberto). */
    abrir(idDaSala, { nome, tool, label } = {}) {
      geracao += 1;
      parar();
      if (sala !== idDaSala) {
        ultimo = null;
        secoes.replaceChildren();
        sub.replaceChildren();
        atualizado.textContent = P.carregando;
        tela.scrollTop = 0;
      }
      composer?.open(idDaSala, { tool, label: label ?? nome });
      sala = idDaSala;
      titulo.textContent = nome ?? idDaSala;
      mostrarAviso(null);
      fechou = false;
      if (!dialogo.open) dialogo.showModal();
      tela.focus();
      ler();
    },
    refresh: ler,
    fechar: fecharPainel,
    aberta: () => dialogo.open,
    sala: () => sala,
  };
}
