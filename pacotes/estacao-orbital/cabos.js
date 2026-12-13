// A planta das rotas e os cruzamentos são comuns aos dois estilos.
import { montarCalhas } from "../base/cabos.js";
import { C } from "./pecas.js";
export { CABO, FOLGA_ENTRE_ROTAS, SUBIDA_MINIMA_DA_PONTE, conferirPecas, rotaDoCabo } from "../base/cabos.js";

export const CORES_DO_CABO = {
  calha: C.energia, lateral: C.metal, tomada: C.polido,
  get apagada() { return C.laje; },
};

export const montarCabos = (ctx) => montarCalhas(ctx, CORES_DO_CABO);
