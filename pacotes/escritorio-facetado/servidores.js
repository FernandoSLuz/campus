// Gabinete de lâminas. As linhas de ventilação são chapas de duas
// faces triangulares, sem texturas nem um material por indicador.
import * as THREE from "three";

const chapa = new THREE.PlaneGeometry(1, 1);
const duto = new THREE.CircleGeometry(1, 12);
const eixo = new THREE.CircleGeometry(1, 7);

export function gabinete(m, C, { x, y, z, ligado, ativo }) {
  const executando = ligado && ativo;
  const acento = executando ? C.projetoClaro : ligado ? C.projeto : C.laje;
  const lampada = executando ? C.branco : ligado ? C.projeto : C.escuro;
  const luz = executando ? .94 : ligado ? .125 : 0;
  const placa = (cor, dx, dy, dz, l, a, rotY = 0, rotX = 0, emissao = 0) => {
    m.p.geometria(chapa, cor, { x: x + dx, y: y + dy, z: z + dz, escala: [l, a, 1], rotY, rotX, emissao });
  };
  m.bloco({ l: .766, a: 1.61, p: .694, c: .052, cor: C.escuro, x, y, z });
  m.bloco({ l: .728, a: .05, p: .658, c: .017, cor: C.laje, x, y: y + 1.61, z });
  m.bloco({ l: .22, a: .09, p: .13, c: 0, cor: C.escuro, x, y: y + 1.66, z });
  // Duas grelhas sob a calha, acima da porta. O par aparece ao girar
  // entre os racks do corredor e a parte de trás dos gabinetes.
  for (const lado of [-1, 1]) {
    const topo = { x: x + lado * .212, z, rotX: -Math.PI / 2 };
    m.p.geometria(duto, C.escuro, { ...topo, y: y + 1.663, escala: .122 });
    m.p.geometria(eixo, C.laje, { ...topo, y: y + 1.668, escala: .047 });
    for (const k of [-1, 0, 1]) placa(C.laje, lado * .212, 1.672, .058 * k, .194, .016, 0, -Math.PI / 2);
  }
  // Quatro bandejas independentes, com fecho e LEDs separados do
  // medidor de cota. Um único filete vertical indica a máquina ocupada.
  for (let i = 0; i < 4; i++) {
    const h = .307 + .282 * i;
    m.bloco({ x, z: z + .358, y: y + h - .119, l: .622, p: .026, a: .238, c: 0, cor: C.laje });
    for (const k of [-1, 0, 1]) placa(C.escuro, -.072, h + k * .046, .375, .312, .019);
    placa(C.escuro, .192, h, .375, .136, .154);
    placa(i % 2 ? acento : lampada, .174, h + .026, .379, .055, .041, 0, 0, luz);
    placa(acento, .206, h - .031, .379, .051, .025, 0, 0, luz * .61);
    placa(i === 3 ? C.madeira : C.piso, -.267, h, .377, .024, .119);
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
