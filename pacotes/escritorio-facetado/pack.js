// A entrada do pacote Escritório facetado (formato 1): tudo o que a página usa sai daqui, com o nome do
// gancho (docs/packs.md). Implementa todos os ganchos, os opcionais inclusive.

import { estilo } from "./estilo.js";
import * as Arquivo from "./arquivo.js";
import * as Campus from "./campus.js";
import * as Distritos from "./distritos.js";

// Obrigatórios: andar, salas, gente e estados.
export const { fundo, luz, paleta, preparar, montarAndar, montarSala, poseParada, malhaDoAtor } = estilo;

// Opcionais soltos.
export { montarEntorno } from "./jardins.js";
export const { BAIAS, FESTA_S, poseDeQuemAnda, selo, destaqueDaSala, tituloDoAndar, LAYOUT, ALTURAS } = estilo;
/** O quadro parado do andar inteiro, para a prova do estilo (provas/visual/capturar.mjs). */
export const montar = (opcoes) => estilo.montar(opcoes);

// Opcionais em grupo.
export const cabos = { montarCabos: estilo.montarCabos };
export const obra = { montarObra: estilo.montarObra, ...estilo.OBRA };
export const distritos = { montarDistritos: Distritos.montarDistritos, lugarDosDistritos: Distritos.lugarDosDistritos, VAGAS: Distritos.VAGAS, caminhao: estilo.SENSOR.caminhao };
export const ferramentas = { montarFerramentas: Distritos.montarFerramentas };
export const moveis = { montarMoveis: Distritos.montarMoveis, tiques: estilo.SENSOR.tiques };
export const visitante = { placaDoVisitante: Distritos.placaDoVisitante, duracao: estilo.SENSOR.visitante };
export const arquivo = {
  PORAO: Arquivo.PORAO,
  LUGAR_DA_PLACA: Arquivo.LUGAR_DA_PLACA,
  CAIXAS_NA_ESTANTE: Arquivo.CAIXAS_NA_ESTANTE,
  lugarDaCaixa: Arquivo.lugarDaCaixa,
  montarArquivo: Arquivo.montarArquivo,
  malhaDaCaixa: Arquivo.malhaDaCaixa,
};
export const campus = {
  corpoDoPredio: Campus.corpoDoPredio,
  montarPredio: Campus.montarPredio,
  montarPonte: Campus.montarPonte,
  arrumarPlacas: Campus.arrumarPlacas,
  montarAndaime: Campus.montarAndaime,
  malhaDoViajante: Campus.malhaDoViajante,
  montarFoco: Campus.montarFoco,
};
