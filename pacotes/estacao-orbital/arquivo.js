// O arquivo do andar (marco 4): o porão do prédio, aberto em corte na frente do andar, à esquerda da praça.
// Cada sala arquivada é uma caixa de arquivo numa estante; a placa diz quantas são (todas, também as que não
// cabem na estante). A caixa de cada sala tem lugar fixo na estante (pela ordem dos ids), e a sala que acorda
// sai do porão: a caixa sobe e vai até a vaga dela, só por transformação.
//
// Medidas em módulos, no mundo do andar (a mesma origem da planta).

import { modelador } from "./formas.js";
import { C } from "./pecas.js";
import { chanfrado } from "./placas.js";

/** O porão: de onde a onde no chão, a profundidade e quantas caixas cabem na estante (o resto só conta). */
export const PORAO = { x0: -9.6, x1: -3.4, z0: 6.2, z1: 10.8, fundo: 2.4, porPrateleira: 8, prateleiras: 3, lado: 6 };
/**
 * Onde fica a placa do arquivo (x, z): na frente da quina direita do porão, que na tela fica abaixo da borda
 * da frente dele (não cobre as caixas) e à esquerda da sua mesa. Fica dentro do quadro do andar inteiro: à
 * esquerda do porão, abria o quadro e encolhia as letras do andar (6 % numa tela de 1300×760).
 */
export const LUGAR_DA_PLACA = [PORAO.x1 + 0.65, PORAO.z1 + 3];
export const CAIXAS_NA_ESTANTE = PORAO.porPrateleira * PORAO.prateleiras + PORAO.lado * PORAO.prateleiras;
const CAIXA = { l: 0.62, a: 0.5, p: 0.5 };
const ALTURA_DA_PRATELEIRA = 0.72;

/** Onde fica (o centro da base) a caixa de índice i: primeiro a estante de trás, depois a da esquerda. */
export function lugarDaCaixa(i) {
  const y0 = -PORAO.fundo + 0.12;
  if (i < PORAO.porPrateleira * PORAO.prateleiras) {
    const fileira = Math.floor(i / PORAO.porPrateleira);
    const k = i % PORAO.porPrateleira;
    return [PORAO.x0 + 0.65 + k * 0.72, y0 + fileira * ALTURA_DA_PRATELEIRA, PORAO.z0 + 0.5];
  }
  const j = i - PORAO.porPrateleira * PORAO.prateleiras;
  const fileira = Math.floor(j / PORAO.lado);
  const k = j % PORAO.lado;
  return [PORAO.x0 + 0.55, y0 + fileira * ALTURA_DA_PRATELEIRA, PORAO.z0 + 1.21 + k * 0.6];
}

/** Uma caixa de arquivo (papelão, tampa e a etiqueta na frente), com a base em (x, y, z). */
export function caixaDeArquivo(m, [x, y, z]) {
  m.bloco({ l: CAIXA.l, a: CAIXA.a, p: CAIXA.p, c: 0.03, cor: C.cobre, x, y, z });
  m.bloco({ l: CAIXA.l + 0.06, a: 0.08, p: CAIXA.p + 0.06, c: 0.02, cor: C.metal, x, y: y + CAIXA.a, z });
  m.bloco({ l: 0.3, a: 0.16, p: 0.02, c: 0, cor: C.luz, x, y: y + 0.2, z: z + CAIXA.p / 2 + 0.01 });
}

/** Uma caixa de arquivo sozinha, numa malha (a que voa quando a sala acorda), com a base na origem. */
export function malhaDaCaixa(kit) {
  const m = modelador(kit.pincel());
  caixaDeArquivo(m, [0, 0, 0]);
  return m.p.malha();
}

/**
 * Monta o porão em `grupo`: o buraco com as paredes do fundo e da esquerda (as da frente e da direita ficam em
 * corte), as estantes, uma caixa por sala (`caixas`: ids, na ordem do lugar) e a placa com a contagem (`total`,
 * `texto`). Devolve os itens (assinatura e caixa no mundo) para o recorte e a placa.
 */
export function montarArquivo(kit, { caixas, texto, contagem = null, altura = 1.1 }, grupo) {
  const itens = [];
  const m = modelador(kit.pincel());
  const { x0, x1, z0, z1, fundo } = PORAO;
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  // A borda no chão (o que se vê de cima), o piso do porão e as duas paredes de trás.
  // O topo da borda fica um fio acima do chão (0,006): coplanar com ele, o vencedor de cada pixel dependeria da
  // ordem de desenho (e a prova da poda pede os mesmos pixels).
  m.bloco({ l: x1 - x0 + 0.5, a: 0.126, p: 0.25, c: 0, cor: C.grafite, x: cx, y: -0.12, z: z0 - 0.12 });
  m.bloco({ l: 0.25, a: 0.126, p: z1 - z0 + 0.5, c: 0, cor: C.grafite, x: x0 - 0.12, y: -0.12, z: cz });
  // O piso sustenta a primeira tábua. Se os dois terminam na mesma
  // altura, a borda visível da prateleira pisca quando a câmera gira.
  m.bloco({ l: x1 - x0, a: 0.06, p: z1 - z0, c: 0, cor: C.conves, x: cx, y: -fundo, z: cz });
  m.bloco({ l: x1 - x0, a: fundo, p: 0.16, c: 0, cor: C.laje, x: cx, y: -fundo, z: z0 + 0.08 });
  m.bloco({ l: 0.16, a: fundo, p: z1 - z0, c: 0, cor: C.laje, x: x0 + 0.08, y: -fundo, z: cz });
  // As estantes: tábuas em cada altura.
  for (let f = 0; f < PORAO.prateleiras; f++) {
    const y = -fundo + 0.06 + f * ALTURA_DA_PRATELEIRA;
    m.bloco({ l: PORAO.porPrateleira * 0.72 + 0.14, a: 0.06, p: 0.62, c: 0, cor: C.grafite, x: x0 + 0.65 + ((PORAO.porPrateleira - 1) * 0.72) / 2, y, z: z0 + 0.5 });
    m.bloco({ l: 0.72, a: 0.06, p: PORAO.lado * 0.6 + 0.04, c: 0, cor: C.grafite, x: x0 + 0.55, y, z: z0 + 1.21 + ((PORAO.lado - 1) * 0.6) / 2 });
  }
  // As caixas na mesma malha do porão (uma chamada de desenho a menos; o teto do andar com o sensor é apertado).
  // Para o recorte continuam dois itens: a lista de caixas que muda suja só a estante.
  caixas.slice(0, CAIXAS_NA_ESTANTE).forEach((_, i) => caixaDeArquivo(m, lugarDaCaixa(i)));
  const casco = m.p.malha();
  casco.userData.arquivo = "porao";
  grupo.add(casco);
  itens.push({ chave: "arquivo:porao", assinatura: "porao", caixa: [x0 - 0.3, -fundo, z0 - 0.3, x1, 0.1, z1] });
  itens.push({ chave: "arquivo:caixas", assinatura: JSON.stringify(caixas.slice(0, CAIXAS_NA_ESTANTE)), caixa: [x0, -fundo, z0, x1, -fundo + PORAO.prateleiras * ALTURA_DA_PRATELEIRA + 0.2, z1] });
  // A placa: o sinal de caixa e o texto (a contagem de todas).
  // Na placa, o nome e a contagem ("Archive · 12"): a frase inteira ("12 settled threads") fica na lista e no
  // rótulo; com ela a placa passava de 8 módulos de largura e não cabia ao lado do porão.
  const curto = Number.isInteger(contagem) ? `${texto.split(" · ")[0]} · ${contagem}` : texto;
  const s = placaDoArquivo(kit, { texto: curto, altura });
  s.userData.rotulo = texto;
  s.position.set(LUGAR_DA_PLACA[0], 0.3 + s.scale.y / 2, LUGAR_DA_PLACA[1]);
  s.userData.arquivo = "placa";
  grupo.add(s);
  const [l, a] = [s.scale.x / 2, s.scale.y / 2];
  itens.push({ chave: "arquivo:placa", assinatura: texto, caixa: [s.position.x - l, s.position.y - a * 1.3, s.position.z - l, s.position.x + l, s.position.y + a * 1.3, s.position.z + l] });
  return { itens, placa: s };
}

/** A placa do arquivo: o desenho de uma caixa e o texto ("Archive · 12"). */
export function placaDoArquivo(kit, { texto, altura = 1.1 }) {
  const k = 96 / 80;
  const fonte = `700 ${Math.round(38 * k)}px system-ui, sans-serif`;
  const medida = document.createElement("canvas").getContext("2d");
  medida.font = fonte;
  const larguraPx = Math.ceil((medida.measureText(texto).width + Math.round(100 * k)) / 32) * 32;
  const s = kit.sprite(
    (ctx, l, a) => {
      chanfrado(ctx, 6 * k, 6 * k, l - 12 * k, a - 12 * k, 14 * k);
      ctx.fillStyle = C.grafite;
      ctx.fill();
      ctx.strokeStyle = C.luz;
      ctx.lineWidth = 5 * k;
      ctx.stroke();
      // A caixa: corpo, tampa e etiqueta.
      ctx.fillStyle = C.cobre;
      ctx.fillRect(22 * k, a / 2 - 10 * k, 36 * k, 24 * k);
      ctx.fillStyle = C.metal;
      ctx.fillRect(18 * k, a / 2 - 18 * k, 44 * k, 9 * k);
      ctx.fillStyle = C.grafite;
      ctx.fillRect(32 * k, a / 2, 16 * k, 7 * k);
      ctx.fillStyle = C.luz;
      ctx.font = fonte;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(texto, 74 * k, a / 2 + 2 * k);
    },
    { tamanho: altura, larguraPx, alturaPx: 96 },
  );
  s.userData.rotulo = texto;
  return s;
}
