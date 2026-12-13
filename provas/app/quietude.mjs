#!/usr/bin/env node
// Prova da quietude do marco 4: a cena quieta não desenha, também com as peças novas. Com um prédio em
// atualização (contagem na placa), alarme, ponte e o porão do arquivo, em três vistas (o campus, o andar com o
// porão e a fachada do prédio em atualização), a página parada em Off e em Events only não desenha nenhum quadro
// numa janela de 5 s, com o laço de verdade da página (sem desenhar à força).
// Contraprova (a medida enxerga quadros): o mesmo caso em Live tem de desenhar (a contagem corre uma vez por
// segundo). Se Live der 0, a prova reprova por não ver nada.
//   node provas/app/quietude.mjs   (atrás de flock /var/tmp/campus-navegador.lock)
// Grava provas/app/saidas/m4/quietude.json; sai com 1 se alguma vista quieta desenhar.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { abrirNavegador } from "./navegador.mjs";
import { lerOpcaoPacote } from "./pacote.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { pacote, sufixo } = lerOpcaoPacote();
const JANELA_S = 5;
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const BANDEIRAS = ["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"];
const VISTAS = [
  ["campus", `c.irPara({ nivel: "campus" })`],
  ["andar com o porão", `(c.irPara({ nivel: "predio", id: "amb-001" }), c.verTudo())`],
  ["fachada em atualização", `c.irPara({ nivel: "predio", id: "amb-002", fachada: true })`],
];

const casos = [];
let temCampus = true;
for (const modo of ["parado", "eventos", "vivo"]) {
  const nav = await abrirNavegador({ forma: "real", pacote, caminho: `/?movimento=${modo}`, bandeiras: BANDEIRAS });
  try {
    await nav.esperarPor("window.campus?.cena?.medidas().salas > 0 && window.campus.estado.mundo");
    // Mantém o compositor acordado como numa janela visível (sem janela, a página ociosa ganha 1 quadro por segundo).
    await nav.enviar("Page.startScreencast", { format: "jpeg", quality: 1, maxWidth: 16, maxHeight: 16, everyNthFrame: 600 });
    // O prédio do outro computador em atualização (2 minutos de contagem) e o resto do mundo como veio.
    const info = await nav.avaliar(`(() => {
      const { estado, receber } = window.campus;
      const agora = estado.mundo.agora ?? Date.now();
      const mundo = { ...estado.mundo, ambientes: estado.mundo.ambientes.map((a) => (a.id === "amb-002" ? { ...a, atualizando: { desde: agora - 5000, ate: agora + 120000 } } : a)) };
      receber({ mundo, mudancas: [{ tipo: "tudo" }] });
      const c = window.campus.cena;
      c.irPara({ nivel: "campus" });
      return { temCampus: Boolean(c.pacote()?.grupos?.campus), placa: c.campus().predios.find((p) => p.id === "amb-002")?.placa ?? null };
    })()`);
    temCampus = info.temCampus;
    if (temCampus && !/Updating/.test(info.placa ?? "")) throw new Error(`a placa do prédio em atualização não conta: ${info.placa}`);
    for (const [nome, ir] of VISTAS) {
      await nav.avaliar(`(() => { const c = window.campus.cena; ${ir}; return true; })()`);
      // O deslize da câmera (420 ms) e a chegada.
      await espera(2500);
      const q0 = JSON.parse(await nav.avaliar("JSON.stringify(window.campus.cena.medidas())"));
      await espera(JANELA_S * 1000);
      const q1 = JSON.parse(await nav.avaliar("JSON.stringify(window.campus.cena.medidas())"));
      const n = await nav.avaliar("window.campus.cena.nivel()");
      casos.push({ modo, vista: nome, nivel: n.nivel, campus: n.campus, quadros: q1.quadros - q0.quadros, armados: q1.armados - q0.armados });
    }
  } finally {
    await nav.fechar();
  }
}

const falhas = [];
for (const c of casos) {
  console.log(`  ${c.modo.padEnd(8)} ${c.vista.padEnd(24)} ${c.quadros} quadros e ${c.armados} armados em ${JANELA_S} s`);
  if (c.modo !== "vivo" && (c.quadros > 0 || c.armados > 0)) falhas.push(`${c.modo}, ${c.vista}: a cena quieta desenhou ${c.quadros} quadros (armou ${c.armados})`);
}
if (temCampus) {
  for (const c of casos.filter((x) => x.modo === "vivo" && x.vista !== "andar com o porão")) if (!(c.quadros > 0)) falhas.push(`contraprova: em Live, ${c.vista}, a contagem não desenhou nada (a medida não vê quadros)`);
} else {
  const andarLive = casos.find((x) => x.modo === "vivo" && x.vista === "andar com o porão");
  if (!(andarLive?.quadros > 0)) falhas.push("contraprova: em Live, o andar com salas trabalhando não desenhou nada (a medida não vê quadros)");
}
mkdirSync(join(raiz, "provas/app/saidas/m4"), { recursive: true });
writeFileSync(join(raiz, `provas/app/saidas/m4/quietude${sufixo}.json`), JSON.stringify({ quando: new Date().toISOString(), janelaS: JANELA_S, casos, falhas }, null, 2));
if (falhas.length) {
  for (const f of falhas) console.log(`REPROVADO: ${f}`);
  process.exit(1);
}
console.log(`quietude: Off e Events only não desenham em ${VISTAS.length} vistas com contagem, alarme, ponte e porão; Live desenha a contagem`);
