import assert from "node:assert/strict";
import test from "node:test";
import { Group, Raycaster, Vector3 } from "three";
import * as kit from "../pacotes/base/kit.js";
import { areaDoAndar, limitesDosLotes, reservarEspaco, terreno } from "../pacotes/base/terreno.js";
import { distanciaDeMatiz, FOLGA_DO_ESTADO } from "../pacotes/base/paletas.js";
import { PORAO } from "../pacotes/escritorio-facetado/arquivo.js";
import { BASE, ESTADO } from "../pacotes/escritorio-facetado/pecas.js";
import { JARDIM } from "../pacotes/escritorio-facetado/jardins.js";
import { BASE as METAL } from "../pacotes/estacao-orbital/pecas.js";
import { ORBITA } from "../pacotes/estacao-orbital/orbita.js";
import * as planta from "../pacotes/base/planta.js";

test("a superfície tem um único material e quatro trechos ao redor do arquivo, sem tampa nem fresta", () => {
  const grupo = new Group();
  const malha = terreno(kit, grupo, {
    area: areaDoAndar(planta), abertura: PORAO,
    cores: { solo: BASE[0] }, superficie: "vec3 pintar(vec2 p, float px) { return solo; }",
  });
  assert.equal(grupo.children.length, 1);
  assert.equal(malha.geometry.attributes.position.count, 24);
  assert.equal(malha.material.map, null);
  const { x0, x1, z0, z1 } = PORAO;
  const raio = new Raycaster();
  for (const x of [x0 - 50, x0 - .01, x0 + .01, x1 - .01, x1 + .01, x1 + 50]) {
    for (const z of [z0 - 50, z0 - .01, z0 + .01, z1 - .01, z1 + .01, z1 + 50]) {
      raio.set(new Vector3(x, 20, z), new Vector3(0, -1, 0));
      assert.equal(raio.intersectObject(malha).length > 0, x < x0 || x > x1 || z < z0 || z > z1);
    }
  }
  malha.material.dispose();
  malha.geometry.dispose();
});

test("as dimensões do terreno acompanham as filas e os lotes de qualquer coluna", () => {
  const fila = { centro: [20, 9.2], tamanho: [36, 3.5] };
  const a = areaDoAndar({ ...planta, PRACA: fila });
  assert.ok(a.x1 > 45 && a.z1 > 11);
  const pegada = { x0: -3, x1: 23, z0: -8, z1: 9 };
  const { lotes } = limitesDosLotes([{ ancora: [80, 18], pegada }, { ancora: [-12, -30], pegada }]);
  assert.deepEqual(lotes, [{ x0: 77, x1: 103, z0: 10, z1: 27 }, { x0: -15, x1: 11, z0: -38, z1: -21 }]);
  const livre = reservarEspaco(lotes, [{ largura: 3, pontos: [[11, -30], [40, -30], [40, 18], [77, 18]] }]);
  for (const [x, z] of [[5, -25], [80, 10], [20, -31], [40, 0], [55, 18], [38, -28]]) assert.ok(!livre(x, z, 2, 2));
  assert.ok(livre(25, 0, 8, 7));
  assert.ok(!livre(27, 1, 2, 2));
  assert.ok(livre(27, 10, 2, 2));
});

test("o parque e a órbita preservam a paleta fechada e deixam livres as quatro cores de estado", () => {
  for (const paleta of [[...BASE, ...JARDIM], [...METAL, ...ORBITA]]) {
    assert.ok(paleta.length <= 12);
    for (const cor of paleta) for (const estado of Object.values(ESTADO)) assert.ok(distanciaDeMatiz(cor, estado) >= FOLGA_DO_ESTADO);
  }
});
