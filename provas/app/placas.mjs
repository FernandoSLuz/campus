#!/usr/bin/env node
// Prova da legibilidade das placas dos distritos (conferência do marco 3). As placas das salas e dos
// provedores já têm a regra delas (provas/app/capturar.mjs: 11 px de maiúscula no andar inteiro a 1680 × 900,
// 13 px de perto); as dos distritos seguem a mesma:
// - no andar inteiro, os títulos de longe com 11 px ou mais, no quadro e sem cobrir um ao outro;
// - de perto (verDistritos, zoom 4,2), os títulos e as placas das sete bancadas com 13 px ou mais, sem
//   uma cobrir a outra, com as bancadas acesas e os nomes mais compridos;
// - as placas de um nível não aparecem no outro.
// Mede o que a cena montou (cena.placasDosDistritos: o tamanho de cada placa antes do atlas e a caixa na tela).
//   node provas/app/placas.mjs [forma]       forma: real (padrão), pequena ou cheia
// Sai com 1 se alguma placa ficar abaixo da letra mínima, fora do quadro ou cobrindo outra.

import { abrirNavegador } from "./navegador.mjs";
import { lerOpcaoPacote } from "./pacote.mjs";

const { pacote, resto } = lerOpcaoPacote();
const forma = resto[0] ?? "real";
const nav = await abrirNavegador({ forma, pacote, caminho: "/?movimento=parado", largura: 1680, altura: 900 });
let r;
try {
  await nav.esperarPor("window.campus?.cena?.medidas().salas > 0 && window.campus.estado.mundo");
  r = JSON.parse(
    await nav.avaliar(`(() => {
      const erros = [];
      addEventListener("error", (e) => erros.push(String(e.message)));
      const { estado, receber, cena } = window.campus;
      const m = structuredClone(estado.mundo);
      // Todas as bancadas acesas, com os rótulos mais compridos que a cena pode receber.
      const tipos = [
        { tipo: "terminal", rotulo: null }, { tipo: "navegador", rotulo: "preview_open" }, { tipo: "pergunta", rotulo: "AskUserQuestion" },
        { tipo: "delegacao", rotulo: null }, { tipo: "visual", rotulo: null }, { tipo: "pr", rotulo: null }, { tipo: "edicao", rotulo: null },
        { tipo: "mcp", rotulo: "estacao-meteorologica-xyz" }, { tipo: "generico", rotulo: "quantum_lint_formatter_0" },
      ];
      const doAndar = m.salas.filter((s) => s.projeto === estado.andar);
      doAndar.forEach((s, i) => { s.estado = "trabalhando"; s.nome = "Sala com um nome bem comprido " + i; s.ferramenta = tipos[i % tipos.length]; });
      receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
      let t = performance.now();
      const quadros = () => { for (let k = 0; k < 4; k++) cena.desenharJa((t += 1000), { inteiro: true }); };
      const vistas = [];
      cena.verTudo(); quadros();
      vistas.push({ vista: "andar inteiro", ...cena.placasDosDistritos() });
      for (const d of ["laboratorio", "doca", "maquinas"]) {
        cena.verDistritos(d, 4.2); quadros();
        vistas.push({ vista: d, ...cena.placasDosDistritos(), bancadasDesenhadas: cena.sensorNaTela().bancadas.length });
      }
      return JSON.stringify({ erros, salas: doAndar.length, vistas });
    })()`),
  );
} finally {
  await nav.fechar();
}

// Recheque do marco 3: com a doca e as máquinas em obras, em cada andar (o mais curto era o que cortava o
// título comprido), os títulos de longe ficam no quadro e não se cobrem; em 1680 × 900 e em 412 × 915.
// Em 412 × 915, de perto, as placas das bancadas aparecem (a janela baixa não pode cair no nível de longe).
const extras = [];
for (const [largura, altura] of [[1680, 900], [412, 915]]) {
  const nav2 = await abrirNavegador({ forma, pacote, caminho: "/?movimento=parado", largura, altura });
  try {
    await nav2.enviar("Emulation.setDeviceMetricsOverride", { width: largura, height: altura, deviceScaleFactor: 1, mobile: false });
    await nav2.esperarPor("window.campus?.cena?.medidas().salas > 0 && window.campus.estado.mundo");
    extras.push(
      ...JSON.parse(
        await nav2.avaliar(`(() => {
          const { estado, receber, cena } = window.campus;
          const m = structuredClone(estado.mundo);
          m.fontes = [...(m.fontes ?? []).filter((f) => f.id !== "prs" && f.id !== "agenda"), { id: "prs", estado: "erro", motivo: "no answer" }, { id: "agenda", estado: "erro", motivo: "no answer" }];
          const andares = [...new Set(m.salas.map((s) => s.projeto))];
          let t = performance.now();
          const quadros = () => { for (let k = 0; k < 4; k++) cena.desenharJa((t += 1000), { inteiro: true }); };
          receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
          const saida = [];
          const botaoAndar = (andar) => document.querySelector('#andares button[data-andar="' + andar + '"]') ?? document.querySelector('#lista button[data-andar="' + andar + '"]');
          for (const andar of andares) {
            const b = botaoAndar(andar);
            if (!b) throw new Error("botão do andar não achado: " + andar);
            b.click();
            if (estado.andar !== andar) throw new Error("não trocou para o andar " + andar + " (ficou em " + estado.andar + ")");
            quadros(); cena.verTudo(); quadros();
            const salas = cena.legibilidade().filter((l) => l.sala && l.linha === "nome").map((l) => l.cap);
            saida.push({ vista: "obras " + ${largura} + " " + andar, largura: ${largura}, salaMin: Math.min(...salas), ...cena.placasDosDistritos() });
          }
          const doAndar = m.salas.filter((s) => s.projeto === andares[0]);
          doAndar.forEach((s, i) => { s.estado = "trabalhando"; s.ferramenta = [{ tipo: "terminal", rotulo: null }, { tipo: "navegador", rotulo: null }, { tipo: "pr", rotulo: null }][i % 3]; });
          m.fontes = m.fontes.filter((f) => f.id !== "prs" && f.id !== "agenda");
          receber({ mundo: m, mudancas: [{ tipo: "tudo" }] });
          botaoAndar(andares[0])?.click();
          quadros(); cena.verDistritos("laboratorio", 4.2); quadros();
          saida.push({ vista: "laboratorio " + ${largura}, largura: ${largura}, ...cena.placasDosDistritos(), bancadasDesenhadas: cena.sensorNaTela().bancadas.length });
          return JSON.stringify(saida);
        })()`),
      ),
    );
  } finally {
    await nav2.fechar();
  }
}

const cobre = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1;
const falhas = r.erros.map((e) => `erro na página: ${e}`);
for (const v of extras) {
  const titulos = v.placas.filter((p) => p.distrito);
  if (v.vista.startsWith("obras")) {
    if (v.nivel !== "longe" || titulos.length !== 3) falhas.push(`${v.vista}: nível ${v.nivel}, ${titulos.length} títulos`);
    for (const p of titulos) {
      if (!p.noQuadro) falhas.push(`${v.vista}: título ${p.distrito} fora do quadro ${JSON.stringify(p.caixa.map(Math.round))}`);
      // A letra de longe só é cobrada na tela larga (no telefone nenhuma placa do andar inteiro se lê).
      // O mínimo é 11 px, ou a letra da sala mais apertada do andar quando nem ela chega a 11 (o andar de 24
      // salas, visto inteiro, deixa os nomes das salas em 7,4 px): o título não pode ser pior que as salas.
      const minimo = Math.min(11, v.salaMin);
      if (v.largura >= 1680 && (p.cap ?? 0) < minimo) falhas.push(`${v.vista}: título ${p.distrito} com ${p.cap} px (mínimo ${minimo})`);
    }
    for (let i = 0; i < titulos.length; i++) for (let j = i + 1; j < titulos.length; j++) if (cobre(titulos[i].caixa, titulos[j].caixa)) falhas.push(`${v.vista}: título ${titulos[i].distrito} cobre ${titulos[j].distrito}`);
  } else {
    const bancadas = v.placas.filter((p) => !p.distrito);
    if (v.nivel !== "perto") falhas.push(`${v.vista}: de perto ficou no nível ${v.nivel}`);
    if (bancadas.length !== v.bancadasDesenhadas || !bancadas.length) falhas.push(`${v.vista}: ${bancadas.length} placas para ${v.bancadasDesenhadas} bancadas`);
    for (const p of v.placas.filter((q) => q.distrito === "laboratorio" || !q.distrito)) if (!p.noQuadro && v.largura >= 1680) falhas.push(`${v.vista}: ${p.distrito ?? "bancada " + p.vaga} fora do quadro`);
  }
}
const nome = (p) => (p.distrito ? `título ${p.distrito}` : `bancada ${p.vaga} (${p.rotulo})`);
const resumo = [];
for (const v of r.vistas) {
  const inteiro = v.vista === "andar inteiro";
  if (v.nivel !== (inteiro ? "longe" : "perto")) falhas.push(`${v.vista}: nível ${v.nivel}`);
  const titulos = v.placas.filter((p) => p.distrito);
  const bancadas = v.placas.filter((p) => !p.distrito);
  if (inteiro && bancadas.length) falhas.push(`andar inteiro: ${bancadas.length} placas de bancada à vista (são do nível de perto)`);
  if (titulos.length !== 3) falhas.push(`${v.vista}: ${titulos.length} títulos de distrito (esperado 3)`);
  // De perto, a placa do distrito que se olha tem de estar no quadro; as dos vizinhos podem sair.
  const olhadas = inteiro ? v.placas : v.placas.filter((p) => p.distrito === v.vista || (!p.distrito && v.vista === "laboratorio"));
  // Uma placa por bancada desenhada (vaga sem tipo não tem bancada), e pelo menos seis acesas aqui.
  if (v.vista === "laboratorio" && (bancadas.length !== v.bancadasDesenhadas || bancadas.length < 6)) falhas.push(`laboratório: ${bancadas.length} placas para ${v.bancadasDesenhadas} bancadas`);
  const minimo = inteiro ? 11 : 13;
  for (const p of olhadas) {
    if (p.cap == null || p.cap < minimo) falhas.push(`${v.vista}: ${nome(p)} com maiúscula de ${p.cap} px (mínimo ${minimo})`);
    if (!p.noQuadro) falhas.push(`${v.vista}: ${nome(p)} fora do quadro ${JSON.stringify(p.caixa.map(Math.round))}`);
  }
  for (let i = 0; i < olhadas.length; i++) for (let j = i + 1; j < olhadas.length; j++) if (cobre(olhadas[i].caixa, olhadas[j].caixa)) falhas.push(`${v.vista}: ${nome(olhadas[i])} cobre ${nome(olhadas[j])}`);
  const caps = olhadas.map((p) => p.cap);
  resumo.push(`${v.vista} ${olhadas.length} placas, ${Math.min(...caps)} a ${Math.max(...caps)} px`);
}
if (falhas.length) {
  console.error(`falhou placas/${forma}:\n  ${falhas.join("\n  ")}`);
  process.exit(1);
}
console.log(`ok placas/${forma}: ${resumo.join("; ")}; em obras e em 412 px: ${extras.length} vistas`);
