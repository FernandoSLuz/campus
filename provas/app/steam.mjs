#!/usr/bin/env node
// Real WebGL readback against fictional data only. A hand-controlled clock
// makes the partial/full comparison insensitive to the test machine's speed.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { abrirNavegador } from "./navegador.mjs";

const images = new URL("./saidas/steam/", import.meta.url);
mkdirSync(images, { recursive: true });

function fixture() {
  const { estado, cena } = campus;
  estado.fluxo.close();
  const m = structuredClone(estado.mundo);
  const ids = ["codex", "claude", "antigravity"];
  const selected = m.salas.filter((s) => !s.arquivada && s.projeto === estado.andar).slice(0, 3);
  m.fila = [];
  for (const s of m.salas) {
    if (s.arquivada) continue;
    Object.assign(s, { estado: "parado", pedido: null, estagiarios: [], subagentes: { total: 0, ativos: 0 } });
  }
  for (const [i, s] of selected.entries()) {
    const provider = m.provedores.find((p) => p.id === ids[i]);
    Object.assign(s, { estado: "trabalhando", provedor: provider.id, modelo: provider.modelos[0].id });
    if (i !== 2) s.outputRate = [148, 4][i];
  }
  window.send = (data) => campus.receber({ mundo: data, mudancas: [{ tipo: "tudo" }] });
  window.room = selected[0].id;
  send(m);
  cena.definirMovimento("parado");
  cena.verServidores(5.4);
  cena.desenharJa(100, { inteiro: true });
  document.querySelector('input[name="movimento"][value="vivo"]').click();
  cena.desenharJa(500, { inteiro: true });
  return cena.medidas().steam;
}

function compare() {
  const c = campus.cena;
  const count = (a, b) => {
    let n = 0;
    for (let i = 0; i < a.length; i += 4) {
      if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++;
    }
    return n;
  };
  let time = 600;
  const errors = [], movement = [];
  const initial = c.medidas().recortados;
  for (const angle of [0, .63, 1.57, 2.45, Math.PI, 4.05, 4.71, 5.5]) {
    c.definirMovimento("parado");
    c.girar();
    c.girar(angle);
    c.definirMovimento("vivo");
    c.desenharJa(time += 1200, { inteiro: true });
    const old = c.lerPixels().slice();
    c.desenharJa(time += 230);
    const partial = c.lerPixels().slice();
    c.desenharJa(time, { inteiro: true });
    errors.push(count(partial, c.lerPixels()));
    movement.push(count(old, partial));
  }
  return { errors, movement, clips: c.medidas().recortados - initial };
}

function shift(rate, status = "trabalhando") {
  const c = campus.cena, m = structuredClone(campus.estado.mundo);
  const room = m.salas.find((s) => s.id === window.room);
  Object.assign(room, { estado: status, outputRate: rate });
  send(m);
  c.desenharJa(14800);
  const { steam, montagens, cabos } = c.medidas();
  return { steam, montagens, cables: cabos?.ligacoes.length };
}

async function verify(pack) {
  const nav = await abrirNavegador({ forma: "pequena", pack, caminho: "/?motion=off&relogio=manual", largura: 1440, altura: 900 });
  const run = (fn, ...args) => nav.avaliar("(" + fn + ")(..." + JSON.stringify(args) + ")");
  const save = async (label) => writeFileSync(new URL(pack + "-" + label + ".png", images), await nav.fotografar());
  try {
    await nav.esperarPor("window.campus?.cena?.medidas().salas > 0", 20_000);
    const first = await run(fixture);
    await save("rows");
    assert.equal(first.vents, 3);
    assert.equal(first.visible, 3);
    const result = await run(compare);
    console.log(pack, JSON.stringify(result));
    assert.ok(result.clips >= 8 && result.errors.every((n) => n === 0), "Partial redraw leaves a trail");
    assert.ok(result.movement.every((n) => n > 20), "Animation should change pixels");
    await run(() => {
      const c = campus.cena;
      c.definirMovimento("parado");
      c.girar();
      c.verProvedor("codex");
      c.definirMovimento("vivo");
      c.desenharJa(13700, { inteiro: true });
    });
    const slow = await run(shift, 3);
    await save("slow");
    // Freeze every pose and light at the same instant. Only the observed
    // rate changes, so a broken or transparent shader cannot pass this test.
    await run(() => { window.beforeSteam = campus.cena.lerPixels(); });
    const fast = await run(shift, 410);
    await save("fast");
    const changed = await run(() => {
      const after = campus.cena.lerPixels();
      let count = 0;
      for (let i = 0; i < after.length; i += 4) if (Math.abs(beforeSteam[i] - after[i]) > 5) count++;
      delete window.beforeSteam;
      return count;
    });
    assert.ok(changed > 30 && changed < 20_000, "Unexpected visual response to throughput: " + changed);
    assert.ok(fast.steam.puffs > slow.steam.puffs);
    assert.equal(slow.montagens, fast.montagens, "A rate change rebuilt the floor");
    assert.ok(await nav.avaliar("document.querySelector('[data-tipo=rack]') && document.body.innerText.includes('410 tok/s')"));
    await run(() => { document.querySelector("#abrir-uso").click(); document.querySelector("#uso-atividade").click(); });
    const texts = await run(() => [...document.querySelectorAll("#uso .output-rate")].map((e) => e.textContent));
    assert.ok(texts.includes("About 410 output tokens per second") && texts.includes("Output rate unavailable"), JSON.stringify(texts));
    await save("panel");
    assert.equal(await run(() => campus.cena.medidas().steam.visible), 0, "The covered floor should stop");
    await run(() => document.querySelector("#uso").close());
    for (const mode of ["eventos", "parado"]) {
      const shown = await run((mode) => {
        campus.cena.definirMovimento(mode);
        campus.cena.desenharJa(16100);
        return campus.cena.medidas().steam.visible;
      }, mode);
      assert.equal(shown, 0);
    }
    await run(() => campus.cena.definirMovimento("vivo"));
    await nav.enviar("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await nav.esperarPor("matchMedia('(prefers-reduced-motion: reduce)').matches");
    assert.equal((await run(shift, 80)).steam.visible, 0);
    await nav.enviar("Emulation.setEmulatedMedia", { features: [] });
    await nav.enviar("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, mobile: true, deviceScaleFactor: 1.5 });
    await run(() => {
      const c = campus.cena;
      if (!document.querySelector("#leve").checked) document.querySelector("#leve").click();
      c.definirMovimento("parado");
      c.verProvedor("codex");
      c.definirMovimento("vivo");
      c.desenharJa(18100, { inteiro: true });
    });
    const phone = await run(shift, 151);
    assert.ok(phone.steam.visible > 0 && phone.steam.puffs <= 12);
    await save("phone");
    const idle = await run(shift, 141, "concluido");
    assert.equal(idle.steam.vents, 2);
    const offline = await run(() => {
      campus.estado.fluxo.dispatchEvent(new MessageEvent("falha", { data: JSON.stringify({ erro: "offline" }) }));
      campus.cena.desenharJa(19220);
      return campus.cena.medidas().steam;
    });
    assert.equal(offline.vents, 0);
    assert.equal(offline.visible, 0);
    const recovered = await run(() => {
      send(campus.estado.mundo);
      campus.cena.desenharJa(19370);
      return campus.cena.medidas().steam;
    });
    assert.equal(recovered.vents, 2, "Replaying the same snapshot must recover after a failure");
    console.log("ok", pack, "· three levels, low-cost mobile, stale and idle states, motion controls and accessible labels");
  } finally {
    await nav.fechar();
  }
}

for (const pack of ["studio", "orbital"]) await verify(pack);
