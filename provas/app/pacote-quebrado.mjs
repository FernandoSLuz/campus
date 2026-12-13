#!/usr/bin/env node
// Prova de pacotes quebrados na página (marco 5, item 3): sobe o servidor com cada pacote quebrado
// (manifesto sem nome, entrada inexistente, erro de sintaxe, gancho obrigatório faltando, versão de
// formato desconhecida), abre a página num Chromium sem janela e confere que:
//   1. o servidor segue de pé;
//   2. o erro aparece visível no aviso (role="alert") mesmo depois de o mundo chegar;
//   3. a lista em texto (#lista .sala) continua populada e utilizável.
// Também confere um controle (pacote válido `esqueleto`): aviso escondido e cena desenhada.
// Uso: flock /var/tmp/campus-navegador.lock node provas/app/pacote-quebrado.mjs

import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { lerPacote } from "../../servidor/pacote.js";
import { abrirNavegador } from "./navegador.mjs";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const base = mkdtempSync(join(tmpdir(), "campus-quebrados-"));
process.on("exit", () => rmSync(base, { recursive: true, force: true }));

const CASOS = [
  {
    nome: "manifesto sem nome",
    espera: /"name"/,
    criar(dir) {
      writeFileSync(join(dir, "pack.json"), JSON.stringify({ version: "0.1.0", entry: "pack.js", format: 1 }));
      cpSync(join(RAIZ, "pacotes/esqueleto/pack.js"), join(dir, "pack.js"));
    },
  },
  {
    nome: "entrada inexistente",
    espera: /does not exist/,
    criar(dir) {
      writeFileSync(join(dir, "pack.json"), JSON.stringify({ name: "falta-entrada", version: "0.1.0", entry: "missing.js", format: 1 }));
    },
  },
  {
    nome: "erro de sintaxe",
    espera: /syntax error/i,
    criar(dir) {
      writeFileSync(join(dir, "pack.json"), JSON.stringify({ name: "sintaxe-ruim", version: "0.1.0", entry: "pack.js", format: 1 }));
      writeFileSync(join(dir, "pack.js"), "export const fundo = '#112233';\nexport function montarSala( { broken\n");
    },
  },
  {
    nome: "gancho obrigatório faltando",
    espera: /montarSala/,
    criar(dir) {
      writeFileSync(join(dir, "pack.json"), JSON.stringify({ name: "falta-gancho", version: "0.1.0", entry: "pack.js", format: 1 }));
      writeFileSync(join(dir, "pack.js"), readFileSync(join(RAIZ, "pacotes/esqueleto/pack.js"), "utf8").replace("export function montarSala(", "function montarSala("));
    },
  },
  {
    nome: "versão de formato desconhecida",
    espera: /pack format 99/,
    criar(dir) {
      writeFileSync(join(dir, "pack.json"), JSON.stringify({ name: "formato-99", version: "0.1.0", entry: "pack.js", format: 99 }));
      cpSync(join(RAIZ, "pacotes/esqueleto/pack.js"), join(dir, "pack.js"));
    },
  },
];

const falhas = [];

for (const [i, caso] of CASOS.entries()) {
  const pasta = mkdtempSync(join(base, `c${i}-`));
  caso.criar(pasta);
  const pacote = lerPacote(pasta);
  if (pacote.ok) {
    falhas.push(`${caso.nome}: lerPacote devia reprovar e aceitou`);
    continue;
  }
  const nav = await abrirNavegador({ forma: "pequena", pacote, caminho: "/?movimento=parado" });
  try {
    await nav.esperarPor("window.campus && document.querySelectorAll('#lista .sala').length > 0 && !document.getElementById('aviso').hidden", 20_000);
    const r = await nav.avaliar(`({
      aviso: document.getElementById("aviso").textContent,
      escondido: document.getElementById("aviso").hidden,
      papel: document.getElementById("aviso").getAttribute("role"),
      salasNaLista: document.querySelectorAll("#lista .sala").length,
      cenaAberta: Boolean(window.campus?.cena),
    })`);
    if (r.escondido || r.papel !== "alert") falhas.push(`${caso.nome}: aviso não apareceu como role=alert (${JSON.stringify(r)})`);
    if (!caso.espera.test(r.aviso)) falhas.push(`${caso.nome}: aviso "${r.aviso}" não casa com ${caso.espera}`);
    if (!(r.salasNaLista > 0)) falhas.push(`${caso.nome}: lista em texto ficou vazia`);
    if (r.cenaAberta) falhas.push(`${caso.nome}: cena 3D não devia abrir`);
    console.log(`ok quebrado (${caso.nome}): ${r.salasNaLista} salas na lista, aviso="${r.aviso.slice(0, 120)}"`);
  } finally {
    await nav.fechar();
  }
}

// Controle positivo 1: pacote mínimo válido (`esqueleto`) abre a cena e mantém o aviso escondido.
{
  const nav = await abrirNavegador({ forma: "pequena", pack: "esqueleto", caminho: "/?movimento=parado" });
  try {
    await nav.esperarPor("window.campus?.cena?.medidas().quadros >= 1 && document.querySelectorAll('#lista .sala').length > 0", 20_000);
    const r = await nav.avaliar(`({
      escondido: document.getElementById("aviso").hidden,
      quadros: window.campus.cena.medidas().quadros,
      salas: window.campus.cena.medidas().salas,
    })`);
    if (!r.escondido || !(r.quadros >= 1) || !(r.salas > 0)) falhas.push(`controle (esqueleto): ${JSON.stringify(r)}`);
    console.log(`ok controle (esqueleto): ${r.salas} salas, ${r.quadros} quadro(s), aviso escondido`);
  } finally {
    await nav.fechar();
  }
}

// Controle positivo 2 (conferência M5 #1): manifesto válido sem os campos recomendados (`license`, `author`, `description`).
{
  const pasta = mkdtempSync(join(base, "min-ok-"));
  writeFileSync(join(pasta, "pack.json"), JSON.stringify({ name: "min-ok", version: "1.0.0", entry: "pack.js", format: 1 }));
  cpSync(join(RAIZ, "pacotes/esqueleto/pack.js"), join(pasta, "pack.js"));
  const pacote = lerPacote(pasta);
  if (!pacote.ok) falhas.push(`manifesto mínimo: lerPacote falhou (${pacote.erro})`);
  else {
    const nav = await abrirNavegador({ forma: "pequena", pacote, caminho: "/?movimento=parado" });
    try {
      await nav.esperarPor("window.campus && document.querySelectorAll('#lista .sala').length > 0 && (window.campus.cena?.medidas().quadros >= 1 || !document.getElementById('aviso').hidden)", 20_000);
      const r = await nav.avaliar(`({
        escondido: document.getElementById("aviso").hidden,
        aviso: document.getElementById("aviso").textContent,
        quadros: window.campus.cena?.medidas().quadros ?? 0,
      })`);
      if (!r.escondido || !(r.quadros >= 1)) falhas.push(`manifesto mínimo sem opcionais: ${JSON.stringify(r)}`);
      console.log(`ok controle (manifesto mínimo sem opcionais): ${r.quadros} quadro(s), aviso escondido`);
    } finally {
      await nav.fechar();
    }
  }
}

// Erro em tempo de execução após a cena abrir (conferência M5 #3): `montarSala` falha ao trocar de andar;
// erro é capturado, #aviso (role="alert") aparece e a lista em texto continua intacta.
{
  const pasta = mkdtempSync(join(base, "runtime-err-"));
  writeFileSync(join(pasta, "pack.json"), JSON.stringify({ name: "erro-andar", version: "1.0.0", license: "MIT", author: "Test", description: "Runtime error check", entry: "pack.js", format: 1 }));
  const originalJs = readFileSync(join(RAIZ, "pacotes/esqueleto/pack.js"), "utf8");
  const js = originalJs.replace(
    "export function montarSala(ctx, sala, grupo, opcoes = {}) {",
    'let __primeiroAndar = null;\nexport function montarSala(ctx, sala, grupo, opcoes = {}) {\n  __primeiroAndar ??= ctx.dados.andar?.id ?? ctx.dados.andar;\n  if ((ctx.dados.andar?.id ?? ctx.dados.andar) !== __primeiroAndar) return null;',
  );
  if (js === originalJs) throw new Error("assinatura de montarSala não encontrada em pacotes/esqueleto/pack.js");
  writeFileSync(join(pasta, "pack.js"), js);
  const pacote = lerPacote(pasta);
  if (!pacote.ok) falhas.push(`erro em runtime: lerPacote falhou (${pacote.erro})`);
  else {
    const nav = await abrirNavegador({ forma: "real", pacote, caminho: "/?movimento=parado" });
    try {
      await nav.esperarPor("window.campus?.cena?.medidas().quadros >= 1 && document.querySelectorAll('#lista button[data-andar]').length >= 2", 20_000);
      await nav.avaliar(`(() => { window.__errosNaoCapturados = []; addEventListener("error", (e) => window.__errosNaoCapturados.push(String(e.message))); })()`);
      await nav.avaliar(`(() => { const b = [...document.querySelectorAll('#lista button[data-andar]')].find((x) => x.dataset.andar !== window.campus.estado.andar); if (!b) throw new Error("segundo andar ausente"); b.click(); return b.dataset.andar; })()`);
      await new Promise((ok) => setTimeout(ok, 400));
      const r = await nav.avaliar(`({
        escondido: document.getElementById("aviso").hidden,
        papel: document.getElementById("aviso").getAttribute("role"),
        aviso: document.getElementById("aviso").textContent,
        salasNaLista: document.querySelectorAll("#lista .sala").length,
        cenaAberta: Boolean(window.campus?.cena),
        naoCapturados: window.__errosNaoCapturados,
      })`);
      if (r.escondido || r.papel !== "alert" || !/3D view unavailable/i.test(r.aviso)) falhas.push(`erro em runtime: aviso não apareceu (${JSON.stringify(r)})`);
      if (r.cenaAberta) falhas.push(`erro em runtime: cena devia ter sido desligada (${JSON.stringify(r)})`);
      if (!(r.salasNaLista > 0)) falhas.push(`erro em runtime: lista em texto sumiu`);
      if (r.naoCapturados.length) falhas.push(`erro em runtime: exceção escapou sem captura (${JSON.stringify(r.naoCapturados)})`);
      console.log(`ok quebrado (erro em runtime ao trocar de andar): ${r.salasNaLista} salas na lista, aviso="${r.aviso.slice(0, 120)}"`);
    } finally {
      await nav.fechar();
    }
  }
}

if (falhas.length) {
  console.log("REPROVADO pacote-quebrado");
  for (const f of falhas) console.log(`  - ${f}`);
  process.exit(1);
}
console.log(`ok pacote-quebrado: ${CASOS.length} casos quebrados + controle`);
