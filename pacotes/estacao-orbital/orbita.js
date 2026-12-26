// Plataforma em órbita baixa. Painéis, antenas e balizas são volumes.
// O espaço, a atmosfera e o convés compartilham uma única superfície.
import { areaDoAndar, limitesDosLotes, reservarEspaco, sombraDaFundacao, terreno } from "../base/terreno.js";
import { corpoDoPredio } from "./campus.js";
import { modelador } from "./formas.js";
import { C } from "./pecas.js";

const oceano = "#44798e", celula = "#5c669b";
export const ORBITA = [oceano, celula];
const cores = {
  cosmos: C.espaco, polo: C.hidroponia, lua: C.polido, gelo: C.luz,
  mar: oceano, violeta: celula, plasma: C.energia, bordo: C.metal, noite: C.grafite, liga: C.conves,
};
const superficie = `
  // Um campo de pontos com raio mínimo em pixels. As estrelas mais fracas
  // somem de longe, sem sobrepor amostras nem ter de animar a cena em repouso.
  float poeira(vec2 p, float px, float luz) {
    vec2 i = floor(p);
    float brilho = sorte(i);
    vec2 q = fract(p) - (.14 + .72 * vec2(sorte(i + 13.31), sorte(i - 1.83)));
    float r = (.02 + .029 * brilho) * luz;
    float d = length(q);
    float halo = 1. - smoothstep(0., r * 3.6 + px, d);
    float corpo = 1. - smoothstep(r * .17, r + px, d);
    return (halo * halo * .22 + corpo) * smoothstep(.49, 1., brilho) * min(1., 1.5 * r / px);
  }
  float manchas(vec2 p) {
    vec2 i = floor(p), q = fract(p);
    q = q * q * (3. - 2. * q);
    return mix(mix(sorte(i), sorte(i + vec2(1.,0.)), q.x),
               mix(sorte(i + vec2(0.,1.)), sorte(i + vec2(1.,1.)), q.x), q.y);
  }
  vec3 ceu(vec2 p, float px) {
    float alto = .5 + .5 * sin(.082 * p.x + .061 * p.y);
    float nuvem = sin(.12 * p.x - .086 * p.y + .8 * sin(.11 * p.y));
    vec3 cor = mix(cosmos, violeta, .095 * alto * alto + .065 * nuvem * nuvem);
    // A restrained Milky Way ribbon gives the station a sense of place without
    // adding meshes, textures, or another draw call. The broad bands disappear
    // naturally as the pixel footprint grows on narrow phone views.
    float faixa = .5 + .5 * sin(.043 * p.x - .071 * p.y + .9 * sin(.018 * p.x));
    float nevoeiro = smoothstep(.62, .98, faixa) * (1. - smoothstep(.0, 1., abs(p.x + .72 * p.y) / (raio.x * 1.9)));
    cor = mix(cor, mix(violeta, gelo, .22), .075 * nevoeiro);
    cor += gelo * poeira(p * .31 + 19.7, px * .31, .28) * .45;
    cor += gelo * poeira(p * .57, px * .57, .65) + lua * poeira(p * 1.29, px * 1.29, .49) * .43;
    // Curvatura do planeta além do casco. A sombra do terminador fica em
    // coordenadas do mundo, como o resto do relevo.
    vec2 q = p - vec2(.32 * raio.x, raio.y + 56.);
    float costa = length(q) - 49.;
    float dia = 1. - smoothstep(-31., 26., q.x);
    float halo = 1. - smoothstep(-.5, 5.6, costa);
    if (costa < 6.) {
      float curva = q.y + .0079 * q.x * q.x;
      vec2 faixa = vec2(.14 * q.x, .48 * curva + .16 * sin(.34 * q.x));
      float baixa = manchas(faixa);
      float nevoa = .61 * baixa + .26 * manchas(faixa * 2.9 + baixa) + .13 * manchas(faixa * 8.3);
      vec3 planeta = mix(noite, mix(mar, polo, .24 + .38 * nevoa), dia * .8);
      planeta += (.036 + .13 * dia) * gelo * smoothstep(.47, .81, nevoa);
      planeta += (.3 + .4 * dia) * mar * smoothstep(-7., .0, costa);
      cor = mix(cor, planeta, 1. - smoothstep(-px, px, costa));
      cor += mix(violeta, polo, dia) * (.45 * halo * halo);
      cor += mix(mar, gelo, dia) * .72 * (1. - smoothstep(.08, .68 + px, abs(costa)));
    }
    // Lua distante com um fino aro de luz.
    vec2 distancia = p - vec2(-.46 * raio.x, -raio.y - 8.6);
    vec2 satelite = (viewMatrix * vec4(distancia.x, 0., distancia.y, 0.)).xy / 2.52;
    float r = length(satelite);
    float fase = dot(vec3(satelite, sqrt(max(.0, 1. - r * r))), vec3(-.82, -.5, -.22));
    vec3 face = mix(mix(noite, violeta, .24), lua, .76 * max(fase, 0.));
    if (r < 1.) face *= .87 + .23 * manchas(distancia * 1.75);
    cor = mix(cor, face, 1. - smoothstep(1. - px * .32, 1. + px * .32, r));
    return cor;
  }
  vec3 pintar(vec2 p, float px) {
    #if CAMPUS == 1
      return ceu(p, px);
    #else
      float d = margem(p, raio, 2.05);
      float t = max(px, .015);
      if (d > t) {
        #ifdef CAMPUS_SURFACE
          campusSky = 1.;
        #endif
        return ceu(p, px);
      }
      vec2 q = (p + raio) / vec2(1.84, 2.8);
      float placa = sorte(floor(q));
      float sulco = juntas(q, px * .46);
      vec3 cor = mix(noite, liga, .63 + .24 * placa);
      cor *= 1. - .42 * sulco;
      float trilho = abs(d + 1.04);
      cor = mix(cor, noite, 1. - smoothstep(.12, .12 + t, trilho));
      cor = mix(cor, bordo, 1. - smoothstep(.025, .025 + t, abs(d + .44)));
      cor = mix(cor, noite, 1. - smoothstep(.21, .21 + t, abs(d)));
      cor += .9 * polo * (1. - smoothstep(.024, .07 + t, abs(d + .2)));
      cor += .15 * polo * (1. - smoothstep(.04, .55 + t, abs(d + .2)));
      return cor;
    #endif
  }
`;

// A travessa fica sob as células. Os painéis ocupam os dois lados
// da junta, preservando o vão da nacela central.
function asa(m, x, z, sens, s) {
  const barre = (dx, dz, y, l, a, p, cor, emissao = 0) => m.bloco({
    x: x + dx * s, z: z + dz * sens * s, y: y * s, l: l * s, a: a * s, p: p * s, c: 0, cor, emissao,
  });
  barre(0, 1.11, .04, .48, .29, 2.73, C.metal);
  barre(0, .64, .33, 1.46, .24, 1.2, C.grafite);
  barre(0, .64, .57, 1.1, .09, .49, C.cobre);
  barre(0, 2.64, .11, 9.47, .14, .34, C.metal);
  for (const lado of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const c = lado * (1.21 + k * 1.51);
      barre(c, 2.64, .25, 1.46, .09, 3.82, C.polido);
      barre(c, 2.64, .34, 1.33, .062, 3.61, celula);
      for (const j of [-1, 0, 1]) barre(c, 2.64 + j * .88, .402, 1.33, .012, .044, C.grafite);
      barre(c, 2.64, .414, .031, .012, 3.61, C.metal);
    }
    barre(lado * 4.87, 2.64, .21, .14, .12, .34, C.hidroponia, .85);
  }
}

function baliza(m, x, z, s, antena) {
  const peca = (y, a, r, rt, cor, emissao = 0) => m.prisma({ x, z, y: y * s, a: a * s, r: r * s, rt: rt * s, lados: 8, cor, emissao });
  peca(0, .26, .51, .45, C.grafite);
  peca(.26, .66, .36, .34, C.metal);
  peca(.92, .17, .35, .35, C.hidroponia, .91);
  peca(1.09, .18, .41, .34, C.grafite);
  if (!antena) return;
  peca(1.27, .67, .15, .12, C.cobre);
  peca(1.94, .36, .22, .81, C.metal);
  peca(2.3, .045, .8, .8, C.polido);
  peca(2.345, .41, .036, .036, C.cobre);
  m.gema({ x, y: 2.8 * s, z, r: .092 * s, cor: C.energiaClara, emissao: .66 });
}

function doca(m, x, z, s) {
  const aro = (r, y, a, cor, emissao = 0) => m.prisma({
    r: r * s, a: a * s, lados: 12, x, y: y * s, z, cor, emissao, rotY: Math.PI / 12,
  });
  aro(1.91, 0, .13, C.grafite);
  aro(1.7, .13, .04, C.metal);
  aro(1.57, .17, .035, C.hidroponia, .44);
  aro(1.46, .205, .02, C.laje);
  for (const lado of [-1, 1]) {
    m.bloco({ l: .12 * s, a: .012 * s, p: 1.68 * s, x: x + .44 * s * lado, y: .225 * s, z, c: 0, cor: C.polido });
    baliza(m, x + lado * s * 2.11, z - 1.45 * s, .69 * s, false);
  }
  m.bloco({ l: .76 * s, a: .012 * s, p: .14 * s, x, y: .225 * s, z, c: 0, cor: C.polido });
}

export function conves(kit, grupo, m, P) {
  const area = areaDoAndar(P);
  terreno(kit, grupo, { area, abertura: P.PORAO, cores, superficie });
  const { x0, x1, z0, z1, esquerda, direita } = area;
  // Recessed observatories. The orbit model and navigation lights are
  // part of the floor batch, with no extra materials or animation loop.
  for (const [x, z, slot] of P.courts ?? []) {
    const band = (r, y, a, cor, emissao = 0) => m.prisma({ x, z, r, y, a, cor, emissao, lados: 12 });
    band(1.79, .2, .13, C.grafite);
    band(1.61, .33, .044, C.hidroponia, .4);
    band(1.53, .374, .036, C.laje);
    const tall = slot % 2 === 0;
    band(tall ? .82 : .61, .41, .24, C.metal);
    band(tall ? .68 : .51, .65, .055, C.cobre);
    band(.17, .705, .18, C.energiaClara, .47);
    const r = tall ? .74 : .42;
    m.gema({ x, z, y: .88 + r, r, cor: tall ? celula : C.polido });
    for (let i = 0; i < 10; i++) {
      const t = i * Math.PI / 5;
      const p = (a) => [x + Math.cos(a) * (r + .42), .88 + r + Math.cos(a) * .28, z + Math.sin(a) * (r + .42)];
      m.haste(p(t), p(t + Math.PI / 5), .033, C.energiaClara, { lados: 4 });
      if (i === slot) {
        const [sx, sy, sz] = p(t);
        m.gema({ x: sx, y: sy, z: sz, r: .14, cor: C.polido });
      }
    }
  }
  const n = Math.min(5, Math.floor((x1 - x0) / 15));
  for (let i = 0; i < n; i++) {
    const x = x0 + (x1 - x0) * (i + .5) / n;
    for (const lado of [-1, 1]) {
      const z = lado > 0 ? z1 : z0;
      asa(m, x, z, lado, 1.11);
      baliza(m, x + 4.65, z - 1.23 * lado, .83, i % 3 === 0);
    }
  }
  // O caminho da fila fica à frente da laje. As docas começam além
  // do último sofá e a antena do fundo só depois dos três distritos.
  const fila = P.PRACA.centro[0] + P.PRACA.tamanho[0] / 2 + 6.4;
  for (let x = fila + 3.2; x < x1 - 3.05; x += 15.6) doca(m, x, 9.35, 1.05);
  for (let x = esquerda + 24.4; x < direita - 1.5; x += 9.85) baliza(m, x, -12.45, 1.31, true);
  for (const x of [x0 + 1.2, x1 - 1.2]) {
    for (const z of [-7.5, -.32, 7.25]) baliza(m, x, z, .85, z < -7);
  }
}

export function montarEntorno(kit, grupo, { predios, pontes }) {
  if (!predios.length) return;
  const area = limitesDosLotes(predios);
  for (const p of predios) sombraDaFundacao(kit, grupo, p, corpoDoPredio(p));
  const livre = reservarEspaco(area.lotes, pontes);
  terreno(kit, grupo, { area, passo: 3.65, campus: true, cores, superficie });
  const m = modelador(kit.pincel());
  for (const r of area.lotes) {
    const n = Math.max(1, Math.floor((r.x1 - r.x0) / 18));
    for (let i = 0; i < n; i++) {
      const x = r.x0 + (r.x1 - r.x0) * (i + .5) / n;
      for (const lado of [-1, 1]) {
        const z = lado > 0 ? r.z1 : r.z0;
        if (livre(x, z + lado * 3.85, 15.6, 7.6)) asa(m, x, z, lado, 1.51);
      }
    }
    const x = r.x1 - 2.3, z = r.z1 - 2.3;
    baliza(m, x, z, 2.3, true);
  }
  grupo.add(m.p.malha());
}
