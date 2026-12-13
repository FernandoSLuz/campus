// Os dois formatos do T3 (fonte v1 e cache local) usam as mesmas unidades.
// Projetar somente os cinco campos de janela da lista positiva do cache.
import { fracaoDeUso, TETO_DE_JANELAS } from "../../nucleo/uso.js";

const TIPOS = new Map([["session", "sessao"], ["daily", "dia"], ["weekly", "semana"], ["monthly", "mes"], ["other", "outra"]]);
const LETRAS = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export function limitarRotulo(v) {
  if (typeof v !== "string" || !v.trim()) return null;
  const letras = [];
  for (const { segment } of LETRAS.segment(v.trim())) {
    letras.push(segment);
    if (letras.length === 40) break;
  }
  return letras.join("");
}

export function lerJanelas(lista) {
  const janelas = [];
  if (!Array.isArray(lista)) return { janelas };
  for (const [i, w] of lista.entries()) {
    if (!w || !Number.isFinite(w.usedPercent)) continue;
    // Um prefixo poderia indicar saldo livre mesmo com outro grupo esgotado.
    // Isolar a conta excessiva sem derrubar as demais contas da fonte.
    if (janelas.length === TETO_DE_JANELAS) return { janelas: [], excessoDeJanelas: true };
    const volta = typeof w.resetsAt === "string" || typeof w.resetsAt === "number" ? new Date(w.resetsAt).getTime() : Number.NaN;
    janelas.push({
      id: limitarRotulo(w.id) ?? `janela-${i + 1}`,
      tipo: TIPOS.get(w.kind) ?? "outra",
      rotulo: limitarRotulo(w.label),
      usado: fracaoDeUso(w.usedPercent / 100),
      voltaEm: Number.isFinite(volta) ? volta : null,
    });
  }
  return { janelas };
}
