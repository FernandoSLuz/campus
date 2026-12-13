import assert from "node:assert/strict";
import test from "node:test";
import { Triangle, Vector3 } from "three";
import { pincel } from "../pacotes/base/kit.js";
import { poseParada } from "../pacotes/base/gestos.js";
import { cabecaArticulada, molde, perfil } from "../pacotes/base/volume.js";
import * as studio from "../pacotes/escritorio-facetado/pecas.js";
import * as orbital from "../pacotes/estacao-orbital/pecas.js";
import { modelador as mStudio } from "../pacotes/escritorio-facetado/formas.js";
import { modelador as mOrbital } from "../pacotes/estacao-orbital/formas.js";

const origem = { x: 0, y: 0, z: 0, rotY: 0 };
const estilos = [["Studio", studio, mStudio], ["Orbital", orbital, mOrbital]];

test("as faces do perfil apontam para fora e o eixo local acompanha cabeça, inclinação e escala", () => {
  const g = perfil([[-.5, .27, .22], [.5, .27, .22]], 8);
  const p = g.toNonIndexed().attributes.position;
  const ler = (i) => new Vector3().fromBufferAttribute(p, i);
  for (let i = 0; i < p.count; i += 3) {
    const tri = new Triangle(ler(i), ler(i + 1), ler(i + 2));
    assert.ok(tri.getNormal(new Vector3()).dot(tri.a) > .15);
  }
  const m = mStudio(pincel());
  const P = studio.local(3, 1.7, -.6, 1.13, 1.55);
  const cabeca = cabecaArticulada(P, [-.2, 1.1, -.265], 1.13, -.513, .68, [.1, .02, -.03]);
  molde(m, 1.55, cabeca)(g, studio.C.escuro);
  for (const [i, ponto] of m.p.pontos().entries()) {
    const { x, y, z } = cabeca.ponto(...ler(i).toArray());
    assert.ok(new Vector3(x, y, z).distanceTo(new Vector3(...ponto)) < 1e-6);
  }
});

// O teste de circulação confere a sala inteira e ignora a própria estação.
// Aqui entramos nesse vão e testamos os triângulos da pessoa contra os
// volumes internos de cada peça, em vez da caixa da mesa com o vão cheio.
function conflitos(modelo, bancada, de = 0, ate = bancada.p.marca()) {
  const caixas = Array.from({ length: ate - de }, (_, i) => bancada.p.limites(de + i, de + i + 1).expandByScalar(-.001));
  const t = new Triangle(), achados = new Set();
  for (const [parte, pontos] of modelo.p.partes().entries()) {
    const caixa = modelo.p.limites(parte, parte + 1);
    for (const [indice, b] of caixas.entries()) {
      if (!caixa.intersectsBox(b)) continue;
      for (let i = 0; i < pontos.length; i += 3) {
        t.a.fromArray(pontos[i]);
        t.b.fromArray(pontos[i + 1]);
        t.c.fromArray(pontos[i + 2]);
        if (b.intersectsTriangle(t)) achados.add(`${parte}×${indice + de}`);
      }
    }
  }
  return [...achados];
}

for (const [nome, pc, modelar] of estilos) {
  test(nome + " deixa livre o tampo, as teclas e os monitores em todas as poses sentadas", () => {
    const mesas = ["pernas", "gaveteiro"].map((tipo) => {
      const mesa = modelar(pincel());
      const s = pc.MESA_PRINCIPAL.escala / 1.55;
      pc.mesa(mesa, { ...origem, s, tipo, z: -pc.RECUO * s, tela: "dois", comprimento: pc.MESA_PRINCIPAL.comprimento });
      return mesa;
    });
    const erros = new Set();
    for (const pose of ["digitando", "desespero", "festa", "parado", "dormindo"]) {
      const feito = new Set();
      for (let q = 0; q < 84; q++) {
        const { chave, opcoes } = poseParada({ pose, desde: 0, chave: "" }, q / 12, true);
        if (feito.has(chave)) continue;
        feito.add(chave);
        for (const cabeloTipo of ["topete", "coque", "franja", "cacheado", "rabo", "curto"]) {
          for (const simples of [false, true]) {
            const m = modelar(pincel());
            pc.pessoa(m, { ...origem, ...opcoes, simples, cabeloTipo });
            for (const mesa of mesas) {
              for (const conflito of conflitos(m, mesa)) erros.add(`${pose} ${cabeloTipo} ${simples ? "leve" : "completo"} ${conflito}`);
            }
          }
        }
      }
    }
    const ruim = modelar(pincel());
    pc.pessoa(ruim, { ...origem, z: .43 });
    assert.ok(conflitos(ruim, mesas[0]).length > 0, "uma pessoa dentro da mesa precisa reprovar");
    assert.deepEqual([...erros], []);
  });

  test(nome + " deixa a cadeira da baia livre ao levantar e as mãos dentro das divisórias", () => {
    const erros = new Set();
    for (const pose of ["digitando", "pedindo"]) {
      const mesa = modelar(pincel()), s = .85;
      const { partes } = pc.baia(mesa, { ...origem, s, z: -pc.RECUO_BAIA * s, ocupada: true, dePe: pose === "pedindo" });
      for (const q of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
        const { opcoes } = poseParada({ pose, chave: "" }, q / 12, true);
        for (const simples of [false, true]) {
          const m = modelar(pincel());
          pc.pessoa(m, { ...origem, ...opcoes, simples, baia: true, cabeloTipo: "bone" });
          const ate = pose === "pedindo" ? partes.cadeira[1] : partes.cadeira[0];
          for (const conflito of conflitos(m, mesa, 0, ate)) erros.add(`${pose} ${simples ? "leve" : "completo"} ${conflito}`);
        }
      }
    }
    assert.deepEqual([...erros], []);
  });
}
