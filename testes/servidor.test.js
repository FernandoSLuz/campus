import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { request } from "node:http";
import test from "node:test";

import { adaptadoresDemo } from "../adaptadores/demo/gerador.js";
import { criarLivro } from "../nucleo/registro.js";
import { criarServidor } from "../servidor/http.js";
import { criarMundoVivo } from "../servidor/mundo-vivo.js";

const AGORA = Date.UTC(2026, 0, 15, 15, 0, 0);
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

function pedir(porta, caminho, { metodo = "GET", host } = {}) {
  return new Promise((ok, falha) => {
    const req = request({ host: "127.0.0.1", port: porta, path: caminho, method: metodo, headers: host ? { host } : {} }, (res) => {
      let corpo = "";
      res.on("data", (p) => (corpo += p));
      res.on("end", () => ok({ status: res.statusCode, cabecalhos: res.headers, corpo }));
    });
    req.on("error", falha).end();
  });
}

test("startup and the import map are the only inline scripts authorized in the connected page", async (t) => {
  const { porta } = await subir(t, { provas: false });
  const { cabecalhos, corpo } = await pedir(porta, "/");
  const inline = [...corpo.matchAll(/<script [^>]*>([\s\S]+?)<\/script>/g)];
  assert.equal(inline.length, 2);
  const hashes = inline.map(([, code]) =>
    "'sha256-" + createHash("sha256").update(code.replaceAll("\r\n", "\n")).digest("base64") + "'");
  const script = cabecalhos["content-security-policy"].match(/script-src ([^;]+)/)[1];
  assert.deepEqual(script.split(" "), ["'self'", ...hashes]);
});

test("the connected Guide exposes only the fixed license notices without querying a session", async (t) => {
  const { porta, vivo } = await subir(t, { provas: false });
  const html = await pedir(porta, "/");
  assert.match(html.corpo, /<a [^>]*href="\.\/licenses\.txt"[^>]*>Credits and licenses/);
  const reply = await pedir(porta, "/licenses.txt");
  assert.equal(reply.status, 200);
  assert.match(reply.cabecalhos["content-type"], /^text\/plain/);
  for (const file of ["LICENSE", "THIRD_PARTY_NOTICES.md", "node_modules/three/LICENSE"]) {
    assert.ok(reply.corpo.includes(readFileSync(new URL("../" + file, import.meta.url), "utf8").trim()), file);
  }
  assert.equal((await pedir(porta, "/licenses.txt?path=package.json")).corpo, reply.corpo);
  assert.equal((await pedir(porta, "/licenses.txt", { metodo: "HEAD" })).corpo, "");
  assert.equal((await pedir(porta, "/licenses.txt", { host: "bad.example" })).status, 421);
  for (const path of ["/LICENSE", "/THIRD_PARTY_NOTICES.md", "/licenses.txt/other", "/servidor/credits.js"]) {
    assert.equal((await pedir(porta, path)).status, 404, path);
  }
  assert.equal(vivo.leituras, 0);
});

async function subir(t, opcoes = {}) {
  const { fonte, adaptadores } = adaptadoresDemo({ forma: "pequena", agora: AGORA });
  const vivo = criarMundoVivo({ adaptadores, fonte, livro: criarLivro(), modo: "demo", ...opcoes });
  const { abrir, fechar, servidor } = criarServidor({ vivo, porta: 0, aceitar: opcoes.aceitar, ...("provas" in opcoes ? { provas: opcoes.provas } : {}) });
  const porta = await abrir();
  t.after(fechar);
  return { vivo, porta, fonte, servidor };
}

test("o servidor escuta só em 127.0.0.1, só responde leitura e recusa Host de fora", async (t) => {
  const { porta, servidor } = await subir(t);
  assert.equal(servidor.address().address, "127.0.0.1");
  const mundo = await pedir(porta, "/mundo");
  assert.equal(mundo.status, 200);
  assert.equal(JSON.parse(mundo.corpo).modo, "demo");
  assert.equal(mundo.cabecalhos["access-control-allow-origin"], undefined);
  assert.equal((await pedir(porta, "/mundo", { metodo: "POST" })).status, 405);
  assert.equal((await pedir(porta, "/mundo", { host: "campus.exemplo.com" })).status, 421);
  assert.equal((await pedir(porta, "/")).status, 200);
  assert.equal((await pedir(porta, "/nucleo/texto.js")).status, 200);
  for (const fuga of ["/../package.json", "/nucleo/../package.json", "/%2e%2e/package.json", "/nucleo/%2e%2e%2fservidor/campus.mjs", "/servidor/campus.mjs", "/testes/apoio.js"]) {
    assert.equal((await pedir(porta, fuga)).status, 404, fuga);
  }
});

test("the viewer polls once per interval, reports only changes and stops on departure", async (t) => {
  // Step the polling clock explicitly. A busy test runner can otherwise
  // deliver a 120 ms assertion before the second 20 ms poll is scheduled.
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const tick = async (ms) => {
    t.mock.timers.tick(ms);
    await new Promise((done) => setImmediate(done));
  };
  const { fonte, adaptadores } = adaptadoresDemo({ forma: "pequena", agora: AGORA });
  const vivo = criarMundoVivo({ fonte, adaptadores, livro: criarLivro(), modo: "demo", intervaloMs: 20 });
  await tick(90);
  assert.equal(vivo.leituras, 0);

  const notices = [];
  const leave = vivo.ouvir((n) => notices.push(n));
  await vivo.atualizar();
  await tick(19);
  assert.equal(vivo.leituras, 1, "the timer did not fire early");
  await tick(1);
  assert.equal(vivo.leituras, 2);
  await tick(20);
  assert.equal(vivo.leituras, 3);
  assert.equal(notices.length, 1, "identical data produced no duplicate notice");

  const target = fonte.pedacos.threads.find((x) => x.parentesco !== "subagente" && !x.encerrada && x.modelo !== "claude-opus-5-5");
  const before = target.modelo;
  target.modelo = "claude-opus-5-5";
  await tick(20);
  assert.equal(vivo.leituras, 4);
  assert.equal(notices.length, 2);
  assert.deepEqual(notices[1].mudancas.find((m) => m.id === target.id).troca, { de: before, para: "claude-opus-5-5" });

  leave();
  await tick(90);
  assert.equal(vivo.leituras, 4, "polling stopped with the last viewer");
});

test("o fluxo de eventos entrega o mundo inteiro a quem chega e depois só as mudanças", async (t) => {
  const { porta, fonte, vivo } = await subir(t, { intervaloMs: 20 });
  const recebidos = [];
  await new Promise((ok, falha) => {
    const req = request({ host: "127.0.0.1", port: porta, path: "/eventos" }, (res) => {
      assert.match(res.headers["content-type"], /text\/event-stream/);
      let resto = "";
      res.on("data", (p) => {
        resto += p;
        for (let fim; (fim = resto.indexOf("\n\n")) >= 0; resto = resto.slice(fim + 2)) {
          const bloco = resto.slice(0, fim);
          recebidos.push({ nome: bloco.match(/^event: (.*)$/m)[1], dados: JSON.parse(bloco.match(/^data: (.*)$/m)[1]) });
          if (recebidos.length === 1) fonte.pedacos.threads.find((x) => x.parentesco !== "subagente" && x.situacao === "trabalhando" && !fonte.pedacos.pedidos.some((p) => p.thread === x.id)).situacao = "erro";
          if (recebidos.length === 2) {
            req.destroy();
            ok();
          }
        }
      });
    });
    req.on("error", (e) => (recebidos.length === 2 ? ok() : falha(e))).end();
  });
  assert.deepEqual(recebidos[0].dados.mudancas, [{ tipo: "tudo" }]);
  assert.ok(recebidos[0].dados.mundo.salas.length > 0);
  assert.ok(recebidos[1].dados.mudancas.some((m) => m.tipo === "sala" && m.campos?.includes("estado")));
  await espera(60);
  assert.equal(vivo.ouvintes, 0, "conexão fechada sai da roda");
});

test("um nome a mais no endereço só entra quando foi pedido, e o servidor continua em 127.0.0.1", async (t) => {
  const { porta, servidor } = await subir(t, { aceitar: ["Campus.Rede-Privada.exemplo"] });
  assert.equal(servidor.address().address, "127.0.0.1");
  assert.equal((await pedir(porta, "/mundo", { host: "campus.rede-privada.exemplo" })).status, 200);
  assert.equal((await pedir(porta, "/mundo", { host: "outro.rede-privada.exemplo" })).status, 421);
  assert.equal((await pedir(porta, "/mundo", { host: "campus.rede-privada.exemplo.invasor.exemplo" })).status, 421);
});

test("endereço malformado é recusado e o servidor continua de pé", async (t) => {
  const { porta } = await subir(t);
  for (const caminho of ["/%E0%A4%A", "/%", "/nucleo/%ZZ"]) assert.equal((await pedir(porta, caminho)).status, 400, caminho);
  assert.equal((await pedir(porta, "/mundo")).status, 200, "depois do pedido ruim o servidor ainda responde");
});

test("do pacote de conteúdo só saem os módulos que a página importa", async (t) => {
  const { porta } = await subir(t);
  assert.equal((await pedir(porta, "/base/kit.js")).status, 200);
  assert.equal((await pedir(porta, "/pacote/estilo.js")).status, 200);
  for (const caminho of ["/prova/capturar.mjs", "/prova/quebras.mjs", "/base/dados-falsos.json", "/prova/README.md"]) assert.notEqual((await pedir(porta, caminho)).status, 200, caminho);
});

test("/mundo sem ninguém olhando não entrega mundo velho: passado o intervalo, lê de novo", async (t) => {
  let agora = AGORA;
  const { vivo, porta } = await subir(t, { relogio: () => agora, intervaloMs: 10_000 });
  await pedir(porta, "/mundo");
  assert.equal(vivo.leituras, 1);
  agora += 3_000;
  await pedir(porta, "/mundo");
  assert.equal(vivo.leituras, 1, "dentro do intervalo vale a leitura que já existe");
  agora += 8_000;
  await pedir(porta, "/mundo");
  assert.equal(vivo.leituras, 2, "passado o intervalo, quem chega provoca uma leitura nova");
});

// --- A tela do computador (rota /tela/<sala>). Acréscimo da rodada da tela; o grosso está em testes/tela.test.js.
import { telaDemo } from "../adaptadores/demo/tela.js";

test("a rota da tela só existe com a função de tela, só abre sala do mundo e responde JSON", async (t) => {
  const sem = await subir(t);
  const salaQualquer = JSON.parse((await pedir(sem.porta, "/mundo")).corpo).salas[0].id;
  assert.equal((await pedir(sem.porta, `/tela/${salaQualquer}`)).status, 404, "sem função de tela, nada de tela");

  const { fonte, adaptadores } = adaptadoresDemo({ forma: "pequena", agora: AGORA });
  const vivo = criarMundoVivo({ adaptadores, fonte, livro: criarLivro(), modo: "demo" });
  let leituras = 0;
  const { abrir, fechar } = criarServidor({ vivo, porta: 0, tela: async (sala, mundo) => (leituras++, telaDemo(sala, { agora: mundo.agora })) });
  const porta = await abrir();
  t.after(fechar);
  const mundo = JSON.parse((await pedir(porta, "/mundo")).corpo);
  const r = await pedir(porta, `/tela/${mundo.salas[0].id}`);
  assert.equal(r.status, 200);
  assert.match(r.cabecalhos["content-type"], /^application\/json/);
  assert.equal(r.cabecalhos["access-control-allow-origin"], undefined);
  const tela = JSON.parse(r.corpo);
  assert.equal(tela.sala.id, mundo.salas[0].id);
  assert.equal(tela.nivel, "conteudo");
  await pedir(porta, `/tela/${mundo.salas[0].id}`);
  assert.equal(leituras, 1, "a segunda chamada em menos de 3 s não lê de novo");
  const subagente = fonte.pedacos.threads.find((x) => x.parentesco === "subagente").id;
  for (const id of [subagente, "chat-999", "x%2Fy", "%00"]) assert.equal((await pedir(porta, `/tela/${id}`)).status, 404, id);
  assert.equal((await pedir(porta, `/tela/${mundo.salas[0].id}`, { metodo: "POST" })).status, 405);
  assert.equal(leituras, 1);
});

test("as respostas de erro saem em inglês, como a interface", async (t) => {
  const { porta } = await subir(t);
  assert.equal((await pedir(porta, "/mundo", { host: "campus.exemplo.com" })).corpo, "address not accepted");
  assert.equal((await pedir(porta, "/mundo", { metodo: "POST" })).corpo, "read only");
  assert.equal((await pedir(porta, "/nao-existe")).corpo, "not found");
  assert.equal((await pedir(porta, "/%E0%A4%A")).corpo, "malformed address");
});

test("páginas e módulos de prova só saem quando quem sobe o servidor pede; o Campus de verdade não pede", async (t) => {
  const DE_PROVA = ["/tela-prova.html", "/tela-prova.js", "/prova-recorte.js", "/prova-ordem.js"];
  const comProvas = await subir(t);
  for (const c of DE_PROVA) assert.equal((await pedir(comProvas.porta, c)).status, 200, c);
  const semProvas = await subir(t, { provas: false });
  for (const c of DE_PROVA) assert.equal((await pedir(semProvas.porta, c)).status, 404, c);
  // O mesmo arquivo por outra grafia do caminho.
  for (const c of ["/%2ftela-prova.html", "/%2Fprova-recorte.js", "/.%2fprova-ordem.js", "/x/..%2ftela-prova.html", "/%2e/tela-prova.html"]) assert.equal((await pedir(semProvas.porta, c)).status, 404, c);
  for (const c of ["/", "/app.js", "/tela.js", "/base/kit.js"]) assert.equal((await pedir(semProvas.porta, c)).status, 200, c);
  // O ponto de entrada de verdade, em demonstração e numa porta livre.
  const { spawn } = await import("node:child_process");
  const processo = spawn(process.execPath, ["servidor/campus.mjs", "--demo=pequena", "--porta", "0"], { cwd: new URL("..", import.meta.url), stdio: ["ignore", "pipe", "inherit"] });
  t.after(() => processo.kill());
  const porta = await new Promise((ok, falha) => {
    let dito = "";
    processo.stdout.on("data", (d) => {
      dito += d;
      const m = dito.match(/127\.0\.0\.1:(\d+)\//);
      if (m) ok(Number(m[1]));
    });
    processo.on("exit", () => falha(new Error(`o Campus saiu sem dizer a porta: ${dito}`)));
  });
  assert.equal((await pedir(porta, "/")).status, 200);
  for (const c of DE_PROVA) assert.equal((await pedir(porta, c)).status, 404, c);
});

// Marco 4: a sala arquivada fica no mundo (salas[] com arquivada: true), mas não está no andar: a tela dela não abre.
test("a tela de uma sala do arquivo responde 404", async (t) => {
  const { fonte, adaptadores } = adaptadoresDemo({ forma: "real", agora: AGORA });
  const vivo = criarMundoVivo({ adaptadores, fonte, livro: criarLivro(), modo: "demo" });
  let leituras = 0;
  const { abrir, fechar } = criarServidor({ vivo, porta: 0, tela: async (sala, mundo) => (leituras++, telaDemo(sala, { agora: mundo.agora })) });
  const porta = await abrir();
  t.after(fechar);
  const mundo = JSON.parse((await pedir(porta, "/mundo")).corpo);
  const arquivada = mundo.salas.find((s) => s.arquivada);
  assert.ok(arquivada, "a forma real tem sala no arquivo");
  assert.equal((await pedir(porta, `/tela/${encodeURIComponent(arquivada.id)}`)).status, 404);
  assert.equal(leituras, 0, "nem chega a ler");
  assert.equal((await pedir(porta, `/tela/${mundo.salas.find((s) => !s.arquivada).id}`)).status, 200);
});

test("uma falha geral avisa uma vez e a primeira leitura boa chega mesmo sem mudança no mundo", async (t) => {
  let falhar = false;
  const livro = criarLivro();
  livro.gravar = () => { if (falhar) throw new Error("disk unavailable"); };
  const { vivo } = await subir(t, { livro, intervaloMs: 60000 });
  const antes = await vivo.atualizar();
  const avisos = [];
  const sair = vivo.ouvir((n) => avisos.push(n), () => avisos.push("fora"));
  t.after(sair);
  falhar = true;
  await assert.rejects(vivo.atualizar(), /disk unavailable/);
  await assert.rejects(vivo.atualizar(), /disk unavailable/);
  assert.equal(vivo.emFalha, true);
  assert.equal(vivo.mundo, antes);
  assert.deepEqual(avisos, ["fora"]);
  falhar = false;
  const depois = await vivo.atualizar();
  await vivo.atualizar();
  assert.equal(vivo.emFalha, false);
  assert.deepEqual(avisos, ["fora", { mundo: depois, mudancas: [] }]);
});

test("o sinal da conexão não aciona a fonte, nem envia um mundo parado outra vez", async (t) => {
  const { fonte, adaptadores } = adaptadoresDemo({ forma: "pequena", agora: AGORA });
  const vivo = criarMundoVivo({ adaptadores, fonte, livro: criarLivro(), intervaloMs: 60000, modo: "demo" });
  const { abrir, fechar } = criarServidor({ vivo, porta: 0, sinalMs: 25 });
  const porta = await abrir();
  t.after(fechar);
  const res = await fetch(`http://127.0.0.1:${porta}/eventos`);
  const leitor = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let texto = "";
  while (!texto.includes("event: mundo") || texto.split("event: sinal").length < 3) {
    const { value, done } = await leitor.read();
    assert.ok(!done);
    texto += value;
  }
  await leitor.cancel();
  assert.equal(texto.split("event: mundo").length, 2);
  assert.ok(texto.includes("event: sinal\ndata: null\n\n"));
  assert.equal(vivo.leituras, 1);
  await espera(60);
  assert.equal(vivo.ouvintes, 0);
});
