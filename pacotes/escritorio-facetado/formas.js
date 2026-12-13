// Formas facetadas do estilo Escritório facetado. Tudo passa pelo pincel comum (facetado) do kit:
// bloco de quinas chanfradas, prisma de poucos lados, gema (icosaedro) e haste entre dois pontos.
// A inclinação própria (rotX, rotZ) é aplicada antes do giro em Y, para a peça girar junto com o dono.

import * as THREE from "three";
import { ConvexGeometry } from "three/addons/geometries/ConvexGeometry.js";
import { fecho } from "../base/geometria.js";

const cache = new Map();
// Inclined furniture repeats the same few rotations. Reuse those immutable geometry
// variants instead of cloning once per desk, chair, or prop on every scene build.
const inclinada = new WeakMap();
const MAX_INCLINACOES = 32;
const chave = (...v) => v.map((n) => (typeof n === "number" ? n.toFixed(4) : n)).join("|");

/** Bloco de l por a por p com todas as arestas chanfradas em c, a base em y = 0. c = 0 é caixa simples (12 triângulos). */
function geoBloco(l, a, p, c) {
  const k = chave("bloco", l, a, p, c);
  if (cache.has(k)) return cache.get(k);
  if (c <= 0) {
    const caixa = new THREE.BoxGeometry(l, a, p);
    caixa.translate(0, a / 2, 0);
    cache.set(k, caixa);
    return caixa;
  }
  const cc = Math.max(0.001, Math.min(c, (l / 2) * 0.9, (a / 2) * 0.9, (p / 2) * 0.9));
  const [X, Y, Z] = [l / 2, a / 2, p / 2];
  const pontos = [];
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      for (const sz of [-1, 1]) {
        pontos.push(new THREE.Vector3(sx * X, sy * (Y - cc), sz * (Z - cc)));
        pontos.push(new THREE.Vector3(sx * (X - cc), sy * Y, sz * (Z - cc)));
        pontos.push(new THREE.Vector3(sx * (X - cc), sy * (Y - cc), sz * Z));
      }
  const g = new ConvexGeometry(pontos);
  g.translate(0, Y, 0);
  cache.set(k, g);
  return g;
}

const inclinar = (g, rotX, rotZ) => {
  if (!rotX && !rotZ) return g;
  const key = [rotX || 0, rotZ || 0].join("|");
  let variants = inclinada.get(g);
  if (!variants) inclinada.set(g, variants = new Map());
  const cached = variants.get(key);
  if (cached) return cached;
  const h = g.clone();
  h.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rotX, 0, rotZ, "ZXY")));
  if (variants.size < MAX_INCLINACOES) variants.set(key, h);
  return h;
};

/** Embrulha um pincel do kit com as formas facetadas. */
export function modelador(p) {
  const m = {
    p,
    /** Bloco chanfrado apoiado em y. */
    bloco({ l, a, p: pr, c = 0.05, cor, emissao = 0, x = 0, y = 0, z = 0, rotY = 0, rotX = 0, rotZ = 0 }) {
      p.geometria(inclinar(geoBloco(l, a, pr, c), rotX, rotZ), cor, { x, y, z, rotY, emissao });
      return m;
    },
    /** Prisma ou tronco de pirâmide de `lados` lados, raio r embaixo e rt em cima, apoiado em y. */
    prisma({ r, rt = r, a, lados = 6, cor, emissao = 0, x = 0, y = 0, z = 0, rotY = 0, rotX = 0, rotZ = 0, escala = 1 }) {
      const k = chave("prisma", r, rt, a, lados);
      let g = cache.get(k);
      if (!g) {
        g = new THREE.CylinderGeometry(rt, r, a, lados, 1);
        g.translate(0, a / 2, 0);
        cache.set(k, g);
      }
      p.geometria(inclinar(g, rotX, rotZ), cor, { x, y, z, rotY, escala, emissao, curva: lados >= 8 ? 0.64 : lados >= 5 ? 0.32 : 0 });
      return m;
    },
    /** Gema de poucas faces com o centro em (x, y, z): icosaedro (det 0 ou 1), octaedro ou dodecaedro. */
    gema({ r, det = 0, tipo = "ico", cor, emissao = 0, x = 0, y = 0, z = 0, rotY = 0, rotX = 0, escala = 1 }) {
      const k = chave("gema", tipo, r, det);
      let g = cache.get(k);
      if (!g) {
        g =
          tipo === "octa"
            ? new THREE.OctahedronGeometry(r, det)
            : tipo === "dodeca"
              ? new THREE.DodecahedronGeometry(r, det)
              : tipo === "tetra"
                ? new THREE.TetrahedronGeometry(r, det)
                : new THREE.IcosahedronGeometry(r, det);
        cache.set(k, g);
      }
      const curva = tipo === "ico" ? (det ? 0.73 : 0.52) : tipo === "dodeca" ? 0.44 : 0;
      p.geometria(inclinar(g, rotX, 0), cor, { x, y, z, rotY, escala, curva, radial: !det && curva > 0, emissao });
      return m;
    },
    /** Haste (prisma afinando) do ponto a ao ponto b, em coordenadas do mundo. */
    haste(a, b, r, cor, { lados = 5, rt = r, aberta = false } = {}) {
      const ini = new THREE.Vector3(...a);
      const dir = new THREE.Vector3(...b).sub(ini);
      const comp = dir.length();
      if (comp < 1e-4) return m;
      const g = new THREE.CylinderGeometry(rt, r, comp, lados, 1, aberta);
      g.translate(0, comp / 2, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
      g.translate(ini.x, ini.y, ini.z);
      p.geometria(g, cor, { curva: 0.46 });
      return m;
    },
    /** Qualquer geometria, inclinada (rotX, rotZ) antes do giro em Y. */
    geo(g, cor, { x = 0, y = 0, z = 0, rotY = 0, rotX = 0, rotZ = 0 } = {}) {
      p.geometria(inclinar(g, rotX, rotZ), cor, { x, y, z, rotY });
      return m;
    },
    /** Calota de cabelo: meia esfera de poucos gomos, aberta embaixo. */
    calota({ r, cor, x, y, z, rotY = 0, rotX = 0, abertura = 0.55, gomos = 8, escala = 1 }) {
      const k = chave("calota", r, abertura, gomos);
      let g = cache.get(k);
      if (!g) {
        g = new THREE.SphereGeometry(r, gomos, 3, 0, Math.PI * 2, 0, Math.PI * abertura);
        cache.set(k, g);
      }
      p.geometria(inclinar(g, rotX, 0), cor, { x, y, z, rotY, escala, curva: 0.67 });
      return m;
    },
  };
  return m;
}

/** Gira um ponto local (lx, lz) por rotY e soma à posição (x, z). Mesma convenção do three.js. */
export const girar = (x, z, rotY, lx, lz) => [x + lx * Math.cos(rotY) + lz * Math.sin(rotY), z - lx * Math.sin(rotY) + lz * Math.cos(rotY)];

/**
 * A pegada de um sólido desenhado, a partir dos vértices de cada forma do pincel (`partes`, como
 * `pincel.partes()` devolve): o fecho convexo em xz e a faixa de altura do todo e de cada forma, só com
 * o que fica acima de `acima`. É o que a conferência usa para saber o que cruza o quê: duas peças só se
 * cruzam se alguma forma de uma cruza, no chão e na altura, alguma forma da outra.
 */
export function pegada(partes, acima) {
  const lista = [];
  for (const pontos of partes) {
    const xz = [];
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const [x, y, z] of pontos) {
      if (y < acima) continue;
      xz.push([+x.toFixed(4), +z.toFixed(4)]);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    if (xz.length) lista.push({ poli: fecho(xz), y0: +y0.toFixed(4), y1: +y1.toFixed(4) });
  }
  if (!lista.length) return null;
  return { poli: fecho(lista.flatMap((p) => p.poli)), y0: Math.min(...lista.map((p) => p.y0)), y1: Math.max(...lista.map((p) => p.y1)), partes: lista };
}
