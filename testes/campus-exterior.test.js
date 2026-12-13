// Cobertura do campus: os elementos de identidade precisam aparecer acima do telhado,
// permanecer apoiados e continuar dentro do lote mesmo quando o prédio cresce.
import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import * as kit from "../pacotes/base/kit.js";
import * as escritorio from "../pacotes/escritorio-facetado/campus.js";
import * as estacao from "../pacotes/estacao-orbital/campus.js";

globalThis.document ??= {
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => ({
      font: "",
      measureText: (texto) => ({ width: String(texto).length * 18 }),
      fill: () => {}, stroke: () => {}, fillText: () => {}, beginPath: () => {},
      moveTo: () => {}, lineTo: () => {}, quadraticCurveTo: () => {}, closePath: () => {},
    }),
  }),
};

function predio(colunas) {
  const esquerda = -10.5;
  return {
    id: `exterior-${colunas}`,
    nome: "Environment",
    pegada: { x0: esquerda - 3.5, x1: esquerda + colunas * 7 + 12, z0: -15, z1: 11.5 },
    andares: [{ janelas: [] }],
    colunas,
    alcancavel: true,
    lidas: true,
    contagem: {},
  };
}

for (const [nome, campus] of [["escritorio-facetado", escritorio], ["estacao-orbital", estacao]]) {
  test(`${nome}: porta na lateral direita, sem encobrir nem coincidir com as janelas da frente`, () => {
    for (const colunas of [3, 12]) {
      const p = predio(colunas);
      p.andares[0].janelas = Array.from({ length: 2 * colunas }, (_, vaga) => ({
        vaga, sala: "room-" + vaga, estado: "trabalhando",
      }));
      const grupo = new THREE.Group();
      const { corpo, janelas } = campus.montarPredio(kit, p, {
        cores: { laje: "#544a66", parede: "#f4d6c1" },
        placa: { altura: 2, linhas: [], contagem: false }, grupo,
      });
      const malha = grupo.children.find((x) => x.userData.predio === p.id);
      const raio = new THREE.Raycaster();
      // Ombreiras, miolo e batente da porta/eclusa, da soleira até acima
      // da maçaneta. O corpo nu terminaria em x1.
      for (const dz of [-1.45, 0, 1.45]) for (const y of [.31, 1.36, 2.18]) {
        raio.set(new THREE.Vector3(corpo.x1 + 4, y, corpo.z1 - 3 + dz), new THREE.Vector3(-1, 0, 0));
        const frente = raio.intersectObject(malha)[0]?.point.x;
        assert.ok(frente > corpo.x1 + .12 && frente < p.pegada.x1, "porta ausente ou para fora da lateral");
      }
      assert.equal(janelas.length, 2 * colunas);
      // Nove pontos fora da diagonal do par de triângulos de cada vidro.
      // Uma porta encostada no vidro também conta como segunda superfície.
      for (const j of janelas) for (const dx of [-.87, .03, .92]) for (const dy of [.19, .93, 1.59]) {
        raio.set(new THREE.Vector3(j.x + dx, j.y + dy, corpo.z1 + 4), new THREE.Vector3(0, 0, -1));
        const faces = raio.intersectObject(malha).filter((h) => h.point.z > corpo.z1 + .14);
        assert.equal(faces.length, 1, j.sala + " tem sobreposição diante da moldura");
        assert.ok(Math.abs(faces[0].point.z - corpo.z1 - .195) < 1e-4, j.sala + " obstruída");
      }
    }
  });

  test(`${nome}: cobertura dá massa e não sai do lote em prédios pequenos e grandes`, () => {
    for (const [colunas, local] of [[3, true], [3, false], [8, false], [12, true]]) {
      const p = { ...predio(colunas), local, alcancavel: colunas !== 8 };
      if (colunas === 12) p.andares = Array.from({ length: 6 }, () => ({ janelas: [] }));
      const grupo = new THREE.Group();
      campus.montarPredio(kit, p, {
        cores: nome === "escritorio-facetado" ? { laje: "#544a66", parede: "#f4d6c1" } : { laje: "#27354f", parede: "#5a6f90" },
        placa: { altura: 2, linhas: [], contagem: false },
        grupo,
      });
      const malha = grupo.children.find((x) => x.userData.predio === p.id);
      assert.ok(malha, "malha do prédio ausente");
      malha.geometry.computeBoundingBox();
      const b = malha.geometry.boundingBox;
      const corpo = campus.corpoDoPredio(p);
      assert.ok(b.max.y > corpo.altura + 4.5, "a cobertura não acrescenta silhueta acima do telhado");
      assert.ok(b.max.y <= corpo.topo, "o enquadramento ou a placa cortariam a cobertura");
      // A peça maior do alarme ocupa 4,8 × 4,8. Até nas quinas só
      // se pode atingir o próprio piso do terraço.
      const raio = new THREE.Raycaster();
      for (const dx of [-2.4, 0, 2.4]) for (const dz of [-2.4, 0, 2.4]) {
        raio.set(new THREE.Vector3(corpo.x0 + 5 + dx, corpo.topo + 1, (corpo.z0 + corpo.z1) / 2 + dz), new THREE.Vector3(0, -1, 0));
        const topo = raio.intersectObject(malha)[0].point.y;
        assert.ok(Math.abs(topo - corpo.altura - .44) < 1e-4, "obstrução na plataforma de alarme");
      }
      assert.ok(b.min.x >= p.pegada.x0 - 0.3 && b.max.x <= p.pegada.x1 + 0.3, "cobertura saiu dos limites laterais do lote");
      assert.ok(b.min.z >= p.pegada.z0 - 0.3 && b.max.z <= p.pegada.z1 + 0.3, "cobertura saiu dos limites de profundidade do lote");
    }
  });
}
