// Do mundo neutro para o que o pacote de conteúdo desenha: os dados de um andar e a planta dele.
// Funções puras, sem 3D. A planta sai só das vagas: a mesma vaga cai sempre no mesmo lugar.

import { janelaComPeriodo, ponteEmTexto, voltaEmTexto } from "../nucleo/texto.js";
import { T } from "../nucleo/textos.js";
import { isSessionView } from "../nucleo/tools.js";
import { compararUso, escopoDaJanela, limitesDaCota, nomeDoCentro, outputSummary } from "../nucleo/uso.js";

/**
 * As salas do andar: as do arquivo (`arquivada: true`, marco 4) vêm na mesma lista e não se desenham no andar
 * (vão para o porão do prédio). Igual a `noAndar` de nucleo/mundo.js, sem depender do módulo do núcleo.
 */
export const salasNoAndar = (mundo) => (mundo?.salas ?? []).filter((s) => !s.arquivada);

/** Tamanho de uma sala e distância entre os centros de duas salas vizinhas, em módulos. */
export const SALA = { largura: 6, profundidade: 5, passo: 7 };
const FILEIRAS = [-5.5, 2]; // z do centro da fileira do fundo e da fileira da frente
const VAOS_DO_PROVEDOR = [-6.5, -2.75, 1];
/** Quantas baias de subagente uma sala tem; quem passa disso vira "+N" na placa (a lista traz todos). */
export const TETO_DE_BAIAS = 4;
/** Mantido para quem ainda conta subagentes em pé: hoje cada um tem baia, até o teto. */
export const TETO_DE_ESTAGIARIOS = TETO_DE_BAIAS;
/** Quantos provedores ganham vão na sala dos servidores: os que as salas do andar usam vêm primeiro. */
export const TETO_DE_PROVEDORES = 6;
/** Quantos racks (um por modelo) cabem no vão de um provedor; o mesmo teto do pacote de conteúdo. */
export const TETO_DE_RACKS = 3;
/** Quantos pedidos ganham figura na fila da sua mesa; o resto vira um número no fim dela. */
export const TETO_DA_FILA = 8;

/**
 * Os andares que têm sala, na ordem em que cada projeto apareceu pela primeira vez (não muda entre
 * execuções), com quantos pedidos esperam em cada um. `vazios` conta os projetos sem sala nenhuma.
 */
export function andares(mundo, { andar = null } = {}) {
  // Com `andar`, só os andares do prédio dele (o mesmo ambiente): os botões do nível do prédio.
  const predio = andar ? mundo.projetos.find((p) => p.id === andar)?.ambiente : undefined;
  const pedidos = new Map();
  for (const f of mundo.fila) {
    const projeto = salasNoAndar(mundo).find((s) => s.id === f.sala)?.projeto;
    pedidos.set(projeto, (pedidos.get(projeto) ?? 0) + 1);
  }
  const comSala = mundo.projetos.filter((p) => p.salas > 0 && (predio === undefined || p.ambiente === predio)).sort((a, b) => a.tom - b.tom || (a.id < b.id ? -1 : 1));
  return {
    andares: comSala.map((p) => ({ id: p.id, nome: p.nome, ambiente: mundo.ambientes.find((a) => a.id === p.ambiente)?.nome ?? null, salas: p.salas, pedidos: pedidos.get(p.id) ?? 0 })),
    vazios: mundo.projetos.filter((p) => predio === undefined || p.ambiente === predio).length - comSala.length,
  };
}

/** O andar que a cena mostra: o da sala em foco; senão o do pedido mais antigo; senão o mais cheio. */
export function andarEmFoco(mundo, salaAtual = null) {
  const daSala = (id) => salasNoAndar(mundo).find((s) => s.id === id)?.projeto ?? null;
  const preferred = mundo.modo === "projects" && mundo.salas.find(s => !s.arquivada &&
    (s.estado === "trabalhando" && s.processing !== false || s.subagentes?.ativos));
  return daSala(salaAtual) ?? daSala(mundo.fila[0]?.sala) ?? preferred?.projeto ?? [...mundo.projetos].sort((a, b) => b.salas - a.salas || (a.id < b.id ? -1 : 1))[0]?.id ?? null;
}


// Título de conversa de verdade passa de 80 letras, e uma placa desse tamanho cobre a sala vizinha.
// Na cena o nome é cortado; o nome inteiro continua na lista ao lado.
export const TETO_DO_NOME = 36;
const TETO_DO_NOME_CURTO = 26;
/** O nome que a placa mostra de longe, em letra grande. */
export const TETO_DO_NOME_DE_LONGE = 14;

const SEGMENTADOR = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
/**
 * As letras de um texto como quem lê as vê: um emoji composto ou uma letra com acento solto conta uma
 * (cortar no meio delas deixaria meio emoji na placa).
 */
export function letrasDe(texto) {
  const t = String(texto ?? "").normalize("NFC");
  return SEGMENTADOR ? Array.from(SEGMENTADOR.segment(t), (s) => s.segment) : [...t];
}
const limpar = (nome) => String(nome ?? "").normalize("NFC").replace(/\s+/g, " ").trim();
// O que não desenha nada: o que o Unicode manda ignorar (junção e não-junção de largura zero, seletor de
// variação, hífen opcional, espaço de largura zero, marcas de direção) e o braille vazio.
const INVISIVEL = /[\p{Default_Ignorable_Code_Point}\u2800]/gu;
/**
 * O texto sem o que não desenha nada. É a chave com que a placa de longe junta os nomes que começam
 * iguais e acha os textos que se confundiriam: dois textos com a mesma chave nunca vão para duas salas
 * diferentes. A chave erra para o lado seguro: há marca que muda o desenho (a junção de um emoji
 * composto, o seletor de variação, as letras de uma bandeira de região), e dois nomes que só diferem
 * nela são nomes diferentes, cada um com o seu texto, e o segundo ganha número. O texto desenhado nunca
 * perde as marcas, e só nome igual letra por letra leva a mesma placa.
 */
export const aVista = (texto) => String(texto ?? "").replace(INVISIVEL, "");
const vista = (texto) => aVista(texto).toLowerCase();
// As reticências do próprio nome contam: logo depois vêm as do corte, e duas seguidas não dizem nada a mais.
const SEPARADORES_NO_FIM = /[\s·,;:(+–—…-]+$/u;
/** Tira os separadores do fim; se o texto for só separadores, fica como está (senão sobrariam só as reticências). */
const semSeparadorNoFim = (texto) => texto.replace(SEPARADORES_NO_FIM, "") || texto.replace(/[\s…]+$/u, "") || texto.trimEnd();

/** Corta um nome no teto, de preferência no fim de uma palavra, e marca o corte com reticências. */
export function encurtar(nome, teto = TETO_DO_NOME) {
  const texto = limpar(nome);
  const letras = letrasDe(texto);
  if (letras.length <= teto) return texto;
  const corte = letras.slice(0, teto - 1).join("");
  const espaco = corte.lastIndexOf(" ");
  return `${semSeparadorNoFim(espaco >= teto * 0.6 ? corte.slice(0, espaco) : corte)}…`;
}

/**
 * Os dados de um andar, na forma que o pacote desenha.
 * @param fabricanteDoModelo função do pacote: id do modelo → fabricante (para a marca), ou null
 * @param trocas { [idDaSala]: idDoModeloAnterior } para as salas com a troca de modelo em andamento
 */
export function dadosDoAndar(mundo, idDoProjeto, { fabricanteDoModelo = () => null, trocas = {}, destaque = null } = {}) {
  const projeto = mundo.projetos.find((p) => p.id === idDoProjeto);
  if (!projeto) return null;
  const ambiente = mundo.ambientes.find((a) => a.id === projeto.ambiente) ?? { id: projeto.ambiente ?? "?", nome: T.ambienteGenerico };
  const salasDoMundo = salasNoAndar(mundo).filter((s) => s.projeto === idDoProjeto);
  const nomes = nomesDistintos(salasDoMundo.map((s) => s.nome), TETO_DO_NOME);
  const deLonge = planoDeLonge(salasDoMundo.map((s) => s.nome));
  const vagas = salasDoMundo.map((s) => s.vaga);
  // Sem vaga (ou com vaga repetida, que o núcleo não dá), vale a ordem das salas.
  const reservas = reservasDeLonge(deLonge.map((p) => p.texto), new Set(vagas.filter(Number.isInteger)).size === vagas.length ? vagas : vagas.map((_, i) => i));
  const salas = salasDoMundo.map((s, i) => ({
    id: s.id,
    nome: nomes[i],
    nomeCurto: deLonge[i].texto,
    nomeCurtoInteiro: deLonge[i].inteiro,
    nomeCurtoReserva: reservas[i],
    estado: s.estado,
    pedido: s.pedido?.tipo ?? null,
    provedor: s.provedor,
    modelo: s.modelo,
    esforco: s.esforco,
    subagentes: Math.min(TETO_DE_BAIAS, s.subagentes.ativos),
    ...baiasDaSala(s.estagiarios ?? []),
    tela: s.tela,
    vaga: s.vaga,
    ...(trocas[s.id] ? { troca: { de: trocas[s.id] } } : {}),
  }));
  const daqui = new Set(salas.map((s) => s.id));
  // A fila da sua mesa é uma só: quem espera em outro andar também aparece nela, com o nome do andar.
  const naFila = mundo.fila.slice(0, TETO_DA_FILA);
  const deFora = naFila.filter((f) => !daqui.has(f.sala)).map((f) => mundo.salas.find((s) => s.id === f.sala)).filter(Boolean);

  // Provedores: primeiro os que as salas deste andar usam, depois os que têm cota conhecida.
  const usados = new Set(salas.map((s) => s.provedor));
  // Os racks são uma janela sobre o catálogo daquele ambiente. A escolha explícita sempre cabe,
  // inclusive quando passa de seis provedores ou três modelos. A fila global não reserva rack.
  const catalogo = mundo.provedores.filter((p) => p.ambiente == null || p.ambiente === projeto.ambiente);
  const limites = new Map(catalogo.map((p) => [p.id, limitesDaCota(p.cota, mundo.agora)]));
  // A provider is shared by all floors of this building. Use the same
  // environment filter as the signs and Running now, never a preview
  // of another environment's quota. Keep unknown local racks available.
  const { emAtividade, semProvedor } = compararUso(mundo, { ambiente: projeto.ambiente });
  const atividade = new Map(emAtividade.map(({ p, tarefas }) => [p.id, tarefas]));
  for (const { tarefas } of semProvedor) for (const task of tarefas) {
    const id = task.provedor;
    if (!id || mundo.provedores.some((p) => p.id === id)) continue;
    if (!atividade.has(id)) atividade.set(id, []);
    atividade.get(id).push(task);
  }
  const escolhido = destaque?.provedor;
  if (escolhido && usados.has(escolhido) && !mundo.provedores.some((p) => p.id === escolhido)) {
    catalogo.push({ id: escolhido, nome: escolhido, modelos: [] });
  }
  const prioridade = (p) => p.id === escolhido ? 3 : usados.has(p.id) ? 2 : atividade.has(p.id) ? 1 : 0;
  // A local product with no limits may still offer a clearly attributed
  // preview from a different environment. Its own battery stays unmeasured.
  const elsewhere = new Set(ambiente.local ? mundo.provedores.filter((p) => p.ambiente && p.ambiente !== ambiente.id &&
    p.origem && p.cota && mundo.ambientes.some((a) => a.id === p.ambiente && a.alcancavel) &&
    limitesDaCota(p.cota, mundo.agora).atual).map((p) => p.origem) : []);
  const provedores = catalogo
    .filter((p) => prioridade(p) || p.cota || p.reservas?.length || elsewhere.has(p.origem))
    .sort((a, b) => prioridade(b) - prioridade(a) || (a.id < b.id ? -1 : 1))
    .slice(0, TETO_DE_PROVEDORES)
    .map((p) => {
      const { atual, parcial, grupos = [] } = limites.get(p.id) ?? {};
      // Um galão ao lado da bateria só pode representar a mesma conta.
      // No caso de várias, os créditos ficam identificados na ficha.
      const creditos = p.cota ? p.cota.outras?.length ? null : atual?.creditos
        : p.reservas?.length === 1 ? p.reservas[0].creditos : null;
      const ativos = new Set((atividade.get(p.id) ?? []).map((t) => t.modelo).filter(Boolean));
      const modelosUsados = new Set(salas.filter((s) => s.provedor === p.id).map((s) => s.modelo));
      const ordem = (m) => p.id === escolhido && m.id === destaque?.modelo ? 3
        : modelosUsados.has(m.id) ? 2 : Number(ativos.has(m.id));
      const opcoes = [...p.modelos];
      // O T3 pode omitir do catálogo um modelo ainda em uso por um subagente.
      for (const sala of salasDoMundo) for (const t of sala.estagiarios ?? []) {
        if (t.provedor !== p.id || !t.modelo || opcoes.some((m) => m.id === t.modelo)) continue;
        if (ativos.has(t.modelo) || (p.id === escolhido && t.modelo === destaque?.modelo)) {
          opcoes.push({ id: t.modelo, nome: t.modelo, niveis: [] });
        }
      }
      const modelos = opcoes.sort((a, b) => ordem(b) - ordem(a)).slice(0, TETO_DE_RACKS);
      return {
        id: p.id,
        nome: nomeDoCentro(p),
        ...(p.origem ? { origem: p.origem } : {}),
        estado: estadoDoProvedor(p.estado),
        selecionado: p.id === escolhido && destaque?.marcar ? destaque.modelo : null,
        cota: atual ? Math.max(0, 1 - atual.usado) : null,
        reset: atual?.usado >= 1 ? voltaEmTexto(atual.voltaEm, mundo.agora) : null,
        janela: janelaMostrada(p.cota, atual),
        creditos: Number.isInteger(creditos) && creditos >= 0 ? creditos : null,
        // Na mesma conta, cada grupo de modelos tem seu próprio limite.
        saldos: grupos.filter((g) => g.atual).map((g) => ({
          nome: p.cota?.outras?.length ? [T.uso.conta(g.atual.indiceConta + 1), g.grupo].filter(Boolean).join(" · ") : g.grupo,
          janela: janelaComPeriodo(g.atual), tipo: g.atual.tipo, livre: 1 - g.atual.usado,
          periodo: escopoDaJanela(g.atual).prazo || (g.atual.tipo !== "outra" ? T.janelaDeCota[g.atual.tipo] : null),
        })),
        parcial: Boolean(parcial),
        aguardando: Boolean(p.cota && !atual),
        modelos: modelos.map((m) => ({ id: m.id, nome: m.nome, fabricante: fabricanteDoModelo(m.id), esforcos: m.niveis })),
      };
    });
  // Modelo que nenhum provedor com vão anuncia ainda assim precisa de nome e marca na placa. O provedor
  // dele ganha vão enquanto houver (até o teto); depois do teto fica em `semVao`: a placa da sala diz o
  // modelo e o provedor, mas a sala dos servidores não abre mais uma coluna e a sala fica sem cabo.
  const semVao = [];
  for (const s of [...salasDoMundo, ...deFora]) {
    // A saved model name still belongs on its desk. Without a reported
    // provider there is no addressable rack, cable or usage action.
    if (isSessionView(mundo) && !s.provedor) continue;
    for (const [id, daSala] of [[s.modelo, true], [trocas[s.id], false]]) {
      if (!id) continue;
      // O modelo da sala precisa estar na lista do provedor dela (é lá que ficam o rack e a ponta do cabo),
      // mesmo que outro provedor também o tenha; o de antes da troca só precisa de nome: basta alguém ter.
      const tem = (p) => Boolean(p?.modelos.some((m) => m.id === id));
      const comLugar = [...provedores, ...semVao];
      if (daSala ? tem(comLugar.find((p) => p.id === s.provedor)) : comLugar.some(tem)) continue;
      // O modelo que a sala usa fica com o provedor dela, anuncie ele o modelo ou não. O modelo de antes de
      // uma troca pode ser de outro provedor: fica com o da sala se ele o anuncia, senão com quem o anuncia.
      const daSalaNoMundo = mundo.provedores.find((p) => p.id === s.provedor);
      const anuncia = (p) => p?.modelos.some((m) => m.id === id);
      const outro = daSala || anuncia(daSalaNoMundo) ? null : catalogo.find(anuncia);
      const idDoDono = outro ? outro.id : s.provedor;
      const noMundo = outro ?? daSalaNoMundo;
      const anunciado = noMundo?.modelos.find((m) => m.id === id) ?? catalogo.flatMap((p) => p.modelos).find((m) => m.id === id);
      let dono = provedores.find((p) => p.id === idDoDono) ?? semVao.find((p) => p.id === idDoDono);
      if (!dono) (provedores.length < TETO_DE_PROVEDORES && daqui.has(s.id) ? provedores : semVao).push((dono = { id: idDoDono ?? "?", nome: noMundo?.nome ?? String(idDoDono ?? T.provedorGenerico), estado: estadoDoProvedor(noMundo?.estado), cota: null, reset: null, janela: null, creditos: null, modelos: [] }));
      dono.modelos.push({ id, nome: anunciado?.nome ?? id, fabricante: fabricanteDoModelo(id), esforcos: anunciado?.niveis ?? [] });
    }
  }

  // Cada vão desenha até 3 racks: os primeiros modelos da lista (os que as salas usam vêm antes, na ordem
  // em que o provedor os anuncia). Um quarto modelo usado no andar continua com nome na placa da sala,
  // mas sem rack (`rack: false`).
  for (const p of provedores) {
    // Um modelo em uso pode estar omitido do catálogo curto que a fonte devolve.
    if (p.id === escolhido && destaque?.modelo) p.modelos.sort((a, b) => Number(b.id === destaque.modelo) - Number(a.id === destaque.modelo));
    p.modelos.forEach((m, i) => (m.rack = i < TETO_DE_RACKS));
    // Mudanças fora dos três racks visíveis não exigem remontar a sala de servidores.
    const tasks = atividade.get(p.id) ?? [];
    p.output = outputSummary(tasks);
    const ativos = new Set(tasks.map((t) => t.modelo));
    p.emCurso = p.modelos.filter((m) => m.rack && ativos.has(m.id)).map((m) => m.id).sort();
  }
  // O cabo de cada sala vai até o rack do modelo dela: só quando o provedor tem vão e o modelo tem rack.
  // Pulsa enquanto a sala trabalha.
  const racks = new Map(provedores.map((p) => [p.id, new Set(p.modelos.filter((m) => m.rack).map((m) => m.id))]));
  // Provedor sem uso (a cota chegou a 100%): a sala dele que não está trabalhando mostra o relógio da volta
  // na placa (cena 3: quem trabalhava para e espera o reset). A cota não vence o estado: sala que o T3 dá
  // como trabalhando (com crédito, por exemplo) continua trabalhando, com o cabo pulsando.
  const semUso = new Map([...limites].filter(([, l]) => l.esgotou).map(([id, l]) => [id, voltaEmTexto(l.atual.voltaEm, mundo.agora)]));
  for (const sala of salas) {
    const s = salasDoMundo.find((x) => x.id === sala.id);
    // A ferramenta vale enquanto a thread está aberta no meio do trabalho, também esperando você (a regra
    // de `nucleo/`, a mesma da lista): é assim que a bancada da pergunta acende enquanto a pergunta espera.
    sala.ferramenta = sala.estado === "trabalhando" || sala.estado === "precisa-de-voce" ? ferramentaDaSala(s.ferramenta) : null;
    sala.irmas = s.irmas && typeof s.irmas.grupo === "string" && Number.isInteger(s.irmas.ordem) ? { grupo: s.irmas.grupo, ordem: s.irmas.ordem } : null;
    sala.semUso = semUso.has(sala.provedor) && sala.estado !== "encerrada" && sala.estado !== "trabalhando" ? { volta: semUso.get(sala.provedor) } : null;
  }
  for (const [i, sala] of salas.entries()) {
    const pulsa = sala.estado === "trabalhando" && salasDoMundo[i].processing !== false && atividade.has(sala.provedor);
    sala.cabo = racks.get(sala.provedor)?.has(sala.modelo) ? { provedor: sala.provedor, modelo: sala.modelo, pulsa } : null;
  }

  return {
    ambiente: { id: ambiente.id, nome: encurtar(ambiente.nome, TETO_DO_NOME_CURTO) },
    andar: { id: projeto.id, nome: encurtar(projeto.nome, TETO_DO_NOME_CURTO) },
    ...(isSessionView(mundo) ? { sessionFloor: true } : {}),
    salas,
    voce: {
      nome: T.voce,
      fila: naFila.flatMap((f) => {
        if (daqui.has(f.sala)) return [{ sala: f.sala, tipo: f.tipo }];
        const s = deFora.find((x) => x.id === f.sala);
        if (!s) return [];
        return [{ sala: f.sala, tipo: f.tipo, fora: { nome: encurtar(s.nome), andar: encurtar(mundo.projetos.find((p) => p.id === s.projeto)?.nome ?? T.outroAndar, TETO_DO_NOME_CURTO), vaga: s.vaga, provedor: s.provedor, modelo: s.modelo } }];
      }),
      mais: mundo.fila.length - naFila.length,
      // Pedido de visitante pendente (cena 6): quantos; a cena desenha um na praça.
      visitantes: Array.isArray(mundo.voce?.visitantes) ? mundo.voce.visitantes.length : 0,
    },
    ...sensorDoAndar(mundo, projeto, salas),
    provedores: provedores.map((p) => ({ ...p, nome: encurtar(p.nome, TETO_DO_NOME_CURTO) })),
    semVao: semVao.map((p) => ({ ...p, nome: encurtar(p.nome, TETO_DO_NOME_CURTO) })),
    tons: { ambiente: mundo.ambientes.find((a) => a.id === ambiente.id)?.tom ?? 0, projeto: projeto.tom, modelos: mundo.tonsDeModelo },
  };
}

/** Os estados de provedor que a cena conhece; o resto (inclusive a falta de estado) é `null`: a fonte não informa. */
export const ESTADOS_DO_PROVEDOR = ["pronto", "aviso", "desligado", "deslogado", "ausente"];
const estadoDoProvedor = (estado) => (ESTADOS_DO_PROVEDOR.includes(estado) ? estado : null);
/** Quantas letras o nome da janela tem na placa do provedor (o nome inteiro fica na lista). */
export const TETO_DO_NOME_DA_JANELA = 12;
/** O nome curto da janela que a bateria mostra (a de maior uso), ou null quando a cota não diz qual é. */
function janelaMostrada(cota, atual) {
  const conta = atual?.indiceConta ? cota?.outras?.[atual.indiceConta - 1] : cota;
  if (!atual?.id || !conta?.janelas?.some((j) => j.id === conta.janela)) return null;
  const nome = janelaComPeriodo(atual);
  // "Group · Weekly" e "Group · 5-hour" não podem virar a mesma abreviatura.
  const i = nome.lastIndexOf(" · ");
  if (i > 0 && letrasDe(nome).length > TETO_DO_NOME_DA_JANELA) {
    const sufixo = nome.slice(i + 3);
    const teto = TETO_DO_NOME_DA_JANELA - letrasDe(sufixo).length - 1;
    if (teto >= 3) return encurtar(nome.slice(0, i), teto) + " " + sufixo;
  }
  return encurtar(nome, TETO_DO_NOME_DA_JANELA);
}

/**
 * Nomes cortados para a cena, sem que dois nomes diferentes virem o mesmo: quando o corte iguala dois
 * nomes, os dois mostram o começo e o fim ("Revisar o pedido…da cliente nova"), que costuma ser o que difere.
 */
export function nomesDistintos(nomes, teto) {
  const cortados = nomes.map((n) => encurtar(n, teto));
  const iguais = new Map();
  cortados.forEach((c, i) => iguais.set(c, [...(iguais.get(c) ?? []), i]));
  for (const indices of iguais.values()) {
    const originais = new Set(indices.map((i) => String(nomes[i] ?? "").replace(/\s+/g, " ").trim()));
    if (indices.length < 2 || originais.size < 2) continue;
    for (const i of indices) {
      const letras = [...String(nomes[i] ?? "").replace(/\s+/g, " ").trim()];
      if (letras.length <= teto) continue;
      const fim = Math.max(3, Math.floor((teto - 1) * 0.4));
      const comeco = teto - 1 - fim;
      cortados[i] = `${letras.slice(0, comeco).join("").trimEnd()}…${letras.slice(-fim).join("").trimStart()}`;
    }
  }
  return cortados;
}

/** Quantas letras do começo do nome ficam antes das reticências no nome de longe. */
export const LETRAS_VISTAS_DE_LONGE = 3;
/**
 * Até quantas letras tem o nome de longe de quem começa igual a outro do andar. A placa mostra esse
 * nome inteiro, apertando na horizontal o quanto for preciso (`nomeCurtoInteiro`): é isso que garante
 * que dois nomes diferentes nunca desenham o mesmo texto. Letra larga (ideograma, emoji) conta por duas.
 */
export const LETRAS_INTEIRAS_DE_LONGE = 9;
const TAMANHO_DA_CAUDA = LETRAS_INTEIRAS_DE_LONGE - LETRAS_VISTAS_DE_LONGE - 1;
const SEPARADORES = /[\s·,;:()+–—-]+/u;
const SEPARADOR = /[\s·,;:()+–—-]/u;
const SEPARADORES_NO_COMECO = /^[\s·,;:()+–—-]+/u;
/** Pontuação solta no começo de um trecho ("….2.0"): sai, se sobrar alguma coisa. */
const PONTUACAO_NO_COMECO = /^[^\p{L}\p{N}\p{Extended_Pictographic}]+/u;
const INICIAL = /[\p{L}\p{N}\p{Extended_Pictographic}\p{Regional_Indicator}]/u;
const LARGA = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Extended_Pictographic}\p{Regional_Indicator}\u20E3\uFF01-\uFF60\uFFE0-\uFFE6]/u;
/**
 * Quanto uma letra ocupa na placa: as largas (ideograma, emoji, bandeira, tecla) contam por duas. É uma
 * estimativa: a largura de verdade só a placa mede, e é ela que troca pelo nome de reserva o que não
 * couber (`reservasDeLonge`).
 */
const ocupa = (letra) => (LARGA.test(letra) ? 2 : 1);
/** Quanto um texto ocupa na placa, em letras comuns. */
export const larguraEmLetras = (texto) => letrasDe(texto).reduce((n, l) => n + ocupa(l), 0);

/**
 * O nome que a placa mostra de longe, um por nome recebido: `texto`, e `inteiro` quando a placa tem
 * de mostrá-lo sem cortar. De longe só cabe o começo, e conversas da mesma frente começam iguais
 * ("Frente · tarefa A", "Frente · tarefa B").
 *
 * - Nome que não começa como nenhum outro do andar (as 3 primeiras letras, sem contar maiúsculas):
 *   o começo dele, cortado no fim (a placa ainda corta mais, pela largura).
 * - Nomes que começam iguais saem em até 9 letras, que a placa mostra sem cortar: o nome inteiro se
 *   couber; o começo dele quando o grupo se separa logo nas primeiras letras e 9 letras bastam para
 *   distingui-lo dos outros ("Login ro…", "Log clea…"); senão "com…trecho", em que o trecho é o começo
 *   da palavra onde ele se separa dos outros (quando as palavras também começam iguais, as letras em
 *   volta do ponto onde se separam). Quem se separa em dois níveis ("App · web · build",
 *   "App · api · build") leva a inicial do primeiro ("w·bu…", "a·bu…"). O nome que é o próprio começo
 *   comum fica com o começo dele; num nível mais fundo, com a última palavra.
 * - O que ainda sair igual para nomes diferentes ganha número ("2·…", "3·…"), na ordem recebida: dois
 *   nomes diferentes nunca dão o mesmo texto, e nomes iguais dão sempre o mesmo. "Igual" aqui é sem as
 *   marcas invisíveis (`aVista`): "App" com e sem uma junção de largura zero são dois nomes, e o segundo
 *   leva número, porque os textos se confundiriam.
 */
export function planoDeLonge(nomes) {
  // A identidade de cada nome: o nome limpo, letra por letra.
  const cru = nomes.map(limpar);
  // O que vai para a placa: letra que é só marca invisível (um espaço de largura zero solto) fica de fora.
  const inteiro = cru.map((n) => limpar(letrasDe(n).filter((l) => aVista(l) !== "").join("")));
  const limpos = inteiro.map(letrasDe);
  // A chave de comparação: sem as marcas invisíveis e sem contar maiúsculas.
  const minusculo = inteiro.map(vista);
  const soma = (letras) => letras.reduce((n, l) => n + ocupa(l), 0);
  /** As letras do começo que cabem em `teto`, com reticências se sobrou nome. */
  const cortar = (letras, teto = TAMANHO_DA_CAUDA) => {
    if (soma(letras) <= teto) return letras.join("");
    const fica = [];
    for (let n = 0, k = 0; k < letras.length && n + ocupa(letras[k]) <= teto - 1; n += ocupa(letras[k]), k++) fica.push(letras[k]);
    return `${semSeparadorNoFim(fica.join(""))}…`;
  };
  const ultimaPalavra = (i) => letrasDe(inteiro[i].split(SEPARADORES).filter(Boolean).at(-1) ?? inteiro[i]);
  const caudas = nomes.map(() => null);
  const pai = nomes.map(() => null);
  const fundoDe = nomes.map(() => 0);

  /** Até onde os nomes são iguais (`igual`) e onde começa a palavra em que se separam (`palavra`). */
  const ondeSeSeparam = (indices) => {
    const base = limpos[indices[0]];
    let igual = 0;
    while (base[igual] !== undefined && indices.every((i) => limpos[i][igual] !== undefined && vista(limpos[i][igual]) === vista(base[igual]))) igual++;
    // Separados no meio de uma palavra: o trecho começa no início dela.
    let palavra = igual;
    const dePalavra = (c) => c !== undefined && !SEPARADOR.test(c);
    if (indices.some((i) => igual > 0 && dePalavra(limpos[i][igual - 1]) && dePalavra(limpos[i][igual]))) while (palavra > 0 && dePalavra(base[palavra - 1])) palavra--;
    return { igual, palavra };
  };

  const distinguir = (indices, fundo, igualAntes, inicialDe) => {
    if (fundo > 8 || new Set(indices.map((i) => minusculo[i])).size < 2) return;
    const { igual, palavra } = ondeSeSeparam(indices);
    if (fundo > 0 && igual <= igualAntes) return;
    const base = limpos[indices[0]];
    const caudasDe = (de) =>
      new Map(
        indices.map((i) => {
          const semSeparador = limpos[i].slice(de).join("").replace(SEPARADORES_NO_COMECO, "");
          const resto = letrasDe(semSeparador.replace(PONTUACAO_NO_COMECO, "") || semSeparador);
          // O próprio começo comum: no primeiro nível fica sem trecho; mais fundo, a última palavra dele.
          if (!resto.length || limpos[i].length <= igual) return [i, fundo === 0 ? null : cortar(ultimaPalavra(i))];
          return [i, cortar(resto)];
        }),
      );
    const distintas = (m) => new Set([...m.values()].map((c) => vista(c ?? ""))).size;
    let escolhidas = caudasDe(palavra);
    // Palavras que também começam iguais ("v1.2.0", "v1.2.1"): as letras em volta do ponto onde se
    // separam, voltando só o que deixa a letra que distingue caber antes das reticências.
    if (palavra !== igual && distintas(escolhidas) < new Set(indices.map((i) => minusculo[i])).size) {
      let de = igual;
      let cabe = TAMANHO_DA_CAUDA - 1 - Math.max(...indices.map((i) => ocupa(limpos[i][igual] ?? "")));
      while (de > palavra && cabe - ocupa(base[de - 1]) >= 0) cabe -= ocupa(base[--de]);
      const emVolta = caudasDe(de);
      if (distintas(emVolta) > distintas(escolhidas)) escolhidas = emVolta;
    }
    const grupos = new Map();
    for (const [i, cauda] of escolhidas) {
      caudas[i] = cauda;
      pai[i] = inicialDe(i);
      fundoDe[i] = fundo;
      const chave = vista(cauda ?? "");
      grupos.set(chave, [...(grupos.get(chave) ?? []), i]);
    }
    // A inicial que cada um leva para o nível seguinte: a primeira letra (ou emoji) do próprio nome no ponto
    // onde o grupo se separou dos outros. É a mesma para o grupo, salvo quando o trecho começa por sinais.
    for (const grupo of grupos.values()) if (grupo.length > 1) distinguir(grupo, fundo + 1, igual, (i) => limpos[i].slice(igual).find((c) => INICIAL.test(c)) ?? null);
  };

  const porComeco = new Map();
  limpos.forEach((l, i) => {
    const chave = vista(l.slice(0, LETRAS_VISTAS_DE_LONGE).join(""));
    porComeco.set(chave, [...(porComeco.get(chave) ?? []), i]);
  });
  const saida = nomes.map(() => "");
  const emGrupo = nomes.map(() => false);
  /** As letras do começo que cabem antes das reticências (uma, pelo menos). */
  const comeco = (i) => {
    const fica = [];
    for (let n = 0, k = 0; k < limpos[i].length && (k === 0 || n + ocupa(limpos[i][k]) <= LETRAS_VISTAS_DE_LONGE); n += ocupa(limpos[i][k]), k++) fica.push(limpos[i][k]);
    return fica.join("").trimEnd();
  };
  for (const indices of porComeco.values()) {
    if (new Set(indices.map((i) => cru[i])).size < 2) {
      for (const i of indices) saida[i] = encurtar(inteiro[i], TETO_DO_NOME_DE_LONGE);
      continue;
    }
    for (const i of indices) emGrupo[i] = true;
    // Separados já nas letras do começo ("Login route", "Log cleanup"): o trecho repetiria o começo
    // ("Log…Logi…"). Quem o começo em 9 letras já distingue dos outros fica com ele.
    let resto = indices;
    if (ondeSeSeparam(indices).palavra < LETRAS_VISTAS_DE_LONGE) {
      const plano = new Map(indices.map((i) => [i, cortar(limpos[i], LETRAS_INTEIRAS_DE_LONGE)]));
      const soDele = (i) => indices.every((j) => minusculo[j] === minusculo[i] || vista(plano.get(j)) !== vista(plano.get(i)));
      resto = indices.filter((i) => !soDele(i));
      for (const i of indices) if (!resto.includes(i)) saida[i] = plano.get(i);
    }
    distinguir(resto, 0, 0, () => null);
    // Dois subgrupos podem chegar ao mesmo trecho ("web · build" e "api · build"): levam a inicial do nível anterior.
    const porCauda = new Map();
    for (const i of resto) if (caudas[i]) porCauda.set(vista(caudas[i]), [...(porCauda.get(vista(caudas[i])) ?? []), i]);
    for (const grupo of porCauda.values()) {
      if (new Set(grupo.map((i) => minusculo[i])).size < 2 || new Set(grupo.map((i) => vista(pai[i] ?? ""))).size < 2) continue;
      for (const i of grupo) {
        if (!(fundoDe[i] > 0 && pai[i])) continue;
        // O trecho que já vinha cortado continua marcado como cortado, com umas reticências só.
        const comInicial = letrasDe(`${pai[i]}·${caudas[i].replace(/…+$/, "")}`);
        caudas[i] = caudas[i].endsWith("…") ? cortar([...comInicial, ...Array(TAMANHO_DA_CAUDA).fill("…")]).replace(/…+$/, "…") : cortar(comInicial);
      }
    }
    for (const i of resto) {
      if (soma(limpos[i]) <= LETRAS_INTEIRAS_DE_LONGE) saida[i] = inteiro[i];
      else if (!caudas[i]) saida[i] = cortar(limpos[i], LETRAS_INTEIRAS_DE_LONGE);
      // Reticências do próprio nome coladas nas do corte viram umas só.
      else saida[i] = `${comeco(i)}…${caudas[i]}`.replace(/…{2,}/g, "…");
    }
  }
  // Garantia: nomes diferentes que ainda saíram iguais ganham número, na ordem recebida.
  const usados = new Set();
  nomes.forEach((_, i) => {
    // O mesmo nome, letra por letra, leva o texto do primeiro.
    const primeiro = cru.indexOf(cru[i]);
    if (primeiro < i) {
      saida[i] = saida[primeiro];
      emGrupo[i] = emGrupo[primeiro];
      return;
    }
    // Nome sem nada que se veja: a placa não fica em branco.
    if (!aVista(saida[i]).trim()) saida[i] = "…";
    // Texto que se confundiria com o de outro nome (igual a ele sem as marcas invisíveis) ganha número.
    const chave = aVista(saida[i]);
    if (!usados.has(chave)) return void usados.add(chave);
    emGrupo[i] = true;
    // Com trecho próprio, o número vai na frente dele; sem trecho (o nome é o começo comum, ou só muda nas maiúsculas), vai sozinho.
    const trecho = letrasDe((caudas[i] ?? "").replace(/…$/, ""));
    for (let n = 2; ; n++) {
      const cabe = TAMANHO_DA_CAUDA - `${n}·`.length;
      const cauda = !trecho.length || cabe <= 0 ? `${n}` : `${n}·${cortar(trecho, cabe)}`;
      const candidato = `${comeco(i)}…${cauda}`.replace(/…{2,}/g, "…");
      if (!usados.has(aVista(candidato))) {
        saida[i] = candidato;
        usados.add(aVista(candidato));
        break;
      }
    }
  });
  // Quem começa igual a outro (ou ganhou número) tem de sair inteiro na placa.
  return saida.map((texto, i) => ({ texto, inteiro: emGrupo[i] }));
}

/** Só os textos de `planoDeLonge`. */
export const nomesDeLonge = (nomes) => planoDeLonge(nomes).map((p) => p.texto);

/**
 * O nome de reserva de cada sala do andar, para a placa que mede o texto e vê que ele não cabe legível
 * (letra muito mais larga que a conta de `planoDeLonge` supõe): "#" e o número da vaga, que a placa
 * põe na frente do que couber do nome. Cada sala tem o seu, e nenhum texto de longe do andar começa
 * como uma reserva (a marca ganha mais um "#" até isso valer): placa com reserva nunca fica igual a outra.
 * @param textos os textos de longe do andar (`planoDeLonge`)
 * @param vagas a vaga de cada sala (um número por sala, sem repetir)
 */
export function reservasDeLonge(textos, vagas) {
  const vistos = textos.map(aVista);
  let marca = "#";
  while (vistos.some((t) => t.startsWith(marca) && /^\d/.test(t.slice(marca.length)))) marca += "#";
  return vagas.map((v) => `${marca}${v + 1}`);
}

/**
 * Quem entrou e quem saiu das baias entre dois mundos seguidos: só nas salas que existem nos dois (sala
 * nova ou que saiu não faz ninguém andar). No primeiro mundo, nada. `baia` é a baia desenhada (de 0 a
 * TETO_DE_BAIAS − 1), ou null para quem ficou no "+N": a de quem entra no mundo novo, a de quem sai no
 * anterior.
 */
export function entradasESaidas(anterior, atual) {
  if (!anterior || !atual) return [];
  const antes = new Map(salasNoAndar(anterior).map((s) => [s.id, s]));
  const desenhadas = (sala) => new Map(baiasDaSala(sala.estagiarios ?? []).baias.map((b) => [b.id, b.baia]));
  const eventos = [];
  for (const s of salasNoAndar(atual)) {
    const a = antes.get(s.id);
    if (!a) continue;
    const eram = new Map((a.estagiarios ?? []).map((e) => [e.id, e]));
    const sao = new Map((s.estagiarios ?? []).map((e) => [e.id, e]));
    const [baiaAntes, baiaAgora] = [desenhadas(a), desenhadas(s)];
    for (const [id, e] of sao) if (!eram.has(id)) eventos.push({ tipo: "entrou", sala: s.id, salaNome: s.nome, projeto: s.projeto, id, nome: e.nome ?? id, baia: baiaAgora.get(id) ?? null });
    for (const [id, e] of eram) if (!sao.has(id)) eventos.push({ tipo: "saiu", sala: s.id, salaNome: s.nome, projeto: s.projeto, id, nome: e.nome ?? id, baia: baiaAntes.get(id) ?? null });
  }
  return eventos;
}

/** A planta do andar: duas fileiras de salas com o corredor no meio, a praça na frente e os servidores ao lado. */
export function plantaDoAndar(dados) {
  const maiorVaga = Math.max(-1, ...dados.salas.map((s) => s.vaga));
  const colunas = Math.max(dados.sessionFloor ? 2 : 3, Math.ceil((maiorVaga + 1) / 2));
  const largura = colunas * SALA.passo;
  // A primeira coluna fica sempre no mesmo x e o andar cresce só para a direita: se ele ficasse
  // centrado, uma coluna a mais empurraria todas as salas meio passo.
  const x0 = -SALA.passo;
  const meio = x0 - SALA.passo / 2 + largura / 2;
  const SALAS = {};
  for (const s of dados.salas) SALAS[s.id] = { centro: [x0 + Math.floor(s.vaga / 2) * SALA.passo, FILEIRAS[s.vaga % 2]], tamanho: [SALA.largura, SALA.profundidade] };
  const ANDAR = { centro: [meio, -1.75], tamanho: [largura, 13.5] };
  const CORREDOR = { centro: [meio, -1.75], tamanho: [largura, 2.5] };
  const VAOS = Array.from({ length: colunas - 1 }, (_, c) => x0 + c * SALA.passo + SALA.passo / 2);
  const fila = dados.voce.fila.length + (dados.voce.mais > 0 ? 1 : 0);
  // A praça fica a 9,2 do meio do andar: mais perto, a sua figura e os balões da fila caíam, na tela,
  // sobre as placas de pé das salas da frente (pacotes/base/planta.js, a mesma medida).
  const MESA = { centro: [0, 9.2], tamanho: [3, 2] };
  // Quem espera fica a 1,7 módulo um do outro: mais perto, as figuras e as placas dos pedidos se cobrem.
  const PASSO_DA_FILA = 1.7;
  const FILA = { inicio: [2.5, 9.2], passo: [PASSO_DA_FILA, 0] };
  const sobra = Math.max(0, fila - 1) * PASSO_DA_FILA;
  const PRACA = { centro: [1.5 + sobra / 2, 9.2], tamanho: [8 + sobra, 3.5] };
  const colunasDeProvedor = Math.max(1, Math.ceil(dados.provedores.length / VAOS_DO_PROVEDOR.length));
  const larguraDoCentro = 6 + (colunasDeProvedor - 1) * 4.5;
  const esquerda = meio + largura / 2 + 1;
  const DATA_CENTER = { centro: [esquerda + larguraDoCentro / 2, -2.75], tamanho: [larguraDoCentro, 11.5] };
  const VAGAS = dados.provedores.map((_, i) => ({ centro: [esquerda + 3 + Math.floor(i / 3) * 4.5, VAOS_DO_PROVEDOR[i % 3]], tamanho: [4, 3] }));
  // O totem do título, fora da quina da frente à esquerda da laje (o enquadre do andar inteiro o inclui).
  const TITULO = { centro: [meio - largura / 2 - 1.2, ANDAR.centro[1] + ANDAR.tamanho[1] / 2 + 1.0], tamanho: [3.4, 1.4], altura: 2.6 };
  const floor = { MODULO: 1, SALAS, ANDAR, CORREDOR, VAOS, MESA, FILA, PRACA, DATA_CENTER, VAGAS, TITULO, colunas };
  // Vacant bays become planted courts or observation decks. They stay well
  // inside room boundaries, leaving cable lanes and sight lines unobstructed.
  if (dados.sessionFloor) {
    const occupied = new Set(dados.salas.map((s) => s.vaga));
    floor.courts = [];
    for (let i = 0; i < colunas * 2 && floor.courts.length < 3; i++) {
      if (!occupied.has(i)) floor.courts.push([x0 + Math.floor(i / 2) * SALA.passo, FILEIRAS[i % 2], i]);
    }
    if (!VAGAS.length) floor.courts.push([DATA_CENTER.centro[0], DATA_CENTER.centro[1], 6]);
  }
  return floor;
}

/**
 * A baia desenhada de cada subagente ativo, e quantos ficam de fora (`mais`, o "+N"). A baia é a vaga
 * que o servidor escreveu no livro (`baia`): a página não escolhe nem lembra nada, e por isso duas abas,
 * ou a mesma depois de recarregar, desenham igual. Vaga do teto para cima é o "+N". Mundo sem vaga
 * (antigo): na ordem. Vaga repetida (o núcleo não dá): fica o primeiro, o outro vai para o "+N".
 */
export function baiasDaSala(estagiarios) {
  const todos = estagiarios.map((e, k) => ({ id: e.id, nome: encurtar(e.nome ?? e.id, TETO_DO_NOME_CURTO), estado: e.estado, modelo: e.modelo ?? null, baia: Number.isInteger(e.baia) ? e.baia : k }));
  const tomadas = new Set();
  const baias = [];
  for (const e of todos.map((e, k) => ({ e, k })).sort((a, b) => a.e.baia - b.e.baia || a.k - b.k).map(({ e }) => e)) {
    if (e.baia < 0 || e.baia >= TETO_DE_BAIAS || tomadas.has(e.baia)) continue;
    tomadas.add(e.baia);
    baias.push(e);
  }
  return { baias, mais: todos.length - baias.length };
}

/** A baia desenhada de cada subagente de cada sala de um mundo (sala → Map(id → baia)); quem está no "+N" fica de fora. */
export function baiasDesenhadas(mundo) {
  const mapa = new Map();
  for (const s of salasNoAndar(mundo)) mapa.set(s.id, new Map(baiasDaSala(s.estagiarios ?? []).baias.map((b) => [b.id, b.baia])));
  return mapa;
}

/**
 * A cor de cada modelo do andar, como índice numa paleta de `quantas` cores, sem dois modelos do andar
 * com a mesma cor: cada um fica com a sua (ordinal do livro, módulo `quantas`) e, se ela já foi tomada
 * por um modelo mais antigo, com a seguinte livre. Só repete quando o andar tem mais modelos que cores.
 */
export function coresDosModelos(dados, quantas) {
  const presentes = new Set();
  for (const s of dados.salas) for (const id of [s.modelo, s.troca?.de, ...(s.baias ?? []).map((b) => b.modelo)]) if (id) presentes.add(id);
  for (const f of dados.voce.fila) if (f.fora?.modelo) presentes.add(f.fora.modelo);
  const ordinal = (id) => dados.tons.modelos[id] ?? 0;
  const indice = {};
  const tomadas = new Set();
  for (const id of [...presentes].sort((a, b) => ordinal(a) - ordinal(b) || (a < b ? -1 : 1))) {
    let i = ordinal(id) % quantas;
    for (let k = 0; k < quantas && tomadas.has(i); k++) i = (i + 1) % quantas;
    indice[id] = i;
    tomadas.add(i);
  }
  return indice;
}

// --- O sensor de atividade (marco 3): laboratório, doca de PRs, sala de máquinas ----------------------

/** Os tipos neutros de ferramenta (o mesmo contrato de `nucleo/`): o que não está aqui vira `generico`. */
export const TIPOS_DE_FERRAMENTA = ["terminal", "edicao", "leitura", "busca", "navegador", "aparelho", "visual", "pr", "agenda", "delegacao", "pergunta", "mcp", "generico"];
/** Quantas bancadas de tipo o laboratório tem, fora a genérica (que fica sempre na última vaga). */
export const TETO_DE_BANCADAS = 6;
/** Quantos contêineres a doca mostra (um por PR do andar) e quantos relógios a sala de máquinas. */
export const TETO_DA_DOCA = 12;
export const TETO_DA_AGENDA = 8;
/** Quantas letras o rótulo de uma ferramenta leva para a cena. */
export const TETO_DO_ROTULO = 24;
export const ESTADOS_DO_PR = ["aberto", "rascunho", "mesclado", "fechado"];
export const CHECKS = ["rodando", "falhou", "passou"];

/**
 * A ferramenta que a sala usa, na forma da cena: `{ tipo, rotulo }`, ou null. Tipo que a cena não conhece
 * vira `generico` com o rótulo (o nome que veio, se não houver rótulo): nunca erro, nunca some.
 */
export function ferramentaDaSala(f) {
  if (!f || typeof f !== "object") return null;
  const conhecido = TIPOS_DE_FERRAMENTA.includes(f.tipo);
  const bruto = typeof f.rotulo === "string" && f.rotulo.trim() ? f.rotulo : conhecido ? null : typeof f.tipo === "string" && f.tipo.trim() ? f.tipo : null;
  return { tipo: conhecido ? f.tipo : "generico", rotulo: bruto === null ? null : encurtar(bruto, TETO_DO_ROTULO) };
}

/** O motivo de uma fonte do sensor estar em obras (`prs`, `agenda`), ou null se ela responde. */
function emObras(mundo, id) {
  const f = (mundo.fontes ?? []).find((x) => x.id === id);
  return f && f.estado !== "ok" ? { motivo: typeof f.motivo === "string" ? encurtar(f.motivo, 40) : null } : null;
}

/**
 * Os três distritos de um andar, a partir do mundo neutro:
 * - laboratorio.bancadas: um por tipo em uso no andar (na ordem fixa dos tipos), até 6, mais a genérica no
 *   fim quando alguma sala usa ferramenta sem tipo (ou de um tipo que passou do teto): cada uma com as
 *   salas que a usam e o rótulo (os nomes das ferramentas genéricas, ou o servidor do MCP);
 * - doca.prs: até 12 PRs do projeto, com o estado, a vigia e o check (null: não informado);
 * - maquinas.tarefas: até 8 tarefas agendadas, ligada ou não, rodando e o último resultado.
 * Fonte que não responde deixa o distrito em obras (`semFonte` com o motivo), sem erro.
 */
export function sensorDoAndar(mundo, projeto, salas) {
  if (isSessionView(mundo)) return {};
  const porTipo = new Map();
  for (const s of salas) {
    if (!s.ferramenta) continue;
    const lista = porTipo.get(s.ferramenta.tipo) ?? [];
    lista.push(s);
    porTipo.set(s.ferramenta.tipo, lista);
  }
  const especificos = TIPOS_DE_FERRAMENTA.filter((t) => t !== "generico" && porTipo.has(t));
  const comBancada = especificos.slice(0, TETO_DE_BANCADAS);
  const rotulos = (lista) => [...new Set(lista.map((s) => s.ferramenta.rotulo).filter(Boolean))];
  // `rotulo` junta todos (para quem lê); `rotulos` é a lista, para a placa mostrar o primeiro e "+N".
  const bancadas = comBancada.map((tipo) => ({ tipo, salas: porTipo.get(tipo).map((s) => s.id), rotulo: tipo === "mcp" ? (rotulos(porTipo.get(tipo)).join(", ") || null) : null, rotulos: tipo === "mcp" ? rotulos(porTipo.get(tipo)) : [] }));
  // A genérica junta o que não tem tipo e o que passou do teto (o rótulo diz o tipo, então nada se perde).
  const soltas = [...(porTipo.get("generico") ?? []), ...especificos.slice(TETO_DE_BANCADAS).flatMap((t) => porTipo.get(t).map((s) => ({ ...s, ferramenta: { tipo: t, rotulo: s.ferramenta.rotulo ?? t } })))];
  if (soltas.length) bancadas.push({ tipo: "generico", salas: soltas.map((s) => s.id), rotulo: rotulos(soltas).join(", ") || null, rotulos: rotulos(soltas) });

  const prsSemFonte = emObras(mundo, "prs");
  const agendaSemFonte = emObras(mundo, "agenda");
  const doProjeto = projeto ?? {};
  const prs = (Array.isArray(doProjeto.prs) ? doProjeto.prs : []).slice(0, TETO_DA_DOCA).map((pr, i) => ({
    id: String(pr.id ?? `pr-${i}`),
    sala: pr.sala ?? null,
    numero: Number.isInteger(pr.numero) ? pr.numero : null,
    estado: ESTADOS_DO_PR.includes(pr.estado) ? pr.estado : "aberto",
    vigia: Boolean(pr.vigia),
    checks: CHECKS.includes(pr.checks) ? pr.checks : null,
  }));
  const tarefas = (Array.isArray(doProjeto.agenda) ? doProjeto.agenda : []).slice(0, TETO_DA_AGENDA).map((t, i) => ({
    id: String(t.id ?? `tarefa-${i}`),
    ligada: t.ligada !== false,
    rodando: t.ultimo === "rodando",
    ultimo: t.ultimo === "ok" || t.ultimo === "falhou" ? t.ultimo : null,
    sala: t.sala ?? null,
  }));
  return {
    laboratorio: { bancadas },
    doca: { prs: prsSemFonte ? [] : prs, semFonte: Boolean(prsSemFonte), motivo: prsSemFonte?.motivo ?? null },
    maquinas: { tarefas: agendaSemFonte ? [] : tarefas, semFonte: Boolean(agendaSemFonte), motivo: agendaSemFonte?.motivo ?? null },
  };
}

/**
 * As vagas do laboratório e da doca, com a memória da cena: cada tipo de ferramenta fica na bancada em que
 * apareceu e cada PR no contêiner em que chegou, para nada mudar de lugar enquanto a página está aberta.
 * - Bancadas: 6 vagas de tipo (a genérica é sempre a sétima). Tipo novo pega a primeira vaga vazia; sem
 *   vaga vazia, a de um tipo que ninguém usa mais (a bancada apagada dá lugar). O tipo que ninguém usa e
 *   continua na vaga fica como bancada apagada (`aceso: false`, sem salas).
 * - Contêineres: 12 vagas; o PR que some ou é mesclado solta a vaga; o novo pega a primeira que nunca foi
 *   usada e, sem ela, a que vagou há mais tempo.
 * Função pura: recebe a memória e devolve os dados arrumados e a memória nova.
 * @param memoria { bancadas: (tipo | null)[], prs: (id | null)[], soltas: vaga[] } ou null (página que acabou de abrir)
 */
export function arrumarSensor(dados, memoria = null) {
  if (!dados.laboratorio) return { dados, memoria };
  const vagas = Array.from({ length: TETO_DE_BANCADAS }, (_, i) => memoria?.bancadas?.[i] ?? null);
  const emUso = new Map(dados.laboratorio.bancadas.filter((b) => b.tipo !== "generico").map((b) => [b.tipo, b]));
  for (const tipo of emUso.keys()) {
    if (vagas.includes(tipo)) continue;
    let i = vagas.indexOf(null);
    if (i < 0) i = vagas.findIndex((t) => !emUso.has(t));
    if (i >= 0) vagas[i] = tipo;
  }
  const bancadas = vagas.flatMap((tipo, vaga) => (tipo ? [{ ...(emUso.get(tipo) ?? { tipo, salas: [], rotulo: null, rotulos: [] }), vaga, aceso: emUso.has(tipo) }] : []));
  const generica = dados.laboratorio.bancadas.find((b) => b.tipo === "generico");
  bancadas.push(generica ? { ...generica, vaga: TETO_DE_BANCADAS, aceso: true } : { tipo: "generico", salas: [], rotulo: null, rotulos: [], vaga: TETO_DE_BANCADAS, aceso: false });

  const docas = Array.from({ length: TETO_DA_DOCA }, (_, i) => memoria?.prs?.[i] ?? null);
  const naDoca = (dados.doca?.prs ?? []).filter((pr) => pr.estado !== "mesclado");
  const ids = new Set(naDoca.map((pr) => pr.id));
  // As vagas soltas, da mais antiga à mais nova: o PR novo pega primeiro a que nunca foi usada, depois a
  // que vagou há mais tempo. A que acabou de vagar (o caminhão sai dela) é a última a ser dada.
  const soltas = (memoria?.soltas ?? []).filter((i) => docas[i] === null);
  for (let i = 0; i < docas.length; i++) if (docas[i] !== null && !ids.has(docas[i])) (docas[i] = null), soltas.push(i);
  for (const pr of naDoca) {
    if (docas.includes(pr.id)) continue;
    let i = docas.findIndex((id, k) => id === null && !soltas.includes(k));
    if (i < 0 && soltas.length) i = soltas.shift();
    if (i >= 0) docas[i] = pr.id;
  }
  const prs = (dados.doca?.prs ?? []).map((pr) => ({ ...pr, vaga: docas.includes(pr.id) ? docas.indexOf(pr.id) : memoria?.prs?.includes(pr.id) ? memoria.prs.indexOf(pr.id) : null }));
  return {
    dados: { ...dados, laboratorio: { bancadas }, ...(dados.doca ? { doca: { ...dados.doca, prs } } : {}) },
    memoria: { bancadas: vagas, prs: docas, soltas },
  };
}


// --- O campus (marco 4): um prédio por ambiente, pontes pelos vínculos --------------------------------------

/** Quantos andares um prédio mostra empilhados; o resto vira "+N" na placa (a lista traz todos). */
export const TETO_DE_ANDARES_NO_PREDIO = 6;
/** Altura de um andar no bloco do prédio, em módulos. */
export const PE_DIREITO = 2.2;
/** Colunas de salas do maior andar (24 salas, 2 por coluna): a grade do campus é medida por ele. */
const COLUNAS_MAXIMAS = 12;
/**
 * A pegada de um prédio, relativa à âncora dele (a origem da planta dos andares dele): a laje com o título à
 * esquerda, a praça na frente, os distritos atrás e a sala dos servidores à direita (de 1 a 6 provedores).
 * Cresce só para a direita com as colunas, como o andar.
 */
export function pegadaDoPredio(colunas) {
  const esquerda = -1.5 * SALA.passo;
  return { x0: esquerda - 3.5, x1: esquerda + colunas * SALA.passo + 12, z0: -15, z1: 11.5 };
}
/** O passo da grade do campus: a pegada do maior andar e uma rua de 16 módulos. */
const PEGADA_MAXIMA = pegadaDoPredio(COLUNAS_MAXIMAS);
export const RUA = 16;
export const PASSO_DO_CAMPUS = [PEGADA_MAXIMA.x1 - PEGADA_MAXIMA.x0 + RUA, PEGADA_MAXIMA.z1 - PEGADA_MAXIMA.z0 + RUA];
/** A âncora de um prédio no campus, pela vaga dele no livro (grupo `predio`): duas colunas, linhas para a frente. */
export const ancoraDoPredio = (vaga) => [(vaga % 2) * PASSO_DO_CAMPUS[0], Math.floor(vaga / 2) * PASSO_DO_CAMPUS[1]];
/** x do meio da rua entre as duas colunas, onde correm as pontes. */
const RUA_DAS_PONTES = PEGADA_MAXIMA.x1 + RUA / 2;
/** Largura de cada pista de ponte na rua do meio; altura do tabuleiro. */
/** Quanto dura a travessia da ponte (cena 1), em segundos: o mesmo `CENAS_DO_CAMPUS.passagem` da demonstração. */
export const DURACAO_DA_PASSAGEM = 12;
export const PONTE = { pista: 2.7, altura: 2.6, largura: 2.1 };

/** Ordem dos andares de um prédio: a dos botões de andar (tom do projeto, depois id). */
const ordemDosAndares = (a, b) => a.tom - b.tom || (a.id < b.id ? -1 : 1);

/**
 * O campus em dados de cena (coordenadas do campus, a âncora do prédio de vaga 0 na origem). Cada prédio: a
 * pegada, os andares empilhados com uma janela por sala viva (a vaga dela e o estado), o que se diz na placa,
 * o alarme, se está ao alcance e se as conversas dele são lidas. Cada ponte: do prédio local até o vinculado,
 * por uma pista própria na rua do meio, com o texto da placa. Função pura: a mesma entrada dá o mesmo campus.
 */
export function campusDoMundo(mundo) {
  const agora = mundo.agora ?? 0;
  const ambientes = [...(mundo.ambientes ?? [])].map((a, i) => ({ a, vaga: Number.isInteger(a.vaga) ? a.vaga : i }));
  const salasPorProjeto = new Map();
  for (const s of salasNoAndar(mundo)) {
    if (!salasPorProjeto.has(s.projeto)) salasPorProjeto.set(s.projeto, []);
    salasPorProjeto.get(s.projeto).push(s);
  }
  const predios = ambientes.map(({ a, vaga }) => {
    const projetos = mundo.projetos.filter((p) => p.ambiente === a.id);
    const lidas = a.conversasLidas !== false || a.local;
    const comSala = lidas ? projetos.filter((p) => (salasPorProjeto.get(p.id) ?? []).length > 0).sort(ordemDosAndares) : [];
    const andares = comSala.slice(0, TETO_DE_ANDARES_NO_PREDIO).map((p) => ({
      id: p.id,
      nome: p.nome,
      janelas: (salasPorProjeto.get(p.id) ?? []).filter((s) => Number.isInteger(s.vaga)).map((s) => ({ sala: s.id, vaga: s.vaga, estado: a.alcancavel === false ? "apagada" : s.estado })),
    }));
    const maiorVaga = Math.max(-1, ...andares.flatMap((f) => f.janelas.map((j) => j.vaga)));
    const colunas = Math.min(COLUNAS_MAXIMAS, Math.max(3, Math.ceil((maiorVaga + 1) / 2)));
    // A placa e a lista somam todas as salas vivas do prédio (mesmo nos andares além do 6º desenhado na fachada).
    const contagem = {};
    let totalDeSalas = 0;
    for (const p of comSala) {
      for (const s of salasPorProjeto.get(p.id) ?? []) {
        totalDeSalas += 1;
        const est = a.alcancavel === false ? "apagada" : s.estado;
        contagem[est] = (contagem[est] ?? 0) + 1;
      }
    }
    return {
      id: a.id,
      nome: a.nome ?? a.id,
      vaga,
      ancora: ancoraDoPredio(vaga),
      local: Boolean(a.local),
      alcancavel: a.alcancavel !== false,
      erro: a.vinculo?.erro ?? null,
      lidas,
      alarme: a.alcancavel === false ? null : (a.alarme ?? null),
      atualizando: a.atualizando ?? null,
      tom: a.tom ?? 0,
      colunas,
      pegada: pegadaDoPredio(colunas),
      andares,
      todosOsAndares: comSala.map((p) => p.id),
      totalDeSalas,
      maisAndares: Math.max(0, comSala.length - TETO_DE_ANDARES_NO_PREDIO),
      contagem,
      arquivo: projetos.reduce((n, p) => n + (p.arquivo ?? 0), 0),
    };
  });
  const local = predios.find((p) => p.local) ?? null;
  const pontes = [];
  if (local) {
    const vinculados = ambientes.filter(({ a }) => a.vinculo && !a.local).sort((x, y) => x.vaga - y.vaga);
    // As pontes saem em leque. De cada lado da rua, o primeiro prédio usa a pista
    // mais próxima da fachada. As saídas dos demais passam pelo lado livre da curva.
    const pistas = [...vinculados].sort((a, b) => {
      const lado = (a.vaga % 2) - (b.vaga % 2);
      return lado || (a.vaga % 2 ? b.vaga - a.vaga : a.vaga - b.vaga);
    });
    vinculados.forEach(({ a }) => {
      const k = pistas.findIndex((v) => v.a.id === a.id);
      const destino = predios.find((p) => p.id === a.id);
      const [lx, lz] = local.ancora;
      const [dx, dz] = destino.ancora;
      // Pista k: sai da face direita do local, desce pela rua do meio e entra pela face do prédio que liga.
      const x = RUA_DAS_PONTES - ((vinculados.length - 1) * PONTE.pista) / 2 + k * PONTE.pista;
      const zSai = lz - 2 + ((vinculados.length - 1) / 2 - k) * PONTE.pista;
      const zEntra = dz === lz ? zSai : dz - 2;
      const saida = lx + local.pegada.x1;
      const entrada = dx === lx ? dx + destino.pegada.x1 : dx + destino.pegada.x0;
      const pontos = [[saida, zSai], ...(zSai === zEntra ? [] : [[x, zSai], [x, zEntra]]), [entrada, zEntra]];
      pontes.push({ id: `ponte:${a.id}`, de: local.id, para: a.id, pontos, largura: PONTE.largura, acesso: a.vinculo.acesso ?? null, erro: a.vinculo.erro ?? null, quebrada: a.alcancavel === false, texto: ponteEmTexto(a, agora) });
    });
  }
  return { predios, pontes };
}
