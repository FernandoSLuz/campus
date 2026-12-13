// Poses deterministas dos dois estilos. As curvas se repetem em poucos quadros,
// para a cena poder reaproveitar a malha de cada combinação de aparência e pose.
export const QUADROS_POR_SEGUNDO = 12;
export const FESTA_S = 2.4;

function defasagem(texto) {
  let h = 2166136261;
  for (const c of String(texto)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 0) % 1000) / 100;
}

// Meio ciclo de cosseno. Na ida e na volta a mesma posição usa a mesma chave.
const arco = (i, n) => (1 - Math.cos(Math.PI * i / n)) / 2;
const idaEVolta = (q, n) => n - Math.abs(n - q % (2 * n));

const TOQUES_DISTANTES = [0, 1, 1, 0, 4, 4];
function digitar(q, animar, distante) {
  // Seis segundos de digitação e uma pausa curta para olhar o segundo monitor.
  // As mãos pousam antes do giro. A cabeça acelera e freia antes de voltar.
  const fase = q % 84;
  const pausa = fase >= 72;
  const olhar = pausa ? Math.min(5, idaEVolta(fase - 72, 6)) : 0;
  // Na vista geral o balanço da cabeça não chega a meio pixel.
  // Sem ele, os seis quadros de digitação têm três posições de mãos.
  const k = pausa ? 0 : distante ? TOQUES_DISTANTES[fase % 6] : fase % 6;
  const angulo = (Math.PI * k) / 3;
  const maos = [-1, 1].map((lado) => {
    const toque = animar ? Math.max(0, lado * Math.sin(angulo)) : 0;
    return [lado * (0.17 - toque * 0.012), 0.6 + toque * 0.052, 0.56 - toque * 0.025];
  });
  const balanco = animar && !distante ? [0, 0.009 * (1 - Math.cos(angulo)), 0] : null;
  const pisca = pausa && fase === 74;
  return {
    chave: animar ? `dig${k}-${olhar}${pisca ? "p" : ""}${distante ? "d" : ""}` : "dig-",
    opcoes: { pose: "digitando", sentado: true, maos, cabecaDesvio: balanco, giroCabeca: -0.43 * arco(olhar, 5), pisca },
  };
}

// Uma salva quando chega a conclusão. Depois, uma comemoração em dois
// tempos. Cada pessoa tem sua própria fase, mesmo ao reabrir o andar.
function comemorar(q, tempo, animar) {
  const saudacao = animar && tempo < FESTA_S;
  const fase = saudacao ? Math.floor(tempo * QUADROS_POR_SEGUNDO) : Math.floor(q / 2);
  const k = animar ? fase % 24 : 4;
  const sobe = arco(idaEVolta(k, 6), 6);
  const lado = Math.sin(Math.PI * k / 12);
  const braco = (d) => [d * (.492 + .036 * (1 - sobe)), 1.34 + .39 * sobe + .11 * Math.max(0, d * lado), .038 + .035 * sobe];
  return {
    chave: `fes${k}`,
    opcoes: {
      pose: "festa", sentado: true, inclina: -.066 - .052 * sobe,
      cabecaDesvio: [.034 * lado, -.027 + .071 * sobe, -.037 - .024 * sobe],
      giroCabeca: .15 * lado, aceno: .092 * (1 - 2 * sobe),
      maos: [braco(-1), braco(1)],
    },
  };
}

// As mãos continuam apoiadas. A cabeça sobe na inspiração, vira um pouco
// para o lado e volta a descansar. O pescoço acompanha o movimento.
function cochilar(q, animar) {
  const k = animar ? idaEVolta(Math.floor(q / 3), 9) : 0;
  const ar = arco(k, 9);
  return {
    chave: `dor${k}`,
    opcoes: {
      pose: "dormindo", sentado: true, inclina: .32 - .067 * ar,
      cabecaDesvio: [-.026 * ar, .055 * ar, -.025 * ar],
      giroCabeca: -.29 - .157 * ar, aceno: -.154 * ar,
    },
  };
}

export function poseParada(ator, t, animar, distante = false) {
  const q = animar ? Math.floor((t + defasagem(ator.chave)) * QUADROS_POR_SEGUNDO) : 0;
  switch (ator.pose) {
    case "digitando":
      return digitar(q, animar, distante);
    case "pedindo": {
      // O aceno se desenha à frente do rosto, dentro da divisória da baia.
      const k = animar ? idaEVolta(q, 5) : 2;
      const a = arco(k, 5);
      const maos = [[-0.4 + 0.046 * a, 1.56 + 0.12 * a, 0.419 + 0.045 * a], [0.28, 0.42, 0.12]];
      return { chave: `ped${k}`, opcoes: { pose: "pedindo", sentado: false, maos } };
    }
    case "desespero": {
      const k = animar ? idaEVolta(q, 4) : 2;
      const x = 0.018 * (2 * arco(k, 4) - 1);
      return { chave: `des${k}`, opcoes: { pose: "desespero", sentado: true, inclina: 0.24, cabecaDesvio: [x, -0.1, 0.16], maos: [[-0.3, 1.22, 0.32], [0.3, 1.22, 0.32]] } };
    }
    case "festa":
      return comemorar(q, Math.max(0, t - (ator.desde ?? -Infinity)), animar);
    case "dormindo":
      return cochilar(q, animar);
    case "parado": {
      // Enquanto espera, acompanha os monitores sem voltar a digitar.
      const k = animar ? idaEVolta(Math.floor(q / 3), 10) : 0;
      const ar = arco(k, 10);
      return { chave: `esp${k}`, opcoes: {
        pose: "parado", sentado: true, maos: [[-.22, .56, .44], [.22, .56, .44]],
        cabecaDesvio: [0, .029 * ar, -.012 * ar], giroCabeca: -.32 * ar, aceno: -.078 * ar, pisca: k === 10,
      } };
    }
    case "carregando":
      return { chave: "car", opcoes: { pose: "carregando", sentado: false } };
    default:
      return { chave: "par", opcoes: { pose: "parado", sentado: true, maos: [[-0.22, 0.56, 0.44], [0.22, 0.56, 0.44]] } };
  }
}

/** O pé em balanço sobe, o oposto fica apoiado. Os braços se movem em oposição às pernas. */
export function poseDeQuemAnda(indice, fase = indice * 2) {
  const angulo = (fase * Math.PI) / 4;
  const passo = Math.cos(angulo);
  const elevacao = -Math.sin(angulo);
  const maos = [[-0.34, 0.36, 0.06 + 0.14 * passo], [0.34, 0.36, 0.06 - 0.14 * passo]];
  return { chave: `and${fase}`, opcoes: { pose: "parado", sentado: false, pernas: true, passo, elevacao, maos } };
}
