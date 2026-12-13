// Como desenhar neste navegador: com WebGL desenhado pelo processador (SwiftShader, llvmpipe), cada
// amostra de antisserrilhado e cada quadro custam processador, então a cena desenha sem MSAA e a 8
// quadros por segundo; com placa de vídeo, com MSAA e a 12. Sem importações: os testes rodam em Node.

/** Ritmo do laço com GL de software (quadros por segundo). */
export const RITMO_DE_SOFTWARE = 8;
/** Ritmo do laço com placa de vídeo: o stop-motion da gente. */
export const RITMO_DE_PLACA = 12;

/** WebGL desenhado pelo processador, sem placa de vídeo? */
export const ehDeSoftware = (nome) => /swiftshader|llvmpipe|softpipe/i.test(String(nome ?? ""));

/**
 * O nome do renderizador WebGL deste navegador, lido num canvas de sonda: o antisserrilhado é escolhido
 * na criação do contexto, então a escolha tem de vir antes do contexto da cena.
 */
export function nomeDoRenderizador(doc = globalThis.document) {
  try {
    const gl = doc.createElement("canvas").getContext("webgl2") ?? doc.createElement("canvas").getContext("webgl");
    if (!gl) return "";
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const nome = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return nome;
  } catch {
    return "";
  }
}

/**
 * O perfil de desenho para um renderizador. `antialias` e `ritmo` explícitos (da URL: `?serrilhado`,
 * `?suave`, `?ritmo=`) vencem a escolha automática; o ritmo fica entre 1 e `teto`.
 */
export function perfilDeDesenho({ antialias, ritmo, renderizador = "", teto = RITMO_DE_PLACA } = {}) {
  const software = ehDeSoftware(renderizador);
  return {
    renderizador,
    software,
    antialias: antialias ?? !software,
    ritmo: Math.max(1, Math.min(teto, ritmo ?? (software ? RITMO_DE_SOFTWARE : RITMO_DE_PLACA))),
  };
}

// Moving the camera redraws the whole canvas. Limit only the world buffer
// during sustained input. All controls and labels stay at CSS resolution.
export function motionDensity(width, height, native, { software, light, slow }) {
  const pixels = software ? (light || slow ? 230_000 : 325_000)
    : slow || light ? 660_000 : 2_400_000;
  return Math.min(native, Math.max(.45, Math.sqrt(pixels / (width * height))));
}
