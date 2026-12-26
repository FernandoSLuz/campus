// O mesmo jardim visto de duas escalas. Na vista de andar as bordas da laje,
// da praça e da sala de servidores delimitam o que pode receber um canteiro.
// No mapa ficam livres também os caminhos dos viajantes entre ambientes.
import { areaDoAndar, limitesDosLotes, reservarEspaco, sombraDaFundacao, terreno } from "../base/terreno.js";
import { tramos } from "../base/pontes.js";
import { corpoDoPredio } from "./campus.js";
import { modelador } from "./formas.js";
import { C, JARDIM } from "./pecas.js";
export { JARDIM };

const pedra = C.branco, mureta = C.piso, barro = C.madeira, musgo = C.planta;
const [pinho, folha, rosa, lago] = JARDIM;
const folhas = [
  [pinho, C.planta, folha], [C.planta, folha, folha],
  [rosa, rosa, rosa], [pinho, pinho, C.planta],
];

const cores = {
  patio: C.praca, junta: C.madeira, granito: C.piso, cal: C.branco,
  grama: musgo, claro: folha, profundo: lago, agua: lago, espuma: C.branco,
};

const superficie = `
  // Stable world coordinates keep short waves attached to the shoreline
  // when the user rotates the map or opens a different floor.
  float ripples(vec2 p) {
    vec2 cell = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(sorte(cell), sorte(cell+vec2(1,0)), f.x),
               mix(sorte(cell+vec2(0,1)), sorte(cell+vec2(1,1)), f.x), f.y);
  }
  vec3 pintar(vec2 p, float px) {
    float d = margem(p, raio, 1.4);
    float largura = max(.035, px);
    vec2 q = p + raio;
    float bloco = sorte(floor(q / 1.65));
    float luz = .5 + .25 * sin(.23 * p.x + .16 * p.y) + .25 * sin(.35 * p.y - .07 * p.x);
    vec3 gramado = mix(grama, claro, .12 + .66 * luz) * vec3(.58,.91,.72);
    gramado *= .81 + .26 * ripples(p * .67) + .09 * ripples(p * 4.);
    gramado *= .98 + .021 * sorte(floor(p * .66)) + .015 * bloco;
    vec3 piso = mix(patio, granito, .16 + .35 * bloco) * vec3(1.,.86,.73);
    piso = mix(piso, junta, .39 * juntas(q / 1.65, px / 1.65));
    #if CAMPUS == 1
      // Alameda de cedros, caminho entre os prédios e passeio à beira d'água.
      vec3 miolo = gramado;
      float eixo = min(abs(p.x + .21 * raio.x), abs(p.y - .25 * raio.y));
      miolo = mix(miolo, piso, 1. - smoothstep(.6, .6 + largura, eixo));
      miolo = mix(miolo, piso, 1. - smoothstep(.57, .57 + largura, abs(d + .35)));
    #else
      vec3 miolo = mix(piso, granito, .74 * (1. - smoothstep(.04, .04 + largura, abs(d + .45))));
      miolo = mix(miolo, cal, .64 * (1. - smoothstep(.03, .03 + largura, abs(d + .61))));
    #endif
    vec3 cor = mix(miolo, gramado, smoothstep(0., largura, d));
    // A borda do terraço e a sombra curta dão a altura do degrau.
    cor = mix(cor, cal, 1. - smoothstep(.11, .11 + largura, abs(d + .04)));
    cor *= 1. - .17 * (1. - smoothstep(.0, .56, abs(d - .21))) * smoothstep(.05,.16,d);
    float pista = abs(d - 5.1);
    cor = mix(cor, mix(piso, granito, .25), 1. - smoothstep(.92, .92 + largura, pista));
    cor *= .969 + .044 * luz;
    // Um canal contorna o parque. A linha da água acompanha o terreno
    // na rotação, e os reflexos curtos desaparecem à distância.
    float costa = d - 8.5 + .96 * sin(p.x * .22 + .4 * p.y) + .72 * sin(.15 * p.y - .21 * p.x);
    if (costa > -.35) {
      #ifdef CAMPUS_SURFACE
        campusWater = smoothstep(0., .1 + largura, costa);
      #endif
      float bank = ripples(.45*p);
      float depth = smoothstep(.05, 7., costa + 2.1*bank);
      vec3 rio = mix(agua * vec3(.38,1.35,1.28), profundo * vec3(.026,.22,.46), depth);
      vec2 current = mat2(.707,.707,-.707,.707) * p;
      float swell = ripples(current*vec2(.12,.68));
      float wave = ripples(current*vec2(.53,2.6) + 2.2*swell);
      float light = smoothstep(.6,.92,wave) * (.18 + .82*swell);
      rio *= .71 + .32 * swell + .20 * wave;
      rio += espuma * light * (.041 + .13 * (1.-depth));
      float crest = abs(costa - .41 - .43*wave);
      rio += espuma * (1. - smoothstep(.015,.10+px,crest)) * .57 * bank;
      rio *= .53 + .47 * smoothstep(.0,1.15,costa);
      vec2 cel = current * vec2(.57, 1.45);
      cel.x += sorte(vec2(1., floor(cel.y)));
      cel.y += .12 * sin(.82 * p.x - .28 * p.y);
      vec2 meio = abs(fract(cel) - .5);
      float reflexo = 1. - smoothstep(.015, .065 + px, meio.y);
      reflexo *= (1. - smoothstep(.06,.26,meio.x)) * smoothstep(.67, .96, sorte(floor(cel)));
      rio = mix(rio, espuma, reflexo * .31 * min(1., .1 / px));
      rio *= .98 + .04 * luz;
      cor *= 1. - .27 * smoothstep(-.65,-.35,costa);
      cor = mix(cor, mix(espuma,junta,.34), smoothstep(-.34,-.24,costa));
      cor = mix(cor, rio, smoothstep(.0, .08 + largura, costa));
    }
    return cor;
  }
`;

function jardineiro(m, sombra) {
  const bloco = (x, y, z, l, a, p, cor, c = 0) => m.bloco({ x, y, z, l, a, p, c, cor });
  function arvore(x, z, s, i, y = 0) {
    const [escura, media, clara] = folhas[(i * 7 + Math.floor(i / 5)) % folhas.length];
    const alta = i % 4 === 0;
    const a = alta ? 1.66 : 1.08;
    m.prisma({ x, y, z, r: .18 * s, rt: .085 * s, a: 1.67 * s, lados: 5, cor: C.cabelo });
    m.haste([x, y + s * .74, z], [x - s * .4, y + s * 1.38, z + .08 * s], .079 * s, C.cabelo, { lados: 4, rt: .04 * s });
    const copa = (dx, dy, dz, r, cor, altura) => m.gema({
      x: x + dx * s, y: y + dy * s, z: z + dz * s, r: r * s, cor, rotY: i * 1.8, escala: [1, altura, .92],
    });
    copa(-.27, 1.53, .16, .76, escura, 1);
    copa(.22, 1.81, -.11, .81, media, a);
    if (!alta) copa(-.12, 2.26, -.12, .63, clara, .98);
    else copa(.12, 2.65, -.09, .49, clara, 1.63);
    // Alternate small shoots and side branches, within the original crown.
    if (i % 3 !== 0) {
      copa(.64, 1.55, .27, .44, escura, 1.19);
      copa(-.55, 1.94, -.24, .39, media, 1.28);
      copa(.04, 2.16, .45, .35, clara, 1.09);
    }
    sombra(x + s * .43, z + s * .33, s * 3.8, s * 2.9, y + .015, .27);
  }
  function moita(x, z, s, i, y = 0) {
    for (const j of [-1, 0, 1]) m.gema({
      x: x + s * j * .38, y: y + .3 * s, z: z + j * .13 * s, r: s * (j ? .42 : .54),
      rotY: j + i, escala: [1, j ? .85 : 1.05, .91], cor: (j + i) % 2 ? musgo : folha,
    });
    sombra(x, z + .12 * s, 2 * s, 1.2 * s, y + .017, .31);
  }
  function banco(x, z, s) {
    for (const lado of [-1, 1]) bloco(x + lado * s * .8, 0, z, s * .16, s * .4, s * .62, C.escuro);
    for (let i = -1; i <= 1; i++) bloco(x, .4 * s, z + i * .24 * s, 2.2 * s, .12 * s, .21 * s, C.madeira);
    for (const lado of [-1, 1]) bloco(x + lado * .8 * s, .52 * s, z - .27 * s, .08 * s, .5 * s, .09 * s, C.escuro);
    bloco(x, .71 * s, z - .18 * s, 2.21 * s, .31 * s, .09 * s, C.madeira);
    sombra(x + .1 * s, z, 3.2 * s, 1.7 * s, .014, .4);
  }
  function luz(x, z, s) {
    bloco(x, 0, z, .22 * s, .21 * s, .22 * s, mureta);
    bloco(x, .21 * s, z, .09 * s, 1.34 * s, .09 * s, C.escuro);
    m.bloco({ x, y: 1.55 * s, z, l: .26 * s, a: .4 * s, p: .26 * s, cor: pedra, c: .03, emissao: .67 });
    bloco(x, 1.95 * s, z, .32 * s, .065 * s, .32 * s, C.laje);
    sombra(x, z, .72 * s, .59 * s, .013, .3);
  }
  return { arvore, moita, banco, luz, bloco };
}

// A sombra dos objetos de fora entra na mesma malha das sombras do andar.
export function jardimDoAndar(kit, grupo, m, P, sombra) {
  const area = areaDoAndar(P);
  const { x0, x1, z0, z1, esquerda, direita } = area;
  terreno(kit, grupo, { area, abertura: P.PORAO, cores, superficie });
  const { arvore, moita, banco, luz, bloco } = jardineiro(m, sombra);
  for (const [x, z, slot] of P.courts ?? []) {
    const pond = slot % 3 === 2;
    bloco(x, .2, z, 4.6, .13, 3.36, barro, .06);
    bloco(x, .33, z, 4.35, .045, 3.11, musgo);
    if (pond) {
      bloco(x + .48, .375, z, 2.68, .08, 2.34, pedra, .04);
      bloco(x + .48, .455, z, 2.44, .025, 2.1, lago);
      for (let j = 0; j < 3; j++) {
        bloco(x + .16 + .37 * j, .48, z - .55 + .44 * j, .45, .012, .07, pedra);
      }
    } else {
      arvore(x - .87, z - .04, slot % 2 ? .83 : 1.02, slot + 1, .375);
      moita(x + .22, z - .58, .64, slot, .375);
    }
    moita(x + (pond ? -1.42 : 1.36), z + .42, .73, slot + 1, .375);
    sombra(x + .12, z + .23, 5.84, 4.4, .211, .27);
  }
  // Fileiras irregulares entre a calçada interna e a pista externa.
  const n = Math.min(15, Math.ceil((x1 - x0) / 5.8));
  for (let j = 0; j < n; j++) {
    const x = x0 + (j + .5) * (x1 - x0) / n;
    for (const lado of [-1, 1]) {
      const i = j + (lado === 1 ? n + 2 : 0);
      const z = (lado === 1 ? z1 : z0) + lado * (1.5 + .65 * Math.sin(i * 7));
      if (i % 5 === 1) banco(x, z, .94);
      else arvore(x, z, .84 + (i % 5) * .087, i);
      if (i % 3 !== 2) moita(x + 1.84, z + .19, .72, i);
      if (i % 4 === 1) luz(x - 1.66, z, 1.06);
    }
  }
  for (const [x, i] of [[x0 - 1.63, 11], [x1 + 1.76, 21]]) {
    for (let j = 0; j < 5; j++) {
      const z = z0 + 2.3 + j * 6;
      if (j === 2) luz(x, z, 1.18);
      else arvore(x + Math.sin(j * 11) * .35, z, .88 + (j % 3) * .16, i + j);
      moita(x, z + 1.9, .67, i + j);
    }
  }
  // O passeio entre a doca e os servidores tem canteiros com borda
  // de terracota. Nunca avançam sobre a faixa das mesas de ferramentas.
  for (let x = esquerda + 25.5, j = 0; x < direita - 1.9; x += 7.25, j++) {
    const z = -12.63;
    bloco(x, 0, z, 5.4, .22, 2.64, barro, .075);
    bloco(x, .22, z, 5.15, .08, 2.4, musgo, .02);
    arvore(x - 1.29, z, 1.02, j + 12, .3);
    moita(x + .78, z, 1.06, j, .3);
    if (j % 2 === 0) banco(x + .55, z + 2.03, .93);
  }
  // O terraço começa depois da última posição reservada para a fila.
  const fimDaFila = P.PRACA.centro[0] + P.PRACA.tamanho[0] / 2 + 6.55;
  for (let x = fimDaFila + 2, i = 0; x < x1 - 1.98; x += 6.9, i++) {
    if (i % 3 === 0) {
      banco(x, 9.7, 1.13);
      luz(x + 1.68, 9.7, .9);
    } else {
      bloco(x, 0, 9.38, 3.86, .24, 2.4, mureta, .075);
      bloco(x, .24, 9.38, 3.62, .095, 2.16, musgo);
      moita(x - .84, 9.4, .77, i, .335);
      arvore(x + .76, 9.4, .94, i + 4, .335);
    }
  }
  // Pontos de luz baixos ao longo da borda da central.
  luz(direita + .96, -7.7, .84);
  luz(direita + .96, 2.6, .84);
  for (const z of [-8.1, -2.2]) moita(esquerda - 2.54, z, 1.11, 1);
}


export function montarEntorno(kit, grupo, { predios, pontes }) {
  if (!predios.length) return;
  const area = limitesDosLotes(predios);
  const { x0, x1, z0, z1, lotes } = area;
  terreno(kit, grupo, { area, passo: 3.6, campus: true, cores, superficie });
  for (const p of predios) sombraDaFundacao(kit, grupo, p, corpoDoPredio(p));
  const livre = reservarEspaco(lotes, pontes);
  const sombra = (x, z, l, p, y, opacidade) => {
    const s = kit.sombra(l, p, { y, opacidade });
    s.position.set(x, y, z);
    grupo.add(s);
  };
  const m = modelador(kit.pincel());
  const { arvore, moita, luz, banco } = jardineiro(m, sombra);
  // A sombra dos apoios fixos independe do estado da ligação. O centro
  // removível fica livre para abrir sem remontar o jardim.
  for (const { pontos, largura } of pontes) {
    for (const { centro: [x, z], comp, emX } of tramos(pontos, largura, true).partes) {
      const n = Math.ceil(comp / 6);
      for (let i = 0; i < n; i++) {
        const d = comp * ((i + .5) / n - .5);
        sombra(x + (emX ? d : 0) + .59, z + (emX ? 0 : d) + .48, emX ? 11 : 4.8, emX ? 4.8 : 11, .019, .22);
      }
    }
  }
  // Um caminho de pedra, entrada com balizadores e um jardim com bancos
  // são proporcionais ao terreno do ambiente, mesmo no primeiro acesso.
  for (const r of lotes) {
    const cx = (r.x0 + r.x1) / 2;
    const cz = (r.z0 + r.z1) / 2;
    sombra(cx + 1.8, cz + 1.4, (r.x1 - r.x0) * 1.5, 42, .012, .34);
    const n = Math.max(3, Math.floor((r.x1 - r.x0) / 7));
    for (let i = 0; i < n; i++) {
      const x = r.x0 + (r.x1 - r.x0) * (i + .5) / n;
      if (livre(x, r.z0 - 4.7, 5.65, 5.65)) arvore(x, r.z0 - 4.7, 1.78 + .25 * (i % 3), i);
      if (livre(x, r.z1 + 4.3, 5.65, 5.65)) {
        if (i % 4 === 1) banco(x, r.z1 + 4.3, 1.89);
        else if (i % 3 === 1) moita(x, r.z1 + 4.3, 2.53, i);
        else arvore(x, r.z1 + 4.3, 1.82 + .18 * (i % 2), i + 4);
      }
    }
    // A entrada do prédio é alinhada à praça de embarque.
    if (livre(r.x0 - 4, r.z1 - 6, 5, 5)) luz(r.x0 - 4, r.z1 - 6, 2.15);
  }
  // Um jardim de leitura junto à alameda, onde os lotes deixam espaço.
  // Procurar a partir do cruzamento evita que uma grade fixa perca todo
  // o canteiro por causa de uma única esquina da ponte.
  const eixoX = (x0 + x1) / 2 - .105 * (x1 - x0);
  const eixoZ = (z0 + z1) / 2 + .125 * (z1 - z0);
  const candidatos = [];
  for (const lado of [1, -1]) for (const sinal of [-1, 1]) {
    for (const afastar of [0, 6, 12]) {
      candidatos.push([eixoX + lado * (17 + afastar), eixoZ + sinal * (13 + afastar / 2)]);
    }
  }
  for (const [x, z] of candidatos) {
    if (x < x0 + 17 || x > x1 - 17 || z < z0 + 13 || z > z1 - 13 || !livre(x, z, 30, 21)) continue;
    const bacia = (y, a, r, rt, cor) => m.prisma({ x, z, y, a, r, rt, cor, lados: 16, escala: [1.46, 1, 1] });
    bacia(0, .19, 6.9, 6.72, mureta);
    bacia(.19, .39, 6.16, 6.32, pedra);
    bacia(.58, .105, 5.73, 5.65, lago);
    bacia(.685, .78, 1.72, .94, mureta);
    bacia(1.465, .48, 1.54, 2.27, pedra);
    bacia(1.945, .115, 2.13, 2.03, lago);
    bacia(2.06, 1.32, .41, .21, pedra);
    m.gema({ x, z, y: 3.82, r: .58, cor: C.madeira });
    sombra(x + .29, z + .38, 24, 17, .016, .26);
    for (const lado of [-1, 1]) {
      banco(x - lado * 4.82, z + lado * 8.29, 1.95);
      moita(x + lado * 4.82, z + lado * 8.29, 2, 3);
      arvore(x + lado * 12, z - lado * 4.6, 2.63, lado === 1 ? 2 : 4);
      luz(x - lado * 11.58, z - lado * 4.42, 2.08);
    }
    break;
  }
  for (let j = 0; j < 4; j++) {
    const deLado = j % 2;
    const n = Math.ceil((deLado ? z1 - z0 : x1 - x0) / 11);
    for (let i = 0; i < n; i++) {
      const q = (i + .5) / n;
      const a = 6.4 + 1.2 * Math.cos(i * 3.72);
      const x = deLado ? (j === 1 ? x0 - a : x1 + a) : x0 + (x1 - x0) * q;
      const z = deLado ? z0 + (z1 - z0) * q : (j === 0 ? z0 - a : z1 + a);
      if (!livre(x, z, 7, 7)) continue;
      if ((i + 2 * j) % 6 === 0) luz(x, z, 2.6);
      else arvore(x, z, 2.25 + .25 * (i % 5), i + j * 5);
    }
  }
  grupo.add(m.p.malha());
}
