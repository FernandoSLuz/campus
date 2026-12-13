#!/usr/bin/env node
// Prova que a conferência do palco reprova o que tem de reprovar: copia o estilo de exemplo, estraga
// uma coisa de cada vez e espera a falha certa. Uma regra que não reprova aqui não vale.
//   node provas/visual/quebras.mjs
// Sai com 1 se alguma quebra passar, ou se o controle (o exemplo sem estrago) reprovar.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { T } from "../../nucleo/textos.js";

const aqui = dirname(fileURLToPath(import.meta.url));
const raiz = resolve(aqui, "../..");
const original = readFileSync(join(raiz, "pacotes/esqueleto/estilo.js"), "utf8");

/** Troca um trecho que tem de existir uma vez só: se o exemplo mudar, a quebra avisa em vez de passar calada. */
function trocar(texto, de, para) {
  if (texto.split(de).length !== 2) throw new Error(`o trecho não aparece exatamente uma vez no exemplo: ${de}`);
  return texto.replace(de, para);
}

// As frases que as quebras plantam saem da tabela de textos, como as da cena.
const TELA = JSON.stringify(T.telaAberta(""));
const [MAX, BAIXO] = [T.esforcoEmFrase(T.esforco.max), T.esforcoEmFrase(T.esforco.low)].map((t) => JSON.stringify(t));

// A placa da sala do exemplo é placa de parede do kit, de pé sobre dois postes.
const PLACA_DE_SALA = "placa.position.set(x, 1.1, zPlaca);";
/** Mexe na placa da sala depois de posta no lugar. */
const naPlaca = (depois) => (t) => trocar(t, PLACA_DE_SALA, `${PLACA_DE_SALA}\n      ${depois}`);

const QUEBRAS = [
  { nome: "controle (sem estrago)", espera: null, estragar: (t) => t },
  {
    nome: "cor de modelo perto do âmbar de estado",
    espera: "perto demais da cor de estado",
    estragar: (t) => trocar(t, '{ modelo: "#b9a7c7" }', '{ modelo: "#e0aa20" }'),
  },
  {
    nome: "laje na cor de um ambiente que os dados não escolheram",
    espera: "cores fora da paleta",
    estragar: (t) => t.replaceAll("cores.ambiente.laje", "camadas.ambientes.find((a) => a.laje !== cores.ambiente.laje).laje"),
  },
  {
    nome: "paleta do ambiente não aparece",
    espera: "a paleta do ambiente",
    estragar: (t) => t.replaceAll("cores.ambiente.laje", "cinza.claro"),
  },
  {
    nome: "paleta do projeto não aparece",
    espera: "a paleta do projeto",
    estragar: (t) => trocar(t, "cor: cores.projeto.faixa", "cor: cinza.claro"),
  },
  {
    nome: "paleta do modelo não aparece",
    espera: "a paleta do modelo",
    estragar: (t) => trocar(t, "cor: cores.modelo(m.id).modelo", "cor: cinza.claro"),
  },
  {
    nome: "camada com uma paleta só",
    espera: "pelo menos 2",
    estragar: (t) => trocar(t, 'projetos: [{ faixa: "#c9c3d9" }, { faixa: "#c3d9cc" }]', 'projetos: [{ faixa: "#c9c3d9" }]'),
  },
  {
    nome: "sem título de ambiente e projeto",
    espera: "falta o título do ambiente",
    estragar: (t) => trocar(t, "    cena.add(titulo);\n", ""),
  },
  {
    nome: "tela aberta fora do rótulo",
    espera: `diz "${T.telaAberta("")}`,
    estragar: (t) => trocar(t, "placa.userData.rotulo = texto;", `placa.userData.rotulo = texto.slice(0, texto.indexOf(" · " + ${TELA}) >>> 0);`),
  },
  {
    nome: "tela aberta onde os dados não dizem",
    espera: "diz que há tela aberta",
    estragar: (t) => trocar(t, "placa.userData.rotulo = texto;", `placa.userData.rotulo = texto.includes(${TELA}) ? texto : texto + " · " + ${TELA} + "made up";`),
  },
  {
    nome: "rótulo sem o esforço",
    espera: "diz junto o modelo",
    estragar: (t) => trocar(t, "placa.userData.rotulo = texto;", "placa.userData.rotulo = texto.replace(m.esforco.texto, '').replace(/ · ( · |$)/, '$1');"),
  },
  {
    nome: "rótulo que diz um esforço diferente do da sala",
    espera: "e os dados dizem",
    estragar: (t) => trocar(t, "placa.userData.rotulo = texto;", `placa.userData.rotulo = texto + " · " + (m.esforco.texto === ${MAX} ? ${BAIXO} : ${MAX});`),
  },
  {
    nome: "medidor de esforço em cor de estado",
    espera: "em cor de estado",
    estragar: (t) => trocar(t, "m.esforco, cinza.escuro, cinza.parede", "m.esforco, this.paleta.estado.erro, cinza.parede"),
  },
  {
    nome: "placa de parede com cor fora da paleta",
    espera: "cor fora da paleta dentro de placa",
    estragar: (t) => trocar(t, "ctx.roundRect(2, 2, l - 4, a - 4, 16);\n        ctx.fill();", 'ctx.roundRect(2, 2, l - 4, a - 4, 16);\n        ctx.fill();\n        ctx.fillStyle = "#ff00ff";\n        ctx.fillRect(0, 0, l, a);'),
  },
  {
    nome: "placa de parede escondida",
    espera: "está escondido",
    estragar: naPlaca("placa.visible = false;"),
  },
  {
    nome: "placa de parede cortada pela borda",
    espera: "cortado pela borda",
    estragar: naPlaca("placa.position.x += 60;"),
  },
  // A placa da sala: peça do mundo, no mesmo lugar em toda sala, apoiada no chão, sem cobrir nem ser coberta.
  {
    nome: "placa da sala solta por cima de tudo",
    espera: "não é peça do mundo",
    estragar: naPlaca("placa.material.depthTest = false;"),
  },
  {
    nome: "placa da sala sem apoio",
    espera: "não se apoia no chão",
    estragar: naPlaca("placa.position.y += 0.6;"),
  },
  {
    nome: "placa da sala em outro lugar numa sala",
    espera: "fica em outro lugar da sala",
    estragar: naPlaca('if (sala.id === "sala-2") placa.position.x += 0.5;'),
  },
  {
    nome: "placa da sala atrás de quem trabalha",
    espera: 'e gente "quem trabalha" (da própria sala) se cobrem',
    estragar: (t) => trocar(t, "const zPlaca = z + prof / 2 + 0.55;", "const zPlaca = z - 0.4;"),
  },
  {
    nome: "rótulo de outra coisa por cima da placa da sala",
    espera: 'e a placa "',
    estragar: (t) => trocar(t, "voce.position.set(mx, 1.6, mz);", "voce.position.set(planta.SALAS['sala-5'].centro[0], 1.1, planta.SALAS['sala-5'].centro[1] + 3.3);"),
  },
  {
    nome: "gente por cima da marca",
    espera: "cobre na tela a marca da sala",
    estragar: (t) =>
      trocar(
        t,
        'forma("quem trabalha", "gente", sala.id, x + 1.6, z, 0.7, 0.5, 0.2, 1.3);',
        'forma("quem trabalha", "gente", sala.id, x + 1.6, z, 0.7, 0.5, 0.2, 1.3);\n      const emblema = kit.sprite((ctx, l, a) => { ctx.fillStyle = cinza.escuro; ctx.fillRect(0, 0, l, a); }, { tamanho: 0.4, larguraPx: 64, alturaPx: 64 });\n      emblema.userData.emblema = sala.id;\n      emblema.position.set(x + 1.6, 0.8, z - 0.6);\n      cena.add(emblema);',
      ),
  },
  // A placa do provedor: nada a cobre na tela.
  {
    nome: "rack na frente da placa do provedor",
    espera: "fica na frente da placa do provedor",
    estragar: (t) =>
      trocar(
        t,
        "      cena.add(ficha);\n    }\n\n    const chao",
        "      cena.add(ficha);\n      p.caixa({ l: 1, a: 3, p: 0.8, cor: cinza.escuro, x, y: 0.2, z: zPlaca + 1.2 });\n      forma(\"rack da frente\", \"movel\", null, x, zPlaca + 1.2, 1, 0.8, 0.2, 3.2);\n    }\n\n    const chao",
      ),
  },
  // A sala dos servidores e os cabos (marco 2). Na cena "marcas": Claude com janela "Weekly" e 3 créditos,
  // Codex sem cota (volta "resets in 2 h"), Antigravity não instalado; toda sala ligada a um rack.
  {
    nome: "rótulo do provedor sem o nome da janela",
    espera: 'não diz "Weekly"',
    estragar: (t) => trocar(t, "provedor.cota != null ? provedor.janela : null", "null"),
  },
  {
    nome: "rótulo do provedor sem os créditos de reset",
    espera: `não diz "${T.creditosDeReset(3)}"`,
    estragar: (t) => trocar(t, "const creditos = provedor.creditos > 0 ? T.creditosDeReset(provedor.creditos) : null;", "const creditos = null;"),
  },
  {
    nome: "rótulo do provedor sem o estado",
    espera: `não diz "${T.estadoDoProvedor.ausente}"`,
    estragar: (t) => trocar(t, 'const estado = provedor.estado && provedor.estado !== "pronto" ? T.estadoDoProvedor[provedor.estado] : null;', "const estado = null;"),
  },
  {
    nome: "rótulo do provedor sem cota e sem a volta",
    espera: 'não diz "resets in 2 h"',
    estragar: (t) => trocar(t, "[T.semUso, provedor.reset]", "[T.semUso]"),
  },
  {
    nome: "créditos de reset sem galão",
    espera: "galões",
    estragar: (t) => trocar(t, "if (provedor.creditos > 0) {", "if (false) {"),
  },
  {
    nome: "cota conhecida sem bateria",
    espera: "baterias",
    estragar: (t) => trocar(t, "if (provedor.cota != null) {", "if (provedor.cota > 0) {"),
  },
  {
    nome: "modelo sem rack",
    espera: "falta o rack do modelo",
    estragar: (t) => trocar(t, "racks.forEach((mod, k) => formas.push(", "racks.slice(1).forEach((mod, k) => formas.push("),
  },
  {
    nome: "rack além do teto do vão",
    espera: "e o teto é 3",
    estragar: (t) => trocar(t, "const racks = racksDoProvedor(provedor);", 'const racks = [...racksDoProvedor(provedor), { id: "extra", nome: "Extra" }];'),
  },
  {
    nome: "provedor apagado sem o sinal na placa",
    espera: "não mostra o sinal de",
    estragar: (t) => trocar(t, "ficha.userData.sinaisDoProvedor = apagado ? [{ icone: provedor.estado, cor: cinza.escuro }] : [];", "ficha.userData.sinaisDoProvedor = [];"),
  },
  {
    // "Precisa de atenção" só aparece nos dados de estados trocados: a quebra roda com eles (e o controle também).
    nome: "controle com os estados trocados (sem estrago)",
    espera: null,
    dados: "marcas-variante",
    estragar: (t) => t,
  },
  {
    nome: "provedor em aviso sem o sinal na placa",
    espera: `não mostra o sinal de ${T.estadoDoProvedor.aviso}`,
    dados: "marcas-variante",
    estragar: (t) => trocar(t, 'if (provedor.estado === "aviso") ficha.userData.sinaisDoProvedor.push({ icone: "aviso", cor: cinza.movel });', ""),
  },
  {
    // A placa de um vão não cobre o tanque (a bateria) de outro, nem por trás: é por ele que se lê a cota de longe.
    nome: "placa do provedor sobre o tanque do vão vizinho",
    espera: 'cobre na tela "tanque"',
    estragar: (t) => trocar(t, "ficha.position.set(x, 2.6, zPlaca);", "ficha.position.set(x + 2.0, 2.6, zPlaca + 4.4);"),
  },
  {
    nome: "sinal do provedor em cor de estado",
    espera: '"Antigravity" em cor de estado',
    estragar: (t) => trocar(t, "[{ icone: provedor.estado, cor: cinza.escuro }]", "[{ icone: provedor.estado, cor: this.paleta.estado.erro }]"),
  },
  {
    nome: "sala sem cabo",
    espera: "não tem cabo até o rack",
    estragar: (t) => trocar(t, "ligacoes.push({ sala: sala.id,", 'if (sala.id !== "sala-1") ligacoes.push({ sala: sala.id,'),
  },
  {
    nome: "cabo onde os dados não pedem",
    espera: "tem cabo e os dados não pedem",
    estragar: (t) => trocar(t, "cena.userData.cabos = { ligacoes };", 'cena.userData.cabos = { ligacoes };\n    dados.salas[0].cabo = null;'),
  },
  {
    nome: "cabo até o rack errado",
    espera: "termina longe do rack",
    estragar: (t) => trocar(t, "plugue: [r.rackX(k), zr - 0.1]", "plugue: [r.rackX(k) + 3, zr - 0.1]"),
  },
  {
    nome: "cabo por cima da mesa",
    espera: 'cruza "mesa"',
    estragar: (t) => trocar(t, "pedacos([[xs, z],", "pedacos([[x, z], [xs, z],"),
  },
  {
    // A placa pode cobrir o cabo que passa atrás dela (como a parede cobre); cabo na frente dela, não.
    nome: "cabo na frente da placa da sala",
    espera: 'e "cabo pendurado" (do andar) se cobrem na tela',
    estragar: (t) =>
      trocar(
        t,
        "ligacoes.push({ sala: sala.id,",
        'if (sala.id === "sala-1") { const zp = z + planta.SALAS[sala.id].tamanho[1] / 2 + 0.55; formas.push({ nome: "cabo pendurado", tipo: "cabo", sala: null, poli: [[x - 0.5, zp + 0.2], [x + 0.5, zp + 0.2], [x + 0.5, zp + 0.4], [x - 0.5, zp + 0.4]], y0: 0.9, y1: 1.2 }); }\n      ligacoes.push({ sala: sala.id,',
      ),
  },
  {
    nome: "galão dentro do tanque",
    espera: '"tanque" cruza "galão"',
    estragar: (t) => trocar(t, "[[x + 1.2, z - 1.3], [x + 1.6, z - 1.3], [x + 1.6, z - 1.0], [x + 1.2, z - 1.0]]", "[[x + 1.2, z - 0.3], [x + 1.6, z - 0.3], [x + 1.6, z], [x + 1.2, z]]"),
  },
];

let ruins = 0;
const pasta = mkdtempSync(join(raiz, "pacotes/quebra-de-teste-"));
const fixture = basename(pasta);
try {
  for (const { nome, espera, estragar, dados = "marcas" } of QUEBRAS) {
    writeFileSync(join(pasta, "estilo.js"), estragar(original));
    const r = spawnSync(process.execPath, [join(aqui, "capturar.mjs"), fixture, "geral"], { cwd: raiz, encoding: "utf8", env: { ...process.env, DADOS: dados } });
    const saida = `${r.stdout}${r.stderr}`;
    const reprovou = r.status !== 0;
    const certo = espera === null ? !reprovou : reprovou && saida.includes(espera);
    if (!certo) ruins++;
    console.log(`${certo ? "ok  " : "RUIM"} ${nome}: ${espera === null ? (reprovou ? "reprovou, e devia passar" : "passou") : reprovou ? (saida.includes(espera) ? `reprovou com "${espera}"` : "reprovou por outro motivo") : "passou, e devia reprovar"}`);
    if (!certo) console.log(saida.trim().split("\n").map((l) => `     ${l}`).join("\n"));
  }
} finally {
  rmSync(pasta, { recursive: true, force: true });
  for (const dados of new Set(QUEBRAS.map((q) => q.dados ?? "marcas"))) for (const f of ["png", "json"]) rmSync(join(aqui, `saidas/${fixture}-geral-${dados}.${f}`), { force: true });
}
process.exit(ruins ? 1 : 0);
