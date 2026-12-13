// As marcas da fila são tinta no chão. Um único carimbo de seis triângulos
// por passo, na malha do andar. Os dois calcanhares alternam ao longo da rota.
import * as THREE from "three";

const sola = new THREE.BufferGeometry();
const vertices = [
  [-.064, .012], [-.064, .097], [-.033, .151], [.033, .151], [.064, .097], [.064, .012],
  [-.048, -.112], [-.054, -.024], [.054, -.024], [.048, -.112],
];
sola.setAttribute("position", new THREE.Float32BufferAttribute(
  [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 6, 7, 8, 6, 8, 9].flatMap((i) => [vertices[i][0], 0, vertices[i][1]]), 3));

/** Compartilha o mesmo caminho quando dois pedidos vêm da mesma coluna. */
export function caminhoDaFila(P, layout, { piso, laje }) {
  const ocupados = [];
  const frente = P.ANDAR.centro[1] + P.ANDAR.tamanho[1] / 2;
  const [cx, cz] = P.CORREDOR.centro;
  const [cl, cp] = P.CORREDOR.tamanho;
  const [mx, mz] = P.MESA.centro;
  return function marcar(sala, destinoX, destinoZ) {
    const { centro: [sx, sz], tamanho: [sl, sp] } = P.SALAS[sala];
    const [ax, az] = [sx + layout.principal[0], sz + layout.principal[1]];
    const porta = sz + layout.corredor;
    const vao = sx + sl / 2 + .28;
    const praca = frente + 2.35;
    const rota = [[ax, az], [sx - 2.5, az], [sx - 2.5, porta], [vao, porta],
      [vao, frente + .3], [Math.max(-2.94, vao), praca], [destinoX, praca], [destinoX, destinoZ]];
    const passos = [];
    let pe = 1;
    for (let t = 1; t < rota.length; t++) {
      // Atravessa as calhas sem imprimir nelas. A praça começa depois
      // da sexta via, já à direita da abertura do arquivo.
      if (t === 5) continue;
      const [x0, z0] = rota[t - 1];
      const [dx, dz] = [rota[t][0] - x0, rota[t][1] - z0];
      const n = Math.floor(Math.hypot(dx, dz) / .49);
      const ang = Math.atan2(dx, dz);
      for (let i = 0; i < n; i++) {
        const x = x0 + (i + .5) * dx / n + Math.cos(ang) * .078 * pe;
        const z = z0 + (i + .5) * dz / n - Math.sin(ang) * .078 * pe;
        if (Math.hypot(x - ax, z - az) < 1.3 || Math.hypot(x - destinoX, z - destinoZ) < 1.07) continue;
        if (ocupados.some((q) => Math.hypot(x - q.x, z - q.z) < .38)) continue;
        // Na saída do corredor o cabo vira para o vão à direita.
        if (t === 4 && Math.abs(z - (cz + cp / 2 - .25)) < .27) continue;
        const propria = Math.abs(x - sx) < sl / 2 && Math.abs(z - sz) < sp / 2;
        const passadeira = Math.abs(z - cz - .15) < (cp - 1.1) / 2 + .16 && Math.abs(x - cx) < (cl - 4) / 2 + .16;
        const tapete = Math.hypot(x - mx + .1, z - mz) < 2.47;
        const y = propria ? piso + .036 : z <= frente + .3 ? laje + (passadeira ? .035 : .009) : tapete ? .053 : .009;
        const passo = { x, y, z, rotY: ang + pe * .09, propria };
        passos.push(passo);
        ocupados.push(passo);
        pe *= -1;
      }
    }
    return passos;
  };
}

export function imprimirPassos(pincel, passos, tintaDaSala, destaque) {
  for (const p of passos) pincel.geometria(sola, p.propria ? tintaDaSala : destaque, { ...p, emissao: p.propria ? 0 : .32 });
}
