#!/usr/bin/env node
// Prova do painel da tela do computador ligado à página, só com teclado (eventos de tecla do protocolo):
//   1. Tab do link da sala chega ao botão "Screen" dela, que tem rótulo para leitor de tela;
//   2. a lista redesenhada (mundo novo) devolve o foco ao mesmo botão;
//   3. Enter abre o painel da sala certa (depois do deslize da câmera);
//   4. com o painel aberto, no modo vivo, a cena para: nenhum quadro nem passo armado em 1,2 s;
//   5. Esc fecha, o foco volta ao botão e a cena redesenha inteira e volta a animar;
//   6. abrir a tela seleciona a sala (estado.atual, aria-current na lista e o caminho do topo), partindo de
//      outra sala selecionada, pelo botão "Screen" (passo 3) e pelo clique no monitor; fechar mantém a escolha.
// Sem janela, em GL de software.   node provas/app/painel.mjs [forma]
// Grava provas/app/saidas/painel-<forma>.json; sai com 1 se algum passo reprovar.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { abrirNavegador } from "./navegador.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const forma = process.argv[2] ?? "real";
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
const TECLAS = { Tab: 9, Enter: 13, Escape: 27 };
const falhas = [];
const saida = { forma };

const BANDEIRAS = ["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"];
const nav = await abrirNavegador({ forma, caminho: "/?movimento=vivo", bandeiras: BANDEIRAS });
const tecla = async (key) => {
  const comum = { key, code: key, windowsVirtualKeyCode: TECLAS[key], nativeVirtualKeyCode: TECLAS[key] };
  await nav.enviar("Input.dispatchKeyEvent", { type: "rawKeyDown", ...comum });
  if (key === "Enter") await nav.enviar("Input.dispatchKeyEvent", { type: "char", ...comum, text: "\r" });
  await nav.enviar("Input.dispatchKeyEvent", { type: "keyUp", ...comum });
};
const ativo = () => nav.avaliar(`(() => { const a = document.activeElement; return { tag: a?.tagName ?? null, tela: a?.dataset?.abrirTela ?? null, sala: a?.dataset?.sala ?? null, rotulo: a?.getAttribute?.("aria-label") ?? null, dentroDoPainel: Boolean(a?.closest?.("dialog.tl")) }; })()`);
const medidas = async () => JSON.parse(await nav.avaliar("JSON.stringify(window.campus.cena.medidas())"));
const selecao = () => nav.avaliar(`(() => { const e = window.campus.estado; const s = e.mundo.salas.find((x) => x.id === e.atual); return { atual: e.atual, marcadas: [...document.querySelectorAll('#lista .sala[aria-current="true"]')].map((a) => a.dataset.sala), onde: document.getElementById("onde").textContent, nome: s?.nome ?? null }; })()`);
const conferirSelecao = (quando, sel, id) => {
  // A sala pode aparecer duas vezes na lista (na fila da sua mesa e no andar): todas as marcadas são ela.
  const nome = sel.nome ?? "";
  if (sel.atual !== id || !sel.marcadas.length || sel.marcadas.some((m) => m !== id) || !nome || !sel.onde.endsWith(nome)) falhas.push(`${quando}: a sala escolhida é ${sel.atual}, a lista marca ${JSON.stringify(sel.marcadas)} e o topo diz "${sel.onde}" (esperado ${id} nos três)`);
};
const aberto = () => nav.avaliar(`({ aberto: Boolean(document.querySelector("dialog.tl[open]")), titulo: document.getElementById("tl-titulo")?.textContent ?? null })`);

try {
  await nav.esperarPor("window.campus?.cena?.medidas().salas > 0 && window.campus.estado.mundo");
  await nav.enviar("Page.startScreencast", { format: "jpeg", quality: 1, maxWidth: 16, maxHeight: 16, everyNthFrame: 600 });
  await espera(800);
  // Uma sala do andar mostrado, que trabalha (a cena anima no modo vivo).
  const sala = await nav.avaliar(`(() => { const e = window.campus.estado; const s = e.mundo.salas.find((s) => s.projeto === e.andar && s.estado === "trabalhando") ?? e.mundo.salas.find((s) => s.projeto === e.andar); return { id: s.id, nome: s.nome }; })()`);
  saida.sala = sala;

  // 1. Tab do link da sala até o botão dela.
  await nav.avaliar(`document.querySelector('#lista [data-sala="${sala.id}"]').focus(); true`);
  await tecla("Tab");
  const noBotao = await ativo();
  saida.tab = noBotao;
  if (noBotao.tela !== sala.id) falhas.push(`Tab a partir da sala não chegou ao botão da tela dela (foco em ${JSON.stringify(noBotao)})`);
  if (!noBotao.rotulo || !noBotao.rotulo.includes(sala.nome)) falhas.push(`o botão da tela não tem rótulo com o nome da sala (${noBotao.rotulo})`);

  // 2. Mundo novo redesenha a lista: o foco volta ao mesmo botão.
  await nav.avaliar(`(() => { const c = window.campus; const m = c.estado.mundo; c.receber({ mundo: { ...m, salas: m.salas.map((s) => (s.id === ${JSON.stringify(sala.id)} ? { ...s, nome: s.nome + " (2)" } : s)) }, mudancas: [{ tipo: "tudo" }] }); return true; })()`);
  await espera(200);
  const depoisDaLista = await ativo();
  saida.redesenho = depoisDaLista;
  if (depoisDaLista.tela !== sala.id) falhas.push(`a lista redesenhada tirou o foco do botão da tela (foco em ${JSON.stringify(depoisDaLista)})`);

  // Outra sala do andar fica selecionada antes de abrir a tela desta.
  const outra = await nav.avaliar(`(() => { const e = window.campus.estado; const s = e.mundo.salas.find((s) => s.projeto === e.andar && s.id !== ${JSON.stringify(sala.id)}); return s ? { id: s.id, nome: s.nome } : null; })()`);
  if (!outra) falhas.push("o andar não tem uma segunda sala para começar selecionada");
  saida.outra = outra;
  if (outra) {
    await nav.avaliar(`window.campus.focar(${JSON.stringify(outra.id)}); true`);
    conferirSelecao("antes de abrir pelo botão", await selecao(), outra.id);
  }

  // 3. Enter abre o painel da sala (depois do deslize de 450 ms).
  await tecla("Enter");
  for (let t = 0; t < 3000 && !(await aberto()).aberto; t += 100) await espera(100);
  const painel = await aberto();
  saida.abriu = painel;
  if (!painel.aberto) falhas.push("Enter no botão não abriu o painel");
  else if (!painel.titulo?.startsWith(sala.nome)) falhas.push(`o painel abriu com o título "${painel.titulo}" (esperado ${sala.nome})`);
  saida.selecaoPeloBotao = await selecao();
  conferirSelecao("com o painel aberto pelo botão", saida.selecaoPeloBotao, sala.id);

  // 4. Painel aberto: a cena para.
  await espera(300);
  const a0 = await medidas();
  await espera(1200);
  const a1 = await medidas();
  saida.aberta = { quadros: a1.quadros - a0.quadros + (a1.inteiros - a0.inteiros), armados: a1.armados - a0.armados, laco: a1.laco, coberta: a1.coberta };
  if (saida.aberta.quadros || saida.aberta.armados || a1.laco) falhas.push(`com o painel aberto a cena desenhou ${saida.aberta.quadros} quadros e armou ${saida.aberta.armados} passos em 1,2 s (laço ${a1.laco ? "armado" : "parado"}); esperado nada`);

  // 5. Esc fecha, o foco volta ao botão, a cena redesenha inteira e volta a animar.
  const f0 = await medidas();
  await tecla("Escape");
  await espera(1200);
  const f1 = await medidas();
  const depois = await aberto();
  const foco = await ativo();
  saida.fechou = { aberto: depois.aberto, foco, inteiros: f1.inteiros - f0.inteiros, quadros: f1.quadros - f0.quadros, laco: f1.laco, coberta: f1.coberta };
  if (depois.aberto) falhas.push("Esc não fechou o painel");
  if (foco.tela !== sala.id) falhas.push(`depois de fechar o foco não voltou ao botão da tela (foco em ${JSON.stringify(foco)})`);
  if (f1.coberta) falhas.push("depois de fechar a cena continuou coberta");
  if (f1.inteiros - f0.inteiros < 1) falhas.push("depois de fechar a cena não redesenhou o quadro inteiro");
  if (f1.quadros - f0.quadros < 3) falhas.push(`depois de fechar a cena não voltou a animar (${f1.quadros - f0.quadros} quadros em 1,2 s)`);
  saida.selecaoDepoisDoBotao = await selecao();
  conferirSelecao("depois de fechar o painel aberto pelo botão", saida.selecaoDepoisDoBotao, sala.id);

  // 6. Pelo monitor: outra sala selecionada, o andar inteiro à vista, um clique de mouse onde as telas da
  //    mesa principal desta sala aparecem no desenho.
  if (outra) {
    await nav.avaliar(`window.campus.focar(${JSON.stringify(outra.id)}); window.campus.cena.verTudo(); window.campus.cena.desenharJa(performance.now() + 3000, { inteiro: true }); true`);
    await espera(300);
    conferirSelecao("antes de clicar no monitor", await selecao(), outra.id);
    const ponto = await nav.avaliar(`(() => { const c = window.campus.cena; c.desenharJa(performance.now() + 3000, { inteiro: true }); const t = c.telasNaTela(${JSON.stringify(sala.id)}); const r = document.getElementById("tela").getBoundingClientRect(); return t?.visivel ? [r.left + t.visivel[0], r.top + t.visivel[1]] : null; })()`);
    saida.pontoDoMonitor = ponto;
    if (!ponto) falhas.push("as telas da mesa principal da sala não aparecem no andar inteiro");
    else {
      const [x, y] = ponto;
      await nav.enviar("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
      await nav.enviar("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
      await nav.enviar("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
      for (let t = 0; t < 3000 && !(await aberto()).aberto; t += 100) await espera(100);
      const pelaTela = await aberto();
      saida.abriuPeloMonitor = pelaTela;
      if (!pelaTela.aberto) falhas.push("o clique no monitor não abriu o painel");
      saida.selecaoPeloMonitor = await selecao();
      if (await nav.avaliar('campus.cena.nivel().nivel !== "sala"')) falhas.push("abrir o monitor não entrou no nível da sala");
      conferirSelecao("com o painel aberto pelo monitor", saida.selecaoPeloMonitor, sala.id);
      await tecla("Escape");
      await espera(400);
      if ((await aberto()).aberto) falhas.push("Esc não fechou o painel aberto pelo monitor");
      saida.selecaoDepoisDoMonitor = await selecao();
      conferirSelecao("depois de fechar o painel aberto pelo monitor", saida.selecaoDepoisDoMonitor, sala.id);
    }
  }
} finally {
  await nav.fechar();
}

mkdirSync(join(raiz, "provas/app/saidas"), { recursive: true });
writeFileSync(join(raiz, `provas/app/saidas/painel-${forma}.json`), JSON.stringify({ ...saida, falhas }, null, 2));
console.log(JSON.stringify(saida, null, 1));
if (falhas.length) {
  console.log(`REPROVADO painel/${forma}`);
  for (const f of falhas) console.log(`  - ${f}`);
  process.exit(1);
}
console.log(`ok painel/${forma}`);
