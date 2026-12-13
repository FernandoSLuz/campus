// Peças da Estação orbital: tripulação de robôs e módulos/consoles de quina chanfrada.
// Tudo é forma de poucas faces (pincel comum do kit), cada face com a sua luz. Medidas em módulos,
// no referencial local de cada peça (+z é a frente), multiplicadas pela escala `s`.

import { reator } from "./servidores.js";
import { tripulante } from "./tripulantes.js";
export { ESTAMPA, PEITO } from "../base/volume.js";
import { pilhaDeUso, reservaDeReset } from "../base/modelos.js";
import { girar } from "./formas.js";

// As cores em uso. As dez primeiras são a base neutra da estação, fixa: o espaço, o metal, a luz fria e
// a energia (o único tom vivo do cenário, no violeta, longe do azul de "trabalhando"). `laje` e `parede`
// são a paleta do ambiente (o casco e os painéis da estação), `projeto` e `projetoClaro` a do projeto (as
// faixas de luz e os estofados do módulo): o estilo troca essas quatro em `preparar()`, pelas paletas que os
// dados escolhem. A cor do modelo não mora aqui: vem por parâmetro (peito do robô, banco, caneca, colunas do
// esforço, letreiro). Cada cor fica a 0,07 ou mais das quatro de estado no plano a-b do OKLab (medido).
export const C = {
  espaco: "#0a0f1c", // o espaço em volta e o fundo
  cobre: "#c08a5a", // frisos de cobre, alças, um tom de chapa dos robôs
  grafite: "#1c2436", // telas apagadas, vidro, juntas, olhos, marca no peito
  polido: "#c9d3e3", // cabeça e mãos dos robôs, frisos polidos
  metal: "#8b9bb5", // estrutura, braços e antenas
  luz: "#eef4ff", // luz fria: faixas, telas acesas, estrelas
  hidroponia: "#6fb8a8", // folhas da horta hidropônica
  conves: "#3a4c6b", // piso dos módulos
  energia: "#c07bff", // plasma dos reatores e dutos ligados
  energiaClara: "#ead8ff", // núcleo do plasma
  laje: "#27354f", // ambiente: casco do convés, piso de módulo apagado, frisos
  parede: "#5a6f90", // ambiente: painéis das paredes
  projeto: "#d27fc0", // projeto: faixas de luz do módulo, estofados, telas acesas
  projetoClaro: "#e7bfe0", // projeto: almofadas, miudezas
};
export const BASE = ["espaco", "cobre", "grafite", "polido", "metal", "luz", "hidroponia", "conves", "energia", "energiaClara"].map((k) => C[k]);

/** As paletas de camada. Quem escolhe qual vale é `../base/paletas.js`, pelo id do ambiente, do projeto e do modelo. */
export const CAMADAS = {
  ambientes: [
    { laje: "#27354f", parede: "#5a6f90" }, // azul-grafite
    { laje: "#2a3f45", parede: "#5f8088" }, // ardósia verde
    { laje: "#3a3050", parede: "#7a6c98" }, // berinjela
    { laje: "#3b3f48", parede: "#7f8796" }, // aço
  ],
  projetos: [
    { projeto: "#d27fc0", projetoClaro: "#e7bfe0" }, // orquídea
    { projeto: "#7fc4d6", projetoClaro: "#bfe3ec" }, // gelo
    { projeto: "#e0a0a0", projetoClaro: "#f0d0d0" }, // rosa
    { projeto: "#b9a8ff", projetoClaro: "#ddd3ff" }, // lilás
  ],
  // Tons médios e apagados, longe das quatro cores de estado. Não são as cores das marcas.
  modelos: [{ modelo: "#a8a565" }, { modelo: "#8a5f9e" }, { modelo: "#d98a6a" }, { modelo: "#cd7fa8" }, { modelo: "#6fb5ad" }, { modelo: "#7f93b3" }, { modelo: "#9d6b7a" }, { modelo: "#6a6f9e" }, { modelo: "#c9a3d1" }, { modelo: "#b5776b" }],
};

/** As quatro cores de estado do Campus (as mesmas do primeiro pacote e da lista em texto da página). */
export const ESTADO = {
  precisaDeVoce: "#f5b301",
  trabalhando: "#2f7de1",
  erro: "#e5484d",
  concluido: "#1fa463",
};

export const PISO = 0.25; // altura do carpete das salas
const DIAG = Math.PI / 4;

/** Posição local (lx, ly, lz) de uma peça em (x, y, z) girada por rotY, na escala s. */
export const local = (x, z, y, rotY, s) => (lx, ly, lz) => {
  const [wx, wz] = girar(x, z, rotY, lx * s, lz * s);
  return { x: wx, y: y + ly * s, z: wz };
};
const pt = (p) => [p.x, p.y, p.z];

// ───────────────────────────── tripulação ─────────────────────────────

export function pessoa(m, { x, z, y = PISO, rotY = DIAG, s = 1, ...dados }) {
  return tripulante(m, local(x, z, y, rotY, s), C, { rotY, s, ...dados });
}

// ───────────────────────────── móveis ─────────────────────────────

/** Banco de pilotagem orbital: pedestal octogonal com aro metálico, coluna, concha e braços técnicos. */
export function cadeira(m, { x, z, y = PISO, rotY = DIAG, s = 1, cor = C.projeto }) {
  const P = local(x, z, y, rotY, s);
  m.prisma({ r: 0.26 * s, rt: 0.22 * s, a: 0.045 * s, lados: 8, cor: C.grafite, ...P(0, 0, 0), rotY });
  m.prisma({ r: 0.14 * s, rt: 0.11 * s, a: 0.04 * s, lados: 8, cor: C.metal, ...P(0, 0.045, 0), rotY });
  m.prisma({ r: 0.045 * s, a: 0.22 * s, lados: 6, cor: C.grafite, ...P(0, 0.06, 0), rotY });
  m.bloco({ l: 0.5 * s, a: 0.04 * s, p: 0.48 * s, c: 0, cor: C.grafite, ...P(0, 0.24, 0), rotY });
  m.bloco({ l: 0.46 * s, a: 0.06 * s, p: 0.44 * s, c: 0.02 * s, cor, ...P(0, 0.28, 0), rotY });
  m.haste(pt(P(0, 0.28, -0.2)), pt(P(0, 0.52, -0.42)), 0.035 * s, C.metal, { lados: 4 });
  m.bloco({ l: 0.48 * s, a: 0.46 * s, p: 0.04 * s, c: 0, cor: C.grafite, ...P(0, 0.45, -0.46), rotY, rotX: -0.12 });
  m.bloco({ l: 0.42 * s, a: 0.4 * s, p: 0.055 * s, c: 0.025 * s, cor, ...P(0, 0.47, -0.42), rotY, rotX: -0.12 });
  for (const lado of [-1, 1]) {
    m.haste(pt(P(lado * 0.25, 0.28, -0.04)), pt(P(lado * 0.25, 0.47, -0.04)), 0.022 * s, C.metal, { lados: 4 });
    m.bloco({ l: 0.065 * s, a: 0.04 * s, p: 0.28 * s, c: 0, cor: C.grafite, ...P(lado * 0.25, 0.47, -0.06), rotY });
  }
}

/** Monitor de base sextavada, haste e tela; a tela olha para +z local. */
export function monitor(m, { x, z, y, rotY, s = 1, ligado = true }) {
  const P = local(x, z, y, rotY, s);
  m.prisma({ r: 0.11 * s, a: 0.025 * s, lados: 6, cor: C.grafite, ...P(0, 0, 0), rotY });
  m.bloco({ l: 0.05 * s, a: 0.2 * s, p: 0.04 * s, c: 0, cor: C.grafite, ...P(0, 0.02, -0.02), rotY });
  m.bloco({ l: 0.64 * s, a: 0.4 * s, p: 0.05 * s, c: 0.015 * s, cor: C.grafite, ...P(0, 0.16, 0.02), rotY });
  m.bloco({ l: 0.56 * s, a: 0.32 * s, p: 0.01 * s, c: 0, cor: ligado ? C.projeto : C.laje, emissao: ligado ? 0.42 : 0, ...P(0, 0.2, 0.05), rotY });
  if (ligado) for (const [l, dy] of [[0.36, 0.42], [0.24, 0.35], [0.3, 0.28]]) m.bloco({ l: l * s, a: 0.025 * s, p: 0.01 * s, c: 0, cor: C.luz, ...P(-0.1 + l / 2 - 0.12, dy, 0.058), rotY });
}

/**
 * Mesa de trabalho virada para +z local, tampo à altura 0.68: de pernas ou com gaveteiro (gavetas
 * para a frente, que é para onde a câmera olha). Em cima: teclado, mouse, tela (monitor, dois monitores
 * ou notebook) virada para quem senta, caneca e papéis. Quem senta fica em z local RECUO.
 */
export const RECUO = -0.95;
export const MESA_PRINCIPAL = { cadeira: [-1.9, -1.4], escala: 1.25, comprimento: 1.5 };
export function mesa(m, { x, z, y = PISO, rotY = DIAG, s = 1, tipo = "pernas", tela = "monitor", ligado = true, caneca = C.projetoClaro, luminaria = false, enfeite = null, comprimento = 1.7 }) {
  const P0 = local(x, z, y, rotY, s);
  // Mesa mais curta (`comprimento`): o que fica nas pontas chega para o meio na mesma proporção.
  const k = comprimento / 1.7;
  const P = (lx, ly, lz) => P0(lx * k, ly, lz);
  const T = 0.68;
  m.bloco({ l: comprimento * s, a: 0.07 * s, p: 0.84 * s, c: 0.03 * s, cor: C.metal, ...P(0, T - 0.07, 0), rotY });
  if (tipo === "gaveteiro") {
    m.bloco({ l: 0.07 * s, a: (T - 0.07) * s, p: 0.72 * s, c: 0.02 * s, cor: C.laje, ...P(-0.76, 0, 0), rotY });
    // As três peças se encontram face a face em z=.36 e .38. Quando
    // a tampa atravessa a caixa, o topo alterna de cor ao girar.
    m.bloco({ l: 0.46 * s, a: (T - 0.07) * s, p: 0.72 * s, c: 0.025 * s, cor: C.laje, ...P(0.56, 0, 0), rotY });
    for (let i = 0; i < 3; i++) {
      m.bloco({ l: 0.38 * s, a: 0.16 * s, p: 0.02 * s, c: 0, cor: C.parede, ...P(0.56, 0.04 + i * 0.185, 0.37), rotY });
      m.bloco({ l: 0.12 * s, a: 0.025 * s, p: 0.025 * s, c: 0, cor: C.projeto, ...P(0.56, 0.14 + i * 0.185, 0.3925), rotY });
    }
    m.bloco({ l: 0.9 * k * s, a: 0.22 * s, p: 0.03 * s, c: 0, cor: C.laje, ...P(-0.18, 0.36, 0.3), rotY });
  } else {
    for (const [lx, lz] of [[-0.74, -0.32], [0.74, -0.32], [-0.74, 0.32], [0.74, 0.32]]) m.prisma({ r: 0.045 * s, rt: 0.035 * s, a: (T - 0.07) * s, lados: 5, cor: C.grafite, ...P(lx, 0, lz), rotY });
    m.bloco({ l: 1.4 * k * s, a: 0.04 * s, p: 0.04 * s, c: 0, cor: C.grafite, ...P(0, 0.12, -0.32), rotY });
    m.bloco({ l: 1.36 * k * s, a: 0.26 * s, p: 0.03 * s, c: 0, cor: C.laje, ...P(0, 0.33, 0.3), rotY });
  }
  // Teclado com fileiras de teclas e mouse.
  m.bloco({ l: 0.5 * s, a: 0.025 * s, p: 0.17 * s, c: 0.008 * s, cor: C.grafite, ...P(-0.02, T, -0.2), rotY });
  for (let i = 0; i < 3; i++) m.bloco({ l: 0.44 * s, a: 0.012 * s, p: 0.03 * s, c: 0, cor: C.projetoClaro, ...P(-0.02, T + 0.02, -0.25 + i * 0.05), rotY });
  m.gema({ r: 0.04 * s, det: 0, tipo: "octa", cor: C.grafite, ...P(0.34, T + 0.015, -0.2), rotY, escala: [1, 0.5, 1.4] });
  // Tela: o que aparece da câmera é o fundo dela, porque ela olha para quem senta.
  const paraQuem = (lx, lz) => rotY + Math.atan2(0 - lx * k, RECUO - lz);
  // Marca no pincel onde começam e acabam as telas: quem monta a sala sabe onde fica o que se clica.
  const tela0 = m.p.marca();
  if (tela === "monitor") monitor(m, { ...P(-0.42, T, 0.08), rotY: paraQuem(-0.42, 0.08), s, ligado });
  if (tela === "dois") {
    monitor(m, { ...P(-0.38, T, 0.06), rotY: paraQuem(-0.38, 0.06), s, ligado });
    monitor(m, { ...P(0.36, T, 0.06), rotY: paraQuem(0.36, 0.06), s, ligado });
  }
  if (tela === "notebook") {
    m.bloco({ l: 0.46 * s, a: 0.03 * s, p: 0.3 * s, c: 0.01 * s, cor: C.grafite, ...P(0, T, -0.02), rotY });
    if (ligado) m.bloco({ l: 0.46 * s, a: 0.3 * s, p: 0.025 * s, c: 0.008 * s, cor: C.grafite, ...P(0, T + 0.02, 0.13), rotY, rotX: 0.32 });
    else m.bloco({ l: 0.46 * s, a: 0.025 * s, p: 0.3 * s, c: 0.008 * s, cor: C.projeto, ...P(0, T + 0.03, -0.02), rotY });
  }
  const tela1 = m.p.marca();
  // Cantil térmico sextavado (cor do modelo) e datapad espacial escuro com tela acesa.
  const lc = tela === "dois" ? 0.7 : 0.6;
  m.prisma({ r: 0.065 * s, a: 0.13 * s, lados: 6, cor: caneca, ...P(lc, T, -0.1), rotY });
  m.prisma({ r: 0.055 * s, a: 0.025 * s, lados: 6, cor: C.metal, ...P(lc, T + 0.13, -0.1), rotY });
  const dxPad = tela === "dois" ? -0.72 : 0.42;
  m.bloco({ l: 0.28 * s, a: 0.03 * s, p: 0.36 * s, c: 0, cor: C.grafite, ...P(dxPad, T, 0.18), rotY: rotY + 0.18 });
  m.bloco({ l: 0.21 * s, a: 0.015 * s, p: 0.26 * s, c: 0, cor: ligado ? C.projetoClaro : C.laje, emissao: ligado ? 0.36 : 0, ...P(dxPad, T + 0.025, 0.18), rotY: rotY + 0.18 });
  if (luminaria) {
    const [lx, lz] = tela === "monitor" ? [0.66, 0.24] : [-0.7, 0.26];
    m.prisma({ r: 0.09 * s, a: 0.03 * s, lados: 6, cor: C.grafite, ...P(lx, T, lz), rotY });
    m.haste(pt(P(lx, T + 0.03, lz)), pt(P(lx * 0.9, T + 0.44, lz - 0.08)), 0.02 * s, C.metal, { lados: 4 });
    m.haste(pt(P(lx * 0.9, T + 0.44, lz - 0.08)), pt(P(lx * 0.75, T + 0.38, lz - 0.22)), 0.02 * s, C.metal, { lados: 4 });
    m.prisma({ r: 0.12 * s, rt: 0.05 * s, a: 0.1 * s, lados: 6, cor: C.luz, ...P(lx * 0.72, T + 0.28, lz - 0.24), rotY });
  }
  if (enfeite === "porta-retrato") {
    // Mini-visor de telemetria inclinado.
    m.bloco({ l: 0.22 * s, a: 0.16 * s, p: 0.03 * s, c: 0, cor: C.grafite, ...P(0.05, T, 0.3), rotY: rotY + Math.PI, rotX: 0.2 });
    m.bloco({ l: 0.16 * s, a: 0.1 * s, p: 0.015 * s, c: 0, cor: C.projetoClaro, ...P(0.05, T + 0.03, 0.285), rotY: rotY + Math.PI, rotX: 0.2 });
  }
  if (enfeite === "suculenta") {
    // Micro-cápsula hidropônica de console.
    m.prisma({ r: 0.075 * s, a: 0.08 * s, lados: 6, cor: C.grafite, ...P(0.1, T, 0.28), rotY });
    m.prisma({ r: 0.08 * s, a: 0.02 * s, lados: 6, cor: C.metal, ...P(0.1, T + 0.08, 0.28), rotY });
    m.gema({ r: 0.075 * s, det: 0, tipo: "octa", cor: C.hidroponia, ...P(0.1, T + 0.15, 0.28), rotY: 0.4 });
  }
  if (enfeite === "livros") {
    // Cartuchos de dados empilhados.
    [C.grafite, C.projeto, C.metal].forEach((cor, i) => m.bloco({ l: 0.26 * s, a: 0.045 * s, p: 0.18 * s, c: 0, cor, ...P(0.05, T + i * 0.048, 0.25), rotY: rotY + i * 0.15 }));
  }
  return { telas: [tela0, tela1] };
}

/**
 * Baia de subagente, barata: tampo, pés, divisórias baixas dos dois lados (do tampo até atrás da cadeira,
 * abertas atrás: é por ali que se entra), monitor e cadeira simples. Olha para +z local; quem senta fica
 * em z local RECUO_BAIA. Vazia, o monitor fica apagado e a cadeira encostada na mesa; ocupada, o monitor
 * acende (o fundo dele, que é o que a câmera vê, ganha a cor do projeto) e a cadeira fica no lugar.
 */
export const RECUO_BAIA = -0.82;
/** Meia largura da baia (do meio até a divisória), na escala da peça. */
export const DIVISORIA = 0.536;
/**
 * `obra`: a baia sendo montada ou desmontada. Diz quanto cada parte ("mesa", "divisoria-1", "divisoria1",
 * "cadeira") está acima do lugar dela (0: no lugar); parte com `null` ainda não chegou e não se desenha.
 */
export function baia(m, { x, z, y = PISO, rotY = 0, s = 1, ocupada = false, dePe = false, cor = C.projeto, obra = null }) {
  const lugar = (parte) => (obra ? obra[parte] : 0);
  const de = (parte) => local(x, z, y + (lugar(parte) ?? 0), rotY, s);
  const T = 0.62;
  // Marcas no pincel de cada parte (mesa, as duas divisórias, cadeira): a prova dos caminhos confere
  // uma por uma, porque quem entra passa entre as divisórias até a própria cadeira.
  const partes = {};
  let i0 = m.p.marca();
  if (lugar("mesa") != null) {
    const P = de("mesa");
    m.bloco({ l: 0.86 * s, a: 0.06 * s, p: 0.6 * s, c: 0, cor: C.metal, ...P(0, T - 0.06, 0), rotY });
    for (const lado of [-1, 1]) m.bloco({ l: 0.05 * s, a: (T - 0.06) * s, p: 0.54 * s, c: 0, cor: C.laje, ...P(lado * 0.38, 0, 0), rotY });
    // Monitor: corpo escuro (de costas para a câmera) e, ocupada, o fundo aceso na cor do projeto, o pé e o teclado.
    // Vazia, a baia fica só com o essencial: mesa, divisórias, monitor apagado e a cadeira encostada (sem pé),
    // que é o que mais aparece no andar cheio e o que o teto de triângulos aperta.
    m.bloco({ l: 0.56 * s, a: 0.34 * s, p: 0.05 * s, c: 0, cor: C.grafite, ...P(0, T + (ocupada ? 0.12 : 0.02), 0.1), rotY });
    if (ocupada) {
      // Painel sob o monitor, à frente de quem senta.
      m.bloco({ l: 0.78 * s, a: (T - 0.18) * s, p: 0.03 * s, c: 0, cor: C.laje, ...P(0, 0.08, 0.26), rotY });
      m.bloco({ l: 0.08 * s, a: 0.14 * s, p: 0.06 * s, c: 0, cor: C.grafite, ...P(0, T, 0.1), rotY });
      m.bloco({ l: 0.44 * s, a: 0.24 * s, p: 0.02 * s, c: 0, cor: C.projeto, ...P(0, T + 0.17, 0.135), rotY });
      m.bloco({ l: 0.42 * s, a: 0.025 * s, p: 0.15 * s, c: 0, cor: C.grafite, ...P(0, T, -0.14), rotY });
    }
  }
  partes.mesa = [i0, (i0 = m.p.marca())];
  // Divisórias baixas entre uma baia e outra, na cor do projeto, com friso de madeira.
  for (const lado of [-1, 1]) {
    if (lugar(`divisoria${lado}`) != null) {
      const P = de(`divisoria${lado}`);
      m.bloco({ l: 0.05 * s, a: 0.72 * s, p: 1.62 * s, c: 0, cor: C.parede, ...P(lado * DIVISORIA, 0, -0.5), rotY });
      m.bloco({ l: 0.055 * s, a: 0.04 * s, p: 1.64 * s, c: 0, cor: C.projeto, ...P(lado * DIVISORIA, 0.72, -0.5), rotY });
    }
    partes[`divisoria${lado}`] = [i0, (i0 = m.p.marca())];
  }
  // Ao se levantar, empurra a cadeira no vão sob a mesa.
  const cz = dePe ? -.18 : ocupada ? RECUO_BAIA : RECUO_BAIA * .55;
  if (lugar("cadeira") != null) {
    const P = de("cadeira");
    if (ocupada) {
      // Cadeira puxada: base, coluna, assento e encosto.
      m.prisma({ r: 0.22 * s, a: 0.04 * s, lados: 5, cor: C.grafite, ...P(0, 0, cz), rotY });
      m.prisma({ r: 0.035 * s, a: 0.24 * s, lados: 4, cor: C.grafite, ...P(0, 0.04, cz), rotY });
    }
    m.bloco({ l: 0.44 * s, a: 0.07 * s, p: 0.42 * s, c: 0, cor, ...P(0, ocupada ? 0.27 : 0.2, cz), rotY });
    m.bloco({ l: 0.42 * s, a: 0.4 * s, p: 0.07 * s, c: 0, cor, ...P(0, ocupada ? 0.34 : 0.27, cz - 0.24), rotY, rotX: -0.1 });
    if (!ocupada) m.bloco({ l: 0.06 * s, a: 0.2 * s, p: 0.06 * s, c: 0, cor: C.grafite, ...P(0, 0, cz), rotY });
  }
  partes.cadeira = [i0, m.p.marca()];
  return { partes };
}

/** Cone de obra: base quadrada escura e cone de duas faixas (nenhuma cor de estado). */
export function cone(m, { x, z, y = PISO, s = 1 }) {
  m.bloco({ l: 0.2 * s, a: 0.025 * s, p: 0.2 * s, c: 0, cor: C.grafite, x, y, z });
  m.prisma({ r: 0.085 * s, rt: 0.055 * s, a: 0.13 * s, lados: 6, cor: C.cobre, x, y: y + 0.025 * s, z });
  m.prisma({ r: 0.055 * s, rt: 0.04 * s, a: 0.06 * s, lados: 6, cor: C.luz, x, y: y + 0.155 * s, z });
  m.prisma({ r: 0.04 * s, rt: 0.015 * s, a: 0.09 * s, lados: 6, cor: C.cobre, x, y: y + 0.215 * s, z });
}

/** Cápsula de reciclagem orbital: tambor sextavado grafite com cinta de metal e anel indicador. */
export function lixeira(m, { x, z, y = PISO, s = 1 }) {
  m.prisma({ r: 0.14 * s, rt: 0.16 * s, a: 0.3 * s, lados: 6, cor: C.grafite, x, y, z });
  m.prisma({ r: 0.175 * s, a: 0.04 * s, lados: 6, cor: C.metal, x, y: y + 0.28 * s, z });
  m.prisma({ r: 0.11 * s, a: 0.025 * s, lados: 6, cor: C.projeto, x, y: y + 0.32 * s, z });
}

/**
 * Módulos hidropônicos orbitais (mantêm os 4 nomes de tipo para compatibilidade):
 * "ficus" (torre hidropônica vertical), "cacto" (câmara de cultivo cilíndrica),
 * "espada" (módulo laminar de algas) e "moita" (biopod com lâmpada de cultivo).
 */
export function planta(m, { x, z, y = PISO, s = 1, tipo = "moita", vaso = C.grafite }) {
  if (tipo === "ficus") {
    // Torre hidropônica vertical: base octogonal técnica, coluna metálica com 3 módulos de cultivo e anel luminoso.
    m.prisma({ r: 0.24 * s, rt: 0.22 * s, a: 0.34 * s, lados: 8, cor: C.grafite, x, y, z });
    m.prisma({ r: 0.25 * s, a: 0.05 * s, lados: 8, cor: C.metal, x, y: y + 0.32 * s, z });
    m.prisma({ r: 0.21 * s, a: 0.03 * s, lados: 8, cor: C.projetoClaro, x, y: y + 0.37 * s, z });
    m.prisma({ r: 0.055 * s, a: 1.05 * s, lados: 6, cor: C.metal, x, y: y + 0.38 * s, z });
    for (const [dy, r] of [[0.62, 0.23], [0.94, 0.2], [1.24, 0.16]]) {
      m.prisma({ r: (r + 0.02) * s, a: 0.04 * s, lados: 6, cor: C.metal, x, y: y + (dy - 0.08) * s, z });
      m.gema({ r: r * s, det: 0, cor: C.hidroponia, x, y: y + dy * s, z, rotY: dy * 3, escala: [1.1, 0.72, 1.1] });
    }
    m.prisma({ r: 0.16 * s, rt: 0.1 * s, a: 0.06 * s, lados: 6, cor: C.grafite, x, y: y + 1.42 * s, z });
    m.prisma({ r: 0.13 * s, a: 0.03 * s, lados: 6, cor: C.luz, x, y: y + 1.4 * s, z });
    return;
  }
  if (tipo === "cacto") {
    // Câmara hidropônica cilíndrica: base técnica, tubo central com aros metálicos e lâmpada superior.
    m.prisma({ r: 0.19 * s, rt: 0.18 * s, a: 0.22 * s, lados: 6, cor: C.grafite, x, y, z });
    m.prisma({ r: 0.2 * s, a: 0.04 * s, lados: 6, cor: C.metal, x, y: y + 0.22 * s, z });
    m.prisma({ r: 0.12 * s, a: 0.64 * s, lados: 6, cor: C.hidroponia, x, y: y + 0.26 * s, z });
    for (const h of [0.46, 0.68]) m.prisma({ r: 0.145 * s, a: 0.035 * s, lados: 6, cor: C.metal, x, y: y + h * s, z });
    m.prisma({ r: 0.15 * s, rt: 0.11 * s, a: 0.08 * s, lados: 6, cor: C.grafite, x, y: y + 0.9 * s, z });
    m.prisma({ r: 0.1 * s, a: 0.03 * s, lados: 6, cor: C.luz, x, y: y + 0.88 * s, z });
    return;
  }
  if (tipo === "espada") {
    // Módulo laminar de algas com haste de iluminação lateral.
    m.prisma({ r: 0.19 * s, rt: 0.2 * s, a: 0.26 * s, lados: 6, cor: C.grafite, x, y, z });
    m.prisma({ r: 0.21 * s, a: 0.04 * s, lados: 6, cor: C.metal, x, y: y + 0.26 * s, z });
    for (let i = 0; i < 5; i++) {
      const t = i * 1.25;
      m.prisma({ r: 0.065 * s, rt: 0.015 * s, a: (0.48 + (i % 2) * 0.14) * s, lados: 4, cor: C.hidroponia, x: x + Math.sin(t) * 0.06 * s, y: y + 0.28 * s, z: z + Math.cos(t) * 0.06 * s, rotY: t, rotX: Math.sin(t) * 0.18, rotZ: Math.cos(t) * 0.18 });
    }
    m.haste([x - 0.16 * s, y + 0.28 * s, z - 0.1 * s], [x - 0.16 * s, y + 0.86 * s, z - 0.1 * s], 0.02 * s, C.metal, { lados: 4 });
    m.bloco({ l: 0.18 * s, a: 0.035 * s, p: 0.08 * s, c: 0, cor: C.luz, x: x - 0.08 * s, y: y + 0.86 * s, z: z - 0.06 * s });
    return;
  }
  // "moita": biopod de cultivo com arco de luz de crescimento.
  m.prisma({ r: 0.22 * s, rt: 0.24 * s, a: 0.28 * s, lados: 6, cor: vaso === C.metal ? C.grafite : vaso, x, y, z });
  m.prisma({ r: 0.255 * s, a: 0.045 * s, lados: 6, cor: C.metal, x, y: y + 0.26 * s, z });
  m.prisma({ r: 0.21 * s, a: 0.03 * s, lados: 6, cor: C.projetoClaro, x, y: y + 0.305 * s, z });
  m.gema({ r: 0.26 * s, det: 0, cor: C.hidroponia, x, y: y + 0.54 * s, z, rotY: 0.4, escala: [1.05, 0.8, 1.05] });
  m.gema({ r: 0.17 * s, det: 0, cor: C.hidroponia, x: x + 0.13 * s, y: y + 0.72 * s, z: z - 0.05 * s, rotY: 1.1 });
  for (const lado of [-1, 1]) m.haste([x + lado * 0.21 * s, y + 0.3 * s, z], [x + lado * 0.16 * s, y + 0.94 * s, z], 0.018 * s, C.metal, { lados: 4 });
  m.bloco({ l: 0.36 * s, a: 0.04 * s, p: 0.09 * s, c: 0, cor: C.luz, x, y: y + 0.93 * s, z });
}

/** Estante encostada na parede, olhando para +z local: laterais, prateleiras, livros e um vaso. */
export function estante(m, { x, z, y = PISO, rotY = 0, s = 1, baixa = false }) {
  const P = local(x, z, y, rotY, s);
  const [L, A, F] = [1.3, baixa ? 0.8 : 1.45, 0.36];
  const prateleiras = baixa ? 2 : 3;
  m.bloco({ l: L * s, a: A * s, p: 0.04 * s, c: 0, cor: C.metal, ...P(0, 0, -F / 2 + 0.02), rotY });
  for (const lado of [-1, 1]) m.bloco({ l: 0.06 * s, a: A * s, p: F * s, c: 0.015 * s, cor: C.cobre, ...P(lado * (L / 2 - 0.03), 0, 0), rotY });
  const vao = (A - 0.06) / prateleiras;
  for (let i = 0; i <= prateleiras; i++) m.bloco({ l: (L - 0.1) * s, a: 0.05 * s, p: F * s, c: 0, cor: C.cobre, ...P(0, i === prateleiras ? A - 0.05 : i * vao, 0), rotY });
  const cores = [C.projetoClaro, C.projeto, C.luz, C.grafite, C.hidroponia, C.metal, C.projeto, C.projetoClaro];
  for (let i = 0; i < prateleiras; i++) {
    let lx = -L / 2 + 0.1;
    for (let k = 0; lx < L / 2 - 0.16; k++) {
      const n = (i * 7 + k * 3) % 8;
      const largura = 0.06 + (n % 3) * 0.025;
      const altura = vao * (0.55 + (n % 4) * 0.08);
      if (i === 1 && k === 3) {
        // Um vasinho no meio dos livros.
        m.prisma({ r: 0.08 * s, a: 0.12 * s, lados: 6, cor: C.luz, ...P(lx + 0.09, i * vao + 0.05, 0), rotY });
        m.gema({ r: 0.11 * s, det: 0, cor: C.hidroponia, ...P(lx + 0.09, i * vao + 0.24, 0), rotY: 0.6 });
        lx += 0.22;
        continue;
      }
      const tomba = n === 5 ? -0.3 : 0;
      m.bloco({ l: largura * s, a: altura * s, p: (F - 0.08) * s, c: 0, cor: cores[n], ...P(lx + largura / 2 + (tomba ? 0.06 : 0), i * vao + 0.05, 0.01), rotY, rotZ: tomba });
      lx += largura + 0.012 + (tomba ? 0.12 : 0);
    }
  }
}

/** A vigia gira no plano da parede. O eixo do aro continua perpendicular ao casco. */
export function janela(m, { x, z, y, rotY = 0, s = 1 }) {
  // Vigia: aro octogonal de metal com quatro parafusos de cobre, vidro escuro e três estrelas lá fora.
  const P = local(x, z, y, rotY, s);
  m.prisma({ r: 0.5 * s, a: 0.06 * s, lados: 8, cor: C.metal, ...P(0, 0.45, 0), rotY, rotX: Math.PI / 2, rotZ: Math.PI / 8 });
  m.prisma({ r: 0.4 * s, a: 0.02 * s, lados: 8, cor: C.grafite, ...P(0, 0.45, 0.06), rotY, rotX: Math.PI / 2, rotZ: Math.PI / 8 });
  for (const [lx, ly, l, cor] of [[-0.16, 0.6, 0.05, C.luz], [0.12, 0.66, 0.035, C.energiaClara], [0.2, 0.36, 0.04, C.luz]]) m.bloco({ l: l * s, a: l * s, p: 0.01 * s, c: 0, cor, ...P(lx, ly, 0.085), rotY });
  for (let k = 0; k < 4; k++) {
    const t = (k * Math.PI) / 2 + Math.PI / 4;
    m.bloco({ l: 0.06 * s, a: 0.06 * s, p: 0.03 * s, c: 0, cor: C.cobre, ...P(Math.cos(t) * 0.45, 0.45 + Math.sin(t) * 0.45 - 0.03, 0.075), rotY });
  }
}

/** Lousa branca com moldura, um gráfico de barras, rabiscos e a bandeja de canetas. */
export function lousa(m, { x, z, y, rotY = 0, s = 1 }) {
  const P = local(x, z, y, rotY, s);
  m.bloco({ l: 1.5 * s, a: 0.9 * s, p: 0.04 * s, c: 0.015 * s, cor: C.laje, ...P(0, 0, 0), rotY });
  m.bloco({ l: 1.4 * s, a: 0.8 * s, p: 0.02 * s, c: 0, cor: C.luz, ...P(0, 0.05, 0.025), rotY });
  [[0.18, C.projeto], [0.32, C.projetoClaro], [0.5, C.projeto]].forEach(([h, cor], i) => m.bloco({ l: 0.12 * s, a: h * s, p: 0.012 * s, c: 0, cor, ...P(0.2 + i * 0.17, 0.15, 0.04), rotY }));
  for (const [l, lx, ly] of [[0.5, -0.36, 0.66], [0.38, -0.42, 0.55], [0.44, -0.39, 0.44]]) m.bloco({ l: l * s, a: 0.025 * s, p: 0.012 * s, c: 0, cor: C.grafite, ...P(lx, ly, 0.04), rotY });
  m.haste(pt(P(-0.62, 0.18, 0.04)), pt(P(-0.38, 0.32, 0.04)), 0.015 * s, C.projetoClaro, { lados: 3 });
  m.haste(pt(P(-0.38, 0.32, 0.04)), pt(P(-0.18, 0.22, 0.04)), 0.015 * s, C.projetoClaro, { lados: 3 });
  m.bloco({ l: 0.9 * s, a: 0.03 * s, p: 0.09 * s, c: 0, cor: C.laje, ...P(0, -0.02, 0.05), rotY });
  [C.projetoClaro, C.grafite].forEach((cor, i) => m.bloco({ l: 0.14 * s, a: 0.025 * s, p: 0.03 * s, c: 0, cor, ...P(-0.2 + i * 0.2, 0.01, 0.06), rotY }));
}

/** Quadro de cortiça olhando para +z, com bilhetes tortos, e um relógio octogonal ao lado. */
export function quadro(m, { x, z, y, rotY = 0, s = 1, relogio = false }) {
  const P = local(x, z, y, rotY, s);
  m.bloco({ l: 1.2 * s, a: 0.78 * s, p: 0.05 * s, c: 0.015 * s, cor: C.cobre, ...P(0, 0, 0), rotY });
  const bilhetes = [[C.luz, 0.48, -0.32, 0.15], [C.projetoClaro, 0.44, 0.08, -0.1], [C.projeto, 0.12, 0.32, 0.12], [C.luz, 0.12, -0.18, -0.2], [C.hidroponia, 0.5, 0.38, 0.05]];
  for (const [cor, ly, lx, rot] of bilhetes) m.bloco({ l: 0.22 * s, a: 0.22 * s, p: 0.02 * s, c: 0, cor, ...P(lx, ly, 0.04), rotY, rotZ: rot });
  if (relogio) {
    const centro = P(0.95, 0.5, 0);
    m.prisma({ r: 0.2 * s, a: 0.04 * s, lados: 8, cor: C.grafite, ...centro, rotY, rotX: Math.PI / 2 });
    m.prisma({ r: 0.16 * s, a: 0.045 * s, lados: 8, cor: C.luz, ...centro, rotY, rotX: Math.PI / 2 });
    m.bloco({ l: 0.025 * s, a: 0.12 * s, p: 0.05 * s, c: 0, cor: C.grafite, ...P(0.95, 0.5, 0.01), rotY });
    m.bloco({ l: 0.025 * s, a: 0.09 * s, p: 0.05 * s, c: 0, cor: C.grafite, ...P(0.95, 0.5, 0.01), rotY, rotZ: -1.9 });
  }
}

/** Banco de tripulação / pod de espera orbital: base metálica, anteparas laterais e módulos estofados. */
export function sofa(m, { x, z, y = PISO, rotY = 0, s = 1, cor = C.projeto, lugares = 2 }) {
  const P = local(x, z, y, rotY, s);
  const L = lugares * 0.62 + 0.1;
  // Base técnica em trilhos metálicos e chassi grafite.
  for (const lx of [-L / 2 + 0.14, L / 2 - 0.14]) m.bloco({ l: 0.12 * s, a: 0.1 * s, p: 0.56 * s, c: 0, cor: C.metal, ...P(lx, 0, 0), rotY });
  m.bloco({ l: L * s, a: 0.16 * s, p: 0.64 * s, c: 0.03 * s, cor: C.grafite, ...P(0, 0.1, 0), rotY });
  m.bloco({ l: (L - 0.1) * s, a: 0.03 * s, p: 0.03 * s, c: 0, cor: C.projetoClaro, ...P(0, 0.17, 0.32), rotY });
  // Assentos modulares da tripulação e encosto com blindagem traseira.
  for (let i = 0; i < lugares; i++) {
    const lx = -L / 2 + 0.36 + i * 0.62;
    m.bloco({ l: 0.56 * s, a: 0.1 * s, p: 0.48 * s, c: 0.03 * s, cor, ...P(lx, 0.26, 0.05), rotY });
    m.bloco({ l: 0.52 * s, a: 0.36 * s, p: 0.1 * s, c: 0.025 * s, cor, ...P(lx, 0.32, -0.18), rotY, rotX: -0.14 });
    m.bloco({ l: 0.34 * s, a: 0.1 * s, p: 0.08 * s, c: 0.02 * s, cor: C.projetoClaro, ...P(lx, 0.64, -0.24), rotY, rotX: -0.1 });
  }
  m.bloco({ l: L * s, a: 0.44 * s, p: 0.1 * s, c: 0.02 * s, cor: C.laje, ...P(0, 0.24, -0.27), rotY });
  // Anteparas laterais de metal chanfrado.
  for (const lado of [-1, 1]) {
    m.bloco({ l: 0.12 * s, a: 0.44 * s, p: 0.64 * s, c: 0.03 * s, cor: C.metal, ...P(lado * (L / 2 + 0.05), 0.1, 0), rotY });
    m.bloco({ l: 0.13 * s, a: 0.04 * s, p: 0.54 * s, c: 0, cor: C.grafite, ...P(lado * (L / 2 + 0.05), 0.53, 0), rotY });
  }
}

/** Poltrona de um lugar. */
export const poltrona = (m, o) => sofa(m, { ...o, lugares: 1 });

/** Mesinha de centro baixa, com revista e caneca. */
export function mesinha(m, { x, z, y = PISO, rotY = 0, s = 1, redonda = false }) {
  const P = local(x, z, y, rotY, s);
  if (redonda) m.prisma({ r: 0.32 * s, a: 0.05 * s, lados: 8, cor: C.cobre, ...P(0, 0.3, 0), rotY });
  else m.bloco({ l: 0.8 * s, a: 0.05 * s, p: 0.46 * s, c: 0.02 * s, cor: C.cobre, ...P(0, 0.3, 0), rotY });
  const pes = redonda ? [[0, 0]] : [[-0.33, -0.17], [0.33, -0.17], [-0.33, 0.17], [0.33, 0.17]];
  for (const [lx, lz] of pes) m.prisma({ r: (redonda ? 0.05 : 0.03) * s, a: 0.3 * s, lados: 5, cor: C.grafite, ...P(lx, 0, lz), rotY });
  if (redonda) m.prisma({ r: 0.18 * s, a: 0.03 * s, lados: 6, cor: C.grafite, ...P(0, 0, 0), rotY });
  m.bloco({ l: 0.26 * s, a: 0.02 * s, p: 0.2 * s, c: 0, cor: C.projetoClaro, ...P(-0.1, 0.35, 0), rotY: rotY + 0.3 });
  m.prisma({ r: 0.05 * s, a: 0.1 * s, lados: 6, cor: C.luz, ...P(0.16, 0.35, 0.05), rotY });
}

/** Banquinho sextavado. */
export function banquinho(m, { x, z, y = PISO, s = 1, cor = C.projetoClaro }) {
  m.prisma({ r: 0.04 * s, a: 0.4 * s, lados: 5, cor: C.grafite, x, y, z });
  m.prisma({ r: 0.16 * s, a: 0.03 * s, lados: 6, cor: C.grafite, x, y, z });
  m.prisma({ r: 0.19 * s, rt: 0.17 * s, a: 0.08 * s, lados: 6, cor, x, y: y + 0.4 * s, z });
}

/** Luminária de pé: base, haste e cúpula sextavada. */
export function luminariaDePe(m, { x, z, y = PISO, s = 1 }) {
  m.prisma({ r: 0.15 * s, a: 0.04 * s, lados: 6, cor: C.grafite, x, y, z });
  m.prisma({ r: 0.025 * s, a: 1.25 * s, lados: 4, cor: C.grafite, x, y, z });
  m.prisma({ r: 0.24 * s, rt: 0.13 * s, a: 0.26 * s, lados: 6, cor: C.luz, x, y: y + 1.12 * s, z });
}

/** Tapete retangular com barra de outra cor. */
export function tapete(m, { x, z, y = PISO, l, p, rotY = 0, cor = C.projeto, barra = C.luz }) {
  m.bloco({ l, a: 0.02, p, c: 0, cor: barra, x, y, z, rotY });
  m.bloco({ l: l - 0.2, a: 0.025, p: p - 0.2, c: 0, cor, x, y, z, rotY });
}

/** Arquivo de aço de três gavetas, olhando para +z. */
export function arquivo(m, { x, z, y = PISO, rotY = 0, s = 1 }) {
  const P = local(x, z, y, rotY, s);
  m.bloco({ l: 0.5 * s, a: 1.0 * s, p: 0.56 * s, c: 0.03 * s, cor: C.laje, ...P(0, 0, 0), rotY });
  for (let i = 0; i < 3; i++) {
    m.bloco({ l: 0.42 * s, a: 0.27 * s, p: 0.02 * s, c: 0, cor: C.projeto, ...P(0, 0.06 + i * 0.31, 0.28), rotY });
    m.bloco({ l: 0.14 * s, a: 0.03 * s, p: 0.03 * s, c: 0, cor: C.grafite, ...P(0, 0.24 + i * 0.31, 0.3), rotY });
  }
  m.bloco({ l: 0.34 * s, a: 0.08 * s, p: 0.26 * s, c: 0, cor: C.luz, ...P(0, 1.0, 0), rotY: rotY + 0.2 });
}

/** Cabideiro com um casaco e uma bolsa pendurados. */
export function cabideiro(m, { x, z, y = PISO, s = 1 }) {
  m.prisma({ r: 0.18 * s, a: 0.04 * s, lados: 6, cor: C.metal, x, y, z });
  m.prisma({ r: 0.03 * s, a: 1.55 * s, lados: 5, cor: C.metal, x, y, z });
  for (let i = 0; i < 4; i++) {
    const t = i * (Math.PI / 2) + 0.4;
    m.haste([x, y + 1.42 * s, z], [x + Math.sin(t) * 0.16 * s, y + 1.52 * s, z + Math.cos(t) * 0.16 * s], 0.018 * s, C.metal, { lados: 4 });
  }
  m.prisma({ r: 0.17 * s, rt: 0.08 * s, a: 0.66 * s, lados: 6, cor: C.projetoClaro, x: x + 0.1 * s, y: y + 0.78 * s, z: z + 0.08 * s, rotY: 0.5 });
  m.bloco({ l: 0.2 * s, a: 0.22 * s, p: 0.08 * s, c: 0.02 * s, cor: C.cobre, x: x - 0.1 * s, y: y + 0.95 * s, z: z + 0.1 * s, rotY: -0.6 });
}

/** Balcão do café olhando para +z: armário, tampo, cafeteira com jarra e canecas. */
export function cafe(m, { x, z, y = PISO, rotY = 0, s = 1 }) {
  const P = local(x, z, y, rotY, s);
  m.bloco({ l: 1.4 * s, a: 0.7 * s, p: 0.5 * s, c: 0.03 * s, cor: C.luz, ...P(0, 0, 0), rotY });
  for (const lx of [-0.34, 0.34]) {
    m.bloco({ l: 0.62 * s, a: 0.56 * s, p: 0.02 * s, c: 0, cor: C.parede, ...P(lx, 0.06, 0.25), rotY });
    m.bloco({ l: 0.03 * s, a: 0.16 * s, p: 0.03 * s, c: 0, cor: C.grafite, ...P(lx + (lx < 0 ? 0.25 : -0.25), 0.36, 0.27), rotY });
  }
  m.bloco({ l: 1.5 * s, a: 0.05 * s, p: 0.56 * s, c: 0.015 * s, cor: C.cobre, ...P(0, 0.7, 0), rotY });
  m.bloco({ l: 0.34 * s, a: 0.5 * s, p: 0.32 * s, c: 0.03 * s, cor: C.grafite, ...P(-0.38, 0.75, -0.04), rotY });
  m.bloco({ l: 0.34 * s, a: 0.07 * s, p: 0.12 * s, c: 0, cor: C.grafite, ...P(-0.38, 1.12, 0.14), rotY });
  m.prisma({ r: 0.09 * s, rt: 0.06 * s, a: 0.16 * s, lados: 6, cor: C.projeto, ...P(-0.38, 0.75, 0.13), rotY });
  [C.projetoClaro, C.projeto, C.luz].forEach((cor, i) => m.prisma({ r: 0.06 * s, a: 0.11 * s, lados: 6, cor, ...P(0.05 + i * 0.17, 0.75, 0.08), rotY }));
  m.prisma({ r: 0.1 * s, a: 0.2 * s, lados: 6, cor: C.metal, ...P(0.5, 0.75, -0.12), rotY });
}

/** Pufe: gota sextavada achatada. */
export function pufe(m, { x, z, y = PISO, s = 1, cor = C.projetoClaro }) {
  m.gema({ r: 0.36 * s, det: 0, tipo: "dodeca", cor, x, y: y + 0.24 * s, z, rotY: x, escala: [1, 0.66, 1] });
}

/** Ícone feito de blocos sobre uma tela virada para +z (telão), centrado em (x, y, z). */
export function iconeNaTela(m, icone, { x, y, z, t = 1, cor = C.luz }) {
  const b = (l, a, dx, dy, rotZ = 0) =>
    m.bloco({ l: l * t, a: a * t, p: 0.03, c: 0, cor, x: x + dx * t + ((a * t) / 2) * Math.sin(rotZ), y: y + dy * t - ((a * t) / 2) * Math.cos(rotZ), z, rotZ });
  if (icone === "pedido") {
    b(0.09, 0.28, 0, 0.07);
    b(0.09, 0.09, 0, -0.16);
  } else if (icone === "trabalhando") {
    for (const dx of [-0.17, 0, 0.17]) b(0.1, 0.1, dx, 0);
  } else if (icone === "erro") {
    b(0.08, 0.42, 0, 0, Math.PI / 4);
    b(0.08, 0.42, 0, 0, -Math.PI / 4);
  } else if (icone === "concluido") {
    b(0.08, 0.2, -0.09, -0.04, Math.PI / 4);
    b(0.08, 0.4, 0.07, 0.03, -Math.PI / 5.5);
  }
}

/** Telão de parede virado para +z: moldura escura e tela na cor do estado (ou apagada). */
export function telao(m, { x, y, z, cor, icone }) {
  m.bloco({ l: 1.36, a: 0.86, p: 0.08, c: 0.04, cor: C.grafite, x, y, z });
  if (!cor) return;
  m.bloco({ l: 1.2, a: 0.7, p: 0.06, c: 0.02, cor, x, y: y + 0.08, z: z + 0.025 });
  iconeNaTela(m, icone, { x, y: y + 0.43, z: z + 0.07, t: 1.1 });
}

/**
 * Medidor de esforço da sala: um degrau de colunas sextavadas sobre um banco de madeira, uma coluna
 * por nível que o modelo aceita. As primeiras `nivel` sobem em escada (na cor do modelo, com tampa branca); as
 * outras ficam rentes ao banco. Não informado: todas rentes e um "?" de blocos em pé no meio.
 * Olha para +z local. Devolve a altura do topo.
 */
export function medidorEsforco(m, { x, z, y = PISO, rotY = DIAG, s = 1, esforco, cor = C.projeto }) {
  const n = Math.max(esforco.de, 1);
  const passo = 0.2;
  const L = n * passo + 0.14;
  // Mesmo com mais de cinco níveis, a fileira cabe entre o peitoril e a tela.
  s = Math.min(s, 1.28 / L);
  const P = local(x, z, y, rotY, s);
  m.bloco({ l: L * s, a: 0.1 * s, p: 0.32 * s, c: 0, cor: C.metal, ...P(0, 0, 0), rotY });
  m.bloco({ l: (L - 0.06) * s, a: 0.04 * s, p: 0.26 * s, c: 0, cor: C.cobre, ...P(0, 0.1, 0), rotY });
  for (let i = 0; i < n; i++) {
    const lx = -L / 2 + 0.07 + passo * (i + 0.5);
    const cheia = esforco.informado && i < esforco.nivel;
    if (cheia) {
      const h = 0.2 + (0.7 * (i + 1)) / n;
      m.prisma({ r: 0.085 * s, a: h * s, lados: 6, cor, ...P(lx, 0.14, 0), rotY: rotY + Math.PI / 6 });
      m.prisma({ r: 0.09 * s, rt: 0.06 * s, a: 0.04 * s, lados: 6, cor: C.luz, ...P(lx, 0.14 + h, 0), rotY: rotY + Math.PI / 6 });
    } else {
      m.prisma({ r: 0.085 * s, a: 0.04 * s, lados: 6, cor: C.conves, ...P(lx, 0.14, 0), rotY: rotY + Math.PI / 6 });
    }
  }
  if (!esforco.informado) {
    // Plaquinha branca em pé no banco, com um "?" de blocos escuros.
    m.haste(pt(P(0, 0.14, -0.02)), pt(P(0, 0.34, -0.02)), 0.03 * s, C.grafite, { lados: 4 });
    m.bloco({ l: 0.62 * s, a: 0.74 * s, p: 0.05 * s, c: 0.03 * s, cor: C.luz, ...P(0, 0.3, 0), rotY });
    const b = (l, a, lx, ly) => m.bloco({ l: l * s, a: a * s, p: 0.04 * s, c: 0, cor: C.grafite, ...P(lx, 0.36 + ly, 0.035), rotY });
    b(0.3, 0.09, 0, 0.54);
    b(0.09, 0.16, -0.15, 0.45);
    b(0.09, 0.26, 0.15, 0.37);
    b(0.2, 0.09, 0.07, 0.3);
    b(0.09, 0.12, 0, 0.2);
    b(0.1, 0.09, 0, 0.04);
  }
  return y + 1.04 * s;
}

/**
 * Letreiro da sala: um disco sextavado na cor do modelo, em pé sobre uma haste, de frente para `rotY`.
 * A marca fica na face voltada para a câmera. `giro` (0 a 1) é a volta da troca de modelo:
 * o disco gira meia volta e fica de perfil na metade. `y` é onde a haste apoia e `altura` a distância
 * daí ao centro do disco. Devolve o centro, o raio e a posição da marca.
 */
export function letreiro(m, { x, z, y, altura = 0.8, rotY = DIAG, s = 1, cor, giro = 1 }) {
  const r = 0.46 * s;
  const cy = y + altura;
  m.prisma({ r: 0.04 * s, a: Math.max(0.05, altura - r + 0.06 * s), lados: 4, cor: C.grafite, x, y, z });
  m.prisma({ r: 0.13 * s, rt: 0.06 * s, a: 0.07 * s, lados: 6, cor: C.grafite, x, y, z });
  // O eixo passa pelo meio do aro. Na segunda metade do giro a marca usa a face oposta.
  const frente = rotY + Math.PI * (giro < 0.5 ? giro : giro - 1);
  const meia = 0.035 * s;
  const relevo = 0.015 * s;
  const ponto = (d) => ({ x: x + Math.sin(frente) * d, y: cy, z: z + Math.cos(frente) * d });
  const prisma = { lados: 6, rotY: frente, rotX: Math.PI / 2 };
  m.prisma({ ...prisma, ...ponto(-meia), r: r * 1.12, a: 2 * meia, cor: C.luz });
  for (const inicio of [-meia - relevo, meia]) m.prisma({ ...prisma, ...ponto(inicio), r, a: relevo, cor });
  return { centro: [x, cy, z], raio: r, frente, marca: ponto(meia + relevo + 0.002) };
}

/**
 * Console holográfico / visor tático da tela que o chat tem aberta, sobre pedestal espacial virado para +z local:
 * janela de navegador tática (barra de status, módulos de telemetria) ou datapad vertical ("aparelho").
 */
export function telaAberta(m, { x, z, y = PISO, rotY = DIAG, s = 1, tipo = "navegador" }) {
  const P = local(x, z, y, rotY, s);
  const b = (l, a, p, cor, lx, ly, lz, c = 0) => m.bloco({ l: l * s, a: a * s, p: p * s, c: c * s, cor, ...P(lx, ly, lz), rotY });
  // Pedestal espacial octogonal com coluna metálica e colar emissor.
  m.prisma({ r: 0.32 * s, rt: 0.26 * s, a: 0.07 * s, lados: 8, cor: C.grafite, ...P(0, 0, 0), rotY });
  m.prisma({ r: 0.18 * s, a: 0.05 * s, lados: 8, cor: C.metal, ...P(0, 0.07, 0), rotY });
  m.prisma({ r: 0.07 * s, a: 0.42 * s, lados: 6, cor: C.metal, ...P(0, 0.1, -0.02), rotY });
  m.prisma({ r: 0.11 * s, a: 0.05 * s, lados: 6, cor: C.energia, ...P(0, 0.46, -0.02), rotY });
  if (tipo === "aparelho") {
    b(0.6, 1.06, 0.06, C.metal, 0, 0.48, -0.01, 0.04);
    b(0.54, 1.0, 0.06, C.grafite, 0, 0.51, 0.01, 0.03);
    b(0.46, 0.86, 0.02, C.conves, 0, 0.58, 0.045);
    b(0.46, 0.14, 0.025, C.energia, 0, 1.3, 0.05);
    b(0.34, 0.26, 0.025, C.projeto, 0, 0.98, 0.05);
    for (const [l, ly] of [[0.36, 0.88], [0.26, 0.8]]) b(l, 0.04, 0.025, C.luz, -0.17 + l / 2 - 0.01, ly, 0.05);
    b(0.22, 0.08, 0.025, C.projetoClaro, 0, 0.64, 0.05);
  } else {
    b(1.38, 0.96, 0.06, C.metal, 0, 0.48, -0.01, 0.04);
    b(1.32, 0.9, 0.06, C.grafite, 0, 0.51, 0.01, 0.03);
    b(1.22, 0.8, 0.02, C.conves, 0, 0.56, 0.045);
    b(1.22, 0.13, 0.025, C.laje, 0, 1.23, 0.05);
    for (const [i, cor] of [C.energia, C.projeto, C.luz].entries()) b(0.055, 0.055, 0.03, cor, -0.53 + i * 0.09, 1.27, 0.052);
    b(0.5, 0.36, 0.025, C.projeto, -0.3, 0.78, 0.05);
    for (const [l, ly] of [[0.5, 1.06], [0.4, 0.96], [0.46, 0.86]]) b(l, 0.045, 0.025, C.luz, 0.05 + l / 2, ly, 0.05);
    b(0.26, 0.1, 0.025, C.projetoClaro, 0.18, 0.66, 0.05);
  }
}

/** A mesma ancoragem para a placa, o modelo, a calha e o cabo do rack. */
export function rack(m, dados) {
  reator(m, C, dados);
}

/**
 * Os gomos da bateria: quantos são e qual é o primeiro entre as formas que `medidor` desenha, na ordem
 * (base, miolo, os gomos de baixo para cima, tampa e polo). A prova acha cada gomo desenhado por aqui.
 */
export const GOMOS_DA_BATERIA = { quantos: 6, primeiro: 2 };
/** Inclui o gomo parcialmente aceso, cuja altura é proporcional à fração restante. */
export const gomosAcesos = (cota) => cota > 0 ? Math.ceil(Math.min(1, cota) * GOMOS_DA_BATERIA.quantos) : 0;

export function medidor(m, dados) {
  pilhaDeUso(m, dados, { aro: C.metal, fundo: C.grafite, luz: C.energia, segunda: C.hidroponia, polo: C.energiaClara }, GOMOS_DA_BATERIA.quantos);
}

/**
 * A fileira do fundo de um vão de provedor, em relação ao centro dele: os racks juntos, como um banco (o
 * primeiro e o passo entre eles, em x), a bateria ao lado do último e o galão de reserva no canto.
 * A bateria fica na fileira, e não à frente dos racks: ali ela escondia, na tela, o terceiro rack e o
 * plugue do cabo dele, e a placa do vão da coluna ao lado cobria o pé dela. As medidas são as que cabem
 * entre as placas: a frente da bateria aquém do que a placa da coluna ao lado cobre, e o topo dela abaixo
 * do que cobriria a placa do vão de trás (por isso ela é mais baixa que um rack).
 */
export { FILEIRA_DO_VAO } from "../base/modelos.js";

/** Trocador de calor criogênico da casa de força: gabinete, aletas de dissipação, visor de plasma e tubo de cobre. */
export function climatizador(m, { x, z, y, rotY = 0 }) {
  const P = local(x, z, y, rotY, 1);
  m.bloco({ l: 0.8, a: 1.5, p: 0.55, c: 0.05, cor: C.laje, ...P(0, 0, 0), rotY });
  m.bloco({ l: 0.66, a: 0.42, p: 0.02, c: 0, cor: C.grafite, ...P(0, 1.0, 0.27), rotY });
  for (let i = 0; i < 5; i++) m.bloco({ l: 0.64, a: 0.035, p: 0.06, c: 0, cor: C.metal, ...P(0, 1.04 + i * 0.075, 0.28), rotY, rotX: -0.5 });
  m.bloco({ l: 0.22, a: 0.12, p: 0.02, c: 0, cor: C.energia, ...P(-0.16, 0.8, 0.28), rotY });
  for (let i = 0; i < 3; i++) m.bloco({ l: 0.05, a: 0.05, p: 0.02, c: 0, cor: C.luz, ...P(0.08 + i * 0.09, 0.83, 0.28), rotY });
  for (let i = 0; i < 5; i++) m.bloco({ l: 0.6, a: 0.025, p: 0.02, c: 0, cor: C.grafite, ...P(0, 0.14 + i * 0.09, 0.28), rotY });
  m.prisma({ r: 0.055, a: 1.25, lados: 6, cor: C.cobre, ...P(0.43, 0.12, 0), rotY });
}

/** Dispensador de módulo / suporte de vida (água e O2): gabinete técnico e tanque pressurizado com cintas metálicas. */
export function bebedouro(m, { x, z, y }) {
  m.bloco({ l: 0.62, a: 0.92, p: 0.58, c: 0.04, cor: C.laje, x, y, z });
  m.bloco({ l: 0.46, a: 0.34, p: 0.04, c: 0, cor: C.grafite, x, y: y + 0.46, z: z + 0.28 });
  m.bloco({ l: 0.08, a: 0.08, p: 0.08, c: 0, cor: C.cobre, x, y: y + 0.72, z: z + 0.31 });
  m.bloco({ l: 0.34, a: 0.05, p: 0.03, c: 0, cor: C.projetoClaro, x, y: y + 0.84, z: z + 0.29 });
  // Tanque pressurizado octogonal em cima com cintas de metal e válvula superior.
  m.prisma({ r: 0.27, a: 0.06, lados: 8, cor: C.metal, x, y: y + 0.92, z, rotY: Math.PI / 8 });
  m.prisma({ r: 0.24, a: 0.54, lados: 8, cor: C.hidroponia, x, y: y + 0.98, z, rotY: Math.PI / 8 });
  m.prisma({ r: 0.26, a: 0.05, lados: 8, cor: C.metal, x, y: y + 1.22, z, rotY: Math.PI / 8 });
  m.prisma({ r: 0.26, rt: 0.14, a: 0.12, lados: 8, cor: C.metal, x, y: y + 1.52, z, rotY: Math.PI / 8 });
  m.prisma({ r: 0.07, a: 0.08, lados: 6, cor: C.grafite, x, y: y + 1.64, z });
}

/** Copiadora: corpo chanfrado, tampa escura e bandeja de papel. */
export function copiadora(m, { x, z, y, rotY = 0 }) {
  m.bloco({ l: 0.95, a: 0.75, p: 0.7, c: 0.06, cor: C.luz, x, y, z, rotY });
  m.bloco({ l: 0.9, a: 0.1, p: 0.66, c: 0.03, cor: C.grafite, x, y: y + 0.75, z, rotY });
  m.bloco({ l: 0.5, a: 0.04, p: 0.3, c: 0.01, cor: C.luz, x: x + 0.1, y: y + 0.85, z, rotY });
  m.bloco({ l: 0.3, a: 0.06, p: 0.18, c: 0.02, cor: C.projeto, x: x - 0.25, y: y + 0.85, z: z + 0.15, rotY });
}

export { GALAO } from "../base/modelos.js";
export function galao(m, { x, z, y, rotY = DIAG, creditos = 1 }) {
  return reservaDeReset(m, local(x, z, y, rotY, 1), rotY, creditos, {
    corpo: C.projeto, placa: C.luz, tinta: C.grafite,
  });
}
