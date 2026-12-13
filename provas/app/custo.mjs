#!/usr/bin/env node
// Quanto processador a sala viva custa, em GL de software (sem janela, nunca a placa de vídeo), com o
// laço de verdade da página (requestAnimationFrame e temporizador, sem desenhar à força). Mede o tempo
// de processador de toda a árvore do Chromium (utime + stime de /proc), numa janela de 10 s por caso.
//   node provas/app/custo.mjs [forma] [salasTrabalhando] [largura] [altura]
// Padrão: forma real, 6 salas trabalhando, 1680×900. Meta do pedido: modo vivo ≤ 0,6 núcleo em média,
// medida no perfil que a página escolhe sozinha (GL de software: sem MSAA e 8 quadros/s).
// Outros casos: vivo com o sistema pedindo menos movimento (o pulso dos cabos não corre), vivo a 12, 8 e 4
// quadros/s (só retângulos sujos), vivo a 12 redesenhando o quadro inteiro (para comparar), eventos e parado
// (sem evento: nenhum quadro nem pulso), e a página parada de referência.
// Grava provas/app/saidas/custo-<forma>-<n>salas-<l>x<a>.json.

import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { abrirNavegador } from "./navegador.mjs";
import { lerOpcaoPacote } from "./pacote.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { pacote, resto, sufixo } = lerOpcaoPacote();
const [forma = "real", trabalhando = "6", largura = "1680", altura = "900"] = resto;
const N = Number(trabalhando);
const JANELA_S = 10;
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const tiques = Number(execSync("getconf CLK_TCK").toString());
const nucleos = Number(execSync("nproc").toString());

/** Os processos descendentes de `raizPid` (lendo o pai de cada um em /proc). */
function arvore(raizPid) {
  const pais = new Map();
  for (const nome of readdirSync("/proc")) {
    if (!/^\d+$/.test(nome)) continue;
    try {
      const campos = readFileSync(`/proc/${nome}/stat`, "utf8").split(") ")[1].split(" ");
      pais.set(Number(nome), Number(campos[1]));
    } catch {
      /* processo que acabou no meio da leitura */
    }
  }
  const da = new Set([raizPid]);
  for (let mudou = true; mudou; ) {
    mudou = false;
    for (const [pid, pai] of pais) if (da.has(pai) && !da.has(pid)) (da.add(pid), (mudou = true));
  }
  return [...da];
}
/** Segundos de processador gastos até agora pela árvore, no total e por tipo de processo do Chromium. */
function processador(raizPid) {
  let soma = 0;
  const porTipo = {};
  for (const pid of arvore(raizPid)) {
    try {
      const campos = readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1].split(" ");
      const s = (Number(campos[11]) + Number(campos[12])) / tiques;
      const tipo = readFileSync(`/proc/${pid}/cmdline`, "utf8").match(/--type=([a-z-]+)/)?.[1] ?? "navegador";
      soma += s;
      porTipo[tipo] = (porTipo[tipo] ?? 0) + s;
    } catch {
      /* acabou */
    }
  }
  return { soma, porTipo };
}

// Sem janela, o Chromium estrangula o requestAnimationFrame e os temporizadores de página "de fundo":
// estas bandeiras o tratam como a aba à frente, que é o caso que se quer medir.
const BANDEIRAS = ["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"];
const nav = await abrirNavegador({ forma, pacote, caminho: `/?movimento=parado${process.env.CAMINHO_EXTRA ?? ""}`, largura: Number(largura), altura: Number(altura), bandeiras: BANDEIRAS });
const saida = { quando: new Date().toISOString(), forma, salasTrabalhando: N, largura: Number(largura), altura: Number(altura), nucleos, casos: [] };
try {
  await nav.esperarPor("window.campus?.cena?.medidas().salas > 0 && window.campus.estado.mundo");
  // Ociosa por uns 10 s, a página sem janela passa a receber quadro do navegador 1 vez por segundo (numa
  // janela de verdade, à frente, isso não acontece). Um screencast minúsculo do protocolo de depuração
  // mantém o compositor ativo, como numa janela visível; o custo dele entra no caso "parado (referência)".
  await nav.enviar("Page.startScreencast", { format: "jpeg", quality: 1, maxWidth: 16, maxHeight: 16, everyNthFrame: 600 });
  await espera(1500);
  // N salas do andar mostrado passam a trabalhar (as primeiras pela vaga), com o mundo entregue à página.
  saida.salas = await nav.avaliar(`(() => {
    const { estado, receber } = window.campus;
    const doAndar = estado.mundo.salas.filter((s) => s.projeto === estado.andar).slice(0, ${N}).map((s) => s.id);
    // Marco 3: quem trabalha usa uma ferramenta (bancadas acesas) e o andar tem PRs e tarefas agendadas, duas
    // rodando: no Live a engrenagem delas gira (é o movimento contínuo do sensor). SENSOR=0 tira tudo isso.
    const TIPOS = ["terminal", "edicao", "leitura", "busca", "navegador", "pr"];
    const comSensor = ${process.env.SENSOR !== "0"};
    const projetos = estado.mundo.projetos.map((p) => (!comSensor || p.id !== estado.andar ? p : { ...p, prs: Array.from({ length: 6 }, (_, i) => ({ id: "pr-" + i, sala: null, numero: 10 + i, titulo: "Change " + i, estado: ["aberto", "rascunho", "fechado"][i % 3], vigia: i % 2 === 0, checks: null })), agenda: Array.from({ length: 6 }, (_, i) => ({ id: "t-" + i, titulo: "Task " + i, ligada: true, proxima: null, ultimo: i < 2 ? "rodando" : "ok", sala: null })) }));
    const mundo = { ...estado.mundo, projetos, fila: estado.mundo.fila.filter((f) => !doAndar.includes(f.sala)), salas: estado.mundo.salas.map((s, i) => (doAndar.includes(s.id) ? { ...s, estado: "trabalhando", pedido: null, ...(comSensor ? { ferramenta: { tipo: TIPOS[i % TIPOS.length], rotulo: null } } : {}) } : s)) };
    receber({ mundo, mudancas: [{ tipo: "tudo" }] });
    return { trabalhando: doAndar.length, doAndar: estado.mundo.salas.filter((s) => s.projeto === estado.andar).length };
  })()`);
  await espera(1500);
  saida.perfil = JSON.parse(await nav.avaliar("JSON.stringify(window.campus.cena.medidas().perfil)"));
  saida.pacote = JSON.parse(await nav.avaliar("JSON.stringify(window.campus.cena.pacote())"));
  const casos = [
    { nome: "parado (referência)", modo: "parado", ritmo: 12, recorte: true },
    { nome: "vivo, perfil padrão", modo: "vivo", ritmo: saida.perfil.ritmo, recorte: true },
    // O sistema pede menos movimento: a gente continua, o pulso dos cabos não corre.
    { nome: "vivo, menos movimento", modo: "vivo", ritmo: saida.perfil.ritmo, recorte: true, menosMovimento: true },
    { nome: "vivo 12 q/s", modo: "vivo", ritmo: 12, recorte: true },
    { nome: "vivo 8 q/s", modo: "vivo", ritmo: 8, recorte: true },
    { nome: "vivo 4 q/s", modo: "vivo", ritmo: 4, recorte: true },
    { nome: "vivo 12 q/s, quadro inteiro", modo: "vivo", ritmo: 12, recorte: false },
    { nome: "eventos (sem evento)", modo: "eventos", ritmo: 12, recorte: true },
  ];
  for (const caso of casos) {
    await nav.enviar("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: caso.menosMovimento ? "reduce" : "no-preference" }] });
    await nav.avaliar(`(() => { const c = window.campus.cena; c.definirRitmo(${caso.ritmo}); c.definirRecorte(${caso.recorte}); c.definirMovimento("${caso.modo}"); return true; })()`);
    await espera(1500);
    const m0 = JSON.parse(await nav.avaliar("JSON.stringify(window.campus.cena.medidas())"));
    const [q0, t0] = [processador(nav.pid), performance.now()];
    await espera(JANELA_S * 1000);
    const [q1, t1] = [processador(nav.pid), performance.now()];
    const [p0, p1] = [q0.soma, q1.soma];
    const m1 = JSON.parse(await nav.avaliar("JSON.stringify(window.campus.cena.medidas())"));
    const s = (t1 - t0) / 1000;
    const quadros = m1.quadros - m0.quadros;
    saida.casos.push({
      ...caso,
      nucleosOcupados: +((p1 - p0) / s).toFixed(3),
      porCentoDaMaquina: +(((p1 - p0) / s / nucleos) * 100).toFixed(1),
      quadrosPorSegundo: +(quadros / s).toFixed(2),
      recortesPorSegundo: +((m1.recortados - m0.recortados) / s).toFixed(2),
      areaPorRecorte: quadros ? +((m1.areaRecortada - m0.areaRecortada) / Math.max(1, m1.recortados - m0.recortados) / (saida.largura * saida.altura)).toFixed(3) : 0,
      chamadasPorRecorte: quadros ? +((m1.chamadasRecortadas - m0.chamadasRecortadas) / Math.max(1, m1.recortados - m0.recortados)).toFixed(1) : 0,
      passadasPorQuadro: quadros ? +((m1.passadas - m0.passadas) / Math.max(1, m1.recortados - m0.recortados)).toFixed(2) : 0,
      inteirosPorSegundo: +((m1.inteiros - m0.inteiros) / s).toFixed(2),
      // O pulso dos cabos: redesenhos do topo dos pedaços por segundo, e quantos pedaços por redesenho.
      pulsosPorSegundo: +((m1.pulsos - m0.pulsos) / s).toFixed(2),
      pedacosPorPulso: m1.pulsos > m0.pulsos ? +((m1.pecasDoPulso - m0.pecasDoPulso) / (m1.pulsos - m0.pulsos)).toFixed(1) : 0,
      cabos: m1.cabos,
      porProcesso: Object.fromEntries(Object.keys(q1.porTipo).map((k) => [k, +((q1.porTipo[k] - (q0.porTipo[k] ?? 0)) / ((t1 - t0) / 1000)).toFixed(3)])),
      gente: m1.gente,
      gl: m1.gl,
    });
  }
} finally {
  await nav.fechar();
}
mkdirSync(join(raiz, "provas/app/saidas"), { recursive: true });
writeFileSync(join(raiz, `provas/app/saidas/custo-${forma}-${N}salas-${largura}x${altura}${sufixo}.json`), JSON.stringify(saida, null, 2));
console.log(`${forma}, ${saida.salas.trabalhando} de ${saida.salas.doAndar} salas trabalhando, ${largura}×${altura}, ${nucleos} núcleos, janela de ${JANELA_S} s`);
for (const c of saida.casos) console.log(`  ${c.nome.padEnd(28)} ${String(c.nucleosOcupados).padStart(6)} núcleo  ${String(c.quadrosPorSegundo).padStart(5)} q/s  (${c.recortesPorSegundo} recortes/s, ${c.passadasPorQuadro} passadas e ${c.chamadasPorRecorte} chamadas por recorte, área ${c.areaPorRecorte}, ${c.inteirosPorSegundo} inteiros/s, ${c.pulsosPorSegundo} pulsos/s de ${c.pedacosPorPulso} pedaços)  ${Object.entries(c.porProcesso).map(([k, v]) => `${k} ${v}`).join(", ")}`);
const vivo = saida.casos.find((c) => c.nome === "vivo, perfil padrão");
const base = saida.casos[0];
const p = saida.perfil;
console.log(`perfil padrão da página: ${p.software ? "GL de software" : "placa de vídeo"}, ${p.antialias ? "com" : "sem"} MSAA, ${p.ritmo} quadros/s`);
let falhou = false;
if (!/swiftshader|llvmpipe/i.test(vivo.gl)) (console.log(`REPROVADO: a medição não usou GL de software: ${vivo.gl}`), (falhou = true));
else if (p.antialias || p.ritmo !== 8) (console.log("REPROVADO: em GL de software a página devia escolher sem MSAA e 8 quadros/s"), (falhou = true));
console.log(`modo vivo no perfil padrão: ${vivo.nucleosOcupados} núcleo (${(vivo.nucleosOcupados - base.nucleosOcupados).toFixed(3)} acima da página parada), ${vivo.quadrosPorSegundo} q/s; meta 0,6: ${vivo.nucleosOcupados <= 0.6 ? "dentro" : "acima"}`);
if (vivo.nucleosOcupados > 0.6) falhou = true;
// O pulso dos cabos só corre no modo vivo e sem pedido de menos movimento; parado e eventos sem evento não desenham.
const menos = saida.casos.find((c) => c.menosMovimento);
const temCabos = saida.pacote?.grupos?.cabos ?? true;
if (temCabos && !(vivo.pulsosPorSegundo > 0)) (console.log("REPROVADO: no modo vivo, com salas trabalhando, o pulso dos cabos não correu"), (falhou = true));
if (menos.pulsosPorSegundo > 0 || menos.cabos?.pulso) (console.log(`REPROVADO: com menos movimento pedido o pulso correu (${menos.pulsosPorSegundo} pulsos/s)`), (falhou = true));
for (const c of saida.casos.filter((x) => x.modo !== "vivo")) if (c.quadrosPorSegundo > 0 || c.pulsosPorSegundo > 0) (console.log(`REPROVADO: ${c.nome} desenhou ${c.quadrosPorSegundo} quadros/s e ${c.pulsosPorSegundo} pulsos/s`), (falhou = true));
process.exit(falhou ? 1 : 0);
