// As passagens de quem entra e sai das salas: quando cada um anda, onde está no caminho e o que cada baia
// mostra. É lógica da página, não aparência: veio do pacote `escritorio-facetado` (gente.js) no marco 5,
// ao pé da letra, e vale para todo pacote. O pacote só diz a pose (`poseParada`, `poseDeQuemAnda`) e desenha.
//
// Tudo é função pura do instante, sem relógio e sem sorteio aqui dentro: a mesma cena dá sempre o mesmo
// quadro (a prova de pixels e o filme dependem disso). O instante anda em passos de 1/12 s.

/** Teto de quadros por segundo do laço de trabalho (o stop-motion da gente). */
export const QUADROS_POR_SEGUNDO = 12;
/** Velocidade de quem anda, em módulos por segundo. */
export const PASSO_POR_SEGUNDO = 1.8;

/** O instante quantizado no passo do laço. */
export const quantizar = (t) => Math.floor(t * QUADROS_POR_SEGUNDO + 1e-6) / QUADROS_POR_SEGUNDO;

/** Comprimento de um caminho de pontos [x, z]. */
export function comprimento(caminho) {
  let total = 0;
  for (let i = 1; i < caminho.length; i++) total += Math.hypot(caminho[i][0] - caminho[i - 1][0], caminho[i][1] - caminho[i - 1][1]);
  return total;
}

/** Quanto tempo leva para percorrer o caminho. */
export const duracaoDoCaminho = (caminho) => comprimento(caminho) / PASSO_POR_SEGUNDO;

/**
 * Onde está quem anda no instante `t` de uma caminhada que começou em `inicio`: posição, direção e o passo
 * (0 a 3, o quadro da pose de quem anda). Antes de começar, parado no primeiro ponto, no passo 0. Devolve
 * null quando a caminhada já terminou.
 */
export function noCaminho(caminho, inicio, t) {
  const percorrido = (t - inicio) * PASSO_POR_SEGUNDO;
  if (percorrido < 0) return { x: caminho[0][0], z: caminho[0][1], rotY: Math.atan2(caminho[1][0] - caminho[0][0], caminho[1][1] - caminho[0][1]), passo: 0 };
  let resto = percorrido;
  for (let i = 1; i < caminho.length; i++) {
    const [x0, z0] = caminho[i - 1];
    const [x1, z1] = caminho[i];
    const trecho = Math.hypot(x1 - x0, z1 - z0);
    if (resto <= trecho) {
      const f = trecho ? resto / trecho : 1;
      const k = Math.floor((t - inicio) * QUADROS_POR_SEGUNDO * 0.66) % 4;
      return { x: x0 + (x1 - x0) * f, z: z0 + (z1 - z0) * f, rotY: Math.atan2(x1 - x0, z1 - z0), passo: k };
    }
    resto -= trecho;
  }
  return null;
}

/** A pose de quem anda quando o pacote não diz a dele (gancho opcional `poseDeQuemAnda`). */
export const POSE_DE_QUEM_ANDA = (passo) => ({ chave: "andando", opcoes: { pose: "andando", passo, sentado: false } });

/**
 * Quem anda: posição, direção e pose no instante `t` (a posição é da página; a pose, do pacote, por
 * `poseDeQuemAnda(passo)` → { chave, opcoes }). Devolve null quando a caminhada já terminou.
 */
export function poseAndando(caminho, inicio, t, poseDeQuemAnda = POSE_DE_QUEM_ANDA) {
  const lugar = noCaminho(caminho, inicio, t);
  if (!lugar) return null;
  // O primeiro argumento preserva os quatro passos dos pacotes v1. Quem anima
  // o pé durante o balanço pode usar as oito fases do ciclo no segundo argumento.
  const fase = Math.floor(Math.max(0, t - inicio) * QUADROS_POR_SEGUNDO + 1e-6) % 8;
  const { chave, opcoes } = poseDeQuemAnda(lugar.passo, fase);
  return { x: lugar.x, z: lugar.z, rotY: lugar.rotY, chave, opcoes };
}

/**
 * Menor distância entre os centros de dois subagentes que andam na mesma sala. O corpo de quem anda tem
 * 0,84 de largura e até 0,66 do centro à quina (medido na pegada; testes/caminhos.test.js mede de novo):
 * com 2,2 entre os centros, sobra entre os dois corpos mais de uma largura de corpo, de qualquer lado.
 */
export const DISTANCIA_ENTRE_QUEM_ANDA = 2.2;
/** Quem sai ainda conta, parado na porta de fora, por este tempo depois de sumir: quem entra não nasce colado nele. */
const RABO_DA_SAIDA_S = DISTANCIA_ENTRE_QUEM_ANDA / PASSO_POR_SEGUNDO;

/** Onde está, no instante `t`, quem anda (ou acabou de sair): [x, z], ou null fora da caminhada. */
function ondeAnda(c, t) {
  if (t < c.inicio) return null;
  const p = noCaminho(c.caminho, c.inicio, t);
  if (p) return [p.x, p.z];
  return c.sai && t < c.inicio + duracaoDoCaminho(c.caminho) + RABO_DA_SAIDA_S ? c.caminho.at(-1) : null;
}

/**
 * Quando cada um começa a andar numa sala, para ninguém atravessar ninguém. Primeiro saem os que saem
 * (da baia mais perto da porta para a mais longe), depois entram os que entram (da mais longe para a
 * mais perto), cada um no primeiro passo do laço (1/12 s) em que, durante a caminhada inteira, fica a
 * `distancia` ou mais de todos os que já andam ou já foram marcados. Quem entra começa depois de todos
 * os que já têm hora marcada na sala começarem (entrada ou saída): chega na vez dele. Quem herda a baia
 * de quem sai só entra depois que ele saiu pela porta. Tudo em segundos, função pura (a cena e a prova
 * usam a mesma).
 * @param andando caminhadas já marcadas na sala: [{ caminho, inicio, sai, corpo? }]
 * @param saem, entram [{ chave, baia, caminho, desde?, corpo? }]: o caminho de quem sai vai da baia até a
 *   porta; `desde` é a hora mais cedo em que a pessoa pode começar (quem ainda chega à baia só sai depois
 *   de sentar). `corpo` identifica a pessoa desenhada: a única caminhada que não conta contra a de alguém é
 *   a outra perna do mesmo corpo (a entrada que ele termina antes da própria saída). Dois corpos com a
 *   mesma chave (quem saiu e voltou) são planejados um contra o outro como quaisquer dois.
 * @returns Map chave → { inicio, fim, folga }: `folga` é false se o teto `ate` acabou sem vez livre
 */
export function planejarPassagens({ andando = [], saem = [], entram = [], agora, distancia = DISTANCIA_ENTRE_QUEM_ANDA, ate = 90 }) {
  const marcados = andando.map((c) => ({ ...c }));
  const saida = new Map();
  const passo = 1 / QUADROS_POR_SEGUNDO;
  const amostra = 1 / 24;
  const ordem = [...[...saem].sort((a, b) => b.baia - a.baia).map((n) => ({ ...n, sai: true })), ...[...entram].sort((a, b) => a.baia - b.baia).map((n) => ({ ...n, sai: false }))];
  for (const novo of ordem) {
    const dura = duracaoDoCaminho(novo.caminho) + (novo.sai ? RABO_DA_SAIDA_S : 0);
    // Quem entra só começa depois que todos os que já têm hora marcada começaram (ninguém senta em quem
    // ainda está na baia, e quem chega depois entra depois).
    const desde = Math.max(agora, novo.desde ?? -Infinity, ...(novo.sai ? [] : marcados.map((m) => m.inicio)));
    let inicio = desde;
    let folga = false;
    for (let k = 0; k <= ate * QUADROS_POR_SEGUNDO; k++) {
      inicio = desde + k * passo;
      const eu = { caminho: novo.caminho, inicio, sai: novo.sai };
      let livre = true;
      for (let t = inicio; t <= inicio + dura + 1e-9 && livre; t += amostra) {
        const a = ondeAnda(eu, t);
        if (!a) continue;
        for (const outro of marcados) {
          // A própria entrada de quem ainda chega não conta contra a saída dele: só a do mesmo corpo.
          if (outro.corpo !== undefined && outro.corpo === novo.corpo) continue;
          const b = ondeAnda(outro, t);
          if (b && Math.hypot(a[0] - b[0], a[1] - b[1]) < distancia) {
            livre = false;
            break;
          }
        }
      }
      if (livre) {
        folga = true;
        break;
      }
    }
    marcados.push({ corpo: novo.corpo, caminho: novo.caminho, inicio, sai: novo.sai });
    saida.set(novo.chave, { inicio, fim: inicio + duracaoDoCaminho(novo.caminho), folga });
  }
  return saida;
}

/** Quem sumiu ainda chegando fica sentado ao menos isto antes de levantar: vê-se que ele chegou e sentou. */
export const SENTADO_ANTES_DE_SAIR_S = 0.5;

/**
 * Quem volta aos dados com um fantasma dele (o corpo que ainda não saiu da sala) fica nele, sem sair, se o
 * fantasma ainda não levantou para sair (está sentado esperando a vez ou ainda chega à baia) e se a baia
 * desenhada de quem volta é a mesma do fantasma. Já andando para a porta, ou noutra baia, o fantasma sai e
 * quem volta entra na vez dele, como outro corpo.
 * @param fantasma { baia, saida }: a baia e a hora (s) em que a saída começa
 */
export const voltaSemSair = (fantasma, baia, agora) => fantasma.baia === baia && !(agora >= fantasma.saida);

/**
 * Uma leitura nova numa sala: toda caminhada nova é planejada contra as que já estão em curso nela
 * (`planejarPassagens`), e nenhuma que já começou é reiniciada nem atrasada.
 * - Quem some ainda na fila para entrar (não começou a andar) sai da fila e não aparece (`desistem`).
 * - Quem some já andando termina de chegar à baia, senta e sai na vez dele, como qualquer saída: ele
 *   senta em `senta` e a saída começa no mais cedo `SENTADO_ANTES_DE_SAIR_S` depois. Ninguém dá
 *   meia-volta no corredor.
 * - Quem volta com um fantasma que ainda não levantou fica nele (`voltaSemSair`): a saída é cancelada, e o
 *   corpo continua sentado ou termina de chegar (`ficam`). Os demais que voltam entram como quem chega.
 * - Quem chega entra na vez dele, depois dos que já têm hora marcada.
 * A identidade de cada pessoa desenhada é o `corpo`, não a chave: quem saiu e voltou tem dois corpos.
 * Em segundos, função pura: a cena e a prova (testes/caminhos.test.js) usam a mesma. A cena chama duas
 * vezes por leitura: primeiro com `somem` e `voltam`, depois com `entram` (quem chega e não ficou).
 * @param marcadas [{ chave, corpo, caminho, inicio, sai }]: as caminhadas já marcadas na sala, em curso ou na fila
 * @param somem [{ chave, corpo, baia, caminho, entrada? }]: quem saiu dos dados; `caminho` vai da baia à
 *   porta; `entrada` ({ caminho, inicio }) é a caminhada de entrada, se ele ainda estava entrando
 * @param voltam [{ chave, baia, fantasmas: [{ corpo, baia, saida }] }]: quem voltou aos dados com fantasma na sala
 * @param entram [{ chave, corpo?, baia, caminho }]: quem passa a ter baia e anda da porta até ela
 * @returns { desistem: Set de chaves, horas: Map chave → { inicio, fim, folga, senta? }, ficam: Map chave → corpo }
 */
export function planejarLeitura({ marcadas = [], somem = [], voltam = [], entram = [], agora, distancia, ate }) {
  const desistem = new Set();
  const fora = new Set();
  const ficam = new Map();
  for (const q of voltam) {
    const f = q.fantasmas.find((g) => voltaSemSair(g, q.baia, agora));
    if (!f) continue;
    ficam.set(q.chave, f.corpo);
    // A saída do fantasma que fica sai do plano; a entrada dele (se ainda chega) continua.
    fora.add(f.corpo);
  }
  const saem = [];
  const desistiram = new Set();
  for (const s of somem) {
    if (s.entrada && !(agora >= s.entrada.inicio)) {
      desistem.add(s.chave);
      desistiram.add(s.corpo ?? s.chave);
    } else if (s.entrada) {
      const senta = s.entrada.inicio + duracaoDoCaminho(s.entrada.caminho);
      saem.push({ chave: s.chave, corpo: s.corpo, baia: s.baia, caminho: s.caminho, senta, desde: senta + SENTADO_ANTES_DE_SAIR_S });
    }
    else saem.push({ chave: s.chave, corpo: s.corpo, baia: s.baia, caminho: s.caminho });
  }
  // Quem desistiu leva só as caminhadas do próprio corpo: o fantasma de antes, com a mesma chave, continua.
  const andando = marcadas.filter((m) => !desistiram.has(m.corpo ?? m.chave) && !(m.sai && fora.has(m.corpo)));
  const horas = planejarPassagens({ andando, saem, entram, agora, ...(distancia ? { distancia } : {}), ...(ate ? { ate } : {}) });
  for (const s of saem) if (s.senta !== undefined) horas.get(s.chave).senta = s.senta;
  return { desistem, horas, ficam };
}

/**
 * O que a sala mostra em cada baia (monitor aceso, cadeira puxada), pelas passagens em curso, no instante
 * `agora`: quem entra deixa a baia apagada até sentar (`vazias`); quem sumiu e ainda não levantou a deixa
 * acesa, desde que sentou (`deQuemSai`). A cena monta a sala com isto e a prova confere com a mesma conta.
 * @param passagens [{ tipo: "entra" | "sai", baia, fim?, inicio?, senta?, modelo? }]
 */
export function vistaDasBaias(passagens, agora) {
  const vazias = [];
  const deQuemSai = [];
  // No instante exato em que a caminhada acaba a pessoa ainda está no último passo (poseAndando): a baia
  // acende só depois dele. E apaga no instante em que ela levanta.
  for (const p of passagens) {
    if (p.tipo === "entra" && !(agora > p.fim)) vazias.push(p.baia);
    // Quem sumiu ainda chegando: a baia acende quando ele senta e apaga quando ele levanta.
    if (p.tipo === "sai" && agora < p.inicio && !(agora <= p.senta)) deQuemSai.push({ baia: p.baia, modelo: p.modelo });
  }
  vazias.sort((a, b) => a - b);
  deQuemSai.sort((a, b) => a.baia - b.baia);
  return { vazias, deQuemSai };
}

/**
 * Percurso no tabuleiro, de plataforma a plataforma. A diagonal entre uma porta e a cabeceira
 * atravessava a fachada. Uma ponte quebrada não tem caminho contínuo.
 */
export function percursoDaPonte(ponte, de, altura) {
  if (!ponte || ponte.quebrada || (de !== ponte.de && de !== ponte.para)) return null;
  const pontos = de === ponte.de ? ponte.pontos : [...ponte.pontos].reverse();
  const trechos = [];
  let total = 0;
  for (let i = 1; i < pontos.length; i++) {
    const [x, z] = pontos[i - 1];
    const dx = pontos[i][0] - x, dz = pontos[i][1] - z;
    const l = Math.hypot(dx, dz);
    if (!l) continue;
    trechos.push({ x, z, dx, dz, l, de: total, rotY: Math.atan2(dx, dz) });
    total += l;
  }
  return total ? { trechos, total, altura } : null;
}

/** Curvas com giro progressivo, mantendo os pés sobre o eixo da ponte, inclusive na volta. */
export function pontoNaPonte({ trechos, total, altura }, s) {
  const alvo = Math.min(Math.max(s, 0), 1) * total;
  const i = trechos.findIndex((t) => alvo <= t.de + t.l);
  const t = trechos[i] ?? trechos.at(-1);
  const k = Math.min(1, (alvo - t.de) / t.l);
  const virar = (outro, distancia) => {
    if (!outro) return 0;
    const a = outro.rotY - t.rotY;
    const u = Math.max(0, 1 - distancia / Math.min(1.2, outro.l / 2, t.l / 2));
    return Math.atan2(Math.sin(a), Math.cos(a)) * 0.5 * u * u;
  };
  const rotY = t.rotY + virar(trechos[i - 1], k * t.l) + virar(trechos[i + 1], (1 - k) * t.l);
  return { x: t.x + t.dx * k, y: altura, z: t.z + t.dz * k, rotY };
}

/** Interpolate scale exponentially. The target follows the same zoom fraction. */
export function interpolarCamera(de, para, tempo, zoomInput = false) {
  const t = Math.max(0, Math.min(1, tempo));
  // Wheel ticks repeatedly retarget the current move. Ease out immediately
  // so a high-rate trackpad never keeps restarting the slow part of a tour.
  const curva = zoomInput ? t * (2 - t) : t * t * (3 - 2 * t);
  const zoom = t === 1 ? para : de * Math.pow(para / de, curva);
  const fracao = Math.abs(para - de) < 1e-6 ? curva : (zoom - de) / (para - de);
  return { zoom, fracao };
}
