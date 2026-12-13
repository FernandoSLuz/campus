// Run against fictional data and a browser whose default language is not English.
import assert from "node:assert/strict";
import { abrirNavegador } from "./navegador.mjs";

const browser = await abrirNavegador({ largura: 1280, altura: 820, caminho: "/?motion=off" });
try {
  await browser.esperarPor("window.campus?.estado.mundo && campus.cena");
  const locale = await browser.enviar("Emulation.setLocaleOverride", { locale: "pt_BR" });
  assert.equal(locale.error, undefined);
  for (const [style, width, light, motion, label] of [
    ["orbital", 390, 1, "events", "Events only"],
    ["studio", 1280, 0, "live", "Live"],
  ]) {
    await browser.enviar("Emulation.setDeviceMetricsOverride", {
      width, height: 844, deviceScaleFactor: 1, mobile: width < 500,
    });
    const path = `/?pack=${style}&motion=${motion}&light=${light}&view=usage`;
    await browser.enviar("Page.navigate", { url: new URL(path, browser.url).href });
    await browser.esperarPor(`location.search === "${path.slice(1)}" && window.campus?.cena
      && document.querySelector("#uso[open] [role=meter]")`, 30000);
    const result = await browser.avaliar(`(() => {
      const id = (key) => document.getElementById(key);
      const text = (key) => id(key).textContent.trim();
      const accessible = (key) => id(key).getAttribute("aria-label");
      const language = new Intl.DateTimeFormat().resolvedOptions().locale;
      const balances = Array.from(id("uso").querySelectorAll("[role=meter]"), m => [
        Number(m.getAttribute("aria-valuenow")), m.getAttribute("aria-valuetext"),
      ]);
      const labels = ["uso-titulo", "uso-limites", "uso-atividade"].map(text);
      const filters = ["uso-ambiente", "uso-periodo"].map(accessible);
      const resets = id("uso-corpo").innerText;
      id("uso").close();
      id("abrir-guia").click();
      const guide = id("guia").open && id("guia").innerText;
      const motion = id("movimento").querySelector("input:checked").parentElement.textContent.trim();
      return {
        language, balances, labels, filters, resets, guide, motion,
        lang: document.documentElement.lang, light: id("leve").checked,
        style: id("estilo-pacote").selectedOptions[0].textContent,
        modes: Array.from(document.querySelectorAll("[data-modo]"), span => span.textContent),
        guideButton: accessible("abrir-guia"),
      };
    })()`);
    assert.match(result.language, /^pt-BR/i);
    assert.equal(result.lang, "en");
    assert.equal(result.style.toLowerCase(), style);
    assert.equal(result.light, Boolean(light));
    assert.equal(result.motion, label);
    assert.deepEqual(result.modes, ["Live", "Events only", "Off"]);
    assert.deepEqual(result.labels, ["Data centers", "Usage limits", "Running now"]);
    assert.deepEqual(result.filters, ["Filter by environment", "Filter by period"]);
    assert.equal(result.guideButton, "Campus guide");
    for (const title of ["Explore the map", "Follow a thread", "Read the signals", "Check usage", "Move the camera"]) {
      assert.ok(result.guide.includes(title), title);
    }
    assert.match(result.resets, /Resets Jan \d+/);
    assert.deepEqual(result.balances.map(([value]) => value).sort((a, b) => a - b), [0, 26, 35, 59]);
    for (const [value, description] of result.balances) {
      assert.equal(description, `${value}% left · ${100 - value}% used`);
    }
    console.log(`ok ${result.style}, ${width}px, ${result.language} browser, English settings, guide, dates and balances`);
  }
} finally {
  await browser.fechar();
}
