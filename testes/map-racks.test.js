import assert from "node:assert/strict";
import test from "node:test";
import { Color } from "three";
import { pincel } from "../pacotes/base/kit.js";
import { providerDesign } from "../pacotes/base/provider-design.js";
import * as escritorio from "../pacotes/escritorio-facetado/pecas.js";
import * as estacao from "../pacotes/estacao-orbital/pecas.js";
import { modelador as gabinete } from "../pacotes/escritorio-facetado/formas.js";
import { modelador as reator } from "../pacotes/estacao-orbital/formas.js";

const ids = ["openai", "claude", "antigravity", "cursor", "opencode", "copilot", "gemini", "anthropic"];
const estilos = [["escritório", escritorio, gabinete], ["estação", estacao, reator]];

for (const [nome, kit, modelar] of estilos) {
  test(nome + " integra oito famílias no mesmo lote e preserva os estados e a calha", () => {
    const perfis = new Set(), cores = new Set(Object.values(kit.C));
    const cor = new Color();
    for (const id of ids) {
      const m = modelar(pincel());
      const design = providerDesign({ id });
      const fatias = [];
      for (const [ligado, ativo] of [[true, true], [true, false], [false, true]]) {
        const inicio = m.p.marca();
        kit.rack(m, { x: 0, y: 0, z: 0, design, ligado, ativo });
        const { min, max } = m.p.limites(inicio);
        assert.ok(Math.max(-min.x, max.x, -min.z, max.z) < .395, id);
        assert.ok(Math.abs(min.y) < 1e-5 && Math.abs(max.y - 1.75) < 1e-5, id);
        fatias.push(m.p.vertices(inicio));
      }
      const malha = m.p.malha();
      assert.ok(malha.isMesh && !malha.geometry.groups.length && !Array.isArray(malha.material));
      const { position, normal, acabamento, color } = malha.geometry.attributes;
      assert.ok(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite));
      const [ativo, livre, apagado] = fatias.map(([de, ate]) => {
        const triangulos = (ate - de) / 3;
        assert.ok(triangulos <= 500, id + " desenha " + triangulos + " triângulos");
        for (let i = de; i < ate; i += 3) assert.ok(cores.has("#" + cor.fromBufferAttribute(color, i).getHexString()));
        let pico = 0;
        for (let i = de; i < ate; i++) pico = Math.max(pico, acabamento.getY(i));
        const pontos = position.array.subarray(3 * de, 3 * ate);
        assert.deepEqual(pontos, position.array.subarray(0, fatias[0][1] * 3), id);
        return pico;
      });
      assert.ok(ativo >= .8 && livre > 0 && livre < .2 && apagado === 0, id);
      perfis.add(position.array.subarray(0, fatias[0][1] * 3).join());
    }
    assert.equal(perfis.size, ids.length);
  });

  test(nome + " conserva o gabinete padrão sem identidade e separa tinta de geometria", () => {
    function montar(design) {
      const m = modelar(pincel());
      kit.rack(m, { x: 0, y: 0, z: 0, ligado: true, design });
      const { position, color } = m.p.malha().geometry.attributes;
      return [position.array, color.array];
    }
    assert.deepEqual(montar(providerDesign()), montar());
    const [a, tintaA] = montar(providerDesign({ origem: "Claude Code" }));
    const [b, tintaB] = montar(providerDesign({ id: "deepseek" }));
    assert.deepEqual(a, b);
    assert.notDeepEqual(tintaA, tintaB);
  });
}
