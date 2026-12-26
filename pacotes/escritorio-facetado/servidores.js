// Gabinete de lâminas. As linhas de ventilação são chapas de duas
// faces triangulares, sem texturas nem um material por indicador.
import * as THREE from "three";
import { distancia } from "../base/paletas.js";

const chapa = new THREE.PlaneGeometry(1, 1);
const duto = new THREE.CircleGeometry(1, 12);
const eixo = new THREE.CircleGeometry(1, 7);
const aro = new THREE.RingGeometry(.76, 1, 12);

export function gabinete(m, C, { x, y, z, ligado, ativo, design }) {
  const executando = ligado && ativo;
  const acento = executando ? C.projetoClaro : ligado ? C.projeto : C.laje;
  const lampada = executando ? C.branco : ligado ? C.projeto : C.escuro;
  const luz = executando ? .94 : ligado ? .125 : 0;
  // A pintura vem do conector e respeita a paleta do andar. O estado
  // continua no filete vertical e na luz branca, nunca no esmalte.
  const esmalte = (rgb) => {
    const alvo = "#" + rgb.toString(16).padStart(6, "0");
    return [C.madeira, C.pele, C.planta, C.branco, C.projeto, C.projetoClaro]
      .reduce((a, b) => distancia(alvo, a) <= distancia(alvo, b) ? a : b);
  };
  const marca = ligado && design && design.key !== "generic";
  const tinta = marca ? esmalte(design.accent) : C.laje;
  const friso = marca ? esmalte(design.secondary) : C.piso;
  const forma = design?.shape ?? "stack";
  const placa = (cor, dx, dy, dz, l, a, rotY = 0, rotX = 0, emissao = 0, rotZ = 0) => {
    m.p.geometria(chapa, cor, { x: x + dx, y: y + dy, z: z + dz, escala: [l, a, 1], rotY, rotX, rotZ, emissao });
  };
  m.bloco({ l: .766, a: 1.61, p: .694, c: .052, cor: C.escuro, x, y, z });
  m.bloco({ l: .728, a: .05, p: .658, c: .017, cor: tinta, x, y: y + 1.61, z });
  m.bloco({ l: .22, a: .09, p: .13, c: 0, cor: C.escuro, x, y: y + 1.66, z });
  // Duas grelhas sob a calha, acima da porta. O par aparece ao girar
  // entre os racks do corredor e a parte de trás dos gabinetes.
  for (const lado of [-1, 1]) {
    const topo = { x: x + lado * .212, z, rotX: -Math.PI / 2 };
    if (["array", "prism", "coil", "relay"].includes(forma)) {
      const n = forma === "array" ? 5 : forma === "relay" ? 2 : 3;
      for (let i = 0; i < n; i++) {
        const dz = ((i + .5) / n - .5) * .534;
        m.bloco({ x: topo.x, y: y + 1.66, z: z + dz, l: .187, a: .05, p: .341 / n, c: 0,
          cor: i % 2 ? C.laje : C.escuro, rotY: forma === "prism" ? -.28 : 0 });
      }
    } else {
      const r = forma === "turbine" ? .144 : .122;
      m.p.geometria(duto, C.escuro, { ...topo, y: y + 1.663, escala: r });
      m.p.geometria(eixo, friso, { ...topo, y: y + 1.668, escala: .047 });
      if (forma === "optic" || forma === "orb") {
        m.p.geometria(aro, C.laje, { ...topo, y: y + 1.672, escala: .098 });
      } else {
        for (const k of [-1, 0, 1]) placa(C.laje, lado * .212, 1.672, .058 * k, .194, .016, 0, -Math.PI / 2);
      }
    }
  }
  // A porta recebe os mesmos módulos do gabinete que se vê no passeio.
  // Usamos chapas finas para as grelhas e volumes para os puxadores e lentes.
  if (forma === "orb" || forma === "optic" || forma === "turbine") {
    for (const h of forma === "orb" ? [.73] : [.46, 1]) {
      const frente = { x, y: y + h, z: z + .355 };
      m.p.geometria(aro, tinta, { ...frente, escala: forma === "orb" ? .286 : .245 });
      if (forma === "turbine") {
        for (let i = 0; i < 7; i++) {
          const a = i * Math.PI * 2 / 7;
          placa(friso, .115 * Math.cos(a), h + .115 * Math.sin(a), .362, .137, .055, 0, 0, 0, a + .4);
        }
        m.p.geometria(eixo, acento, { ...frente, z: z + .37, escala: .057, emissao: luz });
      } else {
        const r = forma === "orb" ? .221 : .146;
        m.gema({ ...frente, cor: friso, r: 1, escala: [r, r, .034], emissao: luz * .57 });
        if (forma === "orb") {
          for (const lado of [-1, 1]) {
            placa(tinta, 0, h + lado * .362, .366, .51, .066, 0, 0, 0, lado * .29);
          }
        } else {
          m.p.geometria(eixo, C.escuro, { ...frente, z: z + .39, escala: .074 });
        }
      }
    }
  } else if (forma === "array" || forma === "prism" || forma === "coil") {
    const n = forma === "array" ? 6 : forma === "coil" ? 2 : 5;
    for (let i = 0; i < n; i++) {
      const dx = ((i + .5) / n - .5) * (forma === "prism" ? .452 : .584);
      const giro = forma === "prism" ? -.123 : 0;
      m.bloco({ x: x + dx - (giro ? .061 : 0), y: y + .222, z: z + .36,
        l: .433 / n, a: 1.025, p: .034, c: 0, cor: i % 2 ? tinta : C.laje, rotZ: giro });
      if (forma === "coil") {
        for (let j = 0; j < 7; j++) placa(friso, dx, .342 + j * .13, .384, .247, .05, 0, 0, 0, -.25);
      } else {
        placa(friso, dx, .734, .383, .118 / n, .737, 0, 0, 0, giro);
      }
    }
  } else {
    const n = forma === "relay" ? 2 : 4;
    for (let i = 0; i < n; i++) {
      const h = .166 + (i + .5) * 1.128 / n;
      const altura = 1.128 / n - .044;
      m.bloco({ x, z: z + .358, y: y + h - altura / 2, l: .61, p: .026, a: altura, c: 0, cor: C.laje });
      for (const k of [-1, 0, 1]) placa(C.escuro, -.072, h + k * .046, .375, .312, .019);
      placa(C.escuro, .192, h, .375, .136, .154);
      placa(i % 2 ? acento : lampada, .174, h + .026, .379, .055, .041, 0, 0, luz);
      placa(acento, .206, h - .031, .379, .051, .025, 0, 0, luz * .61);
      placa(friso, -.267, h, .377, .028, altura * .6);
      if (forma === "relay") placa(tinta, 0, h + .184, .375, .572, .067);
    }
  }
  m.bloco({ l: .04, a: 1.354, p: .03, c: 0, cor: acento, emissao: luz * .88,
    x: x + .322, y: y + .127, z: z + .366 });
  placa(C.laje, -.027, 1.413, .355, .562, .136);
  placa(acento, -.119, 1.412, .36, .286, .044, 0, 0, luz);
  placa(lampada, .192, 1.412, .36, .061, .061, 0, 0, luz);

  // Painéis de manutenção. A tampa fica a 0,386 do eixo, dentro da vaga.
  for (const d of [-1, 1]) {
    const angulo = d * Math.PI / 2;
    placa(C.laje, d * .384, .824, 0, .546, 1.342, angulo);
    for (let i = 0; i < 5; i++) {
      placa(C.escuro, d * .387, 1.306 - i * .066, 0, .417, .028, angulo);
      placa(C.escuro, d * .387, .275 + i * .066, 0, .417, .028, angulo);
    }
    placa(acento, d * .388, .797, 0, .312, .043, angulo, 0, luz * .77);
    placa(C.laje, d * .24, .79, -.35, .082, 1.305, Math.PI);
  }
  for (const h of [.462, 1.102]) {
    m.p.geometria(duto, C.laje, { x, y: y + h, z: z - .351, rotY: Math.PI, escala: .185 });
    for (const k of [-2, -1, 0, 1, 2]) placa(C.escuro, 0, h + k * .051, -.356, k % 2 ? .3 : .249, .019, Math.PI);
  }
  placa(lampada, 0, 1.426, -.354, .312, .042, Math.PI, 0, luz);
}
