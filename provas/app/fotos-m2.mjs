#!/usr/bin/env node
// Fotos do marco 2 (sala dos servidores e cabos), no modo demonstração, para olhar e aprovar. Grava em
// provas/app/saidas/m2/:
//   andar-real.png           o andar da forma real inteiro, com os cabos (Live, pulso no meio do caminho)
//   servidores-cinco.png     a sala dos servidores de perto com os cinco casos de provedor: duas janelas,
//                            sem cota com volta, com crédito de reset, cota não informada e desligado
//   andar-cheio.png          o andar de 24 salas da forma cheia, com os cabos de todas
//   pior-caso.png            o pior caso do peso (24 salas trabalhando, 6 provedores com bateria e galão)
//   pior-caso-servidores.png o mesmo, de perto na sala dos servidores (o pulso nos cabos)
//   node provas/app/fotos-m2.mjs

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { abrirNavegador } from "./navegador.mjs";
import { piorCaso } from "./mundos.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const saidas = join(raiz, "provas/app/saidas/m2");
mkdirSync(saidas, { recursive: true });

/** Abre a forma, aplica `preparar(mundo)` (texto de função que devolve o mundo novo) e fotografa cada vista. */
async function fotos(forma, preparar, vistas) {
  // Live com o relógio na mão do script: o seletor Motion da foto diz o que a foto mostra (o pulso aceso),
  // e nada se mexe sozinho entre um quadro e outro.
  const nav = await abrirNavegador({ forma, caminho: "/?movimento=vivo&relogio=manual" });
  const medidas = {};
  try {
    await nav.esperarPor("window.campus?.cena?.medidas().salas > 0 && window.campus.estado.mundo");
    for (const { nome, codigo } of vistas) {
      const m = await nav.avaliar(`(() => {
        const { estado, receber, cena, focar } = window.campus;
        if (!window.__preparado) {
          window.__preparado = true;
          const mundo = (${preparar})(structuredClone(estado.mundo));
          receber({ mundo, mudancas: [{ tipo: "tudo" }] });
          const andar = [...mundo.projetos].sort((a, b) => b.salas - a.salas)[0].id;
          // Pela página (topo, abas e lista acompanham): a primeira sala do andar mais cheio fica escolhida.
          focar(mundo.salas.find((s) => s.projeto === andar).id);
        }
        // O relógio anda de segundo em segundo, na mão do script: a câmera desliza até o enquadre pedido e
        // para, e o pulso fica onde esse relógio o põe. Duas vezes: o deslize da sala escolhida e o enquadre
        // do andar novo só assentam depois de alguns quadros.
        window.__t ??= 1_000_000;
        const quadros = (n) => {
          for (let k = 0; k < n; k++) cena.desenharJa((window.__t += 1000), { inteiro: true });
        };
        ${codigo}
        quadros(8);
        ${codigo}
        quadros(8);
        const m = cena.medidas();
        return JSON.stringify({ chamadas: m.chamadas, triangulos: m.triangulos, salas: m.salas, provedores: m.provedores, cabos: m.cabos && { ...m.cabos, ligacoes: m.cabos.ligacoes.length } });
      })()`);
      writeFileSync(join(saidas, `${nome}.png`), await nav.fotografar());
      medidas[nome] = JSON.parse(m);
      console.log(`${nome}.png: ${m}`);
    }
  } finally {
    await nav.fechar();
  }
  return medidas;
}

// Os cinco casos: a demonstração já traz Claude (duas janelas), Codex (sem cota, com volta) e Antigravity
// (crédito de reset); duas salas passam a usar Cursor (cota não informada) e OpenCode (desligado).
const cincoCasos = `(mundo) => {
  const doAndar = mundo.salas.filter((s) => s.projeto === mundo.salas[0].projeto);
  for (const [i, id] of [["cursor", 0], ["opencode", 1]].map(([p, k]) => [k, p])) {
    const p = mundo.provedores.find((x) => x.id === id);
    if (p) Object.assign(doAndar[doAndar.length - 1 - i], { provedor: p.id, modelo: p.modelos[0].id });
  }
  return mundo;
}`;
const nada = "(mundo) => mundo";
const todas = {};
Object.assign(todas, await fotos("real", cincoCasos, [
  { nome: "andar-real", codigo: "cena.verTudo();" },
  { nome: "servidores-cinco", codigo: "cena.verServidores(5.5);" },
]));
Object.assign(todas, await fotos("cheia", nada, [{ nome: "andar-cheio", codigo: "cena.verTudo();" }]));
Object.assign(todas, await fotos("cheia", `(mundo) => (${piorCaso})(mundo, {})`, [
  { nome: "pior-caso", codigo: "cena.verTudo();" },
  { nome: "pior-caso-servidores", codigo: "cena.verServidores(5.5);" },
]));
writeFileSync(join(saidas, "fotos.json"), JSON.stringify(todas, null, 2));
