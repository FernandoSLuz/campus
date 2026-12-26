import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, normalize, relative, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { MODULOS_DA_BASE } from "../pacotes/base/formato.js";
import { conferirGanchos, conferirManifesto, GRUPOS, OBRIGATORIOS, SOLTOS } from "../pagina/pacote.js";
import { importarPacoteNoNode } from "../provas/app/pacote.mjs";
import { lerPacote } from "../servidor/pacote.js";
import { packCampus, readPackReport } from "../provas/instalar/pack-report.mjs";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");

test("npm pack accepts array and named reports and rejects ambiguous or incomplete inventories", () => {
  const entry = { name: "campus", filename: "campus-0.1.0.tgz", entryCount: 1, files: [{ path: "package.json" }] };
  const read = (report) => readPackReport(JSON.stringify(report));
  assert.deepEqual(read([entry]), entry);
  assert.deepEqual(read({ campus: entry }), entry);
  for (const report of [[], {}, null, [entry, entry], { other: entry }, { campus: entry, other: entry },
    [{ ...entry, files: [] }], { campus: { ...entry, entryCount: 2 } }, [{ ...entry, filename: "../other.tgz" }]]) {
    assert.throws(() => read(report), /one complete Campus package/);
  }
  for (const files of [[null], [{}], [{ path: "" }], [{ path: "../outside" }], [{ path: "a/../b" }],
    [{ path: "/bin" }], [{ path: "C:\\file" }], [{ path: "bin\\tool" }], [...entry.files, ...entry.files]]) {
    assert.throws(() => read([{ ...entry, entryCount: files.length, files }]), /unique relative file paths/);
  }
});

/**
 * Percorre os imports locais a partir de um conjunto de raízes (Node e página) e devolve os caminhos
 * relativos ao repositório que o produto precisa em tempo de execução.
 */
function dependenciasLocais(raizes) {
  const vistos = new Set();
  const fila = [...raizes];
  const ler = (rel) => readFileSync(join(RAIZ, rel), "utf8");
  while (fila.length) {
    const atual = fila.shift();
    if (vistos.has(atual)) continue;
    vistos.add(atual);
    const texto = ler(atual);
    const pasta = dirname(atual);
    const adicionar = (alvo) => {
      const limpo = normalize(alvo).replaceAll("\\", "/");
      if (!vistos.has(limpo)) fila.push(limpo);
    };
    if (atual.endsWith(".html")) {
      for (const m of texto.matchAll(/(?:src|href)="([^"]+)"/g)) {
        const ref = m[1];
        if (/^(https?:|data:|#)/.test(ref) || ref === "./licenses.txt") continue; // Generated from the bundled notices.
        // Preloaded Three.js modules are served from the installed dependency.
        if (ref.startsWith("/three/")) {
          assert.match(ref, /^\/three\/build\/three\.(?:core|module)\.js$/);
          assert.ok(ler(join("node_modules", ref.slice(1))).length);
          continue;
        }
        adicionar(ref.startsWith("/") ? ref.slice(1) : join(pasta, ref));
      }
      continue;
    }
    if (!/\.(?:m?js)$/.test(atual)) continue;
    const semComentarios = texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    const refs = [
      ...[...semComentarios.matchAll(/\b(?:import|export)\s+[^'"]*?\bfrom\s+["']([^"']+)["']/g)].map((m) => m[1]),
      ...[...semComentarios.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1]),
    ];
    for (const ref of refs) {
      if (ref.startsWith("node:") || ref === "three" || ref.startsWith("three/")) continue;
      if (ref.startsWith("/nucleo/")) adicionar(ref.slice(1));
      else if (ref.startsWith("/base/")) adicionar(`pacotes/base/${ref.slice(6)}`);
      else if (ref.startsWith("/pacote/")) continue;
      else if (ref.startsWith("./") || ref.startsWith("../")) {
        const alvo = relative(RAIZ, resolve(RAIZ, pasta, ref));
        // Ignora módulos exclusivos de prova importados dinamicamente em `?provar=`
        if (/^pagina\/prova-/.test(alvo)) continue;
        adicionar(alvo);
      }
    }
  }
  return vistos;
}

const PROIBIDOS = [
  /^interno\//,
  /^provas\//,
  /^testes\//,
  /^AGENTS\.md$/,
  /^CLAUDE\.md$/,
  /(^|\/)saidas\//,
  /(^|\/)gravacoes\//,
  /^pagina\/prova-/,
  /^pagina\/tela-prova\./,
  /^pacotes\/base\/dados-/,
  /^pacotes\/base\/palco\.js$/,
  /^pacotes\/esqueleto\/estilo\.js$/,
  /\.tgz$/,
];

/** Audita uma lista de arquivos do tarball contra proibidos e dependências reais do produto. */
function auditarLista(arquivos, necessarios) {
  const erros = [];
  const conjunto = new Set(arquivos);
  for (const arq of arquivos) {
    if (PROIBIDOS.some((re) => re.test(arq))) erros.push(`arquivo proibido no tarball: ${arq}`);
  }
  for (const nec of necessarios) {
    if (!conjunto.has(nec)) erros.push(`arquivo necessário ausente no tarball: ${nec}`);
  }
  return erros;
}

test("npm pack ships the complete runtime and only explicitly listed files", () => {
  const pkg = JSON.parse(readFileSync(join(RAIZ, "package.json"), "utf8"));
  assert.equal(pkg.private, true, "publication is a separate decision");
  assert.equal(pkg.name, "campus");
  assert.equal(pkg.bin?.campus, "./bin/campus.mjs");
  assert.equal(pkg.bin?.["t3-campus"], "./bin/t3-campus.mjs");

  const { files } = packCampus(RAIZ);
  const arquivos = files.map(file => file.path);
  if (process.platform !== "win32") {
    for (const bin of Object.values(pkg.bin)) {
      const command = files.find(file => file.path === bin.slice(2));
      assert.ok(command?.mode & 0o111, `Missing executable command: ${bin}`);
    }
  }
  // npm includes ignored or untracked files below a directory glob, even
  // local databases. List literal runtime paths and verify what npm ships.
  for (const file of pkg.files) {
    assert.match(file, /^[a-zA-Z0-9_./-]+\.(?:m?js|json|css|html|md|svg)$|^LICENSE$|^api\/(?:index|embed)\.d\.ts$|^examples\/snapshot\/host\.py$/, file);
    assert.doesNotMatch(file, /(?:^|\/)\.{1,2}(?:\/|$)/);
  }
  assert.deepEqual([...arquivos].sort(), ["package.json", ...pkg.files].sort());
  const necessarios = dependenciasLocais([
    "desktop/start.mjs",
    "api/index.js",
    "embed.js",
    "api/embed.js",
    "api/frame.js",
    "api/cli.js",
    "bin/t3-campus.mjs",
    "adaptadores/t3/usage-snapshot.mjs", // Sent over stdin, not imported as a module.
    "adaptadores/tools/reader.js", // The standalone readers start in a worker.
    "scripts/demo.mjs",
    "scripts/projects.mjs", // Explicit, read-only multi-index entry point.
    ...MODULOS_DA_BASE.map(file => `pacotes/base/${file}`),
    "pagina/index.html",
    "pagina/app.js",
    "pagina/carregar-pacote.js",
    "pagina/cena.js",
    "pacotes/escritorio-facetado/pack.js",
    "pacotes/estacao-orbital/pack.js",
    "pacotes/esqueleto/pack.js",
  ]);
  for (const extra of ["api/index.d.ts", "api/embed.d.ts", "examples/embed/index.html", "examples/embed/host.css", "examples/embed/host.js", "api/snapshot-v1.schema.json", "docs/integration.md", "docs/embed.md", "examples/snapshot/host.py",
    "examples/snapshot/host.mjs", "examples/snapshot/workspace.json", "package.json", "LICENSE", "THIRD_PARTY_NOTICES.md", "pacotes/escritorio-facetado/pack.json", "pacotes/estacao-orbital/pack.json", "pacotes/esqueleto/pack.json", "docs/packs.md"]) necessarios.add(extra);

  assert.deepEqual(auditarLista(arquivos, necessarios), []);

  // The same documentation is readable in a checkout and in a tarball.
  for (const doc of arquivos.filter((file) => file.endsWith(".md"))) {
    const body = readFileSync(join(RAIZ, doc), "utf8");
    for (const [, target] of body.matchAll(/\]\(([^\s#)]+)(?:#[^)]*)?\)/g)) {
      if (/^[a-z]+:/i.test(target)) continue;
      const file = join(dirname(doc), target).replaceAll("\\", "/");
      assert.ok(arquivos.includes(file), `Missing link from ${doc} to ${file}`);
    }
  }

  // Reject a private file or an incomplete package.
  assert.ok(auditarLista([...arquivos, "interno/HANDOFF.md"], necessarios).some((e) => e.includes("proibido")));
  for (const missing of ["pagina/carregar-pacote.js", "scripts/demo.mjs", "pacotes/base/planta.js",
    "adaptadores/tools/reader.js", "adaptadores/tools/sessions.js"]) {
    const errors = auditarLista(arquivos.filter(file => file !== missing), necessarios);
    assert.ok(errors.some(message => message.includes(missing)), `Missing module escaped the audit: ${missing}`);
  }
});

test("docs/packs.md: aviso de segurança no topo, todos os ganchos e base conferidos e exemplos executáveis", async (t) => {
  const doc = readFileSync(join(RAIZ, "docs/packs.md"), "utf8");
  const topo = doc.slice(0, doc.indexOf("\n## "));
  assert.match(topo, /only install packs you trust/i, "aviso de segurança deve estar no topo");
  assert.match(topo, /never executes pack code on the server/i);

  // Todos os ganchos obrigatórios, opcionais soltos, grupos (e seus membros) e módulos da base constam no documento.
  for (const gancho of Object.keys(OBRIGATORIOS)) assert.ok(doc.includes(`\`${gancho}\``) || doc.includes(`\`${gancho}(`), `falta gancho obrigatório ${gancho} em docs/packs.md`);
  for (const gancho of Object.keys(SOLTOS)) assert.ok(doc.includes(`\`${gancho}\``) || doc.includes(`\`${gancho}(`), `falta gancho opcional ${gancho} em docs/packs.md`);
  for (const [grupo, membros] of Object.entries(GRUPOS)) {
    assert.ok(doc.includes(`\`${grupo}\``), `falta grupo ${grupo} em docs/packs.md`);
    for (const membro of Object.keys(membros)) assert.ok(doc.includes(membro), `falta membro ${grupo}.${membro} em docs/packs.md`);
  }
  for (const mod of MODULOS_DA_BASE) assert.ok(doc.includes(`\`${mod}\``), `falta módulo da base ${mod} em docs/packs.md`);
  // Todo símbolo citado na linha de `planta.js` em docs/packs.md existe de fato no módulo.
  const linhaPlanta = doc.split("\n").find((l) => l.includes("`planta.js`"));
  assert.ok(linhaPlanta, "linha de planta.js em docs/packs.md");
  const modPlanta = await import("../pacotes/base/planta.js");
  for (const [, sym] of linhaPlanta.matchAll(/`([A-Za-z_][A-Za-z0-9_]*)(?:\(\))?`/g)) {
    assert.ok(sym in modPlanta, `docs/packs.md cita "${sym}" em planta.js, mas não é exportado`);
  }
  for (const cor of ["precisaDeVoce", "trabalhando", "erro", "concluido"]) assert.ok(doc.includes(cor), `falta cor de estado ${cor}`);
  assert.match(doc, /100 draw calls/);
  assert.match(doc, /100,000 triangles/);

  // Extrai os exemplos JSON e JS do documento e executa/valida contra a implementação real.
  const jsonMatch = doc.match(/```json\n([\s\S]*?)\n```/);
  const jsMatch = doc.match(/```js\n([\s\S]*?)\n```/);
  assert.ok(jsonMatch, "exemplo de pack.json em docs/packs.md");
  assert.ok(jsMatch, "exemplo de pack.js em docs/packs.md");

  const conf = conferirManifesto(jsonMatch[1]);
  assert.equal(conf.ok, true, conf.erro);

  const dir = mkdtempSync(join(tmpdir(), "campus-doc-pack-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "pack.json"), jsonMatch[1], "utf8");
  writeFileSync(join(dir, conf.manifesto.entry), jsMatch[1], "utf8");

  const lido = lerPacote(dir);
  assert.equal(lido.ok, true, lido.erro);
  const { modulo } = await importarPacoteNoNode(dir);
  assert.deepEqual(conferirGanchos(modulo, conf.manifesto.name), []);
});
