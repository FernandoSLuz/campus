// Placas e sinais da Estação orbital, desenhados em canvas 2D em fundo grafite com texto claro. As placas têm cantos chanfrados
// (octógono esticado), como as peças. Cada estado tem um sinal de forma própria, além da cor:
// precisa de você é um triângulo de aviso, erro um octógono de pare, concluído um hexágono com visto,
// trabalhando um balão com reticências, dormindo um círculo com z.

import { C, ESTADO } from "./pecas.js";
import { desenharSaldo } from "../base/modelos.js";
import { T, percentual } from "../base/textos.js";

export const SINAL = {
  trabalhando: { cor: ESTADO.trabalhando, icone: "trabalhando", pose: "digitando" },
  "precisa-de-voce": { cor: ESTADO.precisaDeVoce, icone: "pedido", pose: "pedindo" },
  erro: { cor: ESTADO.erro, icone: "erro", pose: "desespero" },
  concluido: { cor: ESTADO.concluido, icone: "concluido", pose: "festa" },
  dormindo: { cor: null, icone: "dormindo", pose: "dormindo" },
  // Estados neutros do mundo de verdade: conversa parada (ninguém trabalhando nela) e encerrada
  // (sala apagada e vazia, à espera de ir para o arquivo).
  // Em espera, cochila até alguém se aproximar. Uma sala adiada continua dormindo.
  parado: { cor: null, icone: "parado", pose: "dormindo" },
  encerrada: { cor: null, icone: "encerrada", pose: null },
};

/** Caminho de retângulo com cantos chanfrados. */
export function chanfrado(ctx, x, y, l, a, c) {
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + l - c, y);
  ctx.lineTo(x + l, y + c);
  ctx.lineTo(x + l, y + a - c);
  ctx.lineTo(x + l - c, y + a);
  ctx.lineTo(x + c, y + a);
  ctx.lineTo(x, y + a - c);
  ctx.lineTo(x, y + c);
  ctx.closePath();
}

/** Polígono regular de n lados, com o primeiro vértice no ângulo `giro`. */
export function poligono(ctx, cx, cy, r, n, giro = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const t = giro + (i * Math.PI * 2) / n;
    ctx[i ? "lineTo" : "moveTo"](cx + r * Math.cos(t), cy + r * Math.sin(t));
  }
  ctx.closePath();
}

/** Desenha só o símbolo (sem fundo), em traço grosso, dentro de um quadrado de lado ~2r. */
function simbolo(ctx, icone, cx, cy, r, cor) {
  ctx.fillStyle = cor;
  ctx.strokeStyle = cor;
  ctx.lineCap = "square";
  ctx.lineJoin = "miter";
  const w = r * 0.3;
  if (icone === "pedido") {
    ctx.fillRect(cx - w / 2, cy - r * 0.55, w, r * 0.66);
    ctx.fillRect(cx - w / 2, cy + r * 0.28, w, w);
  } else if (icone === "trabalhando") {
    for (const dx of [-1, 0, 1]) {
      poligono(ctx, cx + dx * r * 0.52, cy, r * 0.18, 6, 0);
      ctx.fill();
    }
  } else if (icone === "erro") {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.4, cy - r * 0.4);
    ctx.lineTo(cx + r * 0.4, cy + r * 0.4);
    ctx.moveTo(cx + r * 0.4, cy - r * 0.4);
    ctx.lineTo(cx - r * 0.4, cy + r * 0.4);
    ctx.stroke();
  } else if (icone === "concluido") {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.48, cy + r * 0.02);
    ctx.lineTo(cx - r * 0.12, cy + r * 0.38);
    ctx.lineTo(cx + r * 0.5, cy - r * 0.38);
    ctx.stroke();
  } else if (icone === "dormindo") {
    ctx.lineWidth = w * 0.8;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.36, cy - r * 0.36);
    ctx.lineTo(cx + r * 0.36, cy - r * 0.36);
    ctx.lineTo(cx - r * 0.36, cy + r * 0.36);
    ctx.lineTo(cx + r * 0.36, cy + r * 0.36);
    ctx.stroke();
  } else if (icone === "parado") {
    // Pausa: duas barras em pé.
    ctx.fillRect(cx - r * 0.36, cy - r * 0.4, r * 0.24, r * 0.8);
    ctx.fillRect(cx + r * 0.12, cy - r * 0.4, r * 0.24, r * 0.8);
  } else if (icone === "encerrada") {
    // Porta fechada: um traço só.
    ctx.fillRect(cx - r * 0.42, cy - w / 2, r * 0.84, w);
  } else if (icone === "tela") {
    // Monitor: moldura, pé e base.
    ctx.lineWidth = w * 0.6;
    ctx.strokeRect(cx - r * 0.62, cy - r * 0.5, r * 1.24, r * 0.78);
    ctx.fillRect(cx - r * 0.08, cy + r * 0.28, r * 0.16, r * 0.2);
    ctx.fillRect(cx - r * 0.34, cy + r * 0.46, r * 0.68, r * 0.12);
  } else if (icone === "desligado") {
    // Tomada solta: o plugue de dois pinos, com o fio caindo e um vão entre ele e a tomada.
    ctx.fillRect(cx - r * 0.3, cy - r * 0.18, r * 0.6, r * 0.42);
    ctx.fillRect(cx - r * 0.2, cy - r * 0.48, r * 0.1, r * 0.3);
    ctx.fillRect(cx + r * 0.1, cy - r * 0.48, r * 0.1, r * 0.3);
    ctx.lineWidth = w * 0.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy + r * 0.24);
    ctx.quadraticCurveTo(cx, cy + r * 0.62, cx + r * 0.46, cy + r * 0.56);
    ctx.stroke();
    // A tomada, à parte do plugue: dois furos num traço de parede.
    ctx.fillRect(cx - r * 0.42, cy - r * 0.74, r * 0.84, r * 0.08);
  } else if (icone === "deslogado") {
    // Cadeado: alça em arco sobre o corpo, com o buraco da chave.
    ctx.lineWidth = w * 0.55;
    ctx.beginPath();
    ctx.arc(cx, cy - r * 0.12, r * 0.28, Math.PI, 0);
    ctx.lineTo(cx + r * 0.28, cy + r * 0.02);
    ctx.moveTo(cx - r * 0.28, cy + r * 0.02);
    ctx.lineTo(cx - r * 0.28, cy - r * 0.12);
    ctx.stroke();
    ctx.fillRect(cx - r * 0.44, cy, r * 0.88, r * 0.56);
    // O buraco da chave, na cor do fundo do sinal (a base escura, a mesma de todo sinal de provedor).
    ctx.fillStyle = C.grafite;
    ctx.fillRect(cx - r * 0.07, cy + r * 0.14, r * 0.14, r * 0.26);
  } else if (icone === "ausente") {
    // Não instalado: o lugar da caixa, só o contorno tracejado.
    ctx.lineWidth = w * 0.45;
    ctx.setLineDash([r * 0.2, r * 0.14]);
    ctx.strokeRect(cx - r * 0.46, cy - r * 0.46, r * 0.92, r * 0.92);
    ctx.setLineDash([]);
  } else if (icone === "relogio") {
    // O relógio do reset: aro, ponteiro das horas e dos minutos.
    ctx.lineWidth = w * 0.55;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.42);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + r * 0.3, cy + r * 0.12);
    ctx.stroke();
  } else if (icone === "semcota") {
    // Bateria vazia: casco e polo, sem carga dentro.
    ctx.lineWidth = w * 0.55;
    ctx.strokeRect(cx - r * 0.55, cy - r * 0.32, r * 1.0, r * 0.64);
    ctx.fillRect(cx + r * 0.45, cy - r * 0.14, r * 0.16, r * 0.28);
  }
}

/** Forma do sinal de cada estado, cheia, com o símbolo por cima. */
export function sinal(ctx, icone, cx, cy, r, cor) {
  ctx.fillStyle = cor;
  let tinta = C.luz;
  if (icone === "pedido") {
    // Triângulo de aviso com a ponta chanfrada.
    poligono(ctx, cx, cy + r * 0.12, r * 1.12, 3);
    ctx.fill();
    tinta = C.grafite;
    simbolo(ctx, icone, cx, cy + r * 0.2, r * 0.82, tinta);
    return;
  }
  if (icone === "obras") {
    // Em obras: a barreira listrada dos distritos sem fonte (escura com faixas brancas na diagonal), sem cor de estado.
    chanfrado(ctx, cx - r, cy - r * 0.62, r * 2, r * 1.24, r * 0.2);
    ctx.fillStyle = C.grafite;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = C.luz;
    for (let k = -3; k <= 3; k++) {
      ctx.beginPath();
      const x = cx + k * r * 0.62;
      ctx.moveTo(x - r * 0.62, cy + r * 0.62);
      ctx.lineTo(x - r * 0.31, cy + r * 0.62);
      ctx.lineTo(x + r * 0.31, cy - r * 0.62);
      ctx.lineTo(x, cy - r * 0.62);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    return;
  }
  if (icone === "erro") poligono(ctx, cx, cy, r, 8, Math.PI / 8);
  else if (icone === "concluido") poligono(ctx, cx, cy, r, 6, 0);
  else if (icone === "trabalhando") chanfrado(ctx, cx - r, cy - r * 0.78, r * 2, r * 1.56, r * 0.4);
  else poligono(ctx, cx, cy, r, 10, 0);
  ctx.fill();
  simbolo(ctx, icone, cx, cy, r, tinta);
}

/**
 * Tintas só de placa, para o fundo escuro: a apagada é a barra vazia do medidor e o filete entre as linhas
 * (não é texto); a fraca é o texto secundário, com contraste 7,0 sobre o grafite da placa (mínimo 4,5).
 */
export const TINTA = { apagada: "#46536e", fraca: "#9fb0cc" };

/** Marca de quem fez o modelo, ou a reserva: a inicial num quadrado chanfrado escuro. */
/** Desenha a marca de quem fez o modelo; sem marca conhecida, a inicial num selo genérico. Diz qual desenhou. */
function selo(ctx, marcas, fabricante, reserva, x, y, lado) {
  if (marcas.desenharMarca(ctx, fabricante, x, y, lado, C.luz)) return "marca";
  chanfrado(ctx, x, y, lado, lado, lado * 0.24);
  ctx.fillStyle = C.luz;
  ctx.fill();
  ctx.fillStyle = C.grafite;
  ctx.font = `800 ${Math.round(lado * 0.66)}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(marcas.inicial(fabricante ?? reserva), x + lado / 2, y + lado / 2 + 2);
  return "inicial";
}

/**
 * Placa da sala, em duas linhas: o sinal do estado e o nome; embaixo a marca (ou a inicial), o nome do
 * modelo, o medidor de barras do esforço e a palavra. Devolve o sprite com userData.rotulo = `rotulo`.
 */
export function placaSala(kit, { nome, rotulo, icone, corIcone, modelo, marcas, modelos, altura = 0.95, corModelo = C.projeto, mostrado = modelo, tela = null }) {
  const fonte = "700 40px system-ui, sans-serif";
  const fonte2 = "700 40px system-ui, sans-serif";
  const fonte3 = "700 36px system-ui, sans-serif";
  const e = modelo.esforco;
  const medida = document.createElement("canvas").getContext("2d");
  medida.font = fonte;
  const l1 = 64 + 12 + medida.measureText(nome).width;
  medida.font = fonte2;
  // `mostrado` é o modelo desenhado (no meio de uma troca ainda é o anterior); o esforço é o do atual.
  const lm = medida.measureText(mostrado.nome).width;
  medida.font = fonte3;
  const lp = medida.measureText(e.curto).width;
  const barras = Math.max(e.de, 1) * 18;
  const l2 = 48 + 12 + lm + 22 + barras + 12 + lp;
  const l3 = tela ? 44 + 10 + medida.measureText(tela.titulo).width : 0;
  const larguraPx = Math.ceil(18 + Math.max(l1, l2, l3) + 22);
  const alturaPx = tela ? 200 : 148;
  const s = kit.sprite(
    (ctx, l, a) => {
      chanfrado(ctx, 3, 3, l - 6, a - 6, 18);
      ctx.fillStyle = C.grafite;
      ctx.fill();
      ctx.strokeStyle = corIcone ?? C.luz;
      ctx.lineWidth = 6;
      ctx.stroke();
      sinal(ctx, icone, 18 + 32, 40, 26, corIcone ?? C.laje);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = C.luz;
      ctx.font = fonte;
      ctx.fillText(nome, 18 + 64 + 12, 42);
      // Separador fino entre as linhas.
      ctx.fillStyle = TINTA.apagada;
      ctx.fillRect(18, 72, l - 36, 3);
      let x = 18;
      selo(ctx, marcas, mostrado.fabricante, mostrado.nome, x, 86, 48);
      x += 48 + 12;
      ctx.fillStyle = C.luz;
      ctx.font = fonte2;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(mostrado.nome, x, 112);
      x += lm + 22;
      modelos.desenharEsforco(ctx, x, 88, barras, 44, e, corModelo, TINTA.apagada);
      x += barras + 12;
      ctx.fillStyle = e.informado ? C.luz : TINTA.fraca;
      ctx.font = fonte3;
      ctx.fillText(e.curto, x, 112);
      if (tela) {
        // Terceira linha: a tela que o chat tem aberta.
        ctx.fillStyle = TINTA.apagada;
        ctx.fillRect(18, 142, l - 36, 3);
        simbolo(ctx, "tela", 18 + 22, 168, 22, C.luz);
        ctx.fillStyle = C.luz;
        ctx.fillText(tela.titulo, 18 + 44 + 10, 172);
      }
    },
    { tamanho: (altura * alturaPx) / 148, larguraPx, alturaPx },
  );
  s.userData.rotulo = rotulo;
  return s;
}

/**
 * Placa simples (provedor, mesa, fila): ficha branca chanfrada com o sinal opcional, o texto, uma
 * segunda linha opcional e, à direita, a marca do fabricante (ou a inicial). Devolve o sprite.
 */
export function placa(kit, texto, { icone = null, corIcone = null, marca = null, linha2 = null, altura = 0.6, borda = null } = {}) {
  // Largura e altura em múltiplos de 32 (ALINHAMENTO do atlas em juntar.js): assim as versões reduzidas da
  // textura (mipmaps) caem nos mesmos pixels solta ou no atlas do andar, mesmo com borda clara sobre fundo escuro.
  const k = linha2 ? 1 : 96 / 80;
  const fonte = `700 ${Math.round(40 * k)}px system-ui, sans-serif`;
  const fonte2 = "700 34px system-ui, sans-serif";
  const medida = document.createElement("canvas").getContext("2d");
  medida.font = fonte;
  let largura = Math.ceil(medida.measureText(texto).width);
  if (linha2) {
    medida.font = fonte2;
    largura = Math.max(largura, Math.ceil(medida.measureText(linha2).width));
  }
  const alturaPx = linha2 ? 128 : 96;
  const chip = icone ? Math.round(64 * k) : 0;
  const seloPx = marca ? Math.round(44 * k) : 0;
  const pad = Math.round(18 * k);
  const larguraPx = Math.ceil((pad + chip + (chip ? Math.round(12 * k) : Math.round(6 * k)) + largura + (marca ? Math.round(14 * k) + seloPx : Math.round(6 * k)) + pad) / 32) * 32;
  const s = kit.sprite(
    (ctx, l, a) => {
      // Margem transparente de ~4 px nos quatro lados dentro do canvas: assim a borda clara mistura com
      // transparência igual na textura solta e no atlas (juntar.js), evitando divergência de mipmap.
      chanfrado(ctx, 6 * k, 6 * k, l - 12 * k, a - 12 * k, 15 * k);
      ctx.fillStyle = C.grafite;
      ctx.fill();
      ctx.strokeStyle = borda ?? corIcone ?? C.luz;
      ctx.lineWidth = 5 * k;
      ctx.stroke();
      let x = pad;
      if (icone) {
        sinal(ctx, icone, x + 32 * k, a / 2, 27 * k, corIcone ?? C.laje);
        x += chip + Math.round(12 * k);
      } else x += Math.round(6 * k);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = C.luz;
      ctx.font = fonte;
      ctx.fillText(texto, x, linha2 ? 44 : a / 2 + 2 * k);
      if (linha2) {
        ctx.font = fonte2;
        ctx.fillText(linha2, x, 90);
      }
      if (marca) selo(ctx, marca.marcas, marca.fabricante, marca.reserva, l - pad - seloPx, a / 2 - seloPx / 2, seloPx);
    },
    { tamanho: altura * ((linha2 ? 128 : 80) / 76), larguraPx, alturaPx },
  );
  s.userData.rotulo = texto;
  // A maiúscula da primeira linha, em fração da altura da placa (para a medida da legibilidade).
  medida.font = fonte;
  s.userData.maiuscula = medida.measureText("H").actualBoundingBoxAscent / alturaPx;
  return s;
}

/**
 * A marca de quem fez o modelo, sozinha e sem fundo, para pousar no letreiro da sala. Sem marca
 * disponível, a inicial. O plano fica paralelo à face do disco.
 */
export function marcaSolta(kit, { marcas, fabricante, reserva, tinta = C.luz, tamanho = 0.5 }) {
  return kit.sprite(
    (ctx, l) => {
      if (marcas.desenharMarca(ctx, fabricante, l * 0.08, l * 0.08, l * 0.84, tinta)) return;
      ctx.fillStyle = tinta;
      ctx.font = `800 ${Math.round(l * 0.8)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(marcas.inicial(fabricante ?? reserva), l / 2, l / 2 + l * 0.04);
    },
    { tamanho, pixels: 128, plano: true },
  );
}

/**
 * Título do andar: em que ambiente e em que projeto se está. Duas linhas, cada uma com a etiqueta em
 * letra pequena, o nome e uma faixa na cor da camada (a laje do ambiente, a cor do projeto).
 */
export function placaTitulo(kit, { ambiente, projeto, corAmbiente, corProjeto, altura = 1.1 }) {
  const etiqueta = "700 24px system-ui, sans-serif";
  const fonte = "700 40px system-ui, sans-serif";
  const medida = document.createElement("canvas").getContext("2d");
  const linhas = [[T.ETIQUETA_AMBIENTE, ambiente, corAmbiente], [T.ETIQUETA_PROJETO, projeto, corProjeto]];
  medida.font = etiqueta;
  const le = Math.max(...linhas.map(([e]) => medida.measureText(e).width));
  medida.font = fonte;
  const ln = Math.max(...linhas.map(([, n]) => medida.measureText(n).width));
  // Largura e altura em múltiplos de 32 (ALINHAMENTO do atlas): mantém mipmaps iguais solta × juntada.
  const larguraPx = Math.ceil((18 + 20 + 14 + le + 16 + ln + 24) / 32) * 32;
  const alturaPx = 160;
  const s = kit.sprite(
    (ctx, l, a) => {
      chanfrado(ctx, 7, 7, l - 14, a - 14, 18);
      ctx.fillStyle = C.grafite;
      ctx.fill();
      ctx.strokeStyle = C.luz;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      linhas.forEach(([e, nome, cor], i) => {
        const y = 48 + i * 64;
        chanfrado(ctx, 18, y - 22, 20, 44, 6);
        ctx.fillStyle = cor;
        ctx.fill();
        ctx.fillStyle = TINTA.fraca;
        ctx.font = etiqueta;
        ctx.fillText(e, 18 + 20 + 14, y + 2);
        ctx.fillStyle = C.luz;
        ctx.font = fonte;
        ctx.fillText(nome, 18 + 20 + 14 + le + 16, y + 1);
      });
      ctx.fillStyle = TINTA.apagada;
      ctx.fillRect(18, 79, l - 36, 3);
    },
    { tamanho: altura, larguraPx, alturaPx },
  );
  s.userData.rotulo = T.tituloDoAndar(ambiente, projeto);
  return s;
}

/** Sinal grande sobre a cabeça: a forma do estado, com contorno branco e um bico para baixo. */
export function balao(kit, icone, cor, { tamanho = 0.9 } = {}) {
  return kit.sprite(
    (ctx, l) => {
      const cx = l / 2;
      const cy = l * 0.44;
      const r = l * 0.34;
      // Bico branco para baixo, apontando para quem está na sala.
      ctx.fillStyle = C.luz;
      ctx.beginPath();
      ctx.moveTo(cx - l * 0.1, cy + r * 0.7);
      ctx.lineTo(cx, l - 4);
      ctx.lineTo(cx + l * 0.1, cy + r * 0.7);
      ctx.fill();
      // Contorno branco: a mesma forma, maior.
      ctx.save();
      sinal(ctx, icone, cx, cy, r + 9, C.luz);
      ctx.restore();
      sinal(ctx, icone, cx, cy, r, cor);
    },
    { tamanho, pixels: 128 },
  );
}

/** Escolhe o maior tamanho de letra (até `maior`) em que o texto cabe em `largura`; abaixo de `menor`, corta com reticências. */
function caber(ctx, texto, largura, maior, menor = 22, peso = 700) {
  let px = maior;
  ctx.font = `${peso} ${px}px system-ui, sans-serif`;
  while (px > menor && ctx.measureText(texto).width > largura) {
    px -= 2;
    ctx.font = `${peso} ${px}px system-ui, sans-serif`;
  }
  let t = texto;
  while (t.length > 1 && ctx.measureText(t).width > largura) t = `${t.slice(0, -2).trimEnd()}…`;
  return t;
}

/** Altura da forma do sinal de cada estado, em raios (a menor delas é a do "trabalhando", 1,56). */
const ALTURA_DO_SINAL = { pedido: 1.68, trabalhando: 1.56, erro: 1.85, concluido: 1.73 };
const alturaDoSinal = (icone, r) => (ALTURA_DO_SINAL[icone] ?? 1.95) * r;

/** Tamanho de letra cuja maiúscula tem `cap` pixels na fonte em uso (medido no próprio canvas). */
function fonteComCap(ctx, cap, peso) {
  ctx.font = `${peso} 100px system-ui, sans-serif`;
  const razao = ctx.measureText("H").actualBoundingBoxAscent / 100 || 0.7;
  const px = Math.round(cap / razao);
  ctx.font = `${peso} ${px}px system-ui, sans-serif`;
  return px;
}

/**
 * Escreve `texto` com a maiúscula de `cap` pixels a partir de (x, linha de base), sem nunca diminuir a
 * letra: se não cabe em `largura`, aperta na horizontal até `aperto` e, se ainda não couber, corta com
 * reticências. Devolve a largura ocupada e a caixa da maiúscula, para a medição da legibilidade.
 */
const SEGMENTADOR = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
/** As letras como quem lê as vê (um emoji composto conta uma): cortar por elas não deixa meio emoji na placa. */
const letrasDe = (texto) => (SEGMENTADOR ? Array.from(SEGMENTADOR.segment(texto), (s) => s.segment) : [...texto]);

/**
 * Corta um texto até caber (`cabe(texto)` responde). Com reticências no meio, tira letras de antes
 * delas e guarda o que vem depois (é o trecho que distingue um nome de outro que começa igual), até
 * sobrarem `cabeca` letras; daí em diante, e sem reticências no meio, tira do fim.
 */
export function cortarParaCaber(texto, cabe, cabeca = 3) {
  const l = letrasDe(texto);
  const semEspacoAntesDe = (k) => {
    while (k > 0 && l[k - 1] === " ") l.splice(--k, 1);
  };
  while (l.length > 1 && !cabe(l.join(""))) {
    const meio = l.indexOf("…");
    if (meio > cabeca && meio < l.length - 1) {
      l.splice(meio - 1, 1);
      semEspacoAntesDe(meio - 1);
    } else if (l.at(-1) === "…") {
      l.splice(-2, 1);
      semEspacoAntesDe(l.length - 1);
    } else {
      l.pop();
      semEspacoAntesDe(l.length);
      l.push("…");
    }
    // O corte que para logo depois das reticências do próprio texto não as dobra.
    while (l.length > 1 && l.at(-1) === "…" && l.at(-2) === "…") l.pop();
  }
  return l.join("");
}

/** Quantas letras do nome a placa de longe tem de mostrar para uma sala não se confundir com outra. */
const LETRAS_QUE_SEPARAM = 3;
/**
 * O quanto o nome que tem de sair inteiro (até 9 letras) pode apertar. Nove das letras latinas mais
 * largas (W, Æ, Œ) cabem acima disto; o que pedir mais aperto (bandeiras, teclas, ligaduras de largura
 * de palavra) ficaria ilegível e sai com a marca de reserva.
 */
export const APERTO_DO_NOME_INTEIRO = 0.38;
/**
 * `aperto`: até quanto o texto pode ser apertado na horizontal antes de ser cortado.
 * `reserva`: { marca, nome, inteiro }, para o nome de longe da sala. Quando o texto tinha de sair
 * inteiro e não cabe nesse aperto, ou quando o corte deixaria menos letras do que as que separam uma sala
 * da outra, a placa escreve a marca de reserva (só dela no andar) e o que couber do nome: é o que
 * garante que duas placas nunca ficam iguais, com letra de qualquer largura.
 */
function escrever(ctx, texto, x, base, largura, cap, { peso = 800, aperto = 0.62, reserva = null } = {}) {
  fonteComCap(ctx, cap, peso);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  let t = texto;
  let w = ctx.measureText(t).width;
  let k = Math.min(1, largura / Math.max(1, w));
  if (k < aperto) {
    k = aperto;
    const cabe = (s) => ctx.measureText(s).width * k <= largura;
    const cortado = reserva?.inteiro ? null : cortarParaCaber(t, cabe);
    if (reserva && (cortado === null || letrasDe(cortado.replace(/…$/, "")).length < LETRAS_QUE_SEPARAM)) {
      t = cortarParaCaber(`${reserva.marca}·${reserva.nome}`, cabe, Infinity);
      // Nem uma letra do nome coube (ou só as reticências dele): fica só a marca.
      if (/^·…*$/.test(t.slice(reserva.marca.length))) t = reserva.marca;
      k = Math.max(aperto, Math.min(1, largura / Math.max(1, ctx.measureText(t).width)));
    } else t = cortado ?? cortarParaCaber(t, cabe);
    w = ctx.measureText(t).width;
  }
  ctx.save();
  ctx.translate(x, base);
  ctx.scale(k, 1);
  ctx.fillText(t, 0, 0);
  ctx.restore();
  return { largura: w * k, texto: t, aperto: +k.toFixed(3), caixa: [x, base - cap, x + w * k, base] };
}

/**
 * A placa da sala, de pé na frente dela sobre dois postes (quem monta põe os postes). Letra de tamanho
 * fixo, medida em pixels do quadro: de perto (zoom de sala) três linhas com a maiúscula de `capPerto`
 * pixels da textura: o sinal e o nome (com "+N" dos subagentes fora das baias); a marca, o modelo, o
 * medidor e a palavra do esforço; a tela aberta. De longe (o andar inteiro) só o sinal e o nome curto,
 * grandes. O texto longo aperta na horizontal e, no limite, ganha reticências; a letra nunca encolhe.
 * Devolve a malha (kit.placaDeParede) com `userData.rotulo` e, em `userData.linhas`, a caixa de cada
 * linha na textura (pixels da faixa, origem em cima à esquerda) e o tamanho da faixa.
 */
export function placaDePeSala(kit, { nome, nomeCurto = nome, inteiro = false, reserva = null, rotulo, icone, corIcone, modelo, mostrado = modelo, corModelo = C.projeto, marcas, modelos, tela = null, pausa = null, mais = 0, largura, altura, larguraPx = 1024, capPerto = 48, capLonge = 132 }) {
  // A faixa tem altura múltipla de 16 (a textura inteira, 1024 × 512 com as duas faixas): as versões
  // reduzidas caem nos mesmos pixels solta ou no atlas da sala. O texel fica um pouco alto (até 3 %).
  const alturaPx = Math.round((larguraPx * altura) / largura / 16) * 16;
  const e = modelo.esforco;
  const linhas = [];
  const chip = (ctx, texto, xDireita, yMeio, cap) => {
    const px = fonteComCap(ctx, cap, 800);
    const l = ctx.measureText(texto).width + px * 0.5;
    const alto = cap * 1.7;
    chanfrado(ctx, xDireita - l, yMeio - alto / 2, l, alto, alto * 0.22);
    ctx.fillStyle = C.luz;
    ctx.fill();
    ctx.fillStyle = C.grafite;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(texto, xDireita - l / 2, yMeio + cap / 2);
    ctx.textAlign = "left";
    return l;
  };
  const moldura = (ctx, l, a) => {
    chanfrado(ctx, 4, 4, l - 8, a - 8, 22);
    ctx.fillStyle = C.grafite;
    ctx.fill();
    ctx.strokeStyle = corIcone ?? C.luz;
    ctx.lineWidth = 8;
    ctx.stroke();
  };
  const malha = kit.placaDeParede(
    {
      perto(ctx, l, a) {
        moldura(ctx, l, a);
        const passo = a / 3;
        const meio = (i) => passo * (i + 0.5);
        const base = (i) => meio(i) + capPerto / 2;
        // Linha 1: o sinal do estado, o nome e o "+N".
        const r1 = (capPerto * 1.25) / 1.56;
        sinal(ctx, icone, 24 + r1, meio(0), r1, corIcone ?? C.laje);
        linhas.push({ nivel: "perto", linha: "sinal", caixa: [24, meio(0) - alturaDoSinal(icone, r1) / 2, 24 + 2 * r1, meio(0) + alturaDoSinal(icone, r1) / 2] });
        const x1 = 24 + 2 * r1 + 18;
        const direita = mais ? chip(ctx, `+${mais}`, l - 24, meio(0), capPerto) + 16 : 0;
        ctx.fillStyle = C.luz;
        const n = escrever(ctx, nome, x1, base(0), l - x1 - 24 - direita, capPerto);
        linhas.push({ nivel: "perto", linha: "nome", texto: n.texto, aperto: n.aperto, caixa: n.caixa });
        // Linha 2: marca, modelo, medidor e palavra do esforço.
        ctx.fillStyle = TINTA.apagada;
        ctx.fillRect(22, passo - 2, l - 44, 3);
        const lado = Math.round(capPerto * 1.35);
        selo(ctx, marcas, mostrado.fabricante, mostrado.nome, 24, meio(1) - lado / 2, lado);
        let x = 24 + lado + 16;
        const barras = Math.max(e.de, 1) * 22;
        fonteComCap(ctx, capPerto, 700);
        const larguraDoEsforco = ctx.measureText(e.curto).width;
        const larguraDoModelo = ctx.measureText(mostrado.nome).width;
        // O modelo tem a vez: a palavra do esforço aperta primeiro (até 0,62) antes de o nome do modelo
        // perder letras. Sem isso, "not reported" (665 px) deixava 128 px e "Luna" virava "L…".
        const disponivel = l - x - 24 - barras - 18 - 18;
        const paraOModelo = Math.max(disponivel - larguraDoEsforco, Math.min(larguraDoModelo, disponivel - larguraDoEsforco * 0.62));
        ctx.fillStyle = C.luz;
        const m = escrever(ctx, mostrado.nome, x, base(1), paraOModelo, capPerto, { peso: 700 });
        linhas.push({ nivel: "perto", linha: "modelo", texto: m.texto, aperto: m.aperto, caixa: m.caixa });
        x += m.largura + 18;
        modelos.desenharEsforco(ctx, x, meio(1) - capPerto * 0.7, barras, capPerto * 1.4, e, corModelo, TINTA.apagada);
        x += barras + 18;
        ctx.fillStyle = e.informado ? C.luz : TINTA.fraca;
        const w = escrever(ctx, e.curto, x, base(1), l - x - 24, capPerto, { peso: 700 });
        linhas.push({ nivel: "perto", linha: "esforco", texto: w.texto, aperto: w.aperto, caixa: w.caixa });
        // Linha 3: o relógio do reset, quando o provedor da sala ficou sem uso (ele vence a tela aberta);
        // senão, a tela aberta, quando há.
        if (pausa) {
          ctx.fillStyle = TINTA.apagada;
          ctx.fillRect(22, 2 * passo - 2, l - 44, 3);
          simbolo(ctx, "relogio", 24 + capPerto * 0.7, meio(2), capPerto * 1.1, C.luz);
          ctx.fillStyle = C.luz;
          const xt = 24 + capPerto * 1.4 + 18;
          const t = escrever(ctx, pausa, xt, base(2), l - xt - 24, capPerto, { peso: 700 });
          linhas.push({ nivel: "perto", linha: "pausa", texto: t.texto, aperto: t.aperto, caixa: t.caixa });
        } else if (tela) {
          ctx.fillStyle = TINTA.apagada;
          ctx.fillRect(22, 2 * passo - 2, l - 44, 3);
          simbolo(ctx, "tela", 24 + capPerto * 0.7, meio(2), capPerto * 0.7, C.luz);
          ctx.fillStyle = C.luz;
          const xt = 24 + capPerto * 1.4 + 18;
          const t = escrever(ctx, tela.titulo, xt, base(2), l - xt - 24, capPerto, { peso: 700 });
          linhas.push({ nivel: "perto", linha: "tela", texto: t.texto, aperto: t.aperto, caixa: t.caixa });
        }
      },
      longe(ctx, l, a) {
        moldura(ctx, l, a);
        // O sinal ocupa a altura da placa inteira, menos a moldura, qualquer que seja a forma do estado.
        const rr = (a - 22) / (ALTURA_DO_SINAL[icone] ?? 1.95);
        sinal(ctx, icone, 20 + rr, a / 2, rr, corIcone ?? C.laje);
        linhas.push({ nivel: "longe", linha: "sinal", caixa: [20, a / 2 - alturaDoSinal(icone, rr) / 2, 20 + 2 * rr, a / 2 + alturaDoSinal(icone, rr) / 2] });
        const x1 = 20 + 2 * rr + 20;
        // De longe, sem o chip "+N" (ele fica de perto e na lista): a largura toda é do nome, que é o que
        // separa uma sala da outra no andar inteiro. Nome marcado `inteiro` (o de quem começa igual a outro
        // do andar, em até 9 letras) nunca é cortado, porque cortá-lo poderia deixar duas salas diferentes
        // com o mesmo texto: aperta até o piso e, se nem assim couber, sai com a marca de reserva na frente.
        ctx.fillStyle = C.luz;
        const n = escrever(ctx, nomeCurto, x1, a / 2 + capLonge / 2, l - x1 - 22, capLonge, { aperto: inteiro ? APERTO_DO_NOME_INTEIRO : 0.55, reserva: reserva ? { marca: reserva, nome, inteiro } : null });
        linhas.push({ nivel: "longe", linha: "nome", texto: n.texto, aperto: n.aperto, caixa: n.caixa });
      },
    },
    { largura, altura, larguraPx, alturaPx },
  );
  malha.userData.rotulo = rotulo;
  malha.userData.linhas = { largura: larguraPx, altura: alturaPx, linhas };
  return malha;
}

/**
 * A placa de um provedor, de pé na frente do vão dele na sala dos servidores, sobre dois postes (quem monta
 * põe os postes), na linguagem da placa da sala e menor. De perto: a marca, o nome e, embaixo, o que resta
 * de uso (ou "out of usage" e quando volta, ou "usage not reported"). De longe (o andar inteiro): o nome e
 * a porcentagem numa linha só, grandes; sem uso, o sinal de sem cota e o nome; em aviso, o sinal de aviso. A letra nunca encolhe:
 * aperta na horizontal e, no limite, ganha reticências (a porcentagem nunca é cortada).
 * `cota`: fração que resta (0 a 1) ou null. Devolve a malha (kit.placaDeParede) com `userData.rotulo` e,
 * em `userData.linhas`, as linhas de cada nível (como a placa da sala, para a medida da legibilidade).
 */
export function placaDePeProvedor(kit, { saldos = [], parcial = false, aguardando = false, nome, cota = null, reset = null, janela = null, creditos = null, estado = null, marca, largura, altura, larguraPx = 1024, capPerto = 56, capLonge = 168 }) {
  const alturaPx = Math.round((larguraPx * altura) / largura / 16) * 16;
  const linhas = [];
  const sem = cota != null && cota <= 0;
  const pct = cota != null && !sem ? `${percentual(cota)}%` : null;
  // Desligado, deslogado ou não instalado: o sinal de forma do estado toma o lugar do sinal da cota.
  const apagado = PROVEDOR_APAGADO.includes(estado);
  const aviso = estado === "aviso";
  const dito = textoDoProvedor({ saldos, parcial, aguardando, nome, cota, reset, janela, creditos, estado });
  const iconeDoEstado = apagado ? estado : sem && !parcial ? "semcota" : null;
  const mostrarAviso = aviso || (parcial && !apagado);
  let desenhouSelo = null;
  // Os sinais que cada nível desenhou de fato (a conferência do palco lê daqui, não do que devia haver).
  const sinais = [];
  const marcar = (nivel, icone) => sinais.push({ icone, cor: CORES_DO_SINAL[icone], nivel });
  const moldura = (ctx, l, a) => {
    chanfrado(ctx, 4, 4, l - 8, a - 8, 20);
    ctx.fillStyle = C.grafite;
    ctx.fill();
    ctx.strokeStyle = C.luz;
    ctx.lineWidth = 8;
    ctx.stroke();
  };
  /** Escreve à direita (a porcentagem), sem apertar nem cortar. */
  const aDireita = (ctx, texto, xDireita, base, cap) => {
    fonteComCap(ctx, cap, 800);
    const w = ctx.measureText(texto).width;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(texto, xDireita - w, base);
    return { largura: w, caixa: [xDireita - w, base - cap, xDireita, base] };
  };
  const malha = kit.placaDeParede(
    {
      perto(ctx, l, a) {
        moldura(ctx, l, a);
        const saldo = cota != null && !apagado && !aviso;
        const lado = Math.round(a * 0.49);
        desenhouSelo = selo(ctx, marca.marcas, marca.fabricante, marca.reserva, 26, a / 2 - lado / 2, lado) ?? null;
        const x = 26 + lado + 22;
        const base1 = a * (saldo ? 0.36 : 0.44);
        const base2 = a * (saldo ? 0.70 : 0.8);
        ctx.fillStyle = C.luz;
        const varios = saldo && saldos.length > 1;
        const livre = saldo && !varios ? T.uso.livre(percentual(cota)) : null;
        const numero = livre ? aDireita(ctx, livre, l - 26, base1, capPerto) : null;
        const comum = varios && saldos[0].periodo && saldos.every((g) => g.periodo === saldos[0].periodo);
        const titulo = [nome, comum && saldos[0].periodo, varios && saldos.length > 2 && "+" + (saldos.length - 2)].filter(Boolean).join(" · ");
        const n = escrever(ctx, titulo, x, base1, l - x - 26 - (numero ? numero.largura + 28 : 0), capPerto);
        linhas.push({ nivel: "perto", linha: "provedor", texto: n.texto, aperto: n.aperto, caixa: n.caixa });
        if (numero) {
          linhas.push({ nivel: "perto", linha: "saldo", texto: livre, aperto: 1, caixa: numero.caixa });
          desenharSaldo(ctx, x, a * 0.83, l - x - 26, a * 0.075, cota, C.energiaClara, TINTA.apagada, C.grafite);
        }
        let x2 = x;
        if (iconeDoEstado) {
          const r = capPerto * 0.62;
          sinal(ctx, iconeDoEstado, x2 + r, base2 - capPerto * 0.42, r, CORES_DO_SINAL[iconeDoEstado]);
          marcar("perto", iconeDoEstado);
          x2 += 2 * r + 14;
        }
        if (mostrarAviso) {
          // Precisa de atenção: um sinal discreto (contorno redondo com o ponto), na tinta fraca, sem cor de
          // estado. Sem cota e em aviso, os dois sinais ficam lado a lado.
          const r = capPerto * 0.4;
          sinalDeAviso(ctx, x2 + r, base2 - capPerto * 0.42, r, CORES_DO_SINAL.aviso);
          marcar("perto", "aviso");
          x2 += 2 * r + 12;
        }
        // A linha mais completa que cabe sem cortar (com o aperto máximo da letra); nenhuma: a mais curta, cortada.
        if (varios) {
          // Duas leituras lado a lado. A porcentagem fica inteira mesmo se
          // o nome do grupo precisar de reticências. O rótulo contém todos.
          const passo = (l - 8 - x2) / 2;
          for (const [i, g] of saldos.slice(0, 2).entries()) {
            const inicio = x2 + i * passo, fim = inicio + passo - 18;
            const valor = T.uso.livre(percentual(g.livre));
            const cap = capPerto * 0.63;
            ctx.fillStyle = C.luz;
            const direita = aDireita(ctx, valor, fim, base2, cap);
            const identificacao = g.nome && !comum && g.periodo ? g.nome + " · " + g.periodo : g.nome || g.janela;
            const titulo = escrever(ctx, identificacao, inicio, base2, fim - inicio - direita.largura - 10, cap, { peso: 700 });
            linhas.push({ nivel: "perto", linha: "saldo", texto: titulo.texto + " " + valor, aperto: titulo.aperto,
              caixa: [inicio, base2 - cap, fim, base2] });
            desenharSaldo(ctx, inicio, a * 0.83, fim - inicio, a * 0.075, g.livre, C.energiaClara, TINTA.apagada, C.grafite);
          }
          return;
        }
        const largura2 = l - x2 - 26;
        fonteComCap(ctx, capPerto * 0.86, 700);
        const detalhe = [janela, sem && reset ? reset : saldo ? T.uso.usado(percentual(1 - cota)) : null].filter(Boolean).join(" · ");
        const segunda = saldo ? detalhe : dito.curtas.find((t) => ctx.measureText(t).width * 0.62 <= largura2) ?? dito.curtas.at(-1);
        ctx.fillStyle = sem || pct || apagado ? C.luz : TINTA.fraca;
        const u = escrever(ctx, segunda, x2, base2, largura2, capPerto * 0.86, { peso: 700 });
        linhas.push({ nivel: "perto", linha: "uso", texto: u.texto, aperto: u.aperto, caixa: u.caixa });
      },
      longe(ctx, l, a) {
        moldura(ctx, l, a);
        const base = a / 2 + capLonge / 2;
        let x = 24;
        if (iconeDoEstado) {
          // O sinal ocupa a altura da placa menos a moldura (como o da placa da sala): no andar inteiro da
          // forma "real" ele precisa de 16 px na tela.
          const r = (a - 24) / 2;
          sinal(ctx, iconeDoEstado, x + r, a / 2, r, CORES_DO_SINAL[iconeDoEstado]);
          marcar("longe", iconeDoEstado);
          linhas.push({ nivel: "longe", linha: "sinal", caixa: [x, a / 2 - r, x + 2 * r, a / 2 + r] });
          x += 2 * r + 18;
        } else if (mostrarAviso) {
          // De longe a placa tem lugar para um sinal só: apagado ou sem cota ganham; fora disso, o de aviso,
          // do mesmo tamanho (o rótulo e a lista dizem sempre os dois).
          const r = (a - 24) / 2;
          sinalDeAviso(ctx, x + r, a / 2, r, CORES_DO_SINAL.aviso);
          marcar("longe", "aviso");
          linhas.push({ nivel: "longe", linha: "sinal", caixa: [x, a / 2 - r, x + 2 * r, a / 2 + r] });
          x += 2 * r + 18;
        }
        ctx.fillStyle = C.luz;
        // Com sinal, a porcentagem sai da placa de longe: o que se lê de longe é o sinal e o nome (com os
        // três, o nome some inteiro no corte). A bateria ao lado continua dizendo quanto resta.
        const pctDeLonge = apagado || aviso || saldos.length > 1 ? null : pct;
        const direita = pctDeLonge ? aDireita(ctx, pctDeLonge, l - 24, base, capLonge) : null;
        const n = escrever(ctx, nome, x, base, l - x - 24 - (direita ? direita.largura + 28 : 0), capLonge, { aperto: 0.55 });
        linhas.push({ nivel: "longe", linha: "provedor", texto: pctDeLonge ? `${n.texto} ${pctDeLonge}` : n.texto, aperto: n.aperto, caixa: direita ? [n.caixa[0], n.caixa[1], direita.caixa[2], n.caixa[3]] : n.caixa });
      },
    },
    { largura, altura, larguraPx, alturaPx },
  );
  malha.userData.rotulo = dito.rotulo;
  malha.userData.linhas = { largura: larguraPx, altura: alturaPx, linhas };
  // O que a placa mostra no lugar da marca: "marca" (a de quem fez o modelo) ou "inicial" (fabricante desconhecido).
  malha.userData.selo = desenhouSelo;
  // Os sinais desenhados nesta placa e a cor de cada um: a conferência do palco cobra que nenhum seja cor de estado.
  malha.userData.sinaisDoProvedor = sinais;
  return malha;
}

/** Os estados em que o vão do provedor fica apagado (racks sem luz, piso escuro) e a placa mostra o sinal do estado. */
export const PROVEDOR_APAGADO = ["desligado", "deslogado", "ausente"];
/** A cor de cada sinal da placa do provedor: todas da base escura ou da tinta fraca, nenhuma das quatro de estado. */
export const CORES_DO_SINAL = { semcota: C.luz, desligado: C.luz, deslogado: C.luz, ausente: C.luz, aviso: TINTA.fraca };

/**
 * O que a placa do provedor diz, em texto: `linha` é a segunda linha da placa de perto (o estado, o uso
 * com o nome da janela, o reset) e `rotulo` é o espelho em texto da placa inteira (acrescenta os créditos
 * de reset, que o galão mostra). Função pura: a conferência e as provas leem a mesma frase.
 */
export function textoDoProvedor({ saldos = [], parcial = false, aguardando = false, nome, cota = null, reset = null, janela = null, creditos = null, estado = null }) {
  const sem = cota != null && cota <= 0;
  const n = cota != null ? percentual(cota) : null;
  const semSaldo = parcial ? T.limiteAtingido : T.semUso;
  const uso = (j) => aguardando ? T.aguardandoCota : (sem ? [j ? `${semSaldo} (${j})` : semSaldo, reset].filter(Boolean).join(" · ") : cota != null ? (j ? T.usoRestanteNaJanela(n, j) : T.usoRestante(n)) : T.usoNaoInformado);
  const doEstado = estado && estado !== "pronto" ? T.estadoDoProvedor?.[estado] ?? null : null;
  const juntar = (...partes) => partes.filter(Boolean).join(" · ");
  const linha = saldos.length > 1
    ? juntar(doEstado, parcial && T.limiteAtingido, ...saldos.map((g) => juntar(g.nome && !g.janela.includes(g.nome) && g.nome, g.janela, T.uso.livre(percentual(g.livre)))), reset)
    : juntar(doEstado, uso(janela));
  // Se a linha inteira não cabe na placa, quem desenha tenta as mais curtas, nesta ordem: sem o nome da
  // janela (o reset nunca sai) e, no provedor apagado, só o estado. O rótulo sempre leva tudo.
  const curtas = [...new Set([linha, juntar(doEstado, uso(null)), ...(PROVEDOR_APAGADO.includes(estado) ? [doEstado] : [])])];
  return { linha, curtas, rotulo: [nome, linha, creditos > 0 ? T.creditosDeReset(creditos) : null].filter(Boolean).join(" · ") };
}

/** O sinal discreto de "precisa de atenção": um contorno redondo com o ponto de exclamação, sem fundo cheio. */
function sinalDeAviso(ctx, cx, cy, r, cor) {
  ctx.strokeStyle = cor;
  ctx.fillStyle = cor;
  ctx.lineWidth = r * 0.22;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.88, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillRect(cx - r * 0.11, cy - r * 0.52, r * 0.22, r * 0.62);
  ctx.fillRect(cx - r * 0.11, cy + r * 0.28, r * 0.22, r * 0.22);
}

/**
 * Selo de passagem sobre a cabeça de um subagente: "+1" na cor de trabalho quando ele entra, um visto
 * na cor de concluído quando sai. O rótulo (espelho em texto) é a linha do registro ao lado do desenho.
 */
export function seloDePassagem(kit, tipo, { tamanho = 0.62 } = {}) {
  if (tipo === "saiu") return balao(kit, "concluido", ESTADO.concluido, { tamanho });
  return kit.sprite(
    (ctx, l) => {
      const cx = l / 2;
      const cy = l * 0.44;
      const r = l * 0.34;
      ctx.fillStyle = C.luz;
      ctx.beginPath();
      ctx.moveTo(cx - l * 0.1, cy + r * 0.7);
      ctx.lineTo(cx, l - 4);
      ctx.lineTo(cx + l * 0.1, cy + r * 0.7);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, r + 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ESTADO.trabalhando;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = C.luz;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `800 ${Math.round(r * 1.05)}px system-ui, sans-serif`;
      ctx.fillText(T.seloDeEntrada, cx, cy + r * 0.06);
    },
    { tamanho, pixels: 128 },
  );
}
