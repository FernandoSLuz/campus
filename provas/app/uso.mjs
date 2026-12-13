// Controles e toques reais em dois estilos, recuperação do fluxo e leitura sem WebGL.
// Só o mundo inventado da demonstração. Nunca acessa o T3 ou uma conta.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { adaptadoresDemo } from "../../adaptadores/demo/gerador.js";
import { criarAdaptadorCotaCache } from "../../adaptadores/t3/cota-cache.js";
import { criarLivro } from "../../nucleo/registro.js";
import { criarServidor } from "../../servidor/http.js";
import { criarMundoVivo } from "../../servidor/mundo-vivo.js";
import { abrirNavegador } from "./navegador.mjs";

async function provar(pack, semGL = false) {
  const nav = await abrirNavegador({ forma: "pequena", largura: 1366, altura: 878, pack, caminho: "/?movimento=vivo", bandeiras: semGL ? ["--disable-webgl"] : [] });
  const avaliar = (fn, ...args) => nav.avaliar("(" + fn + ")(..." + JSON.stringify(args) + ")");
  const clicar = (s) => avaliar((s) => document.querySelector(s).click(), s);
  const esperar = (criterio) => nav.esperarPor(criterio, 15000);
  const escapar = async () => {
    for (const type of ["keyDown", "keyUp"]) await nav.enviar("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await esperar('!document.querySelector("#uso").open');
  };
  const tela = (width, height) => nav.enviar("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: true });
  const inspecionar = async () => {
    const r = await avaliar(() => {
      const d = document.querySelector("#uso");
      const corpo = d.querySelector("#uso-corpo");
      const fora = [...d.querySelectorAll("button, select, .uso-nome, .uso-numeros, .uso-trilho, .uso-quando, .uso-conta, .uso-provedor")].filter((e) => {
        const b = e.getBoundingClientRect();
        return b.width > 0 && (b.left < -0.5 || b.right > innerWidth + 0.5 || e.scrollWidth > e.clientWidth + 1 && e.tagName !== "SELECT");
      });
      return { fora: fora.map((e) => e.className + " " + e.textContent.slice(0, 16)), pagina: document.documentElement.scrollWidth,
        painel: d.scrollWidth, corpo: corpo.scrollWidth, visivel: corpo.clientHeight, tela: innerWidth, fim: d.getBoundingClientRect().bottom, altura: innerHeight };
    });
    assert.deepEqual(r.fora, [], JSON.stringify(r));
    assert.ok(Math.max(r.pagina, r.painel, r.corpo) <= r.tela && r.fim <= r.altura + 1 && r.visivel > 96, JSON.stringify(r));
  };
  try {
    await esperar("window.campus?.estado.mundo && !document.querySelector('#abrir-uso').hidden");
    if (!semGL) await esperar("window.campus?.cena?.medidas().quadros > 0");
    else assert.equal(await avaliar(() => campus.cena === null && Boolean(campus.estado.erroDaCena)), true);
    await avaliar(() => {
      const m = structuredClone(campus.estado.mundo);
      const local = m.ambientes[0].id;
      for (const p of m.provedores) p.ambiente = local;
      const remota = { ...m.ambientes[0], id: "outro", nome: "Second station", local: false, vaga: 1, projetos: [], conversasLidas: true };
      m.ambientes.push(remota, { ...remota, id: "fora", nome: "Lost station", vaga: 2, alcancavel: false });
      m.provedores.push({ id: "externo", nome: "Codex", estado: "pronto", ambiente: remota.id, modelos: [], cota: null });
      campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
      document.querySelector("#abrir-uso").focus();
      document.querySelector("#abrir-uso").click();
    });
    assert.deepEqual(await avaliar(() => [...document.querySelectorAll("#uso-corpo > article")].map((l) => [l.dataset.instancia, l.querySelector(".uso-numeros")?.textContent])),
      [["codex", "0% left100% used"], ["claude", "26% left74% used"], ["antigravity", "35% left65% used"]]);
    assert.equal(await avaliar(() => document.querySelector(".uso-distintivo").closest("article").dataset.instancia), "codex");
    assert.equal(await avaliar(() => document.querySelector("#uso-corpo [data-instancia=claude] [role=meter]").getAttribute("aria-valuenow")), "26");
    assert.equal(await avaliar(() => document.querySelector("#uso-corpo [data-instancia=externo] .uso-sem").textContent), "remote usage not reported");
    assert.equal(await avaliar(() => Boolean(document.querySelector("#uso-corpo [data-ir-rack]"))), !semGL);
    await inspecionar();
    if (!semGL) {
      const quadros = await avaliar(() => campus.cena.medidas().quadros);
      await new Promise((r) => setTimeout(r, 550));
      assert.equal(await avaliar(() => campus.cena.medidas().quadros), quadros);
      assert.equal(await avaliar(() => campus.cena.medidas().coberta), true);
    }
    assert.equal(await avaliar(() => {
      const p = document.querySelector("#uso-periodo");
      p.value = "sessao";
      p.dispatchEvent(new Event("change"));
      return document.querySelector("#uso-corpo").querySelector(".uso-numeros").textContent;
    }), "59% left41% used");
    assert.match(await avaliar(() => document.querySelector("#uso-resumo").textContent), /of 6 providers report limits · 3 running/);
    for (const [id, mensagem] of [["fora", "offline"], ["outro", "remote usage not reported"]]) {
      assert.ok((await avaliar((id) => {
        const a = document.querySelector("#uso-ambiente");
        document.querySelector("#uso-periodo").value = "";
        a.value = id;
        a.dispatchEvent(new Event("change"));
        return document.querySelector("#uso-corpo").innerText;
      }, id)).includes(mensagem));
    }
    await avaliar(() => {
      const a = document.querySelector("#uso-ambiente");
      a.value = "";
      a.dispatchEvent(new Event("change"));
    });
    await clicar("#uso-atividade");
    assert.deepEqual(await avaliar(() => [...document.querySelectorAll("#uso-corpo > article")].map((a) => [a.dataset.instancia, a.querySelectorAll("[data-ir-sala]").length])),
      [["claude", 2], ["antigravity", 1]]);
    assert.ok(await avaliar(() => document.querySelector("#uso-corpo").innerText.includes("1 subagent")));
    const avulsas = await avaliar(() => {
      const original = campus.estado.mundo;
      function emitir(mundo) { campus.receber({ mundo, mudancas: [{ tipo: "tudo" }] }); }
      const m = structuredClone(original);
      m.provedores = [];
      emitir(m);
      const painel = document.querySelector("#uso-corpo");
      const grupo = painel.querySelector(".uso-sem-provedor");
      const dados = {
        contagem: document.querySelector("#abrir-uso .uso-contagem")?.textContent,
        nome: grupo?.querySelector("h3").textContent,
        tarefas: grupo?.querySelector(".uso-contagem").textContent,
        salas: [...grupo?.querySelectorAll("[data-ir-sala]") ?? []].map((b) => b.dataset.irSala),
        falsaAtribuicao: !!painel.querySelector("[data-ir-rack], [role=meter], .uso-distintivo, .uso-vazio"),
      };
      emitir(original);
      dados.recuperou = !painel.querySelector(".uso-sem-provedor") && painel.querySelectorAll("article").length === 2;
      return dados;
    });
    assert.equal(avulsas.contagem, "3 running");
    assert.equal(avulsas.nome, "Provider not identified");
    assert.equal(avulsas.tarefas, "3 running");
    assert.ok(avulsas.salas.includes("chat-002") && !avulsas.falsaAtribuicao && avulsas.recuperou, JSON.stringify(avulsas));
    await clicar("#uso-limites");
    await avaliar(() => {
      const m = structuredClone(campus.estado.mundo);
      const p = m.provedores.find((p) => p.id === "claude");
      p.cota.conta = "Same plan";
      p.cota.creditos = 2;
      p.cota.janelas[0].usado = 0.996;
      p.cota.janelas[0].rotulo = "Text<not-markup>" + "W".repeat(64);
      p.cota.outras = [{ conta: p.cota.conta, creditos: 1, janelas: [{ id: "w", tipo: "semana", usado: 0.18, voltaEm: null }] }];
      m.provedores.find((p) => p.id === "codex").cota.anteriorEm = m.agora - 30000;
      m.provedores.find((p) => p.id === "antigravity").cota.janelas[0].voltaEm = m.agora;
      document.querySelector("[data-ir-rack=claude]")?.focus();
      campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
    });
    const verificar = await avaliar(() => {
      const c = document.querySelector("#uso-corpo");
      return { lider: c.querySelector(".uso-distintivo").closest("article").dataset.instancia,
        contas: [...c.querySelectorAll(".uso-conta")].map((x) => x.textContent),
        extremo: c.querySelector(".uso-numeros").textContent, seguro: !c.querySelector("not-markup"),
        anteriores: c.querySelectorAll(".uso-anterior").length, medidores: c.querySelectorAll("[role=meter]").length, foco: document.activeElement.dataset.irRack };
    });
    assert.deepEqual(verificar.contas, ["Same plan · Account 1 · 2 reset credits", "Same plan · Account 2 · 1 reset credit"]);
    assert.equal(verificar.extremo, "0.4% left99.6% used");
    assert.ok(verificar.seguro && verificar.anteriores === 2 && verificar.medidores === 3 && verificar.lider === "claude", JSON.stringify(verificar));
    if (!semGL) assert.equal(verificar.foco, "claude");
    await avaliar(() => campus.estado.fluxo.dispatchEvent(new Event("error")));
    assert.equal(await avaliar(() => !document.querySelector("#uso-aviso").hidden && !document.querySelector(".uso-distintivo")), true);
    await avaliar(() => campus.receber({ mundo: campus.estado.mundo, mudancas: [] }));
    assert.equal(await avaliar(() => document.querySelector("#uso-aviso").hidden), true);
    for (const [w, h] of [[390, 844], [320, 568], [712, 340]]) {
      await tela(w, h);
      await inspecionar();
      await clicar("#uso-atividade");
      await inspecionar();
      await clicar("#uso-limites");
    }
    await escapar();
    assert.equal(await avaliar(() => document.activeElement.id), "abrir-uso");
    await clicar("button[data-uso=claude]");
    assert.equal(await avaliar(() => document.querySelectorAll("#uso-corpo article").length), 1);
    await tela(320, 568);
    await avaliar(() => {
      const m = structuredClone(campus.estado.mundo);
      const p = m.provedores.find((p) => p.id === "claude");
      p.nome = "Example".repeat(30);
      p.cota.janelas[0].tipo = "mes";
      p.cota.janelas[0].rotulo = "Other models";
      p.cota.janelas[0].usado = 1;
      campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
    });
    await inspecionar();
    assert.ok(await avaliar(() => document.querySelector("#uso-corpo .uso-grupo-nome").textContent === "Other models" && document.querySelector("#uso-corpo .uso-grupo .uso-nome").textContent === "Monthly"));
    assert.equal(await avaliar(() => document.querySelector("#uso-corpo .uso-parcial").textContent), "1 of 3 limits reached");
    assert.equal(await avaliar(() => document.querySelector("#abrir-uso .uso-parcial").textContent), "1 of 3 limits reached");
    const grupos = await avaliar(() => {
      const antes = campus.estado.mundo;
      const m = structuredClone(antes);
      const p = m.provedores.find((p) => p.id === "claude");
      const j = (rotulo, tipo, usado) => ({ id: rotulo, rotulo, tipo, usado, voltaEm: null });
      p.origem = "Cursor";
      p.nome = "Custom";
      p.cota = { conta: "Lab", janelas: [j("Blue · Weekly", "semana", 1), j("Blue · 5-hour", "sessao", 0.006),
        j("Amber · Weekly", "semana", 0.812), j("Amber · 5-hour", "sessao", 0.999999)] };
      campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
      const painel = document.querySelector("#uso-corpo");
      const r = {
        nome: painel.querySelector("h3 .uso-centro").textContent,
        marca: painel.querySelector("h3 [data-marca]")?.dataset.marca,
        origem: painel.querySelector(".uso-origem").textContent,
        titulos: [...painel.querySelectorAll(".uso-grupo-nome")].map((e) => e.textContent),
        numeros: [...painel.querySelectorAll("[role=meter]")].map((e) => [e.getAttribute("aria-valuetext"), Number(e.getAttribute("aria-valuenow"))]),
        saldos: [...document.querySelectorAll("#abrir-uso .uso-amostra strong")].slice(0, 2).map((e) => e.textContent),
      };
      campus.receber({ mundo: antes, mudancas: [{ tipo: "tudo" }] });
      return r;
    });
    assert.equal(grupos.nome, "Cursor");
    assert.equal(grupos.marca, "cursor", "o conector usa sua própria marca, mesmo quando hospeda modelos de outro fabricante");
    assert.match(grupos.origem, /T3 name · Custom/);
    assert.deepEqual(grupos.titulos, ["Blue", "Amber"]);
    assert.deepEqual(grupos.numeros, [["0% left · 100% used", 0], ["99.4% left · 0.6% used", 99.4],
      ["<0.01% left · >99.99% used", 0.0001], ["18.8% left · 81.2% used", 18.8]]);
    assert.deepEqual(grupos.saldos, ["0% left", "<0.01% left"]);
    const oito = await avaliar(() => {
      const antes = campus.estado.mundo;
      const m = structuredClone(antes);
      const p = m.provedores.find((p) => p.id === "claude");
      p.cota = { janelas: Array.from({ length: 8 }, (_, i) => ({
        id: "w" + i, tipo: i % 2 ? "sessao" : "semana", usado: i === 6 ? 1 : (i + 10) / 100,
        rotulo: "Pool " + Math.floor(i / 2) + (i % 2 ? " · 5-hour" : " · Weekly"),
      })) };
      campus.receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
      const corpo = document.querySelector("#uso-corpo");
      const dados = [corpo.querySelectorAll("[role=meter]").length, corpo.querySelector(".uso-parcial")?.textContent,
        corpo.querySelector(".uso-grupo-nome")?.textContent, corpo.querySelector("[role=meter]")?.getAttribute("aria-valuetext"),
        document.querySelector("#abrir-uso .uso-mais-grupos")?.textContent];
      campus.receber({ mundo: antes, mudancas: [{ tipo: "tudo" }] });
      return dados;
    });
    assert.deepEqual(oito, [8, "1 of 8 limits reached", "Pool 3", "0% left · 100% used", "+1 more group"]);
    await clicar("#uso-todos");
    assert.equal(await avaliar(() => document.querySelector("#uso-ambiente").hidden), false);
    await escapar();
    await clicar("button[data-uso=claude]");
    assert.equal(await avaliar(() => {
      const antes = campus.estado.mundo;
      campus.receber({ mundo: { ...antes, provedores: [] }, mudancas: [{ tipo: "tudo" }] });
      const avulsa = document.querySelector("#uso-atividade").getAttribute("aria-pressed") === "true"
        && Boolean(document.querySelector("#uso .uso-sem-provedor [data-ir-sala=chat-002]"));
      campus.receber({ mundo: antes, mudancas: [{ tipo: "tudo" }] });
      return avulsa;
    }), true);
    await clicar("[data-ir-sala=chat-002]");
    assert.equal(await avaliar(() => campus.estado.atual), "chat-002");
    if (semGL) {
      await clicar("#abrir-uso");
      await avaliar(() => {
        const fluxo = campus.estado.fluxo;
        fluxo.close();
        fluxo.dispatchEvent(new Event("error"));
      });
      assert.equal(await avaliar(() => campus.estado.fluxo === null && !document.querySelector("#uso-aviso").hidden
        && document.querySelector("#onde").textContent.includes("Reconnecting")), true);
      await esperar("campus.estado.fluxo?.readyState === EventSource.OPEN && !campus.estado.desconectado");
      assert.equal(await avaliar(() => document.querySelector("#uso").open && document.querySelector("#uso-aviso").hidden
        && document.querySelectorAll("#uso-corpo [role=meter]").length === 4 && !document.querySelector("#onde").textContent.includes("Reconnecting")), true);
      // A conexão parece aberta, mas o sinal seguinte nunca chega. Entregar o
      // vencimento do relógio sem fazer o teste esperar 65 segundos de parede.
      const silencioso = await avaliar(() => {
        const fluxo = campus.estado.fluxo, original = window.setTimeout;
        let vencer;
        try {
          window.setTimeout = (fn, ms, ...args) => {
            if (ms === 65000) vencer = fn;
            return original(fn, ms, ...args);
          };
          fluxo.dispatchEvent(new MessageEvent("sinal", { data: "null" }));
        } finally {
          window.setTimeout = original;
        }
        if (!vencer || fluxo.readyState !== EventSource.OPEN) return false;
        vencer();
        // Um evento atrasado do fluxo descartado não pode substituir a próxima leitura.
        fluxo.dispatchEvent(new MessageEvent("mundo", { data: JSON.stringify({ mundo: { salas: [] } }) }));
        return !campus.estado.fluxo && campus.estado.desconectado && campus.estado.mundo.provedores.length > 0;
      });
      assert.equal(silencioso, true);
      await esperar("campus.estado.fluxo?.readyState === EventSource.OPEN && !campus.estado.desconectado");
      assert.equal(await avaliar(() => document.querySelector("#uso").open && document.querySelector("#uso-aviso").hidden), true);
      console.log("ok", pack, "· data centers, rooms, closed and silent stream recovery without WebGL");
      return;
    }
    await esperar("!campus.cena.medidas().coberta");
    await nav.enviar("Emulation.clearDeviceMetricsOverride");
    const posicionar = async () => {
      await avaliar(() => {
        campus.cena.definirMovimento("parado");
        document.querySelector("[data-rack=claude]").click();
        campus.cena.desenharJa(performance.now() + 2000);
      });
      return avaliar(() => {
        const b = document.querySelector("#tela").getBoundingClientRect();
        return campus.cena.alvosDoProvedorNaTela("claude").map((p) => ({ ...p, x: p.x + b.left, y: p.y + b.top }));
      });
    };
    const alvos = await posicionar();
    for (const tipo of ["placa", "rack", "bateria"]) {
      const ponto = alvos.find((p) => p.tipo === tipo);
      assert.ok(ponto, "missing " + tipo);
      const { x, y } = ponto;
      for (const type of ["mousePressed", "mouseReleased"]) await nav.enviar("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
      assert.equal(await avaliar(() => document.querySelector("#uso[open] article")?.dataset.instancia), "claude", JSON.stringify(ponto));
      if (tipo === "rack") {
        assert.equal(await avaliar(() => document.querySelector("[data-ir-rack]").dataset.modelo), ponto.modelo);
        assert.match(await avaliar(() => document.querySelector(".uso-foco").textContent), /Rack .*running on this model/);
      }
      await escapar();
    }
    await tela(390, 844);
    await nav.enviar("Emulation.setTouchEmulationEnabled", { enabled: true });
    const placa = (await posicionar()).find((p) => p.tipo === "placa");
    assert.ok(placa.x > 0 && placa.x < 390 && placa.y > 0 && placa.y < 844, JSON.stringify(placa));
    const touch = async (type, x) => nav.enviar("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: placa.y }] });
    await touch("touchStart", placa.x);
    await touch("touchMove", placa.x + 25);
    await touch("touchEnd");
    assert.equal(await avaliar(() => document.querySelector("#uso").open), false);
    const outra = (await posicionar()).find((p) => p.tipo === "placa");
    await nav.enviar("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: outra.x, y: outra.y }] });
    await touch("touchEnd");
    await esperar('document.querySelector("#uso").open');
    await clicar("[data-ir-rack=claude]");
    await esperar("!campus.cena.medidas().coberta");
    assert.equal(await avaliar(() => campus.estado.rack?.provedor), "claude");
    assert.equal(await avaliar(() => campus.estado.erroDaCena), null);
    console.log("ok", pack, "· quotas, running, refresh, filters, focus, mobile layout, rack, battery, touch, drag and return");
  } finally {
    await nav.fechar();
  }
}
for (const pack of ["escritorio-facetado", "estacao-orbital"]) await provar(pack);
await provar("escritorio-facetado", true);

for (const view of ["usage", "running"]) {
  const nav = await abrirNavegador({ forma: "pequena", caminho: "/?movimento=parado&view=" + view, largura: 390, altura: 845 });
  try {
    await nav.esperarPor("window.campus?.estado.mundo && campus.cena?.medidas().coberta && document.querySelector('#uso').open");
    const seletor = view === "usage" ? "[role=meter]" : "[data-ir-sala]";
    assert.ok(await nav.avaliar('Boolean(document.querySelector("#uso-corpo ' + seletor + '"))'));
    await nav.avaliar('document.querySelector("#uso").close()');
    await nav.esperarPor("campus.cena.medidas().quadros > 0 && !campus.cena.medidas().coberta");
    await nav.avaliar("campus.receber({mundo:campus.estado.mundo,mudancas:[]})");
    assert.ok(await nav.avaliar('!document.querySelector("#uso").open && !campus.estado.erroDaCena'));
    console.log("ok direct link", view);
  } finally {
    await nav.fechar();
  }
}

// Exercita o caminho HTTP usado em produção, só com a fonte inventada
// e uma pasta temporária. O intervalo grande impede uma leitura de rotina
// de esconder falhas na reabertura e na virada do relógio.
async function provarReabertura() {
  const pasta = mkdtempSync(join(tmpdir(), "campus-limites-"));
  const gravar = (usedPercent, resetsAt) => writeFileSync(join(pasta, "teste.json"), JSON.stringify({
    instanceId: "codex", status: "ready", usageLimits: { windows: [{ kind: "weekly", usedPercent, resetsAt }] },
  }));
  const { fonte, adaptadores } = adaptadoresDemo({ forma: "pequena", agora: Date.now() });
  delete fonte.agora;
  const cota = criarAdaptadorCotaCache({ pasta });
  const vivo = criarMundoVivo({ adaptadores: [...adaptadores.filter((a) => a.id !== "cota"), cota], fonte, livro: criarLivro(), intervaloMs: 120_000 });
  const servidor = criarServidor({ vivo, porta: 0 });
  let nav;
  try {
    gravar(35, Date.now() + 90_000);
    const porta = await servidor.abrir();
    nav = await abrirNavegador({ url: `http://127.0.0.1:${porta}/?view=usage&movimento=parado`, largura: 390, altura: 844 });
    const barra = "document.querySelector('#uso-corpo [data-instancia=codex] [role=meter]')";
    const esperar = (n) => nav.esperarPor(`document.querySelector('#uso').open && ${barra}?.getAttribute('aria-valuenow')==='${n}'`, 8000);
    const abrir = async (n, fim) => {
      await nav.avaliar("document.querySelector('#uso').close()");
      await nav.esperarPor("!document.querySelector('#uso').open");
      gravar(n, fim);
      await nav.avaliar("document.querySelector('#abrir-uso').click()");
    };
    await esperar(65);
    await abrir(46, Date.now() + 90_000);
    await esperar(54);
    await abrir(74, Date.now() + 2600);
    await esperar(26);
    await nav.avaliar("document.querySelector('#uso-periodo').focus()");
    await nav.esperarPor(`!${barra} && document.querySelector('#uso-corpo [data-instancia=codex]').textContent.includes("awaiting new limits")`, 6500);
    assert.equal(await nav.avaliar("document.activeElement.id"), "uso-periodo");
    await abrir(8, Date.now() + 90_000);
    await esperar(92);
    assert.equal(vivo.leituras, 1, "reabrir o painel não deve consultar novamente as máquinas");
    console.log("ok · local refresh, expiration and recovery over the open event stream");
  } finally {
    if (nav) await nav.fechar();
    await servidor.fechar();
    rmSync(pasta, { recursive: true, force: true });
  }
}
await provarReabertura();
