// Carrega o pacote de conteúdo que o servidor serve em /pacote/ (marco 5) e abre a cena com ele. O servidor
// só diz o que leu do manifesto (/pacote.json); quem importa a entrada e confere os ganchos é a página.
// Qualquer falha vira um erro com a frase que diz o que corrigir: a página o mostra no aviso (role="alert"),
// e a lista em texto continua valendo sozinha.

import { embedded } from "./source.js";
import { BUILTIN_STYLES, builtInStyle, conferirGanchos, conferirManifesto, normalizar } from "./pacote.js";

// A lost request can affect just one dependency on an otherwise healthy
// page. Retry the read once. Never repeat pack initialization or UI wiring.
async function loadAsset(read) {
  try {
    return await read();
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    await new Promise((resolve) => setTimeout(resolve, 550));
    return read();
  }
}

/** Lê /pacote.json, importa a entrada e confere os ganchos. Devolve o pacote normalizado. */
async function readPack(mode, navigate = (url) => globalThis.location.assign(url)) {
  let estado;
  try {
    const pedido = new URLSearchParams(globalThis.location?.search).get("pack");
    const consulta = pedido ? `?pack=${encodeURIComponent(pedido)}` : "";
    estado = await loadAsset(async () => {
      if (embedded) {
        const styles = BUILTIN_STYLES.filter((style) => playable(style.id));
        const style = styles.find((item) => item.slug === pedido) ?? styles[0];
        const response = await fetch(new URL(`../pacotes/${style.id}/pack.json`, import.meta.url));
        if (!response.ok) throw new TypeError(`HTTP ${response.status}`);
        const manifesto = await response.json();
        if (manifesto.name !== style.id) throw new Error("Unexpected embedded style");
        return { ok: true, manifesto, alternativas: styles.map(({ id }) => ({ name: id })) };
      }
      const response = await fetch(`/pacote.json${consulta}`, { cache: "no-store" });
      if (response.status >= 500 || response.status === 408) throw new TypeError(`HTTP ${response.status}`);
      return response.json();
    });
  } catch (erro) {
    throw new Error(`the content pack could not be read (${erro.message})`);
  }
  if (!estado?.ok) throw new Error(estado?.erro ?? "the content pack could not be read");
  const conferido = conferirManifesto(estado.manifesto);
  if (!conferido.ok) throw new Error(conferido.erro);
  const { name } = conferido.manifesto;
  if (globalThis.document) {
    globalThis.document.documentElement.dataset.pacote = name;
    const seletor = globalThis.document.querySelector("#estilo-pacote");
    const rotulo = globalThis.document.querySelector("#escolha-pacote");
    const opcoes = Array.isArray(estado.alternativas) ? estado.alternativas.filter((m) => typeof m?.name === "string") : [];
    if (seletor && rotulo && opcoes.length > 1) {
      seletor.replaceChildren(...opcoes.filter((m) => mode === "isometric" || playable(m.name)).map((m) => new Option(builtInStyle(m.name)?.label ?? m.name, m.name, false, m.name === name)));
      rotulo.hidden = false;
      seletor.addEventListener("change", () => {
        const url = new URL(globalThis.location.href);
        url.searchParams.set("pack", builtInStyle(seletor.value)?.slug ?? seletor.value);
        navigate(url);
      }, { once: true });
    }
  }
  return { estado, manifesto: conferido.manifesto };
}

function playable(name) {
  return ["studio", "orbital"].includes(builtInStyle(name)?.slug);
}

export async function carregarPacote(navigate) {
  const { estado, manifesto } = await readPack("isometric", navigate);
  const { name, entry } = manifesto;
  const base = embedded ? `../pacotes/${name}/` : estado.base === `/pacotes/${name}/` && ["escritorio-facetado", "estacao-orbital"].includes(name) ? estado.base : "/pacote/";
  let modulo;
  try {
    const url = `${base}${entry.split("/").map(encodeURIComponent).join("/")}`;
    modulo = await loadAsset(() => import(url));
  } catch (erro) {
    throw new Error(`pack "${name}": its entry "${entry}" did not load (${erro.message})`);
  }
  const erros = conferirGanchos(modulo, name);
  if (erros.length) throw new Error(erros.join("; "));
  return normalizar(modulo, manifesto);
}

let cena = null;
/** O módulo da cena com o pacote já entregue a ele (uma carga só por página). */
export function cenaComPacote(mode = "isometric", navigate) {
  if (mode === "flight" || mode === "explore" || mode === "platform") {
    cena ??= Promise.all([
      readPack(mode, navigate),
      loadAsset(() => mode === "flight" ? import("./flight.js") : import("./play-host.js")),
      mode === "flight" ? {} : loadAsset(() => mode === "explore" ? import("./play-explore.js") : import("./play-platform.js")),
    ]).then(([{ manifesto }, play, layout]) => {
      if (!playable(manifesto.name)) throw new Error("Select Studio or Orbital to play, or return to Isometric for this pack.");
      const theme = builtInStyle(manifesto.name).slug;
      const build = layout.createExploreWorld ?? layout.createPlatformWorld;
      return { criarCena: (canvas, host) => play.start(canvas, host, { theme, mode, build }) };
    });
    return cena;
  }
  cena ??= Promise.all([carregarPacote(navigate), loadAsset(() => import("./cena.js"))]).then(([pacote, modulo]) => {
    modulo.usarPacote(pacote);
    return modulo;
  });
  return cena;
}
