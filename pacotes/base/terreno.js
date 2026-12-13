// Chão dos pacotes. As unidades do mapa são as mesmas dos móveis e dos
// caminhos. O material é calculado no lugar e não depende de tempo ou textura.
import * as THREE from "three";

export function areaDoAndar(P) {
  const esquerda = P.ANDAR.centro[0] - P.ANDAR.tamanho[0] / 2;
  const direita = P.DATA_CENTER.centro[0] + P.DATA_CENTER.tamanho[0] / 2;
  return {
    x0: esquerda - 4.2, x1: Math.max(direita + 2, P.PRACA.centro[0] + P.PRACA.tamanho[0] / 2 + 7.2, esquerda + 23),
    z0: P.courts && direita - esquerda < 24 ? -12.3 : -16.2, z1: 13.7, esquerda, direita,
  };
}

export function limitesDosLotes(predios) {
  const lotes = predios.map(({ ancora: [x, z], pegada: p }) => ({
    x0: x + p.x0, x1: x + p.x1, z0: z + p.z0, z1: z + p.z1,
  }));
  return {
    lotes,
    x0: Math.min(...lotes.map((p) => p.x0)) - 8, x1: Math.max(...lotes.map((p) => p.x1)) + 8,
    z0: Math.min(...lotes.map((p) => p.z0)) - 9, z1: Math.max(...lotes.map((p) => p.z1)) + 9,
  };
}

/** Mantém a abertura real do porão mesmo quando se olha pelo fundo.
 * Um só material e uma só chamada inclusive no piso com quatro recortes. */
export function terreno(kit, grupo, { area, abertura, passo = 1, campus = false, cores, superficie }) {
  const { x0, x1, z0, z1 } = area;
  const alcance = Math.max(480, 4 * (x1 - x0), 4 * (z1 - z0));
  const fora = [x0 - alcance, x1 + alcance, z0 - alcance, z1 + alcance];
  const pontos = [];
  const plano = (a, b, c, d) => pontos.push(a, 0, c, a, 0, d, b, 0, c, b, 0, c, a, 0, d, b, 0, d);
  if (abertura) {
    const { x0: a, x1: b, z0: c, z1: d } = abertura;
    plano(fora[0], a, fora[2], fora[3]);
    plano(b, fora[1], fora[2], fora[3]);
    plano(a, b, fora[2], c);
    plano(a, b, d, fora[3]);
  } else plano(...fora);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pontos, 3));
  const uniformes = {
    centro: { value: new THREE.Vector2((x0 + x1) / 2, (z0 + z1) / 2) },
    raio: { value: new THREE.Vector2((x1 - x0) / (2 * passo), (z1 - z0) / (2 * passo)) },
    escala: { value: passo },
  };
  for (const [nome, cor] of Object.entries(cores)) uniformes[nome] = { value: new THREE.Color(kit.registrarCor(cor)) };
  const material = new THREE.MeshBasicMaterial({ color: Object.values(cores)[0] });
  material.defines = { CAMPUS: campus ? 1 : 0 };
  material.customProgramCacheKey = () => superficie;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniformes);
    shader.vertexShader = `
      varying vec2 mapa;
      uniform vec2 centro;
      uniform float escala;
      ${shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n mapa = (position.xz - centro) / escala;")}
    `;
    shader.fragmentShader = `
      varying vec2 mapa;
      uniform vec2 raio;
      ${Object.keys(cores).map((c) => "uniform vec3 " + c + ";").join("\n")}
      float sorte(vec2 q) {
        vec3 p = fract(q.xyx * vec3(.1031,.1030,.0973));
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float margem(vec2 p, vec2 r, float curva) {
        vec2 d = abs(p) - r + vec2(curva);
        return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - curva;
      }
      // Juntas com espessura de mundo. Somem progressivamente em vez
      // de cintilar com a rotação quando medem menos de um pixel.
      float juntas(vec2 p, float px) {
        vec2 q = abs(fract(p + .5) - .5);
        return (1. - smoothstep(.0, .016 + px, min(q.x, q.y))) * min(1., .024 / px);
      }
      ${superficie}
      ${shader.fragmentShader.replace("#include <color_fragment>", "diffuseColor.rgb = pintar(mapa, max(.001, length(dFdx(mapa))));")}
    `;
  };
  const malha = new THREE.Mesh(g, material);
  malha.name = "terrain";
  malha.renderOrder = 1;
  grupo.add(malha);
  return malha;
}

/** Registra o contorno de cada conjunto, inclusive pontes em L. A margem
 * pertence à peça. Uma árvore nunca cresce por cima de um trilho ou lote. */
export function reservarEspaco(lotes, pontes, folga = 0.9) {
  const ocupadas = lotes.slice();
  for (const { pontos, largura } of pontes) {
    for (let i = 1; i < pontos.length; i++) {
      const [x, z] = pontos[i - 1], [X, Z] = pontos[i];
      const m = (largura ?? 2.1) / 2 + folga;
      ocupadas.push({ x0: Math.min(x, X) - m, x1: Math.max(x, X) + m, z0: Math.min(z, Z) - m, z1: Math.max(z, Z) + m });
    }
  }
  return (x, z, l, p) => {
    const x0 = x - l / 2, x1 = x + l / 2, z0 = z - p / 2, z1 = z + p / 2;
    if (ocupadas.some((r) => x0 < r.x1 && x1 > r.x0 && z0 < r.z1 && z1 > r.z0)) return false;
    ocupadas.push({ x0, x1, z0, z1 });
    return true;
  };
}

/** Penumbra curta na borda da fundação. As manchas entram na mesma
 * malha das árvores, também no campus grande, e saem no modo leve. */
export function sombraDaFundacao(kit, grupo, predio, corpo) {
  const [ax, az] = predio.ancora;
  const n = Math.ceil((corpo.x1 - corpo.x0) / 5);
  const passo = (corpo.x1 - corpo.x0) / n;
  for (let i = 0; i < n; i++) {
    const x = ax + corpo.x0 + (i + .5) * passo;
    for (const frente of [false, true]) {
      const s = kit.sombra(passo * 2.56, frente ? 8.34 : 5.2, { y: .13, opacidade: frente ? .29 : .21 });
      s.position.set(x, .13, az + (frente ? corpo.z1 - .42 : corpo.z0 + .2));
      grupo.add(s);
    }
  }
}
