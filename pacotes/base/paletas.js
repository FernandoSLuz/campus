// Paletas em camadas: além da base neutra e das quatro cores de estado, o estilo declara uma lista de
// paletas de ambiente (o prédio), uma de projeto (o andar) e uma de modelo (a sala e quem trabalha nela).
// Quem escolhe qual paleta cabe a cada ambiente, projeto e modelo é este módulo, pelo id: a mesma coisa
// recebe sempre a mesma paleta, de uma execução para a outra.

/** Hash FNV-1a de um texto. */
export const hash = (texto) => {
  let h = 2166136261;
  for (const c of String(texto)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
};

/**
 * Dá a cada id um número de paleta entre 0 e n − 1. O lugar preferido é o hash do id; quando dois ids
 * presentes caem no mesmo lugar, o segundo (em ordem de id) pega o próximo livre. Com mais ids que
 * paletas, as últimas se repetem.
 */
export function atribuir(ids, n) {
  const mapa = new Map();
  if (n < 1) return mapa;
  const ocupadas = new Set();
  for (const id of [...new Set(ids)].sort()) {
    let i = hash(id) % n;
    for (let k = 0; k < n && ocupadas.has(i); k++) i = (i + 1) % n;
    ocupadas.add(i);
    if (ocupadas.size === n) ocupadas.clear();
    mapa.set(id, i);
  }
  return mapa;
}

/** Os ids de modelo que a cena conhece: os de todos os provedores, mais os citados pelas salas. */
export function modelosPresentes(dados) {
  const ids = dados.provedores.flatMap((p) => p.modelos.map((m) => m.id));
  for (const sala of dados.salas) {
    if (sala.modelo) ids.push(sala.modelo);
    if (sala.troca?.de) ids.push(sala.troca.de);
  }
  return [...new Set(ids)].sort();
}

/**
 * As paletas que valem para estes dados. `camadas` é { ambientes: [...], projetos: [...], modelos: [...] },
 * cada item um objeto de cores com nome ({ laje: "#...", parede: "#..." }).
 * Devolve { ambiente, projeto, modelo(id), indices } — `indices` diz qual paleta de cada lista foi usada.
 */
export function escolher(camadas, dados) {
  const { ambientes = [], projetos = [], modelos = [] } = camadas ?? {};
  const ia = ambientes.length ? hash(dados.ambiente?.id ?? "") % ambientes.length : -1;
  const ip = projetos.length ? hash(dados.andar?.id ?? "") % projetos.length : -1;
  const dosModelos = atribuir(modelosPresentes(dados), modelos.length);
  return {
    ambiente: ambientes[ia] ?? {},
    projeto: projetos[ip] ?? {},
    modelo: (id) => modelos[dosModelos.get(id)] ?? modelos[0] ?? {},
    indices: { ambiente: ia, projeto: ip, modelos: Object.fromEntries(dosModelos) },
  };
}

// ───────────── distância de cor (OKLab), para manter as camadas longe das cores de estado ─────────────

const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** "#rrggbb" → [L, a, b] em OKLab. */
export function oklab(cor) {
  const n = parseInt(cor.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => linear(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** Distância entre duas cores em OKLab (0 = iguais; preto e branco ficam a 1). */
export function distancia(a, b) {
  const [x, y] = [oklab(a), oklab(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

/**
 * Uma cor de cenário se confunde com uma de estado quando tem o mesmo matiz e croma parecida: a
 * claridade sozinha não separa (a luz da cena clareia e escurece as faces). Mede só o plano a-b.
 */
export function distanciaDeMatiz(a, b) {
  const [x, y] = [oklab(a), oklab(b)];
  return Math.hypot(x[1] - y[1], x[2] - y[2]);
}

/** Distância mínima, no plano a-b, entre qualquer cor de cenário ou de camada e qualquer cor de estado. */
export const FOLGA_DO_ESTADO = 0.07;
