// O formato de pacote (marco 5): o que o manifesto diz e o que a entrada exporta. Funções puras: a página
// confere o pacote ao carregá-lo, o servidor confere o manifesto antes de servir (sem rodar o pacote) e os
// testes conferem os dois no Node. A documentação é docs/packs.md.

import { POSE_DE_QUEM_ANDA } from "./passagens.js";

/** As versões do formato que este Campus conhece. */
export const FORMATOS = [1];

// English names for the public controls and links. Existing folder and manifest
// IDs remain stable for installed packs, integrations and saved URLs.
export const BUILTIN_STYLES = [
  { id: "escritorio-facetado", slug: "studio", label: "Studio" },
  { id: "estacao-orbital", slug: "orbital", label: "Orbital" },
  { id: "esqueleto", slug: "starter", label: "Starter" },
];

export function builtInStyle(name) {
  return BUILTIN_STYLES.find(({ id, slug }) => name === id || name === slug);
}
/** O teto de baias de subagente por sala (o núcleo nunca manda mais que isto). */
export const TETO_DE_BAIAS = 4;

const COR = /^#[0-9a-f]{6}$/i;
const tipos = {
  cor: (v) => typeof v === "string" && COR.test(v),
  numero: (v) => typeof v === "number" && Number.isFinite(v),
  funcao: (v) => typeof v === "function",
  objeto: (v) => v !== null && typeof v === "object",
};
const NOMES_DOS_TIPOS = { cor: "a color (#rrggbb)", numero: "a number", funcao: "a function", objeto: "an object" };

/** Os ganchos obrigatórios: o mínimo para andar, salas, gente e estados. */
export const OBRIGATORIOS = {
  fundo: "cor",
  luz: "objeto",
  paleta: "objeto",
  preparar: "funcao",
  montarAndar: "funcao",
  montarSala: "funcao",
  poseParada: "funcao",
  malhaDoAtor: "funcao",
};
/** Os opcionais soltos: ausentes, valem os padrões da página. */
export const SOLTOS = {
  BAIAS: "numero",
  FESTA_S: "numero",
  poseDeQuemAnda: "funcao",
  selo: "funcao",
  destaqueDaSala: "funcao",
  montarEntorno: "funcao",
  tituloDoAndar: "funcao",
  LAYOUT: "objeto",
  ALTURAS: "objeto",
  montar: "funcao",
};
/** Os opcionais em grupo: o grupo vem inteiro ou não vem; sem ele, a coisa não é desenhada (o texto continua). */
export const GRUPOS = {
  cabos: { montarCabos: "funcao" },
  obra: { montarObra: "funcao", sobe: "numero", desce: "numero", espera: "numero" },
  distritos: { montarDistritos: "funcao", lugarDosDistritos: "funcao", VAGAS: "objeto", caminhao: "numero" },
  ferramentas: { montarFerramentas: "funcao" },
  moveis: { montarMoveis: "funcao", tiques: "numero" },
  visitante: { placaDoVisitante: "funcao", duracao: "numero" },
  arquivo: { PORAO: "objeto", LUGAR_DA_PLACA: "objeto", CAIXAS_NA_ESTANTE: "numero", lugarDaCaixa: "funcao", montarArquivo: "funcao", malhaDaCaixa: "funcao" },
  campus: { corpoDoPredio: "funcao", montarPredio: "funcao", montarPonte: "funcao", arrumarPlacas: "funcao", montarAndaime: "funcao", malhaDoViajante: "funcao", montarFoco: "funcao" },
};
const ESTADOS = ["precisaDeVoce", "trabalhando", "erro", "concluido"];

/**
 * Confere o manifesto (o conteúdo de pack.json já lido como texto ou objeto). Devolve
 * { ok: true, manifesto } ou { ok: false, erro } com uma frase em inglês que diz o que corrigir.
 */
export function conferirManifesto(entrada) {
  let m = entrada;
  if (typeof entrada === "string") {
    try {
      m = JSON.parse(entrada);
    } catch (erro) {
      return { ok: false, erro: `pack.json is not valid JSON (${erro.message})` };
    }
  }
  if (!tipos.objeto(m) || Array.isArray(m)) return { ok: false, erro: "pack.json must be a JSON object" };
  if (typeof m.name !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(m.name)) return { ok: false, erro: 'pack.json needs a "name": lowercase letters, digits and "-" (for example "my-pack")' };
  if (typeof m.version !== "string" || !m.version.trim()) return { ok: false, erro: `pack "${m.name}": pack.json needs a "version" (for example "0.1.0")` };
  if (!Number.isInteger(m.format)) return { ok: false, erro: `pack "${m.name}": pack.json needs "format", the pack format version it follows (this Campus knows ${FORMATOS.join(", ")})` };
  if (!FORMATOS.includes(m.format)) return { ok: false, erro: `pack "${m.name}" follows pack format ${m.format}, and this Campus knows format ${FORMATOS.join(", ")}: update the Campus or use a pack made for format ${FORMATOS.at(-1)}` };
  const entry = m.entry;
  if (typeof entry !== "string" || !entry.endsWith(".js") || entry.startsWith("/") || entry.includes("\\") || entry.split("/").some((p) => p === ".." || p === "." || p === ""))
    return { ok: false, erro: `pack "${m.name}": "entry" must be a relative path to a .js file inside the pack folder (for example "pack.js")` };
  for (const campo of ["license", "author", "description"]) if (m[campo] !== undefined && m[campo] !== null && typeof m[campo] !== "string") return { ok: false, erro: `pack "${m.name}": "${campo}" must be text` };
  return { ok: true, manifesto: { name: m.name, version: m.version, license: m.license ?? null, author: m.author ?? null, description: m.description ?? null, entry, format: m.format } };
}

/**
 * Confere o que a entrada exporta (o módulo já importado, ou um objeto com as mesmas chaves). Devolve a
 * lista de problemas, cada um uma frase em inglês; vazia quando o pacote serve.
 */
export function conferirGanchos(modulo, nome = "pack") {
  const erros = [];
  const conferir = (onde, chave, tipo, valor) => {
    if (valor === undefined) erros.push(`${onde}: missing required hook "${chave}" (${NOMES_DOS_TIPOS[tipo]})`);
    else if (!tipos[tipo](valor)) erros.push(`${onde}: "${chave}" must be ${NOMES_DOS_TIPOS[tipo]}`);
  };
  for (const [chave, tipo] of Object.entries(OBRIGATORIOS)) conferir(`pack "${nome}"`, chave, tipo, modulo[chave]);
  for (const [chave, tipo] of Object.entries(SOLTOS)) if (modulo[chave] !== undefined && !tipos[tipo](modulo[chave])) erros.push(`pack "${nome}": optional hook "${chave}" must be ${NOMES_DOS_TIPOS[tipo]}`);
  for (const [grupo, membros] of Object.entries(GRUPOS)) {
    const g = modulo[grupo];
    if (g === undefined) continue;
    if (!tipos.objeto(g)) {
      erros.push(`pack "${nome}": optional group "${grupo}" must be an object`);
      continue;
    }
    for (const [chave, tipo] of Object.entries(membros)) conferir(`pack "${nome}", group "${grupo}"`, chave, tipo, g[chave]);
  }
  if (tipos.objeto(modulo.paleta)) {
    const { estado, camadas } = modulo.paleta;
    if (!tipos.objeto(estado) || ESTADOS.some((e) => !tipos.cor(estado[e]))) erros.push(`pack "${nome}": "paleta.estado" needs the 4 reserved state colors (${ESTADOS.join(", ")}) as #rrggbb`);
    if (!tipos.objeto(camadas) || ["ambientes", "projetos", "modelos"].some((c) => !Array.isArray(camadas[c]) || !camadas[c].length)) erros.push(`pack "${nome}": "paleta.camadas" needs non-empty "ambientes", "projetos" and "modelos" lists`);
  }
  if (tipos.objeto(modulo.luz) && (!tipos.objeto(modulo.luz.direcional) || !tipos.objeto(modulo.luz.ambiente))) erros.push(`pack "${nome}": "luz" needs "direcional" and "ambiente"`);
  if (tipos.numero(modulo.BAIAS) && !(Number.isInteger(modulo.BAIAS) && modulo.BAIAS >= 0 && modulo.BAIAS <= TETO_DE_BAIAS)) erros.push(`pack "${nome}": "BAIAS" must be a whole number from 0 to ${TETO_DE_BAIAS}`);
  return erros;
}

/**
 * O pacote no formato que a cena usa: os obrigatórios, os opcionais com o padrão de quem não vem, e os
 * grupos `arquivo` e `campus` à parte (null sem eles). Chame depois de `conferirGanchos` sem erros.
 */
export function normalizar(m, manifesto = null) {
  const d = m.distritos;
  const estilo = {
    manifesto,
    fundo: m.fundo,
    luz: m.luz,
    paleta: m.paleta,
    ESTADO: m.paleta.estado,
    preparar: m.preparar,
    montarAndar: m.montarAndar,
    montarSala: m.montarSala,
    poseParada: m.poseParada,
    malhaDoAtor: m.malhaDoAtor,
    BAIAS: m.BAIAS ?? TETO_DE_BAIAS,
    FESTA_S: m.FESTA_S ?? 0,
    poseDeQuemAnda: m.poseDeQuemAnda ?? POSE_DE_QUEM_ANDA,
    selo: m.selo ?? null,
    destaqueDaSala: m.destaqueDaSala ?? null,
    montarEntorno: m.montarEntorno ?? null,
    tituloDoAndar: m.tituloDoAndar ?? ((P) => P.TITULO?.centro ?? null),
    LAYOUT: m.LAYOUT ?? null,
    ALTURAS: m.ALTURAS ?? null,
    montarCabos: m.cabos?.montarCabos ?? null,
    montarObra: m.obra?.montarObra ?? null,
    // Sem obra, a baia aparece e some na hora.
    OBRA: m.obra ? { sobe: m.obra.sobe, desce: m.obra.desce, espera: m.obra.espera } : { sobe: 0, desce: 0, espera: 0 },
    montarDistritos: d?.montarDistritos ?? null,
    lugarDosDistritos: d?.lugarDosDistritos ?? null,
    VAGAS_DOS_DISTRITOS: d?.VAGAS ?? { bancadas: 0, conteineres: 0, relogios: 0 },
    montarFerramentas: m.ferramentas?.montarFerramentas ?? null,
    montarMoveis: m.moveis?.montarMoveis ?? null,
    placaDoVisitante: m.visitante?.placaDoVisitante ?? null,
    SENSOR: { caminhao: d?.caminhao ?? 0, visitante: m.visitante?.duracao ?? 0, tiques: m.moveis?.tiques ?? 1 },
  };
  // Sem o grupo `campus`, só o corpo de cada prédio (o lote dele, sem altura de verdade): a câmera e as setas
  // do teclado andam pelo campus, e nada é desenhado.
  const Campus = m.campus ?? { corpoDoPredio: (p) => ({ x0: p.pegada.x0, x1: p.pegada.x1, z0: p.pegada.z0, z1: p.pegada.z1, altura: 1 }) };
  return { estilo, Arquivo: m.arquivo ?? null, Campus };
}
