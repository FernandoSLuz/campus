import assert from "node:assert/strict";
import test from "node:test";
import { caminhoDaFila, imprimirPassos } from "../pacotes/base/pegadas.js";
import * as kit from "../pacotes/base/kit.js";
import { plantaPara } from "../pacotes/base/planta.js";
import { LAYOUT } from "../pacotes/escritorio-facetado/estilo.js";

test("as solas da fila não se sobrepõem e deixam livre o feixe de cabos e o arquivo", () => {
  const P = plantaPara(6);
  const marcar = caminhoDaFila(P, LAYOUT, { piso: .25, laje: .2 });
  const pontos = [];
  for (const [i, sala] of Object.keys(P.SALAS).entries()) {
    const passos = marcar(sala, 2.5 + i * 1.7, 9.2);
    assert.ok(passos.some((p) => p.propria && p.y > .28));
    for (const p of passos) {
      assert.ok(p.z < 5.16 || p.z > 7.11);
      if (p.z >= 6) assert.ok(p.x > -3.2);
      assert.ok(pontos.every((q) => Math.hypot(p.x - q.x, p.z - q.z) >= .38));
      pontos.push(p);
    }
  }
  const pincel = kit.pincel();
  imprimirPassos(pincel, pontos, "#252532", "#ffbb33");
  const malha = pincel.malha();
  const normais = malha.geometry.attributes.normal;
  assert.equal(normais.count, 18 * pontos.length);
  for (let i = 0; i < normais.count; i++) assert.equal(normais.getY(i), 1);
});
