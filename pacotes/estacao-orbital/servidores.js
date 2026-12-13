// Reator de bordo. Todos os perfis dividem normais entre anéis, inclusive
// a câmara de plasma. As nervuras retas preservam o contraste do metal.
import { perfil } from "../base/volume.js";

const base = perfil([[0, .371, .371], [.083, .384, .384], [.174, .303, .303]], 10);
const suporte = perfil([[.16, .305, .305], [.229, .288, .288]], 10);
const anel = perfil([[0, .306, .306], [.065, .306, .306]], 10, { base: false, tampa: false });
const vidro = perfil([
  [.224, .27, .27], [.314, .261, .261], [.421, .22, .22],
  [1.24, .22, .22], [1.355, .27, .27], [1.385, .27, .27],
], 12, { base: false, tampa: false });
const coroa = perfil([[1.367, .317, .317], [1.469, .351, .351], [1.55, .251, .251]], 10);
const tomada = perfil([[1.55, .179, .179], [1.597, .164, .164], [1.632, .098, .098]], 8, { base: false });

export function reator(m, C, { x, z, y, ligado, ativo }) {
  const aceso = ligado && ativo;
  const luz = aceso ? .87 : ligado ? .1 : 0;
  const cor = aceso ? C.energiaClara : ligado ? C.energia : C.grafite;
  const aplicar = (g, c, emissao = 0, dy = 0, curva = .63) =>
    m.p.geometria(g, c, { x, y: y + dy, z, curva, emissao });
  aplicar(base, C.metal);
  aplicar(suporte, C.grafite);
  aplicar(vidro, aceso ? C.energia : ligado ? C.parede : C.laje, luz, 0, .94);
  for (const h of [.285, 1.269]) aplicar(anel, cor, luz * .91, h);
  for (const h of [.622, .921]) {
    m.prisma({ x, z, y: y + h, r: .246, a: .034, lados: 10, cor, emissao: luz * .75 });
  }
  // Três finas colunas estruturais, ao redor do vidro. O intervalo
  // maior fica na direção de quem entra no corredor.
  for (const a of [-.55, 1.54, 3.63]) {
    const dx = .304 * Math.sin(a), dz = .304 * Math.cos(a);
    m.bloco({ x: x + dx, y: y + .124, z: z + dz, l: .084, a: 1.318, p: .066, c: 0, cor: C.grafite, rotY: a });
    m.bloco({ x: x + dx * 1.125, y: y + .351, z: z + dz * 1.125, l: .036, a: .872, p: .016, c: 0,
      cor: aceso ? C.luz : C.metal, rotY: a, emissao: luz });
  }
  aplicar(coroa, C.metal);
  aplicar(tomada, C.grafite);
  // Lente que faz contato exato com a calha.
  m.prisma({ x, y: y + 1.632, z, a: .118, r: .094, rt: .061, lados: 8, cor, emissao: luz });
}
