import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import * as kit from "../pacotes/base/kit.js";
import * as studio from "../pacotes/escritorio-facetado/arquivo.js";
import * as orbital from "../pacotes/estacao-orbital/arquivo.js";

for (const arquivo of [studio, orbital]) {
  const { PORAO, CAIXAS_NA_ESTANTE, lugarDaCaixa, malhaDaCaixa } = arquivo;
  test(`${arquivo === studio ? "Studio" : "Orbital"} mantém as caixas dentro das duas estantes, afastadas das paredes`, () => {
    const caixas = [];
    const malha = malhaDaCaixa(kit);
    for (let i = 0; i < CAIXAS_NA_ESTANTE; i++) {
      malha.position.set(...lugarDaCaixa(i));
      const b = new THREE.Box3().setFromObject(malha);
      assert.ok(b.min.x > PORAO.x0 + .16 && b.max.x < PORAO.x1);
      assert.ok(b.min.z > PORAO.z0 + .16 && b.max.z < PORAO.z1);
      assert.ok(b.min.y > -PORAO.fundo && b.max.y < 0);
      assert.ok(!caixas.some((c) => c.intersectsBox(b)));
      caixas.push(b);
    }
  });
}
