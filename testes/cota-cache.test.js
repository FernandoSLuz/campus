// Optional local T3 usage adapter (~/.t3/caches).
// lista positiva de campos, zero vazamento de e-mail/workspace/displayName, todos os cinco estados,
// segurança de caminho (symlink para fora, subpastas, >1 MB), integração com o mundo e flags da CLI.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { ler, partida } from "../adaptadores/contrato.js";
import { criarAdaptadorCotaCache, estadoDoCache, extrairDoCache, lerCacheT3, MOTIVOS_CACHE, TETO_DE_BYTES } from "../adaptadores/t3/cota-cache.js";
import { compor, diferenca, validar } from "../nucleo/mundo.js";
import { criarLivro } from "../nucleo/registro.js";
import { lista, motivoSemLeitura, provedorEmTexto } from "../nucleo/texto.js";
import { argumentos } from "../servidor/campus.mjs";

const AGORA = Date.UTC(2026, 11, 11, 15, 0, 0);
const HORA = 3600 * 1000;
const iso = (t) => new Date(t).toISOString();

function pastaTemp(t, prefixo = "campus-cache-") {
  const dir = mkdtempSync(join(tmpdir(), prefixo));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

const SEGREDOS_SINTETICOS = [
  "alice.exemplo@dominio.invalid",
  "ws_segredo_998877",
  "claude_conta_privada_xyz",
  "demo-group",
  "fake-test-key",
  "mensagem interna com caminho /home/ninguem",
];

function brutoComSegredos(extra = {}) {
  return {
    instanceId: "alfa",
    displayName: "claude_conta_privada_xyz",
    enabled: true,
    installed: true,
    status: "ready",
    auth: {
      status: "authenticated",
      email: "alice.exemplo@dominio.invalid",
      workspaceId: "ws_segredo_998877",
      type: "Subscription",
      label: "Private Label",
    },
    continuation: { groupKey: "demo-group" },
    message: "mensagem interna com caminho /home/ninguem",
    skills: [{ name: "skill-x", path: "/home/ninguem/fake-test-key" }],
    usageLimits: {
      checkedAt: iso(AGORA),
      windows: [
        { id: "five_hour", kind: "session", label: "Session", usedPercent: 24.6, resetsAt: iso(AGORA + 3 * HORA), windowDurationMins: 300 },
        { id: "seven_day", kind: "weekly", label: "Weekly", usedPercent: 83.2, resetsAt: iso(AGORA + 48 * HORA), windowDurationMins: 10080 },
      ],
      resetCredits: { availableCount: 2, nextCreditId: "cred-privado-nao-sair" },
    },
    ...extra,
  };
}

test("lista positiva de campos: extrai só estado, janelas e créditos, sem nenhum e-mail, workspaceId ou displayName", () => {
  const item = extrairDoCache(brutoComSegredos());
  assert.deepEqual(item, {
    conta: "alfa",
    rotulo: null,
    provedor: "alfa",
    estado: "pronto",
    janelas: [
      { id: "five_hour", tipo: "sessao", rotulo: "Session", usado: 24.6 / 100, voltaEm: AGORA + 3 * HORA },
      { id: "seven_day", tipo: "semana", rotulo: "Weekly", usado: 83.2 / 100, voltaEm: AGORA + 48 * HORA },
    ],
    creditos: 2,
  });

  const mundo = compor(
    { provedores: [{ id: "alfa", nome: "Alfa", modelos: [{ id: "m1", nome: "M1", niveis: [] }] }], cotas: [item] },
    { livro: criarLivro(), agora: AGORA },
  );
  assert.deepEqual(validar(mundo), []);
  const serializado = JSON.stringify({ item, mundo, lista: lista(mundo) });
  for (const s of [...SEGREDOS_SINTETICOS, "cred-privado-nao-sair", "checkedAt", "windowDurationMins"]) {
    assert.equal(serializado.includes(s), false, `campo fora da lista positiva vazou: ${s}`);
  }
});

test("contraprova de vazamento: uma saída sem filtragem dispara a verificação de lista positiva", () => {
  const vazado = JSON.stringify({ ...extrairDoCache(brutoComSegredos()), rotulo: brutoComSegredos().auth.email });
  assert.equal(SEGREDOS_SINTETICOS.some((s) => vazado.includes(s)), true);
});

test("mapeamento dos cinco estados neutros a partir de enabled, installed, status e auth.status", () => {
  assert.equal(estadoDoCache({ enabled: false, installed: true, status: "ready", authStatus: "authenticated" }), "desligado");
  assert.equal(estadoDoCache({ enabled: true, installed: false, status: "disabled", authStatus: "unknown" }), "desligado");
  assert.equal(estadoDoCache({ enabled: true, installed: false, status: "warning", authStatus: "unknown" }), "ausente");
  assert.equal(estadoDoCache({ enabled: true, installed: true, status: "warning", authStatus: "unauthenticated" }), "deslogado");
  assert.equal(estadoDoCache({ enabled: true, installed: true, status: "ready", authStatus: "expired" }), "deslogado");
  assert.equal(estadoDoCache({ enabled: true, installed: true, status: "warning", authStatus: "unknown" }), "aviso");
  assert.equal(estadoDoCache({ enabled: true, installed: true, status: "error", authStatus: "authenticated" }), "aviso");
  assert.equal(estadoDoCache({ enabled: true, installed: true, status: "ready", authStatus: "unknown" }), "pronto");
  assert.equal(estadoDoCache({ enabled: true, installed: true, status: "ready", authStatus: "authenticated" }), "pronto");
  assert.equal(estadoDoCache({ enabled: null, installed: null, status: null, authStatus: null }), null);
});

test("leitura da pasta: pula não-provedores, subpastas, symlinks para fora, arquivos > 1 MB e JSON quebrado", async (t) => {
  const pai = pastaTemp(t);
  const caches = join(pai, "caches");
  mkdirSync(join(caches, "subpasta"), { recursive: true });

  // Fora da pasta (alvo de symlink bloqueado).
  const fora = join(pai, "fora.json");
  writeFileSync(fora, JSON.stringify(brutoComSegredos({ instanceId: "vazado" })));
  symlinkSync(fora, join(caches, "fora.json"));

  // Arquivo dentro de subpasta (ignorado: nunca entra em subpastas).
  writeFileSync(join(caches, "subpasta", "interno.json"), JSON.stringify(brutoComSegredos({ instanceId: "sub" })));

  symlinkSync(join(caches, "subpasta", "interno.json"), join(caches, "atalho.json"));
  // Não-provedor (como acp-model-options-*.json), JSON quebrado e arquivo acima de 1 MB.
  writeFileSync(join(caches, "acp-model-options-123.json"), JSON.stringify({ version: "0.0.1", models: {} }));
  writeFileSync(join(caches, "quebrado.json"), "{nao-e-json");
  writeFileSync(join(caches, "enorme.json"), JSON.stringify({ instanceId: "enorme", enabled: true, status: "ready", lixo: "x".repeat(TETO_DE_BYTES + 10) }));

  // Provedores válidos: um pronto com cota, um desligado sem cota, um em aviso sem cota, um órfão não anunciado.
  writeFileSync(join(caches, "alfa.json"), JSON.stringify(brutoComSegredos({ instanceId: "alfa" })));
  writeFileSync(join(caches, "beta.json"), JSON.stringify({ instanceId: "beta", enabled: false, installed: false, status: "disabled", auth: { status: "unknown" } }));
  writeFileSync(join(caches, "gama.json"), JSON.stringify({ instanceId: "gama", enabled: true, installed: true, status: "warning", auth: { status: "unknown" } }));
  writeFileSync(join(caches, "orfao.json"), JSON.stringify({ instanceId: "orfao", enabled: false, installed: false, status: "disabled" }));

  const { cotas } = await lerCacheT3(caches);
  assert.deepEqual(cotas.map((c) => c.provedor), ["alfa", "beta", "gama", "orfao"]);

  // Na segunda leva do contrato, filtra pelo conjunto de provedores anunciados (orfao não vira genérico).
  const adaptadorProvedores = {
    id: "provedores",
    async sondar() { return { ok: true }; },
    async ler() {
      return {
        provedores: [
          { id: "alfa", nome: "Alfa", modelos: [{ id: "m1", nome: "M1", niveis: [] }] },
          { id: "beta", nome: "Beta", modelos: [] },
          { id: "gama", nome: "Gama", modelos: [] },
        ],
      };
    },
  };
  const adaptadorCache = criarAdaptadorCotaCache({ pasta: caches, relogio: () => AGORA });
  const adaptadores = [adaptadorProvedores, adaptadorCache];
  const fontes = await partida(adaptadores, {});
  assert.deepEqual(fontes, [{ id: "provedores", estado: "ok" }, { id: "cota", estado: "ok" }]);
  const lido = await ler(adaptadores, {}, fontes, { agora: AGORA });
  const mundo = compor(lido.pedacos, { livro: criarLivro(), agora: AGORA, fontes: lido.fontes });
  assert.deepEqual(validar(mundo), []);
  assert.deepEqual(mundo.genericos, [], "cache antigo de provedor não anunciado não cria genérico");

  const porId = Object.fromEntries(mundo.provedores.map((p) => [p.id, p]));
  assert.equal(porId.alfa.estado, "pronto");
  assert.equal(porId.alfa.cota.usado, 83.2 / 100);
  assert.equal(porId.alfa.cota.creditos, 2);
  assert.equal(porId.beta.estado, "desligado");
  assert.equal(porId.beta.cota, null);
  assert.equal(porId.gama.estado, "aviso");
  assert.equal(porId.gama.cota, null);

  assert.equal(provedorEmTexto(porId.beta, AGORA).texto, "Beta · turned off · usage not reported");
  assert.equal(provedorEmTexto(porId.gama, AGORA).texto, "Gama · needs attention · usage not reported");

  // Transição de estado no cache gera mudança de provedor em `diferenca`.
  writeFileSync(join(caches, "gama.json"), JSON.stringify({ instanceId: "gama", enabled: true, installed: true, status: "ready", auth: { status: "unauthenticated" } }));
  const adaptadorCache2 = criarAdaptadorCotaCache({ pasta: caches, relogio: () => AGORA });
  const lido2 = await ler([adaptadorProvedores, adaptadorCache2], {}, await partida([adaptadorProvedores, adaptadorCache2], {}), { agora: AGORA });
  const mundo2 = compor(lido2.pedacos, { livro: criarLivro(), agora: AGORA, fontes: lido2.fontes });
  assert.equal(mundo2.provedores.find((p) => p.id === "gama").estado, "deslogado");
  assert.deepEqual(diferenca(mundo, mundo2), [{ tipo: "provedor", id: "gama", o: "mudou", campos: ["estado"] }]);
});

test("pasta ausente ou sem provedores: fica em obras com motivo limpo e não derruba o mundo", async (t) => {
  const vazia = pastaTemp(t);
  const faltando = join(vazia, "nao-existe");

  const a1 = criarAdaptadorCotaCache({ pasta: faltando, relogio: () => AGORA });
  assert.deepEqual(await a1.sondar(), { ok: false, motivo: MOTIVOS_CACHE.ausente });

  const a2 = criarAdaptadorCotaCache({ pasta: vazia, relogio: () => AGORA });
  assert.deepEqual(await a2.sondar(), { ok: false, motivo: MOTIVOS_CACHE.vazio });

  // Como usa id "cota", se o T3 cair e o cache estiver de pé, continua "sem leitura".
  const fontes = [{ id: "threads", estado: "em-obras", motivo: "session expired" }, { id: "cota", estado: "ok" }];
  assert.equal(motivoSemLeitura({ fontes }), "session expired");
});

test("CLI: desligado por padrão, aceita --usage-cache / --cota-cache / env e recusa conflito com --usage ou --demo", () => {
  assert.equal(argumentos([], {}).cotaCache, false, "desligado por padrão para quem instala");
  assert.equal(argumentos(["--usage-cache"], {}).cotaCache, true);
  assert.equal(argumentos(["--cota-cache"], {}).cotaCache, true);
  assert.equal(argumentos([], { T3_CAMPUS_USAGE_CACHE: "1" }).cotaCache, true);
  assert.equal(argumentos([], { T3_CAMPUS_USAGE_CACHE: "0" }).cotaCache, false);
  assert.throws(() => argumentos(["--usage", "/tmp/cota.json", "--usage-cache"], {}), /cannot be used together/);
  assert.throws(() => argumentos(["--demo", "--usage-cache"], {}), /cannot be used together/);
  assert.throws(() => argumentos(["--usage", `${process.env.HOME}/.t3/caches/codex.json`], {}), /~\/\.t3/);
});

test("a cota acompanha a próxima leitura do mundo mesmo antes do minuto, sem vazar dados da conta anterior", async (t) => {
  const pasta = pastaTemp(t);
  const caminho = join(pasta, "provedor.json");
  const troca = join(pasta, ".troca");
  const gravar = (destino, valor) => {
    writeFileSync(destino, JSON.stringify({ instanceId: "p", usageLimits: { windows: [{ usedPercent: valor }] } }));
    utimesSync(destino, new Date(AGORA), new Date(AGORA)); // mesmo tamanho e mesma modificação
  };
  let tempo = AGORA;
  const a = criarAdaptadorCotaCache({ pasta, relogio: () => tempo });
  gravar(caminho, 31);
  assert.equal((await a.ler()).cotas[0].janelas[0].usado, .31);
  tempo += 10_000;
  gravar(troca, 45);
  renameSync(troca, caminho);
  const [um, dois] = await Promise.all([a.ler(), a.ler()]);
  assert.equal(um.cotas[0].janelas[0].usado, .45);
  assert.deepEqual(um, dois);
  assert.equal(a.emCurso, null);
  tempo += 10_000;
  writeFileSync(caminho, JSON.stringify({ instanceId: "p", auth: { status: "signed_out" } }));
  const saida = (await a.ler()).cotas[0];
  assert.equal(saida.estado, "deslogado");
  assert.deepEqual(saida.janelas, []);
  tempo += 10_000;
  rmSync(caminho);
  assert.deepEqual(await a.sondar(), { ok: false, motivo: MOTIVOS_CACHE.vazio });
  gravar(caminho, 11);
  assert.equal((await a.ler()).cotas[0].janelas[0].usado, .11);
});

test("o cache se recupera de JSON incompleto e descarta um arquivo substituído por link", async (t) => {
  const pasta = pastaTemp(t);
  const caminho = join(pasta, "a.json");
  const outro = join(pastaTemp(t), "outro.json");
  writeFileSync(caminho, "{");
  writeFileSync(outro, JSON.stringify({ instanceId: "externo" }));
  writeFileSync(join(pasta, "b.json"), JSON.stringify({ instanceId: "b" }));
  const a = criarAdaptadorCotaCache({ pasta, relogio: () => AGORA });
  const nomes = async () => (await a.ler()).cotas.map(c => c.provedor);
  assert.deepEqual(await nomes(), ["b"]);
  writeFileSync(caminho, JSON.stringify({ instanceId: "a" }));
  assert.deepEqual(await nomes(), ["a", "b"]);
  rmSync(caminho);
  symlinkSync(outro, caminho);
  assert.deepEqual(await nomes(), ["b"]);
});
