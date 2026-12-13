// O que o mundo mostra de cada sala além do estado: o modelo, quem o fez e o esforço pedido.
// O esforço vem na palavra do provedor ("high", "xhigh") e a lista de níveis vem do modelo.
// Quando o T3 não informa o esforço, o valor é null e o sinal diz "not reported": não se inventa.
// As palavras vêm da tabela de textos do Campus, pela base (servida em /base/ pelo app e em /pacotes/base/
// pela prova do estilo, e lida do disco pelos testes).

import { PlaneGeometry } from "three";
import { T } from "./textos.js";

// Vãos e terminais usam a mesma medida para chegar à base de cada rack.
export const FILEIRA_DO_VAO = { rack: { x0: -1.5, passo: 0.8 }, bateria: { x: 0.9, z: -0.76 }, galao: { x: 1.58, z: -0.95 } };

const escapar = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/**
 * Acha cada esforço dito num rótulo, informado ou não ("High effort", "effort not reported"), para a
 * conferência ver se um rótulo diz um esforço diferente do da sala. Sai da tabela, nunca de frase solta.
 */
export const ESFORCO_DITO = new RegExp(
  [...Object.values(T.esforco).sort((a, b) => b.length - a.length).map((n) => T.esforcoEmFrase(n)), T.esforcoEmFrase(null)].map(escapar).join("|"),
  "gu",
);

/** Esforço pronto para mostrar: { informado, valor, nivel (1…de, 0 se não informado), de, curto, texto }. */
export function esforco(valor, niveis = []) {
  if (valor == null) return { informado: false, valor: null, nivel: 0, de: niveis.length, curto: T.esforcoNaoInformado, texto: T.esforcoEmFrase(null) };
  const curto = T.esforco[valor] ?? String(valor);
  return { informado: true, valor, nivel: niveis.indexOf(valor) + 1, de: niveis.length, curto, texto: T.esforcoEmFrase(curto) };
}

/** Os provedores com vão e os que ficaram sem (`dados.semVao`, além do teto de vãos): os dois dão nome a modelo. */
const comOsSemVao = (dados) => [...dados.provedores, ...(dados.semVao ?? [])];

/** O modelo de uma sala: { id, nome, fabricante, provedor: { id, nome }, esforco }. Desconhecido vira o próprio id. */
export function modeloDaSala(dados, sala) {
  const provedor = comOsSemVao(dados).find((p) => p.id === sala.provedor);
  const modelo = provedor?.modelos.find((m) => m.id === sala.modelo);
  return {
    id: sala.modelo,
    nome: modelo?.nome ?? String(sala.modelo ?? T.modeloDesconhecido),
    fabricante: modelo?.fabricante ?? null,
    provedor: { id: sala.provedor, nome: provedor?.nome ?? String(sala.provedor ?? "") },
    esforco: esforco(sala.esforco ?? null, modelo?.esforcos ?? []),
  };
}

/** Quantos racks um vão da sala dos servidores desenha: o quarto ficaria em cima do galão. */
export const TETO_DE_RACKS = 3;
/**
 * Os modelos que têm rack no vão do provedor, na ordem dos ids (a posição de cada rack não muda com o
 * uso). Os dados marcam `rack: false` no modelo que passa do teto; sem a marca, valem os primeiros.
 */
export function racksDoProvedor(provedor) {
  return (provedor?.modelos ?? []).filter((m) => m.rack !== false).slice(0, TETO_DE_RACKS).sort((a, b) => (a.id < b.id ? -1 : 1));
}

/** Um modelo pelo id, em qualquer provedor: { id, nome, fabricante }. Desconhecido vira o próprio id. */
export function modeloPorId(dados, id) {
  for (const provedor of comOsSemVao(dados)) {
    const modelo = provedor.modelos.find((m) => m.id === id);
    if (modelo) return { id, nome: modelo.nome, fabricante: modelo.fabricante ?? null };
  }
  return { id, nome: String(id ?? T.modeloDesconhecido), fabricante: null };
}

/**
 * Troca de modelo no meio do chat: `sala.troca.de` é o id do modelo anterior. Devolve o modelo anterior
 * ({ id, nome, fabricante }) ou null. O modelo atual continua sendo o de `modeloDaSala()`.
 */
export const trocaDaSala = (dados, sala) => (sala.troca?.de ? modeloPorId(dados, sala.troca.de) : null);

/** Quanto dura a animação de troca de modelo, em segundos. */
export const DURACAO_DA_TROCA = 1.2;

/**
 * Em que ponto da troca a cena está, de 0 (ainda o modelo anterior) a 1 (terminou). `tempo` em segundos
 * desde a troca; sem tempo, ou com "reduzir movimento", a troca é instantânea: devolve 1.
 */
export function faseDaTroca(tempo, reduzirMovimento = false) {
  if (reduzirMovimento || tempo == null || !Number.isFinite(tempo)) return 1;
  return Math.min(1, Math.max(0, tempo / DURACAO_DA_TROCA));
}

/** A tela que o chat tem aberta (prévia do navegador, aparelho), ou null: { tipo, titulo, texto }. */
export function telaDaSala(sala) {
  if (!sala.tela) return null;
  // A tela é dita pelo tipo, como na lista (`nucleo/texto.js`); tipo desconhecido usa o título que veio.
  const tipo = sala.tela.tipo ?? "navegador";
  const titulo = T.tela[tipo] ?? sala.tela.titulo ?? T.telaGenerica;
  return { tipo, titulo, texto: T.telaAberta(titulo) };
}

/** O começo do texto de tela aberta ("screen open: "), para a conferência achar quem diz que há uma. */
export const MARCA_DE_TELA = T.telaAberta("");

/** O espelho em texto da sala: nome, modelo, esforço e, se houver, a tela aberta. O `userData.rotulo` da placa da sala tem de conter esses pedaços. */
export function textoDaSala(dados, sala) {
  const m = modeloDaSala(dados, sala);
  const tela = telaDaSala(sala);
  return `${sala.nome} · ${m.nome} · ${m.esforco.texto}${tela ? ` · ${tela.texto}` : ""}`;
}

/**
 * Medidor de esforço num canvas 2D: uma barra por nível, crescendo, as `nivel` primeiras cheias.
 * Não informado: só o contorno das barras. Nunca usa cor de estado: passe tintas da placa.
 */
const tintas = new Set();
/** As cores pedidas a `desenharEsforco` até aqui, para a conferência do palco. */
export const tintasUsadas = () => [...tintas];

export function desenharEsforco(ctx, x, y, largura, altura, e, cor, corApagada) {
  tintas.add(cor).add(corApagada);
  const barras = Math.max(e.de, 1);
  const vao = largura * 0.08;
  const l = (largura - vao * (barras - 1)) / barras;
  for (let i = 0; i < barras; i++) {
    const a = altura * (0.4 + (0.6 * (i + 1)) / barras);
    const bx = x + i * (l + vao);
    const by = y + altura - a;
    ctx.beginPath();
    ctx.roundRect(bx, by, l, a, Math.min(l, a) * 0.25);
    if (!e.informado) {
      ctx.strokeStyle = corApagada;
      ctx.lineWidth = Math.max(1.5, l * 0.18);
      ctx.stroke();
    } else {
      ctx.fillStyle = i < e.nivel ? cor : corApagada;
      ctx.fill();
    }
  }
}

/** Faixa da placa de perto. Os quatro intervalos têm o mesmo tamanho em todos os provedores.
 * A carga é a fração restante, como na bateria e no painel. Não há faixa sem leitura. */
export function desenharSaldo(ctx, x, y, largura, altura, cota, tinta, trilho, fundo) {
  ctx.fillStyle = trilho;
  ctx.fillRect(x, y, largura, altura);
  if (cota > 0) {
    ctx.fillStyle = tinta;
    ctx.fillRect(x, y, largura * cota, altura);
  }
  ctx.fillStyle = fundo;
  for (let i = 1; i <= 3; i++) ctx.fillRect(x + (largura * i) / 4 - 2, y, 4, altura);
}

/**
 * Células de capacidade igual. A divisão não arredonda a carga para 1/6:
 * no último segmento só a fração correspondente emite luz. Escalar uma
 * peça unitária evita guardar uma geometria para cada leitura decimal.
 */
export function pilhaDeUso(m, { x, y, z, cota, saldos = [], apagado }, { aro, fundo, luz, segunda, polo }, quantos) {
  const base = { x, z, rotY: Math.PI / 6, lados: 6 };
  m.prisma({ ...base, r: 0.38, rt: 0.36, a: 0.12, cor: aro, y });
  const passo = 0.23, h = 0.19, topo = y + 0.15 + quantos * passo;
  // Uma instância desligada ainda pode ter saldo informado. A altura
  // continua sendo a medida. Só a cor e a luz dependem da conexão.
  const emissao = apagado ? 0 : .61;
  let ativa = false;
  if (saldos.length > 1) {
    // As contas/grupos independentes têm colunas próprias, na ordem da
    // placa. As quatro mais restritivas cabem na base, as demais no painel.
    const visiveis = saldos.slice(0, 4);
    const dist = 0.64 / visiveis.length;
    for (const [i, saldo] of visiveis.entries()) {
      const d = (i - (visiveis.length - 1) / 2) * dist / Math.SQRT2;
      const nivel = saldo.livre;
      const coluna = { ...base, x: x + d, z: z - d, r: dist * 0.45, a: 1 };
      const altura = topo - y - 0.12;
      if (nivel > 0) {
        m.prisma({ ...coluna, y: y + 0.12, cor: apagado ? aro : i % 2 ? segunda : luz, emissao, escala: [1, nivel * altura, 1] });
        ativa = true;
      }
      if (nivel < 1) m.prisma({ ...coluna, y: y + 0.12 + nivel * altura, cor: fundo, escala: [1, (1 - nivel) * altura, 1] });
      // A mesma régua da placa, gravada no meio de cada face. Os traços
      // ficam fora do volume e não deslocam a fronteira da carga.
      const raio = coluna.r * Math.cos(Math.PI / 6) + .002;
      for (let face = 0; face < 6; face++) {
        const rotY = face * Math.PI / 3;
        for (const marca of [.25, .5, .75]) {
          m.p.geometria(painel, marca <= nivel ? fundo : aro, {
            x: coluna.x + raio * Math.sin(rotY), z: coluna.z + raio * Math.cos(rotY),
            y: y + .12 + marca * altura, rotY, escala: [dist * (marca === .5 ? .335 : .202), .017, 1],
          });
        }
      }
    }
  } else {
    const carga = Math.min(1, Math.max(0, cota)) * quantos;
    m.prisma({ ...base, r: 0.28, a: topo - y - 0.12, cor: fundo, y: y + 0.12 });
    let vazio;
    for (let i = 0; i < quantos; i++) {
      const fracao = Math.max(0, Math.min(1, carga - i));
      const gomo = { ...base, r: 0.33, a: 1, y: y + 0.15 + i * passo };
      m.prisma({ ...gomo, cor: fracao > 0 ? apagado ? aro : luz : fundo, emissao: fracao > 0 ? emissao : 0, escala: [1, h * (fracao || 1), 1] });
      if (fracao > 0 && fracao < 1) vazio = { ...gomo, cor: fundo, y: gomo.y + fracao * h, escala: [1, (1 - fracao) * h, 1] };
    }
    // Mantém os seis índices contíguos para a leitura da malha.
    if (vazio) m.prisma(vazio);
    ativa = carga > 0;
  }
  m.prisma({ ...base, r: 0.36, rt: 0.31, a: 0.08, cor: aro, y: topo });
  m.prisma({ ...base, r: 0.12, rt: 0.1, a: 0.1, cor: ativa && !apagado ? polo : aro, y: topo + 0.08 });
}

const painel = new PlaneGeometry();
/**
 * Os sete segmentos de cada algarismo (a de cima, b e c à direita, d embaixo, e e f à esquerda, g no meio).
 * O galão escreve o número de créditos com eles, em blocos: nada de textura numa peça do mundo.
 */
const SEGMENTOS = { 0: "abcdef", 1: "bc", 2: "abdeg", 3: "abcdg", 4: "bcfg", 5: "acdfg", 6: "acdefg", 7: "abc", 8: "abcdefg", 9: "abcdfg", "+": "gv" };

/** Um texto curto em sete segmentos, de pé no plano local (lx para a direita, ly para cima), centrado em (cx, cy). */
function seteSegmentos(m, P, rotY, texto, { cx, cy, lz, alto, cor }) {
  const larg = alto * 0.55;
  const e = alto * 0.16;
  const passo = larg + e * 1.4;
  const inicio = cx - ((texto.length - 1) * passo) / 2 - (texto === "1" ? (larg - e) / 2 : 0);
  [...texto].forEach((ch, i) => {
    const x0 = inicio + i * passo;
    const h = alto / 2;
    const barra = (lx, ly, l, a) => m.p.geometria(painel, cor, {
      ...P(lx, ly, lz), rotY, escala: [l, a, 1],
    });
    for (const s of SEGMENTOS[ch] ?? "") {
      // `barra` centra no (lx, ly) dado: a de cima rente ao topo, a do meio em cy, a de baixo rente ao pé.
      if (s === "a") barra(x0, cy + h - e / 2, larg, e);
      else if (s === "d") barra(x0, cy - h + e / 2, larg, e);
      else if (s === "g") barra(x0, cy, larg, e);
      else if (s === "v") barra(x0, cy, e, h * 1.2);
      else {
        const lado = "bc".includes(s) ? 1 : -1;
        const cima = "bf".includes(s);
        barra(x0 + (lado * (larg - e)) / 2, cima ? cy + h / 2 : cy - h / 2, e, h);
      }
    }
  });
}


// Um único crédito também tem número. O verso repete a leitura para
// quem está do outro lado do corredor. O valor exato fica na ficha.
export const GALAO = { l: .5, a: .66, p: .26 };
export function reservaDeReset(m, P, rotY, creditos, { corpo, tinta, placa }) {
  const { l, a, p } = GALAO;
  m.bloco({ l, a, p, c: .049, cor: corpo, ...P(0, 0, 0), rotY });
  const numero = creditos > 9 ? "9+" : String(creditos);
  for (const lado of [-1, 1]) {
    const pos = (x, y, z) => P(x * lado, y, z * lado);
    const angulo = rotY + (lado < 0 ? Math.PI : 0);
    m.p.geometria(painel, placa, { ...pos(0, .319, p / 2 + .004), rotY: angulo, escala: [.375, .361, 1] });
    seteSegmentos(m, pos, angulo, numero, { cx: 0, cy: .321, lz: p / 2 + .011, alto: .241, cor: tinta });
    m.bloco({ l: .039, a: .116, p: .066, c: 0, cor: tinta, ...P(.113 * lado, a, -.02), rotY });
  }
  m.bloco({ l: .264, a: .038, p: .068, c: 0, cor: tinta, ...P(0, a + .111, -.02), rotY });
  m.prisma({ r: .044, rt: .042, a: .111, lados: 6, cor: placa, ...P(l * .327, a - .022, .042), rotY, rotZ: -.42 });
  return P(0, a + .15, 0).y;
}
