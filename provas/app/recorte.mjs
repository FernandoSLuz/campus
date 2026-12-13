#!/usr/bin/env node
// Prova do recorte: redesenhar só os retângulos que mudaram dá o mesmo quadro que desenhar tudo, pixel a
// pixel, em 20 instantes (gente digitando, subagente entrando pela porta e saindo, sala remontada, duas
// aproximações). Roda três vezes: a certa tem de dar 0 pixels diferentes com a maioria dos instantes
// desenhados por recorte e com o pulso dos cabos redesenhado por cima; a estragada (que esquece onde a
// pessoa estava) e a do pulso estragado (pulso sem teste de profundidade) têm de reprovar. O roteiro
// termina com o sensor (bancada, contêiner, caminhão, relógio, engrenagem, visitante): na certa, todo esse
// trecho sai por recorte e igual; a do sensor estragado (esquece a caixa de antes da peça) tem de reprovar.
// Roda nas duas configurações de desenho: com MSAA (placa de vídeo) e sem MSAA (o padrão do GL de
// software), forçadas pela URL (`?suave`, `?serrilhado`), porque o retângulo sujo tem de cobrir as duas.
//   node provas/app/recorte.mjs [forma]          forma: real (padrão), pequena ou cheia
// Grava provas/app/saidas/recorte-<forma>.json; sai com 1 se uma certa reprovar ou se uma estragada passar.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { abrirNavegador } from "./navegador.mjs";
import { lerOpcaoPacote } from "./pacote.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { pacote, resto, sufixo } = lerOpcaoPacote();
const forma = resto[0] ?? "real";
const saidas = join(raiz, "provas/app/saidas");
mkdirSync(saidas, { recursive: true });

const CONFIGURACOES = [
  { nome: "com MSAA", url: "suave", antialias: true },
  { nome: "sem MSAA", url: "serrilhado", antialias: false },
];

async function rodar(estragar, config) {
  const nav = await abrirNavegador({ forma, pacote, caminho: `/?provar=recorte&movimento=vivo&${config.url}${typeof estragar === "string" ? `&estragar=${estragar}` : estragar ? "&estragar" : ""}`, largura: 1400, altura: 800 });
  try {
    await nav.esperarPor("document.getElementById('prova-recorte')", 180_000);
    return JSON.parse(await nav.avaliar("document.getElementById('prova-recorte').textContent"));
  } finally {
    await nav.fechar();
  }
}

const resultado = {};
const falhas = [];
const linha = (r) => (r.erro ? "erro" : `${r.instantes} instantes (${r.recortes} por recorte, ${r.inteiros} inteiros), ${r.comDiferenca} com diferença, ${r.pixelsDiferentes} pixels diferentes`);
for (const config of CONFIGURACOES) {
  const certa = await rodar(false, config);
  const estragada = await rodar(true, config);
  resultado[config.url] = { certa, estragada };
  const f = [];
  const grupos = certa.pacote?.grupos ?? { cabos: true, obra: true, distritos: true, ferramentas: true, moveis: true, visitante: true, arquivo: true, campus: true };
  if (certa.erro) f.push(`a prova não rodou: ${certa.erro}`);
  else {
    if (certa.perfil?.antialias !== config.antialias || (certa.perfil?.amostras > 0) !== config.antialias) f.push(`a cena não desenhou ${config.nome} (perfil ${JSON.stringify(certa.perfil)})`);
    if (certa.comDiferenca) f.push(`${certa.comDiferenca} instantes com pixels diferentes (${certa.pixelsDiferentes} pixels no total)`);
    if (certa.recortes < 12) f.push(`só ${certa.recortes} dos ${certa.instantes} instantes foram desenhados por recorte (esperado pelo menos 12)`);
    // A baia subindo e sendo desmontada também sai por recorte, quando o pacote tem o grupo `obra`.
    if (grupos.obra && !(certa.obraPorRecorte?.[0] >= 2 && certa.obraPorRecorte?.[1] >= 2)) f.push(`a obra saiu por recorte em ${JSON.stringify(certa.obraPorRecorte ?? null)} instantes (subindo, desmontando; esperado pelo menos 2 e 2)`);
    if (certa.instantes < 20) f.push(`só ${certa.instantes} instantes`);
    // O pulso dos cabos das salas que trabalham também é redesenho parcial (quando o pacote tem `cabos`).
    if (grupos.cabos && !(certa.pulsos > 0)) f.push("o pulso dos cabos não foi redesenhado nenhuma vez (a prova não o cobre)");
    // O sensor: as mudanças dele saem por recorte (quando o pacote tem `distritos` e `moveis`).
    const sn = certa.sensor;
    if (!sn || sn.instantes < 20) f.push(`o trecho do sensor teve ${sn?.instantes ?? 0} instantes (esperado pelo menos 20)`);
    else if (grupos.distritos && sn.recortes < sn.instantes - 1) f.push(`só ${sn.recortes} dos ${sn.instantes} instantes do sensor saíram por recorte (esperado todos, menos um no máximo)`);
    if (grupos.moveis && !(sn?.moveis >= 10)) f.push(`a malha do que se move foi refeita ${sn?.moveis ?? 0} vezes (esperado pelo menos 10: engrenagem, caminhão, visitante)`);
    if (grupos.distritos && !(sn?.montagens >= 5)) f.push(`os distritos foram montados ${sn?.montagens ?? 0} vezes (esperado pelo menos 5: bancada, contêiner, caminhão, relógio)`);
    // Marco 4: o arquivo e o campus (quando o pacote traz os grupos `arquivo` e `campus`).
    const ar = certa.arquivo;
    if (!ar || ar.comDiferenca) f.push(`o trecho do arquivo teve ${ar?.comDiferenca ?? "?"} instantes com diferença`);
    if (grupos.arquivo && !(ar?.voos >= 1)) f.push("nenhuma caixa voou do porão (a sala que acorda não saiu do arquivo)");
    if (grupos.arquivo && !(ar?.recortes >= 8)) f.push(`só ${ar?.recortes ?? 0} instantes do arquivo saíram por recorte (esperado pelo menos 8: a caixa nova e o voo)`);
    const ca = certa.campus;
    if (!ca || ca.comDiferenca) f.push(`o trecho do campus teve ${ca?.comDiferenca ?? "?"} instantes com diferença`);
    if (grupos.campus) {
      if (ca?.soLocal && ca.predios !== 1) f.push(`o trecho do campus pulou o outro prédio num mundo com ${ca.predios} prédios`);
      if (ca?.soLocal && !(ca.instantes >= 1)) f.push("o trecho do campus não subiu a câmera na forma de um prédio só");
      if (!ca?.soLocal && !(ca?.recortes >= 20)) f.push(`só ${ca?.recortes ?? 0} instantes do campus saíram por recorte (esperado pelo menos 20)`);
      if (ca?.soLocal) console.log(`[${config.nome}] campus: forma com um prédio só, o trecho só sobe a câmera (o foco não tem para onde andar); recorte, foco e troca de âncora do campus são cobrados nas formas real e cheia`);
      else if (!ca?.trocaDeAncora || ca.trocaDeAncora.mudados !== 0 || ca.trocaDeAncora.maior > 2) f.push(`a troca de âncora mudou ${ca?.trocaDeAncora?.mudados ?? "?"} pixels (esperado 0; ${ca?.trocaDeAncora?.diferentes ?? "?"} com até ${ca?.trocaDeAncora?.maior ?? "?"} nível de diferença)`);
    }
  }
  if (estragada.erro) f.push(`a prova estragada não rodou: ${estragada.erro}`);
  else if (!estragada.comDiferenca) f.push("com o recorte estragado a prova passou: ela não pega o erro");
  console.log(`[${config.nome}] certa: ${linha(certa)}`);
  if (!certa.erro) for (const p of certa.passos) console.log(`  ${String(p.t).padStart(5)} ms  ${p.desenho.padEnd(7)} ${String(p.passadas).padStart(2)} passadas  ${String(p.diferentes).padStart(6)} px  ${p.rotulo}`);
  console.log(`[${config.nome}] certa: pulso redesenhado ${certa.pulsos ?? 0} vezes (${certa.pecasDoPulso ?? 0} pedaços)`);
  console.log(`[${config.nome}] estragada: ${linha(estragada)}`);
  if (!estragada.erro) for (const p of estragada.passos.filter((x) => x.diferentes)) console.log(`  ${String(p.t).padStart(5)} ms  ${p.desenho.padEnd(7)} ${String(p.diferentes).padStart(6)} px diferentes (maior ${p.maior})  ${p.rotulo}`);
  // Os estragos de cada grupo opcional só rodam quando o pacote traz o grupo.
  if (grupos.cabos) {
    const pulsoEstragado = await rodar("pulso", config);
    resultado[config.url].pulsoEstragado = pulsoEstragado;
    console.log(`[${config.nome}] pulso estragado: ${linha(pulsoEstragado)}`);
    if (pulsoEstragado.erro) f.push(`a prova do pulso estragado não rodou: ${pulsoEstragado.erro}`);
    else if (!pulsoEstragado.comDiferenca) f.push("com o pulso estragado a prova passou: ela não pega o erro");
  }
  if (grupos.distritos) {
    const sensorEstragado = await rodar("sensor", config);
    resultado[config.url].sensorEstragado = sensorEstragado;
    console.log(`[${config.nome}] sensor estragado: ${linha(sensorEstragado)}; no trecho do sensor, ${sensorEstragado.sensor?.comDiferenca ?? "?"} com diferença`);
    if (!sensorEstragado.erro) for (const p of sensorEstragado.passos.filter((x) => x.diferentes)) console.log(`  ${String(p.t).padStart(5)} ms  ${p.desenho.padEnd(7)} ${String(p.diferentes).padStart(6)} px diferentes  ${p.rotulo}`);
    if (sensorEstragado.erro) f.push(`a prova do sensor estragado não rodou: ${sensorEstragado.erro}`);
    else if (!sensorEstragado.sensor?.comDiferenca) f.push("com o sensor estragado a prova passou: ela não pega o erro");
  }
  if (!config.antialias) {
    const soLocal = certa.campus?.soLocal;
    for (const [estrago, trecho, pegou, ativo] of [
      ["arquivo", "arquivo", (r) => r.arquivo?.comDiferenca > 0, grupos.arquivo],
      ["campus", "campus", (r) => r.campus?.comDiferenca > 0, grupos.campus && !soLocal],
      ["foco", "campus", (r) => r.campus?.comDiferenca > 0, grupos.campus && !soLocal],
      ["ancora", "campus", (r) => r.campus?.trocaDeAncora?.mudados > 0, grupos.campus && !soLocal],
    ].filter(([, , , ativo]) => ativo)) {
      const r = await rodar(estrago, config);
      resultado[config.url][`${estrago}Estragado`] = r;
      console.log(`[${config.nome}] ${estrago} estragado: ${linha(r)}; no trecho ${trecho}: ${JSON.stringify(r[trecho] ? { comDiferenca: r[trecho].comDiferenca, pixels: r[trecho].pixelsDiferentes, trocaDeAncora: r[trecho].trocaDeAncora?.mudados } : null)}`);
      if (r.erro) f.push(`a prova do ${estrago} estragado não rodou: ${r.erro}`);
      else if (!pegou(r)) f.push(`com o ${estrago} estragado a prova passou: ela não pega o erro`);
    }
  }
  const ar = resultado[config.url].certa?.arquivo;
  const ca = resultado[config.url].certa?.campus;
  if (ar) console.log(`[${config.nome}] certa, arquivo: ${ar.instantes} instantes (${ar.recortes} por recorte, ${ar.inteiros} inteiros), ${ar.comDiferenca} com diferença, ${ar.voos} voo(s)`);
  if (ca) console.log(`[${config.nome}] certa, campus: ${ca.instantes} instantes (${ca.recortes} por recorte, ${ca.inteiros} inteiros, ${ca.nada} sem desenho), ${ca.comDiferenca} com diferença; troca de âncora ${JSON.stringify(ca.trocaDeAncora)}`);
  falhas.push(...f.map((x) => `${config.nome}: ${x}`));
}
writeFileSync(join(saidas, `recorte-${forma}${sufixo}.json`), JSON.stringify(resultado, null, 2));
if (falhas.length) {
  console.log(`REPROVADO recorte/${forma}`);
  for (const f of falhas) console.log(`  - ${f}`);
  process.exit(1);
}
console.log(`ok recorte/${forma} (com e sem MSAA)`);
