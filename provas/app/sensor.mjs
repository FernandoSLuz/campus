#!/usr/bin/env node
// Prova do sensor (marco 3): o laboratório, a doca de PRs e a sala de máquinas no andar. Sem janela, em GL
// de software, com o relógio da prova (`?relogio=manual`) e um mundo de demonstração com o sensor posto à
// mão no andar mostrado.
//   node provas/app/sensor.mjs [forma]              forma: pequena (padrão), real ou cheia
//   node provas/app/sensor.mjs [forma] --estragos   roda a prova em cópias estragadas (temporárias,
//                                                   apagadas no fim; sem trava por fora: cada cópia pega a
//                                                   trava do navegador): cada uma tem de reprovar;
//                                                   ESTRAGO=<parte> roda só uma
// Confere:
//  1. cada distrito à vista: no "ver tudo" (o enquadre do andar) as sondas do chão de cada distrito estão no
//     quadro e a linha de visão acerta o distrito na maioria delas; de perto, cada peça (bancada, contêiner,
//     relógio) é vista sem nada na frente;
//  2. a bancada acende quando uma sala passa a usar o tipo (placa com a sala) e apaga quando ninguém usa;
//     cada vez só o retângulo dela muda na tela, e o quadro sai por recorte;
//  3. o contêiner muda com o check e com o estado, e o PR mesclado sai num caminhão que anda e some (a vaga
//     fica vazia);
//  4. o relógio muda com o último resultado e com o ligado; no modo vivo a engrenagem da tarefa que roda
//     gira (o desenho dela muda), e nos modos eventos e parado não gira;
//  5. a ferramenta inventada aparece como aparelho genérico com o rótulo: na mesa da sala e na bancada
//     genérica, acesa, com o rótulo na placa; com três inventadas de nome comprido, a placa diz a primeira e
//     "+2" e as placas das bancadas ficam cada uma na casa dela no atlas;
//  6. a fonte sem resposta vira "em obras" na doca e na sala de máquinas;
//  7. com a cena parada (modo eventos, nada mudando), nenhum quadro em 2 s.
// Grava provas/app/saidas/sensor-<forma>.json e fotos -perto/-tudo.png; sai com 1 se algo reprovar.

import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { abrirNavegador } from "./navegador.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const saidas = join(raiz, "provas/app/saidas");
const forma = process.argv[2] && !process.argv[2].startsWith("--") ? process.argv[2] : "pequena";
mkdirSync(saidas, { recursive: true });

// Os estragos: cada um quebra uma parte numa cópia da árvore; a prova, rodada lá, tem de reprovar nela.
const ESTRAGOS = [
  { parte: "distrito à vista", arquivo: "pacotes/escritorio-facetado/distritos.js", de: "z0: -14.5, z1: -10.5", para: "z0: -6.5, z1: -2.5", espera: /à vista|no quadro/ },
  { parte: "bancada acende", arquivo: "pagina/mundo-para-cena.js", de: "aceso: emUso.has(tipo) }", para: "aceso: false }", espera: /bancada/ },
  { parte: "contêiner muda", arquivo: "pacotes/escritorio-facetado/distritos.js", de: "item(`doca:${vaga}`, [pr.id, pr.estado, pr.vigia, pr.checks]", para: "item(`doca:${vaga}`, [pr.id]", espera: /contêiner/ },
  { parte: "caminhão", arquivo: "pagina/cena.js", de: "if (pr.estado === \"mesclado\" && antes && antes.estado !== \"mesclado\"", para: "if (false", espera: /caminhão/ },
  { parte: "relógio muda", arquivo: "pagina/mundo-para-cena.js", de: "ultimo: t.ultimo === \"ok\" || t.ultimo === \"falhou\" ? t.ultimo : null,", para: "ultimo: null,", espera: /relógio/ },
  { parte: "engrenagem gira", arquivo: "pagina/cena.js", de: "const angulo = (tique % 2) * (Math.PI / 8);", para: "const angulo = 0;", espera: /engrenagem/ },
  { parte: "ferramenta inventada", arquivo: "pagina/mundo-para-cena.js", de: "return { tipo: conhecido ? f.tipo : \"generico\",", para: "if (!conhecido) return null;\n  return { tipo: f.tipo,", espera: /inventada|genéric/ },
  { parte: "em obras", arquivo: "pagina/mundo-para-cena.js", de: "doca: { prs: prsSemFonte ? [] : prs, semFonte: Boolean(prsSemFonte)", para: "doca: { prs, semFonte: false", espera: /obras/ },
  { parte: "placa genérica comprida", arquivo: "pacotes/escritorio-facetado/distritos.js", de: "LETRAS_DA_BANCADA - mais.length) + mais;", para: "LETRAS_DA_BANCADA);", espera: /\+2/ },
  { parte: "cena parada", arquivo: "pagina/cena.js", de: "const giraEngrenagem = () => v.modo === \"vivo\"", para: "const giraEngrenagem = () => v.modo !== \"parado\"", espera: /parada/ },
];

if (process.argv.includes("--estragos")) {
  const selected = ESTRAGOS.filter((e) => !process.env.ESTRAGO || e.parte === process.env.ESTRAGO);
  if (!selected.length) throw new Error("No matching sensor test. Check ESTRAGO.");
  const base = mkdtempSync(join(tmpdir(), "campus-sensor-"));
  const falhou = [];
  for (const [i, e] of selected.entries()) {
    const copia = join(base, String(i));
    mkdirSync(copia, { recursive: true });
    for (const pasta of ["adaptadores", "nucleo", "pacotes", "pagina", "provas", "servidor", "package.json"]) cpSync(join(raiz, pasta), join(copia, pasta), { recursive: true, filter: (f) => !f.includes("/saidas/") });
    symlinkSync(join(raiz, "node_modules"), join(copia, "node_modules"));
    const alvo = join(copia, e.arquivo);
    const texto = readFileSync(alvo, "utf8");
    if (!texto.includes(e.de)) {
      falhou.push(`${e.parte}: o trecho a estragar não existe mais em ${e.arquivo}`);
      continue;
    }
    writeFileSync(alvo, texto.replace(e.de, e.para));
    // Atrás da trava do navegador (um por vez na máquina), como toda prova com navegador.
    const r = spawnSync("flock", ["/var/tmp/campus-navegador.lock", process.execPath, join(copia, "provas/app/sensor.mjs"), forma], { cwd: copia, encoding: "utf8", timeout: 900_000 });
    const saida = `${r.stdout}${r.stderr}`;
    const reprovou = r.status === 1 && /REPROVADO/.test(saida);
    const motivos = saida.split("\n").filter((l) => l.startsWith("  - "));
    const pegou = motivos.some((l) => e.espera.test(l));
    console.log(`${reprovou && pegou ? "reprovou (certo)" : "PASSOU (errado)"}  ${e.parte}: ${motivos.slice(0, 3).join(" | ").trim() || saida.slice(-300)}`);
    if (!reprovou || !pegou) falhou.push(`estrago "${e.parte}" ${reprovou ? "reprovou por outro motivo" : "passou"}`);
  }
  rmSync(base, { recursive: true, force: true });
  if (falhou.length) {
    console.log(`REPROVADO sensor/${forma} --estragos`);
    for (const f of falhou) console.log(`  - ${f}`);
    process.exit(1);
  }
  console.log(`ok sensor/${forma} --estragos (${selected.length} expected failures)`);
  process.exit(0);
}

const falhas = [];
const saida = { forma };
const nav = await abrirNavegador({ forma, caminho: "/?movimento=eventos&relogio=manual" });
try {
  await nav.esperarPor("window.campus?.cena?.medidas().salas > 0 && window.campus.estado.mundo");
  await nav.avaliar(`(() => {
    const c = window.campus;
    const QUADRO = 1000 / 12;
    const p = (window.prova = { t: 1_000_000 });
    const andar = c.estado.andar;
    const base = structuredClone(c.estado.mundo);
    const salas = base.salas.filter((s) => s.projeto === andar && s.estado !== "encerrada" && !s.parentesco);
    // Três salas trabalhando: terminal, o tipo inventado e uma livre (para acender o navegador).
    p.salas = salas.slice(0, 3).map((s) => s.id);
    p.estado = {
      ferramentas: { [p.salas[0]]: { tipo: "terminal", rotulo: null }, [p.salas[1]]: { tipo: "frobnicador-quantico", rotulo: "frobnicate" } },
      prs: [
        { id: "pr-a", sala: p.salas[0], numero: 7, titulo: "Probe", estado: "aberto", vigia: true, checks: "rodando" },
        { id: "pr-b", sala: null, numero: 8, titulo: "Probe", estado: "rascunho", vigia: false, checks: null },
        { id: "pr-c", sala: null, numero: 9, titulo: "Probe", estado: "fechado", vigia: false, checks: "passou" },
      ],
      agenda: [
        { id: "t-a", titulo: "Probe", ligada: true, proxima: null, ultimo: "rodando", sala: null },
        { id: "t-b", titulo: "Probe", ligada: true, proxima: null, ultimo: "ok", sala: null },
      ],
      semFonte: false,
    };
    p.mundo = () => {
      const m = structuredClone(base);
      for (const s of m.salas) {
        if (s.projeto !== andar) continue;
        if (p.salas.includes(s.id)) s.estado = "trabalhando";
        s.ferramenta = p.estado.ferramentas[s.id] ?? null;
        s.pedido = s.estado === "precisa-de-voce" ? s.pedido : null;
      }
      const proj = m.projetos.find((q) => q.id === andar);
      proj.prs = structuredClone(p.estado.prs);
      proj.agenda = structuredClone(p.estado.agenda);
      m.fontes = (m.fontes ?? []).filter((f) => !["prs", "agenda"].includes(f.id));
      if (p.estado.semFonte) m.fontes.push({ id: "prs", estado: "erro", motivo: "probe" }, { id: "agenda", estado: "erro", motivo: "probe" });
      m.voce = { ...(m.voce ?? {}), visitantes: [] };
      return m;
    };
    p.mostrar = (salto = 0) => {
      p.t += salto;
      c.estado.agoraManual = p.t;
      c.receber({ mundo: p.mundo(), mudancas: [] });
      const m0 = c.cena.medidas();
      c.cena.desenharJa(p.t);
      const m1 = c.cena.medidas();
      return m1.inteiros > m0.inteiros ? "inteiro" : m1.recortados > m0.recortados ? "recorte" : "nada";
    };
    p.andar = (ate) => {
      const quadros = [];
      while (p.t < ate) {
        p.t += QUADRO;
        c.estado.agoraManual = p.t;
        const m0 = c.cena.medidas();
        c.cena.desenharJa(p.t);
        const m1 = c.cena.medidas();
        quadros.push({ t: p.t, desenho: m1.inteiros > m0.inteiros ? "inteiro" : m1.recortados > m0.recortados ? "recorte" : "nada" });
      }
      return quadros;
    };
    p.assentar = () => {
      for (let k = 0; k < 6; k++) c.cena.desenharJa((p.t += 400), { inteiro: true });
    };
    p.ler = () => c.cena.sensorNaTela();
    p.mostrar(500);
    return p.salas.length;
  })()`);
  const rodar = async (codigo) => JSON.parse(await nav.avaliar(`JSON.stringify((() => { const p = window.prova; const c = window.campus; ${codigo} })())`));
  const nSalas = await rodar("return p.salas.length;");
  if (nSalas < 3) throw new Error(`o andar mostrado tem ${nSalas} salas (a prova pede 3)`);
  const doItem = (lido, chave) => lido?.itens.find((i) => i.chave === chave) ?? null;

  // 1. Cada distrito à vista no "ver tudo".
  const tudo = await rodar(`c.cena.verTudo(); p.assentar(); return p.ler();`);
  saida.tudo = tudo?.distritos ?? null;
  if (!tudo) falhas.push("a cena não montou os distritos do sensor");
  for (const qual of ["laboratorio", "doca", "maquinas"]) {
    const d = tudo?.distritos[qual];
    if (!d) falhas.push(`distrito ${qual} não montado`);
    else if (d.noQuadro < d.sondas || d.vistas < d.sondas * 0.7) falhas.push(`distrito ${qual} à vista no "ver tudo": ${d.noQuadro} de ${d.sondas} sondas no quadro, ${d.vistas} vendo o chão dele (esperado todas no quadro e pelo menos 70% vendo)`);
  }
  writeFileSync(join(saidas, `sensor-${forma}-tudo.png`), await nav.fotografar());

  // De perto, distrito a distrito: cada peça vista sem nada na frente.
  saida.perto = {};
  for (const qual of ["laboratorio", "doca", "maquinas"]) {
    const perto = await rodar(`c.cena.verDistritos("${qual}"); p.assentar(); return p.ler();`);
    const d = perto.distritos[qual];
    saida.perto[qual] = { distrito: d, pecas: perto.itens.filter((x) => x.chave.startsWith(qual + ":")).map((i) => [i.chave, i.noQuadro, i.livres, i.vistas, i.sondas]) };
    if (d.noQuadro < d.sondas) falhas.push(`distrito ${qual} de perto: ${d.noQuadro} de ${d.sondas} sondas no quadro`);
    for (const i of perto.itens.filter((x) => new RegExp(`^${qual}:\\d+$`).test(x.chave))) {
      if (i.noQuadro < i.sondas || i.livres < i.sondas - 1 || i.vistas < 3) falhas.push(`peça ${i.chave} de perto: ${i.noQuadro} de ${i.sondas} sondas no quadro, ${i.livres} sem nada na frente, ${i.vistas} acertando a peça (esperado todas, todas menos uma e pelo menos 3)`);
    }
    writeFileSync(join(saidas, `sensor-${forma}-${qual}.png`), await nav.fotografar());
  }

  // 5. A ferramenta inventada: aparelho genérico na mesa da sala e bancada genérica acesa com o rótulo.
  const inventada = await rodar(`const lido = p.ler(); return { ferramenta: lido.itens.find((i) => i.chave === "ferramenta:" + p.salas[1]) ?? null, bancada: lido.bancadas.find((b) => b.tipo === "generico") ?? null, placa: lido.itens.find((i) => i.chave === "laboratorio:6")?.assinatura ?? null };`);
  saida.inventada = inventada;
  if (inventada.ferramenta?.tipo !== "generico") falhas.push(`ferramenta inventada na mesa da sala: ${JSON.stringify(inventada.ferramenta?.tipo ?? null)} (esperado o aparelho genérico)`);
  if (!inventada.bancada?.aceso || inventada.bancada.rotulo !== "frobnicate" || !inventada.bancada.salas.includes((await rodar("return p.salas[1];")))) falhas.push(`ferramenta inventada na bancada genérica: ${JSON.stringify(inventada.bancada)} (esperado acesa, com o rótulo e a sala)`);
  if (!/frobnicate/.test(inventada.placa ?? "")) falhas.push(`a placa da bancada genérica não diz o rótulo da ferramenta inventada: ${inventada.placa}`);
  const salaInventada = await rodar(`c.cena.focar(p.salas[1]); p.assentar(); return p.ler().itens.find((i) => i.chave === "ferramenta:" + p.salas[1]);`);
  if (!(salaInventada?.vistas >= 3) || salaInventada.livres < salaInventada.sondas - 2) falhas.push(`a ferramenta inventada na mesa da sala: ${salaInventada?.vistas ?? 0} de ${salaInventada?.sondas ?? 18} sondas acertando a peça, ${salaInventada?.livres ?? 0} sem nada na frente (esperado pelo menos 3 e todas menos duas)`);
  writeFileSync(join(saidas, `sensor-${forma}-sala.png`), await nav.fotografar());

  // 5b. Várias ferramentas desconhecidas de nome comprido (24 letras, o teto): a placa genérica diz a primeira
  // e "+N", e cada placa de bancada fica na casa dela no atlas (1024 × 1152). Com a lista inteira, a placa
  // passaria da casa e o atlas voltaria às prateleiras (cada mudança mexeria nas outras placas).
  const longas = await rodar(`const antes = structuredClone(p.estado.ferramentas);
    p.salas.forEach((id, i) => (p.estado.ferramentas[id] = { tipo: "inventada-" + i, rotulo: ["quantum_lint_formatter_", "holographic_index_scan_", "telemetry_flux_capture_"][i] + i }));
    c.cena.verDistritos("laboratorio"); p.mostrar(300); p.assentar(); const l = p.ler();
    p.estado.ferramentas = antes; p.mostrar(300); p.assentar();
    return { atlas: l.atlasDasBancadas, placa: l.itens.find((i) => i.chave === "laboratorio:6")?.assinatura ?? null, bancada: l.bancadas.find((b) => b.tipo === "generico") ?? null };`);
  saida.longas = longas;
  if (JSON.stringify(longas.atlas) !== JSON.stringify([1024, 1152])) falhas.push(`com três ferramentas inventadas de nome comprido o atlas das placas das bancadas saiu ${JSON.stringify(longas.atlas)} (esperado [1024, 1152], cada placa na casa dela)`);
  // A placa da bancada é curta (16 letras, conferência do marco 3): a primeira, cortada, e o "+2" inteiro.
  if (!/"quantum_lint\S*… \+2( · [^"]*)?"\]$/.test(longas.placa ?? "")) falhas.push(`a placa genérica com três ferramentas inventadas devia dizer a primeira e "+2": ${longas.placa}`);
  if (!["quantum_lint_formatter_0", "holographic_index_scan_1", "telemetry_flux_capture_2"].every((r) => (longas.bancada?.rotulo ?? "").includes(r))) falhas.push(`a bancada genérica devia trazer os três rótulos: ${JSON.stringify(longas.bancada)}`);

  // Compara o antes e o depois de uma mudança, com o distrito dela de perto: o desenho de cada peça, e
  // como o quadro saiu.
  const mudar = async (codigo, rotulo, qual) => {
    const r = await rodar(`c.cena.verDistritos("${qual}"); p.assentar(); const antes = p.ler(); ${codigo}; const desenho = p.mostrar(300); const depois = p.ler(); return { antes, depois, desenho };`);
    const mudaram = r.depois.itens.filter((i) => {
      const a = doItem(r.antes, i.chave);
      return !a || a.pixels.hash !== i.pixels.hash;
    }).map((i) => i.chave);
    saida[rotulo] = { desenho: r.desenho, mudaram };
    return { ...r, mudaram };
  };
  // Só a peça muda: nenhuma outra peça cujo retângulo não cruza o dela (o piso e a vizinha que o cruzam
  // mostram o mesmo pixel dela) muda de desenho.
  const cruza = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const apenas = (r, chaves, rotulo) => {
    const telas = r.depois.itens.filter((i) => chaves.includes(i.chave)).map((i) => i.tela);
    const outras = r.mudaram.filter((k) => !chaves.includes(k) && !k.startsWith("engrenagem") && !telas.some((t) => cruza(t, doItem(r.depois, k).tela)));
    if (outras.length) falhas.push(`${rotulo}: mudaram também ${outras.join(", ")} (esperado só a peça)`);
    if (r.desenho !== "recorte") falhas.push(`${rotulo}: o quadro saiu ${r.desenho} (esperado por recorte)`);
  };

  // 2. Bancada acende e apaga.
  const acende = await mudar(`p.estado.ferramentas[p.salas[2]] = { tipo: "navegador", rotulo: null }`, "acende", "laboratorio");
  const nova = acende.depois.bancadas.find((b) => b.tipo === "navegador");
  if (!nova?.aceso || !nova.salas.includes(await rodar("return p.salas[2];"))) falhas.push(`bancada do navegador não acendeu com a sala: ${JSON.stringify(nova ?? null)}`);
  else {
    if (!acende.mudaram.includes(`laboratorio:${nova.vaga}`)) falhas.push("bancada do navegador acendeu e o desenho dela não mudou");
    apenas(acende, [`laboratorio:${nova.vaga}`, `ferramenta:${await rodar("return p.salas[2];")}`], "bancada acendendo");
  }
  const apaga = await mudar(`delete p.estado.ferramentas[p.salas[2]]`, "apaga", "laboratorio");
  const apagada = apaga.depois.bancadas.find((b) => b.tipo === "navegador");
  if (!apagada || apagada.aceso || apagada.salas.length) falhas.push(`bancada do navegador não apagou: ${JSON.stringify(apagada ?? null)}`);
  else {
    if (!apaga.mudaram.includes(`laboratorio:${apagada.vaga}`)) falhas.push("bancada do navegador apagou e o desenho dela não mudou");
    apenas(apaga, [`laboratorio:${apagada.vaga}`, `ferramenta:${await rodar("return p.salas[2];")}`], "bancada apagando");
  }

  // 3. Contêiner muda com o check e com o estado; o mesclado sai no caminhão.
  const vagaA = (r) => r.depois.itens.find((i) => i.chave.startsWith("doca:") && i.assinatura.includes('"pr-a"'))?.chave ?? null;
  const check = await mudar(`p.estado.prs[0].checks = "falhou"`, "check", "doca");
  const chaveA = vagaA(check);
  if (!chaveA || !check.mudaram.includes(chaveA)) falhas.push(`o check do PR falhou e o contêiner não mudou (${chaveA})`);
  else apenas(check, [chaveA], "contêiner com o check falhando");
  const estado = await mudar(`p.estado.prs[0].estado = "rascunho"; p.estado.prs[0].checks = "passou"`, "estadoDoPr", "doca");
  if (!estado.mudaram.includes(chaveA)) falhas.push("o PR virou rascunho e o contêiner não mudou");
  else apenas(estado, [chaveA], "contêiner virando rascunho");
  const mescla = await rodar(`p.estado.prs[0].estado = "mesclado"; const desenho = p.mostrar(300); const inicio = p.ler(); const quadros = []; for (let k = 0; k < 50; k++) { p.andar(p.t + 100); const l = p.ler(); quadros.push({ t: p.t, caminhao: l.itens.find((i) => i.chave.startsWith("caminhao:")) ?? null, saidas: l.saidas.length }); } return { desenho, inicio, quadros, fim: p.ler() };`);
  const comCaminhao = mescla.quadros.filter((q) => q.caminhao);
  const posicoes = new Set(comCaminhao.map((q) => q.caminhao.tela.join(",")));
  saida.caminhao = { saidas: mescla.inicio.saidas, quadros: comCaminhao.length, posicoes: posicoes.size, vistos: comCaminhao.filter((q) => q.caminhao.vistas > 0).length };
  if (!mescla.inicio.saidas.some((s) => s.id === "pr-a")) falhas.push("PR mesclado e nenhum caminhão saiu");
  if (comCaminhao.length < 10 || posicoes.size < 6) falhas.push(`o caminhão apareceu em ${comCaminhao.length} momentos em ${posicoes.size} lugares (esperado pelo menos 10 e 6: ele anda)`);
  if (saida.caminhao.vistos < comCaminhao.length / 2) falhas.push(`o caminhão foi visto em ${saida.caminhao.vistos} de ${comCaminhao.length} momentos`);
  if (mescla.fim.saidas.length || mescla.fim.itens.some((i) => i.chave.startsWith("caminhao:"))) falhas.push("o caminhão não sumiu depois da saída");
  if (mescla.fim.itens.some((i) => i.chave.startsWith("doca:") && i.assinatura.includes('"pr-a"'))) falhas.push("o contêiner do PR mesclado continua na doca");

  // 4. Relógio muda; a engrenagem gira só no vivo.
  const relogio = await mudar(`p.estado.agenda[1].ultimo = "falhou"`, "relogio", "maquinas");
  if (!relogio.mudaram.includes("maquinas:1")) falhas.push("a tarefa falhou e o relógio não mudou");
  else apenas(relogio, ["maquinas:1"], "relógio com a falha");
  const desliga = await mudar(`p.estado.agenda[1].ligada = false`, "desliga", "maquinas");
  if (!desliga.mudaram.includes("maquinas:1")) falhas.push("a tarefa foi desligada e o relógio não mudou");
  const engrenagem = await rodar(`const ler = () => { const i = p.ler().itens.find((x) => x.chave.startsWith("engrenagem")); return i ? i.pixels.hash : null; };
    const emEventos = []; for (let k = 0; k < 6; k++) { p.andar(p.t + 250); emEventos.push(ler()); }
    c.cena.definirMovimento("vivo"); p.mostrar(0); const vivo = []; for (let k = 0; k < 6; k++) { p.andar(p.t + 250); vivo.push(ler()); }
    c.cena.definirMovimento("parado"); p.mostrar(0); const parado = []; for (let k = 0; k < 3; k++) { p.andar(p.t + 250); parado.push(ler()); }
    c.cena.definirMovimento("eventos"); p.mostrar(0); return { emEventos, vivo, parado };`);
  saida.engrenagem = engrenagem;
  if (new Set(engrenagem.vivo.filter((h) => h !== null)).size < 2) falhas.push(`no modo vivo a engrenagem não girou (desenhos ${JSON.stringify(engrenagem.vivo)})`);
  if (engrenagem.emEventos.some((h) => h !== null) || engrenagem.parado.some((h) => h !== null)) falhas.push("a engrenagem girou fora do modo vivo");

  // 7. Cena parada: nada mudando no modo eventos, nenhum quadro.
  const parada = await rodar(`p.andar(p.t + 600); const m0 = c.cena.medidas(); const q = p.andar(p.t + 2000); const m1 = c.cena.medidas(); return { desenhados: m1.quadros + m1.inteiros - m0.quadros - m0.inteiros, quadros: q.filter((x) => x.desenho !== "nada").length };`);
  saida.parada = parada;
  if (parada.desenhados || parada.quadros) falhas.push(`com a cena parada ela desenhou ${parada.desenhados} quadros em 2 s (esperado 0)`);

  // 6. Fonte sem resposta: em obras.
  const obras = await rodar(`p.estado.semFonte = true; p.mostrar(300); return p.ler().itens.map((i) => [i.chave, i.assinatura]);`);
  const chaves = obras.map(([k]) => k);
  saida.obras = chaves.filter((k) => k.startsWith("doca") || k.startsWith("maquinas"));
  if (!chaves.includes("doca:obras") || !chaves.includes("maquinas:obras")) falhas.push(`fonte sem resposta e a doca ou a sala de máquinas não ficou em obras: ${saida.obras.join(", ")}`);
  if (chaves.some((k) => /^(doca|maquinas):\d+$/.test(k))) falhas.push("fonte sem resposta e ainda há contêiner ou relógio");
  if (!obras.some(([k, a]) => k === "doca:titulo" && /Under construction/.test(a))) falhas.push("a placa da doca não diz em obras");
  writeFileSync(join(saidas, `sensor-${forma}-obras.png`), await nav.fotografar());
} catch (erro) {
  falhas.push(`a prova não rodou: ${erro.message}`);
} finally {
  await nav.fechar();
}
writeFileSync(join(saidas, `sensor-${forma}.json`), JSON.stringify(saida, null, 2));
if (falhas.length) {
  console.log(`REPROVADO sensor/${forma}`);
  for (const f of falhas) console.log(`  - ${f}`);
  process.exit(1);
}
console.log(`ok sensor/${forma}: distritos à vista, bancada, contêiner, caminhão, relógio, engrenagem, ferramenta inventada, em obras, cena parada`);
