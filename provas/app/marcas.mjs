#!/usr/bin/env node
// Compara o carimbo 2D com os triângulos que ficam de frente na camiseta.
// Um contorno simplificado em excesso ou buracos preenchidos reprovam.
import assert from "node:assert/strict";
import { abrirNavegador } from "./navegador.mjs";

async function comparar() {
  if (campus.estado.mundo.modo !== "demo") throw Error("Demo only");
  const { MARCAS, geometriaDaMarca, desenharMarca } = await import("/base/marcas.js");
  const n = 96, tela = document.createElement("canvas");
  tela.width = tela.height = n;
  const ctx = tela.getContext("2d", { willReadFrequently: true });
  const resultados = [];
  for (const id of Object.keys(MARCAS)) {
    ctx.clearRect(0, 0, n, n);
    desenharMarca(ctx, id, 6, 6, n - 12, "#222222");
    const alvo = ctx.getImageData(0, 0, n, n).data;
    const geo = geometriaDaMarca(id, { lado: n - 12 });
    const p = geo.attributes.position;
    ctx.clearRect(0, 0, n, n);
    ctx.beginPath();
    for (let i = 0; i < p.count; i += 3) {
      if (geo.attributes.normal.getZ(i) <= 0) continue;
      ctx.moveTo(n / 2 + p.getX(i), n / 2 - p.getY(i));
      for (let j = i + 1; j <= i + 2; j++) ctx.lineTo(n / 2 + p.getX(j), n / 2 - p.getY(j));
      ctx.closePath();
    }
    ctx.fill();
    const obtido = ctx.getImageData(0, 0, n, n).data;
    let tinta = 0, erros = 0;
    for (let i = 3; i < alvo.length; i += 4) {
      if (alvo[i] > 128) tinta++;
      if (Math.abs(alvo[i] - obtido[i]) > 95) erros++;
    }
    resultados.push({ id, tinta, erros, triangulos: p.count / 3 });
    geo.dispose();
  }
  return resultados;
}

const nav = await abrirNavegador({ forma: "real", caminho: "/?movimento=parado" });
try {
  await nav.esperarPor("window.campus?.estado?.mundo && campus.cena?.medidas().salas > 0");
  const dados = await nav.avaliar(`(${comparar})()`);
  for (const r of dados) {
    assert.ok(r.tinta > 300 && r.erros / r.tinta < .01, JSON.stringify(r));
    assert.ok(r.triangulos <= 240, JSON.stringify(r));
  }
  console.log(dados.length, "marcas verificadas, maior diferença", Math.max(...dados.map((r) => r.erros)), "pixels");
} finally {
  await nav.fechar();
}
