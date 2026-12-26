// Estilo Estação orbital: módulos habitáveis abertos em corte flutuando no espaço à noite, com
// tripulação de robôs (marca do fabricante no peito) e casa de força com um reator por provedor.
// Cada sala (uma thread) é um módulo com o console principal (monitor clicável) e até quatro casulos
// de subagente numa fileira, montados e desmontados com a entrada e saída de cada subagente. O
// estado de cada sala aparece na pose do robô, no piso e na placa escura de pé na frente do módulo; o
// esforço, na placa (barras e palavra) e num degrau de colunas no canto do fundo.
//
// Três camadas de cor seguem os dados: a estação veste a paleta do ambiente (casco e painéis), o andar a
// do projeto (faixas de luz nas paredes, passadeira, módulos estofados, telas) e cada sala a do seu modelo
// (peito do robô, banco, cantil, colunas do esforço e o letreiro com a marca). Quando o modelo muda no meio
// do chat, o letreiro gira e a sala troca de cor na metade da volta (`fase` vai de 0 a 1).
//
// O pacote se divide em partes para quem anima (pagina/cena.js): `preparar` (as cores do andar),
// `montarAndar` (convés, corredor, praça com a fila, casa de força, título), `montarSala` (a malha parada de
// uma sala, a placa e as sombras, mais a lista de quem se mexe nela: os "atores") e `desenharAtor` (um
// robô numa pose). `montar` junta tudo num quadro parado, como a prova do estilo pede.

import { conves, ORBITA } from "./orbita.js";
import { modelador, girar, pegada } from "./formas.js";
import * as Pc from "./pecas.js";
import { BASE, C, CAMADAS, ESTADO, PISO, RECUO } from "./pecas.js";
import { PROVEDOR_APAGADO, SINAL, TINTA, balao, marcaSolta, placa, placaDePeProvedor, placaDePeSala, placaTitulo, seloDePassagem } from "./placas.js";
import { marcaDoProvedor } from "../base/identidades.js";
import { providerDesign } from "../base/provider-design.js";
import { caminhoDaFila, imprimirPassos } from "../base/pegadas.js";
import { montarCabos } from "./cabos.js";
import * as Distritos from "./distritos.js";
import * as Gente from "./gente.js";
import { oklab } from "../base/paletas.js";
import { racksDoProvedor } from "../base/modelos.js";
// A tabela de textos do Campus (o caminho sobe até a raiz em qualquer dos dois endereços do pacote).
import { T } from "../base/textos.js";

const G = Pc.MESA_PRINCIPAL.escala; // móveis da mesa principal
const GP = 1.55; // escala da pessoa na cadeira principal
const GE = 1.0; // subagente: cabe entre as divisórias da baia, de braços junto ao corpo
const GB = 0.85; // baia de subagente
const DIAG = Math.PI / 4; // de frente para a câmera
const LAJE = 0.2; // topo da laje
const FV = Pc.FILEIRA_DO_VAO;
const PAREDE = 1.45; // parede da esquerda
// A parede do fundo é mais alta que a da esquerda. Não passa de 1,9: mais alta, ela taparia a faixa
// de trás do corredor, onde ficam as placas das salas do fundo.
const PAREDE_FUNDO = 1.9;
/** Teto de baias de subagente desenhadas por sala; o resto vira "+N" na placa. */
export const BAIAS = 4;

/**
 * Onde fica cada coisa numa sala, no referencial dela (centro na origem, parede do fundo em z = -2,5 e a
 * da esquerda em x = -3; +z é a frente; o lado direito é aberto para o vão). Nada aqui depende dos dados:
 * a baia N fica sempre no mesmo lugar. Medido peça a peça (testes/caminhos.test.js e a regra da placa do
 * palco): ninguém atravessa móvel nem parede no caminho da porta até a baia, e a placa não cobre gente,
 * monitor, marca nem sala vizinha, nem é coberta.
 * - Mesa principal na quina do fundo à esquerda, de frente para a câmera; quem pede você fica de pé à
 *   frente e à esquerda dela (`pedindo`).
 * - Até quatro baias numa fileira na frente, olhando para +z (a mesa fica à frente de quem senta), com
 *   divisórias baixas entre uma e outra, abertas atrás. Só existe a baia que tem subagente: o lote da sala
 *   é fixo, e o piso construído cobre a parte fixa e o módulo de cada baia que existe.
 * - Corredor atrás das baias (z = `corredor`), da porta (lado aberto, à direita) até a última baia. Quem
 *   entra vai da porta ao corredor, segue até atrás da sua baia e entra nela de costas para o fundo.
 * - A placa fica de pé fora da sala, rente à borda da frente, sobre dois postes: de x0 a x1, de y0 a y1
 *   (alturas absolutas), plano em z. Por ser baixa e estar na frente, só cobre o chão e a frente das
 *   mesas da própria sala. Cada borda tem um motivo medido: a esquerda, para não cobrir a sala vizinha
 *   (y1 − 0,25 ≤ x0 + 4); a de baixo e a direita, para a cabeça e os braços erguidos do agente da sala da
 *   frente na coluna ao lado não cobrirem a placa das salas do fundo.
 */
/**
 * A placa de cada provedor, no referencial do vão dele (centro na origem, frente em +z = 1,5): de pé na
 * frente do vão, de x0 a x1, de y0 a y1 (alturas absolutas), plano em z. y0 = 1,12: ver a conta em montarAndar.
 * O tamanho (3,82 por 1,02) é o que mantém a letra de longe legível no andar inteiro quando a sala dos
 * servidores tem duas colunas de vãos (4 a 6 provedores): com 3,6 por 0,96 o nome ficava em 10,6 px (mínimo 11).
 */
export const PLACA_DO_PROVEDOR = { x0: -1.96, x1: 1.86, y0: 1.12, y1: 2.14, z: 1.62 };

export const LAYOUT = {
  principal: Pc.MESA_PRINCIPAL.cadeira,
  comprimentoDaMesa: Pc.MESA_PRINCIPAL.comprimento,
  pedindo: [-2.0, 0.95],
  baias: [[-0.44, 1.3], [0.52, 1.3], [1.48, 1.3], [2.44, 1.3]],
  // O módulo de piso de cada baia: da linha `z0` (atrás dela passa o corredor) até a frente da sala, com a
  // largura do passo entre as baias. A parte fixa da sala é a faixa do fundo até `z0` e o bloco da frente à
  // esquerda da baia 0.
  modulo: { z0: 0.62, passo: 0.96 },
  corredor: 0.3,
  chegada: 0.35,
  porta: { dentro: [2.6, 0.3], fora: [3.5, 0.3] },
  placa: { x0: -2.55, x1: 2.45, y0: 0.48, y1: 1.7, z: 3.05 },
  letreiro: 0.83,
  janelaFundo: 1.96,
  esforco: [2.30, -1.62],
  planta: [-0.1, -1.71],
  lixeira: [-0.75, -2.05],
  tela: [1.12, -0.81],
};

/**
 * Seis jeitos de ser da sala, escolhidos pela vaga dela no andar: quem trabalha (pele, cabelo), a mesa
 * principal (pés ou gaveteiro, o enfeite), a planta e o tapete do canto.
 */
const RECEITAS = [
  { gente: { pele: C.polido, cabelo: C.metal, cabeloTipo: "topete" }, mesa: { tipo: "pernas", enfeite: "suculenta" }, planta: "moita" },
  { gente: { pele: C.cobre, cabelo: C.grafite, cabeloTipo: "coque" }, mesa: { tipo: "gaveteiro", enfeite: "livros" }, planta: "cacto" },
  { gente: { pele: C.polido, cabelo: C.grafite, cabeloTipo: "franja" }, mesa: { tipo: "pernas", enfeite: "porta-retrato" }, planta: "espada" },
  { gente: { pele: C.polido, cabelo: C.metal, cabeloTipo: "cacheado" }, mesa: { tipo: "gaveteiro", enfeite: "livros" }, planta: "moita" },
  { gente: { pele: C.polido, cabelo: C.metal, cabeloTipo: "rabo" }, mesa: { tipo: "pernas", enfeite: "porta-retrato" }, planta: "cacto" },
  { gente: { pele: C.cobre, cabelo: C.metal, cabeloTipo: "curto" }, mesa: { tipo: "gaveteiro", enfeite: "suculenta" }, planta: "espada" },
];
/** Cabelo dos subagentes: boné na cor do modelo (como o estagiário de antes), com pele e cabelo variando pela baia. */
const PELES = [C.polido, C.cobre, C.polido, C.cobre];

/** Hash FNV-1a do id: a ordem das salas por ele dá a receita de cada uma, sem repetir. */
const hash = (texto) => {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
};

/** Tinta da estampa: escura em camiseta clara, clara em camiseta escura. */
const tintaDa = (roupa) => (oklab(roupa)[0] < 0.62 ? C.luz : C.grafite);

/** Um ponto do referencial da sala no mundo. */
const naSala = (P, id, [lx, lz]) => {
  const [x, z] = P.SALAS[id].centro;
  return [x + lx, z + lz];
};

/** Os dados de uma sala de prova (só a contagem de subagentes) viram a lista de baias que o app entrega. */
function baiasDa(sala) {
  if (Array.isArray(sala.baias)) return sala.baias;
  return Array.from({ length: Math.min(BAIAS, sala.subagentes ?? 0) }, (_, i) => ({ id: `${sala.id}-sub${i}`, nome: null, estado: "trabalhando", baia: i, modelo: null }));
}

/** O que vale para o andar inteiro: as cores das camadas (o prédio e o andar) e como escolher a receita de cada sala. */
function preparar({ THREE, dados, planta, kit, marcas, modelos, cores, vista = "geral", medir = false }) {
  // O prédio veste a paleta do ambiente e o andar a do projeto.
  Object.assign(C, cores.ambiente, cores.projeto);
  const ordem = [...dados.salas].sort((a, b) => hash(a.id) - hash(b.id) || (a.id < b.id ? -1 : 1));
  // A arrumação de cada sala sai da vaga dela no andar, quando o mundo informa a vaga: assim a
  // mobília não muda quando outra conversa entra ou sai. Na cena de prova, sai da ordem dos ids.
  const vagaDe = new Map(dados.salas.map((s) => [s.id, s.vaga]));
  const receitaDe = (id) => RECEITAS[(Number.isInteger(vagaDe.get(id)) ? vagaDe.get(id) : ordem.findIndex((s) => s.id === id)) % RECEITAS.length];
  const estampaDe = (fabricante, roupa, s) => {
    const cor = tintaDa(roupa);
    const geo = marcas.geometriaDaMarca(fabricante, { lado: Pc.ESTAMPA.lado * s });
    return geo ? { geo, cor } : { emblema: true, cor };
  };
  return { THREE, dados, P: planta, kit, marcas, modelos, cores, vista, perto: vista === "perto", receitaDe, estampaDe, medir, formasDoAndar: [], vaosDoAndar: [] };
}

function sombreador(alvo, kit) {
  return (x, z, l, prof, y = PISO + 0.03, opacidade = 0.3) => {
    // Keep the broad cast shadow soft, but give small consoles and crew a
    // firmer contact edge so they stay planted on the deck.
    const contato = Math.min(0.56, opacidade + (l * prof < 2 ? 0.07 : 0.025));
    const s = kit.sombra(l, prof, { opacidade: contato, y });
    s.position.x = x;
    s.position.z = z;
    alvo.add(s);
  };
}

/** A cor do carpete de uma sala: a do piso, a laje na sala encerrada e o amarelo em quem precisa de você. */
const corDoCarpete = (sala) => (sala.estado === "encerrada" ? C.laje : sala.estado === "precisa-de-voce" ? (SINAL[sala.estado] ?? SINAL.parado).cor : C.conves);

/** De onde a onde vai, em z, o módulo de piso das baias de uma sala, e o x em que começa o da baia `i`. */
function moduloDaBaia(P, id, i) {
  const { centro: [x, z], tamanho: [, prof] } = P.SALAS[id];
  const x0 = x + LAYOUT.baias[i][0] - LAYOUT.modulo.passo / 2;
  return { x0, x1: x0 + LAYOUT.modulo.passo, z0: z + LAYOUT.modulo.z0, z1: z + prof / 2 - 0.08 };
}

/**
 * O carpete da sala, do tamanho do que está construído: a parte fixa (a faixa do fundo, com o corredor, e o
 * bloco da frente à esquerda) e o módulo de cada baia que existe. Com as quatro, é o retângulo inteiro.
 */
function carpeteDaSala(m, { x, z, l, prof, cor, presentes }) {
  if ([...Array(BAIAS).keys()].every((i) => presentes.has(i))) {
    m.bloco({ l: l - 0.16, a: 0.05, p: prof - 0.16, c: 0.02, cor, x, y: LAJE, z });
    return;
  }
  const [esquerda, direita, fundo, frente, meio] = [x - l / 2 + 0.08, x + l / 2 - 0.08, z - prof / 2 + 0.08, z + prof / 2 - 0.08, z + LAYOUT.modulo.z0];
  const pano = (xa, xb, za, zb) => m.bloco({ l: xb - xa, a: 0.05, p: zb - za, c: 0, cor, x: (xa + xb) / 2, y: LAJE, z: (za + zb) / 2 });
  pano(esquerda, direita, fundo, meio);
  // Na frente, o bloco fixo e os módulos seguidos a partir da baia 0 são um pano só; módulo solto vai à parte.
  const inicio = x + LAYOUT.baias[0][0] - LAYOUT.modulo.passo / 2;
  let seguidos = 0;
  while (presentes.has(seguidos)) seguidos += 1;
  pano(esquerda, inicio + seguidos * LAYOUT.modulo.passo, meio, frente);
  for (let i = seguidos + 1; i < BAIAS; i++) if (presentes.has(i)) pano(inicio + i * LAYOUT.modulo.passo, inicio + (i + 1) * LAYOUT.modulo.passo, meio, frente);
  // O lote das baias que não existem: riscos de marcação no chão da laje, um quadro por módulo vago. É ali
  // que a sala cresce; sem eles o recorte no carpete parecia chão faltando.
  const risco = (xa, xb, za, zb) => m.bloco({ l: xb - xa, a: 0.012, p: zb - za, c: 0, cor: C.parede, x: (xa + xb) / 2, y: LAJE, z: (za + zb) / 2 });
  const fio = 0.04;
  for (let i = 0; i < BAIAS; i++) {
    if (presentes.has(i)) continue;
    const [xa, xb] = [inicio + i * LAYOUT.modulo.passo, inicio + (i + 1) * LAYOUT.modulo.passo];
    risco(xa + 0.1, xb - 0.1, frente - fio, frente);
    risco(xb - fio, xb, meio + 0.12, frente);
    if (i === 0 || presentes.has(i - 1)) risco(xa, xa + fio, meio + 0.12, frente);
  }
}

/**
 * Quanto dura a obra de uma baia (segundos): subir, desmontar, e quanto o desmonte espera depois de quem
 * sai levantar (o tempo de ele deixar a baia). `queda`: de que altura cada parte desce.
 */
export const OBRA = { sobe: 1.4, desce: 1.0, espera: 0.7, queda: 1.1 };

/** As etapas da obra, em fração do tempo: quando cada parte começa a descer e quando assenta. */
const ETAPAS_DA_OBRA = { piso: [0, 0.3], mesa: [0.22, 0.52], "divisoria-1": [0.42, 0.72], divisoria1: [0.52, 0.82], cadeira: [0.7, 1] };

/**
 * As baias em obra de uma sala, numa malha à parte: `lista` é [{ baia, f }], com `f` de 0 (nada) a 1
 * (pronta). Subindo, o módulo de piso assenta primeiro e depois descem a mesa, as divisórias e a cadeira,
 * com dois cones de obra na entrada; desmontando, `f` corre de 1 a 0 e tudo sai na ordem inversa.
 */
function montarObra(ctx, sala, lista) {
  const { P, kit } = ctx;
  const m = modelador(kit.pincel());
  const cor = corDoCarpete(sala);
  for (const { baia: i, f } of lista) {
    if (!(i >= 0 && i < BAIAS)) continue;
    // Onde cada parte está: null antes de chegar; depois, a altura acima do lugar (desce freando).
    const altura = (parte) => {
      const [a, b] = ETAPAS_DA_OBRA[parte];
      const t = Math.min(1, (f - a) / (b - a));
      return t <= 0 ? null : OBRA.queda * (1 - t) ** 2;
    };
    const { x0, x1, z0, z1 } = moduloDaBaia(P, sala.id, i);
    const piso = altura("piso");
    if (piso != null) m.bloco({ l: x1 - x0, a: 0.05, p: z1 - z0, c: 0, cor, x: (x0 + x1) / 2, y: LAJE + piso, z: (z0 + z1) / 2 });
    const [bx, bz] = naSala(P, sala.id, LAYOUT.baias[i]);
    Pc.baia(m, { x: bx, z: bz - Pc.RECUO_BAIA * GB, s: GB, ocupada: false, cor: C.projetoClaro, obra: { mesa: altura("mesa"), "divisoria-1": altura("divisoria-1"), divisoria1: altura("divisoria1"), cadeira: altura("cadeira") } });
    // Os cones ficam na entrada do módulo (o lado do corredor) do começo ao fim da obra: no chão da laje
    // enquanto o piso não assenta, depois em cima dele.
    if (f > 0 && f < 1) for (const lado of [-1, 1]) Pc.cone(m, { x: (x0 + x1) / 2 + lado * 0.33, z: z0 + 0.16, y: piso === 0 ? PISO : LAJE, s: 1.1 });
  }
  return m.p.malha();
}

/**
 * Uma sala: malha parada (paredes, mesas, baias), a placa de pé, as sombras e o letreiro, tudo em
 * `alvo`. Devolve quem se mexe nela (`atores`), onde fica o monitor que se clica, a porta e a placa
 * (cantos e caixas das linhas, para medir a legibilidade). Com `ctx.medir`, devolve também `formas`:
 * a pegada de cada peça (para a prova dos caminhos e a regra da placa no palco).
 * `baiasVazias`: baias que ficam desenhadas vazias mesmo com subagente (quem ainda está entrando).
 * `baiasDeQuemSai`: [{ baia, modelo }] baias que ficam desenhadas ocupadas por quem já saiu dos dados e
 *   ainda não levantou (espera a vez de sair); quem o desenha é a cena, que guarda a pessoa.
 * `baiasProntas`: as baias que existem agora (Set de 0 a BAIAS − 1); sem isto, as de quem está nos dados e
 *   as de quem ainda não levantou. Baia em obra (subindo ou sendo desmontada) fica de fora: é `montarObra`.
 * `trocaSeparada`: com troca de modelo em curso, o letreiro não entra; volta em `letreiro(fase)`.
 */
function montarSala(ctx, sala, alvo, { fase = 1, trocaSeparada = false, baiasVazias = null, baiasDeQuemSai = [], baiasProntas = null } = {}) {
  const { dados, P, kit, marcas, modelos, cores, receitaDe, estampaDe } = ctx;
  const m = modelador(kit.pincel());
  const sombra = sombreador(alvo, kit);
  const { centro: [x, z], tamanho: [l, prof] } = P.SALAS[sala.id];
  const L = (lx, lz) => ({ x: x + lx, z: z + lz, y: PISO });
  const r = receitaDe(sala.id);
  const sinal = SINAL[sala.estado] ?? SINAL.parado;
  const encerrada = sala.estado === "encerrada";
  const apagada = sala.estado === "dormindo" || sala.estado === "parado" || encerrada;
  const pede = sala.estado === "precisa-de-voce";
  const modelo = modelos.modeloDaSala(dados, sala);
  // Troca de modelo no meio do chat: até a metade da volta do letreiro a sala ainda veste o anterior.
  const anterior = modelos.trocaDaSala(dados, sala);
  const mostrado = anterior && fase < 0.5 ? anterior : modelo;
  const corModelo = cores.modelo(mostrado.id).modelo;
  const tela = modelos.telaDaSala(sala);
  const fundoDoAndar = P.ANDAR.centro[1] - P.ANDAR.tamanho[1] / 2;
  const esquerdaDoAndar = P.ANDAR.centro[0] - P.ANDAR.tamanho[0] / 2;
  const paredeDeFora = Math.abs(z - prof / 2 - fundoDoAndar) < 0.75;
  const esquerdaDeFora = Math.abs(x - l / 2 - esquerdaDoAndar) < 0.75;
  // Cada peça que ocupa lugar vira uma forma (pegada no chão e faixa de altura) quando se mede.
  const formas = [];
  const peca = (nome, tipo, desenhar, acima = PISO + 0.02) => {
    const i0 = m.p.marca();
    const feito = desenhar();
    if (tipo === "parede" || tipo === "janela") m.p.recolher(i0, nome === "parede da esquerda" ? "x" : "z", LAJE);
    if (tipo === "placa") m.p.recolher(i0, "entrada", LAJE);
    if (ctx.medir) {
      const f = pegada(m.p.partes(i0), acima);
      const [v0, v1] = m.p.vertices(i0);
      if (f) formas.push({ nome, tipo, sala: sala.id, triangulos: (v1 - v0) / 3, ...f });
    }
    return feito;
  };

  // As baias que existem: as de quem está nos dados e as de quem ainda não levantou, ou as que a cena disser.
  const baias = baiasDa(sala);
  const presentes = baiasProntas ?? new Set([...baias, ...baiasDeQuemSai].map((b) => b.baia).filter((i) => i < BAIAS));
  // Carpete. Quem precisa de você ganha o carpete inteiro em amarelo: é a maior mancha de estado.
  carpeteDaSala(m, { x, z, l, prof, cor: corDoCarpete(sala), presentes });
  // Parede do fundo, maciça, com rodapé escuro, tampa escura (contraste atrás da cabeça dos robôs) e faixa de luz do projeto bem visível no alto.
  const zf = z - prof / 2 + 0.09;
  peca("parede do fundo", "parede", () => {
    m.bloco({ l: l - 0.08, a: PAREDE_FUNDO, p: 0.18, c: 0.05, cor: C.parede, x, y: LAJE, z: zf });
    // Guarnições só na face interna. A face externa continua lisa
    // mesmo vista por trás, durante o recolhimento da parede.
    m.bloco({ l: l - 0.35, a: 0.12, p: 0.03, c: 0, cor: C.grafite, x: x + 0.075, y: PISO, z: zf + 0.105 });
    m.bloco({ l: l - 0.02, a: 0.07, p: 0.24, c: 0.02, cor: C.grafite, x, y: LAJE + PAREDE_FUNDO, z: zf });
    // A faixa de luz do módulo, na cor do projeto, no alto da parede (sempre visível acima dos consoles).
    m.bloco({ l: l - 0.12, a: 0.11, p: 0.03, c: 0, cor: C.projeto, x, y: LAJE + PAREDE_FUNDO - 0.16, z: zf + 0.105 });
    m.bloco({ l: l - 0.14, a: 0.03, p: 0.024, c: 0, cor: C.projetoClaro, x, y: LAJE + PAREDE_FUNDO - 0.21, z: zf + 0.102 });
  });
  if (paredeDeFora) peca("janela do fundo", "janela", () => Pc.janela(m, { x: x + LAYOUT.janelaFundo, z: zf + 0.09, y: LAJE + 0.42, s: 0.92 }));
  // Parede da esquerda: maciça com vigia se dá para fora; por dentro, antepara aberta (rodapé,
  // montantes e travessa superior com faixa do projeto), para o vão ao lado aparecer.
  const xe = x - l / 2 + 0.09;
  peca("parede da esquerda", "parede", () => {
    if (esquerdaDeFora) {
      m.bloco({ l: 0.18, a: PAREDE, p: prof - 0.08, c: 0.05, cor: C.parede, x: xe, y: LAJE, z });
      m.bloco({ l: 0.03, a: 0.12, p: prof - 0.35, c: 0, cor: C.grafite, x: xe + 0.105, y: PISO, z: z + 0.075 });
      m.bloco({ l: 0.24, a: 0.07, p: prof - 0.02, c: 0.02, cor: C.grafite, x: xe, y: LAJE + PAREDE, z });
      m.bloco({ l: 0.03, a: 0.1, p: prof - 0.35, c: 0, cor: C.projeto, x: xe + 0.105, y: LAJE + PAREDE - 0.15, z: z + 0.075 });
      Pc.janela(m, { x: xe + 0.09, z: z + 0.3, y: LAJE + 0.35, rotY: Math.PI / 2, s: 0.85 });
    } else {
      m.bloco({ l: 0.16, a: 0.3, p: prof - 0.08, c: 0.03, cor: C.parede, x: xe, y: LAJE, z });
      m.bloco({ l: 0.18, a: 0.05, p: prof - 0.1, c: 0, cor: C.projeto, x: xe, y: LAJE + 0.28, z });
      m.bloco({ l: 0.14, a: 0.08, p: prof - 0.08, c: 0.02, cor: C.grafite, x: xe, y: LAJE + PAREDE - 0.02, z });
      m.bloco({ l: 0.15, a: 0.035, p: prof - 0.1, c: 0, cor: C.projeto, x: xe, y: LAJE + PAREDE - 0.06, z });
      const n = 4;
      const passo = (prof - 0.3) / n;
      for (let i = 0; i <= n; i++) m.bloco({ l: 0.08, a: PAREDE - 0.3, p: 0.08, c: 0, cor: C.metal, x: xe, y: LAJE + 0.3, z: z - prof / 2 + 0.2 + i * passo });
      for (let i = 0; i < n; i++) {
        const zm = z - prof / 2 + 0.2 + (i + 0.5) * passo;
        m.bloco({ l: 0.02, a: 0.56, p: 0.03, c: 0, cor: C.polido, x: xe, y: LAJE + 0.52, z: zm - 0.05, rotX: 0.7 });
      }
    }
  });

  // A placa da sala, de pé na frente dela sobre dois postes, com um fundo que a faz peça do mundo.
  const mais = Math.max(0, (sala.mais ?? 0) + baias.filter((b) => b.baia >= BAIAS).length);
  // Sem uso no provedor (a cota acabou): a placa diz quando volta, com o relógio do reset.
  const pausa = sala.semUso ? (sala.semUso.volta ?? T.semUso) : null;
  const rotulo = `${modelos.textoDaSala(dados, sala)}${pausa ? ` · ${T.semUso}${sala.semUso.volta ? ` · ${sala.semUso.volta}` : ""}` : ""}${mais ? ` · ${T.maisSubagentes(mais)}` : ""}`;
  const { x0: px0, x1: px1, y0: py0, y1: py1, z: pzl } = LAYOUT.placa;
  const largura = px1 - px0;
  const altura = py1 - py0;
  const placaDaSala = placaDePeSala(kit, {
    nome: sala.nome,
    nomeCurto: sala.nomeCurto ?? sala.nome,
    inteiro: Boolean(sala.nomeCurtoInteiro),
    reserva: sala.nomeCurtoReserva ?? null,
    rotulo,
    icone: sinal.icone,
    corIcone: sinal.cor ?? C.laje,
    modelo,
    mostrado,
    corModelo,
    tela,
    pausa,
    mais,
    marcas,
    modelos,
    largura,
    altura,
  });
  const centroDaPlaca = [x + (px0 + px1) / 2, py0 + altura / 2, z + pzl + 0.045];
  placaDaSala.position.set(...centroDaPlaca);
  placaDaSala.userData.placaDaSala = sala.id;
  const apoios = [];
  peca("placa", "placa", () => {
    m.bloco({ l: largura + 0.06, a: altura + 0.06, p: 0.05, c: 0.015, cor: C.metal, x: centroDaPlaca[0], y: py0 - 0.03, z: z + pzl });
    for (const px of [px0 + 0.12, px1 - 0.12]) {
      // Postes e pés sem chanfro: bloco chanfrado custa 44 triângulos, reto 12 (a forma "cheia" passava de 100 mil).
      m.bloco({ l: 0.1, a: py1 - LAJE + 0.02, p: 0.08, c: 0, cor: C.grafite, x: x + px, y: LAJE, z: z + pzl - 0.06 });
      m.bloco({ l: 0.3, a: 0.04, p: 0.3, c: 0, cor: C.grafite, x: x + px, y: LAJE, z: z + pzl - 0.06 });
      apoios.push({ x: x + px, z: z + pzl - 0.06, y0: LAJE, y1: py1 + 0.02 });
    }
  }, LAJE + 0.02);
  placaDaSala.userData.apoios = apoios;
  alvo.add(placaDaSala);

  // Mesa principal: tapete do estado, a mesa com dois monitores e a cadeira.
  const [ax, az] = LAYOUT.principal;
  const [px, pz] = [x + ax, z + az];
  const [mx, mz] = girar(px, pz, DIAG, 0, -RECUO * G);
  const [tx, tz] = girar(px, pz, DIAG, 0, (-RECUO * G) / 2);
  if (sinal.cor && !pede) m.prisma({ r: 1.25, a: 0.03, lados: 8, cor: sinal.cor, x: tx, y: PISO, z: tz, rotY: Math.PI / 8 + DIAG });
  const mesa = peca("mesa principal", "movel", () => Pc.mesa(m, { x: mx, z: mz, rotY: DIAG, s: G, tipo: r.mesa.tipo, tela: "dois", ligado: !apagada, luminaria: sala.estado === "trabalhando", enfeite: r.mesa.enfeite, caneca: corModelo, comprimento: LAYOUT.comprimentoDaMesa }));
  peca("cadeira principal", "movel", () => Pc.cadeira(m, { x: px, z: pz, rotY: DIAG, s: G, cor: corModelo }));
  sombra(tx, tz, 2.6, 2.6, PISO + 0.035, 0.3);
  // O monitor que se clica: o centro e o tamanho saem dos vértices das duas telas.
  const pontosDaTela = m.p.pontos(...mesa.telas);
  // E onde as telas ficam na malha da sala, para a prova do clique saber o que o desenho tem sob o ponto clicado.
  const verticesDaTela = m.p.vertices(...mesa.telas);
  const caixaDaTela = [0, 1, 2].map((e) => [Math.min(...pontosDaTela.map((q) => q[e])), Math.max(...pontosDaTela.map((q) => q[e]))]);
  if (ctx.medir) {
    const f = pegada(m.p.partes(...mesa.telas), PISO);
    formas.push({ nome: "monitor", tipo: "monitor", sala: sala.id, ...f });
  }
  // Erro: placas de circuito/módulos soltos e faíscas no convés. Concluído: cristais luminosos no ar.
  if (sala.estado === "erro") {
    [[0.9, 0.6, 0.3, C.grafite], [-0.4, 1.0, 1.1, C.cobre], [0.4, 1.5, 2.1, C.grafite], [0.1, 0.9, 0.7, C.cobre], [-0.9, 0.2, 2.6, C.metal]].forEach(([dx, dz, rr, cor], i) => {
      m.bloco({ l: 0.24, a: 0.03, p: 0.26, c: 0, cor, x: tx + dx * 0.8, y: PISO + 0.03, z: tz + dz * 0.6, rotY: rr });
      if (i % 2 === 0) m.gema({ r: 0.06, det: 0, tipo: "octa", cor: C.energiaClara, x: tx + dx * 0.8, y: PISO + 0.14, z: tz + dz * 0.6, rotY: rr });
    });
  }
  if (sala.estado === "concluido") {
    const confete = [C.projetoClaro, C.projeto, C.luz, C.cobre];
    [[-0.9, 2.5, -0.2], [0.5, 2.7, -0.8], [0.8, 2.2, 0.3], [-0.3, 2.9, 0.6], [-1.1, 2.1, 0.7], [0.9, 2.9, -0.2], [0.2, 2.4, 1.0]].forEach(([dx, dy, dz], i) =>
      m.gema({ r: 0.09, tipo: "tetra", cor: confete[i % 4], x: px + dx * 0.8, y: PISO + dy, z: pz + dz * 0.8, rotY: i, rotX: i * 0.7 }),
    );
  }

  // Baias dos subagentes: só as que existem, vazias (monitor apagado, cadeira encostada, de quem ainda
  // vem andando) ou ocupadas. O lugar de cada uma é fixo.
  const quem = new Map(baias.filter((b) => b.baia < BAIAS && !baiasVazias?.has(b.baia)).map((b) => [b.baia, b]));
  for (const b of baiasDeQuemSai) if (b.baia < BAIAS) quem.set(b.baia, b);
  const corDoSub = (b) => cores.modelo(b.modelo ?? mostrado.id).modelo;
  const assentosDasBaias = LAYOUT.baias.map((pos) => naSala(P, sala.id, pos));
  assentosDasBaias.forEach(([bx, bz], i) => {
    if (!presentes.has(i)) return;
    const dz = bz - Pc.RECUO_BAIA * GB;
    const ocupada = quem.has(i);
    const { partes } = Pc.baia(m, { x: bx, z: dz, rotY: 0, s: GB, ocupada, dePe: quem.get(i)?.estado === "precisa-de-voce", cor: ocupada ? corDoSub(quem.get(i)) : C.projetoClaro });
    if (ctx.medir) {
      for (const [parte, [i0, i1]] of Object.entries(partes)) {
        const f = pegada(m.p.partes(i0, i1), PISO + 0.02);
        if (f) formas.push({ nome: `baia ${i} ${parte}`, tipo: "baia", baia: i, parte, sala: sala.id, ...f });
      }
    }
    sombra(bx, dz - 0.2, 1.2, 1.5, PISO + 0.035, 0.22);
  });

  // O que é só desta sala: o degrau do esforço, a planta, a lixeira e a tela aberta.
  peca("esforço", "movel", () => Pc.medidorEsforco(m, { ...L(...LAYOUT.esforco), rotY: DIAG, s: G * 0.9, esforco: modelo.esforco, cor: corModelo }));
  peca("planta", "movel", () => Pc.planta(m, { ...L(...LAYOUT.planta), s: G * 0.9, tipo: r.planta }));
  peca("lixeira", "movel", () => Pc.lixeira(m, { ...L(...LAYOUT.lixeira), s: G }));
  if (tela) {
    peca("tela aberta", "movel", () => Pc.telaAberta(m, { ...L(...LAYOUT.tela), rotY: DIAG, s: 0.93, tipo: tela.tipo }));
    sombra(x + LAYOUT.tela[0], z + LAYOUT.tela[1], 1.12, 0.9, PISO + 0.035, 0.28);
  }
  // Capacho da porta, no lado aberto da sala: é por ali que os subagentes entram e saem.
  const [ptx, ptz] = naSala(P, sala.id, LAYOUT.porta.dentro);
  // (Fica todo na parte fixa da sala: mais para a frente, pendia sobre o lote da última baia.)
  m.bloco({ l: 0.5, a: 0.028, p: 0.8, c: 0.01, cor: C.projeto, x: ptx, y: PISO, z: ptz - 0.09 });

  // Letreiro com a marca de quem fez o modelo, na cor do modelo, na parede do fundo. Na troca de modelo
  // ele dá meia volta: de perfil, na metade, a marca e a cor já são as novas.
  const xl = x + LAYOUT.letreiro;
  // A prateleira começa na face da parede e leva o eixo além do raio de giro.
  const base = LAJE + 0.95;
  const face = zf + 0.09;
  const eixo = face + 0.44;
  const profSuporte = eixo + 0.14 - face;
  peca("suporte do letreiro", "movel", () => {
    m.bloco({
      x: xl, y: base - 0.07, z: face + profSuporte / 2, l: 0.35, a: 0.07, p: profSuporte, c: 0.015, cor: C.metal,
    });
    m.bloco({ x: xl, y: PISO, z: eixo, l: 0.13, a: base - 0.07 - PISO, p: 0.13, c: 0, cor: C.laje });
  });
  const letreiro = (pincel, f) => {
    const salto = anterior ? Math.sin(Math.PI * f) * 0.12 : 0;
    const disco = Pc.letreiro(pincel, { x: xl, z: eixo, y: base, altura: 0.5 + salto, rotY: DIAG, s: 0.8, cor: corModelo, giro: anterior ? f : 1 });
    const emblema = marcaSolta(kit, { marcas, fabricante: mostrado.fabricante, reserva: mostrado.nome, tinta: tintaDa(corModelo), tamanho: disco.raio * 1.25 });
    emblema.position.copy(disco.marca);
    emblema.rotation.y = disco.frente;
    emblema.userData.emblema = sala.id;
    return emblema;
  };
  let letreiroAvulso = null;
  if (anterior && trocaSeparada) {
    letreiroAvulso = (f) => {
      const avulso = modelador(kit.pincel());
      const emblema = letreiro(avulso, f);
      return [avulso.p.malha(), emblema];
    };
  } else {
    alvo.add(peca("letreiro", "emblema", () => letreiro(m, fase)));
  }

  const malhaDaSala = m.p.malha();
  malhaDaSala.userData.telas = { sala: sala.id, vertices: verticesDaTela };
  alvo.add(malhaDaSala);

  // Quem se mexe: o agente da thread (menos na sala encerrada) e um subagente por baia ocupada.
  const atores = [];
  const fora = naSala(P, sala.id, LAYOUT.porta.fora);
  const dentro = naSala(P, sala.id, LAYOUT.porta.dentro);
  const zc = z + LAYOUT.corredor;
  // Da porta ao corredor atrás das baias, até atrás da sua, e para dentro dela até a cadeira.
  const caminho = ([sx, sz]) => [fora, dentro, [sx, zc], [sx, sz - LAYOUT.chegada]];
  if (!encerrada) {
    // Quem pede a sua atenção levanta e fica de pé à frente e à esquerda da mesa, acenando para a câmera.
    const [ex, ez] = pede ? naSala(P, sala.id, LAYOUT.pedindo) : [px, pz];
    atores.push({
      chave: sala.id,
      sala: sala.id,
      tipo: "agente",
      pose: sinal.pose,
      desde: sala.desde ?? null,
      x: ex,
      z: ez,
      rotY: DIAG,
      s: GP,
      ...r.gente,
      roupa: corModelo,
      calca: C.grafite,
      estampa: estampaDe(mostrado.fabricante, corModelo, GP),
      aparencia: ["agente", r.gente.pele, r.gente.cabelo, r.gente.cabeloTipo, corModelo, mostrado.fabricante].join("|"),
    });
  }
  for (const b of baias) {
    if (b.baia >= BAIAS) continue;
    const [bx, bz] = assentosDasBaias[b.baia];
    const corSub = corDoSub(b);
    const fabricante = b.modelo ? (modelos.modeloPorId(dados, b.modelo).fabricante ?? mostrado.fabricante) : mostrado.fabricante;
    atores.push({
      chave: `${sala.id}:${b.id}`,
      sala: sala.id,
      tipo: "subagente",
      id: b.id,
      nome: b.nome,
      baia: b.baia,
      pose: b.estado === "precisa-de-voce" ? "pedindo" : "digitando",
      desde: null,
      x: bx,
      z: bz,
      rotY: 0,
      s: GE,
      pele: PELES[b.baia % PELES.length],
      cabelo: corSub,
      cabeloTipo: "bone",
      roupa: C.luz,
      calca: C.laje,
      estampa: estampaDe(fabricante, C.luz, GE),
      aparencia: ["sub", PELES[b.baia % PELES.length], corSub, fabricante].join("|"),
      caminho: caminho([bx, bz]),
      ausente: Boolean(baiasVazias?.has(b.baia)),
    });
  }
  const meio = caixaDaTela.map(([a, b]) => (a + b) / 2);
  const monitor = { centro: meio, raio: 0.75, caixa: caixaDaTela };
  // A placa para quem mede: os quatro cantos no mundo e a caixa de cada linha levada ao mundo.
  const { linhas, largura: lpx, altura: apx } = placaDaSala.userData.linhas;
  const noMundo = ([u, v]) => [centroDaPlaca[0] + (u / lpx - 0.5) * largura, centroDaPlaca[1] + (0.5 - v / apx) * altura, centroDaPlaca[2]];
  const placa = {
    cantos: [[px0, py0], [px1, py0], [px1, py1], [px0, py1]].map(([a, b]) => [x + a, b, centroDaPlaca[2]]),
    linhas: linhas.map((ln) => ({ ...ln, cantos: [[ln.caixa[0], ln.caixa[3]], [ln.caixa[2], ln.caixa[3]], [ln.caixa[2], ln.caixa[1]], [ln.caixa[0], ln.caixa[1]]].map(noMundo) })),
  };
  return { atores, monitor, porta: dentro, letreiro: letreiroAvulso, assentos: assentosDasBaias, principal: [px, pz], placa, formas };
}

/** O destaque da sala escolhida: o claro e o filete escuro (nenhuma das quatro cores de estado). */
const DESTAQUE = { claro: "#ffffff", escuro: C.grafite };

/**
 * O destaque da sala escolhida, numa malha só (um pincel), fora da malha da sala: um contorno no topo
 * das paredes (a do fundo e a da esquerda, cada uma na altura dela) que desce pelos cantos até o carpete
 * nos lados abertos (a frente, com a placa, e o vão da porta), e uma faixa no carpete rente às paredes.
 * Tudo em faixa clara com filete escuro dos dois lados: lê sobre parede clara, fundo claro e piso
 * escuro. Com teste de profundidade (material comum): gente e móveis na frente ficam na frente.
 * As medidas saem das mesmas paredes de `montarSala`.
 */
function destaqueDaSala(kit, P, id) {
  const sala = P.SALAS[id];
  if (!sala) return null;
  const pincel = kit.pincel();
  const { centro: [x, z], tamanho: [l, prof] } = sala;
  const zf = z - prof / 2 + 0.09; // linha da parede do fundo
  const xe = x - l / 2 + 0.09; // linha da parede da esquerda
  const topoDoFundo = LAJE + PAREDE_FUNDO + 0.06; // em cima da tampa de madeira
  const topoDaEsquerda = LAJE + PAREDE + 0.06;
  // Trilho no alto: o filete escuro largo embaixo e a faixa clara, mais estreita e mais alta, por cima.
  // Vista de cima em ângulo, aparece escuro | claro | escuro, e de lado, o claro sobre o escuro.
  const [largo, estreito, baixo, alto] = [0.42, 0.22, 0.08, 0.1];
  const trilho = (x0, z0, x1, z1, y) => {
    const [cx, cz, lx, pz] = [(x0 + x1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), Math.abs(z1 - z0)];
    const [le, pe] = lx > pz ? [lx + largo, largo] : [largo, pz + largo];
    const [lc, pc] = lx > pz ? [lx + estreito, estreito] : [estreito, pz + estreito];
    pincel.caixa({ l: le, a: baixo, p: pe, cor: DESTAQUE.escuro, x: cx, y, z: cz });
    pincel.caixa({ l: lc, a: alto, p: pc, cor: DESTAQUE.claro, x: cx, y, z: cz });
  };
  // Poste de canto, de y0 a y1: o claro um pouco para o lado da câmera, com o escuro aparecendo dos lados.
  const poste = (px, pz, y0, y1) => {
    pincel.caixa({ l: 0.34, a: y1 - y0, p: 0.34, cor: DESTAQUE.escuro, x: px, y: y0, z: pz });
    pincel.caixa({ l: 0.2, a: y1 - y0 + 0.02, p: 0.2, cor: DESTAQUE.claro, x: px + 0.08, y: y0, z: pz + 0.08 });
  };
  const [xd, zt] = [x + l / 2 - 0.09, z + prof / 2 - 0.09];
  const fundo = pincel.marca();
  trilho(xe, zf, xd, zf, topoDoFundo);
  poste(xd, zf, PISO, topoDoFundo);
  poste(xe, zf, topoDaEsquerda, topoDoFundo);
  pincel.recolher(fundo, "z", LAJE);
  const esquerda = pincel.marca();
  trilho(xe, zf, xe, zt, topoDaEsquerda);
  poste(xe, zt, PISO, topoDaEsquerda);
  pincel.recolher(esquerda, "x", LAJE);
  // As duas faixas ficam sob o capacho (0,028) e o tapete (0,03).
  const e = 0.36;
  const recuo = 0.18;
  const [lx, pz] = [l / 2 - recuo - e / 2, prof / 2 - recuo - e / 2];
  for (const [dx, dz, bl, bp] of [[0, -pz, 2 * lx + e, e], [0, pz, 2 * lx + e, e], [-lx, 0, e, 2 * pz + e], [lx, 0, e, 2 * pz + e]]) {
    pincel.caixa({ l: bl, a: 0.012, p: bp, cor: DESTAQUE.escuro, x: x + dx, y: PISO, z: z + dz });
    const [cl, cp] = [bl > bp ? bl - 0.16 : 0.18, bp > bl ? bp - 0.16 : 0.18];
    pincel.caixa({ l: cl, a: 0.02, p: cp, cor: DESTAQUE.claro, x: x + dx, y: PISO, z: z + dz });
  }
  return { malha: pincel.malha() };
}

/** A pegada de um ator numa pose (para a prova dos caminhos e a regra da placa). */
function formaDoAtor(kit, ator, opcoes, onde = null) {
  const m = modelador(kit.pincel());
  desenharAtor(m, ator, opcoes, onde);
  return pegada(m.p.partes(), PISO + 0.02);
}

/** Um ator numa pose, sozinho numa malha (para quem guarda as poses já desenhadas). */
function malhaDoAtor(kit, ator, opcoes, onde) {
  const m = modelador(kit.pincel());
  desenharAtor(m, ator, opcoes, onde);
  return m.p.malha();
}

/** Desenha um ator no pincel `m` (no lugar dele, ou em `onde`) com as opções de uma pose. */
function desenharAtor(m, ator, opcoes, onde = null) {
  return Gente.desenharPessoa(m, ator, opcoes, onde ?? { x: ator.x, z: ator.z, rotY: ator.rotY });
}

/** Onde fica o título do andar: o que a planta disser, ou o canto da frente à esquerda da laje. */
export function tituloDoAndar(P) {
  if (P.TITULO) return P.TITULO.centro;
  const [ax, az] = P.ANDAR.centro;
  const [al, ap] = P.ANDAR.tamanho;
  return [ax - al / 2 - 1.2, az + ap / 2 + 1.0];
}

/** O que não é sala: praça, laje, corredor, título, a sua mesa, a fila e os servidores. */
function montarAndar(ctx, grupo, { screenLabels = false } = {}) {
  const { dados, P, kit, marcas, modelos, cores, perto, receitaDe, estampaDe } = ctx;
  const m = modelador(kit.pincel());
  const sombra = sombreador(grupo, kit);
  // O que ocupa lugar no andar vira forma de cenário quando se mede (a regra da placa da sala a usa).
  const alvosDosProvedores = [];
  const peca = (nome, tipo, desenhar, acima = 0.02, mais = {}) => {
    const i0 = m.p.marca();
    const feito = desenhar();
    if (tipo === "parede") m.p.recolher(i0, "z", LAJE);
    if (tipo === "placa") m.p.recolher(i0, "entrada", LAJE);
    if (mais.provedor && tipo !== "placa") alvosDosProvedores.push({
      provedor: mais.provedor, modelo: mais.modelo, tipo: mais.rack ? "rack" : tipo, caixa: m.p.limites(i0),
    });
    if (ctx.medir) {
      const f = pegada(m.p.partes(i0), acima);
      if (f) ctx.formasDoAndar.push({ nome, tipo, sala: null, ...mais, ...f });
    }
    return feito;
  };
  conves(kit, grupo, m, P);
  const [ax, az] = P.ANDAR.centro;
  const [al, ap] = P.ANDAR.tamanho;
  const cz = P.CORREDOR.centro[1];
  const cp = P.CORREDOR.tamanho[1];
  m.bloco({ l: al + 0.6, a: LAJE, p: ap + 0.6, c: 0.08, cor: C.laje, x: ax, z: az });
  // Luzes de navegação do módulo: uma faixa clara na face da frente e na da direita do convés (as que a câmera vê).
  m.bloco({ l: al + 0.4, a: 0.04, p: 0.02, c: 0, cor: C.luz, x: ax, y: 0.07, z: az + (ap + 0.6) / 2 + 0.004 });
  sombra(ax + 0.6, az + 0.6, al + 3, ap + 3, 0.012, 0.2);

  // Corredor: passadeira do convés com borda grafite e o dispensador de suporte de vida na ponta da esquerda.
  Pc.tapete(m, { x: P.CORREDOR.centro[0], z: cz + 0.15, y: LAJE, l: P.CORREDOR.tamanho[0] - 4, p: cp - 1.1, cor: C.projeto, barra: C.grafite });
  const zc = cz - cp / 2 + 0.6;
  peca("dispensador", "cenario", () => Pc.bebedouro(m, { x: ax - al / 2 + 0.31, z: zc, y: LAJE }), LAJE + 0.02);
  sombra(ax - al / 2 + 0.31, zc, 1, 1, LAJE + 0.015, 0.3);

  // O título acompanha a câmera como o rótulo da sua mesa. Quando não cabe ou
  // fica pequeno demais, a placa inteira sai sem deixar postes no passeio.
  const [ttx, ttz] = tituloDoAndar(P);
  const titulo = placaTitulo(kit, { ambiente: dados.ambiente.nome, projeto: dados.andar.nome, corAmbiente: C.laje, corProjeto: C.projeto, altura: perto ? 1.0 : 1.15 });
  titulo.userData.andar = true;
  titulo.position.set(ttx, 1.85, ttz);
  grupo.add(titulo);

  // A praça (o terceiro retângulo da vista geral): a sua mesa num tapete, plantas e o sofá de espera.
  const [qx, qz] = P.PRACA.centro;
  const [ql, qp] = P.PRACA.tamanho;
  const [vx, vz] = P.MESA.centro;
  m.prisma({ r: 2.3, a: 0.04, lados: 8, cor: C.conves, x: vx - 0.1, y: 0, z: vz, rotY: Math.PI / 8 });
  m.prisma({ r: 2.05, a: 0.045, lados: 8, cor: C.parede, x: vx - 0.1, y: 0, z: vz, rotY: Math.PI / 8 });
  const [ux, uz] = girar(vx, vz, DIAG, 0, RECUO * G);
  peca("sua mesa", "cenario", () => {
    Pc.mesa(m, { x: vx, z: vz, y: 0.045, rotY: DIAG, s: G, tipo: "gaveteiro", tela: "dois", caneca: C.projeto, luminaria: true, enfeite: "porta-retrato" });
    Pc.cadeira(m, { x: ux, z: uz, y: 0.045, rotY: DIAG, s: G, cor: C.grafite });
  }, 0.1);
  const iVoce = m.p.marca();
  const voceFig = peca("você", "gente", () => Pc.pessoa(m, { x: ux, z: uz, y: 0.045, rotY: DIAG, s: GP, roupa: C.cobre, pele: C.polido, cabelo: C.cobre, cabeloTipo: "rabo", calca: C.laje, pose: "digitando", sentado: true }), 0.1);
  sombra(vx - 0.3, vz - 0.3, 3, 3, 0.06, 0.32);
  const voce = placa(kit, dados.voce.nome, { altura: 0.56 });
  voce.position.set(voceFig.cabeca[0] - 0.2, voceFig.topo + 0.55, voceFig.cabeca[2] - 0.2);
  grupo.add(voce);
  // O fícus fica na quina da praça, à frente: mais para trás, a copa cobria a ponta da placa da sala da frente.
  peca("ficus", "cenario", () => Pc.planta(m, { x: qx - ql / 2 - 0.2, z: qz - 0.6, y: 0, s: 1.4, tipo: "ficus" }));
  sombra(qx - ql / 2 - 0.2, qz - 0.6, 1.2, 1.2, 0.02, 0.3);
  peca("planta da mesa", "cenario", () => Pc.planta(m, { x: vx - 1.75, z: vz + 0.6, y: 0, s: 1.1, tipo: "espada" }));
  Pc.lixeira(m, { x: vx + 1.3, z: vz - 0.9, y: 0, s: G });

  const [fx0, fz0] = P.FILA.inicio;
  const [dfx, dfz] = P.FILA.passo;
  // As placas dos pedidos não cobrem nada na tela: nem umas às outras, nem quem espera na fila (corpo e
  // balão), nem você e a sua placa. Cada placa fica à esquerda de quem pede, na altura dos pés: embaixo e à
  // direita, como antes, ela tapava as pernas de quem vinha depois. Cabe na fila o maior começo dela que
  // fica assim, junto com a placa do resto ("and N more in the list"). Na vista inicial a caixa de cada
  // coisa na tela sai da posição e do tamanho (nas unidades do mundo, eixos da tela), sem câmera.
  const naTelaIso = (x, y, z) => [(x - z) / Math.SQRT2, (2 * y - x - z) / Math.sqrt(6)];
  const caixaNaTelaIso = (s) => {
    const [cx, cy] = naTelaIso(s.position.x, s.position.y, s.position.z);
    return [cx - s.scale.x / 2, cy - s.scale.y / 2, cx + s.scale.x / 2, cy + s.scale.y / 2];
  };
  const caixaDasPartes = (partes) => {
    const caixa = [Infinity, Infinity, -Infinity, -Infinity];
    for (const pontos of partes) {
      for (const [x, y, z] of pontos) {
        const [sx, sy] = naTelaIso(x, y, z);
        [caixa[0], caixa[1], caixa[2], caixa[3]] = [Math.min(caixa[0], sx), Math.min(caixa[1], sy), Math.max(caixa[2], sx), Math.max(caixa[3], sy)];
      }
    }
    return caixa;
  };
  const seCobrem = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const soltarSprite = (s) => {
    s.material.map?.dispose();
    s.material.dispose();
  };
  // Põe a placa com a borda direita em `direita` e o meio na altura `meio` da tela (y da placa: 0,45).
  const porNaTela = (s, direita, meio) => {
    const [sx, sy] = [direita - 0.12 - s.scale.x / 2, meio];
    s.position.set((sx * Math.SQRT2 + 0.9 - sy * Math.sqrt(6)) / 2, 0.45, (0.9 - sy * Math.sqrt(6) - sx * Math.SQRT2) / 2);
    return s;
  };
  const placaDaFila = (texto) => placa(kit, texto, { icone: "pedido", corIcone: ESTADO.precisaDeVoce, altura: 0.56 });
  // Quem espera, desenhado à parte (só para medir): onde ficam o corpo e o balão na tela.
  const esperando = dados.voce.fila.map((item, i) => {
    const x = fx0 + i * dfx;
    const z = fz0 + i * dfz;
    const sala = dados.salas.find((s) => s.id === item.sala) ?? item.fora;
    const r = item.fora ? RECEITAS[(Number.isInteger(item.fora.vaga) ? item.fora.vaga : i) % RECEITAS.length] : receitaDe(item.sala);
    const modelo = modelos.modeloDaSala(dados, sala);
    const corModelo = cores.modelo(modelo.id).modelo;
    const opcoes = { x, z, y: 0.06, rotY: 0.35, s: GP, ...r.gente, roupa: corModelo, pose: "pedindo", estampa: estampaDe(modelo.fabricante, corModelo, GP) };
    const rascunho = modelador(kit.pincel());
    const fig = Pc.pessoa(rascunho, opcoes);
    const corpo = caixaDasPartes(rascunho.p.partes(0));
    const b = screenLabels ? null : balao(kit, "pedido", ESTADO.precisaDeVoce, { tamanho: 1.15 });
    if (b) b.name = `request ${i + 1}`;
    // Na fila, o balão fica ao lado da cabeça. Ancorá-lo à ponta da antena
    // ou do coque o faria subir até o cartaz da sala de trás.
    const height = fig.cabeca[1] + .39 * GP + .8;
    b?.position.set(fig.cabeca[0] + .64, height, fig.cabeca[2] - .15);
    const pes = naTelaIso(x, 0.06, z);
    return { item, i, x, z, sala, r, opcoes, b, height, corpo, pes, texto: `${T.pedido[item.tipo] ?? T.pedidoDesconhecido} · ${sala.nome}${item.fora ? ` · ${item.fora.andar}` : ""}` };
  });
  // A borda esquerda do corpo em relação aos pés (para a placa do resto, que não tem ninguém do lado).
  const esquerdaDoCorpo = esperando.length ? esperando[0].corpo[0] - esperando[0].pes[0] : -0.9;
  const pedidos = screenLabels ? [] : esperando.map((e) => porNaTela(placaDaFila(e.texto), e.corpo[0], e.pes[1] - 0.05));
  const fixas = [{ nome: "sua placa", caixa: caixaNaTelaIso(voce) }, { nome: "você", caixa: caixaDasPartes(m.p.partes(iVoce)) }];
  let cabem = screenLabels ? esperando.length : 0;
  let resto = null;
  for (let k = pedidos.length; !screenLabels && k >= 0; k--) {
    const n = (dados.voce.mais > 0 ? dados.voce.mais : 0) + pedidos.length - k;
    let candidato = null;
    if (n > 0) {
      const [px, py] = naTelaIso(fx0 + k * dfx, 0.06, fz0 + k * dfz);
      candidato = porNaTela(placaDaFila(T.maisNaLista(n)), px + esquerdaDoCorpo, py - 0.05);
    }
    const placas = [...pedidos.slice(0, k), ...(candidato ? [candidato] : [])].map(caixaNaTelaIso);
    const outras = [...fixas.map((f) => f.caixa), ...esperando.slice(0, k).flatMap((e) => [e.corpo, caixaNaTelaIso(e.b)])];
    const livre = placas.every((a, i) => outras.every((b) => !seCobrem(a, b)) && placas.slice(i + 1).every((b) => !seCobrem(a, b)));
    if (livre || k === 0) {
      [cabem, resto] = [k, candidato];
      break;
    }
    if (candidato) soltarSprite(candidato);
  }
  for (const s of pedidos.slice(cabem)) soltarSprite(s);
  for (const e of esperando.slice(cabem)) soltarSprite(e.b);
  const fila = esperando.slice(0, cabem);
  const fimDaFila = fila.length + (resto ? 1 : 0);
  // Para a prova de que a fila não cobre nada: as caixas na tela (unidades do mundo, eixos da tela).
  const filaNaTela = {
    desk: { pos: voce.position.toArray(), width: voce.scale.x, height: voce.scale.y },
    entradas: fila.map(({ item, x, z, height, texto, sala }) => ({
      sala: item.sala, texto, title: sala.nome, floor: item.fora?.andar, type: item.tipo,
      pos: [x, height, z],
    })),
    placas: [...pedidos.slice(0, cabem), ...(resto ? [resto] : [])].map((s) => ({ texto: s.userData.rotulo ?? null, caixa: caixaNaTelaIso(s) })),
    outras: [...fixas, ...fila.flatMap((e) => [{ nome: `quem espera ${e.i + 1}`, caixa: e.corpo }, ...(e.b ? [{ nome: `balão de quem espera ${e.i + 1}`, caixa: caixaNaTelaIso(e.b) }] : [])])],
  };
  peca("sofá", "cenario", () => Pc.sofa(m, { x: fx0 + dfx * (fimDaFila + 0.9), z: fz0 + dfz * (fimDaFila + 0.9) - 0.3, y: 0, rotY: DIAG - 0.25, s: G, cor: C.projeto, lugares: 2 }));
  sombra(fx0 + dfx * (fimDaFila + 0.9), fz0 + dfz * (fimDaFila + 0.9) - 0.3, 2.2, 1.6, 0.02, 0.28);
  peca("planta da fila", "cenario", () => Pc.planta(m, { x: fx0 + dfx * (fimDaFila + 2.3), z: fz0 + dfz * (fimDaFila + 2.3) - 0.9, y: 0, s: 1.3, tipo: "moita" }));

  // Quem espera pode ser de outro andar (`item.fora`): entra na fila com o nome do andar e sem trilha.
  const marcar = caminhoDaFila(P, LAYOUT, { piso: PISO, laje: LAJE });
  fila.forEach(({ item, i, x, z, opcoes, b }) => {
    // Capacho amarelo sob quem espera: a maior mancha de estado da praça.
    m.prisma({ r: 1, escala: [Math.min(.86, dfx / 2), 1, .94], a: 0.04, lados: 8, cor: ESTADO.precisaDeVoce, x, y: 0.02, z, rotY: Math.PI / 8 });
    peca(`fila ${i}`, "gente", () => Pc.pessoa(m, opcoes), 0.1);
    sombra(x, z, 1.4, 1.2, 0.07, 0.32);
    if (!screenLabels) {
      grupo.add(b);
      pedidos[i].userData.fila = true;
      grupo.add(pedidos[i]);
    }

    if (!item.fora) imprimirPassos(m.p, marcar(item.sala, x, z), C.luz, ESTADO.precisaDeVoce);
  });
  // Fila mais comprida que as figuras: o resto vira um número no fim dela (a lista traz todos).
  if (resto) grupo.add(resto);

  // Sala dos servidores: um vão por provedor, um rack por modelo, a bateria da cota e o ar-condicionado.
  const [dx, dz] = P.DATA_CENTER.centro;
  const [dl, dp] = P.DATA_CENTER.tamanho;
  m.bloco({ l: dl, a: LAJE, p: dp + 0.6, c: 0.08, cor: C.laje, x: dx, z: dz });
  m.bloco({ l: dl - 0.2, a: 0.04, p: 0.02, c: 0, cor: C.energia, x: dx, y: 0.07, z: dz + (dp + 0.6) / 2 + 0.004 });
  m.bloco({ l: 0.02, a: 0.04, p: dp + 0.4, c: 0, cor: C.energia, x: dx + dl / 2 + 0.004, y: 0.07, z: dz });
  sombra(dx + 0.6, dz + 0.6, dl + 3, dp + 3, 0.012, 0.2);
  const placasDosProvedores = [];
  for (const [ip, provedor] of dados.provedores.entries()) {
    const { centro: [x, z], tamanho: [l, prof] } = P.VAGAS[ip];
    // Cota desconhecida (o T3 não informa): o vão fica ligado, sem medidor e sem porcentagem na placa.
    // Provedor desligado, deslogado ou ausente: o vão apaga (piso e racks escuros) e a placa leva o sinal
    // de forma; nenhuma das quatro cores de estado entra aqui.
    const semMedida = provedor.cota == null;
    const apagado = PROVEDOR_APAGADO.includes(provedor.estado);
    const disponivel = semMedida || provedor.cota > 0 || provedor.parcial === true;
    const ligado = !apagado && (disponivel || Boolean(provedor.emCurso?.length));
    // O piso do vão não é forma de cenário (o cabo corre sobre ele); a pegada dele vai à parte, para a
    // prova conferir que o vão de cada provedor está desenhado.
    const iPiso = m.p.marca();
    m.bloco({ l: l - 0.2, a: 0.05, p: prof - 0.2, c: 0.02, cor: ligado ? C.conves : C.grafite, x, y: LAJE, z });
    if (ctx.medir) ctx.vaosDoAndar.push({ provedor: provedor.id, ligado, piso: pegada(m.p.partes(iPiso), LAJE + 0.02) });
    // Piso elevado: frisos de placa em grade.
    for (let k = 1; k < 5; k++) m.bloco({ l: 0.03, a: 0.012, p: prof - 0.3, c: 0, cor: ligado ? C.parede : C.laje, x: x - l / 2 + 0.1 + (k * (l - 0.2)) / 5, y: PISO, z });
    for (let k = 1; k < 4; k++) m.bloco({ l: l - 0.3, a: 0.012, p: 0.03, c: 0, cor: ligado ? C.parede : C.laje, x, y: PISO, z: z - prof / 2 + 0.1 + (k * (prof - 0.2)) / 4 });
    peca(`parede do vão ${provedor.id}`, "parede", () => {
      m.bloco({ l: l - 0.1, a: 1.15, p: 0.18, c: 0.05, cor: C.parede, x, y: LAJE, z: z - prof / 2 + 0.09 });
      m.bloco({ l, a: 0.06, p: 0.24, c: 0.02, cor: ligado ? C.energia : C.grafite, x, y: LAJE + 1.15, z: z - prof / 2 + 0.09 });
    }, LAJE + 0.02);
    // Um rack por modelo, na ordem dos ids (a do uso muda; o rack de cada modelo, não), cada um uma forma
    // (a conferência dos cabos acha o rack de cada modelo por ela).
    const racks = racksDoProvedor(provedor);
    const design = providerDesign(provedor);
    racks.forEach((modelo, i) => {
      const ativo = provedor.emCurso?.includes(modelo.id);
      peca(`rack ${provedor.id} ${modelo.id}`, "movel", () => Pc.rack(m, {
        x: x + FV.rack.x0 + i * FV.rack.passo, y: PISO, z: z - prof / 2 + 0.6,
        ligado: ligado && (disponivel || ativo), ativo, design,
      }), PISO + 0.02, { provedor: provedor.id, modelo: modelo.id, rack: true });
    });
    if (racks.length) peca(`calha ${provedor.id}`, "movel", () => {
      // Calha de cabos sobre os racks.
      const nr = racks.length;
      m.bloco({ l: nr * FV.rack.passo, a: 0.06, p: 0.16, c: 0, cor: C.laje, x: x + FV.rack.x0 + ((nr - 1) * FV.rack.passo) / 2, y: PISO + 1.75, z: z - prof / 2 + 0.6 });
      // O marcador assenta na calha, acima do modelo escolhido no catálogo.
      const alvo = racks.findIndex((r) => r.id === provedor.selecionado);
      if (alvo >= 0) {
        const centro = { x: x + FV.rack.x0 + alvo * FV.rack.passo, z: z - prof / 2 + 0.6 };
        m.bloco({ ...centro, l: 0.65, p: 0.26, a: 0.11, c: 0.025, y: PISO + 1.81, cor: C.grafite });
        m.bloco({ ...centro, l: 0.53, p: 0.2, a: 0.06, c: 0.015, y: PISO + 1.92, cor: C.luz });
      }
    }, PISO + 0.02);
    // Instância desligada conserva a altura medida da bateria sem acender a iluminação do vão.
    if (!semMedida) peca(`bateria ${provedor.id}`, "bateria", () => Pc.medidor(m, { x: x + FV.bateria.x, y: PISO, z: z + FV.bateria.z, cota: provedor.cota, saldos: provedor.saldos, apagado }), PISO + 0.02, { provedor: provedor.id, gomos: provedor.saldos?.length > 1 ? null : { ...Pc.GOMOS_DA_BATERIA, aceso: C.energia } });
    // Créditos de reset: um galão de reserva no canto do fundo, à direita da bateria (nenhuma placa o cobre
    // e ele não esconde gomo nenhum), com o número na plaqueta quando passa de 1.
    if (Number.isInteger(provedor.creditos) && provedor.creditos > 0) {
      peca(`galão ${provedor.id}`, "galao", () => Pc.galao(m, { x: x + FV.galao.x, y: PISO, z: z + FV.galao.z, creditos: provedor.creditos }), PISO + 0.02, { provedor: provedor.id, creditos: provedor.creditos });
    }
    // Sem sombra fantasma no meio de uma vaga de um único modelo.
    if (racks.length) {
      const meio = FV.rack.x0 + (racks.length - 1) * FV.rack.passo / 2;
      sombra(x + meio + .08, z - prof / 2 + .713, .8 * racks.length + .87, 1.39, PISO + .024, .47);
    }
    if (!semMedida) sombra(x + FV.bateria.x + .06, z + FV.bateria.z + .056, 1.19, 1.13, PISO + .022, .38);
    // O conector conserva sua identidade mesmo vazio ou hospedando outro fabricante.
    const marca = { marcas, fabricante: marcaDoProvedor(provedor), reserva: provedor.nome };
    // A placa fica de pé na frente do vão, sobre dois postes, de frente para a câmera, como a das salas.
    // A borda de baixo (y0) é a medida que o vão da frente não cobre: na tela, uma peça Δz à frente da placa
    // cobre dela só o que fica abaixo da sua altura menos Δz, e o mais alto é o rack do vão da frente
    // (1,91 a 0,84 dela) e o da coluna ao lado.
    const { x0: qx0, x1: qx1, y0: qy0, y1: qy1, z: qz } = PLACA_DO_PROVEDOR;
    const larguraDaPlaca = qx1 - qx0;
    const alturaDaPlaca = qy1 - qy0;
    const ficha = placaDePeProvedor(kit, { saldos: provedor.saldos, parcial: provedor.parcial, aguardando: provedor.aguardando, nome: provedor.nome, cota: provedor.cota, reset: provedor.reset, janela: provedor.janela ?? null, creditos: provedor.creditos ?? null, estado: provedor.estado ?? null, marca, largura: larguraDaPlaca, altura: alturaDaPlaca });
    const centroDaFicha = [x + (qx0 + qx1) / 2, qy0 + alturaDaPlaca / 2, z + qz + 0.045];
    ficha.position.set(...centroDaFicha);
    ficha.userData.placaDoProvedor = provedor.id;
    ficha.geometry.computeBoundingBox();
    alvosDosProvedores.push({ provedor: provedor.id, tipo: "placa", caixa: ficha.geometry.boundingBox.clone().translate(ficha.position) });
    const apoios = [];
    peca(`placa ${provedor.id}`, "placa", () => {
      // Fundo e postes retos (sem chanfro): a placa nova não pode pesar mais que a de parede que saiu.
      m.bloco({ l: larguraDaPlaca + 0.06, a: alturaDaPlaca + 0.06, p: 0.05, c: 0, cor: C.metal, x: centroDaFicha[0], y: qy0 - 0.03, z: z + qz });
      for (const px of [qx0 + 0.12, qx1 - 0.12]) {
        m.bloco({ l: 0.1, a: qy1 - LAJE + 0.02, p: 0.08, c: 0, cor: C.grafite, x: x + px, y: LAJE, z: z + qz - 0.06 });
        apoios.push({ x: x + px, z: z + qz - 0.06, y0: LAJE, y1: qy1 + 0.02 });
      }
    }, LAJE + 0.02, { provedor: provedor.id });
    ficha.userData.apoios = apoios;
    grupo.add(ficha);
    const { linhas, largura: lpx, altura: apx } = ficha.userData.linhas;
    const noMundo = ([u, v]) => [centroDaFicha[0] + (u / lpx - 0.5) * larguraDaPlaca, centroDaFicha[1] + (0.5 - v / apx) * alturaDaPlaca, centroDaFicha[2]];
    placasDosProvedores.push({ id: provedor.id, selo: ficha.userData.selo, selecionado: racks.find((r) => r.id === provedor.selecionado)?.id, racks: racks.length, rotulo: ficha.userData.rotulo, linhas: linhas.map((ln) => ({ ...ln, cantos: [[ln.caixa[0], ln.caixa[3]], [ln.caixa[2], ln.caixa[3]], [ln.caixa[2], ln.caixa[1]], [ln.caixa[0], ln.caixa[1]]].map(noMundo) })) });
  }
  // O ar-condicionado fica na quina da frente, rente à borda direita: mais para dentro, na tela, ele cobria a
  // ponta da placa do provedor da frente. Com uma segunda coluna de vãos ele vai para a quina do fundo:
  // pela faixa da direita sobe o cano do provedor do fundo dessa coluna (cabos.js).
  const arNoFundo = P.VAGAS.length > 3;
  peca("climatizador", "movel", () => Pc.climatizador(m, { x: dx + dl / 2 - 0.45, z: arNoFundo ? dz - dp / 2 + 0.35 : dz + dp / 2 - 0.35, y: LAJE }), LAJE + 0.02);
  grupo.add(m.p.malha());
  return { placasDosProvedores, alvosDosProvedores, filaNaTela };
}

export const estilo = {
  nome: "Orbital",
  tema: "An orbital station with open modules, illuminated bridges and a view of the stars.",
  fundo: C.espaco,
  paleta: { cenario: [...BASE, ...ORBITA], camadas: CAMADAS, estado: ESTADO, placa: Object.values(TINTA) },
  luz: {
    // Sol alto e puxado para +z: o topo, a face +z e a face +x saem em três tons bem distintos.
    // Luz fria de holofote, alta e puxada para +z, como no primeiro pacote: o topo, a face +z e a face +x
    // saem em três tons bem distintos. A noite está no fundo e no cenário escuro, não numa luz fraca: as
    // quatro cores de estado precisam sair na cor delas.
    direcional: { cor: "#eef3ff", intensidade: 2.4, posicao: [3.5, 10, 7] },
    ambiente: { cor: "#dfe6ff", intensidade: 0.95 },
  },
  BAIAS,
  LAYOUT,
  PLACA_DO_PROVEDOR,
  preparar,
  montarAndar,
  montarSala,
  montarObra,
  OBRA,
  /** A altura do topo da laje e a do carpete das salas (para as provas que sondam o chão). */
  ALTURAS: { laje: LAJE, piso: PISO },
  montarCabos,
  // O sensor de atividade (marco 3): os três distritos, a ferramenta na mesa e o que se move.
  montarDistritos: Distritos.montarDistritos,
  montarFerramentas: Distritos.montarFerramentas,
  lugarDosDistritos: Distritos.lugarDosDistritos,
  lugarDoVisitante: Distritos.lugarDoVisitante,
  centroDaEngrenagem: Distritos.centroDaEngrenagem,
  engrenagem: Distritos.engrenagem,
  caminhao: Distritos.caminhao,
  montarMoveis: Distritos.montarMoveis,
  placaDoVisitante: Distritos.placaDoVisitante,
  poseDoCaminhao: Distritos.poseDoCaminhao,
  visitante: Distritos.visitante,
  textoDaCena: Distritos.textoDaCena,
  nomeDoTipo: Distritos.nomeDoTipo,
  VAGAS_DOS_DISTRITOS: Distritos.VAGAS,
  /** Quanto dura (s) a saída do contêiner no caminhão e a chegada (ou a saída) do visitante; e quantos tiques por segundo a engrenagem dá (meio dente cada). */
  SENSOR: { caminhao: 3.2, visitante: 2.4, tiques: 2 },
  /** As quatro cores de estado (para as provas que contam a cor no quadro). */
  ESTADO,
  desenharAtor,
  malhaDoAtor,
  formaDoAtor,
  tituloDoAndar,
  /** O selo sobre a cabeça de quem entra ("entrou") ou sai ("saiu"). */
  selo: (kit, tipo) => seloDePassagem(kit, tipo),
  poseParada: Gente.poseParada,
  poseDeQuemAnda: Gente.poseDeQuemAnda,
  destaqueDaSala,
  FESTA_S: Gente.FESTA_S,

  /**
   * Um quadro parado do andar inteiro, com cada pessoa na pose do instante `t` (sem animar: a pose de
   * descanso de cada estado). `trocaSeparada`: nas salas com troca de modelo em curso, o letreiro não
   * entra na cena; volta em `letreiros[idDaSala](fase)`.
   */
  montar({ cena, dados, planta, kit, marcas, modelos, vista, cores, fase = 1, trocaSeparada = false, t = 0 }) {
    // Mede as peças: a regra da placa do palco confere o que cobre o quê com as pegadas.
    const ctx = preparar({ dados, planta, kit, marcas, modelos, cores, vista, medir: true });
    montarAndar(ctx, cena);
    const letreiros = {};
    const gente = modelador(kit.pincel());
    const formas = [...ctx.formasDoAndar];
    for (const sala of dados.salas) {
      const feito = montarSala(ctx, sala, cena, { fase, trocaSeparada });
      if (feito.letreiro) letreiros[sala.id] = feito.letreiro;
      formas.push(...feito.formas);
      for (const ator of feito.atores) {
        const i0 = gente.p.marca();
        desenharAtor(gente, ator, Gente.poseParada(ator, t, false).opcoes);
        formas.push({ nome: ator.chave, tipo: "gente", sala: sala.id, ...pegada(gente.p.partes(i0), PISO + 0.02) });
      }
      for (const ator of feito.atores) {
        const s = kit.sombra(1.1, 1.1, { opacidade: 0.3, y: PISO + 0.04 });
        s.position.x = ator.x;
        s.position.z = ator.z;
        cena.add(s);
      }
    }
    cena.add(gente.p.malha());
    // O caminho de quem entra e sai pela porta (de dentro da sala até o vão): nenhum cabo passa nele.
    for (const sala of dados.salas) {
      const [[x0, z0], [x1, z1]] = [LAYOUT.porta.dentro, LAYOUT.porta.fora].map((q) => naSala(planta, sala.id, q));
      formas.push({ nome: `porta de ${sala.id}`, tipo: "caminho", sala: sala.id, poli: [[x0, z0 - 0.3], [x1, z1 - 0.3], [x1, z1 + 0.3], [x0, z0 + 0.3]], y0: PISO, y1: PISO + 1.6 });
    }
    const cabos = montarCabos(ctx);
    if (cabos.malha) {
      cabos.malha.userData.cabos = cabos;
      cena.add(cabos.malha);
    }
    formas.push(...cabos.formas);
    cena.userData.cabos = cabos;
    // Os distritos do sensor e a ferramenta de cada sala, quando os dados os trazem.
    if (dados.laboratorio || dados.doca || dados.maquinas) {
      const feito = Distritos.montarDistritos(ctx, cena);
      formas.push(...feito.formas);
      cena.userData.distritos = feito;
    }
    const ferramentas = Distritos.montarFerramentas(ctx);
    if (ferramentas.malha) cena.add(ferramentas.malha);
    if (dados.voce?.visitantes > 0) {
      const mv = modelador(kit.pincel());
      Distritos.visitante(mv, planta, 1);
      cena.add(mv.p.malha());
    }
    cena.userData.formas = formas;
    cena.userData.vaos = ctx.vaosDoAndar;
    return { letreiros };
  },
};
