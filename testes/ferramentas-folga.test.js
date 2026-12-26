import assert from "node:assert/strict";
import test from "node:test";

import * as kit from "../pacotes/base/kit.js";
import { cruzamento } from "../pacotes/base/geometria.js";
import * as Escritorio from "../pacotes/escritorio-facetado/distritos.js";
import * as Eformas from "../pacotes/escritorio-facetado/formas.js";
import * as Epecas from "../pacotes/escritorio-facetado/pecas.js";
import * as Estacao from "../pacotes/estacao-orbital/distritos.js";
import * as Oformas from "../pacotes/estacao-orbital/formas.js";
import * as Opecas from "../pacotes/estacao-orbital/pecas.js";

const TIPOS = ["terminal", "edicao", "leitura", "busca", "navegador", "aparelho", "visual", "pr", "agenda", "delegacao", "pergunta", "mcp", "codigo", "desconhecido"];
const DIAG = Math.PI / 4;
for (const [nome, Distritos, Formas, Pc] of [["escritório", Escritorio, Eformas, Epecas], ["estação", Estacao, Oformas, Opecas]]) {
  test(`${nome}: 13 ferramentas apoiadas no tampo, sem atravessar monitores, caneca ou enfeites`, () => {
    const { cadeira, escala: s, comprimento } = Pc.MESA_PRINCIPAL;
    const pos = Pc.local(...cadeira, Pc.PISO, DIAG, s)(0, 0, -Pc.RECUO);
    for (const enfeite of ["livros", "suculenta", "porta-retrato"]) {
      const p = kit.pincel();
      Pc.mesa(Formas.modelador(p), { ...pos, s, comprimento, rotY: DIAG, tela: "dois", enfeite, luminaria: true });
      const mesa = Formas.pegada(p.partes(), Pc.PISO);
      const tampo = mesa.partes[0];
      const medir = (tipo, lugar) => {
        const pincel = kit.pincel();
        Distritos.objetoDeFerramenta(Formas.modelador(pincel), tipo, lugar);
        return Formas.pegada(pincel.partes(), Pc.PISO);
      };
      const centroDoMonitor = Pc.local(pos.x, pos.z, pos.y, DIAG, s)(0.36 * comprimento / 1.7, 0.68, 0.06);
      assert.ok(cruzamento(mesa, medir("terminal", { ...centroDoMonitor, s: 0.62 })) > 0);
      for (const tipo of TIPOS) {
        const item = medir(tipo, Distritos.FERRAMENTA_NA_MESA);
        assert.ok(Math.abs(item.y0 - tampo.y1) < 0.006, `${tipo} perdeu o apoio no tampo`);
        for (const [x,z] of item.poli) {
          const [u,v] = Formas.girar(0, 0, -DIAG, x-pos.x, z-pos.z);
          assert.ok(Math.abs(u) < s*comprimento/2 && Math.abs(v) < s*0.42, `${tipo} sai do tampo`);
        }
        assert.equal(cruzamento(mesa, item), 0, `${tipo} atravessa a mesa com ${enfeite}`);
      }
    }
  });
}
