// Cúpula de observação, nacelas e eclusa. Antenas e painéis solares
// externos continuam na plataforma, fora das rotas entre os módulos.
import { C } from "./pecas.js";
import { perfil } from "../base/volume.js";

const cupula = perfil([[0, 3.85, 3.85], [1.12, 3.61, 3.61], [2.14, 2.86, 2.86],
  [2.86, 1.67, 1.67], [3.08, .71, .71]], 16, { base: false });
const refletor = perfil([[0, 1.18, 1.18], [.41, 2.76, 2.76], [1.12, 3.84, 3.84],
  [1.38, 3.84, 3.84], [.77, 2.61, 2.61], [.32, .78, .78]], 16);
const nacela = perfil([[-3.8, 1.22, 1.22], [-3.37, 1.65, 1.65],
  [2.93, 1.65, 1.65], [3.9, .79, .79]], 12, { expoente: .76 });

export function acabamento(m, predio, corpo, cores, andares, peDireito) {
  const { x0, x1, z0, z1, altura } = corpo;
  const y = altura + .44;
  const ligado = predio.alcancavel;
  const liga = ligado ? C.polido : cores.parede;
  const luz = ligado ? C.hidroponia : C.grafite;
  const vidro = ligado ? C.energia : C.grafite;
  const brilho = ligado ? .68 : 0;
  const cx = (x0 + x1) / 2;
  const bloco = (x, nivel, z, l, a, p, cor, c = 0, emissao = 0) =>
    m.bloco({ x, y: nivel, z, l, a, p, cor, c, emissao });

  // O observatório da estação de comando tem uma galeria mais alta.
  // As faixas de luz apagam em conjunto quando se perde o vínculo.
  const tx = x1 - 6.15, tz = (z0 + z1) / 2;
  const anel = (h, a, r, rt, cor, emissao = 0) =>
    m.prisma({ x: tx, y: y + h, z: tz, a, r, rt, lados: 16, cor, emissao });
  const galeria = predio.local ? 1.52 : .61;
  anel(0, .84, 5.51, 5.07, C.metal);
  anel(.84, galeria, 4.74, 4.74, C.grafite);
  anel(.84 + galeria, .27, 4.74, 4.74, luz, brilho);
  anel(1.11 + galeria, .48, 5.22, 4.65, liga);
  anel(1.59 + galeria, .33, 4.17, 4.11, C.cobre);
  if (predio.local) {
    m.p.geometria(cupula, ligado ? C.hidroponia : C.grafite, {
      x: tx, y: y + 1.92 + galeria, z: tz, emissao: brilho * .46, curva: .89,
    });
    anel(5 + galeria, .23, .83, .68, liga);
    anel(5.23 + galeria, .17, .43, .33, vidro, brilho);
  } else {
    // A antena dos ambientes ligados tem a face interna côncava.
    anel(1.92 + galeria, .33, 1.94, 1.18, C.metal);
    m.p.geometria(refletor, ligado ? C.polido : C.metal, {
      x: tx, y: y + 2.25 + galeria, z: tz, curva: .27,
    });
    anel(2.57 + galeria, 2.21, .26, .13, C.cobre);
    m.gema({ x: tx, y: y + 4.95 + galeria, z: tz, r: .36, cor: vidro, emissao: brilho });
  }
  for (let i = 0; i < 12; i++) {
    const rotY = i * Math.PI / 6;
    m.bloco({ x: tx + Math.sin(rotY) * 4.79, y: y + .84, z: tz + Math.cos(rotY) * 4.79,
      l: .45, a: galeria, p: .46, c: 0, rotY, cor: C.metal });
  }

  // Os oito módulos da esquerda são da sirene. Os demais alojam
  // nacelas de eixo longitudinal, com o bocal de saída na traseira.
  const ini = x0 + 8, fim = x1 - 12.6;
  const n = Math.max(2, Math.floor((fim - ini) / 4.54));
  const passo = (fim - ini) / n;
  for (let i = 0; i < n; i++) {
    const x = ini + (i + .5) * passo;
    const z = z0 + 6.11;
    bloco(x, y, z, 2.47, .87, 7.66, C.grafite, .14);
    const h = y + 2.11;
    m.p.geometria(nacela, liga, { x, y: h, z, rotX: Math.PI / 2, curva: .68 });
    for (const dz of [-2.68, 1.83]) {
      m.prisma({ x, y: h, z: z + dz, a: .54, r: 1.82, lados: 12,
        rotX: Math.PI / 2, cor: C.metal });
    }
    m.prisma({ x, y: h, z: z - 3.8, a: .77, r: 1.22, rt: 1.42, lados: 12,
      rotX: -Math.PI / 2, cor: C.grafite });
    m.prisma({ x, y: h, z: z - 4.57, a: .1, r: 1.02, lados: 12,
      rotX: -Math.PI / 2, cor: vidro, emissao: brilho });
    bloco(x, y, z1 - 2.28, 3.7, .49, 2.39, cores.parede, .16);
    for (const dx of [-.95, 0, .95]) bloco(x + dx, y + .49, z1 - 2.28, .44, .14, 1.74, luz, 0, brilho);
  }

  // As faixas traseiras dão escala aos andares mesmo de costas.
  for (let i = 0; i < andares; i++) {
    const nivel = 1.18 + i * peDireito;
    bloco(cx, nivel, z0 - .12, x1 - x0 - 1.36, 1.64, .24, C.grafite);
    bloco(cx, nivel + .67, z0 - .29, x1 - x0 - 2.87, .33, .1, vidro, 0, brilho * .6);
    for (let x = x0 + 1.87; x < x1 - 1; x += 5.06) {
      bloco(x, nivel - .27, z0 - .45, .57, 2.18, .22, C.metal, .06);
    }
  }
  const porta = z1 - 3;
  bloco(x1 + .27, .12, porta, .54, 2.93, 4.71, liga, .21);
  bloco(x1 + .602, .12, porta, .124, 2.51, 3.99, C.grafite);
  bloco(x1 + .712, .12, porta, .096, 2.28, 3.49, cores.parede);
  bloco(x1 + .817, .12, porta, .114, 2.28, .23, luz, 0, brilho);
  bloco(x1 + .907, 2.63, porta, .96, .21, 4.14, vidro, 0, brilho);
}
