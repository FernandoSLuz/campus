// A página: recebe o mundo do servidor local, mantém a lista em texto e pede um quadro à cena só
// quando o mundo muda ou quando você mexe. Com a aba escondida, fecha a conexão: o servidor para de
// ler e nada é desenhado.

import { camposDaSala, motivoSemLeitura, requestDestination } from "/nucleo/texto.js";
import { T } from "/nucleo/textos.js";
import { nomeDoCentro } from "/nucleo/uso.js";
import { desenharLista, ligarTeclas, marcarAtual } from "./lista.js";
import { andarEmFoco, andares, baiasDesenhadas, entradasESaidas, planoDeLonge, salasNoAndar } from "./mundo-para-cena.js";
import { noAndar } from "/nucleo/mundo.js";
import { bindResolution } from "./perfil.js";
import { criarTela } from "./tela.js";
import { conversationLink, createArchive, threadLink } from "./archive.js";
import { criarPainelDeUso, exibirOpcao, identificarCentro } from "./uso.js";
import { workspaceDirectory, roomKey, projectKey, providerKey, environmentKey } from "./play-directory.js";
import { travelPanel } from "./travel.js";
import { leaveFor, takeArrival } from "./waypoint.js";
import { embedded, isSessionView, sourcePath } from "./source.js";
import { sourceView, sourceScreen } from "./sources.js";
import { agentPanel } from "./agents.js";
import { toolPicker } from "./tools.js";
import { capabilitiesFor, toolFor, sessionCount } from "/nucleo/tools.js";

const el = (id) => document.getElementById(id);
const estado = { mundo: null, atual: null, andar: null, cena: null, erroDaCena: null, fluxo: null, semEventos: true, registro: [], movimento: "vivo" };
// Para a prova da aba escondida: como a página nasceu e quando a conexão com o servidor abriu.
estado.nasceu = document.visibilityState;
estado.ligouEm = null;
const parametros = new URLSearchParams(location.search);
bindResolution(el("resolution"), el("tela"), embedded?.storage);
if (!embedded && parametros.get("desktop") === "1" && !document.documentElement.dataset.staticDemo &&
    location.hostname === "127.0.0.1") {
  // Let brief disconnects recover. Close promptly on navigation, including BFCache.
  let lease = new EventSource("/desktop/presence");
  addEventListener("pagehide", () => lease.close());
  addEventListener("pageshow", ({ persisted }) => {
    if (persisted) lease = new EventSource("/desktop/presence");
  });
}
// An explicit tool link already identifies a single source. With no source,
// ask the host for capabilities only. A demo-only host keeps the original URL.
let inventory = embedded || document.documentElement.dataset.projects ? { singleSource: true } : null;
if (!embedded && !document.documentElement.dataset.staticDemo && !parametros.has("tool")) {
  try {
    const response = await fetch("/tools.json", { cache: "no-store", signal: AbortSignal.timeout(6000) });
    if (response.ok) inventory = await response.json();
  } catch { /* The picker offers a retry if the catalog is temporarily offline. */ }
}
const firstLaunch = !document.documentElement.dataset.staticDemo && !parametros.has("tool") && !inventory?.demoOnly && !inventory?.singleSource;
if (firstLaunch) document.documentElement.dataset.startup = "true";
const gameplay = el("gameplay");
const mode = ["explore", "platform", "flight"].includes(parametros.get("mode")) ? parametros.get("mode") : "isometric";
document.documentElement.dataset.gameplay = mode;
gameplay.value = mode;
let arrival = embedded ? embedded.arrival : takeArrival(window, new URL(location.href));
if (arrival) {
  // A person may already be using the local view while linked machines
  // finish loading. Never drag them away from a newer choice.
  const cancel = () => { arrival = null; };
  for (const type of ["pointerdown", "keydown", "wheel"]) {
    window.addEventListener(type, cancel, { once: true, passive: true, capture: true });
  }
}
function currentStop() {
  const scene = estado.cena;
  if (scene?.destination) return scene.destination();
  const view = scene?.nivel?.();
  if (view?.nivel === "campus") return null;
  if (view?.campus && view.predio) return environmentKey(view.predio);
  if (estado.rack) return providerKey(estado.rack.provedor);
  if (estado.atual) return roomKey(estado.atual);
  if (estado.andar) return projectKey(estado.andar);
  if (estado.emptyEnvironment) return environmentKey(estado.emptyEnvironment);
  return null;
}
function navigate(url) {
  if (estado.mundo?.modo==="projects") {
    if (estado.mundo.sourceId) url.searchParams.set("source",estado.mundo.sourceId.slice(6));
    else url.searchParams.delete("source");
  }
  url.searchParams.delete("view");
  if (embedded) {
    const id = currentStop();
    return embedded.navigate(url.searchParams.get("mode"), url.searchParams.get("pack"), id ? { id, source: "snapshot" } : null);
  }
  leaveFor(window, url, currentStop(), estado.mundo?.modo);
  location.assign(url);
}
function resumeArrival() {
  if (!arrival || !estado.cena || !estado.mundo || estado.suspensa) return;
  const destination = mapDirectory().get(arrival.id);
  if (!destination && estado.mundo.loadingLinked) return;
  const source = arrival.source;
  arrival = null;
  if (source !== estado.mundo.modo || !destination?.arrive || document.querySelector("dialog[open]")) return;
  // Restoring a desk is navigation only. The enclosing editor may still
  // own the caret. Do not replay a click or reopen a modal on view changes.
  if (embedded && destination.room) return focar(destination.room);
  if (embedded && destination.provider) return verProvedor(destination.provider, null, null, null, false);
  if (embedded && ["archive", "usage"].includes(destination.kind)) return;
  destination.arrive();
  if (!embedded && document.activeElement === document.body) el("tela").focus({ preventScroll: true });
}
function switchMode(next) {
  const url = new URL(location.href);
  url.searchParams.set("mode", next);
  const style = document.documentElement.dataset.pacote;
  if (next !== "isometric" && style && !["escritorio-facetado", "estacao-orbital"].includes(style)) {
    url.searchParams.set("pack", "studio");
  }
  navigate(url);
}
gameplay.addEventListener("change", () => switchMode(gameplay.value));
window.addEventListener("pageshow", () => { gameplay.value = mode; });
// `?relogio=manual` (filme): a cena não anda sozinha; quem a filma diz a hora em `estado.agoraManual` e desenha.
estado.relogioManual = parametros.get("relogio") === "manual";
estado.agoraManual = 0;

// Public links use English. Keep existing storage keys and earlier links working.
const MOTION = { live: "vivo", events: "eventos", off: "parado" };
const MODOS = ["vivo", "eventos", "parado"];
const CHAVE_DO_MOVIMENTO = "campus.movimento";
function movimentoInicial() {
  const motion = parametros.get("motion");
  if (Object.hasOwn(MOTION, motion)) return MOTION[motion];
  const daUrl = parametros.get("movimento");
  if (MODOS.includes(daUrl)) return daUrl;
  if (daUrl === "reduzido") return "parado";
  try {
    const guardado = (embedded?.storage ?? localStorage).getItem(CHAVE_DO_MOVIMENTO);
    if (MODOS.includes(guardado)) return guardado;
  } catch {
    /* armazenamento bloqueado: vale o padrão */
  }
  return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "parado" : "vivo";
}
estado.movimento = movimentoInicial();
/** Quantas linhas o registro de quem entrou e saiu guarda. */
const TETO_DO_REGISTRO = 20;

/** Os textos fixos da página saem da mesma tabela que a lista e a cena: o HTML traz só o padrão. */
function escreverTextosFixos() {
  document.documentElement.lang = T.idioma;
  for (const e of document.querySelectorAll("[data-texto]")) e.textContent = T[e.dataset.texto];
  for (const e of document.querySelectorAll("[data-rotulo]")) e.setAttribute("aria-label", T[e.dataset.rotulo]);
  for (const e of document.querySelectorAll("[data-modo]")) e.textContent = T.movimentoModo[e.dataset.modo];
  el("voltar-campus").title = T.campus.voltarAoCampus;
  el("voltar-campus").setAttribute("aria-label", `${T.mapa} · ${T.campus.voltarAoCampus}`);
  el("abrir-ajustes").title = T.ajustes;
  el("proximo").title = `${T.proximoPedido} (N)`;
  el("abrir-guia").title = `${T.guiaTitulo} (?)`;
  el("modo").title = T.selo;
  el("movimento").title = T.modosDescricao;
  el("leve").parentElement.title = T.leveDescricao;
  el("legenda").replaceChildren(
    ...["precisa-de-voce", "trabalhando", "erro", "concluido", "dormindo", "parado", "encerrada"].map((estado) => {
      const li = document.createElement("li");
      const marca = Object.assign(document.createElement("span"), { className: "estado" });
      marca.dataset.estado = estado;
      const explicacao = T.legendaDoEstado[estado];
      li.append(marca, ` ${T.estado[estado]}${explicacao ? `: ${explicacao}` : ""}`);
      return li;
    }),
  );
  el("teclas").replaceChildren(
    ...T.teclas.flatMap((parte, i) => [i ? " " : "", parte.tecla ? Object.assign(document.createElement("kbd"), { textContent: parte.tecla }) : parte.texto]),
  );
  descrever(el("guia-passos"), T.guiaPassos);
  for (const [fonte, copia] of [["legenda", "guia-estados"], ["teclas", "guia-teclas"]]) {
    el(copia).replaceChildren(...[...el(fonte).childNodes].map((n) => n.cloneNode(true)));
  }
}
function descrever(container, campos) {
  // As leituras ao vivo não devem desfazer uma seleção de texto nem
  // interromper a leitura dos campos que não mudaram.
  while (container.childElementCount > campos.length * 2) container.lastElementChild.remove();
  campos.forEach(([label, valor], i) => {
    if (!container.children[2 * i]) {
      container.append(document.createElement("dt"), Object.assign(document.createElement("dd"), { dir: "auto" }));
    }
    const dt = container.children[2 * i], dd = container.children[2 * i + 1];
    if (dt.textContent !== label) dt.textContent = label;
    if (dd.textContent !== valor) dd.textContent = valor;
  });
}
escreverTextosFixos();

// Read the current directory when the guide opens. Examples follow the
// selected floor, including installations without threads or live usage.
function worldKey() {
  const key = el("world-key"), m = estado.mundo;
  key.hidden = !m;
  if (!m) return;
  const places = mapDirectory();
  const here = places.get(currentStop());
  const project = m.projetos.find(p => p.id === (here?.floor ?? estado.andar));
  const env = m.ambientes.find(a => a.id === (here?.environment ?? project?.ambiente)) ??
    m.ambientes.find(a => a.local) ?? m.ambientes[0];
  // A rack can serve several projects. Use an example from that provider
  // on this machine, or leave the task empty when no thread belongs to it.
  const projects = m.projetos.filter(p => p.ambiente === env?.id);
  const projectIds = new Set(projects.map(p => p.id));
  const floorId = projectIds.has(project?.id) ? project.id : projects[0]?.id;
  const matching = noAndar(m).filter(r => projectIds.has(r.projeto) &&
    (!here?.provider || r.provedor === here.provider));
  const local = matching.filter(r => r.projeto === floorId);
  const rooms = here?.provider && !local.length ? matching : local;
  const room = rooms.find(r => r.id === here?.room) ?? rooms.find(r => r.pedido) ??
    rooms.find(r => r.estado === "trabalhando" && r.processing !== false) ?? rooms[0];
  const floor = projects.find(p => p.id === (room?.projeto ?? floorId));
  const sample = room && places.get(roomKey(room.id));
  const providers = m.provedores.filter(p => !p.ambiente || p.ambiente === env?.id);
  const [title, machine, level, desk, rack] = {
    flight: ["Flight", "Planet", "Moon", "Satellite", "Station"],
    platform: ["Platform", "Building", "Stage", "Studio", "Server"],
    explore: ["Explore", "Building", "Floor", "Desk", "Server"],
    isometric: ["Isometric", "Building", "Floor", "Room", "Rack"],
  }[mode];
  function make(tag, text) {
    const item = document.createElement(tag);
    item.textContent = text;
    return item;
  }
  const titleNode = make("h3", title + " map key");
  const list = document.createElement("ol");
  for (const [object, source, example] of [
    [machine, "Environment", env?.nome], [level, "Project", floor?.nome],
    [desk, isSessionView(m) ? "Session" : "Thread", sample?.label],
    [rack, "Provider", places.get(providerKey(here?.provider ?? (room ? room.provedor : providers[0]?.id)))?.label],
  ]) {
    const li = document.createElement("li");
    li.append(make("strong", object), make("span", source), make("bdi", example || "—"));
    list.append(li);
  }
  key.replaceChildren(titleNode, list);
  const cue = sample?.task;
  if (cue?.task || cue?.request || cue?.agents) {
    const p = make("p", [cue.title, cue.signal].filter(Boolean).join(" · "));
    p.dir = "auto";
    key.append(p);
  }
  if (!providers.length) return;
  const links = document.createElement("div");
  for (const provider of providers) {
    const b = make("button", "");
    b.type = "button";
    identificarCentro(b, provider);
    b.append(make("bdi", nomeDoCentro(provider)));
    b.addEventListener("click", () => {
      el("guia").close();
      verProvedor(provider.id);
    });
    links.append(b);
  }
  key.append(make("h3", "Visit a provider"), links);
}

// As fichas modais mantêm o foco, o botão de saída e o texto integral
// disponíveis por teclado, mesmo com a coluna lateral escondida.
for (const [botao, id] of [["localizar", "local"], ["abrir-guia", "guia"], ["abrir-andares", "pisos"]]) {
  const folha = el(id);
  el(botao).addEventListener("click", () => {
    if (id === "guia") worldKey();
    folha.showModal();
    folha.scrollTop = 0;
    if (id === "pisos") {
      const lista = el("opcoes-andares");
      const atual = lista.querySelector("[aria-current]");
      lista.scrollTop = 0;
      if (atual) {
        atual.focus({ preventScroll: true });
        // Se o nome por si só for mais alto que a tela, mostrar o começo.
        const folga = Math.max(6, (lista.clientHeight - atual.offsetHeight) / 2);
        lista.scrollTop = atual.offsetTop - folga;
      }
    }
    chamarCena((c) => c.cobrir(true));
  });
  folha.addEventListener("click", (e) => {
    if (e.target !== folha) return;
    const r = folha.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) folha.close();
  });
  folha.addEventListener("close", () => chamarCena((c) => c.cobrir(!!document.querySelector("dialog[open]"))));
}
el("acao-local").addEventListener("click", () => {
  el("local").close();
  const environment = estado.cena?.nivel?.().mapUsage;
  if (environment) return painelUso.mostrar(null, null, { ambiente: environment });
  if (estado.rack) painelUso.mostrar(estado.rack.provedor, estado.rack.modelo);
  else if (estado.atual) abrirTela(estado.atual);
});

// Uma única cópia dos controles. Em telas menores o popover nativo devolve
// o foco e aceita Escape e toque fora sem interferir nos gestos do mapa.
const ajustes = el("ajustes");
if (ajustes && "showPopover" in ajustes && globalThis.matchMedia) {
  // The static demo also has a World picker. Keep location and navigation readable.
  const width = el("demo-world") ? 116 : 105;
  const compacta = matchMedia(`(max-width: ${width}em), (max-height: 510px)`);
  function disporAjustes() {
    if (ajustes.matches(":popover-open")) ajustes.hidePopover();
    if (compacta.matches) ajustes.setAttribute("popover", "auto");
    else ajustes.removeAttribute("popover");
    el("abrir-ajustes").hidden = !compacta.matches;
  }
  disporAjustes();
  compacta.addEventListener("change", disporAjustes);
}

// Não duplicar o desenho nem a lista. O ResizeObserver da cena conserva o
// ângulo e o objeto escolhido e só reenquadra quando a vista é geral.
const controlesCamera = document.querySelector("[data-camera]");
const botaoLista = el("camera-lista");
// O nome acessível também explica o ícone ao passar o mouse ou usar Tab.
// Não ocupar a cena com dicas persistentes depois de um toque.
function indicarControle(botao) {
  const dica = botao?.getAttribute("aria-label");
  if (dica === controlesCamera.dataset.dica) return;
  if (dica) controlesCamera.dataset.dica = dica;
  else delete controlesCamera.dataset.dica;
}
// Reorganizar a página pode pôr um botão sob o cursor parado.
controlesCamera.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "touch") indicarControle(e.target.closest("button"));
});
controlesCamera.addEventListener("pointerdown", () => indicarControle(null));
controlesCamera.addEventListener("pointerleave", () => indicarControle(null));
controlesCamera.addEventListener("focusin", (e) => {
  if (e.target.matches(":focus-visible")) indicarControle(e.target);
});
controlesCamera.addEventListener("focusout", () => indicarControle(null));
controlesCamera.addEventListener("keydown", (e) => { if (e.key === "Escape") indicarControle(null); });
const lateral = el("lista-lateral");
function mostrarLista(mostrar) {
  lateral.hidden = !mostrar;
  document.body.classList.toggle("sem-lista", !mostrar);
  botaoLista.setAttribute("aria-expanded", String(mostrar));
  botaoLista.setAttribute("aria-label", mostrar ? T.ocultarLista : T.exibirLista);
  if (controlesCamera.dataset.dica) indicarControle(botaoLista);
}
botaoLista.addEventListener("click", () => mostrarLista(lateral.hidden));
document.querySelector(".mundo").addEventListener("keydown", (e) => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return;
  if (!e.target.closest("#tela, [data-camera]")) return;
  if (e.key === "f" && estado.cena && el("aviso").hidden) mostrarLista(lateral.hidden);
  else if (e.key === "u" && !el("abrir-uso").hidden) painelUso.mostrar();
  else return;
  e.preventDefault();
});

function aviso(texto) {
  if (estado.suspensa && !texto) texto = T.desenhoSuspenso;
  if (texto && lateral.hidden) mostrarLista(true);
  el("opening").hidden = !!(estado.mundo || texto);
  el("aviso").hidden = !texto;
  el("aviso").textContent = texto ?? "";
}

/** O que dizer por cima do desenho quando não há mundo para mostrar: o motivo, em vez de um andar vazio. */
function semLeitura(mundo) {
  // A fonte da cota é à parte: de pé, ela não esconde que as fontes do T3 caíram (nucleo/texto.js).
  const motivo = motivoSemLeitura(mundo);
  if (isSessionView(mundo)) {
    const tool = toolFor(mundo);
    if (capabilitiesFor(mundo).isolated) {
      if (motivo) return tool.name + " · " + motivo;
      if (!mundo.totais.threads && mundo.modo==="projects") return mundo.ambientes[0]?.alcancavel===false
        ? "Source unavailable. Choose another source." : "No saved sessions here. Open Sources to see projects.";
      if (!mundo.totais.threads) return "No sessions in this workspace yet. Waiting for the host.";
    }
    if (motivo) return `${tool.name} · ${motivo} ${tool.setup} Select Campus to switch tools.`;
    if (!mundo.totais.threads) return `No saved sessions in ${tool.name} yet. ${tool.setup}`;
    if (!mundo.totais.salas) return "All sessions are in History. Open History to browse them.";
    return null;
  }
  if (motivo) {
    // Older T3 installations can return a localized session error.
    const sessao = /sess[ãa]o|session/i.test(motivo);
    return `${T.semLeitura(motivo)} ${sessao ? T.sessaoVencida : T.tentoDeNovo}`;
  }
  if (mode === "isometric" && !estado.rack && !noAndar(mundo).length) return T.nenhumaThread;
  return null;
}

// Marco 4: `mundo.salas` traz também as salas do arquivo (`arquivada`), que não estão no andar: focar,
// selecionar e abrir a tela só valem para sala do andar (`noAndar`).
function focar(id, { rolar = false } = {}) {
  const sala = noAndar(estado.mundo).find((s) => s.id === id);
  if (!sala) return;
  estado.emptyEnvironment = null;
  estado.rack = null;
  estado.atual = id;
  estado.andar = sala.projeto;
  marcarAtual(el("lista"), id);
  chamarCena((c) => c.focar(id));
  atualizarTopo();
  desenharAndares();
  if (!rolar) return;
  if (lateral.hidden) el("tela").focus({ preventScroll: true });
  else el("lista").querySelector(`[data-sala="${CSS.escape(id)}"]`)?.focus();
}

// Um toque na sala não deve rolar a página até a lista no celular, nem
// retirar do desenho os atalhos de câmera no computador.
function escolherNoDesenho(id) {
  focar(id);
  el("tela").focus({ preventScroll: true });
  if (!lateral.hidden && !matchMedia("(max-width: 760px)").matches) {
    el("lista").querySelector(`[data-sala="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" });
  }
}

// Follow the source URL in the original pointer gesture, including when the
// waiting person belongs to a linked environment or to a child thread.
function openRequest(id) {
  const room = estado.mundo?.salas.find((s) => s.id === id && !s.arquivada);
  if (!room?.pedido) return;
  const href = threadLink(requestDestination(room));
  if (href) {
    const link = conversationLink(href, room.nome);
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
  }
  escolherNoDesenho(id);
  if (!href) abrirTela(id);
}

/**
 * Marca a sala como a escolhida (topo, lista e andar) sem mexer na câmera: é o que abrir a tela do
 * computador faz, enquanto a própria cena leva a câmera até o monitor. Fechar o painel mantém a escolha.
 */
function selecionar(id) {
  const sala = noAndar(estado.mundo).find((s) => s.id === id);
  if (!sala) return;
  estado.emptyEnvironment = null;
  estado.rack = null;
  estado.atual = id;
  estado.andar = sala.projeto;
  marcarAtual(el("lista"), id);
  atualizarTopo();
  desenharAndares();
}

/** Desliga a cena 3D com segurança quando um gancho do pacote falha em tempo de execução, mantendo a lista em texto. */
function falharCena(erro) {
  if (embedded) {
    document.documentElement.dataset.rendering = "text";
    document.querySelector(".mundo").setAttribute("aria-label", "Workspace status");
    mostrarLista(true);
  }
  document.querySelector("[data-camera]").hidden = true;
  estado.erroDaCena = temWebGL() ? T.desenhoNaoAbriu(erro?.message ?? String(erro)) : T.semWebGL;
  if (estado.cena) {
    try {
      estado.cena.fechar?.();
    } catch {
      /* ignora erro ao soltar a cena quebrada */
    }
    estado.cena = null;
  }
  if (window.campus) window.campus.cena = null;
  painelUso.atualizar(estado.mundo, estado.desconectado);
  aviso(semLeitura(estado.mundo) ?? estado.erroDaCena);
  atualizarTopo();
}

/** Chama um método da cena 3D capturando qualquer erro de gancho do pacote para mostrar no aviso (role="alert"). */
function chamarCena(fn) {
  if (!estado.cena) return undefined;
  try {
    return fn(estado.cena);
  } catch (erro) {
    falharCena(erro);
    return undefined;
  }
}

/** Troca o andar mostrado. A sala em foco, se era de outro andar, deixa de estar em foco. */
function irAoAndar(id) {
  if (!estado.mundo?.projetos.some((p) => p.id === id)) return;
  estado.emptyEnvironment = null;
  estado.pinnedFloor = id;
  if (id === estado.andar && !estado.atual && !estado.rack) return;
  estado.andar = id;
  estado.rack = null;
  estado.atual = null;
  marcarAtual(el("lista"), null);
  chamarCena((c) => c.mostrar(mundoDaVista(estado.mundo), [], id));
  atualizarTopo();
  desenharAndares();
}

// Use the same arrival for the text list, a map search and either terminal.
// An environment with no project still has a location and may have providers.
function visitLocation(id, project, stop) {
  const world = estado.mundo;
  if (!world?.ambientes.some((env) => env.id === id)) return;
  const floors = world.projetos.filter((p) => p.ambiente === id);
  const floor = project ? floors.find((p) => p.id === project) : floors.find((p) => p.salas) ?? floors[0];
  if (project && !floor) return;
  if (floor) irAoAndar(floor.id);
  else {
    estado.emptyEnvironment = id;
    estado.andar = estado.atual = estado.rack = estado.pinnedFloor = null;
    marcarAtual(el("lista"), null);
    desenharAndares();
  }
  chamarCena((c) => c.irPara?.({ nivel: "predio", id, project, stop }));
  atualizarTopo();
  anunciarNivel(el("onde").textContent, "predio");
}

// A mesma lista cabe no desenho ou abre na ficha. Medir só quando
// mudam o prédio, as contagens, a largura ou o tamanho das letras.
const navPisos = el("andares"), opcoesPisos = el("opcoes-andares"), abrirPisos = el("abrir-andares"), pisos = el("pisos");
let ultimoArranjo, conteudoPisos;
function disporAndares() {
  if (navPisos.hidden || pisos.open || !navPisos.clientWidth) return;
  const arranjo = [navPisos.clientWidth, navPisos.querySelector(".regua-em").offsetWidth].join("/");
  if (arranjo === ultimoArranjo) return;
  ultimoArranjo = arranjo;
  const foco = document.activeElement;
  const estavaNaFaixa = opcoesPisos.contains(foco);
  if (opcoesPisos.parentNode !== navPisos) navPisos.append(opcoesPisos);
  const css = getComputedStyle(navPisos);
  const livre = navPisos.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
  const lista = opcoesPisos.offsetWidth > livre || [...opcoesPisos.querySelectorAll(".nome")].some((n) =>
    n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1);
  abrirPisos.hidden = !lista;
  if (lista) {
    pisos.append(opcoesPisos);
    // A contagem também aparece no título da ficha. Preservar a palavra
    // Floors mesmo quando a câmera ao lado deixa espaço para só ela.
    const posicao = el("posicao-andar");
    posicao.hidden = false;
    if (abrirPisos.scrollWidth > abrirPisos.clientWidth) posicao.hidden = true;
    if (estavaNaFaixa) abrirPisos.focus({ preventScroll: true });
  } else if (foco === abrirPisos) opcoesPisos.querySelector("[aria-current]")?.focus({ preventScroll: true });
}
const tamanhoPisos = new ResizeObserver(disporAndares);
tamanhoPisos.observe(navPisos);
tamanhoPisos.observe(navPisos.querySelector(".regua-em"));
pisos.addEventListener("close", disporAndares);

function desenharAndares() {
  const { andares: lista, vazios } = andares(estado.mundo, { andar: estado.andar });
  navPisos.hidden = lista.length < 2 || Boolean(estado.rack?.semProjeto || estado.emptyEnvironment);
  if (navPisos.hidden) {
    if (pisos.open) pisos.close();
    conteudoPisos = null;
    return opcoesPisos.replaceChildren();
  }
  const chave = JSON.stringify([estado.andar, lista, vazios]);
  if (conteudoPisos === chave) return;
  conteudoPisos = chave;
  ultimoArranjo = null;
  const focado = opcoesPisos.contains(document.activeElement) ? document.activeElement.dataset.andar : null;
  const atual = lista.findIndex((a) => a.id === estado.andar);
  const posicao = atual < 0 ? String(lista.length) : `${atual + 1}/${lista.length}`;
  el("posicao-andar").textContent = posicao;
  el("pisos-posicao").textContent = posicao;
  abrirPisos.title = [T.rotuloDosAndares, posicao, lista[atual]?.nome].filter(Boolean).join(" · ");
  abrirPisos.setAttribute("aria-label", abrirPisos.title);
  const itens = lista.map((a) => {
    const botao = document.createElement("button");
    botao.type = "button";
    botao.dataset.andar = a.id;
    botao.dataset.ambiente = estado.mundo.projetos.find((p) => p.id === a.id).ambiente;
    if (a.id === estado.andar) botao.setAttribute("aria-current", "true");
    const nome = Object.assign(document.createElement("span"), { className: "nome", textContent: a.nome });
    const conta = Object.assign(document.createElement("span"), { className: "conta",
      textContent: isSessionView(estado.mundo) ? sessionCount(a.salas) : T.threads(a.salas) });
    botao.title = a.nome;
    botao.append(nome, conta);
    if (a.pedidos) {
      const pedidos = Object.assign(document.createElement("span"), { className: "pedidos", textContent: T.pedidosNoAndar(a.pedidos) });
      pedidos.prepend(Object.assign(document.createElement("span"), { className: "estado" }));
      pedidos.firstChild.dataset.estado = "precisa-de-voce";
      botao.append(pedidos);
    }
    botao.dataset.anuncio = T.campus.anuncioAndar(a.nome, a.ambiente || T.ambienteGenerico, a.salas);
    const li = document.createElement("li");
    li.append(botao);
    return li;
  });
  const ul = document.createElement("ul");
  ul.append(...itens);
  opcoesPisos.replaceChildren(ul);
  if (vazios) opcoesPisos.append(Object.assign(document.createElement("p"), { textContent: T.projetosSemThread(vazios) }));
  disporAndares();
  if (focado) {
    const escolha = opcoesPisos.querySelector(`[data-andar="${CSS.escape(focado)}"]`) ?? opcoesPisos.querySelector("[aria-current]");
    (pisos.open || abrirPisos.hidden ? escolha : abrirPisos)?.focus({ preventScroll: true });
  }
}

/** O título sempre à vista: campus, fachada de prédio, andar ou conversa em foco. */
function atualizarTopo() {
  const m = estado.mundo;
  if (!m) return;
  agents.update(estado);
  const vista = estado.cena?.nivel?.() ?? null;
  let partes, detalhe;
  const acao = el("acao-local");
  let rotuloAcao;
  if (vista?.nivel === "campus") {
    partes = mode === "flight"
      ? [["Overview", `Overview · ${m.ambientes.length} ${m.ambientes.length === 1 ? "planet" : "planets"}`]]
      : [[T.campus.titulo, T.campus.anuncioCampus(m.ambientes.length)]];
  } else if (vista?.nivel === "predio" && vista.campus) {
    const amb = m.ambientes.find((a) => a.id === vista.predio);
    partes = [[T.ambienteGenerico, amb?.nome]];
    if (vista.project) partes.push([T.nomeProjeto, m.projetos.find((p) => p.id === vista.project)?.nome]);
    if (amb && !amb.alcancavel) detalhe = [[T.status, T.campus.fora(amb.vinculo?.erro)]];
    else if (amb && vista.foco?.nivel === "campus") {
      if (amb.conversasLidas === false && !amb.local) detalhe = [[T.status, T.campus.naoLidas]];
      else if (!m.projetos.some((p) => p.ambiente === amb.id && p.salas > 0)) detalhe = [[T.status, T.campus.empty]];
      if (vista.mapUsage) rotuloAcao = T.usoDoCentro;
    }
  } else {
    // A seleção permanece na lista ao afastar a câmera. Vale também no
    // título do mesmo andar, até escolher outra sala ou um rack.
    const sala = !estado.rack && noAndar(m).find((s) => s.id === estado.atual && s.projeto === estado.andar);
    // Free flight can reach a station before the user visits any project on
    // that planet. Keep a previous floor out of the station's breadcrumb.
    const machine = estado.rack?.ambiente;
    const projeto = m.projetos.find((p) => p.id === estado.andar && (!machine || machine === p.ambiente));
    const ambiente = m.ambientes.find((a) => a.id === (machine ?? projeto?.ambiente ?? estado.emptyEnvironment ?? m.ambientes.find((x) => x.local)?.id));
    const rack = estado.rack && m.provedores.find((p) => p.id === estado.rack.provedor);
    const centro = rack && nomeDoCentro(rack);
    const nome = centro && centro !== rack.nome ? `${centro} (${rack.nome})` : centro;
    partes = [
      [T.ambienteGenerico, ambiente?.nome],
      [projeto ? T.nomeProjeto : T.campus.nivel.andar, projeto?.nome ?? (rack ? T.servidores : null)],
      [sala ? T.campus.nivel.sala : T.provedorGenerico, sala?.nome ?? nome],
      [T.nomeModelo, rack && estado.rack.nome],
    ];
    if (sala) detalhe = camposDaSala(m, sala);
    if (sala || rack) rotuloAcao = sala ? T.abrirTela : T.usoDoCentro;
  }
  acao.hidden = !rotuloAcao;
  if (rotuloAcao && acao.textContent !== rotuloAcao) acao.textContent = rotuloAcao;
  // O cabeçalho compacto prioriza o nome mais específico. Guardamos
  // cada parte separadamente, inclusive quando o nome contém um ›.
  partes = partes.filter(([, nome]) => nome);
  const nomes = partes.map(([, nome]) => nome);
  const onde = el("onde");
  const botao = el("localizar");
  const caminho = estado.desconectado ? [T.uso.reconectando] : nomes;
  const titulo = estado.desconectado ? T.uso.conexao : nomes.join(" › ");
  const linha = caminho.join(" › ");
  botao.disabled = !titulo;
  botao.title = onde.title = titulo;
  botao.setAttribute("aria-label", T.verLocal(titulo));
  if (onde.textContent !== linha) {
    const inicio = Object.assign(document.createElement("span"), { className: "origem-local" });
    const fim = Object.assign(document.createElement("bdi"), { textContent: caminho.at(-1) ?? "" });
    for (const nome of caminho.slice(0, -1)) inicio.append(Object.assign(document.createElement("bdi"), { textContent: nome }), " › ");
    onde.replaceChildren(inicio, fim);
  }
  if (detalhe) partes.push(...detalhe);
  if (estado.desconectado) partes.unshift([T.local, T.uso.conexao]);
  descrever(el("caminho"), partes);
  const voltar = el("voltar-campus");
  if (voltar) {
    voltar.hidden = !estado.cena || !m.ambientes.length;
    voltar.disabled = mode === "isometric" && vista?.nivel === "campus";
  }
  el("modo").hidden = m.modo !== "demo" && !m.loadingLinked;
  if (!el("modo").hidden) {
    const label = m.loadingLinked ? T.localView : T.demo;
    if (el("modo").textContent !== label) el("modo").textContent = label;
    el("modo").title = m.loadingLinked ? T.loadingLinked : T.selo;
  }
  el("proximo").disabled = capabilitiesFor(m).requests && m.fila.length === 0;
  // A chave do modo leve mostra o que a cena usa (automático na abertura).
  if (estado.cena?.leve) el("leve").checked = Boolean(estado.cena.leve());
  const appName = isSessionView(m) ? T.titulo + " · " + toolFor(m).name : T.titulo;
  document.title = m.fila.length ? `(${m.fila.length}) ${appName}` : appName;
}

/** Pula para o pedido seguinte da fila, dando a volta no fim. */
function proximoPedido(daBarra = false) {
  const fila = estado.mundo?.fila ?? [];
  if (!fila.length) return;
  const i = fila.findIndex((f) => f.sala === estado.atual);
  // Com a lista embaixo, focar um link da fila tiraria o próprio pedido
  // da tela. Quem já navega pela lista continua recebendo o foco ali.
  const noMapa = estado.cena && !estado.suspensa && matchMedia("(max-width: 760px)").matches
    && (daBarra || !lateral.contains(document.activeElement));
  focar(fila[(i + 1) % fila.length].sala, { rolar: !noMapa });
  if (noMapa) revelarCena();
}

/** A linha do registro: quem entrou ou saiu, em que sala e, quando há, em que baia. */
function linhaDoRegistro(e) {
  const nome = e.nome ?? T.subagenteSemNome;
  const linha = e.tipo === "entrou" ? T.subagenteEntrou(nome, e.salaNome) : T.subagenteSaiu(nome, e.salaNome);
  // "bay 3" não se parte entre duas linhas do registro (espaço sem quebra).
  return Number.isInteger(e.baia) ? `${linha} · ${T.naBaia(e.baia + 1).replace(/ /g, "\u00a0")}` : linha;
}

/** Acrescenta ao registro quem entrou e quem saiu (a mais nova em cima, até 20 linhas). */
function registrar(eventos) {
  if (!eventos.length) return;
  for (const e of eventos) estado.registro.unshift({ tipo: e.tipo, texto: linhaDoRegistro(e) });
  estado.registro.length = Math.min(estado.registro.length, TETO_DO_REGISTRO);
  const lista = el("registro");
  // Só as linhas novas entram (o leitor de tela anuncia o que foi acrescentado); as velhas que passam do teto saem.
  for (const e of eventos) {
    const li = document.createElement("li");
    li.dataset.tipo = e.tipo;
    li.textContent = linhaDoRegistro(e);
    lista.prepend(li);
  }
  while (lista.children.length > TETO_DO_REGISTRO) lista.lastElementChild.remove();
  el("registro-vazio").hidden = lista.children.length > 0;
}

// Um ambiente sem projetos ainda pode oferecer servidores. A vista existe só na cena,
// sem acrescentar projetos, conversas ou vagas ao livro e à lista do T3.
function mundoDaVista(mundo) {
  // Connection status belongs to this viewer, not the server snapshot.
  if (estado.desconectado) mundo = { ...mundo, disconnected: true };
  if (!estado.rack?.semProjeto) return mundo;
  const { ambiente } = estado.rack;
  const vista = { id: estado.andar, ambiente, nome: T.servidores, tom: 0, salas: 0, arquivo: 0 };
  return { ...mundo, projetos: [...mundo.projetos, vista] };
}

let selectedSource = parametros.has("source") ? "local-"+parametros.get("source") : "";
function chooseSource(id) {
  if (!estado.fullWorld || id===(estado.mundo.sourceId || "")) return;
  if (id && !estado.fullWorld.ambientes.some(e=>e.id===id)) return;
  selectedSource=id;
  // Local filtering is not a change of connectivity or an agent event.
  estado.semEventos=true;
  estado.rack=estado.emptyEnvironment=estado.pinnedFloor=null;
  estado.atual=estado.andar=null;
  receber({mundo:estado.fullWorld,mudancas:[{tipo:"tudo"}]},true);
  if (location.protocol!=="file:") {
    const url=new URL(location.href);
    if (id) url.searchParams.set("source",id.slice(6));
    else url.searchParams.delete("source");
    history.replaceState(history.state,"",url);
  }
}
function receber({ mundo, mudancas }, localChange=false) {
  if (mundo.modo==="projects") {
    estado.fullWorld=mundo;
    mundo=sourceView(mundo,selectedSource);
    if (mundo.sourceId) mudancas=[{tipo:"tudo"}];
  }
  const antes = estado.mundo;
  // Primeiro mundo, ou o primeiro depois de reconectar (aba que volta): ninguém entra andando.
  const eventos = estado.semEventos ? [] : entradasESaidas(antes, mundo);
  estado.semEventos = !!mundo.loadingLinked;
  if (isSessionView(mundo) && (!antes || antes.sourceName !== mundo.sourceName)) describeLocalTool(mundo);
  registrar(eventos);
  estado.mundo = mundo;
  if (!localChange) estado.desconectado = false;
  el("find").disabled = false;
  refreshDirectory();
  if (!localChange) estado.tentativa = 0;
  painelUso.atualizar(mundo,estado.desconectado);
  archive.update(mundo);
  tools.update(mundo);
  if (mundo.modo==="projects") {
    el("proximo").querySelector("span").textContent="Sources";
    el("travel-kind").querySelector('[value="environment"]').textContent="Sources";
  }
  const noProviders = isSessionView(mundo) && !mundo.provedores.length;
  el("atalhos").querySelector('[data-destino="catalogo"]').hidden = noProviders;
  const kind = el("travel-kind");
  kind.querySelector('[value="provider"]').hidden = noProviders;
  if (noProviders && kind.value === "provider") {
    kind.selectedIndex = 0;
    kind.dispatchEvent(new Event("change"));
  }
  if (painelDaTela.aberta()) {
    const room = mundo.salas.find((s) => s.id === painelDaTela.sala() && !s.arquivada);
    if (!room && capabilitiesFor(mundo).isolated) painelDaTela.fechar();
    else {
      updateScreenLink(room);
      if (embedded) painelDaTela.refresh();
    }
  }
  // O registro ("Recent activity") vai logo depois da sua mesa, à vista sem rolar a lista.
  const texto = desenharLista(el("lista"), mundo, { atual: estado.atual, registro: el("registro").closest("section") });
  el("resumo").textContent = mundo.loadingLinked ? T.loadingLinked : texto.titulo;
  const current = estado.atual && noAndar(mundo).find((s) => s.id === estado.atual);
  if (!current) estado.atual = null;
  else estado.andar = current.projeto;
  // O andar mostrado só muda quando você muda: um pedido novo em outro andar aparece na fila, não puxa a vista.
  if (estado.rack && !mundo.provedores.some((p) => p.id === estado.rack.provedor)) estado.rack = null;
  if (estado.emptyEnvironment && !mundo.ambientes.some((a) => a.id === estado.emptyEnvironment)) estado.emptyEnvironment = null;
  if (estado.andar !== estado.pinnedFloor) estado.pinnedFloor = null;
  if (!estado.emptyEnvironment && !estado.rack?.semProjeto && !mundo.projetos.some((p) => p.id === estado.andar && (p.salas > 0 || estado.rack || estado.pinnedFloor))) {
    estado.rack = null;
    estado.andar = andarEmFoco(mundo, estado.atual);
  }
  aviso(estado.desconectado ? T.semServidor : semLeitura(mundo) ?? estado.erroDaCena);
  desenharAndares();
  // Quem usa leitor de tela ouve só o que é com ele: um pedido que entrou na fila.
  if (antes && !antes.loadingLinked) {
    const velhos = new Set(antes.fila.map((f) => f.sala));
    const novos = mundo.fila.filter((f) => !velhos.has(f.sala));
    if (novos.length) el("anuncio").textContent = novos.map((f) => T.novoPedido(T.pedido[f.tipo] ?? T.pedidoDesconhecido, mundo.salas.find((s) => s.id === f.sala)?.nome)).join(". ");
  }
  // Um favorito pode abrir direto no saldo ou na atividade. A reconexão nunca
  // reabre um painel que a pessoa já fechou.
  if (!antes && parametros.get("view") === "archive") archive.show();
  if (!antes && parametros.get("view") === "tools") tools.open();
  if (!antes && ["usage", "running"].includes(parametros.get("view"))) {
    painelUso.mostrar(null, null, { atividade: parametros.get("view") === "running" });
  }
  // Com o relógio manual (filme), quem diz a hora da cena é quem a desenha.
  chamarCena((c) => c.mostrar(mundoDaVista(mundo), mudancas, estado.andar, estado.relogioManual ? { eventos, agora: estado.agoraManual } : { eventos }));
  resumeArrival();
  // Resolve the location action against the same provider list as the map.
  atualizarTopo();
}

function ligarFluxo() {
  if (firstLaunch || estado.fluxo || (document.hidden && (!embedded || estado.mundo))) return;
  estado.ligouEm ??= Math.round(performance.now());
  // Reconectar é como abrir a página: o mundo que chega primeiro não faz ninguém andar.
  estado.semEventos = true;
  function desconectar() {
    if (estado.desconectado) return;
    estado.desconectado = true;
    refreshDirectory();
    if (estado.mundo) chamarCena((c) => c.mostrar(mundoDaVista(estado.mundo), [], estado.andar));
    estado.semEventos = true;
    painelUso.atualizar(estado.mundo, true);
    atualizarTopo();
  }
  if (embedded) {
    const close = embedded.subscribe((notice) => receber(structuredClone(notice)), () => {
      desconectar();
      updateScreenLink(null);
      archive.update(estado.mundo);
      aviso(embedded.staleMessage);
    });
    estado.fluxo = { close };
    return;
  }
  const fluxo = new EventSource(sourcePath("/eventos"));
  estado.fluxo = fluxo;
  function reabrir() {
    desligarFluxo();
    const tentativa = estado.tentativa ?? 0;
    estado.tentativa = Math.min(tentativa + 1, 5);
    estado.retomar = setTimeout(ligarFluxo, Math.min(30000, 1000 * 2 ** tentativa));
  }
  // O servidor envia um sinal a cada 25 s mesmo quando ninguém se mexe.
  // Duas perdas seguidas mais uma folga cobrem conexões que nunca disparam onerror.
  function sinal() {
    if (estado.fluxo !== fluxo) return;
    clearTimeout(estado.semSinal);
    estado.semSinal = setTimeout(() => {
      if (estado.fluxo !== fluxo || fluxo.readyState === EventSource.CLOSED) return;
      desconectar();
      aviso(T.semServidor);
      reabrir();
    }, 65000);
  }
  sinal();
  fluxo.addEventListener("sinal", sinal);
  fluxo.addEventListener("local", (e) => {
    // During reconnection retain the user's selected remote room and filters.
    if (estado.fluxo !== fluxo || estado.mundo) return;
    sinal();
    receber(JSON.parse(e.data));
  });
  fluxo.addEventListener("mundo", (e) => {
    if (estado.fluxo !== fluxo) return;
    sinal();
    receber(JSON.parse(e.data));
  });
  fluxo.addEventListener("falha", (e) => {
    if (estado.fluxo !== fluxo) return;
    sinal();
    desconectar();
    aviso(T.falhaNaFonte(JSON.parse(e.data).erro));
  });
  fluxo.onerror = async () => {
    if (estado.fluxo !== fluxo) return;
    desconectar();
    if (!estado.mundo) aviso(T.semServidor);
    // O EventSource já retoma erros transitórios de transporte.
    if (fluxo.readyState === EventSource.CLOSED && !estado.mundo && parametros.has("tool")) {
      // EventSource doesn't expose the HTTP status. A temporary proxy error
      // must not replace a valid bookmark with a different tool.
      let catalog;
      try {
        const response = await fetch("/tools.json", { cache: "no-store", signal: AbortSignal.timeout(6000) });
        if (response.ok) catalog = await response.json();
      } catch { /* A failed status check is transient too. */ }
      if (estado.fluxo !== fluxo || estado.mundo) return;
      const ids = parametros.getAll("tool");
      if (!Array.isArray(catalog?.tools) ||
          (ids.length === 1 && catalog.tools.some(t => t.id === ids[0] && t.state !== "disabled"))) return reabrir();
      desligarFluxo();
      const problem = "This tool is unavailable. Choose a tool enabled on this host.";
      aviso(problem);
      function recover() {
        if (estado.mundo || estado.fluxo) return;
        const blocker = document.querySelector("dialog[open]");
        if (blocker) blocker.addEventListener("close", recover, { once: true });
        else tools.open(problem, catalog);
      }
      recover();
      return;
    }
    if (fluxo.readyState === EventSource.CLOSED) reabrir();
  };
}
function desligarFluxo() {
  clearTimeout(estado.retomar);
  clearTimeout(estado.semSinal);
  estado.fluxo?.close();
  estado.fluxo = null;
}

document.addEventListener("visibilitychange", () => {
  if (embedded || new URLSearchParams(location.search).has("conferir")) return;
  if (document.visibilityState === "hidden") desligarFluxo();
  else ligarFluxo();
});
// Switching sources navigates to a new document. Adapt the T3-only affordances
// once on the first local read, preserving focus during subsequent updates.
function describeLocalTool(world) {
  const tool = toolFor(world);
  const { isolated, requests } = capabilitiesFor(world);
  const button = el("proximo");
  if (!requests) {
    button.removeAttribute("aria-keyshortcuts");
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-controls", "tool-picker");
    button.setAttribute("aria-label", "Switch tool");
    button.title = "Switch tool";
    button.querySelector("span").textContent = "Switch tool";
    button.querySelector("kbd").hidden = true;
    button.querySelector("path").setAttribute("d", "M4 7h16l-4-4M20 17H4l4 4");
  }
  if (world.modo==="projects") {
    button.setAttribute("aria-controls","agent-board");
    button.setAttribute("aria-label","Sources");
    button.title="Sources";
    button.querySelector("span").textContent="Sources";
    button.querySelector("path").setAttribute("d","M5 19v-2a5 5 0 0 1 10 0v2M13 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0M17 5a3 3 0 0 1 0 6M17 13q4 1 4 6");
  }
  el("atalhos").querySelector('[data-destino="mesa"]').textContent = "Source";
  el("atalhos").querySelector('[data-destino="salas"]').textContent = "Sessions";
  const kind = el("travel-kind");
  kind.querySelector('[value="request"]').hidden = !requests;
  kind.querySelector('[value="thread"]').textContent = "Sessions";
  kind.querySelector('[value="archive"]').textContent = "History";
  el("guide-source").hidden = false;
  const gameGuide = !!el("guia-passos").dataset.gameplay;
  el("guia-passos").hidden = !gameGuide;
  el("guide-choose").hidden = isolated;
  el("guide-switch").hidden = isolated;
  if (isolated) {
    for (const legend of ["legenda", "guia-estados"]) {
      // Settled rooms are an internal lifecycle of the live reader.
      el(legend).querySelector('[data-estado="encerrada"]')?.parentElement?.remove();
    }
  }
  descrever(el("guide-source"), world.modo==="projects" ? [
    [tool.name,tool.reads+"."],
    ["Sources","Choose an app, then a project and harness. All sources counts each verified native session once. A shared session can appear in both apps."],
    ["Tools","Available here applies to one session. Observed shows sampled calls. Configured integrations may be disabled."],
    ["Saved","No recent activity signal. Open History for sessions outside the map."],
  ] : isolated ? [
    [tool.name, "Read-only workspace. The host chooses which sessions, requests and limits to share."],
    ["Requests", "Press N to find a request. Answer it in the original tool."],
    ["History", "Open History to browse sessions the host marked as archived."],
    ["Usage", "Data centers show only the limits and processing rates reported by the host."],
  ] : [
    [tool.name, tool.reads + ". Campus reads local metadata from the session index."],
    ["Explore", "Each project has its own floor. Open a screen to check session details, write a prompt or copy a resume command."],
    ["History", "Find older sessions and projects outside the map. Only entries marked archived were archived in the original tool."],
    ["Activity", "Only explicit activity signals count as running. Session files do not provide account limits."],
  ]);
  for (const id of gameGuide ? ["teclas"] : ["teclas", "guia-teclas"]) {
    el(id).textContent = "Use the arrow keys to navigate the list. Press / to find a destination or ? for this guide.";
  }
}
el("proximo").addEventListener("click", () => capabilitiesFor(estado.mundo).requests ? proximoPedido(true) : estado.mundo?.modo==="projects" ? agents.open() : tools.open());
el("voltar-campus")?.addEventListener("click", () => {
  if (mode !== "isometric") return switchMode("isometric");
  if (!chamarCena((c) => c.irPara?.({ nivel: "campus" }))) return;
  estado.rack = null;
  atualizarTopo();
  // O botão fica desabilitado já no campus: o foco vai ao canvas em vez de cair no body.
  if (document.activeElement === el("voltar-campus")) el("tela")?.focus();
});
opcoesPisos.addEventListener("click", (evento) => {
  const botao = evento.target.closest("button[data-andar]");
  if (!botao) return;
  const naFicha = pisos.open;
  if (naFicha) pisos.close();
  entrarNoAndar(botao);
  if (naFicha) revelarCena();
});
document.addEventListener("keydown", (evento) => {
  if (evento.defaultPrevented || evento.isComposing) return;
  const guia = evento.key === "?";
  const find = evento.key === "/";
  const browse = evento.key.toLowerCase() === "a";
  if (evento.key.toLowerCase() === "n" && !capabilitiesFor(estado.mundo).requests) return;
  if (browse && mode !== "isometric" && estado.cena && [el("tela"), document.body].includes(evento.target)) return;
  if ((!find && !guia && !browse && evento.key.toLowerCase() !== "n") || evento.ctrlKey || evento.metaKey || evento.altKey) return;
  if (document.querySelector("dialog[open]") || ((guia || find) && evento.repeat)) return;
  const alvo = evento.target;
  const digitando = alvo?.closest?.("textarea, select, [contenteditable]") || (alvo?.tagName === "INPUT" && !["checkbox", "radio", "button", "submit", "reset"].includes(alvo.type));
  if (digitando) return;
  evento.preventDefault();
  if (find) el("find").click();
  else if (guia) el("abrir-guia").click();
  else if (browse) archive.show();
  else proximoPedido();
});
ligarTeclas(el("lista"), (id) => focar(id), { aoAnunciar: (texto, nivel) => anunciarNivel(texto, nivel === "arquivo" ? "predio" : nivel), aoSubir: subirNaLista });

// --- Marco 4: o campus na lista e a região que anuncia o nível -------------------------------------------

/**
 * A região viva da página (`#anuncio`, a única "polite" fora do registro) diz o nível e o objeto em foco:
 * "Campus · 3 buildings · Building …", "Floor … in …", "Thread …". Com o foco na lista, quem fala é a lista
 * (o item que recebeu o foco); fora dela (canvas, clique), a cena, pelo evento `campus:nivel`. Uma espera
 * curta junta as setas seguidas numa frase só. `data-nivel` guarda o nível dito (para as provas).
 */
let anuncioPendente = null;
function anunciarNivel(texto, nivel) {
  if (!texto) return;
  clearTimeout(anuncioPendente);
  anuncioPendente = setTimeout(() => {
    el("anuncio").dataset.nivel = nivel ?? "";
    el("anuncio").textContent = texto;
  }, 150);
}
document.addEventListener("campus:nivel", (evento) => {
  atualizarTopo();
  if (el("lista").contains(document.activeElement)) return;
  anunciarNivel(evento.detail?.rotulo, evento.detail?.nivel);
});

/** A list selection goes to the first floor, or stays on the map if there is none. */
function entrarNoPredio(botao) {
  const id = botao.dataset.predio;
  const primeiro = el("lista").querySelector(`button[data-andar][data-ambiente="${CSS.escape(id)}"]`);
  visitLocation(id);
  if (primeiro) {
    primeiro.focus();
    primeiro.scrollIntoView({ block: "nearest", inline: "nearest" });
  } else {
    const amb = estado.mundo?.ambientes.find((a) => a.id === id);
    const detalhe = amb && !amb.alcancavel ? T.campus.fora(amb.vinculo?.erro) : amb?.conversasLidas === false && !amb.local ? T.campus.naoLidas : T.campus.empty;
    anunciarNivel(T.campus.anuncioPredio(amb?.nome ?? id, detalhe), "predio");
    if (estado.cena && !estado.suspensa && !el("uso").open && matchMedia("(max-width: 760px)").matches) revelarCena();
  }
}

/** Enter (ou clique) num andar da lista: a cena mostra este andar inteiro; o foco fica no botão do andar. */
function entrarNoAndar(botao) {
  visitLocation(botao.dataset.ambiente, botao.dataset.andar);
  anunciarNivel(botao.dataset.anuncio, "predio");
}

/** Esc na lista levou o foco ao item de cima: a câmera sobe junto (ao andar inteiro, ao campus). */
function subirNaLista(alvo) {
  if (alvo.dataset.nav === "predio") chamarCena((c) => c.irPara?.({ nivel: "predio", id: alvo.dataset.ambiente }));
  else if (alvo.dataset.nav === "campus") chamarCena((c) => c.irPara?.({ nivel: "campus" }));
}

el("atalhos").addEventListener("click", (evento) => {
  const id = evento.target.closest("button")?.dataset.destino;
  const titulo = el(`secao-${id}`);
  if (!titulo) return;
  titulo.focus({ preventScroll: true });
  titulo.scrollIntoView({ block: "start" });
});

function verProvedor(provedor, idModelo, salaAtiva, ambienteDoFiltro, reveal = true) {
  const m = estado.mundo;
  const p = m.provedores.find((x) => x.id === provedor);
  if (!p) return;
  const maquina = p.ambiente ?? ambienteDoFiltro;
  const andares = m.projetos.filter((q) => !maquina || q.ambiente === maquina);
  const escolha = el("lista").querySelector(`select[data-modelos="${CSS.escape(provedor)}"]`);
  if (idModelo && escolha && [...escolha.options].some((o) => o.value === idModelo)) {
    escolha.value = idModelo;
    exibirOpcao(escolha);
  }
  const modelo = idModelo ?? escolha?.value ?? null;
  // O mesmo modelo pode ocupar vários andares. Seguir a tarefa que originou o
  // clique, mesmo quando outra sala ociosa aparece primeiro no catálogo.
  const candidatas = noAndar(m).filter((s) => (!maquina || s.ambiente === maquina)
    && [s, ...(s.estagiarios ?? [])].some((t) => t.provedor === provedor && t.modelo === modelo));
  const sala = candidatas.find((s) => s.id === salaAtiva) ?? candidatas[0];
  const andar = andares.find((q) => q.id === sala?.projeto) ?? andares.find((q) => q.id === estado.andar)
    ?? andares.find((q) => q.salas) ?? andares[0];
  if (!estado.cena || estado.suspensa) return painelUso.mostrar(provedor, modelo);
  const ambiente = maquina ?? andar?.ambiente ?? m.ambientes.find((a) => a.local)?.id;
  if (andar) irAoAndar(andar.id);
  else if (!ambiente) return;
  estado.emptyEnvironment = null;
  estado.rack = { provedor, ambiente, modelo, semProjeto: !andar, nome: escolha?.value === modelo ? escolha.selectedOptions[0]?.textContent : modelo };
  aviso(semLeitura(m) ?? estado.erroDaCena);
  if (!andar) {
    estado.andar = `servidores:${ambiente}`;
    chamarCena((c) => c.mostrar(mundoDaVista(m), [], estado.andar));
  }
  desenharAndares();
  if (!chamarCena((c) => c.verProvedor(provedor, modelo))) return;
  estado.atual = null;
  marcarAtual(el("lista"), null);
  atualizarTopo();
  anunciarNivel(el("onde").textContent, "predio");
  if (reveal) revelarCena();
}
function revelarCena() {
  indicarControle(null);
  const tela = el("tela");
  tela.focus({ preventScroll: true });
  if (!matchMedia("(max-width: 760px)").matches) return;
  // Ao chegar dos provedores, manter à vista também o nome do prédio
  // e o menu de câmera sempre que a cena inteira couber abaixo deles.
  if (tela.getBoundingClientRect().bottom + scrollY <= innerHeight + 1) window.scrollTo(0, 0);
  else tela.scrollIntoView({ block: "center" });
}
el("lista").addEventListener("click", (evento) => {
  const browse = evento.target.closest?.("[data-open-archive]");
  if (browse) return archive.show(browse.dataset.openArchive);
  const sala = evento.target.closest?.("a[data-sala][href='#']");
  if (sala) {
    evento.preventDefault();
    if (sala.dataset.estado === "precisa-de-voce") return openRequest(sala.dataset.sala);
    focar(sala.dataset.sala);
    if (estado.cena && !estado.suspensa) revelarCena();
    else el("localizar").click();
    return;
  }
  const uso = evento.target.closest?.("button[data-uso]");
  if (uso) return painelUso.mostrar(uso.dataset.uso || null, uso.closest("li")?.querySelector("select")?.value);
  const rack = evento.target.closest?.("button[data-rack]");
  if (rack) return verProvedor(rack.dataset.rack);
  const predio = evento.target.closest?.("button[data-predio]");
  if (predio) return entrarNoPredio(predio);
  const andar = evento.target.closest?.("button[data-andar]");
  if (andar) return entrarNoAndar(andar);
});

// A chave começa com o que a cena vai usar (`leveInicial`, declarada mais abaixo: depois de o módulo terminar).
queueMicrotask(() => (el("leve").checked = leveInicial()));
// A chave do modo leve no topo: a cena obedece; o escolhido fica guardado neste navegador (a cena lê ao abrir).
el("leve").addEventListener("change", () => {
  chamarCena((c) => c.definirLeve?.(el("leve").checked));
  try {
    (embedded?.storage ?? localStorage).setItem(CHAVE_DO_LEVE, el("leve").checked ? "1" : "0");
  } catch {
    /* armazenamento bloqueado: vale só nesta página */
  }
});
for (const radio of document.querySelectorAll('input[name="movimento"]')) {
  radio.checked = radio.value === estado.movimento;
  radio.addEventListener("change", () => {
    if (!radio.checked) return;
    estado.movimento = radio.value;
    try {
      (embedded?.storage ?? localStorage).setItem(CHAVE_DO_MOVIMENTO, radio.value);
    } catch {
      /* armazenamento bloqueado: vale só nesta página */
    }
    chamarCena((c) => c.definirMovimento(radio.value));
  });
}

// O painel da tela do computador (pagina/tela.js). Ele cobre a cena: aberto, a cena para o laço; ao
// fechar (botão, Esc, clique fora), ela redesenha e volta a animar, e o foco volta a quem abriu.
const agents = agentPanel({
  chooseSource, history: (id,term,harness)=>archive.show(id,term,harness),
  visit: project => visitLocation(project.ambiente,project.id),
  focus: id => { escolherNoDesenho(id); if (matchMedia("(max-width: 760px)").matches) window.scrollTo(0,0); },
  cover: covered => chamarCena(c=>c.cobrir(covered || !!document.querySelector("dialog[open]"))),
});
const archive = createArchive((covered) => chamarCena((c) => c.cobrir(covered)), embedded);
const tools = toolPicker((covered) => chamarCena((c) => c.cobrir(covered || !!document.querySelector("dialog[open]"))));
el("guide-choose").addEventListener("click", () => {
  el("guia").close();
  tools.open();
});
// The destination belongs to the validated thread directory. Never turn
// links inside a message, question or tool response into a navigation action.
const screenActions = document.createElement("div");
function updateScreenLink(room) {
  if (embedded?.staleMessage) {
    const notice = document.createElement("p");
    notice.className = "tl-no-link";
    notice.setAttribute("role", "status");
    notice.textContent = embedded.staleMessage;
    screenActions.replaceChildren(notice);
    return;
  }
  if (embedded?.openSession && room) {
    const id = room.pedido?.de ?? room.id;
    let button = screenActions.firstElementChild;
    if (button?.dataset.session !== id) {
      button = document.createElement("button");
      button.type = "button";
      button.className = "tl-request";
      button.dataset.session = id;
      button.addEventListener("click", () => {
        if (button.isConnected && painelDaTela.aberta()) embedded.openSession(id);
      });
      screenActions.replaceChildren(button);
    }
    const action = room.pedido ? "Open request" : "Open session";
    button.textContent = action + " in " + estado.mundo.sourceName;
    return;
  }
  const url = room?.pedido && threadLink(requestDestination(room));
  if (!room?.pedido || capabilitiesFor(estado.mundo).isolated) return screenActions.replaceChildren();
  if (!url) {
    const message = room.pedido.de ? T.noChildLink : T.noChatLink;
    if (screenActions.textContent !== message) {
      const info = document.createElement("p");
      info.className = "tl-no-link";
      info.textContent = message;
      screenActions.replaceChildren(info);
    }
    return;
  }
  if (screenActions.firstElementChild?.href === url) return;
  const link = conversationLink(url, room.nome);
  link.className = "tl-request";
  link.textContent = T.openRequest + " ↗";
  screenActions.replaceChildren(link);
}
const painelDaTela = criarTela({
  compose: parametros.get("tool") !== "snapshot" && !inventory?.singleSource,
  readSession: embedded?.screen, actions: screenActions, projectScreen: data=>sourceScreen(estado.mundo,data),
  aoFechar: () => estado.cena?.cobrir(painelUso.aberto()),
});
const painelUso = criarPainelDeUso({
  aoCobrir: (coberto) => {
    chamarCena((c) => c.cobrir(coberto || painelDaTela.aberta()));
    // A resposta inteira já chega por /eventos. Pedir só uma revalidação
    // local ao abrir o painel na sessão viva. O fluxo continua se falhar.
    if (coberto && estado.mundo?.modo === "t3" && estado.fluxo?.readyState === EventSource.OPEN) {
      fetch(sourcePath("/mundo"), { method: "HEAD", cache: "no-store" }).catch(() => {});
    }
  },
  aoVerRack: verProvedor,
  aoVerSala: (id) => {
    if (isSessionView(estado.mundo)) return abrirTela(id);
    const desenhando = estado.cena && !estado.suspensa;
    focar(id, { rolar: !desenhando });
    if (desenhando) revelarCena();
  },
  temCena: () => Boolean(estado.cena && !estado.suspensa),
});

const travel = travelPanel(el("travel"), (covered) => {
  chamarCena((c) => c.cobrir(covered || !!document.querySelector("dialog[open]")));
}, (title, id) => identificarCentro(title, estado.mundo.provedores.find((p) => p.id === id)));
// Walking or piloting into range updates the text selection without moving
// the camera again. Opening a screen or a source link still requires input.
function onApproach(place) {
  if (place?.room) {
    if (estado.atual !== place.room) selecionar(place.room);
    return;
  }
  const provider = place?.provider;
  if (!estado.atual && (estado.rack?.provedor ?? null) === (provider ?? null)) {
    if (provider && place.environment && estado.rack.ambiente !== place.environment) {
      estado.rack.ambiente = place.environment;
      atualizarTopo();
    }
    return;
  }
  if (estado.rack?.semProjeto && !provider) {
    estado.emptyEnvironment = estado.rack.ambiente;
    estado.andar = null;
  }
  estado.atual = null;
  estado.rack = provider ? { provedor: provider, ambiente: place.environment } : null;
  marcarAtual(el("lista"), null);
  atualizarTopo();
  desenharAndares();
}
const actions = {
  onApproach,
  travel, visitLocation, aoEscolher: escolherNoDesenho, visitProvider: verProvedor, openRequest,
  openArchive: archive.show, aoAbrirTela: abrirTela, aoVerUso: painelUso.mostrar, aoMarcar: selecionar,
  aoEntrarNoPredio: (_environment, floor) => floor && irAoAndar(floor), aoIrAoAndar: irAoAndar,
};
function mapDirectory() {
  const world = estado.desconectado ? { ...estado.mundo, disconnected: true } : estado.mundo;
  return workspaceDirectory(world, actions).destinations;
}
function refreshDirectory() {
  if (travel.active === "map") travel.update(mapDirectory());
}
el("find").addEventListener("click", () => {
  if (!estado.mundo || document.querySelector("dialog[open]")) return;
  if (estado.cena?.find && !estado.suspensa) return chamarCena((c) => c.find());
  travel.open({
    owner: "map", title: "Destinations", places: mapDirectory(),
    prompt: "Search by name, environment or project.",
    go(id) {
      const place = mapDirectory().get(id);
      if (!place) return;
      if (place.kind === "archive" || place.kind === "usage") return place.activate();
      if (!estado.cena || estado.suspensa) {
        if (place.room) return abrirTela(place.room);
        if (place.activate) return place.activate();
        place.arrive?.();
        return el("localizar").click();
      }
      place.arrive?.();
      revelarCena();
    },
  });
});

// A lista continua ao vivo mesmo quando o navegador libera os recursos 3D.
function aoSuspender(suspensa) {
  estado.suspensa = suspensa;
  el("tela").inert = suspensa;
  painelUso.atualizar(estado.mundo, estado.desconectado);
  aviso(estado.desconectado ? (embedded?.staleMessage ?? T.semServidor) : estado.mundo && semLeitura(estado.mundo));
}

/** Abre a tela do computador de uma sala: pelo clique no monitor (a cena já levou a câmera) ou pela lista. */
function abrirTela(id) {
  const sala = noAndar(estado.mundo).find((s) => s.id === id);
  if (!sala) return;
  // Abrir a tela escolhe a sala (topo e lista); a câmera já está nela.
  if (estado.atual !== id) selecionar(id);
  estado.cena?.cobrir(true);
  updateScreenLink(sala);
  const tool = toolFor(estado.mundo)?.name ?? "Campus";
  const host = estado.mundo.ambientes.find((item) => item.id === sala.ambiente)?.nome;
  const project = estado.mundo.projetos.find((item) => item.id === sala.projeto)?.nome;
  const label = [...new Set([tool, host, project, sala.nome].filter(Boolean))].join(" / ");
  painelDaTela.abrir(id, { nome: sala.nome, tool, label });
  document.dispatchEvent(new CustomEvent("campus:abrir-tela", { detail: { sala: id, nome: sala.nome } }));
}

// O botão "Screen" de cada sala na lista: a câmera vai até o monitor (se a sala está no andar mostrado)
// e o painel abre; sem cena, ou com a sala em outro andar, o painel abre direto.
el("lista").addEventListener("click", (evento) => {
  const botao = evento.target.closest?.("[data-abrir-tela]");
  if (!botao) return;
  const id = botao.dataset.abrirTela;
  const sala = noAndar(estado.mundo).find((s) => s.id === id);
  if (!sala) return;
  // Sala de outro andar: a cena troca de andar antes de ir até o monitor.
  if (sala.projeto !== estado.andar || estado.cena?.nivel().campus) chamarCena((c) => c.focar(id));
  selecionar(id);
  if (!chamarCena((c) => c.abrirTela(id))) abrirTela(id);
});

/**
 * O que a URL força no desenho: `?serrilhado` (sem MSAA) ou `?suave` (com MSAA), `?ritmo=8` (quadros/s).
 * Sem isso, a cena escolhe pelo renderizador: GL de software sem MSAA e a 8, placa de vídeo com MSAA e a 12.
 */
function perfilDaUrl() {
  const ritmo = Number(parametros.get("ritmo"));
  return {
    antialias: parametros.has("serrilhado") ? false : parametros.has("suave") ? true : undefined,
    ritmo: ritmo > 0 ? ritmo : undefined,
  };
}

/**
 * Modo leve (marco 4, decisão 5): `?leve=1` ou `?leve=0` mandam; senão, o guardado neste navegador; senão, liga
 * sozinho com `prefers-reduced-data`, tela estreita (< 600 px) ou pouco núcleo (`hardwareConcurrency` ≤ 4).
 */
const CHAVE_DO_LEVE = "campus.leve";
function leveInicial() {
  const light = parametros.get("light");
  if (light === "1" || light === "0") return light === "1";
  const daUrl = parametros.get("leve");
  if (daUrl === "1" || daUrl === "0") return daUrl === "1";
  try {
    const guardado = (embedded?.storage ?? localStorage).getItem(CHAVE_DO_LEVE);
    if (guardado === "1" || guardado === "0") return guardado === "1";
  } catch {
    /* armazenamento bloqueado: vale o automático */
  }
  return Boolean(globalThis.matchMedia?.("(prefers-reduced-data: reduce)").matches || globalThis.matchMedia?.("(max-width: 599px)").matches || (navigator.hardwareConcurrency ?? 8) <= 4);
}

/** O navegador consegue abrir um contexto WebGL? (Aceleração gráfica desligada costuma ser o motivo do não.) */
function temWebGL() {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

// A cena 3D é opcional: se o navegador não tiver WebGL, ou o pacote de conteúdo não carregar, a lista continua
// valendo sozinha (o aviso diz o porquê).
// (Na prova do recorte a página não abre a cena dela: a prova abre as duas que compara.)
let openingScene;
if (!firstLaunch && !parametros.has("provar")) openingScene = import("./carregar-pacote.js").then((m) => m.cenaComPacote(mode, navigate))
  .then(({ criarCena }) => {
    // ?soltas desenha as placas uma a uma, como na prova do estilo: serve para comparar com a cena juntada.
    // Marco 4: entrar num prédio que não é o do andar mostrado pede um andar dele; as setas trocam de andar.
    estado.cena = criarCena(el("tela"), { ...actions, aoErro: falharCena, aoSuspender, leve: leveInicial(), soltas: parametros.has("soltas"), modo: estado.movimento, ...perfilDaUrl(), relogioManual: estado.relogioManual });
    window.campus = { cena: estado.cena, estado, receber, focar, painel: painelDaTela };
    painelUso.atualizar(estado.mundo, estado.desconectado);
    if (document.querySelector("dialog[open]")) estado.cena.cobrir(true);
    if (estado.mundo) chamarCena((c) => c.mostrar(mundoDaVista(estado.mundo), [{ tipo: "tudo" }], estado.andar));
    resumeArrival();
    atualizarTopo();
  })
  .catch((erro) => {
    // Sem WebGL, o motivo provável e a saída; qualquer outro erro (ex.: pacote quebrado) fica visível no aviso
    // mesmo depois que o mundo chega e preenche a lista em texto.
    window.campus = { cena: null, estado, receber, focar, painel: painelDaTela };
    falharCena(erro);
  });

// Modo de conferência (?conferir): usado pela captura sem janela. Lê o mundo uma vez, sem fluxo, e
// publica na página o que a cena mediu logo depois de desenhar e alguns segundos mais tarde, parada.
if (firstLaunch) {
  tools.open("", inventory);
} else if (parametros.get("provar") === "recorte") {
  // Prova do recorte (provas/app/recorte.mjs): lê o mundo uma vez e compara as duas cenas da prova.
  (async () => {
    let saida;
    try {
      const mundo = await (await fetch(sourcePath("/mundo"))).json();
      const { provarRecorte } = await import("./prova-recorte.js");
      // `estragar` esquece a caixa de antes de quem se mexe; `estragar=pulso` redesenha o pulso do cabo sem teste de profundidade; `estragar=sensor` esquece a caixa de antes das peças do sensor.
      saida = await provarRecorte({ mundo, estragar: ["pulso", "sensor", "arquivo", "campus", "foco", "ancora"].includes(parametros.get("estragar")) ? parametros.get("estragar") : parametros.has("estragar"), ...perfilDaUrl() });
    } catch (erro) {
      saida = { erro: String(erro.stack ?? erro) };
    }
    document.body.append(Object.assign(document.createElement("pre"), { id: "prova-recorte", hidden: true, textContent: JSON.stringify(saida) }));
  })();
} else if (parametros.get("provar") === "ordem") {
  // Prova da ordem das placas juntadas (provas/app/ordem.mjs).
  (async () => {
    let saida;
    try {
      const { provarOrdem } = await import("./prova-ordem.js");
      saida = provarOrdem({ inverter: parametros.has("estragar") });
    } catch (erro) {
      saida = { erro: String(erro.stack ?? erro) };
    }
    document.body.append(Object.assign(document.createElement("pre"), { id: "prova-ordem", hidden: true, textContent: JSON.stringify(saida) }));
  })();
} else if (parametros.has("medir")) {
  // Mede em tempo real o custo de remontar cada andar (é o que a troca de modelo repete).
  ligarFluxo();
  setTimeout(() => {
    const cena = window.campus?.cena;
    const saida = andares(estado.mundo).andares.map((a) => {
      irAoAndar(a.id);
      const tempos = Array.from({ length: 8 }, () => cena.cronometrar());
      const meio = (chave) => tempos.map((t) => t[chave]).sort((x, y) => x - y)[4];
      return { andar: a.nome, salas: a.salas, montarMs: Math.round(meio("montar")), girarLetreiroMs: Math.round(meio("girar") * 100) / 100, desenharMs: Math.round(meio("desenhar")) };
    });
    document.body.append(Object.assign(document.createElement("pre"), { id: "medicao", hidden: true, textContent: JSON.stringify(saida) }));
  }, 4000);
} else if (parametros.has("conferir")) {
  const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  (async () => {
    const saida = { falhas: [] };
    try {
      receber({ mundo: await (await fetch(sourcePath("/mundo"))).json(), mudancas: [{ tipo: "tudo" }] });
      for (let i = 0; i < 100 && !window.campus; i++) await espera(50);
      const cena = window.campus?.cena;
      if (!cena) throw new Error(`the 3D scene did not open: ${el("aviso").textContent}`);
      saida.pacote = cena.pacote();
      // Depois de cada quadro que a prova desenha, a malha da gente tem de ser a de quem está na sala.
      saida.malha = { conferidas: 0, fora: [] };
      const desenharDaCena = cena.desenharJa;
      cena.desenharJa = (...argumentos) => {
        desenharDaCena(...argumentos);
        saida.malha.conferidas++;
        const fora = cena.malhaFora();
        if (fora.length && saida.malha.fora.length < 5) saida.malha.fora.push({ quadro: saida.malha.conferidas, movimento: cena.movimento(), salas: fora });
      };
      // O andar inteiro é desenhado primeiro: é o quadro mais pesado, e é ele que a prova de peso mede.
      for (let i = 0; i < 100 && cena.medidas().quadros < 1; i++) await espera(50);
      const todos = andares(estado.mundo).andares;
      if (parametros.has("andar")) irAoAndar(todos[Number(parametros.get("andar"))]?.id);
      if (parametros.has("sala")) focar(salasNoAndar(estado.mundo)[Number(parametros.get("sala"))]?.id);
      // Espera a cena assentar (um segundo inteiro sem quadro novo, até 10 s) antes de contar: com a máquina
      // ocupada, o último quadro da abertura chegava depois de uma espera fixa e a prova reprovava à toa.
      // O que ela pega continua igual: qualquer desenho que se repita com a cena parada.
      for (let i = 0, antes = -1; i < 10 && antes !== cena.medidas().quadros; i++) {
        antes = cena.medidas().quadros;
        await espera(1000);
      }
      saida.depoisDeDesenhar = cena.medidas();
      await espera(5000);
      saida.parada = cena.medidas();
      if (parametros.has("comparar")) {
        // Passa por todos os andares: o peso vale para o mais cheio, e a comparação com as placas soltas, para cada um.
        saida.porAndar = [];
        const inicial = estado.andar;
        for (const a of [...todos.filter((x) => x.id !== inicial), todos.find((x) => x.id === inicial)].filter(Boolean)) {
          // O quadro do andar novo é desenhado na hora: sem janela, o navegador às vezes leva segundos para dar o próximo.
          irAoAndar(a.id);
          cena.desenharJa();
          const medido = { nome: a.nome, salas: a.salas, chamadas: cena.medidas().chamadas, triangulos: cena.medidas().triangulos, comparacao: cena.compararComSoltas() };
          // A mesma comparação no meio de uma troca de modelo, antes e depois da metade da volta do letreiro.
          const sala = salasNoAndar(estado.mundo).find((s) => s.projeto === a.id && s.modelo);
          const outro = estado.mundo.provedores.flatMap((p) => p.modelos).find((m) => m.id !== sala?.modelo);
          if (sala && outro) medido.naTroca = [0.3, 0.7].map((fase) => ({ fase, ...cena.compararComSoltas({ troca: { sala: sala.id, de: outro.id }, fase }) }));
          saida.porAndar.push(medido);
        }
        saida.maior = cena.medidas();
        // Mudança que o andar não desenha (a carga de uma máquina): nenhuma montagem, nenhum quadro.
        // Mudança que ele desenha (o estado de uma sala): uma montagem.
        {
          const m0 = cena.medidas();
          const comCarga = { ...estado.mundo, ambientes: estado.mundo.ambientes.map((a, i) => (i ? a : { ...a, carga: { cpu: 0.987 } })) };
          cena.mostrar(comCarga, [{ tipo: "ambiente", id: comCarga.ambientes[0].id, o: "mudou", campos: ["carga"] }], estado.andar);
          await espera(300);
          const m1 = cena.medidas();
          const alvo = comCarga.salas.find((s) => s.projeto === estado.andar);
          const comEstado = { ...comCarga, salas: comCarga.salas.map((s) => (s.id === alvo.id ? { ...s, estado: s.estado === "erro" ? "concluido" : "erro" } : s)) };
          cena.mostrar(comEstado, [{ tipo: "sala", id: alvo.id, o: "mudou", campos: ["estado"] }], estado.andar);
          cena.desenharJa();
          const m2 = cena.medidas();
          cena.mostrar(estado.mundo, [{ tipo: "sala", id: alvo.id, o: "mudou", campos: ["estado"] }], estado.andar);
          cena.desenharJa();
          saida.mudancas = { semDesenho: { montagens: m1.montagens - m0.montagens, quadros: m1.quadros - m0.quadros }, comDesenho: { montagens: m2.montagens - m1.montagens, quadros: m2.quadros - m1.quadros } };
        }
        // Pinça de dois dedos no desenho: afastar os dedos aproxima, juntar afasta, e um dedo só não muda o zoom.
        {
          const tela = el("tela");
          const r = tela.getBoundingClientRect();
          const [cx, cy] = [r.left + r.width / 2, r.top + r.height / 2];
          const dedo = (tipo, id, x, y) => tela.dispatchEvent(new PointerEvent(tipo, { pointerId: id, pointerType: "touch", clientX: x, clientY: y, bubbles: true }));
          const z0 = cena.medidas().zoom;
          dedo("pointerdown", 91, cx - 40, cy);
          dedo("pointermove", 91, cx - 60, cy);
          const z1 = cena.medidas().zoom;
          dedo("pointerdown", 92, cx + 40, cy);
          dedo("pointermove", 91, cx - 160, cy);
          dedo("pointermove", 92, cx + 160, cy);
          const z2 = cena.medidas().zoom;
          dedo("pointermove", 91, cx - 50, cy);
          dedo("pointermove", 92, cx + 50, cy);
          const z3 = cena.medidas().zoom;
          dedo("pointerup", 91, cx - 50, cy);
          dedo("pointerup", 92, cx + 50, cy);
          saida.pinca = { umDedo: z1 / z0, abrir: z2 / z1, fechar: z3 / z2 };
          cena.verTudo();
          cena.desenharJa();
        }
        // Uma troca de modelo de verdade, do começo ao fim: o andar é remontado na chegada, na metade e no
        // fim (3 vezes), o resto dos quadros só gira o letreiro, e depois a cena volta a ficar parada.
        const sala = salasNoAndar(estado.mundo).find((s) => s.projeto === estado.andar && s.modelo);
        const outro = estado.mundo.provedores.flatMap((p) => p.modelos).find((m) => m.id !== sala.modelo);
        const trocado = { ...estado.mundo, salas: estado.mundo.salas.map((s) => (s.id === sala.id ? { ...s, modelo: outro.id, modeloAnterior: sala.modelo } : s)) };
        const antes = cena.medidas();
        // O relógio da prova é contado aqui, quadro a quadro (60 ms cada): sem janela, o do navegador anda aos saltos.
        const inicio = performance.now();
        cena.mostrar(trocado, [{ tipo: "sala", id: sala.id, o: "mudou", campos: ["modelo"], troca: { de: sala.modelo, para: outro.id } }], estado.andar);
        let noMeio = 0;
        for (let k = 1; k <= 40 && (k === 1 || cena.medidas().trocas); k++) {
          cena.desenharJa(inicio + k * 60);
          noMeio = Math.max(noMeio, cena.medidas().chamadas);
        }
        const fim = cena.medidas();
        await espera(1500);
        saida.troca = { naFila: estado.mundo.fila.some((f) => f.sala === sala.id), montagensDeSala: fim.montagensDeSala - antes.montagensDeSala, montagens: fim.montagens - antes.montagens, quadros: fim.quadros - antes.quadros, chamadasNoMeio: noMeio, trocasNoFim: fim.trocas, quadrosDepois: cena.medidas().quadros - fim.quadros };
      }
      // O título do andar (ambiente e projeto) cabe no quadro quando se vê o andar inteiro.
      cena.verTudo();
      cena.desenharJa();
      saida.enquadre = cena.caixasNaTela();
      // A placa de cada sala, medida no quadro: o andar inteiro (nível de longe) e cada sala de perto.
      {
        saida.legivel = { andar: cena.legibilidade(), salas: {} };
        for (const s of salasNoAndar(estado.mundo).filter((x) => x.projeto === estado.andar)) {
          cena.focar(s.id);
          cena.desenharJa(performance.now() + 3000, { inteiro: true });
          saida.legivel.salas[s.id] = cena.legibilidade().filter((l) => l.sala === s.id);
          (saida.destaques ??= []).push({ sala: s.id, ...cena.medidas().destaque });
        }
        cena.verTudo();
        cena.desenharJa(performance.now() + 3000, { inteiro: true });
      }
      // O destaque da sala escolhida, num relance: uma sala de cada fileira do andar passa pelos 7 estados
      // e, em cada um, o quadro de perto e o do andar inteiro são desenhados com e sem o destaque, e os
      // pixels comparados.
      {
        const doAndar = salasNoAndar(estado.mundo).filter((s) => s.projeto === estado.andar);
        // A da primeira coluna (parede da esquerda maciça) e, de cada fileira, uma de coluna de dentro (divisória de vidro).
        const alvos = [doAndar.find((s) => s.vaga === 0), doAndar.find((s) => s.vaga >= 2 && s.vaga % 2 === 0), doAndar.find((s) => s.vaga >= 2 && s.vaga % 2 === 1)].filter(Boolean);
        const ESTADOS = ["trabalhando", "precisa-de-voce", "erro", "concluido", "dormindo", "parado", "encerrada"];
        const movimento = cena.movimento();
        cena.definirMovimento("parado");
        saida.destaqueNosEstados = [];
        for (const alvo of alvos) for (const e of ESTADOS) {
          const mundo = { ...estado.mundo, salas: estado.mundo.salas.map((s) => (s.id === alvo.id ? { ...s, estado: e } : s)) };
          cena.mostrar(mundo, [{ tipo: "sala", id: alvo.id, o: "mudou", campos: ["estado"] }], estado.andar);
          cena.focar(alvo.id);
          cena.desenharJa(performance.now() + 3000, { inteiro: true });
          const perto = cena.compararDestaque();
          cena.verTudo();
          cena.desenharJa(performance.now() + 3000, { inteiro: true });
          const andar = cena.compararDestaque();
          saida.destaqueNosEstados.push({ estado: e, perto, andar });
        }
        // O peso com a sala escolhida também no andar mais cheio do mundo (na forma "cheia", o de 24 salas,
        // e não o último escolhido): a sala da primeira vaga passa pelos 7 estados, vista no andar inteiro.
        {
          const contagem = new Map();
          for (const s of salasNoAndar(estado.mundo)) contagem.set(s.projeto, (contagem.get(s.projeto) ?? 0) + 1);
          const [cheio, salas] = [...contagem].sort((a, b) => b[1] - a[1])[0];
          const alvo = salasNoAndar(estado.mundo).filter((s) => s.projeto === cheio).sort((a, b) => a.vaga - b.vaga)[0];
          saida.pesoNoAndarCheio = { andar: cheio, salas, maior: Math.max(...contagem.values()), medidas: [] };
          for (const e of ESTADOS) {
            const mundo = { ...estado.mundo, salas: estado.mundo.salas.map((s) => (s.id === alvo.id ? { ...s, estado: e } : s)) };
            cena.mostrar(mundo, [{ tipo: "sala", id: alvo.id, o: "mudou", campos: ["estado"] }], cheio);
            cena.focar(alvo.id);
            cena.verTudo();
            cena.desenharJa(performance.now() + 3000, { inteiro: true });
            const m = cena.compararDestaque();
            saida.pesoNoAndarCheio.medidas.push({ estado: e, sala: m.sala, chamadas: m.quadro.chamadas, triangulos: m.quadro.triangulos });
          }
        }
        cena.mostrar(estado.mundo, [{ tipo: "tudo" }], estado.andar);
        cena.definirMovimento(movimento);
        cena.desenharJa(performance.now() + 3000, { inteiro: true });
      }
      // O clique no monitor, com eventos de ponteiro de verdade no desenho, em cada sala do andar (focada e
      // no andar inteiro). O ponto clicado é um em que as telas aparecem de fato (achado pelos vértices das
      // telas na malha e pela linha de visão), não o que a caixa do monitor diz: o clique ali abre a tela da
      // sala certa depois do deslize, e o centro da caixa do monitor cai dentro da caixa das telas desenhadas.
      // Um clique no meio do piso da sala, fora do monitor, foca a sala e não abre nada.
      {
        const tela = el("tela");
        const caixa = tela.getBoundingClientRect();
        const clicar = ([x, y]) => {
          for (const tipo of ["pointerdown", "pointerup"]) tela.dispatchEvent(new PointerEvent(tipo, { pointerId: 81, pointerType: "mouse", isPrimary: true, clientX: caixa.left + x, clientY: caixa.top + y, bubbles: true }));
        };
        const abertas = [];
        const ouvir = (e) => abertas.push(e.detail.sala);
        document.addEventListener("campus:abrir-tela", ouvir);
        saida.clique = [];
        const salasDoAndar = salasNoAndar(estado.mundo).filter((x) => x.projeto === estado.andar);
        for (const vista of ["sala", "andar"]) {
          for (const s of salasDoAndar) {
            const preparar = () => {
              if (vista === "sala") cena.focar(s.id);
              else cena.verTudo();
              cena.desenharJa(performance.now() + 3000, { inteiro: true });
            };
            preparar();
            // Onde as telas aparecem no desenho (pela malha) e o centro do que se clica (pela caixa do monitor).
            const telas = cena.telasNaTela(s.id);
            const centro = cena.monitorNaTela(s.id);
            const ponto = telas?.visivel;
            abertas.length = 0;
            if (ponto) clicar(ponto);
            cena.desenharJa(performance.now() + 3000, { inteiro: true });
            const noMonitor = { abertas: [...abertas], painel: painelDaTela.aberta() };
            if (painelDaTela.aberta()) painelDaTela.fechar();
            preparar();
            estado.atual = null;
            abertas.length = 0;
            const fora = cena.meioDaSalaNaTela(s.id);
            const sobFora = cena.oQueHaEm(...fora);
            clicar(fora);
            cena.desenharJa(performance.now() + 3000, { inteiro: true });
            saida.clique.push({ sala: s.id, vista, ponto: ponto?.map(Math.round) ?? null, centro: centro.map(Math.round), caixaDasTelas: telas?.caixa.map(Math.round) ?? null, noMonitor, fora: { ponto: fora.map(Math.round), sob: sobFora, abertas: [...abertas], focou: estado.atual, painel: document.querySelector("dialog[open]")?.id ?? null } });
            // Se um clique caiu em outro diálogo, registrar a falha e isolar a próxima amostra.
            document.querySelector("dialog[open]")?.close();
          }
        }
        document.removeEventListener("campus:abrir-tela", ouvir);
        if (painelDaTela.aberta()) painelDaTela.fechar();
        cena.verTudo();
        cena.desenharJa(performance.now() + 3000, { inteiro: true });
      }
      // O relógio da animação: com gente trabalhando, só o modo "vivo" arma o laço (até 12 por segundo);
      // "eventos" e "parado", sem evento, não armam nem desenham nada; com a aba escondida, nada também.
      {
        // Sem janela, o navegador dá a página por escondida depois de uns segundos: aqui ela é dada por
        // visível (como uma aba à frente) e, no fim, por escondida, para os dois caminhos serem medidos.
        const visivel = (estado) => {
          Object.defineProperty(document, "visibilityState", { configurable: true, get: () => estado });
          document.dispatchEvent(new Event("visibilitychange"));
        };
        visivel("visible");
        const contar = async (modo) => {
          // Os passos armados contam desde antes do primeiro quadro (sem janela, o navegador não dá o
          // quadro seguinte sozinho); os quadros, depois dele.
          const a = cena.medidas();
          cena.definirMovimento(modo);
          cena.desenharJa();
          const a1 = cena.medidas();
          await espera(2000);
          const b = cena.medidas();
          return { armados: b.armados - a.armados, quadros: b.quadros - a1.quadros, laco: b.laco, gente: b.gente };
        };
        const trabalhando = salasNoAndar(estado.mundo).filter((s) => s.projeto === estado.andar && s.estado === "trabalhando").length;
        saida.movimento = { trabalhando, vivo: await contar("vivo"), eventos: await contar("eventos"), parado: await contar("parado") };
        if (parametros.has("comparar")) {
          // Em Live, o descanso e a comemoração continuam mais devagar.
          // Cada grupo recebe só os estados selecionados, sem subagentes.
          const soCom = (estados) => {
            let k = 0;
            const salas = estado.mundo.salas.map((s) => (s.projeto === estado.andar && !s.arquivada ? { ...s, estado: estados[k++ % estados.length], estagiarios: [], subagentes: { total: 0, ativos: 0 } } : s));
            return { ...estado.mundo, salas };
          };
          const semTrabalho = async (estados) => {
            cena.definirMovimento("parado");
            cena.mostrar(soCom(estados), [{ tipo: "tudo" }], estado.andar);
            cena.desenharJa();
            // Medir depois da saudação inicial, quando vale a cadência de repouso.
            await espera(3000);
            const real = await contar("vivo");
            // Sem janela o navegador não dá o quadro pedido: aqui o relógio anda à mão, 12 quadros em 1 s,
            // e cada quadro que pede o seguinte (o laço continua) e cada recorte desenhado são contados.
            const m0 = cena.medidas();
            const t0 = performance.now();
            for (let k = 1; k <= 12; k++) cena.desenharJa(t0 + (k * 1000) / 12);
            const m1 = cena.medidas();
            return { estados, ...real, continuou: m1.armados - m0.armados, recortados: m1.recortados - m0.recortados };
          };
          saida.movimento.semTrabalho = [await semTrabalho(["precisa-de-voce", "erro"]), await semTrabalho(["dormindo", "concluido"])];
          // Leitura no meio de uma entrada, na cena de verdade e com o relógio à mão: X (baia 0) e Y (baia 1)
          // entram na mesma leitura, e aos 1,6 s X some com os dois andando. Amostrado a 24 quadros por
          // segundo de cena: a menor distância entre dois que andam, se X sentou antes de sair e, 12 s
          // depois, quem ainda anda e quem sobrou na sala.
          {
            cena.definirMovimento("eventos");
            const alvo = salasNoAndar(estado.mundo).find((s) => s.projeto === estado.andar);
            const sub = (id, baia) => ({ id, nome: id, estado: "trabalhando", provedor: null, modelo: null, baia });
            const com = (estagiarios) => ({ ...estado.mundo, salas: estado.mundo.salas.map((s) => (s.id === alvo.id ? { ...s, estado: "trabalhando", estagiarios, subagentes: { total: estagiarios.length, ativos: estagiarios.length } } : s)) });
            const evento = (tipo, id) => ({ tipo, sala: alvo.id, id });
            const mudou = [{ tipo: "sala", id: alvo.id, o: "mudou", campos: ["estagiarios"] }];
            const T = performance.now() + 1e7;
            cena.mostrar(com([]), mudou, estado.andar, { agora: T - 1000 });
            cena.mostrar(com([sub("prova-x", 0), sub("prova-y", 1)]), mudou, estado.andar, { eventos: [evento("entrou", "prova-x"), evento("entrou", "prova-y")], agora: T });
            const leituras = { sala: alvo.id, menor: Infinity, aos: null, xSentou: false, xAndouDepois: false, quadros: 0 };
            let some = false;
            for (let k = 0; k <= 24 * 12; k++) {
              const t = T + (k * 1000) / 24;
              if (!some && t >= T + 1600) {
                some = true;
                cena.mostrar(com([sub("prova-y", 1)]), mudou, estado.andar, { eventos: [evento("saiu", "prova-x")], agora: T + 1600 });
              }
              cena.desenharJa(t);
              leituras.quadros++;
              const gente = cena.genteDaSala(alvo.id);
              const andam = gente.filter((g) => g.anda);
              for (let i = 0; i < andam.length; i++) {
                for (let j = i + 1; j < andam.length; j++) {
                  const d = Math.hypot(andam[i].x - andam[j].x, andam[i].z - andam[j].z);
                  if (d < leituras.menor) Object.assign(leituras, { menor: d, aos: (t - T) / 1000, par: [andam[i].chave, andam[j].chave] });
                }
              }
              const x = gente.filter((g) => g.chave.includes("prova-x"));
              if (some && x.some((g) => !g.anda)) leituras.xSentou = true;
              if (leituras.xSentou && x.some((g) => g.anda)) leituras.xAndouDepois = true;
            }
            const fim = cena.genteDaSala(alvo.id);
            Object.assign(leituras, { andamNoFim: fim.filter((g) => g.anda).map((g) => g.chave), xNoFim: fim.filter((g) => g.chave.includes("prova-x")).map((g) => g.chave), ySentado: fim.some((g) => g.chave.endsWith(":prova-y") && !g.anda), andandoNaCena: cena.medidas().andando });
            saida.leituras = leituras;

            // A mesma sala com as baias 1 a 3 ocupadas. X (baia 0) e W (no "+1") chegam na mesma leitura; X
            // some aos 1 s, andando, e W herda a baia 0. A baia 0 fica apagada enquanto X chega, acesa com
            // ele sentado, apagada quando ele levanta, e só acende de novo com W sentado; W não senta antes
            // de X sair dela.
            const fixos = [sub("prova-p1", 1), sub("prova-p2", 2), sub("prova-p3", 3)];
            const T2 = T + 1e6;
            cena.mostrar(com(fixos), mudou, estado.andar, { agora: T2 - 1000 });
            cena.desenharJa(T2 - 500);
            cena.mostrar(com([sub("prova-x", 0), ...fixos, sub("prova-w", 4)]), mudou, estado.andar, { eventos: [evento("entrou", "prova-x"), evento("entrou", "prova-w")], agora: T2 });
            const herdeiro = { sala: alvo.id, menor: Infinity, fases: [], wSentouAntes: false, acesaFora: [] };
            let sumiu = false;
            for (let k = 0; k <= 24 * 16; k++) {
              const t = T2 + (k * 1000) / 24;
              if (!sumiu && t >= T2 + 1000) {
                sumiu = true;
                // O servidor passa W, que estava fora das baias, para a baia que X deixou.
                cena.mostrar(com([...fixos, sub("prova-w", 0)]), mudou, estado.andar, { eventos: [evento("saiu", "prova-x")], agora: T2 + 1000 });
              }
              cena.desenharJa(t);
              const gente = cena.genteDaSala(alvo.id);
              const andam = gente.filter((g) => g.anda);
              for (let i = 0; i < andam.length; i++) for (let j = i + 1; j < andam.length; j++) herdeiro.menor = Math.min(herdeiro.menor, Math.hypot(andam[i].x - andam[j].x, andam[i].z - andam[j].z));
              const x = gente.find((g) => g.chave.includes("prova-x"));
              const w = gente.find((g) => g.chave.endsWith(":prova-w"));
              // A fase de quem ocupa a baia 0 agora e se ela deveria estar acesa.
              const fase = x ? (x.anda ? (herdeiro.fases.includes("x sentado") ? "x saindo" : "x chegando") : "x sentado") : w ? (w.anda ? "w chegando" : "w sentado") : "vazia";
              if (herdeiro.fases.at(-1) !== fase) herdeiro.fases.push(fase);
              const deveria = fase === "x sentado" || fase === "w sentado";
              if (cena.baiaAcesa(alvo.id, 0, t) !== deveria && herdeiro.acesaFora.length < 5) herdeiro.acesaFora.push(`${fase} aos ${((t - T2) / 1000).toFixed(2)} s: baia ${deveria ? "apagada" : "acesa"}`);
              if (x && w && !w.anda) herdeiro.wSentouAntes = true;
            }
            herdeiro.andamNoFim = cena.genteDaSala(alvo.id).filter((g) => g.anda).length;
            saida.herdeiro = herdeiro;

            // Quem some e volta (quarta conferência), com o relógio à mão: as três sequências da conferência e
            // uma do sorteio de testes/caminhos.test.js. Cada leitura diz quem está ativo e a vaga dele, como o
            // servidor a dá (de 0 a 3 é a baia desenhada; de 4 para cima, o "+N"). Amostrado a 24 quadros por segundo de cena:
            // dois que andam ficam a 2 ou mais um do outro e a baia só aparece ocupada com alguém sentado nela.
            // No fim, nenhum selo sobra na cena, o número de sprites é o da mesma sala montada do zero, ninguém
            // anda e quem está desenhado é quem está na última leitura, cada um na sua baia.
            // Leitura: [ms, [[id, vaga], …]] (a vaga é a do livro, como o núcleo dá; "antes" já está sentado).
            const VOLTAS_DA_PROVA = [
              { nome: "sentado, some e volta aos 0,7 s", antes: [["x", 0]], leituras: [[100, []], [800, [["x", 0]]]] },
              // Volta antes de o fantasma levantar: desde a volta, nenhum fantasma (fica o corpo que já chegava).
              { nome: "some andando ao 1,0 s e volta ao 1,5 s", antes: [], leituras: [[0, [["x", 0]]], [1000, []], [1500, [["x", 0]]]], semFantasmaDesde: 1500 },
              { nome: "some, volta e some de novo", antes: [["x", 0]], leituras: [[100, []], [800, [["x", 0]]], [1100, []]] },
              // Do sorteio (sala 1, semente 20261210, sequência 5): passa por quem volta e fica no fantasma e por quem volta noutra baia.
              {
                nome: "sorteio, semente 20261210, sequência 5",
                antes: [["s0", 0], ["s1", 1], ["s3", 2], ["s5", 3]],
                leituras: [
                  [3118, [["s3", 2], ["s4", 0]]],
                  [3627, [["s1", 1], ["s2", 2], ["s4", 0], ["s5", 3], ["s6", 4]]],
                  [4979, [["s0", 0], ["s1", 1], ["s5", 3]]],
                  [8533, [["s2", 0], ["s4", 1], ["s6", 2]]],
                  [8594, [["s0", 0], ["s3", 1], ["s5", 2]]],
                ],
              },
              // P3 sai e V (do "+N") herda a baia dele; X sai e W herda a de X; X volta com as baias todas
              // ocupadas e fica no "+N": o corpo dele termina de sair e ninguém mais se mexe.
              {
                nome: "quem volta acha a baia ocupada por quem herdou",
                antes: [["x", 0], ["p1", 1], ["p2", 2], ["p3", 3], ["v", 4], ["w", 5]],
                leituras: [
                  [0, [["x", 0], ["p1", 1], ["p2", 2], ["v", 3], ["w", 5]]],
                  [300, [["p1", 1], ["p2", 2], ["v", 3], ["w", 0]]],
                  [600, [["p1", 1], ["p2", 2], ["v", 3], ["w", 0], ["x", 4]]],
                ],
              },
            ];
            saida.voltas = [];
            const sprites = () => {
              const lista = cena.inventario().filter((o) => o.tipo === "Sprite");
              return { todos: lista.length, selos: lista.filter((o) => o.nome === "selos").length };
            };
            let T3 = T2 + 1e6;
            for (const caso of VOLTAS_DA_PROVA) {
              T3 += 1e6;
              const subs = (lista) => lista.map(([id, vaga]) => sub(`prova-${id}`, vaga));
              cena.mostrar(com([]), mudou, estado.andar, { agora: T3 - 2000 });
              cena.mostrar(com(subs(caso.antes)), mudou, estado.andar, { agora: T3 - 1000 });
              cena.desenharJa(T3 - 500);
              const volta = { nome: caso.nome, menor: Infinity, aos: null, par: null, acesaFora: [], antes: sprites(), selosNoMeio: 0, chaves: new Set() };
              let ativos = caso.antes;
              let k = 0;
              const ate = caso.leituras.at(-1)[0] + 15000;
              for (let q = 0; q <= (24 * ate) / 1000; q++) {
                const t = T3 + (q * 1000) / 24;
                while (k < caso.leituras.length && t >= T3 + caso.leituras[k][0]) {
                  const [quando, agora] = caso.leituras[k++];
                  const eram = new Set(ativos.map(([id]) => id));
                  const sao = new Set(agora.map(([id]) => id));
                  const eventos = [...agora.filter(([id]) => !eram.has(id)).map(([id]) => evento("entrou", `prova-${id}`)), ...ativos.filter(([id]) => !sao.has(id)).map(([id]) => evento("saiu", `prova-${id}`))];
                  cena.mostrar(com(subs(agora)), mudou, estado.andar, { eventos, agora: T3 + quando });
                  ativos = agora;
                }
                cena.desenharJa(t);
                const gente = cena.genteDaSala(alvo.id).filter((g) => g.chave !== alvo.id);
                for (const g of gente) volta.chaves.add(g.chave);
                if (t - T3 >= (caso.semFantasmaDesde ?? Infinity) && gente.some((g) => g.chave.includes("~saindo"))) volta.fantasmaDepois ??= `${gente.filter((g) => g.chave.includes("~saindo")).map((g) => g.chave).join(", ")} aos ${((t - T3) / 1000).toFixed(2)} s`;
                // O contador de selos vê os selos de quem anda (sem isso, os 0 do fim não provam nada).
                if (q % 6 === 0) volta.selosNoMeio = Math.max(volta.selosNoMeio, sprites().selos);
                const andam = gente.filter((g) => g.anda);
                for (let i = 0; i < andam.length; i++) {
                  for (let j = i + 1; j < andam.length; j++) {
                    const d = Math.hypot(andam[i].x - andam[j].x, andam[i].z - andam[j].z);
                    if (d < volta.menor) Object.assign(volta, { menor: d, aos: (t - T3) / 1000, par: [andam[i].chave, andam[j].chave] });
                  }
                }
                for (let b = 0; b < 4; b++) {
                  const sentado = gente.some((g) => !g.anda && g.baia === b);
                  if (cena.baiaAcesa(alvo.id, b, t) !== sentado && volta.acesaFora.length < 5) volta.acesaFora.push(`baia ${b} aos ${((t - T3) / 1000).toFixed(2)} s: ${sentado ? "apagada com alguém sentado" : "acesa sem ninguém sentado"}`);
                }
              }
              const fim = cena.genteDaSala(alvo.id).filter((g) => g.chave !== alvo.id);
              volta.depois = sprites();
              volta.chaves = [...volta.chaves].sort();
              volta.andamNoFim = fim.filter((g) => g.anda).map((g) => g.chave);
              volta.noFim = fim.map((g) => `${g.chave}@${g.baia}`).sort();
              volta.esperado = [...(baiasDesenhadas(com(subs(ativos))).get(alvo.id) ?? [])].map(([id, b]) => `${alvo.id}:${id}@${b}`).sort();
              volta.andandoNaCena = cena.medidas().andando;
              // A mesma sala, com quem está na última leitura, montada do zero (sem ninguém andar).
              cena.mostrar(com([]), mudou, estado.andar, { agora: T3 + ate + 1000 });
              cena.mostrar(com(subs(ativos)), mudou, estado.andar, { agora: T3 + ate + 2000 });
              cena.desenharJa(T3 + ate + 2500);
              volta.doZero = sprites();
              saida.voltas.push(volta);
            }
            // Passar para "Off" com alguém saindo pelo corredor (quinta conferência): o fantasma some dos
            // atores e também do desenho, na sala que segue trabalhando e na que encerrou na mesma leitura
            // (nela ninguém mais muda de pose, e o corpo ficava para sempre, mesmo de volta ao "Live").
            saida.fantasmaNoOff = [];
            const encerrada = (m) => ({ ...m, salas: m.salas.map((s) => (s.id === alvo.id ? { ...s, estado: "encerrada" } : s)) });
            const mudouTudo = [{ tipo: "sala", id: alvo.id, o: "mudou", campos: ["estagiarios", "estado"] }];
            let T4 = T3 + 1e6;
            for (const [nome, de, depois] of [["sala trabalhando, de Events only", "eventos", (m) => m], ["sala encerrada, de Live", "vivo", encerrada]]) {
              T4 += 1e6;
              cena.definirMovimento(de);
              cena.mostrar(com([]), mudouTudo, estado.andar, { agora: T4 - 2000 });
              cena.mostrar(com([sub("prova-x", 0)]), mudouTudo, estado.andar, { agora: T4 - 1000 });
              cena.desenharJa(T4 - 500);
              cena.mostrar(depois(com([])), mudouTudo, estado.andar, { eventos: [evento("saiu", "prova-x")], agora: T4 });
              cena.desenharJa(T4 + 1200);
              const fantasma = (g) => g.chave.includes("~saindo");
              const caso = { nome, andava: cena.genteDaSala(alvo.id).some((g) => fantasma(g) && g.anda) };
              cena.definirMovimento("parado");
              cena.desenharJa(T4 + 1300);
              caso.noOff = { fantasmas: cena.genteDaSala(alvo.id).filter(fantasma).length, fora: cena.malhaFora() };
              cena.definirMovimento("vivo");
              cena.desenharJa(T4 + 1400);
              caso.deVolta = { fantasmas: cena.genteDaSala(alvo.id).filter(fantasma).length, fora: cena.malhaFora() };
              saida.fantasmaNoOff.push(caso);
            }
            // E com alguém entrando: no "Off" ele já está sentado na baia (no desenho também).
            T4 += 1e6;
            cena.definirMovimento("eventos");
            cena.mostrar(com([]), mudouTudo, estado.andar, { agora: T4 - 1000 });
            cena.desenharJa(T4 - 500);
            cena.mostrar(com([sub("prova-x", 0)]), mudouTudo, estado.andar, { eventos: [evento("entrou", "prova-x")], agora: T4 });
            // Quem entra espera a baia subir antes de andar: aos 1,2 s ele anda e a obra ainda não acabou.
            cena.desenharJa(T4 + 1200);
            const x = () => cena.genteDaSala(alvo.id).find((g) => g.chave.endsWith(":prova-x"));
            const baia0 = (t) => cena.baiasNaTela(alvo.id, t)?.find((q) => q.baia === 0)?.presenca ?? null;
            const entrando = { andava: Boolean(x()?.anda), obraAntes: Object.keys(cena.obras().marcadas).length, baiaAntes: baia0(T4 + 1200) };
            cena.definirMovimento("parado");
            cena.desenharJa(T4 + 1300);
            const noOff = x();
            Object.assign(entrando, { obraNoOff: Object.keys(cena.obras().marcadas).length, obraDesenhada: Object.keys(cena.obras().desenhadas).length, baiaNoOff: baia0(T4 + 1300) });
            cena.mostrar(com([]), mudouTudo, estado.andar, { agora: T4 + 2e5 });
            cena.mostrar(com([sub("prova-x", 0)]), mudouTudo, estado.andar, { agora: T4 + 3e5 });
            cena.desenharJa(T4 + 4e5);
            const sentado = x();
            Object.assign(entrando, { anda: Boolean(noOff?.anda), longe: noOff && sentado ? Math.hypot(noOff.x - sentado.x, noOff.z - sentado.z) : null, fora: cena.malhaFora() });
            saida.entrandoNoOff = entrando;
            cena.definirMovimento("eventos");
          }
          cena.definirMovimento("parado");
          cena.mostrar(estado.mundo, [{ tipo: "tudo" }], estado.andar);
          cena.desenharJa();
        }
        cena.definirMovimento("vivo");
        cena.desenharJa();
        visivel("hidden");
        const h0 = cena.medidas();
        await espera(2000);
        const h1 = cena.medidas();
        delete document.visibilityState;
        saida.movimento.escondida = { armados: h1.armados - h0.armados, quadros: h1.quadros - h0.quadros, laco: h1.laco };
        cena.definirMovimento(estado.movimento);
        cena.desenharJa();
      }
      if (parametros.has("comparar")) {
        // A fila de pedidos da praça, no andar inteiro: as placas não se cobrem na tela.
        cena.mostrar(estado.mundo, [{ tipo: "tudo" }], estado.andar);
        cena.verTudo();
        cena.desenharJa(performance.now() + 3000, { inteiro: true });
        saida.fila = { pedidos: estado.mundo.fila.length, ...cena.filaNaTela() };
        // Nomes parecidos de longe: o andar ganha salas de nomes inventados que começam iguais (os casos da
        // conferência), cada uma com 5 subagentes ativos, e o texto desenhado de cada nome é lido do quadro.
        // Nomes diferentes nunca dão o mesmo texto.
        const modelo = salasNoAndar(estado.mundo).find((s) => s.projeto === estado.andar) ?? salasNoAndar(estado.mundo)[0];
        // Em levas, porque um andar tem lugar para poucas salas. A segunda e a terceira são os casos da terceira
        // conferência: dois níveis com o mesmo fim, só o separador diferente, letras largas, números de versão.
        // Da quarta: nove letras ainda mais largas, ideogramas e emoji, que a placa cortava para o mesmo texto.
        const levas = [
          ["ZORVEX Alpha task", "ZORVEX Beta task", "ZOR-1 Alpha task", "ZOR-1 Beta task", "Zorvex", "Zorvex · Fixes", "ZORVEX Orbit - Polish", "ZORVEX Orbit - Polish Weekly notes", "ZORVEX Weekly board", "T3 · build · lint check", "T3 · build · list check"],
          ["App · frontend · build", "App · frontend · test", "App · frontend · deploy", "App · backend · build", "App · backend · test", "App · backend · deploy", "Zeta · api · auth", "Zeta · api · logs", "Zeta · ui · auth", "Zeta · ui · logs"],
          ["Orbit - Polish", "Orbit · Polish", "WWWWWWWWWWWW MMMMMM", "WWWWWWWWWWWW MMMMMW", "WWWWWWWWW", "WWWWWWWWM", "MMMMMMMMM WWW", "MMMMMMMMM WWM", "ÆÆÆÆÆÆÆÆW", "ÆÆÆÆÆÆÆÆM", "日本語日本語日本語", "日本語日本語日本中", "🚀🔥⚡🚀🔥⚡🚀🔥1", "🚀🔥⚡🚀🔥⚡🚀🔥2", "Deploy service v1.2.0", "Deploy service v1.2.1", "Login route", "Log cleanup", "Login route 2"],
          // Da quinta: marcas invisíveis (iguais à vista, e um coração com e sem seletor de variação), reticências
          // do próprio nome, e letras bem mais largas que a conta supõe (bandeiras, teclas, uma ligadura do
          // tamanho de uma frase), sozinhas no andar ou começando iguais.
          ["Zed\u200c · alpha", "Zed\u200d · alpha", "Zed · beta", "❤\uFE0F project alpha", "❤ project beta", "Hub · foo · a…", "Hub · bar · a…", "Hub · foo · b…", "Hub · bar · b…", "🇧🇷🇺🇸🇫🇷🇩🇪🇯🇵🇰🇷🇬🇧🇨🇦1", "🇧🇷🇺🇸🇫🇷🇩🇪🇯🇵🇰🇷🇬🇧🇨🇦2", "1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣8️⃣A", "1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣7️⃣8️⃣B", "﷽﷽﷽﷽﷽﷽﷽﷽1", "﷽﷽﷽﷽﷽﷽﷽﷽2", "ﷺ﷽ alpha", "﷽ﷺ beta", "ŒŒŒŒŒŒŒŒŒ", "ŒŒŒŒŒŒŒŒW",
            // Marca invisível que muda o desenho: duas bandeiras de região, e um emoji de família junto e separado.
            "\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F} team", "\u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F} team", "👨‍👩‍👧 crew", "👨👩👧 crew",
            // Da sexta: reticências do próprio nome logo antes de letra que não cabe, e nome sem nada que se veja.
            "a…﷽﷽﷽﷽﷽", "…﷽﷽﷽﷽﷽", "\u200c", "\u200d"],
        ];
        saida.parecidas = [];
        for (const [leva, nomes] of levas.entries()) {
          const parecidas = nomes.map((nome, i) => ({
            ...modelo,
            id: `parecida-${leva}-${i}`,
            projeto: estado.andar,
            nome,
            estado: "trabalhando",
            pedido: null,
            tela: null,
            vaga: i,
            subagentes: { total: 5, ativos: 5 },
            estagiarios: Array.from({ length: 5 }, (_, k) => ({ id: `parecida-${leva}-${i}-sub-${k}`, nome: `Helper ${k + 1}`, estado: "trabalhando", provedor: modelo.provedor, modelo: modelo.modelo, baia: k })),
          }));
          const comParecidas = { ...estado.mundo, salas: [...estado.mundo.salas.filter((s) => s.projeto !== estado.andar), ...parecidas], fila: estado.mundo.fila.filter((f) => estado.mundo.salas.find((s) => s.id === f.sala)?.projeto !== estado.andar) };
          cena.mostrar(comParecidas, [{ tipo: "tudo" }], estado.andar);
          cena.verTudo();
          cena.desenharJa(performance.now() + 3000, { inteiro: true });
          const desenhado = new Map(cena.legibilidade().filter((l) => l.nivel === "longe" && l.linha === "nome" && l.sala).map((l) => [l.sala, l]));
          // `pedido` é o nome de longe que a página pediu à placa: quem começa igual a outro tem de sair inteiro.
          const pedidos = planoDeLonge(nomes);
          saida.parecidas.push(...parecidas.map((s, i) => ({ leva, nome: s.nome, pedido: pedidos[i].texto, inteiro: pedidos[i].inteiro, texto: desenhado.get(s.id)?.texto ?? null, aperto: desenhado.get(s.id)?.aperto ?? null })));
        }
        cena.mostrar(estado.mundo, [{ tipo: "tudo" }], estado.andar);
        cena.verTudo();
        cena.desenharJa(performance.now() + 3000, { inteiro: true });
      }
      saida.onde = el("onde").textContent;
      saida.resumo = el("resumo").textContent;
      saida.linhas = [...document.querySelectorAll("#lista .sala")].map((a) => a.textContent.trim());
      saida.andares = [...document.querySelectorAll("#opcoes-andares button[data-andar]")].map((b) => `${b.getAttribute("aria-current") ? "> " : ""}${[...b.children].map((x) => x.textContent).join(" · ")}`);
      if (parametros.has("comparar")) {
        // Foco do teclado numa linha da lista enquanto o mundo muda: a linha continua com o foco, na mesma
        // seção, e devolver o foco não mexe a câmera. Mudança que a lista não mostra não desenha nada.
        const parar = async () => {
          for (let i = 0, antes = -1; i < 40 && antes !== cena.medidas().quadros; i++) {
            antes = cena.medidas().quadros;
            await espera(400);
          }
        };
        const doAndar = [...document.querySelectorAll("#lista ul:not(#fila) .sala")];
        const linha = doAndar.find((a) => document.querySelector(`#fila [data-sala="${CSS.escape(a.dataset.sala)}"]`)) ?? doAndar[0];
        const id = linha.dataset.sala;
        // Sem janela a página não tem o foco do sistema e o navegador não dispara "focusin"; aqui o foco
        // avisa como avisaria numa janela de verdade, para a prova passar pelo mesmo caminho do uso.
        const focoDoNavegador = HTMLElement.prototype.focus;
        HTMLElement.prototype.focus = function (...args) {
          focoDoNavegador.apply(this, args);
          if (!document.hasFocus()) this.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
        };
        // A troca de modelo de teste deixou a cena com um mundo que a página não tem: acerta os dois antes.
        cena.mostrar(estado.mundo, [{ tipo: "tudo" }], estado.andar);
        linha.focus();
        await parar();
        const noLugar = () => document.activeElement?.dataset?.sala === id && !document.activeElement.closest("#fila");
        // O usuário afasta a câmera da sala com as setas (o foco do teclado continua na linha da lista).
        for (let k = 0; k < 4; k++) el("tela").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" }));
        await parar();
        const q0 = cena.medidas();
        const comCarga = { ...estado.mundo, ambientes: estado.mundo.ambientes.map((a, i) => (i ? a : { ...a, carga: { cpu: 0.123 } })) };
        receber({ mundo: comCarga, mudancas: [{ tipo: "ambiente", id: comCarga.ambientes[0].id, o: "mudou", campos: ["carga"] }] });
        const deslizou = String(cena.medidas().camera) !== String(q0.camera);
        await parar();
        const q1 = cena.medidas();
        const semMudanca = { quadros: q1.quadros - q0.quadros, montagens: q1.montagens - q0.montagens, foco: noLugar(), deslizou };
        // Agora uma mudança que refaz a lista: outra sala muda de estado.
        const outra = comCarga.salas.find((x) => x.id !== id && x.projeto === estado.andar);
        const comEstado = { ...comCarga, salas: comCarga.salas.map((x) => (x.id === outra.id ? { ...x, estado: x.estado === "erro" ? "concluido" : "erro" } : x)) };
        receber({ mundo: comEstado, mudancas: [{ tipo: "sala", id: outra.id, o: "mudou", campos: ["estado"] }] });
        const deslizouDepois = String(cena.medidas().camera) !== String(q0.camera);
        await parar();
        const q2 = cena.medidas();
        saida.foco = { naFilaTambem: Boolean(document.querySelector(`#fila [data-sala="${CSS.escape(id)}"]`)), semMudanca, comMudanca: { quadros: q2.quadros - q1.quadros, montagens: q2.montagens - q1.montagens, foco: noLugar(), deslizou: deslizouDepois } };
      }
    } catch (erro) {
      saida.falhas.push(String(erro.stack ?? erro));
    }
    document.body.append(Object.assign(document.createElement("pre"), { id: "conferencia", hidden: true, textContent: JSON.stringify(saida) }));
  })();
} else {
  ligarFluxo();
}

// Expose only panel navigation and cleanup to the same-origin embed loader.
// No initial focus transfer. The host can ask to reveal an existing desk.
export async function embeddedPanel() {
  if (!embedded) throw new Error("Expected an embedded viewer");
  await openingScene;
  let disposed = false;
  const frame = window.frameElement;
  let inView = !!frame?.getClientRects().length;
  function syncVisibility() {
    if (disposed) return;
    const visible = inView && !document.hidden;
    chamarCena((c) => c.cobrir(!visible || !!document.querySelector("dialog[open]")));
    if (visible) ligarFluxo();
    else desligarFluxo();
  }
  // Observe the same-origin host's frame. Scrolling to a desk below the
  // canvas can move the entire root box outside its own viewport, even
  // though the panel is still visible and must receive host updates.
  const Observer = frame?.ownerDocument.defaultView?.IntersectionObserver;
  const visibility = !Observer ? null : new Observer((entries) => {
    inView = entries.at(-1).isIntersecting;
    syncVisibility();
  });
  visibility?.observe(frame);
  document.addEventListener("visibilitychange", syncVisibility);
  syncVisibility();
  function dispose() {
    if (disposed) return;
    disposed = true;
    visibility?.disconnect();
    document.removeEventListener("visibilitychange", syncVisibility);
    desligarFluxo();
    tamanhoPisos.disconnect();
    if (document.pointerLockElement) document.exitPointerLock();
    try {
      estado.cena?.fechar?.();
    } catch {
      // A lost graphics context must not prevent unmounting or starting a new view.
    }
    estado.cena = null;
    if (window.campus) window.campus.cena = null;
  }
  window.addEventListener("pagehide", (event) => { if (!event.persisted) dispose(); });
  return {
    rendering: estado.cena ? "webgl" : "text",
    focus(id, details) {
      if (disposed || estado.suspensa || !estado.fluxo || !inView || document.hidden ||
          !window.frameElement?.getClientRects().length || !noAndar(estado.mundo).some((room) => room.id === id)) return false;
      for (const dialog of document.querySelectorAll("dialog[open]")) {
        if (dialog !== painelDaTela.elemento) dialog.close();
      }
      if (!details && painelDaTela.aberta()) painelDaTela.fechar();
      focar(id, { rolar: !estado.cena && !details });
      if (details) abrirTela(id);
      return true;
    },
    destination() {
      const id = currentStop();
      return id ? { id, source: "snapshot" } : null;
    },
    dispose,
  };
}
