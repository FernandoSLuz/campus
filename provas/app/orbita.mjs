// Rotação de verdade em GL de software. Compara a vista completa (sem
// poda), a vista indexada e o recorte animado. Exercita mouse, teclado
// e dedos pelo protocolo do navegador, inclusive seleção após um giro.
import assert from "node:assert/strict";
import { abrirNavegador } from "./navegador.mjs";

for (const pack of ["escritorio-facetado", "estacao-orbital"]) {
  const nav = await abrirNavegador({ forma: "real", pack, largura: 1366, altura: 852, caminho: "/?movimento=parado&leve=0" });
  const avaliar = (fn, ...args) => nav.avaliar("(" + fn + ")(..." + JSON.stringify(args) + ")");
  const clicar = (s) => avaliar((s) => document.querySelector(s).click(), s);
  const mouse = (type, x, y, button = "left", mods = 0) => nav.enviar("Input.dispatchMouseEvent", {
    type, x, y, button, buttons: type === "mouseReleased" ? 0 : button === "right" ? 2 : 1, modifiers: mods, clickCount: 1,
  });
  const tecla = async (key) => {
    for (const type of ["keyDown", "keyUp"]) await nav.enviar("Input.dispatchKeyEvent", {
      type, key, code: "Key" + key.toUpperCase(), windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0),
    });
  };
  const ler = () => avaliar(() => {
    const c = campus.cena;
    c.desenharJa();
    const { x, y, width, height } = document.querySelector("#tela").getBoundingClientRect();
    const { angulo, zoom, camera, montagens } = c.medidas();
    return { x: x + width / 2, y: y + height / 2, angulo, zoom, camera, montagens, painel: document.querySelector("dialog[open]")?.id ?? null };
  });
  async function testarLista(retrato) {
    const medir = () => avaliar(async () => {
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      campus.cena.desenharJa();
      const b = document.querySelector("#camera-lista");
      const l = document.getElementById(b.getAttribute("aria-controls"));
      const t = document.querySelector("#tela").getBoundingClientRect();
      const m = campus.cena.medidas();
      return { vista: [m.angulo, ...m.camera, m.zoom, campus.estado.atual], largura: t.width, altura: t.height,
        oculta: !l.getClientRects().length, expandida: b.getAttribute("aria-expanded"), nome: b.ariaLabel,
        fora: document.documentElement.scrollWidth > innerWidth || t.bottom > innerHeight + 1,
        anuncio: document.querySelector("#anuncio").getClientRects().length > 0 };
    });
    await avaliar(() => document.getElementById("tela").focus({ preventScroll: true }));
    const antes = await medir();
    assert.ok(!antes.oculta && antes.expandida === "true" && antes.nome === "Hide list (F)");
    await tecla("f");
    const cheio = await medir();
    assert.ok(cheio.oculta && cheio.expandida === "false" && cheio.nome === "Show list (F)" && !cheio.fora && cheio.anuncio, JSON.stringify(cheio));
    const eixo = retrato ? "altura" : "largura";
    assert.ok(cheio[eixo] > antes[eixo] + 100, JSON.stringify({ antes, cheio }));
    assert.deepEqual(cheio.vista, antes.vista);
    await tecla("u");
    await nav.esperarPor('document.getElementById("uso").open');
    await avaliar(() => document.getElementById("uso").close());
    await nav.esperarPor("!campus.cena.medidas().coberta");
    await clicar("#camera-lista");
    assert.deepEqual(await medir(), antes);
  }
  try {
    await nav.esperarPor("window.campus?.cena?.medidas().salas && campus.estado.mundo");
    await avaliar(() => { campus.estado.fluxo.close(); campus.cena.verTudo(); });
    const prova = await avaliar(() => {
      const c = campus.cena;
      const angulos = [0, 0.347, Math.PI / 4, Math.PI / 2, 2.71, Math.PI, -2.28, -1.57, -0.928];
      const vistas = () => angulos.map((a) => {
        c.girar();
        c.girar(a);
        c.desenharJa(1e6, { inteiro: true });
        return c.lerPixels().slice();
      });
      const com = vistas();
      c.definirPoda(false);
      const sem = vistas();
      const contar = (a, b) => {
        let n = 0;
        for (let i = 0; i < a.length; i += 4) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++;
        return n;
      };
      const diferentes = com.map((p, i) => contar(p, sem[i]));
      c.definirPoda(true);
      c.definirMovimento("vivo");
      const recortes = [];
      let agora = 1e6;
      const antes = c.medidas().recortados;
      for (const a of angulos) {
        c.girar();
        c.girar(a);
        c.desenharJa(agora += 400, { inteiro: true });
        c.desenharJa(agora += 167);
        const parcial = c.lerPixels().slice();
        c.desenharJa(agora, { inteiro: true });
        recortes.push(contar(parcial, c.lerPixels()));
      }
      c.definirMovimento("parado");
      c.girar();
      c.desenharJa();
      return { diferentes, recortes, total: c.medidas().recortados - antes };
    });
    assert.ok(prova.diferentes.every((n) => !n) && prova.recortes.every((n) => !n) && prova.total >= 5, JSON.stringify(prova));
    const base = await ler();
    for (const [b, mods] of [["right", 0], ["left", 8]]) {
      await mouse("mousePressed", base.x, base.y, b, mods);
      await mouse("mouseMoved", base.x + 120, base.y + 5, b, mods);
      await mouse("mouseReleased", base.x + 120, base.y + 5, b, mods);
      const rot = await ler();
      assert.ok(rot.angulo < -0.5 && rot.painel == null && rot.montagens === base.montagens, JSON.stringify(rot));
      await clicar('[data-acao="orientar"]');
      assert.equal((await ler()).angulo, 0);
    }
    await avaliar(() => document.querySelector("#tela").focus());
    await tecla("e");
    assert.equal((await ler()).angulo, Math.PI / 2);
    await tecla("q");
    assert.equal((await ler()).angulo, 0);
    await clicar('[data-acao="esquerda"]');
    assert.equal((await ler()).angulo, -Math.PI / 2);
    await clicar('[data-acao="mais"]');
    const perto = await ler();
    await clicar('[data-acao="menos"]');
    assert.ok((await ler()).zoom > perto.zoom);
    await tecla("r");
    await avaliar(() => {
      document.querySelector("[data-rack=claude]").click();
      campus.cena.girar();
      campus.cena.girar(0.31);
    });
    const alvo = await avaliar(() => {
      campus.cena.desenharJa();
      const t = document.querySelector("#tela").getBoundingClientRect();
      // Olhando da direita, a primeira coluna fica atrás da segunda. Use a coluna exposta.
      const p = campus.cena.alvosDoProvedorNaTela("claude").findLast((p) => p.tipo === "rack");
      return { x: t.x + p.x, y: t.y + p.y, id: p.modelo };
    });
    for (const tipo of ["mousePressed", "mouseReleased"]) await mouse(tipo, alvo.x, alvo.y);
    assert.equal(await avaliar(() => document.querySelector("#uso[open] [data-ir-rack]")?.dataset.modelo), alvo.id);
    await avaliar(() => { document.querySelector("#uso").close(); campus.cena.verTudo(); campus.cena.girar(); });
    await nav.esperarPor("!campus.cena.medidas().coberta");
    const sala = await avaliar(() => {
      campus.cena.girar(-0.47);
      campus.cena.desenharJa();
      const id = campus.estado.mundo.salas.find((s) => !s.arquivada && s.projeto === campus.estado.andar && s.estado === "trabalhando").id;
      const [x, y] = campus.cena.meioDaSalaNaTela(id);
      const t = document.querySelector("#tela").getBoundingClientRect();
      return { id, x: t.x + x, y: t.y + y };
    });
    for (const tipo of ["mousePressed", "mouseReleased"]) await mouse(tipo, sala.x, sala.y);
    assert.equal(await avaliar(() => campus.estado.atual), sala.id);
    assert.equal(await avaliar(() => document.activeElement.id), "tela");
    await testarLista(false);
    await nav.enviar("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    // As métricas mudam antes de o cabeçalho compacto e o observador do
    // canvas terem recalculado o enquadramento. Medir o gesto na tela já visível.
    await nav.esperarPor('innerWidth === 390 && document.querySelector("#ajustes[popover]")');
    await avaliar(() => new Promise((fim) => requestAnimationFrame(() => requestAnimationFrame(() => fim(true)))));
    await avaliar(() => { campus.cena.verTudo(); campus.cena.girar(); });
    const t = await ler();
    const tocar = (type, pontos) => nav.enviar("Input.dispatchTouchEvent", { type,
      touchPoints: pontos.map(([x, y], i) => ({ x: t.x + x, y: t.y + y, id: i + 1 })) });
    await tocar("touchStart", [[-45, 0], [45, 0]]);
    await tocar("touchMove", [[-69, 0], [69, 0]]);
    const pin = await ler();
    assert.ok(pin.zoom < t.zoom * 0.8 && pin.angulo === 0, JSON.stringify({ t, pin }));
    await tocar("touchMove", [[-61, -36], [61, 36]]);
    await tocar("touchMove", [[-54, -54], [54, 54]]);
    await tocar("touchEnd", []);
    const fim = await ler();
    assert.deepEqual([fim.x, fim.y], [t.x, t.y], "o canvas se moveu sob os dedos");
    assert.ok(Math.abs(fim.angulo) > 0.5 && !fim.painel, JSON.stringify(fim));
    assert.ok(Math.hypot(t.camera[0] - fim.camera[0], t.camera[1] - fim.camera[1]) < 0.05, JSON.stringify({ t, fim }));
    await testarLista(true);
    assert.equal(await avaliar(() => campus.estado.erroDaCena), null);
    assert.ok(await avaliar(() => [...document.querySelectorAll("[data-camera] button")].every((e) => {
      const r = e.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && r.width >= 40 && r.height >= 40 && e.ariaLabel;
    })));
    const detalhe = await avaliar((id) => {
      const c = campus.cena;
      c.definirLeve(true);
      c.focar(id);
      c.desenharJa(performance.now() + 2_000, { inteiro: true });
      const m = c.medidas();
      c.verTudo();
      c.desenharJa(performance.now() + 3_000, { inteiro: true });
      return { sala: m.figuras[id], detalhadas: Object.values(m.figuras).filter((v) => v === "completa").length,
        panorama: c.medidas().figura, triangulos: m.triangulos, chamadas: m.chamadas };
    }, sala.id);
    assert.ok(detalhe.sala === "completa" && detalhe.detalhadas === 1
      && detalhe.panorama === "simples" && detalhe.triangulos <= 100_000 && detalhe.chamadas <= 100, JSON.stringify(detalhe));
    console.log("ok", pack, "· orbit, picking, zoom, touch, list, keyboard and", prova.total, "pixel-exact partial frames");
  } finally {
    await nav.fechar();
  }
}
