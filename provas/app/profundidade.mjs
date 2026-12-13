#!/usr/bin/env node
// A mesma imagem com os dois critérios de desempate do buffer de profundidade.
// Com faces coplanares visíveis, uma fileira de pixels muda de dono quando se
// troca LEQUAL por LESS. Um pixel isolado também pode ser só a aresta de duas
// faces que se encostam, por isso a prova procura concentrações com contraste.
import assert from "node:assert/strict";
import { abrirNavegador } from "./navegador.mjs";

function comparar(vista, angulo) {
  const { estado, cena } = window.campus;
  if (estado.mundo.modo !== "demo") throw new Error("Demo only");
  estado.fluxo.close();
  estado.agoraManual = 10000;
  if (vista === "campus") cena.irPara({ nivel: "campus" });
  else if (vista === "rack") document.querySelector("button[data-rack=claude]").click();
  else if (vista === "andar") cena.verTudo();
  else campus.focar(estado.mundo.salas.find((s) => s.estado === vista && s.projeto === estado.andar && !s.arquivada).id);
  cena.desenharJa(20000, { inteiro: true });
  cena.girar(angulo * Math.PI / 180 - cena.medidas().angulo);
  cena.desenharJa(20500, { inteiro: true });
  const gl = document.getElementById("tela").getContext("webgl2");
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  const original = gl.depthFunc;
  const ler = (modo) => {
    const pixels = new Uint8Array(w * h * 4);
    gl.depthFunc = (f) => original.call(gl, f === gl.LEQUAL ? modo : f);
    try {
      gl.depthFunc(modo);
      cena.desenharJa(20500, { inteiro: true });
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      if (gl.getError() || gl.isContextLost() || !cena.medidas().triangulos) throw new Error("WebGL");
    } finally {
      gl.depthFunc = original;
      gl.depthFunc(gl.LEQUAL);
    }
    return pixels;
  };
  const a = ler(gl.LEQUAL), b = ler(gl.LESS);
  const contagem = new Map();
  let maior = 0, total = 0;
  for (let j = 0; j < a.length; j += 4) {
    if (Math.max(Math.abs(a[j] - b[j]), Math.abs(a[j + 1] - b[j + 1]), Math.abs(a[j + 2] - b[j + 2])) <= 25) continue;
    total++;
    const x = (j / 4) % w, y = Math.floor(j / 4 / w);
    const bloco = Math.floor(y / 24) * Math.ceil(w / 24) + Math.floor(x / 24);
    const n = (contagem.get(bloco) ?? 0) + 1;
    contagem.set(bloco, n);
    maior = Math.max(maior, n);
  }
  return { vista, angulo, total, maior, nivel: cena.nivel().nivel };
}

const falhas = [];
for (const pack of ["escritorio-facetado", "estacao-orbital"]) {
  const nav = await abrirNavegador({ pack, forma: "real", largura: 1536, altura: 936,
    caminho: "/?movimento=parado&leve=0&relogio=manual&serrilhado" });
  try {
    await nav.esperarPor("window.campus?.estado?.mundo && campus.cena?.medidas().salas > 0", 30000);
    const resultados = [];
    for (const vista of ["andar", "trabalhando", "precisa-de-voce", "concluido", "rack", "campus"]) {
      for (const angulo of [0, 26, 70, 110, 161, 200, 245, 322]) {
        const r = await nav.avaliar(`(${comparar})(${JSON.stringify(vista)}, ${angulo})`);
        assert.equal(r.nivel, vista === "campus" ? "campus" : ["andar", "rack"].includes(vista) ? "predio" : "sala");
        if (r.maior > 5) falhas.push({ pack, ...r });
        resultados.push(r);
      }
    }
    console.log(pack, resultados.length, "vistas, maior concentração", Math.max(...resultados.map((r) => r.maior)));
  } finally {
    await nav.fechar();
  }
}
assert.deepEqual(falhas, [], "manchas que dependem do desempate em profundidade");
