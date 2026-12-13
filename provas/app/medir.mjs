#!/usr/bin/env node
// Mede em tempo real quanto custa, por andar, remontar a cena (acontece quando o mundo muda), girar o
// letreiro de uma troca de modelo (acontece a cada quadro da animação) e desenhar um quadro.
//   node provas/app/medir.mjs [forma]        forma: cheia (padrão), real ou pequena
// Roda sem janela e em GL de software: o tempo de desenhar não vale para uma placa de vídeo de verdade;
// os de montar e girar são trabalho de processador e valem para esta máquina.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { adaptadoresDemo } from "../../adaptadores/demo/gerador.js";
import { criarLivro } from "../../nucleo/registro.js";
import { criarServidor } from "../../servidor/http.js";
import { criarMundoVivo } from "../../servidor/mundo-vivo.js";

const forma = process.argv[2] ?? "cheia";
const { fonte, adaptadores } = adaptadoresDemo({ forma, agora: Date.UTC(2026, 0, 15, 15) });
const vivo = criarMundoVivo({ adaptadores, fonte, livro: criarLivro(), modo: "demo" });
const { abrir, fechar } = criarServidor({ vivo, porta: 0 });
const porta = await abrir();
const perfil = mkdtempSync(join(tmpdir(), "campus-medir-"));
import { readFileSync, existsSync } from "node:fs";
const f = spawn(process.env.CHROMIUM ?? "/usr/bin/chromium", ["--headless=new", "--no-first-run", "--disable-gpu", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--window-size=1680,900", `--user-data-dir=${perfil}`, "--remote-debugging-port=0", `http://127.0.0.1:${porta}/?medir`], { stdio: "ignore" });
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
let saida = "";
try {
  for (let i = 0; i < 100 && !existsSync(join(perfil, "DevToolsActivePort")); i++) await espera(100);
  const portaCdp = readFileSync(join(perfil, "DevToolsActivePort"), "utf8").split("\n")[0];
  let alvo;
  for (let i = 0; i < 50 && !alvo; i++) {
    alvo = (await (await fetch(`http://127.0.0.1:${portaCdp}/json`)).json()).find((t) => t.type === "page" && t.url.includes("medir"));
    if (!alvo) await espera(100);
  }
  const ws = new WebSocket(alvo.webSocketDebuggerUrl);
  await new Promise((ok, erro) => { ws.onopen = ok; ws.onerror = erro; });
  let n = 0;
  const avaliar = (expressao) => new Promise((ok) => {
    const id = ++n;
    const ouvir = (e) => { const m = JSON.parse(e.data); if (m.id === id) { ws.removeEventListener("message", ouvir); ok(m.result?.result?.value); } };
    ws.addEventListener("message", ouvir);
    ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression: expressao, returnByValue: true } }));
  });
  for (let i = 0; i < 120 && !saida; i++) {
    saida = (await avaliar(`document.getElementById("medicao")?.textContent ?? (document.getElementById("aviso")?.hidden === false ? "aviso: " + document.getElementById("aviso").textContent : "")`)) ?? "";
    if (!saida) await espera(250);
  }
  ws.close();
} finally {
  f.kill("SIGKILL");
}
await fechar(); rmSync(perfil, { recursive: true, force: true });
console.log(forma, saida || "sem medição");
