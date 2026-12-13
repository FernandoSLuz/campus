#!/usr/bin/env node
// Prova da ordem das placas juntadas: 16 placas soltas que se cobrem, desenhadas soltas (o three.js
// ordena de trás para a frente) e juntadas numa malha (`juntar`), têm de dar o mesmo quadro. A estragada
// junta na ordem contrária e tem de reprovar. Sai com 1 se a certa reprovar ou a estragada passar.
//   node provas/app/ordem.mjs

import { abrirNavegador } from "./navegador.mjs";
import { lerOpcaoPacote } from "./pacote.mjs";

const { pacote } = lerOpcaoPacote();

async function rodar(estragar) {
  const nav = await abrirNavegador({ forma: "pequena", pacote, caminho: `/?provar=ordem${estragar ? "&estragar" : ""}`, largura: 900, altura: 600 });
  try {
    await nav.esperarPor("document.getElementById('prova-ordem')", 60_000);
    return JSON.parse(await nav.avaliar("document.getElementById('prova-ordem').textContent"));
  } finally {
    await nav.fechar();
  }
}

const certa = await rodar(false);
const estragada = await rodar(true);
const falhas = [];
if (certa.erro || estragada.erro) falhas.push(`a prova não rodou: ${certa.erro ?? estragada.erro}`);
else {
  if (certa.placas !== 16 || certa.chamadasJuntadas !== 1) falhas.push(`juntou ${certa.placas} placas em ${certa.chamadasJuntadas} chamadas (esperado 16 em 1)`);
  if (certa.pixelsComDiferencaGrande) falhas.push(`a certa tem ${certa.pixelsComDiferencaGrande} pixels com diferença grande`);
  if (!estragada.pixelsComDiferencaGrande) falhas.push("na ordem contrária a prova passou: ela não pega o erro");
}
console.log(`certa: ${JSON.stringify(certa)}`);
console.log(`estragada: ${JSON.stringify(estragada)}`);
if (falhas.length) {
  console.log("REPROVADO ordem das placas");
  for (const f of falhas) console.log(`  - ${f}`);
  process.exit(1);
}
console.log("ok ordem das placas");
