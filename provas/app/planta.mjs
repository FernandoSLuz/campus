#!/usr/bin/env node
// Prova da câmera quando o andar muda de tamanho. Uma coluna de salas a mais ou a menos não move nenhuma
// sala, mas move a sala dos servidores e a borda da laje. Quem olha a sala dos servidores tem de continuar
// vendo a sala dos servidores, e quem vê o andar inteiro tem de continuar vendo o andar inteiro (antes, a
// câmera ficava olhando o chão vazio). Mede o piso do primeiro vão como está desenhado (cena.vaoNaTela):
// as sondas têm de cair no quadro.
//   node provas/app/planta.mjs [forma]       forma: real (padrão), pequena ou cheia
// Sai com 1 se, depois de crescer ou encolher, o vão sair do quadro em qualquer um dos dois casos, ou se a
// câmera de um andar passar para outro, ou se a janela mudada antes do próximo quadro prender o enquadre velho.

import { abrirNavegador } from "./navegador.mjs";
import { lerOpcaoPacote } from "./pacote.mjs";

const { pacote, resto } = lerOpcaoPacote();
const forma = resto[0] ?? "real";
const nav = await abrirNavegador({ forma, pacote, caminho: "/?movimento=parado" });
let r;
try {
  await nav.esperarPor("window.campus?.cena?.medidas().salas > 0 && window.campus.estado.mundo");
  r = JSON.parse(
    await nav.avaliar(`(() => {
      const erros = [];
      addEventListener("error", (e) => erros.push(String(e.message)));
      const { estado, receber, cena } = window.campus;
      const original = structuredClone(estado.mundo);
      const andar = estado.andar;
      const doAndar = original.salas.filter((s) => s.projeto === andar);
      const maior = Math.max(...doAndar.map((s) => s.vaga));
      // Seis salas a mais no fim do andar (três colunas): só a sala dos servidores e a borda andam.
      const maiorMundo = structuredClone(original);
      for (let k = 0; k < 6; k++) maiorMundo.salas.push({ ...structuredClone(doAndar[0]), id: "planta-extra-" + k, nome: "Extra " + k, vaga: maior + 1 + k, estado: "parado", pedido: null, estagiarios: [] });
      const prov = original.provedores.find((p) => doAndar.some((s) => s.provedor === p.id))?.id;
      let t = performance.now();
      const quadros = (n = 8) => { for (let k = 0; k < n; k++) cena.desenharJa((t += 1000), { inteiro: true }); };
      const piso = () => { const p = cena.vaoNaTela(prov)?.piso; return p ? { sondas: p.sondas, noQuadro: p.noQuadro } : null; };
      const passos = [];
      const trocar = (mundo) => { receber({ mundo: structuredClone(mundo), mudancas: [{ tipo: "tudo" }] }); quadros(); };
      // 1. Olhando a sala dos servidores: cresce, encolhe.
      cena.verServidores(5); quadros();
      passos.push({ caso: "servidores", fase: "antes", piso: piso() });
      trocar(maiorMundo); passos.push({ caso: "servidores", fase: "cresceu", piso: piso() });
      trocar(original); passos.push({ caso: "servidores", fase: "encolheu", piso: piso() });
      // 2. Vendo o andar inteiro: cresce, encolhe.
      cena.verTudo(); quadros();
      passos.push({ caso: "inteiro", fase: "antes", piso: piso() });
      trocar(maiorMundo); passos.push({ caso: "inteiro", fase: "cresceu", piso: piso() });
      trocar(original); passos.push({ caso: "inteiro", fase: "encolheu", piso: piso() });
      return JSON.stringify({ prov, erros, passos });
    })()`),
  );
} finally {
  await nav.fechar();
}

// Parte 2 (conferência do marco 3): a câmera do andar anterior não passa para o andar novo, e o "ver tudo"
// de referência acompanha a janela mesmo quando ela muda antes do próximo quadro. Nos dois relógios.
const camera = {};
for (const modo of ["vivo", "parado"]) {
  const nav2 = await abrirNavegador({ forma, pacote, caminho: `/?movimento=${modo}&relogio=manual`, largura: 1680, altura: 900 });
  try {
    await nav2.esperarPor("window.campus?.cena?.medidas().salas > 0 && window.campus.estado.mundo");
    const c = JSON.parse(
      await nav2.avaliar(`(() => {
        const { estado, receber, cena } = window.campus;
        let t = 1_000_000;
        const tick = (dt = 200) => { t += dt; estado.agoraManual = t; cena.desenharJa(t, { inteiro: true }); };
        const ticks = (n = 5) => { for (let k = 0; k < n; k++) tick(); };
        const zoom = () => +cena.medidas().zoom.toFixed(2);
        const original = structuredClone(estado.mundo);
        const contar = (a) => original.salas.filter((s) => s.projeto === a).length;
        const andares = [...new Set(original.salas.map((s) => s.projeto))].sort((a, b) => contar(b) - contar(a));
        const grande = andares[0], pequeno = andares[1] ?? null;
        // A barra de andares mostra só os andares do prédio em que se está (marco 4): andar de outro prédio
        // se abre pela lista, que tem um botão por andar de cada prédio.
        const botao = (a) => document.querySelector('#andares button[data-andar="' + a + '"]') ?? document.querySelector('#lista button[data-andar="' + a + '"]');
        const irAoAndar = (a) => { botao(a)?.click(); ticks(); };
        const doAndar = original.salas.filter((s) => s.projeto === grande).sort((a, b) => a.vaga - b.vaga);
        const sala0 = doAndar[0], ultima = doAndar.at(-1);
        const menor = structuredClone(original);
        menor.salas = menor.salas.filter((s) => !(s.projeto === grande && s.vaga >= ultima.vaga - 3));
        const maior = structuredClone(original);
        for (let k = 0; k < 6; k++) maior.salas.push({ ...structuredClone(sala0), id: "cam-extra-" + k, nome: "Extra " + k, vaga: ultima.vaga + 1 + k, estado: "parado", pedido: null, estagiarios: [] });
        const receberMundo = (m) => receber({ mundo: structuredClone(m), mudancas: [{ tipo: "tudo" }] });
        const out = {};
        receberMundo(original); irAoAndar(grande);
        // A. Focado numa sala, duas mudanças de largura antes do próximo quadro: fica na sala.
        cena.focar(sala0.id); ticks();
        const zFoco = zoom();
        receberMundo(menor); receberMundo(maior); ticks();
        out.duasMudancas = { antes: zFoco, depois: zoom() };
        receberMundo(original); ticks();
        if (pequeno) {
          irAoAndar(pequeno); cena.verTudo(); ticks();
          const zPequeno = zoom();
          // B. Troca de andar no meio de um deslize: o andar novo nasce no "ver tudo" dele.
          irAoAndar(grande); cena.verTudo(); ticks();
          cena.focar(sala0.id); tick(80);
          irAoAndar(pequeno);
          out.trocaNoDeslize = { esperado: zPequeno, depois: zoom() };
          // C. Troca de andar olhando a sala dos servidores.
          irAoAndar(grande); cena.verServidores(5); ticks();
          irAoAndar(pequeno);
          out.trocaOlhandoServidores = { esperado: zPequeno, depois: zoom() };
          // E. Vista de perto pedida logo depois de trocar de andar (antes do primeiro quadro dele): fica nela.
          irAoAndar(grande);
          botao(pequeno)?.click();
          cena.verServidores(5); ticks();
          out.pertoLogoDepoisDaTroca = { esperado: 5, depois: zoom() };
          irAoAndar(grande);
        }
        cena.verTudo(); ticks();
        // F (marco 4): arrastar ou dar zoom no meio do deslize de entrarNoPredio cancela (fica no campus, não entra).
        if (original.ambientes.length > 1 && ${JSON.stringify(modo)} === "vivo") {
          const localId = original.ambientes.find((a) => a.local).id;
          const tela = document.getElementById("tela");
          const rect = tela.getBoundingClientRect();
          const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
          cena.irPara({ nivel: "campus" }); ticks();
          cena.irPara({ nivel: "predio", id: localId });
          tick(100);
          tela.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, clientX: cx, clientY: cy, bubbles: true }));
          tela.dispatchEvent(new PointerEvent("pointermove", { pointerId: 1, clientX: cx + 25, clientY: cy + 10, bubbles: true }));
          tela.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, clientX: cx + 25, clientY: cy + 10, bubbles: true }));
          ticks();
          out.cancelarNoArrasto = { campus: cena.nivel().campus, nivel: cena.nivel().nivel };
          // Mesmo caso com zoom (wheel) no meio do deslize.
          cena.irPara({ nivel: "campus" }); ticks();
          cena.irPara({ nivel: "predio", id: localId });
          tick(100);
          tela.dispatchEvent(new WheelEvent("wheel", { deltaY: 120, clientX: cx, clientY: cy, bubbles: true, cancelable: true }));
          ticks();
          out.cancelarNoZoom = { campus: cena.nivel().campus, nivel: cena.nivel().nivel };
          // G (marco 4): afastar gradualmente com a roda do mouse a partir de uma sala passa por "predio" antes de "campus".
          cena.focar(sala0.id); ticks();
          const vistos = [cena.nivel().nivel];
          for (let k = 0; k < 25 && cena.nivel().nivel !== "campus"; k++) {
            tela.dispatchEvent(new WheelEvent("wheel", { deltaY: 120, clientX: cx, clientY: cy, bubbles: true, cancelable: true }));
            tick(50);
            const nv = cena.nivel().nivel;
            if (vistos.at(-1) !== nv) vistos.push(nv);
          }
          out.zoomOutNiveis = vistos;
          // H (marco 4): zoom na fachada de prédio redimensiona as placas (nada gigante nem tampando a fachada).
          const remoto = original.ambientes.find((a) => !a.local);
          if (remoto && cena.pacote?.()?.grupos?.campus) {
            cena.irPara({ nivel: "predio", id: remoto.id, fachada: true }); ticks();
            const c = cena.campus();
            const p = c.predios.find((x) => x.id === remoto.id);
            const a = p?.placaNaTela ? Math.round(p.placaNaTela[3] - p.placaNaTela[1]) : null;
            const l = p?.placaNaTela ? Math.round(p.placaNaTela[2] - p.placaNaTela[0]) : null;
            const todas = [...c.predios.map((x) => x.placaNaTela), ...c.pontes.map((x) => x.placaNaTela)].filter(Boolean);
            const maiorAltura = Math.max(0, ...todas.map((r) => Math.round(r[3] - r[1])));
            out.fachadaPlaca = { altura: a, largura: l, maiorAltura, noQuadro: p?.placaNaTela ? (p.placaNaTela[0] >= 0 && p.placaNaTela[1] >= 0 && p.placaNaTela[2] <= tela.clientWidth && p.placaNaTela[3] <= tela.clientHeight) : false, livre: p?.placaLivre };
          }
          cena.irPara({ nivel: "predio", id: localId }); ticks();
          cena.verTudo(); ticks();
        }
        receberMundo(maior);
        return JSON.stringify(out);
      })()`),
    );
    // D. Janela redimensionada antes do próximo quadro depois de o andar crescer.
    await nav2.enviar("Emulation.setDeviceMetricsOverride", { width: 800, height: 900, deviceScaleFactor: 1, mobile: false });
    await new Promise((ok) => setTimeout(ok, 200));
    c.janela = JSON.parse(
      await nav2.avaliar(`(() => {
        const { estado, cena } = window.campus;
        let t = 5_000_000;
        const ticks = () => { for (let k = 0; k < 5; k++) { t += 200; estado.agoraManual = t; cena.desenharJa(t, { inteiro: true }); } };
        ticks();
        const depois = +cena.medidas().zoom.toFixed(2);
        cena.verTudo(); ticks();
        return JSON.stringify({ esperado: +cena.medidas().zoom.toFixed(2), depois });
      })()`),
    );
    camera[modo] = c;
  } finally {
    await nav2.fechar();
  }
}

const falhas = [...r.erros.map((e) => `erro na página: ${e}`)];
for (const [modo, c] of Object.entries(camera)) {
  if (Math.abs(c.duasMudancas.depois - c.duasMudancas.antes) > 0.5) falhas.push(`${modo}: focado numa sala, duas mudanças antes do quadro levaram o zoom de ${c.duasMudancas.antes} a ${c.duasMudancas.depois}`);
  for (const k of ["trocaNoDeslize", "trocaOlhandoServidores", "pertoLogoDepoisDaTroca", "janela"]) {
    if (!c[k]) continue;
    if (Math.abs(c[k].depois - c[k].esperado) > 0.5) falhas.push(`${modo}: ${k}: zoom ${c[k].depois}, esperado ${c[k].esperado}`);
  }
  if (c.cancelarNoArrasto && (!c.cancelarNoArrasto.campus || c.cancelarNoArrasto.nivel !== "campus")) falhas.push(`${modo}: arrastar no meio do deslize de entrarNoPredio entrou no andar (${JSON.stringify(c.cancelarNoArrasto)})`);
  if (c.cancelarNoZoom && (!c.cancelarNoZoom.campus || c.cancelarNoZoom.nivel !== "campus")) falhas.push(`${modo}: dar zoom no meio do deslize de entrarNoPredio entrou no andar (${JSON.stringify(c.cancelarNoZoom)})`);
  if (c.zoomOutNiveis && JSON.stringify(c.zoomOutNiveis) !== JSON.stringify(["sala", "predio", "campus"])) falhas.push(`${modo}: afastar pela roda a partir da sala passou por ${JSON.stringify(c.zoomOutNiveis)}, esperado ["sala","predio","campus"]`);
  if (c.fachadaPlaca && (!c.fachadaPlaca.noQuadro || c.fachadaPlaca.maiorAltura > 140)) falhas.push(`${modo}: zoom de fachada deixou placa gigante ou fora do quadro (${JSON.stringify(c.fachadaPlaca)})`);
}
for (const p of r.passos) {
  if (!p.piso || p.piso.sondas === 0) falhas.push(`${p.caso}/${p.fase}: o vão de ${r.prov} não foi medido`);
  // O andar inteiro tem de mostrar o vão inteiro; olhando de perto, pelo menos 60% dele.
  else if (p.piso.noQuadro < (p.caso === "inteiro" ? p.piso.sondas : Math.ceil(p.piso.sondas * 0.6))) falhas.push(`${p.caso}/${p.fase}: só ${p.piso.noQuadro} de ${p.piso.sondas} sondas do piso do vão no quadro`);
}
if (falhas.length) {
  console.error(`falhou planta/${forma}:\n  ${falhas.join("\n  ")}`);
  process.exit(1);
}
const casos = Object.values(camera).reduce((n, c) => n + Object.keys(c).length, 0);
console.log(`ok planta/${forma}: ${r.passos.map((p) => `${p.caso}/${p.fase} ${p.piso.noQuadro}/${p.piso.sondas}`).join(", ")}; câmera: ${casos} casos (troca de andar ${camera.vivo.trocaNoDeslize ? "com" : "sem"} segundo andar)`);
