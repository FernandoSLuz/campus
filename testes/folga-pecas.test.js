import assert from "node:assert/strict";
import test from "node:test";

import * as Escritorio from "../pacotes/escritorio-facetado/gente.js";
import * as Estacao from "../pacotes/estacao-orbital/gente.js";
import { DIVISORIA } from "../pacotes/escritorio-facetado/pecas.js";

// A mão é uma gema de raio 0,085. O teste usa a face interna da divisória
// como limite, deixando uma folga de 0,01 módulo para a animação não entrar na mesh.
test("aceno de subagente mantém as mãos dentro das divisórias nos dois estilos", () => {
  const limite = DIVISORIA - 0.05 / 2 - 0.085 - 0.01;
  for (const [nome, Gente] of [["escritório", Escritorio], ["estação", Estacao]]) {
    for (let quadro = 0; quadro < 10; quadro++) {
      const pose = Gente.poseParada({ chave: `${nome}:sub`, pose: "pedindo" }, quadro / 12, true);
      for (const [x] of pose.opcoes.maos) {
        assert.ok(Math.abs(x) <= limite, `${nome} quadro ${quadro}: mão ${x} fora da folga ${limite}`);
      }
    }
  }
});
