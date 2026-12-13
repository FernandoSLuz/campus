#!/usr/bin/env node
// Interrupt real module requests for a fictional world. A manual retry must
// keep the original bookmark and never create a second event stream.
import assert from "node:assert/strict";
import { adaptadoresDemo } from "../../adaptadores/demo/gerador.js";
import { criarLivro } from "../../nucleo/registro.js";
import { criarServidor } from "../../servidor/http.js";
import { criarMundoVivo } from "../../servidor/mundo-vivo.js";
import { abrirNavegador } from "./navegador.mjs";

async function probe(asset, persistent = false, dropped = []) {
  const interrupted = new Set(dropped);
  const { fonte, adaptadores } = adaptadoresDemo({ forma: "real", agora: Date.UTC(2026, 0, 15, 15) });
  const vivo = criarMundoVivo({ adaptadores, fonte, livro: criarLivro(), modo: "demo" });
  const { servidor, abrir, fechar } = criarServidor({ vivo, porta: 0, provas: false });
  const [serve] = servidor.listeners("request");
  let attempts = 0, streams = 0, pages = 0, unavailable = persistent;
  servidor.off("request", serve);
  servidor.on("request", (req, res) => {
    const { pathname } = new URL(req.url, "http://localhost");
    if (pathname === "/") pages++;
    if (pathname === "/eventos") streams++;
    if (interrupted.delete(pathname)) {
      res.destroy();
      return;
    }
    if (pathname === asset && (++attempts === 1 || unavailable)) {
      res.writeHead(503, { "cache-control": "no-store" }).end();
      return;
    }
    serve(req, res);
  });
  const port = await abrir();
  const url = "http://127.0.0.1:" + port + "/?view=running&motion=off&pack=orbital";
  let nav;
  try {
    nav = await abrirNavegador({ url, largura: 360, altura: 740 });
    if (persistent) {
      await nav.esperarPor("document.querySelector('#retry-start')?.getClientRects().length > 0", 6000);
      const count = attempts;
      assert.ok(count > 0 && count <= 3, "unbounded retries");
      await new Promise((ok) => setTimeout(ok, 1200));
      assert.equal(attempts, count);
      assert.equal(streams, 0);
      assert.equal(pages, 1);
      assert.ok(await nav.avaliar(`(() => {
        const button = document.getElementById("retry-start");
        const r = button.getBoundingClientRect();
        return button === document.activeElement && r.height >= 44 && r.left >= 0 && r.right <= innerWidth;
      })()`));
      unavailable = false;
      await nav.enviar("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
      await nav.enviar("Input.dispatchKeyEvent", { type: "char", key: "Enter", code: "Enter", text: "\r" });
      await nav.enviar("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    }
    await nav.esperarPor(`window.campus?.estado.mundo?.modo === "demo" && campus.cena?.medidas().coberta &&
      document.getElementById('uso-atividade').getAttribute('aria-pressed') === "true"`, 8000);
    assert.ok(attempts > 1 && attempts <= (persistent ? 4 : 3));
    assert.equal(interrupted.size, 0);
    assert.equal(streams, 1);
    assert.equal(pages, persistent ? 2 : 1);
    assert.equal(await nav.avaliar("location.href"), url);
    console.log("ok", asset, persistent ? "manual retry" : "automatic recovery", { attempts, streams, pages });
  } finally {
    await nav?.fechar();
    await fechar();
  }
}

await probe("/app.js", false, ["/three/build/three.module.js", "/three/build/three.core.js"]);
await probe("/nucleo/texto.js");
await probe("/pacote.json");
await probe("/pacotes/estacao-orbital/pack.js");
await probe("/app.js", true);
