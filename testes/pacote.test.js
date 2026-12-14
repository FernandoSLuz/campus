import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { adaptadoresDemo } from "../adaptadores/demo/gerador.js";
import { criarLivro } from "../nucleo/registro.js";
import { FORMATO, MODULOS_DA_BASE } from "../pacotes/base/formato.js";
import { conferirGanchos, conferirManifesto, FORMATOS, GRUPOS, OBRIGATORIOS, SOLTOS } from "../pagina/pacote.js";
import { importarPacoteNoNode } from "../provas/app/pacote.mjs";
import { argumentos, COMANDO_SESSAO_T3, criarNovoPacote, VERSAO } from "../servidor/campus.mjs";
import { criarServidor } from "../servidor/http.js";
import { criarMundoVivo } from "../servidor/mundo-vivo.js";
import { lerPacote, pastaDoPacote } from "../servidor/pacote.js";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BIN = join(RAIZ, "bin/t3-campus.mjs");
const AGORA = Date.UTC(2026, 0, 15, 15, 0, 0);

function pastaTemp(t, prefixo = "campus-pack-") {
  const dir = mkdtempSync(join(tmpdir(), prefixo));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function pedir(porta, caminho) {
  return new Promise((ok, falha) => {
    const req = request({ host: "127.0.0.1", port: porta, path: caminho }, (res) => {
      let corpo = "";
      res.on("data", (p) => (corpo += p));
      res.on("end", () => ok({ status: res.statusCode, cabecalhos: res.headers, corpo }));
    });
    req.on("error", falha).end();
  });
}

function subirCli(t, args, envExtra = {}, entry = BIN) {
  return new Promise((ok, falha) => {
    const filho = spawn(process.execPath, [entry, ...args], {
      cwd: RAIZ,
      env: { ...process.env, T3_CAMPUS_TOKEN_FILE: "", T3_CAMPUS_COTA: "", T3_CAMPUS_USAGE: "", ...envExtra },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    // Seeing the URL confirms the port. The remaining lines may arrive in
    // later chunks. Only read the complete log after both pipes have closed.
    const closed = once(filho, "close").then(([codigo]) => ({ codigo, stdout, stderr }));
    function stop() {
      if (filho.exitCode === null && filho.signalCode === null && !filho.killed) filho.kill();
      return closed;
    }
    t.after(stop);
    const prazo = setTimeout(() => {
      falha(new Error(`timeout starting CLI:\nstdout: ${stdout}\nstderr: ${stderr}`));
    }, 15_000);
    filho.stdout.setEncoding("utf8").on("data", (d) => {
      stdout += d;
      const m = /127\.0\.0\.1:(\d+)\//.exec(stdout);
      if (m) {
        clearTimeout(prazo);
        ok({ porta: Number(m[1]), stderr, stop });
      }
    });
    filho.stderr.setEncoding("utf8").on("data", (d) => (stderr += d));
    closed.then((result) => {
      clearTimeout(prazo);
      ok(result);
    }, (error) => {
      clearTimeout(prazo);
      falha(error);
    });
  });
}

test("formato da base e pacotes embutidos: escritorio-facetado (completo) e esqueleto (só os 8 obrigatórios)", async () => {
  assert.ok(FORMATOS.includes(FORMATO));
  for (const mod of MODULOS_DA_BASE) assert.ok(existsSync(join(RAIZ, "pacotes/base", mod)), mod);

  const ef = await importarPacoteNoNode("escritorio-facetado");
  assert.equal(ef.pacote.ok, true);
  assert.deepEqual(conferirGanchos(ef.modulo, ef.pacote.manifesto.name), []);
  for (const grupo of Object.keys(GRUPOS)) assert.ok(ef.modulo[grupo], `escritorio-facetado traz grupo ${grupo}`);

  const esq = await importarPacoteNoNode("esqueleto");
  assert.equal(esq.pacote.ok, true);
  assert.deepEqual(conferirGanchos(esq.modulo, esq.pacote.manifesto.name), []);
  const chaves = Object.keys(esq.modulo).sort();
  assert.deepEqual(chaves, Object.keys(OBRIGATORIOS).sort(), "esqueleto exporta apenas os 8 ganchos obrigatórios");
  for (const grupo of Object.keys(GRUPOS)) assert.equal(esq.modulo[grupo], undefined, `esqueleto não exporta ${grupo}`);
  for (const solto of Object.keys(SOLTOS)) assert.equal(esq.modulo[solto], undefined, `esqueleto não exporta ${solto}`);
});

test("gancho de resolução do Node importa pacote copiado para fora do repositório (../base/* e three)", async (t) => {
  const fora = pastaTemp(t, "campus-fora-");
  cpSync(join(RAIZ, "pacotes/esqueleto/pack.json"), join(fora, "pack.json"));
  cpSync(join(RAIZ, "pacotes/esqueleto/pack.js"), join(fora, "pack.js"));
  const { pacote, modulo } = await importarPacoteNoNode(fora);
  assert.equal(pacote.ok, true);
  assert.deepEqual(conferirGanchos(modulo, "esqueleto"), []);
  assert.equal(typeof modulo.preparar, "function");
});

const CASOS_QUEBRADOS = [
  {
    titulo: "manifesto sem nome",
    montar(dir) {
      writeFileSync(join(dir, "pack.json"), JSON.stringify({ version: "0.1.0", entry: "pack.js", format: 1 }));
      cpSync(join(RAIZ, "pacotes/esqueleto/pack.js"), join(dir, "pack.js"));
    },
    espera: /"name"/,
  },
  {
    titulo: "entrada que não existe",
    montar(dir) {
      writeFileSync(join(dir, "pack.json"), JSON.stringify({ name: "falta-entrada", version: "0.1.0", entry: "nao-existe.js", format: 1 }));
    },
    espera: /does not exist/,
  },
  {
    titulo: "erro de sintaxe na entrada",
    montar(dir) {
      writeFileSync(join(dir, "pack.json"), JSON.stringify({ name: "sintaxe-ruim", version: "0.1.0", entry: "pack.js", format: 1 }));
      writeFileSync(join(dir, "pack.js"), "export const fundo = '#112233';\nexport function montarSala( { broken\n");
    },
    espera: /syntax error/i,
  },
  {
    titulo: "gancho obrigatório faltando",
    montar(dir) {
      writeFileSync(join(dir, "pack.json"), JSON.stringify({ name: "falta-gancho", version: "0.1.0", entry: "pack.js", format: 1 }));
      const semMontarSala = readFileSync(join(RAIZ, "pacotes/esqueleto/pack.js"), "utf8").replace("export function montarSala(", "function montarSala(");
      writeFileSync(join(dir, "pack.js"), semMontarSala);
    },
    espera: /required hook.*"montarSala"/,
  },
  {
    titulo: "versão de formato desconhecida",
    montar(dir) {
      writeFileSync(join(dir, "pack.json"), JSON.stringify({ name: "formato-futuro", version: "0.1.0", entry: "pack.js", format: 99 }));
      cpSync(join(RAIZ, "pacotes/esqueleto/pack.js"), join(dir, "pack.js"));
    },
    espera: /pack format 99/,
  },
];

for (const caso of CASOS_QUEBRADOS) {
  test(`pacote quebrado (${caso.titulo}): erro claro na linha de comando e em /pacote.json, sem derrubar o servidor`, async (t) => {
    const dir = pastaTemp(t);
    caso.montar(dir);
    const lido = lerPacote(dir);
    assert.equal(lido.ok, false);
    assert.match(lido.erro, caso.espera);

    const estado = pastaTemp(t, "campus-estado-");
    const srv = await subirCli(t, ["--demo=small", "--port", "0", "--pack", dir], { CAMPUS_ESTADO: estado });
    assert.ok(srv.porta, `servidor devia subir mesmo com pacote quebrado: ${srv.stderr}`);

    // Servidor de pé: página e mundo respondem 200, /pacote.json entrega o erro exato.
    assert.equal((await pedir(srv.porta, "/")).status, 200);
    assert.equal((await pedir(srv.porta, "/mundo")).status, 200);
    const pj = await pedir(srv.porta, "/pacote.json");
    assert.equal(pj.status, 200);
    const corpo = JSON.parse(pj.corpo);
    assert.equal(corpo.ok, false);
    assert.match(corpo.erro, caso.espera);
    // Com pacote quebrado, /pacote/ não é montado.
    assert.equal((await pedir(srv.porta, "/pacote/pack.js")).status, 404);
    const { stderr } = await srv.stop();
    assert.match(stderr, /Pack error:/);
    assert.match(stderr, caso.espera);
  });
}

test("segurança estática do servidor: .., caminho absoluto, %2e%2e e link simbólico para fora dão 404", async (t) => {
  const pai = pastaTemp(t, "campus-sec-");
  const packDir = join(pai, "meu-pacote");
  mkdirSync(packDir);
  cpSync(join(RAIZ, "pacotes/esqueleto/pack.json"), join(packDir, "pack.json"));
  cpSync(join(RAIZ, "pacotes/esqueleto/pack.js"), join(packDir, "pack.js"));
  const segredo = join(pai, "segredo.js");
  writeFileSync(segredo, "export const segredo = 123;\n");
  symlinkSync(segredo, join(packDir, "link-fora.js"));
  writeFileSync(join(packDir, "notas.txt"), "nao deve sair\n");

  const { fonte, adaptadores } = adaptadoresDemo({ forma: "pequena", agora: AGORA });
  const vivo = criarMundoVivo({ adaptadores, fonte, livro: criarLivro(), modo: "demo" });
  const pacote = lerPacote(packDir, { sintaxe: false });
  assert.equal(pacote.ok, true);
  const { abrir, fechar } = criarServidor({ vivo, porta: 0, pacote, provas: false });
  const porta = await abrir();
  t.after(fechar);

  assert.equal((await pedir(porta, "/pacote/pack.js")).status, 200);
  assert.equal((await pedir(porta, "/base/formato.js")).status, 200);

  for (const fuga of [
    "/pacote/../segredo.js",
    "/pacote/%2e%2e/segredo.js",
    "/pacote/%2e%2e%2fsegredo.js",
    "/pacote//etc/passwd",
    `/pacote/${segredo}`,
    "/pacote/link-fora.js",
    "/pacote/notas.txt",
    "/base/../escritorio-facetado/pack.js",
    "/base/%2e%2e/escritorio-facetado/pack.js",
    "/base/dados-falsos.json",
  ]) {
    assert.equal((await pedir(porta, fuga)).status, 404, `esperado 404 para ${fuga}`);
  }
});

test("linha de comando: bandeiras em inglês, sinônimos em português, --help, --version e campus.service", async (t) => {
  const en = argumentos(["--demo=small", "--port", "4455", "--pack", "esqueleto", "--screen", "content", "--allow-host", "a.example"]);
  const pt = argumentos(["--demo=pequena", "--porta", "4455", "--pacote", "esqueleto", "--tela", "conteudo", "--aceitar-host", "a.example"]);
  assert.deepEqual(en, pt);
  assert.equal(en.demo, "pequena");
  assert.equal(en.porta, 4455);
  assert.equal(en.tela, "conteudo");
  assert.equal(en.pack, "esqueleto");

  // Linha exata do campus.service: --sem-demo --porta 8890 --tela conteudo
  const servico = argumentos(["--sem-demo", "--porta", "8890", "--tela", "conteudo"]);
  assert.deepEqual(servico, { comando: "servir", porta: 8890, demo: null, semDemo: true, aceitar: [], tela: "conteudo", cota: null, cotaCache: false, pack: null });

  const ajuda = spawnSync(process.execPath, [BIN, "--help"], { encoding: "utf8" });
  assert.equal(ajuda.status, 0);
  assert.match(ajuda.stdout, /--demo/);
  assert.match(ajuda.stdout, /--pack/);
  assert.match(ajuda.stdout, /new-pack/);
  assert.doesNotMatch(ajuda.stdout, /--token-only/);

  const ver = spawnSync(process.execPath, [BIN, "--version"], { encoding: "utf8" });
  assert.equal(ver.status, 0);
  assert.equal(ver.stdout.trim(), `t3-campus ${VERSAO}`);

  // campus.service sem sessão recusa subir; com arquivo de sessão chmod 600 sobe igual (em porta 0).
  const semSessao = await subirCli(t, ["--sem-demo", "--porta", "0", "--tela", "conteudo"]);
  assert.equal(semSessao.codigo, 1);
  assert.match(semSessao.stderr, /--no-demo/);
  assert.doesNotMatch(semSessao.stderr, /--token-only/);

  // Simula um servidor MCP local mínimo para provar que a linha do campus.service sobe no modo t3.
  const mcp = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { tools: [] } }));
  });
  await new Promise((ok) => mcp.listen(0, "127.0.0.1", ok));
  t.after(() => mcp.close());
  const dir = pastaTemp(t, "campus-srv-");
  const tokenFile = join(dir, "token");
  writeFileSync(tokenFile, "fake-session-token-for-test\n");
  chmodSync(tokenFile, 0o600);
  const subiu = await subirCli(t, ["--sem-demo", "--porta", "0", "--tela", "conteudo"], {
    T3_CAMPUS_TOKEN_FILE: tokenFile,
    T3_CAMPUS_URL: `http://127.0.0.1:${mcp.address().port}/mcp`,
    CAMPUS_ESTADO: dir,
  });
  assert.ok(subiu.porta, `campus.service não subiu: ${subiu.stderr}`);
  assert.equal((await pedir(subiu.porta, "/")).status, 200);
  const { stdout } = await subiu.stop();
  assert.match(stdout, /reading local T3 Code/);
  assert.match(stdout, /content \(with chat text\)/);
});

test("the public demo ignores inherited live sessions and usage settings", async (t) => {
  const dir = pastaTemp(t, "campus-public-demo-");
  const demo = JSON.parse(readFileSync(join(RAIZ, "package.json"), "utf8")).scripts.demo;
  const [runtime, entry, ...args] = demo.split(" ");
  assert.equal(runtime, "node");
  const srv = await subirCli(t, [...args, "--port", "0"], {
    CAMPUS_ESTADO: dir,
    T3_CAMPUS_TOKEN_FILE: join(dir, "no-session"),
    T3_CAMPUS_USAGE: "file:///unused.json",
    T3_CAMPUS_USAGE_CACHE: "1",
    T3_CAMPUS_TOKEN_RATE: "1",
    T3_CAMPUS_LINKED: "1",
  }, join(RAIZ, entry));
  assert.ok(srv.porta, srv.stderr);
  const world = await (await fetch(`http://127.0.0.1:${srv.porta}/mundo`)).json();
  assert.equal(world.modo, "demo");
  assert.ok(world.salas.length > 0);
  const { stdout } = await srv.stop();
  assert.match(stdout, /demo mode \(made-up data\)/);
  assert.doesNotMatch(stdout, /Usage:|Output rates enabled/);
});

test("primeira execução sem sessão: abre na demonstração, ensina a pedir sessão ao T3 e oferece --demo", async (t) => {
  const dir = pastaTemp(t, "campus-prim-");
  const srv = await subirCli(t, ["--port", "0"], { CAMPUS_ESTADO: dir });
  assert.ok(srv.porta, `não subiu: ${srv.stderr}`);
  assert.equal((await pedir(srv.porta, "/")).status, 200);
  const { stdout } = await srv.stop();
  assert.match(stdout, /starting in demo mode/);
  assert.match(stdout, /umask 077[\s\S]*set -C[\s\S]*--token-only > /);
  assert.match(COMANDO_SESSAO_T3, /--ttl 1h /);
  assert.ok(stdout.includes(COMANDO_SESSAO_T3), "mostra o comando exato de emissão de sessão do T3");
  assert.match(stdout, /chmod 600/);
  assert.match(stdout, /T3_CAMPUS_TOKEN_FILE/);
  assert.match(stdout, /--demo/);
});

test("t3-campus new-pack <pasta>: cria pacote mínimo válido pronto para editar e recusa pasta cheia", async (t) => {
  const dir = pastaTemp(t, "campus-new-");
  const destino = join(dir, "My Cool Pack");
  const r = spawnSync(process.execPath, [BIN, "new-pack", destino], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Created pack "my-cool-pack"/);
  const lido = lerPacote(destino);
  assert.equal(lido.ok, true, lido.erro);
  assert.equal(lido.manifesto.name, "my-cool-pack");
  assert.equal(lido.manifesto.format, 1);

  const { modulo } = await importarPacoteNoNode(destino);
  assert.deepEqual(conferirGanchos(modulo, lido.manifesto.name), []);

  // Rodar de novo na mesma pasta falha de forma clara.
  const r2 = spawnSync(process.execPath, [BIN, "new-pack", destino], { encoding: "utf8" });
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /not empty/);
  assert.throws(() => criarNovoPacote(destino), /not empty/);
});

test("conferirManifesto recusa tipos inválidos e caminhos fora da pasta, e aceita revalidar manifesto sem campos opcionais", () => {
  assert.equal(conferirManifesto("not json").ok, false);
  assert.equal(conferirManifesto({ name: "Bad Name", version: "1.0.0", entry: "pack.js", format: 1 }).ok, false);
  assert.equal(conferirManifesto({ name: "ok-name", version: "1.0.0", entry: "../fora.js", format: 1 }).ok, false);
  assert.equal(conferirManifesto({ name: "ok-name", version: "1.0.0", entry: "pack.ts", format: 1 }).ok, false);
  assert.equal(conferirManifesto({ name: "ok-name", version: "", entry: "pack.js", format: 1 }).ok, false);
  assert.equal(conferirManifesto({ name: "ok-name", version: "1.0.0", entry: "pack.js", format: 1, license: 123 }).ok, false);
  // Conferência M5 #1: manifesto sem license/author/description deve passar também na segunda passagem (página).
  const min = conferirManifesto({ name: "min", version: "1.0.0", entry: "pack.js", format: 1 });
  assert.equal(min.ok, true, min.erro);
  const revalidado = conferirManifesto(min.manifesto);
  assert.equal(revalidado.ok, true, revalidado.erro);
  assert.equal(pastaDoPacote("esqueleto"), join(RAIZ, "pacotes/esqueleto"));
});

test("lerPacote barra symlinks externos em pack.json e export * from, e nunca lança EISDIR em diretório", (t) => {
  const pai = pastaTemp(t, "campus-sym-");
  const foraJson = join(pai, "fora.json");
  const foraJs = join(pai, "fora.js");
  writeFileSync(foraJson, JSON.stringify({ name: "vazado", version: "1.0.0", entry: "pack.js", format: 1 }));
  cpSync(join(RAIZ, "pacotes/esqueleto/pack.js"), foraJs);

  // 1. Symlink externo em pack.json deve ser recusado.
  const p1 = join(pai, "p-manifesto");
  mkdirSync(p1);
  symlinkSync(foraJson, join(p1, "pack.json"));
  cpSync(join(RAIZ, "pacotes/esqueleto/pack.js"), join(p1, "pack.js"));
  const r1 = lerPacote(p1, { sintaxe: false });
  assert.equal(r1.ok, false, "symlink externo em pack.json deve falhar");
  assert.match(r1.erro, /outside the pack folder/);

  // 2. Symlink externo seguido por `export * from` não pode ser lido (não encontra ganchos fora da pasta).
  const p2 = join(pai, "p-export-sym");
  mkdirSync(p2);
  writeFileSync(join(p2, "pack.json"), JSON.stringify({ name: "exp-sym", version: "1.0.0", entry: "pack.js", format: 1 }));
  symlinkSync(foraJs, join(p2, "fora.js"));
  writeFileSync(join(p2, "pack.js"), 'export * from "./fora.js";\n');
  const r2 = lerPacote(p2, { sintaxe: false });
  assert.equal(r2.ok, true);
  assert.ok(r2.avisos.length > 0, "export * para symlink externo não deve ser lido pelo servidor");

  // 3. Diretório apontado por `export * from "./sub.js"` nunca pode lançar EISDIR.
  const p3 = join(pai, "p-dir");
  mkdirSync(join(p3, "sub.js"), { recursive: true });
  writeFileSync(join(p3, "pack.json"), JSON.stringify({ name: "exp-dir", version: "1.0.0", entry: "pack.js", format: 1 }));
  writeFileSync(join(p3, "pack.js"), 'export * from "./sub.js";\n');
  assert.doesNotThrow(() => lerPacote(p3, { sintaxe: false }));
});
