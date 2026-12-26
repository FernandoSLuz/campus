#!/usr/bin/env node
// Mede as áreas legíveis, testa toque e teclado e confere o texto
// apresentado quando a seleção não cabe numa linha. Tudo na fonte demo.
import assert from "node:assert/strict";
import { abrirNavegador } from "./navegador.mjs";

function ler() {
  const falhas = [];
  const retangulos = [];
  const aberto = document.querySelector("dialog[open]");
  const onde = aberto || document;
  if (!aberto && !document.getElementById("abrir-uso").hidden && !document.querySelector("#abrir-uso .uso-escopo")?.textContent.includes("All environments")) {
    falhas.push(["Data centers", "missing scope for the fleet"]);
  }
  const ver = (n) => n.getBoundingClientRect();
  const erro = (n, motivo) => falhas.push([n.id || n.className || n.tagName, motivo]);
  if (document.documentElement.scrollWidth > innerWidth + 1) falhas.push(["página", "passou da largura"]);
  for (const botao of onde.querySelectorAll(".topo > button, .camera button, #atalhos button, .folha button")) {
    const r = ver(botao);
    if (!r.width) continue;
    if (r.left < -.5 || r.right > innerWidth + .5 || r.height < 39 || r.width < 36) erro(botao, "controle fora ou pequeno");
    if (retangulos.some((b) => r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top)) erro(botao, "sobreposição");
    retangulos.push(r);
  }
  for (const item of onde.querySelectorAll("h1,h2,h3,h4,button,dd,dt,.opcao-valor,.opcao-rotulo,.uso-numeros,.uso-escopo,.uso-amostra-nome,.nome,.resto,.tl-titulo,.tl-sub,.sinal-limite,.sinal-detalhe,.sinal-linha b,.sinal strong")) {
    if (item.closest(".andares") || !item.clientWidth || item.matches("#localizar")) continue;
    if (item.scrollWidth > item.clientWidth + 1 || item.scrollHeight > item.clientHeight + 1) erro(item, "texto cortado");
    if (parseFloat(getComputedStyle(item).fontSize) < 13) erro(item, "letra menor que o texto auxiliar");
  }
  for (const e of onde.querySelectorAll(".sinal[data-icone=false]")) {
    const seta = getComputedStyle(e.querySelector(".sinal-linha"), "::after");
    if (!e.hasAttribute("data-acao") || parseFloat(seta.borderRightWidth) < 1) erro(e, "sem indicação de ação");
  }
  return falhas;
}

for (const pack of ["escritorio-facetado", "estacao-orbital"]) {
  const nav = await abrirNavegador({ pack, forma: "real", caminho: "/?movimento=parado" });
  const avaliar = (fn, ...args) => nav.avaliar("(" + fn + ")(..." + JSON.stringify(args) + ")");
  const quadro = () => avaliar(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(true)))));
  async function tecla(key, code, numero) {
    const dados = { key, code, windowsVirtualKeyCode: numero, nativeVirtualKeyCode: numero };
    await nav.enviar("Input.dispatchKeyEvent", { type: "rawKeyDown", ...dados });
    if (key === "Enter") await nav.enviar("Input.dispatchKeyEvent", { type: "char", ...dados, text: "\r" });
    await nav.enviar("Input.dispatchKeyEvent", { type: "keyUp", ...dados });
  }
  async function tocar(seletor, toque = true) {
    await avaliar((s) => document.querySelector(s).scrollIntoView({ block: "nearest", behavior: "instant" }), seletor);
    // Wait for the compositor to apply the new scroll offset before real
    // pointer input. A covered control must fail here, before a dialog timeout.
    await quadro();
    const { x, y } = await avaliar((s) => {
      const e = document.querySelector(s);
      const r = e.getBoundingClientRect();
      const x = r.x + r.width / 2, y = r.y + r.height / 2;
      const hit = document.elementFromPoint(x, y);
      if (!r.width || !r.height || !e.contains(hit)) {
        throw Error(JSON.stringify({ selector: s, innerWidth, innerHeight, x, y, hit: hit?.id || hit?.tagName }));
      }
      return { x, y };
    }, seletor);
    if (toque) {
      await nav.enviar("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await nav.enviar("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else {
      for (const type of ["mousePressed", "mouseReleased"]) {
        await nav.enviar("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
      }
    }
  }
  const esperar = (s, ms = 6000) => nav.esperarPor(s, ms);
  const escapar = () => tecla("Escape", "Escape", 27);
  const longo = "Project › <i>New</i> " + "1234567890".repeat(15) + " • آخر اسم";
  try {
    await esperar("window.campus?.cena?.medidas()?.salas && campus.estado.mundo");
    await avaliar(() => {
      if (campus.estado.mundo.modo !== "demo") throw Error("demo only");
      campus.estado.fluxo.close();
      campus.cena.verTudo();
    });
    const tamanhos = [[1440, 908], [1220, 800], [1100, 780], [812, 375], [768, 1024], [742, 360], [568, 320], [480, 320], [390, 844], [320, 660]];
    for (const [width, height] of tamanhos) {
      await nav.enviar("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: width <= 900 ? 2 : 1, mobile: width <= 900 });
      await quadro();
      await avaliar(() => {
        window.scrollTo(0, 0);
        campus.cena.verTudo();
        campus.cena.desenharJa();
      });
      const conferir = async (passo) => {
        const falhas = await avaliar(ler);
        assert.deepEqual(falhas, [], JSON.stringify({ pack, width, height, passo, falhas }));
      };
      await conferir("mapa");
      const toque = width < 900;
      if (toque) await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
      if (width <= 760) {
        const proxima = () => avaliar(() => {
          const { fila } = campus.estado.mundo;
          const i = fila.findIndex((f) => f.sala === campus.estado.atual);
          return fila[(i + 1) % fila.length].sala;
        });
        for (const origem of ["toque", "atalho"]) {
          const id = await proxima();
          if (origem === "toque") await tocar("#proximo");
          else await tecla("n", "KeyN", 78);
          await quadro();
          const destino = await avaliar(() => {
            const tela = document.getElementById("tela").getBoundingClientRect();
            return { id: campus.estado.atual, foco: document.activeElement.id,
              topo: document.querySelector(".topo").getBoundingClientRect().top >= -1,
              cena: tela.top >= -1 && tela.bottom <= innerHeight + 1 };
          });
          assert.deepEqual(destino, { id, foco: "tela", topo: true, cena: true }, JSON.stringify({ width, origem, destino }));
        }
        await avaliar(() => {
          const link = document.querySelector('#lista [data-chave^="fila:sala:"]');
          link.focus();
        });
        const linha = await proxima();
        await tecla("n", "KeyN", 78);
        assert.equal(await avaliar(() => document.activeElement.dataset.sala), linha, "o atalho dentro da fila acompanha a linha");
        await avaliar(() => { window.scrollTo(0, 0); campus.cena.verTudo(); });
      }
      await tocar("#abrir-guia", toque);
      await esperar("document.querySelector('#guia').open");
      await conferir("guia");
      await escapar();
      await esperar("!document.querySelector('dialog[open]')");
      await tocar("#abrir-uso", toque);
      await esperar("document.querySelector('#uso').open");
      await conferir("limites");
      assert.equal(await avaliar(() => document.querySelector("#uso-ambiente").parentElement.querySelector(".opcao-valor").textContent), "All");
      await tocar("#uso-atividade", toque);
      await esperar("document.querySelector('#uso-atividade').ariaPressed === 'true'");
      assert.equal(await avaliar(() => document.querySelector("#uso-periodo").parentElement.offsetWidth), 0);
      await conferir("atividade");
      await escapar();
      await esperar("!document.querySelector('dialog[open]')");
      if (toque) await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: false });
    }
    // Ajustar a fonte padrão independe do DPR ou do zoom do mundo.
    // Não basta ocultar o detalhe para eliminar estouros de largura.
    for (const fonte of [20, 24, 32]) {
      await nav.enviar("Page.setFontSizes", { fontSizes: { standard: fonte } });
      for (const [width, height] of tamanhos) {
        await nav.trazerParaFrente();
        await nav.enviar("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width <= 900 });
        await quadro();
        await avaliar(() => {
          window.scrollTo(0, 0);
          campus.cena.verTudo();
          campus.cena.desenharJa();
          document.querySelector("[data-rack=claude]").click();
        });
        await quadro();
        const contexto = JSON.stringify({ pack, fonte, width, height });
        assert.equal(await avaliar(() => innerWidth), width, contexto);
        const placa = await avaliar(() => {
          const e = document.querySelector('.sinal[data-tipo=rack][data-ativo=true]');
          if (!e) return { missingRack: true, sceneHeight: document.getElementById('tela').clientHeight };
          const b = document.querySelector(".assinatura").getBoundingClientRect();
          const mapa = document.querySelector("#voltar-campus").getBoundingClientRect();
          return {
            fonte: getComputedStyle(document.documentElement).fontSize,
            titulo: b.right <= mapa.left && mapa.width >= 36 && b.top >= 0,
            cena: document.getElementById("tela").getBoundingClientRect().bottom <= innerHeight + 1,
            local: document.getElementById("localizar").clientWidth >= 86,
            limites: [...e.querySelectorAll(".sinal-saldo")].map((j) => j.textContent),
          };
        });
        assert.deepEqual(placa, { fonte: fonte + "px", titulo: true, cena: true, local: true, limites: ["Session59% left", "Weekly26% left"] }, contexto);
        assert.deepEqual(await avaliar(ler), [], contexto);
        await avaliar(() => document.getElementById("abrir-uso").click());
        await esperar("document.querySelector('#uso').open");
        await quadro();
        assert.deepEqual(await avaliar(ler), [], contexto);
        await escapar();
        await esperar("!document.querySelector('dialog[open]')");
      }
    }
    // A última vista é de telefone. Alterar a letra com o rack já
    // selecionado, sem novo clique, redimensionamento ou evento de dados.
    const antes = await avaliar(() => document.querySelector('.sinal[data-ativo=true]').clientHeight);
    await nav.enviar("Page.setFontSizes", { fontSizes: { standard: 16 } });
    await esperar(`document.querySelector('.sinal[data-ativo=true]').clientHeight < ${antes}`, 3000);
    await nav.enviar("Page.setFontSizes", { fontSizes: { standard: 32 } });
    await esperar(`document.querySelector('.sinal[data-ativo=true]').clientHeight === ${antes}`, 3000);
    assert.deepEqual(await avaliar(ler), []);
    await nav.enviar("Page.setFontSizes", { fontSizes: { standard: 16 } });
    await esperar(`document.querySelector('.sinal[data-ativo=true]').clientHeight < ${antes}`, 3000);
    await avaliar((nome) => {
      const m = structuredClone(campus.estado.mundo);
      const s = m.salas.find((s) => s.projeto === campus.estado.andar && !s.arquivada);
      s.nome = nome;
      const antes = m.ambientes[1];
      antes.nome = nome;
      const p = m.provedores.find((p) => p.modelos.length);
      p.modelos[0].nome = nome;
      campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
      campus.focar(s.id);
      document.getElementById("localizar").focus();
    }, longo);
    await quadro();
    await tecla("Enter", "Enter", 13);
    await esperar("document.querySelector('#local').open");
    assert.equal(await avaliar((nome) => [...document.querySelectorAll("#caminho dd")].some((d) =>
      d.textContent === nome && !d.childElementCount && d.scrollWidth <= d.clientWidth + 1), longo), true);
    assert.deepEqual(await avaliar(ler), []);
    assert.ok(await avaliar(() => {
      const campos = document.querySelector("#caminho");
      const nome = campos.querySelector("dd").firstChild;
      const acao = document.querySelector("#acao-local");
      const caixa = document.querySelector("#local");
      const visivel = () => {
        const a = acao.getBoundingClientRect();
        const b = caixa.getBoundingClientRect();
        const fechar = caixa.querySelector("form").getBoundingClientRect();
        return a.top > fechar.bottom && a.bottom <= b.bottom;
      };
      if (!visivel()) return false;
      caixa.scrollTop = caixa.scrollHeight;
      const ultimo = campos.lastElementChild.getBoundingClientRect();
      if (!visivel() || ultimo.bottom > acao.getBoundingClientRect().top) return false;
      acao.focus();
      const mundo = structuredClone(campus.estado.mundo);
      mundo.agora += 60000;
      campus.receber({ mundo, mudancas: [{ tipo: "tudo" }] });
      return nome.isConnected && acao === document.activeElement && !document.querySelector("[data-camera] button[title]");
    }), "live updates preserve focus and unchanged text, one camera tooltip");
    await escapar();
    await esperar("document.activeElement.id === 'localizar'");
    await tecla("?", "Slash", 191);
    await esperar("document.querySelector('#guia').open");
    await escapar();
    await esperar("!document.querySelector('dialog[open]')");
    await avaliar(() => document.getElementById("abrir-uso").click());
    await avaliar(() => {
      const campo = document.querySelector("#uso-ambiente");
      campo.selectedIndex = 2;
      campo.dispatchEvent(new Event("change", { bubbles: true }));
    });
    assert.equal(await avaliar((nome) => {
      const campo = document.querySelector("#uso-ambiente");
      const texto = campo.parentElement.querySelector(".opcao-valor");
      return texto.textContent.includes(nome) && !texto.childElementCount && texto.scrollWidth <= texto.clientWidth + 1;
    }, longo), true);
    await escapar();
    await esperar("!document.querySelector('dialog[open]')");
    assert.equal(await avaliar(() => campus.estado.erroDaCena), null);
    console.log("ok", pack, "·", tamanhos.length, "viewports, 100–200% type, balances, actions, filters, full names, keyboard, touch and focus");
  } finally {
    await nav.fechar();
  }
}
