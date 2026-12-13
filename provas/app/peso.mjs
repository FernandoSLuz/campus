#!/usr/bin/env node
// Prova do peso do marco 2: o pior caso (provas/app/mundos.mjs `piorCaso`: o andar de 24 salas da forma
// cheia, todas trabalhando, cada uma com cabo e pulso, e 6 provedores com bateria e galão) cabe em 100
// chamadas de desenho e 100 mil triângulos num quadro inteiro. E a poda dos triângulos de costas
// (pagina/juntar.js `podarCostas`), que é de onde vem a folga, não muda o desenho: o mesmo quadro com e
// sem poda dá 0 pixels diferentes, no andar inteiro e de perto numa sala e na sala dos servidores.
// Marco 4 (item 1): o pior caso da escala (`piorCasoDaEscala`: o mesmo andar com as 4 baias de cada sala
// tomadas, 96 subagentes de uma vez) também cabe, no andar inteiro e de perto em cada uma das 24 salas, com a
// figura completa de perto (o nível de detalhe da gente, `ZOOM_DA_FIGURA` em pagina/cena.js).
//   node provas/app/peso.mjs
//   node provas/app/peso.mjs --estragos   # sem o nível de detalhe (figura completa sempre): tem de reprovar
// Grava provas/app/saidas/m2/peso.json; sai com 1 se passar do limite ou se a poda mudar algum pixel.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { abrirNavegador } from "./navegador.mjs";
import { piorCaso, piorCasoDaEscala, piorCasoDoSensor } from "./mundos.mjs";
import { lerOpcaoPacote } from "./pacote.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { pacote, resto, sufixo } = lerOpcaoPacote();
const saidas = join(raiz, "provas/app/saidas/m2");
mkdirSync(saidas, { recursive: true });
const LIMITE_CHAMADAS = 100;
const LIMITE_TRIANGULOS = 100_000;
// Marco 3 (contrato, decisão 4): os três distritos do sensor cabem em até 8 chamadas a mais que o pior caso do marco 2 (84).
const LIMITE_DO_SENSOR = 84 + 8;

const ESTRAGO = resto.includes("--estragos");
const nav = await abrirNavegador({ forma: "cheia", pacote, caminho: "/?movimento=parado" });
let r;
try {
  await nav.esperarPor("window.campus?.cena?.medidas().salas > 0 && window.campus.estado.mundo");
  r = JSON.parse(
    await nav.avaliar(`(() => {
      const { estado, receber, cena } = window.campus;
      const mundo = (${piorCasoDoSensor})((${piorCaso})(structuredClone(estado.mundo), {}), {});
      receber({ mundo, mudancas: [{ tipo: "tudo" }] });
      const andar = [...mundo.projetos].sort((a, b) => b.salas - a.salas)[0].id;
      if (andar !== estado.andar) cena.mostrar(mundo, [{ tipo: "tudo" }], andar);
      const sala = mundo.salas.find((s) => s.projeto === andar).id;
      // O pulso no meio do caminho (Live num relógio fixo), como no Live de verdade.
      cena.definirMovimento("vivo");
      // A sala em foco desde o começo: o destaque dela aparece igual nas duas passadas.
      cena.focar(sala);
      const vistas = [["andar inteiro", () => cena.verTudo()], ["de perto, uma sala", () => cena.focar(sala)], ["de perto, servidores", () => cena.verServidores(5.5)], ["de perto, distritos", () => cena.verDistritos(null, 5.5)]];
      const quadro = (ver) => {
        // Duas vezes: no primeiro quadro de um mundo novo o enquadre do "ver tudo" ainda não existe.
        ver();
        cena.desenharJa(1_000_000, { inteiro: true });
        ver();
        cena.desenharJa(1_000_000, { inteiro: true });
        cena.desenharJa(1_000_000, { inteiro: true });
        const m = cena.medidas();
        return { chamadas: m.chamadas, triangulos: m.triangulos, pixels: cena.lerPixels().slice() };
      };
      // O item 1 do marco 3: os distritos em blocos simples, antes das peças (o mesmo pior caso).
      cena.definirSensorSimples(true);
      const blocos = quadro(() => cena.verTudo());
      cena.definirSensorSimples(false);
      const com = vistas.map(([, ver]) => quadro(ver));
      const podados = cena.medidas().podados;
      cena.definirPoda(false);
      const sem = vistas.map(([, ver]) => quadro(ver));
      cena.definirPoda(true);
      // O pior quadro em movimento: um PR mescla (o caminhão sai) e o visitante chega; meio caminho andado.
      const semVisitante = (${piorCasoDoSensor})((${piorCaso})(structuredClone(estado.mundo), {}), { visitante: false });
      estado.andar = andar;
      receber({ mundo: semVisitante, mudancas: [] });
      const T0 = performance.now();
      cena.desenharJa(T0, { inteiro: true });
      receber({ mundo: (${piorCasoDoSensor})((${piorCaso})(structuredClone(estado.mundo), {}), { mesclar: true, visitante: true }), mudancas: [] });
      cena.verTudo();
      cena.desenharJa(T0 + 1200, { inteiro: true });
      cena.desenharJa(T0 + 1200, { inteiro: true });
      const andando = { chamadas: cena.medidas().chamadas, triangulos: cena.medidas().triangulos, moveis: cena.medidas().moveis };
      const m = cena.medidas();
      return JSON.stringify({
        pacote: cena.pacote(),
        salas: m.salas,
        trabalhando: mundo.salas.filter((s) => s.projeto === andar && s.estado === "trabalhando").length,
        provedores: m.provedores,
        cabos: m.cabos && { pedacos: m.cabos.pedacos, salas: m.cabos.salas, pulso: m.cabos.pulso, acesos: m.cabos.acesos },
        podados,
        blocos: { chamadas: blocos.chamadas, triangulos: blocos.triangulos },
        andando,
        vistas: vistas.map(([nome], i) => {
          let diferentes = 0;
          for (let k = 0; k < com[i].pixels.length; k += 4) if (com[i].pixels[k] !== sem[i].pixels[k] || com[i].pixels[k + 1] !== sem[i].pixels[k + 1] || com[i].pixels[k + 2] !== sem[i].pixels[k + 2]) diferentes++;
          return { nome, comPoda: { chamadas: com[i].chamadas, triangulos: com[i].triangulos }, semPoda: { chamadas: sem[i].chamadas, triangulos: sem[i].triangulos }, diferentes };
        }),
      });
    })()`),
  );
} finally {
  await nav.fechar();
}

// Marco 4: 96 subagentes, em três telas (notebook largo, monitor ultralargo, telefone em pé). O andar inteiro e,
// em cada sala, de perto (foco) e em quatro zooms até um pouco além de `ZOOM_DA_FIGURA`. O estrago desliga o
// nível de detalhe (figura completa em toda sala, como era antes do marco 4).
const ZOOMS = [4.7, 6, 7.45, 9];
r.escala = [];
for (const [largura, altura] of [[1680, 900], [2560, 1080], [412, 915]]) {
  const navE = await abrirNavegador({ forma: "cheia", pacote, largura: Math.max(800, largura), altura, caminho: "/?movimento=parado&leve=0" });
  try {
    if (largura < 800) {
      await navE.enviar("Emulation.setDeviceMetricsOverride", { width: largura, height: altura, deviceScaleFactor: 2, mobile: true });
      await navE.enviar("Page.navigate", { url: navE.url });
    }
    await navE.esperarPor("window.campus?.cena?.medidas().salas > 0 && window.campus.estado.mundo");
    r.escala.push({
      tela: `${largura}x${altura}`,
      ...JSON.parse(
        await navE.avaliar(`(() => {
          const { estado, receber, cena } = window.campus;
          const escala = (${piorCasoDaEscala})((${piorCasoDoSensor})((${piorCaso})(structuredClone(estado.mundo), {}), {}), {});
          // Quatro colunas ativas em todos os datacenters. De perfil, as
          // duas faces dos chanfros entram na margem de segurança da poda.
          for (const p of escala.provedores) {
            if (!p.cota) continue;
            p.cota.janelas = [0, 0.2475, 0.495, 0.7425].map((usado, i) => ({
              id: "grupo" + i, rotulo: "Pool " + (i + 1), tipo: "mes", usado, voltaEm: null,
            }));
            Object.assign(p.cota, { janela: "grupo3", usado: 0.7425, voltaEm: null });
          }
          receber({ mundo: escala, mudancas: [{ tipo: "tudo" }] });
          const andar = [...escala.projetos].sort((a, b) => b.salas - a.salas)[0].id;
          if (andar !== estado.andar) cena.mostrar(escala, [{ tipo: "tudo" }], andar);
          cena.definirMovimento("vivo");
          if (${ESTRAGO}) cena.definirFigura("completa");
          const medir = (ver) => {
            ver();
            cena.desenharJa(1_000_000, { inteiro: true });
            ver();
            cena.desenharJa(1_000_000, { inteiro: true });
            cena.desenharJa(1_000_000, { inteiro: true });
            const q = cena.medidas();
            return { chamadas: q.chamadas, triangulos: q.triangulos, figura: q.figura, gente: q.gente, figuras: q.figuras };
          };
          const doAndar = escala.salas.filter((s) => s.projeto === andar && !s.arquivada);
          const tudo = medir(() => cena.verTudo());
          delete tudo.figuras;
          const lados = [];
          for (const graus of [45, 90, 135, 180, 225, 270, 315, 0]) {
            cena.girar();
            cena.girar(graus * Math.PI / 180);
            const { chamadas, triangulos, gente } = medir(() => cena.verTudo());
            lados.push({ graus, chamadas, triangulos, gente });
          }
          const salas = [];
          for (const s of doAndar) {
            const foco = medir(() => cena.focar(s.id));
            salas.push({ sala: s.id, zoom: "foco", chamadas: foco.chamadas, triangulos: foco.triangulos, figuraDaSala: foco.figuras[s.id] });
            for (const z of ${JSON.stringify(ZOOMS)}) {
              const q = medir(() => { cena.focar(s.id); cena.desenharJa(1_000_000, { inteiro: true }); cena.zoomJa(z / cena.medidas().zoom); });
              salas.push({ sala: s.id, zoom: z, chamadas: q.chamadas, triangulos: q.triangulos, figuraDaSala: q.figuras[s.id] });
            }
          }
          cena.definirFigura(null);
          return JSON.stringify({ subagentes: doAndar.reduce((n, s) => n + (s.estagiarios ?? []).length, 0), tudo, lados, salas });
        })()`),
      ),
    });
  } finally {
    await navE.fechar();
  }
}

// Marco 4, item 2: o campus no pior caso (forma `campus`: 6 prédios com 24 salas vivas cada) cabe no teto, e as
// placas (prédios e pontes) ficam inteiras no quadro, sem se cobrir, em três telas. O estrago desliga o arranjo
// das placas (cada uma no primeiro lugar, como antes): tem de reprovar por placa coberta.
r.campus = [];
for (const [largura, altura] of [[1680, 900], [1366, 768], [412, 915]]) {
  const navC = await abrirNavegador({ forma: "campus", pacote, largura: Math.max(800, largura), altura, caminho: "/?movimento=parado" });
  try {
    if (largura < 800) {
      await navC.enviar("Emulation.setDeviceMetricsOverride", { width: largura, height: altura, deviceScaleFactor: 2, mobile: true });
      await navC.enviar("Page.navigate", { url: navC.url });
    }
    await navC.esperarPor("window.campus?.cena?.medidas().salas > 0 && window.campus.estado.mundo");
    r.campus.push({
      tela: `${largura}x${altura}`,
      ...JSON.parse(
        await navC.avaliar(`(() => {
          const cena = window.campus.cena;
          if (${ESTRAGO}) cena.definirArranjo(false);
          cena.irPara({ nivel: "campus" });
          cena.desenharJa(1_000_000, { inteiro: true });
          cena.desenharJa(1_000_000, { inteiro: true });
          const m = cena.medidas();
          const c = cena.campus();
          const tela = document.querySelector("canvas");
          const placas = [...c.predios.map((p) => ({ id: p.id, r: p.placaNaTela })), ...c.pontes.map((p) => ({ id: p.id, r: p.placaNaTela }))];
          return JSON.stringify({ chamadas: m.chamadas, triangulos: m.triangulos, nivel: cena.nivel().nivel, predios: c.predios.length, janelas: c.predios.reduce((n, p) => n + p.janelas.length, 0), pontes: c.pontes.length, quadro: [tela.clientWidth, tela.clientHeight], placas });
        })()`),
      ),
    });
  } finally {
    await navC.fechar();
  }
}
const cobre = (a, b) => Math.min(a.x + a.l, b.x + b.l) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.a, b.y + b.a) - Math.max(a.y, b.y) > 1;
const retangulo = (q) => (Array.isArray(q) ? { x: q[0], y: q[1], l: q[2] - q[0], a: q[3] - q[1] } : { x: q.x ?? q.esquerda, y: q.y ?? q.topo, l: q.l ?? q.largura, a: q.a ?? q.altura });

const grupos = r.pacote?.grupos ?? { cabos: true, distritos: true, campus: true };
const falhas = [];
if (r.salas !== 24 || r.trabalhando !== 24) falhas.push(`o pior caso pede 24 salas trabalhando, e o andar tem ${r.salas} salas e ${r.trabalhando} trabalhando`);
if (grupos.cabos && r.provedores.length !== 6) falhas.push(`o pior caso pede 6 provedores, e o andar tem ${r.provedores.length}`);
if (grupos.cabos && (r.cabos?.salas !== 24 || !r.cabos?.pulso)) falhas.push(`o pior caso pede cabo com pulso em toda sala (${JSON.stringify(r.cabos)})`);
const inteiro = r.vistas[0];
if (grupos.distritos && inteiro.comPoda.chamadas > LIMITE_DO_SENSOR) falhas.push(`${inteiro.comPoda.chamadas} chamadas no quadro inteiro com os distritos (limite do contrato: ${LIMITE_DO_SENSOR})`);
if (r.andando.chamadas > (grupos.distritos ? LIMITE_DO_SENSOR : LIMITE_CHAMADAS) || r.andando.triangulos > LIMITE_TRIANGULOS) falhas.push(`quadro com caminhão e visitante: ${r.andando.chamadas} chamadas e ${r.andando.triangulos} triângulos`);
if (inteiro.comPoda.chamadas > LIMITE_CHAMADAS) falhas.push(`${inteiro.comPoda.chamadas} chamadas no quadro inteiro (limite ${LIMITE_CHAMADAS})`);
if (inteiro.comPoda.triangulos > LIMITE_TRIANGULOS) falhas.push(`${inteiro.comPoda.triangulos} triângulos no quadro inteiro (limite ${LIMITE_TRIANGULOS})`);
for (const v of r.vistas) if (v.diferentes) falhas.push(`${v.nome}: a poda mudou ${v.diferentes} pixels`);
for (const e of r.escala) {
  if (e.subagentes !== 96) falhas.push(`${e.tela}: o pior caso da escala pede 96 subagentes no andar, e tem ${e.subagentes}`);
  if (e.tudo.gente !== 120) falhas.push(`${e.tela}: o pior caso da escala pede 120 pessoas desenhadas (24 donos e 96 subagentes), e tem ${e.tudo.gente}`);
  if (e.tudo.chamadas > LIMITE_CHAMADAS || e.tudo.triangulos > LIMITE_TRIANGULOS) falhas.push(`${e.tela}, 96 subagentes, andar inteiro: ${e.tudo.chamadas} chamadas e ${e.tudo.triangulos} triângulos (limites ${LIMITE_CHAMADAS} e ${LIMITE_TRIANGULOS})`);
  for (const q of e.lados) {
    if (q.gente !== 120 || q.chamadas > LIMITE_CHAMADAS || q.triangulos > LIMITE_TRIANGULOS)
      falhas.push(`${e.tela} a ${q.graus}°: ${q.gente} pessoas, ${q.chamadas} chamadas e ${q.triangulos} triângulos`);
  }
  const acima = e.salas.filter((s) => s.chamadas > LIMITE_CHAMADAS || s.triangulos > LIMITE_TRIANGULOS);
  for (const s of acima.slice(0, 5)) falhas.push(`${e.tela}, 96 subagentes, ${s.sala} no zoom ${s.zoom}: ${s.chamadas} chamadas e ${s.triangulos} triângulos`);
  if (acima.length > 5) falhas.push(`${e.tela}: mais ${acima.length - 5} vistas acima do teto`);
  // A figura de perto não muda: a sala em foco (e o zoom até ZOOM_DA_FIGURA) usa a figura completa.
  for (const s of e.salas.filter((s) => (s.zoom === "foco" || s.zoom <= 7.5) && s.figuraDaSala !== "completa")) falhas.push(`${e.tela}, ${s.sala} no zoom ${s.zoom}: a figura da sala em foco é ${s.figuraDaSala} (tem de ser a completa)`);
  const pior = [...e.salas].sort((a, b) => b.triangulos - a.triangulos)[0];
  console.log(`  96 subagentes ${e.tela.padEnd(9)} andar inteiro ${e.tudo.chamadas} chamadas e ${e.tudo.triangulos} triângulos (figura ${e.tudo.figura}); pior vista de perto ${pior.sala} zoom ${pior.zoom}: ${pior.chamadas} e ${pior.triangulos}`);
}
for (const c of r.campus) {
  const nome = `campus ${c.tela}`;
  const [esperadaL] = c.tela.split("x").map(Number);
  if (esperadaL < 800 && c.quadro[0] !== esperadaL) falhas.push(`${nome}: o quadro mediu ${c.quadro[0]} px de largura (esperado ${esperadaL} px via emulação)`);
  if (c.nivel !== "campus") falhas.push(`${nome}: a cena não foi ao nível campus (${c.nivel})`);
  if (grupos.campus && (c.predios !== 6 || c.janelas !== 6 * 24)) falhas.push(`${nome}: o pior caso pede 6 prédios e 144 janelas, e tem ${c.predios} e ${c.janelas}`);
  if (c.chamadas > LIMITE_CHAMADAS || c.triangulos > LIMITE_TRIANGULOS) falhas.push(`${nome}: ${c.chamadas} chamadas e ${c.triangulos} triângulos (limites ${LIMITE_CHAMADAS} e ${LIMITE_TRIANGULOS})`);
  const [ql, qa] = c.quadro;
  const placas = c.placas.map((p) => ({ id: p.id, r: p.r && retangulo(p.r) }));
  if (grupos.campus) {
    for (const p of placas) {
      if (!p.r || !(p.r.l > 0)) falhas.push(`${nome}: a placa de ${p.id} não está na tela`);
      else if (p.r.x < -0.5 || p.r.y < -0.5 || p.r.x + p.r.l > ql + 0.5 || p.r.y + p.r.a > qa + 0.5) falhas.push(`${nome}: a placa de ${p.id} sai do quadro (${JSON.stringify(p.r)} em ${ql}×${qa})`);
    }
  }
  let cobertas = 0;
  for (let i = 0; i < placas.length; i++) for (let j = i + 1; j < placas.length; j++) if (placas[i].r && placas[j].r && cobre(placas[i].r, placas[j].r)) {
    if (cobertas++ < 4) falhas.push(`${nome}: as placas de ${placas[i].id} e ${placas[j].id} se cobrem`);
  }
  if (cobertas > 4) falhas.push(`${nome}: mais ${cobertas - 4} pares de placas se cobrindo`);
  c.cobertas = cobertas;
  console.log(`  campus 6×24 ${c.tela.padEnd(9)} ${c.chamadas} chamadas e ${c.triangulos} triângulos; ${placas.length} placas (${c.pontes} pontes), ${cobertas} pares se cobrindo`);
}
writeFileSync(join(saidas, `peso${sufixo}.json`), JSON.stringify({ ...r, falhas }, null, 2));
console.log(`  distritos em blocos     ${r.blocos.chamadas} chamadas e ${r.blocos.triangulos} triângulos; com caminhão e visitante andando: ${r.andando.chamadas} e ${r.andando.triangulos}`);
for (const v of r.vistas) console.log(`  ${v.nome.padEnd(22)} com poda ${v.comPoda.chamadas} chamadas e ${v.comPoda.triangulos} triângulos; sem poda ${v.semPoda.chamadas} e ${v.semPoda.triangulos}; ${v.diferentes} pixels diferentes`);
if (falhas.length) {
  console.log("REPROVADO peso");
  for (const f of falhas) console.log(`  - ${f}`);
  process.exit(1);
}
console.log(`ok peso: 96 subagentes dentro de ${LIMITE_CHAMADAS} chamadas e ${LIMITE_TRIANGULOS} triângulos em ${r.escala.length} telas, ${r.escala[0].salas.length} vistas cada; pior caso (24 salas trabalhando com cabo e pulso, 6 provedores com bateria e galão) em ${inteiro.comPoda.chamadas} chamadas e ${inteiro.comPoda.triangulos} triângulos; a poda tirou ${r.podados} triângulos sem mudar nenhum pixel`);
