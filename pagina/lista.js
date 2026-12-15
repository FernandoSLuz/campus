// A lista lateral: o mundo em texto, feita das mesmas frases que o desenho usa (nucleo/texto.js).
// Cada sala é um link para a conversa no T3. Marco 4: a seção do campus (um botão por prédio), o andar de
// cada projeto como botão e o arquivo do andar em texto. As setas andam pelos itens da lista, Enter entra
// (prédio → andar), Esc sobe um nível (sala → andar → prédio).

import { conversationLink, threadLink } from "./archive.js";
import { lista as emTexto } from "/nucleo/texto.js";
import { T } from "/nucleo/textos.js";
import { capabilitiesFor, toolFor, isSessionView, sessionCount } from "/nucleo/tools.js";
import { compararUso, nomeDoCentro } from "/nucleo/uso.js";
import { comRotulo, identificarCentro, usoNoCatalogo } from "./uso.js";

const criar = (etiqueta, atributos = {}, filhos = []) => {
  const e = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(atributos)) {
    if (k === "texto") e.textContent = v;
    else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v === true ? "" : v);
  }
  e.append(...filhos);
  return e;
};

/**
 * Os itens por onde as setas andam levam `data-nav` (o nível do objeto: "campus", "predio", "sala",
 * "arquivo"), `data-chave` (único na lista: o foco volta para ele quando a lista é refeita), `data-pai` (a
 * chave do item um nível acima: Esc vai até ele) e `data-anuncio` (o que a região viva diz quando ele
 * recebe o foco).
 */
const nav = (nivel, chave, pai, anuncio) => ({ "data-nav": nivel, "data-chave": chave, "data-pai": pai, "data-anuncio": anuncio });
const chaveDoPredio = (id) => `predio:${id}`;
const chaveDoAndar = (id) => `andar:${id}`;

function linhaDeSala(item, estado, { secao, projeto = null } = {}) {
  const [nome, resto] = [item.nome, item.detalhe];
  const id = item.sala ?? item.id;
  item = { ...item, link: threadLink(item.link) };
  return criar("li", {}, [
    criar("a", { class: "sala", href: item.link ?? "#", title: item.link ? T.abrirConversa(item.nome) : T.verSala(item.nome), target: item.link ? "_blank" : null, rel: item.link ? "noopener noreferrer" : null, "data-sala": id, "data-estado": estado, ...nav("sala", `${secao}:sala:${id}`, projeto ? chaveDoAndar(projeto) : null, T.campus.anuncioSala(item.texto ?? `${nome} · ${resto}`)) }, [
      criar("span", { class: "estado", "data-estado": estado, "aria-hidden": "true" }),
      criar("span", {}, [criar("span", { class: "nome", texto: nome }), criar("span", { class: "resto", texto: resto })]),
    ]),
    // O painel com a tela do computador da sala (pagina/tela.js), o mesmo que o clique no monitor abre.
    criar("button", { type: "button", class: "tl-abrir", "data-abrir-tela": id, "data-chave": `${secao}:tela:${id}`, "aria-label": T.painel.abrirRotulo(nome), texto: T.painel.abrir }),
  ]);
}

/**
 * Uma linha do sensor (PR, tarefa agendada, visitante). Com sala, é um link que leva à sala (as setas e o Tab
 * passam por ela, e o foco aproxima a câmera da sala); sem sala, é só texto. O ponto fica neutro: a cor de
 * estado é da sala, não do PR.
 */
function linhaDoSensor(item, { secao, projeto = null } = {}) {
  const conteudo = [criar("span", { class: "estado", "aria-hidden": "true" }), criar("span", {}, [criar("span", { class: "nome", texto: item.nome }), criar("span", { class: "resto", texto: item.detalhe })])];
  if (!item.sala) return criar("li", { "data-item": item.id }, [criar("div", { class: "linha" }, conteudo)]);
  const chave = `${secao}:sensor:${item.id}`;
  item = { ...item, link: threadLink(item.link) };
  return criar("li", { "data-item": item.id }, [criar("a", { class: "sala sensor", href: item.link ?? "#", title: item.link ? T.abrirConversa(item.nome) : T.verSala(item.nome), target: item.link ? "_blank" : null, rel: item.link ? "noopener noreferrer" : null, "data-sala": item.sala, ...nav("sala", chave, projeto ? chaveDoAndar(projeto) : null, T.campus.anuncioSala(item.texto ?? `${item.nome} · ${item.detalhe}`)) }, conteudo)]);
}

/** Um prédio do campus: botão (Enter entra nele), com o nome e, embaixo, ponte, alcance, alarme, andares e arquivo. */
function linhaDoPredio(p, total) {
  return criar("li", {}, [
    criar("button", { type: "button", class: "predio", "data-predio": p.id, "data-alcancavel": String(p.alcancavel), "data-alarme": p.alarme, ...nav("campus", chaveDoPredio(p.id), null, `${T.campus.anuncioCampus(total)} · ${T.campus.anuncioPredio(p.nome, p.detalhe)}`) }, [
      criar("span", { class: "marca-predio", "data-alarme": p.alarme, "data-alcancavel": String(p.alcancavel), "aria-hidden": "true" }),
      criar("span", {}, [criar("span", { class: "nome", texto: p.nome }), ...p.detalhes.map((d) => criar("span", { class: "resto", texto: d }))]),
    ]),
  ]);
}

/** Keep the compact disclosure and let keyboard users open the same directory as the map. */
function arquivoDoAndar(p, nomeDoAndar, pai) {
  if (p.arquivo.history) return criar("button", { type: "button", class: "uso-comparar", "data-open-archive": p.id,
    "data-chave": "browse:" + p.id, "aria-haspopup": "dialog", "aria-controls": "archive",
    "aria-label": "Browse history · " + nomeDoAndar, texto: p.arquivo.texto });
  const linhas = p.arquivo.salas.map((s) => {
    const url = threadLink(s.link);
    const title = url ? conversationLink(url, s.nome) : criar("span");
    title.textContent = s.nome;
    title.className = "nome";
    if (url) title.dataset.chave = "archive-link:" + s.id;
    return criar("li", { class: "linha", "data-arquivada": s.id }, [
      criar("span", { class: "estado", "data-estado": "encerrada", "aria-hidden": "true" }),
      criar("span", {}, [title, criar("span", { class: "resto", texto: s.detalhe })]),
    ]);
  });
  if (p.arquivo.mais) linhas.push(criar("li", { class: "nota", texto: T.campus.maisNoArquivo(p.arquivo.mais) }));
  return criar("details", { class: "arquivo", "data-arquivo": p.id }, [
    criar("summary", nav("arquivo", `arquivo:${p.id}`, pai, `${T.campus.nivel.andar} ${nomeDoAndar} · ${p.arquivo.texto}`), [p.arquivo.texto]),
    criar("button", { type: "button", "data-open-archive": p.id, "data-chave": "browse:" + p.id, "aria-haspopup": "dialog", "aria-controls": "archive", texto: T.viewArchive }),
    criar("ul", {}, linhas),
  ]);
}

/** O que tem o foco na lista: a cadeia de chaves (o item e cada pai acima dele, antes de a lista ser refeita). */
function quemTemFoco(raiz) {
  const ativo = document.activeElement;
  if (!ativo || !raiz.contains(ativo)) return null;
  const e = ativo.closest?.("[data-chave]");
  if (!e) return null;
  const chaves = [e.dataset.chave];
  let cur = e;
  if (cur.hasAttribute("data-abrir-tela")) {
    const sala = cur.closest("li")?.querySelector("[data-nav]");
    if (sala?.dataset.chave) {
      chaves.push(sala.dataset.chave);
      cur = sala;
    }
  }
  while (cur?.dataset.pai) {
    const pai = cur.dataset.pai;
    if (chaves.includes(pai)) break;
    chaves.push(pai);
    cur = raiz.querySelector(`[data-chave="${CSS.escape(pai)}"]`);
  }
  return chaves;
}

/** Em máquinas diferentes o mesmo nome pode indicar contas e catálogos diferentes. */
function linhaDoProvedor(p, mundo, escolha, reports) {
  const ambiente = mundo.ambientes.find((a) => a.id === p.ambiente);
  const sessions = !capabilitiesFor(mundo).usage;
  const titulo = [nomeDoCentro(p), p.estado && p.estado !== "pronto" && (T.estadoDoProvedor[p.estado] ?? p.estado)].filter(Boolean).join(" · ");
  const filhos = [criar("div", { class: "uso-identidade" }, [
    identificarCentro(criar("strong", { texto: titulo }), p),
    criar("button", { type: "button", class: "uso-ir", "data-uso": p.id, "data-chave": `uso:${p.id}`, "aria-haspopup": "dialog",
      "aria-label": sessions ? `Sessions using ${p.nome}` : T.uso.titulo(p.nome), texto: sessions ? "Sessions" : T.uso.detalhar }),
  ])];
  const origem = [ambiente?.nome, nomeDoCentro(p) !== p.nome && T.uso.instancia(p.nome), p.catalogoAnteriorEm != null && T.catalogoAnterior].filter(Boolean);
  if (origem.length) filhos.push(criar("span", { class: "origem", texto: origem.join(" · ") }));
  if (sessions) {
    const count = mundo.salas.filter((s) => !s.arquivada && s.provedor === p.id).length;
    filhos.push(criar("span", { class: "nota", texto: sessionCount(count) + " on map" }));
  } else filhos.push(usoNoCatalogo(p, mundo, reports) ?? criar("span", { class: "nota", texto: mundo.loadingLinked ? T.checkingLinked : ambiente?.local === false ? T.usoRemotoNaoInformado : T.usoNaoInformado }));
  if (typeof p.aceitaSubagentes === "boolean") filhos.push(criar("span", { class: "nota", texto: T.disponibilidadeSubagentes(p.aceitaSubagentes) }));
  const modelos = new Map(p.modelos.map((m) => [m.id, m.nome]));
  for (const sala of mundo.salas) {
    if (sala.arquivada) continue;
    for (const s of [sala, ...(sala.estagiarios ?? [])]) if (s.provedor === p.id && s.modelo && !modelos.has(s.modelo)) modelos.set(s.modelo, s.modelo);
  }
  if (p.omitidos) filhos.push(criar("span", { class: "nota", texto: T.omitidos(p.omitidos) }));
  const controles = [];
  if (modelos.size) {
    const seletor = criar("select", { "data-modelos": p.id, "data-chave": `modelos:${p.id}`, "aria-label": `Model · ${p.nome}` },
      [...modelos].map(([id, nome]) => criar("option", { value: id, texto: nome })));
    if (modelos.has(escolha)) seletor.value = escolha;
    controles.push(comRotulo(seletor, T.nomeModelo));
  } else if (!sessions) controles.push(criar("span", { class: "nota", texto: T.uso.vazio }));
  if (ambiente || mundo.ambientes.some((a) => a.local)) {
    controles.push(criar("button", { type: "button", "data-rack": p.id, "data-chave": `rack:${p.id}`, "aria-label": `${modelos.size ? T.uso.verRack : T.uso.verVao} · ${p.nome}`, texto: modelos.size ? T.uso.verRack : T.uso.verVao }));
  }
  filhos.push(criar("div", { class: "modelos" }, controles));
  return criar("li", { "data-provedor": p.id }, filhos);
}

const assinaturas = new WeakMap();
let devolvendoFoco = false;

/** Redesenha a lista. Guarda e devolve o foco para o mesmo item, para a atualização não tirar o lugar de quem navega. */
/**
 * `registro`: a seção do registro ("Recent activity"), que entra logo depois da sua mesa (o mesmo nó,
 * com as linhas que já tem, a cada vez que a lista é refeita).
 */
export function desenharLista(raiz, mundo, { atual = null, registro = null } = {}) {
  const t = emTexto(mundo);
  // Mundo novo com a mesma lista (mudou a carga de uma máquina, por exemplo): não há o que trocar na página.
  // A troca de modelo de um subagente pode mudar as opções mesmo quando o
  // título da sala, o contador e os modelos anunciados continuam iguais.
  const submodelos = mundo.salas.flatMap((s) => s.arquivada ? [] : (s.estagiarios ?? []).map((t) => [t.provedor, t.modelo]));
  const assinatura = JSON.stringify([t, mundo.sourceName, submodelos, mundo.provedores.map((p) => [p.origem, p.ambiente, p.modelos, p.omitidos, p.cota])]);
  if (assinaturas.get(raiz) === assinatura) {
    marcarAtual(raiz, atual);
    return t;
  }
  assinaturas.set(raiz, assinatura);
  const focada = quemTemFoco(raiz);
  const escolhas = new Map([...raiz.querySelectorAll("select[data-modelos]")].map((el) => [el.dataset.modelos, el.value]));
  // O arquivo aberto continua aberto.
  const abertos = new Set([...raiz.querySelectorAll("details[data-arquivo][open]")].map((d) => d.dataset.arquivo));
  const blocos = [];

  const sessions = isSessionView(mundo);
  const tool = sessions && toolFor(mundo);
  blocos.push(criar("h2", { id: "secao-mesa", tabindex: -1, texto: sessions ? tool.name + " · Sessions" : T.suaMesa }));
  if (sessions) {
    blocos.push(criar("p", { class: "nota", texto: tool.reads + ". Open a session for details. History lists sessions outside the map." }));
  }
  if (capabilitiesFor(mundo).requests && (!sessions || t.fila.length)) {
    blocos.push(t.fila.length ? criar("ul", { id: "fila", "data-secao": "fila" }, t.fila.map((f) => linhaDeSala(f, "precisa-de-voce", { secao: "fila", projeto: mundo.salas.find((s) => s.id === f.sala)?.projeto }))) : criar("p", { class: "vazio", texto: T.ninguemEsperando }));
  }
  // Visitantes esperando (link de convidado de 24 h): na sua mesa, logo depois da fila.
  if (t.visitantes.length) blocos.push(criar("ul", { class: "sensor", "data-secao": "visitas" }, t.visitantes.map((v) => linhaDoSensor(v, { secao: "visitas", projeto: mundo.salas.find((s) => s.id === v.sala)?.projeto }))));
  if (registro) {
    registro.hidden = sessions;
    blocos.push(registro);
  }

  // O campus: um prédio por ambiente, na ordem das vagas, e quem está atravessando uma ponte. (Sem `id`:
  // um elemento com id "campus" vira `window.campus`, o nome que as provas usam para falar com a página.)
  blocos.push(criar("h2", { id: "secao-predios", tabindex: -1, texto: T.campus.titulo }));
  blocos.push(criar("ul", { class: "predios", "data-secao": "campus" }, t.campus.map((p) => linhaDoPredio(p, t.campus.length))));
  if (t.passagens.length) {
    blocos.push(criar("h3", { texto: T.campus.passagens }));
    blocos.push(criar("ul", { "data-secao": "passagens" }, t.passagens.map((x) => linhaDeSala({ ...x, texto: x.texto }, x.estado, { secao: "passagens", projeto: mundo.salas.find((s) => s.id === x.sala)?.projeto }))));
  }

  blocos.push(criar("h2", { id: "secao-salas", tabindex: -1, texto: sessions ? "Sessions by project" : T.ambientes }));
  for (const a of t.ambientes) {
    blocos.push(criar("h3", { texto: a.texto }));
    if (a.naoLidas) blocos.push(criar("p", { class: "nota", texto: T.campus.naoLidas }));
    const comSalas = a.projetos.filter((p) => p.salas.length || p.arquivo.total);
    const semSalas = a.projetos.length - comSalas.length;
    const nomeDoPredio = mundo.ambientes.find((x) => x.id === a.id)?.nome ?? a.id;
    for (const p of comSalas) {
      const nomeDoAndar = mundo.projetos.find((x) => x.id === p.id)?.nome ?? p.id;
      // O andar: botão (Enter mostra este andar na cena). Andar só com arquivo não tem o que mostrar: fica título.
      if (p.salas.length) blocos.push(criar("h4", {}, [criar("button", { type: "button", class: "andar", "data-andar": p.id, "data-ambiente": a.id, ...nav("predio", chaveDoAndar(p.id), chaveDoPredio(a.id), T.campus.anuncioAndar(nomeDoAndar, nomeDoPredio, p.salas.length)) }, [p.texto])]));
      else blocos.push(criar("h4", { texto: p.texto }));
      if (p.salas.length) blocos.push(criar("ul", { "data-secao": "andar" }, p.salas.map((s) => linhaDeSala(s, s.estado, { secao: "andar", projeto: p.id }))));
      // A doca de PRs e a sala de máquinas do andar, quando têm o que mostrar.
      if (p.prs.length) blocos.push(criar("h5", { texto: T.sensor.prs }), criar("ul", { class: "sensor", "data-secao": "doca" }, p.prs.map((x) => linhaDoSensor(x, { secao: "doca", projeto: p.id }))));
      if (p.agenda.length) blocos.push(criar("h5", { texto: T.sensor.agenda }), criar("ul", { class: "sensor", "data-secao": "maquinas" }, p.agenda.map((x) => linhaDoSensor(x, { secao: "maquinas", projeto: p.id }))));
      if (p.arquivo.total) blocos.push(arquivoDoAndar(p, nomeDoAndar, p.salas.length ? chaveDoAndar(p.id) : chaveDoPredio(a.id)));
    }
    if (semSalas) blocos.push(criar("p", { class: "nota", texto: T.projetosSemThread(semSalas) }));
    if (!a.projetos.length && !a.naoLidas) blocos.push(criar("p", { class: "nota", texto: T.soOPredio }));
  }

  if (!sessions || t.provedores.length) {
    blocos.push(criar("h2", { id: "secao-catalogo", tabindex: -1, texto: T.provedores }));
    const reports = compararUso(mundo).medidas;
    if (t.provedores.length) blocos.push(criar("button", { type: "button", class: "uso-comparar", "data-uso": "", "data-chave": "comparar", "aria-haspopup": "dialog", texto: capabilitiesFor(mundo).usage ? T.uso.ver : "Sessions by provider" }));
    blocos.push(t.provedores.length
      ? criar("ul", { class: "provedores" }, mundo.provedores.map((p) => linhaDoProvedor(p, mundo, escolhas.get(p.id), reports)))
      : criar("p", { class: "vazio", texto: T.semProvedores }));
  }
  if (t.notaDaCota) blocos.push(criar("p", { class: "nota", texto: t.notaDaCota }));

  if (t.obras.length) {
    blocos.push(criar("h2", { texto: T.emObras }));
    blocos.push(criar("ul", {}, t.obras.map((o) => criar("li", { texto: o.texto }))));
  }
  if (t.genericos.length) {
    blocos.push(criar("h2", { texto: T.semDesenho }));
    blocos.push(criar("ul", {}, t.genericos.map((g) => criar("li", { texto: g.texto }))));
  }

  raiz.replaceChildren(...blocos);
  for (const d of raiz.querySelectorAll("details[data-arquivo]")) if (abertos.has(d.dataset.arquivo)) d.open = true;
  marcarAtual(raiz, atual);
  if (focada) {
    // O foco volta para o mesmo item (a sala pode estar na fila e no andar: a chave diz a seção) e em
    // silêncio: devolver o foco não é o usuário escolhendo de novo, então a câmera não se mexe nem se anuncia.
    // Item que sumiu (a sala ou até o andar inteiro saiu): sobe a cadeia guardada (andar → prédio → primeiro item).
    const achar = (chave) => (chave ? raiz.querySelector(`[data-chave="${CSS.escape(chave)}"]`) : null);
    const alvo = focada.map(achar).find(Boolean) ?? raiz.querySelector("[data-nav]");
    devolvendoFoco = true;
    try {
      alvo?.focus({ preventScroll: true });
    } finally {
      devolvendoFoco = false;
    }
  }
  return t;
}

export function marcarAtual(raiz, id) {
  for (const a of raiz.querySelectorAll(".sala")) {
    if (a.dataset.sala === id) a.setAttribute("aria-current", "true");
    else a.removeAttribute("aria-current");
  }
}

/**
 * O teclado da lista (fora do canvas). As setas para cima e para baixo andam entre os itens da lista, na
 * ordem em que aparecem (prédios, andares, salas, linhas do sensor com sala, arquivos); no primeiro e no
 * último, a tecla segue para o navegador (rola a lista). Esc sobe um nível: da sala ao andar dela, do
 * andar (ou do arquivo) ao prédio. Tab continua passando por todos os controles, inclusive o botão "Screen".
 *   aoFocar(id): uma sala recebeu o foco (a câmera vai até ela).
 *   aoAnunciar(texto, nivel, item): um item recebeu o foco pelo usuário (a página escreve na região viva).
 *   aoSubir(item): Esc levou o foco ao item de cima (a página leva a câmera ao nível dele).
 */
export function ligarTeclas(raiz, aoFocar, { aoAnunciar = () => {}, aoSubir = () => {} } = {}) {
  raiz.addEventListener("keydown", (evento) => {
    if (evento.target.closest?.("select") || evento.defaultPrevented || evento.altKey || evento.ctrlKey || evento.metaKey || evento.shiftKey) return;
    const atual = document.activeElement?.closest?.("[data-nav]");
    if (evento.key === "ArrowDown" || evento.key === "ArrowUp") {
      const itens = [...raiz.querySelectorAll("[data-nav]")].filter((e) => e.checkVisibility?.() ?? true);
      const i = itens.indexOf(atual);
      const proximo = i < 0 ? itens[0] : itens[i + (evento.key === "ArrowDown" ? 1 : -1)];
      if (!proximo) return;
      evento.preventDefault();
      proximo.focus();
      proximo.scrollIntoView({ block: "nearest", inline: "nearest" });
      return;
    }
    if (evento.key === "Escape") {
      // Do botão "Screen", o pai é a própria sala dele; dos outros, o item de cima.
      const daTela = document.activeElement?.closest?.("[data-abrir-tela]");
      const alvo = daTela
        ? daTela.closest("li")?.querySelector("[data-nav]")
        : atual?.dataset.pai
          ? raiz.querySelector(`[data-chave="${CSS.escape(atual.dataset.pai)}"]`)
          : null;
      if (!alvo) return;
      evento.preventDefault();
      alvo.focus();
      alvo.scrollIntoView({ block: "nearest", inline: "nearest" });
      aoSubir(alvo);
    }
  });
  raiz.addEventListener("focusin", (evento) => {
    if (devolvendoFoco) return;
    const item = evento.target.closest?.("[data-nav]");
    const id = evento.target.closest?.("[data-sala]")?.dataset.sala;
    if (id) aoFocar(id);
    if (item) aoAnunciar(item.dataset.anuncio, item.dataset.nav, item);
  });
}
