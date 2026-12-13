// O filme e as fotos da sala viva, sem janela (GL de software), para o usuário ver.
//
//   node provas/app/filmar.mjs            filme e fotos
//   node provas/app/filmar.mjs filme      só o filme   → provas/app/saidas/sala-viva.mp4
//   node provas/app/filmar.mjs fotos      só as fotos  → provas/app/saidas/sala-viva/*.png
//   node provas/app/filmar.mjs m2         o filme do marco 2 (cabos e cota) → provas/app/saidas/m2.mp4
//   node provas/app/filmar.mjs obra       o filme das rotas dos cabos e da sala que cresce → provas/app/saidas/obra.mp4
//   node provas/app/filmar.mjs m3         o filme do marco 3 (cenas 2, 3, 4 e 6 do sensor) → provas/app/saidas/m3.mp4
//                                          e as fotos de cada distrito e de cada cena → provas/app/saidas/m3/*.png
//   node provas/app/filmar.mjs m3 --estragos   cada vigia do filme do marco 3 reprovando: a prévia (um quadro a
//                                          cada 6) roda em cópias estragadas da árvore (tmpdir(), apagadas
//                                          no fim; cada cópia pega a trava do navegador); ESTRAGO=<parte> roda só uma
//   node provas/app/filmar.mjs m4         o filme do marco 4 (campus, cenas 1 e 5, alarme, fora de alcance, porão,
//                                          o voo campus → prédio → sala → campus) → saidas/m4.mp4 e saidas/m4/*.png
//   node provas/app/filmar.mjs m4 --estragos   o mesmo dos estragos do m3, com os do marco 4 (tmpdir())
//   CAMPUS_DEPURAR=1 ...                    imprime o que cada conferência da obra viu, quadro a quadro
//   CAMPUS_PREVIA=12 node provas/app/filmar.mjs m2    só um quadro a cada 12, deixados em tmpdir() para olhar
//
// O filme é desenhado em instantes fixos: a página abre com `?relogio=manual`, e este script diz a hora
// da cena a cada quadro (24 por segundo de filme), entrega os mundos da demonstração com o tempo no
// instante certo e fotografa. O laço de trabalho continua a 12/s (as poses mudam a cada 1/12 s); o
// filme a 24 só repete cada pose em dois quadros. Os quadros vão para tmpdir() e saem no fim; o
// ffmpeg junta em H.264 no processador, um processo só, com nice.

import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { ler, partida } from "../../adaptadores/contrato.js";
import { adaptadoresDemo, gerar } from "../../adaptadores/demo/gerador.js";
import { compor, diferenca } from "../../nucleo/mundo.js";
import { criarLivro } from "../../nucleo/registro.js";
import { abrirNavegador } from "./navegador.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const SAIDAS = join(AQUI, "saidas");
const AGORA = Date.UTC(2026, 0, 15, 15);
const PASTA_DOS_QUADROS = process.env.CAMPUS_QUADROS || tmpdir();
// Prévia: só um quadro a cada N é desenhado e guardado (o mundo, o roteiro e as conferências seguem o
// mesmo relógio), e os quadros ficam na pasta para olhar; não sai filme.
const PREVIA = Number(process.env.CAMPUS_PREVIA) || 0;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const BANDEIRAS = ["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"];
const pedido = process.argv[2] ?? "tudo";

// --- O filme ------------------------------------------------------------------------------------

const POR_S = 24;
// Cada filme tem a duração e a aceleração dele (`FILMES`): por padrão 40 s, e a volta da demonstração
// (120 s) cabe no filme a 3× a velocidade.
// O que a câmera faz, em segundos de filme. Salas pela ordem da demonstração `real`: chat-002 recebe os
// subagentes; chat-005 conclui e depois pede você.
const ROTEIRO_DA_SALA_VIVA = [
  { s: 2.5, fazer: "focar", sala: "chat-002" },
  { s: 12.5, fazer: "focar", sala: "chat-005" },
  { s: 20.5, fazer: "focar", sala: "chat-002" },
  { s: 27.5, fazer: "verTudo" },
  { s: 33, fazer: "focar", sala: "chat-002" },
  { s: 34.5, fazer: "clicarMonitor", sala: "chat-002" },
  { s: 35.4, fazer: "conferirPainel", sala: "chat-002" },
];

// O filme do marco 2, na mesma demonstração: os cabos pulsam das salas que trabalham até o rack do
// modelo; chat-005 conclui (o pulso dela para) e volta ao trabalho (o pulso volta); a sessão do Claude
// gasta, acaba (a bateria apaga e diz em quanto tempo volta) e reinicia (a bateria acende de novo).
// Em segundos da demonstração: 45 conclui, 60 a sessão chega a 92%, 75 volta ao trabalho, 80 acaba, 95 reinicia.
const ROTEIRO_DO_MARCO_2 = [
  { s: 6, fazer: "focar", sala: "chat-002" },
  { s: 13, fazer: "verTudo" },
  { s: 16.5, fazer: "conferirPulso", sala: "chat-005", pulsa: false },
  // As irmãs do marco 3 saem aos 55 s da demonstração (18,3 s do filme) e o andar muda. Indo à sala dos
  // servidores antes disso (17,5 s), aos 22 s nenhuma sonda dela estava no quadro.
  { s: 19, fazer: "verServidores", zoom: 6 },
  { s: 22, fazer: "conferirCota", provedor: "claude", rotulo: "^Claude · 8% usage left \\(Session\\)", acabou: false, gomos: 1 },
  { s: 23.6, fazer: "focar", sala: "chat-005" },
  { s: 25.8, fazer: "conferirPulso", sala: "chat-005", pulsa: true },
  { s: 26.6, fazer: "verServidores", zoom: 6 },
  { s: 28.5, fazer: "conferirCota", provedor: "claude", rotulo: "out of usage \\(Session\\) · resets in \\d+ min", acabou: true, gomos: 0 },
  { s: 33.5, fazer: "conferirCota", provedor: "claude", rotulo: "^Claude · 26% usage left \\(Weekly\\)", acabou: false, gomos: 2 },
  { s: 35, fazer: "verTudo" },
];

// O filme da sala que cresce e das rotas dos cabos, na mesma demonstração. Em segundos de filme (a volta
// passa a 3×): os subagentes de chat-002 começam aos 3,3, 10 e 16,7 s e terminam aos 23,3, 30 e 36,7 s. A
// sala já tem dois, nas baias 0 e 1: o primeiro que chega faz subir a baia 2 e o segundo a baia 3 (1,4 s
// cada); o terceiro fica sem baia (a placa diz "+1") até o primeiro sair, e herda a baia dele sem obra. Os
// dois últimos que saem têm a baia desmontada (1 s, depois de levantarem). De perto e do andar inteiro; no
// meio, a sala dos servidores, onde cada provedor entra pelo seu caminho.
const ROTEIRO_DA_OBRA = [
  { s: 1.6, fazer: "focar", sala: "chat-002" },
  { s: 3.3, fazer: "conferirObra", sala: "chat-002", sentido: "sobe" },
  { s: 7.6, fazer: "verTudo" },
  { s: 9.9, fazer: "conferirObra", sala: "chat-002", sentido: "sobe" },
  { s: 12.5, fazer: "verServidores", zoom: 5 },
  { s: 17.5, fazer: "verTudo" },
  { s: 21.5, fazer: "focar", sala: "chat-002" },
  { s: 29.9, fazer: "conferirObra", sala: "chat-002", sentido: "desce" },
  { s: 33.4, fazer: "verTudo" },
  { s: 36.6, fazer: "conferirObra", sala: "chat-002", sentido: "desce", ate: 39.8 },
];

// O filme do marco 3, na demonstração (volta de 120 s a 2×, 60 s de filme): o roteiro do sensor dos dados
// (`CENAS_DO_SENSOR` em adaptadores/demo/gerador.js). Em segundos da demonstração: irmãs nascem aos 5 (cada
// uma num modelo), concluem aos 40 e saem aos 55 (cena 2); o check do PR vigiado roda de 0 a 15, falha de 15
// a 30, a sala dele acorda aos 25, roda de novo de 30 a 45, passa aos 45 e o PR mescla aos 60 (cena 4); o
// visitante chega aos 60 e sai aos 105 (cena 6); a sessão do Claude acaba aos 80 e volta aos 95 (cena 3); a
// primeira tarefa agendada roda de 20 a 35. A mescla e a chegada do visitante caem no mesmo mundo, em pontas
// opostas do andar: o andar inteiro mostra as duas, depois a câmera vai à doca (o caminhão ainda anda) e à
// praça. Cada vigia confere no quadro, não só nos dados, que a cena aconteceu à vista.
const PR_VIGIADO = "demo-pr-101";
const SALA_DO_PR = "chat-004";
const ROTEIRO_DO_MARCO_3 = [
  { s: 0, fazer: "verDistritos", qual: "doca" },
  { s: 0.7, fazer: "referenciaDoCheck", pr: PR_VIGIADO },
  { s: 0.9, fazer: "foto", nome: "distrito-doca" },
  { s: 1.4, fazer: "verTudo" },
  { s: 2.2, fazer: "foto", nome: "andar-inteiro" },
  // Cena 2: as irmãs nascem aos 2,5 s de filme; cada cabo vai a um rack diferente e pulsa.
  { s: 3.4, fazer: "conferirIrmas", ate: 6 },
  { s: 4.5, fazer: "foto", nome: "cena2-irmas" },
  { s: 6.1, fazer: "verServidores", zoom: 5 },
  { s: 6.9, fazer: "conferirRacksDasIrmas", ate: 7.8 },
  { s: 7.2, fazer: "foto", nome: "cena2-racks" },
  // Cena 4: o check falha aos 7,5 s (luz vermelha no semáforo), a sala acorda aos 12,5.
  { s: 7.9, fazer: "verDistritos", qual: "doca" },
  { s: 8.4, fazer: "conferirCheck", pr: PR_VIGIADO, cor: "erro", ate: 11.4 },
  { s: 9.5, fazer: "foto", nome: "cena4-check-falhou" },
  { s: 11.8, fazer: "focar", sala: SALA_DO_PR },
  { s: 13, fazer: "conferirAcordada", sala: SALA_DO_PR, ate: 14.6 },
  { s: 13.8, fazer: "foto", nome: "cena4-sala-acorda" },
  // A sala de máquinas com a tarefa rodando (a engrenagem gira) e o laboratório com as bancadas acesas.
  { s: 14.8, fazer: "verDistritos", qual: "maquinas" },
  { s: 15.3, fazer: "conferirEngrenagem", ate: 17.2 },
  { s: 16, fazer: "foto", nome: "distrito-maquinas" },
  { s: 17.4, fazer: "verDistritos", qual: "laboratorio" },
  { s: 18, fazer: "conferirBancadas" },
  { s: 18.4, fazer: "foto", nome: "distrito-laboratorio" },
  { s: 19, fazer: "verTudo" },
  // O check passa aos 22,5 s (luz verde).
  { s: 21.6, fazer: "verDistritos", qual: "doca" },
  { s: 23, fazer: "conferirCheck", pr: PR_VIGIADO, cor: "concluido", ate: 26 },
  { s: 24, fazer: "foto", nome: "cena4-check-passou" },
  { s: 26.4, fazer: "verTudo" },
  // Aos 30 s o PR mescla (o contêiner sai no caminhão) e o visitante chega (cena 6).
  { s: 29.9, fazer: "conferirCaminhao", pr: PR_VIGIADO, ate: 33.4 },
  { s: 29.9, fazer: "conferirVisitante", sentido: "chega", ate: 31 },
  { s: 30.6, fazer: "foto", nome: "cena4-6-mescla-e-visitante" },
  { s: 31, fazer: "verDistritos", qual: "doca" },
  { s: 31.8, fazer: "foto", nome: "cena4-caminhao" },
  { s: 33.5, fazer: "verPraca" },
  { s: 34, fazer: "conferirVisitante", sentido: "esta", ate: 37 },
  { s: 35, fazer: "foto", nome: "cena6-visitante" },
  // Cena 3: a sessão do Claude acaba aos 40 s (a bateria zera, o vão escurece) e volta aos 47,5.
  { s: 37.5, fazer: "verServidores", zoom: 6 },
  { s: 38.4, fazer: "conferirCota", provedor: "claude", rotulo: "^Claude · 8% usage left \\(Session\\)", acabou: false, gomos: 1, ligado: true },
  { s: 41, fazer: "conferirCota", provedor: "claude", rotulo: "out of usage \\(Session\\) · resets in \\d+ min", acabou: true, gomos: 0, ligado: false },
  { s: 41.4, fazer: "foto", nome: "cena3-sem-uso" },
  { s: 42, fazer: "focarPausada", provedor: "claude" },
  { s: 43, fazer: "conferirPausa", provedor: "claude" },
  { s: 43.6, fazer: "foto", nome: "cena3-placa-da-sala" },
  { s: 46.3, fazer: "verServidores", zoom: 6 },
  { s: 48.5, fazer: "conferirCota", provedor: "claude", rotulo: "^Claude · 26% usage left \\(Weekly\\)", acabou: false, gomos: 2, ligado: true },
  { s: 48.6, fazer: "conferirVolta", provedor: "claude" },
  { s: 48.8, fazer: "foto", nome: "cena3-volta" },
  // O visitante vai embora aos 52,5 s.
  { s: 50, fazer: "verPraca" },
  { s: 52.6, fazer: "conferirVisitante", sentido: "sai", ate: 55 },
  { s: 53.4, fazer: "foto", nome: "cena6-sai" },
  { s: 55.6, fazer: "verTudo" },
  { s: 57, fazer: "foto", nome: "andar-fim" },
];

// O filme do marco 4, na demonstração com as cenas do campus (`CENAS_DO_CAMPUS`: a travessia de amb-002 para
// amb-001 de 10 a 22 s, a atualização de amb-002 de 30 a 50 s, a volta de 70 a 82 s), a 2× (45 s de filme = 90 s
// dela). A câmera: campus (cena 1 na ponte), cena 5 (andaimes e contagem), o prédio com alarme, o fora de alcance,
// o prédio local (o andar com o porão), a sala que veio pela ponte, e de volta ao campus para a volta dela.
// Cada vigia confere no quadro (a figura na ponte, os andaimes, a placa) e não só nos dados.
const VIAJANTE = "chat-002-003";
const ROTEIRO_DO_MARCO_4 = [
  { s: 0, fazer: "irPara", nivel: "campus" },
  { s: 0.9, fazer: "foto", nome: "campus" },
  { s: 1.5, fazer: "conferirTrabalho", predio: "amb-002", trabalhando: true },
  { s: 5.2, fazer: "conferirTravessia", sala: VIAJANTE, ate: 10.8 },
  { s: 8, fazer: "foto", nome: "ponte" },
  { s: 13, fazer: "conferirChegada", sala: VIAJANTE },
  { s: 15.2, fazer: "conferirAndaimes", predio: "amb-002", ate: 24.8 },
  { s: 18, fazer: "foto", nome: "atualizacao" },
  { s: 25, fazer: "irPara", nivel: "predio", id: "amb-002", fachada: true },
  { s: 26, fazer: "conferirPlaca", predio: "amb-002", texto: "Alarm: Memory pressure" },
  { s: 26.1, fazer: "foto", nome: "alarme" },
  { s: 26.8, fazer: "irPara", nivel: "predio", id: "amb-003", fachada: true },
  { s: 27.8, fazer: "conferirPlaca", predio: "amb-003", texto: "Unreachable: " },
  { s: 27.9, fazer: "foto", nome: "fora-de-alcance" },
  { s: 28.6, fazer: "irPara", nivel: "predio", id: "amb-001" },
  { s: 30, fazer: "verTudo" },
  { s: 30.6, fazer: "conferirArquivo" },
  { s: 30.7, fazer: "foto", nome: "arquivo" },
  { s: 31.2, fazer: "focar", sala: VIAJANTE },
  { s: 32.4, fazer: "foto", nome: "sala-que-veio-pela-ponte" },
  { s: 33.2, fazer: "irPara", nivel: "campus" },
  // O mundo sem a atualização chega aos 27,5 s do filme (o mundo anda de 2,5 em 2,5 s); o andaime desce em 1,4 s.
  { s: 34.4, fazer: "conferirSemAndaimes", predio: "amb-002" },
  { s: 35.6, fazer: "conferirTravessia", sala: VIAJANTE, ate: 40.6 },
  { s: 38, fazer: "foto", nome: "ponte-volta" },
  { s: 43, fazer: "foto", nome: "campus-fim" },
];

const FILMES = {
  filme: { nome: "sala-viva", roteiro: ROTEIRO_DA_SALA_VIVA },
  m2: { nome: "m2", roteiro: ROTEIRO_DO_MARCO_2 },
  obra: { nome: "obra", roteiro: ROTEIRO_DA_OBRA },
  m3: { nome: "m3", roteiro: ROTEIRO_DO_MARCO_3, segundos: 60, acelera: 2, fotos: "m3" },
  m4: { nome: "m4", roteiro: ROTEIRO_DO_MARCO_4, segundos: 45, acelera: 2, fotos: "m4", cenasDoCampus: true },
};
/** O campus como a cena o vê agora (`cena.campus()`), com a hora do quadro. */
const DO_CAMPUS = (escolher) => `(() => { const c = window.campus.cena.campus(); const t = document.getElementById("tela"); return JSON.stringify({ ...(${escolher})(c), quadro: [t.clientWidth, t.clientHeight] }); })()`;
/** O retângulo [x0, y0, x1, y1] cabe inteiro no quadro [l, a]? */
const noQuadro = (r, [l, a]) => Boolean(r) && r[0] >= 0 && r[1] >= 0 && r[2] <= l && r[3] <= a;

/** Lê do quadro, na página, o que o sensor mostra (`sensorNaTela`) e devolve só o pedido por `escolher` (código de função). */
const doSensor = (escolher) => `(() => { const c = window.campus; const l = c.cena.sensorNaTela(); return JSON.stringify(l ? (${escolher})(l, c) : null); })()`;
/** O contêiner de um PR no que o sensor lê. */
const conteinerDo = (pr) => `(l) => l.itens.find((i) => /^doca:\\d+$/.test(i.chave) && i.assinatura.includes(${JSON.stringify(JSON.stringify(pr))})) ?? null`;
/** Os dados do andar como a página os entrega à cena (a mesma função). */
const DADOS_DO_ANDAR = `const { dadosDoAndar } = await import(new URL("./mundo-para-cena.js", document.querySelector("script[type=module]").src).href); const c = window.campus; const d = dadosDoAndar(c.estado.mundo, c.estado.andar);`;

async function filmar({ nome, roteiro: ROTEIRO, segundos: FILME_S = 40, acelera: ACELERA = 3, fotos: pastaDasFotos = null, cenasDoCampus = false }) {
  mkdirSync(PASTA_DOS_QUADROS, { recursive: true });
  const QUADROS = mkdtempSync(join(PASTA_DOS_QUADROS, PREVIA ? `preview-${nome}-` : "campus-frames-"));
  const nav = await abrirNavegador({ forma: "real", agora: AGORA, caminho: "/?movimento=vivo&relogio=manual", largura: 1280, altura: 720, bandeiras: BANDEIRAS });
  const log = [];
  try {
    // A janela sem tela tem a área da página menor que o tamanho pedido: o quadro vem da emulação.
    await nav.enviar("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await nav.esperarPor("window.campus?.cena && window.campus.estado.mundo && window.campus.cena.medidas().salas > 0", 60000);
    // Ociosa por uns segundos, a página sem janela deixa de compor quadros e a foto espera para sempre
    // (travou no quadro 57). Um screencast minúsculo mantém o compositor andando, como em custo.mjs.
    await nav.enviar("Page.startScreencast", { format: "jpeg", quality: 1, maxWidth: 16, maxHeight: 16, everyNthFrame: 600 });
    const { fonte, adaptadores } = adaptadoresComTempo({ cenasDoCampus });
    // A travessia e a contagem andam no relógio do mundo: no filme ele corre ACELERA vezes o da página.
    if (cenasDoCampus) await nav.avaliar(`window.campus.cena.definirAceleracao(${ACELERA}); true`);
    const fontes = await partida(adaptadores, fonte);
    const livro = criarLivro();
    const mundoEm = async (demoS) => ({ ...compor((await ler(adaptadores, fonte, fontes, { agora: AGORA + demoS * 1000 })).pedacos, { livro, agora: AGORA }), modo: "demo" });
    let mundo = await mundoEm(0);
    let passo = 0;
    const T0 = 1_000_000;
    await nav.avaliar(`window.campus.estado.agoraManual = ${T0}; window.campus.cena.desenharJa(${T0}, { inteiro: true }); true`);
    const feitos = new Set();
    const vigias = [];
    // Marco 3: as fotos pedidas para o próximo quadro guardado, as irmãs, a referência das cores do contêiner e a sala parada pela cota.
    const fotosPedidas = [];
    let irmas = [];
    let referencia = null;
    let pausada = null;
    // Na prévia, do clique no monitor até a conferência do painel todo quadro é desenhado (sem ser guardado):
    // a câmera só chega à mesa, e o painel só abre, com os quadros do meio.
    let semPular = false;
    const total = FILME_S * POR_S;
    for (let q = 0; q < total; q++) {
      const s = q / POR_S;
      const t = T0 + s * 1000;
      // O mundo da demonstração muda de 5 em 5 s dela (a cada 5/3 s de filme), como leituras do servidor.
      const p = Math.floor((s * ACELERA) / 5);
      if (p !== passo) {
        passo = p;
        const novo = await mundoEm(p * 5);
        const mudancas = diferenca(mundo, novo);
        if (mudancas.length) {
          await nav.avaliar(`(() => { const c = window.campus; c.estado.agoraManual = ${t}; c.receber(${JSON.stringify({ mundo: novo, mudancas })}); return true; })()`);
          log.push(`${s.toFixed(2)} s: mundo novo (${mudancas.map((m) => m.tipo).join(", ")})`);
        }
        mundo = novo;
      }
      for (const [i, r] of ROTEIRO.entries()) {
        if (feitos.has(i) || s < r.s) continue;
        feitos.add(i);
        if (r.fazer === "focar") await nav.avaliar(`window.campus.focar(${JSON.stringify(r.sala)}); true`);
        else if (r.fazer === "irPara") {
          const ok = await nav.avaliar(`window.campus.cena.irPara(${JSON.stringify({ nivel: r.nivel, id: r.id ?? null, fachada: Boolean(r.fachada) })})`);
          if (!ok) throw new Error(`aos ${s.toFixed(2)} s a câmera não foi a ${r.nivel} ${r.id ?? ""}`);
        } else if (r.fazer === "conferirTrabalho") {
          const { p: x } = JSON.parse(await nav.avaliar(DO_CAMPUS(`(c) => ({ p: c.predios.find((q) => q.id === ${JSON.stringify(r.predio)}) ?? null })`)));
          log.push(`${s.toFixed(2)} s: trabalho em ${r.predio} = ${x?.trabalhando}`);
          if (!x || (r.trabalhando ? !(x.trabalhando > 0) : x.trabalhando !== 0)) throw new Error(`aos ${s.toFixed(2)} s ${r.predio} devia ter pessoas ${r.trabalhando ? "trabalhando" : "paradas"} (trabalhando=${x?.trabalhando})`);
        } else if (r.fazer === "conferirTravessia") {
          // Cena 1: a figura com a caixa aparece no quadro, sem nenhuma placa cobrindo, visível no raycast e anda até chegar.
          vigias.push({ rotulo: `${r.sala} atravessando a ponte`, desde: s, ate: r.ate, minimo: PREVIA ? 1 : 40, visto: 0, lugares: new Set(), cobertos: 0, foraDoQuadro: 0,
            ler: DO_CAMPUS(`(c) => ({ nivel: window.campus.cena.nivel().nivel, via: c.viajantes.find((x) => x.sala === ${JSON.stringify(r.sala)}) ?? null })`),
            progresso: [],
            conta: (g, x) => {
              if (x.nivel !== "campus" || !x.via?.visivel || !x.via.tela) return false;
              if (!noQuadro(x.via.tela, x.quadro)) { g.foraDoQuadro += 1; return false; }
              if (x.via.cobertoPorPlaca) { g.cobertos += 1; return false; }
              if (!(x.via.aVista > 0)) return false;
              g.lugares.add(x.via.tela.map((n) => Math.round(n / 4)).join(","));
              g.progresso.push(x.via.progresso);
              return true;
            },
            fechar: (g) => {
              // Anda sempre para a frente (um mundo novo não a leva de volta), sem placa por cima, e chega perto da porta do outro prédio.
              if (g.foraDoQuadro) throw new Error(`${r.sala} saiu do quadro na ponte (${g.foraDoQuadro} quadros)`);
              if (g.cobertos > (PREVIA ? 0 : 4)) throw new Error(`${r.sala} ficou coberto por placa na ponte em ${g.cobertos} quadros`);
              const volta = g.progresso.findIndex((p, i) => i && p < g.progresso[i - 1] - 0.005);
              if (volta >= 0) throw new Error(`${r.sala} voltou na ponte: progresso ${g.progresso[volta - 1]} → ${g.progresso[volta]}`);
              if (!(Math.max(...g.progresso) >= (PREVIA ? 0.8 : 0.93))) throw new Error(`${r.sala} não chegou ao outro prédio no quadro (progresso máximo ${Math.max(...g.progresso)})`);
              if (g.lugares.size < (PREVIA ? 2 : 12)) throw new Error(`${r.sala} apareceu em ${g.lugares.size} lugares da tela na ponte (esperado pelo menos 12: ela anda)`);
              log.push(`${s.toFixed(2)} s: ${r.sala} na ponte em ${g.lugares.size} lugares (cobertos ${g.cobertos}), progresso ${g.progresso[0]} → ${g.progresso.at(-1)}`);
            } });
        } else if (r.fazer === "conferirChegada") {
          const x = JSON.parse(await nav.avaliar(DO_CAMPUS(`(c) => ({ via: c.viajantes.filter((y) => y.visivel), janela: c.predios.find((p) => p.id === "amb-001")?.janelas.some((j) => j.sala === ${JSON.stringify(r.sala)}) })`)));
          log.push(`${s.toFixed(2)} s: chegada ${JSON.stringify(x)}`);
          if (x.via.length || !x.janela) throw new Error(`aos ${s.toFixed(2)} s ${r.sala} devia ter chegado (ninguém na ponte, a janela dela acesa no prédio local): ${JSON.stringify(x)}`);
        } else if (r.fazer === "conferirAndaimes") {
          // Cena 5: os andaimes no quadro (visíveis no raycast), subindo e de pé, fachada sem placa por cima, contagem rodando e pessoas paradas.
          vigias.push({ rotulo: `andaimes e contagem em ${r.predio}`, desde: s, ate: r.ate, minimo: PREVIA ? 1 : 40, visto: 0, escalas: new Set(), contagens: new Set(), aVistaMax: 0, trabalhandoVisto: 0, fachadaCoberta: 0,
            ler: DO_CAMPUS(`(c) => ({ a: c.andaimes.find((x) => x.predio === ${JSON.stringify(r.predio)}) ?? null, p: c.predios.find((x) => x.id === ${JSON.stringify(r.predio)}) ?? null })`),
            conta: (g, x) => {
              if (!x.a?.tela || !x.p) return false;
              if (!noQuadro(x.a.tela, x.quadro) || !noQuadro(x.p.placaNaTela, x.quadro)) return false;
              if (x.p.placaLivre === false) return false;
              if (x.p.fachadaCobertaPorPlaca) g.fachadaCoberta += 1;
              if (x.p.trabalhando > 0) g.trabalhandoVisto += 1;
              g.aVistaMax = Math.max(g.aVistaMax, x.a.aVista ?? 0);
              g.escalas.add(x.a.escala);
              const m = /Updating · back in (\d+:\d+)/.exec(x.p.placa ?? "");
              if (m) g.contagens.add(m[1]);
              return Boolean(m) && (x.a.escala < 0.3 || (x.a.aVista ?? 0) > 0);
            },
            fechar: (g) => {
              const subiu = [...g.escalas].some((e) => e > 0.05 && e < 0.95) && g.escalas.has(1);
              // A prévia de um quadro em 6 (a dos estragos) ainda vê a subida de 1,4 s e a contagem a cada meio segundo.
              if (!subiu && (!PREVIA || PREVIA <= 6)) throw new Error(`os andaimes não subiram à vista (escalas ${JSON.stringify([...g.escalas])})`);
              if (!(g.aVistaMax > 0)) throw new Error(`os andaimes não apareceram no raycast (aVistaMax=${g.aVistaMax})`);
              if (g.fachadaCoberta > 0) throw new Error(`placa cobriu a fachada de ${r.predio} durante a atualização (${g.fachadaCoberta} quadros)`);
              if (g.trabalhandoVisto > 0) throw new Error(`as pessoas de ${r.predio} não pararam de trabalhar durante a atualização (${g.trabalhandoVisto} quadros trabalhando)`);
              if (g.contagens.size < (PREVIA > 6 ? 2 : 6)) throw new Error(`a contagem na placa mostrou ${g.contagens.size} valores (esperado pelo menos 6): ${JSON.stringify([...g.contagens])}`);
              log.push(`${s.toFixed(2)} s: andaimes ${JSON.stringify([...g.escalas].slice(0, 12))}, aVistaMax=${g.aVistaMax}, contagem ${JSON.stringify([...g.contagens])}`);
            } });
        } else if (r.fazer === "conferirSemAndaimes") {
          const x = JSON.parse(await nav.avaliar(DO_CAMPUS(`(c) => ({ andaimes: c.andaimes, p: c.predios.find((p) => p.id === ${JSON.stringify(r.predio)}) ?? null })`)));
          log.push(`${s.toFixed(2)} s: depois da atualização ${JSON.stringify({ andaimes: x.andaimes, placa: x.p?.placa, trabalhando: x.p?.trabalhando })}`);
          if (x.andaimes.length || /Updating/.test(x.p?.placa ?? "")) throw new Error(`aos ${s.toFixed(2)} s os andaimes deviam ter descido e a placa parado de contar: ${JSON.stringify(x)}`);
          if (!(x.p?.trabalhando > 0)) throw new Error(`aos ${s.toFixed(2)} s as pessoas de ${r.predio} deviam ter voltado ao trabalho depois da atualização (trabalhando=${x.p?.trabalhando})`);
        } else if (r.fazer === "conferirPlaca") {
          const { p: x, quadro } = JSON.parse(await nav.avaliar(DO_CAMPUS(`(c) => ({ p: c.predios.find((p) => p.id === ${JSON.stringify(r.predio)}) ?? null })`)));
          log.push(`${s.toFixed(2)} s: placa de ${r.predio} ${JSON.stringify(x && { placa: x.placa, tela: x.placaNaTela, alarme: x.alarme, fachadaCoberta: x.fachadaCobertaPorPlaca })}`);
          const t = x?.placaNaTela;
          const alturaPlaca = t ? Math.round(t[3] - t[1]) : null;
          if (!x || !x.placa.includes(r.texto) || !noQuadro(t, quadro)) throw new Error(`aos ${s.toFixed(2)} s a placa de ${r.predio} devia dizer "${r.texto}", inteira no quadro: ${JSON.stringify(x && { placa: x.placa, tela: t })}`);
          if (alturaPlaca > 140) throw new Error(`aos ${s.toFixed(2)} s a placa de ${r.predio} ficou gigante na fachada (${alturaPlaca} px)`);
          if (x.fachadaCobertaPorPlaca) throw new Error(`aos ${s.toFixed(2)} s a placa cobriu a fachada de ${r.predio}`);
        } else if (r.fazer === "conferirArquivo") {
          const { a: x, quadro } = JSON.parse(await nav.avaliar(DO_CAMPUS(`(c) => ({ a: c.arquivo })`)));
          log.push(`${s.toFixed(2)} s: arquivo ${JSON.stringify(x)}`);
          if (!x || !/Archive · \d+ settled/.test(x.rotulo) || !(x.ids > 0) || !noQuadro(x.placaNaTela, quadro)) throw new Error(`aos ${s.toFixed(2)} s o porão devia estar no quadro com a placa: ${JSON.stringify(x)}`);
        }
        else if (r.fazer === "verTudo") await nav.avaliar("window.campus.cena.verTudo(); true");
        else if (r.fazer === "verServidores") await nav.avaliar(`window.campus.cena.verServidores(${r.zoom ?? 4.2}); true`);
        else if (r.fazer === "conferirObra") {
          // Daqui até `ate` (3 s, se não disser) a baia tem de aparecer em obra no quadro: ver as vigias.
          vigias.push({ obra: r.sentido, sala: r.sala, ate: r.ate ?? s + 3, visto: 0, desde: s });
        }
        else if (r.fazer === "conferirPulso" || r.fazer === "conferirCota") {
          // O que a cena recebeu (os dados do andar, pela mesma função da página) e o que ela desenhou
          // (o rótulo da placa do provedor e o pulso dos cabos). Sem isso o filme sairia sem a cena prometida.
          const visto = JSON.parse(await nav.avaliar(`(async () => {
            const { dadosDoAndar } = await import(new URL("./mundo-para-cena.js", document.querySelector("script[type=module]").src).href);
            const c = window.campus;
            const dados = dadosDoAndar(c.estado.mundo, c.estado.andar);
            const m = c.cena.medidas();
            const sala = dados.salas.find((x) => x.id === ${JSON.stringify(r.sala ?? null)});
            const p = dados.provedores.find((x) => x.id === ${JSON.stringify(r.provedor ?? null)});
            return JSON.stringify({ estado: sala?.estado ?? null, cabo: sala?.cabo ?? null, naTela: sala ? c.cena.caboNaTela(sala.id) : null, pulso: m.cabos?.pulso ?? null, acesos: m.cabos?.acesos ?? null, cota: p?.cota ?? null, reset: p?.reset ?? null, rotulo: m.provedores.find((x) => x.id === ${JSON.stringify(r.provedor ?? null)})?.rotulo ?? null, placa: p ? c.cena.legibilidade().filter((l) => l.provedor === p.id).map((l) => ({ linha: l.linha, dentro: l.dentro })) : null, vao: p ? c.cena.vaoNaTela(p.id) : null });
          })()`));
          log.push(`${s.toFixed(2)} s: ${r.fazer} ${JSON.stringify(visto)}`);
          if (r.fazer === "conferirPulso") {
            if (!visto.cabo || visto.cabo.pulsa !== r.pulsa || (r.pulsa && !(visto.pulso && visto.acesos > 0))) throw new Error(`aos ${s.toFixed(2)} s o cabo de ${r.sala} devia ${r.pulsa ? "pulsar" : "estar parado"}: ${JSON.stringify(visto)}`);
            // O cabo da sala tem de aparecer no quadro (não basta os dados dizerem que pulsa): pedaços só dela à
            // vista (o tronco é de todas) e, quando pulsa, o pulso num deles em algum quadro da janela seguinte.
            if (!(visto.naTela?.soDela.aVista >= (r.aVista ?? 4))) throw new Error(`aos ${s.toFixed(2)} s o cabo de ${r.sala} não aparece no quadro: ${JSON.stringify(visto.naTela)}`);
            if (!r.pulsa && visto.naTela.soDela.acesos) throw new Error(`aos ${s.toFixed(2)} s o cabo de ${r.sala} devia estar parado e tem pulso: ${JSON.stringify(visto.naTela)}`);
            if (r.pulsa) vigias.push({ sala: r.sala, ate: s + (r.janela ?? 2), visto: 0, desde: s });
          } else {
            const acabou = visto.cota === 0 && Boolean(visto.reset);
            if (!new RegExp(r.rotulo).test(visto.rotulo ?? "") || acabou !== r.acabou || (!r.acabou && !(visto.cota > 0))) throw new Error(`aos ${s.toFixed(2)} s a placa de ${r.provedor} devia casar com /${r.rotulo}/ e ${r.acabou ? "estar sem cota" : "ter cota"}: ${JSON.stringify(visto)}`);
            // O que o filme mostra nesse instante: a placa do provedor inteira no quadro e a bateria dele à
            // vista, com os gomos acesos que a cota pede (a cor desenhada, não o dado). Com a sala dos
            // servidores fora do quadro, os dados estariam certos e a cena prometida não apareceria.
            if (!visto.placa?.length || visto.placa.some((l) => !l.dentro)) throw new Error(`aos ${s.toFixed(2)} s a placa de ${r.provedor} não está inteira no quadro: ${JSON.stringify(visto.placa)}`);
            const b = visto.vao?.bateria;
            if (!b || b.aVista < b.gomos - 1) throw new Error(`aos ${s.toFixed(2)} s a bateria de ${r.provedor} não aparece no quadro: ${JSON.stringify(b ?? null)}`);
            if (b.acesos !== r.gomos) throw new Error(`aos ${s.toFixed(2)} s a bateria de ${r.provedor} devia ter ${r.gomos} gomos acesos e tem ${b.acesos}: ${JSON.stringify(b)}`);
            // O vão do provedor sem uso escurece (o piso apagado), e acende de novo na volta.
            if (r.ligado !== undefined && visto.vao?.piso?.ligado !== r.ligado) throw new Error(`aos ${s.toFixed(2)} s o vão de ${r.provedor} devia estar ${r.ligado ? "aceso" : "escuro"}: ${JSON.stringify(visto.vao?.piso ?? null)}`);
          }
        }
        else if (r.fazer === "verDistritos") await nav.avaliar(`window.campus.cena.verDistritos(${JSON.stringify(r.qual ?? null)}, ${r.zoom ?? 4.2}); true`);
        else if (r.fazer === "verPraca") await nav.avaliar(`window.campus.cena.verPraca(${r.zoom ?? 4.2}); true`);
        else if (r.fazer === "foto") fotosPedidas.push(r.nome);
        else if (r.fazer === "conferirIrmas") {
          // Cena 2: três salas com o mesmo pedido (um grupo de irmãs), cada uma num modelo; o cabo de cada uma vai
          // a um rack diferente (o plugue encosta no rack do modelo dela) e pulsa. No quadro: o pulso só dela.
          const visto = JSON.parse(await nav.avaliar(`(async () => { ${DADOS_DO_ANDAR}
            const irmas = d.salas.filter((s) => s.irmas);
            const plugue = (s) => { if (!s.cabo) return false; const r = c.cena.vaoNaTela(s.cabo.provedor)?.racks.find((x) => x.modelo === s.cabo.modelo); return r?.plugues.find((q) => q.sala === s.id)?.encosta ?? false; };
            return JSON.stringify({ ids: irmas.map((s) => s.id), grupos: new Set(irmas.map((s) => s.irmas.grupo)).size, racks: irmas.map((s) => (s.cabo ? s.cabo.provedor + "/" + s.cabo.modelo : null)), pulsa: irmas.map((s) => Boolean(s.cabo?.pulsa)), plugues: irmas.map(plugue) });
          })()`));
          log.push(`${s.toFixed(2)} s: irmãs ${JSON.stringify(visto)}`);
          if (visto.ids.length !== 3 || visto.grupos !== 1 || new Set(visto.racks.filter(Boolean)).size !== 3 || visto.pulsa.some((x) => !x) || visto.plugues.some((x) => !x)) throw new Error(`aos ${s.toFixed(2)} s as irmãs deviam ser 3, num grupo, cada cabo num rack diferente, pulsando e ligado ao rack: ${JSON.stringify(visto)}`);
          irmas = visto.ids;
          vigias.push({ rotulo: "pulso de cada irmã no quadro", desde: s, ate: r.ate, minimo: 0, porSala: new Map(irmas.map((id) => [id, 0])), visto: 0,
            ler: `JSON.stringify(${JSON.stringify(irmas)}.map((id) => window.campus.cena.caboNaTela(id)?.soDela.acesos ?? 0))`,
            conta: (g, acesos) => { acesos.forEach((n, i) => n > 0 && g.porSala.set(irmas[i], g.porSala.get(irmas[i]) + 1)); return false; },
            fechar: (g) => { const faltam = [...g.porSala].filter(([, n]) => n < (PREVIA ? 1 : 3)); if (faltam.length) throw new Error(`de ${g.desde.toFixed(2)} a ${g.ate.toFixed(2)} s o pulso do cabo destas irmãs apareceu em menos de ${PREVIA ? 1 : 3} quadros: ${JSON.stringify(faltam)}`); log.push(`${s.toFixed(2)} s: pulso das irmãs à vista ${JSON.stringify([...g.porSala])}`); } });
        } else if (r.fazer === "conferirRacksDasIrmas") {
          // Na sala dos servidores, de perto: cada um dos três racks das irmãs à vista no quadro, com o pulso.
          const visto = JSON.parse(await nav.avaliar(`(async () => { ${DADOS_DO_ANDAR}
            return JSON.stringify(d.salas.filter((s) => s.irmas && s.cabo).map((s) => { const r = c.cena.vaoNaTela(s.cabo.provedor)?.racks.find((x) => x.modelo === s.cabo.modelo); return { sala: s.id, rack: s.cabo.provedor + "/" + s.cabo.modelo, sondas: r?.sondas ?? 0, aVista: r?.aVista ?? 0 }; }));
          })()`));
          log.push(`${s.toFixed(2)} s: racks das irmãs ${JSON.stringify(visto)}`);
          if (visto.length !== 3 || new Set(visto.map((x) => x.rack)).size !== 3 || visto.some((x) => x.aVista < Math.max(2, x.sondas * 0.4))) throw new Error(`aos ${s.toFixed(2)} s os três racks das irmãs deviam aparecer no quadro: ${JSON.stringify(visto)}`);
          // Perto dos racks o cabo de cada irmã já corre junto com o das salas do mesmo modelo (os pedaços só
          // dela ficam fora do quadro): aqui conta o pulso em qualquer pedaço do caminho dela à vista.
          vigias.push({ rotulo: "pulso no caminho de cada irmã até o rack", desde: s, ate: r.ate, minimo: 0, porSala: new Map(irmas.map((id) => [id, 0])), visto: 0,
            ler: `JSON.stringify(${JSON.stringify(irmas)}.map((id) => window.campus.cena.caboNaTela(id)?.acesos ?? 0))`,
            conta: (g, acesos) => { acesos.forEach((n, i) => n > 0 && g.porSala.set(irmas[i], g.porSala.get(irmas[i]) + 1)); return false; },
            fechar: (g) => { const faltam = [...g.porSala].filter(([, n]) => n < (PREVIA ? 0 : 1)); if (faltam.length) throw new Error(`de ${g.desde.toFixed(2)} a ${g.ate.toFixed(2)} s, na sala dos servidores, o pulso destas irmãs não apareceu: ${JSON.stringify(faltam)}`); log.push(`${s.toFixed(2)} s: pulso das irmãs nos servidores ${JSON.stringify([...g.porSala])}`); } });
        } else if (r.fazer === "referenciaDoCheck") {
          // As cores do retângulo do contêiner com o check rodando, nesta câmera (a doca de perto): a luz
          // vermelha e a verde se medem contra isto, no mesmo lugar da tela.
          const it = JSON.parse(await nav.avaliar(doSensor(conteinerDo(r.pr))));
          log.push(`${s.toFixed(2)} s: referência do contêiner ${JSON.stringify(it && { chave: it.chave, assinatura: it.assinatura, vistas: it.vistas, cores: it.pixels.cores })}`);
          if (!it || !/"rodando"/.test(it.assinatura) || it.vistas < 3) throw new Error(`aos ${s.toFixed(2)} s o contêiner de ${r.pr} devia estar à vista com o check rodando: ${JSON.stringify(it)}`);
          referencia = { tela: it.tela, cores: it.pixels.cores };
        } else if (r.fazer === "conferirCheck") {
          // A luz do semáforo no quadro: pixels da cor do check (vermelho: falhou; verde: passou) a mais que na
          // referência, no retângulo do contêiner, na mesma câmera. Com "passou", o vermelho voltou ao de antes.
          const esperado = r.cor === "erro" ? "falhou" : "passou";
          vigias.push({ rotulo: `luz ${r.cor} no semáforo de ${r.pr}`, desde: s, ate: r.ate, minimo: PREVIA ? 1 : 8, visto: 0, amostras: [],
            ler: doSensor(conteinerDo(r.pr)),
            conta: (g, it) => {
              if (!it) return false;
              const c = it.pixels.cores;
              const mesmaTela = JSON.stringify(it.tela) === JSON.stringify(referencia.tela);
              const ok = mesmaTela && it.assinatura.includes(`"${esperado}"`) && it.vistas >= 3 && c[r.cor] >= referencia.cores[r.cor] + 6 && (r.cor !== "concluido" || c.erro <= referencia.cores.erro + 2);
              if (g.amostras.length < 3) g.amostras.push({ tela: it.tela, cores: c, assinatura: it.assinatura });
              return ok;
            } });
        } else if (r.fazer === "conferirAcordada") {
          // A sala do PR acordou: trabalhando, com a ferramenta de PR na mesa, e a peça à vista no quadro.
          const visto = JSON.parse(await nav.avaliar(`(async () => { ${DADOS_DO_ANDAR} const s = d.salas.find((x) => x.id === ${JSON.stringify(r.sala)}); return JSON.stringify({ estado: s?.estado ?? null, ferramenta: s?.ferramenta ?? null }); })()`));
          log.push(`${s.toFixed(2)} s: sala acordada ${JSON.stringify(visto)}`);
          if (visto.estado !== "trabalhando" || visto.ferramenta?.tipo !== "pr") throw new Error(`aos ${s.toFixed(2)} s a sala ${r.sala} devia ter acordado com a ferramenta de PR: ${JSON.stringify(visto)}`);
          vigias.push({ rotulo: `ferramenta de PR na mesa de ${r.sala}`, desde: s, ate: r.ate, minimo: PREVIA ? 1 : 8, visto: 0,
            ler: doSensor(`(l) => l.itens.find((i) => i.chave === ${JSON.stringify(`ferramenta:${r.sala}`)}) ?? null`),
            conta: (g, it) => Boolean(it && it.tipo === "pr" && it.vistas >= 3) });
        } else if (r.fazer === "conferirEngrenagem") {
          // A tarefa que roda: a engrenagem à vista e o desenho dela mudando (gira, no modo vivo).
          vigias.push({ rotulo: "engrenagem girando", desde: s, ate: r.ate, minimo: PREVIA ? 1 : 8, visto: 0, desenhos: new Set(),
            ler: doSensor(`(l) => l.itens.find((i) => i.chave.startsWith("engrenage")) ?? null`),
            conta: (g, it) => { if (!it || it.vistas < 2) return false; g.desenhos.add(it.pixels.hash); return true; },
            fechar: (g) => { if (g.desenhos.size < 2) throw new Error(`de ${g.desde.toFixed(2)} a ${g.ate.toFixed(2)} s a engrenagem não girou no quadro (${g.desenhos.size} desenho)`); } });
        } else if (r.fazer === "conferirBancadas") {
          // O laboratório de perto: pelo menos três bancadas acesas (com as salas na placa), cada uma à vista.
          const visto = JSON.parse(await nav.avaliar(doSensor(`(l) => l.bancadas.filter((b) => b.aceso).map((b) => ({ tipo: b.tipo, salas: b.salas.length, vistas: l.itens.find((i) => i.chave === "laboratorio:" + b.vaga)?.vistas ?? 0 }))`)));
          log.push(`${s.toFixed(2)} s: bancadas acesas ${JSON.stringify(visto)}`);
          if (!visto || visto.filter((b) => b.salas > 0 && b.vistas >= 3).length < 3) throw new Error(`aos ${s.toFixed(2)} s o laboratório devia mostrar pelo menos três bancadas acesas à vista: ${JSON.stringify(visto)}`);
        } else if (r.fazer === "conferirCaminhao") {
          // O PR mesclado sai no caminhão: o caminhão à vista, andando (lugares diferentes na tela), e no fim
          // ele some e o contêiner não volta à doca.
          vigias.push({ rotulo: `caminhão de ${r.pr}`, desde: s, ate: r.ate, minimo: PREVIA ? 1 : 8, visto: 0, lugares: new Set(),
            ler: doSensor(`(l) => ({ caminhao: l.itens.find((i) => i.chave === ${JSON.stringify(`caminhao:${r.pr}`)}) ?? null, saidas: l.saidas.map((x) => x.id), naDoca: l.itens.some((i) => /^doca:\\d+$/.test(i.chave) && i.assinatura.includes(${JSON.stringify(JSON.stringify(r.pr))})) })`),
            conta: (g, x) => { if (!x?.caminhao || x.caminhao.vistas < 1) return false; g.lugares.add(x.caminhao.tela.join(",")); return true; },
            fechar: async (g) => {
              const x = JSON.parse(await nav.avaliar(doSensor(`(l) => ({ saidas: l.saidas.map((y) => y.id), caminhao: l.itens.some((i) => i.chave.startsWith("caminhao:")), naDoca: l.itens.some((i) => /^doca:\\d+$/.test(i.chave) && i.assinatura.includes(${JSON.stringify(JSON.stringify(r.pr))})) })`)));
              log.push(`${s.toFixed(2)} s: caminhão de ${r.pr} em ${g.lugares.size} lugares; depois ${JSON.stringify(x)}`);
              if (g.lugares.size < 6) throw new Error(`o caminhão de ${r.pr} apareceu em ${g.lugares.size} lugares da tela (esperado pelo menos 6: ele anda)`);
              if (x.saidas.length || x.caminhao || x.naDoca) throw new Error(`depois da saída o caminhão devia sumir e o contêiner não voltar: ${JSON.stringify(x)}`);
            } });
        } else if (r.fazer === "conferirVisitante") {
          // O visitante: chegando (a meio caminho, à vista), na praça com o crachá de 24 h inteiro no quadro, ou
          // saindo; no fim da saída ele some.
          vigias.push({ rotulo: `visitante (${r.sentido})`, desde: s, ate: r.ate, minimo: PREVIA ? 1 : 8, visto: 0,
            ler: doSensor(`(l) => ({ fase: l.visitante?.fase ?? null, para: l.visitante?.para ?? null, item: l.itens.find((i) => i.chave === "visitante") ?? null, cracha: l.cracha })`),
            conta: (g, x) => {
              if (!x?.item || x.item.vistas < 1) return false;
              if (r.sentido === "chega") return x.para === 1 && x.fase > 0 && x.fase < 1;
              if (r.sentido === "sai") return x.para === 0 && x.fase > 0 && x.fase < 1;
              return x.fase === 1 && x.item.vistas >= 3 && Boolean(x.cracha?.dentro) && /24 h/.test(x.cracha.rotulo ?? "");
            },
            fechar: async (g) => {
              if (r.sentido !== "sai") return;
              const x = JSON.parse(await nav.avaliar(doSensor(`(l) => ({ visitante: l.visitante, item: l.itens.some((i) => i.chave === "visitante"), cracha: l.cracha })`)));
              if (x.visitante || x.item || x.cracha) throw new Error(`depois da saída o visitante devia sumir: ${JSON.stringify(x)}`);
            } });
        } else if (r.fazer === "focarPausada") {
          // Cena 3: uma sala do provedor que parou com a cota (estava trabalhando e espera o reset), de perto.
          pausada = JSON.parse(await nav.avaliar(`(async () => { ${DADOS_DO_ANDAR} const s = d.salas.find((x) => x.provedor === ${JSON.stringify(r.provedor)} && x.semUso && x.estado === "parado"); if (s) c.focar(s.id); return JSON.stringify(s?.id ?? null); })()`));
          if (!pausada) throw new Error(`aos ${s.toFixed(2)} s nenhuma sala de ${r.provedor} parou com a cota`);
          log.push(`${s.toFixed(2)} s: sala parada pela cota: ${pausada}`);
        } else if (r.fazer === "conferirPausa" || r.fazer === "conferirVolta") {
          // A placa da sala parada diz quando volta (a linha do relógio, inteira no quadro, com tinta), o cabo
          // dela não pulsa e a mesa não tem ferramenta; na volta, a sala trabalha de novo e a linha some.
          const visto = JSON.parse(await nav.avaliar(`(async () => { ${DADOS_DO_ANDAR} const s = d.salas.find((x) => x.id === ${JSON.stringify(pausada)}); return JSON.stringify({ estado: s?.estado ?? null, semUso: s?.semUso ?? null, pulsa: s?.cabo?.pulsa ?? null, ferramenta: s?.ferramenta ?? null, linhas: c.cena.legibilidade().filter((l) => l.sala === ${JSON.stringify(pausada)} && l.linha === "pausa") }); })()`));
          log.push(`${s.toFixed(2)} s: ${r.fazer} ${pausada} ${JSON.stringify(visto)}`);
          if (r.fazer === "conferirPausa") {
            const l = visto.linhas[0];
            if (visto.estado !== "parado" || !visto.semUso || visto.pulsa || visto.ferramenta) throw new Error(`aos ${s.toFixed(2)} s a sala ${pausada} devia estar parada pela cota, sem pulso e sem ferramenta: ${JSON.stringify(visto)}`);
            if (!l || !l.dentro || !/resets in/.test(l.texto ?? "") || !(l.medido >= l.cap * 0.5)) throw new Error(`aos ${s.toFixed(2)} s a placa de ${pausada} devia dizer quando volta, inteira e legível no quadro: ${JSON.stringify(visto.linhas)}`);
          } else if (visto.estado !== "trabalhando" || visto.semUso || !visto.pulsa) throw new Error(`aos ${s.toFixed(2)} s, depois do reset, a sala ${pausada} devia trabalhar de novo: ${JSON.stringify(visto)}`);
        }
        else if (r.fazer === "clicarMonitor") {
          // Um clique de verdade (eventos de ponteiro do protocolo), no monitor da mesa principal. A câmera
          // desliza até a mesa e, quando chega, a página abre o painel da tela (pagina/tela.js).
          const [x, y] = await nav.avaliar(`(() => { const c = window.campus.cena; const p = c.telasNaTela(${JSON.stringify(r.sala)})?.visivel; if (!p) throw new Error("as telas da mesa principal não aparecem no quadro"); const b = document.getElementById("tela").getBoundingClientRect(); return [p[0] + b.left, p[1] + b.top]; })()`);
          await nav.avaliar(`window.__aberta = null; document.addEventListener("campus:abrir-tela", (e) => (window.__aberta = e.detail.sala), { once: true }); true`);
          for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await nav.enviar("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1, pointerType: "mouse" });
          log.push(`${s.toFixed(2)} s: clique no monitor em (${x.toFixed(0)}, ${y.toFixed(0)})`);
          semPular = true;
        } else if (r.fazer === "conferirPainel") {
          semPular = false;
          // O painel abriu pelo clique (sem nada injetado pelo filme), com a sala certa.
          const painel = await nav.avaliar(`({ aberta: window.__aberta, dialogo: Boolean(document.querySelector("dialog.tl[open]")), titulo: document.getElementById("tl-titulo")?.textContent ?? null })`);
          log.push(`${s.toFixed(2)} s: painel ${JSON.stringify(painel)}`);
          if (painel.aberta !== r.sala || !painel.dialogo) throw new Error(`o clique no monitor não abriu o painel de ${r.sala}: ${JSON.stringify(painel)}`);
        }
        log.push(`${s.toFixed(2)} s: ${r.fazer} ${r.sala ?? ""}`);
      }
      // Quem espera ver o pulso de uma sala no quadro: conta os quadros em que um pedaço aceso dela aparece.
      for (const g of vigias) {
        if (g.fechada) continue;
        if (g.ler) {
          // Vigia do marco 3: lê o quadro desenhado (código na página) e conta os quadros em que a cena aparece.
          if (s > g.ate) {
            g.fechada = true;
            log.push(`${s.toFixed(2)} s: ${g.rotulo} à vista em ${g.visto} quadros desde ${g.desde.toFixed(2)} s${g.amostras ? ` ${JSON.stringify(g.amostras)}` : ""}`);
            if (g.visto < g.minimo) throw new Error(`de ${g.desde.toFixed(2)} a ${g.ate.toFixed(2)} s: ${g.rotulo} apareceu em ${g.visto} quadros (esperado pelo menos ${g.minimo})${g.amostras ? ` ${JSON.stringify(g.amostras)}` : ""}`);
            if (g.fechar) await g.fechar(g);
          } else if (!PREVIA || q % PREVIA === 0) {
            await nav.avaliar(`(() => { const c = window.campus; c.estado.agoraManual = ${t}; c.cena.desenharJa(${t}); return true; })()`);
            const dado = JSON.parse(await nav.avaliar(g.ler));
            if (process.env.CAMPUS_DEPURAR) console.log(`${s.toFixed(2)} s ${g.rotulo}: ${JSON.stringify(dado).slice(0, 400)}`);
            if (g.conta(g, dado)) g.visto += 1;
          }
          continue;
        }
        if (g.obra) {
          // A obra de uma baia da sala: marcada no sentido pedido, com a malha desenhada e à vista da câmera
          // (pontos do lote em que a linha de visão acerta a obra ou o carpete dela, dentro do quadro).
          if (s > g.ate) {
            g.fechada = true;
            log.push(`${s.toFixed(2)} s: obra (${g.obra}) de ${g.sala} à vista em ${g.visto} quadros desde ${g.desde.toFixed(2)} s`);
            if (g.visto < (PREVIA ? 1 : 8)) throw new Error(`de ${g.desde.toFixed(2)} a ${g.ate.toFixed(2)} s a baia de ${g.sala} apareceu em obra (${g.obra}) em ${g.visto} quadros (esperado pelo menos 8)`);
          } else if (!PREVIA || q % PREVIA === 0) {
            await nav.avaliar(`(() => { const c = window.campus; c.estado.agoraManual = ${t}; c.cena.desenharJa(${t}); return true; })()`);
            const visto = await nav.avaliar(`(() => { const c = window.campus.cena; const o = c.obras(); const marcadas = Object.entries(o.marcadas).filter(([k, x]) => k.startsWith(${JSON.stringify(`${g.sala}:`)}) && x[${JSON.stringify(g.obra)}]).map(([k]) => Number(k.slice(k.lastIndexOf(":") + 1))); const baias = c.baiasNaTela(${JSON.stringify(g.sala)}, ${t}); return JSON.stringify({ ok: (o.desenhadas[${JSON.stringify(g.sala)}] ?? 0) > 0 && baias.some((b) => marcadas.includes(b.baia) && b.presenca > 0 && b.presenca < 1 && b.carpete + b.movel + b.borda > 0), marcadas: o.marcadas, desenhada: o.desenhadas, baias: baias.map((b) => [b.baia, Number(b.presenca.toFixed(2)), b.carpete, b.movel, b.borda, b.laje]) }); })()`);
            if (process.env.CAMPUS_DEPURAR) console.log(`${s.toFixed(2)} s: ${visto}`);
            if (JSON.parse(visto).ok) g.visto += 1;
          }
          continue;
        }
        if (s > g.ate) {
          g.fechada = true;
          log.push(`${s.toFixed(2)} s: pulso de ${g.sala} à vista em ${g.visto} quadros desde ${g.desde.toFixed(2)} s`);
          if (!g.visto) throw new Error(`de ${g.desde.toFixed(2)} a ${g.ate.toFixed(2)} s o pulso do cabo de ${g.sala} não apareceu em nenhum quadro`);
        } else if (!PREVIA || q % PREVIA === 0) {
          await nav.avaliar(`(() => { const c = window.campus; c.estado.agoraManual = ${t}; c.cena.desenharJa(${t}); return true; })()`);
          if ((await nav.avaliar(`window.campus.cena.caboNaTela(${JSON.stringify(g.sala)})?.soDela.acesos ?? 0`)) > 0) g.visto += 1;
        }
      }
      if (PREVIA && q % PREVIA !== 0 && !semPular) continue;
      await nav.avaliar(`(() => { const c = window.campus; c.estado.agoraManual = ${t}; c.cena.desenharJa(${t}); return true; })()`);
      if (PREVIA && q % PREVIA !== 0) continue;
      const quadro = await nav.fotografar({ formato: "png" });
      writeFileSync(join(QUADROS, `${String(q).padStart(5, "0")}.png`), quadro);
      if (pastaDasFotos) {
        mkdirSync(join(SAIDAS, pastaDasFotos), { recursive: true });
        for (const n of fotosPedidas.splice(0)) {
          writeFileSync(join(SAIDAS, pastaDasFotos, `${n}.png`), quadro);
          log.push(`${s.toFixed(2)} s: foto ${pastaDasFotos}/${n}.png`);
        }
      }
      if (q % 96 === 0) console.log(`  quadro ${q}/${total}`);
    }
    for (const g of vigias.filter((x) => x.ler && !x.fechada)) {
      if (g.visto < g.minimo) throw new Error(`de ${g.desde.toFixed(2)} s ao fim: ${g.rotulo} apareceu em ${g.visto} quadros`);
      if (g.fechar) await g.fechar(g);
    }
    for (const g of vigias) if (!g.ler && !g.fechada && (g.obra ? g.visto < (PREVIA ? 1 : 8) : !g.visto)) throw new Error(`de ${g.desde.toFixed(2)} s ao fim ${g.obra ? `a baia de ${g.sala} apareceu em obra (${g.obra}) em ${g.visto} quadros` : `o pulso do cabo de ${g.sala} não apareceu em nenhum quadro`}`);
    const registro = await nav.avaliar(`[...document.querySelectorAll("#registro li")].map((li) => li.textContent)`);
    log.push(`registro na página: ${JSON.stringify(registro)}`);
  } finally {
    await nav.fechar();
  }
  if (PREVIA) {
    for (const l of log) console.log(`  ${l}`);
    console.log(`prévia: um quadro a cada ${PREVIA} em ${QUADROS}`);
    return;
  }
  const saida = join(SAIDAS, `${nome}.mp4`);
  const r = spawnSync("nice", ["-n", "19", "ffmpeg", "-y", "-loglevel", "error", "-threads", "1", "-framerate", String(POR_S), "-i", join(QUADROS, "%05d.png"), "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", saida], { stdio: "inherit" });
  if (r.status !== 0) throw new Error("ffmpeg falhou");
  rmSync(QUADROS, { recursive: true, force: true });
  for (const l of log) console.log(`  ${l}`);
  console.log(`filme: ${saida} (${(statSync(saida).size / 1e6).toFixed(1)} MB, ${FILME_S} s, ${POR_S} q/s)`);
}

function adaptadoresComTempo({ cenasDoCampus = false } = {}) {
  return adaptadoresDemo({ forma: "real", agora: AGORA, comOTempo: true, cenasDoCampus });
}

// --- As fotos -----------------------------------------------------------------------------------

/** Um mundo com uma sala de muitos subagentes ativos (mais que as baias), para a foto do "+N". */
async function mundoComMuitos(n = 9) {
  const { pedacos } = gerar({ forma: "real", agora: AGORA });
  const sala = pedacos.threads.find((t) => t.id === "chat-002");
  for (let i = 0; i < n; i++) pedacos.threads.push({ ...sala, id: `foto-sub-${i}`, nome: `Helper ${i + 1}`, pai: sala.id, parentesco: "subagente", modelo: pedacos.threads[i * 3 + 30]?.modelo ?? sala.modelo, provedor: pedacos.threads[i * 3 + 30]?.provedor ?? sala.provedor });
  return { ...compor(pedacos, { livro: criarLivro(), agora: AGORA }), modo: "demo" };
}

async function fotos() {
  const pasta = join(SAIDAS, "sala-viva");
  mkdirSync(pasta, { recursive: true });
  const feitas = [];
  const foto = async (nav, nome) => {
    const caminho = join(pasta, `${nome}.png`);
    writeFileSync(caminho, await nav.fotografar({ formato: "png" }));
    feitas.push(caminho);
  };
  const pronto = "window.campus?.cena && window.campus.estado.mundo && window.campus.cena.medidas().salas > 0";
  const desenhar = (nav, t) => nav.avaliar(`(() => { const c = window.campus; c.estado.agoraManual = ${t}; c.cena.desenharJa(${t}, { inteiro: true }); return true; })()`);

  for (const forma of ["real", "cheia"]) {
    const nav = await abrirNavegador({ forma, agora: AGORA, caminho: "/?movimento=vivo&relogio=manual", largura: 1680, altura: 900 });
    try {
      await nav.esperarPor(pronto, 60000);
      // O andar mais cheio (na `cheia`, a fila puxa a vista para o outro andar): o clique no botão do andar.
      await nav.avaliar(`(() => { const e = window.campus.estado; const contar = (p) => e.mundo.salas.filter((s) => s.projeto === p).length; const maior = [...new Set(e.mundo.salas.map((s) => s.projeto))].sort((a, b) => contar(b) - contar(a))[0]; document.querySelector('#andares button[data-andar="' + maior + '"]')?.click(); return maior; })()`);
      await desenhar(nav, 1_000_000);
      await foto(nav, `andar-${forma}`);
      if (forma === "real") {
        // Uma sala de perto em cada estado que a demonstração tem.
        const salas = await nav.avaliar(`(() => { const e = window.campus.estado; const vistos = new Set(); return e.mundo.salas.filter((s) => s.projeto === e.andar && !vistos.has(s.estado) && vistos.add(s.estado)).map((s) => [s.id, s.estado]); })()`);
        let t = 1_000_000;
        for (const [id, estadoDaSala] of salas) {
          await nav.avaliar(`window.campus.focar(${JSON.stringify(id)}); true`);
          // O deslize da câmera leva 280 ms; a festa de quem concluiu dura alguns segundos.
          for (let k = 0; k < 4; k++) await desenhar(nav, (t += 200));
          await foto(nav, `sala-${estadoDaSala}`);
        }
      }
      // O andar inteiro com uma sala de carpete claro escolhida (trabalhando, ou a primeira do andar): o destaque.
      await nav.avaliar(`(() => { const e = window.campus.estado; const doAndar = e.mundo.salas.filter((s) => s.projeto === e.andar); const s = doAndar.find((x) => x.estado === "trabalhando") ?? doAndar[0]; window.campus.focar(s.id); return true; })()`);
      for (let k = 0, t = 2_000_000; k < 3; k++) await desenhar(nav, (t += 200));
      await nav.avaliar("window.campus.cena.verTudo(); true");
      for (let k = 0, t = 2_001_000; k < 3; k++) await desenhar(nav, (t += 200));
      await foto(nav, `andar-${forma}-sala-escolhida`);
    } finally {
      await nav.fechar();
    }
  }

  // Sala com as 4 baias ocupadas e "+N": o mundo é entregue à página pronto.
  {
    const nav = await abrirNavegador({ forma: "real", agora: AGORA, caminho: "/?movimento=vivo&relogio=manual", largura: 1680, altura: 900 });
    try {
      await nav.esperarPor(pronto, 60000);
      const mundo = await mundoComMuitos();
      await nav.avaliar(`(() => { const c = window.campus; c.estado.semEventos = true; c.receber(${JSON.stringify({ mundo, mudancas: [{ tipo: "tudo" }] })}); c.focar("chat-002"); return true; })()`);
      for (let k = 0, t = 1_000_000; k < 4; k++) await desenhar(nav, (t += 200));
      await foto(nav, "sala-4-baias-e-mais");
    } finally {
      await nav.fechar();
    }
  }

  // 412 px de largura (telefone em pé).
  {
    const nav = await abrirNavegador({ forma: "real", agora: AGORA, caminho: "/?movimento=vivo&relogio=manual", largura: 412, altura: 915 });
    try {
      // Sem janela, o Chromium não estreita a janela abaixo de 500 px: a largura vem da emulação.
      await nav.enviar("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 1, mobile: false });
      await nav.esperarPor(pronto, 60000);
      await desenhar(nav, 1_000_000);
      await foto(nav, "largura-412");
    } finally {
      await nav.fechar();
    }
  }
  for (const f of feitas) console.log(`  ${f}`);
  console.log(`fotos: ${feitas.length} em ${pasta}`);
}

if (pedido === "tudo" || pedido === "fotos") await fotos();
if (pedido === "tudo" || pedido === "filme") await filmar(FILMES.filme);
if (pedido === "m2") await filmar(FILMES.m2);
if (pedido === "obra") await filmar(FILMES.obra);
// Os estragos do filme do marco 3: cada um quebra o que uma vigia confere, numa cópia da árvore; a prévia do
// filme, rodada lá, tem de parar com o erro daquela vigia.
const ESTRAGOS_DO_M3 = [
  { parte: "luz vermelha", arquivo: "pacotes/escritorio-facetado/distritos.js", de: '["falhou", ESTADO.erro, 0.89]', para: '["falhou", C.laje, 0.89]', espera: /luz erro no semáforo/ },
  { parte: "sala acorda", arquivo: "pacotes/escritorio-facetado/distritos.js", de: "    itens.push({ chave: `ferramenta:${sala.id}`", para: "    if (sala.ferramenta.tipo !== \"pr\") itens.push({ chave: `ferramenta:${sala.id}`", espera: /ferramenta de PR na mesa/ },
  { parte: "engrenagem", arquivo: "pagina/cena.js", de: "const angulo = (tique % 2) * (Math.PI / 8);", para: "const angulo = 0;", espera: /engrenagem não girou/ },
  { parte: "caminhão", arquivo: "pagina/cena.js", de: 'if (pr.estado === "mesclado" && antes && antes.estado !== "mesclado"', para: "if (false", espera: /caminhão de demo-pr-101/ },
  { parte: "crachá", arquivo: "pacotes/escritorio-facetado/distritos.js", de: 'const s = placa(kit, textoDaCena("visitante"),', para: 'const s = placa(kit, "Guest",', espera: /visitante \(esta\)/ },
  { parte: "vão escurece", arquivo: "pacotes/escritorio-facetado/estilo.js", de: "const ligado = !apagado && (semMedida || provedor.cota > 0);", para: "const ligado = !apagado;", espera: /vão de claude devia estar escuro/ },
  { parte: "relógio na placa", arquivo: "pacotes/escritorio-facetado/estilo.js", de: "const pausa = sala.semUso ? (sala.semUso.volta ?? T.semUso) : null;", para: "const pausa = null;", espera: /devia dizer quando volta/ },
  { parte: "visitante sai", arquivo: "pagina/cena.js", de: "s.visitante = temVisitante ? { de: f, para: 1, inicio: agora, fim: agora + (1 - f) * dur } : { de: f, para: 0, inicio: agora, fim: agora + f * dur };", para: "s.visitante = temVisitante ? { de: f, para: 1, inicio: agora, fim: agora + (1 - f) * dur } : null;", espera: /visitante \(sai\)/ },
];

// Os do marco 4, do mesmo jeito: cada um quebra uma cena ou peça que uma vigia do filme m4 confere.
const ESTRAGOS_DO_M4 = [
  { parte: "travessia volta", arquivo: "pagina/cena.js", de: "          ja.desde = p.desde;\n", para: "", espera: /voltou na ponte|não chegou ao outro prédio/ },
  { parte: "viajante some", arquivo: "pagina/cena.js", de: "const dentro = s > 0 && s < 1;", para: "const dentro = false;", espera: /atravessando a ponte/ },
  { parte: "andaime de uma vez", arquivo: "pagina/cena.js", de: "const k = soEstados() ? (a.desce ? 0 : 1) : Math.min(1, Math.max(0, t));", para: "const k = 1;", espera: /andaimes não subiram/ },
  { parte: "contagem parada", arquivo: "pagina/cena.js", de: "const agora = !contaSozinha() ? v.cenas.lidoEm", para: "const agora = true ? v.cenas.lidoEm", espera: /contagem na placa mostrou/ },
  { parte: "alarme sem placa", arquivo: "pagina/cena.js", de: "    if (p.alarme) linhas.push(", para: "    if (false) linhas.push(", espera: /devia dizer "Alarm/ },
  { parte: "porão sem placa", arquivo: "pagina/cena.js", de: "const texto = total ? (T.campus?.arquivoDoAndar?.(total) ?? `Archive · ${total}`) : null;", para: "const texto = null;", espera: /porão devia estar/ },
  { parte: "placa sobre a ponte", arquivo: "pacotes/escritorio-facetado/campus.js", de: "let lugar = null;\n    const degrau = Math.max(1, t.a * 0.6);", para: "let lugar = [(pts[maior][0] + pts[maior + 1][0]) / 2, alturaDoTabuleiro + 0.8 + t.a / 2, (pts[maior][1] + pts[maior + 1][1]) / 2];\n    const degrau = Math.max(1, t.a * 0.6);", espera: /coberto por placa|atravessando a ponte/ },
  { parte: "pessoas não param", arquivo: "adaptadores/demo/gerador.js", de: 'threads = threads.map((t) => ((doPredio.has(t.id) || doPredio.has(t.pai)) && !t.encerrada && t.situacao === "trabalhando" ? { ...t, situacao: "parado" } : t));', para: "threads = threads;", espera: /não pararam de trabalhar/ },
  { parte: "placa gigante na fachada", arquivo: "pagina/cena.js", de: "const quadro = temAndar ? enquadrarPredio(id, proporcao, false) : reenquadrarFachada(id, proporcao);", para: "const quadro = enquadrarPredio(id, proporcao, true);", espera: /ficou gigante na fachada|cobriu a fachada/ },
];

async function estragosDoFilme(marco, lista) {
  const raiz = join(AQUI, "../..");
  const base = mkdtempSync(join(tmpdir(), `campus-film-${marco}-`));
  const falhou = [];
  for (const [i, e] of lista.entries()) {
    if (process.env.ESTRAGO && e.parte !== process.env.ESTRAGO) continue;
    const copia = join(base, String(i));
    mkdirSync(copia, { recursive: true });
    for (const pasta of ["adaptadores", "nucleo", "pacotes", "pagina", "provas", "servidor", "package.json"]) cpSync(join(raiz, pasta), join(copia, pasta), { recursive: true, filter: (f) => !f.includes("/saidas/") });
    symlinkSync(join(raiz, "node_modules"), join(copia, "node_modules"));
    const alvo = join(copia, e.arquivo);
    const texto = readFileSync(alvo, "utf8");
    if (!texto.includes(e.de)) {
      falhou.push(`${e.parte}: o trecho a estragar não existe mais em ${e.arquivo}`);
      continue;
    }
    writeFileSync(alvo, texto.replace(e.de, e.para));
    const r = spawnSync("flock", ["/var/tmp/campus-navegador.lock", "nice", "-n", "10", process.execPath, join(copia, "provas/app/filmar.mjs"), marco], { cwd: copia, encoding: "utf8", timeout: 1_200_000, env: { ...process.env, CAMPUS_PREVIA: "6", CAMPUS_QUADROS: join(copia, "quadros") } });
    const saida = `${r.stdout}${r.stderr}`;
    const erro = saida.split("\n").find((l) => l.startsWith("Error:")) ?? saida.slice(-300);
    const certo = r.status !== 0 && e.espera.test(erro);
    console.log(`${certo ? "reprovou (certo)" : "NÃO REPROVOU PELA VIGIA (errado)"}  ${e.parte}: ${erro.trim().slice(0, 300)}`);
    if (!certo) falhou.push(`estrago "${e.parte}" ${r.status === 0 ? "passou" : "reprovou por outro motivo"}`);
    rmSync(copia, { recursive: true, force: true });
  }
  rmSync(base, { recursive: true, force: true });
  if (falhou.length) {
    console.log(`REPROVADO filme ${marco} --estragos`);
    for (const f of falhou) console.log(`  - ${f}`);
    process.exit(1);
  }
  console.log(`ok filme ${marco} --estragos (${lista.length} estragos, cada um parou na vigia dele)`);
}

if (pedido === "m3" && process.argv.includes("--estragos")) await estragosDoFilme("m3", ESTRAGOS_DO_M3);
else if (pedido === "m4" && process.argv.includes("--estragos")) await estragosDoFilme("m4", ESTRAGOS_DO_M4);
else if (pedido === "m3") await filmar(FILMES.m3);
else if (pedido === "m4" && !process.argv.includes("--estragos")) await filmar(FILMES.m4);
await espera(10);
