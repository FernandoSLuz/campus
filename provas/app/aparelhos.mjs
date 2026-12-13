#!/usr/bin/env node
// Prova dos dois aparelhos de referência (marco 4, decisão 8 do contrato), em emulação: o desktop sem janela,
// em GL de software, com o perfil de cada aparelho pelo protocolo de depuração (CPU mais lenta, viewport e
// densidade). Não é o aparelho de verdade: o cartão final diz isso, e a medida no aparelho real fica para o dono.
//   notebook: CPU 4× mais lenta, 1366×768, densidade 1
//   telefone: CPU 6× mais lenta, 412×915, densidade 2,6, toque
// Em cada perfil, nas formas `real` e `campus`, com e sem modo leve (`?leve=1` / `?leve=0`), mede:
//   - chamadas e triângulos do andar inteiro (no enquadre da página) e do campus;
//   - tempo de quadro: a mediana de 9 quadros inteiros desenhados à força (com a CPU reduzida);
//   - custo em Live: núcleos ocupados pela árvore do Chromium numa janela de 8 s, com 6 salas trabalhando,
//     e os quadros por segundo.
// Metas: chamadas ≤ 100 e triângulos ≤ 100 mil em todo caso; no modo leve, Live ≤ 6 quadros/s (o contrato; a cena usa 4) e custo em Live
// ≤ metade do sem leve (no mesmo perfil e forma); densidade de pixel 1 no leve.
// Uso: node provas/app/aparelhos.mjs [notebook|telefone|todos] [real|campus|todas]   (atrás da trava do navegador)
// Grava provas/app/saidas/aparelhos.json; sai com 1 se alguma meta não passa.

import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { abrirNavegador } from "./navegador.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const [qualPerfil = "todos", qualForma = "todas"] = process.argv.slice(2);
const PERFIS = {
  notebook: { largura: 1366, altura: 768, cpu: 4, densidade: 1, celular: false },
  telefone: { largura: 412, altura: 915, cpu: 6, densidade: 2.6, celular: true },
};
const FORMAS = ["real", "campus"];
const JANELA_S = 5;
const OCIOSO_S = 4;
const RODADAS = 3;
// Estrago para ver a prova falhar: o caso "leve" abre sem o leve (o modo vira enfeite).
const ESTRAGO = process.env.APARELHOS_ESTRAGO === "leve";
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const tiques = Number(execSync("getconf CLK_TCK").toString());
// Sem janela, o Chromium estrangula o rAF e os temporizadores "de fundo": estas bandeiras o tratam como a aba à frente.
const BANDEIRAS = ["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"];

function arvore(raizPid) {
  const pais = new Map();
  for (const nome of readdirSync("/proc")) {
    if (!/^\d+$/.test(nome)) continue;
    try {
      pais.set(Number(nome), Number(readFileSync(`/proc/${nome}/stat`, "utf8").split(") ")[1].split(" ")[1]));
    } catch {
      /* acabou no meio da leitura */
    }
  }
  const da = new Set([raizPid]);
  for (let mudou = true; mudou; ) {
    mudou = false;
    for (const [pid, pai] of pais) if (da.has(pai) && !da.has(pid)) (da.add(pid), (mudou = true));
  }
  return [...da];
}
function processador(raizPid) {
  let soma = 0;
  for (const pid of arvore(raizPid)) {
    try {
      const c = readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1].split(" ");
      soma += (Number(c[11]) + Number(c[12])) / tiques;
    } catch {
      /* acabou */
    }
  }
  return soma;
}

/** Um caso: abre a página já com o perfil do aparelho, mede o andar, o campus e o Live. */
async function medir(nomeDoPerfil, forma, leve) {
  const p = PERFIS[nomeDoPerfil];
  // A janela do Chromium tem largura mínima; o viewport do aparelho vem da emulação, antes de a página abrir.
  const nav = await abrirNavegador({ forma, caminho: `/?movimento=parado&leve=${leve && !ESTRAGO ? 1 : 0}`, largura: Math.max(800, p.largura), altura: p.altura, bandeiras: BANDEIRAS });
  try {
    await nav.enviar("Emulation.setDeviceMetricsOverride", { width: p.largura, height: p.altura, deviceScaleFactor: p.densidade, mobile: p.celular });
    if (p.celular) await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await nav.enviar("Emulation.setCPUThrottlingRate", { rate: p.cpu });
    // Recarrega com o perfil já valendo: a página começa com a densidade e o tamanho do aparelho.
    await nav.enviar("Page.navigate", { url: nav.url });
    await espera(500);
    await nav.esperarPor("window.campus?.cena?.medidas().salas > 0 && window.campus.estado.mundo", 120000);
    await nav.enviar("Page.startScreencast", { format: "jpeg", quality: 1, maxWidth: 16, maxHeight: 16, everyNthFrame: 600 });
    await espera(1500);
    // O andar inteiro no enquadre da página, e o tempo de quadro (mediana de 9 inteiros forçados).
    const andar = JSON.parse(
      await nav.avaliar(`(() => {
        const c = window.campus.cena;
        c.verTudo?.();
        c.desenharJa(1e7, { inteiro: true });
        const tempos = [];
        for (let i = 0; i < 9; i++) { const t0 = performance.now(); c.desenharJa(1e7, { inteiro: true }); window.__gl ??= document.querySelector("canvas").getContext("webgl2"); window.__gl?.finish(); tempos.push(performance.now() - t0); }
        tempos.sort((a, b) => a - b);
        const m = c.medidas();
        return JSON.stringify({ chamadas: m.chamadas, triangulos: m.triangulos, quadroMs: +tempos[4].toFixed(1), figura: m.figura, leve: m.leve, densidade: window.devicePixelRatio, buffer: [document.querySelector("canvas").width, document.querySelector("canvas").height], css: [document.querySelector("canvas").clientWidth, document.querySelector("canvas").clientHeight] });
      })()`),
    );
    // Fotos (forma real): o andar inteiro no aparelho, com e sem leve.
    const foto = async (onde) => {
      if (forma !== "real" || ESTRAGO) return;
      mkdirSync(join(raiz, "provas/app/saidas/m4"), { recursive: true });
      writeFileSync(join(raiz, `provas/app/saidas/m4/${nomeDoPerfil}-${onde}-${leve ? "leve" : "normal"}.png`), await nav.fotografar());
    };
    await foto("andar");
    // O campus, no enquadre dele.
    const campus = JSON.parse(
      await nav.avaliar(`(() => {
        const c = window.campus.cena;
        if (!c.irPara({ nivel: "campus" })) return JSON.stringify(null);
        c.desenharJa(1e7, { inteiro: true });
        const tempos = [];
        for (let i = 0; i < 9; i++) { const t0 = performance.now(); c.desenharJa(1e7, { inteiro: true }); window.__gl?.finish(); tempos.push(performance.now() - t0); }
        tempos.sort((a, b) => a - b);
        const m = c.medidas();
        return JSON.stringify({ chamadas: m.chamadas, triangulos: m.triangulos, quadroMs: +tempos[4].toFixed(1) });
      })()`),
    );
    if (campus) {
      await foto("campus");
      await nav.avaliar(`window.campus.cena.irPara({ nivel: "predio" }); true`);
      await espera(800);
    }
    // Live: 6 salas do andar mostrado trabalhando, no andar inteiro.
    await nav.avaliar(`(() => {
      const { estado, receber } = window.campus;
      const doAndar = estado.mundo.salas.filter((s) => !s.arquivada && s.projeto === estado.andar).slice(0, 6).map((s) => s.id);
      const mundo = { ...estado.mundo, fila: estado.mundo.fila.filter((f) => !doAndar.includes(f.sala)), salas: estado.mundo.salas.map((s) => (doAndar.includes(s.id) ? { ...s, estado: "trabalhando", pedido: null } : s)) };
      receber({ mundo, mudancas: [{ tipo: "tudo" }] });
      window.campus.cena.verTudo?.();
      window.campus.cena.desenharJa(1e7, { inteiro: true });
      return true;
    })()`);
    // Uma janela: o processador da árvore e os quadros da cena, em `ms`.
    const medidas = async () => JSON.parse(await nav.avaliar("JSON.stringify(window.campus.cena.medidas())"));
    const janela = async (ms) => {
      const [m0, c0, t0] = [await medidas(), processador(nav.pid), performance.now()];
      await espera(ms);
      const [c1, t1, m1] = [processador(nav.pid), performance.now(), await medidas()];
      const s = (t1 - t0) / 1000;
      return { nucleos: (c1 - c0) / s, quadros: m1.quadros - m0.quadros, pulsos: m1.pulsos - m0.pulsos, s, gl: m1.gl };
    };
    const modo = (m) => nav.avaliar(`window.campus.cena.definirMovimento(${JSON.stringify(m)}); true`);
    const mediana = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    // O custo do desenho em Live = Live − parado, em janelas vizinhas (a máquina tem outra carga, que varia).
    // Na página sem leve, o leve também é medido ali mesmo (a chave do topo, `definirLeve`), alternando com o
    // normal em RODADAS rodadas: os dois sob a mesma carga, e a razão é das medianas.
    const custo = async () => {
      await modo("parado");
      await espera(1000);
      const parado = await janela(OCIOSO_S * 1000);
      await modo("vivo");
      await espera(1500);
      const vivo = await janela(JANELA_S * 1000);
      return { parado, vivo, desenho: vivo.nucleos - parado.nucleos };
    };
    const rodadas = { normal: [], leve: [] };
    for (let r = 0; r < (leve ? 1 : RODADAS); r++) {
      for (const comLeve of leve ? [true] : [false, true]) {
        if (!leve) await nav.avaliar(`window.campus.cena.definirLeve(${comLeve && !ESTRAGO}); true`);
        rodadas[comLeve ? "leve" : "normal"].push(await custo());
      }
    }
    if (!leve) await nav.avaliar("window.campus.cena.definirLeve(false); true");
    const resumo = (lista) =>
      lista.length && {
        desenho: +mediana(lista.map((x) => x.desenho)).toFixed(3),
        parado: +mediana(lista.map((x) => x.parado.nucleos)).toFixed(3),
        vivo: +mediana(lista.map((x) => x.vivo.nucleos)).toFixed(3),
        quadrosParado: lista.reduce((n, x) => n + x.parado.quadros, 0),
        quadrosPorSegundo: +mediana(lista.map((x) => x.vivo.quadros / x.vivo.s)).toFixed(2),
        pulsos: lista.reduce((n, x) => n + x.vivo.pulsos, 0),
        rodadas: lista.map((x) => +x.desenho.toFixed(3)),
        gl: lista[0].vivo.gl,
      };
    const vivo = resumo(leve ? rodadas.leve : rodadas.normal);
    const leveNaMesmaPagina = leve ? null : resumo(rodadas.leve);
    return { perfil: nomeDoPerfil, forma, leve, andar, campus, vivo, leveNaMesmaPagina };
  } finally {
    await nav.fechar();
  }
}

const perfis = qualPerfil === "todos" ? Object.keys(PERFIS) : [qualPerfil];
const formas = qualForma === "todas" ? FORMAS : [qualForma];
const casos = [];
for (const perfil of perfis) for (const forma of formas) for (const leve of [false, true]) casos.push(await medir(perfil, forma, leve));

const falhas = [];
const linhas = [];
for (const c of casos) {
  const nome = `${c.perfil} ${c.forma} ${c.leve ? "leve" : "normal"}`;
  for (const [onde, m] of [["andar", c.andar], ["campus", c.campus]]) {
    if (!m) continue;
    if (m.chamadas > 100) falhas.push(`${nome}, ${onde}: ${m.chamadas} chamadas (> 100)`);
    if (m.triangulos > 100000) falhas.push(`${nome}, ${onde}: ${m.triangulos} triângulos (> 100 mil)`);
  }
  for (const x of [c.vivo, c.leveNaMesmaPagina].filter(Boolean)) if (x.quadrosParado !== 0) falhas.push(`${nome}: a cena parada desenhou ${x.quadrosParado} quadros (quieta não desenha)`);
  if (!/swiftshader|llvmpipe/i.test(c.vivo.gl ?? "")) falhas.push(`${nome}: a medida não usou GL de software (${c.vivo.gl})`);
  if (c.leve) {
    if (c.vivo.quadrosPorSegundo > 6.3) falhas.push(`${nome}: Live a ${c.vivo.quadrosPorSegundo} quadros/s (> 6)`);
    if (c.vivo.pulsos > 0) falhas.push(`${nome}: o pulso dos cabos correu no leve`);
    if (c.andar.buffer[0] !== c.andar.css[0]) falhas.push(`${nome}: densidade do desenho ${c.andar.buffer[0] / c.andar.css[0]} (o leve pede 1)`);
    if (c.andar.figura !== "simples") falhas.push(`${nome}: figura ${c.andar.figura} no leve (pede simples)`);
  } else {
    // A razão do Live, medida na mesma página e alternando (ver `custo`).
    const l = c.leveNaMesmaPagina;
    c.razao = +(l.desenho / c.vivo.desenho).toFixed(2);
    if (l.pulsos > 0) falhas.push(`${nome}: com a chave do leve, o pulso dos cabos correu`);
    if (l.quadrosPorSegundo > 6.3) falhas.push(`${nome}: com a chave do leve, Live a ${l.quadrosPorSegundo} quadros/s`);
    if (!(c.vivo.desenho > 0.02)) falhas.push(`${nome}: Live sem leve não custou nada acima do parado (${c.vivo.desenho}): a medida não vê o desenho`);
    if (c.razao > 0.5) falhas.push(`${nome}: Live com leve custa ${l.desenho} núcleo além do parado, ${c.razao} do sem leve (${c.vivo.desenho}; rodadas ${l.rodadas.join(", ")} e ${c.vivo.rodadas.join(", ")}); meta: metade`);
  }
  linhas.push(
    `${nome.padEnd(24)} andar ${String(c.andar.chamadas).padStart(3)} chamadas ${String(c.andar.triangulos).padStart(6)} triângulos ${String(c.andar.quadroMs).padStart(6)} ms/quadro (${c.andar.buffer.join("×")} px)` +
      (c.campus ? ` · campus ${c.campus.chamadas} chamadas ${c.campus.triangulos} triângulos ${c.campus.quadroMs} ms` : "") +
      ` · Live ${c.vivo.vivo} núcleo (parado ${c.vivo.parado}; desenho ${c.vivo.desenho}) a ${c.vivo.quadrosPorSegundo} q/s` +
      (c.razao !== undefined ? `; com a chave do leve ${c.leveNaMesmaPagina.desenho} núcleo a ${c.leveNaMesmaPagina.quadrosPorSegundo} q/s: ${c.razao} do normal` : ""),
  );
}
mkdirSync(join(raiz, "provas/app/saidas"), { recursive: true });
writeFileSync(join(raiz, "provas/app/saidas/aparelhos.json"), JSON.stringify({ quando: new Date().toISOString(), emulacao: PERFIS, janelaS: JANELA_S, casos, falhas }, null, 2));
for (const l of linhas) console.log(l);
if (falhas.length) {
  for (const f of falhas) console.log(`REPROVADO: ${f}`);
  process.exit(1);
}
console.log("aparelhos: todas as metas passam (emulação no desktop, GL de software)");
