// Minimal Campus content pack (format 1).
// Exports ONLY the 8 required hooks: fundo, luz, paleta, preparar, montarAndar, montarSala, poseParada, malhaDoAtor.
// Every optional hook (cables, bay construction, sensor districts, archive cellar, campus skyline, etc.) is omitted
// on purpose: the text list and ARIA announcements still mirror every signal.
// Edit any color below (for example `fundo` or `CORES`) to customize the world.

import { T } from "../base/textos.js";

const CORES = {
  claro: "#f2f2f2",
  parede: "#b8b8b8",
  movel: "#8c8c8c",
  escuro: "#4d4d4d",
  tela: "#2a3340",
};

/** Background color behind the isometric floor (#rrggbb). */
export const fundo = "#e6e6e6";

/** One directional light and one ambient light, created by the page. */
export const luz = {
  direcional: { cor: "#ffffff", intensidade: 2.2, posicao: [6, 12, 4] },
  ambiente: { cor: "#ffffff", intensidade: 1.1 },
};

/** Closed palette: neutral scenario, 3 data-driven layers (environment, project, model), and 4 reserved state colors. */
export const paleta = {
  cenario: Object.values(CORES),
  camadas: {
    ambientes: [{ laje: "#ece8e1" }, { laje: "#e1e6ec" }],
    projetos: [{ faixa: "#c9c3d9" }, { faixa: "#c3d9cc" }],
    modelos: [{ modelo: "#b9a7c7" }, { modelo: "#a7c1c7" }, { modelo: "#c7b9a7" }],
  },
  estado: {
    precisaDeVoce: "#e0a800",
    trabalhando: "#2b7fd9",
    erro: "#d1344b",
    concluido: "#2e9e62",
  },
};

const POSE_DO_ESTADO = {
  trabalhando: "digitando",
  "precisa-de-voce": "pedindo",
  erro: "desespero",
  concluido: "festa",
  dormindo: "dormindo",
  parado: "parado",
};

const COR_DO_ESTADO = {
  "precisa-de-voce": paleta.estado.precisaDeVoce,
  trabalhando: paleta.estado.trabalhando,
  erro: paleta.estado.erro,
  concluido: paleta.estado.concluido,
};

const BAIAS_DX = [-1.8, -0.6, 0.6, 1.8];
const BAIA_DZ = 1.35;
const CORREDOR_DZ = 0.45;
const PISO = 0.2;

function hash(texto) {
  let h = 2166136261;
  for (const c of String(texto)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Called once per floor before montarAndar and montarSala. Returns an opaque context object. */
export function preparar({ THREE, dados, planta, kit, marcas, modelos, cores, vista }) {
  return { THREE, dados, planta, kit, marcas, modelos, cores, vista };
}

/** Builds the floor slab, corridor, title label, user desk, request queue, and provider server bays. */
export function montarAndar(ctx, grupo) {
  const { dados, planta, kit, cores } = ctx;
  const p = kit.pincel();
  const tinta = { cor: CORES.escuro, fundo: CORES.claro };

  const [ax, az] = planta.ANDAR.centro;
  p.caixa({ l: planta.ANDAR.tamanho[0], a: PISO, p: planta.ANDAR.tamanho[1], cor: cores.ambiente.laje, x: ax, z: az });
  p.caixa({ l: Math.max(1, planta.CORREDOR.tamanho[0] - 1), a: 0.03, p: 1, cor: cores.projeto.faixa, x: planta.CORREDOR.centro[0], y: PISO, z: planta.CORREDOR.centro[1] });

  const [tx, tz] = planta.TITULO?.centro ?? [ax - planta.ANDAR.tamanho[0] / 2 + 2, az - planta.ANDAR.tamanho[1] / 2];
  const titulo = kit.rotulo(`${dados.ambiente.nome} › ${dados.andar.nome}`, tinta);
  titulo.position.set(tx, 1.3, tz);
  grupo.add(titulo);

  const [mx, mz] = planta.MESA.centro;
  p.caixa({ l: planta.MESA.tamanho[0], a: 0.7, p: planta.MESA.tamanho[1], cor: CORES.escuro, x: mx, y: PISO, z: mz });
  const voce = kit.rotulo(dados.voce.nome, tinta);
  voce.position.set(mx, 1.5, mz);
  grupo.add(voce);

  dados.voce.fila.slice(0, 6).forEach((_item, i) => {
    const [fx, fz] = planta.FILA.inicio;
    p.cilindro({ r: 0.25, a: 1.0, cor: paleta.estado.precisaDeVoce, x: fx + i * planta.FILA.passo[0], y: PISO, z: fz + i * planta.FILA.passo[1], lados: 8 });
  });

  const [dx, dz] = planta.DATA_CENTER.centro;
  p.caixa({ l: planta.DATA_CENTER.tamanho[0], a: PISO, p: planta.DATA_CENTER.tamanho[1], cor: cores.ambiente.laje, x: dx, z: dz });
  for (const [i, provedor] of dados.provedores.entries()) {
    const vaga = planta.VAGAS[i];
    if (!vaga) continue;
    const [x, z] = vaga.centro;
    const apagado = ["desligado", "deslogado", "ausente"].includes(provedor.estado);
    p.caixa({ l: 2.2, a: 1.8, p: 1.6, cor: provedor.cota !== 0 && !apagado ? CORES.parede : CORES.escuro, x: x - 0.5, y: PISO, z });
    if (provedor.cota != null) {
      p.cilindro({ r: 0.42, a: 1.8, cor: CORES.movel, x: x + 1.2, y: PISO, z, lados: 8 });
      if (provedor.cota > 0) p.cilindro({ r: 0.46, a: 1.8 * provedor.cota, cor: paleta.estado.trabalhando, x: x + 1.2, y: PISO, z, lados: 8 });
    }
    const uso = provedor.cota == null ? T.usoNaoInformado : provedor.cota > 0 ? `${Math.round(provedor.cota * 100)}%` : T.semUso;
    const ficha = kit.rotulo(`${provedor.nome} · ${uso}`, tinta);
    ficha.position.set(x, 2.35, z);
    grupo.add(ficha);
  }

  grupo.add(p.malha());
  return {};
}

/** Builds one thread room, its clickable monitor, its subagent bays, and its list of animated actors. */
export function montarSala(ctx, sala, grupo, opcoes = {}) {
  const { dados, planta, kit, modelos, cores } = ctx;
  const { fase = 1, baiasVazias = new Set(), baiasDeQuemSai = [] } = opcoes;
  const { centro: [x, z], tamanho: [l, prof] } = planta.SALAS[sala.id];
  const p = kit.pincel();

  const modelo = modelos.modeloDaSala(dados, sala);
  const anterior = modelos.trocaDaSala?.(dados, sala);
  const mostrado = anterior && fase < 0.5 ? anterior : modelo;
  const corModelo = cores.modelo(mostrado.id).modelo;
  const corEstado = COR_DO_ESTADO[sala.estado];

  // Floor pad and two open-cut back walls.
  p.caixa({ l: l - 0.16, a: 0.04, p: prof - 0.16, cor: CORES.claro, x, y: PISO, z });
  p.caixa({ l, a: 1.5, p: 0.14, cor: CORES.parede, x, y: PISO, z: z - prof / 2 + 0.07 });
  p.caixa({ l: 0.14, a: 1.5, p: prof, cor: CORES.parede, x: x - l / 2 + 0.07, y: PISO, z });

  // Main desk and clickable monitor in the back-left corner (leaves room center clear for floor clicks).
  const [mx, mz] = [x - 1.15, z - 1.15];
  p.caixa({ l: 1.3, a: 0.62, p: 0.75, cor: CORES.movel, x: mx, y: PISO, z: mz });
  const m0 = p.marca();
  p.caixa({ l: 0.78, a: 0.46, p: 0.16, cor: CORES.tela, x: mx, y: PISO + 0.68, z: mz - 0.12 });
  const verticesDaTela = p.vertices(m0);
  const caixaDaTela = [
    [mx - 0.39, mx + 0.39],
    [PISO + 0.68, PISO + 1.14],
    [mz - 0.2, mz - 0.04],
  ];

  // State beacon: distinct shape + reserved state color (never color alone).
  if (corEstado) {
    const bx = x + l / 2 - 0.55;
    const bz = z - prof / 2 + 0.55;
    if (sala.estado === "precisa-de-voce") p.cilindro({ r: 0.26, a: 0.9, cor: corEstado, x: bx, y: PISO + 0.04, z: bz, lados: 8 });
    else if (sala.estado === "trabalhando") p.caixa({ l: 0.46, a: 0.72, p: 0.46, cor: corEstado, x: bx, y: PISO + 0.04, z: bz });
    else if (sala.estado === "erro") p.cilindro({ r: 0.32, raioTopo: 0.01, a: 0.85, cor: corEstado, x: bx, y: PISO + 0.04, z: bz, lados: 6 });
    else p.caixa({ l: 0.64, a: 0.22, p: 0.64, cor: corEstado, x: bx, y: PISO + 0.04, z: bz });
  }

  // Up to 4 subagent bays along the front edge.
  const assentos = BAIAS_DX.map((dx) => [x + dx, z + BAIA_DZ]);
  const baias = (sala.baias ?? []).filter((b) => b.baia >= 0 && b.baia < assentos.length);
  const desenhadas = new Set([
    ...baias.filter((b) => !baiasVazias.has(b.baia)).map((b) => b.baia),
    ...baiasDeQuemSai.map((b) => b.baia),
  ]);
  for (const b of desenhadas) {
    const [bx, bz] = assentos[b];
    p.caixa({ l: 0.88, a: 0.52, p: 0.44, cor: CORES.movel, x: bx, y: PISO + 0.04, z: bz + 0.32 });
  }

  const malha = p.malha();
  malha.userData.telas = { sala: sala.id, vertices: verticesDaTela };
  grupo.add(malha);

  // Simple room name label on the back wall.
  const rotulo = kit.rotulo(sala.nome, { cor: CORES.escuro, fundo: CORES.claro });
  rotulo.position.set(x, 2.05, z - prof / 2 + 0.2);
  grupo.add(rotulo);

  const fora = [x + l / 2 + 0.5, z + CORREDOR_DZ];
  const dentro = [x + l / 2 - 0.35, z + CORREDOR_DZ];
  const zc = z + CORREDOR_DZ;
  const caminho = ([sx, sz]) => [fora, dentro, [sx, zc], [sx, sz - 0.25]];

  const principal = [mx, mz + 0.58];
  const atores = [];
  if (sala.estado !== "encerrada") {
    atores.push({
      chave: sala.id,
      sala: sala.id,
      tipo: "agente",
      pose: POSE_DO_ESTADO[sala.estado] ?? "parado",
      desde: sala.desde ?? null,
      x: principal[0],
      z: principal[1],
      rotY: 0,
      cor: corModelo,
      aparencia: `agente|${corModelo}`,
    });
  }
  for (const b of baias) {
    const [bx, bz] = assentos[b.baia];
    const corSub = b.modelo ? cores.modelo(b.modelo).modelo : corModelo;
    atores.push({
      chave: `${sala.id}:${b.id}`,
      sala: sala.id,
      tipo: "subagente",
      id: b.id,
      nome: b.nome,
      baia: b.baia,
      pose: b.estado === "precisa-de-voce" ? "pedindo" : "digitando",
      desde: null,
      x: bx,
      z: bz,
      rotY: 0,
      cor: corSub,
      aparencia: `sub|${corSub}`,
      caminho: caminho([bx, bz]),
      ausente: Boolean(baiasVazias.has(b.baia)),
    });
  }

  const monitor = { centro: caixaDaTela.map(([a, b]) => (a + b) / 2), raio: 0.7, caixa: caixaDaTela };
  return { atores, monitor, porta: dentro, letreiro: null, assentos, principal };
}

/** Pure pose function for seated/standing actors (max 12 fps stop-motion). */
export function poseParada(ator, t, animar) {
  const h = (hash(ator.chave) % 1000) / 100;
  switch (ator.pose) {
    case "digitando": {
      const k = animar ? Math.floor((t + h) * 12) % 4 : 0;
      return { chave: `dig${k}`, opcoes: { pose: "digitando", passo: k, sentado: true } };
    }
    case "pedindo": {
      const k = animar ? Math.floor((t + h) * 6) % 4 : 1;
      return { chave: `ped${k}`, opcoes: { pose: "pedindo", passo: k, sentado: false } };
    }
    case "desespero": {
      const k = animar ? Math.floor((t + h) * 4) % 2 : 0;
      return { chave: `des${k}`, opcoes: { pose: "desespero", passo: k, sentado: true } };
    }
    case "dormindo":
      return { chave: "dor", opcoes: { pose: "dormindo", passo: 0, sentado: true } };
    case "festa":
      return { chave: "fes", opcoes: { pose: "festa", passo: 0, sentado: true } };
    default:
      return { chave: "par", opcoes: { pose: "parado", passo: 0, sentado: true } };
  }
}

/** Builds one low-poly actor mesh at `onde` ({ x, z, rotY }). */
export function malhaDoAtor(kit, ator, opcoes, onde) {
  const p = kit.pincel();
  const s = ator.tipo === "subagente" ? 0.85 : 1;
  const k = opcoes.passo ?? 0;
  const baseY = opcoes.sentado ? 0.25 * s : 0;
  const [x, z] = [onde.x ?? 0, onde.z ?? 0];

  // Legs (standing or walking) and torso.
  if (!opcoes.sentado) {
    const passo = opcoes.pose === "andando" ? [0.1, 0, -0.1, 0][k % 4] * s : 0;
    p.caixa({ l: 0.14 * s, a: 0.42 * s, p: 0.14 * s, cor: CORES.escuro, x: x - 0.1 * s, y: 0, z: z + passo });
    p.caixa({ l: 0.14 * s, a: 0.42 * s, p: 0.14 * s, cor: CORES.escuro, x: x + 0.1 * s, y: 0, z: z - passo });
  }
  p.caixa({ l: 0.42 * s, a: 0.48 * s, p: 0.24 * s, cor: ator.cor ?? CORES.movel, x, y: baseY + 0.36 * s, z });

  // Head and animated arm indicator.
  const desvioCabeca = opcoes.pose === "desespero" ? (k % 2 ? 0.04 : -0.04) * s : 0;
  p.caixa({ l: 0.28 * s, a: 0.28 * s, p: 0.28 * s, cor: CORES.claro, x: x + desvioCabeca, y: baseY + 0.88 * s, z });
  const bracoY = opcoes.pose === "pedindo" ? baseY + (0.95 + (k % 2) * 0.12) * s : baseY + (0.52 + (k % 2) * 0.08) * s;
  p.caixa({ l: 0.12 * s, a: 0.3 * s, p: 0.12 * s, cor: ator.cor ?? CORES.movel, x: x - 0.28 * s, y: bracoY, z });
  p.caixa({ l: 0.12 * s, a: 0.3 * s, p: 0.12 * s, cor: ator.cor ?? CORES.movel, x: x + 0.28 * s, y: baseY + (0.52 + ((k + 1) % 2) * 0.08) * s, z });

  const malha = p.malha();
  malha.rotation.y = onde.rotY ?? 0;
  return malha;
}
