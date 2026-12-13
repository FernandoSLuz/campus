// Os cabos do andar: cada sala liga ao rack do modelo dela por uma calha rente ao chão. A rota é fixa e
// sai só da planta (nada aqui depende do estado). Cada provedor tem a rota dele e nenhum pedaço é de dois
// provedores:
// - o tronco corre na frente da laje, o único lugar do andar que a câmera vê de longe, numa faixa por vão
//   de provedor (a do vão que vira primeiro fica encostada na laje, as outras à frente dela);
// - na primeira coluna de vãos, o do fundo sobe pela margem entre a laje e a sala dos servidores e
//   atravessa na linha do próprio vão; o do meio e o da frente entram pela frente da sala dos servidores e
//   sobem pela faixa à esquerda dos vãos, cada um na sua linha;
// - na segunda coluna, o do meio e o da frente sobem pelo vão entre as colunas, e o do fundo contorna pela
//   frente da sala dos servidores e sobe pela faixa da direita.
// As salas do fundo descem ao tronco pelo vão entre as salas da frente; a da última coluna desce pela
// margem da laje, ou segue pela altura do corredor até a rota do provedor dela quando esta passa ali.
// Onde a rota de um provedor atravessa a de outro, a que corre em z passa por cima numa ponte.
//
// A malha é uma só para o andar. Cada trecho é cortado em pedaços curtos (de até PASSO) e cada quina,
// encontro de trechos ou ponte é um pedaço à parte: o pulso (pagina/cena.js) acende e apaga pedaços pela
// cor, sem remontar nada. Pedaço repetido (a faixa que duas salas do mesmo provedor usam) é desenhado uma vez só.
// Topo e contorno externo fechados para a câmera em qualquer azimute.

import * as THREE from "three";
import { atualizarCorrente, prepararCorrente } from "./corrente.js";
import { FILEIRA_DO_VAO, racksDoProvedor } from "./modelos.js";

const LAJE = 0.2;
/** Quanto a laje desenhada passa da planta do andar (o mesmo de `montarAndar`). */
const BEIRA_DA_LAJE = 0.3;
/** Largura da calha, quanto ela sobe acima do chão, o comprimento máximo de um pedaço e onde a descida fica na sala. */
// A calha é rasa (0,015) no chão da laje. A trilha da fila passa por cima dela. Sobre a
// passadeira do corredor (0,025) ela sobe para 0,04, senão sumia dentro dela.
// `borda`: do meio do tronco à borda da laje desenhada (0,3 além da planta): o tronco é uma calha encostada
// na face da frente da laje, da altura dela, no chão da praça. Em cima da laje não há lugar: a placa de
// pé de cada sala cobriria, na tela, o que passa atrás dela, e os pés dela vão até 0,16 da borda.
// `margem`: do meio da descida à parede direita da sala: depois do fim do caminho da porta (0,5), antes
// da parede da vizinha.
// `faixa`: de uma faixa do tronco à seguinte, com uma coluna de vãos (até três provedores) e com mais
// (seis faixas têm de caber entre a laje e o tapete da sua mesa). `ponte`: quanto a ponte sobe acima do
// cano que ela atravessa e a meia medida dela ao longo do cano que sobe.
export const CABO = { largura: 0.2, alto: 0.015, altoNaPassadeira: 0.04, altoNoVao: 0.045, passo: 0.6, descida: 2.75, borda: 0.1, margem: 0.62, faixa: 0.5, faixaApertada: 0.31, ponte: { sobe: 0.035, meia: 0.14 } };
/** Entre canos de provedores diferentes, na planta, fora das pontes: mais perto, de longe, viram um cano só. */
export const FOLGA_ENTRE_ROTAS = 0.1;
/** O mínimo que uma ponte fica acima do cano que ela atravessa (abaixo disso lê-se como junção em cruz). */
export const SUBIDA_MINIMA_DA_PONTE = 0.03;
const chave = (x, z) => `${x.toFixed(3)},${z.toFixed(3)}`;
const dentro = ([cx, cz], [l, p], x, z, folga = 0) => Math.abs(x - cx) <= l / 2 + folga && Math.abs(z - cz) <= p / 2 + folga;

/** O piso elevado de cada vão (o mesmo bloco de `montarAndar`): l − 0,2 por p − 0,2. */
const noVao = (P, x, z) => P.VAGAS.some((v) => dentro(v.centro, [v.tamanho[0] - 0.2, v.tamanho[1] - 0.2], x, z, -0.001));

/** A altura do chão e do topo da calha num ponto: laje do andar ou da sala dos servidores, piso do vão, ou a praça (canaleta). */
function alturas(P, x, z) {
  // No vão, o topo passa da sombra do vão (PISO + 0,03): o pulso redesenha a calha sobre o quadro guardado.
  if (noVao(P, x, z)) return { base: LAJE + 0.05, topo: LAJE + 0.05 + CABO.altoNoVao };
  const [cx, cz] = P.CORREDOR.centro;
  const [cl, cp] = P.CORREDOR.tamanho;
  if (dentro([cx, cz + 0.15], [cl - 4, cp - 1.1], x, z, 0.01)) return { base: LAJE, topo: LAJE + CABO.altoNaPassadeira };
  const naLaje = dentro(P.ANDAR.centro, P.ANDAR.tamanho, x, z, BEIRA_DA_LAJE) || dentro(P.DATA_CENTER.centro, [P.DATA_CENTER.tamanho[0], P.DATA_CENTER.tamanho[1] + 0.6], x, z);
  return { base: naLaje ? LAJE : 0, topo: LAJE + CABO.alto };
}

/** A coluna (da esquerda para a direita) e a linha (do fundo para a frente) de cada vão da planta. */
function lugaresDosVaos(P) {
  const xs = [...new Set(P.VAGAS.map((v) => v.centro[0]))].sort((a, b) => a - b);
  return P.VAGAS.map((v) => ({ col: xs.indexOf(v.centro[0]), lin: P.VAGAS.filter((u) => u.centro[0] === v.centro[0] && u.centro[1] < v.centro[1]).length }));
}

/**
 * A rota do provedor do vão `ip`, do tronco até a frente dos racks dele: `vira` (o x em que ele deixa o
 * tronco), `depois` (os pontos seguintes, até a linha da frente dos racks) e a linha dos racks.
 */
function espinhaDoVao(P, ip) {
  const { col, lin } = lugaresDosVaos(P)[ip];
  const { centro: [vx, vz], tamanho: [vl, vp] } = P.VAGAS[ip];
  const [dx, dz] = P.DATA_CENTER.centro;
  const [dl, dp] = P.DATA_CENTER.tamanho;
  const esquerda = dx - dl / 2;
  // A linha da frente dos racks do vão (as mesmas medidas de `montarAndar`).
  const zFrente = vz - vp / 2 + 0.6 + 0.36;
  const zLinha = zFrente + 0.25;
  if (col === 0) {
    // Fundo: pelo meio da margem entre a laje e a sala dos servidores, e atravessa na linha do vão.
    // Meio e frente: pela faixa à esquerda dos vãos (de 1 módulo), o da frente mais perto deles (vira antes).
    const xLaje = P.ANDAR.centro[0] + P.ANDAR.tamanho[0] / 2 + BEIRA_DA_LAJE;
    const x = lin === 0 ? (xLaje + esquerda) / 2 : lin === 1 ? esquerda + 0.3 : esquerda + 0.75;
    return { vira: x, depois: [[x, zLinha]], zFrente, zLinha };
  }
  // O meio do vão de 0,5 entre esta coluna e a anterior.
  const meio = vx - vl / 2 - 0.25;
  if (lin === 0) {
    // Fundo: sobe até a face da frente da sala dos servidores, corre encostado nela até a faixa da direita
    // da coluna e sobe por ela (o ar-condicionado sai dali quando há esta coluna).
    const xSobe = meio + 0.55;
    const xDireita = vx + vl / 2 + 0.5;
    const zFace = dz + dp / 2 + 0.3 + CABO.borda;
    return { vira: xSobe, depois: [[xSobe, zFace], [xDireita, zFace], [xDireita, zLinha]], zFrente, zLinha };
  }
  // Meio e frente dividem o vão entre as colunas, um cano de cada lado (0,03 de folga para o piso do vão
  // de um lado e para a placa de pé do outro); o da frente fica do lado dos vãos dele, porque vira antes.
  const x = lin === 1 ? meio - 0.19 : meio + 0.15;
  return { vira: x, depois: [[x, zLinha]], zFrente, zLinha };
}

/** O z da faixa do tronco de cada vão: na ordem em que eles viram, para nenhuma subida cruzar a faixa de outro. */
function faixaDoTronco(P, ip) {
  const viradas = P.VAGAS.map((_, i) => espinhaDoVao(P, i).vira);
  const ordem = viradas.filter((x) => x < viradas[ip] - 1e-6).length;
  const zb = P.ANDAR.centro[1] + P.ANDAR.tamanho[1] / 2 + BEIRA_DA_LAJE + CABO.borda;
  return zb + ordem * (P.VAGAS.length > 3 ? CABO.faixaApertada : CABO.faixa);
}

/** Tira dos pontos de uma rota os repetidos, os do meio de um trecho reto e a ida e volta pelo mesmo trecho. */
function enxugar(pontos) {
  const igual = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6;
  const saida = [];
  for (const q of pontos) {
    if (saida.length && igual(q, saida.at(-1))) continue;
    while (saida.length > 1) {
      const [a, b] = [saida.at(-2), saida.at(-1)];
      const reto = Math.abs((b[0] - a[0]) * (q[1] - b[1]) - (b[1] - a[1]) * (q[0] - b[0])) < 1e-9;
      if (!reto) break;
      saida.pop();
      if (igual(q, a)) break;
    }
    if (!saida.length || !igual(q, saida.at(-1))) saida.push(q);
  }
  return saida;
}

/** A rota de uma sala até o rack do modelo dela, em pontos [x, z] com trechos retos; null sem rack. */
export function rotaDoCabo({ dados, P }, sala) {
  const cabo = sala.cabo;
  if (!cabo || !P.SALAS[sala.id]) return null;
  const ip = dados.provedores.findIndex((p) => p.id === cabo.provedor);
  const vaga = P.VAGAS[ip];
  // O rack de cada modelo fica na ordem dos ids (a mesma de `montarAndar`): a do uso muda, o rack não.
  const k = racksDoProvedor(dados.provedores[ip]).findIndex((m) => m.id === cabo.modelo);
  if (!vaga || k < 0) return null;
  const { centro: [cx, cz], tamanho: [pl, pr] } = P.SALAS[sala.id];
  // Toda sala sai da borda da frente dela, à direita do poste da placa. A da frente vai direto à faixa do
  // provedor dela no tronco; a do fundo cruza o corredor e desce pelo vão entre as salas da frente (na
  // última coluna, pela margem da laje), onde a parede e a placa da vizinha cobrem parte do caminho.
  // (O cabo nasce um pouco à frente da borda da sala: encostado no piso dela, o topo dele empataria em
  // profundidade com a face do piso, e o pulso redesenharia esse empate do lado errado.)
  const espinha = espinhaDoVao(P, ip);
  const zi = faixaDoTronco(P, ip);
  const zt = P.CORREDOR.centro[1] + P.CORREDOR.tamanho[1] / 2 - 0.25;
  const xm = Math.max(...Object.values(P.SALAS).map((q) => q.centro[0] + q.tamanho[0] / 2)) + CABO.margem;
  const xd = cx + CABO.descida;
  const xv = cx + pl / 2 + CABO.margem;
  const doFundo = cz < P.CORREDOR.centro[1];
  const inicio = [xd, cz + pr / 2 + CABO.largura / 2 + 0.03];
  const xRack = vaga.centro[0] + FILEIRA_DO_VAO.rack.x0 + k * FILEIRA_DO_VAO.rack.passo;
  const doTronco = [[espinha.vira, zi], ...espinha.depois, [xRack, espinha.zLinha]];
  let pontos;
  if (!doFundo) pontos = [inicio, [xd, zi], ...doTronco];
  else if (xv < xm - 1e-6) pontos = [inicio, [xd, zt], [xv, zt], [xv, zi], ...doTronco];
  else {
    // A sala do fundo da última coluna da laje já está ao lado da sala dos servidores: se a rota do provedor
    // dela passa pela altura do corredor (um trecho que sobe e cruza z = zt), ela segue reto até lá em vez
    // de descer ao tronco e subir de novo. Num andar com colunas vagas, a última sala ocupada não está ao
    // lado de nada: desce ao tronco como as outras (senão o cano correria o corredor vazio inteiro).
    // Só vale para subida antes da primeira coluna de vãos: mais adiante o cano cruzaria a sala dos
    // servidores entre duas fileiras de vãos, atrás da parede de fundo dos da frente.
    const antesDosVaos = Math.min(...P.VAGAS.map((v) => v.centro[0] - v.tamanho[0] / 2));
    const naUltimaColuna = cx + pl / 2 > P.ANDAR.centro[0] + P.ANDAR.tamanho[0] / 2 - 1;
    const sobe = !naUltimaColuna ? -1 : doTronco.findIndex(([x, z], i) => i < doTronco.length - 1 && Math.abs(doTronco[i + 1][0] - x) < 1e-6 && x > xm && x < antesDosVaos - CABO.largura / 2 && zt > Math.min(z, doTronco[i + 1][1]) + CABO.largura && zt < Math.max(z, doTronco[i + 1][1]) - CABO.largura);
    pontos = sobe >= 0 ? [inicio, [xd, zt], [doTronco[sobe][0], zt], ...doTronco.slice(sobe + 1)] : [inicio, [xd, zt], [xm, zt], [xm, zi], ...doTronco];
  }
  return { inicio, doFundo, pontos: enxugar(pontos), plugue: { x: xRack, z0: espinha.zFrente + 0.03, z1: espinha.zLinha - CABO.largura / 2 } };
}

// A face superior de cada trecho conserva os seis vértices em ordem para
// redesenho parcial. As laterais são reunidas depois de resolver as junções.
function superficie(a, c, b, d, topo) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([
    a, topo, c, a, topo, d, b, topo, d, a, topo, c, b, topo, d, b, topo, c,
  ], 3));
  return g;
}

/** Cancela as faces internas, inclusive no encontro de três ramais. Em
 * alturas diferentes sobra só o espelho do degrau. Funde todo lado reto
 * numa faixa, sem repetir uma parede a cada fração de módulo do pulso. */
function fecharLaterais(pincel, pecas, cor) {
  const bordas = new Map();
  for (const { caixa: [x, z, X, Z], base, topo, provedor } of pecas) {
    for (const [a, b, de, ate, direcao] of [[x, X, z, Z, 1], [z, Z, x, X, 2]]) {
      for (const sinal of [-1, 1]) {
        const fixo = sinal === 1 ? b : a;
        const chave = [provedor, direcao, fixo.toFixed(4), de.toFixed(4), ate.toFixed(4)].join("|");
        const outra = bordas.get(chave);
        if (outra && Math.abs(topo - outra.topo) < 1e-5) bordas.delete(chave);
        else if (outra && outra.topo > topo) outra.base = Math.max(outra.base, topo);
        else bordas.set(chave, { provedor, direcao: direcao * sinal, de, ate, fixo, base: Math.max(base, outra?.topo ?? base), topo });
      }
    }
  }
  const grupos = new Map();
  for (const f of bordas.values()) {
    const k = [f.provedor, f.direcao, f.fixo.toFixed(4), f.base, f.topo].join("|");
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(f);
  }
  const vertices = [];
  for (const grupo of grupos.values()) {
    grupo.sort((a, b) => a.de - b.de);
    for (let i = 0; i < grupo.length; i++) {
      const { direcao, fixo, de, base, topo } = grupo[i];
      let ate = grupo[i].ate;
      while (i + 1 < grupo.length && Math.abs(grupo[i + 1].de - ate) < 1e-5) ate = grupo[++i].ate;
      const p = (u, h) => Math.abs(direcao) === 1 ? [fixo, h, u] : [u, h, fixo];
      const [a, b] = direcao === 1 || direcao === -2 ? [ate, de] : [de, ate];
      vertices.push(...p(a, base), ...p(b, base), ...p(b, topo), ...p(a, base), ...p(b, topo), ...p(a, topo));
    }
  }
  if (!vertices.length) return;
  const geometria = new THREE.BufferGeometry();
  geometria.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  pincel.geometria(geometria, cor);
}

// Terminais fechados em todo o perímetro, também quando vistos pelo fundo.
function terminal(x0, z0, x1, z1, base, topo) {
  const g = new THREE.BoxGeometry(x1 - x0, topo - base, z1 - z0).toNonIndexed();
  return g.translate((x0 + x1) / 2, (base + topo) / 2, (z0 + z1) / 2);
}

/** A distância na planta entre duas caixas [x0, z0, x1, z1] (0 se se tocam ou se cobrem). */
const entreCaixas = (a, b) => {
  const dx = Math.max(a[0] - b[2], b[0] - a[2]);
  const dz = Math.max(a[1] - b[3], b[1] - a[3]);
  return Math.max(dx, dz, 0) === 0 ? 0 : dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
};

/**
 * Confere os pedaços desenhados (não a planta das rotas) e devolve o que está errado, em texto:
 *  - canos de provedores diferentes a menos de `FOLGA_ENTRE_ROTAS`, fora do cruzamento em ponte dos dois
 *    (só os pedaços em volta de uma ponte de um deles sobre o outro ficam de fora da conta);
 *  - ponte que não fica `SUBIDA_MINIMA_DA_PONTE` acima do cano que atravessa, ou sem cano embaixo;
 *  - cano dentro de uma coluna de vãos da sala dos servidores, fora do vão do próprio provedor (passaria
 *    pelo vão de outro, ou entre duas fileiras, atrás da parede de fundo dos vãos da frente).
 */
export function conferirPecas({ dados, P }, pecas) {
  const erros = new Set();
  const par = (a, b) => [a, b].sort().join(" e ");
  const canos = pecas.filter((q) => !q.ponte);
  const pontes = pecas.filter((q) => q.ponte);
  for (const a of canos) {
    for (const b of canos) {
      if (a.provedor >= b.provedor) continue;
      const d = entreCaixas(a.caixa, b.caixa);
      if (d >= FOLGA_ENTRE_ROTAS - 1e-6) continue;
      const naPonte = pontes.some((q) => ((q.provedor === a.provedor && q.sobre.includes(b.provedor)) || (q.provedor === b.provedor && q.sobre.includes(a.provedor))) && entreCaixas(q.caixa, a.caixa) < 0.3 && entreCaixas(q.caixa, b.caixa) < 0.3);
      if (!naPonte) erros.add(`${par(a.provedor, b.provedor)} a ${d.toFixed(2)} um do outro em (${a.centro[0].toFixed(2)}, ${a.centro[2].toFixed(2)}); o mínimo é ${FOLGA_ENTRE_ROTAS}`);
    }
  }
  for (const q of pontes) {
    const embaixo = canos.filter((c) => c.provedor !== q.provedor && entreCaixas(c.caixa, q.caixa) === 0 && Math.min(c.caixa[2], q.caixa[2]) - Math.max(c.caixa[0], q.caixa[0]) > 1e-6 && Math.min(c.caixa[3], q.caixa[3]) - Math.max(c.caixa[1], q.caixa[1]) > 1e-6);
    if (!embaixo.length) erros.add(`ponte de ${q.provedor} sem cano de outro provedor embaixo em (${q.centro[0].toFixed(2)}, ${q.centro[2].toFixed(2)})`);
    const sobe = Math.min(...embaixo.map((c) => q.topo - c.topo));
    if (embaixo.length && sobe < SUBIDA_MINIMA_DA_PONTE - 1e-6) erros.add(`ponte de ${q.provedor} só ${sobe.toFixed(3)} acima do cano que atravessa em (${q.centro[0].toFixed(2)}, ${q.centro[2].toFixed(2)}); o mínimo é ${SUBIDA_MINIMA_DA_PONTE}`);
  }
  const [, dcz] = P.DATA_CENTER.centro;
  const [, dcp] = P.DATA_CENTER.tamanho;
  for (const q of pecas) {
    const [x, , z] = q.centro;
    if (Math.abs(z - dcz) > dcp / 2) continue;
    const naColuna = P.VAGAS.some((v) => Math.abs(x - v.centro[0]) < v.tamanho[0] / 2 - 1e-6);
    const dele = P.VAGAS[dados.provedores.findIndex((p) => p.id === q.provedor)];
    if (naColuna && !(dele && dentro(dele.centro, dele.tamanho, x, z, 1e-6))) erros.add(`cano de ${q.provedor} na coluna dos vãos, fora do vão dele, em (${x.toFixed(2)}, ${z.toFixed(2)})`);
  }
  return [...erros];
}

/**
 * Monta os cabos das salas com `cabo` num pincel novo. Devolve a malha (ou null), os pedaços (o intervalo
 * de vértices de cada um na malha, o centro, o provedor dono e se ele é de quina ou ponte), o caminho de
 * cada sala (os pedaços em ordem, da sala ao rack, com a distância de cada um até o rack), as formas para a
 * conferência do palco e os `conflitos`: lugares onde canos de dois provedores se encostam ou correm um
 * sobre o outro (tem de ser nenhum; cruzar em ponte não é conflito).
 */
export function montarCalhas({ dados, P, kit }, cores) {
  const semEnergia = new Set(dados.provedores.filter((p) =>
    ["desligado", "deslogado", "ausente"].includes(p.estado) || (p.cota === 0 && !p.parcial)
  ).map((p) => p.id));
  const rotas = dados.salas.map((s) => [s, rotaDoCabo({ dados, P }, s)]).filter(([, r]) => r);
  if (!rotas.length) return { malha: null, pecas: [], caminhos: {}, formas: [], ligacoes: [], conflitos: [] };
  const w = CABO.largura;
  // As quinas e encontros de cada provedor: todo ponto de rota de toda sala dele. Um trecho que passa por um deles é cortado ali.
  const juncoes = new Map();
  for (const [sala, r] of rotas) {
    const dele = juncoes.get(sala.cabo.provedor) ?? juncoes.set(sala.cabo.provedor, new Map()).get(sala.cabo.provedor);
    for (const [x, z] of r.pontos) dele.set(chave(x, z), [x, z]);
  }
  // Onde a rota de um provedor atravessa a de outro: o trecho que corre em z ganha uma ponte ali. Dois
  // trechos de provedores diferentes que correm lado a lado a menos de uma largura, ou que se encontram
  // numa ponta, são conflito (a rota de cada um sai da planta para isso não acontecer).
  const trechos = rotas.flatMap(([sala, r]) => r.pontos.slice(0, -1).map((a, t) => {
    const b = r.pontos[t + 1];
    const emX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
    return { prov: sala.cabo.provedor, emX, fixo: emX ? a[1] : a[0], de: Math.min(emX ? a[0] : a[1], emX ? b[0] : b[1]), ate: Math.max(emX ? a[0] : a[1], emX ? b[0] : b[1]) };
  }));
  const pontes = new Map();
  // De quem é o cano sob cada ponte (pelo ponto do cruzamento).
  const sobre = new Map();
  const conflitos = new Set();
  for (const s of trechos) {
    for (const t of trechos) {
      if (t.prov === s.prov) continue;
      if (s.emX === t.emX) {
        if (Math.abs(s.fixo - t.fixo) < w - 1e-6 && Math.min(s.ate, t.ate) - Math.max(s.de, t.de) > -w) conflitos.add([s.prov, t.prov].sort().join(" e ") + ` lado a lado em ${s.emX ? "z" : "x"} = ${s.fixo.toFixed(2)}`);
        continue;
      }
      if (s.emX) continue;
      // `s` corre em z e `t` em x: cruzam em (s.fixo, t.fixo).
      if (s.fixo <= t.de - w / 2 || s.fixo >= t.ate + w / 2 || t.fixo <= s.de - w / 2 || t.fixo >= s.ate + w / 2) continue;
      const folga = CABO.ponte.meia + w / 2;
      if (t.fixo < s.de + folga || t.fixo > s.ate - folga || s.fixo < t.de + w / 2 || s.fixo > t.ate - w / 2) conflitos.add([s.prov, t.prov].sort().join(" e ") + ` encostam em (${s.fixo.toFixed(2)}, ${t.fixo.toFixed(2)})`);
      else (pontes.get(s.prov) ?? pontes.set(s.prov, new Map()).get(s.prov)).set(chave(s.fixo, t.fixo), [s.fixo, t.fixo]);
      (sobre.get(chave(s.fixo, t.fixo)) ?? sobre.set(chave(s.fixo, t.fixo), new Set()).get(chave(s.fixo, t.fixo))).add(t.prov);
    }
  }
  // Onde a altura do chão muda (borda da laje, da sala dos servidores e de cada vão): corte sem quina.
  const [dcx, dcz] = P.DATA_CENTER.centro;
  const [dcl, dcp] = P.DATA_CENTER.tamanho;
  const bordasX = [P.ANDAR.centro[0] + P.ANDAR.tamanho[0] / 2 + BEIRA_DA_LAJE, dcx - dcl / 2, dcx + dcl / 2, ...P.VAGAS.flatMap((v) => [v.centro[0] - (v.tamanho[0] - 0.2) / 2, v.centro[0] + (v.tamanho[0] - 0.2) / 2])];
  const [ccx, ccz] = P.CORREDOR.centro;
  const [ccl, ccp] = P.CORREDOR.tamanho;
  bordasX.push(ccx - (ccl - 4) / 2 - 0.01, ccx + (ccl - 4) / 2 + 0.01);
  const bordasZ = [P.ANDAR.centro[1] + P.ANDAR.tamanho[1] / 2 + BEIRA_DA_LAJE, dcz - dcp / 2 - 0.3, dcz + dcp / 2 + 0.3, ccz + 0.15 - (ccp - 1.1) / 2 - 0.01, ccz + 0.15 + (ccp - 1.1) / 2 + 0.01, ...P.VAGAS.flatMap((v) => [v.centro[1] - (v.tamanho[1] - 0.2) / 2, v.centro[1] + (v.tamanho[1] - 0.2) / 2])];

  const pincel = kit.pincel();
  const pecas = [];
  const formas = [];
  const indice = new Map();
  let vertices = 0;
  const desenhar = (g, cor) => {
    pincel.geometria(g, cor, {});
    const n = g.getAttribute("position").count;
    const faixa = [vertices, vertices + n];
    vertices += n;
    return faixa;
  };
  /**
   * O pedaço de (x0, z0) a (x1, z1) do provedor `prov`, criado uma vez só. `tipo`: "trecho", "quina" ou
   * "ponte" (esta sobe acima do cano que atravessa). `eixo`: "x" ou "z" nos trechos e pontes, null nas quinas.
   */
  const pedaco = (prov, x0, z0, x1, z1, tipo, eixo = null) => {
    const k = `${prov}|${[chave(x0, z0), chave(x1, z1)].sort().join("|")}|${tipo}`;
    if (indice.has(k)) return indice.get(k);
    const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    const chao = alturas(P, mx, mz);
    const topo = chao.topo + (tipo === "ponte" ? CABO.ponte.sobe : 0);
    // A ponte é uma fita suspensa. Mesmo de lado se vê o fio passando sob ela.
    const base = tipo === "ponte" ? topo - 0.018 : chao.base;
    const apagado = semEnergia.has(prov);
    const caixa = [Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)];
    const [inicio, fim] = desenhar(superficie(...caixa, topo), apagado ? cores.apagada : cores.calha);
    const i = pecas.length;
    pecas.push({ inicio, fim, eixo, apagado, centro: [mx, topo, mz], quina: tipo !== "trecho", ponte: tipo === "ponte", sobre: tipo === "ponte" ? [...(sobre.get(chave(mx, mz)) ?? [])] : null, provedor: prov, base, topo, caixa });
    // Cada pedaço é uma forma para a conferência (um trecho longo inteiro acusaria cobertura que não há).
    const [a0, b0, a1, b1] = caixa;
    formas.push({ nome: `cabo pedaço ${pecas.length - 1}`, tipo: "cabo", sala: null, poli: [[a0, b0], [a1, b0], [a1, b1], [a0, b1]], y0: base, y1: topo });
    indice.set(k, i);
    return i;
  };
  const quina = (prov, [x, z]) => pedaco(prov, x - w / 2, z - w / 2, x + w / 2, z + w / 2, "quina");
  const ponte = (prov, [x, z]) => pedaco(prov, x - w / 2, z - CABO.ponte.meia, x + w / 2, z + CABO.ponte.meia, "ponte", "z");

  const caminhos = Object.create(null);
  const plugues = new Set();
  const ligacoes = [];
  // O plugue no pé do rack e a tomada de cada sala: peças do cabo, fora do pulso, desenhadas antes dos
  // pedaços. Onde o topo de um pedaço encosta nelas na mesma profundidade, ganha quem é desenhado depois:
  // assim ganha o pedaço, no quadro inteiro e no redesenho do pulso.
  for (const [sala, rota] of rotas) {
    const { plugue } = rota;
    const yv = alturas(P, plugue.x, (plugue.z0 + plugue.z1) / 2);
    // Duas salas no mesmo modelo dividem o plugue.
    if (!plugues.has(chave(plugue.x, plugue.z0))) {
      plugues.add(chave(plugue.x, plugue.z0));
      desenhar(terminal(plugue.x - 0.07, plugue.z0, plugue.x + 0.07, plugue.z1, yv.base, yv.topo + 0.02), cores.tomada);
      formas.push({ nome: `plugue ${sala.id}`, tipo: "cabo", sala: null, poli: [[plugue.x - 0.07, plugue.z0], [plugue.x + 0.07, plugue.z0], [plugue.x + 0.07, plugue.z1], [plugue.x - 0.07, plugue.z1]], y0: yv.base, y1: yv.topo + 0.02 });
    }
    const [sx, sz] = rota.inicio;
    // Caixa de piso na borda da frente da sala, sobre o começo do cabo.
    desenhar(terminal(sx - 0.17, sz - 0.08, sx + 0.17, sz + 0.1, LAJE, LAJE + 0.06), cores.tomada);
  }
  for (const [sala, rota] of rotas) {
    const prov = sala.cabo.provedor;
    const lista = [];
    let andado = 0;
    const marcar = (i, d, sentido = 0) => {
      pecas[i].sentido = sentido;
      lista.push({ peca: i, d });
    };
    marcar(quina(prov, rota.pontos[0]), 0);
    for (let t = 0; t < rota.pontos.length - 1; t++) {
      const [a, b] = [rota.pontos[t], rota.pontos[t + 1]];
      const eixoX = Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]);
      const [ia, ib] = eixoX ? [a[0], b[0]] : [a[1], b[1]];
      const fixo = eixoX ? a[1] : a[0];
      const sentido = Math.sign(ib - ia);
      const comprimento = Math.abs(ib - ia);
      // Os cortes do trecho, cada um com a meia medida do que fica nele (0: corte simples): a grade global
      // de PASSO, as bordas de altura, as quinas do provedor que caem nele e as pontes sobre outro provedor.
      const cortes = new Map([[ia, w / 2], [ib, w / 2]]);
      const daPonte = new Set();
      const [lo, hi] = [Math.min(ia, ib), Math.max(ia, ib)];
      for (const [jx, jz] of juncoes.get(prov).values()) {
        const [ja, jf] = eixoX ? [jx, jz] : [jz, jx];
        if (Math.abs(jf - fixo) < 1e-6 && ja > lo && ja < hi) cortes.set(ja, w / 2);
      }
      if (!eixoX) {
        for (const [px, pz] of pontes.get(prov)?.values() ?? []) {
          if (Math.abs(px - fixo) > 1e-6 || pz <= lo || pz >= hi || cortes.has(pz)) continue;
          cortes.set(pz, CABO.ponte.meia);
          daPonte.add(pz);
        }
      }
      for (let g = Math.ceil(lo / CABO.passo) * CABO.passo; g < hi; g += CABO.passo) if (!cortes.has(g)) cortes.set(g, 0);
      for (const bx of eixoX ? bordasX : bordasZ) if (bx > lo && bx < hi && !cortes.has(bx)) cortes.set(bx, 0);
      // Corte comum colado numa quina ou ponte sai: deixaria um pedaço sob ela.
      const cheios = [...cortes].filter(([, meia]) => meia > 0);
      for (const [v, meia] of [...cortes]) if (!meia && cheios.some(([j, mj]) => Math.abs(j - v) < mj + 0.02)) cortes.delete(v);
      const ordem = [...cortes.keys()].sort((p, q) => (p - q) * sentido).filter((v, i, a) => i === 0 || cortes.get(v) || Math.abs(v - a[i - 1]) > 0.02);
      for (let k = 0; k < ordem.length - 1; k++) {
        // Junto de uma quina ou ponte, o pedaço para antes dela: ela cobre o resto.
        const p0 = ordem[k] + sentido * cortes.get(ordem[k]);
        const p1 = ordem[k + 1] - sentido * cortes.get(ordem[k + 1]);
        if ((p1 - p0) * sentido > 0.005) {
          const i = eixoX ? pedaco(prov, p0, fixo - w / 2, p1, fixo + w / 2, "trecho", "x") : pedaco(prov, fixo - w / 2, p0, fixo + w / 2, p1, "trecho", "z");
          marcar(i, andado + Math.abs((p0 + p1) / 2 - ia), sentido);
        }
        if (cortes.get(ordem[k + 1])) {
          const ponto = eixoX ? [ordem[k + 1], fixo] : [fixo, ordem[k + 1]];
          marcar(daPonte.has(ordem[k + 1]) ? ponte(prov, ponto) : quina(prov, ponto), andado + Math.abs(ordem[k + 1] - ia), daPonte.has(ordem[k + 1]) ? sentido : 0);
        }
      }
      andado += comprimento;
    }
    const total = andado;
    // A chegada é pelo lado esquerdo ou direito da fileira de racks.
    const ajuste = rota.plugue.x * Math.sign(rota.plugue.x - rota.pontos.at(-2)[0]);
    caminhos[sala.id] = { ajuste, pecas: lista.map((x) => x.peca), ateORack: lista.map((x) => total - x.d), comprimento: total };
    ligacoes.push({ sala: sala.id, provedor: prov, modelo: sala.cabo.modelo, inicio: rota.inicio, fim: rota.pontos.at(-1), plugue: [rota.plugue.x, rota.plugue.z0] });
  }
  for (const texto of conferirPecas({ dados, P }, pecas)) conflitos.add(texto);
  fecharLaterais(pincel, pecas, cores.lateral);
  const malha = pincel.malha();
  prepararCorrente(malha, pecas);
  malha.userData.cabos = true;
  return { malha, pecas, caminhos, formas, ligacoes, atualizarCorrente, conflitos: [...conflitos] };
}
