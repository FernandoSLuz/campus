// A animação é comum aos dois pacotes. A construção e as proporções são de cada um.
import * as Pc from "./pecas.js";
import { hash } from "../base/paletas.js";
export { FESTA_S, QUADROS_POR_SEGUNDO, poseDeQuemAnda, poseParada } from "../base/gestos.js";

/** Desenha uma pessoa no pincel, na origem e virada para `rotY`, com a aparência do ator e as opções da pose. */
export function desenharPessoa(m, ator, opcoes, { x = 0, z = 0, y = Pc.PISO, rotY = ator.rotY } = {}) {
  // A mesma aparência compartilha o cache de poses, inclusive em outra sala.
  const variante = hash(ator.aparencia ?? ator.cabeloTipo) % 4;
  return Pc.pessoa(m, { x, z, y, rotY, s: ator.s, variante, roupa: ator.roupa, pele: ator.pele,
    cabelo: ator.cabelo, cabeloTipo: ator.cabeloTipo, calca: ator.calca, estampa: ator.estampa,
    baia: ator.tipo === "subagente", ...opcoes });
}
