#!/usr/bin/env node
// Real pointer and keyboard input against fictional data. Observe outbound
// anchor activations in the capture phase so this proof never leaves localhost.
import assert from "node:assert/strict";
import { abrirNavegador } from "./navegador.mjs";
import { criarLivro } from "../../nucleo/registro.js";
import { criarMundoVivo } from "../../servidor/mundo-vivo.js";
import { criarServidor } from "../../servidor/http.js";

for (const pack of ["escritorio-facetado", "estacao-orbital"]) {
  const nav = await abrirNavegador({ forma: "real", caminho: "/?motion=off", largura: 1440, altura: 955, pack });
  const run = (fn, ...args) => nav.avaliar("(" + fn + ")(..." + JSON.stringify(args) + ")");
  const wait = (expr) => nav.esperarPor(expr, 6000);
  const key = async (key, code, windowsVirtualKeyCode) => {
    for (const type of ["rawKeyDown", "keyUp"]) await nav.enviar("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode });
  };
  const close = async () => {
    await key("Escape", "Escape", 27);
    await wait("!document.querySelector('dialog[open]') && !campus.cena.medidas().coberta");
  };
  async function tap(target, touch = false) {
    const { x, y } = await run((target) => {
      const canvas = document.querySelector("#tela").getBoundingClientRect();
      if (Array.isArray(target)) return { x: canvas.x + target[0], y: canvas.y + target[1] };
      const b = document.querySelector(target).getBoundingClientRect();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }, target);
    if (touch) {
      await nav.enviar("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await nav.enviar("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else {
      for (const type of ["mousePressed", "mouseReleased"]) {
        await nav.enviar("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
      }
    }
  }
  try {
    await wait("window.campus?.cena?.medidas().salas > 0");
    const expected = await run(() => {
      const { estado, cena } = campus;
      estado.fluxo.close();
      window.opened = [];
      document.addEventListener("click", (e) => {
        const a = e.target.closest("a");
        if (!a || !a.href.startsWith("https://example.test/")) return;
        e.preventDefault();
        opened.push([a.href, a.target, a.rel]);
      }, true);
      const m = structuredClone(estado.mundo);
      const first = m.fila.find((r) => r.tipo === "pergunta");
      const owner = m.salas.find((s) => s.id === first.sala);
      owner.link = "https://example.test/main";
      owner.pedido.link = "https://example.test/delegated";
      const archived = m.salas.find((s) => s.arquivada && s.projeto === estado.andar);
      archived.nome = "Résumé <b>test</b>";
      archived.link = "https://example.test/settled";
      campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
      cena.verPraca(6.5);
      cena.desenharJa();
      return { id: first.sala, floor: estado.andar, order: m.fila.indexOf(first),
        count: m.projetos.find((p) => p.id === estado.andar).arquivo };
    });
    assert.ok(expected.count > 0);
    const request = await run(() => {
      const card = [...document.querySelectorAll('.sinal[data-tipo="pedido"]')].find((el) => el.textContent.includes("Question"));
      const r = card.getBoundingClientRect(), canvas = document.querySelector("#tela").getBoundingClientRect();
      return [r.x - canvas.x + r.width / 2, r.y - canvas.y + r.height / 2];
    });
    assert.ok(await run(() => !!document.querySelector('.sinal[data-tipo="pedido"][data-external]')));
    await tap(request);
    const delegated = ["https://example.test/delegated", "_blank", "noopener noreferrer"];
    assert.deepEqual(await run(() => opened), [delegated]);
    assert.equal(await run(() => campus.estado.atual), expected.id);
    assert.deepEqual(await run((id) => [...document.querySelectorAll("#lista a[data-sala]")].filter((e) =>
      e.dataset.sala === id && e.dataset.estado === "precisa-de-voce").map((e) => e.href), expected.id), [delegated[0], delegated[0]]);
    const person = await run((i) => {
      const c = campus.cena;
      c.verPraca(6.5);
      c.desenharJa();
      const [x, y, right, bottom] = c.filaNaTela().outras.filter((b) => b.nome.startsWith("quem espera"))[i].caixa;
      return [(x + right) / 2, y * .65 + bottom * .35];
    }, expected.order);
    await tap(person);
    assert.deepEqual(await run(() => opened), [delegated, delegated]);
    await run((id) => document.querySelector('#lista button[data-abrir-tela="' + CSS.escape(id) + '"]').click(), expected.id);
    await wait("!!document.querySelector('dialog.tl[open] .tl-request')");
    await tap(".tl-request");
    assert.deepEqual(await run(() => opened), [delegated, delegated, delegated]);
    await close();
    // T3 can redact a child destination while preserving the parent URL.
    // Lose the external affordance immediately on the map, list and screen.
    const missingChild = await run((id) => {
      const m = structuredClone(campus.estado.mundo);
      const owner = m.salas.find((s) => s.id === id);
      Object.assign(owner.pedido, { de: "child-without-link", link: null });
      campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
      campus.cena.verPraca(6.5);
      campus.cena.desenharJa();
      const links = [...document.querySelectorAll("#lista a[data-sala]")].filter((e) =>
        e.dataset.sala === id && e.dataset.estado === "precisa-de-voce");
      const card = [...document.querySelectorAll('.sinal[data-tipo="pedido"]')].find((e) => e.textContent.includes("Question"));
      const local = links.every((e) => e.getAttribute("href") === "#" && !e.target);
      const external = card.hasAttribute("data-external");
      links[0].click();
      return { local, external, count: links.length };
    }, expected.id);
    assert.deepEqual(missingChild, { local: true, external: false, count: 2 });
    await wait("!!document.querySelector('dialog.tl[open] .tl-no-link')");
    assert.ok(await run(() => !document.querySelector(".tl-request") && opened.length === 3));
    await close();
    await run(() => {
      campus.cena.verTudo();
      campus.cena.desenharJa();
    });
    await tap('.sinal[data-tipo="archive"]');
    await wait("document.querySelector('#archive').open");
    assert.deepEqual(await run(() => [document.activeElement.id, document.querySelector("#archive-project").value,
      document.querySelectorAll("#archive-list li").length]), ["archive-search", expected.floor, expected.count]);
    await nav.enviar("Input.insertText", { text: "resume" });
    assert.deepEqual(await run(() => [document.querySelectorAll("#archive-list li").length,
      document.querySelector("#archive-list strong").textContent, !!document.querySelector("#archive-list b")]),
      [1, "Résumé <b>test</b>", false]);
    await tap("#archive-list a");
    assert.deepEqual(await run(() => opened.at(-1)), ["https://example.test/settled", "_blank", "noopener noreferrer"]);
    await close();
    await key("a", "KeyA", 65);
    await wait("document.querySelector('#archive').open");
    assert.deepEqual(await run(() => [document.querySelector("#archive-project").value,
      document.querySelector("#archive-search").value]), ["", ""]);
    await close();

    const link = await run(() => {
      const c = campus.cena;
      c.irPara({ nivel: "campus" });
      c.desenharJa();
      return c.campus().pontes.find((p) => p.vao);
    });
    assert.ok(link.vao);
    await tap(link.vao);
    await wait('campus.cena.nivel().predio === ' + JSON.stringify(link.para));
    await run(() => {
      const m = structuredClone(campus.estado.mundo);
      const local = m.ambientes.find((a) => a.local);
      const remote = m.ambientes.find((a) => !a.local && a.alcancavel);
      const provider = m.provedores.find((p) => p.id === "claude");
      Object.assign(provider, { origem: "Claude", ambiente: local.id, nome: "claude_work", cota: null, reservas: [] });
      const windows = [84, 92].map((n, i) => ({ id: String(i), tipo: "semana", rotulo: i ? "Weekly · Fable" : "Weekly",
        usado: n / 100, voltaEm: m.agora + 86400000 }));
      m.provedores.push({ ...provider, id: "linked:office:claude", nome: "Claude", ambiente: remote.id,
        cota: { usado: .92, janela: "1", conta: null, creditos: null, janelas: windows, outras: [] } });
      campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
      document.querySelector('[data-rack="claude"]').click();
      campus.cena.desenharJa();
    });
    const rack = '.sinal[data-tipo="rack"][data-ativo="true"]';
    await wait('document.querySelector(' + JSON.stringify(rack) + ')?.querySelectorAll(".sinal-saldo").length === 2');
    const inspect = (selector) => {
      const el = document.querySelector(selector);
      return { title: el.querySelector("b").textContent, from: el.querySelector(".sinal-detalhe").textContent,
        activity: el.querySelector(".sinal-linha strong")?.textContent,
        labels: [...el.querySelectorAll(".sinal-saldo")].map((s) => [
          s.querySelector(".sinal-limite").textContent, s.querySelector("strong").textContent, parseFloat(s.querySelector("i").style.width),
        ]) };
    };
    const details = await run(inspect, rack);
    assert.equal(details.title, "Claude");
    assert.match(details.from, /^From .+/);
    assert.equal(details.activity, "1 running");
    assert.deepEqual(details.labels, [["Weekly", "16% left", 16], ["Weekly · Fable", "8% left", 8]]);
    await tap(rack);
    await wait("document.querySelector('#uso').open");
    assert.deepEqual(await run(() => [...document.querySelectorAll("#uso-corpo [role=meter]")].map((meter) =>
      Number(meter.getAttribute("aria-valuenow")))), [16, 8]);
    assert.match(await run(() => document.querySelector("#uso-corpo").textContent), /Limits reported by other environments/);
    await close();
    const motion = await run(async () => {
      const c = campus.cena, canvas = document.querySelector("#tela");
      c.verTudo();
      c.desenharJa();
      const frame = () => new Promise(requestAnimationFrame);
      const size = () => [canvas.width, canvas.height];
      const start = size();
      for (let i = 0; i < 8; i++) {
        c.girar(.018);
        await frame();
      }
      const moving = size();
      await new Promise((resolve) => setTimeout(resolve, 400));
      await frame();
      const stopped = c.medidas().quadros;
      await new Promise((resolve) => setTimeout(resolve, 250));
      return { start, moving, end: size(), quiet: c.medidas().quadros === stopped, software: c.medidas().perfil.software };
    });
    if (motion.software) assert.ok(motion.moving[0] < motion.start[0], JSON.stringify(motion));
    assert.deepEqual(motion.start, motion.end);
    assert.ok(motion.quiet, "navigation did not settle");

    await nav.enviar("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 2 });
    await run(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
    await run(() => {
      campus.cena.girar();
      campus.cena.verTudo();
      campus.cena.desenharJa();
      window.scrollTo(0, 0);
    });
    await tap('.sinal[data-tipo="archive"]', true);
    await wait("document.querySelector('#archive').open");
    await nav.enviar("Page.setFontSizes", { fontSizes: { standard: 32 } });
    assert.ok(await run(() => {
      const el = document.querySelector("#archive");
      return el.scrollWidth <= el.clientWidth + 1 && [...el.querySelectorAll("strong, .opcao-valor, button")].every((n) =>
        n.scrollWidth <= n.clientWidth + 1);
    }), "phone archive overflows with large text");
    await close();
    await nav.enviar("Page.setFontSizes", { fontSizes: { standard: 16 } });
    await run(() => {
      const m = structuredClone(campus.estado.mundo);
      for (const s of m.salas) if (s.pedido) { s.pedido.link = "javascript:throw Error()"; s.link = null; }
      campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
      campus.cena.verTudo();
      campus.cena.desenharJa();
      window.scrollTo(0, 0);
    });
    assert.ok(await run(() => !document.querySelector(".sinal[data-external]")));
    await tap('.sinal[data-tipo="pedido"]', true);
    await wait("document.querySelector('dialog.tl[open]')");
    assert.equal(await run(() => opened.length), 4, "no external destination in the fallback");
    assert.ok(await run(() => !document.querySelector(".tl-request")));
    await close();
    // Simulate a project whose archive is larger than the scene payload.
    await run((floor) => {
      const m = structuredClone(campus.estado.mundo);
      const sample = m.salas.find((s) => s.projeto === floor && s.arquivada);
      const all = Array.from({ length: 57 }, (_, i) => ({
        ...sample, id: "old-" + i, nome: i === 55 ? "Older review" : "Chat " + i,
        encerradaEm: m.agora - (i + 40) * 86400000, link: "https://example.test/archive/" + i,
      }));
      m.modo = "t3";
      m.totais.arquivo = all.length;
      m.salas = m.salas.filter((s) => !s.arquivada).concat(all.slice(0, 48));
      for (const p of m.projetos) p.arquivo = p.id === floor ? all.length : 0;
      window.fetches = 0;
      const fetch = window.fetch;
      window.fetch = (url, options) => {
        if (url !== "/archive") return fetch(url, options);
        window.fetches++;
        window.lookup = options.signal;
        if (fetches === 2) return new Promise((_, reject) => {
          lookup.onabort = () => reject(lookup.reason);
        });
        if (fetches === 3) return Promise.resolve(new Response(null, { status: 503 }));
        if (fetches === 4) return Promise.resolve(Response.json([...all.slice(0, -1), all[0]]));
        if (fetches === 6) all[55].nome = "Newer title";
        return Promise.resolve(Response.json(all));
      };
      campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
    }, expected.floor);
    assert.equal(await run(() => fetches), 0, "older records must be loaded on demand");
    await key("a", "KeyA", 65);
    await wait("document.querySelector('#archive-status').textContent === '40 of 57 chats'");
    await run(() => document.querySelector("#archive-more").click());
    assert.deepEqual(await run(() => [document.querySelectorAll("#archive-list li").length,
      document.activeElement.dataset.chat, document.querySelector("#archive-more").hidden]), [57, "old-40", true]);
    await run(() => document.querySelector("#archive-search").focus());
    await nav.enviar("Input.insertText", { text: "older review" });
    assert.deepEqual(await run(() => [...document.querySelectorAll("#archive-list a")].map((a) => a.href)),
      ["https://example.test/archive/55"]);
    // The first Escape in a populated native search input clears the query.
    await key("Escape", "Escape", 27);
    await wait("document.querySelector('#archive').open && !document.querySelector('#archive-search').value");
    await close();
    await key("a", "KeyA", 65);
    await wait("fetches === 2 && !lookup.aborted");
    await close();
    assert.equal(await run(() => lookup.aborted), true);
    await key("a", "KeyA", 65);
    await wait("!document.querySelector('#archive-retry').hidden");
    assert.equal(await run(() => document.querySelectorAll("#archive-list li").length), 40);
    await run((floor) => {
      const project = document.querySelector("#archive-project");
      project.value = floor;
      project.dispatchEvent(new Event("change"));
      document.querySelector("#archive-search").focus();
    }, expected.floor);
    await nav.enviar("Input.insertText", { text: "older review" });
    await tap("#archive-retry");
    await wait("fetches === 4 && !document.querySelector('#archive-retry').hidden");
    assert.equal(await run(() => document.querySelectorAll("#archive-list li").length), 0, "inconsistent directory");
    await tap("#archive-retry");
    await wait("fetches === 5 && document.querySelectorAll('#archive-list li').length === 1");
    assert.deepEqual(await run(() => [document.activeElement.id, document.querySelector("#archive-search").value,
      document.querySelector("#archive-project").value, document.querySelector("#archive-retry").hidden]),
      ["archive-search", "older review", expected.floor, true]);
    await run(() => {
      const m = structuredClone(campus.estado.mundo);
      m.archiveVersion = (m.archiveVersion ?? 0) + 1;
      campus.receber({ mundo: m, mudancas: [] });
    });
    await wait("fetches === 6 && document.querySelector('#archive-status').textContent === 'No chats match these filters.'");
    assert.equal(await run(() => document.querySelector("#archive-search").value), "older review");
    await key("Escape", "Escape", 27);
    await wait("document.querySelector('#archive').open && !document.querySelector('#archive-search').value");
    await nav.enviar("Input.insertText", { text: "newer title" });
    await wait("document.querySelector('#archive-list strong')?.textContent === 'Newer title'");
    await tap("#archive-clear");
    await close();
    console.log("ok", pack, "· link owner, avatar, paged archive, bridge, named limits, adaptive movement, phone touch and missing URLs");
  } finally { await nav.fechar(); }
}

const fallback = await abrirNavegador({
  forma: "real", caminho: "/?view=archive", largura: 390, altura: 844, bandeiras: ["--disable-webgl"],
});
try {
  await fallback.esperarPor("document.querySelector('#archive')?.open && !!document.querySelector('#archive-list li')");
  assert.equal(await fallback.avaliar("document.activeElement.id"), "archive-search");
  assert.ok(await fallback.avaliar(`!document.querySelector('#archive-list a[href], a[href*="example.invalid"]')`), "all demo links must stay local");
  await fallback.avaliar("document.querySelector('#archive').close()");
  await fallback.esperarPor("!document.querySelector('#archive').open");
  console.log("ok archive bookmark · no WebGL or live API required");
} finally { await fallback.fechar(); }

// Simulate a slow link. The committed archive must not be requested before
// discovery completes. Keep the open dialog and user input through the update.
const now = Date.UTC(2026, 10, 1);
const sample = (id, local) => ({
  ambientes: [{ id, nome: id, local, alcancavel: true, conversasLidas: true }],
  projetos: [{ id: id + "-floor", nome: "Floor", ambiente: id }],
  threads: [false, true].map((ended) => ({
    id: id + (ended ? "-old" : "-live"), nome: id + (ended ? " notes" : " work"),
    ambiente: id, projeto: id + "-floor", situacao: "trabalhando", encerrada: ended,
    encerradaEm: ended ? new Date(now - 86400000 * 10).toISOString() : null,
  })),
});
let release;
const slowLink = new Promise((resolve) => { release = resolve; });
const ready = async () => ({ ok: true });
const adapters = [
  { id: "ambientes", sondar: ready, ler: async () => sample("Station", true) },
  { id: "vinculados", background: true, depois: ["ambientes"], sondar: ready, ler: async () => {
    await slowLink;
    return { ...sample("Satellite", false), pedidos: [{ thread: "Satellite-live", tipo: "pergunta", desde: now }] };
  } },
];
const live = criarMundoVivo({ adaptadores: adapters, fonte: { agora: now }, livro: criarLivro() });
const server = criarServidor({ vivo: live, porta: 0 });
const port = await server.abrir();
let cold;
try {
  cold = await abrirNavegador({ url: "http://127.0.0.1:" + port + "/?motion=off", largura: 390, altura: 844 });
  await cold.esperarPor("window.campus?.estado.mundo?.loadingLinked && campus.cena?.medidas().quadros>0", 8000);
  assert.equal(live.leituras, 0);
  assert.ok(await cold.avaliar('document.getElementById("modo").textContent==="Local view" && document.querySelector("#opening").hidden'));
  await cold.avaliar('document.getElementById("abrir-uso").click()');
  await cold.esperarPor('document.querySelector("#uso-aviso").textContent.includes("linked environments")');
  await cold.avaliar('document.getElementById("uso").close()');
  await cold.esperarPor('!campus.cena.medidas().coberta');
  await cold.avaliar('document.getElementById("open-archive").click()');
  await cold.esperarPor('document.querySelector("#archive-status").textContent.includes("linked environments")');
  await cold.enviar("Input.insertText", { text: "Satellite" });
  release();
  await cold.esperarPor('campus.estado.mundo.ambientes.length===2 && !campus.estado.mundo.loadingLinked');
  assert.ok(await cold.avaliar(`(() => {
    const panel=document.querySelector("#archive");
    return panel.open && document.getElementById("modo").hidden && !document.querySelector("#anuncio").textContent &&
      document.activeElement.id==="archive-search" && document.activeElement.value==="Satellite" &&
      panel.querySelector("strong").textContent==="Satellite notes" && document.querySelector("#archive-status").textContent==="1 chat" &&
      !document.querySelector("#registro li") && campus.estado.mundo.fila.length===1;
  })()`));
  assert.equal(live.leituras, 1);
  console.log("ok slow discovery · first local frame, filters preserved and no duplicate arrivals");
} finally {
  release();
  await cold?.fechar();
  await server.fechar();
}
