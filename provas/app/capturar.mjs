#!/usr/bin/env node
// Prova do app: sobe o Campus em modo demonstração, abre a página num navegador sem janela (GL de
// software, não usa a placa de vídeo), grava a imagem e confere o peso e os quadros com a cena parada.
//   node provas/app/capturar.mjs [forma] [sala]      forma: real (padrão) ou pequena; sala: índice para focar
// Grava provas/app/saidas/<forma>[-sala<n>].png e .json; sai com 1 se algum limite for passado.

import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { adaptadoresDemo } from "../../adaptadores/demo/gerador.js";
import { criarLivro } from "../../nucleo/registro.js";
import { criarServidor } from "../../servidor/http.js";
import { criarMundoVivo } from "../../servidor/mundo-vivo.js";
import { lerOpcaoPacote } from "./pacote.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
// Um texto como se vê, sem o que não desenha nada. Definido aqui, e não trazido da página, para a prova
// não depender da conta que ela confere.
const aVista = (texto) => String(texto ?? "").replace(/[\p{Default_Ignorable_Code_Point}\u2800]/gu, "");
const { pacote, resto, sufixo } = lerOpcaoPacote();
// O piso de aperto do nome de longe, lido do pacote (quando ele tem placas de 2 níveis).
const placasDoPacote = pacote ? join(pacote.raiz, "placas.js") : join(raiz, "pacotes/escritorio-facetado/placas.js");
let APERTO_DO_NOME_INTEIRO = 0.45;
try {
  const achado = /export const APERTO_DO_NOME_INTEIRO = ([\d.]+);/.exec(readFileSync(placasDoPacote, "utf8"));
  if (achado) APERTO_DO_NOME_INTEIRO = Number(achado[1]);
} catch {
  /* pacote mínimo sem placas.js */
}
const saidas = join(raiz, "provas/app/saidas");
const [forma = "real", sala] = resto;
// SOLTAS=1 desenha as placas uma a uma (sem juntar) e não cobra o limite de chamadas: é a referência da comparação.
const SOLTAS = Boolean(process.env.SOLTAS);
// ANDAR=0 fotografa o primeiro andar da lista de andares em vez do andar em foco.
const ANDAR = process.env.ANDAR;
const NAVEGADOR = process.env.CHROMIUM ?? "/usr/bin/chromium";
const [LARGURA, ALTURA] = (process.env.TAMANHO ?? "1680x900").split("x").map(Number);
const LIMITE_CHAMADAS = 100;
const LIMITE_TRIANGULOS = 100_000;
// Juntar as placas numa malha só não pode mudar o desenho. Comparado em blocos de 4 por 4 pixels com a cena
// de placas soltas, sobra só a borda do texto reamostrada de outra textura: poucos blocos, e nenhum muda muito.
// Medido: até 47 blocos de 61.750 e diferença de até 27 em 255 na cena certa; 750 blocos ou mais e 64 ou mais na errada.
const LIMITE_DE_BLOCOS_MUDADOS = 0.002;
const LIMITE_DA_MAIOR_DIFERENCA = 48;
const AGORA = Date.UTC(2026, 0, 15, 15, 0, 0);
const PERFIL = mkdtempSync(join(tmpdir(), "campus-app-"));
process.on("exit", () => rmSync(PERFIL, { recursive: true, force: true }));
mkdirSync(saidas, { recursive: true });

const { fonte, adaptadores } = adaptadoresDemo({ forma, agora: AGORA });
const vivo = criarMundoVivo({ adaptadores, fonte, livro: criarLivro(), modo: "demo" });
const { abrir, fechar } = criarServidor({ vivo, porta: 0, pacote });
const porta = await abrir();

const navegador = (argumentos) =>
  new Promise((ok, falha) => {
    const filho = spawn(NAVEGADOR, ["--headless=new", "--no-first-run", "--disable-gpu", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--hide-scrollbars", "--force-device-scale-factor=1", `--window-size=${LARGURA},${ALTURA}`, "--virtual-time-budget=40000", `--user-data-dir=${PERFIL}`, ...argumentos], { stdio: ["ignore", "pipe", "pipe"] });
    let saida = "";
    filho.stdout.on("data", (d) => (saida += d));
    filho.stderr.resume();
    const limite = setTimeout(() => filho.kill("SIGKILL"), 120_000);
    filho.on("error", falha);
    filho.on("close", () => (clearTimeout(limite), ok(saida)));
  });

const nome = `${forma}${sala === undefined ? "" : `-sala${sala}`}${ANDAR === undefined ? "" : `-andar${ANDAR}`}${SOLTAS ? "-soltas" : ""}${sufixo}`;
// A conferência roda no modo "eventos": sem evento nada anima, e a troca de modelo de teste anima.
const url = `http://127.0.0.1:${porta}/?conferir&movimento=eventos${sala === undefined ? "" : `&sala=${sala}`}${ANDAR === undefined ? "" : `&andar=${ANDAR}`}${SOLTAS ? "&soltas" : "&comparar"}`;
const png = join(saidas, `${nome}.png`);
const dom = await navegador(["--dump-dom", url]);
const achado = dom.match(/<pre id="conferencia"[^>]*>([\s\S]*?)<\/pre>/);
let c;
try {
  c = JSON.parse(achado[1].replaceAll("&quot;", '"').replaceAll("&amp;", "&").replaceAll("&lt;", "<").replaceAll("&gt;", ">"));
} catch {
  c = { falhas: ["a página não publicou a conferência"] };
}
// A fotografia sai de uma página que não passou pelas comparações nem pela troca de modelo de teste:
// assim o desenho e a lista ao lado mostram o mesmo mundo.
await navegador([`--screenshot=${png}`, url.replace("&comparar", "")]);
await fechar();

let bytes = 0;
try {
  bytes = statSync(png).size;
} catch {
  /* sem imagem */
}
if (!c.malha?.conferidas) c.falhas.push("a página não conferiu a malha da gente depois dos quadros");
for (const f of c.malha?.fora ?? []) c.falhas.push(`quadro ${f.quadro} da prova (${f.movimento}): a malha da gente desenha ${f.salas[0].naMalha} vértices e os atores somam ${f.salas[0].dosAtores} (sala ${f.salas[0].sala})`);
if (bytes < 20_000) c.falhas.push(`captura ausente ou vazia (${bytes} bytes)`);
const m = c.parada;
if (m) {
  if (!/swiftshader|llvmpipe/i.test(m.gl)) c.falhas.push(`a captura usou a placa de vídeo: ${m.gl}`);
  // Vale o quadro mais pesado de todos os andares, não o último: de perto, o que sai do quadro não conta.
  const pico = c.maior ?? m;
  if (!SOLTAS && pico.maiorChamadas > LIMITE_CHAMADAS) c.falhas.push(`${pico.maiorChamadas} chamadas de desenho (limite ${LIMITE_CHAMADAS})`);
  if (pico.maiorTriangulos > LIMITE_TRIANGULOS) c.falhas.push(`${pico.maiorTriangulos} triângulos (limite ${LIMITE_TRIANGULOS})`);
  if (m.quadros !== c.depoisDeDesenhar.quadros) c.falhas.push(`a cena parada desenhou ${m.quadros - c.depoisDeDesenhar.quadros} quadros em 5 s (esperado 0)`);
  if (m.quadros < 1) c.falhas.push("a cena não desenhou nenhum quadro");
  if (!SOLTAS) {
    const u = c.mudancas;
    if (!u) c.falhas.push("a página não testou a mudança que o andar não desenha");
    else {
      if (u.semDesenho.montagens !== 0 || u.semDesenho.quadros !== 0) c.falhas.push(`mudança que o andar não desenha (carga de máquina) custou ${u.semDesenho.montagens} montagens e ${u.semDesenho.quadros} quadros (esperado 0 e 0)`);
      if (u.comDesenho.montagens !== 1 || u.comDesenho.quadros < 1) c.falhas.push(`mudança de estado de uma sala custou ${u.comDesenho.montagens} montagens e ${u.comDesenho.quadros} quadros (esperado 1 montagem e ao menos 1 quadro)`);
    }
    const fo = c.foco;
    if (!fo) c.falhas.push("a página não testou o foco na lista com o mundo mudando");
    else {
      if (fo.semMudanca.quadros !== 0 || fo.semMudanca.montagens !== 0 || !fo.semMudanca.foco) c.falhas.push(`com uma linha da lista em foco, mudança que a lista não mostra custou ${fo.semMudanca.quadros} quadros e ${fo.semMudanca.montagens} montagens (esperado 0 e 0) e o foco ${fo.semMudanca.foco ? "ficou" : "saiu do lugar"}`);
      // Mudança de verdade numa sala do mesmo andar: remonta uma vez e não desliza a câmera.
      if (fo.comMudanca.quadros > 2 || fo.comMudanca.montagens !== 1 || !fo.comMudanca.foco) c.falhas.push(`com uma linha da lista em foco, a lista refeita custou ${fo.comMudanca.quadros} quadros e ${fo.comMudanca.montagens} montagens (esperado até 2 e 1) e o foco ${fo.comMudanca.foco ? "ficou" : "saiu do lugar"}`);
    }
    if (fo && (fo.semMudanca.deslizou || fo.comMudanca.deslizou)) c.falhas.push("devolver o foco à linha da lista tirou a câmera de onde o usuário a deixou");
    const z = c.pinca;
    if (!z) c.falhas.push("a página não testou a pinça de dois dedos");
    else if (!(z.umDedo === 1 && z.abrir < 0.8 && z.fechar > 1.25)) c.falhas.push(`pinça de dois dedos: um dedo mudou o zoom ${z.umDedo} vez (esperado 1), abrir ${z.abrir} (esperado menos de 0,8), fechar ${z.fechar} (esperado mais de 1,25)`);
    const grupos = c.pacote?.grupos ?? { cabos: true, obra: true, distritos: true, ferramentas: true, moveis: true, visitante: true, arquivo: true, campus: true };
    const temSelo = c.pacote?.selo ?? true;
    const temDestaque = c.pacote?.destaque ?? true;
    const temPlacas = Boolean(c.legivel?.andar?.length);
    const t = c.troca;
    if (!t) c.falhas.push("a página não fez a troca de modelo de ponta a ponta");
    else {
      // A sala é remontada na chegada, na metade e no fim (3 vezes); o resto do andar, só se a sala está na
      // fila da sua mesa (quem espera veste a cor do modelo novo), e uma vez.
      const doAndar = t.montagens - t.montagensDeSala;
      if (t.montagensDeSala !== 3 || doAndar > (t.naFila ? 1 : 0)) c.falhas.push(`a troca de modelo remontou a sala ${t.montagensDeSala} vezes (esperado 3: chegada, metade e fim) e o andar ${doAndar} (esperado até ${t.naFila ? 1 : 0})`);
      if (t.quadros < 8) c.falhas.push(`a troca de modelo desenhou só ${t.quadros} quadros`);
      if (t.trocasNoFim !== 0 || t.quadrosDepois !== 0) c.falhas.push(`a troca de modelo não terminou: ${t.trocasNoFim} em curso, ${t.quadrosDepois} quadros depois do fim`);
      if (t.chamadasNoMeio > LIMITE_CHAMADAS) c.falhas.push(`${t.chamadasNoMeio} chamadas de desenho durante a troca (limite ${LIMITE_CHAMADAS})`);
    }
    const e = c.enquadre;
    if (!e?.titulo) c.falhas.push("a página não mediu onde fica o título do andar");
    else if (e.titulo[0] < 0 || e.titulo[1] < 0 || e.titulo[2] > e.tela[0] || e.titulo[3] > e.tela[1]) c.falhas.push(`o título do andar sai do quadro no "ver tudo": ${e.titulo.join(", ")} num quadro de ${e.tela.join("×")}`);
    // A placa de cada sala, medida no quadro desenhado (quando o pacote declara placas com linhas).
    const lg = c.legivel;
    if (temPlacas) {
      for (const [id, linhas] of Object.entries(lg.salas)) {
        if (!linhas.length) c.falhas.push(`a placa da sala ${id} não foi medida de perto`);
        if (linhas.some((l) => l.origem === "html") && !["nome", "detalhe", "sinal"].every((tipo) => linhas.some((l) => l.linha === tipo))) {
          c.falhas.push(`a etiqueta da sala ${id} perdeu nome, detalhe ou estado`);
        }
        for (const l of linhas) {
          const minimo = l.linha === "sinal" ? 16 : 13;
          if (!l.dentro || l.cap < minimo || l.medido < minimo) c.falhas.push(`placa de ${id} de perto, linha "${l.linha}": ${l.cap} px projetados e ${l.medido} px medidos (mínimo ${minimo})${l.dentro ? "" : ", fora do quadro"}`);
        }
      }
      if (forma === "real" && LARGURA === 1680 && ALTURA === 900) {
        for (const l of lg.andar) {
          const minimo = l.linha === "sinal" ? 16 : 11;
          if (!l.dentro || l.cap < minimo || l.medido < minimo) c.falhas.push(`placa ${l.sala ? `da sala ${l.sala}` : `do provedor ${l.provedor}`} no andar inteiro, linha "${l.linha}": ${l.cap} px projetados e ${l.medido} px medidos (mínimo ${minimo})${l.dentro ? "" : ", fora do quadro"}`);
        }
        if (lg.andar.some((l) => l.nivel !== "longe")) c.falhas.push("no andar inteiro as placas não estão no nível de longe");
        // As placas dos provedores também são medidas no andar inteiro (uma por provedor).
        const provedores = new Set(lg.andar.filter((l) => l.provedor).map((l) => l.provedor));
        if (!provedores.size) c.falhas.push("no andar inteiro nenhuma placa de provedor foi medida");
      }
    }
    // O destaque da sala em foco (opcional: cobrado quando o pacote exporta `destaqueDaSala`).
    if (temDestaque) {
      if (!c.destaques?.length) c.falhas.push("a página não mediu o destaque da sala em foco");
      for (const d of c.destaques ?? []) {
        if (d.malhas < 1) c.falhas.push(`a sala ${d.sala} em foco não tem destaque`);
        if (d.porCima || d.alto > 2.3) c.falhas.push(`o destaque da sala ${d.sala} em foco é desenhado por cima de tudo (${d.porCima} malhas sem teste de profundidade) ou passa do topo das paredes (até ${d.alto})`);
      }
      const dn = c.destaqueNosEstados;
      if (!dn?.length) c.falhas.push("a página não comparou o quadro com e sem o destaque");
      for (const d of dn ?? []) {
        const vistas = [["de perto", d.perto, 15000]];
        if (forma === "real" && LARGURA === 1680 && ALTURA === 900) vistas.push(["no andar inteiro", d.andar, 1500]);
        for (const [onde, m, minimo] of vistas) {
          if (m.mudados < minimo || m.luminancia < 70) c.falhas.push(`destaque da sala ${m.sala} em ${d.estado}, ${onde}: muda ${m.mudados} pixels (mínimo ${minimo}) com diferença média de luminância ${m.luminancia} (mínimo 70)`);
          if (m.chamadas > 2) c.falhas.push(`destaque da sala em ${d.estado}, ${onde}: ${m.chamadas} chamadas de desenho (até 2)`);
          // O destaque não cobre texto: nenhuma linha de placa (de sala ou de provedor) nem o título do andar.
          if (m.semEtiqueta) c.falhas.push(`destaque da sala ${m.sala} em ${d.estado}, ${onde}: etiqueta ausente ou cortada`);
          for (const k of m.cobertos ?? []) c.falhas.push(`destaque da sala ${m.sala} em ${d.estado}, ${onde}: muda ${k.pixels} pixels da ${k.nome}`);
          // O quadro inteiro com a sala escolhida também cabe no peso.
          if (m.quadro.chamadas > LIMITE_CHAMADAS || m.quadro.triangulos > LIMITE_TRIANGULOS) c.falhas.push(`com a sala em ${d.estado} escolhida, ${onde}: ${m.quadro.chamadas} chamadas e ${m.quadro.triangulos} triângulos (limites ${LIMITE_CHAMADAS} e ${LIMITE_TRIANGULOS})`);
        }
      }
    }
    // O peso com a sala escolhida no andar mais cheio do mundo (na "cheia", o de 24 salas), nos 7 estados.
    const pc = c.pesoNoAndarCheio;
    if (!pc?.medidas?.length) c.falhas.push("a página não mediu o peso com a sala escolhida no andar mais cheio");
    else {
      if (pc.salas !== pc.maior) c.falhas.push(`o peso com a sala escolhida foi medido num andar de ${pc.salas} salas, e o mais cheio tem ${pc.maior}`);
      for (const m of pc.medidas) if (m.chamadas > LIMITE_CHAMADAS || m.triangulos > LIMITE_TRIANGULOS) c.falhas.push(`no andar mais cheio (${pc.salas} salas), com a sala ${m.sala} em ${m.estado} escolhida: ${m.chamadas} chamadas e ${m.triangulos} triângulos (limites ${LIMITE_CHAMADAS} e ${LIMITE_TRIANGULOS})`);
    }
    // O clique no monitor: o ponto clicável cai nas telas desenhadas da própria sala, o clique abre a tela
    // dela (uma vez, com o painel aberto), e o clique no piso fora do monitor foca a sala sem abrir nada.
    const ck = c.clique;
    if (!ck?.length) c.falhas.push("a página não testou o clique no monitor");
    for (const k of ck ?? []) {
      const onde = `sala ${k.sala}, ${k.vista === "sala" ? "focada" : "no andar inteiro"}`;
      if (!k.ponto) c.falhas.push(`${onde}: as telas da mesa principal não aparecem em ponto nenhum do desenho`);
      const [x0, y0, x1, y1] = k.caixaDasTelas ?? [0, 0, -1, -1];
      if (!(k.centro[0] >= x0 - 2 && k.centro[0] <= x1 + 2 && k.centro[1] >= y0 - 2 && k.centro[1] <= y1 + 2)) c.falhas.push(`${onde}: o centro do monitor que se clica (${k.centro.join(", ")}) fica fora das telas desenhadas (${[x0, y0, x1, y1].join(", ")})`);
      if (k.ponto && (k.noMonitor.abertas.length !== 1 || k.noMonitor.abertas[0] !== k.sala || !k.noMonitor.painel)) c.falhas.push(`${onde}: o clique no monitor abriu ${JSON.stringify(k.noMonitor.abertas)} com o painel ${k.noMonitor.painel ? "aberto" : "fechado"} (esperado só ${k.sala}, aberto)`);
      if (k.fora.sob.telas) c.falhas.push(`${onde}: o ponto de fora (${k.fora.ponto.join(", ")}) cai nas telas`);
      if (k.fora.painel) c.falhas.push(`${onde}: o clique no piso abriu ${k.fora.painel}`);
      if (k.fora.abertas.length || k.fora.focou !== k.sala) c.falhas.push(`${onde}: o clique fora do monitor abriu ${JSON.stringify(k.fora.abertas)} e focou ${k.fora.focou} (esperado nada aberto e ${k.sala} em foco)`);
    }
    const mv = c.movimento;
    if (!mv) c.falhas.push("a página não testou os modos de movimento");
    else {
      // A comemoração em Live repete a 6 q/s, a respiração a 4 q/s.
      // A prova também distingue esse andamento do ritmo normal de 12 q/s.
      const [atencao, ociosos] = mv.semTrabalho ?? [];
      if (!atencao || !ociosos) c.falhas.push("a página não testou o modo vivo sem ninguém trabalhando");
      else {
        // Sem janela o navegador não entrega o quadro pedido: o laço armado conta em tempo real, e os
        // quadros, com o relógio à mão (12 em 1 s): cada um que pede o seguinte e o que redesenha gente.
        if (atencao.armados < 1 || !atencao.laco || atencao.continuou < 12 || atencao.recortados < 6) c.falhas.push(`modo vivo com salas só em ${atencao.estados.join(" e ")}: ${atencao.armados} passos armados em 2 s, laço ${atencao.laco ? "armado" : "desarmado"}, ${atencao.continuou} de 12 quadros pediram o seguinte e ${atencao.recortados} redesenharam gente (esperado laço armado, 12 e pelo menos 6)`);
        if (ociosos.armados < 1 || ociosos.armados > 14 || !ociosos.laco || ociosos.continuou < 12 || ociosos.recortados < 4) c.falhas.push(`modo vivo com salas só em ${ociosos.estados.join(" e ")}: ${ociosos.armados} passos armados e ${ociosos.quadros} quadros em 2 s, laço ${ociosos.laco ? "armado" : "desarmado"}, ${ociosos.continuou} de 12 quadros pediram o seguinte e ${ociosos.recortados} redesenharam gente (esperado 1 a 14 passos em 2 s, laço armado, 12 e pelo menos 4)`);
      }
      // Com gente trabalhando, o modo vivo arma o laço; sem evento, os outros não armam nem desenham.
      if (mv.trabalhando > 0 && mv.vivo.armados < 1) c.falhas.push(`modo vivo com ${mv.trabalhando} salas trabalhando não armou o laço`);
      if (mv.vivo.armados > 2 * 12 + 2) c.falhas.push(`modo vivo armou ${mv.vivo.armados} passos em 2 s (teto 12 por segundo)`);
      for (const modo of ["eventos", "parado"]) if (mv[modo].armados !== 0 || mv[modo].quadros !== 0) c.falhas.push(`modo ${modo} sem evento armou ${mv[modo].armados} passos e desenhou ${mv[modo].quadros} quadros em 2 s (esperado 0 e 0)`);
      if (mv.escondida.armados !== 0 || mv.escondida.quadros !== 0 || mv.escondida.laco) c.falhas.push(`com a aba escondida o modo vivo armou ${mv.escondida.armados} passos, desenhou ${mv.escondida.quadros} quadros e ficou com o laço ${mv.escondida.laco ? "armado" : "desarmado"} (esperado 0, 0 e desarmado)`);
      if (mv.trabalhando > 0 && !mv.vivo.laco) c.falhas.push("modo vivo com gente trabalhando terminou com o laço desarmado");
      for (const modo of ["eventos", "parado"]) if (mv[modo].laco) c.falhas.push(`modo ${modo} sem evento ficou com o laço armado`);
    }
    // Leitura no meio de uma entrada (X e Y entram, X some aos 1,6 s com os dois andando), na cena de
    // verdade: dois que andam nunca ficam a menos de 2 (de centro a centro; o plano guarda 2,2), X termina
    // de entrar e senta antes de sair, e 12 s depois ninguém anda, X saiu e Y está sentado.
    const lt = c.leituras;
    if (!lt) c.falhas.push("a página não testou a leitura no meio de uma entrada");
    else {
      if (!((lt.menor ?? Infinity) >= 2)) c.falhas.push(`leitura no meio de uma entrada: ${lt.par?.join(" e ")} andam a ${lt.menor.toFixed(3)} um do outro aos ${lt.aos?.toFixed(2)} s (mínimo 2)`);
      if (!lt.xSentou || !lt.xAndouDepois) c.falhas.push(`leitura no meio de uma entrada: quem sumiu andando ${lt.xSentou ? "sentou" : "não sentou"} e ${lt.xAndouDepois ? "saiu depois" : "não saiu depois de sentar"} (esperado sentar e depois sair)`);
      if (lt.andamNoFim.length || lt.xNoFim.length || !lt.ySentado || lt.andandoNaCena) c.falhas.push(`leitura no meio de uma entrada, 12 s depois: andam ${JSON.stringify(lt.andamNoFim)}, sobrou ${JSON.stringify(lt.xNoFim)}, Y ${lt.ySentado ? "sentado" : "não sentado"}, ${lt.andandoNaCena} caminhadas na cena (esperado ninguém, nada, sentado e 0)`);
    }
    // O herdeiro da baia de quem some andando: a baia 0 passa por X chegando (apagada), X sentado (acesa),
    // X saindo (apagada), W chegando (apagada) e W sentado (acesa), sem W sentar antes de X sair. Entre
    // um e outro ela pode ficar vazia (apagada).
    const hd = c.herdeiro;
    if (!hd) c.falhas.push("a página não testou o herdeiro da baia de quem some andando");
    else {
      const esperado = ["x chegando", "x sentado", "x saindo", "w chegando", "w sentado"];
      const fases = hd.fases.filter((f) => f !== "vazia");
      if (fases.join() !== esperado.join()) c.falhas.push(`herdeiro da baia de quem some andando: a baia 0 passou por ${fases.join(" → ")} (esperado ${esperado.join(" → ")})`);
      if (hd.acesaFora.length) c.falhas.push(`herdeiro da baia de quem some andando: ${hd.acesaFora.join("; ")}`);
      // Sem dois andando ao mesmo tempo a menor distância é infinita (null no JSON).
      const menor = hd.menor ?? Infinity;
      if (hd.wSentouAntes || !(menor >= 2) || hd.andamNoFim) c.falhas.push(`herdeiro da baia de quem some andando: W ${hd.wSentouAntes ? "sentou" : "não sentou"} antes de X sair, menor distância entre dois que andam ${menor.toFixed(3)} (mínimo 2), ${hd.andamNoFim} andando no fim`);
    }
    // Quem some e volta (quarta conferência e uma sequência do sorteio): dois que andam a 2 ou mais, a baia
    // acesa só com alguém sentado, e no fim nenhum selo para trás, os mesmos sprites da sala montada do zero,
    // ninguém andando e quem está desenhado é quem está na última leitura, na baia dele.
    if (!c.fantasmaNoOff?.length) c.falhas.push("a página não testou passar para Off com alguém saindo");
    for (const f of c.fantasmaNoOff ?? []) {
      if (!f.andava) c.falhas.push(`Off com alguém saindo (${f.nome}): ninguém saía andando antes da troca, a prova não vale`);
      for (const [quando, x] of [["no Off", f.noOff], ["de volta ao Live", f.deVolta]]) {
        if (x.fantasmas) c.falhas.push(`Off com alguém saindo (${f.nome}), ${quando}: ${x.fantasmas} fantasma entre os atores`);
        if (x.fora.length) c.falhas.push(`Off com alguém saindo (${f.nome}), ${quando}: a malha desenha ${x.fora[0].naMalha} vértices de gente e os atores somam ${x.fora[0].dosAtores} (sala ${x.fora[0].sala})`);
      }
    }
    const eo = c.entrandoNoOff;
    if (!eo?.andava) c.falhas.push("Off com alguém entrando: ninguém entrava andando antes da troca, a prova não vale");
    else if (grupos.obra && (!(eo.obraAntes > 0) || !(eo.baiaAntes > 0 && eo.baiaAntes < 1))) c.falhas.push(`Off com alguém entrando: a baia não estava em obra antes da troca (${eo.obraAntes} obras, baia a ${eo.baiaAntes}), a prova não vale`);
    else if (grupos.obra && (eo.obraNoOff || eo.obraDesenhada || eo.baiaNoOff !== 1)) c.falhas.push(`Off com alguém entrando: a obra continuou no Off (${eo.obraNoOff} marcadas, ${eo.obraDesenhada} desenhadas, baia a ${eo.baiaNoOff}; esperado nenhuma e baia pronta)`);
    else if (eo.anda || eo.longe === null || eo.longe > 0.01 || eo.fora.length) c.falhas.push(`Off com alguém entrando: ${eo.anda ? "continuou andando" : `ficou a ${eo.longe} da baia`}${eo.fora.length ? ", e a malha não é a dos atores" : ""}`);
    if (!c.voltas?.length) c.falhas.push("a página não testou quem some e volta");
    for (const vt of c.voltas ?? []) {
      const onde = `quem some e volta (${vt.nome})`;
      const menor = vt.menor ?? Infinity;
      if (!(menor >= 2)) c.falhas.push(`${onde}: ${vt.par?.join(" e ")} andam a ${menor.toFixed(3)} um do outro aos ${vt.aos?.toFixed(2)} s (mínimo 2)`);
      if (vt.acesaFora.length) c.falhas.push(`${onde}: ${vt.acesaFora.join("; ")}`);
      if (vt.fantasmaDepois) c.falhas.push(`${onde}: voltou antes de o fantasma levantar e o fantasma continuou (${vt.fantasmaDepois}): a saída devia ser cancelada`);
      if (temSelo && !(vt.selosNoMeio > 0)) c.falhas.push(`${onde}: nenhum selo contado com gente andando (a conta de selos do fim não prova nada)`);
      if (vt.depois.selos !== 0 || vt.depois.todos !== vt.doZero.todos) c.falhas.push(`${onde}: no fim ${vt.depois.todos} sprites (${vt.depois.selos} selos), e a mesma sala montada do zero tem ${vt.doZero.todos} (${vt.doZero.selos} selos); antes da sequência eram ${vt.antes.todos}`);
      if (vt.andamNoFim.length || vt.andandoNaCena || vt.noFim.join() !== vt.esperado.join()) c.falhas.push(`${onde}, no fim: andam ${JSON.stringify(vt.andamNoFim)}, ${vt.andandoNaCena} caminhadas na cena, desenhados ${JSON.stringify(vt.noFim)} (esperado ${JSON.stringify(vt.esperado)})`);
    }
    // A fila de pedidos da praça (quando o pacote declara placas na fila).
    const fl = c.fila;
    if (temPlacas) {
      if (!fl) c.falhas.push("a página não mediu a fila de pedidos da praça");
      else {
        if (fl.pedidos > 0 && !fl.placas.length) c.falhas.push(`a fila tem ${fl.pedidos} pedidos e nenhuma placa na praça`);
        if (fl.placas.length > 1 && !fl.outras.some((o) => o.nome.startsWith("quem espera"))) c.falhas.push("a fila não diz onde fica quem espera");
        const cobertura = (a, b) => [Math.min(a[2], b[2]) - Math.max(a[0], b[0]), Math.min(a[3], b[3]) - Math.max(a[1], b[1])];
        for (let i = 0; i < fl.placas.length; i++) {
          const outras = [...fl.placas.slice(i + 1).map((p) => ({ nome: `a placa "${p.texto}"`, caixa: p.caixa })), ...fl.outras.map((o) => ({ nome: o.nome, caixa: o.caixa }))];
          for (const o of outras) {
            const [l, h] = cobertura(fl.placas[i].caixa, o.caixa);
            if (l > 0.5 && h > 0.5) c.falhas.push(`na fila da praça, a placa "${fl.placas[i].texto}" e ${o.nome} se cobrem na tela (${l.toFixed(1)} × ${h.toFixed(1)} px)`);
          }
        }
      }
    }
    // Nomes parecidos no andar inteiro (quando o pacote declara placas de 2 níveis).
    const pr = c.parecidas;
    if (temPlacas) {
      if (!pr?.length) c.falhas.push("a página não desenhou as salas de nomes parecidos");
      else {
        for (const p of pr) if (!p.texto) c.falhas.push(`a sala de nome parecido "${p.nome}" não teve o nome medido de longe`);
        const porTexto = new Map();
        for (const p of pr) if (p.texto) porTexto.set(`${p.leva}\n${aVista(p.texto)}`, [...(porTexto.get(`${p.leva}\n${aVista(p.texto)}`) ?? []), p.nome]);
        for (const [chave, quem] of porTexto) if (new Set(quem).size > 1) c.falhas.push(`de longe, ${[...new Set(quem)].map((n) => `"${n}"`).join(" e ")} desenham o mesmo texto "${chave.split("\n")[1]}"`);
        const comReserva = (p) => /^#+\d+(·|$)/.test(p.texto);
        for (const p of pr) if (p.texto && p.inteiro && p.texto !== p.pedido && !comReserva(p)) c.falhas.push(`de longe, a placa de "${p.nome}" devia mostrar "${p.pedido}" inteiro e mostrou "${p.texto}"`);
        const piso = Math.max(0.35, APERTO_DO_NOME_INTEIRO);
        for (const p of pr) if (p.texto && !(p.aperto >= piso)) c.falhas.push(`de longe, a placa de "${p.nome}" apertou "${p.texto}" a ${p.aperto} (piso ${piso})`);
        for (const nome of ["WWWWWWWWW", "ÆÆÆÆÆÆÆÆW", "ŒŒŒŒŒŒŒŒŒ"]) if (pr.some((p) => p.nome === nome && p.texto !== nome)) c.falhas.push(`de longe, "${nome}" (9 letras latinas largas) não saiu inteiro`);
        const letras = (t) => Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(String(t).normalize("NFC")), (x) => x.segment);
        for (const p of pr) {
          if (!p.texto) continue;
          const doNome = new Set(letras(p.nome));
          const alheias = letras(p.texto).filter((l) => !doNome.has(l) && !/^[…·#\d]$/.test(l));
          if (alheias.length) c.falhas.push(`de longe, a placa de "${p.nome}" mostra "${p.texto}", com letra que não é do nome dela: ${alheias.map((l) => `"${l}"`).join(" ")}`);
        }
        for (const p of pr) if (p.texto && /^#+\d+·…*$/.test(p.texto)) c.falhas.push(`de longe, a placa de "${p.nome}" ficou com a marca de reserva e mais nada do nome: "${p.texto}"`);
        for (const p of pr) if (p.texto !== null && !aVista(p.texto ?? "").trim()) c.falhas.push(`de longe, a placa da sala de nome ${JSON.stringify(p.nome)} ficou em branco`);
        if (!pr.some(comReserva)) c.falhas.push("nenhuma placa de longe precisou da marca de reserva: as letras muito largas não foram desenhadas");
        for (const p of pr) if (p.texto && /…{2,}/.test(p.texto) && !/…{2,}/.test(p.nome)) c.falhas.push(`de longe, a placa de "${p.nome}" dobrou as reticências: "${p.texto}"`);
        if (!pr.some((p) => p.inteiro)) c.falhas.push("nenhum nome parecido foi marcado para sair inteiro na placa");
        for (const p of pr) if (p.texto && /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(p.texto)) c.falhas.push(`de longe, a placa de "${p.nome}" desenhou meio emoji`);
        if (new Set(pr.map((p) => p.leva)).size < 4) c.falhas.push("a página não desenhou as quatro levas de nomes parecidos");
      }
    }
    if (!c.porAndar?.length) c.falhas.push("a página não comparou a cena juntada com a solta");
    for (const a of c.porAndar ?? []) {
      for (const t of a.naTroca ?? []) {
        if (temPlacas && t.letreirosAvulsos !== 1) c.falhas.push(`andar ${a.nome}, troca na fase ${t.fase}: ${t.letreirosAvulsos} letreiros avulsos (esperado 1)`);
        if (t.mudados / t.blocos > LIMITE_DE_BLOCOS_MUDADOS || t.maior > LIMITE_DA_MAIOR_DIFERENCA) c.falhas.push(`o letreiro avulso da troca não bate com o da prova do estilo no andar ${a.nome}, fase ${t.fase}: ${t.mudados} blocos, maior diferença ${t.maior}`);
      }
      if (!a.naTroca) c.falhas.push(`andar ${a.nome}: a troca de modelo não foi comparada`);
      const k = a.comparacao;
      if (k.mudados / k.blocos > LIMITE_DE_BLOCOS_MUDADOS || k.maior > LIMITE_DA_MAIOR_DIFERENCA) c.falhas.push(`juntar as placas mudou o desenho do andar ${a.nome}: ${k.mudados} de ${k.blocos} blocos (limite ${Math.floor(k.blocos * LIMITE_DE_BLOCOS_MUDADOS)}), maior diferença ${k.maior} (limite ${LIMITE_DA_MAIOR_DIFERENCA})`);
    }
  }
}
writeFileSync(join(saidas, `${nome}.json`), JSON.stringify({ ...c, png, bytes }, null, 2));
const pico = c.maior ?? m;
const andaresMedidos = (c.porAndar ?? []).map((a) => `${a.nome} ${a.salas} salas ${a.chamadas} chamadas ${a.triangulos} triângulos ${a.comparacao.mudados} blocos mudados (maior ${a.comparacao.maior}), na troca ${(a.naTroca ?? []).map((t) => `${t.mudados} (maior ${t.maior})`).join(" e ")}`).join("; ");
const trocaEmTexto = c.troca ? `; troca de modelo: ${c.troca.montagens} montagens em ${c.troca.quadros} quadros, ${c.troca.chamadasNoMeio} chamadas` : "";
const menor = (linhas, f) => (linhas.length ? Math.min(...linhas.filter(f).map((l) => Math.min(l.cap, l.medido))) : null);
const perto = Object.values(c.legivel?.salas ?? {}).flat();
const legivelEmTexto = c.legivel ? `; placa de perto: menor linha ${menor(perto, (l) => l.linha !== "sinal")} px; andar inteiro: menor nome ${menor(c.legivel.andar, (l) => l.linha === "nome")} px, menor sinal ${menor(c.legivel.andar, (l) => l.linha === "sinal")} px` : "";
const cliqueEmTexto = c.clique?.length ? `; clique no monitor: ${c.clique.filter((k) => k.ponto && k.noMonitor.abertas.join() === k.sala).length} de ${c.clique.length} acertos, ${c.clique.filter((k) => !k.fora.abertas.length && k.fora.focou === k.sala).length} cliques fora só focaram` : "";
const pesoCheioEmTexto = c.pesoNoAndarCheio?.medidas?.length ? `; com a sala escolhida no andar de ${c.pesoNoAndarCheio.salas} salas: até ${Math.max(...c.pesoNoAndarCheio.medidas.map((x) => x.chamadas))} chamadas e ${Math.max(...c.pesoNoAndarCheio.medidas.map((x) => x.triangulos))} triângulos` : "";
const voltasEmTexto = c.voltas?.length ? `; quem some e volta: ${c.voltas.map((x) => `${x.nome} (menor distância ${x.menor === null ? "—" : x.menor.toFixed(2)}, ${x.depois.selos} selos no fim)`).join(", ")}` : "";
const resumo = m ? `no quadro mais pesado ${pico.maiorChamadas} chamadas e ${pico.maiorTriangulos} triângulos; ${m.quadros - c.depoisDeDesenhar.quadros} quadros com a cena parada; ${andaresMedidos || `${m.salas} salas`}${trocaEmTexto}${legivelEmTexto}${cliqueEmTexto}${pesoCheioEmTexto}${voltasEmTexto}` : "sem medidas";
if (c.falhas.length) {
  console.log(`REPROVADO app/${nome}: ${resumo}`);
  for (const f of c.falhas) console.log(`  - ${String(f).slice(0, 600)}`);
  process.exit(1);
}
console.log(`ok app/${nome}: ${resumo}`);
