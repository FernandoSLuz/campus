// Prova da sala do Escritório facetado, com as peças de verdade (o mesmo pincel do estilo, sem
// navegador): ninguém atravessa móvel nem parede no caminho da porta até a baia (cada trecho, com a
// largura do corpo de quem anda), e a placa da sala não cobre gente, monitor, marca nem sala vizinha.
// Roda as seis receitas de sala (pela vaga) em seis arrumações de estado, com as quatro baias ocupadas.
// Uma prova que não reprova não vale: o caminho estragado (da porta reto até a cadeira) tem de reprovar.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import * as THREE from "three";

import * as kitDeVerdade from "../pacotes/base/kit.js";
import * as modelos from "../pacotes/base/modelos.js";
import * as planta from "../pacotes/base/planta.js";
import { cruzamento, fecho, porNoLugar, pontosNaTela, sobreposicaoNaTela, varrer } from "../pacotes/base/geometria.js";
import { BAIAS, LAYOUT, estilo } from "../pacotes/escritorio-facetado/estilo.js";
import * as Gente from "../pacotes/escritorio-facetado/gente.js";
import { duracaoDoCaminho, planejarLeitura, planejarPassagens, poseAndando, SENTADO_ANTES_DE_SAIR_S, vistaDasBaias } from "../pagina/passagens.js";
import { criarLivro } from "../nucleo/registro.js";
import { baiasNoLivro } from "../nucleo/mundo.js";
import { baiasDesenhadas } from "../pagina/mundo-para-cena.js";

/** Folga de medida: sobreposição abaixo disto (1 cm) é encosto, não cruzamento. */
const FOLGA = 0.01;

// O kit sem desenho em canvas (o Node não tem): o pincel é o de verdade; placas e sprites são vazios.
const kit = {
  ...kitDeVerdade,
  sombra: () => new THREE.Mesh(),
  sprite: () => new THREE.Sprite(new THREE.SpriteMaterial()),
  placaDeParede: (_, { largura, altura }) => {
    const malha = new THREE.Mesh(new THREE.PlaneGeometry(largura, altura), new THREE.MeshBasicMaterial());
    malha.userData.placaParede = {};
    return malha;
  },
};
// O título do andar mede o texto num canvas: no Node basta uma medida aproximada.
globalThis.document ??= { createElement: () => ({ getContext: () => ({ font: "", measureText: (t) => ({ width: String(t).length * 20 }) }) }) };
const marcas = { geometriaDaMarca: () => null, temMarca: () => false, desenharMarca: () => false, inicial: (t) => String(t ?? "?")[0] };
const camadas = estilo.paleta.camadas;
const cores = { ambiente: camadas.ambientes[0], projeto: camadas.projetos[0], modelo: () => camadas.modelos[0] };
const falsos = JSON.parse(readFileSync(new URL("../pacotes/base/dados-falsos.json", import.meta.url), "utf8"));

const ESTADOS = ["trabalhando", "precisa-de-voce", "erro", "concluido", "dormindo", "parado"];

/** Um andar com as seis salas, os estados girados `giro` casas e as quatro baias ocupadas (metade pedindo). */
function andar(giro) {
  const dados = structuredClone(falsos);
  dados.salas.forEach((s, i) => {
    s.estado = ESTADOS[(i + giro) % ESTADOS.length];
    delete s.troca;
    s.baias = Array.from({ length: BAIAS }, (_, k) => ({ id: `${s.id}-sub${k}`, nome: `Sub ${k}`, estado: (k + i + giro) % 2 ? "precisa-de-voce" : "trabalhando", baia: k, modelo: null }));
  });
  dados.voce.fila = [];
  dados.voce.mais = 0;
  const ctx = estilo.preparar({ dados, planta, kit, marcas, modelos, cores, medir: true });
  estilo.montarAndar(ctx, new THREE.Group());
  const salas = dados.salas.map((sala) => ({ sala, ...estilo.montarSala(ctx, sala, new THREE.Group()) }));
  return { dados, salas, formasDoAndar: ctx.formasDoAndar };
}

/** Todas as poses que um ator pode ter parado (animando, por 12 s), cada uma como pegada. */
function posesDe(ator) {
  const vistas = new Map();
  const com = { ...ator, desde: 0 };
  for (let t = 0; t < 12; t += 1 / 12) {
    const pose = Gente.poseParada(com, t, true);
    if (!vistas.has(pose.chave)) vistas.set(pose.chave, estilo.formaDoAtor(kit, ator, pose.opcoes));
  }
  return [...vistas.entries()].map(([chave, f]) => ({ chave, ...f }));
}

// Um braço pode mudar sem o tronco mudar. Na união, testar cada polígono e altura
// idênticos uma única vez mantém todos os volumes distintos das oito fases da marcha.
function unirPoses(poses) {
  const unicas = new Map();
  for (const pose of poses) for (const p of pose.partes) unicas.set(JSON.stringify(p), p);
  return {
    poli: fecho(poses.flatMap((p) => p.poli)),
    y0: Math.min(...poses.map((p) => p.y0)), y1: Math.max(...poses.map((p) => p.y1)),
    partes: [...unicas.values()],
  };
}

/** A pegada de quem anda, de frente para +z na origem: as formas de todos os passos juntas. */
function pegadaAndando(ator) {
  const passos = new Map();
  for (let t = 0; t < 2; t += 1 / 24) {
    const p = poseAndando([[0, 0], [0, 10]], 0, t, Gente.poseDeQuemAnda);
    if (!passos.has(p.chave)) passos.set(p.chave, estilo.formaDoAtor(kit, ator, p.opcoes, { x: 0, z: 0, rotY: 0 }));
  }
  return unirPoses([...passos.values()]);
}

/** O que o corpo de quem anda varre em cada trecho do caminho. */
function trechos(caminho, andando) {
  return caminho.slice(1).map((b, i) => {
    const a = caminho[i];
    return { i: i + 1, de: a, para: b, ...varrer(andando, Math.atan2(b[0] - a[0], b[1] - a[1]), a, b) };
  });
}

const PESSOAS = new Map();
/** As pegadas de cada ator de um andar em todas as poses (guardadas por aparência e pose). */
function gente(salas) {
  const saida = [];
  for (const { sala, atores } of salas) {
    for (const ator of atores) {
      const chave = `${ator.tipo}|${ator.pose}|${ator.s}|${ator.cabeloTipo}|${ator.pernas}`;
      if (!PESSOAS.has(chave)) PESSOAS.set(chave, posesDe({ ...ator, x: 0, z: 0 }));
      for (const p of PESSOAS.get(chave)) saida.push({ nome: `${ator.chave} (${p.chave})`, sala: sala.id, ator, ...porNoLugar(p, ator.rotY, ator.x, ator.z) });
    }
  }
  return saida;
}

/** O que um caminho cruza: cada trecho contra cada peça e cada pessoa, menos o lugar de quem anda. */
function cruzamentos(caminho, quem, { obstaculos, pessoas, andando }) {
  const achados = [];
  for (const t of trechos(caminho, andando)) {
    for (const o of obstaculos) {
      // A própria cadeira não conta: é nela que quem chega senta.
      if (o.sala === quem.sala && o.tipo === "baia" && o.baia === quem.baia && o.parte === "cadeira") continue;
      const d = cruzamento(t, o);
      if (d > FOLGA) achados.push(`trecho ${t.i} cruza ${o.sala ?? "andar"}/${o.nome} (${d.toFixed(3)})`);
    }
    for (const p of pessoas) {
      if (p.ator.chave === quem.chave) continue;
      const d = cruzamento(t, p);
      if (d > FOLGA) achados.push(`trecho ${t.i} cruza ${p.nome} (${d.toFixed(3)})`);
    }
  }
  return achados;
}

const GIROS = [0, 1, 2, 3, 4, 5];
const ANDARES = GIROS.map(andar);

test("caminhos: da porta até cada baia e de volta, ninguém atravessa móvel, parede nem gente", () => {
  const falhas = [];
  let conferidos = 0;
  for (const [g, { salas, formasDoAndar }] of ANDARES.entries()) {
    const obstaculos = [...formasDoAndar, ...salas.flatMap((s) => s.formas)].filter((f) => f.tipo !== "monitor");
    const pessoas = gente(salas);
    for (const { sala, atores } of salas) {
      for (const quem of atores.filter((a) => a.caminho)) {
        const andando = pegadaAndando(quem);
        // Na entrada a baia ainda está vazia e quem já está sentado fica; na saída, o caminho ao contrário.
        for (const [sentido, caminho] of [["entrada", quem.caminho], ["saída", [...quem.caminho].reverse()]]) {
          conferidos++;
          for (const f of cruzamentos(caminho, quem, { obstaculos, pessoas, andando })) falhas.push(`andar ${g}, ${sala.id}, baia ${quem.baia}, ${sentido}: ${f}`);
        }
      }
    }
  }
  assert.equal(conferidos, GIROS.length * 6 * BAIAS * 2);
  assert.deepEqual(falhas, []);
});

test("caminhos: o caminho estragado (da porta reto até a cadeira) reprova", () => {
  const { salas, formasDoAndar } = ANDARES[0];
  const obstaculos = [...formasDoAndar, ...salas.flatMap((s) => s.formas)].filter((f) => f.tipo !== "monitor");
  const pessoas = gente(salas);
  const quem = salas[1].atores.find((a) => a.baia === 0);
  const [fora] = quem.caminho;
  const reto = [fora, [quem.x, quem.z - LAYOUT.chegada]];
  const achados = cruzamentos(reto, quem, { obstaculos, pessoas, andando: pegadaAndando(quem) });
  assert.ok(achados.some((a) => /baia [1-3] (mesa|divisoria)/.test(a)), `o caminho reto devia cruzar as outras baias: ${achados.join("; ")}`);
});

test("parado no lugar: ninguém cruza móvel ou parede, e os móveis não se cruzam", () => {
  const falhas = [];
  // Peças que se encostam de propósito: as duas paredes no canto e a mesa
  // com a própria cadeira (a cadeira entra sob o tampo).
  const encostadas = new Set(["parede da esquerda × parede do fundo", "cadeira principal × mesa principal", "cadeira × sua mesa"]);
  for (const [g, { salas, formasDoAndar }] of ANDARES.entries()) {
    const pecas = [...formasDoAndar, ...salas.flatMap((s) => s.formas)].filter((f) => f.tipo !== "monitor" && f.tipo !== "gente");
    for (let i = 0; i < pecas.length; i++) {
      for (let j = i + 1; j < pecas.length; j++) {
        const [a, b] = [pecas[i], pecas[j]];
        if (a.sala !== b.sala) continue;
        if (a.tipo === "baia" && b.tipo === "baia" && a.baia === b.baia) continue;
        const par = [a.nome, b.nome].sort().join(" × ");
        if (encostadas.has(par)) continue;
        const d = cruzamento(a, b);
        if (d > FOLGA) falhas.push(`andar ${g}, ${a.sala}: ${par} (${d.toFixed(3)})`);
      }
    }
    // Quem está sentado ocupa a própria cadeira e o vão sob a própria mesa; de resto, ninguém cruza nada.
    for (const p of gente(salas)) {
      for (const o of pecas) {
        const propria = o.sala === p.sala && (p.ator.tipo === "agente" ? ["mesa principal", "cadeira principal"].includes(o.nome) : o.tipo === "baia" && o.baia === p.ator.baia && (o.parte === "mesa" || o.parte === "cadeira"));
        if (propria) continue;
        const d = cruzamento(p, o);
        if (d > FOLGA) falhas.push(`andar ${g}: ${p.nome} cruza ${o.sala ?? "andar"}/${o.nome} (${d.toFixed(3)})`);
      }
    }
  }
  assert.deepEqual(falhas, []);
});

test("placa da sala: na tela, não cobre gente (parada ou andando), monitor, marca nem outra sala, e nada a cobre", () => {
  const falhas = [];
  for (const [g, { salas, formasDoAndar }] of ANDARES.entries()) {
    const pessoas = gente(salas);
    const andando = [];
    for (const { atores } of salas) {
      for (const quem of atores.filter((a) => a.caminho)) {
        for (const t of trechos(quem.caminho, pegadaAndando(quem))) andando.push({ nome: `${quem.chave} andando, trecho ${t.i}`, sala: quem.sala, ...t });
      }
    }
    const todas = [...formasDoAndar, ...salas.flatMap((s) => s.formas)];
    for (const { sala, placa } of salas) {
      const quadro = pontosNaTela(placa.cantos);
      const zDaPlaca = placa.cantos[0][2];
      for (const p of [...pessoas, ...andando]) if (sobreposicaoNaTela(quadro, p) > FOLGA) falhas.push(`andar ${g}: a placa de ${sala.id} cobre ${p.nome}`);
      for (const f of todas) {
        if (f.sala === sala.id && f.nome === "placa") continue;
        const d = sobreposicaoNaTela(quadro, f);
        if (d <= FOLGA) continue;
        if (f.tipo === "monitor" || f.tipo === "emblema" || f.tipo === "gente") falhas.push(`andar ${g}: a placa de ${sala.id} e ${f.sala ?? "andar"}/${f.nome} se cobrem`);
        else if (f.sala !== sala.id) falhas.push(`andar ${g}: a placa de ${sala.id} e ${f.sala ?? "andar"}/${f.nome} (de fora da sala) se cobrem`);
        else if (Math.max(...f.poli.map(([, z]) => z)) > zDaPlaca) falhas.push(`andar ${g}: ${sala.id}/${f.nome} fica na frente da placa e a cobre`);
      }
    }
  }
  assert.deepEqual(falhas, []);
});

test("marca do letreiro: ninguém da sala a cobre, parado ou andando", () => {
  const falhas = [];
  for (const [g, { salas }] of ANDARES.entries()) {
    const pessoas = gente(salas);
    for (const { atores } of salas) {
      for (const quem of atores.filter((a) => a.caminho)) {
        for (const t of trechos(quem.caminho, pegadaAndando(quem))) pessoas.push({ nome: `${quem.chave} andando, trecho ${t.i}`, sala: quem.sala, ...t });
      }
    }
    for (const { sala, formas } of salas) {
      const marca = formas.find((f) => f.tipo === "emblema");
      for (const p of pessoas) if (Math.max(...marca.partes.map((m) => sobreposicaoNaTela(pontosNaTela(m.poli.flatMap(([x, z]) => [[x, m.y0, z], [x, m.y1, z]])), p))) > FOLGA) falhas.push(`andar ${g}: ${p.nome} cobre a marca de ${sala.id}`);
    }
  }
  assert.deepEqual(falhas, []);
});

// Gente que se atravessa no tempo: numa leitura, quem sai e quem entra (subagente novo ou excedente que
// herda a baia) andam pelo plano do estilo (`planejarPassagens`, o mesmo da cena). A cada 1/24 s, nenhum
// corpo cruza outro (sentado ou andando), e dois que andam ficam a uma largura de corpo ou mais um do outro.
// O plano de antes (todos começam juntos e o herdeiro aparece sentado na hora) tem de reprovar.

/** Menor distância entre dois polígonos que não se cruzam (de vértice a lado, nos dois sentidos). */
function distanciaEntre(a, b) {
  const pontoLado = ([px, pz], [ax, az], [bx, bz]) => {
    const [dx, dz] = [bx - ax, bz - az];
    const f = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(px - ax - f * dx, pz - az - f * dz);
  };
  let menor = Infinity;
  for (const [p, q] of [[a, b], [b, a]]) for (const v of p) for (let i = 0; i < q.length; i++) menor = Math.min(menor, pontoLado(v, q[i], q[(i + 1) % q.length]));
  return menor;
}

const SENTADOS = new Map();
/** A pegada de quem está sentado, todas as poses juntas, no lugar. */
function sentado(ator) {
  const chave = `${ator.tipo}|${ator.pose}|${ator.s}|${ator.cabeloTipo}`;
  if (!SENTADOS.has(chave)) {
    const poses = posesDe({ ...ator, x: 0, z: 0 });
    SENTADOS.set(chave, unirPoses(poses));
  }
  return porNoLugar(SENTADOS.get(chave), ator.rotY, ator.x, ator.z);
}

/**
 * Uma leitura numa sala: `antes` são as baias ocupadas, `saem` as que se esvaziam, `entram` as que
 * ganham alguém andando e `herdam` as que ficam com um excedente (do "+N"). `plano` dá a hora de cada um.
 */
function leitura(sala, { antes, saem = [], entram = [], herdam = [] }, plano) {
  const subs = new Map(sala.atores.filter((a) => a.tipo === "subagente").map((a) => [a.baia, a]));
  const agente = sala.atores.find((a) => a.tipo === "agente");
  const quem = [{ nome: "agente", corpo: () => ({ sentado: sentado(agente) }) }];
  const horas = plano({ saem: saem.map((b) => ({ chave: `sai${b}`, baia: b, caminho: [...subs.get(b).caminho].reverse() })), entram: [...entram, ...herdam].map((b) => ({ chave: `entra${b}`, baia: b, caminho: subs.get(b).caminho })), herdam });
  for (const b of antes) {
    const ator = subs.get(b);
    if (saem.includes(b)) {
      const h = horas.get(`sai${b}`);
      const caminho = [...ator.caminho].reverse();
      quem.push({ nome: `quem sai da baia ${b}`, corpo: (t) => (t < h.inicio ? { sentado: sentado(ator) } : t <= h.fim ? { andando: caminho, inicio: h.inicio, ator } : null) });
    } else quem.push({ nome: `quem fica na baia ${b}`, corpo: () => ({ sentado: sentado(ator) }) });
  }
  for (const b of [...entram, ...herdam]) {
    const ator = subs.get(b);
    const h = horas.get(`entra${b}`);
    const nome = herdam.includes(b) ? `o excedente que herda a baia ${b}` : `quem entra na baia ${b}`;
    // Sem hora no plano: aparece sentado na hora (o herdeiro, antes do conserto).
    quem.push({ nome, corpo: (t) => (!h ? { sentado: sentado(ator) } : t < h.inicio ? null : t <= h.fim ? { andando: ator.caminho, inicio: h.inicio, ator } : { sentado: sentado(ator) }) });
  }
  const fim = Math.max(0, ...[...horas.values()].map((h) => h.fim)) + 0.5;
  return { quem, fim };
}

/** Os achados de uma leitura: corpos que se cruzam e quem anda perto demais de quem anda. */
function conferirNoTempo(sala, caso, plano) {
  const { quem, fim } = leitura(sala, caso, plano);
  const andandoDe = new Map();
  const largura = (() => {
    const p = pegadaAndando(sala.atores.find((a) => a.tipo === "subagente"));
    return Math.max(...p.poli.map(([x]) => x)) - Math.min(...p.poli.map(([x]) => x));
  })();
  const achados = new Map();
  let menor = Infinity;
  for (let t = 0; t <= fim; t += 1 / 24) {
    const agora = [];
    for (const q of quem) {
      const c = q.corpo(t);
      if (!c) continue;
      if (c.sentado) agora.push({ nome: q.nome, anda: false, forma: c.sentado });
      else {
        const p = poseAndando(c.andando, c.inicio, t, Gente.poseDeQuemAnda);
        if (!p) continue;
        if (!andandoDe.has(c.ator)) andandoDe.set(c.ator, pegadaAndando(c.ator));
        agora.push({ nome: q.nome, anda: true, forma: porNoLugar(andandoDe.get(c.ator), p.rotY, p.x, p.z) });
      }
    }
    for (let i = 0; i < agora.length; i++) {
      for (let j = i + 1; j < agora.length; j++) {
        const [a, b] = [agora[i], agora[j]];
        const par = `${a.nome} e ${b.nome}`;
        const d = cruzamento(a.forma, b.forma);
        if (d > FOLGA) achados.set(par, `${par} se cruzam (${d.toFixed(2)} aos ${t.toFixed(2)} s)`);
        else if (a.anda && b.anda) {
          const g = distanciaEntre(a.forma.poli, b.forma.poli);
          menor = Math.min(menor, g);
          if (g < largura) achados.set(par, `${par} andam a ${g.toFixed(2)} um do outro aos ${t.toFixed(2)} s (menos que a largura do corpo, ${largura.toFixed(2)})`);
        }
      }
    }
  }
  return { achados: [...achados.values()], menor, largura, fim };
}

const CASOS = {
  "sai um e o excedente herda a baia": { antes: [0, 1, 2, 3], saem: [1], herdam: [1] },
  "dois entram na mesma leitura": { antes: [0, 1], entram: [2, 3] },
  "um entra e outro sai na mesma leitura": { antes: [0, 1, 2], saem: [1], entram: [3] },
  "quatro saem de uma vez": { antes: [0, 1, 2, 3], saem: [0, 1, 2, 3] },
};

/** O plano do estilo (o da cena): saídas primeiro, entradas depois, ninguém perto de ninguém. */
const PLANO = ({ saem, entram }) => planejarPassagens({ saem, entram, agora: 0 });
/** O plano de antes do conserto: todos começam juntos, e o herdeiro aparece sentado (não anda). */
const PLANO_DE_ANTES = ({ saem, entram, herdam }) => {
  const horas = new Map();
  for (const n of [...saem, ...entram]) if (!(n.chave.startsWith("entra") && herdam.includes(n.baia))) horas.set(n.chave, { inicio: 0, fim: duracaoDoCaminho(n.caminho) });
  return horas;
};

test("passagens no tempo: em cada sala, quem sai, entra ou herda a baia não cruza ninguém nem anda colado em quem anda", () => {
  const falhas = [];
  let menor = Infinity;
  let largura = 0;
  for (const sala of ANDARES[0].salas) {
    for (const [nome, caso] of Object.entries(CASOS)) {
      const r = conferirNoTempo(sala, caso, PLANO);
      menor = Math.min(menor, r.menor);
      largura = r.largura;
      for (const a of r.achados) falhas.push(`${sala.sala.id}, ${nome}: ${a}`);
    }
  }
  assert.deepEqual(falhas, []);
  // A largura de quem anda, medida na pegada: a distância entre os centros do plano dá mais que ela.
  assert.ok(largura > 0.7 && largura < 1, `largura do corpo medida: ${largura}`);
  assert.ok(menor >= largura, `menor distância entre dois que andam: ${menor.toFixed(2)}`);
});

test("passagens no tempo: o plano de antes (todos juntos, herdeiro sentado na hora) reprova em cada caso", () => {
  const sala = ANDARES[0].salas[1];
  for (const [nome, caso] of Object.entries(CASOS)) {
    const { achados } = conferirNoTempo(sala, caso, PLANO_DE_ANTES);
    assert.ok(achados.length > 0, `o plano de antes passou no caso "${nome}"`);
  }
  // O herdeiro sentado na baia de quem ainda está nela é o cruzamento do primeiro caso.
  assert.ok(conferirNoTempo(sala, CASOS["sai um e o excedente herda a baia"], PLANO_DE_ANTES).achados.some((a) => /quem sai da baia 1 e o excedente que herda a baia 1 se cruzam/.test(a)));
});

test("passagens no tempo: a ordem é pela baia e não depende da ordem de chegada", () => {
  const sala = ANDARES[0].salas[0];
  const subs = new Map(sala.atores.filter((a) => a.tipo === "subagente").map((a) => [a.baia, a]));
  const entram = [3, 0, 2].map((b) => ({ chave: `e${b}`, baia: b, caminho: subs.get(b).caminho }));
  const saem = [1].map((b) => ({ chave: `s${b}`, baia: b, caminho: [...subs.get(b).caminho].reverse() }));
  const a = planejarPassagens({ saem, entram, agora: 5 });
  const b = planejarPassagens({ saem, entram: [...entram].reverse(), agora: 5 });
  assert.deepEqual([...a.entries()].sort(), [...b.entries()].sort());
  // Quem sai começa na hora; cada um que entra começa depois de quem saiu e na ordem das baias.
  assert.equal(a.get("s1").inicio, 5);
  assert.ok(a.get("e0").inicio > a.get("s1").inicio && a.get("e2").inicio > a.get("e0").inicio && a.get("e3").inicio > a.get("e2").inicio);
});

// Leituras no meio das caminhadas: a sala recebe várias leituras seguidas, e cada uma decide pela regra
// da cena (`planejarLeitura`, chamada como a cena chama: primeiro quem some, depois quem chega, cada vez
// contra as caminhadas já marcadas). Quem some na fila não aparece; quem some andando termina de entrar,
// senta e sai na vez dele; quem chega entra depois dos que já têm hora. A regra de antes (meia-volta na
// hora, sem consultar o plano) tem de reprovar no caso da conferência, com os dois corpos no mesmo ponto.

/** A regra de antes: quem some andando dá meia-volta de onde está, sem consultar o plano. */
function leituraDeAntes({ marcadas = [], somem = [], entram = [], agora }) {
  const desistem = new Set();
  const horas = new Map();
  const saem = [];
  for (const s of somem) {
    if (s.entrada && !(agora >= s.entrada.inicio)) desistem.add(s.chave);
    else if (s.entrada) {
      const dura = duracaoDoCaminho(s.entrada.caminho);
      const inicio = Math.min(agora, 2 * agora - s.entrada.inicio - dura);
      horas.set(s.chave, { inicio, fim: inicio + dura, folga: true });
    } else saem.push(s);
  }
  const plano = planejarPassagens({ andando: marcadas.filter((m) => !desistem.has(m.chave)), saem, entram, agora });
  for (const [k, h] of plano) horas.set(k, h);
  return { desistem, horas };
}

/**
 * Uma sala ao longo de várias leituras, como a cena a vive (`mostrar`): cada pessoa desenhada é um corpo, e
 * quem sai e volta pode ter dois (o fantasma que sai e o que entra de novo). Em cada leitura, primeiro quem
 * some e quem volta com fantasma (`decidir` com `somem` e `voltam`), depois quem chega (`decidir` com
 * `entram`), cada vez contra as caminhadas já marcadas. As passagens (quem entra deixa a baia apagada, quem
 * sumiu e não levantou a deixa acesa) são guardadas como a cena guarda, e a vista das baias sai delas pela
 * mesma conta da cena (`vistaDasBaias`).
 * `leituras`: [{ t, ids: Set (todos nos dados), desenhadas: Map id → baia desenhada (< BAIAS) }].
 * `antes`: Map id → baia de quem já está sentado (e nos dados) antes da primeira leitura.
 */
function simular(sala, { antes = new Map(), leituras }, decidir) {
  const subs = new Map(sala.atores.filter((a) => a.tipo === "subagente").map((a) => [a.baia, a]));
  const corpos = [];
  const real = new Map();
  const passagens = new Map();
  const fotos = [];
  const folgas = [];
  const avisos = [];
  let contador = 0;
  const novoCorpo = (id, baia, entrada) => {
    const b = { corpo: ++contador, id, baia, ator: subs.get(baia), entrada, saida: null, fantasma: false, desistiu: false, ate: Infinity };
    corpos.push(b);
    real.set(id, b);
    return b;
  };
  for (const [id, baia] of antes) novoCorpo(id, baia, null);
  let dadosAntes = new Set(antes.keys());
  fotos.push({ t: -Infinity, passagens: [], desenhadas: new Map(antes) });
  // Como a cena (caminhadasDa): as caminhadas que ainda não acabaram, em curso ou na fila. A chave é a do
  // dado (a mesma para os dois corpos de quem saiu e voltou); o corpo é o que distingue.
  const marcadasEm = (t) => {
    const lista = [];
    for (const b of corpos) {
      if (b.desistiu || t >= b.ate) continue;
      if (b.entrada && t <= b.entrada.fim) lista.push({ chave: b.id, corpo: b.corpo, caminho: b.entrada.caminho, inicio: b.entrada.inicio, sai: false });
      if (b.saida && t <= b.saida.fim) lista.push({ chave: b.id, corpo: b.corpo, caminho: b.saida.caminho, inicio: b.saida.inicio, sai: true });
    }
    return lista;
  };
  for (const { t, ids, desenhadas } of leituras) {
    // Quem continua nos dados e mudou de baia desenhada, ou foi para o "+N", sem andar: a cena não anda com
    // ele. A prova conta (e reprova) para ver se o sorteio passa por isso.
    for (const [id, b] of real) {
      if (!ids.has(id)) continue;
      const nb = desenhadas.get(id);
      if (nb !== b.baia) avisos.push(`${id} trocou da baia ${b.baia} para ${nb ?? "o +N"} sem andar aos ${t.toFixed(2)} s`);
    }
    // Quem saiu dos dados e está desenhado (não o fantasma, que já saiu).
    const somem = [...dadosAntes].filter((id) => !ids.has(id) && real.has(id)).map((id) => {
      const b = real.get(id);
      const entrada = b.entrada && t < b.entrada.fim ? { caminho: b.entrada.caminho, inicio: b.entrada.inicio } : null;
      return { chave: id, corpo: b.corpo, baia: b.baia, caminho: [...b.ator.caminho].reverse(), entrada };
    });
    // Quem passa a estar desenhado e não estava (chegou agora, ou estava no "+N" e herdou uma baia).
    const entrando = [...desenhadas].filter(([id]) => !real.has(id)).map(([id, baia]) => ({ id, baia }));
    const voltam = [];
    for (const e of entrando) {
      const fantasmas = corpos.filter((b) => b.fantasma && b.id === e.id && b.saida && t < b.saida.fim).map((b) => ({ corpo: b.corpo, baia: b.baia, saida: b.saida.inicio }));
      if (fantasmas.length) voltam.push({ chave: e.id, baia: e.baia, fantasmas });
    }
    const ficam = new Set();
    if (somem.length || voltam.length) {
      const { desistem, horas, ficam: ficaram = new Map() } = decidir({ marcadas: marcadasEm(t), somem, voltam, agora: t });
      for (const [id, corpo] of ficaram) {
        const b = corpos.find((c) => c.corpo === corpo);
        passagens.delete(`${id}~${corpo}`);
        b.fantasma = false;
        b.saida = null;
        real.set(id, b);
        ficam.add(id);
        if (b.entrada && t < b.entrada.fim) passagens.set(id, { tipo: "entra", baia: b.baia, inicio: b.entrada.inicio, fim: b.entrada.fim });
        else passagens.delete(id);
      }
      for (const s of somem) {
        const b = real.get(s.chave);
        real.delete(s.chave);
        passagens.delete(s.chave);
        if (desistem.has(s.chave)) {
          b.desistiu = true;
          continue;
        }
        const h = horas.get(s.chave);
        folgas.push(h.folga);
        b.fantasma = true;
        b.saida = { caminho: s.caminho, inicio: h.inicio, fim: h.fim };
        // A meia-volta de antes corta a entrada no ponto em que ela começa.
        if (b.entrada && b.entrada.fim > h.inicio) b.entrada.fim = Math.max(b.entrada.inicio, t);
        passagens.set(`${s.chave}~${b.corpo}`, { tipo: "sai", baia: s.baia, inicio: h.inicio, fim: h.fim, senta: h.senta ?? -Infinity });
      }
    }
    // Depois quem chega e não ficou num fantasma, contra tudo o que já está marcado.
    const entram = entrando.filter((e) => !ficam.has(e.id)).map((e) => ({ chave: e.id, corpo: contador + 1000 + e.baia, baia: e.baia, caminho: subs.get(e.baia).caminho }));
    if (entram.length) {
      const { horas } = decidir({ marcadas: marcadasEm(t), entram, agora: t });
      for (const e of entram) {
        const h = horas.get(e.chave);
        folgas.push(h.folga);
        novoCorpo(e.chave, e.baia, { caminho: e.caminho, inicio: h.inicio, fim: h.fim });
        passagens.set(e.chave, { tipo: "entra", baia: e.baia, inicio: h.inicio, fim: h.fim });
      }
    }
    dadosAntes = ids;
    fotos.push({ t, passagens: [...passagens.values()].map((p) => ({ ...p })), desenhadas: new Map(desenhadas) });
  }
  return { corpos, folgas, avisos, fotos };
}

const NO_LUGAR = new WeakMap();
/** A pegada de quem está sentado, já no lugar (guardada por ator: a simulação pergunta a cada 1/24 s). */
const sentadoNoLugar = (ator) => {
  if (!NO_LUGAR.has(ator)) NO_LUGAR.set(ator, sentado(ator));
  return NO_LUGAR.get(ator);
};

/** O corpo de uma pessoa da simulação no instante `t`: sentado, andando (caminho e início) ou fora da sala. */
function corpoNaSimulacao(p, t) {
  if (p.desistiu || t >= p.ate) return null;
  const { entrada, saida } = p;
  if (saida && t >= saida.inicio && !(entrada && t < entrada.fim)) return t <= saida.fim ? { andando: saida.caminho, inicio: saida.inicio, ator: p.ator, baia: p.baia } : null;
  if (entrada && t < entrada.inicio) return null;
  if (entrada && t <= entrada.fim) return { andando: entrada.caminho, inicio: entrada.inicio, ator: p.ator, baia: p.baia };
  return { sentado: sentadoNoLugar(p.ator), baia: p.baia };
}

/**
 * Amostra a sala a cada 1/24 s: corpos que se cruzam, dois que andam a menos de uma largura de corpo e baia
 * que aparece ocupada (pela vista das passagens) sem ninguém sentado nela, ou vazia com alguém sentado.
 */
const ANDANDO = new WeakMap();
const pegadaGuardada = (ator) => {
  if (!ANDANDO.has(ator)) ANDANDO.set(ator, pegadaAndando(ator));
  return ANDANDO.get(ator);
};

function amostrar(sala, quem, fim, fotos = null) {
  const p0 = pegadaGuardada(sala.atores.find((a) => a.tipo === "subagente"));
  const largura = Math.max(...p0.poli.map(([x]) => x)) - Math.min(...p0.poli.map(([x]) => x));
  const achados = new Map();
  let menor = Infinity;
  let aos = null;
  let foto = 0;
  // A caixa no chão de cada forma: duas caixas separadas por mais de `folga` não se cruzam nem ficam a menos de `folga`.
  const CAIXAS = new WeakMap();
  const caixa = (f) => {
    if (!CAIXAS.has(f)) {
      const xs = f.poli.map(([x]) => x);
      const zs = f.poli.map(([, z]) => z);
      CAIXAS.set(f, [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]);
    }
    return CAIXAS.get(f);
  };
  const vao = (a, b) => {
    const [p, q] = [caixa(a), caixa(b)];
    return Math.max(p[0] - q[2], q[0] - p[2], p[1] - q[3], q[1] - p[3]);
  };
  for (let k = 0; k * (1 / 24) <= fim; k++) {
    const t = k / 24;
    const agora = [];
    for (const q of quem) {
      const c = q.corpo(t);
      if (!c) continue;
      if (c.sentado) agora.push({ nome: q.nome, anda: false, forma: c.sentado, baia: c.baia });
      else {
        const p = poseAndando(c.andando, c.inicio, t, Gente.poseDeQuemAnda);
        if (!p) continue;
        const forma = porNoLugar(pegadaGuardada(c.ator), p.rotY, p.x, p.z);
        agora.push({ nome: q.nome, anda: true, forma, baia: c.baia });
      }
    }
    for (let i = 0; i < agora.length; i++) {
      for (let j = i + 1; j < agora.length; j++) {
        const [a, b] = [agora[i], agora[j]];
        // Quem anda contra quem está sentado noutra baia (ou na mesa principal) já é coberto, caminho a caminho
        // com todas as poses, pelo teste "da porta até cada baia": aqui conta quem anda contra quem está na
        // própria baia de destino ou de origem, e dois sentados na mesma baia.
        if (a.anda !== b.anda || !a.anda) if (a.baia !== b.baia) continue;
        // Caixas no chão afastadas não se cruzam (a menor distância entre dois que andam é medida sempre).
        if (!(a.anda && b.anda) && vao(a.forma, b.forma) > FOLGA) continue;
        const par = `${a.nome} e ${b.nome}`;
        if (a.anda && b.anda) {
          // A distância entre os contornos; só perto (menos que a largura) se confere se eles se cruzam (0).
          let g = distanciaEntre(a.forma.poli, b.forma.poli);
          if (g < largura && cruzamento(a.forma, b.forma) > FOLGA) g = 0;
          if (g < menor) [menor, aos] = [g, t];
          if (g < largura && !achados.has(par)) achados.set(par, `${par} andam a ${g.toFixed(3)} um do outro aos ${t.toFixed(2)} s (menos que a largura do corpo, ${largura.toFixed(2)})`);
          continue;
        }
        if (achados.has(par)) continue;
        const d = cruzamento(a.forma, b.forma);
        if (d > FOLGA) achados.set(par, `${par} se cruzam (${d.toFixed(2)} aos ${t.toFixed(2)} s)`);
      }
    }
    if (fotos) {
      while (foto + 1 < fotos.length && fotos[foto + 1].t <= t) foto++;
      const { passagens, desenhadas } = fotos[foto];
      const vista = vistaDasBaias(passagens, t);
      const ocupadas = new Set(desenhadas.values());
      for (let b = 0; b < BAIAS; b++) {
        const acesa = (ocupadas.has(b) && !vista.vazias.includes(b)) || vista.deQuemSai.some((x) => x.baia === b);
        const sentados = agora.filter((x) => !x.anda && x.baia === b).length;
        const chave = `baia ${b}`;
        if (acesa !== sentados > 0 && !achados.has(chave)) achados.set(chave, `a baia ${b} aparece ${acesa ? "ocupada" : "vazia"} aos ${t.toFixed(2)} s com ${sentados} sentado(s) nela`);
      }
    }
  }
  return { achados: [...achados.values()], menor, aos, largura };
}

/**
 * Uma simulação inteira: as leituras, a amostragem até todos chegarem e o estado no fim (ninguém anda,
 * quem está na última leitura está sentado na baia dele e quem não está sumiu).
 */
function conferirLeituras(sala, caso, decidir) {
  const { corpos, folgas, avisos, fotos } = simular(sala, caso, decidir);
  const agente = sala.atores.find((a) => a.tipo === "agente");
  const quem = [{ nome: "agente", corpo: () => ({ sentado: sentadoNoLugar(agente), baia: "agente" }) }];
  for (const p of corpos) quem.push({ nome: `${p.id} (corpo ${p.corpo}, baia ${p.baia})`, corpo: (t) => corpoNaSimulacao(p, t) });
  const ultima = Math.max(...caso.leituras.map((l) => l.t));
  // Parando as leituras, cada um chega ao destino: a última caminhada termina em tempo finito.
  const fins = corpos.filter((p) => !p.desistiu).flatMap((p) => [p.entrada?.fim, p.saida?.fim]).filter((f) => f !== undefined);
  const chegada = Math.max(ultima, ...fins);
  const r = amostrar(sala, quem, chegada + 0.5, fotos);
  const fim = chegada + 0.25;
  const falhasDoFim = [...avisos];
  const desenhadas = caso.leituras.at(-1).desenhadas;
  for (const p of corpos) {
    const c = corpoNaSimulacao(p, fim);
    if (c?.andando) falhasDoFim.push(`${p.id} (corpo ${p.corpo}) ainda anda no fim`);
    else if (c && !(desenhadas.get(p.id) === p.baia && !p.fantasma)) falhasDoFim.push(`${p.id} (corpo ${p.corpo}) ficou sentado na baia ${p.baia} no fim sem estar nela na última leitura`);
  }
  for (const [id, baia] of desenhadas) {
    const la = corpos.filter((p) => p.id === id && corpoNaSimulacao(p, fim)?.sentado);
    if (la.length !== 1 || la[0].baia !== baia) falhasDoFim.push(`${id} devia estar sentado na baia ${baia} no fim (${la.length} corpo(s) sentado(s))`);
  }
  if (folgas.some((f) => !f)) falhasDoFim.push("alguém começou a andar sem vez livre (teto do plano)");
  return { ...r, corpos, folgas, ultima, chegada, quem, falhasDoFim };
}

/** Leituras escritas à mão: `antes` são baias ocupadas ("p<baia>"); cada leitura diz quem some e quem chega (e em que baia). */
function aMao({ antes = [], leituras }) {
  const sentados = new Map(antes.map((b) => [`p${b}`, b]));
  let dados = new Map(sentados);
  const saida = [];
  for (const { t, somem = [], chegam = [] } of leituras) {
    dados = new Map(dados);
    for (const id of somem) dados.delete(id);
    for (const [id, baia] of chegam) dados.set(id, baia);
    saida.push({ t, ids: new Set(dados.keys()), desenhadas: new Map(dados), somem, chegam });
  }
  return { antes: sentados, leituras: saida };
}

// Chaves: "p<baia>" é quem já estava sentado; X, Y, Z, A, B, C, D chegam pela porta.
const LEITURAS = {
  "X e Y entram; X some andando com Y na fila": { leituras: [{ t: 0, chegam: [["X", 0], ["Y", 1]] }, { t: 0.8, somem: ["X"] }] },
  "X e Y entram; X some com os dois andando (o caso da conferência)": { leituras: [{ t: 0, chegam: [["X", 0], ["Y", 1]] }, { t: 1.6, somem: ["X"] }] },
  "alguém chega enquanto outro sai": { antes: [0, 1, 2], leituras: [{ t: 0, somem: ["p1"] }, { t: 0.5, chegam: [["Z", 3]] }] },
  "quem ia entrar some antes de começar": { antes: [2], leituras: [{ t: 0, chegam: [["X", 0], ["Y", 1]] }, { t: 0.5, somem: ["Y"] }] },
  "X some andando e W, que estava no +N, herda a baia dele": { antes: [1, 2, 3], leituras: [{ t: 0, chegam: [["X", 0]] }, { t: 1, somem: ["X"], chegam: [["W", 0]] }] },
  "três leituras em 2 s, entradas e saídas alternadas": {
    antes: [0, 2],
    leituras: [
      { t: 0, chegam: [["A", 1], ["B", 3]], somem: ["p2"] },
      { t: 0.7, somem: ["p0"], chegam: [["C", 2]] },
      { t: 1.4, somem: ["A"], chegam: [["D", 0]] },
    ],
  },
};

test("leituras no meio: em cada sala, ninguém cruza ninguém, ninguém dá meia-volta e todos chegam em tempo finito", () => {
  const falhas = [];
  let menor = Infinity;
  let largura = 0;
  for (const sala of ANDARES[0].salas) {
    for (const [nome, escrito] of Object.entries(LEITURAS)) {
      const caso = aMao(escrito);
      const r = conferirLeituras(sala, caso, planejarLeitura);
      menor = Math.min(menor, r.menor);
      largura = r.largura;
      const onde = `${sala.sala.id}, ${nome}`;
      for (const a of [...r.achados, ...r.falhasDoFim]) falhas.push(`${onde}: ${a}`);
      if (!(r.chegada - r.ultima < 30)) falhas.push(`${onde}: a última caminhada só acaba ${(r.chegada - r.ultima).toFixed(1)} s depois da última leitura`);
      // Nenhuma caminhada que já começou foi reiniciada ou cortada: quem sumiu andando chega à baia e só depois sai.
      for (const l of caso.leituras) {
        for (const id of l.somem) {
          for (const p of r.corpos.filter((c) => c.id === id && c.entrada && l.t >= c.entrada.inicio && l.t < c.entrada.inicio + duracaoDoCaminho(c.entrada.caminho))) {
            if (!(p.saida && p.saida.inicio >= p.entrada.fim + SENTADO_ANTES_DE_SAIR_S - 1e-9 && p.entrada.fim === p.entrada.inicio + duracaoDoCaminho(p.entrada.caminho))) falhas.push(`${onde}: ${id} sumiu andando e não terminou de entrar e sentar antes de sair`);
          }
        }
      }
    }
  }
  // Quem ia entrar e sumiu antes de começar nunca aparece.
  for (const sala of ANDARES[0].salas) {
    const r = conferirLeituras(sala, aMao(LEITURAS["quem ia entrar some antes de começar"]), planejarLeitura);
    const y = r.quem.find((q) => q.nome.startsWith("Y "));
    for (let t = 0; t <= r.chegada; t += 1 / 24) if (y.corpo(t)) falhas.push(`${sala.sala.id}: Y sumiu na fila e apareceu aos ${t.toFixed(2)} s`);
  }
  assert.deepEqual(falhas, []);
  assert.ok(menor >= largura, `menor distância entre dois que andam: ${menor.toFixed(3)} (largura ${largura.toFixed(3)})`);
});

test("leituras no meio: a regra de antes (meia-volta na hora) reprova, com os dois corpos no mesmo ponto no caso da conferência", () => {
  for (const sala of ANDARES[0].salas) {
    const r = conferirLeituras(sala, aMao(LEITURAS["X e Y entram; X some com os dois andando (o caso da conferência)"]), leituraDeAntes);
    assert.ok(r.achados.some((a) => /X \(corpo \d+, baia 0\) e Y \(corpo \d+, baia 1\)/.test(a)), `${sala.sala.id}: a meia-volta passou: ${r.achados.join("; ")}`);
    assert.ok(r.menor < 0.01, `${sala.sala.id}: menor distância com a meia-volta ${r.menor.toFixed(3)} aos ${r.aos?.toFixed(2)} s`);
  }
});

// Quem some e volta (quarta conferência, falha 1). X está sentado na baia 0 (ou entra por ela) e some e
// volta em leituras seguidas. A regra: só as duas pernas do mesmo corpo não contam uma contra a outra; quem
// volta antes de o fantasma levantar fica nele (sem sair nem entrar de novo); com o fantasma já andando para
// a porta, ele sai e o X novo entra depois, sem cruzar ninguém; nenhum corpo fica para trás.
const VOLTAS = {
  "sentado, some e volta aos 0,7 s": { antes: [0], leituras: [{ t: 0.1, somem: ["p0"] }, { t: 0.8, chegam: [["p0", 0]] }] },
  "some andando ao 1,0 s e volta ao 1,5 s": { leituras: [{ t: 0, chegam: [["X", 0]] }, { t: 1, somem: ["X"] }, { t: 1.5, chegam: [["X", 0]] }] },
  "some, volta e some de novo": { antes: [0], leituras: [{ t: 0.1, somem: ["p0"] }, { t: 0.8, chegam: [["p0", 0]] }, { t: 1.1, somem: ["p0"] }] },
};

/** Os achados de um caso de volta, em todas as salas: os gerais e os de cada caso. */
function conferirVolta(nome, decidir = planejarLeitura) {
  const falhas = [];
  for (const sala of ANDARES[0].salas) {
    const r = conferirLeituras(sala, aMao(VOLTAS[nome]), decidir);
    const onde = `${sala.sala.id}`;
    for (const a of [...r.achados, ...r.falhasDoFim]) falhas.push(`${onde}: ${a}`);
    const xs = r.corpos.filter((c) => c.id !== "agente");
    if (nome === "some andando ao 1,0 s e volta ao 1,5 s") {
      // A saída ainda não tinha começado: X fica no corpo que já chegava, sem sair e sem um segundo corpo.
      if (xs.length !== 1 || xs[0].saida) falhas.push(`${onde}: X voltou antes de levantar e ficou com ${xs.length} corpo(s)${xs.some((c) => c.saida) ? ", um deles saindo" : ""} (esperado 1, sem sair)`);
    }
    if (nome === "sentado, some e volta aos 0,7 s") {
      // O fantasma já andava para a porta: ele sai, e o X novo só entra depois, sem passar por ele.
      const [fantasma, novo] = xs;
      if (xs.length !== 2 || !fantasma.saida || !novo.entrada) falhas.push(`${onde}: esperado o fantasma saindo e um X novo entrando (${xs.length} corpo(s))`);
    }
  }
  return falhas;
}

for (const nome of Object.keys(VOLTAS)) {
  test(`quem some e volta: ${nome}`, () => {
    assert.deepEqual(conferirVolta(nome), []);
  });
}

// Sorteio de leituras com semente fixa: em cada uma das 6 salas, 300 sequências de 3 a 8 leituras em
// instantes sorteados (de 0,05 a 4 s entre uma e outra), cada leitura ligando e desligando de 1 a 6
// subagentes de 7 (mais gente que baias; metade das vezes inclui quem acabou de mudar, para sumir e
// voltar). As baias vêm da regra de verdade: o livro do núcleo (`baiasNoLivro`: quem sai solta, quem
// estava fora das baias herda a que vagou, quem chega pega a menor livre) e `baiasDesenhadas` na página.
// Quem continua nos dados nunca perde a baia desenhada nem troca de baia: a sequência em que isso
// acontecesse reprova (o critério sai só das baias, sem olhar a cena).
const SEMENTE = 20261210;
const VALIDAS_POR_SALA = Number(process.env.SEQUENCIAS_POR_SALA ?? 300);

function sorteador(semente) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** As baias de uma leitura como o núcleo e a página as dão: a vaga do livro (`baiasNoLivro`) e a baia desenhada (`baiasDesenhadas`). */
function contaDeBaias() {
  const livro = criarLivro();
  return (ativos) => {
    const vagas = baiasNoLivro(livro, "sala", ativos);
    const mundo = { salas: [{ id: "sala", estagiarios: [...vagas].map(([id, baia]) => ({ id, nome: id, estado: "trabalhando", baia })) }] };
    return { ids: new Set(ativos), desenhadas: baiasDesenhadas(mundo).get("sala") };
  };
}

/** Quem continua nos dados e perde a baia desenhada (vai para outra ou para o "+N") entre duas leituras. */
function pulos(de, para) {
  const lista = [];
  for (const [id, baia] of de.desenhadas) if (para.ids.has(id) && para.desenhadas.get(id) !== baia) lista.push(`${id}: baia ${baia} → ${para.desenhadas.get(id) ?? "+N"}`);
  return lista;
}

/** Uma sequência sorteada: quem já está sentado, as leituras e os pulos de baia da conta de baias. */
function sortearSequencia(sorte) {
  const POOL = ["s0", "s1", "s2", "s3", "s4", "s5", "s6"];
  const inteiro = (a, b) => a + Math.floor(sorte() * (b - a + 1));
  const leitura = contaDeBaias();
  let ativos = new Set(POOL.filter(() => sorte() < 0.4));
  const inicio = leitura(ativos);
  const leituras = [];
  const pulou = [];
  let anterior = inicio;
  let t = 0;
  let ultimos = [];
  const quantas = inteiro(3, 8);
  for (let i = 0; i < quantas; i++) {
    t += 0.05 + sorte() * 3.95;
    const trocar = new Set();
    if (ultimos.length && sorte() < 0.5) trocar.add(ultimos[inteiro(0, ultimos.length - 1)]);
    const k = inteiro(1, 6);
    while (trocar.size < k) trocar.add(POOL[inteiro(0, POOL.length - 1)]);
    ativos = new Set(ativos);
    for (const id of trocar) (ativos.has(id) ? ativos.delete(id) : ativos.add(id));
    ultimos = [...trocar];
    const agora = { t: Math.round(t * 1000) / 1000, ...leitura(ativos) };
    pulou.push(...pulos(anterior, agora));
    leituras.push(agora);
    anterior = agora;
  }
  return { antes: inicio.desenhadas, leituras, pulou };
}

test("sorteio de leituras: em cada sala, 300 sequências com gente que some, volta e passa do número de baias", () => {
  const falhas = [];
  let menor = Infinity;
  let largura = 0;
  let pior = 0;
  const contas = { validas: 0, foraPorPulo: 0, voltas: 0, ficaram: 0, voltaNoutraBaia: 0, doisFantasmas: 0 };
  for (const [s, sala] of ANDARES[0].salas.entries()) {
    const sorte = sorteador(SEMENTE + s);
    let validas = 0;
    for (let n = 0; validas < VALIDAS_POR_SALA && n < 5 * VALIDAS_POR_SALA; n++) {
      const caso = sortearSequencia(sorte);
      // Quem continua nos dados não troca de baia nem some dela sem andar (a conta de baias da página).
      if (caso.pulou.length) {
        contas.foraPorPulo++;
        if (falhas.length < 40) falhas.push(`${sala.sala.id}, semente ${SEMENTE + s}, sequência ${n}: a conta de baias tirou da baia quem não saiu (${caso.pulou.join("; ")})`);
        continue;
      }
      validas++;
      const contar = (args) => {
        const r = planejarLeitura(args);
        for (const q of args.voltam ?? []) {
          contas.voltas++;
          if (r.ficam?.has(q.chave)) contas.ficaram++;
          else if (q.fantasmas.every((f) => f.baia !== q.baia)) contas.voltaNoutraBaia++;
        }
        return r;
      };
      const r = conferirLeituras(sala, caso, contar);
      menor = Math.min(menor, r.menor);
      largura = r.largura;
      pior = Math.max(pior, r.chegada - r.ultima);
      for (let t = 0; t <= r.chegada; t += 1 / 24) {
        const fantasmas = r.corpos.filter((c) => c.fantasma && corpoNaSimulacao(c, t)).map((c) => c.id);
        if (new Set(fantasmas).size < fantasmas.length) {
          contas.doisFantasmas++;
          break;
        }
      }
      const onde = `${sala.sala.id}, semente ${SEMENTE + s}, sequência ${n}`;
      for (const a of [...r.achados, ...r.falhasDoFim]) if (falhas.length < 40) falhas.push(`${onde}: ${a}`);
      if (!(r.chegada - r.ultima < 60) && falhas.length < 40) falhas.push(`${onde}: a última caminhada só acaba ${(r.chegada - r.ultima).toFixed(1)} s depois da última leitura`);
    }
    contas.validas += validas;
  }
  console.log(`sorteio: ${JSON.stringify(contas)}, menor distância entre dois que andam ${menor.toFixed(3)}, pior chegada ${pior.toFixed(2)} s depois da última leitura`);
  assert.deepEqual(falhas, []);
  assert.equal(contas.validas, 6 * VALIDAS_POR_SALA);
  if (!process.env.SEQUENCIAS_POR_SALA) assert.ok(VALIDAS_POR_SALA >= 300);
  assert.ok(menor >= largura, `menor distância entre dois que andam: ${menor.toFixed(3)} (largura ${largura.toFixed(3)})`);
  // O sorteio passa pelos casos que importam: quem volta com fantasma, quem fica nele e quem volta noutra
  // baia (o fantasma sai e ele entra como outro corpo). Dois fantasmas do mesmo ao mesmo tempo são contados
  // e não exigidos: com o plano, quem volta só entra depois de o fantasma passar pela porta.
  assert.ok(contas.voltas > 0 && contas.ficaram > 0 && contas.voltaNoutraBaia > 0, `o sorteio não cobre os casos: ${JSON.stringify(contas)}`);
});

// Da conta de baias (pagina/mundo-para-cena.js e o livro do núcleo): E estava no "+N" e herdou a baia 1 de
// B, que saiu; quando F chega, o livro dá a F a vaga 1 (a menor livre, porque a de E continua 4). E fica onde
// está: antes ele perdia a baia desenhada sem sair dos dados e sumia dela (ou aparecia noutra) sem andar.
test("baia desenhada: quem herdou a baia de quem saiu não a perde quando outro chega", () => {
  const leitura = contaDeBaias();
  leitura(new Set(["a", "b", "c", "d", "e"]));
  const herdou = leitura(new Set(["a", "c", "d", "e"]));
  assert.equal(herdou.desenhadas.get("e"), 1);
  const chegou = leitura(new Set(["a", "c", "d", "e", "f"]));
  assert.equal(chegou.desenhadas.get("e"), 1, `E saiu da baia 1 sem andar: ${JSON.stringify([...chegou.desenhadas])}`);
});
