// API pública da base dos pacotes de conteúdo (marco 5).
// Todo pacote importa utilitários daqui via `../base/<módulo>.js` e declara `"format": 1` no `pack.json`.

/** Versão atual do formato de pacote conhecida por esta base. */
export const FORMATO = 1;

/** Módulos da base servidos em /base/ e disponíveis para qualquer pacote. */
export const MODULOS_DA_BASE = Object.freeze([
  "cabos.js",
  "corrente.js",
  "pegadas.js",
  "pontes.js",
  "identidades.js",
  "provider-design.js",
  "formato.js",
  "geometria.js",
  "gestos.js",
  "kit.js",
  "marcas.js",
  "modelos.js",
  "paletas.js",
  "planta.js",
  "terreno.js",
  "volume.js",
  "textos.js",
]);
