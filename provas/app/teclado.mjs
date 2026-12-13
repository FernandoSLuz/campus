#!/usr/bin/env node
// Prova do teclado (marco 4, decisão 7 do contrato): do campus à sala e de volta só por teclado, com teclas de
// verdade (eventos de tecla do protocolo de depuração), sem janela e em GL de software.
//
// O que se espera vem do servidor (/mundo) e das frases da lista (nucleo/texto.js), calculado aqui, nunca do
// que a página desenhou: um item que falte na página falta só de um lado e reprova.
//   1. Tab (e Shift+Tab) chega a cada controle: o topo, o canvas, os andares acima do desenho e, na lista, cada
//      prédio, andar, sala, botão "Screen", linha do sensor com sala, quem atravessa a ponte e cada arquivo;
//      em cada parada o foco é visível (contorno de :focus-visible, dentro da tela).
//   2. As setas da lista andam por todos os itens, na ordem, e no fim a tecla segue para o navegador.
//   3. Os níveis pela lista: em cada prédio, Enter vai ao primeiro andar dele (a cena mostra o andar), seta para
//      baixo chega à sala (a cena vai à sala), Esc volta ao andar e Esc volta ao prédio (a cena vai ao campus).
//      A região viva diz o nível e o nome do objeto a cada passo.
//   4. N leva ao próximo pedido, dando a volta. A lista refeita por um mundo novo devolve o foco ao mesmo prédio,
//      andar ou arquivo, e o arquivo aberto continua aberto. Espaço na chave "Light mode" troca o modo leve.
//   5. O espelho das cenas 1 e 5: num mundo do roteiro (segundo 15 e 40 da volta), quem atravessa a ponte e o
//      prédio em atualização aparecem na lista e são alcançáveis.
//   6. O canvas: Esc sobe ao campus; as setas chegam a todo prédio; Enter entra; as setas chegam a toda sala
//      dos andares do prédio (e trocam de andar); Enter vai à sala, Esc sobe ao andar e ao campus. A região viva
//      diz o nível e o nome. (Para explorar a partir de um prédio ou sala já alcançado pelas setas, a prova
//      volta a ele pela API da cena; só conta como alcançado o que uma seta alcançou.)
// Uso: node provas/app/teclado.mjs [real|campus] [--so-lista]   (atrás de flock /var/tmp/campus-navegador.lock)
// Grava provas/app/saidas/teclado-<forma>.json; sai com 1 se algum passo reprovar.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { ler, partida } from "../../adaptadores/contrato.js";
import { adaptadoresDemo } from "../../adaptadores/demo/gerador.js";
import { compor, noAndar } from "../../nucleo/mundo.js";
import { criarLivro } from "../../nucleo/registro.js";
import { lista as emTexto } from "../../nucleo/texto.js";
import { T } from "../../nucleo/textos.js";
import { abrirNavegador } from "./navegador.mjs";
import { lerOpcaoPacote } from "./pacote.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { pacote, resto, sufixo } = lerOpcaoPacote();
const forma = resto.find((x) => !x.startsWith("--")) ?? "real";
// --so-lista: pula o passo 6 (o canvas, o mais demorado), para rodar só a parte da lista.
const soLista = resto.includes("--so-lista");
const AGORA = Date.UTC(2026, 0, 15, 15);
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const falhas = [];
const saida = { forma, passos: {} };
const falhar = (texto) => falhas.push(texto);

const CODIGOS = { Tab: 9, Enter: 13, Escape: 27, " ": 32, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, n: 78 };
const BANDEIRAS = ["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"];
const nav = await abrirNavegador({ forma, pacote, agora: AGORA, caminho: "/?movimento=parado", bandeiras: BANDEIRAS });

/** Uma tecla de verdade: rawKeyDown, char (Enter e letras) e keyUp, com Shift quando pedido. */
async function tecla(key, { shift = false } = {}) {
  const comum = { key, code: key === "n" ? "KeyN" : key === " " ? "Space" : key, windowsVirtualKeyCode: CODIGOS[key], nativeVirtualKeyCode: CODIGOS[key], modifiers: shift ? 8 : 0 };
  await nav.enviar("Input.dispatchKeyEvent", { type: "rawKeyDown", ...comum });
  if (key === "Enter") await nav.enviar("Input.dispatchKeyEvent", { type: "char", ...comum, text: "\r" });
  if (key === "n" || key === " ") await nav.enviar("Input.dispatchKeyEvent", { type: "char", ...comum, text: key });
  await nav.enviar("Input.dispatchKeyEvent", { type: "keyUp", ...comum });
}

/** Quem tem o foco: a chave do item da lista (ou o id do controle) e se o foco se vê. */
const ATIVO = `(() => {
  const a = document.activeElement;
  if (!a || a === document.body) return { chave: null };
  const cs = getComputedStyle(a);
  const r = a.getBoundingClientRect();
  const lateral = a.closest(".lateral")?.getBoundingClientRect();
  const dentro = r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth && (!lateral || (r.bottom > lateral.top && r.top < lateral.bottom));
  const chave = a.dataset.chave ?? (a.id ? "#" + a.id : a.dataset.andar ? "andares:" + a.dataset.andar : a.name ? "name:" + a.name : a.tagName.toLowerCase() + ":" + (a.textContent ?? "").trim().slice(0, 30));
  return { chave, nav: a.dataset.nav ?? null, visivel: a.matches(":focus-visible") && cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 1 && dentro, contorno: cs.outlineStyle + " " + cs.outlineWidth, dentro };
})()`;
const ativo = () => nav.avaliar(ATIVO);
/**
 * O que a região viva disse por último. A página espera 150 ms para juntar setas seguidas, e com a cena
 * ocupada (deslize em GL de software) o relógio da página atrasa: espera até 3 s a frase com as partes
 * pedidas (o nível e o nome) e devolve a última lida, que reprova se não as tiver.
 */
const anuncio = async (...partes) => {
  const ler = () => nav.avaliar(`({ texto: document.getElementById("anuncio").textContent, nivel: document.getElementById("anuncio").dataset.nivel ?? null })`);
  await espera(260);
  let x = await ler();
  for (let t = 0; t < 3000 && partes.length && !contem(x.texto, ...partes); t += 100) {
    await espera(100);
    x = await ler();
  }
  return x;
};
const nivelDaCena = () => nav.avaliar("window.campus.cena ? window.campus.cena.nivel() : null");
const estado = () => nav.avaliar("({ andar: window.campus.estado.andar, atual: window.campus.estado.atual })");
/** Espera a cena chegar a um nível (o deslize da câmera leva uns 420 ms). */
async function esperarNivel(nivel, ms = 4000) {
  for (let t = 0; t < ms; t += 100) {
    const n = await nivelDaCena();
    if (n?.nivel === nivel) return n;
    await espera(100);
  }
  return nivelDaCena();
}
const contem = (texto, ...partes) => partes.every((p) => String(texto ?? "").includes(p));

/** O que se espera alcançar, calculado do /mundo e das frases da lista. */
function esperado(mundo) {
  const t = emTexto(mundo);
  const chaves = [];
  for (const f of t.fila) chaves.push(`fila:sala:${f.sala}`, `fila:tela:${f.sala}`);
  for (const v of t.visitantes) if (v.sala) chaves.push(`visitas:sensor:${v.id}`);
  for (const p of t.campus) chaves.push(`predio:${p.id}`);
  for (const x of t.passagens) chaves.push(`passagens:sala:${x.sala}`, `passagens:tela:${x.sala}`);
  for (const a of t.ambientes)
    for (const p of a.projetos) {
      if (p.salas.length) chaves.push(`andar:${p.id}`);
      for (const s of p.salas) chaves.push(`andar:sala:${s.id}`, `andar:tela:${s.id}`);
      for (const x of p.prs) if (x.sala) chaves.push(`doca:sensor:${x.id}`);
      for (const x of p.agenda) if (x.sala) chaves.push(`maquinas:sensor:${x.id}`);
      if (p.arquivo.total) chaves.push(`arquivo:${p.id}`);
    }
  // As setas andam pelos itens (sem os botões "Screen"), na ordem da lista.
  const setas = chaves.filter((c) => !c.includes(":tela:"));
  return { t, chaves, setas };
}

/** Um mundo da demonstração com as cenas do campus, no segundo `s` da volta (o que o servidor `--demo` mostraria). */
async function mundoDoRoteiro(s) {
  const { fonte, adaptadores } = adaptadoresDemo({ forma, agora: AGORA, comOTempo: true, cenasDoCampus: true });
  const fontes = await partida(adaptadores, fonte);
  const lido = await ler(adaptadores, fonte, fontes, { agora: AGORA + s * 1000 });
  return compor(lido.pedacos, { livro: criarLivro(), agora: AGORA, fontes: lido.fontes });
}

/** Tab do começo da página até dar a volta: as paradas, na ordem. Confere o foco visível em cada uma. */
async function voltaDoTab({ shift = false, teto = 4000 } = {}) {
  await nav.avaliar("document.activeElement?.blur(); window.focus(); true");
  const paradas = [];
  const invisiveis = [];
  for (let i = 0; i < teto; i++) {
    await tecla("Tab", { shift });
    const a = await ativo();
    if (!a.chave) {
      if (paradas.length) break;
      continue;
    }
    if (paradas.length && a.chave === paradas[0]) break;
    paradas.push(a.chave);
    if (!a.visivel) invisiveis.push(`${a.chave} (${a.contorno}, ${a.dentro ? "na tela" : "fora da tela"})`);
  }
  return { paradas, invisiveis };
}

try {
  await nav.esperarPor("window.campus?.estado?.mundo && document.querySelector('#lista h2')", 30000);
  await nav.esperarPor("window.campus.cena === null || window.campus.cena?.medidas?.().salas > 0", 30000);
  const mundo = await (await fetch(`http://127.0.0.1:${nav.porta}/mundo`)).json();
  const { t, chaves, setas } = esperado(mundo);
  saida.esperado = { chaves: chaves.length, predios: t.campus.length, setas: setas.length };

  // --- 1. Tab chega a cada controle, com o foco visível ------------------------------------------------
  const temCena0 = await nav.avaliar("Boolean(window.campus.cena)");
  const controles = ["#tela", "#leve", "name:movimento", ...(temCena0 && mundo.ambientes.length ? ["#voltar-campus"] : []), ...(mundo.fila.length ? ["#proximo"] : [])];
  if (temCena0) for (const nome of ["esquerda", "orientar", "direita", "mais", "menos", "enquadrar", "lista"]) controles.push("#camera-" + nome);
  const ida = await voltaDoTab();
  const volta = await voltaDoTab({ shift: true });
  saida.passos.tab = { paradas: ida.paradas.length, voltaComShift: volta.paradas.length };
  const vistas = new Set(ida.paradas);
  const faltam = [...controles, ...chaves].filter((c) => !vistas.has(c));
  if (faltam.length) falhar(`Tab não chega a ${faltam.length} controles: ${faltam.slice(0, 8).join(", ")}${faltam.length > 8 ? "…" : ""}`);
  if (ida.invisiveis.length) falhar(`foco sem contorno visível em ${ida.invisiveis.length} paradas: ${ida.invisiveis.slice(0, 5).join("; ")}`);
  const semVolta = [...vistas].filter((c) => !volta.paradas.includes(c));
  if (semVolta.length) falhar(`Shift+Tab não volta a ${semVolta.length} paradas: ${semVolta.slice(0, 5).join(", ")}`);
  const andaresNoTopo = await nav.avaliar(`[...document.querySelectorAll("#andares:not([hidden]) button[data-andar]")].map((b) => "andares:" + b.dataset.andar)`);
  const andaresFaltando = andaresNoTopo.filter((c) => !vistas.has(c));
  if (andaresFaltando.length) falhar(`Tab não chega aos andares acima do desenho: ${andaresFaltando.join(", ")}`);

  // --- 2. As setas da lista andam por todos os itens, na ordem ----------------------------------------
  await nav.avaliar(`document.querySelector('#lista [data-nav]').focus(); true`);
  const andadas = [(await ativo()).chave];
  for (let i = 0; i < setas.length + 5; i++) {
    await tecla("ArrowDown");
    const a = (await ativo()).chave;
    if (a === andadas.at(-1)) break;
    andadas.push(a);
  }
  saida.passos.setas = { andadas: andadas.length, esperadas: setas.length };
  if (JSON.stringify(andadas) !== JSON.stringify(setas)) {
    const fora = setas.filter((c) => !andadas.includes(c));
    const sobra = andadas.filter((c) => !setas.includes(c));
    falhar(`as setas da lista não andam pelos itens na ordem: ${andadas.length} de ${setas.length}; faltam ${fora.slice(0, 5).join(", ")}${sobra.length ? `; a mais: ${sobra.slice(0, 5).join(", ")}` : ""}`);
  }
  // No último item a seta para baixo não é da lista: o navegador a recebe (a página não a consome).
  const consumida = await nav.avaliar(`(() => { const e = new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }); document.activeElement.dispatchEvent(e); return e.defaultPrevented; })()`);
  if (consumida) falhar("no último item a seta para baixo foi consumida pela lista (devia seguir para o navegador e rolar)");
  for (let i = 0; i < 3; i++) await tecla("ArrowUp");
  if ((await ativo()).chave !== setas.at(-4)) falhar(`seta para cima não volta (${(await ativo()).chave}, esperado ${setas.at(-4)})`);

  // --- 3. Os níveis pela lista: prédio → andar → sala → andar → prédio ---------------------------------
  const niveis = [];
  await nav.avaliar(`document.querySelector('#lista [data-chave="predio:${t.campus[0].id}"]').focus(); true`);
  for (const [i, p] of t.campus.entries()) {
    const registro = { predio: p.id };
    niveis.push(registro);
    const a0 = await ativo();
    if (a0.chave !== `predio:${p.id}`) {
      falhar(`seta para baixo do prédio anterior não chega ao prédio ${p.id} (foco em ${a0.chave})`);
      await nav.avaliar(`document.querySelector('#lista [data-chave="predio:${p.id}"]').focus(); true`);
    }
    const nomeDoPredio = mundo.ambientes.find((a) => a.id === p.id).nome;
    let an = await anuncio(T.campus.nivel.predio, nomeDoPredio);
    if (!contem(an.texto, T.campus.nivel.predio, nomeDoPredio) || an.nivel !== "campus") falhar(`foco no prédio ${p.id}: a região viva diz "${an.texto}" (${an.nivel})`);
    const andaresDele = t.ambientes.find((a) => a.id === p.id).projetos.filter((x) => x.salas.length);
    await tecla("Enter");
    const n1 = await esperarNivel("predio");
    registro.cenaAoEntrar = n1?.nivel ?? null;
    if (n1 && n1.nivel !== "predio") falhar(`Enter no prédio ${p.id}: a cena ficou em ${n1.nivel}`);
    if (!andaresDele.length) {
      an = await anuncio(nomeDoPredio);
      if (!contem(an.texto, nomeDoPredio)) falhar(`Enter no prédio sem andar ${p.id}: a região viva diz "${an.texto}"`);
    } else {
      const andar = andaresDele[0];
      const a1 = await ativo();
      an = await anuncio(T.campus.nivel.andar, mundo.projetos.find((x) => x.id === andar.id).nome);
      const nomeDoAndar = mundo.projetos.find((x) => x.id === andar.id).nome;
      if (a1.chave !== `andar:${andar.id}`) falhar(`Enter no prédio ${p.id} não leva ao andar ${andar.id} (foco em ${a1.chave})`);
      if (!contem(an.texto, T.campus.nivel.andar, nomeDoAndar) || an.nivel !== "predio") falhar(`andar ${andar.id}: a região viva diz "${an.texto}" (${an.nivel})`);
      if ((await estado()).andar !== andar.id) falhar(`Enter no prédio ${p.id}: a página mostra o andar ${(await estado()).andar}, não ${andar.id}`);
      await tecla("ArrowDown");
      const sala = andar.salas[0];
      const a2 = await ativo();
      an = await anuncio(T.campus.nivel.sala, sala.nome);
      const n2 = await esperarNivel("sala");
      registro.cenaNaSala = n2?.nivel ?? null;
      if (a2.chave !== `andar:sala:${sala.id}`) falhar(`seta para baixo do andar ${andar.id} não chega à sala ${sala.id} (foco em ${a2.chave})`);
      if (!contem(an.texto, T.campus.nivel.sala, sala.nome) || an.nivel !== "sala") falhar(`sala ${sala.id}: a região viva diz "${an.texto}" (${an.nivel})`);
      if (n2 && n2.nivel !== "sala") falhar(`foco na sala ${sala.id}: a cena ficou em ${n2.nivel}`);
      await tecla("Escape");
      const a3 = await ativo();
      an = await anuncio(T.campus.nivel.andar, nomeDoAndar);
      const n3 = await esperarNivel("predio");
      if (a3.chave !== `andar:${andar.id}`) falhar(`Esc na sala ${sala.id} não volta ao andar (foco em ${a3.chave})`);
      if (!contem(an.texto, T.campus.nivel.andar, nomeDoAndar)) falhar(`Esc na sala: a região viva diz "${an.texto}"`);
      if (n3 && n3.nivel !== "predio") falhar(`Esc na sala ${sala.id}: a cena ficou em ${n3.nivel}`);
      await tecla("Escape");
      const a4 = await ativo();
      an = await anuncio(T.campus.titulo, nomeDoPredio);
      const n4 = await esperarNivel("campus");
      registro.cenaAoSair = n4?.nivel ?? null;
      if (a4.chave !== `predio:${p.id}`) falhar(`Esc no andar ${andar.id} não volta ao prédio ${p.id} (foco em ${a4.chave})`);
      if (!contem(an.texto, T.campus.titulo, nomeDoPredio) || an.nivel !== "campus") falhar(`Esc no andar: a região viva diz "${an.texto}" (${an.nivel})`);
      if (n4 && n4.nivel !== "campus") falhar(`Esc no andar ${andar.id}: a cena ficou em ${n4.nivel}`);
      // Esc no prédio: não há nível acima na lista; a tecla segue adiante (não é consumida).
      const esc = await nav.avaliar(`(() => { const e = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }); document.activeElement.dispatchEvent(e); return e.defaultPrevented; })()`);
      if (esc) falhar(`Esc no prédio ${p.id} foi consumido sem nível acima`);
    }
    if (i < t.campus.length - 1) await tecla("ArrowDown");
  }
  saida.passos.niveis = niveis;
  // O arquivo: Esc do resumo do arquivo sobe ao andar (ou ao prédio, se o andar só tem arquivo); Enter abre a lista.
  const comArquivo = t.ambientes.flatMap((a) => a.projetos.filter((p) => p.arquivo.total).map((p) => ({ a, p })));
  if (comArquivo.length) {
    const { a, p } = comArquivo[0];
    await nav.avaliar(`document.querySelector('#lista [data-chave="arquivo:${p.id}"]').focus(); true`);
    let an = await anuncio(p.arquivo.texto);
    if (!contem(an.texto, p.arquivo.texto)) falhar(`foco no arquivo de ${p.id}: a região viva diz "${an.texto}"`);
    await tecla("Enter");
    const aberto = await nav.avaliar(`document.querySelector('#lista details[data-arquivo="${p.id}"]').open && document.querySelectorAll('#lista details[data-arquivo="${p.id}"] li[data-arquivada]').length`);
    if (aberto !== p.arquivo.salas.length) falhar(`Enter no arquivo de ${p.id} não mostra as ${p.arquivo.salas.length} salas (mostra ${aberto})`);
    await tecla("Escape");
    const pai = p.salas.length ? `andar:${p.id}` : `predio:${a.id}`;
    if ((await ativo()).chave !== pai) falhar(`Esc no arquivo de ${p.id} não sobe a ${pai} (foco em ${(await ativo()).chave})`);
    saida.passos.arquivo = { projeto: p.id, salas: aberto };
  }

  // --- 4. N leva ao próximo pedido, dando a volta ------------------------------------------------------
  if (mundo.fila.length) {
    await nav.avaliar(`document.querySelector('#lista [data-chave="predio:${t.campus[0].id}"]').focus(); true`);
    const vistosN = [];
    for (let i = 0; i <= mundo.fila.length; i++) {
      await tecla("n");
      await espera(150);
      vistosN.push({ atual: (await estado()).atual, foco: (await ativo()).chave });
    }
    const filaIds = mundo.fila.map((f) => f.sala);
    const esperadoN = [...filaIds, filaIds[0]];
    saida.passos.n = vistosN.map((x) => x.atual);
    if (JSON.stringify(vistosN.map((x) => x.atual)) !== JSON.stringify(esperadoN)) falhar(`N não anda pela fila: ${JSON.stringify(vistosN.map((x) => x.atual))}, esperado ${JSON.stringify(esperadoN)}`);
    for (const x of vistosN) if (x.foco !== `fila:sala:${x.atual}`) falhar(`N: o foco não foi à linha do pedido ${x.atual} na sua mesa (foco em ${x.foco})`);
  }

  // --- 4b. A lista refeita (mundo novo) devolve o foco ao mesmo item, e o arquivo aberto continua aberto ---
  {
    const mundos = [await mundoDoRoteiro(15), await mundoDoRoteiro(40)];
    const primeiroAndar = t.ambientes.flatMap((a) => a.projetos).find((p) => p.salas.length);
    const arquivado = t.ambientes.flatMap((a) => a.projetos).find((p) => p.arquivo.total);
    const alvos = [`predio:${t.campus.at(-1).id}`, `andar:${primeiroAndar.id}`, ...(arquivado ? [`arquivo:${arquivado.id}`] : [])];
    const devolvidos = [];
    for (const [i, chave] of alvos.entries()) {
      await nav.avaliar(`document.querySelector('#lista [data-chave="${chave}"]').focus(); true`);
      // O arquivo pode ter ficado aberto do passo 3: Enter só se está fechado.
      if (chave.startsWith("arquivo:") && !(await nav.avaliar(`document.querySelector('#lista details[data-arquivo="${chave.slice(8)}"]').open`))) await tecla("Enter");
      // Marca a lista de agora: depois do mundo novo, a marca tem de ter sumido (a lista foi refeita).
      await nav.avaliar(`document.querySelector("#lista h2").dataset.velha = "1"; true`);
      await nav.avaliar(`window.campus.receber({ mundo: ${JSON.stringify(mundos[i % 2])}, mudancas: [{ tipo: "tudo" }] }); true`);
      await espera(200);
      const r = await nav.avaliar(`({ refeita: !document.querySelector("#lista h2").dataset.velha, chave: document.activeElement?.dataset?.chave ?? null, aberto: document.querySelector('#lista details[data-arquivo="${chave.slice(8)}"]')?.open ?? null })`);
      devolvidos.push({ chave, ...r });
      if (!r.refeita) falhar(`foco na volta da lista (${chave}): o mundo novo não refez a lista, a prova não vale`);
      else if (r.chave !== chave) falhar(`a lista refeita não devolve o foco a ${chave} (foco em ${r.chave})`);
      if (chave.startsWith("arquivo:") && r.aberto !== true) falhar(`a lista refeita fechou o arquivo aberto de ${chave.slice(8)}`);
    }
    saida.passos.devolveFoco = devolvidos;
    await nav.avaliar(`window.campus.receber({ mundo: ${JSON.stringify(mundo)}, mudancas: [{ tipo: "tudo" }] }); true`);
    await espera(200);
  }

  // --- 4c. A chave do modo leve no topo: Espaço troca o modo da cena (e volta) ----------------------------
  if (await nav.avaliar("Boolean(window.campus.cena?.leve)")) {
    await nav.avaliar(`document.getElementById("leve").focus(); true`);
    const antes = await nav.avaliar("window.campus.cena.leve()");
    await tecla(" ");
    await espera(150);
    const depois = await nav.avaliar(`({ cena: window.campus.cena.leve(), chave: document.getElementById("leve").checked, guardado: localStorage.getItem("campus.leve") })`);
    if (depois.cena === antes || depois.chave !== depois.cena || depois.guardado !== (depois.cena ? "1" : "0")) falhar(`Espaço na chave "Light mode" não troca o modo leve da cena (antes ${antes}, depois ${JSON.stringify(depois)})`);
    await tecla(" ");
    await espera(150);
    if ((await nav.avaliar("window.campus.cena.leve()")) !== antes) falhar("Espaço de novo na chave \"Light mode\" não volta o modo leve");
    saida.passos.leve = { antes, depois };
  }

  // --- 4d. Bordas da conferência do marco 4 (botão voltar ao campus, #onde, N em leve/rádios, foco sem andar,
  //         retorno ao canvas, Esc em Screen, mundo só com arquivadas) --------------------------------------
  {
    const bordas = {};
    // 1 + 4: botão de voltar ao campus (mouse/toque) e #onde atualizado no campus e em prédio remoto sem andar.
    if (await nav.avaliar("Boolean(window.campus.cena)")) {
      await nav.avaliar(`document.getElementById("voltar-campus")?.click(); true`);
      const nc = await esperarNivel("campus");
      const ondeCampus = await nav.avaliar(`document.getElementById("onde").textContent`);
      const botaoDesligado = await nav.avaliar(`document.getElementById("voltar-campus")?.disabled ?? null`);
      const focoDepois = (await ativo()).chave;
      bordas.voltarCampus = { nivel: nc?.nivel, ondeCampus, botaoDesligado, focoDepois };
      if (nc?.nivel !== "campus") falhar(`botão voltar ao campus não leva ao nível campus (${nc?.nivel})`);
      if (ondeCampus !== T.campus.anuncioCampus(mundo.ambientes.length)) falhar(`#onde no campus diz "${ondeCampus}", esperado "${T.campus.anuncioCampus(mundo.ambientes.length)}"`);
      if (botaoDesligado !== true) falhar(`botão voltar ao campus devia ficar desabilitado já no campus (${botaoDesligado})`);
      if (focoDepois === null) falhar("clicar no botão voltar ao campus deixou o foco cair no body");

      // Prédio remoto sem conversas lidas: #onde mostra o nome dele e #anuncio sai com nível "predio".
      const mSemLidas = structuredClone(mundo);
      const remoto = mSemLidas.ambientes.find((a) => !a.local);
      if (remoto) {
        remoto.conversasLidas = false;
        mSemLidas.projetos = mSemLidas.projetos.filter((p) => p.ambiente !== remoto.id);
        mSemLidas.salas = mSemLidas.salas.filter((s) => s.ambiente !== remoto.id);
        await nav.avaliar(`window.campus.receber({ mundo: ${JSON.stringify(mSemLidas)}, mudancas: [{ tipo: "tudo" }] }); true`);
        await espera(200);
        await nav.avaliar(`document.querySelector('#lista button[data-predio="${remoto.id}"]').click(); true`);
        await esperarNivel("predio");
        const anRemoto = await anuncio(remoto.nome);
        const ondeRemoto = await nav.avaliar(`document.getElementById("onde").textContent`);
        bordas.predioRemoto = { ondeRemoto, anRemoto };
        if (ondeRemoto !== remoto.nome) falhar(`#onde no prédio remoto sem andar diz "${ondeRemoto}", esperado "${remoto.nome}"`);
        if (anRemoto.nivel !== "predio") falhar(`entrar em prédio remoto sem andar anunciou nível "${anRemoto.nivel}" (esperado "predio")`);
        await nav.avaliar(`window.campus.receber({ mundo: ${JSON.stringify(mundo)}, mudancas: [{ tipo: "tudo" }] }); true`);
        await espera(200);
      }

      // 7c: voltar o foco ao canvas (mantendo v.foco no prédio atual) reanuncia em #anuncio mesmo depois de a lista sobrescrevê-lo.
      await nav.avaliar(`window.campus.cena.irPara({ nivel: "campus" }); document.getElementById("tela").focus(); true`);
      await esperarNivel("campus");
      const focoCanvasId = (await nivelDaCena())?.foco?.id;
      const focoCanvasPredio = mundo.ambientes.find((a) => a.id === focoCanvasId);
      const outroPredio = mundo.ambientes.find((a) => a.id !== focoCanvasId);
      if (focoCanvasPredio && outroPredio) {
        await anuncio(T.campus.titulo, focoCanvasPredio.nome);
        await nav.avaliar(`document.querySelector('#lista [data-chave="predio:${outroPredio.id}"]').focus(); true`);
        await anuncio(outroPredio.nome);
        await nav.avaliar(`document.getElementById("tela").focus(); true`);
        const anVolta = await anuncio(T.campus.titulo, focoCanvasPredio.nome);
        bordas.voltaCanvas = anVolta;
        if (!contem(anVolta.texto, T.campus.titulo, focoCanvasPredio.nome) || anVolta.nivel !== "campus") falhar(`voltar o foco ao canvas não reanunciou em #anuncio: "${anVolta.texto}" (${anVolta.nivel})`);
      }
    }

    // 7a: tecla N funciona mesmo com o foco em #leve ou nos rádios de movimento.
    if (mundo.fila.length >= 2) {
      const testadosN = [];
      for (const sel of ["#leve", 'input[name="movimento"]:checked']) {
        await nav.avaliar(`document.querySelector(${JSON.stringify(sel)}).focus(); true`);
        const antesN = (await estado()).atual;
        await tecla("n");
        await espera(150);
        const depoisN = (await estado()).atual;
        testadosN.push({ sel, antesN, depoisN });
        if (!depoisN || depoisN === antesN) falhar(`tecla N bloqueada com foco em ${sel} (atual ficou em ${depoisN})`);
      }
      bordas.nEmControles = testadosN;
    }

    // 7d: Esc no botão Screen foca a sala dela (não pula direto para o andar).
    const primeiraSala = t.ambientes.flatMap((a) => a.projetos).find((p) => p.salas.length)?.salas[0];
    if (primeiraSala) {
      await nav.avaliar(`document.querySelector('#lista [data-chave="andar:tela:${primeiraSala.id}"]').focus(); true`);
      await tecla("Escape");
      await espera(150);
      const focoEsc = (await ativo()).chave;
      bordas.escScreen = focoEsc;
      if (focoEsc !== `andar:sala:${primeiraSala.id}`) falhar(`Esc no botão Screen foi para ${focoEsc} (esperado andar:sala:${primeiraSala.id})`);
    }

    // 7b: foco não cai em document.body quando a sala e o andar dela somem juntos.
    const andarSumindo = t.ambientes.flatMap((a) => a.projetos.filter((p) => p.salas.length).map((p) => ({ a, p })))[0];
    if (andarSumindo) {
      const s0 = andarSumindo.p.salas[0];
      await nav.avaliar(`document.querySelector('#lista [data-chave="andar:sala:${s0.id}"]').focus(); true`);
      const mSemAndar = structuredClone(mundo);
      mSemAndar.salas = mSemAndar.salas.filter((s) => s.projeto !== andarSumindo.p.id);
      for (const p of mSemAndar.projetos) if (p.id === andarSumindo.p.id) p.salas = 0;
      mSemAndar.fila = mSemAndar.fila.filter((f) => mSemAndar.salas.some((s) => s.id === f.sala));
      await nav.avaliar(`window.campus.receber({ mundo: ${JSON.stringify(mSemAndar)}, mudancas: [{ tipo: "tudo" }] }); true`);
      await espera(200);
      const focoSemAndar = (await ativo()).chave;
      bordas.focoSemAndar = focoSemAndar;
      if (focoSemAndar !== `predio:${andarSumindo.a.id}`) falhar(`quando sala e andar somem juntos, o foco foi para ${focoSemAndar} (esperado predio:${andarSumindo.a.id})`);
      await nav.avaliar(`window.campus.receber({ mundo: ${JSON.stringify(mundo)}, mudancas: [{ tipo: "tudo" }] }); true`);
      await espera(200);
    }

    // 8: mundo só com salas arquivadas (0 vivas, >0 arquivadas) exibe o aviso "No open threads".
    const mSoArquivo = structuredClone(mundo);
    mSoArquivo.salas = mSoArquivo.salas.slice(0, 3).map((s) => ({ ...s, arquivada: true, estado: "encerrada", vaga: null, pedido: null }));
    for (const p of mSoArquivo.projetos) p.salas = 0;
    mSoArquivo.fila = [];
    await nav.avaliar(`window.campus.receber({ mundo: ${JSON.stringify(mSoArquivo)}, mudancas: [{ tipo: "tudo" }] }); true`);
    await espera(200);
    const av = await nav.avaliar(`({ hidden: document.getElementById("aviso").hidden, texto: document.getElementById("aviso").textContent })`);
    bordas.soArquivo = av;
    if (av.hidden !== false || av.texto !== T.nenhumaThread) falhar(`mundo só com salas arquivadas: aviso ${JSON.stringify(av)}, esperado hidden=false e "${T.nenhumaThread}"`);
    await nav.avaliar(`window.campus.receber({ mundo: ${JSON.stringify(mundo)}, mudancas: [{ tipo: "tudo" }] }); true`);
    await espera(200);

    saida.passos.bordas = bordas;
  }

  // --- 5. O espelho das cenas 1 e 5 na lista ------------------------------------------------------------
  const cenas = {};
  for (const s of [15, 40]) {
    const m = await mundoDoRoteiro(s);
    await nav.avaliar(`window.campus.receber({ mundo: ${JSON.stringify(m)}, mudancas: [{ tipo: "tudo" }] }); true`);
    await espera(300);
    const e = esperado(m);
    const naPagina = new Set(await nav.avaliar(`[...document.querySelectorAll("#lista [data-chave]")].map((x) => x.dataset.chave)`));
    const faltando = e.chaves.filter((c) => !naPagina.has(c));
    if (faltando.length) falhar(`segundo ${s} do roteiro: faltam na lista ${faltando.slice(0, 5).join(", ")}`);
    if (s === 15) {
      if (!e.t.passagens.length) falhar("segundo 15 do roteiro: ninguém atravessa a ponte (cena 1)");
      for (const x of e.t.passagens) {
        await nav.avaliar(`document.querySelector('#lista [data-chave="predio:${e.t.campus.at(-1).id}"]').focus(); true`);
        // Do último prédio, a seta seguinte é a primeira linha de quem atravessa a ponte.
        await tecla("ArrowDown");
        const a = await ativo();
        const an = await anuncio(T.campus.passagem, x.nome);
        if (a.chave !== `passagens:sala:${x.sala}`) falhar(`cena 1: a seta do último prédio não chega a quem atravessa a ponte (foco em ${a.chave})`);
        if (!contem(an.texto, T.campus.passagem, x.nome)) falhar(`cena 1: a região viva diz "${an.texto}"`);
      }
      cenas.passagens = e.t.passagens.map((x) => x.sala);
    } else {
      const atualizando = m.ambientes.filter((a) => a.atualizando);
      if (!atualizando.length) falhar("segundo 40 do roteiro: nenhum prédio em atualização (cena 5)");
      for (const a of atualizando) {
        await nav.avaliar(`document.querySelector('#lista [data-chave="predio:${a.id}"]').focus(); true`);
        const an = await anuncio(a.nome, T.campus.atualizando(null).split(" ")[0]);
        const frase = T.campus.atualizando(null).split(" ")[0];
        if (!contem(an.texto, a.nome, frase)) falhar(`cena 5: no prédio ${a.id} a região viva diz "${an.texto}"`);
      }
      cenas.atualizando = atualizando.map((a) => a.id);
    }
  }
  saida.passos.cenas = cenas;
  // De volta ao mundo do servidor.
  await nav.avaliar(`window.campus.receber({ mundo: ${JSON.stringify(mundo)}, mudancas: [{ tipo: "tudo" }] }); true`);
  await espera(300);

  // --- 6. O canvas: campus, prédios, andares e salas só pelas setas -------------------------------------
  const temCena = await nav.avaliar("Boolean(window.campus.cena)");
  if (soLista) saida.passos.canvas = "pulado (--so-lista)";
  else if (!temCena) falhar("a página não abriu a cena (sem WebGL?): o teclado do canvas não foi provado");
  else {
    const canvas = {};
    // Estrago para ver a prova falhar: o foco anda pelas setas, mas a cena não o desenha.
    if (process.env.TECLADO_ESTRAGO === "foco") await nav.avaliar("window.campus.cena.definirFocoDesenhado(false); true");
    // Do topo, Tab até o canvas (não o foco por código: a prova é do teclado).
    await nav.avaliar("document.activeElement?.blur(); window.focus(); true");
    // O ponto de partida do Tab fica onde o foco estava (na lista): dá no máximo uma volta inteira.
    for (let i = 0; i < saida.passos.tab.paradas + 2 && (await ativo()).chave !== "#tela"; i++) await tecla("Tab");
    if ((await ativo()).chave !== "#tela") falhar("Tab não chega ao canvas");
    if ((await nivelDaCena()).nivel !== "campus") {
      await tecla("Escape");
      await tecla("Escape");
    }
    let n = await esperarNivel("campus");
    let an = await anuncio(T.campus.titulo);
    if (n.nivel !== "campus") falhar(`Esc no canvas não sobe ao campus (nível ${n.nivel})`);
    if (!contem(an.texto, T.campus.titulo)) falhar(`canvas no campus: a região viva diz "${an.texto}"`);
    // O foco desenhado na cena: as cantoneiras existem e cercam o centro do objeto em foco (na tela).
    canvas.focoDesenhado = 0;
    const semFoco = [];
    const conferirFocoDesenhado = async () => {
      // A câmera pode estar no meio de um deslize (a volta a um objeto já alcançado mexe nela): espera duas
      // leituras seguidas iguais do retângulo e do centro (até 3 s) antes de conferir.
      let x = await nivelDaCena();
      for (let t = 0; t < 3000; t += 150) {
        await espera(150);
        const y = await nivelDaCena();
        const igual = JSON.stringify([y.focoNaTela, y.alvoDoFoco]) === JSON.stringify([x.focoNaTela, x.alvoDoFoco]);
        x = y;
        if (igual) break;
      }
      const r = x.focoNaTela;
      const c = x.alvoDoFoco;
      if (r && c && c[0] >= r[0] && c[0] <= r[2] && c[1] >= r[1] && c[1] <= r[3]) canvas.focoDesenhado++;
      else semFoco.push(`${x.foco?.id ?? "?"} (foco ${JSON.stringify(r)}, centro ${JSON.stringify(c)})`);
    };
    // Explora os prédios pelas setas: de cada prédio já alcançado, as quatro setas.
    const focoNoCampus = async () => ((await nivelDaCena()).foco?.nivel === "campus" ? (await nivelDaCena()).foco.id : null);
    if (!(await focoNoCampus())) await tecla("ArrowDown");
    const alcancados = new Set([await focoNoCampus()].filter(Boolean));
    const anuncios = {};
    const fila = [...alcancados];
    const irAoPredio = async (id) => {
      if ((await focoNoCampus()) === id) return;
      // Volta a um prédio já alcançado: entra nele pela API e sobe com Esc (o foco fica nele).
      await nav.avaliar(`window.campus.cena.irPara({ nivel: "predio", id: ${JSON.stringify(id)} }); true`);
      await espera(500);
      await tecla("Escape");
      await esperarNivel("campus");
      await espera(450);
    };
    while (fila.length) {
      const de = fila.shift();
      for (const seta of ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"]) {
        await irAoPredio(de);
        if ((await focoNoCampus()) !== de) {
          falhar(`canvas: não deu para voltar ao prédio ${de}`);
          break;
        }
        await tecla(seta);
        const para = await focoNoCampus();
        if (para && para !== de && !alcancados.has(para)) {
          alcancados.add(para);
          fila.push(para);
          await conferirFocoDesenhado();
          anuncios[para] = (await anuncio(T.campus.nivel.predio, mundo.ambientes.find((x) => x.id === para)?.nome ?? para)).texto;
        }
      }
    }
    const prediosFaltando = t.campus.map((p) => p.id).filter((id) => !alcancados.has(id));
    canvas.predios = [...alcancados];
    if (prediosFaltando.length) falhar(`canvas: as setas não chegam aos prédios ${prediosFaltando.join(", ")}`);
    for (const [id, texto] of Object.entries(anuncios)) {
      const nome = mundo.ambientes.find((a) => a.id === id)?.nome;
      if (!contem(texto, T.campus.nivel.predio, nome)) falhar(`canvas: seta no prédio ${id}: a região viva diz "${texto}"`);
    }

    // Enter no prédio local (o andar mostrado): nível prédio, com o andar.
    const local = mundo.ambientes.find((a) => a.local);
    await irAoPredio(local.id);
    await tecla("Enter");
    n = await esperarNivel("predio");
    await espera(600);
    an = await anuncio(T.campus.nivel.andar);
    if (n.nivel !== "predio" || (await nivelDaCena()).campus) falhar(`canvas: Enter no prédio local não mostra o andar (nível ${n.nivel}, campus ${(await nivelDaCena()).campus})`);
    if (!contem(an.texto, T.campus.nivel.andar)) falhar(`canvas: Enter no prédio: a região viva diz "${an.texto}"`);

    // As salas dos andares do prédio local, pelas setas (no fim de uma fileira, a seta troca de andar).
    const andaresDoLocal = t.ambientes.find((a) => a.id === local.id).projetos.filter((p) => p.salas.length);
    const salasDoLocal = andaresDoLocal.flatMap((p) => p.salas.map((s) => s.id));
    const focoNaSala = async () => {
      const x = await nivelDaCena();
      return x.nivel === "predio" && !x.campus && x.foco?.nivel === "predio" ? x.foco.id : null;
    };
    await tecla("ArrowDown");
    const salasVistas = new Set([await focoNaSala()].filter(Boolean));
    const andaresVistos = new Set([(await estado()).andar]);
    const filaDeSalas = [...salasVistas];
    const irASala = async (id) => {
      if ((await focoNaSala()) === id) return;
      await nav.avaliar(`window.campus.cena.irPara({ nivel: "sala", id: ${JSON.stringify(id)} }); true`);
      await espera(350);
      await tecla("Escape");
      await esperarNivel("predio");
      await espera(350);
    };
    while (filaDeSalas.length) {
      const de = filaDeSalas.shift();
      for (const seta of ["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown"]) {
        await irASala(de);
        if ((await focoNaSala()) !== de) {
          falhar(`canvas: não deu para voltar à sala ${de}`);
          break;
        }
        const andarAntes = (await estado()).andar;
        await tecla(seta);
        let para = await focoNaSala();
        const andarDepois = (await estado()).andar;
        if (andarDepois !== andarAntes) {
          // A seta trocou de andar (o foco fica sem sala): mais uma seta escolhe a primeira sala dele.
          andaresVistos.add(andarDepois);
          await espera(300);
          await tecla("ArrowDown");
          para = await focoNaSala();
        }
        if (para && !salasVistas.has(para)) {
          salasVistas.add(para);
          filaDeSalas.push(para);
          await conferirFocoDesenhado();
        }
      }
    }
    const temFoco = await nav.avaliar("Boolean(window.campus?.cena?.pacote()?.grupos?.campus)");
    canvas.salas = salasVistas.size;
    if (temFoco && semFoco.length) falhar(`canvas: o foco não aparece desenhado em volta de ${semFoco.length} objetos: ${semFoco.slice(0, 4).join("; ")}`);
    canvas.andares = [...andaresVistos];
    const salasFaltando = salasDoLocal.filter((id) => !salasVistas.has(id));
    if (salasFaltando.length) falhar(`canvas: as setas não chegam a ${salasFaltando.length} salas do prédio local: ${salasFaltando.slice(0, 6).join(", ")}`);
    const andaresFaltando2 = andaresDoLocal.map((p) => p.id).filter((id) => !andaresVistos.has(id));
    if (andaresFaltando2.length) falhar(`canvas: as setas não chegam aos andares ${andaresFaltando2.join(", ")}`);

    // Enter na sala em foco: nível sala; Esc: andar; Esc: campus.
    const salaFocada = await focoNaSala();
    await tecla("Enter");
    n = await esperarNivel("sala");
    an = await anuncio(T.campus.nivel.sala, noAndar(mundo).find((s) => s.id === salaFocada)?.nome ?? "");
    const nomeDaSala = noAndar(mundo).find((s) => s.id === salaFocada)?.nome ?? "";
    if (n.nivel !== "sala") falhar(`canvas: Enter na sala ${salaFocada} não vai à sala (nível ${n.nivel})`);
    if (!contem(an.texto, T.campus.nivel.sala, nomeDaSala)) falhar(`canvas: Enter na sala: a região viva diz "${an.texto}"`);
    await tecla("Escape");
    n = await esperarNivel("predio");
    if (n.nivel !== "predio") falhar(`canvas: Esc na sala não volta ao andar (nível ${n.nivel})`);
    await tecla("Escape");
    n = await esperarNivel("campus");
    an = await anuncio(T.campus.titulo);
    if (n.nivel !== "campus") falhar(`canvas: Esc no andar não volta ao campus (nível ${n.nivel})`);
    if (!contem(an.texto, T.campus.titulo)) falhar(`canvas: Esc no andar: a região viva diz "${an.texto}"`);
    saida.passos.canvas = canvas;
  }
} catch (erro) {
  falhar(`a prova parou: ${erro.message}`);
} finally {
  await nav.fechar();
}

saida.falhas = falhas;
mkdirSync(join(raiz, "provas/app/saidas"), { recursive: true });
writeFileSync(join(raiz, `provas/app/saidas/teclado-${forma}${sufixo}.json`), `${JSON.stringify(saida, null, 2)}\n`);
console.log(JSON.stringify({ forma, passos: Object.keys(saida.passos), esperado: saida.esperado, falhas }, null, 2));
process.exit(falhas.length ? 1 : 0);
