// Perfis pequenos compartilhados pelos personagens e pelos racks. Contornos
// em XZ de baixo para cima. Os anéis dividem vértices para que a iluminação
// percorra o volume, sem arredondar as quinas do restante do mobiliário.
import * as THREE from "three";

const potencia = (x, e) => Math.sign(x) * Math.pow(Math.abs(x) < 1e-8 ? 0 : Math.abs(x), e);

/** Seções [altura, semilargura, semiprofundidade, deslocamentoZ?, deslocamentoX?]. */
export function perfil(secoes, lados, { expoente = 1, moldar, base = true, tampa = true } = {}) {
  const v = [], indices = [];
  for (const [i, [y, rx, rz, dz = 0, dx = 0]] of secoes.entries()) {
    for (let j = 0; j < lados; j++) {
      const angulo = j * 2 * Math.PI / lados;
      const x = potencia(Math.sin(angulo), expoente) * rx + dx;
      const z = potencia(Math.cos(angulo), expoente) * rz + dz;
      v.push(...(moldar?.(x, y, z, i, angulo) ?? [x, y, z]));
      if (i > 0) {
        const a = (i - 1) * lados + j;
        const b = (i - 1) * lados + (j + 1) % lados;
        indices.push(a, b, b + lados, a, b + lados, a + lados);
      }
    }
  }
  const fim = (secoes.length - 1) * lados;
  for (let j = 1; j < lados - 1; j++) {
    if (base) indices.push(0, j + 1, j);
    if (tampa) indices.push(fim, fim + j, fim + j + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Um só eixo para os traços, o penteado, as orelhas e os acessórios.
// As coordenadas recebidas de P já contêm a escala e o giro do corpo.
export function cabecaArticulada(P, centro, rotY, giro, inclinacao, desvio) {
  const [x, y, z] = centro.map((p, i) => p + (desvio?.[i] ?? 0));
  const c = Math.cos(giro), s = Math.sin(giro);
  const ci = Math.cos(inclinacao), si = Math.sin(inclinacao);
  return {
    rotY: rotY + giro, rotX: inclinacao,
    ponto(dx, dy, dz) {
      const f = dz * ci + dy * si;
      return P(x + dx * c + f * s, y + dy * ci - dz * si, z + f * c - dx * s);
    },
  };
}

// A mesma cadeia de juntas para as duas miniaturas. As ancoragens são locais
// à pessoa. Só a aplicação do molde as leva para o mundo.
export function molde(m, s, { ponto, rotY, rotX = 0 }) {
  return (forma, cor, x = 0, y = 0, z = 0, { escala = 1, ...opcoes } = {}) => {
    m.p.geometria(forma, cor, {
      ...ponto(x, y, z), rotY, rotX, ordem: "YXZ", curva: .84, ...opcoes,
      escala: Array.isArray(escala) ? escala.map((n) => n * s) : escala * s,
    });
  };
}

const MAOS = {
  digitando: [[-.17, .6, .56], [.17, .6, .56]],
  pedindo: [[-.42, 1.54, .32], [.32, .42, .12]],
  desespero: [[-.31, 1.18, .25], [.31, 1.18, .25]],
  festa: [[-.5, 1.56, .06], [.5, 1.56, .06]],
  dormindo: [[-.18, .668, .558], [.18, .668, .558]],
  parado: [[-.34, .36, .06], [.34, .36, .06]],
  carregando: [[-.34, .36, .06], [.4, .49, .16]],
};
const losango = new THREE.CircleGeometry(.092, 4);
const simbolo = new THREE.RingGeometry(.036, .094, 4);
export const ESTAMPA = { altura: .29, lado: .218 };
export const PEITO = { base: .35, frente: .19 };

export function corpo(m, P, s, rotY, {
  pose = "parado", inclina = pose === "dormindo" ? .35 : 0,
  sentado = false, baia = false, maos, estampa, simples, pernas = true, passo = 0, elevacao = 0,
}) {
  const cintura = cabecaArticulada(P, [0, PEITO.base, 0], rotY, 0, inclina);
  const aplicar = molde(m, s, cintura);
  const pes = [], bracos = [];
  const teclando = pose === "digitando" || (sentado && pose === "parado");
  for (const lado of [-1, 1]) {
    const h = sentado ? 0 : Math.max(0, lado * elevacao) * .058;
    // Nas baias de tampo curto os pés recuam sob os joelhos. Vistos de
    // frente, os sapatos também ficam acima da placa da sala.
    const dz = sentado ? (baia ? .131 : .332) : lado * passo * .13;
    const dx = lado * .114;
    if (pernas) pes.push({ lado, dx, dz, h });
    const [lx, ly, lz] = (maos ?? MAOS[pose] ?? MAOS.parado)[lado < 0 ? 0 : 1];
    const levanta = ly > 1.3;
    const ombro = cintura.ponto(lado * .204, .406, 0);
    // As mãos pousam sobre as teclas, inclusive no quadro mais baixo.
    const mao = P(ly > 1.1 && !levanta ? lado * Math.max(.333, Math.abs(lx)) : lx,
      teclando ? Math.max(.632, ly + .032) : levanta ? 1.3 + (ly - 1.3) * .52 : ly, teclando ? lz + .016 : lz);
    const cotovelo = teclando ? P(lado * .278, .596, .214)
      : pose === "dormindo" ? P(lado * .33, .64, .34)
      : pose === "pedindo" && lado < 0 ? P(-.425, .968, .366)
      : pose === "desespero" ? P(lado * .407, .85, .353)
      : pose === "festa" ? P(lado * .438, 1.055, levanta ? .022 : -.19)
      : P(lado * .315, .537, lz * .45 - .064);
    bracos.push({ lado, ombro, cotovelo, mao });
  }
  function marcar() {
    if (!estampa) return;
    const pos = [0, ESTAMPA.altura, PEITO.frente + .006];
    if (estampa.geo && !simples) {
      // A marca do fabricante já veio na escala do mundo.
      aplicar(estampa.geo, estampa.cor, ...pos, { escala: 1 / s });
    } else aplicar(simples ? losango : simbolo, estampa.cor, ...pos);
  }
  return { aplicar, cintura, marcar, bracos, pes, teclando };
}

export const pt = ({ x, y, z }) => [x, y, z];
export function entre(a, b, f) {
  return [a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f];
}

// Joelho, calcanhar e coxa em uma só peça de perfil em L. Desse jeito
// também se veem as pernas de quem senta na baia ao girar para os fundos.
function pernaDeLonge(baia) {
  const contorno = baia
    ? [[0, .058], [0, .29], [.39, .329], [.409, -.045], [.278, -.045], [.262, .177]]
    : [[0, .254], [0, .444], [.39, .413], [.409, -.045], [.278, -.045], [.259, .249]];
  const g = new THREE.BufferGeometry();
  const p = [-.079, .079].flatMap((x) => contorno.flatMap(([y, z]) => [x, y, z]));
  const faces = [];
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    faces.push(i, j + 6, j, i, i + 6, j + 6);
  }
  for (const [i, j, k] of [[0, 1, 5], [1, 2, 5], [5, 2, 3], [5, 3, 4]]) {
    faces.push(i, j, k, k + 6, j + 6, i + 6);
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}
const normal = pernaDeLonge(false), curta = pernaDeLonge(true);
export const pernaSentada = (baia) => baia ? curta : normal;

// Os doze triângulos da antiga caixa formam agora uma canela afunilada,
// com o calcanhar e a ponta do sapato apoiados no mesmo plano. A extremidade
// de cima continua na bacia durante toda a passada, mesmo com o pé à frente.
const canelas = new Map();
export function pernaEmPe(dz) {
  const passo = Math.max(-8, Math.min(8, Math.round(8 * dz / .13)));
  if (!canelas.has(passo)) {
    canelas.set(passo, perfil([[0, .086, .107, .031 + passo * .13 / 8], [1, .106, .097]],
      6, { expoente: .74, base: false, tampa: false }));
  }
  return canelas.get(passo);
}
