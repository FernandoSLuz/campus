// Tripulantes do Orbital. A viseira, os LEDs e os receptores laterais
// giram no mesmo eixo, inclusive quando o robô baixa a cabeça no console.
import * as THREE from "three";
import { cabecaArticulada, corpo, entre, molde, PEITO, perfil, pernaEmPe, pernaSentada, pt } from "../base/volume.js";

const lados = [-1, 1];
const chapa = new THREE.PlaneGeometry();
const disco = new THREE.CircleGeometry(1, 8);
const led = new THREE.CircleGeometry(1, 5);
const botao = new THREE.OctahedronGeometry(1);
const esfera = new THREE.IcosahedronGeometry(1, 0);
const pino = new THREE.CylinderGeometry(.066, .084, .057, 7);
const fone = new THREE.CylinderGeometry(.118, .118, .063, 8).rotateZ(Math.PI / 2);
const sinal = new THREE.CylinderGeometry(.081, .081, .017, 7).rotateZ(Math.PI / 2);
const cume = perfil([[0, .173, .151], [.08, .14, .117], [.133, .063, .045]], 8, { base: false });
const capota = perfil([
  [.135, .325, .286], [.223, .307, .263], [.293, .174, .15],
], 10, { expoente: .66, base: false });
const alcance = perfil([[-.017, .273, .123], [.015, .258, .124]], 8, { expoente: .57 });
const casco = perfil([
  [-.251, .172, .164], [-.225, .258, .212], [-.144, .311, .244],
  [.098, .327, .259], [.19, .3, .247], [.257, .224, .181], [.278, .131, .121],
], 12, { expoente: .72 });
const cascoLeve = perfil([
  [-.231, .237, .196], [.024, .361, .271], [.253, .236, .207],
], 8, { expoente: .66, moldar: (x, y, z) => [x, y, Math.min(z, .214)] });
const lente = (x, y, z) => [x, y, Math.min(z, .296)];
const visor = perfil([
  [-.159, .156, .082, .169], [-.132, .242, .13, .167],
  [-.078, .286, .156, .167], [.061, .292, .156, .166],
  [.121, .258, .154, .157], [.152, .167, .096, .167],
], 12, { expoente: .58, moldar: lente });
const visorLeve = new THREE.ShapeGeometry(new THREE.Shape([
  [-.244, -.075], [-.196, -.141], [.196, -.141], [.244, -.075],
  [.244, .08], [.185, .133], [-.185, .133], [-.244, .08],
].map(([x, y]) => new THREE.Vector2(x, y))));
const peito = (x, y, z) => [x, y, Math.min(z, PEITO.frente)];
const colete = perfil([
  [.062, .173, .147], [.149, .213, .224], [.317, .235, .228],
  [.416, .243, .22], [.468, .202, .164], [.495, .135, .117],
], 10, { expoente: .6, moldar: peito });
const coleteLeve = perfil([
  [0, .187, .143], [.4, .261, .234], [.494, .159, .114],
], 6, { expoente: .58, moldar: peito, tampa: false });
const cinta = perfil([[-.064, .168, .135], [-.015, .2, .16], [.106, .194, .171]], 8, { expoente: .65 });
const gola = perfil([[.46, .188, .171], [.514, .144, .133]], 8, { base: false });
const bota = perfil([[0, .092, .134, .048], [.069, .094, .142, .042], [.135, .074, .085, -.008]], 7, { expoente: .62 });

function tela(aplicar, C, { pose, simples, pisca, roupa, variante }) {
  aplicar(simples ? visorLeve : visor, C.espaco, 0, 0, simples ? .222 : 0, { curva: .92 });
  const dorme = pose === "dormindo";
  const feliz = pose === "pedindo" || pose === "festa";
  const alerta = pose === "desespero";
  const foco = pose === "digitando";
  const frente = simples ? .228 : .3;
  const brilho = dorme ? C.metal : alerta ? C.energiaClara : foco ? C.hidroponia : C.luz;
  const emissao = dorme ? .02 : .98;
  for (const lado of lados) {
    const x = lado * .112;
    if (dorme || pisca) {
      aplicar(chapa, brilho, x, -.038, frente, { escala: [.084, .022, 1], emissao });
    } else if (feliz) {
      for (const d of lados) aplicar(chapa, brilho, x + d * .027, .001, frente, {
        escala: [.034, .096, 1], rotZ: d * .76, emissao,
      });
    } else if (alerta) {
      aplicar(chapa, brilho, x, .025, frente, { escala: [.046, .108, 1], rotZ: lado * .18, emissao });
      if (!simples) aplicar(led, brilho, x + lado * .012, -.062, frente, { escala: [.023,.023,1], emissao });
    } else if (foco) {
      aplicar(chapa, brilho, x, -.019, frente, { escala: [.102, .047, 1], rotZ: lado * .26, emissao });
      if (!simples) aplicar(chapa, C.luz, x, -.023, frente + .003, { escala: [.028,.043,1], emissao });
    } else {
      aplicar(simples ? led : disco, brilho, x, -.008, frente, { escala: [.042, .062, 1], emissao });
    }
    if (!simples) {
      aplicar(chapa, roupa, x + lado * .049, -.083, .299, { escala: [.069, .019, 1], emissao: dorme ? 0 : .64 });
      aplicar(fone, C.grafite, lado * .319, -.013, -.012, { curva: .37 });
      aplicar(sinal, variante % 2 ? C.cobre : roupa, lado * .356, -.013, -.012, { emissao: dorme ? 0 : .38 });
      aplicar(botao, brilho, lado * .364, -.013, -.012, { escala: [.019,.052,.048], emissao, radial: true });
    }
  }
  if (simples) return;
  // Reflexo cortado na parte superior do vidro e grelha sob o visor.
  aplicar(chapa, C.conves, -.036, .095, .299, { escala: [.259, .022, 1], rotZ: .035 });
  if (feliz || dorme) aplicar(chapa, brilho, 0, -.075, frente, { escala: [feliz ? .083 : .036, .02, 1], emissao });
  for (const i of [-1, 0, 1]) aplicar(chapa, C.grafite, i * .037, -.186, .239, { escala: [.017, .034, 1] });
}

function antenas(m, aplicar, ponto, C, { s, simples, cabelo, cabeloTipo, roupa, variante, pose }) {
  const pulso = pose === "dormindo" ? 0 : pose === "festa" ? 1 : .74;
  const canal = variante < 2 ? C.hidroponia : C.energiaClara;
  if (simples) {
    if (cabeloTipo === "bone" || cabeloTipo === "franja") {
      aplicar(chapa, cabelo, 0, .168, .271, { escala: [.465, .194, 1], rotX: -Math.PI / 2 });
    } else aplicar(botao, roupa, 0, .25, -.055, { escala: [.09, .066, .092], radial: true });
    return;
  }
  switch (cabeloTipo) {
    case "bone":
      aplicar(capota, cabelo);
      aplicar(alcance, cabelo, 0, .155, .251);
      aplicar(chapa, canal, 0, .156, .376, { escala: [.242, .022, 1], emissao: pulso });
      break;
    case "franja":
      aplicar(alcance, cabelo, 0, .159, .203);
      for (const lado of lados) aplicar(botao, cabelo, lado * .192, .23, -.015, {
        escala: [.068,.135,.111], rotZ: -lado * .45, radial: true,
      });
      break;
    case "coque":
      aplicar(cume, cabelo, 0, .264, -.036);
      aplicar(esfera, canal, 0, .387, -.036, { escala: [.103,.061,.082], emissao: pulso, radial: true });
      break;
    case "rabo":
      m.haste(pt(ponto(0, .088, -.23)), pt(ponto(.048, -.214, -.372)), .053 * s, cabelo, { lados: 6, rt: .028 * s });
      aplicar(esfera, roupa, .048, -.212, -.372, { escala: .067, emissao: .54, radial: true });
      aplicar(pino, C.conves, 0, .289, -.037);
      break;
    case "cacheado":
      for (const [dx, dz] of [[-.113, -.062], [.113, -.062], [0, .104]]) {
        aplicar(pino, dz > 0 ? canal : cabelo, dx, .286, dz, { curva: .35, escala: [1,1.52,1], emissao: dz > 0 ? pulso : 0 });
      }
      break;
    default: {
      const dupla = cabeloTipo === "curto";
      for (const d of dupla ? lados : [1]) {
        const x = dupla ? .221 : .108;
        const y = dupla ? .415 : .496;
        m.haste(pt(ponto(d * (dupla ? .135 : .046), .241, -.067)), pt(ponto(d * x, y, -.098)),
          .023 * s, cabelo, { lados: 5, rt: .013 * s, aberta: true });
        aplicar(esfera, canal, d * x, y, -.098, { escala: [.057,.046,.052], emissao: pulso, radial: true });
        aplicar(botao, roupa, d * (dupla ? .135 : .046), .241, -.067, { escala: [.082,.074,.087], radial: true });
      }
    }
  }
}

export function tripulante(m, P, C, {
  roupa = C.projeto, pele = C.polido, cabelo = C.metal, cabeloTipo = "franja", calca = C.grafite,
  pose = "parado", giroCabeca = 0, cabecaDesvio, variante = 0, ...dados
}) {
  const opcoes = { ...dados, pose, roupa, pele, cabelo, cabeloTipo, variante };
  const { s, rotY, sentado, simples } = opcoes;
  const { cintura, aplicar, marcar, pes, bracos, teclando } = corpo(m, P, s, rotY, opcoes);
  const por = molde(m, s, { ponto: P, rotY });
  aplicar(simples ? coleteLeve : colete, roupa);
  if (!simples) {
    aplicar(cinta, C.conves);
    aplicar(gola, pele);
    for (const d of lados) aplicar(chapa, C.energiaClara, d * .147, .288, .194, {
      escala: [.025, .174, 1], rotZ: variante < 2 ? 0 : -d * .212, emissao: pose === "dormindo" ? .08 : .84,
    });
    aplicar(chapa, C.grafite, 0, .152, .193, { escala: [.219, .045, 1] });
    for (let i = 0; i <= variante; i++) aplicar(chapa, C.hidroponia, -.076 + i * .05, .152, .195,
      { escala: [.037, .025, 1], emissao: pose === "dormindo" ? .05 : .82 });
  }
  marcar();
  for (const { dx, dz, h } of pes) {
    const bacia = P(dx, .36, 0);
    const joelho = P(dx, .317, opcoes.baia ? .261 : dz);
    const tornozelo = P(dx, h + .096, dz);
    if (simples) {
      if (sentado) por(pernaSentada(opcoes.baia), calca, dx, 0, 0, { curva: .29 });
      else por(pernaEmPe(dz), calca, dx, h, 0, { curva: .69, escala: [1, .383 - h, 1] });
      continue;
    }
    por(bota, calca, dx, h, dz);
    por(chapa, roupa, dx, h + .048, dz + .185, { escala: [.123, .034, 1] });
    if (sentado) {
      m.haste(pt(bacia), pt(joelho), .073 * s, calca, { lados: 6, aberta: true });
      m.gema({ cor: C.grafite, r: .092 * s, ...joelho, rotY });
    }
    m.haste(pt(tornozelo), pt(sentado ? joelho : bacia), .065 * s, C.metal, { lados: 7, rt: .072 * s, aberta: true });
  }

  for (const { ombro, cotovelo, mao } of bracos) {
    m.haste(pt(ombro), pt(cotovelo), .075 * s, simples ? roupa : C.metal, { lados: simples ? 4 : 6, rt: .056 * s, aberta: true });
    m.haste(pt(cotovelo), pt(mao), .056 * s, C.metal, { lados: simples ? 4 : 6, rt: .044 * s, aberta: true });
    if (!simples) {
      m.gema({ cor: roupa, r: .114 * s, ...ombro, rotY });
      m.gema({ cor: C.grafite, r: .083 * s, ...cotovelo, rotY });
      m.haste(entre(cotovelo, mao, .23), entre(cotovelo, mao, .79), .073 * s, pele, { lados: 6, rt: .06 * s });
      m.haste(entre(cotovelo, mao, .51), entre(cotovelo, mao, .64), .072 * s, roupa, { lados: 6, rt: .07 * s, aberta: true });
    }
    m.gema({ cor: pele, r: .081 * s, ...mao, rotY, tipo: simples ? "octa" : "ico", escala: [1, teclando ? .529 : 1, 1.121] });
  }
  const dorme = pose === "dormindo";
  const cabeca = cabecaArticulada(P, dorme ? [-.044, 1.027, .223] : [0, 1.173, .015],
    rotY, giroCabeca, (dorme ? .385 : pose === "desespero" ? .11 : teclando ? -.04 : -.118) + (dados.aceno ?? 0), cabecaDesvio);
  const centro = cabeca.ponto(0, 0, 0);
  m.haste(pt(cintura.ponto(0, .485, 0)), pt(cabeca.ponto(0, -.15, 0)), .103 * s, C.grafite, { lados: simples ? 4 : 8, aberta: true });
  const fixar = molde(m, s, cabeca);
  fixar(simples ? cascoLeve : casco, pele);
  tela(fixar, C, opcoes);
  antenas(m, fixar, cabeca.ponto, C, opcoes);
  if (pose === "pedindo") {
    m.bloco({ l: .04 * s, a: .427 * s, p: .321 * s, c: 0, cor: C.grafite, ...P(.349, .214, .137), rotY, rotZ: .1 });
    if (!simples) m.bloco({ l: .018 * s, a: .328 * s, p: .26 * s, c: 0, cor: C.energiaClara, emissao: .54, ...P(.375, .256, .137), rotY, rotZ: .1 });
  }
  if (pose === "carregando") {
    m.bloco({ l: .181 * s, a: .323 * s, p: .377 * s, c: 0, cor: C.metal, ...P(.423, .306, .074), rotY });
    if (!simples) m.bloco({ l: .185 * s, a: .056 * s, p: .385 * s, c: 0, cor: roupa, ...P(.423, .456, .074), rotY });
  }
  return { cabeca: pt(centro), topo: centro.y + (cabeloTipo === "topete" ? .54 : .457) * s };
}
