// A parede é o suporte da placa. O disco e a janela precisam de espaço próprio,
// inclusive a meio giro, quando uma ponta do disco passa mais perto da parede.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as THREE from "three";
import * as base from "../pacotes/base/kit.js";
import * as modelos from "../pacotes/base/modelos.js";
import * as planta from "../pacotes/base/planta.js";
import { cruzamento, naTela, solidoNaTela, sobreposicaoNaTela } from "../pacotes/base/geometria.js";
import { estilo as studio } from "../pacotes/escritorio-facetado/estilo.js";
import { estilo as orbital } from "../pacotes/estacao-orbital/estilo.js";

const dados = JSON.parse(readFileSync(new URL("../pacotes/base/dados-falsos.json", import.meta.url)));
const marcas = { geometriaDaMarca: () => null, temMarca: () => false, desenharMarca: () => true };
globalThis.document ??= { createElement: () => ({ getContext: () => ({ measureText: t => ({ width: t.length * 20 }) }) }) };
const kit = {
  ...base,
  sombra: () => new THREE.Mesh(),
  placaDeParede: (_, { largura, altura }) => new THREE.Mesh(new THREE.PlaneGeometry(largura, altura)),
};

for (const [nome, estilo] of [["Studio", studio], ["Orbital", orbital]]) {
  test(`${nome}: o medidor, a tela e a janela deixam a marca livre`, () => {
    const paleta = estilo.paleta.camadas;
    const cores = { ambiente: paleta.ambientes[0], projeto: paleta.projetos[0], modelo: () => paleta.modelos[0] };
    for (const tipo of ["navegador", "aparelho"]) {
      const mundo = structuredClone(dados);
      const niveis = ["minimal", "low", "medium", "high", "xhigh", "max", "ultra"];
      for (const p of mundo.provedores) for (const m of p.modelos) m.esforcos = niveis;
      const ctx = estilo.preparar({ dados: mundo, planta, kit, marcas, modelos, cores, medir: true });
      for (const sala of mundo.salas) {
        const { formas } = estilo.montarSala(ctx, { ...sala, tela: { tipo }, esforco: "ultra" }, new THREE.Group());
        const tela = formas.find(f => f.nome === "tela aberta");
        const marca = formas.find(f => f.tipo === "emblema");
        const medidor = formas.find(f => f.nome === "esforço");
        for (const f of formas) {
          if (f !== medidor) assert.equal(cruzamento(medidor, f), 0, "medidor × " + f.nome);
          if (f !== tela) assert.equal(cruzamento(tela, f), 0, tipo + " × " + f.nome);
        }
        for (const parte of marca.partes) assert.equal(sobreposicaoNaTela(solidoNaTela(parte), tela), 0, tipo);
      }
    }
  });

  test(`${nome}: o letreiro gira inteiro fora da parede e da janela e a marca acompanha sua face`, () => {
    const paleta = estilo.paleta.camadas;
    const cores = { ambiente: paleta.ambientes[0], projeto: paleta.projetos[0], modelo: () => paleta.modelos[0] };
    const ctx = estilo.preparar({ dados, planta, kit, marcas, modelos, cores, medir: true });
    const sala = dados.salas[0]; // Sala de canto, com duas janelas e troca de modelo.
    const grupo = new THREE.Group();
    const { formas, letreiro } = estilo.montarSala(ctx, sala, grupo, { trocaSeparada: true });
    const parede = formas.find(f => f.nome === "parede do fundo");
    const limite = Math.max(...parede.poli.map(([, z]) => z));
    const janela = formas.find(f => f.nome === "janela do fundo");
    const suporte = formas.find(f => f.nome === "suporte do letreiro");
    assert.equal(cruzamento(janela, parede), 0);
    const borda = Math.min(...solidoNaTela(janela).map(([u]) => u));
    let folgaParede = Infinity, folgaJanela = Infinity;
    for (let i = 0; i <= 32; i++) {
      const [disco, marca] = letreiro(i / 32);
      const pos = disco.geometry.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        const p = [pos.getX(k), pos.getY(k), pos.getZ(k)];
        folgaParede = Math.min(folgaParede, p[2] - limite);
        folgaJanela = Math.min(folgaJanela, borda - naTela(p)[0]);
      }
      assert.ok(folgaParede > 0.025, `quadro ${i}: folga atrás do disco ${folgaParede}`);
      assert.ok(folgaJanela > 0.08, `quadro ${i}: folga projetada até a janela ${folgaJanela}`);
      assert.ok(marca.isMesh && marca.material.depthTest, "logo em plano solidário à placa");
      const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(marca.quaternion);
      const ponto = new THREE.Vector3();
      let frente = -Infinity;
      // Exclui a base e o pé, mais largos que a espessura do disco.
      for (let k = 0; k < pos.count; k++) {
        if (pos.getY(k) > marca.position.y - 0.2) frente = Math.max(frente, ponto.fromBufferAttribute(pos, k).dot(normal));
      }
      const distancia = marca.position.dot(normal) - frente;
      assert.ok(distancia > 0 && distancia < 0.005, `quadro ${i}: marca a ${distancia} da face`);
      assert.ok(Math.abs(new THREE.Box3().setFromObject(disco).min.y - suporte.y1) < 0.001);
    }
    assert.equal(cruzamento(suporte, janela), 0);
    const fixa = estilo.montarSala(ctx, sala, new THREE.Group()).formas.find(f => f.tipo === "emblema");
    for (const f of formas) assert.equal(cruzamento(fixa, f), 0, f.nome);
  });
}
