#!/usr/bin/env node
// DPR fracionário, realocação de buffer e perda real de contexto WebGL.
// O painel de uso deve continuar acompanhando as leituras durante a perda.
import assert from "node:assert/strict";
import { abrirNavegador } from "./navegador.mjs";

for (const pack of ["escritorio-facetado", "estacao-orbital"]) {
  const nav = await abrirNavegador({ forma: "real", caminho: "/?movimento=parado&leve=0", largura: 393, altura: 851, pack });
  const avaliar = (fn, ...args) => nav.avaliar("(" + fn + ")(..." + JSON.stringify(args) + ")");
  const escala = (deviceScaleFactor) => nav.enviar("Emulation.setDeviceMetricsOverride", {
    width: 393, height: 851, mobile: true, deviceScaleFactor,
  });
  const dimensoes = () => avaliar(() => {
    const c = campus.cena, tela = document.getElementById("tela");
    c.desenharJa();
    const obs = new MutationObserver(() => {});
    obs.observe(tela, { attributes: true, attributeFilter: ["width", "height"] });
    for (let i = 0; i < 5; i++) {
      c.girar(.125);
      c.desenharJa();
    }
    const realocacoes = obs.takeRecords().length;
    obs.disconnect();
    return { realocacoes, largura: tela.width, altura: tela.height, css: [tela.clientWidth, tela.clientHeight], dpr: devicePixelRatio };
  });
  try {
    await nav.esperarPor("window.campus?.cena?.medidas().salas && campus.estado.mundo");
    await avaliar(() => campus.estado.fluxo.close());
    for (const dpr of [1.5, 1.25, 2.625]) {
      await escala(dpr);
      // A mudança de densidade pode acontecer sem alterar o tamanho CSS.
      await nav.esperarPor("devicePixelRatio === " + dpr);
      await avaliar(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(true)))));
      const r = await dimensoes();
      assert.equal(r.realocacoes, 0, JSON.stringify(r));
      assert.equal(r.largura, Math.floor(r.css[0] * Math.min(2, dpr)));
      assert.equal(r.altura, Math.floor(r.css[1] * Math.min(2, dpr)));
      const recortes = await avaliar(() => {
        const c = campus.cena;
        c.definirMovimento("vivo");
        const inicio = performance.now() + 100;
        c.desenharJa(inicio, { inteiro: true });
        const base = c.medidas().recortados;
        let diferentes = 0;
        for (let i = 1; i <= 4; i++) {
          const agora = inicio + i * 167;
          c.desenharJa(agora);
          const parcial = c.lerPixels();
          c.desenharJa(agora, { inteiro: true });
          const inteiro = c.lerPixels();
          if (parcial.some((v, j) => v !== inteiro[j])) diferentes++;
        }
        c.definirMovimento("parado");
        return { quantidade: c.medidas().recortados - base, diferentes };
      });
      assert.ok(recortes.quantidade >= 2 && !recortes.diferentes, JSON.stringify({ dpr, ...recortes }));
    }
    await avaliar(() => campus.cena.definirLeve(true));
    assert.equal((await dimensoes()).largura, 393);
    await avaliar(() => {
      campus.cena.definirLeve(false);
      document.querySelector("[data-rack=claude]").click();
      document.getElementById("camera-lista").click();
    });
    await nav.esperarPor('document.querySelector("#lista-lateral").hidden && document.querySelector(".sinal[data-ativo=true] .sinal-saldo")');
    // WEBGL_lose_context invalida os recursos de verdade. Um evento
    // sintético não provaria que o primeiro quadro de volta está completo.
    const antes = await avaliar(() => {
      const gl = document.getElementById("tela").getContext("webgl2");
      window.extensao = gl.getExtension("WEBGL_lose_context");
      const m = campus.cena.medidas();
      window.extensao.loseContext();
      return [m.angulo, ...m.camera, campus.estado.rack.modelo];
    });
    await nav.esperarPor('!document.getElementById("aviso").hidden && !document.getElementById("lista-lateral").hidden');
    const parcial = await avaliar(() => {
      document.getElementById("abrir-uso").click();
      const m = structuredClone(campus.estado.mundo);
      const cota = m.provedores.find((p) => p.id === "claude").cota;
      cota.janelas[0].usado = .426;
      campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
      return {
        aberta: document.getElementById("uso").open,
        nova: !!document.querySelector('#uso [data-instancia=claude] [role=meter][aria-valuenow="57.4"]'),
        comandos: document.querySelectorAll("#uso [data-ir-rack]").length,
        pausa: !campus.cena.medidas().laco,
      };
    });
    assert.deepEqual(parcial, { aberta: true, nova: true, comandos: 0, pausa: true });
    await avaliar(() => window.extensao.restoreContext());
    await nav.esperarPor('document.getElementById("aviso").hidden && document.querySelector("#uso[open] [data-ir-rack]")');
    assert.ok(await avaliar(() => campus.cena.medidas().coberta && !campus.cena.medidas().laco));
    await avaliar(() => document.getElementById("uso").close());
    await nav.esperarPor('document.querySelector("#aviso").hidden && !campus.cena.medidas().coberta && !campus.cena.medidas().laco');
    const volta = await avaliar(() => {
      const c = campus.cena;
      const pixels = c.lerPixels(), m = c.medidas();
      c.desenharJa(performance.now() + 1000, { inteiro: true });
      const esperado = c.lerPixels();
      return { vista: [m.angulo, ...m.camera, campus.estado.rack.modelo],
        temDesenho: pixels.length > 0 && pixels.some((v, i) => v !== pixels[i % 4]),
        igual: pixels.length === esperado.length && pixels.every((v, i) => v === esperado[i]),
        saldo: !!document.querySelector('.sinal[data-ativo=true] .sinal-saldo'),
        erro: campus.estado.erroDaCena };
    });
    assert.deepEqual(volta, { vista: antes, temDesenho: true, igual: true, saldo: true, erro: null });
    console.log("ok", pack, "· fractional pixel ratios, lost context, live readings and pixel-exact restoration");
  } finally {
    await nav.fechar();
  }
}
