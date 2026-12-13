#!/usr/bin/env node
// As poses de uma sala que já estava concluída ou em pausa ao abrir o
// Campus têm de mover pixels em Live, inclusive no segundo ciclo.
import assert from "node:assert/strict";
import { abrirNavegador } from "./navegador.mjs";

function medir(tipo, modo) {
  const { estado, cena } = campus;
  if (estado.mundo.modo !== "demo") throw new Error("Demo only");
  estado.fluxo.close();
  if (tipo === "parado" && !estado.mundo.salas.some((s) => s.projeto === estado.andar && !s.arquivada && s.estado === tipo)) {
    const mundo = structuredClone(estado.mundo);
    const alvo = mundo.salas.find((s) => s.projeto === estado.andar && !s.arquivada && s.estado === "dormindo");
    alvo.estado = tipo;
    campus.receber({ mundo, mudancas: [{ tipo: "tudo" }] });
  }
  const sala = estado.mundo.salas.find((s) => s.projeto === estado.andar && !s.arquivada && s.estado === tipo);
  const t = (estado.agoraManual ?? 0) + 30000;
  estado.agoraManual = t;
  cena.definirMovimento(modo);
  campus.focar(sala.id);
  cena.desenharJa(t + 2500, { inteiro: true });
  const tela = document.getElementById("tela");
  const [w, h] = [tela.width, tela.height];
  // Ao centro do enquadramento ficam o rosto e os dois braços. Recorta-se
  // para que uma engrenagem no corredor ou o vizinho não aprovem o teste.
  const mudancas = [];
  for (const inicio of [4000, 15600]) {
    cena.desenharJa(t + inicio, { inteiro: true });
    const antes = cena.lerPixels();
    let maior = 0;
    for (const dt of [416, 1140, 1850]) {
      cena.desenharJa(t + inicio + dt);
      const depois = cena.lerPixels();
      let dif = 0;
      for (let y = Math.floor(h * .38); y < h * .76; y++) {
        for (let x = Math.floor(w * .34); x < w * .66; x++) {
          const i = (y * w + x) * 4;
          if (Math.abs(antes[i] - depois[i]) + Math.abs(antes[i+1] - depois[i+1]) + Math.abs(antes[i+2] - depois[i+2]) > 36) dif++;
        }
      }
      maior = Math.max(maior, dif);
    }
    mudancas.push(maior);
  }
  return mudancas;
}

for (const pack of ["escritorio-facetado", "estacao-orbital"]) {
  const nav = await abrirNavegador({ pack, forma: "real", largura: 1440, altura: 900,
    caminho: "/?movimento=vivo&leve=0&relogio=manual&suave" });
  try {
    await nav.esperarPor("window.campus?.estado?.mundo && campus.cena?.medidas().salas > 0", 30000);
    for (const estado of ["concluido", "dormindo", "parado"]) {
      for (const modo of ["vivo", "eventos", "parado", "reduzido"]) {
        await nav.enviar("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: modo === "reduzido" ? "reduce" : "no-preference" }] });
        const dados = await nav.avaliar(`(${medir})("${estado}", "${modo === "reduzido" ? "vivo" : modo}")`);
        console.log(pack, estado, modo, dados);
        if (modo === "vivo") assert.ok(dados.every((n) => n > 100));
        else assert.deepEqual(dados, [0, 0]);
      }
    }
  } finally {
    await nav.fechar();
  }
}
