#!/usr/bin/env node
// Prova do provedor desconhecido: um provedor que o código não conhece (id, nome, modelo e fabricante
// inventados) entra no mundo de demonstração e uma sala do andar passa a usá-lo. A sala dos servidores
// tem de ganhar o vão dele com um rack por modelo, a placa com a marca genérica (a inicial num selo, porque
// não há marca para o fabricante) e o cabo da sala até o rack, sem erro na página, e a lista ao lado tem de
// dizer o provedor. O vão é conferido como está desenhado (cena.vaoNaTela): o piso e o rack têm de aparecer
// no quadro onde o estilo os põe; dados certos com o vão por desenhar reprovam. Nada no código muda:
// o provedor chega só pelos dados (a passagem pelo núcleo, `compor`, está em testes/mundo-para-cena.test.js).
// Grava a foto do vão, de perto, em provas/app/saidas/m2/provedor-desconhecido.png.
//   node provas/app/provedor.mjs [forma]          forma: real (padrão), pequena ou cheia
// Na forma real, também o andar com seis provedores (duas colunas de vãos): toda placa do andar inteiro legível.
// Sai com 1 se faltar o vão, o rack, a marca genérica, o cabo ou a linha da lista, se a página der erro, ou se
// uma placa ficar pequena.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { abrirNavegador } from "./navegador.mjs";
import { lerOpcaoPacote } from "./pacote.mjs";
import { piorCaso } from "./mundos.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const { pacote, resto, sufixo } = lerOpcaoPacote();
const forma = resto[0] ?? "real";
const saidas = join(raiz, "provas/app/saidas/m2");
mkdirSync(saidas, { recursive: true });

// Tudo inventado: nenhum id começa como os que marcas.js reconhece.
const NOVO = { id: "heron", nome: "Heron", modelo: { id: "heron-wing-1", nome: "Wing 1" } };

const nav = await abrirNavegador({ forma, pacote, caminho: "/?movimento=parado" });
let r;
try {
  await nav.esperarPor("window.campus?.cena?.medidas().salas > 0 && window.campus.estado.mundo");
  r = JSON.parse(
    await nav.avaliar(`(() => {
      const erros = [];
      addEventListener("error", (e) => erros.push(String(e.message)));
      addEventListener("unhandledrejection", (e) => erros.push(String(e.reason)));
      const { estado, receber, cena } = window.campus;
      const novo = ${JSON.stringify(NOVO)};
      const mundo = structuredClone(estado.mundo);
      mundo.provedores.push({ id: novo.id, nome: novo.nome, estado: "pronto", cota: null, modelos: [{ id: novo.modelo.id, nome: novo.modelo.nome, niveis: [], tom: 9 }] });
      // A primeira sala do andar em foco passa a usar o provedor novo, trabalhando.
      const sala = mundo.salas.find((s) => s.projeto === estado.andar);
      Object.assign(sala, { provedor: novo.id, modelo: novo.modelo.id, estado: "trabalhando", pedido: null });
      mundo.fila = mundo.fila.filter((f) => f.sala !== sala.id);
      try {
        receber({ mundo, mudancas: [{ tipo: "tudo" }] });
        cena.desenharJa(performance.now(), { inteiro: true });
      } catch (erro) {
        erros.push(String(erro.stack ?? erro));
      }
      const m = cena.medidas();
      // De perto, na sala dos servidores (a câmera chega lá em alguns quadros): o vão como está desenhado.
      let vao = null;
      try {
        for (let k = 1; k <= 12; k++) {
          cena.verServidores(6);
          cena.desenharJa(performance.now() + k * 1000, { inteiro: true });
        }
        vao = cena.vaoNaTela(novo.id);
      } catch (erro) {
        erros.push(String(erro.stack ?? erro));
      }
      const linha = document.querySelector('.lateral .provedores li[data-provedor="' + novo.id + '"]');
      return JSON.stringify({ sala: sala.id, erros, provedores: m.provedores, ligacoes: m.cabos?.ligacoes ?? [], chamadas: m.chamadas, triangulos: m.triangulos, vao, naLista: linha ? linha.firstChild?.textContent ?? "" : null });
    })()`),
  );
  // A foto: o vão do provedor novo, de perto (o quadro em que ele foi conferido).
  writeFileSync(join(saidas, `provedor-desconhecido${sufixo}.png`), await nav.fotografar());
} finally {
  await nav.fechar();
}

// Seis provedores no andar (o teto): a sala dos servidores abre a segunda coluna de vãos e o andar
// inteiro fica menor na tela. Com uma fonte de cota de verdade é o caso comum (todo provedor com cota
// ganha vão). Na forma "real" a 1680×900, toda placa do andar inteiro continua legível: nome com a
// maiúscula de 11 px ou mais e sinal com 16 px ou mais, as dos provedores e as das salas.
let seis = null;
if (forma === "real") {
  const nav2 = await abrirNavegador({ forma, pacote, caminho: "/?movimento=parado" });
  try {
    await nav2.esperarPor("window.campus?.cena?.medidas().salas > 0 && window.campus.estado.mundo");
    seis = JSON.parse(
      await nav2.avaliar(`(() => {
        const { estado, receber, cena } = window.campus;
        const mundo = (${piorCaso})(structuredClone(estado.mundo), { andar: estado.andar });
        // Três dos seis com sinal na placa (a linha mais exigente): um que precisa de atenção e ainda tem
        // uso, um sem uso, com a volta, e um desligado.
        const [aviso, semUso, desligado] = mundo.provedores.slice(-3);
        aviso.estado = "aviso";
        semUso.cota = { ...semUso.cota, usado: 1, janelas: semUso.cota.janelas.map((j) => (j.id === semUso.cota.janela ? { ...j, usado: 1 } : j)) };
        Object.assign(desligado, { estado: "desligado", cota: null });
        receber({ mundo, mudancas: [{ tipo: "tudo" }] });
        for (let k = 0; k < 3; k++) {
          cena.verTudo();
          cena.desenharJa(1_000_000 + k * 1000, { inteiro: true });
        }
        // Cada vão como está desenhado, do andar inteiro: todo rack, o piso e os gomos da bateria à vista.
        const vaos = cena.medidas().provedores.map((p) => ({ id: p.id, esperados: p.racks, ...cena.vaoNaTela(p.id) }));
        return JSON.stringify({ tela: [innerWidth, innerHeight], provedores: cena.medidas().provedores.length, linhas: cena.legibilidade(), vaos, ligacoes: cena.medidas().cabos?.ligacoes.length ?? 0, rotas: (({ conflitos, pontes, alheios, provedoresComCabo }) => ({ conflitos, pontes, alheios, provedoresComCabo }))(cena.medidas().cabos ?? {}), comSinal: { aviso: aviso.id, semUso: semUso.id, desligado: desligado.id } });
      })()`),
    );
    writeFileSync(join(saidas, `seis-provedores${sufixo}.png`), await nav2.fotografar());
  } finally {
    await nav2.fechar();
  }
}

const falhas = [...r.erros.map((e) => `erro na página: ${e}`)];
if (seis) {
  if (seis.provedores !== 6) falhas.push(`o andar de seis provedores ficou com ${seis.provedores} vãos`);
  const dosProvedores = seis.linhas.filter((l) => l.provedor);
  for (const [caso, id] of Object.entries(seis.comSinal)) {
    if (!dosProvedores.some((l) => l.linha === "sinal" && l.provedor === id)) falhas.push(`com seis provedores, a placa de "${id}" (${caso}) não tem sinal no andar inteiro`);
  }
  // Os vãos, do andar inteiro: nenhum rack escondido (a bateria já escondeu o terceiro), o piso e a bateria à vista.
  // Cada provedor com a rota dele: nenhum cano encosta no de outro, nenhuma sala usa pedaço alheio, e
  // (com salas em mais de um provedor) há ponte onde uma rota atravessa a outra.
  if (seis.rotas.conflitos?.length) falhas.push(`com seis provedores, canos de provedores diferentes se encostam: ${seis.rotas.conflitos.join("; ")}`);
  if (seis.rotas.alheios !== 0) falhas.push(`com seis provedores, ${seis.rotas.alheios} pedaços no caminho de uma sala são de outro provedor`);
  if (seis.rotas.provedoresComCabo > 1 && !(seis.rotas.pontes > 0)) falhas.push(`com seis provedores, ${seis.rotas.provedoresComCabo} provedores com cabo e nenhuma ponte`);
  for (const v of seis.vaos) {
    if (!(v.piso?.aVista >= 3 && v.piso.cor)) falhas.push(`com seis provedores, o piso do vão de "${v.id}" não aparece (${JSON.stringify(v.piso)})`);
    if (!v.piso?.naVaga) falhas.push(`com seis provedores, o piso do vão de "${v.id}" está fora da vaga da planta`);
    for (const rack of v.racks) {
      if (!rack.naVaga) falhas.push(`com seis provedores, o rack de "${rack.modelo}" está fora da vaga de "${v.id}"`);
      for (const pl of rack.plugues) if (!pl.encosta) falhas.push(`com seis provedores, o cabo da sala ${pl.sala} não encosta no rack de "${rack.modelo}"`);
    }
    if (v.racks.length !== v.esperados) falhas.push(`com seis provedores, o vão de "${v.id}" tem ${v.racks.length} racks desenhados, e os dados pedem ${v.esperados}`);
    for (const rack of v.racks) if (!(rack.aVista >= rack.sondas / 2)) falhas.push(`com seis provedores, o rack de "${rack.modelo}" no vão de "${v.id}" está escondido: ${rack.aVista} de ${rack.sondas} pontos à vista`);
    if (v.bateria && v.bateria.aVista !== v.bateria.gomos) falhas.push(`com seis provedores, a bateria de "${v.id}" tem ${v.bateria.aVista} de ${v.bateria.gomos} gomos à vista`);
  }
  // Toda ligação do andar tem o plugue conferido contra um rack (nenhuma fica de fora da conta).
  const plugues = seis.vaos.flatMap((v) => v.racks.flatMap((rack) => rack.plugues)).length;
  if (!(seis.ligacoes > 0) || plugues !== seis.ligacoes) falhas.push(`com seis provedores, ${plugues} plugues conferidos para ${seis.ligacoes} cabos no andar`);
  // O piso diz ligado ou desligado pela cor: uma cor para os ligados, outra para os desligados.
  const coresDoPiso = (ligado) => new Set(seis.vaos.filter((v) => v.piso?.cor && v.piso.ligado === ligado).map((v) => v.piso.cor));
  const [acesos, apagados] = [coresDoPiso(true), coresDoPiso(false)];
  if (acesos.size !== 1 || apagados.size !== 1 || [...acesos][0] === [...apagados][0]) falhas.push(`com seis provedores, a cor do piso não separa vão ligado de desligado: ligados ${[...acesos].join(", ") || "nenhum"}; desligados ${[...apagados].join(", ") || "nenhum"}`);
  if (seis.vaos.filter((v) => v.bateria).length < 4) falhas.push(`com seis provedores, só ${seis.vaos.filter((v) => v.bateria).length} baterias foram conferidas`);
  if (new Set(dosProvedores.map((l) => l.provedor)).size !== 6) falhas.push(`com seis provedores, só ${new Set(dosProvedores.map((l) => l.provedor)).size} placas de provedor foram medidas`);
  // O nome na placa de longe pode ser cortado, mas não sumir: sobra pelo menos a primeira letra.
  for (const l of dosProvedores) if (l.linha === "provedor" && !/^[^…\s]/u.test(l.texto ?? "")) falhas.push(`com seis provedores, a placa de "${l.provedor}" no andar inteiro não diz o nome: "${l.texto}"`);
  for (const l of seis.linhas) {
    const minimo = l.linha === "sinal" ? 16 : 11;
    if (!l.dentro || l.cap < minimo || l.medido < minimo) falhas.push(`com seis provedores, placa ${l.sala ? `da sala ${l.sala}` : `do provedor ${l.provedor}`} no andar inteiro, linha "${l.linha}": ${l.cap} px projetados e ${l.medido} px medidos (mínimo ${minimo})${l.dentro ? "" : ", fora do quadro"}`);
  }
}
const placa = r.provedores.find((p) => p.id === NOVO.id);
if (!placa) falhas.push(`o andar não tem o vão de "${NOVO.nome}" (placas: ${r.provedores.map((p) => p.id).join(", ")})`);
else {
  if (placa.racks !== 1) falhas.push(`o vão de "${NOVO.nome}" tem ${placa.racks} racks, e o provedor tem 1 modelo`);
  if (placa.selo !== "inicial") falhas.push(`a placa de "${NOVO.nome}" mostra "${placa.selo}" no lugar da marca, e devia mostrar a inicial (marca genérica)`);
  if (!placa.rotulo?.includes(NOVO.nome)) falhas.push(`o rótulo da placa não diz "${NOVO.nome}": ${placa.rotulo}`);
}
// O vão como está desenhado: piso e rack no quadro, à vista no lugar deles.
if (!r.vao) falhas.push(`a cena não tem como conferir o vão de "${NOVO.nome}" (vaoNaTela não devolveu nada)`);
else {
  if (!(r.vao.piso?.aVista >= 3)) falhas.push(`o piso do vão de "${NOVO.nome}" não aparece desenhado (${JSON.stringify(r.vao.piso)})`);
  if (r.vao.piso && !r.vao.piso.naVaga) falhas.push(`o piso do vão de "${NOVO.nome}" está fora da vaga da planta`);
  if (r.vao.racks.length !== 1) falhas.push(`o vão de "${NOVO.nome}" tem ${r.vao.racks.length} racks desenhados, e o provedor tem 1 modelo`);
  for (const rack of r.vao.racks) {
    if (rack.modelo !== NOVO.modelo.id) falhas.push(`o rack desenhado no vão de "${NOVO.nome}" é de "${rack.modelo}"`);
    if (!(rack.aVista >= 3)) falhas.push(`o rack de "${NOVO.modelo.nome}" não aparece no quadro (${JSON.stringify(rack)})`);
    if (!rack.naVaga) falhas.push(`o rack de "${NOVO.modelo.nome}" está fora da vaga de "${NOVO.nome}"`);
    if (!rack.plugues.length || rack.plugues.some((pl) => !pl.encosta)) falhas.push(`o cabo da sala não encosta no rack de "${NOVO.modelo.nome}" (${JSON.stringify(rack.plugues)})`);
  }
}
// A lista ao lado diz o provedor, com as mesmas palavras do rótulo da placa.
if (r.naLista === null) falhas.push(`a lista ao lado não tem a linha de "${NOVO.nome}"`);
else if (!r.naLista.startsWith(NOVO.nome)) falhas.push(`a linha de "${NOVO.nome}" na lista diz "${r.naLista}"`);
const cabo = r.ligacoes.find((l) => l.sala === r.sala);
if (!cabo || cabo.provedor !== NOVO.id || cabo.modelo !== NOVO.modelo.id) falhas.push(`a sala ${r.sala} não tem cabo até o rack de "${NOVO.modelo.nome}" (${JSON.stringify(cabo ?? null)})`);
writeFileSync(join(saidas, `provedor-desconhecido-${forma}${sufixo}.json`), JSON.stringify({ ...r, seis, falhas }, null, 2));
if (falhas.length) {
  console.log(`REPROVADO provedor/${forma}`);
  for (const f of falhas) console.log(`  - ${f}`);
  process.exit(1);
}
const menor = (linha) => Math.min(...(seis?.linhas ?? []).filter((l) => l.provedor && (linha === "sinal") === (l.linha === "sinal")).map((l) => Math.min(l.cap, l.medido)));
console.log(`ok provedor/${forma}: vão de "${NOVO.nome}" com ${placa.racks} rack e marca genérica (${placa.selo}), cabo da sala ${r.sala} até "${NOVO.modelo.nome}", sem erro; ${r.chamadas} chamadas e ${r.triangulos} triângulos${seis ? `; com seis provedores, no andar inteiro a menor letra das placas dos provedores tem ${menor("nome")} px e o menor sinal ${menor("sinal")} px` : ""}`);
