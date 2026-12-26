// A visão de uso só depende do mundo neutro, inclusive quando não há WebGL.
// Output rate and the number of running tasks are independent of remaining quota.
import { T, percentual } from "/nucleo/textos.js";
import { capabilitiesFor, isSessionView, sessionCount, sessionStamp } from "/nucleo/tools.js";
import { compararUso, limitesDaCota, escopoDaJanela, gruposDeUso, nomeDoCentro, otherReports, outputSummary } from "/nucleo/uso.js";
import { janelaComPeriodo, nomeDaJanela, periodoAdicional, voltaEmTexto } from "/nucleo/texto.js";

import { emblema, marcaDoProvedor } from "/base/identidades.js";

import { providerSignal } from "./world-signals.js";
import { providerDesign } from "/base/provider-design.js";

const U = T.uso;
const el = (id) => document.getElementById(id);
const juntar = (...partes) => partes.filter(Boolean).join(" · ");
const horario = new Intl.DateTimeFormat(T.idioma, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const livre = (j) => U.livre(percentual(1 - j.usado));
const usado = (j) => U.usado(percentual(j.usado));
const tom = (j) => j.anteriorEm != null || j.vencida ? "anterior" : j.usado >= 1 ? "sem" : j.usado >= 0.8 ? "baixo" : "normal";
const hora = (ms) => horario.format(new Date(ms));
function no(tag, classe, texto) {
  const item = document.createElement(tag);
  if (classe) item.className = classe;
  if (texto != null) item.textContent = texto;
  return item;
}
export function identificarCentro(elemento, provedor) {
  const marca = emblema(marcaDoProvedor(provedor));
  if (marca) elemento.prepend(marca);
  return elemento;
}
function botao(classe, texto) {
  const b = no("button", classe, texto);
  b.type = "button";
  return b;
}

/** A barra sempre mede o que sobra. O texto traz as duas partes mesmo sem cor ou sem CSS. */
function barra(j, mini = false) {
  const trilho = no("span", "uso-trilho");
  trilho.dataset.tom = tom(j);
  const carga = no("span");
  carga.style.width = `${(1 - j.usado) * 100}%`;
  trilho.append(carga);
  if (mini) trilho.setAttribute("aria-hidden", "true");
  else {
    trilho.setAttribute("role", "meter");
    trilho.setAttribute("aria-label", janelaComPeriodo(j));
    trilho.setAttribute("aria-valuemin", "0");
    trilho.setAttribute("aria-valuemax", "100");
    trilho.setAttribute("aria-valuenow", String(+((1 - j.usado) * 100).toFixed(6)));
    trilho.setAttribute("aria-valuetext", juntar(livre(j), usado(j)));
  }
  return trilho;
}

function limitesAtingidos(linha) {
  if (!linha.parcial) return null;
  const atuais = linha.janelas.filter((j) => !j.vencida && j.anteriorEm == null);
  const n = atuais.filter((j) => j.usado >= 1).length;
  return n < atuais.length ? U.parciais(n, atuais.length) : null;
}

function janela(j, agora, compacta, titulo, grupo) {
  const item = no("div", "uso-janela");
  item.dataset.tom = tom(j);
  const contexto = no("div", "uso-contexto");
  item.dataset.periodo = j.tipo;
  const nome = no("span", "uso-nome", titulo ?? nomeDaJanela(j));
  nome.title = janelaComPeriodo(j);
  contexto.append(nome);
  const periodo = grupo && titulo === T.janelaDeCota[j.tipo] ? null : periodoAdicional(j);
  if (j.vencida || j.anteriorEm != null) {
    contexto.append(no("span", "uso-quando", juntar(periodo, j.vencida ? T.aguardandoCota : U.ultima(hora(j.anteriorEm)))));
    item.append(contexto, no("span", "uso-anterior", j.vencida ? "—" : juntar(livre(j), usado(j))));
    return item;
  }
  if (j.voltaEm != null) {
    const data = no("time", "uso-quando", juntar(periodo, compacta ? voltaEmTexto(j.voltaEm, agora) : U.hora(hora(j.voltaEm))));
    data.dateTime = new Date(j.voltaEm).toISOString();
    data.title = compacta ? U.hora(hora(j.voltaEm)) : voltaEmTexto(j.voltaEm, agora);
    contexto.append(data);
  } else if (periodo || !compacta) contexto.append(no("span", "uso-quando", juntar(periodo, !compacta && U.semHora)));
  const numeros = no("div", "uso-numeros");
  numeros.append(no("strong", "", livre(j)), no("span", "", usado(j)));
  item.append(contexto, barra(j), numeros);
  return item;
}

/** Um rótulo por conta, com o crédito de reset junto da conta que pode usá-lo. */
function nomeDaConta(p, j) {
  const outras = p.cota?.outras ?? [];
  const repetida = outras.length && [p.cota, ...outras].filter((c) => c.conta === j.conta).length > 1;
  const nome = j.conta && j.conta !== p.id ? j.conta : null;
  const numero = repetida || (!nome && outras.length) ? U.conta(j.indiceConta + 1) : null;
  return juntar(nome, numero, j.creditos != null ? T.creditosDeReset(j.creditos) : null);
}

function medidas(linha, agora, compacta = false) {
  const { p, janelas } = linha;
  const bloco = no("div", "uso-medidas");
  const contas = new Map();
  for (const j of janelas) {
    if (!contas.has(j.indiceConta)) contas.set(j.indiceConta, []);
    contas.get(j.indiceConta).push(j);
  }
  for (const js of contas.values()) {
    const conta = nomeDaConta(p, js[0]);
    if (conta && (compacta || p.cota?.outras?.length)) bloco.append(no("div", "uso-conta", conta));
    const grupos = gruposDeUso(js);
    for (const g of grupos) {
      // Se o nome é do grupo e o período vem separado, deixe o nome
      // como cabeçalho comum e mantenha cada medidor na própria linha.
      const sourceLabel = g.janelas[0].rotulo;
      const namedPeriod = g.janelas.length === 1 && sourceLabel?.startsWith(escopoDaJanela(g.janelas[0]).prazo + " · ");
      const destacar = g.grupo && !namedPeriod && (grupos.length > 1 || g.janelas.length > 1);
      const secao = destacar ? no("div", "uso-grupo") : bloco;
      if (destacar) {
        secao.append(no("strong", "uso-grupo-nome", g.grupo));
        bloco.append(secao);
      }
      const nomes = g.janelas.map((j) => destacar ? escopoDaJanela(j).prazo ?? T.janelaDeCota[j.tipo] : nomeDaJanela(j));
      for (const [i, j] of g.janelas.entries()) {
        const titulo = nomes.lastIndexOf(nomes[i]) !== nomes.indexOf(nomes[i]) ? juntar(nomes[i], U.janela(i + 1)) : nomes[i];
        secao.append(janela(j, agora, compacta, titulo, destacar));
      }
    }
  }
  for (const r of p.reservas ?? []) {
    bloco.append(no("div", "uso-conta", juntar(r.conta !== p.id && r.conta, T.creditosDeReset(r.creditos), U.semPercentual)));
  }
  return bloco;
}

/** Versão pequena para o catálogo, ao lado do seletor de modelo. */
export function usoNoCatalogo(p, mundo, reports) {
  const dados = limitesDaCota(p.cota, mundo.agora);
  if (dados.janelas.length || p.reservas?.length) return medidas({ ...dados, p }, mundo.agora, true);
  const [other] = otherReports(p, reports);
  if (!other) return null;
  const preview = no("div", "uso-preview");
  preview.append(no("span", "origem", U.reportedBy(other.maquina.nome)), medidas(other, mundo.agora, true));
  return preview;
}

function resumo(abrir, dados, semConexao, variosAmbientes, sessions) {
  const titulo = no("span", "uso-chamada");
  const n = dados.totalEmCurso;
  titulo.append(no("span", "uso-icone"), no("strong", "", T.centros));
  if (!semConexao && n != null) titulo.append(no("span", "uso-contagem", U.atividade(n)));
  const seta = no("span", "uso-seta");
  seta.setAttribute("aria-hidden", "true");
  titulo.append(seta);
  const itens = [titulo];
  if (semConexao) itens.push(no("span", "uso-sem", U.conexao));
  else {
    // O relógio do andar conta só aquele prédio. A chamada lateral
    // reúne a frota, inclusive quando o usuário destacou uma sala.
    const escopo = juntar(variosAmbientes && U.ambientes, dados.medidas.length > 1 && U.saldoPrimeiro);
    if (escopo) itens.push(no("span", "uso-escopo", escopo));
  }
  // Give each product a row before repeating another copy of the same product.
  const seen = new Set();
  const products = dados.medidas.filter(({ p }) => {
    const key = p.origem || p.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  for (const l of products.slice(0, 3)) {
    const grupos = l.grupos.filter((g) => g.atual);
    const parcial = limitesAtingidos(l);
    const centro = juntar(nomeDoCentro(l.p), l.maquina?.local === false && l.maquina.nome);
    if (grupos.length > 1) {
      const cabeca = no("span", "uso-amostra-titulo");
      cabeca.append(identificarCentro(no("strong", "", centro), l.p));
      if (parcial) cabeca.append(no("span", "uso-parcial", parcial));
      itens.push(cabeca);
    }
    // O resumo prioriza os menores saldos. A ficha completa traz todos
    // os grupos sem empurrar as ações da mesa para o fim da página.
    const resumo = grupos.slice(0, 3);
    for (const { atual } of resumo) {
      const linha = no("span", "uso-amostra");
      linha.dataset.tom = tom(atual);
      const conta = l.p.cota?.outras?.length && nomeDaConta(l.p, atual);
      const titulo = juntar(grupos.length > 1 ? conta : centro, janelaComPeriodo(atual));
      linha.title = juntar(l.maquina?.nome, centro, conta, janelaComPeriodo(atual), livre(atual), usado(atual), parcial);
      const rotulo = no("span", "uso-amostra-nome", titulo);
      if (grupos.length === 1) identificarCentro(rotulo, l.p);
      linha.append(rotulo, barra(atual, true), no("strong", "", livre(atual)));
      if (grupos.length === 1 && parcial) linha.append(no("span", "uso-parcial", parcial));
      itens.push(linha);
    }
    if (resumo.length < grupos.length) itens.push(no("span", "uso-mais-grupos", U.maisGrupos(grupos.length - resumo.length)));
  }
  if (!dados.medidas.length && !semConexao) itens.push(no("span", "uso-sem", sessions
    ? dados.linhas.length ? "Browse sessions by provider and model" : "See activity without a reported provider" : U.fonte));
  abrir.replaceChildren(...itens);
  abrir.hidden = sessions && !dados.linhas.length && !dados.semProvedor.length;
}

function botaoDoRack(l, modelo) {
  const b = botao("uso-ir", modelo ? U.verRack : U.verVao);
  b.dataset.irRack = l.p.id;
  if (l.maquina) b.dataset.ambiente = l.maquina.id;
  const tarefa = l.tarefas.find((t) => t.modelo === modelo);
  if (tarefa) b.dataset.salaAtiva = tarefa.sala;
  if (modelo) b.dataset.modelo = modelo;
  b.setAttribute("aria-label", juntar(b.textContent, l.p.nome, l.maquina?.nome, modelo));
  return b;
}

function speedLabel(tasks) {
  const { rate, count, total } = outputSummary(tasks);
  const label = no("span", "output-rate", rate == null ? U.noRate
    : juntar(U.output(rate), count < total && U.sampleCoverage(count, total)));
  return label;
}

function cabecalho(l, podeVer, lider, atividade, selecionado) {
  const topo = no("div", "uso-identidade");
  const nome = no("h3");
  nome.append(identificarCentro(no("span", "uso-centro", nomeDoCentro(l.p)), l.p));
  if (lider) nome.append(no("span", "uso-distintivo", atividade ? U.lider : U.mais));
  const estado = T.estadoDoProvedor[l.p.estado];
  const conta = !atividade && l.janelas.length && !l.p.cota?.outras?.length ? nomeDaConta(l.p, l.janelas[0]) : null;
  const origem = juntar(l.maquina?.nome ?? U.compartilhado, nomeDoCentro(l.p) !== l.p.nome && U.instancia(l.p.nome), conta, estado, l.p.catalogoAnteriorEm != null && T.catalogoAnterior);
  const rotulo = no("div", "uso-provedor");
  rotulo.append(nome);
  if (origem) rotulo.append(no("span", "uso-origem", origem));
  if (l.trabalhando && (atividade || l.tarefas.some((t) => t.outputRate != null))) rotulo.append(speedLabel(l.tarefas));
  const parcial = !atividade && limitesAtingidos(l);
  if (parcial) rotulo.append(no("span", "uso-parcial", parcial));
  topo.append(rotulo);
  if (!atividade && l.trabalhando > 0) topo.append(no("span", "uso-contagem", U.atividade(l.trabalhando)));
  if (podeVer && l.maquina?.alcancavel !== false && (!atividade || !l.trabalhando)) {
    const modelo = selecionado ?? l.tarefas.find((t) => t.modelo)?.modelo ?? l.p.modelos[0]?.id;
    topo.append(botaoDoRack(l, modelo));
  }
  return topo;
}

function porModelo(l, mundo, podeVer, sessions = false) {
  const bloco = no("div", "uso-modelos");
  const grupos = new Map();
  for (const t of l.tarefas) {
    if (!grupos.has(t.modelo)) grupos.set(t.modelo, []);
    grupos.get(t.modelo).push(t);
  }
  for (const [id, tarefas] of [...grupos].sort((a, b) => b[1].length - a[1].length)) {
    const nome = l.p?.modelos.find((m) => m.id === id)?.nome ?? id ?? T.modeloNaoInformado;
    const sub = tarefas.filter((t) => t.subagente).length;
    const linha = no("div", "uso-modelo");
    const dados = no("div");
    dados.append(no("strong", "", nome));
    if (!sessions) dados.append(no("span", "uso-origem", juntar(tarefas.length > sub && U.ativas(tarefas.length - sub), sub && U.agentes(sub))));
    if (grupos.size > 1 && tarefas.some((t) => t.outputRate != null)) dados.append(speedLabel(tarefas));
    linha.append(dados, no("strong", "uso-contagem", sessions ? sessionCount(tarefas.length) : U.atividade(tarefas.length)));
    if (podeVer && id) linha.append(botaoDoRack(l, id));
    const salas = no("div", "uso-salas");
    const rooms = [...new Set(tarefas.map((t) => t.sala))].map((room) => mundo.salas.find((s) => s.id === room)).filter(Boolean);
    if (sessions) {
      salas.classList.add("session-rows");
      rooms.sort((a, b) => (b.atualizadaEm ?? 0) - (a.atualizadaEm ?? 0));
    }
    for (const s of rooms) {
      const project = sessions && mundo.projetos.find((p) => p.id === s.projeto);
      const shortName = id && s.nome.startsWith(nome + " · ") ? s.nome.slice(nome.length + 3) : s.nome;
      const b = botao("uso-sala", project ? juntar(project.nome, shortName) : s.nome);
      if (sessions && sessionStamp(s.atualizadaEm)) {
        const time = no("time", "", sessionStamp(s.atualizadaEm));
        time.dateTime = new Date(s.atualizadaEm).toISOString();
        b.append(time);
      }
      b.dataset.irSala = s.id;
      salas.append(b);
    }
    linha.append(salas);
    bloco.append(linha);
  }
  return bloco;
}

// As salas continuam acessíveis se a fonte do catálogo cair. Não há janela
// nem rack para relacionar a estas tarefas, que ficam fora da classificação.
function semCatalogo(grupo, mundo) {
  const item = no("section", "uso-ficha uso-sem-provedor");
  const topo = no("div", "uso-identidade");
  topo.append(no("h3", "", U.semProvedor), no("span", "uso-contagem", U.atividade(grupo.tarefas.length)));
  item.append(topo);
  if (grupo.maquina) item.append(no("span", "uso-origem", grupo.maquina.nome));
  item.append(porModelo(grupo, mundo, false));
  return item;
}

function catalogo(item,p,mundo,disabled) {
  const info = providerSignal(p,mundo.salas,disabled);
  if (!info.models.length && info.agents == null && !info.tools.length && !info.available.length && !info.observed.length) return;
  const block = no("section","provider-spec");
  const design = providerDesign(p);
  block.style.setProperty("--enamel","#"+design.accent.toString(16).padStart(6,"0"));
  block.append(no("h4","",info.disabled ? "Last reported catalog" : "Reported capabilities"));
  if (info.agents != null) block.append(no("p","",info.agents ? "Supports subagents" : "No subagent support"));
  for(const m of info.models) {
    const line=no("p","provider-model");
    line.append(no("bdi","",m.name));
    if(m.levels.length) line.append(no("span","","Effort · "+m.levels.join(" / ")));
    block.append(line);
  }
  for (const [title, labels] of [[mundo.frozen ? "At capture" : "Tools in use", info.tools],
    ["Available",info.available],["Observed across sessions",info.observed]]) {
    if (!labels.length) continue;
    const observed = no("div","provider-observed");
    observed.append(no("strong","",title));
    for (const label of labels) observed.append(no("span","",label));
    block.append(observed);
  }
  item.append(block);
}
function ficha(l, mundo, { podeVer, atividade, lider = false, modelo = null, hasOtherReports = false, focused=false, disconnected=false }) {
  const item = no("article", "uso-ficha");
  item.dataset.instancia = l.p.id;
  item.append(cabecalho(l, podeVer, lider, atividade, modelo));
  if (focused) catalogo(item,l.p,mundo,disconnected || l.maquina?.alcancavel===false);
  if (isSessionView(mundo) && !atividade && !l.janelas.length) {
    const rooms = mundo.salas.filter((s) => !s.arquivada && s.provedor === l.p.id);
    const tarefas = rooms.map((s) => ({ sala: s.id, modelo: s.modelo }));
    if (modelo) tarefas.sort((a, b) => Number(b.modelo === modelo) - Number(a.modelo === modelo));
    item.append(porModelo({ ...l, tarefas }, mundo, podeVer, true));
    return item;
  }
  if (modelo && !atividade && !hasOtherReports) {
    const nome = l.p.modelos.find((m) => m.id === modelo)?.nome ?? modelo;
    const n = l.tarefas.filter((t) => t.modelo === modelo).length;
    item.append(no("p", "uso-foco", juntar(U.emFoco(nome), l.trabalhando == null ? U.semLeitura : U.detalheModelo(n))));
  }
  if (atividade && l.trabalhando) item.append(porModelo(l, mundo, podeVer));
  else if (!atividade && (l.janelas.length || l.p.reservas?.length)) item.append(medidas(l, mundo.agora));
  else {
    const mensagem = atividade ? (l.trabalhando == null ? U.semLeitura : U.semAtividade)
      : mundo.loadingLinked ? T.checkingLinked : hasOtherReports ? U.noLocal
      : l.maquina?.local === false ? T.usoRemotoNaoInformado : T.usoNaoInformado;
    item.append(no("p", "uso-sem", mensagem));
  }
  return item;
}

// O seletor continua nativo (inclusive teclado e toque). A cópia
// visual pode quebrar linha onde o controle de uma linha cortaria o nome.
export function exibirOpcao(select) {
  const atual = select.selectedOptions[0];
  const nome = atual?.value ? atual.textContent : T.todos;
  const rotulo = select.parentElement.querySelector(".opcao-valor");
  if (rotulo && rotulo.textContent !== nome) rotulo.textContent = nome;
}
export function comRotulo(select, nome) {
  const campo = no("label", "opcao");
  const valor = no("span", "opcao-valor");
  valor.setAttribute("aria-hidden", "true");
  campo.append(no("span", "opcao-rotulo", nome), valor, select);
  select.addEventListener("input", () => exibirOpcao(select));
  select.addEventListener("change", () => exibirOpcao(select));
  exibirOpcao(select);
  return campo;
}

function opcoes(select, pares) {
  const anterior = select.value;
  const assinatura = JSON.stringify(pares);
  if (select.dataset.opcoes === assinatura) return;
  select.dataset.opcoes = assinatura;
  select.replaceChildren(...pares.map(([id, nome]) => new Option(nome, id)));
  if (pares.some(([id]) => id === anterior)) select.value = anterior;
}

export function criarPainelDeUso({ aoCobrir, aoVerRack, aoVerSala, temCena }) {
  const abrir = el("abrir-uso"), dialogo = el("uso"), corpo = el("uso-corpo");
  const ambiente = el("uso-ambiente"), periodo = el("uso-periodo");
  for (const [filtro, nome] of [[ambiente, T.ambienteGenerico], [periodo, T.periodo]]) {
    const proximo = filtro.nextSibling, pai = filtro.parentNode;
    pai.insertBefore(comRotulo(filtro, nome), proximo);
  }
  const todos = el("uso-todos"), limites = el("uso-limites"), atividade = el("uso-atividade");
  let mundo = null, foco = null, modelo = null, emAtividade = false, semConexao = false;
  let assinatura = null;
  opcoes(periodo, [["", U.periodos], ...Object.entries(T.janelaDeCota).map(([id, t]) => [id, id === "outra" ? U.outros : t])]);

  function desenhar(reiniciar = false, ambienteInicial = null) {
    if (!dialogo.open || !mundo) return;
    opcoes(ambiente, [["", U.ambientes], ...mundo.ambientes.map((a) => [a.id, juntar(a.nome, !a.alcancavel && T.foraDeAlcance)])]);
    if (ambienteInicial && mundo.ambientes.some((a) => a.id === ambienteInicial)) ambiente.value = ambienteInicial;
    const maquina = mundo.ambientes.find((a) => a.id === ambiente.value);
    const filtro = { ambiente: ambiente.value || null, tipo: emAtividade ? null : periodo.value || null };
    const { linhas, emAtividade: ativas, medidas: atuais, semProvedor, totalProvedores, totalEmCurso } = compararUso(mundo, filtro);
    // Um vínculo pode expor o trabalho ao vivo sem informar cota. O toque
    // no letreiro desse prédio abre a atividade que temos para mostrar.
    if (ambienteInicial && totalEmCurso > 0 && !linhas.some((l) => l.janelas.length || l.p.reservas?.length)) emAtividade = true;
    const selecionada = foco && linhas.find((l) => l.p.id === foco);
    if (foco && !selecionada) {
      // Ainda pode existir um rack desenhado a partir da sala quando o
      // catálogo some. Seu toque abre as tarefas que continuam observáveis.
      foco = modelo = null;
      if (semProvedor.length) emAtividade = true;
    }
    // Host limits can arrive or disappear while the panel is open. An
    // expired or filtered limit still belongs to the usage view.
    const sessions = isSessionView(mundo) && !mundo.provedores.some((p) => p.cota?.janelas?.length);
    limites.textContent = sessions ? "On the map" : T.limites;
    limites.hidden = sessions && !linhas.length && semProvedor.length > 0;
    atividade.hidden = sessions && totalEmCurso == null;
    if (limites.hidden) emAtividade = true;
    if (atividade.hidden) emAtividade = false;
    ambiente.hidden = Boolean(foco) || mundo.ambientes.length < 2;
    periodo.hidden = sessions || emAtividade || Boolean(foco);
    exibirOpcao(ambiente);
    exibirOpcao(periodo);
    todos.hidden = !foco;
    limites.setAttribute("aria-pressed", String(!emAtividade));
    atividade.setAttribute("aria-pressed", String(emAtividade));
    const visiveis = selecionada ? [selecionada] : emAtividade ? ativas : sessions ? linhas : linhas.filter((l) => l.janelas.length || l.p.reservas?.length);
    const sem = selecionada || sessions ? [] : linhas.filter((l) => emAtividade ? l.trabalhando == null : !l.janelas.length && !l.p.reservas?.length);
    const avulsas = emAtividade && !selecionada ? semProvedor : [];
    const contagem = totalEmCurso == null ? U.semLeitura : U.atividade(totalEmCurso);
    el("uso-resumo").textContent = semConexao ? juntar(U.anterior, hora(mundo.agora))
      : selecionada ? juntar(nomeDoCentro(selecionada.p), selecionada.maquina?.nome)
      : sessions ? emAtividade ? "Active sessions on the map" : "Providers reported by mapped sessions"
      : juntar(totalProvedores ? U.total(atuais.length, totalProvedores) : null, contagem);
    const falha = mundo.fontes?.some((f) => f.id === "cota" && f.estado !== "ok");
    const mensagem = semConexao ? U.conexao : mundo.loadingLinked ? T.loadingLinked : falha ? U.falha : "";
    el("uso-aviso").textContent = mensagem;
    el("uso-aviso").hidden = !mensagem;
    const contexto = { atividade: emAtividade, podeVer: temCena(), modelo };
    const conteudo = [];
    if (sessions && !emAtividade && visiveis.length && !semConexao) conteudo.push(no("p", "uso-criterio",
      capabilitiesFor(mundo).isolated ? "The host has not shared usage limits. Open a session below for details."
        : "Open a session below to see its details. These local records do not include account limits."));
    else if (!selecionada && visiveis.length && !semConexao) conteudo.push(no("p", "uso-criterio",
      emAtividade ? U.criterioAtividade : juntar(U.criterio, U.comparacao, U.relogio)));
    const maior = (l) => emAtividade ? l?.trabalhando : l?.atual?.usado;
    const unico = !semConexao && !selecionada && !avulsas.length && maior(visiveis[0]) > 0 && maior(visiveis[0]) !== maior(visiveis[1]);
    const others = selecionada && !emAtividade && !selecionada.atual ? otherReports(selecionada.p, atuais) : [];
    for (const [i, l] of visiveis.entries()) conteudo.push(ficha(l, mundo, {
      ...contexto, focused:selecionada?.p.id===l.p.id, disconnected:semConexao, lider: unico && i === 0, hasOtherReports: !!others.length,
    }));
    if (others.length) {
      conteudo.push(no("h3", "uso-criterio", U.linkedReports));
      for (const report of others) conteudo.push(ficha(report, mundo, { ...contexto, modelo: null }));
    }
    for (const grupo of avulsas) conteudo.push(semCatalogo(grupo, mundo));
    if (!visiveis.length && !avulsas.length) {
      const vazio = sessions ? "No mapped sessions currently report a provider or activity."
        : maquina?.alcancavel === false ? U.rede : !linhas.length && !filtro.tipo ? U.semProjeto
        : emAtividade ? (sem.length === linhas.length ? U.semLeitura : U.semAtividade) : filtro.tipo ? U.semMedida : U.fonte;
      conteudo.push(no("p", "uso-vazio", vazio));
    }
    if (sem.length) {
      const outros = no("details", "uso-outros");
      outros.open = !visiveis.length || Boolean(!reiniciar && corpo.querySelector("details[open]"));
      outros.append(no("summary", "", emAtividade ? U.semLeitura : U.semCota(sem.length)));
      for (const l of sem) outros.append(ficha(l, mundo, contexto));
      conteudo.push(outros);
    }
    const ativo = document.activeElement;
    const chave = !reiniciar && corpo.contains(ativo) && ativo.dataset.chaveUso;
    for (const linha of conteudo) for (const b of linha.querySelectorAll("button,summary")) {
      b.dataset.chaveUso = JSON.stringify([b.dataset.irRack, b.dataset.modelo, b.dataset.irSala, b.closest("[data-instancia]")?.dataset.instancia]);
    }
    const y = corpo.scrollTop;
    const topo = dialogo.scrollTop;
    corpo.replaceChildren(...conteudo);
    if (chave) (corpo.querySelector(`[data-chave-uso="${CSS.escape(chave)}"]`) ?? corpo).focus({ preventScroll: true });
    corpo.scrollTop = reiniciar ? 0 : y;
    dialogo.scrollTop = reiniciar ? 0 : topo;
  }

  function atualizar(novo, desconectado = false) {
    mundo = novo && desconectado ? { ...novo, disconnected: true } : novo;
    semConexao = desconectado;
    if (!mundo) return;
    const dados = compararUso(mundo);
    // Não refaz a janela aberta por atividade alheia (cursor, registro de leitura etc.).
    const nomes = new Map(mundo.salas.map((s) => [s.id, s.nome]));
    const tarefas = (l) => l.tarefas.map((t) => [t, nomes.get(t.sala)]);
    const mapped = isSessionView(mundo) && [mundo.salas.map((s) =>
      [s.id, s.provedor, s.modelo, s.nome, s.projeto, s.atualizadaEm]), mundo.projetos.map((p) => [p.id, p.nome])];
    const chave = JSON.stringify([semConexao, temCena(), mundo.loadingLinked, mapped, mundo.fontes?.map((f) => [f.id, f.estado]), mundo.ambientes.map((a) => [a.id, a.nome, a.alcancavel]),
      mundo.salas.filter(s=>s.ferramenta && !s.arquivada).map(s=>[s.id,s.provedor,s.ferramenta.tipo]),
      dados.semProvedor.map(tarefas),
      dados.linhas.map((l) => [l.p, l.trabalhando, l.janelas.map((j) => [j.vencida, voltaEmTexto(j.voltaEm, mundo.agora)]), tarefas(l)])]);
    if (assinatura === chave) return;
    assinatura = chave;
    resumo(abrir, dados, semConexao, mundo.ambientes.length > 1, isSessionView(mundo));
    desenhar();
  }
  function mostrar(id = null, idModelo = null, { atividade = false, ambiente: ambienteInicial = null } = {}) {
    if (!mundo) return;
    foco = id;
    modelo = idModelo;
    emAtividade = atividade;
    ambiente.value = periodo.value = "";
    if (!dialogo.open) {
      dialogo.showModal();
      aoCobrir(true);
    }
    desenhar(true, ambienteInicial);
  }
  abrir.addEventListener("click", () => mostrar());
  todos.addEventListener("click", () => { mostrar(); limites.focus(); });
  atividade.addEventListener("click", () => { emAtividade = true; desenhar(true); });
  limites.addEventListener("click", () => { emAtividade = false; desenhar(true); });
  for (const filtro of [ambiente, periodo]) filtro.addEventListener("change", () => desenhar(true));
  // O rack abre no pointerup. Somente um novo gesto no fundo pode fechar a janela.
  let backdrop = null;
  const outside = (e) => {
    if (e.target !== dialogo) return false;
    const r = dialogo.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  dialogo.addEventListener("pointerdown", (e) => {
    backdrop = outside(e) && e.button === 0 ? e.pointerId : null;
  });
  dialogo.addEventListener("pointercancel", () => { backdrop = null; });
  dialogo.addEventListener("close", () => { backdrop = null; });
  dialogo.addEventListener("click", (e) => {
    const startedOutside = backdrop !== null && (e.pointerId == null || backdrop === e.pointerId);
    backdrop = null;
    if (startedOutside && outside(e)) dialogo.close();
  });
  dialogo.addEventListener("close", () => { if (!dialogo.open) aoCobrir(false); });
  corpo.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    dialogo.close();
    if (b.dataset.irRack) aoVerRack(b.dataset.irRack, b.dataset.modelo, b.dataset.salaAtiva, b.dataset.ambiente);
    if (b.dataset.irSala) aoVerSala(b.dataset.irSala);
  });
  return { atualizar, mostrar, aberto: () => dialogo.open };
}
