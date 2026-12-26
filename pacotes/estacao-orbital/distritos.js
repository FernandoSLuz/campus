// Os três distritos do sensor de atividade (marco 3): o laboratório (uma bancada por tipo de ferramenta
// em uso no andar), a doca de PRs (um contêiner por PR) e a sala de máquinas (um relógio de ponto por
// tarefa agendada). Mais o que vai na mesa de cada sala (a ferramenta em uso) e o que se move: as
// engrenagens dos relógios que rodam, o caminhão que leva o contêiner mesclado e o visitante da praça.
//
// Ficam numa faixa fixa atrás da fileira do fundo, ancorada na borda esquerda da laje (`lugarDosDistritos`).
// Medido com a conta do enquadre (relatório do marco 3): de 3 a 12 colunas de salas, 1 a 6 provedores e
// fila de 0 a 10, a caixa do "ver tudo" não muda com ela, e a parede do fundo (1,9 em z = −8) não a tapa.
//
// Cor nunca é o único sinal: cada tipo de ferramenta tem forma própria; a bancada acesa ergue a luminária
// (apagada, o braço desce); cada estado de PR tem um feitio de contêiner; o semáforo diz o check pela
// posição da luz (e "não informado" é a caixa apagada com o losango); a tarefa desligada abaixa a alavanca
// e a que falhou pendura a placa octogonal de pare.

import { modelador, pegada } from "./formas.js";
import * as Pc from "./pecas.js";
import { C, ESTADO, PISO } from "./pecas.js";
import { placa } from "./placas.js";
import { T } from "../base/textos.js";

const LAJE = 0.2;
const DIAG = Math.PI / 4;

/** A faixa dos distritos, em módulos a partir da borda esquerda da laje (x) e no z do mundo. */
export const FAIXA = { x0: 3, x1: 21, z0: -14.5, z1: -10.5, altura: 2.8 };
/** Até onde vai cada distrito, em x a partir da borda esquerda da laje. */
const CORTES = { laboratorio: [3, 9], doca: [9, 16.4], maquinas: [16.4, 21] };

/** As placas dos distritos (conferência do marco 3): a da bancada com a maiúscula de 13 px ou mais de perto
 * (verDistritos, zoom 4,2, a 1680 × 900), o título de longe com 11 px ou mais no andar inteiro. */
const ALTURA_DA_PLACA_DA_BANCADA = 0.46;
const ALTURA_DO_TITULO_DE_LONGE = 1.4;
const LETRAS_DA_BANCADA = 16;
const cortar = (texto, n) => {
  const letras = typeof Intl !== "undefined" && Intl.Segmenter ? Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(texto), (g) => g.segment) : Array.from(texto);
  return letras.length > n ? `${letras.slice(0, n - 1).join("")}…` : texto;
};

/** Quantas vagas de bancada (a última é a genérica), de contêiner e de relógio. */
export const VAGAS = { bancadas: 7, conteineres: 12, relogios: 8 };

/** Onde fica cada coisa dos distritos no mundo, para a planta `P` (só a borda esquerda da laje conta). */
export function lugarDosDistritos(P) {
  const esquerda = P.ANDAR.centro[0] - P.ANDAR.tamanho[0] / 2;
  const X = (x) => esquerda + x;
  const area = ([a, b]) => ({ x0: X(a), x1: X(b), z0: FAIXA.z0, z1: FAIXA.z1 });
  // Bancadas: quatro no fundo e três na frente; a genérica é a última da frente.
  const bancadas = [
    ...[3.95, 5.4, 6.85, 8.3].map((x) => [X(x), -13.75]),
    ...[4.65, 6.1, 7.55].map((x) => [X(x), -11.45]),
  ];
  // Contêineres: duas fileiras de seis; na frente delas, a pista do caminhão.
  const conteineres = [-13.75, -12.65].flatMap((z) => Array.from({ length: 6 }, (_, i) => [X(9.75 + i * 1.17), z]));
  const relogios = [-13.4, -11.85].flatMap((z) => [17.05, 18.1, 19.15, 20.2].map((x) => [X(x), z]));
  return {
    esquerda,
    retangulo: { centro: [X((FAIXA.x0 + FAIXA.x1) / 2), (FAIXA.z0 + FAIXA.z1) / 2], tamanho: [FAIXA.x1 - FAIXA.x0, FAIXA.z1 - FAIXA.z0], altura: FAIXA.altura },
    laboratorio: area(CORTES.laboratorio),
    doca: area(CORTES.doca),
    maquinas: area(CORTES.maquinas),
    bancadas,
    conteineres,
    relogios,
    pista: { z: -11.35, x0: X(CORTES.doca[0] + 0.2), x1: X(CORTES.doca[1] - 0.15) },
  };
}

// --- Textos (os nomes dos tipos e dos estados vêm da tabela do sensor; as placas, da cena) -----------
/** O nome de um tipo de ferramenta, o mesmo da lista (`T.sensor.ferramenta`); tipo sem nome é a ferramenta genérica. */
export const nomeDoTipo = (tipo) => T.sensor.ferramenta[tipo] ?? T.sensor.ferramenta.generico;
/** Os títulos das placas dos distritos: as palavras da lista (`T.sensor`, `T.emObras`) e as da cena (`T.cenaDoSensor`). */
const TEXTOS = { laboratorio: () => T.cenaDoSensor.laboratorio, doca: () => T.sensor.prs, maquinas: () => T.sensor.agenda, emObras: () => T.emObras, visitante: () => T.sensor.visitante };
export const textoDaCena = (chave) => TEXTOS[chave]();

// --- As formas de cada tipo de ferramenta --------------------------------------------------------------

/**
 * A ferramenta de um tipo, de pé em (x, y, z), na escala s (cerca de 0,5 de altura em s = 1), virada
 * para a câmera. `aceso` falso pinta tudo na tinta apagada. Cada tipo tem forma própria.
 */
export function objetoDeFerramenta(m, tipo, { x, y, z, s = 1, aceso = true, simples = false }) {
  const corpo = aceso ? C.luz : C.laje;
  const tinta = aceso ? C.grafite : C.grafite;
  const destaque = aceso ? C.projeto : C.grafite;
  const P = Pc.local(x, z, y, DIAG, s);
  const b = (l, a, p, cor, lx, ly, lz, extra = {}) => m.bloco({ l: l * s, a: a * s, p: p * s, c: Math.min(l, a, p) * s * 0.15, cor, ...P(lx, ly, lz), rotY: DIAG + (extra.rotY ?? 0), rotX: extra.rotX ?? 0, rotZ: extra.rotZ ?? 0 });
  if (simples) return b(0.4, 0.4, 0.3, corpo, 0, 0, 0);
  switch (tipo) {
    case "codigo": {
      // Code runner with a raised </> on the display.
      b(0.5, 0.34, 0.12, tinta, 0, 0.03, 0);
      b(0.4, 0.04, 0.24, destaque, 0, 0, 0);
      const glyph = aceso ? C.branco : C.laje;
      for (const side of [-1,1]) for (const part of [-1,1]) {
        b(0.11, 0.031, 0.02, glyph, side*0.143, 0.184+part*0.038, 0.065, { rotZ:-part*side*0.78 });
      }
      b(0.03, 0.206, 0.02, aceso ? C.projeto : C.laje, 0, 0.19, 0.065, { rotZ:-0.28 });
      break;
    }
    case "terminal":
      // Console: caixa escura com o prompt ">_" na frente.
      b(0.5, 0.36, 0.3, tinta, 0, 0, 0);
      b(0.1, 0.03, 0.02, destaque === C.grafite ? C.laje : C.luz, -0.13, 0.22, 0.155, { rotZ: -0.6 });
      b(0.1, 0.03, 0.02, destaque === C.grafite ? C.laje : C.luz, -0.13, 0.16, 0.155, { rotZ: 0.6 });
      b(0.14, 0.03, 0.02, destaque === C.grafite ? C.laje : C.projeto, 0.04, 0.12, 0.155);
      break;
    case "edicao":
      // Folha com um lápis deitado na diagonal.
      b(0.42, 0.02, 0.5, corpo, 0, 0, 0, { rotY: 0.15 });
      m.prisma({ r: 0.045 * s, a: 0.5 * s, lados: 6, cor: aceso ? C.cobre : C.grafite, ...P(-0.12, 0.08, -0.1), rotY: DIAG, rotZ: Math.PI / 2 - 0.5 });
      m.prisma({ r: 0.045 * s, rt: 0.001, a: 0.12 * s, lados: 6, cor: tinta, ...P(0.1, 0.28, -0.1), rotY: DIAG, rotZ: -(Math.PI / 2 + 0.5) });
      break;
    case "leitura":
      // Livro aberto: duas páginas em V sobre a lombada.
      b(0.24, 0.03, 0.34, corpo, -0.12, 0.06, 0, { rotZ: 0.28 });
      b(0.24, 0.03, 0.34, corpo, 0.12, 0.06, 0, { rotZ: -0.28 });
      b(0.52, 0.05, 0.36, destaque, 0, 0, 0);
      break;
    case "busca":
      // Lupa de pé: aro octogonal e cabo.
      for (let k = 0; k < 8; k++) {
        const t = (k * Math.PI) / 4;
        b(0.12, 0.05, 0.05, tinta, Math.cos(t) * 0.15, 0.3 + Math.sin(t) * 0.15, 0, { rotZ: t + Math.PI / 2 });
      }
      b(0.06, 0.22, 0.06, destaque, 0.13, 0.012, 0, { rotZ: 0.6 });
      break;
    case "navegador":
      // Janela de navegador: moldura com a barra de abas e o globo.
      b(0.5, 0.42, 0.05, corpo, 0, 0, 0);
      b(0.5, 0.08, 0.06, destaque, 0, 0.42, 0);
      m.gema({ r: 0.11 * s, det: 0, cor: tinta, ...P(0, 0.22, 0.05), rotY: DIAG });
      break;
    case "aparelho":
      // Celular em pé, com o botão.
      b(0.24, 0.46, 0.05, tinta, 0, 0, 0);
      b(0.18, 0.34, 0.01, destaque, 0, 0.08, 0.03);
      break;
    case "visual":
      // Cavalete com a tela pintada.
      b(0.04, 0.55, 0.04, C.cobre, -0.14, 0, -0.04, { rotZ: 0.15 });
      b(0.04, 0.55, 0.04, C.cobre, 0.14, 0, -0.04, { rotZ: -0.15 });
      b(0.4, 0.32, 0.03, corpo, 0, 0.18, 0.02, { rotX: -0.12 });
      b(0.18, 0.12, 0.02, destaque, -0.04, 0.26, 0.05, { rotX: -0.12 });
      break;
    case "pr":
      // Ramo de git: três nós ligados em Y.
      for (const [lx, ly] of [[0, 0.07], [-0.14, 0.4], [0.14, 0.4]]) m.gema({ r: 0.07 * s, det: 0, tipo: "octa", cor: destaque, ...P(lx, ly, 0), rotY: DIAG });
      b(0.04, 0.34, 0.04, tinta, 0, 0.06, 0);
      b(0.04, 0.24, 0.04, tinta, 0.07, 0.17, 0, { rotZ: -0.6 });
      break;
    case "agenda":
      // Calendário de mesa com as argolas e a grade.
      b(0.44, 0.38, 0.06, corpo, 0, 0, 0, { rotX: -0.18 });
      b(0.44, 0.08, 0.065, destaque, 0, 0.3, 0.01, { rotX: -0.18 });
      for (const lx of [-0.12, 0.12]) b(0.04, 0.1, 0.04, tinta, lx, 0.36, -0.02);
      for (let i = 0; i < 2; i++) b(0.32, 0.02, 0.02, tinta, 0, 0.1 + i * 0.09, 0.05, { rotX: -0.18 });
      break;
    case "delegacao":
      // Três peões: o do meio maior.
      for (const [lx, a] of [[-0.16, 0.24], [0, 0.34], [0.16, 0.24]]) {
        m.prisma({ r: 0.07 * s, rt: 0.04 * s, a: a * s, lados: 6, cor: lx === 0 ? destaque : corpo, ...P(lx, 0, 0), rotY: DIAG });
        m.gema({ r: 0.06 * s, det: 0, cor: lx === 0 ? destaque : corpo, ...P(lx, a + 0.05, 0), rotY: DIAG });
      }
      break;
    case "pergunta":
      // Balão de fala com o ponto de interrogação.
      b(0.46, 0.34, 0.1, corpo, 0, 0.12, 0);
      b(0.1, 0.12, 0.08, corpo, -0.14, 0.02, 0, { rotZ: 0.5 });
      b(0.12, 0.04, 0.02, tinta, 0, 0.36, 0.06);
      b(0.04, 0.08, 0.02, tinta, 0.05, 0.28, 0.06);
      b(0.04, 0.05, 0.02, tinta, 0, 0.22, 0.06);
      b(0.04, 0.04, 0.02, tinta, 0, 0.15, 0.06);
      break;
    case "mcp":
      // Plugue: bloco com dois pinos e o cabo.
      b(0.3, 0.26, 0.22, destaque, 0, 0.06, 0);
      for (const lx of [-0.07, 0.07]) b(0.04, 0.14, 0.04, tinta, lx, 0.32, 0);
      b(0.08, 0.08, 0.3, tinta, 0, 0, -0.18);
      break;
    default:
      // Genérico: a caixa com o mostrador redondo e a antena. Leva o rótulo da ferramenta na placa.
      b(0.46, 0.34, 0.3, corpo, 0, 0, 0);
      m.prisma({ r: 0.1 * s, a: 0.03 * s, lados: 8, cor: destaque, ...P(-0.08, 0.17, 0.15), rotY: DIAG, rotX: Math.PI / 2 });
      b(0.1, 0.04, 0.02, tinta, 0.13, 0.22, 0.15);
      b(0.1, 0.04, 0.02, tinta, 0.13, 0.12, 0.15);
      b(0.025, 0.22, 0.025, tinta, 0.14, 0.34, -0.05);
      m.gema({ r: 0.04 * s, det: 0, tipo: "octa", cor: destaque, ...P(0.14, 0.58, -0.05), rotY: DIAG });
  }
}

/** Canto livre do tampo entre o monitor direito e a borda, nas coordenadas da mesa. */
const { cadeira, escala } = Pc.MESA_PRINCIPAL;
const naMesa = Pc.local(...cadeira, PISO, DIAG, escala);
export const FERRAMENTA_NA_MESA = { ...naMesa(0.53, 0.68, 0.30 - Pc.RECUO), s: 0.41 };

/**
 * A ferramenta em uso de cada sala, sobre a mesa principal, numa malha só (fora da malha da sala: trocar a
 * ferramenta não remonta a sala). Devolve a malha (ou null) e, por sala, a caixa do objeto (para o recorte).
 */
export function montarFerramentas(ctx, { simples = false } = {}) {
  const { dados, P, kit } = ctx;
  const m = modelador(kit.pincel());
  const itens = [];
  for (const sala of dados.salas) {
    if (!sala.ferramenta || !P.SALAS[sala.id]) continue;
    const [cx, cz] = P.SALAS[sala.id].centro;
    const i0 = m.p.marca();
    const { x, y, z, s } = FERRAMENTA_NA_MESA;
    objetoDeFerramenta(m, sala.ferramenta.tipo, { x: cx + x, y, z: cz + z, s, simples });
    itens.push({ chave: `ferramenta:${sala.id}`, sala: sala.id, tipo: sala.ferramenta.tipo, caixa: caixaDasPartes(m.p.partes(i0)) });
  }
  return { malha: itens.length ? m.p.malha() : null, itens };
}

/** A caixa [x0, y0, z0, x1, y1, z1] dos pontos de algumas partes do pincel. */
function caixaDasPartes(partes) {
  const c = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const pontos of partes) for (const [x, y, z] of pontos) [c[0], c[1], c[2], c[3], c[4], c[5]] = [Math.min(c[0], x), Math.min(c[1], y), Math.min(c[2], z), Math.max(c[3], x), Math.max(c[4], y), Math.max(c[5], z)];
  return c;
}
const unirCaixas = (a, b) => (!a ? b : !b ? a : [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.min(a[2], b[2]), Math.max(a[3], b[3]), Math.max(a[4], b[4]), Math.max(a[5], b[5])]);
/** A caixa de um sprite (placa) no mundo: o centro com meia largura e meia altura em toda direção (a placa encara a câmera). */
const caixaDoSprite = (s) => {
  const r = Math.max(s.scale.x, s.scale.y) / 2 + 0.05;
  return [s.position.x - r, s.position.y - r, s.position.z - r, s.position.x + r, s.position.y + r, s.position.z + r];
};

// --- As peças dos distritos ---------------------------------------------------------------------------

/** Bancada: tampo de madeira sobre pés, a ferramenta em cima e a luminária (erguida acesa, baixada apagada). */
function bancada(m, { x, z, tipo, aceso, simples }) {
  if (simples) {
    m.bloco({ l: 1.1, a: 0.6, p: 0.62, c: 0.03, cor: aceso ? C.cobre : C.laje, x, y: LAJE, z });
    objetoDeFerramenta(m, tipo, { x, y: LAJE + 0.6, z, s: 1, aceso, simples });
    return;
  }
  const P = Pc.local(x, z, LAJE, 0, 1);
  m.bloco({ l: 1.12, a: 0.06, p: 0.64, c: 0.02, cor: aceso ? C.cobre : C.laje, ...P(0, 0.56, 0) });
  for (const [lx, lz] of [[-0.5, -0.26], [0.5, -0.26], [-0.5, 0.26], [0.5, 0.26]]) m.bloco({ l: 0.06, a: 0.56, p: 0.06, c: 0, cor: C.grafite, ...P(lx, 0, lz) });
  m.bloco({ l: 1.0, a: 0.04, p: 0.5, c: 0, cor: aceso ? C.parede : C.grafite, ...P(0, 0.18, 0) });
  objetoDeFerramenta(m, tipo, { x: x - 0.08, y: LAJE + 0.62, z: z + 0.02, s: 1.0, aceso });
  // Luminária no canto do fundo à direita: braço erguido e cúpula clara (acesa) ou dobrada sobre a base (apagada).
  const [bx, bz] = [x + 0.42, z - 0.2];
  m.prisma({ r: 0.07, a: 0.03, lados: 6, cor: C.grafite, x: bx, y: LAJE + 0.62, z: bz });
  if (aceso) {
    m.haste([bx, LAJE + 0.65, bz], [bx - 0.05, LAJE + 1.08, bz - 0.04], 0.018, C.grafite, { lados: 4 });
    m.haste([bx - 0.05, LAJE + 1.08, bz - 0.04], [bx - 0.2, LAJE + 1.02, bz + 0.02], 0.018, C.grafite, { lados: 4 });
    m.prisma({ r: 0.11, rt: 0.04, a: 0.1, lados: 6, cor: C.projetoClaro, x: bx - 0.22, y: LAJE + 0.9, z: bz + 0.03 });
  } else {
    m.haste([bx, LAJE + 0.65, bz], [bx - 0.28, LAJE + 0.7, bz + 0.02], 0.018, C.grafite, { lados: 4 });
    m.prisma({ r: 0.09, rt: 0.04, a: 0.08, lados: 6, cor: C.grafite, x: bx - 0.32, y: LAJE + 0.63, z: bz + 0.02 });
  }
}

/** Contêiner de PR. Aberto: caixa com nervuras; rascunho: só a armação; mesclado: caixa com a faixa do lacre; fechado: achatado com o X. */
export function conteiner(m, { x, z, y = LAJE, estado, simples = false, escala = 1 }) {
  // `escala` encolhe o contêiner em torno do pé dele (o do caminhão some junto com o caminhão).
  const k = escala;
  const B = (o) => m.bloco({ ...o, l: o.l * k, a: o.a * k, p: o.p * k, c: o.c * k, x: x + (o.x - x) * k, y: y + (o.y - y) * k, z: z + (o.z - z) * k });
  const [l, a, p] = [0.98, 0.56, 0.6];
  if (simples) return B({ l, a, p, c: 0.02, cor: estado === "fechado" ? C.laje : C.projeto, x, y, z });
  if (estado === "rascunho") {
    // Armação: as doze arestas e o piso.
    B({ l, a: 0.04, p, c: 0, cor: C.parede, x, y, z });
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B({ l: 0.05, a, p: 0.05, c: 0, cor: C.luz, x: x + (sx * (l - 0.05)) / 2, y, z: z + (sz * (p - 0.05)) / 2 });
    for (const sz of [-1, 1]) B({ l, a: 0.05, p: 0.05, c: 0, cor: C.luz, x, y: y + a - 0.05, z: z + (sz * (p - 0.05)) / 2 });
    for (const sx of [-1, 1]) B({ l: 0.05, a: 0.05, p, c: 0, cor: C.luz, x: x + (sx * (l - 0.05)) / 2, y: y + a - 0.05, z });
    return;
  }
  if (estado === "fechado") {
    B({ l, a: 0.26, p, c: 0.02, cor: C.laje, x, y, z });
    B({ l: 0.9, a: 0.03, p: 0.07, c: 0, cor: C.grafite, x, y: y + 0.26, z, rotY: 0.55 });
    B({ l: 0.9, a: 0.03, p: 0.07, c: 0, cor: C.grafite, x, y: y + 0.26, z, rotY: -0.55 });
    return;
  }
  const cor = estado === "mesclado" ? C.cobre : C.projeto;
  B({ l, a, p, c: 0.03, cor, x, y, z });
  // Nervuras na face da frente (+z) e na do lado (+x), as que a câmera vê.
  for (let k = -2; k <= 2; k++) B({ l: 0.04, a: a - 0.1, p: 0.02, c: 0, cor: C.projetoClaro, x: x + k * 0.18, y: y + 0.05, z: z + p / 2 + 0.005 });
  B({ l: 0.02, a: a - 0.1, p: 0.4, c: 0, cor: C.projetoClaro, x: x + l / 2 + 0.005, y: y + 0.05, z });
  if (estado === "mesclado") B({ l: 0.16, a: a + 0.02, p: p + 0.02, c: 0, cor: C.grafite, x, y: y - 0.01, z });
}

/** O semáforo do check, num poste na quina da frente do contêiner. Luz de cima: falhou; do meio: rodando; de baixo: passou. Sem check: caixa apagada com o losango em cima. */
function semaforo(m, { x, z, checks, simples }) {
  if (simples) return m.bloco({ l: 0.14, a: 0.9, p: 0.14, c: 0, cor: C.grafite, x, y: LAJE, z });
  m.bloco({ l: 0.05, a: 0.62, p: 0.05, c: 0, cor: C.grafite, x, y: LAJE, z });
  m.bloco({ l: 0.16, a: 0.4, p: 0.12, c: 0.02, cor: C.grafite, x, y: LAJE + 0.58, z });
  const luzes = [["falhou", ESTADO.erro, 0.89], ["rodando", ESTADO.trabalhando, 0.77], ["passou", ESTADO.concluido, 0.65]];
  for (const [qual, cor, h] of luzes) {
    const acesa = checks === qual;
    m.bloco({ l: acesa ? 0.12 : 0.08, a: acesa ? 0.1 : 0.06, p: 0.03, c: 0, cor: acesa ? cor : C.laje, x, y: LAJE + h - (acesa ? 0.05 : 0.03), z: z + 0.07 });
  }
  if (!checks) m.gema({ r: 0.07, det: 0, tipo: "octa", cor: C.luz, x, y: LAJE + 1.06, z, escala: [1, 1.3, 1] });
}

/** Sentinela de vigia: um vigia pequeno de pé ao lado do contêiner, com a lanterna. */
function sentinela(m, { x, z, simples }) {
  if (simples) return m.bloco({ l: 0.16, a: 0.5, p: 0.16, c: 0, cor: C.grafite, x, y: LAJE, z });
  m.prisma({ r: 0.1, rt: 0.06, a: 0.32, lados: 6, cor: C.grafite, x, y: LAJE, z });
  m.gema({ r: 0.085, det: 0, cor: C.polido, x, y: LAJE + 0.42, z });
  m.prisma({ r: 0.1, rt: 0.07, a: 0.05, lados: 6, cor: C.grafite, x, y: LAJE + 0.48, z });
  m.prisma({ r: 0.035, a: 0.08, lados: 6, cor: C.projetoClaro, x: x + 0.1, y: LAJE + 0.22, z: z + 0.04 });
}

/** O centro da engrenagem de um relógio (o ponto em volta do qual ela gira) e o raio. */
const ENGRENAGEM = { dx: 0.18, dy: 1.02, dz: 0.2, r: 0.13 };
export const centroDaEngrenagem = ([x, z]) => [x + ENGRENAGEM.dx, LAJE + ENGRENAGEM.dy, z + ENGRENAGEM.dz];

/** A engrenagem de um relógio no ângulo `angulo`: aro de oito dentes, de frente para a câmera (+z). */
export function engrenagem(m, { onde, angulo = 0, simples = false, cor = C.grafite }) {
  const [x, y, z] = centroDaEngrenagem(onde);
  if (simples) return m.bloco({ l: 0.26, a: 0.26, p: 0.04, c: 0, cor, x, y: y - 0.13, z, rotZ: angulo });
  m.prisma({ r: ENGRENAGEM.r * 0.72, a: 0.05, lados: 8, cor, x, y, z: z - 0.025, rotX: Math.PI / 2, rotZ: angulo });
  for (let k = 0; k < 8; k++) {
    const t = angulo + (k * Math.PI) / 4;
    m.bloco({ l: 0.06, a: 0.06, p: 0.05, c: 0, cor, x: x + Math.cos(t) * ENGRENAGEM.r - 0.03 * Math.cos(t), y: y + Math.sin(t) * ENGRENAGEM.r - 0.03, z: z - 0.025, rotZ: t });
  }
}

/** Relógio de ponto: pedestal com o mostrador na frente, a alavanca do liga e desliga e, se falhou, a placa de pare. */
function relogio(m, { onde: [x, z], tarefa, simples, comEngrenagem }) {
  const { ligada, ultimo, rodando } = tarefa;
  if (simples) {
    m.bloco({ l: 0.5, a: 0.9, p: 0.36, c: 0.03, cor: ligada ? C.parede : C.laje, x, y: LAJE, z });
    if (comEngrenagem) engrenagem(m, { onde: [x, z], simples });
    return;
  }
  m.bloco({ l: 0.52, a: 0.84, p: 0.36, c: 0.04, cor: ligada ? C.parede : C.laje, x, y: LAJE, z });
  m.bloco({ l: 0.56, a: 0.06, p: 0.4, c: 0.02, cor: C.cobre, x, y: LAJE + 0.84, z });
  // Mostrador redondo com os ponteiros; desligada, ele apaga e leva o risco.
  m.prisma({ r: 0.17, a: 0.03, lados: 10, cor: ligada ? C.luz : C.grafite, x: x - 0.04, y: LAJE + 0.56, z: z + 0.18, rotX: Math.PI / 2 });
  if (ligada) {
    m.bloco({ l: 0.025, a: 0.12, p: 0.02, c: 0, cor: C.grafite, x: x - 0.04, y: LAJE + 0.56, z: z + 0.215 });
    m.bloco({ l: 0.09, a: 0.025, p: 0.02, c: 0, cor: C.grafite, x: x, y: LAJE + 0.555, z: z + 0.215 });
  } else m.bloco({ l: 0.34, a: 0.03, p: 0.02, c: 0, cor: C.laje, x: x - 0.04, y: LAJE + 0.555, z: z + 0.215, rotZ: 0.7 });
  // Fenda do cartão de ponto.
  m.bloco({ l: 0.22, a: 0.03, p: 0.02, c: 0, cor: C.grafite, x: x - 0.04, y: LAJE + 0.28, z: z + 0.185 });
  // Alavanca do lado (+x): erguida ligada, baixada desligada.
  m.bloco({ l: 0.03, a: 0.3, p: 0.04, c: 0, cor: C.grafite, x: x + 0.28, y: LAJE + (ligada ? 0.42 : 0.12), z: z + 0.05, rotZ: ligada ? -0.25 : 0.25 });
  m.gema({ r: 0.05, det: 0, tipo: "octa", cor: ligada ? C.projeto : C.grafite, x: x + (ligada ? 0.32 : 0.24), y: LAJE + (ligada ? 0.74 : 0.42), z: z + 0.05 });
  // Rodando: a luz de trabalho acesa no topo (o sinal que não depende do movimento).
  if (rodando) m.prisma({ r: 0.06, rt: 0.04, a: 0.08, lados: 6, cor: ESTADO.trabalhando, x: x - 0.15, y: LAJE + 0.9, z: z + 0.05 });
  // Última execução falhou: placa octogonal de pare, com o X, pendurada na frente.
  if (ultimo === "falhou") {
    m.prisma({ r: 0.1, a: 0.025, lados: 8, cor: ESTADO.erro, x: x + 0.16, y: LAJE + 0.3, z: z + 0.2, rotX: Math.PI / 2, rotY: Math.PI / 8 });
    m.bloco({ l: 0.12, a: 0.025, p: 0.015, c: 0, cor: C.luz, x: x + 0.16, y: LAJE + 0.29, z: z + 0.215, rotZ: 0.78 });
    m.bloco({ l: 0.12, a: 0.025, p: 0.015, c: 0, cor: C.luz, x: x + 0.16, y: LAJE + 0.29, z: z + 0.215, rotZ: -0.78 });
  }
  if (comEngrenagem) engrenagem(m, { onde: [x, z] });
}

/** Cones e a barreira listrada do distrito em obras. */
function emObras(m, area) {
  const xm = (area.x0 + area.x1) / 2;
  const zm = (area.z0 + area.z1) / 2;
  for (const dx of [-1.4, 1.4]) Pc.cone(m, { x: xm + dx, z: zm + 0.9, y: LAJE, s: 1.1 });
  for (const dx of [-0.8, 0.8]) m.bloco({ l: 0.08, a: 0.7, p: 0.08, c: 0, cor: C.grafite, x: xm + dx, y: LAJE, z: zm + 0.4 });
  for (let k = 0; k < 4; k++) m.bloco({ l: 0.4, a: 0.16, p: 0.05, c: 0, cor: k % 2 ? C.luz : C.grafite, x: xm - 0.6 + k * 0.4, y: LAJE + 0.48, z: zm + 0.4 });
}

/**
 * O que os distritos mostram, parado: o piso de cada um, as bancadas, os contêineres (fora os que saem no
 * caminhão), os relógios (a engrenagem de quem roda vai à malha do que se move) e as placas.
 * `dados.laboratorio.bancadas` ([{ tipo, salas, rotulo, vaga?, aceso? }]), `dados.doca` ({ prs, semFonte }),
 * `dados.maquinas` ({ tarefas, semFonte }); chave ausente: o distrito não é desenhado.
 * Devolve `itens` (cada coisa com a sua assinatura e a caixa no mundo, para o recorte), as placas e as formas.
 */
export function montarDistritos(ctx, grupo, { simples = false, saindo = new Set(), girando = new Set() } = {}) {
  const { dados, P, kit } = ctx;
  if (!dados.laboratorio && !dados.doca && !dados.maquinas) return { itens: [], formas: [] };
  const L = lugarDosDistritos(P);
  const m = modelador(kit.pincel());
  const itens = [];
  const formas = [];
  const nomeDaSala = (id) => dados.salas.find((s) => s.id === id)?.nomeCurto ?? dados.salas.find((s) => s.id === id)?.nome ?? id;
  /** Desenha uma coisa e guarda a caixa dela (mais a da placa, se houver). */
  const item = (chave, assinatura, desenhar, sprite = null, tipo = "movel") => {
    const i0 = m.p.marca();
    desenhar();
    const partes = m.p.partes(i0);
    let caixa = partes.length ? caixaDasPartes(partes) : null;
    if (sprite) caixa = unirCaixas(caixa, caixaDoSprite(sprite));
    itens.push({ chave, assinatura: JSON.stringify(assinatura), caixa });
    if (ctx.medir && partes.length) {
      const f = pegada(partes, LAJE + 0.02);
      if (f) formas.push({ nome: chave, tipo, sala: null, distrito: chave.split(":")[0], ...f });
    }
  };
  const placaDe = (texto, onde, { altura = 0.4, icone = null, corIcone = null, linha2 = null } = {}) => {
    const s = placa(kit, texto, { altura, icone, corIcone, linha2 });
    s.position.set(...onde);
    grupo.add(s);
    return s;
  };
  // O título de cada distrito em dois níveis, como as placas das salas: de perto, pequeno no canto; de longe
  // (o andar inteiro), grande e no meio do distrito, com a maiúscula de pelo menos 11 px em 1680 × 900.
  // Em obras, o de longe leva o sinal da barreira no lugar de "Under construction" (numa linha só passava de
  // 14 módulos e saía do quadro no andar curto; em duas, cobria o título vizinho); o texto inteiro fica no de
  // perto e na lista. Nenhum passa das pontas da faixa: é a faixa que o enquadre conta.
  const titulos = (distrito, nome, xPerto, obras = false) => {
    const a = L[distrito];
    const texto = obras ? `${nome} · ${textoDaCena("emObras")}` : nome;
    const perto = placaDe(texto, [xPerto, LAJE + 2.25, a.z0 + 0.5], { altura: ALTURA_DA_PLACA_DA_BANCADA });
    const longe = placaDe(nome, [(a.x0 + a.x1) / 2, LAJE + 2.6, a.z0 + 0.5], { altura: ALTURA_DO_TITULO_DE_LONGE, icone: obras ? "obras" : null });
    const meia = longe.scale.x / 2;
    longe.position.x = Math.min(L.maquinas.x1 - meia, Math.max(L.laboratorio.x0 + meia, longe.position.x));
    longe.userData.rotulo = texto;
    for (const [s, nivel] of [[perto, "perto"], [longe, "longe"]]) Object.assign(s.userData, { distrito, nivel });
    item(`${distrito}:titulo`, [texto], () => {}, perto);
    item(`${distrito}:titulo-longe`, [texto], () => {}, longe);
  };
  const piso = (area, cor, faixa) => {
    m.bloco({ l: area.x1 - area.x0 - 0.1, a: LAJE, p: area.z1 - area.z0, c: 0.06, cor: C.laje, x: (area.x0 + area.x1) / 2, y: 0, z: (area.z0 + area.z1) / 2 });
    m.bloco({ l: area.x1 - area.x0 - 0.5, a: 0.02, p: area.z1 - area.z0 - 0.4, c: 0, cor, x: (area.x0 + area.x1) / 2, y: LAJE, z: (area.z0 + area.z1) / 2 });
    if (faixa) m.bloco({ l: area.x1 - area.x0 - 0.5, a: 0.022, p: 0.08, c: 0, cor: faixa, x: (area.x0 + area.x1) / 2, y: LAJE, z: area.z1 - 0.32 });
  };
  const placas = [];

  if (dados.laboratorio) {
    item("laboratorio:piso", [], () => piso(L.laboratorio, C.conves, C.projeto), null, "cenario");
    // Sete vagas: as do tipo pela `vaga` que a cena lembra (ou na ordem), a genérica sempre na última.
    const porVaga = new Map();
    let k = 0;
    for (const b of dados.laboratorio.bancadas) {
      const vaga = b.tipo === "generico" ? VAGAS.bancadas - 1 : Number.isInteger(b.vaga) ? b.vaga : k++;
      if (vaga >= 0 && vaga < VAGAS.bancadas && !porVaga.has(vaga)) porVaga.set(vaga, b);
    }
    if (!porVaga.has(VAGAS.bancadas - 1)) porVaga.set(VAGAS.bancadas - 1, { tipo: "generico", salas: [], rotulo: null, aceso: false });
    for (const [vaga, b] of [...porVaga].sort((a, c) => a[0] - c[0])) {
      const [x, z] = L.bancadas[vaga];
      const aceso = b.aceso ?? b.salas.length > 0;
      // O rótulo na placa: o primeiro e "+N" (com vários, a lista inteira passaria da casa da placa no atlas;
      // a lista lateral traz todos). Sem a lista `rotulos`, o `rotulo` que veio.
      const lista = Array.isArray(b.rotulos) && b.rotulos.length ? b.rotulos : b.rotulo ? [b.rotulo] : [];
      const rotulo = lista.length ? lista[0] : null;
      // O "+N" das outras ferramentas da mesma bancada nunca é cortado: o corte é no nome da primeira.
      const mais = (b.tipo === "generico" || b.tipo === "mcp") && lista.length > 1 ? ` +${lista.length - 1}` : "";
      const nome = cortar(b.tipo === "generico" && rotulo ? rotulo : b.tipo === "mcp" && rotulo ? `MCP · ${rotulo}` : nomeDoTipo(b.tipo), LETRAS_DA_BANCADA - mais.length) + mais;
      // A placa fica de pé na frente da bancada, numa linha só e curta: o tipo. Quem usa está na mesa da
      // própria sala (a peça da ferramenta) e na lista. Com o nome da sala numa segunda linha, as placas de
      // sete bancadas se cobriam de perto e a letra ficava abaixo dos 13 px (conferência do marco 3).
      // Só aparece de perto (`nivel`): no andar inteiro a letra não passaria de 3 px.
      const quem = aceso && b.salas.length ? `${nomeDaSala(b.salas[0])}${b.salas.length > 1 ? ` +${b.salas.length - 1}` : ""}` : null;
      const texto = quem ? `${nome} · ${quem}` : nome;
      const s = placaDe(nome, [x - 0.1, LAJE + 0.34, z + 0.62], { altura: ALTURA_DA_PLACA_DA_BANCADA });
      s.userData.nivel = "perto";
      s.userData.rotulo = texto;
      s.userData.bancada = { vaga, tipo: b.tipo, aceso, salas: [...b.salas], rotulo: b.rotulo ?? null };
      placas.push(s);
      item(`laboratorio:${vaga}`, [b.tipo, aceso, b.salas, b.rotulo ?? null, texto], () => bancada(m, { x, z, tipo: b.tipo, aceso, simples }), s);
    }
    titulos("laboratorio", textoDaCena("laboratorio"), L.laboratorio.x0 + 0.9);
  }

  if (dados.doca) {
    item("doca:piso", [dados.doca.semFonte], () => {
      piso(L.doca, C.parede, null);
      // A pista do caminhão: tracejado claro na frente das fileiras.
      for (let x = L.pista.x0 + 0.2; x < L.pista.x1 - 0.2; x += 0.6) m.bloco({ l: 0.3, a: 0.024, p: 0.06, c: 0, cor: C.luz, x, y: LAJE, z: L.pista.z + 0.3 });
    }, null, "cenario");
    if (dados.doca.semFonte) item("doca:obras", [dados.doca.motivo], () => emObras(m, L.doca));
    else {
      const comVaga = dados.doca.prs.map((pr, i) => ({ pr, vaga: Number.isInteger(pr.vaga) ? pr.vaga : i })).filter(({ vaga }) => vaga >= 0 && vaga < VAGAS.conteineres);
      for (const { pr, vaga } of comVaga) {
        if (saindo.has(pr.id) || pr.estado === "mesclado") continue;
        const [x, z] = L.conteineres[vaga];
        item(`doca:${vaga}`, [pr.id, pr.estado, pr.vigia, pr.checks], () => {
          conteiner(m, { x, z, estado: pr.estado, simples });
          semaforo(m, { x: x + 0.42, z: z + 0.34, checks: pr.checks, simples });
          if (pr.vigia) sentinela(m, { x: x - 0.56, z: z + 0.26, simples });
        });
      }
    }

    titulos("doca", textoDaCena("doca"), L.doca.x0 + 1.0, dados.doca.semFonte);
  }

  if (dados.maquinas) {
    item("maquinas:piso", [dados.maquinas.semFonte], () => piso(L.maquinas, C.conves, C.parede), null, "cenario");
    if (dados.maquinas.semFonte) item("maquinas:obras", [dados.maquinas.motivo], () => emObras(m, L.maquinas));
    else {
      dados.maquinas.tarefas.slice(0, VAGAS.relogios).forEach((tarefa, vaga) => {
        const comEngrenagem = !girando.has(tarefa.id);
        item(`maquinas:${vaga}`, [tarefa.id, tarefa.ligada, tarefa.ultimo, tarefa.rodando, comEngrenagem], () => relogio(m, { onde: L.relogios[vaga], tarefa, simples, comEngrenagem }));
      });
    }

    titulos("maquinas", textoDaCena("maquinas"), L.maquinas.x0 + 1.0, dados.maquinas.semFonte);
  }
  grupo.add(m.p.malha());
  return { itens, formas, placas, lugar: L };
}

/** Onde fica o caminhão no instante `f` (0 a 1) da saída do contêiner da vaga `vaga`: chega, carrega, sai e some. */
export function poseDoCaminhao(L, vaga, f) {
  const [cx, cz] = L.conteineres[vaga];
  const { x0, x1, z } = L.pista;
  const suave = (t) => t * t * (3 - 2 * t);
  const parte = (a, b) => Math.min(1, Math.max(0, (f - a) / (b - a)));
  // 0 a 0,3: chega pela pista até a frente da coluna; 0,3 a 0,55: o contêiner desce até a carroceria;
  // 0,55 a 1: vai até o fim da pista, encolhendo nos últimos 25% (some).
  const x = f < 0.3 ? x0 + (cx - x0) * suave(parte(0, 0.3)) : f < 0.55 ? cx : cx + (x1 - cx) * suave(parte(0.55, 1));
  const carga = parte(0.3, 0.55);
  const escala = 1 - suave(parte(0.8, 1));
  return { x, z, carga, conteiner: [cx + (x - cx) * (f >= 0.55 ? 1 : 0), cz + (z - cz) * suave(carga), 0.55 * (1 - carga) * carga * 4 * 0.5 + (carga >= 1 ? 0.26 : 0.26 * carga)], escala };
}

/** A nave de carga ("caminhão" no formato) no instante `f` da saída, com o contêiner (mesclado) que ela leva. */
export function caminhao(m, L, vaga, f, { simples = false } = {}) {
  const pose = poseDoCaminhao(L, vaga, f);
  if (pose.escala <= 0.001) return;
  const s = pose.escala;
  const { x, z } = pose;
  const P = Pc.local(x, z, LAJE, 0, s);
  if (simples) m.bloco({ l: 1.6 * s, a: 0.44 * s, p: 0.66 * s, c: 0, cor: C.metal, ...P(0, 0.06, 0) });
  else {
    // A nave de carga: patins, casco de metal, cabine polida com o vidro escuro na frente (+x), duas asas
    // curtas e o motor aceso atrás. Ela paira sobre a pista; o contêiner mesclado vai no dorso.
    for (const lz of [-0.24, 0.24]) m.bloco({ l: 1.1 * s, a: 0.04 * s, p: 0.06 * s, c: 0, cor: C.grafite, ...P(0, 0.04, lz) });
    m.bloco({ l: 1.3 * s, a: 0.16 * s, p: 0.6 * s, c: 0.04 * s, cor: C.metal, ...P(-0.05, 0.1, 0) });
    m.bloco({ l: 0.42 * s, a: 0.4 * s, p: 0.56 * s, c: 0.1 * s, cor: C.polido, ...P(0.66, 0.1, 0) });
    m.bloco({ l: 0.04 * s, a: 0.16 * s, p: 0.44 * s, c: 0, cor: C.grafite, ...P(0.875, 0.3, 0) });
    for (const lado of [-1, 1]) m.bloco({ l: 0.5 * s, a: 0.04 * s, p: 0.34 * s, c: 0, cor: C.parede, ...P(-0.2, 0.16, lado * 0.45) });
    m.prisma({ r: 0.13 * s, a: 0.1 * s, lados: 8, cor: C.energia, ...P(-0.7, 0.18, 0), rotZ: Math.PI / 2 });
  }
  const [qx, qz, qy] = pose.conteiner;
  // O contêiner encolhe junto com o caminhão no fim da pista (antes sumia de estalo quando ele zerava).
  conteiner(m, { x: f >= 0.55 ? x - 0.1 * s : qx, z: f >= 0.55 ? z : qz, y: f >= 0.55 ? LAJE + 0.26 * s : LAJE + qy, estado: "mesclado", simples, escala: s });
}

/** O visitante: onde ele espera na praça e de onde vem (à esquerda da praça, pela frente da mesa). */
export function lugarDoVisitante(P) {
  const [vx, vz] = P.MESA.centro;
  return { espera: [vx - 2.0, vz + 1.45], entrada: [vx - 6.2, vz + 1.9] };
}

/** O visitante no instante `f` da chegada (0: na entrada, 1: no lugar), de crachá no peito. */
export function visitante(m, P, f, { simples = false } = {}) {
  const { espera, entrada } = lugarDoVisitante(P);
  const x = entrada[0] + (espera[0] - entrada[0]) * f;
  const z = entrada[1] + (espera[1] - entrada[1]) * f;
  const andando = f > 0 && f < 1;
  if (simples) {
    m.bloco({ l: 0.5, a: 1.6, p: 0.5, c: 0, cor: C.grafite, x, y: 0, z });
    return { cabeca: [x, 1.4, z], topo: 1.6 };
  }
  const rotY = andando ? Math.atan2(espera[0] - entrada[0], espera[1] - entrada[1]) : DIAG;
  const fig = Pc.pessoa(m, { x, z, y: 0.04, rotY, s: 1.45, roupa: C.parede, pele: C.polido, cabelo: C.grafite, cabeloTipo: "curto", calca: C.laje, pose: "parado", passo: andando ? Math.sin(f * 40) : 0 });
  // O crachá: o cartão branco assentado na face da frente do tronco (como a estampa), com a faixa do
  // cordão em cima, virado para onde o visitante olha. Antes ele ficava dentro do tronco.
  const s = 1.45;
  const Q = Pc.local(x, z, 0.04, rotY, s);
  for (const [h, l, a, cor, folga] of [[.181, .163, .187, C.luz, .018], [.366, .092, .045, C.projeto, .025]]) {
    m.bloco({ l: l * s, a: a * s, p: .03 * s, c: .01 * s, cor, ...Q(0, Pc.PEITO.base + h, Pc.PEITO.frente + folga), rotY });
  }
  return fig;
}

/** A placa do visitante, que vai sobre a cabeça dele: "Guest · 24 h link". */
export function placaDoVisitante(kit) {
  const s = placa(kit, textoDaCena("visitante"), { altura: 0.42, icone: "pedido", corIcone: C.laje });
  s.userData.visitante = true;
  return s;
}

/**
 * O que se move, numa malha só: `lista` de { chave, tipo: "engrenagem" | "caminhao" | "visitante", ... }.
 * Devolve a malha (ou null) e a caixa de cada elemento no mundo (o recorte redesenha a de antes e a de agora),
 * mais onde vai a placa do visitante.
 */
export function montarMoveis(ctx, lista, { simples = false } = {}) {
  const { P, kit } = ctx;
  const L = lugarDosDistritos(P);
  const m = modelador(kit.pincel());
  const caixas = new Map();
  let cabecaDoVisitante = null;
  for (const e of lista) {
    const i0 = m.p.marca();
    if (e.tipo === "engrenagem") engrenagem(m, { onde: L.relogios[e.vaga], angulo: e.angulo, simples });
    else if (e.tipo === "caminhao") caminhao(m, L, e.vaga, e.f, { simples });
    else if (e.tipo === "visitante") {
      const fig = visitante(m, P, e.f, { simples });
      cabecaDoVisitante = fig ? [fig.cabeca[0], fig.topo, fig.cabeca[2]] : null;
    }
    const partes = m.p.partes(i0);
    if (partes.length) caixas.set(e.chave, caixaDasPartes(partes));
  }
  return { malha: caixas.size ? m.p.malha() : null, caixas, cabecaDoVisitante };
}
