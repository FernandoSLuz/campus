import assert from "node:assert/strict";
import test from "node:test";
import { Vector3 } from "three";
import { pincel } from "../pacotes/base/kit.js";
import * as gestos from "../pacotes/base/gestos.js";
import * as escritorio from "../pacotes/escritorio-facetado/pecas.js";
import * as estacao from "../pacotes/estacao-orbital/pecas.js";
import { modelador as modelarEscritorio } from "../pacotes/escritorio-facetado/formas.js";
import { modelador as modelarEstacao } from "../pacotes/estacao-orbital/formas.js";
import { poseAndando, QUADROS_POR_SEGUNDO } from "../pagina/passagens.js";

const origem = { x: 0, y: 0, z: 0, rotY: 0 };
const estilos = [["escritório", escritorio, modelarEscritorio], ["estação", estacao, modelarEstacao]];

for (const [nome, pecas, modelar] of estilos) {
  test(nome + " mantém quinas planas, interpola normais de curvas e preserva a cor de cada vértice", () => {
    const m = modelar(pincel());
    const cor = "#7080b0";
    m.bloco({ l: 1, a: 1, p: 1, c: 0, cor });
    m.gema({ x: 3, r: 1, cor, escala: [1.8, 0.5, 0.72], rotY: 0.7 });
    const { geometry, material } = m.p.malha();
    const { normal, position, color, acabamento } = geometry.attributes;
    assert.equal(geometry.index, null);
    assert.equal(material.map, null);
    assert.equal(acabamento.normalized, true);
    assert.ok(acabamento.array instanceof Uint8Array);
    assert.equal(acabamento.count, position.count);
    const ler = (a, i) => new Vector3().fromBufferAttribute(a, i);
    for (let i = 0; i < normal.count; i++) {
      assert.ok(Math.abs(ler(normal, i).length() - 1) < 1e-5);
      assert.deepEqual(ler(color, i), ler(color, 0));
      assert.equal(acabamento.getY(i), 0);
      if (i < 36) {
        assert.deepEqual(ler(normal, i), ler(normal, i - (i % 3)));
        assert.equal(acabamento.getX(i), 1 - position.getY(i));
      } else if (i % 3 === 0) {
        assert.ok(ler(normal, i).distanceTo(ler(normal, i + 1)) > 0.01);
      }
    }
    assert.ok(normal.count > 36);
  });

  test(nome + " distingue rack em uso, ocioso e apagado e apoia a calha sem cruzar a coluna vizinha", () => {
    const m = modelar(pincel());
    const config = [{ ligado: true, ativo: true }, { ligado: true }, { ligado: false, ativo: true }];
    const caixas = [], fatias = [];
    for (const [i, estado] of config.entries()) {
      const inicio = m.p.marca();
      pecas.rack(m, { ...origem, x: i * pecas.FILEIRA_DO_VAO.rack.passo, ...estado });
      caixas.push(m.p.limites(inicio));
      fatias.push(m.p.vertices(inicio));
    }
    for (const [i, caixa] of caixas.entries()) {
      const x = i * pecas.FILEIRA_DO_VAO.rack.passo;
      assert.ok(Math.max(x - caixa.min.x, caixa.max.x - x, -caixa.min.z, caixa.max.z) < .4);
      assert.ok(caixa.min.y >= -1e-5 && Math.abs(caixa.max.y - 1.75) < 1e-5);
      if (i) assert.ok(caixas[i - 1].max.x + 0.01 < caixa.min.x);
    }
    const emissao = m.p.malha().geometry.attributes.acabamento;
    const [ativo, livre, apagado] = fatias.map(([de, ate]) => {
      let pico = 0;
      for (let i = de; i < ate; i++) pico = Math.max(pico, emissao.getY(i));
      return pico;
    });
    assert.ok(ativo >= 0.8 && livre > 0 && livre < 0.2);
    assert.equal(apagado, 0);
    for (const [cota, esperado] of [[0, 0], [0.002, 1], [0.5, 3], [1, 6]]) {
      const medidor = modelar(pincel());
      pecas.medidor(medidor, { ...origem, cota });
      const dados = medidor.p.malha().geometry.attributes.acabamento;
      const { primeiro, quantos } = pecas.GOMOS_DA_BATERIA;
      for (let i = 0; i < quantos; i++) {
        const [de, ate] = medidor.p.vertices(primeiro + i, primeiro + i + 1);
        assert.ok(ate > de);
        for (let k = de; k < ate; k++) assert.equal(dados.getY(k) > 0.5, i < esperado);
      }
    }
  });

  test(nome + " apoia pelo menos um pé e alterna a elevação nas oito fases da passada", () => {
    for (const simples of [false, true]) {
      const chaves = new Set(), altos = [];
      for (let i = 0; i < 8; i++) {
        const pose = poseAndando([[0, 0], [0, 3]], 0, i / QUADROS_POR_SEGUNDO, gestos.poseDeQuemAnda);
        chaves.add(pose.chave);
        const m = modelar(pincel());
        pecas.pessoa(m, { ...origem, ...pose.opcoes, simples });
        const vertices = m.p.pontos().filter(([, y]) => y < 0.07);
        const [esq, dir] = [-1, 1].map((lado) => Math.min(...vertices.filter(([x]) => x * lado > 0).map(([, y]) => y)));
        assert.ok(Math.abs(Math.min(esq, dir)) < 1e-5);
        assert.ok(Math.max(esq, dir) <= 0.059);
        altos.push(esq > 0.001 ? -1 : dir > 0.001 ? 1 : 0);
      }
      assert.equal(chaves.size, 8);
      assert.deepEqual(altos, [0, -1, -1, -1, 0, 1, 1, 1]);
    }
  });
}

test("digitar e olhar para o lado preservam o ritmo e a chave das poses nos dois ciclos", () => {
  assert.equal(QUADROS_POR_SEGUNDO, gestos.QUADROS_POR_SEGUNDO);
  const ator = { chave: "desk-2", pose: "digitando" }, vistas = new Map();
  let ultima, piscadas = 0;
  const levantadas = [0, 0];
  for (let i = 0; i < 168; i++) {
    const t = i / QUADROS_POR_SEGUNDO;
    const { chave, opcoes } = gestos.poseParada(ator, t, true);
    if (vistas.has(chave)) assert.deepEqual(opcoes, vistas.get(chave));
    vistas.set(chave, opcoes);
    if (opcoes.pisca) piscadas++;
    if (ultima) assert.ok(Math.abs(opcoes.giroCabeca - ultima.giroCabeca) < 0.14);
    for (let k = 0; k < 2; k++) {
      if (opcoes.maos[k][1] > 0.63) levantadas[k]++;
      if (ultima) assert.ok(Math.abs(opcoes.maos[k][1] - ultima.maos[k][1]) < 0.05);
    }
    if (opcoes.giroCabeca) assert.ok(opcoes.maos.every((m) => m[1] === 0.6));
    assert.deepEqual(gestos.poseParada(ator, t, false), gestos.poseParada(ator, 0, false));
    ultima = opcoes;
  }
  assert.equal(piscadas, 2);
  assert.deepEqual(levantadas, [48, 48]);
  assert.ok(Math.min(...[...vistas.values()].map((p) => p.giroCabeca)) < -0.42);
});

for (const [nome, pecas, modelar] of estilos) {
  test(nome + " mede a altura luminosa real da bateria, inclusive o segmento fracionário", () => {
    for (const cota of [0, 0.002, 0.188, 0.26, 0.5, 0.852, 0.999, 1]) {
      const m = modelar(pincel());
      pecas.medidor(m, { ...origem, cota });
      const { position, acabamento } = m.p.malha().geometry.attributes;
      const { primeiro, quantos } = pecas.GOMOS_DA_BATERIA;
      let aceso = 0;
      for (let i = primeiro; i < primeiro + quantos; i++) {
        const [de, ate] = m.p.vertices(i, i + 1);
        if (acabamento.getY(de) < 0.5) continue;
        const ys = Array.from({ length: ate - de }, (_, k) => position.getY(de + k));
        aceso += Math.max(...ys) - Math.min(...ys);
      }
      assert.ok(Math.abs(aceso / (quantos * 0.19) - cota) < 0.000001, String(cota));
    }
  });
  test(nome + " conserva o nível sem acender o vão desligado", () => {
    const bateria = (apagado, saldos) => {
      const m = modelar(pincel());
      pecas.medidor(m, { ...origem, cota: .617, saldos, apagado });
      return m.p.malha().geometry.attributes;
    };
    for (const saldos of [[], [{ livre: .617 }, { livre: .854 }]]) {
      const ligada = bateria(false, saldos);
      const desligada = bateria(true, saldos);
      assert.deepEqual(desligada.position.array, ligada.position.array, "o mesmo saldo precisa ter a mesma altura");
      assert.notDeepEqual(desligada.color.array, ligada.color.array, "a cor deve indicar o estado");
      for (let i = 0; i < desligada.acabamento.count; i++) assert.equal(desligada.acabamento.getY(i), 0);
    }
  });
  test(nome + " dá um medidor a cada grupo, sem misturar um limite vazio com 18,8% de outro", () => {
    for (const apagado of [true, false]) {
      const m = modelar(pincel());
      const saldos = [{ livre: 0 }, { livre: 0.188 }];
      pecas.medidor(m, { ...origem, cota: 0, saldos, apagado });
      const { position, acabamento } = m.p.malha().geometry.attributes;
      const luz = [];
      for (let i = 0; i < position.count; i++) {
        if (acabamento.getY(i) > 0.5) {
          assert.ok(position.getX(i) - position.getZ(i) > 0);
          luz.push(position.getY(i));
        }
      }
      if (apagado) assert.equal(luz.length, 0);
      else assert.ok(Math.abs((Math.max(...luz) - Math.min(...luz)) / 1.41 - 0.188) < 0.000001);
    }
  });
}

for (const [nome, pecas, modelar] of estilos) {
  test(nome + " repete a reserva nas duas faces, centraliza o 1 e sinaliza quando passa de nove", () => {
    for (const [creditos, barras] of [[1, 2], [2, 5], [8, 7], [12, 8]]) {
      const m = modelar(pincel());
      pecas.galao(m, { ...origem, creditos });
      const { position: p, normal } = m.p.malha().geometry.attributes;
      for (const lado of [-1, 1]) {
        const xs = [];
        for (let i = 0; i < p.count; i++) {
          if (p.getZ(i) * lado < .14) continue;
          assert.ok(normal.getZ(i) * lado > .999, "um segmento está virado para dentro");
          xs.push(p.getX(i));
        }
        assert.equal(xs.length, 6 * barras);
        assert.ok(Math.abs(Math.min(...xs) + Math.max(...xs)) < .0001);
        assert.ok(Math.max(...xs) < .1875);
      }
    }
  });
}

test("depois da festa inicial, os ciclos de comemoração e repouso reaproveitam poses e respeitam a pausa", () => {
  for (const [pose, quadros, periodo] of [["festa", 24, 4], ["dormindo", 10, 4.5], ["parado", 11, 5]]) {
    const vistas = new Map();
    const ator = { chave: "desk-9", pose, desde: 0 };
    const parada = gestos.poseParada(ator, 0, false);
    const a = (t, chave = ator.chave) => gestos.poseParada({ ...ator, chave }, t, true);
    for (let j = 0; j < 108; j++) {
      const t = 10 + (j + .17) / 12;
      const atual = a(t);
      assert.deepEqual(atual, a(t + periodo));
      assert.deepEqual(gestos.poseParada(ator, t, false), parada);
      if (vistas.has(atual.chave)) assert.deepEqual(atual.opcoes, vistas.get(atual.chave));
      vistas.set(atual.chave, atual.opcoes);
    }
    assert.equal(vistas.size, quadros);
    assert.notDeepEqual(a(19), a(19, "desk-37"));
  }
});
