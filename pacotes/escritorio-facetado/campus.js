// O campus do Escritório facetado (marco 4): um prédio por ambiente, de pé no lote do tamanho do andar dele,
// com um andar por projeto empilhado e uma janela por sala viva na fachada da frente, acesa na cor do estado;
// pontes pelos vínculos; alarme no telhado com forma própria por tipo; prédio fora de alcance apagado.
// No campus não há gente nem móveis: o andar só se monta quando a câmera entra no prédio.
//
// Cor nunca é o único sinal: a janela de quem precisa de você ganha a bandeirola em triângulo, a de erro o X,
// a de concluído o peitoril; a placa repete cada estado com o sinal e a contagem. O alarme é uma peça própria
// por tipo (pente de memória, chip com pinos, disco, setas de entrada e saída, sirene com o "!").
//
// Medidas em módulos, relativas à âncora do prédio (a origem da planta dos andares dele).

import { montarPassarela } from "../base/pontes.js";
import { acabamento } from "./cobertura.js";
import { modelador } from "./formas.js";
import { C, ESTADO, JARDIM, pessoa } from "./pecas.js";
import { chanfrado, sinal, TINTA } from "./placas.js";

/** Altura de um andar no bloco, e onde a fachada fica (a frente do corpo do prédio). */
export const PREDIO = { peDireito: 3.4, base: 0.5, frente: 5.5, fundo: -9, recuoEsquerda: 2.5, recuoDireita: 1.5 };
/** O x do meio da coluna de salas c e o da janela da fileira f nela (a mesma conta da planta do andar). */
const xDaJanela = (vaga) => -7 + Math.floor(vaga / 2) * 7 + (vaga % 2 ? 1.5 : -1.5);
/** A cor e o feitio da janela de cada estado da sala. */
const JANELA = {
  trabalhando: { cor: ESTADO.trabalhando },
  "precisa-de-voce": { cor: ESTADO.precisaDeVoce, feitio: "bandeirola" },
  erro: { cor: ESTADO.erro, feitio: "x" },
  concluido: { cor: ESTADO.concluido, feitio: "peitoril" },
  dormindo: { cor: C.madeira },
  parado: { cor: C.madeira },
  encerrada: { cor: C.piso },
  apagada: { cor: C.escuro },
};
/** Os sinais da placa, na ordem em que aparecem. */
const NA_PLACA = [
  ["precisa-de-voce", "pedido", ESTADO.precisaDeVoce],
  ["erro", "erro", ESTADO.erro],
  ["trabalhando", "trabalhando", ESTADO.trabalhando],
  ["concluido", "concluido", ESTADO.concluido],
];

/** O corpo do prédio (sem o lote): de onde a onde, e a altura do telhado. */
export function corpoDoPredio(predio) {
  const andares = Math.max(1, predio.andares.length);
  const altura = PREDIO.base + andares * PREDIO.peDireito;
  const topo = altura + (predio.local ? 7.5 : 6.5);
  return { topo, x0: predio.pegada.x0 + PREDIO.recuoEsquerda, x1: predio.pegada.x1 - PREDIO.recuoDireita, z0: PREDIO.fundo, z1: PREDIO.frente, altura };
}

/** Isometric-only facade dressing: shallow trim that stays outside the playable floor. */
function acabamentoIsometrico(m, corpo, pegada, cores, ligado) {
  const { x0, x1, z1 } = corpo;
  const base = ligado ? cores.parede : cores.laje;
  const acento = ligado ? C.madeira : cores.laje;
  // Corner pilasters catch the diagonal light and make the building silhouette readable at default zoom.
  for (const x of [x0 + 0.18, x1 - 0.18]) {
    m.bloco({ l: 0.28, a: corpo.altura - 0.22, p: 0.24, c: 0.04, cor: acento, x, y: 0.24, z: z1 + 0.16 });
    m.bloco({ l: 0.46, a: 0.14, p: 0.34, c: 0.03, cor: base, x, y: 0.3, z: z1 + 0.3 });
  }
  // A tactile arrival apron: two inset bands on the lot, deliberately below every collision surface.
  const front = pegada.z1 - 0.65;
  m.bloco({ l: pegada.x1 - pegada.x0 - 1.2, a: 0.025, p: 0.16, c: 0.02, cor: C.branco, x: (pegada.x0 + pegada.x1) / 2, y: 0.13, z: front });
  m.bloco({ l: 0.16, a: 0.028, p: pegada.z1 - pegada.z0 - 1.1, c: 0.02, cor: acento, x: pegada.x1 - 0.62, y: 0.13, z: (pegada.z0 + pegada.z1) / 2 });
  // Small planters sit on the apron edge, not in the doorway or on a room footprint.
  for (const x of [pegada.x0 + 1.05, pegada.x1 - 1.05]) {
    m.bloco({ l: 0.72, a: 0.24, p: 0.72, c: 0.08, cor: acento, x, y: 0.13, z: pegada.z1 - 0.68 });
    m.gema({ r: 0.28, tipo: "dodeca", cor: ligado ? C.planta : cores.laje, x, y: 0.48, z: pegada.z1 - 0.68, escala: [1, 0.85, 1] });
  }
}

/**
 * Um prédio do campus. `cores`: { laje, parede } da paleta do ambiente dele. `placa`: { altura, linhas }, a placa
 * de pé sobre o canto da frente (o nome, as linhas de texto e a contagem por estado). Devolve { grupo, itens },
 * cada item com a assinatura e a caixa (relativa à âncora) para o recorte.
 */
export function montarPredio(kit, predio, { cores, placa: dePlaca, grupo }) {
  const m = modelador(kit.pincel());
  const itens = [];
  const caixaDe = (i0) => caixaDasPartes(m.p.partes(i0));
  const { pegada } = predio;
  const corpo = corpoDoPredio(predio);
  const apagado = !predio.alcancavel;
  const parede = apagado ? cores.laje : cores.parede;

  // O lote e o corpo, os frisos entre andares e o telhado.
  let i0 = m.p.marca();
  m.bloco({ l: pegada.x1 - pegada.x0, a: 0.12, p: pegada.z1 - pegada.z0, c: 0, cor: C.piso, x: (pegada.x0 + pegada.x1) / 2, y: 0, z: (pegada.z0 + pegada.z1) / 2 });
  const [cx, cz, l, p] = [(corpo.x0 + corpo.x1) / 2, (corpo.z0 + corpo.z1) / 2, corpo.x1 - corpo.x0, corpo.z1 - corpo.z0];
  m.bloco({ l, a: corpo.altura, p, c: 0.2, cor: parede, x: cx, y: 0.12, z: cz });
  const andares = Math.max(1, predio.andares.length);
  for (let i = 1; i < andares; i++) m.bloco({ l: l + 0.3, a: 0.16, p: p + 0.3, c: 0.04, cor: cores.laje, x: cx, y: 0.12 + PREDIO.base + i * PREDIO.peDireito - 0.08, z: cz });
  m.bloco({ l: l + 0.4, a: 0.32, p: p + 0.4, c: 0.08, cor: cores.laje, x: cx, y: 0.12 + corpo.altura, z: cz });
  acabamento(m, predio, corpo, cores, andares, PREDIO.peDireito);
  // Include the facade in the existing body batch so each face is drawn once.
  acabamentoIsometrico(m, corpo, pegada, cores, !apagado);
  itens.push({ chave: `predio:${predio.id}:corpo`, assinatura: JSON.stringify([pegada, corpo, parede, cores.laje, andares, apagado, predio.local]), caixa: caixaDe(i0) });

  // As janelas: um andar por projeto, de baixo para cima; uma por vaga de sala (2 por coluna), acesa pela sala.
  i0 = m.p.marca();
  const janelas = [];
  const fileiras = predio.lidas ? predio.andares : [{ janelas: [] }];
  fileiras.forEach((andar, i) => {
    const y = 0.12 + PREDIO.base + i * PREDIO.peDireito + 0.7;
    const porVaga = new Map(andar.janelas.map((j) => [j.vaga, j]));
    for (let vaga = 0; vaga < predio.colunas * 2; vaga++) {
      const j = porVaga.get(vaga);
      // Sem leitura das conversas: as luzes de quem está lá dentro, sem estado (nunca um andar que pareça vazio).
      const estado = apagado ? "apagada" : j ? j.estado : predio.lidas ? null : "parado";
      const tipo = JANELA[estado] ?? { cor: C.escuro };
      const x = xDaJanela(vaga);
      // Uma moldura recuada dá profundidade sem tingir os quatro
      // sinais. O caixilho não ocupa o espaço do X nem da bandeira.
      const frente = corpo.z1;
      m.bloco({ l: 2.76, a: 2.14, p: .13, c: 0, cor: C.escuro, x, y: y - .17, z: frente + .065 });
      m.bloco({ l: 2.4, a: 1.8, p: .065, c: 0, cor: estado ? tipo.cor : C.escuro, x, y, z: frente + .1625 });
      if (!tipo.feitio) m.bloco({ l: 2.69, a: .16, p: .47, c: 0, cor: apagado ? C.escuro : C.branco, x, y: y + 1.935, z: frente + .235 });
      if (tipo.feitio === "bandeirola") m.prisma({ r: 0.75, a: 0.18, lados: 3, cor: ESTADO.precisaDeVoce, x, y: y + 2.25, z: corpo.z1 + 0.22, rotX: Math.PI / 2, rotZ: Math.PI });
      if (tipo.feitio === "x") for (const g of [-1, 1]) m.bloco({ l: 2.0, a: 0.26, p: 0.08, c: 0, cor: C.escuro, x, y: y + 0.77, z: corpo.z1 + 0.239, rotZ: g * 0.72 });
      if (tipo.feitio === "peitoril") m.bloco({ l: 2.8, a: 0.24, p: 0.5, c: 0, cor: ESTADO.concluido, x, y: y - 0.37, z: corpo.z1 + 0.25 });
      if (j) janelas.push({ sala: j.sala, estado: j.estado, x, y, z: corpo.z1 });
    }
  });
  itens.push({ chave: `predio:${predio.id}:janelas`, assinatura: JSON.stringify([predio.lidas, apagado, predio.colunas, fileiras.map((f) => f.janelas.map((j) => [j.vaga, j.estado]))]), caixa: caixaDe(i0) });

  // O alarme no telhado, uma peça por tipo.
  if (predio.alarme) {
    i0 = m.p.marca();
    alarme(m, predio.alarme, { x: corpo.x0 + 5, y: 0.12 + corpo.altura + 0.32, z: (corpo.z0 + corpo.z1) / 2 }, 1.6);
    itens.push({ chave: `predio:${predio.id}:alarme`, assinatura: predio.alarme, caixa: caixaDe(i0) });
  }

  const malha = m.p.malha();
  malha.userData.predio = predio.id;
  grupo.add(malha);

  // A placa, de pé sobre o canto da frente à esquerda, acima do telhado.
  const s = placaDoPredio(kit, { nome: predio.nome, linhas: dePlaca.linhas, contagem: dePlaca.contagem === false ? [] : contagemDaPlaca(predio), altura: dePlaca.altura, apagado });
  // O lugar vem de `arrumarPlacas` (o primeiro livre); sem ele, à esquerda do prédio na tela, na altura do telhado.
  const [px, py, pz] = dePlaca.posicao ?? lugaresDaPlacaDoPredio(predio, s.scale.x, s.scale.y)[0];
  s.position.set(px, py, pz);
  s.userData.placaDoPredio = predio.id;
  grupo.add(s);
  itens.push({ chave: `predio:${predio.id}:placa`, assinatura: s.userData.rotulo, caixa: caixaDoSprite(s) });
  return { itens, janelas, corpo, placa: s };
}

/** A peça do alarme de cada tipo, sobre um pedestal escuro: a forma diz o tipo; a cor é a de erro. */
function alarme(m0, tipo, { x: cx, y: cy, z: cz }, k = 1) {
  const E = ESTADO.erro;
  // Tudo em escala k em volta do centro (x, z) e a partir da base y.
  const m = escalado(m0, cx, cy, cz, k);
  const [x, y, z] = [cx, cy, cz];
  m.bloco({ l: 3, a: 0.3, p: 3, c: 0.08, cor: C.escuro, x, y, z });
  const y0 = y + 0.3;
  if (tipo === "memoria") {
    // Pente de memória de pé: a placa comprida com o entalhe e os chips.
    m.bloco({ l: 2.6, a: 1.1, p: 0.2, c: 0.02, cor: E, x, y: y0, z });
    m.bloco({ l: 0.22, a: 0.3, p: 0.24, c: 0, cor: C.escuro, x: x + 0.3, y: y0, z });
    for (const dx of [-0.9, -0.3, 0.6, 1.0]) m.bloco({ l: 0.38, a: 0.46, p: 0.12, c: 0, cor: C.escuro, x: x + dx, y: y0 + 0.38, z: z + 0.15 });
  } else if (tipo === "cpu") {
    // Chip quadrado com pinos nos quatro lados.
    m.bloco({ l: 1.7, a: 0.36, p: 1.7, c: 0.04, cor: E, x, y: y0 + 0.2, z });
    m.bloco({ l: 0.9, a: 0.1, p: 0.9, c: 0, cor: C.branco, x, y: y0 + 0.56, z });
    for (const k of [-0.55, 0, 0.55]) {
      for (const [dx, dz, rot] of [[1.05, k, 0], [-1.05, k, 0], [k, 1.05, Math.PI / 2], [k, -1.05, Math.PI / 2]]) m.bloco({ l: 0.5, a: 0.12, p: 0.16, c: 0, cor: C.escuro, x: x + dx, y: y0 + 0.28, z: z + dz, rotY: rot });
    }
  } else if (tipo === "disco") {
    // Disco: o prato baixo com o eixo no meio.
    m.prisma({ r: 1.3, a: 0.42, lados: 12, cor: E, x, y: y0, z });
    m.prisma({ r: 0.35, a: 0.2, lados: 8, cor: C.branco, x, y: y0 + 0.42, z });
    m.bloco({ l: 1.1, a: 0.12, p: 0.2, c: 0, cor: C.escuro, x: x + 0.6, y: y0 + 0.44, z: z + 0.5, rotY: 0.6 });
  } else if (tipo === "es") {
    // Entrada e saída: uma seta para cima e uma para baixo, lado a lado.
    for (const [dx, sobe] of [[-0.5, true], [0.5, false]]) {
      m.bloco({ l: 0.34, a: 0.9, p: 0.34, c: 0, cor: E, x: x + dx, y: y0 + (sobe ? 0 : 0.55), z });
      m.prisma({ r: 0.55, rt: 0.01, a: 0.55, lados: 4, cor: E, x: x + dx, y: sobe ? y0 + 0.9 : y0 + 0.55, z, rotY: Math.PI / 4, rotX: sobe ? 0 : Math.PI });
    }
  } else {
    // Vários: a sirene (cúpula sobre a base) com o "!" na frente.
    m.prisma({ r: 0.9, a: 0.3, lados: 8, cor: C.escuro, x, y: y0, z });
    m.gema({ r: 0.75, det: 0, cor: E, x, y: y0 + 0.85, z, escala: [1, 0.9, 1] });
    m.bloco({ l: 0.22, a: 0.5, p: 0.1, c: 0, cor: C.branco, x, y: y0 + 0.75, z: z + 0.72 });
    m.bloco({ l: 0.22, a: 0.18, p: 0.1, c: 0, cor: C.branco, x, y: y0 + 0.45, z: z + 0.72 });
  }
}

/** Um modelador que desenha em escala k em volta de (cx, cy, cz): medidas e posições escalam juntas. */
function escalado(m, cx, cy, cz, k) {
  const pos = (o) => ({ ...o, x: cx + ((o.x ?? cx) - cx) * k, y: cy + ((o.y ?? cy) - cy) * k, z: cz + ((o.z ?? cz) - cz) * k });
  const med = (o, chaves) => Object.fromEntries(Object.entries(o).map(([c, v]) => [c, chaves.includes(c) ? v * k : v]));
  return {
    bloco: (o) => m.bloco(pos(med(o, ["l", "a", "p", "c"]))),
    prisma: (o) => m.prisma(pos(med(o, ["r", "rt", "a"]))),
    gema: (o) => m.gema(pos(med(o, ["r"]))),
  };
}

/** Monta a ligação no sistema de coordenadas local do campus. */
export function montarPonte(kit, ponte, { altura, placa: dePlaca, grupo, origem = [0, 0] }) {
  const m = modelador(kit.pincel());
  const [ox, oz] = origem;
  const pts = ponte.pontos.map(([x, z]) => [x - ox, z - oz]);
  const maior = montarPassarela(m, pts, { altura, largura: ponte.largura, quebrada: ponte.quebrada }, {
    escuro: C.escuro, estrutura: JARDIM[0], painel: C.piso, piso: C.praca,
    guia: JARDIM[3], farol: C.branco, friso: C.madeira,
  });
  const malha = m.p.malha();
  malha.userData.ponte = ponte.id;
  grupo.add(malha);
  const caixa = caixaDasPartes(m.p.partes(0));
  // A placa no lugar que `arrumarPlacas` achou livre; sem ele, no meio do trecho mais comprido.
  const s = placaDaPonte(kit, { texto: dePlaca.texto, altura: dePlaca.altura, quebrada: ponte.quebrada });
  const [px, py, pz] = dePlaca.posicao ? [dePlaca.posicao[0] - ox, dePlaca.posicao[1], dePlaca.posicao[2] - oz] : [(pts[maior][0] + pts[maior + 1][0]) / 2, altura + 0.8 + s.scale.y / 2, (pts[maior][1] + pts[maior + 1][1]) / 2];
  s.position.set(px, py, pz);
  s.userData.placaDaPonte = ponte.id;
  grupo.add(s);
  return { itens: [{ chave: ponte.id, assinatura: JSON.stringify([ponte.pontos, ponte.quebrada]), caixa }, { chave: `${ponte.id}:placa`, assinatura: s.userData.rotulo, caixa: caixaDoSprite(s) }], placa: s, pontos: pts, altura };
}

const comprimento = (a, b) => Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]);

/**
 * O foco do teclado: quatro cantoneiras em L no chão em volta do retângulo, brancas sobre uma borda escura
 * (forma, não só cor: lê-se em qualquer fundo), e um poste em cada canto até a `altura`. Uma malha só.
 */
export function montarFoco(kit, { x0, x1, z0, z1, y = 0.05, altura = 0 }) {
  const m = modelador(kit.pincel());
  const lado = Math.min(x1 - x0, z1 - z0);
  const braco = Math.max(0.8, lado * 0.28);
  const t = Math.max(0.18, lado * 0.035);
  for (const [cx, sx] of [[x0, 1], [x1, -1]]) {
    for (const [cz, sz] of [[z0, 1], [z1, -1]]) {
      for (const [cor, folga, h] of [[C.escuro, t * 0.5, 0.08], [C.branco, 0, 0.14]]) {
        m.bloco({ l: braco + folga * 2, a: h, p: t + folga * 2, c: 0, cor, x: cx + (sx * braco) / 2, y, z: cz });
        m.bloco({ l: t + folga * 2, a: h, p: braco + folga * 2, c: 0, cor, x: cx, y, z: cz + (sz * braco) / 2 });
      }
      if (altura > 0) {
        m.bloco({ l: t * 1.6, a: altura, p: t * 1.6, c: 0, cor: C.escuro, x: cx, y, z: cz });
        m.bloco({ l: t, a: altura + 0.1, p: t, c: 0, cor: C.branco, x: cx, y, z: cz });
      }
    }
  }
  const malha = m.p.malha();
  malha.userData.foco = true;
  return { malha, caixa: caixaDasPartes(m.p.partes(0)) };
}

/** A placa de pé do prédio: o nome, as linhas de texto e, embaixo, cada estado com o sinal e a contagem. */
const F1 = "800 46px system-ui, sans-serif";
const F2 = "700 34px system-ui, sans-serif";
const FP = "700 38px system-ui, sans-serif";
let medida = null;
const medir = (fonte, texto) => {
  medida ??= document.createElement("canvas").getContext("2d");
  medida.font = fonte;
  return medida.measureText(texto).width;
};
/** O tamanho da placa do prédio em pixels da textura e no mundo (l × a), sem desenhá-la. */
export function tamanhoDaPlacaDoPredio({ nome, linhas = [], contagem = [], altura = 3 }) {
  let largura = medir(F1, nome);
  for (const l of linhas) largura = Math.max(largura, medir(F2, l));
  largura = Math.max(largura, contagem.reduce((n, c) => n + 64 + medir(F2, String(c.n)) + 22, 0));
  const alturaPx = 24 + 58 + linhas.length * 44 + (contagem.length ? 60 : 0) + 18;
  const larguraPx = Math.ceil((Math.ceil(largura) + 48) / 16) * 16;
  const alturaArredondada = Math.ceil(alturaPx / 16) * 16;
  const a = (altura * alturaArredondada) / 200;
  return { larguraPx, alturaPx: alturaArredondada, l: (a * larguraPx) / alturaArredondada, a };
}
/** O tamanho da placa da ponte no mundo (l × a). */
export function tamanhoDaPlacaDaPonte({ texto, altura = 1.6 }) {
  const larguraPx = Math.ceil((medir(FP, texto) + 48) / 16) * 16;
  return { larguraPx, alturaPx: 80, l: (altura * larguraPx) / 80, a: altura };
}

export function placaDoPredio(kit, { nome, linhas = [], contagem = [], altura = 3, apagado = false }) {
  const f1 = F1;
  const f2 = F2;
  const { larguraPx, alturaPx: alturaArredondada } = tamanhoDaPlacaDoPredio({ nome, linhas, contagem, altura });
  const rotulo = [nome, ...linhas, ...contagem.map((c) => `${c.icone} ${c.n}`)].join(" · ");
  const s = kit.sprite(
    (ctx, l, a) => {
      chanfrado(ctx, 3, 3, l - 6, a - 6, 18);
      ctx.fillStyle = C.branco;
      ctx.fill();
      ctx.strokeStyle = apagado ? TINTA.fraca : C.escuro;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = C.escuro;
      ctx.font = f1;
      ctx.fillText(nome, 24, 24 + 26);
      ctx.font = f2;
      ctx.fillStyle = apagado ? TINTA.fraca : C.escuro;
      linhas.forEach((t, i) => ctx.fillText(t, 24, 24 + 58 + i * 44 + 18));
      let x = 24;
      const y = 24 + 58 + linhas.length * 44 + 28;
      ctx.font = f2;
      for (const c of contagem) {
        sinal(ctx, c.icone, x + 24, y, 22, c.cor);
        ctx.fillStyle = C.escuro;
        ctx.fillText(String(c.n), x + 54, y + 2);
        x += 64 + medir(F2, String(c.n)) + 22;
      }
    },
    { tamanho: (altura * alturaArredondada) / 200, larguraPx, alturaPx: alturaArredondada },
  );
  s.userData.rotulo = rotulo;
  return s;
}

/** A placa da ponte: uma linha (o acesso e o prazo, ou o motivo de estar fora de alcance). */
export function placaDaPonte(kit, { texto, altura = 1.6, quebrada = false }) {
  const fonte = FP;
  const { larguraPx } = tamanhoDaPlacaDaPonte({ texto, altura });
  const s = kit.sprite(
    (ctx, l, a) => {
      chanfrado(ctx, 3, 3, l - 6, a - 6, 14);
      ctx.fillStyle = C.branco;
      ctx.fill();
      ctx.strokeStyle = quebrada ? TINTA.fraca : C.madeira;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.fillStyle = C.escuro;
      ctx.font = fonte;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(texto, 24, a / 2 + 2);
    },
    { tamanho: altura, larguraPx, alturaPx: 80 },
  );
  s.userData.rotulo = texto;
  return s;
}

function caixaDasPartes(partes) {
  const c = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const pontos of partes) for (const [x, y, z] of pontos) [c[0], c[1], c[2], c[3], c[4], c[5]] = [Math.min(c[0], x), Math.min(c[1], y), Math.min(c[2], z), Math.max(c[3], x), Math.max(c[4], y), Math.max(c[5], z)];
  return c[0] === Infinity ? null : c;
}
/** Caixa de um sprite de pé (o retângulo que ele cobre, largo para os dois lados em x e z). */
/** A contagem por estado que a placa do prédio mostra (só de prédio lido e ao alcance). */
function contagemDaPlaca(predio) {
  return predio.lidas && predio.alcancavel ? NA_PLACA.map(([estado, icone, cor]) => ({ icone, cor, n: predio.contagem[estado] ?? 0 })).filter((c) => c.n) : [];
}
const ISO_H = Math.SQRT2;
const ISO_V = Math.sqrt(6);
const paraTela = (x, y, z) => [(x - z) / ISO_H, (2 * y - x - z) / ISO_V];
/** Converte coordenadas da tela isométrica (h, v) numa posição 3D (x, y, z) na altura y dada. */
const deTela = (h, v, y) => {
  const soma = 2 * y - v * ISO_V;
  const dif = h * ISO_H;
  return [(soma + dif) / 2, y, (soma - dif) / 2];
};
/** Retângulo [h0, h1, v0, v1] de uma caixa 3D na tela isométrica, com folga. */
const retanguloDaCaixa = (x0, y0, z0, x1, y1, z1, folga = 0.4) => [
  (x0 - z1) / ISO_H - folga,
  (x1 - z0) / ISO_H + folga,
  (2 * y0 - x1 - z1) / ISO_V - folga,
  (2 * y1 - x0 - z0) / ISO_V + folga,
];

/**
 * Onde a placa de um prédio pode ficar (relativo à âncora), sempre fora do retângulo projetado do próprio corpo
 * do prédio: à esquerda da fachada; acima do telhado (esquerda e direita); embaixo da frente; à direita.
 */
function lugaresDaPlacaDoPredio(predio, l, a, alto = false) {
  const corpo = corpoDoPredio(predio);
  const [h0, h1, v0, v1] = retanguloDaCaixa(corpo.x0, 0.12, corpo.z0, corpo.x1, 0.12 + corpo.altura + 0.35, corpo.z1, 0);
  const hm = (h0 + h1) / 2;
  const vm = (v0 + v1) / 2;
  // Altura acima do telhado para o teste de profundidade não cortar a placa no chão nem na laje vizinha.
  const y = 0.12 + corpo.altura + 2.5;
  const folga = 1.4;
  const perto = [
    deTela(h0 - l / 2 - folga, vm, y),
    deTela(h0 + l * 0.35, v1 + a / 2 + folga, y),
    deTela(h1 - l * 0.35, v1 + a / 2 + folga, y),
    deTela(hm, v0 - a / 2 - folga, y),
    deTela(h1 + l / 2 + folga, vm, y),
  ];
  if (!alto) {
    // No campus, ponha o nome junto à ponta externa do prédio. Tente deslizar pela
    // lateral antes de empilhar placas acima das outras e afastar a câmera.
    const direita = predio.vaga % 2 === 1;
    const ponta = direita ? h1 + l / 2 + folga : h0 - l / 2 - folga;
    const base = direita ? v0 + a / 2 : v1 - a / 2;
    const laterais = [0, 0.5, -0.5, 1, -1, 1.5, -1.5].map((k) => deTela(ponta, base + k * a, y));
    return [...laterais, ...perto];
  }
  // Campus apertado (tela estreita): acima e abaixo do prédio, um degrau de placa por vez.
  return [1, 2, 3, 4, 5, 6].flatMap((k) => [
    deTela(h0 + l * 0.35, v1 + a / 2 + folga + k * a * 1.15, y),
    deTela(h1 - l * 0.35, v1 + a / 2 + folga + k * a * 1.15, y),
    deTela(h0 - l / 2 - folga, vm + k * a * 1.15, y),
    deTela(hm, v0 - a / 2 - folga - k * a * 1.15, y),
  ]);
}
/** O retângulo [h0, h1, v0, v1] de uma placa de l × a centrada em (x, y, z), na tela isométrica, em unidades do mundo. */
export function retanguloNaTela(x, y, z, l, a, folga = 0.6) {
  const h = (x - z) / ISO_H;
  const v = (2 * y - x - z) / ISO_V;
  return [h - l / 2 - folga, h + l / 2 + folga, v - a / 2 - folga, v + a / 2 + folga];
}
export const retanguloDaPlaca = (s, x = s.position.x, y = s.position.y, z = s.position.z) => retanguloNaTela(x, y, z, s.scale.x, s.scale.y);
const cobre = (r, o) => r[0] < o[1] && o[0] < r[1] && r[2] < o[3] && o[2] < r[3];

/**
 * Arruma as placas do campus para nenhuma cobrir outra nem um alarme, e (sempre que houver espaço) sem cobrir
 * fachadas de prédio nem o tabuleiro/viajante das pontes. Cada prédio tenta as suas formas, da mais completa à
 * mais curta; cada ponte posiciona a placa deslocada acima do viajante ou abaixo do tabuleiro. Devolve, por id,
 * a forma escolhida (`linhas`, `contagem`) e a `posicao` (relativa à âncora do prédio; a da ponte, ao campus).
 */
export function arrumarPlacas({ predios, pontes, altura, alturaDaPonte, alturaDoTabuleiro = 2.6 }) {
  const ocupados = [];
  const evitar = [];
  const saida = new Map();
  for (const p of predios) {
    const corpo = corpoDoPredio(p);
    const [ax, az] = p.ancora;
    if (p.alarme) ocupados.push(retanguloNaTela(ax + corpo.x0 + 5, 0.12 + corpo.altura + 2.4, az + (corpo.z0 + corpo.z1) / 2, 5.4, 4.6, 0.2));
    // Fatias do corpo do prédio (fachada, janelas e telhado): as placas evitam cobrir janelas e andaimes.
    const passo = Math.max(4, (corpo.x1 - corpo.x0) / Math.max(1, Math.ceil((corpo.x1 - corpo.x0) / 6)));
    for (let x = corpo.x0; x < corpo.x1 - 0.01; x += passo) {
      const xb = Math.min(corpo.x1, x + passo);
      evitar.push(retanguloDaCaixa(ax + x, 0.12, az + corpo.z0, ax + xb, corpo.topo, az + corpo.z1, 0.5));
    }
  }
  // Faixa de cada ponte com a altura do viajante carregando a caixa: placas evitam cobrir o tabuleiro e quem anda.
  for (const ponte of pontes) {
    const pts = ponte.pontos;
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      const comp = comprimento(a, b);
      const passos = Math.max(1, Math.ceil(comp / 3));
      for (let k = 0; k < passos; k++) {
        const t0 = k / passos;
        const t1 = (k + 1) / passos;
        const [x0, z0] = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
        const [x1, z1] = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
        evitar.push(retanguloDaCaixa(Math.min(x0, x1) - 1.2, alturaDoTabuleiro - 0.3, Math.min(z0, z1) - 1.2, Math.max(x0, x1) + 1.2, alturaDoTabuleiro + 4.4, Math.max(z0, z1) + 1.2, 0.5));
      }
    }
  }
  const livreDe = (r, lista) => !lista.some((o) => cobre(r, o));

  // As pontes primeiro: a placa delas fica junto ao caminho, deslocada para baixo do tabuleiro ou acima do viajante.
  for (const ponte of pontes) {
    const pts = ponte.pontos;
    const t = tamanhoDaPlacaDaPonte({ texto: ponte.textoDaPlaca, altura: alturaDaPonte });
    let maior = 0;
    for (let i = 1; i < pts.length - 1; i++) if (comprimento(pts[i], pts[i + 1]) > comprimento(pts[maior], pts[maior + 1])) maior = i;
    const trechos = [maior, ...pts.slice(1).map((_, i) => i).filter((i) => i !== maior)];
    const yPlaca = alturaDoTabuleiro + 4.8;
    // Deslocamento vertical na tela para limpar o tabuleiro (abaixo) ou o viajante inteiro (acima).
    const dvBaixo = -(t.a / 2 + 1.5);
    const dvCima = (2 * 4.4) / ISO_V + t.a / 2 + 1.2;
    const bases = trechos.flatMap((i) =>
      [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9].flatMap((k) => {
        const [bx, bz] = [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k];
        const [hb, vb] = paraTela(bx, alturaDoTabuleiro, bz);
        return [
          [hb, vb + dvBaixo],
          [hb, vb + dvCima],
          [hb + t.l * 0.35, vb + dvBaixo],
          [hb - t.l * 0.35, vb + dvBaixo],
          [hb + t.l * 0.35, vb + dvCima],
          [hb - t.l * 0.35, vb + dvCima],
        ];
      }),
    );
    let lugar = null;
    const degrau = Math.max(1, t.a * 0.6);
    for (const respeitarEvitar of [true, false]) {
      for (let s = 0; s <= 24 && !lugar; s++) {
        const offsets = s === 0 ? [0] : [-s * degrau, s * degrau];
        for (const dv of offsets) {
          const achado = bases.find(([h, v]) => {
            const pos = deTela(h, v + dv, yPlaca);
            const r = retanguloNaTela(pos[0], pos[1], pos[2], t.l, t.a);
            return livreDe(r, ocupados) && (!respeitarEvitar || livreDe(r, evitar));
          });
          if (achado) {
            lugar = deTela(achado[0], achado[1] + dv, yPlaca);
            break;
          }
        }
      }
      if (lugar) break;
    }
    const livre = Boolean(lugar);
    lugar ??= deTela(bases[0][0], bases[0][1], yPlaca);
    ocupados.push(retanguloNaTela(lugar[0], lugar[1], lugar[2], t.l, t.a));
    saida.set(ponte.id, { posicao: lugar.map((n) => Math.round(n * 100) / 100), livre });
  }
  for (const p of predios) {
    const [ax, az] = p.ancora;
    const contagem = contagemDaPlaca(p);
    let escolha = null;
    let ultima = null;
    // Primeiro evitando outras placas E fachadas/pontes; só em campus muito apertado (412 px) aceita cruzar fachada/ponte.
    for (const respeitarEvitar of [true, false]) {
      for (const alto of [false, true]) {
        for (const forma of p.formas) {
          const t = tamanhoDaPlacaDoPredio({ nome: p.nome, linhas: forma.linhas, contagem: forma.contagem ? contagem : [], altura });
          for (const pos of lugaresDaPlacaDoPredio(p, t.l, t.a, alto)) {
            const r = retanguloNaTela(ax + pos[0], pos[1], az + pos[2], t.l, t.a);
            if (livreDe(r, ocupados) && (!respeitarEvitar || livreDe(r, evitar))) {
              escolha = { ...forma, posicao: pos, r };
              break;
            }
          }
          if (escolha) break;
          if (!alto && !ultima) {
            const pos = lugaresDaPlacaDoPredio(p, t.l, t.a)[0];
            ultima = { ...forma, posicao: pos, r: retanguloNaTela(ax + pos[0], pos[1], az + pos[2], t.l, t.a) };
          }
        }
        if (escolha) break;
      }
      if (escolha) break;
    }
    escolha ??= ultima;
    if (!escolha) continue;
    ocupados.push(escolha.r);
    saida.set(p.id, { linhas: escolha.linhas, contagem: escolha.contagem, posicao: escolha.posicao.map((n) => Math.round(n * 100) / 100), livre: escolha !== ultima });
  }
  return saida;
}
function caixaDoSprite(s) {
  const [x, y, z] = [s.position.x, s.position.y, s.position.z];
  const [l, a] = [s.scale.x / 2, s.scale.y / 2];
  return [x - l, y - a * 1.3, z - l, x + l, y + a * 1.3, z + l];
}

/**
 * Os andaimes da atualização (cena 5): canos de pé na frente e nos lados do corpo, tábuas a cada andar e as
 * diagonais, numa malha só com a base em y = 0 (sobem e descem pela escala em y, só transformação).
 * Relativo à âncora do prédio. Devolve a malha e a caixa.
 */
export function montarAndaime(kit, predio) {
  const m = modelador(kit.pincel());
  const corpo = corpoDoPredio(predio);
  const alto = corpo.altura + 1.2;
  const fora = 0.9;
  const [x0, x1, z0, z1] = [corpo.x0 - fora, corpo.x1 + fora, corpo.z0 - fora, corpo.z1 + fora];
  const cano = C.escuro;
  const tabua = C.madeira;
  // Na frente: um cano a cada 7 módulos; nos lados, nos cantos e no meio.
  const naFrente = [];
  for (let x = x0; x <= x1 + 0.01; x += Math.max(4, (x1 - x0) / Math.max(1, Math.round((x1 - x0) / 7)))) naFrente.push(x);
  for (const x of naFrente) m.bloco({ l: 0.22, a: alto, p: 0.22, c: 0, cor: cano, x, y: 0, z: z1 });
  for (const z of [z0, (z0 + z1) / 2]) for (const x of [x0, x1]) m.bloco({ l: 0.22, a: alto, p: 0.22, c: 0, cor: cano, x, y: 0, z });
  // Tábuas e travessas a cada andar, e uma diagonal por vão da frente.
  for (let y = 1.6; y < alto; y += PREDIO.peDireito) {
    m.bloco({ l: x1 - x0, a: 0.14, p: 0.7, c: 0, cor: tabua, x: (x0 + x1) / 2, y, z: z1 + 0.15 });
    for (const x of [x0, x1]) m.bloco({ l: 0.7, a: 0.14, p: z1 - z0, c: 0, cor: tabua, x, y, z: (z0 + z1) / 2 });
    m.bloco({ l: x1 - x0, a: 0.12, p: 0.12, c: 0, cor: cano, x: (x0 + x1) / 2, y: y + 1.1, z: z1 + 0.35 });
  }
  for (let i = 1; i < naFrente.length; i += 2) {
    const [a, b] = [naFrente[i - 1], naFrente[i]];
    const comp = Math.hypot(b - a, Math.min(alto, PREDIO.peDireito * 1.5));
    m.bloco({ l: comp, a: 0.1, p: 0.1, c: 0, cor: cano, x: (a + b) / 2, y: 0.6, z: z1 + 0.3, rotZ: Math.atan2(Math.min(alto, PREDIO.peDireito * 1.5), b - a) });
  }
  const malha = m.p.malha();
  malha.userData.andaime = predio.id;
  return { malha, caixa: [x0 - 0.3, 0, z0 - 0.3, x1 + 0.3, alto + 0.2, z1 + 0.8] };
}

/** Quem atravessa a ponte (cena 1): a figura simplificada carregando a caixa, na escala do campus. */
export function malhaDoViajante(kit, { escala = 1.38, roupa = C.projeto } = {}) {
  const m = modelador(kit.pincel());
  pessoa(m, { x: 0, z: 0, y: 0, rotY: 0, s: escala, roupa, pose: "carregando", simples: true });
  const malha = m.p.malha();
  malha.userData.viajante = true;
  return malha;
}
