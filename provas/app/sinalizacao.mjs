#!/usr/bin/env node
// Lê as caixas reais da composição. Um rótulo enorme ou dois sinais
// sobrepostos falham independentemente da ordem e do DPR do navegador.
import assert from "node:assert/strict";
import { abrirNavegador } from "./navegador.mjs";

function inspecionar() {
  const tela = document.querySelector("#tela").getBoundingClientRect();
  const nav = document.querySelector("[data-camera]").getBoundingClientRect();
  const itens = [...document.querySelectorAll(".sinal")];
  const retangulos = [nav], falhas = [];
  for (const e of itens) {
    const b = e.getBoundingClientRect();
    const texto = e.textContent;
    if (b.left < tela.left || b.right > tela.right || b.top < tela.top || b.bottom + 6 > tela.bottom) falhas.push(["outside", texto]);
    for (const r of retangulos) if (b.left < r.right && b.right > r.left && b.top < r.bottom + 5 && b.bottom + 5 > r.top) falhas.push(["overlap", texto]);
    // A ponta da fala é um pseudo-elemento 6 px abaixo da caixa.
    if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 6) falhas.push(["overflow", texto]);
    if (e.dataset.tipo === "ponte" && !e.querySelector(".sinal-elo")) falhas.push(["missing link status", texto]);
    for (const n of e.querySelectorAll("strong")) if (n.scrollWidth > n.clientWidth + 1) falhas.push(["clipped number", texto]);
    retangulos.push(b);
  }
  const centros = itens.find((e) => e.dataset.tipo === "centros");
  if (centros) {
    const b = centros.getBoundingClientRect();
    const { cena, estado } = campus;
    for (const s of estado.mundo.salas.filter((s) => s.projeto === estado.andar && !s.arquivada)) {
      for (const ponto of [cena.meioDaSalaNaTela(s.id), cena.monitorNaTela(s.id)]) {
        if (!ponto) continue;
        const x = tela.x + ponto[0], y = tela.y + ponto[1];
        if (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) falhas.push(["blocked room", s.id, ponto]);
      }
    }
  }
  if (itens.some((e) => e.dataset.tipo === "ponte")) {
    for (const { vao, placaNaTela: placa } of campus.cena.campus().pontes) {
      if (!vao || !placa) continue;
      const [x, y] = vao;
      if (x > placa[0] - 4 && x < placa[2] + 4 && y > placa[1] - 4 && y < placa[3] + 4) falhas.push(["hidden gap", vao, placa]);
    }
  }
  const m = campus.cena.medidas();
  return { falhas, visiveis: itens.map((e) => [e.dataset.tipo, e.textContent]), placas: m.placasAbertas, px: m.porModulo };
}

for (const pack of ["escritorio-facetado", "estacao-orbital"]) {
  const nav = await abrirNavegador({ forma: "real", caminho: "/?movimento=parado", largura: 1440, altura: 908, pack });
  const avaliar = (fn, ...args) => nav.avaliar("(" + fn + ")(..." + JSON.stringify(args) + ")");
  const clicar = (s) => avaliar((s) => document.querySelector(s).click(), s);
  let vistas = 0;
  async function girar(graus) {
    await avaliar((graus) => {
      const c = campus.cena;
      c.girar();
      if (graus) c.girar(graus * Math.PI / 180);
      c.desenharJa(performance.now() + 1500, { inteiro: true });
    }, graus);
    const leitura = await avaliar(inspecionar);
    assert.deepEqual(leitura.falhas, [], JSON.stringify({ pack, graus, ...leitura }));
    vistas++;
    return leitura;
  }
  async function tocar(seletor, toque = false, acima = 0) {
    await avaliar(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))));
    const { x, y } = await avaliar((s, acima) => {
      const r = document.querySelector(s).getBoundingClientRect();
      return { x: r.left + r.width / 2, y: acima ? r.top - acima : r.top + r.height / 2 };
    }, seletor, acima);
    if (toque) {
      await nav.enviar("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await nav.enviar("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      return;
    }
    if (seletor.startsWith(".sinal")) {
      await nav.enviar("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
      assert.equal(await avaliar((s) => document.querySelector(s).hasAttribute("data-realce")
        && getComputedStyle(document.getElementById("tela")).cursor === "pointer", seletor), true, seletor);
    }
    for (const type of ["mousePressed", "mouseReleased"]) await nav.enviar("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  }
  try {
    await nav.esperarPor("window.campus?.cena?.medidas()?.salas && campus.estado.mundo");
    await avaliar(() => {
      campus.estado.fluxo.close();
      const m = structuredClone(campus.estado.mundo);
      const p = m.provedores.find((p) => p.id === "codex");
      const janela = (id, rotulo, usado) => ({ id, rotulo, tipo: "semana", usado, voltaEm: m.agora + 7200000 });
      const janelas = [janela("blue", "Blue group · Weekly", 1), janela("green", "Green group · Weekly", .812)];
      p.cota = { janela: "blue", janelas, usado: 1, voltaEm: janelas[0].voltaEm };
      campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
    });
    for (const [width, height] of [[1440, 908], [390, 844], [320, 660], [844, 390]]) {
      await nav.enviar("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: width < 800 ? 2 : 1, mobile: width < 900 });
      await avaliar(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
      await avaliar(() => campus.cena.verTudo());
      const frente = await girar(0);
      if (width < 400) {
        assert.ok(frente.visiveis.some(([t]) => t === "centros"), JSON.stringify(frente));
        await tocar('.sinal[data-tipo="centros"]');
        const doPredio = await avaliar(() => {
          const e = campus.estado;
          const ambiente = e.mundo.projetos.find((p) => p.id === e.andar).ambiente;
          return { expected: ambiente, selected: document.querySelector("#uso-ambiente").value,
            open: document.querySelector("#uso").open, limits: document.querySelector("#uso-limites").ariaPressed,
            meter: Boolean(document.querySelector("#uso [role=meter]")) };
        });
        assert.ok(doPredio.expected && doPredio.selected === doPredio.expected && doPredio.open &&
          doPredio.limits === "true" && doPredio.meter, JSON.stringify({pack, width, doPredio}));
        await avaliar(() => document.querySelector("#uso").close());
        await nav.esperarPor("!campus.cena.medidas().coberta");
        if (width === 390) {
          await avaliar(() => {
            window.comCotas = campus.estado.mundo;
            const m = structuredClone(window.comCotas);
            for (const p of m.provedores) { p.cota = null; p.reservas = []; }
            campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
            campus.cena.desenharJa();
          });
          await tocar('.sinal[data-tipo="centros"]');
          assert.ok(await avaliar(() => document.querySelector("#uso-atividade").getAttribute("aria-pressed") === "true"
            && document.querySelector("#uso-ambiente").value !== "" && !!document.querySelector("#uso [data-ir-sala]")));
          await avaliar(() => {
            document.querySelector("#uso").close();
            campus.receber({ mundo: window.comCotas, mudancas: [{ tipo: "tudo" }] });
            delete window.comCotas;
          });
          await nav.esperarPor("!campus.cena.medidas().coberta");
          await clicar("#abrir-uso");
          assert.equal(await avaliar(() => document.querySelector("#uso-ambiente").value), "");
          await avaliar(() => document.querySelector("#uso").close());
          await nav.esperarPor("!campus.cena.medidas().coberta");
        }
      }
      for (const a of [-45, 40, 100, 180]) await girar(a);
      const id = await avaliar(() => {
        const s = campus.estado.mundo.salas.find((s) => s.projeto === campus.estado.andar && s.estado === "trabalhando" && !s.arquivada);
        campus.focar(s.id);
        return s.id;
      });
      for (const zoom of [1, .8]) {
        if (zoom < 1) await clicar("#camera-mais");
        for (const a of [0, 105, 180, 285]) {
          const r = await girar(a);
          assert.ok(await avaliar(() => !!document.querySelector('.sinal[data-tipo="fala"][data-ativo="true"] b')?.textContent),
            JSON.stringify({ width, a, zoom, r }));
          if (a === 180) assert.equal(r.placas, false);
        }
      }
      const y = await avaliar(() => window.scrollY);
      if (width === 390) {
        await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
        const antes = await avaliar(() => campus.cena.medidas().zoom);
        await tocar('.sinal[data-tipo="fala"][data-ativo="true"]', true, 4);
        await nav.esperarPor("campus.cena.medidas().zoom > " + antes);
        await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: false });
      } else await tocar('.sinal[data-tipo="fala"][data-ativo="true"]');
      assert.equal(await avaliar(() => campus.estado.atual), id);
      assert.equal(await avaliar(() => window.scrollY), y);
      assert.equal(await avaliar(() => document.activeElement.id), "tela");
      await clicar("[data-rack=codex]");
      for (const a of [0, 145, 270]) {
        const r = await girar(a);
        const bar = await avaliar(() => [...document.querySelectorAll('.sinal[data-ativo="true"] .sinal-saldo')].map((e) =>
          [e.querySelector(".sinal-limite").textContent, e.querySelector("strong").textContent,
            parseFloat(e.querySelector("i").style.width), e.querySelector(".sinal-gasto")?.textContent ?? null]));
        if (height > 700) {
          assert.equal(bar.length, 2, JSON.stringify({ width, height, a, r, bar }));
          assert.deepEqual(bar.map((v) => v.slice(0, 2)), [["Blue group · Weekly", "0% left"], ["Green group · Weekly", "18.8% left"]]);
          assert.ok(bar[0][2] === 0 && Math.abs(bar[1][2] - 18.8) < 1e-6);
          if (width >= 1440 || bar.some((v) => v[3])) assert.deepEqual(bar.map((v) => v[3]), ["100% used", "81.2% used"], JSON.stringify({ pack, width, height, a, bar }));
        }
      }
      await clicar("#voltar-campus");
      for (const a of [0, 34, 55, 95, 177]) {
        const r = await girar(a);
        if (a || width < 1000) assert.equal(r.visiveis.filter(([t]) => t === "predio").length, 3, JSON.stringify(r));
        if (((a === 34 || a === 55) && width > 1000) || (!a && width === 390)) {
          const contagens = await avaliar(() => [...document.querySelectorAll('.sinal[data-tipo="predio"]')].map((e) =>
            Object.fromEntries([...e.querySelectorAll(".sinal-contagem .estado")].map((icone) =>
              [icone.dataset.estado, Number(icone.parentElement.textContent)]))));
          assert.ok(contagens.some((c) => c["precisa-de-voce"] === 2 && c.erro === 1
            && c.trabalhando === 2 && c.concluido === 1), JSON.stringify({ width, contagens }));
        }
      }
      if (width === 390) {
        const destination = await avaliar(() => {
          const b = document.querySelector('.sinal[data-tipo="ponte"]').getBoundingClientRect();
          const r = document.querySelector("#tela").getBoundingClientRect();
          return campus.cena.campus().pontes.find((p) => p.placaNaTela && Math.abs(p.placaNaTela[0] + r.x - b.x) < 1 &&
            Math.abs(p.placaNaTela[1] + r.y - b.y) < 1)?.para;
        });
        assert.ok(destination);
        await tocar('.sinal[data-tipo="ponte"]');
        await nav.esperarPor('campus.cena.nivel().nivel === "predio" && campus.cena.nivel().predio === ' + JSON.stringify(destination));
      }
      await avaliar(() => { campus.focar(campus.estado.mundo.salas.find((s) => s.projeto === campus.estado.andar && !s.arquivada).id); });
    }
    // Uma janela semanal esgotada num dos grupos não apaga a sessão do
    // mesmo grupo ou o saldo do segundo. Conferir cada coluna até em paisagem.
    await avaliar(() => {
      const m = structuredClone(campus.estado.mundo);
      const p = m.provedores.find((p) => p.id === "codex");
      for (const [id, nome, usado] of [["a", "Blue", .022813], ["b", "Green", 0]]) {
        p.cota.janelas.push({ id, rotulo: nome + " group · 5-hour", tipo: "sessao", usado, voltaEm: m.agora + 230000 });
      }
      const q = m.provedores.find((p) => p.id === "claude");
      const semanal = { id: "w", tipo: "semana", usado: .3475, voltaEm: m.agora + 7210000 };
      q.cota = { janela: "w", janelas: [semanal], creditos: 1, usado: semanal.usado, voltaEm: semanal.voltaEm };
      const outro = m.provedores.find((p) => p.id === "antigravity");
      const produtos = ["Studio Models", "Overall"].map((rotulo, i) =>
        ({ id: "m" + i, tipo: "mes", rotulo, usado: i ? 0 : .2287, voltaEm: m.agora + 10800000 }));
      outro.cota = { janela: "m0", janelas: produtos, usado: produtos[0].usado, voltaEm: produtos[0].voltaEm };
      // A faixa de andares reduz a altura útil. A menor tela ainda precisa
      // mostrar os quatro limites, com o controle no canto inferior esquerdo.
      const andar = m.projetos.find((a) => a.id === campus.estado.andar);
      const vizinha = m.salas.find((s) => s.projeto === andar.id && !s.arquivada && s.provedor !== p.id);
      const outroAndar = { ...andar, id: "piso-vizinho", nome: "Second floor", salas: 1, arquivo: 0, tom: 99 };
      m.projetos.push(outroAndar);
      andar.salas--;
      vizinha.projeto = outroAndar.id;
      p.ambiente = andar.ambiente;
      campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
    });
    for (const [width, height] of [[844, 390], [812, 375], [568, 320], [320, 568], [390, 844], [1440, 908], [1920, 1080]]) {
      await nav.enviar("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: width < 800 ? 2 : 1, mobile: width < 900 });
      await avaliar(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))));
      if (width < 760) await avaliar(() => document.querySelector("[data-rack=codex]").scrollIntoView());
      await clicar("[data-rack=codex]");
      await avaliar(() => new Promise((r) => requestAnimationFrame(() => r(true))));
      const cabe = await avaliar(() => {
        const topo = document.querySelector(".topo").getBoundingClientRect();
        const tela = document.querySelector("#tela").getBoundingClientRect();
        return !document.querySelector("#andares").hidden && topo.top >= -1
          && tela.bottom <= innerHeight + 1 && document.body.scrollWidth <= innerWidth + 1;
      });
      assert.ok(cabe, "cabeçalho e câmera visíveis ao abrir o rack em " + width);
      assert.ok(await avaliar(() => {
        const faixa = document.getElementById("andares");
        const abrir = document.getElementById("abrir-andares");
        const nomes = [...faixa.querySelectorAll(".nome")];
        return faixa.scrollWidth <= faixa.clientWidth + 1 && (abrir.hidden
          ? nomes.length === 2 && nomes.every((n) => n.scrollHeight <= n.clientHeight + 1 && n.scrollWidth <= n.clientWidth + 1)
          : abrir.offsetWidth >= 40 && document.querySelectorAll("#pisos .nome").length === 2);
      }), "nome do andar cortado ou ausente em " + width);
      for (const a of [0, 120, -155]) {
        const vista = await girar(a);
        const grupos = await avaliar(() => {
          const e = document.querySelector('.sinal[data-tipo="rack"][data-ativo="true"]');
          return {
            nomes: [...e.querySelectorAll(".sinal-grupo")].map((n) => n.textContent),
            linhas: [...e.querySelectorAll(".sinal-saldo")].map((n) => [n.querySelector(".sinal-limite").textContent, n.querySelector("strong").textContent]),
            cortes: [...e.querySelectorAll("b,.sinal-limite,strong")].filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.textContent),
          };
        });
        assert.deepEqual(grupos.nomes, ["Blue group", "Green group"], JSON.stringify({ width, a, vista }));
        assert.deepEqual(grupos.linhas, [["5-hour", "97.72% left"], ["Weekly", "0% left"], ["5-hour", "100% left"], ["Weekly", "18.8% left"]]);
        assert.deepEqual(grupos.cortes, []);
      }
      await clicar("[data-rack=claude]");
      await girar(0);
      const texto = await avaliar(() => document.querySelector('.sinal[data-tipo="rack"][data-ativo="true"]')?.textContent);
      assert.match(texto, /65.25% left/);
      assert.match(texto, /1 reset credit/);
      await clicar("[data-rack=antigravity]");
      await girar(0);
      const mensais = await avaliar(() => [...document.querySelectorAll('.sinal[data-ativo="true"] .sinal-saldo')].map((n) => {
        const rotulo = n.querySelector(".sinal-limite");
        return [rotulo.textContent, n.querySelector("strong").textContent, rotulo.scrollWidth <= rotulo.clientWidth + 1];
      }));
      assert.deepEqual(mensais, [["Studio Models · Monthly", "77.13% left", true], ["Overall · Monthly", "100% left", true]],
        JSON.stringify({ pack, width, mensais }));
      if (width === 390) {
        await avaliar(() => window.scrollTo(0, 0));
        await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
        await tocar("#abrir-ajustes", true);
        await nav.esperarPor('document.getElementById("ajustes").matches(":popover-open")');
        const leve = await avaliar(() => campus.cena.leve());
        await tocar("#leve", true);
        await nav.esperarPor("campus.cena.leve() === " + !leve);
        for (const type of ["rawKeyDown", "keyUp"]) {
          await nav.enviar("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
        }
        await nav.esperarPor('!document.getElementById("ajustes").matches(":popover-open")');
        await tocar("#abrir-ajustes", true);
        await nav.esperarPor('document.getElementById("ajustes").matches(":popover-open")');
      }
      if (width === 1440) {
        // The resolution control shares the compact menu with motion on
        // laptops. Preserve room for the current session and its location.
        assert.ok(await avaliar(() => document.querySelector("#onde").clientWidth >= 180));
        assert.ok(await avaliar(() => document.getElementById("ajustes").hasAttribute("popover")));
        await avaliar(() => document.getElementById("ajustes").showPopover());
        assert.ok(await avaliar(() => ["movimento", "resolution", "gameplay"].every(id => document.getElementById(id).offsetWidth > 0)));
      }
      if (width === 1920) {
        assert.equal(await avaliar(() => document.getElementById("ajustes").hasAttribute("popover")), false);
        assert.ok(await avaliar(() => document.getElementById("resolution").offsetWidth > 0));
        assert.ok(await avaliar(() => document.getElementById("movimento").offsetWidth > 0));
      }
    }
    // Fonte dupla. A barra precisa manter o valor preciso, inclusive
    // quando um mesmo par de períodos vira cabeçalho de várias contas.
    await avaliar(() => {
      const m = structuredClone(campus.estado.mundo);
      const q = m.provedores.find((p) => p.id === "claude");
      q.cota.janelas.push({ id: "s", tipo: "sessao", usado: .0000001, voltaEm: m.agora + 30000 });
      delete q.cota.creditos;
      campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
    });
    await nav.enviar("Page.setFontSizes", { fontSizes: { standard: 32 } });
    for (const [width, height] of [[320, 568], [568, 320], [812, 375], [390, 844]]) {
      await nav.enviar("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: true });
      await avaliar(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))));
      for (const [id, valores] of [
        ["codex", ["97.72%", "0%", "100%", "18.8%"]],
        ["claude", [">99.99%", "65.25%"]],
        ["antigravity", ["77.13%", "100%"]],
      ]) {
        await clicar(`[data-rack=${id}]`);
        await girar(0);
        const sinal = await avaliar(() => {
          const e = document.querySelector('.sinal[data-tipo="rack"][data-ativo="true"]');
          if (!e) return null;
          return {
            cortes: [...e.querySelectorAll("b, strong, .sinal-saldo, .sinal-limite, .sinal-periodo")]
              .filter((n) => n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1).map((n) => n.textContent),
            valores: [...e.querySelectorAll(".sinal-saldo strong")].map((n) => n.textContent.replace(/ left$/, "")),
            texto: e.textContent,
          };
        });
        const contexto = JSON.stringify({ pack, width, id, sinal });
        assert.ok(sinal, contexto);
        assert.deepEqual(sinal.cortes, [], contexto);
        assert.deepEqual(sinal.valores, valores, contexto);
        assert.match(sinal.texto, / left/, contexto);
        if (id === "codex") for (const trecho of ["Blue group", "Green group", "5-hour", "Weekly"]) assert.ok(sinal.texto.includes(trecho), contexto);
      }
    }
    // Sob zoom o menu abre os mesmos andares, com as contagens e
    // os nomes completos. A seleção pelo toque retorna ao desenho.
    await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
    await tocar("#abrir-andares", true);
    await nav.esperarPor("document.querySelector('#pisos').open && campus.cena.medidas().coberta");
    assert.deepEqual(await avaliar(() => [...document.querySelectorAll("#pisos button[data-andar]")].map((n) =>
      [n.querySelector(".nome").textContent, !!n.querySelector(".conta"), n.scrollWidth <= n.clientWidth + 1])),
      [["Aurora", true, true], ["Second floor", true, true]]);
    await tocar('#pisos [data-andar="piso-vizinho"]', true);
    await nav.esperarPor("!document.querySelector('#pisos').open && campus.estado.andar==='piso-vizinho' && document.activeElement.id==='tela'");
    await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: false });
    await nav.enviar("Page.setFontSizes", { fontSizes: { standard: 16 } });
    await nav.enviar("Emulation.setDeviceMetricsOverride", { width: 1440, height: 908, deviceScaleFactor: 1, mobile: false });
    await nav.esperarPor("document.querySelectorAll('#andares button[data-andar]').length === 2 && document.querySelector('#abrir-andares').hidden");
    const longo = "Workshop ← <b>Example</b> " + "0123456789".repeat(12);
    await avaliar((nome) => {
      document.querySelector("#andares [aria-current]").focus();
      const m = structuredClone(campus.estado.mundo);
      m.projetos.find((p) => p.id === "piso-vizinho").nome = nome;
      campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
    }, longo);
    await nav.esperarPor("document.activeElement.id==='abrir-andares'");
    for (const key of ["Enter", "Escape"]) {
      const tecla = { key, code: key, windowsVirtualKeyCode: key === "Enter" ? 13 : 27 };
      for (const type of key === "Enter" ? ["rawKeyDown", "char", "keyUp"] : ["rawKeyDown", "keyUp"]) {
        await nav.enviar("Input.dispatchKeyEvent", { type, ...tecla, ...(type === "char" ? { text: "\r" } : {}) });
      }
      if (key === "Enter") {
        await nav.esperarPor("document.querySelector('#pisos').open");
        assert.equal(await avaliar((nome) => {
          const atual = document.querySelector("#pisos [aria-current] .nome");
          return atual.textContent === nome && !atual.children.length && atual.scrollWidth <= atual.clientWidth + 1
            && atual.scrollHeight <= atual.clientHeight + 1;
        }, longo), true);
      }
    }
    await nav.esperarPor("!document.querySelector('#pisos').open && document.activeElement.id==='abrir-andares'");
    // Na paisagem, a câmera e o seletor podem dividir a mesma linha.
    // Exercitar os dois lados da mudança para painel lateral e contagens de dois dígitos.
    await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
    await avaliar(() => {
      const m = structuredClone(campus.estado.mundo);
      const piso = m.projetos.find((p) => p.id === "piso-vizinho");
      const sala = m.salas.find((s) => s.projeto === piso.id);
      for (let i = 0; i < 10; i++) {
        const id = "level-" + i;
        m.projetos.push({ ...piso, id, nome: id, tom: i + 1 });
        m.salas.push({ ...sala, id: "room-" + i, projeto: id });
      }
      campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
    });
    for (const [standard, width, height] of [[32, 568, 320], [32, 761, 375], [24, 812, 375], [16, 390, 844]]) {
      await nav.enviar("Page.setFontSizes", { fontSizes: { standard } });
      await nav.enviar("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: true });
      const botao = await avaliar(async (longo) => {
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true))));
        const nav = document.getElementById("andares");
        const btn = document.getElementById("abrir-andares");
        return {
          conta: document.getElementById("posicao-andar").textContent,
          cabe: nav.scrollWidth <= nav.clientWidth + 1 && btn.scrollWidth <= btn.clientWidth + 1,
          rotulo: btn.querySelector("[data-texto]").offsetWidth > 0,
          visivel: btn.offsetWidth > 40 && btn.getAttribute("aria-label").includes(longo),
        };
      }, longo);
      assert.deepEqual(botao, { conta: "12/12", cabe: true, rotulo: true, visivel: true }, JSON.stringify({ standard, width, botao }));
    }
    await tocar("#abrir-andares", true);
    await nav.esperarPor("document.querySelector('#pisos').open");
    assert.equal(await avaliar(() => document.querySelector("#pisos-titulo").textContent.includes("12/12")), true);
    // Quem está no 12º não deve voltar ao 1º toda vez que abre a lista.
    // Também deve ser possível chegar ao anterior sem desviar do teclado.
    for (const posicao of [12, 11]) {
      if (posicao === 11) {
        for (const type of ["rawKeyDown", "keyUp"]) {
          await nav.enviar("Input.dispatchKeyEvent", { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9, modifiers: 8 });
        }
      }
      const item = await avaliar(() => {
        const folha = document.querySelector("#pisos");
        const foco = document.activeElement;
        const r = foco.getBoundingClientRect();
        return {
          indice: [...folha.querySelectorAll("[data-andar]")].indexOf(foco) + 1,
          visivel: r.top >= folha.querySelector("form").getBoundingClientRect().bottom - 1
            && r.bottom <= folha.getBoundingClientRect().bottom + 1,
        };
      });
      assert.deepEqual(item, { indice: posicao, visivel: true });
    }
    assert.equal(await avaliar(() => campus.estado.erroDaCena), null);
    console.log("ok", pack, "·", vistas, "views, projected signs and speech, independent limits, credits, clicks and touch");
  } finally {
    await nav.fechar();
  }

  // Seis prédios e cinco pontes em fila quase paralela à direção da câmera.
  // Conferir os nomes e também as áreas do toque que costumavam desaparecer.
  const denso = await abrirNavegador({ forma: "campus", caminho: "/?movimento=parado&leve=0", largura: 844, altura: 390, pack });
  try {
    await denso.esperarPor("window.campus?.cena?.medidas()?.salas && campus.estado.mundo");
    await denso.avaliar("campus.estado.fluxo.close(); campus.cena.irPara({ nivel: 'campus' }); true");
    for (const [width, height] of [[844, 390], [320, 650]]) {
      await denso.enviar("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1.5, mobile: true });
      await denso.avaliar("new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(true))))");
      for (const a of [0, 15, 70, 82, 190, 260]) {
        const r = await denso.avaliar(`(() => {
          const c = campus.cena;
          c.girar();
          c.girar(${a} * Math.PI / 180);
          c.desenharJa();
          return (${inspecionar})();
        })()`);
        const nomes = r.visiveis.filter(([t]) => t === "predio").map(([, nome]) => nome);
        const provas = JSON.stringify({ pack, width, a, r });
        assert.deepEqual(r.falhas, [], provas);
        assert.equal(nomes.length, 6, provas);
        assert.equal(new Set(nomes).size, 6, provas);
        assert.ok(nomes.every(Boolean), provas);
        assert.equal(r.visiveis.filter(([t]) => t === "ponte").length, 5, provas);
      }
    }
    console.log("ok", pack, "· all six buildings and five links at twelve compact viewpoints");
  } finally {
    await denso.fechar();
  }
}
