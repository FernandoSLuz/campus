// A estufa, o jardim e o pavilhão da escada ocupam faixas distintas da
// cobertura. Os oito primeiros módulos ficam livres para o alarme do prédio.
import { CylinderGeometry } from "three";
import { C, JARDIM } from "./pecas.js";

const [pinho, folha, rosa, lago] = JARDIM;
const abobada = new CylinderGeometry(1, 1, 1, 10, 1, false, 0, Math.PI);

export function acabamento(m, predio, corpo, cores, andares, peDireito) {
  const { x0, x1, z0, z1, altura } = corpo;
  const y = altura + .44;
  const ligado = predio.alcancavel;
  const clara = ligado ? C.branco : cores.laje;
  const vidro = ligado ? lago : C.escuro;
  const base = ligado ? cores.parede : cores.laje;
  const cx = (x0 + x1) / 2;
  const bloco = (x, nivel, z, l, a, p, cor, c = 0) =>
    m.bloco({ x, y: nivel, z, l, a, p, cor, c });

  // Lanternim de vidro nervurado em módulos. As seções são semicilindros
  // fechados nas duas pontas. A nervura ocupa a junta entre os vidros.
  const ini = x0 + 8.22, fim = x1 - 10.45, z = z0 + 5.2;
  const vao = fim - ini;
  const modulos = Math.max(2, Math.ceil(vao / 5.2));
  const passo = vao / modulos;
  bloco((ini + fim) / 2, y, z, vao + .9, .68, 7.74, base, .12);
  if (predio.local) {
    const h = 2.52;
    const arco = (x, cor, l, a, r) => m.p.geometria(abobada, cor, {
      x, y: y + .68, z, rotZ: Math.PI / 2, escala: [a, l, r], curva: .64,
    });
    for (let i = 0; i <= modulos; i++) {
      const x = ini + passo * i;
      arco(x, clara, .32, h + .13, 3.68);
      if (i < modulos) arco(x + passo / 2, vidro, passo - .32, h, 3.53);
    }
    bloco((ini + fim) / 2, y + .68 + h + .03, z, vao + .65, .19, .42, clara);
  } else {
    // Nos anexos, a mesma base recebe uma pérgola com trepadeiras.
    for (let i = 0; i <= modulos; i++) {
      const x = ini + passo * i;
      for (const lado of [-1, 1]) bloco(x, y + .68, z + lado * 3.17, .38, 1.84, .38, C.cabelo);
      bloco(x, y + 2.52, z, .46, .26, 7.48, C.madeira);
      if (i === modulos) continue;
      bloco(x + passo / 2, y + .68, z, passo - .74, .48, 5.69, ligado ? pinho : C.escuro, .13);
      for (const d of [-1, 1]) m.gema({ x: x + passo / 2, z: z + d * 1.29,
        y: y + 1.2, r: 1.23, cor: ligado ? (d === 1 ? folha : C.planta) : cores.laje, escala: [1.22, .87, 1] });
    }
    for (let i = 0; i < 5; i++) {
      bloco(ini + vao / 2, y + 2.78, z + (i - 2) * 1.54,
        vao + .74, .23, .83, ligado ? C.madeira : C.cabelo, .04);
    }
  }

  // O pavilhão de acesso destaca a sede com uma lanterna mais alta.
  // Os beirais e as venezianas contornam os quatro lados.
  const tx = x1 - 5.26, tz = z0 + 5.14;
  const pe = predio.local ? 2.97 : 1.62;
  bloco(tx, y, tz, 7.52, pe, 7.45, base, .22);
  bloco(tx, y + pe, tz, 7.71, .36, 7.68, C.madeira, .08);
  bloco(tx, y + pe + .36, tz, 6.97, 1.46, 6.94, ligado ? pinho : C.escuro, .11);
  for (const lado of [-1, 1]) {
    for (const d of [-3.04, -1.04, 1.04, 3.04]) {
      bloco(tx + d, y + pe + .36, tz + lado * 3.55, .24, 1.46, .17, clara);
      bloco(tx + lado * 3.57, y + pe + .36, tz + d, .17, 1.46, .24, clara);
    }
  }
  bloco(tx, y + pe + 1.82, tz, 8.77, .41, 8.55, clara, .08);
  bloco(tx, y + pe + 2.23, tz, 7.95, .14, 7.77, cores.laje);
  for (const lado of [-1, 1]) {
    const x = tx + lado * 1.67;
    m.prisma({ x, y: y + pe + 2.37, z: tz, r: 1.32, rt: 1.02, a: .42, cor: C.madeira, lados: 10 });
    m.prisma({ x, y: y + pe + 2.79, z: tz, r: .76, a: .15, cor: C.escuro, lados: 10 });
  }

  // Canteiros baixos. A fileira começa depois da zona reservada ao alarme.
  const vasos = Math.floor((x1 - x0 - 9) / 7);
  const intervalo = (x1 - x0 - 9.5) / vasos;
  for (let i = 0; i < vasos; i++) {
    const x = x0 + 8 + (i + .5) * intervalo, z = z1 - 2.55;
    bloco(x, y, z, intervalo - .79, .54, 3.26, C.madeira, .1);
    bloco(x, y + .54, z, intervalo - 1.31, .6, 2.69, ligado ? pinho : cores.laje, .2);
    for (const d of [-1, 0, 1]) {
      const r = d === 0 ? 1.15 : .88;
      const cor = !ligado ? cores.laje : (i % 3 === 1 && d === 0) ? rosa : d === 1 ? folha : C.planta;
      m.gema({ x: x + d * 1.81, y: y + 1.15, z, r, cor, tipo: "dodeca", escala: [1, 1.19, 1.07] });
    }
  }
  // Rodapé, marquise e faixas envidraçadas no tardoz. A face frontal
  // permanece exclusiva para as janelas de estado, uma por sala.
  bloco(cx, .12, z1 + .17, x1 - x0, .39, .34, cores.laje);
  bloco(cx, .12, z0 - .17, x1 - x0, .39, .34, cores.laje);
  for (let i = 0; i < andares; i++) {
    const nivel = 1.28 + i * peDireito;
    bloco(cx, nivel, z0 - .07, x1 - x0 - 2.46, 1.58, .14, vidro);
    bloco(cx, nivel + 1.58, z0 - .28, x1 - x0 - 2.05, .16, .56, clara);
    for (let x = x0 + 1.25; x <= x1 - 1; x += 5.03) {
      bloco(x, nivel, z0 - .21, .24, 1.58, .14, base);
    }
  }
  const porta = z1 - 3;
  bloco(x1 + .066, .12, porta, .132, 2.58, 3.98, C.cabelo);
  bloco(x1 + .15, .12, porta, .047, 2.3, 3.35, vidro);
  bloco(x1 + .188, .12, porta, .04, 2.3, .15, clara);
  bloco(x1 + .66, 2.7, porta, 1.32, .22, 4.79, C.madeira);
  for (const lado of [-1, 1]) bloco(x1 + 1.11, .12, porta + lado * 2.15, .15, 2.58, .15, C.cabelo);
}
