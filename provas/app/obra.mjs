#!/usr/bin/env node
// Prova da sala de tamanho dinâmico: a baia só existe enquanto há subagente nela, e sobe e é desmontada
// com uma obra desenhada. Sem janela, em GL de software, com o relógio da prova (`?relogio=manual`).
//   node provas/app/obra.mjs [forma]        forma: pequena (padrão), real ou cheia
// Confere, numa sala sem subagentes do andar mostrado:
//  1. vazia: nenhuma baia existe e a câmera vê a laje nua no lote da baia 0 (nenhum ponto de carpete);
//  2. um subagente começa: a obra é marcada, a baia passa por estados intermediários (0 < presença < 1,
//     com a malha da obra desenhada), nunca anda para trás, fica pronta antes de ele chegar à cadeira, e a
//     câmera passa a ver carpete no lote; a baia acende quando ele senta;
//  3. depois disso a cena para: sem obra marcada, nenhum quadro desenhado;
//  4. ele termina: a baia fica inteira até ele levantar e sair dela, e só então é desmontada, sem andar para
//     a frente, até sumir (a laje volta a aparecer);
//  5. a baia que vaga e é tomada no mesmo mundo não tem obra; nem a que é tomada antes de o desmonte começar;
//  6. quem some com a baia ainda subindo: ela é desmontada e some;
//  7. quatro subagentes: as quatro baias sobem e o carpete aparece nos quatro lotes;
//  8. no modo parado não há obra: a baia aparece e some no mesmo quadro;
//  9. quem entra e some no mesmo instante não deixa obra nem baia.
// Os quadros da obra saem por recorte (só o retângulo dela), e o recorte dá o mesmo quadro que o desenho
// inteiro: isso é de `prova:recorte`, cujo roteiro tem um subagente entrando e outro saindo.
// Grava provas/app/saidas/obra-<forma>.json e -antes/-durante/-depois.png; sai com 1 se algo reprovar.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { abrirNavegador } from "./navegador.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const saidas = join(raiz, "provas/app/saidas");
const forma = process.argv[2] ?? "pequena";
mkdirSync(saidas, { recursive: true });

const falhas = [];
const saida = { forma };
const nav = await abrirNavegador({ forma, caminho: "/?movimento=eventos&relogio=manual" });
try {
  await nav.esperarPor("window.campus?.cena?.medidas().salas > 0 && window.campus.estado.mundo");
  // O que roda na página: os passos da prova, com o relógio dela.
  await nav.avaliar(`(() => {
    const c = window.campus;
    const QUADRO = 1000 / 12;
    const p = (window.prova = { t: 1_000_000, n: 0 });
    p.base = structuredClone(c.estado.mundo);
    // Uma sala do andar mostrado sem subagente nenhum.
    p.sala = p.base.salas.find((s) => s.projeto === c.estado.andar && !(s.estagiarios ?? []).length)?.id ?? null;
    p.mundoCom = (baias) => {
      const m = structuredClone(p.base);
      const s = m.salas.find((q) => q.id === p.sala);
      s.estagiarios = baias.map(([id, baia]) => ({ id, nome: "Probe " + id, estado: "trabalhando", modelo: null, baia }));
      s.subagentes = { ...s.subagentes, ativos: baias.length };
      return m;
    };
    p.mostrar = (baias, salto = 0) => {
      p.t += salto;
      c.estado.agoraManual = p.t;
      c.receber({ mundo: p.mundoCom(baias), mudancas: [] });
      // As passagens marcadas por este mundo, antes do primeiro quadro (quem levanta já sai da conta nele).
      p.marcado = c.cena.obras();
      c.cena.desenharJa(p.t);
    };
    p.ler = () => ({ t: p.t, marcado: p.marcado, baias: c.cena.baiasNaTela(p.sala, p.t), obras: c.cena.obras(), acesas: [0, 1, 2, 3].map((b) => c.cena.baiaAcesa(p.sala, b, p.t)) });
    /** Anda quadro a quadro até 'ate' (ms) e devolve a presença de cada baia em cada quadro. */
    p.andar = (ate) => {
      const quadros = [];
      while (p.t < ate) {
        p.t += QUADRO;
        c.estado.agoraManual = p.t;
        const m0 = c.cena.medidas();
        c.cena.desenharJa(p.t);
        const m1 = c.cena.medidas();
        const o = c.cena.obras();
        const naTela = c.cena.baiasNaTela(p.sala, p.t);
        quadros.push({ t: p.t, forma: o.formas[p.sala] ?? null, vista: naTela.map((b) => b.carpete + b.movel), desenho: m1.inteiros > m0.inteiros ? "inteiro" : m1.recortados > m0.recortados ? "recorte" : "nada", presenca: naTela.map((b) => b.presenca), desenhada: o.desenhadas[p.sala] ?? 0, passagens: o.passagens.filter((q) => q.sala === p.sala) });
      }
      return quadros;
    };
    c.cena.focar(p.sala);
    for (let k = 0; k < 4; k++) c.cena.desenharJa((p.t += 400), { inteiro: true });
    return true;
  })()`);
  const rodar = async (codigo) => JSON.parse(await nav.avaliar(`JSON.stringify((() => { const p = window.prova; const c = window.campus; ${codigo} })())`));
  const sala = await rodar("return p.sala;");
  if (!sala) throw new Error("o andar mostrado não tem sala sem subagentes");
  saida.sala = sala;
  const chave = (b) => `${sala}:${b}`;
  const subindo = (quadros, b) => quadros.every((q, i) => i === 0 || q.presenca[b] >= quadros[i - 1].presenca[b] - 1e-9);
  const descendo = (quadros, b) => quadros.every((q, i) => i === 0 || q.presenca[b] <= quadros[i - 1].presenca[b] + 1e-9);
  const noMeio = (quadros, b) => quadros.filter((q) => q.presenca[b] > 0 && q.presenca[b] < 1);

  // 1. Vazia.
  const vazia = await rodar("return p.ler();");
  saida.vazia = vazia.baias;
  if (vazia.baias.some((b) => b.presenca !== 0)) falhas.push(`sala sem subagentes com baia: ${JSON.stringify(vazia.baias.map((b) => b.presenca))}`);
  for (const b of vazia.baias) if (!(b.laje >= 3) || b.carpete + b.movel !== 0) falhas.push(`sala sem subagentes: no lote da baia ${b.baia} a câmera vê ${b.laje} pontos de laje e ${b.carpete + b.movel} de carpete ou móvel (esperado laje ≥ 3 e nada construído)`);
  writeFileSync(join(saidas, `obra-${forma}-antes.png`), await nav.fotografar());

  // 2. Um subagente começa na baia 0.
  const entra = await rodar(`p.mostrar([["obra-a", 0]], 1000); const lido = p.ler(); const quadros = p.andar(p.t + 700); return { lido, quadros };`);
  const obra = entra.lido.obras.marcadas[chave(0)]?.sobe;
  const passagem = entra.lido.marcado.passagens.find((q) => q.sala === sala && q.tipo === "entra" && q.baia === 0);
  saida.entra = { obra, passagem };
  if (!obra) falhas.push("subagente começou e nenhuma obra foi marcada para a baia 0");
  if (!passagem) falhas.push("subagente começou e ninguém entra andando");
  if (obra && passagem && !(passagem.fim >= obra.fim)) falhas.push(`quem entra chega à cadeira (${passagem.fim}) antes de a baia ficar pronta (${obra.fim})`);
  writeFileSync(join(saidas, `obra-${forma}-durante.png`), await nav.fotografar());
  const resto = await rodar(`const quadros = p.andar(${(passagem?.fim ?? 0) + 400}); return { quadros, lido: p.ler() };`);
  const subida = [...entra.quadros, ...resto.quadros];
  saida.subida = subida.map((q) => [q.t, Number(q.presenca[0].toFixed(3)), q.desenhada]);
  if (!subindo(subida, 0)) falhas.push("a baia 0 andou para trás enquanto subia");
  if (noMeio(subida, 0).length < 6) falhas.push(`a baia 0 passou por ${noMeio(subida, 0).length} quadros de obra (esperado pelo menos 6)`);
  if (noMeio(subida, 0).some((q) => !(q.desenhada > 0))) falhas.push("quadro com a baia em obra e sem a malha da obra desenhada");
  if (subida.some((q) => q.presenca[0] >= 1 && q.desenhada > 0)) falhas.push("a malha da obra continuou desenhada com a baia pronta");
  // A obra aparece no lote (a linha de visão dos pontos dele acerta as partes que descem; malha fora do
  // quadro ou noutro lugar não conta) e muda de forma de um quadro para o outro (partes descendo, e não a
  // baia pronta parada à espera do fim).
  const aVista = noMeio(subida, 0).filter((q) => q.vista[0] > 0).length;
  const formas = new Set(noMeio(subida, 0).map((q) => q.forma)).size;
  saida.subidaNoLote = { aVista, formas, de: noMeio(subida, 0).length };
  if (aVista < noMeio(subida, 0).length - 2) falhas.push(`a obra da baia 0 apareceu no lote dela em ${aVista} dos ${noMeio(subida, 0).length} quadros (esperado todos, menos dois no máximo)`);
  if (formas < 6) falhas.push(`a obra da baia 0 teve ${formas} formas diferentes em ${noMeio(subida, 0).length} quadros (esperado pelo menos 6: as partes descem)`);
  // A obra suja só o retângulo dela: o quadro sai por recorte, não pelo andar inteiro (o custo de quem anda).
  const porRecorte = noMeio(subida, 0).filter((q) => q.desenho === "recorte").length;
  saida.subidaPorRecorte = [porRecorte, noMeio(subida, 0).length];
  if (porRecorte < noMeio(subida, 0).length - 1) falhas.push(`só ${porRecorte} dos ${noMeio(subida, 0).length} quadros da obra saíram por recorte (esperado todos, menos um no máximo)`);
  const pronta = subida.find((q) => q.presenca[0] >= 1);
  if (!pronta || (obra && pronta.t > obra.fim + 100)) falhas.push(`a baia 0 não ficou pronta no fim da obra (${pronta?.t} contra ${obra?.fim})`);
  const depois = resto.lido;
  saida.depois = depois.baias;
  const construido = (b) => b.carpete + b.movel + b.borda;
  if (!(construido(depois.baias[0]) >= 10) || !(depois.baias[0].carpete + depois.baias[0].movel >= 3) || depois.baias[0].laje !== 0) falhas.push(`com a baia 0 pronta, no lote dela a câmera vê ${construido(depois.baias[0])} pontos construídos (${depois.baias[0].carpete + depois.baias[0].movel} de carpete ou móvel do módulo) e ${depois.baias[0].laje} de laje (esperado ≥ 10, ≥ 3 e 0)`);
  if (depois.baias[1].carpete + depois.baias[1].movel !== 0 || !(depois.baias[1].laje >= 3)) falhas.push(`o lote da baia 1, que não existe, ao lado da baia 0 ocupada: ${depois.baias[1].carpete} pontos de carpete, ${depois.baias[1].movel} de móvel e ${depois.baias[1].laje} de laje (esperado 0, 0 e pelo menos 3)`);
  if (!depois.acesas[0]) falhas.push("quem entrou sentou e a baia 0 não acendeu");
  if (Object.keys(depois.obras.marcadas).length) falhas.push(`obra ainda marcada com a baia pronta: ${JSON.stringify(depois.obras.marcadas)}`);
  writeFileSync(join(saidas, `obra-${forma}-depois.png`), await nav.fotografar());

  // 3. A cena para.
  const parada = await rodar(`const m0 = c.cena.medidas(); const antes = m0.quadros + m0.inteiros; p.andar(p.t + 1500); const m1 = c.cena.medidas(); return { desenhados: m1.quadros + m1.inteiros - antes };`);
  saida.parada = parada;
  if (parada.desenhados !== 0) falhas.push(`com a obra terminada a cena desenhou ${parada.desenhados} quadros em 1,5 s (esperado 0)`);

  // 4. Ele termina.
  const sai = await rodar(`p.mostrar([], 500); const lido = p.ler(); return { lido };`);
  const desce = sai.lido.obras.marcadas[chave(0)]?.desce;
  const saindo = sai.lido.marcado.passagens.find((q) => q.sala === sala && q.tipo === "sai" && q.baia === 0);
  saida.sai = { desce, saindo };
  if (!desce) falhas.push("subagente terminou e nenhum desmonte foi marcado para a baia 0");
  if (!saindo) falhas.push("subagente terminou e ninguém sai andando");
  if (desce && saindo && !(desce.inicio >= saindo.inicio + 500)) falhas.push(`o desmonte começa (${desce.inicio}) antes de quem sai deixar a baia (levanta em ${saindo.inicio})`);
  if (sai.lido.baias[0].presenca !== 1) falhas.push("a baia 0 sumiu antes de quem sai levantar");
  const descida = (await rodar(`return p.andar(${(desce?.fim ?? 0) + 300});`));
  saida.descida = descida.map((q) => [q.t, Number(q.presenca[0].toFixed(3)), q.desenhada]);
  if (!descendo(descida, 0)) falhas.push("a baia 0 andou para a frente enquanto era desmontada");
  if (desce && descida.some((q) => q.t < desce.inicio && q.presenca[0] !== 1)) falhas.push("a baia 0 começou a ser desmontada antes da hora marcada");
  if (noMeio(descida, 0).length < 4) falhas.push(`o desmonte da baia 0 teve ${noMeio(descida, 0).length} quadros (esperado pelo menos 4)`);
  if (noMeio(descida, 0).some((q) => !(q.desenhada > 0))) falhas.push("quadro com a baia sendo desmontada e sem a malha da obra desenhada");
  // O desmonte também aparece no lote e muda de forma (as partes sobem e somem), e sai por recorte.
  const desmonte = noMeio(descida, 0);
  saida.descidaNoLote = { aVista: desmonte.filter((q) => q.vista[0] > 0).length, formas: new Set(desmonte.map((q) => q.forma)).size, porRecorte: desmonte.filter((q) => q.desenho === "recorte").length, de: desmonte.length };
  if (saida.descidaNoLote.aVista < desmonte.length - 2) falhas.push(`o desmonte da baia 0 apareceu no lote dela em ${saida.descidaNoLote.aVista} dos ${desmonte.length} quadros (esperado todos, menos dois no máximo)`);
  if (saida.descidaNoLote.formas < 4) falhas.push(`o desmonte da baia 0 teve ${saida.descidaNoLote.formas} formas diferentes em ${desmonte.length} quadros (esperado pelo menos 4)`);
  if (saida.descidaNoLote.porRecorte < desmonte.length - 1) falhas.push(`só ${saida.descidaNoLote.porRecorte} dos ${desmonte.length} quadros do desmonte saíram por recorte (esperado todos, menos um no máximo)`);
  const sumiu = await rodar("p.andar(p.t + 3000); return p.ler();");
  saida.sumiu = sumiu.baias;
  if (sumiu.baias[0].presenca !== 0 || sumiu.baias[0].carpete + sumiu.baias[0].movel !== 0 || !(sumiu.baias[0].laje >= 3)) falhas.push(`depois do desmonte a baia 0 continua lá: ${JSON.stringify(sumiu.baias[0])}`);
  if (Object.keys(sumiu.obras.marcadas).length) falhas.push("obra ainda marcada depois do desmonte");

  // 5. Baia que vaga e é tomada no mesmo mundo; e a que é tomada antes de o desmonte começar.
  const troca = await rodar(`p.mostrar([["obra-b", 0]], 500); p.andar(p.t + 6000); p.mostrar([["obra-c", 0]], 200); const lido = p.ler(); const quadros = p.andar(p.t + 6000); return { lido, quadros };`);
  saida.troca = { marcadas: troca.lido.obras.marcadas, menor: Math.min(...troca.quadros.map((q) => q.presenca[0])) };
  if (troca.lido.obras.marcadas[chave(0)]) falhas.push(`baia vaga e tomada no mesmo mundo ganhou obra: ${JSON.stringify(troca.lido.obras.marcadas[chave(0)])}`);
  if (troca.quadros.some((q) => q.presenca[0] !== 1)) falhas.push("baia vaga e tomada no mesmo mundo deixou de existir em algum quadro");
  const retomada = await rodar(`p.mostrar([], 500); const marcada = p.ler().obras.marcadas; p.andar(p.t + 100); p.mostrar([["obra-d", 0]], 0); const lido = p.ler(); const quadros = p.andar(p.t + 7000); return { marcada, lido, quadros };`);
  saida.retomada = { marcada: retomada.marcada, depois: retomada.lido.obras.marcadas };
  if (!retomada.marcada[chave(0)]?.desce) falhas.push("a prova da baia retomada não chegou a marcar o desmonte");
  if (retomada.lido.obras.marcadas[chave(0)]?.desce) falhas.push("baia retomada antes do desmonte continuou marcada para desmontar");
  if (retomada.quadros.some((q) => q.presenca[0] !== 1)) falhas.push("baia retomada antes do desmonte deixou de existir em algum quadro");

  // 6. Some com a baia ainda subindo (a baia 1, com a 0 ocupada).
  const some = await rodar(`p.mostrar([["obra-d", 0], ["obra-e", 1]], 500); const meio = p.andar(p.t + 350); p.mostrar([["obra-d", 0]], 0); const lido = p.ler(); const quadros = p.andar(p.t + 9000); return { meio, lido, quadros, fim: p.ler() };`);
  saida.some = { noMeio: some.meio.at(-1)?.presenca[1], marcada: some.lido.obras.marcadas[chave(1)], fim: some.fim.baias[1] };
  if (!(some.meio.at(-1)?.presenca[1] > 0 && some.meio.at(-1)?.presenca[1] < 1)) falhas.push("a prova de quem some não pegou a baia 1 no meio da obra");
  if (!some.lido.obras.marcadas[chave(1)]?.desce) falhas.push("quem sumiu com a baia subindo: nenhum desmonte marcado");
  if (some.fim.baias[1].presenca !== 0 || some.fim.baias[1].carpete + some.fim.baias[1].movel !== 0) falhas.push(`quem sumiu com a baia subindo: a baia 1 ficou (${JSON.stringify(some.fim.baias[1])})`);
  if (some.fim.baias[0].presenca !== 1) falhas.push("quem sumiu da baia 1 levou a baia 0 junto");
  if (some.quadros.some((q) => q.presenca[1] > 1 || q.presenca[1] < 0)) falhas.push("presença fora de 0 a 1");

  // 7. Quatro subagentes: as quatro baias e o carpete nos quatro lotes.
  const quatro = await rodar(`p.mostrar([["obra-d", 0], ["obra-f", 1], ["obra-g", 2], ["obra-h", 3]], 500); const quadros = p.andar(p.t + 12000); return { quadros, fim: p.ler() };`);
  saida.quatro = quatro.fim.baias;
  for (const b of quatro.fim.baias) {
    if (b.presenca !== 1) falhas.push(`com quatro subagentes a baia ${b.baia} não existe`);
    if (!(b.carpete + b.movel + b.borda >= 3) || b.laje !== 0) falhas.push(`com quatro subagentes, no lote da baia ${b.baia} a câmera vê ${b.carpete + b.movel + b.borda} pontos construídos e ${b.laje} de laje`);
  }
  for (const b of [1, 2, 3]) if (noMeio(quatro.quadros, b).length < 6) falhas.push(`a baia ${b} subiu sem obra (${noMeio(quatro.quadros, b).length} quadros no meio)`);
  writeFileSync(join(saidas, `obra-${forma}-quatro.png`), await nav.fotografar());

  // 8. Modo parado: sem obra.
  const parado = await rodar(`c.cena.definirMovimento("parado"); p.mostrar([["obra-d", 0]], 500); const menos = p.ler(); p.mostrar([["obra-d", 0], ["obra-i", 2]], 500); const mais = p.ler(); c.cena.definirMovimento("eventos"); return { menos, mais };`);
  saida.parado = { menos: parado.menos.baias.map((b) => b.presenca), mais: parado.mais.baias.map((b) => b.presenca) };
  if (JSON.stringify(saida.parado.menos) !== "[1,0,0,0]" || Object.keys(parado.menos.obras.marcadas).length) falhas.push(`modo parado, saem três: presença ${JSON.stringify(saida.parado.menos)}, obras ${JSON.stringify(parado.menos.obras.marcadas)}`);
  // A baia 1 vaga entre a 0 e a 2 ocupadas: a divisória das vizinhas, na linha do lote, não é móvel dela.
  const entre = parado.mais.baias[1];
  saida.parado.entre = entre;
  if (entre.carpete + entre.movel !== 0 || !(entre.laje >= 3)) falhas.push(`a baia 1 vaga entre duas ocupadas: ${entre.carpete} pontos de carpete, ${entre.movel} de móvel do módulo e ${entre.laje} de laje (esperado 0, 0 e pelo menos 3): ${JSON.stringify(entre.oQue)}`);
  if (JSON.stringify(saida.parado.mais) !== "[1,0,1,0]" || Object.keys(parado.mais.obras.marcadas).length) falhas.push(`modo parado, entra um: presença ${JSON.stringify(saida.parado.mais)}, obras ${JSON.stringify(parado.mais.obras.marcadas)}`);

  // 9. Entra e some no mesmo instante (duas leituras sem o relógio andar): nenhuma obra, nenhuma baia.
  const relampago = await rodar(`p.mostrar([["obra-d", 0], ["obra-i", 2], ["obra-j", 1]], 5000); const entrou = p.ler().obras.marcadas; p.mostrar([["obra-d", 0], ["obra-i", 2]], 0); const lido = p.ler(); const quadros = p.andar(p.t + 3000); return { entrou, lido, quadros };`);
  saida.relampago = { entrou: relampago.entrou, depois: relampago.lido.obras.marcadas, maior: Math.max(...relampago.quadros.map((q) => q.presenca[1])) };
  if (!relampago.entrou[chave(1)]?.sobe) falhas.push("a prova de quem entra e some no mesmo instante não chegou a marcar a obra");
  if (relampago.lido.obras.marcadas[chave(1)]) falhas.push(`quem entrou e sumiu no mesmo instante deixou obra marcada: ${JSON.stringify(relampago.lido.obras.marcadas[chave(1)])}`);
  if (relampago.quadros.some((q) => q.presenca[1] > 0 || q.desenhada > 0)) falhas.push(`quem entrou e sumiu no mesmo instante: a baia 1 subiu sem dono até ${saida.relampago.maior.toFixed(2)}`);
  saida.erros = await rodar("return c.estado.erros ?? [];").catch(() => []);
} catch (erro) {
  falhas.push(`a prova parou: ${erro.message}`);
} finally {
  await nav.fechar();
}
saida.falhas = falhas;
writeFileSync(join(saidas, `obra-${forma}.json`), JSON.stringify(saida, null, 2));
if (falhas.length) {
  console.log(`REPROVADO obra/${forma}`);
  for (const f of falhas) console.log(`  - ${f}`);
  process.exit(1);
}
console.log(`ok obra/${forma}: sala ${saida.sala}; obra de ${saida.subida.filter(([, f]) => f > 0 && f < 1).length} quadros para subir (${saida.subidaPorRecorte[0]} por recorte) e ${saida.descida.filter(([, f]) => f > 0 && f < 1).length} para desmontar; no lote da baia 0, pontos construídos à vista: ${saida.vazia[0].carpete + saida.vazia[0].movel} → ${saida.depois[0].carpete + saida.depois[0].movel + saida.depois[0].borda} → ${saida.sumiu[0].carpete + saida.sumiu[0].movel}, e de laje nua: ${saida.vazia[0].laje} → ${saida.depois[0].laje} → ${saida.sumiu[0].laje}; 0 quadros com a cena parada`);
