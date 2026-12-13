// Planta fixa da cena de prova. Unidades de grade: 1 módulo. Y é para cima; o chão é o plano XZ.
// As posições vêm daqui e não mudam entre estilos nem entre execuções.
// A câmera olha de (+x, +y, +z): na tela, x − z corre na horizontal e x + z na vertical. A planta
// se espalha no sentido de x − z para caber sem encolher (salas de 6 × 5 em vez de 4 × 4).

export const MODULO = 1;

/** Centro [x, z] e tamanho [largura em x, profundidade em z] de cada sala, pelo id. */
export const SALAS = {
  "sala-1": { centro: [-7, -5.5], tamanho: [6, 5] },
  "sala-2": { centro: [0, -5.5], tamanho: [6, 5] },
  "sala-3": { centro: [7, -5.5], tamanho: [6, 5] },
  "sala-4": { centro: [-7, 2], tamanho: [6, 5] },
  "sala-5": { centro: [0, 2], tamanho: [6, 5] },
  "sala-6": { centro: [7, 2], tamanho: [6, 5] },
};

/** A laje do andar, que contém as seis salas e o corredor entre as duas fileiras. */
export const ANDAR = { centro: [0, -1.75], tamanho: [21, 13.5] };

/** Corredor entre as fileiras, por onde um agente anda até a mesa. Entre as salas há vãos de 1 módulo em x = ±3,5. */
export const CORREDOR = { centro: [0, -1.75], tamanho: [21, 2.5] };
export const VAOS = [-3.5, 3.5];

/**
 * A mesa de quem usa, na praça em frente ao andar. A praça fica a 9,2 do meio: mais perto, a sua figura
 * e os balões da fila caíam, na tela, sobre as placas de pé das salas da frente.
 */
export const MESA = { centro: [0, 9.2], tamanho: [3, 2] };

/** Onde a fila se forma: o primeiro da fila fica aqui, os seguintes recuam em +x. */
export const FILA = { inicio: [2.5, 9.2], passo: [1, 0] };

/** A sala dos servidores e as três vagas de provedor dentro dela, na ordem de `dados.provedores`. */
export const DATA_CENTER = { centro: [14.5, -2.75], tamanho: [6, 11.5] };
export const VAGAS = [
  { centro: [14.5, -6.5], tamanho: [4, 3] },
  { centro: [14.5, -2.75], tamanho: [4, 3] },
  { centro: [14.5, 1], tamanho: [4, 3] },
];

/** A praça em frente ao andar: a mesa de quem usa e a fila. */
export const PRACA = { centro: [1.5, 9.2], tamanho: [8, 3.5] };

/** O que a câmera enquadra em cada vista: retângulos { centro, tamanho } e a altura máxima do que há neles. */
export const VISTAS = {
  // `inteiros`: de quem o rótulo tem de caber inteiro no quadro. Na geral, de todos. A vista de perto é
  // um recorte para ver o acabamento das peças: o que está fora dos retângulos pode sair cortado.
  geral: { retangulos: [ANDAR, DATA_CENTER, PRACA], altura: 4.5, inteiros: "todos" },
  perto: { retangulos: [SALAS["sala-2"], SALAS["sala-5"], PRACA], altura: 4, inteiros: ["sala-2", "sala-5", "voce"] },
};

/** Quantos vãos de provedor cabem numa coluna da sala dos servidores, e a distância entre colunas (como no app). */
const VAOS_POR_COLUNA = VAGAS.length;
const PASSO_DAS_COLUNAS = 4.5;

/**
 * A planta para `n` provedores. Até três, a de sempre. Mais do que isso, a sala dos servidores ganha colunas
 * de vãos para a direita, com as mesmas medidas da planta do app (pagina/mundo-para-cena.js), e o enquadre
 * geral a acompanha: é o caso em que a placa de um vão fica, na tela, ao lado da bateria do vão vizinho.
 */
export function plantaPara(n) {
  const base = { MODULO, SALAS, ANDAR, CORREDOR, VAOS, MESA, FILA, DATA_CENTER, VAGAS, PRACA, VISTAS };
  if (!(n > VAGAS.length)) return base;
  const colunas = Math.ceil(n / VAOS_POR_COLUNA);
  const largura = DATA_CENTER.tamanho[0] + (colunas - 1) * PASSO_DAS_COLUNAS;
  const esquerda = DATA_CENTER.centro[0] - DATA_CENTER.tamanho[0] / 2;
  const centro = { centro: [esquerda + largura / 2, DATA_CENTER.centro[1]], tamanho: [largura, DATA_CENTER.tamanho[1]] };
  const vagas = Array.from({ length: n }, (_, i) => {
    const { centro: [x, z], tamanho } = VAGAS[i % VAOS_POR_COLUNA];
    return { centro: [x + Math.floor(i / VAOS_POR_COLUNA) * PASSO_DAS_COLUNAS, z], tamanho };
  });
  return { ...base, DATA_CENTER: centro, VAGAS: vagas, VISTAS: { ...VISTAS, geral: { ...VISTAS.geral, retangulos: [ANDAR, centro, PRACA] } } };
}
