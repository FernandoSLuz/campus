import test from "node:test";
import assert from "node:assert/strict";
import { campusDoMundo, PONTE } from "../pagina/mundo-para-cena.js";
import { percursoDaPonte, pontoNaPonte, interpolarCamera } from "../pagina/passagens.js";
import { tramos, montarPassarela } from "../pacotes/base/pontes.js";
import { modelador } from "../pacotes/escritorio-facetado/formas.js";
import * as kit from "../pacotes/base/kit.js";
import * as estudio from "../pacotes/escritorio-facetado/campus.js";
import * as orbital from "../pacotes/estacao-orbital/campus.js";

test("a aproximação tem velocidade contínua e chega exatamente ao alvo em ambos os sentidos", () => {
  for (const [de, para] of [[120, 4], [4, 120], [4, 4]]) {
    assert.equal(interpolarCamera(de, para, -1).zoom, de);
    assert.equal(interpolarCamera(de, para, 2).zoom, para);
    assert.ok(Math.abs(interpolarCamera(de, para, 0.5).zoom - Math.sqrt(de * para)) < 1e-6);
    let anterior = 0;
    for (let i=0; i<=100; i++) {
      const { fracao } = interpolarCamera(de, para, i/100);
      assert.ok(fracao >= anterior && fracao <= 1);
      anterior = fracao;
    }
  }
});

test("retargeted zoom moves immediately and preserves the cursor anchor in both directions", () => {
  for (const [from, to] of [[12, 8], [8, 12]]) {
    const cursor = .37;
    const world = cursor * from, destination = cursor * (from - to);
    let previous = -1;
    for (const time of [0, .04, .25, .5, .85, 1]) {
      const { zoom, fracao } = interpolarCamera(from, to, time, true);
      assert.ok(fracao > previous && fracao <= 1);
      assert.ok(Math.abs((world - fracao * destination) / zoom - cursor) < 1e-12);
      if (time === .04) assert.ok(fracao > interpolarCamera(from, to, time).fracao);
      if (time === 1) assert.equal(zoom, to);
      previous = fracao;
    }
  }
});

test("as cinco pontes não se cruzam e a figura inteira cabe nas curvas sem tocar o guarda-corpo", () => {
  const ambientes = Array.from({length:6}, (_,vaga) => ({id:String(vaga), vaga, local:!vaga, vinculo:vaga ? {} : null}));
  const { pontes, predios } = campusDoMundo({ ambientes, projetos:[], salas:[] });
  assert.equal(pontes.length, 5);
  const caixas = [];
  for (const ponte of pontes) {
    const altura = PONTE.altura + 0.24;
    const ida = percursoDaPonte(ponte, ponte.de, altura);
    const volta = percursoDaPonte(ponte, ponte.para, altura);
    assert.equal(percursoDaPonte({...ponte, quebrada:true}, ponte.de, altura), null);
    for (const t of ida.trechos) {
      const x0 = Math.min(t.x,t.x+t.dx), x1 = Math.max(t.x,t.x+t.dx);
      const z0 = Math.min(t.z,t.z+t.dz), z1 = Math.max(t.z,t.z+t.dz);
      for (const b of caixas) if (b.id !== ponte.id) {
        assert.ok(Math.max(x0-b.x1,b.x0-x1,z0-b.z1,b.z0-z1) > ponte.largura + 0.14, `${ponte.id} cruza ${b.id}`);
      }
      caixas.push({id:ponte.id, x0,x1,z0,z1});
    }
    for (let i=0; i<=200; i++) {
      const a = pontoNaPonte(ida, i/200), b = pontoNaPonte(volta, 1-i/200);
      assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<1e-6 && a.y===altura);
      assert.ok(Math.cos(a.rotY-b.rotY) < -0.999);
      for (const predio of predios) {
        const corpo = estudio.corpoDoPredio(predio);
        const x = a.x - predio.ancora[0], z = a.z - predio.ancora[1];
        assert.ok(Math.max(corpo.x0-x,x-corpo.x1,corpo.z0-z,z-corpo.z1) > 1, "figura entra na fachada");
      }
    }
  }
  for (const pacote of [estudio, orbital]) {
    const pos = pacote.malhaDoViajante(kit).geometry.attributes.position;
    for (let i=0; i<pos.count; i++) {
      assert.ok(Math.hypot(pos.getX(i),pos.getZ(i)) < PONTE.largura/2 - 0.07);
      assert.ok(pos.getY(i) >= -1e-6);
    }
  }
});

const tintas = { escuro: "#21212c", estrutura: "#415345", painel: "#cfcfdd", piso: "#fcfcfa", guia: "#306b56", farol: "#ffffff", friso: "#e0ac66" };

test("o piso percorre todas as curvas e a conexão perdida abre apenas o tramo mais longo", () => {
  for (const colunas of [3, 12]) {
    const ambientes = Array.from({ length: 6 }, (_, vaga) => ({ id: String(vaga), vaga, local: !vaga, vinculo: vaga ? {} : null }));
    const projetos = ambientes.map((a) => ({ id: a.id, ambiente: a.id, tom: 0 }));
    const salas = projetos.map((p) => ({ id: p.id, projeto: p.id, vaga: 2 * colunas - 1, estado: "parado" }));
    for (const { pontos, largura } of campusDoMundo({ ambientes, projetos, salas }).pontes) {
      const ativa = tramos(pontos, largura, false);
      const cortada = tramos(pontos, largura, true);
      const comp = (ts) => ts.partes.reduce((s, t) => s + t.comp, 0);
      const total = pontos.slice(1).reduce((s, [x, z], i) => s + Math.hypot(x - pontos[i][0], z - pontos[i][1]), 0);
      assert.ok(Math.abs(total - comp(ativa) - (pontos.length - 2) * largura) < 1e-6);
      assert.equal(cortada.partes.filter((t) => t.barreira).length, 2);
      assert.ok(Math.abs(comp(ativa) - comp(cortada) - 5.6) < 1e-6);
      assert.ok(cortada.partes.every((t) => t.comp > 1.5));
      assert.equal(ativa.partes.filter((t) => t.entrada).length, 1);
      assert.equal(ativa.partes.filter((t) => t.saida).length, 1);
      // Mede as peças montadas (incluindo ambas as docas). No envelope
      // vertical do corpo do viajante devem sobrar 98 cm em cada lado.
      for (const orbital of [false, true]) {
        const m = modelador(kit.pincel());
        montarPassarela(m, pontos, { largura, altura: PONTE.altura }, { ...tintas, orbital });
        const piso = PONTE.altura + .24;
        for (const parte of m.p.partes(0)) {
          const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
          for (const p of parte) for (let j = 0; j < 3; j++) {
            min[j] = Math.min(min[j], p[j]);
            max[j] = Math.max(max[j], p[j]);
          }
          assert.ok(min.every(Number.isFinite));
          if (max[1] <= piso + .0001 || min[1] > piso + 2.13) continue;
          for (let i = 1; i < pontos.length; i++) {
            const [x0,z0] = pontos[i - 1], [x1,z1] = pontos[i];
            const dx = Math.max(0, min[0] - Math.max(x0, x1), Math.min(x0, x1) - max[0]);
            const dz = Math.max(0, min[2] - Math.max(z0, z1), Math.min(z0, z1) - max[2]);
            assert.ok(Math.hypot(dx, dz) > .9799, `${min} até ${max} obstrui a pista ${pontos}`);
          }
        }
      }
    }
  }
});

test("a passarela apagada mantém os painéis e protege o vão dos dois lados", () => {
  for (const eixo of ["x", "z"]) for (const sentido of [-1, 1]) {
    const pontos = [[0, 0], eixo === "x" ? [sentido * 32, 0] : [0, sentido * 32]];
    const pecas = [];
    const modelo = { bloco: (b) => pecas.push(b), prisma() {} };
    montarPassarela(modelo, pontos, { altura: 3, largura: 2.1, quebrada: true }, tintas);
    const paineis = pecas.filter((b) => b.a === .08);
    const trancas = pecas.filter((b) => b.a === .88);
    assert.ok(paineis.length > 2);
    assert.ok(paineis.every((b) => b.cor !== tintas.estrutura && b.cor !== tintas.escuro));
    assert.equal(trancas.length, 2);
    assert.ok(pecas.every((b) => b.emissao == null || b.emissao === 0));
    const centro = sentido * 16;
    for (const b of pecas) {
      const distancia = Math.abs(b[eixo] - centro) - (eixo === "x" ? b.l : b.p) / 2;
      assert.ok(distancia > 2.79, "uma peça cobre o vão");
    }
    for (const b of trancas) {
      const fim = paineis.find((p) => Math.abs(p[eixo] - b[eixo]) < (eixo === "x" ? p.l : p.p) / 2);
      assert.equal(fim.cor, tintas.friso);
    }
  }
});
