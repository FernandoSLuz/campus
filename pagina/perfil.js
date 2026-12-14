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
  const pixels = software ? (light || slow ? 455_000 : 650_000)
    : slow || light ? 660_000 : 2_400_000;
  // Even a phone-sized buffer can stall when WebGL runs on the CPU.
  // Keep the smallest viewports sharp and avoid near-identical resizes.
  const area = width * height * native ** 2;
  const ceiling = light && slow && area > 150_000 ? native * .8 : native;
  return Math.min(ceiling, Math.max(.45, Math.sqrt(pixels / (width * height))));
}

// Stay at one resolution throughout a move unless consecutive late frames
// warrant a single downshift. Idle and focus changes always reset the budget.
export function movementBudget(software) {
  let misses = 0;
  return (width, height, native, light, moving, elapsed) => {
    if (!moving || !elapsed) misses = 0;
    if (!moving) return native;
    const area = width * height * native * native;
    // A modest phone GPU can sustain a steady 30 fps at native resolution.
    // Allow that cadence. Only prolonged stalls should soften small buffers.
    const late = !software && area <= 360_000 ? 45 : 25;
    if (misses < 3) misses = elapsed > late && elapsed < 250 ? misses + 1 : 0;
    // Keep a short gesture sharp. Pay the cost of resizing only after
    // consecutive late frames, or immediately on very large render targets.
    const ceiling = software ? 1_050_000 : light ? 900_000 : 3_100_000;
    if (misses < 3 && area <= ceiling) return native;
    return motionDensity(width, height, native, { software, light, slow: misses === 3 });
  };
}

// On a phone the list can scroll the whole canvas out of view while the
// document remains visible. Keep this distinct from modal and tab state.
export function watchViewport(canvas, onChange) {
  if (!globalThis.IntersectionObserver) return () => {};
  let hidden = false;
  const observer = new IntersectionObserver((entries) => {
    const last = entries.at(-1);
    const next = !last.isIntersecting;
    if (next === hidden) return;
    hidden = next;
    onChange(hidden);
  });
  observer.observe(canvas);
  return () => observer.disconnect();
}
