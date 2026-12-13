// Prova das rotas dos cabos (pacotes/escritorio-facetado/cabos.js), sem navegador: cada
// provedor tem a rota dele. O caminho de uma sala só usa pedaços do provedor dela, canos de dois
// provedores não se encostam nem correm um sobre o outro, e onde se atravessam há uma ponte. Com as seis
// salas ligadas a cada um dos seis vãos (duas colunas), e com cada sala no vão de cada provedor.
// Uma prova que não reprova não vale: com todos os provedores na mesma faixa do tronco (como era), reprova.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import * as kit from "../pacotes/base/kit.js";
import { plantaPara } from "../pacotes/base/planta.js";
import { plantaDoAndar } from "../pagina/mundo-para-cena.js";
import { CABO, conferirPecas, FOLGA_ENTRE_ROTAS, montarCabos, rotaDoCabo, SUBIDA_MINIMA_DA_PONTE } from "../pacotes/escritorio-facetado/cabos.js";

const seis = JSON.parse(readFileSync(new URL("../pacotes/base/dados-seis.json", import.meta.url), "utf8"));
const tres = JSON.parse(readFileSync(new URL("../pacotes/base/dados-falsos.json", import.meta.url), "utf8"));

/** Os dados com a sala `i` ligada ao primeiro modelo do provedor `de(i)`. */
const ligar = (dados, de) => ({ ...dados, salas: dados.salas.map((s, i) => {
  const p = dados.provedores[de(i) % dados.provedores.length];
  return { ...s, cabo: { provedor: p.id, modelo: [...p.modelos].sort((a, b) => (a.id < b.id ? -1 : 1))[0].id, pulsa: false } };
}) });

/** O que a montagem tem de errado (lista vazia = certa). */
function defeitos(dados, P) {
  const feito = montarCabos({ dados, P, kit });
  const falhas = [...feito.conflitos];
  for (const sala of dados.salas) {
    const caminho = feito.caminhos[sala.id];
    if (!caminho) falhas.push(`${sala.id} sem caminho`);
    else if (caminho.pecas.some((i) => feito.pecas[i].provedor !== sala.cabo.provedor)) falhas.push(`${sala.id} usa pedaço de outro provedor`);
  }
  // Fora das pontes, dois pedaços de provedores diferentes não se cobrem na planta.
  const cobre = (a, b) => Math.min(a.caixa[2], b.caixa[2]) - Math.max(a.caixa[0], b.caixa[0]) > 0.01 && Math.min(a.caixa[3], b.caixa[3]) - Math.max(a.caixa[1], b.caixa[1]) > 0.01;
  for (const a of feito.pecas) {
    for (const b of feito.pecas) {
      if (a.provedor >= b.provedor || !cobre(a, b)) continue;
      // Cobrir só vale debaixo de uma ponte: um dos dois é ponte, ou os dois ficam sob a ponte de um deles.
      const sobPonte = a.ponte || b.ponte || feito.pecas.some((q) => q.ponte && cobre(q, a) && cobre(q, b));
      if (!sobPonte) falhas.push(`${a.provedor} e ${b.provedor} se cobrem em (${a.centro[0].toFixed(2)}, ${a.centro[2].toFixed(2)})`);
      else if (a.ponte && b.ponte) falhas.push(`duas pontes uma sobre a outra em (${a.centro[0].toFixed(2)}, ${a.centro[2].toFixed(2)})`);
      else if ((a.ponte ? a.topo - b.topo : b.ponte ? b.topo - a.topo : 1) < SUBIDA_MINIMA_DA_PONTE - 1e-6) falhas.push(`ponte baixa em (${a.centro[0].toFixed(2)}, ${a.centro[2].toFixed(2)})`);
    }
  }
  return { falhas, feito };
}

test("cada provedor tem a rota dele: nenhum pedaço dividido, nenhum encosto, ponte onde se atravessam", () => {
  for (const [nome, dados] of [["três", tres], ["seis", seis]]) {
    const P = plantaPara(dados.provedores.length);
    const n = dados.provedores.length;
    let pontes = 0;
    // Cada sala em cada vão: a sala i no provedor (i + giro), e todas as salas no mesmo provedor.
    for (let giro = 0; giro < n; giro++) {
      for (const de of [(i) => i + giro, () => giro, (i) => (i % 2 ? giro : giro + 1), (i) => (i < 3 ? giro : giro + 2)]) {
        const { falhas, feito } = defeitos(ligar(dados, de), P);
        assert.deepEqual(falhas, [], `${nome}, giro ${giro}`);
        pontes += feito.pecas.filter((q) => q.ponte).length;
      }
    }
    assert.ok(pontes > 0, `${nome}: nenhuma arrumação teve ponte`);
  }
});

test("a rota de cada vão vira do tronco num lugar próprio e a faixa de cada um no tronco é outra", () => {
  for (const dados of [tres, seis]) {
    const P = plantaPara(dados.provedores.length);
    const frente = dados.salas.find((s) => P.SALAS[s.id].centro[1] > P.CORREDOR.centro[1]);
    const rotas = dados.provedores.map((p) => rotaDoCabo({ dados, P }, { ...frente, cabo: { provedor: p.id, modelo: [...p.modelos].sort((a, b) => (a.id < b.id ? -1 : 1))[0].id } }));
    // O segundo ponto da sala da frente é a chegada à faixa; o terceiro, onde o provedor deixa o tronco.
    const faixas = rotas.map((r) => r.pontos[1][1]);
    const viradas = rotas.map((r) => r.pontos[2][0]);
    assert.equal(new Set(faixas.map((z) => z.toFixed(3))).size, dados.provedores.length, "faixas do tronco repetidas");
    assert.equal(new Set(viradas.map((x) => x.toFixed(3))).size, dados.provedores.length, "dois provedores viram no mesmo lugar");
    const vizinhas = [...faixas].sort((a, b) => a - b);
    for (let i = 1; i < vizinhas.length; i++) assert.ok(vizinhas[i] - vizinhas[i - 1] >= CABO.largura + 0.1 - 1e-9, "faixas do tronco a menos de 0,1 uma da outra");
    // Quem vira mais longe corre mais à frente: assim nenhuma subida cruza a faixa de outro provedor.
    const porVirada = rotas.map((_, i) => i).sort((a, b) => viradas[a] - viradas[b]);
    for (let i = 1; i < porVirada.length; i++) assert.ok(faixas[porVirada[i]] > faixas[porVirada[i - 1]], "a ordem das faixas não segue a das viradas");
  }
});

test("a prova das rotas reprova quando todos os provedores correm na mesma faixa (como era antes)", () => {
  const P = plantaPara(seis.provedores.length);
  const dados = ligar(seis, (i) => i);
  const guardado = CABO.faixaApertada;
  CABO.faixaApertada = 0;
  try {
    assert.notDeepEqual(defeitos(dados, P).falhas, []);
  } finally {
    CABO.faixaApertada = guardado;
  }
  assert.deepEqual(defeitos(dados, P).falhas, []);
});

test("a sala do fundo da última coluna não desce ao tronco para subir de novo", () => {
  const P = plantaPara(tres.provedores.length);
  const ultima = tres.salas.filter((s) => P.SALAS[s.id].centro[1] < P.CORREDOR.centro[1]).sort((a, b) => P.SALAS[b.id].centro[0] - P.SALAS[a.id].centro[0])[0];
  const p = tres.provedores[0];
  const rota = rotaDoCabo({ dados: tres, P }, { ...ultima, cabo: { provedor: p.id, modelo: [...p.modelos].sort((a, b) => (a.id < b.id ? -1 : 1))[0].id } });
  const frenteDaLaje = P.ANDAR.centro[1] + P.ANDAR.tamanho[1] / 2;
  assert.ok(rota.pontos.every(([, z]) => z < frenteDaLaje), `a rota passa pela frente da laje: ${JSON.stringify(rota.pontos)}`);
  // Nenhum trecho volta sobre o anterior.
  for (let i = 2; i < rota.pontos.length; i++) {
    const [a, b, c] = [rota.pontos[i - 2], rota.pontos[i - 1], rota.pontos[i]];
    assert.ok(Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) > 1e-9, "dois trechos seguidos na mesma reta");
  }
});

test("a conferência dos pedaços acusa ponte rasa, cano colado perto de ponte alheia e cano no vão de outro", () => {
  const P = plantaPara(tres.provedores.length);
  const [pA, pB, pC] = tres.provedores.map((p) => p.id);
  const peca = (provedor, caixa, topo, extra = {}) => ({ provedor, caixa, topo, base: 0, ponte: false, sobre: null, centro: [(caixa[0] + caixa[2]) / 2, topo, (caixa[1] + caixa[3]) / 2], ...extra });
  // O mínimo é uma medida fixa, e a ponte desenhada passa dele.
  assert.ok(SUBIDA_MINIMA_DA_PONTE >= 0.03 && CABO.ponte.sobe >= SUBIDA_MINIMA_DA_PONTE);
  assert.ok(FOLGA_ENTRE_ROTAS >= 0.1);
  const base = [
    peca(pA, [-0.1, -0.14, 0.1, 0.14], 0.25, { ponte: true, sobre: [pB] }),
    peca(pB, [-0.5, -0.1, 0.5, 0.1], 0.215),
    peca(pA, [-0.1, 0.14, 0.1, 0.43], 0.215),
  ];
  assert.deepEqual(conferirPecas({ dados: tres, P }, base), [], "a ponte de um sobre o outro, sozinha, está certa");
  // Um terceiro provedor colado no cano de quem tem a ponte, ao lado dela: a exclusão em volta da ponte não o esconde.
  const colado = conferirPecas({ dados: tres, P }, [...base, peca(pC, [0.1, 0.22, 0.3, 0.43], 0.215)]);
  assert.ok(colado.some((t) => t.includes(pC) && t.includes(pA) && t.includes("um do outro")), JSON.stringify(colado));
  // Ponte na altura do cano que atravessa.
  const rasa = conferirPecas({ dados: tres, P }, [{ ...base[0], topo: 0.215 }, base[1], base[2]]);
  assert.ok(rasa.some((t) => t.includes("acima do cano")), JSON.stringify(rasa));
  // Ponte sem nada embaixo.
  assert.ok(conferirPecas({ dados: tres, P }, [base[0], base[2]]).some((t) => t.includes("sem cano")));
  // Cano de um provedor no piso do vão de outro, e entre duas fileiras de vãos.
  const [vx, vz] = P.VAGAS[1].centro;
  const noVaoAlheio = conferirPecas({ dados: tres, P }, [peca(pA, [vx - 0.1, vz - 0.3, vx + 0.1, vz + 0.3], 0.3)]);
  assert.ok(noVaoAlheio.some((t) => t.includes("fora do vão dele")), JSON.stringify(noVaoAlheio));
  assert.deepEqual(conferirPecas({ dados: tres, P }, [peca(pB, [vx - 0.1, vz - 0.3, vx + 0.1, vz + 0.3], 0.3)]), [], "no vão do próprio provedor pode");
  const entre = (P.VAGAS[0].centro[1] + P.VAGAS[0].tamanho[1] / 2 + P.VAGAS[1].centro[1] - P.VAGAS[1].tamanho[1] / 2) / 2;
  assert.ok(conferirPecas({ dados: tres, P }, [peca(pA, [vx - 0.3, entre - 0.1, vx + 0.3, entre + 0.1], 0.23)]).some((t) => t.includes("fora do vão dele")));
});

test("estragada, a montagem reprova: ponte sem subir", () => {
  const P = plantaPara(seis.provedores.length);
  const certo = CABO.ponte.sobe;
  CABO.ponte.sobe = 0;
  try {
    assert.ok(defeitos(ligar(seis, (i) => i), P).falhas.some((t) => t.includes("acima do cano")), "com a ponte na altura do cano a conferência passou");
  } finally {
    CABO.ponte.sobe = certo;
  }
});

test("a sala do fundo da última coluna não cruza a sala dos servidores entre as fileiras de vãos", () => {
  const P = plantaPara(seis.provedores.length);
  const xs = [...new Set(P.VAGAS.map((v) => v.centro[0]))].sort((a, b) => a - b);
  const ultima = seis.salas.filter((s) => P.SALAS[s.id].centro[1] < P.CORREDOR.centro[1]).sort((a, b) => P.SALAS[b.id].centro[0] - P.SALAS[a.id].centro[0])[0];
  for (const [ip, p] of seis.provedores.entries()) {
    const dados = { ...seis, salas: seis.salas.map((s) => (s.id === ultima.id ? { ...s, cabo: { provedor: p.id, modelo: [...p.modelos].sort((a, b) => (a.id < b.id ? -1 : 1))[0].id, pulsa: false } } : { ...s, cabo: null })) };
    const feito = montarCabos({ dados, P, kit });
    assert.deepEqual(feito.conflitos, [], `provedor ${p.id} (vão ${ip})`);
    // Segunda coluna de vãos: a rota desce ao tronco (passa pela frente da laje) em vez de cortar a sala dos servidores.
    if (P.VAGAS[ip].centro[0] === xs[1]) assert.ok(rotaDoCabo({ dados, P }, dados.salas.find((s) => s.id === ultima.id)).pontos.some(([, z]) => z > P.ANDAR.centro[1] + P.ANDAR.tamanho[1] / 2), `provedor ${p.id}: a rota não passa pelo tronco`);
  }
});

test("na planta da página, de 1 a 8 salas e de 1 a 6 provedores: nenhum conflito, e o atalho pelo corredor só na última coluna da laje", () => {
  let casos = 0;
  for (let np = 1; np <= 6; np++) {
    for (let ns = 1; ns <= 8; ns++) {
      const provedores = seis.provedores.slice(0, np);
      const base = Array.from({ length: ns }, (_, i) => ({ ...seis.salas[i % seis.salas.length], id: `s${i}`, vaga: i }));
      for (let giro = 0; giro < np; giro++) {
        for (const de of [(i) => i + giro, () => giro, (i) => (i % 2 ? giro : giro + 1)]) {
          const salas = base.map((s, i) => {
            const p = provedores[de(i) % np];
            return { ...s, cabo: { provedor: p.id, modelo: [...p.modelos].sort((a, b) => (a.id < b.id ? -1 : 1))[0].id, pulsa: false } };
          });
          const dados = { ...seis, provedores, salas, voce: { fila: [], mais: 0 } };
          const P = plantaDoAndar(dados);
          assert.deepEqual(montarCabos({ dados, P, kit }).conflitos, [], `${np} provedores, ${ns} salas, giro ${giro}`);
          casos += 1;
          // Sala do fundo que não passa pela frente da laje (o atalho): só a da última coluna da laje, e o
          // trecho pelo corredor é curto (até a margem ou a faixa à esquerda dos vãos).
          const frente = P.ANDAR.centro[1] + P.ANDAR.tamanho[1] / 2;
          const direita = P.ANDAR.centro[0] + P.ANDAR.tamanho[0] / 2;
          for (const sala of salas) {
            const rota = rotaDoCabo({ dados, P }, sala);
            if (!rota.doFundo || rota.pontos.some(([, z]) => z > frente)) continue;
            const corre = Math.max(...rota.pontos.slice(1).map((q, i) => Math.abs(q[0] - rota.pontos[i][0])));
            assert.ok(P.SALAS[sala.id].centro[0] + P.SALAS[sala.id].tamanho[0] / 2 > direita - 1 && corre < 3, `${np} provedores, ${ns} salas: a sala ${sala.id} corre ${corre.toFixed(1)} pelo corredor sem estar na última coluna`);
          }
        }
      }
    }
  }
  assert.equal(casos, 504);
});

test("a frente de luz percorre os dois eixos até o rack, inclusive sobre as pontes, e apaga sem rastro", () => {
  const dados = ligar(seis, (i) => i);
  const c = montarCabos({ dados, P: plantaPara(6), kit });
  c.acesos = new Map();
  c.exclusos = new Set();
  const canal = c.malha.geometry.attributes.canal;
  const direcoes = new Set();
  let pontes = 0;
  for (const sala of dados.salas) {
    const rota = c.caminhos[sala.id];
    sala.cabo.pulsa = true;
    for (const [k, i] of rota.pecas.entries()) {
      const p = c.pecas[i];
      if (!p.eixo) continue;
      direcoes.add(p.eixo + p.sentido);
      if (p.ponte) pontes++;
      // Quando a cabeça chega ao centro, a ponta que aponta para o rack
      // ainda está à frente da onda. Um décimo depois a onda já passou.
      const t = (7.4 * 20 + rota.ajuste - rota.ateORack[k]) / 2.85;
      c.atualizarCorrente(c, [sala], t);
      assert.ok(Math.abs(c.acesos.get(i)) < 1e-6);
      const pos = c.malha.geometry.attributes.position;
      const eixo = p.eixo === "x" ? 0 : 2;
      const anterior = c.pecas[rota.pecas[k - 1]].centro[eixo];
      const sentido = Math.sign(p.centro[eixo] - anterior);
      assert.equal(p.sentido, sentido);
      for (let j = p.inicio; j < p.fim; j++) {
        const delta = pos.getComponent(j, eixo) - p.centro[eixo];
        assert.ok(Math.abs(canal.getZ(j) + sentido * delta) < 1e-5);
      }
      c.atualizarCorrente(c, [sala], t + .1);
      assert.ok(c.acesos.get(i) > .28);
    }
    c.exclusos = new Set(rota.pecas);
    c.atualizarCorrente(c, [sala], 3);
    assert.equal(c.acesos.size, 0);
    c.exclusos.clear();
  }
  assert.equal(direcoes.size, 4);
  assert.ok(pontes > 0);
  c.atualizarCorrente(c, dados.salas, 5);
  assert.ok(c.acesos.size > 0);
  assert.deepEqual(c.atualizarCorrente(c, dados.salas, 5), []);
  assert.ok(c.atualizarCorrente(c, [], 5).length > 0);
  assert.equal(c.acesos.size, 0);
  for (const p of c.pecas) for (let j = p.inicio; j < p.fim; j++) assert.ok(canal.getZ(j) < -1);
});
