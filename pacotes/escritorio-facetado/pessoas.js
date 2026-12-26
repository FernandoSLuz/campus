// Miniaturas do Studio. Os dois níveis de detalhe compartilham os mesmos
// pontos de apoio, linha dos olhos, contorno da roupa e gestos.
import * as THREE from "three";
import { cabecaArticulada, corpo, entre, molde, PEITO, perfil, pernaEmPe, pernaSentada, pt } from "../base/volume.js";

const rosa = "#dd9998"; // mesmo tom das árvores do jardim
const lados = [-1, 1];
const disco = new THREE.CircleGeometry(1, 8);
const discoLeve = new THREE.CircleGeometry(1, 4);
const aro = new THREE.RingGeometry(.066, .082, 12);
const mecha = new THREE.IcosahedronGeometry(1, 0);
const redondo = new THREE.IcosahedronGeometry(1, 1);
const linha = new THREE.PlaneGeometry(1, 1);
const concha = new THREE.OctahedronGeometry(1);
const testa = (x, y, z) => {
  const escala = z < 0 && y > .05 ? .84 : 1;
  return [x * escala, y, Math.min(.23, z * escala)];
};
const rosto = perfil([
  [-.268, .084, .105, .052], [-.227, .183, .177, .041],
  [-.135, .256, .244, .019], [-.043, .289, .27], [.08, .286, .274],
  [.189, .247, .247, -.009], [.252, .144, .158, -.016],
], 12, { expoente: .84, moldar: testa });
const rostoLeve = perfil([
  [-.255, .175, .18, .045], [-.087, .29, .311], [.143, .279, .29],
], 8, { expoente: .72, moldar: testa, tampa: false });

// A linha do cabelo passa acima das têmporas e desce na nuca. A testa
// continua livre, mesmo com a cabeça inclinada sobre a mesa.
function penteado(simples, curto) {
  const largura = curto ? .319 : .329;
  return perfil([
    [-.025, largura, largura - .006, -.013], [.106, largura * 1.03, largura, -.015],
    [curto ? .259 : .294, largura * .738, largura * .767, -.032],
    ...simples ? [] : [[curto ? .3 : .355, .103, .129, -.042]],
  ], simples ? 6 : 12, {
    base: false,
    moldar(x, y, z, i, a) {
      const frente = Math.cos(a);
      const desloca = frente * .178 + .018 * Math.sin(3 * a) - (curto ? 0 : .014);
      return [x, y + (i === 0 ? desloca : i === 1 ? desloca * .72 : i === 2 ? desloca * .25 : 0), z];
    },
  });
}
const cabelos = [penteado(false, false), penteado(false, true), penteado(true, false), penteado(true, true)];
const aba = perfil([[-.015, .21, .135], [.015, .216, .14]], 8);
const rabo = perfil([
  [-.292, .045, .054, -.036, .07], [-.106, .115, .111, -.072, .03],
  [.078, .12, .123, -.023], [.154, .074, .089],
], 7);
const cachos = [
  [-.19, .21, .115], [.029, .274, .127], [.209, .163, .086],
  [-.208, .167, -.096], [.172, .223, -.097], [0, .237, -.19], [-.047, .336, -.043],
];

function cabeloDe(aplicar, C, { cabeloTipo, cabelo, simples, roupa, variante }) {
  const curto = cabeloTipo === "curto" || cabeloTipo === "bone";
  aplicar(cabelos[(simples ? 2 : 0) + (curto ? 1 : 0)], cabelo);
  const reflexo = cabelo === C.cabelo ? C.madeira : C.cabelo;
  const tufo = (x, y, z, l, a, p, giro = 0, grande = false, cor = cabelo) => {
    aplicar(grande && !simples ? redondo : mecha, cor, x, y, z,
      { rotZ: giro, escala: [l, a, p], radial: !grande || simples });
  };
  switch (cabeloTipo) {
    case "coque":
      tufo(-.073, .359, -.152, .18, .158, .169, .28, true);
      if (!simples) {
        aplicar(mecha, roupa, -.055, .325, -.142, { escala: [.209, .066, .211], radial: true });
        tufo(.191,.158,.178,.106,.036,.072,-.69,false,C.branco);
      }
      break;
    case "rabo":
      if (simples) tufo(.027, -.013, -.349, .124, .243, .137, .18);
      else {
        aplicar(rabo, cabelo, 0, -.002, -.316);
        aplicar(mecha, roupa, 0, .13, -.307, { escala: [.106, .07, .107], radial: true });
      }
      break;
    case "topete":
      tufo(-.072, .252, .195, .276, .15, .162, .48, true);
      if (!simples) {
        tufo(.143,.217,.165,.147,.103,.159,-.38);
        tufo(-.109,.282,.315,.131,.027,.044,.48,false,reflexo);
      }
      break;
    case "franja":
      tufo(.083, .174, .208, .217, .094, .123, -.45, true);
      if (!simples) {
        tufo(-.155, .148, .187, .132, .081, .118, .48);
        tufo(-.17,.198,.277,.077,.022,.029,.45,false,roupa);
      }
      break;
    case "cacheado":
      for (const [x, y, z] of cachos.slice(0, simples ? 1 : cachos.length))
        tufo(x, y, z, .178, .155, .174, x, false, y > .28 ? reflexo : cabelo);
      break;
    case "bone":
      if (simples) aplicar(linha, cabelo, 0, .15, .312, { rotX: -Math.PI / 2, escala: [.427, .211, 1] });
      else {
        aplicar(aba, cabelo, 0, .155, .289, { rotZ: (variante - 1.5) * .036 });
        aplicar(discoLeve, C.branco, 0, .218, .301, { escala: [.059, .044, 1], rotZ: variante * .39 });
      }
      break;
  }
}

// Traços finos na face plana da miniatura, com altura e espessura
// independentes. Quem dorme fecha os olhos, quem festeja sorri.
function rostoDe(aplicar, C, { cabeloTipo, cabelo, pele, simples, pose, pisca, roupa, variante }) {
  aplicar(simples ? rostoLeve : rosto, pele);
  const dorme = pose === "dormindo";
  const alegre = pose === "pedindo" || pose === "festa";
  const susto = pose === "desespero";
  const oculos = cabeloTipo === "franja" || cabeloTipo === "curto";
  const fones = cabeloTipo === "topete" || cabeloTipo === "cacheado" || (cabeloTipo === "bone" && variante < 2);
  const foco = pose === "digitando";
  const olhos = simples ? discoLeve : disco;
  for (const lado of lados) {
    const x = lado * .111;
    if (dorme || pisca || pose === "festa") {
      if (pose === "festa" && !simples) {
        for (const d of lados) aplicar(linha, C.escuro, x + d * .023, -.031, .236, { rotZ: -d * .59, escala: [.065, .023, 1] });
      } else aplicar(linha, C.escuro, x, -.042, .236, { rotZ: lado * (dorme ? -.09 : .18), escala: [.087, .02, 1] });
    } else {
      const y = foco ? -.059 : -.035;
      if (!simples) aplicar(disco, C.branco, x, -.036, .232, { escala: [.056, susto ? .084 : .058, 1] });
      aplicar(olhos, C.escuro, x, y, .235, { escala: [.041, susto ? .066 : foco ? .041 : .054, 1] });
      if (!simples) aplicar(discoLeve, C.branco, x - .012, y + .018, .24, { emissao: .43, escala: [.016, .017, 1] });
    }
    if (simples) continue;
    if (fones) {
      aplicar(mecha, C.escuro, lado * .294, -.031, 0, { escala: [.087, .136, .11], radial: true });
      aplicar(concha, roupa, lado * .333, -.02, .021, { escala: [.061, .109, .103], radial: true });
    } else aplicar(mecha, pele, lado * .283, -.064, -.01, { escala: [.06, .077, .062], radial: true });
    aplicar(linha, cabeloTipo === "bone" ? C.escuro : cabelo, x, alegre ? .069 + lado * .012 : .055, .238, {
      escala: [.102, .021, 1], rotZ: lado * (susto ? -.45 : alegre ? -.21 : foco ? .34 : .08),
    });
    if (oculos) aplicar(aro, C.escuro, x, -.039, .25);
    else aplicar(discoLeve, rosa, lado * .17, -.106, .232, { escala: [.052, .023, 1] });
  }
  if (!simples) {
    if (oculos) aplicar(linha, C.escuro, 0, -.026, .251, { escala: [.068, .013, 1] });
    aplicar(mecha, pele, 0, -.103, .231, { escala: [.028, .033, .03], radial: true });
  }
  if (susto || alegre) {
    aplicar(olhos, C.escuro, 0, -.173, .231, { escala: [susto ? .031 : .067, .038, 1] });
    if (alegre && !simples) {
      aplicar(linha, C.branco, 0, -.154, .234, { escala: [.099, .021, 1] });
      aplicar(discoLeve, rosa, 0, -.19, .234, { escala: [.039, .015, 1] });
    }
  } else {
    aplicar(linha, C.escuro, 0, -.177, .23, { escala: [.063, .014, 1] });
    if (!dorme && !simples) for (const lado of lados) {
      aplicar(linha, C.escuro, lado * .038, -.171, .23, { rotZ: lado * .48, escala: [.027, .013, 1] });
    }
  }
}

const peito = (x, y, z) => [x, y, Math.min(z, PEITO.frente)];
const camisa = perfil([
  [0, .194, .166], [.036, .214, .176], [.132, .193, .185],
  [.211, .207, .227], [.399, .242, .224], [.462, .209, .166], [.506, .124, .119],
], 10, { expoente: .67, moldar: peito });
const camisaLeve = perfil([
  [0, .219, .179], [.39, .258, .227], [.505, .139, .13],
], 6, { expoente: .65, moldar: peito, tampa: false });
const gola = perfil([[.474, .168, .151], [.5, .146, .135], [.514, .119, .114]], 8, { base: false });
const calcado = perfil([[.025, .088, .14, .045], [.071, .085, .138, .041], [.121, .071, .088]], 7, { expoente: .65, base: false });
const sola = perfil([[0, .089, .142, .046], [.029, .09, .143, .046]], 7, { expoente: .65, tampa: false });
const quadril = perfil([[-.079, .17, .137, .018], [.024, .2, .158]], 8, { expoente: .66, tampa: false });

function vestir(m, P, C, opcoes, juntas) {
  const { rotY, s, calca, sentado, simples, roupa, pele, cabeloTipo, variante } = opcoes;
  const { aplicar, cintura, marcar, bracos, pes, teclando } = juntas;
  const por = molde(m, s, { ponto: P, rotY });
  const detalhe = cabeloTipo === "coque" || cabeloTipo === "franja" ? C.escuro : C.branco;
  aplicar(simples ? camisaLeve : camisa, roupa);
  if (!simples) {
    aplicar(gola, detalhe);
    aplicar(quadril, calca);
    // Costura da barra e abertura da jaqueta. A marca vai no painel central livre.
    aplicar(linha, detalhe, 0, .06, .179, { escala: [.22, .013, 1] });
    for (const lado of lados) {
      const alca = cabeloTipo === "curto" || cabeloTipo === "rabo";
      aplicar(linha, detalhe, lado * .14, .321, .192, {
        escala: alca ? [.029, .182, 1] : [.082, .044, 1], rotZ: lado * (alca ? -.09 : .69),
      });
      aplicar(linha, detalhe, lado * .116, .127, .189, { escala: [.081, .023, 1], rotZ: lado * .37 });
    }
  }
  marcar();
  for (const { dx, dz, h } of pes) {
    if (simples) {
      if (sentado) por(pernaSentada(opcoes.baia), calca, dx, 0, 0, { curva: .29 });
      else por(pernaEmPe(dz), calca, dx, h, 0, { curva: .69, escala: [1, .383 - h, 1] });
      continue;
    }
    por(sola, C.branco, dx, h, dz);
    por(calcado, calca, dx, h, dz);
    por(linha, roupa, dx,h + .063,dz + .185, { escala: [.097, .031, 1] });
    const tornozelo = P(dx, h + .1, dz);
    const bacia = P(dx, .366, .007);
    if (sentado) {
      const joelho = P(dx, .315, opcoes.baia ? .259 : dz + .007);
      m.haste(pt(bacia), pt(joelho), .09 * s, calca, { rt: .076 * s, lados: 6, aberta: true });
      m.haste(pt(tornozelo), pt(joelho), .069 * s, calca, { rt: .08 * s, lados: 6, aberta: true });
      m.gema({ r: .082 * s, cor: calca, ...joelho, rotY });
    } else {
      m.haste(pt(tornozelo), pt(bacia), .071 * s, calca, { rt: .096 * s, lados: 7, aberta: true });
    }
  }
  for (const { lado, ombro, cotovelo, mao } of bracos) {
    if (simples) {
      m.haste(entre(ombro, cotovelo, -.09), entre(ombro, cotovelo, 1.07), .097 * s, roupa, { rt: .074 * s, lados: 4, aberta: true });
      m.haste(pt(cotovelo), pt(mao), .068 * s, pele, { rt: .047 * s, lados: 4, aberta: true });
      m.gema({ r: .075 * s, tipo: "octa", cor: pele, ...mao, rotY, escala: [1, teclando ? .57 : 1, 1] });
      continue;
    }
    m.gema({ r: .097 * s, cor: roupa, ...ombro, rotY });
    m.haste(pt(ombro), entre(ombro, cotovelo, .89), .098 * s, variante === 2 ? detalhe : roupa, { rt: .082 * s, lados: 6, aberta: true });
    m.haste(entre(ombro, cotovelo, .77), pt(cotovelo), .091 * s, variante === 2 ? roupa : detalhe, { rt: .08 * s, lados: 6 });
    m.gema({ r: .069 * s, cor: pele, ...cotovelo, rotY });
    m.haste(pt(cotovelo), pt(mao), .065 * s, pele, { rt: .042 * s, lados: 6, aberta: true });
    m.gema({ r: .074 * s, cor: pele, ...mao, rotY, escala: [.93, teclando ? .585 : 1.1, 1.11] });
    m.gema({ r: .031 * s, tipo: "octa", cor: pele, rotY,
      x: mao.x - lado * .05 * s * Math.cos(rotY), y: mao.y + .011 * s,
      z: mao.z + lado * .05 * s * Math.sin(rotY), escala: [1, 1, 1.35] });
  }
  return cintura.ponto(0, .495, 0);
}

export function miniatura(m, P, C, {
  roupa = C.projeto, pele = C.pele, cabelo = C.cabelo, calca = C.escuro, cabeloTipo = "franja",
  pose = "parado", giroCabeca = 0, cabecaDesvio, variante = 0, ...dados
}) {
  const opcoes = { ...dados, roupa, pele, cabelo, calca, cabeloTipo, pose, variante };
  const { s, rotY, simples } = opcoes;
  const juntas = corpo(m, P, s, rotY, opcoes);
  const nuca = vestir(m, P, C, opcoes, juntas);
  const dorme = pose === "dormindo";
  const angulo = dorme ? .36 : pose === "desespero" ? .12 : juntas.teclando ? -.035 : -.125;
  const cabeca = cabecaArticulada(P, dorme ? [-.044, 1.025, .192] : [0, 1.177, .019],
    rotY, giroCabeca, angulo + (dados.aceno ?? 0), cabecaDesvio);
  const centro = cabeca.ponto(0, 0, 0);
  m.haste(pt(nuca), pt(cabeca.ponto(0, -.146, -.016)), .095 * s, pele, { lados: simples ? 4 : 7, aberta: true });
  const aplicar = molde(m, s, cabeca);
  rostoDe(aplicar, C, opcoes);
  cabeloDe(aplicar, C, opcoes);

  if (pose === "pedindo") {
    m.bloco({ l: .04 * s, a: .425 * s, p: .321 * s, c: 0, cor: C.madeira, ...P(.349, .214, .137), rotY, rotZ: .1 });
    if (!simples) m.bloco({ l: .018 * s, a: .328 * s, p: .26 * s, c: 0, cor: C.branco, ...P(.374, .256, .137), rotY, rotZ: .1 });
  }
  if (pose === "carregando") {
    const pastas = simples ? [C.projetoClaro] : [C.projetoClaro, C.branco, C.projeto];
    pastas.forEach((cor, i) => m.bloco({ l: (simples ? .17 : .058) * s, a: .32 * s, p: .375 * s, c: 0,
      cor, ...P((simples ? .428 : .37 + i * .059), .307, .073), rotY, rotZ: -.08 }));
  }
  return { cabeca: pt(centro), topo: centro.y + (cabeloTipo === "coque" ? .51 : .404) * s };
}
