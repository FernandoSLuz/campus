// Testes próprios do pacote `estacao-orbital` (marco 5), sem navegador:
// valida manifesto, todos os ganchos (obrigatórios e opcionais), distância OKLab >= 0,07
// às quatro cores de estado reservadas, contraste WCAG >= 4,5 das placas escuras, rotas de
// dutos sem conflito (incluindo troca dinâmica de paleta de ambiente) e integridade das peças.
// Suporta `PACK_DIR=<pasta>` para testar uma cópia (ex.: fora do repositório ou sabotada em /var/tmp).

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";

import * as kit from "../pacotes/base/kit.js";
import { distanciaDeMatiz, escolher, FOLGA_DO_ESTADO } from "../pacotes/base/paletas.js";
import { plantaPara } from "../pacotes/base/planta.js";
import { modelador } from "../pacotes/estacao-orbital/formas.js";

const RAIZ = path.resolve(new URL("..", import.meta.url).pathname);
const PASTA_PACOTE = process.env.PACK_DIR ? path.resolve(process.env.PACK_DIR) : path.join(RAIZ, "pacotes/estacao-orbital");

const lerJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const importarDoPacote = (rel) => import(pathToFileURL(path.join(PASTA_PACOTE, rel)).href);

const manifesto = lerJson(path.join(PASTA_PACOTE, "pack.json"));
const pack = await importarDoPacote(manifesto.entry);
const Pc = await importarDoPacote("pecas.js");
const Placas = await importarDoPacote("placas.js");
const Cabos = await importarDoPacote("cabos.js");
const Distritos = await importarDoPacote("distritos.js");
const Arquivo = await importarDoPacote("arquivo.js");
const Campus = await importarDoPacote("campus.js");

const dadosFalsos = lerJson(path.join(RAIZ, "pacotes/base/dados-falsos.json"));
const dadosSeis = lerJson(path.join(RAIZ, "pacotes/base/dados-seis.json"));

const HEX = /^#[0-9a-f]{6}$/i;
const ESTADOS_ESPERADOS = {
  precisaDeVoce: "#f5b301",
  trabalhando: "#2f7de1",
  erro: "#e5484d",
  concluido: "#1fa463",
};

/** Luminância relativa WCAG 2.x de uma cor "#rrggbb". */
function luminancia(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Razão de contraste WCAG (1 a 21). */
function contraste(a, b) {
  const [l1, l2] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Verifica distância OKLab no plano a-b de todas as cores de uma paleta em relação às 4 de estado. */
function conferirDistancias(paleta) {
  const erros = [];
  const estados = Object.entries(paleta.estado ?? {});
  const checar = (onde, cor) => {
    if (!HEX.test(cor)) {
      erros.push(`${onde}: cor inválida ${cor}`);
      return;
    }
    for (const [nome, est] of estados) {
      const d = distanciaDeMatiz(cor, est);
      if (d < FOLGA_DO_ESTADO) erros.push(`${onde} (${cor}) a ${d.toFixed(4)} de ${nome} (${est}); mínimo ${FOLGA_DO_ESTADO}`);
    }
  };
  for (const [i, cor] of (paleta.cenario ?? []).entries()) {
    checar(`cenario[${i}]`, cor);
    if (estados.some(([, est]) => est.toLowerCase() === cor.toLowerCase())) erros.push(`cenario[${i}] repete cor de estado ${cor}`);
  }
  for (const [camada, lista] of Object.entries(paleta.camadas ?? {})) {
    for (const [i, grupo] of lista.entries()) {
      for (const [chave, cor] of Object.entries(grupo)) checar(`camadas.${camada}[${i}].${chave}`, cor);
    }
  }
  for (const [i, cor] of (paleta.placa ?? []).entries()) checar(`placa[${i}]`, cor);
  return erros;
}

test("manifesto pack.json segue o formato 1 e aponta para entrada existente", () => {
  assert.match(manifesto.name, /^[a-z0-9-]+$/);
  assert.equal(manifesto.name, "estacao-orbital");
  assert.equal(typeof manifesto.version, "string");
  assert.ok(manifesto.version.length > 0);
  assert.equal(manifesto.format, 1);
  assert.equal(manifesto.license, "MIT");
  assert.equal(typeof manifesto.author, "string");
  assert.equal(typeof manifesto.description, "string");
  assert.match(manifesto.entry, /\.js$/);
  assert.ok(!manifesto.entry.includes(".."));
  assert.ok(existsSync(path.join(PASTA_PACOTE, manifesto.entry)), "arquivo de entrada ausente");
});

test("entrada exporta todos os ganchos obrigatórios e opcionais do formato 1", () => {
  // Obrigatórios
  assert.match(pack.fundo, HEX);
  assert.ok(luminancia(pack.fundo) < 0.05, "fundo da estação orbital deve ser noturno (escuro)");
  assert.equal(typeof pack.luz?.direcional?.cor, "string");
  assert.equal(typeof pack.luz?.direcional?.intensidade, "number");
  assert.equal(pack.luz?.direcional?.posicao?.length, 3);
  assert.equal(typeof pack.luz?.ambiente?.cor, "string");
  assert.equal(typeof pack.luz?.ambiente?.intensidade, "number");
  assert.ok(Array.isArray(pack.paleta?.cenario) && pack.paleta.cenario.length > 0 && pack.paleta.cenario.length <= 12);
  assert.ok(pack.paleta.camadas.ambientes.length >= 2);
  assert.ok(pack.paleta.camadas.projetos.length >= 2);
  assert.ok(pack.paleta.camadas.modelos.length >= 4);
  assert.deepEqual(pack.paleta.estado, ESTADOS_ESPERADOS);
  for (const fn of ["preparar", "montarAndar", "montarSala", "poseParada", "malhaDoAtor"]) {
    assert.equal(typeof pack[fn], "function", `gancho obrigatório ausente: ${fn}`);
  }

  // Opcionais soltos
  assert.ok(Number.isInteger(pack.BAIAS) && pack.BAIAS >= 1 && pack.BAIAS <= 4);
  assert.equal(typeof pack.FESTA_S, "number");
  for (const fn of ["poseDeQuemAnda", "selo", "destaqueDaSala", "tituloDoAndar", "montar"]) {
    assert.equal(typeof pack[fn], "function", `gancho opcional solto ausente: ${fn}`);
  }
  assert.equal(typeof pack.LAYOUT, "object");
  assert.equal(typeof pack.ALTURAS?.laje, "number");
  assert.equal(typeof pack.ALTURAS?.piso, "number");

  // Opcionais em grupo
  assert.equal(typeof pack.cabos?.montarCabos, "function");
  assert.equal(typeof pack.obra?.montarObra, "function");
  assert.equal(typeof pack.obra?.sobe, "number");
  assert.equal(typeof pack.obra?.desce, "number");
  assert.equal(typeof pack.obra?.espera, "number");
  assert.equal(typeof pack.distritos?.montarDistritos, "function");
  assert.equal(typeof pack.distritos?.lugarDosDistritos, "function");
  assert.equal(typeof pack.distritos?.VAGAS?.bancadas, "number");
  assert.equal(typeof pack.distritos?.caminhao, "number");
  assert.equal(typeof pack.ferramentas?.montarFerramentas, "function");
  assert.equal(typeof pack.moveis?.montarMoveis, "function");
  assert.equal(typeof pack.moveis?.tiques, "number");
  assert.equal(typeof pack.visitante?.placaDoVisitante, "function");
  assert.equal(typeof pack.visitante?.duracao, "number");
  for (const k of ["PORAO", "LUGAR_DA_PLACA", "CAIXAS_NA_ESTANTE", "lugarDaCaixa", "montarArquivo", "malhaDaCaixa"]) {
    assert.ok(pack.arquivo?.[k] !== undefined, `arquivo.${k} ausente`);
  }
  for (const k of ["corpoDoPredio", "montarPredio", "montarPonte", "arrumarPlacas", "montarAndaime", "malhaDoViajante", "montarFoco"]) {
    assert.equal(typeof pack.campus?.[k], "function", `campus.${k} ausente`);
  }
});

test("todas as cores da paleta ficam a >= 0,07 OKLab das 4 cores de estado reservadas", () => {
  assert.deepEqual(conferirDistancias(pack.paleta), []);
  // Negativo: uma cor próxima ao azul de trabalhando deve reprovar.
  const sabotada = { ...pack.paleta, cenario: [...pack.paleta.cenario, "#3380e0"] };
  assert.ok(conferirDistancias(sabotada).length > 0, "paleta com cor próxima ao estado deveria reprovar");
});

test("placas escuras têm contraste WCAG >= 4,5 para texto e >= 3,0 para sinais/bordas", () => {
  const paresTexto = [
    ["texto principal (luz / grafite)", Pc.C.luz, Pc.C.grafite],
    ["texto secundário (TINTA.fraca / grafite)", Placas.TINTA.fraca, Pc.C.grafite],
    ["selo inicial e chip +N (grafite / luz)", Pc.C.grafite, Pc.C.luz],
    ["símbolo de pedido (grafite / precisaDeVoce)", Pc.C.grafite, Pc.ESTADO.precisaDeVoce],
  ];
  for (const [nome, fg, bg] of paresTexto) {
    const r = contraste(fg, bg);
    assert.ok(r >= 4.5, `${nome}: contraste ${r.toFixed(2)} < 4,5`);
  }
  // Contraste não-texto (>= 3,0) dos sinais de estado e bordas sobre o fundo escuro da placa.
  for (const [estado, cor] of Object.entries(Pc.ESTADO)) {
    const r = contraste(cor, Pc.C.grafite);
    assert.ok(r >= 3.0, `sinal ${estado} (${cor}) sobre grafite: contraste ${r.toFixed(2)} < 3,0`);
  }
  // Negativo: texto escuro sobre fundo escuro deve reprovar.
  assert.ok(contraste(Placas.TINTA.apagada, Pc.C.grafite) < 4.5, "contraste baixo esperado para tinta apagada");
});

test("rotas de dutos sem conflito em 3 e 6 provedores e cor apagada acompanha a paleta do ambiente", () => {
  const ligar = (dados, de) => ({
    ...dados,
    salas: dados.salas.map((s, i) => {
      const p = dados.provedores[de(i) % dados.provedores.length];
      const modelo = [...p.modelos].sort((a, b) => (a.id < b.id ? -1 : 1))[0].id;
      return { ...s, cabo: { provedor: p.id, modelo, pulsa: false } };
    }),
  });
  for (const [nome, dados] of [["3 provedores", dadosFalsos], ["6 provedores", dadosSeis]]) {
    const P = plantaPara(dados.provedores.length);
    const n = dados.provedores.length;
    let pontes = 0;
    for (let giro = 0; giro < n; giro++) {
      const d = ligar(dados, (i) => i + giro);
      const feito = Cabos.montarCabos({ dados: d, P, kit });
      assert.deepEqual(feito.conflitos, [], `${nome} giro ${giro}`);
      for (const sala of d.salas) {
        const cam = feito.caminhos[sala.id];
        assert.ok(cam && cam.pecas.length > 0, `${sala.id} sem caminho`);
        assert.ok(cam.pecas.every((idx) => feito.pecas[idx].provedor === sala.cabo.provedor), `${sala.id} usa duto de outro provedor`);
      }
      pontes += feito.pecas.filter((q) => q.ponte).length;
    }
    assert.ok(pontes > 0, `${nome}: nenhuma ponte nos cruzamentos`);
  }

  // Troca dinâmica da cor do ambiente (regressão: CORES_DO_CABO.apagada não pode congelar no valor inicial).
  const corOriginal = Pc.C.laje;
  try {
    const outroAmbiente = pack.paleta.camadas.ambientes[1];
    Object.assign(Pc.C, outroAmbiente);
    assert.equal(Cabos.CORES_DO_CABO.apagada, outroAmbiente.laje);
  } finally {
    Pc.C.laje = corOriginal;
  }

  // Negativo: sobrepor faixas de tronco deve gerar conflito.
  const P6 = plantaPara(dadosSeis.provedores.length);
  const salvo = Cabos.CABO.faixaApertada;
  Cabos.CABO.faixaApertada = 0;
  try {
    const r = Cabos.montarCabos({ dados: ligar(dadosSeis, (i) => i), P: P6, kit });
    assert.ok(r.conflitos.length > 0, "dutos sobrepostos deveriam acusar conflito");
  } finally {
    Cabos.CABO.faixaApertada = salvo;
  }
});

test("integridade geométrica de todas as peças, poses e módulos (vértices finitos e triângulos válidos)", () => {
  const cores = escolher(pack.paleta.camadas, dadosFalsos);
  Object.assign(Pc.C, cores.ambiente, cores.projeto);

  const checarMalha = (nome, fn) => {
    const m = modelador(kit.pincel());
    fn(m);
    const malha = m.p.malha();
    const pos = malha.geometry.getAttribute("position");
    const col = malha.geometry.getAttribute("color");
    assert.ok(pos && pos.count > 0 && pos.count % 3 === 0, `${nome}: geometria vazia ou inválida`);
    assert.ok(col && col.count === pos.count, `${nome}: atributo de cor ausente`);
    for (let i = 0; i < pos.array.length; i++) assert.ok(Number.isFinite(pos.array[i]), `${nome}: coordenada não finita`);
    return pos.count / 3;
  };

  // Robô em todas as poses (normal e simples)
  for (const pose of ["digitando", "pedindo", "desespero", "festa", "dormindo", "parado", "carregando"]) {
    for (const simples of [false, true]) {
      const tris = checarMalha(`robô:${pose}:${simples ? "simples" : "cheio"}`, (m) => {
        const fig = Pc.pessoa(m, { x: 0, z: 0, pose, sentado: pose === "digitando", simples });
        assert.equal(fig.cabeca.length, 3);
        assert.ok(Number.isFinite(fig.topo));
      });
      assert.ok(tris > 10 && tris < 2500, `robô ${pose} com triângulos fora do esperado: ${tris}`);
    }
  }

  // Poses puras (determinismo)
  const ator = { chave: "s1", pose: "digitando", desde: 0 };
  assert.deepEqual(pack.poseParada(ator, 1.5, true), pack.poseParada(ator, 1.5, true));
  assert.notEqual(pack.poseDeQuemAnda(0).chave, pack.poseDeQuemAnda(1).chave);

  // Peças orbitais principais
  checarMalha("cadeira", (m) => Pc.cadeira(m, { x: 0, z: 0 }));
  for (const tipo of ["pernas", "gaveteiro"]) {
    for (const enfeite of ["porta-retrato", "suculenta", "livros"]) {
      checarMalha(`mesa:${tipo}:${enfeite}`, (m) => Pc.mesa(m, { x: 0, z: 0, tipo, tela: "dois", luminaria: true, enfeite }));
    }
  }
  checarMalha("baia-ocupada", (m) => Pc.baia(m, { x: 0, z: 0, ocupada: true }));
  checarMalha("baia-vazia", (m) => Pc.baia(m, { x: 0, z: 0, ocupada: false }));
  checarMalha("lixeira", (m) => Pc.lixeira(m, { x: 0, z: 0 }));
  for (const tipo of ["ficus", "cacto", "espada", "moita"]) checarMalha(`hidroponia:${tipo}`, (m) => Pc.planta(m, { x: 0, z: 0, tipo }));
  checarMalha("banco-tripulacao", (m) => Pc.sofa(m, { x: 0, z: 0, lugares: 2 }));
  checarMalha("console-navegador", (m) => Pc.telaAberta(m, { x: 0, z: 0, tipo: "navegador" }));
  checarMalha("console-aparelho", (m) => Pc.telaAberta(m, { x: 0, z: 0, tipo: "aparelho" }));
  checarMalha("dispensador", (m) => Pc.bebedouro(m, { x: 0, z: 0, y: 0.2 }));
  checarMalha("reator-ligado", (m) => Pc.rack(m, { x: 0, z: 0, y: 0.25, ligado: true }));
  checarMalha("reator-desligado", (m) => Pc.rack(m, { x: 0, z: 0, y: 0.25, ligado: false }));
  for (const cota of [0, 0.5, 1]) checarMalha(`celulas:${cota}`, (m) => Pc.medidor(m, { x: 0, z: 0, y: 0.25, cota }));
  checarMalha("galao", (m) => Pc.galao(m, { x: 0, z: 0, y: 0.25, creditos: 3 }));
  checarMalha("climatizador", (m) => Pc.climatizador(m, { x: 0, z: 0, y: 0.2 }));
  checarMalha("esforco", (m) => Pc.medidorEsforco(m, { x: 0, z: 0, esforco: { informado: true, nivel: 3, de: 4 } }));
  checarMalha("esforco-nao-informado", (m) => Pc.medidorEsforco(m, { x: 0, z: 0, esforco: { informado: false, nivel: 0, de: 4 } }));
  checarMalha("letreiro", (m) => Pc.letreiro(m, { x: 0, z: 0, y: 1, cor: Pc.C.projeto }));

  // Distritos, arquivo e campus (peças sem canvas)
  for (const tipo of ["terminal", "edicao", "leitura", "busca", "navegador", "aparelho", "visual", "pr", "agenda", "delegacao", "pergunta", "mcp", "codigo", "desconhecido"]) {
    checarMalha(`ferramenta:${tipo}`, (m) => Distritos.objetoDeFerramenta(m, tipo, { x: 0, y: 0, z: 0 }));
  }
  for (const estado of ["aberto", "rascunho", "mesclado", "fechado"]) {
    checarMalha(`conteiner:${estado}`, (m) => Distritos.conteiner(m, { x: 0, z: 0, estado }));
  }
  const P = plantaPara(3);
  const L = Distritos.lugarDosDistritos(P);
  checarMalha("nave-carga", (m) => Distritos.caminhao(m, L, 0, 0.5));
  checarMalha("visitante", (m) => Distritos.visitante(m, P, 0.5));
  assert.ok(Arquivo.malhaDaCaixa(kit).geometry.getAttribute("position").count > 0);
  assert.ok(Campus.malhaDoViajante(kit).geometry.getAttribute("position").count > 0);
  const predioTeste = { id: "env1", nome: "Lyra", pegada: { x0: -12, x1: 12, z0: -10, z1: 8 }, andares: [{ janelas: [] }], colunas: 3, alcancavel: true, lidas: true, contagem: {} };
  assert.ok(Campus.montarAndaime(kit, predioTeste).malha.geometry.getAttribute("position").count > 0);
  assert.ok(Campus.montarFoco(kit, { x0: -5, x1: 5, z0: -5, z1: 5, altura: 3 }).malha.geometry.getAttribute("position").count > 0);
});
