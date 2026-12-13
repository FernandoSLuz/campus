import assert from "node:assert/strict";
import test from "node:test";

import { BAIAS_POR_SALA, baiasNoLivro, compor } from "../nucleo/mundo.js";
import { criarLivro } from "../nucleo/registro.js";
import { TETO_DE_BAIAS, andarEmFoco, baiasDaSala, coresDosModelos, LETRAS_INTEIRAS_DE_LONGE, LETRAS_VISTAS_DE_LONGE, aVista, dadosDoAndar, entradasESaidas, larguraEmLetras, letrasDe, nomesDeLonge, reservasDeLonge, nomesDistintos, planoDeLonge } from "../pagina/mundo-para-cena.js";
import { cortarParaCaber } from "../pacotes/escritorio-facetado/placas.js";

const AGORA = Date.UTC(2026, 0, 15, 15, 0, 0);
const HORA = 3600 * 1000;
const base = (threads) => ({
  ambientes: [{ id: "a1", nome: "Ambiente", local: true }],
  projetos: [{ id: "p1", ambiente: "a1", nome: "Projeto" }],
  provedores: [{ id: "x", nome: "X", modelos: [{ id: "m1", nome: "Um", niveis: [] }, { id: "m2", nome: "Dois", niveis: [] }] }],
  threads,
});
const th = (id, mais = {}) => ({ id, projeto: "p1", nome: `Conversa ${id}`, situacao: "trabalhando", encerrada: false, provedor: "x", modelo: "m1", parentesco: null, atualizadaEm: new Date(AGORA - HORA).toISOString(), ...mais });
const sub = (id, pai = "t1", mais = {}) => th(id, { parentesco: "subagente", pai, nome: `Sub ${id}`, ...mais });
const baias = (mundo, sala = "t1") => Object.fromEntries(mundo.salas.find((s) => s.id === sala).estagiarios.map((e) => [e.id, e.baia]));

test("a baia do subagente vem do livro: fica a mesma enquanto ele trabalha e solta quando ele sai", () => {
  const livro = criarLivro();
  const um = compor(base([th("t1"), sub("s1"), sub("s2"), sub("s3")]), { livro, agora: AGORA });
  assert.deepEqual(baias(um), { s1: 0, s2: 1, s3: 2 });
  // s2 termina; s4 chega: a baia de s2 ficou livre e s1 e s3 não mudam de lugar.
  const dois = compor(base([th("t1"), sub("s1"), sub("s2", "t1", { situacao: "concluido" }), sub("s3"), sub("s4")]), { livro, agora: AGORA });
  assert.deepEqual(baias(dois), { s1: 0, s3: 2, s4: 1 });
  // A sala sai do andar: as baias dela esvaziam. Quando volta, começa do zero.
  compor(base([th("t9")]), { livro, agora: AGORA });
  assert.equal(livro.exportar().grupos["baia:t1"], undefined);
  const volta = compor(base([th("t1"), sub("s4")]), { livro, agora: AGORA });
  assert.deepEqual(baias(volta), { s4: 0 });
});

test("entradas e saídas: só entre mundos seguidos, só em sala que existe nos dois", () => {
  const livro = criarLivro();
  const a = compor(base([th("t1"), th("t2"), sub("s1"), sub("s2")]), { livro, agora: AGORA });
  assert.deepEqual(entradasESaidas(null, a), [], "primeiro mundo: ninguém entra andando");
  assert.deepEqual(entradasESaidas(a, a), []);
  const b = compor(base([th("t1"), th("t3"), sub("s2"), sub("s5"), sub("s6", "t3")]), { livro, agora: AGORA });
  const eventos = entradasESaidas(a, b).map((e) => [e.tipo, e.sala, e.id, e.nome, e.baia]);
  assert.deepEqual(eventos, [["entrou", "t1", "s5", "Sub s5", 0], ["saiu", "t1", "s1", "Sub s1", 0]]);
});

test("mais subagentes que baias: o andar mostra as baias e o resto vira número", () => {
  const subs = Array.from({ length: TETO_DE_BAIAS + 3 }, (_, i) => sub(`s${i}`));
  const mundo = compor(base([th("t1"), ...subs]), { livro: criarLivro(), agora: AGORA });
  const sala = dadosDoAndar(mundo, andarEmFoco(mundo)).salas.find((s) => s.id === "t1");
  assert.equal(sala.baias.length, TETO_DE_BAIAS);
  assert.equal(sala.mais, 3);
  assert.deepEqual(sala.baias.map((b) => b.baia), Array.from({ length: TETO_DE_BAIAS }, (_, i) => i));
});

test("quatro baias por sala; a página desenha a vaga que o servidor deu e não escolhe nada", () => {
  assert.equal(TETO_DE_BAIAS, 4);
  assert.equal(TETO_DE_BAIAS, BAIAS_POR_SALA);
  const e = (id, baia) => ({ id, nome: id, estado: "trabalhando", baia });
  const desenho = (r) => r.baias.map((b) => [b.id, b.baia]);
  // Vaga do teto para cima é o "+N", mesmo com baia vazia ao lado: quem passa alguém para a baia que vagou é o servidor.
  const comVazia = baiasDaSala([e("a", 0), e("d", 5), e("c", 4), e("b", 3)]);
  assert.deepEqual([desenho(comVazia), comVazia.mais], [[["a", 0], ["b", 3]], 2]);
  const cheio = baiasDaSala([0, 1, 2, 3, 4, 5].map((k) => e(`s${k}`, k)));
  assert.deepEqual([cheio.baias.map((b) => b.baia), cheio.mais], [[0, 1, 2, 3], 2]);
  // A ordem em que os subagentes vêm não muda o desenho.
  assert.deepEqual(desenho(baiasDaSala([e("b", 3), e("c", 4), e("a", 0), e("d", 5)])), desenho(comVazia));
});

test("a baia fica escrita no livro: ninguém troca de baia, quem está fora herda a que vagou, e recarregar não muda nada", () => {
  const livro = criarLivro();
  const ler = (...ids) => {
    const mundo = compor(base([th("t1"), ...ids.map((id) => sub(id))]), { livro, agora: AGORA });
    const sala = dadosDoAndar(mundo, andarEmFoco(mundo)).salas.find((x) => x.id === "t1");
    // Outra página (ou a mesma, recarregada) recebe o mesmo mundo e desenha igual: a conta não tem memória.
    assert.deepEqual(dadosDoAndar(structuredClone(mundo), andarEmFoco(mundo)).salas.find((x) => x.id === "t1").baias, sala.baias);
    return [Object.fromEntries(sala.baias.map((b) => [b.id, b.baia])), sala.mais];
  };
  assert.deepEqual(ler("a", "b", "c", "d", "e"), [{ a: 0, b: 1, c: 2, d: 3 }, 1]);
  // B sai: E, que estava fora das baias, herda a baia 1.
  assert.deepEqual(ler("a", "c", "d", "e"), [{ a: 0, e: 1, c: 2, d: 3 }, 0]);
  // F chega com as baias cheias: fica no "+N" e ninguém se mexe.
  assert.deepEqual(ler("a", "c", "d", "e", "f"), [{ a: 0, e: 1, c: 2, d: 3 }, 1]);
  // A sai: F herda a baia 0.
  assert.deepEqual(ler("c", "d", "e", "f"), [{ f: 0, e: 1, c: 2, d: 3 }, 0]);
  // E sai: F continua na 0, e a baia 1 fica vazia até alguém chegar.
  assert.deepEqual(ler("c", "d", "f"), [{ f: 0, c: 2, d: 3 }, 0]);
  assert.deepEqual(ler("c", "d", "f", "g"), [{ f: 0, g: 1, c: 2, d: 3 }, 0]);
  // Na mesma leitura sai um e chegam dois: quem já esperava fora tem a vez antes de quem chega.
  assert.deepEqual(ler("c", "d", "f", "g", "h"), [{ f: 0, g: 1, c: 2, d: 3 }, 1]);
  assert.deepEqual(ler("d", "f", "g", "h", "a", "b"), [{ f: 0, g: 1, h: 2, d: 3 }, 2]);
  // O livro gravado e lido de novo (o serviço reiniciou) dá as mesmas baias.
  const relido = criarLivro(JSON.parse(JSON.stringify(livro.exportar())));
  assert.deepEqual([...baiasNoLivro(relido, "t1", ["d", "f", "g", "h", "a", "b"])].sort(), [...baiasNoLivro(livro, "t1", ["d", "f", "g", "h", "a", "b"])].sort());
});

test("baias no livro, sorteio: quem fica ativo não perde nem troca de baia, e ninguém fica de fora ao lado de baia vazia", () => {
  let semente = 20261210;
  const sorte = (n) => ((semente = (semente * 1664525 + 1013904223) >>> 0), semente % n);
  const POOL = Array.from({ length: 9 }, (_, i) => `s${i}`);
  for (let sequencia = 0; sequencia < 500; sequencia++) {
    const livro = criarLivro();
    let antes = new Map();
    let ativos = new Set();
    for (let passo = 0; passo < 10; passo++) {
      // De 1 a 4 trocas por leitura, em ordem sorteada (a ordem em que os ids chegam não pode importar).
      for (let k = 1 + sorte(4); k > 0; k--) {
        const id = POOL[sorte(POOL.length)];
        if (!ativos.delete(id)) ativos.add(id);
      }
      const ids = [...ativos].sort(() => sorte(3) - 1);
      const vagas = baiasNoLivro(livro, "sala", ids);
      const onde = `sequência ${sequencia}, passo ${passo}: ${JSON.stringify([...vagas])}`;
      assert.deepEqual([...vagas.keys()].sort(), [...ativos].sort(), onde);
      assert.equal(new Set(vagas.values()).size, vagas.size, `duas pessoas na mesma vaga, ${onde}`);
      for (const [id, vaga] of vagas) {
        const era = antes.get(id);
        if (era !== undefined && era < BAIAS_POR_SALA) assert.equal(vaga, era, `${id} tinha a baia ${era} e foi para ${vaga}, ${onde}`);
        if (era !== undefined && era >= BAIAS_POR_SALA && vaga >= BAIAS_POR_SALA) assert.equal(vaga, era, `${id} mudou de vaga fora das baias, ${onde}`);
      }
      const livres = Array.from({ length: BAIAS_POR_SALA }, (_, i) => i).filter((i) => ![...vagas.values()].includes(i));
      if ([...vagas.values()].some((v) => v >= BAIAS_POR_SALA)) assert.deepEqual(livres, [], `gente fora das baias com baia vazia, ${onde}`);
      // Ler de novo sem mudança nenhuma (outra página, recarga) dá o mesmo.
      assert.deepEqual([...baiasNoLivro(livro, "sala", ids)].sort(), [...vagas].sort(), onde);
      antes = vagas;
    }
  }
});

test("nomes cortados que ficariam iguais ganham começo e fim; nomes iguais de verdade ficam iguais", () => {
  const nomes = ["Revisar o relatório de março", "Revisar o relatório de abril", "Curto", "Mesmo nome comprido demais", "Mesmo nome comprido demais"];
  const cortados = nomesDistintos(nomes, 14);
  assert.notEqual(cortados[0], cortados[1]);
  for (const c of cortados) assert.ok([...c].length <= 14, `passou do teto: ${c}`);
  assert.equal(cortados[2], "Curto");
  assert.equal(cortados[3], cortados[4]);
  assert.match(cortados[0], /março$/);
  assert.match(cortados[1], /abril$/);
});

/**
 * O que vale para qualquer lista de nomes: nomes diferentes nunca dão o mesmo texto de longe, iguais dão
 * o mesmo, e quem começa como outro sai em até 9 letras (larga conta por duas) e marcado para a placa
 * mostrar inteiro. Nenhum texto termina no meio de uma letra (meio emoji, acento sem a letra).
 */
function conferirNomesDeLonge(nomes) {
  const plano = planoDeLonge(nomes);
  const curtos = plano.map((p) => p.texto);
  assert.deepEqual(nomesDeLonge(nomes), curtos);
  // O nome é ele letra por letra (só nome igual leva a mesma placa); dois textos de longe se confundem
  // quando são iguais sem as marcas invisíveis (`aVista`), e isso não pode acontecer entre nomes diferentes.
  const limpo = (n) => String(n).normalize("NFC").replace(/\s+/g, " ").trim();
  // As letras do nome como a placa as conta: um emoji composto é uma letra só, e marca invisível solta não é letra.
  const letrasDoNome = (n) => letrasDe(letrasDe(limpo(n)).filter((l) => aVista(l) !== "").join("").replace(/\s+/g, " ").trim());
  const dono = new Map();
  nomes.forEach((n, i) => {
    const antes = dono.get(aVista(curtos[i]));
    assert.ok(antes === undefined || antes === limpo(n), `"${antes}" e "${limpo(n)}" dão o mesmo texto de longe: "${curtos[i]}" (${curtos.join(" | ")})`);
    dono.set(aVista(curtos[i]), limpo(n));
  });
  const porNome = new Map();
  nomes.forEach((n, i) => {
    const antes = porNome.get(limpo(n));
    assert.ok(antes === undefined || antes === curtos[i], `o nome "${limpo(n)}" deu dois textos: "${antes}" e "${curtos[i]}"`);
    porNome.set(limpo(n), curtos[i]);
  });
  const comeco = (n) => aVista(letrasDoNome(n).slice(0, LETRAS_VISTAS_DE_LONGE).join("")).toLowerCase();
  nomes.forEach((n, i) => {
    const parecidos = nomes.some((m) => limpo(m) !== limpo(n) && comeco(m) === comeco(n));
    if (parecidos) {
      assert.ok(larguraEmLetras(curtos[i]) <= LETRAS_INTEIRAS_DE_LONGE, `"${curtos[i]}" passa de ${LETRAS_INTEIRAS_DE_LONGE} letras`);
      assert.ok(plano[i].inteiro, `"${curtos[i]}" começa como outro e não foi marcado para sair inteiro`);
    }
    if (aVista(limpo(n)).replaceAll("…", "").trim()) assert.notEqual(curtos[i].replaceAll("…", ""), "", `"${limpo(n)}" virou só reticências`);
    if (!/…{2,}/.test(limpo(n))) assert.ok(!/…{2,}/.test(curtos[i]), `"${curtos[i]}" dobrou as reticências`);
    // Cada letra do texto curto é uma letra inteira do próprio nome, com as marcas que ela tem nele (ou
    // reticências, ou a marca de número): a placa de uma sala nunca mostra o emoji ou a bandeira de outra.
    const doNome = new Set(letrasDoNome(n));
    for (const l of letrasDe(curtos[i])) assert.ok(doNome.has(l) || /^[…·\d]$/.test(l), `"${curtos[i]}" tem "${l}", que não é letra inteira de "${limpo(n)}"`);
  });
  return curtos;
}

test("de longe, nomes que começam iguais mostram o trecho que os distingue, em até 9 letras", () => {
  assert.equal(LETRAS_VISTAS_DE_LONGE, 3);
  // A forma que apareceu com dados de verdade: um título é o começo do outro, e um terceiro só muda nas maiúsculas.
  assert.deepEqual(conferirNomesDeLonge(["AURORA Billing - Fixes", "AURORA Billing - Fixes It has been running for days", "Aurora · General cleanup", "Search", "Aurora · General cleanup"]),
    ["AUR…Fixes", "AUR…It h…", "Aur…Gene…", "Search", "Aur…Gene…"]);
  // Quem não se parece com ninguém fica com o começo, cortado no fim (a placa corta mais, pela largura).
  assert.deepEqual(conferirNomesDeLonge(["Spreadsheet importer", "Search"]), ["Spreadsheet…", "Search"]);
  // Separados no meio de uma palavra: o trecho começa no início dela.
  assert.deepEqual(conferirNomesDeLonge(["T3 · build · lint check", "T3 · build · list check"]), ["T3…lint…", "T3…list…"]);
  assert.deepEqual(conferirNomesDeLonge(["Review the March report", "Review the April report"]), ["Rev…Marc…", "Rev…Apri…"]);
  // Palavras que também começam iguais: as letras em volta do ponto onde se separam.
  assert.deepEqual(conferirNomesDeLonge(["Deploy service v1.2.0", "Deploy service v1.2.1"]), ["Dep…2.0", "Dep…2.1"]);
  // Separados já nas primeiras letras: o trecho repetiria o começo ("Log…Logi…"); quem o começo em 9 letras distingue fica com ele.
  assert.deepEqual(conferirNomesDeLonge(["Login route", "Log cleanup", "Login route 2"]), ["Login ro…", "Log clea…", "Log…2"]);
  assert.deepEqual(conferirNomesDeLonge(["Login route", "Logout"]), ["Login ro…", "Logout"]);
  // Nome curto inteiro; o próprio começo comum fica com o começo dele.
  assert.deepEqual(conferirNomesDeLonge(["Zorvex", "Zorvex · Fixes", "Database migration", "Database migration 2"]), ["Zorvex", "Zor…Fixes", "Database…", "Dat…2"]);
});

test("de longe, dois níveis levam a inicial do primeiro, e o que sobrar igual ganha número", () => {
  // Os casos da terceira conferência, com nomes inventados.
  assert.deepEqual(conferirNomesDeLonge(["App · frontend · build", "App · frontend · test", "App · frontend · deploy", "App · backend · build", "App · backend · test", "App · backend · deploy"]),
    ["App…f·bu…", "App…f·te…", "App…f·de…", "App…b·bu…", "App…b·te…", "App…b·de…"]);
  assert.deepEqual(conferirNomesDeLonge(["Zeta · api · auth", "Zeta · api · logs", "Zeta · ui · auth", "Zeta · ui · logs"]), ["Zet…a·au…", "Zet…a·lo…", "Zet…u·au…", "Zet…u·lo…"]);
  // Só o separador muda: não há trecho que distinga, e o segundo ganha número.
  assert.deepEqual(conferirNomesDeLonge(["ABC · alpha omega", "ABC - alpha omega", "ABC-foo long name", "ABC foo long name"]), ["ABC…alph…", "ABC…2·al…", "ABC…foo…", "ABC…2·foo"]);
  conferirNomesDeLonge(["ZORVEX Alpha task", "ZORVEX Beta task", "ZOR-1 Alpha task", "ZOR-1 Beta task", "Zorvex", "Zorvex · Fixes", "ZORVEX Orbit - Polish", "ZORVEX Orbit - Polish Weekly notes", "ZORVEX Weekly board", "T3 · build · lint check", "T3 · build · list check"]);
});

test("de longe, andares sorteados: nomes diferentes nunca dão o mesmo texto", () => {
  // Gerador com semente fixa: nomes montados de poucas palavras e separadores, para começarem e terminarem iguais.
  let semente = 20261210;
  const sorte = (n) => ((semente = (semente * 1664525 + 1013904223) >>> 0), semente % n);
  const PALAVRAS = ["App", "APP", "app", "Zorvex", "ZORVEX", "Zor", "build", "builder", "test", "tests", "deploy", "api", "ui", "v1.2.0", "v1.2.1", "2", "22", "a", "Alpha", "alpha", "Beta", "WWWW", "MMMMMMMM", "long name here", "x"];
  // Metade dos andares mistura letras largas, emoji (simples e composto), acento solto e pedaços só de pontuação.
  const ESTRANHAS = ["日本語", "日本", "中", "🚀", "🚀🔥", "👨‍👩‍👧‍👦", "ÆÆÆ", "ŒŒŒŒ", "W\u0302", "é", "e\u0301", "---", ".", "…", "한국어", "App", "Zorvex", "build", "2"];
  // Um terço: marcas invisíveis (soltas e coladas numa letra), o mesmo emoji com e sem seletor, bandeiras, teclas, reticências.
  const INVISIVEIS = ["App", "App\u200c", "App\u200d", "A\u00ADpp", "\u200b", "\u2060", "❤", "❤\uFE0F", "🇧🇷", "🇧🇷🇺🇸", "1\uFE0F\u20E3", "a…", "b…", "…", "foo", "bar", "alpha", "beta", "\uFEFF", "x\u200e"];
  const SEPARA = [" ", " · ", " - ", "-", ": ", "  ", "·"];
  // ANDARES_SORTEADOS=30000 alonga o sorteio (o padrão cabe na suíte).
  for (let andar = 0; andar < Number(process.env.ANDARES_SORTEADOS ?? 600); andar++) {
    const palavras = andar % 3 === 2 ? INVISIVEIS : andar % 2 ? ESTRANHAS : PALAVRAS;
    const nomes = Array.from({ length: 2 + sorte(23) }, () => Array.from({ length: 1 + sorte(5) }, () => palavras[sorte(palavras.length)]).reduce((s, p) => (s ? s + SEPARA[sorte(SEPARA.length)] + p : p), ""));
    conferirNomesDeLonge(nomes);
  }
});

test("de longe, letras largas contam por duas e emoji ou acento solto não são partidos", () => {
  // Os casos da quarta conferência.
  assert.deepEqual(conferirNomesDeLonge(["日本語日本語日本語", "日本語日本語日本中"]), ["日…本語", "日…本中"]);
  assert.deepEqual(conferirNomesDeLonge(["🚀🔥⚡🚀🔥⚡🚀🔥1", "🚀🔥⚡🚀🔥⚡🚀🔥2"]), ["🚀…🔥1", "🚀…🔥2"]);
  assert.deepEqual(conferirNomesDeLonge(["👨‍👩‍👧‍👦 Team · alpha", "👨‍👩‍👧‍👦 Team · beta"]), ["👨‍👩‍👧‍👦…alpha", "👨‍👩‍👧‍👦…beta"]);
  assert.deepEqual(conferirNomesDeLonge(["W\u0302W\u0302W\u0302 · alpha", "W\u0302W\u0302W\u0302 · beta"]), ["ŴŴŴ…alpha", "ŴŴŴ…beta"]);
  // A mesma letra escrita de dois jeitos (com acento junto ou solto) é o mesmo nome.
  assert.deepEqual(conferirNomesDeLonge(["Café · revisão final", "Cafe\u0301 · revisão final", "Café · outra"]), ["Caf…revi…", "Caf…revi…", "Caf…outra"]);
  // Só separadores: fica o começo, nunca só as reticências.
  assert.deepEqual(conferirNomesDeLonge(["----------", "--- --- ---", "---"]), ["--------…", "--- ---…", "---"]);
  // Só muda nas maiúsculas, ou é o começo comum: o número vai sozinho, sem pedaço do meio de uma palavra.
  assert.deepEqual(conferirNomesDeLonge(["Projeto muito comprido alfa", "Projeto muito comprido alfA"]), ["Projeto…", "Pro…2"]);
  // Separador solto antes das reticências sai.
  assert.deepEqual(conferirNomesDeLonge(["Vexara · fase A · deploy", "Vexara · fase B · deploy"]), ["Vex…A…", "Vex…B…"]);
  // Quem não começa como ninguém não precisa sair inteiro (a placa pode cortar pela largura).
  assert.deepEqual(planoDeLonge(["Spreadsheet importer", "Search", "Sea level"]).map((p) => p.inteiro), [false, true, true]);
});

test("de longe, marcas invisíveis não escondem quem começa igual, e cada placa mostra as letras do próprio nome", () => {
  // Os casos da quinta conferência. Só muda a marca de largura zero: são nomes diferentes que se
  // confundiriam, e o segundo e o terceiro ganham número.
  assert.deepEqual(conferirNomesDeLonge(["App\u200c · alpha", "App\u200d · alpha", "App · alpha"]), ["App\u200c · al…", "App\u200d…2", "App…3"]);
  // O coração com e sem seletor de variação começa igual: os dois entram no mesmo grupo e mostram o que os distingue.
  assert.deepEqual(planoDeLonge(["❤\uFE0F project alpha", "❤ project beta"]).map((p) => p.inteiro), [true, true]);
  assert.deepEqual(conferirNomesDeLonge(["❤\uFE0F project alpha", "❤ project beta"]), ["❤\uFE0F…alpha", "❤…beta"]);
  // Marca solta (espaço de largura zero, hífen opcional) não conta como letra do começo.
  assert.deepEqual(conferirNomesDeLonge(["Zed\u200b · one", "Zed · two", "Co\u00ADop · alpha", "Coop · beta"]), ["Zed · one", "Zed · two", "Coo…alpha", "Coo…beta"]);
  assert.equal(aVista("a\u200cb\u200d\uFE0Fc\u00AD\u2060"), "abc");
  // Marca que muda o desenho: cada sala fica com o próprio emoji (nunca o da outra), e o segundo ganha número.
  const INGLATERRA = "\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}";
  const ESCOCIA = "\u{1F3F4}\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}";
  assert.deepEqual(conferirNomesDeLonge([`${INGLATERRA} team`, `${ESCOCIA} team`]), [`${INGLATERRA} team`, `${ESCOCIA}…2`]);
  assert.deepEqual(conferirNomesDeLonge(["❤\uFE0F team", "❤ team"]), ["❤\uFE0F team", "❤…2"]);
  assert.deepEqual(conferirNomesDeLonge(["👨‍👩‍👧 crew", "👨👩👧 crew"]), ["👨‍👩‍👧 crew", "👨…2"]);
  // Da sexta conferência: nome sem nada que se veja não deixa a placa em branco.
  assert.deepEqual(conferirNomesDeLonge(["\u200c", "\u200d", "\u2800", " ", "\u200c"]), ["…", "…2", "…3", "…4", "…"]);
  // Nome igual letra por letra continua com a mesma placa.
  assert.deepEqual(conferirNomesDeLonge([`${ESCOCIA} team`, `${INGLATERRA} team`, `${ESCOCIA} team`]), [`${ESCOCIA} team`, `${INGLATERRA}…2`, `${ESCOCIA} team`]);
});

test("de longe, reticências do próprio nome não dobram, e bandeira e tecla contam por duas", () => {
  assert.deepEqual(conferirNomesDeLonge(["App · foo · a…", "App · bar · a…", "App · foo · b…", "App · bar · b…"]), ["App…f·a…", "App…b·a…", "App…f·b…", "App…b·b…"]);
  conferirNomesDeLonge(["App · foo · …", "App · bar · …", "App · foo · b", "App · bar · b"]);
  // Achados pelo sorteio alongado. Nome que é quase só separadores e reticências, cortado no fim:
  assert.deepEqual(conferirNomesDeLonge(["… -------- … abcdef", "Search"]), ["… --------…", "Search"]);
  // A inicial do segundo nível sai do próprio nome (a tecla "1" é de outra sala do mesmo grupo).
  const tres = conferirNomesDeLonge(["b…-❤\uFE0F  1\uFE0F\u20E3 · … - App", "b…-A\u00ADpp", "b…-❤\uFE0F · App\u200d \u2060"]);
  assert.ok(!tres[2].includes("1"), tres.join(" | "));
  assert.equal(larguraEmLetras("🇧🇷"), 2);
  assert.equal(larguraEmLetras("1\uFE0F\u20E3"), 2);
  assert.deepEqual(conferirNomesDeLonge(["🇧🇷🇺🇸🇫🇷🇩🇪🇯🇵🇰🇷🇬🇧🇨🇦1", "🇧🇷🇺🇸🇫🇷🇩🇪🇯🇵🇰🇷🇬🇧🇨🇦2"]), ["🇧🇷…1", "🇧🇷…2"]);
});

test("de longe, cada sala tem um nome de reserva só dela, que nenhum texto do andar imita", () => {
  assert.deepEqual(reservasDeLonge(["Search", "Sea…level"], [0, 3]), ["#1", "#4"]);
  // Um texto do andar que começa como uma reserva faz a marca crescer.
  assert.deepEqual(reservasDeLonge(["#2 · notes", "Search"], [0, 1]), ["##1", "##2"]);
  assert.deepEqual(reservasDeLonge(["#2 · notes", "##7", "#\u200c#1"], [0, 1, 2]), ["###1", "###2", "###3"]);
  // "#" sem número depois não é reserva.
  assert.deepEqual(reservasDeLonge(["# notes", "#tag"], [0, 1]), ["#1", "#2"]);
  const mundo = compor(base([th("t1"), th("t2", { nome: "#1 · notes" }), th("t3")]), { livro: criarLivro(), agora: AGORA });
  const reservas = dadosDoAndar(mundo, andarEmFoco(mundo)).salas.map((x) => x.nomeCurtoReserva);
  assert.deepEqual(reservas, ["##1", "##2", "##3"]);
  assert.equal(new Set(reservas).size, reservas.length);
});

test("o corte da placa pela largura: sem reticências no meio tira do fim; com elas, guarda o que vem depois", () => {
  const cabe = (s) => [...s].length <= 9;
  assert.equal(cortarParaCaber("Spreadsheet importer", cabe), "Spreadsh…");
  assert.equal(cortarParaCaber("Aurora…General", cabe), "Aur…Gene…");
  assert.equal(cortarParaCaber("Aurora borealis", cabe), "Aurora b…");
  assert.equal(cortarParaCaber("Aurora borealis", (s) => [...s].length <= 8), "Aurora…");
  // Emoji não é partido ao meio (cada um ocupa duas posições na conta do JavaScript).
  const semMeioEmoji = (s) => !/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(s);
  for (let n = 3; n <= 14; n++) assert.ok(semMeioEmoji(cortarParaCaber("🚀🔥⚡🚀🔥⚡🚀🔥1", (s) => s.length <= n)), `cortado em ${n}`);
  assert.equal(cortarParaCaber("👨‍👩‍👧‍👦 Team alpha", (s) => s.length <= 14), "👨‍👩‍👧‍👦 T…");
  // Da sexta conferência: o corte que para logo depois das reticências do próprio nome não as dobra,
  // nem na marca de reserva (corte só pelo fim) nem quando o trecho depois das reticências acaba.
  assert.equal(cortarParaCaber("#1·a…XXX", (s) => s.length <= 6, Infinity), "#1·a…");
  assert.equal(cortarParaCaber("#13·…XXXXX", (s) => s.length <= 6, Infinity), "#13·…");
  for (let n = 2; n <= 12; n++) for (const nome of ["Aur…General", "a…b…c…d", "Aur…G"]) assert.ok(!/…{2,}/.test(cortarParaCaber(nome, (s) => [...s].length <= n)) || n >= [...nome].length, `"${nome}" em ${n}: "${cortarParaCaber(nome, (s) => [...s].length <= n)}"`);
});

test("cores dos modelos não colidem no andar, mesmo quando os ordinais caem no mesmo tom", () => {
  const dados = {
    salas: [{ modelo: "a", baias: [{ modelo: "c" }] }, { modelo: "b", troca: { de: "d" } }],
    voce: { fila: [{ fora: { modelo: "e" } }] },
    tons: { modelos: { a: 0, b: 4, c: 8, d: 1, e: 5 } },
  };
  const indice = coresDosModelos(dados, 4);
  assert.deepEqual(Object.keys(indice).sort(), ["a", "b", "c", "d", "e"]);
  // Cinco modelos em quatro cores: as quatro primeiras são distintas, e nenhum fica sem cor.
  const quatro = ["a", "d", "b", "e"].map((id) => indice[id]);
  assert.equal(new Set(quatro).size, 4);
  const tres = coresDosModelos({ ...dados, voce: { fila: [] }, salas: [{ modelo: "a" }, { modelo: "b" }, { modelo: "c" }] }, 4);
  assert.equal(new Set(Object.values(tres)).size, 3);
});

test("demonstração com o tempo: relógio parado não muda nada; a volta tem entradas, saídas, conclusão e pedido", async () => {
  const { adaptadoresDemo, VOLTA_MS } = await import("../adaptadores/demo/gerador.js");
  const { ler, partida } = await import("../adaptadores/contrato.js");
  const { fonte, adaptadores } = adaptadoresDemo({ forma: "real", agora: AGORA, comOTempo: true });
  const fontes = await partida(adaptadores, fonte);
  const livro = criarLivro();
  const mundoEm = async (s) => compor((await ler(adaptadores, fonte, fontes, { agora: AGORA + s * 1000 })).pedacos, { livro, agora: AGORA });
  // Relógio parado: o mesmo instante lido duas vezes dá o mesmo mundo.
  assert.deepEqual(await mundoEm(37), await mundoEm(37));
  // Sem `comOTempo`, o relógio não importa.
  const fixo = adaptadoresDemo({ forma: "real", agora: AGORA });
  const fixas = await partida(fixo.adaptadores, fixo.fonte);
  const semTempo = async (s) => (await ler(fixo.adaptadores, fixo.fonte, fixas, { agora: AGORA + s * 1000 })).pedacos;
  assert.deepEqual(await semTempo(0), await semTempo(55));
  const vistos = { entrou: 0, saiu: 0 };
  const estados = new Set();
  let anterior = await mundoEm(0);
  for (let s = 5; s <= VOLTA_MS / 1000; s += 5) {
    const atual = await mundoEm(s);
    for (const e of entradasESaidas(anterior, atual)) vistos[e.tipo] += 1;
    for (const sala of atual.salas) estados.add(`${sala.id}:${sala.estado}`);
    anterior = atual;
  }
  assert.deepEqual(vistos, { entrou: 3, saiu: 3 });
  assert.ok([...estados].some((e) => e.endsWith(":concluido") && !e.startsWith("chat-004")), "nenhuma sala concluiu");
  assert.ok([...estados].filter((e) => e.endsWith(":precisa-de-voce")).length > 2, "ninguém novo pediu você");
  // A volta se repete: o fim da volta é o começo.
  assert.deepEqual(await mundoEm(VOLTA_MS / 1000), await mundoEm(0));
});
