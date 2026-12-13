#!/usr/bin/env node
// Prova da aba escondida: a página que nasce escondida (aba de fundo) não abre conexão nem desenha
// enquanto está escondida, e recebe o mundo quando fica visível; a que nasce visível conecta na hora.
// A aba de fundo é de verdade (Target.createTarget com background), não um visibilityState fingido: a
// prova confere que a página nasceu "hidden". Sem janela, em GL de software.
//   node provas/app/escondida.mjs [forma]        forma: real (padrão), pequena ou cheia
// Grava provas/app/saidas/escondida-<forma>.json; sai com 1 se algum dos dois casos reprovar.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { abrirNavegador } from "./navegador.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const forma = process.argv[2] ?? "real";
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** Quanto a página nascida visível pode levar até abrir a conexão (ms desde o começo da navegação). */
const TETO_PARA_CONECTAR_MS = 3000;
/** Quanto a página fica escondida antes de vir para a frente. */
const ESCONDIDA_MS = 4000;

const LER = `JSON.stringify((() => {
  const e = window.campus?.estado;
  const m = window.campus?.cena?.medidas();
  return { visivel: document.visibilityState, nasceu: e?.nasceu ?? null, ligouEm: e?.ligouEm ?? null, conectada: Boolean(e?.fluxo), comMundo: Boolean(e?.mundo), salas: e?.mundo?.salas.length ?? 0, quadros: m ? m.quadros + m.inteiros : null, agora: Math.round(performance.now()) };
})())`;

const falhas = [];
const saida = { forma };

// 1. Nasce visível: conecta na hora e recebe o mundo.
{
  const nav = await abrirNavegador({ forma, caminho: "/?movimento=parado" });
  try {
    await nav.esperarPor("window.campus?.estado?.mundo", 15_000).catch(() => {});
    const r = JSON.parse(await nav.avaliar(LER));
    saida.visivel = r;
    if (r.nasceu !== "visible") falhas.push(`nasce visível: a página nasceu "${r.nasceu}" (a prova não testou o caso)`);
    if (r.ligouEm === null || r.ligouEm > TETO_PARA_CONECTAR_MS) falhas.push(`nasce visível: a conexão abriu em ${r.ligouEm} ms (teto ${TETO_PARA_CONECTAR_MS})`);
    if (!r.comMundo || !r.salas) falhas.push("nasce visível: o mundo não chegou");
  } finally {
    await nav.fechar();
  }
}

// 2. Nasce escondida: nada de conexão nem desenho; ao vir para a frente, conecta e recebe o mundo.
{
  const nav = await abrirNavegador({ forma, caminho: "/?movimento=vivo", escondida: true });
  try {
    await nav.esperarPor("window.campus?.estado", 15_000);
    await espera(ESCONDIDA_MS);
    const antes = JSON.parse(await nav.avaliar(LER));
    await nav.trazerParaFrente();
    let depois = null;
    for (let t = 0; t < 10_000; t += 100) {
      depois = JSON.parse(await nav.avaliar(LER));
      if (depois.comMundo && depois.quadros) break;
      await espera(100);
    }
    saida.escondida = { antes, depois };
    if (antes.nasceu !== "hidden" || antes.visivel !== "hidden") falhas.push(`nasce escondida: a página nasceu "${antes.nasceu}" e estava "${antes.visivel}" (a prova não testou o caso)`);
    if (antes.conectada || antes.ligouEm !== null) falhas.push("nasce escondida: abriu a conexão com a aba escondida");
    if (antes.comMundo) falhas.push("nasce escondida: recebeu o mundo com a aba escondida");
    if (antes.quadros) falhas.push(`nasce escondida: desenhou ${antes.quadros} quadros com a aba escondida`);
    if (depois.visivel !== "visible") falhas.push(`nasce escondida: não ficou visível ao vir para a frente ("${depois.visivel}")`);
    if (!depois.comMundo || !depois.salas) falhas.push("nasce escondida: ficou visível e o mundo não chegou");
    if (!depois.quadros) falhas.push("nasce escondida: ficou visível e a cena não desenhou");
  } finally {
    await nav.fechar();
  }
}

mkdirSync(join(raiz, "provas/app/saidas"), { recursive: true });
writeFileSync(join(raiz, `provas/app/saidas/escondida-${forma}.json`), JSON.stringify({ ...saida, falhas }, null, 2));
const v = saida.visivel;
const e = saida.escondida;
if (v) console.log(`nasce visível: nasceu ${v.nasceu}, conexão em ${v.ligouEm} ms, ${v.salas} salas`);
if (e) console.log(`nasce escondida: nasceu ${e.antes.nasceu}; em ${e.antes.agora} ms escondida: conexão ${e.antes.conectada ? "aberta" : "fechada"}, mundo ${e.antes.comMundo ? "recebido" : "não"}, ${e.antes.quadros ?? 0} quadros; à frente: conexão em ${e.depois.ligouEm} ms, ${e.depois.salas} salas, ${e.depois.quadros} quadros`);
if (falhas.length) {
  console.log(`REPROVADO escondida/${forma}`);
  for (const f of falhas) console.log(`  - ${f}`);
  process.exit(1);
}
console.log(`ok escondida/${forma}`);
