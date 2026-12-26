// Reator de bordo. Todos os perfis dividem normais entre anéis, inclusive
// a câmara de plasma. As nervuras retas preservam o contraste do metal.
import { perfil } from "../base/volume.js";
import { distancia } from "../base/paletas.js";

const base = perfil([[0, .371, .371], [.083, .384, .384], [.174, .303, .303]], 10);
const suporte = perfil([[.16, .305, .305], [.229, .288, .288]], 10);
const coroa = perfil([[1.367, .317, .317], [1.469, .351, .351], [1.55, .251, .251]], 10);
const tomada = perfil([[1.55, .179, .179], [1.597, .164, .164], [1.632, .098, .098]], 8, { base: false });

// Moldes compartilhados por todos os provedores da mesma família. Só o
// miolo muda: suporte inferior e encaixe da calha ficam nas mesmas cotas.
function camara(lados, contorno, colunas, cintas, torcao = 0) {
  const secoes = [[.224, .266], ...contorno, [1.385, .266]];
  const vidro = perfil(secoes.map(([y, r]) => [y, r, r]), lados, {
    base: false, tampa: false,
    moldar(x, y, z) {
      const c = Math.cos(y * torcao), s = Math.sin(y * torcao);
      return [x * c - z * s, y, z * c + x * s];
    },
  });
  return { vidro, colunas, cintas };
}
const camaras = {
  stack: camara(8, [[.314, .261], [.421, .22], [1.24, .22], [1.355, .266]], 3, [.622, .921]),
  turbine: camara(8, [[.42, .26], [.71, .128], [.893, .128], [1.182, .26]], 4, [.764]),
  orb: camara(10, [[.464, .097], [.581, .172], [.798, .272], [1.015, .172], [1.132, .097]], 2, [.778]),
  prism: camara(5, [[.394, .275], [.63, .268], [.926, .236], [1.225, .258]], 3, [], 1.7),
  relay: camara(7, [[.42, .208], [.674, .208], [.744, .127], [.864, .127], [.934, .208], [1.195, .208]], 2, [.683, .874]),
  optic: camara(8, [[.482, .239], [.802, .139], [1.122, .239]], 2, []),
  coil: camara(8, [[.39, .165], [1.221, .165]], 2, [.45, .67, .89, 1.11]),
  array: camara(8, [[.379, .191], [1.218, .191]], 2, []),
};

export function reator(m, C, { x, z, y, ligado, ativo, design }) {
  const aceso = ligado && ativo;
  const luz = aceso ? .87 : ligado ? .1 : 0;
  const cor = aceso ? C.energiaClara : ligado ? C.energia : C.grafite;
  const forma = design?.shape ?? "stack";
  const { vidro, colunas, cintas } = camaras[forma];
  // Metais pigmentados dentro da paleta da estação, sem reutilizar
  // o código de cores dos estados. Sem identificação, mantém o aço.
  const esmalte = (rgb) => {
    const alvo = "#" + rgb.toString(16).padStart(6, "0");
    return [C.cobre, C.hidroponia, C.metal, C.polido, C.energia, C.projeto, C.projetoClaro]
      .reduce((a, b) => distancia(alvo, a) <= distancia(alvo, b) ? a : b);
  };
  const marca = ligado && design && design.key !== "generic";
  const tinta = marca ? esmalte(design.accent) : C.metal;
  const friso = marca ? esmalte(design.secondary) : C.metal;
  const aplicar = (g, c, emissao = 0, dy = 0, curva = .63) =>
    m.p.geometria(g, c, { x, y: y + dy, z, curva, emissao });
  aplicar(base, C.metal);
  aplicar(suporte, C.grafite);
  aplicar(vidro, aceso ? C.energia : ligado ? C.parede : C.laje, luz, 0, forma === "prism" ? 0 : .94);
  for (const h of [.285, 1.269]) {
    m.prisma({ x, z, y: y + h, r: .306, a: .065, lados: 8, cor, emissao: luz * .91 });
  }
  const inclinacao = forma === "coil" ? -.28 : forma === "orb" ? .43 : 0;
  for (const h of cintas) {
    m.prisma({ x, z, y: y + h, r: forma === "orb" ? .312 : .255, a: forma === "turbine" ? .08 : .042,
      lados: forma === "coil" ? 7 : 8, rotZ: inclinacao, cor: marca ? friso : cor, emissao: luz * .75 });
  }
  if (forma === "optic") {
    for (const h of [.55, 1.055]) {
      m.prisma({ x, y: y + h, z: z + .132, r: .187, a: .135, lados: 8, rotX: Math.PI / 2, cor: tinta });
      m.gema({ x, y: y + h, z: z + .266, r: 1, escala: [.133, .133, .082], cor, emissao: luz });
    }
  } else if (forma === "array") {
    for (let i = 0; i < 8; i++) {
      const a = (i + .5) * Math.PI / 4;
      m.bloco({ x: x + .23 * Math.sin(a), y: y + .411, z: z + .23 * Math.cos(a),
        a: .786, l: .063, p: .138, c: 0, rotY: a, cor: i % 2 ? tinta : friso });
    }
  }
  // Entre as colunas fica uma abertura de inspeção voltada ao corredor.
  for (let i = 0; i < colunas; i++) {
    const a = colunas === 3 ? -.55 + i * Math.PI * 2 / 3 : (i + .5) * Math.PI * 2 / colunas;
    const dx = .304 * Math.sin(a), dz = .304 * Math.cos(a);
    m.bloco({ x: x + dx, y: y + .124, z: z + dz, l: .084, a: 1.318, p: .066, c: 0, cor: C.grafite, rotY: a });
    m.bloco({ x: x + dx * 1.125, y: y + .351, z: z + dz * 1.125, l: .036, a: .872, p: .016, c: 0,
      cor: aceso ? C.luz : friso, rotY: a, emissao: luz });
  }
  aplicar(coroa, tinta);
  aplicar(tomada, C.grafite);
  // Lente que faz contato exato com a calha.
  m.prisma({ x, y: y + 1.632, z, a: .118, r: .094, rt: .061, lados: 8, cor, emissao: luz });
}
