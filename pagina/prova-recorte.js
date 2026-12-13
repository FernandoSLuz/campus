// Prova do recorte: a cena que só redesenha os retângulos que mudaram tem de dar, pixel a pixel, o mesmo
// quadro que a cena que desenha tudo. Duas cenas do mesmo mundo, com a mesma câmera e o mesmo relógio:
// "a" passa pelos instantes só com recortes (sem quadro inteiro no meio, a não ser quando a câmera ou
// uma sala muda, que é quando a cena de verdade também desenha tudo), "b" desenha tudo a cada instante.
// O roteiro cobre quem digita, um subagente entrando pela porta e sentando (com a baia dele subindo e o
// selo aparecendo e sumindo), ele saindo (com a baia sendo desmontada), uma sala remontada (com a festa de quem concluiu) e duas aproximações.
// O sensor (marco 3) entra no mesmo roteiro: o andar tem ferramentas nas salas, PRs na doca e tarefas na
// sala de máquinas (uma rodando: a engrenagem gira o tempo todo), e no fim uma bancada acende e apaga, um
// contêiner muda, um PR é mesclado e sai no caminhão, um relógio muda e um visitante chega e vai embora.
// Com `estragar`, "a" esquece a caixa de antes de cada pessoa: a prova tem de reprovar. Com
// `estragar = "pulso"`, "a" redesenha o pulso dos cabos sem teste de profundidade: também tem de reprovar.
// Com `estragar = "sensor"`, "a" esquece a caixa de antes de cada peça do sensor que muda: também.

import { cenaComPacote } from "./carregar-pacote.js";
import { andarEmFoco, entradasESaidas, TETO_DE_BAIAS } from "./mundo-para-cena.js";

export async function provarRecorte({ mundo: original, estragar = false, largura = 1280, altura = 720, antialias, ritmo }) {
  const telas = [0, 1].map(() => {
    const c = document.createElement("canvas");
    Object.assign(c.style, { position: "fixed", left: "0", top: "0", width: `${largura}px`, height: `${altura}px` });
    document.body.append(c);
    return c;
  });
  // Os estragos do marco 4: o arquivo, o campus e o foco esquecem a caixa de antes; a âncora não leva a câmera junto.
  const ESTRAGOS = { pulso: "pulso-estragado", sensor: "sensor-estragado", arquivo: "arquivo-estragado", campus: "campus-estragado", foco: "foco-estragado", ancora: "ancora-estragada" };
  const { criarCena } = await cenaComPacote();
  const a = criarCena(telas[0], { modo: "vivo", recorte: ESTRAGOS[estragar] ?? (estragar ? "estragado" : true), relogioManual: true, antialias, ritmo });
  const b = criarCena(telas[1], { modo: "vivo", recorte: false, relogioManual: true, antialias, ritmo });
  const andar = andarEmFoco(original);
  const mundo = comSensor(original, andar);
  const doAndar = mundo.salas.filter((s) => s.projeto === andar);
  // A sala onde alguém entra: a primeira trabalhando com baia livre.
  const entra = doAndar.find((s) => s.estado === "trabalhando" && (s.estagiarios ?? []).length < TETO_DE_BAIAS) ?? doAndar[0];
  const livre = Array.from({ length: TETO_DE_BAIAS }, (_, i) => i).find((i) => !(entra.estagiarios ?? []).some((e) => e.baia === i));
  const novo = { id: "prova-recorte-sub", nome: "Probe subagent", estado: "trabalhando", provedor: entra.provedor, modelo: entra.modelo, baia: livre };
  // A sala que muda de estado (é remontada e quem estava nela comemora).
  const muda = doAndar.find((s) => s.id !== entra.id && s.estado !== "concluido") ?? doAndar[0];
  const com = (m, id, f) => ({ ...m, salas: m.salas.map((s) => (s.id === id ? f(s) : s)) });

  let atual = mundo;
  const T0 = 100_000;
  const passos = [];
  const mostrar = (proximo, t) => {
    const eventos = entradasESaidas(atual, proximo);
    atual = proximo;
    for (const c of [a, b]) c.mostrar(proximo, [{ tipo: "tudo" }], andar, { eventos, agora: t });
    return eventos.map((e) => `${e.tipo} ${e.id}`);
  };
  const desenhar = (t, rotulo) => {
    const antes = a.medidas();
    a.desenharJa(t);
    b.desenharJa(t, { inteiro: true });
    const depois = a.medidas();
    const pa = a.lerPixels();
    const pb = b.lerPixels();
    let diferentes = 0;
    let maior = 0;
    let onde = null;
    for (let i = 0; i < pa.length; i += 4) {
      const d = Math.max(Math.abs(pa[i] - pb[i]), Math.abs(pa[i + 1] - pb[i + 1]), Math.abs(pa[i + 2] - pb[i + 2]));
      if (d && !onde) onde = [(i / 4) % largura, Math.floor(i / 4 / largura)];
      if (d) diferentes++;
      if (d > maior) maior = d;
    }
    passos.push({
      t: t - T0,
      rotulo,
      desenho: depois.recortados > antes.recortados ? "recorte" : depois.inteiros > antes.inteiros ? "inteiro" : "nada",
      passadas: depois.passadas - antes.passadas,
      andando: depois.andando,
      // Triângulos da obra (a baia subindo ou sendo desmontada) desenhados neste instante.
      obra: Object.values(a.obras().desenhadas).reduce((n, x) => n + x, 0),
      diferentes,
      maior,
      onde,
      recortes: diferentes ? depois.ultimosRecortes : undefined,
    });
  };
  const zoom = (f) => {
    for (const c of [a, b]) c.zoomJa(f);
  };

  for (const c of [a, b]) c.mostrar(mundo, [{ tipo: "tudo" }], andar, { agora: T0 });
  desenhar(T0, "primeiro quadro");
  for (const dt of [83, 167, 250]) desenhar(T0 + dt, "digitando");
  const entrou = mostrar(com(atual, entra.id, (s) => ({ ...s, estagiarios: [...(s.estagiarios ?? []), novo], subagentes: { ...s.subagentes, ativos: s.subagentes.ativos + 1 } })), T0 + 300);
  desenhar(T0 + 333, `entrou (${entrou.join(", ")}): sala remontada`);
  // A baia de quem entra sobe em 1,4 s (ele espera e depois anda): os quadros da obra saem por recorte.
  for (const dt of [500, 700, 900, 1200, 1500, 1700, 2400, 3200, 4200]) desenhar(T0 + dt, "baia subindo, andando até ela, selo +1, sentando");
  zoom(0.75);
  desenhar(T0 + 4300, "aproximou");
  desenhar(T0 + 4383, "digitando de perto");
  const saiu = mostrar(com(atual, entra.id, (s) => ({ ...s, estagiarios: (s.estagiarios ?? []).filter((e) => e.id !== novo.id) })), T0 + 4400);
  desenhar(T0 + 4450, `saiu (${saiu.join(", ")}): sala remontada`);
  // Quem sai levanta e anda; a baia dele é desmontada 0,7 s depois, em 1 s.
  for (const dt of [5000, 5300, 5500, 5700, 5900, 6100, 6300, 6600, 7000]) desenhar(T0 + dt, "saindo pela porta, baia desmontada, selo de visto");
  mostrar(com(atual, muda.id, (s) => ({ ...s, estado: "concluido" })), T0 + 7100);
  desenhar(T0 + 7150, `sala ${muda.id} concluída: remontada`);
  desenhar(T0 + 7600, "festa de quem concluiu");
  zoom(0.8);
  desenhar(T0 + 7700, "aproximou de novo");
  desenhar(T0 + 8000, "festa de perto");
  // O sensor: cada mudança suja só a peça dela (e o caminhão e o visitante andam por recorte).
  const sensorDe = (m) => m.projetos.find((p) => p.id === andar);
  const comProjeto = (m, f) => ({ ...m, projetos: m.projetos.map((p) => (p.id === andar ? f(p) : p)) });
  // A sala do terminal passa a usar o navegador (a bancada dele acende, a do terminal apaga) e volta.
  const doTerminal = atual.salas.find((s) => s.projeto === andar && s.ferramenta?.tipo === "terminal");
  const T1 = T0 + 9000;
  desenhar(T1, "sensor parado, engrenagem girando");
  mostrar(com(atual, doTerminal.id, (s) => ({ ...s, ferramenta: { tipo: "navegador", rotulo: null } })), T1 + 100);
  desenhar(T1 + 150, "bancada do navegador acende, a do terminal apaga");
  mostrar(com(atual, doTerminal.id, (s) => ({ ...s, ferramenta: { tipo: "terminal", rotulo: null } })), T1 + 400);
  desenhar(T1 + 450, "bancada do terminal acende, a do navegador apaga");
  const pr0 = sensorDe(atual).prs[0];
  mostrar(comProjeto(atual, (p) => ({ ...p, prs: p.prs.map((q) => (q.id === pr0.id ? { ...q, checks: "falhou" } : q)) })), T1 + 600);
  desenhar(T1 + 650, "check falhou");
  mostrar(comProjeto(atual, (p) => ({ ...p, prs: p.prs.map((q) => (q.id === pr0.id ? { ...q, estado: "rascunho", checks: "passou" } : q)) })), T1 + 800);
  desenhar(T1 + 850, "contêiner virou rascunho, check passou");
  mostrar(comProjeto(atual, (p) => ({ ...p, prs: p.prs.map((q) => (q.id === pr0.id ? { ...q, estado: "mesclado" } : q)) })), T1 + 1000);
  for (const dt of [1050, 1300, 1700, 2100, 2500, 2900, 3300, 3700, 4300]) desenhar(T1 + dt, "mesclado: o caminhão chega, carrega e sai");
  const tarefa = sensorDe(atual).agenda.find((t) => t.ultimo !== "rodando");
  mostrar(comProjeto(atual, (p) => ({ ...p, agenda: p.agenda.map((t) => (t.id === tarefa.id ? { ...t, ultimo: "falhou", ligada: false } : t)) })), T1 + 4400);
  desenhar(T1 + 4450, "relógio: desligado, último falhou");
  mostrar({ ...atual, voce: { ...(atual.voce ?? {}), visitantes: [{ id: "prova-visitante", sala: null, desde: T1, ate: null }] } }, T1 + 4600);
  for (const dt of [4650, 5000, 5500, 6000, 6600, 7400]) desenhar(T1 + dt, "visitante chegando à praça");
  mostrar({ ...atual, voce: { ...(atual.voce ?? {}), visitantes: [] } }, T1 + 7500);
  for (const dt of [7550, 8000, 8600, 9200, 10200]) desenhar(T1 + dt, "visitante indo embora");
  const T2 = T1 + 11000;
  const sensor = { comMudanca: passos.filter((p) => p.t >= T1 - T0 && p.t < T2 - T0), moveis: a.medidas().moveis, montagens: a.medidas().montagensDoSensor };

  // O arquivo (marco 4): uma sala encerrada entra no porão sem sair do andar (só a caixa e a placa mudam),
  // e uma sala do andar vai ao arquivo e acorda: a caixa dela sobe do porão e voa até a vaga.
  const comProjetoArquivo = (m, d) => ({ ...m, projetos: m.projetos.map((p) => (p.id === andar ? { ...p, arquivo: (p.arquivo ?? 0) + d } : p)) });
  const molde = atual.salas.find((x) => x.projeto === andar && !x.arquivada);
  desenhar(T2, "arquivo parado");
  mostrar(comProjetoArquivo({ ...atual, salas: [...atual.salas, { ...molde, id: "prova-arquivada", nome: "Probe archived", estado: "encerrada", arquivada: true, vaga: null, estagiarios: [], subagentes: { ativos: 0, total: 0 } }] }, 1), T2 + 100);
  desenhar(T2 + 150, "uma caixa nova no porão, a placa conta mais uma");
  const dorme = atual.salas.find((x) => x.projeto === andar && !x.arquivada && x.id !== entra.id && x.id !== muda.id && x.estado !== "trabalhando" && !(x.estagiarios ?? []).length) ?? atual.salas.find((x) => x.projeto === andar && !x.arquivada && x.id !== entra.id);
  const vagaDela = dorme.vaga;
  mostrar(comProjetoArquivo(com(atual, dorme.id, (x) => ({ ...x, arquivada: true, estado: "encerrada", vaga: null, estagiarios: [] })), 1), T2 + 300);
  desenhar(T2 + 350, `sala ${dorme.id} vai ao arquivo`);
  mostrar(comProjetoArquivo(com(atual, dorme.id, (x) => ({ ...x, arquivada: false, estado: "parado", vaga: vagaDela })), -1), T2 + 600);
  desenhar(T2 + 650, `sala ${dorme.id} acorda: volta à vaga ${vagaDela}`);
  for (const dt of [800, 1000, 1200, 1400, 1700, 2000, 2300, 2500]) desenhar(T2 + dt, "a caixa sobe do porão e voa até a vaga");
  const arquivo = { comMudanca: passos.filter((p) => p.t >= T2 - T0), voos: a.medidas().voos };

  // Repetir a chegada de perto. Na vista geral, o recorte de um
  // vizinho pode acabar limpando o rastro mesmo com o estrago ligado.
  for (const c of [a, b]) c.focar(entra.id);
  desenhar(T2 + 2900, "enquadra a porta da sala");
  const pessoal = atual;
  mostrar(com(atual, entra.id, (s) => ({
    ...s, estagiarios: [...(s.estagiarios ?? []), novo], subagentes: { ...s.subagentes, ativos: s.subagentes.ativos + 1 },
  })), T2 + 3000);
  for (const dt of [3050, 3950, 4430, 4640, 4990, 5400, 6150, 7350]) desenhar(T2 + dt, "chegada de perto");
  mostrar(pessoal, T2 + 7400);
  for (const dt of [7450, 7790, 8130, 8570, 8980, 9310, 9980, 11000]) desenhar(T2 + dt, "saída de perto");
  for (const c of [a, b]) c.verTudo();
  desenhar(T2 + 11500, "retorno ao andar");

  // O campus (marco 4): a câmera sobe; o alarme de um prédio muda, o vínculo da ponte muda, o prédio
  // atualiza (andaimes sobem, a placa conta, descem), alguém atravessa a ponte e o foco do teclado anda.
  const T3 = T2 + 12000;
  const marcaCampus = passos.length;
  for (const c of [a, b]) c.irPara({ nivel: "campus" });
  desenhar(T3, "campus (a câmera sobe)");
  desenhar(T3 + 600, "campus parado");
  const outro = atual.ambientes.find((x) => !x.local && x.alcancavel !== false) ?? atual.ambientes.find((x) => !x.local);
  const local = atual.ambientes.find((x) => x.local);
  const comAmbiente = (m, id, f) => ({ ...m, ambientes: m.ambientes.map((x) => (x.id === id ? f(x) : x)) });
  // Forma com um prédio só (a pequena): sem outro prédio não há alarme alheio, ponte, atualização, travessia nem
  // troca de âncora; o trecho fica com a subida da câmera e o foco, e diz que só tinha o local.
  if (outro) {
  mostrar(comAmbiente(atual, outro.id, (x) => ({ ...x, alarme: x.alarme === "cpu" ? "disco" : "cpu" })), T3 + 700);
  desenhar(T3 + 750, `alarme de ${outro.id} muda`);
  mostrar(comAmbiente(atual, outro.id, (x) => ({ ...x, vinculo: { ...(x.vinculo ?? {}), acesso: x.vinculo?.acesso === "full-access" ? "approval-required" : "full-access" } })), T3 + 900);
  desenhar(T3 + 950, `a ponte de ${outro.id} muda de acesso`);
  mostrar(comAmbiente(atual, outro.id, (x) => ({ ...x, atualizando: { ate: (atual.agora ?? 0) + 20_000 } })), T3 + 1100);
  for (const dt of [1150, 1400, 1700, 2000, 2300, 2700, 3200, 4200]) desenhar(T3 + dt, "andaimes sobem, a placa conta");
  mostrar(comAmbiente(atual, outro.id, (x) => ({ ...x, atualizando: null })), T3 + 4300);
  for (const dt of [4350, 4700, 5100, 5500, 6000]) desenhar(T3 + dt, "andaimes descem");
  const viaja = atual.salas.find((x) => !x.arquivada && atual.projetos.find((p) => p.id === x.projeto)?.ambiente === outro.id) ?? doAndar[0];
  mostrar({ ...atual, passagens: [{ sala: viaja.id, de: outro.id, para: local.id, desde: atual.agora ?? 0 }] }, T3 + 6100);
  for (const dt of [6150, 7000, 8000, 9500, 11000, 12500, 14000, 16000, 17500, 18300]) desenhar(T3 + dt, "atravessa a ponte com a caixa");
  mostrar({ ...atual, passagens: [] }, T3 + 18400);
  desenhar(T3 + 18450, "chegou");
  }
  for (const [k, tecla] of ["ArrowRight", "ArrowDown", "ArrowLeft"].entries()) {
    for (const c of [a, b]) c.tecla(tecla);
    desenhar(T3 + 18600 + k * 150, `foco anda (${tecla})`);
  }
  // A troca de âncora (outro prédio passa a ser o do andar) não muda nada de lugar na tela: o quadro de antes
  // e o de depois, os dois inteiros, têm de ser iguais.
  a.desenharJa(T3 + 19500, { inteiro: true });
  const antesDaTroca = a.lerPixels().slice();
  const andarDoOutro = outro && atual.projetos.find((p) => p.ambiente === outro.id && atual.salas.some((x) => x.projeto === p.id && !x.arquivada))?.id;
  let trocaDeAncora = null;
  if (andarDoOutro) {
    a.mostrar(atual, [{ tipo: "tudo" }], andarDoOutro, { agora: T3 + 19600 });
    a.desenharJa(T3 + 19700, { inteiro: true });
    const depois = a.lerPixels();
    let diferentes = 0;
    let mudados = 0;
    let maior = 0;
    const onde = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < depois.length; i += 4) {
      const d = Math.max(Math.abs(depois[i] - antesDaTroca[i]), Math.abs(depois[i + 1] - antesDaTroca[i + 1]), Math.abs(depois[i + 2] - antesDaTroca[i + 2]));
      if (!d) continue;
      diferentes++;
      // Mudar de lugar muda a cor do pixel inteiro; a conta do ponto flutuante (o deslocamento da âncora) muda 1 nível.
      if (d > 8) mudados++;
      maior = Math.max(maior, d);
      const [x, y] = [(i / 4) % largura, Math.floor(i / 4 / largura)];
      [onde[0], onde[1], onde[2], onde[3]] = [Math.min(onde[0], x), Math.min(onde[1], y), Math.max(onde[2], x), Math.max(onde[3], y)];
    }
    trocaDeAncora = { de: andar, para: andarDoOutro, diferentes, mudados, maior, onde: diferentes ? onde : null, ancora: a.campus().ancora };
  }
  const campus = { comMudanca: passos.slice(marcaCampus), anuncios: a.nivel().anuncios };

  for (const c of telas) c.remove();
  const comDiferenca = passos.filter((p) => p.diferentes > 0);
  return {
    pacote: a.pacote(),
    estragado: estragar,
    perfil: a.medidas().perfil,
    // O pulso dos cabos: quantas vezes "a" redesenhou só o topo dos pedaços que mudaram, e quantos pedaços.
    pulsos: a.medidas().pulsos,
    pecasDoPulso: a.medidas().pecasDoPulso,
    tela: [largura, altura],
    sala: entra.id,
    instantes: passos.length,
    recortes: passos.filter((p) => p.desenho === "recorte").length,
    // Instantes com a obra desenhada que saíram por recorte: subindo (antes de quem sai) e sendo desmontada.
    obraPorRecorte: [passos.filter((p) => p.desenho === "recorte" && p.obra && p.t < 4400).length, passos.filter((p) => p.desenho === "recorte" && p.obra && p.t >= 4400).length],
    inteiros: passos.filter((p) => p.desenho === "inteiro").length,
    comDiferenca: comDiferenca.length,
    pixelsDiferentes: passos.reduce((n, p) => n + p.diferentes, 0),
    // O trecho do sensor: instantes, quantos por recorte e quantos com diferença.
    arquivo: resumo(arquivo.comMudanca, { voos: arquivo.voos }),
    campus: resumo(campus.comMudanca, { trocaDeAncora, soLocal: !outro, predios: atual.ambientes.length }),
    sensor: { instantes: sensor.comMudanca.length, recortes: sensor.comMudanca.filter((p) => p.desenho === "recorte").length, inteiros: sensor.comMudanca.filter((p) => p.desenho === "inteiro").length, comDiferenca: sensor.comMudanca.filter((p) => p.diferentes > 0).length, moveis: sensor.moveis, montagens: sensor.montagens },
    passos,
  };
}

/** Instantes de um trecho: quantos, por recorte, inteiros e com diferença. */
function resumo(passos, mais = {}) {
  return { instantes: passos.length, recortes: passos.filter((p) => p.desenho === "recorte").length, inteiros: passos.filter((p) => p.desenho === "inteiro").length, nada: passos.filter((p) => p.desenho === "nada").length, comDiferenca: passos.filter((p) => p.diferentes > 0).length, pixelsDiferentes: passos.reduce((n, p) => n + p.diferentes, 0), ...mais };
}

/**
 * O mundo da prova com o sensor no andar: a ferramenta das duas primeiras salas que trabalham (a segunda,
 * um tipo inventado), três PRs (um vigiado com check rodando) e duas tarefas (uma rodando).
 */
function comSensor(mundo, andar) {
  const trabalhando = mundo.salas.filter((s) => s.projeto === andar && s.estado === "trabalhando").map((s) => s.id);
  if (!trabalhando.length) throw new Error("o andar da prova não tem sala trabalhando");
  const ferramentas = { [trabalhando[0]]: { tipo: "terminal", rotulo: null }, [trabalhando[1]]: { tipo: "generico", rotulo: "frobnicate" } };
  return {
    ...mundo,
    salas: mundo.salas.map((s) => (s.projeto !== andar ? s : { ...s, ferramenta: ferramentas[s.id] ?? null })),
    projetos: mundo.projetos.map((p) =>
      p.id !== andar
        ? p
        : {
            ...p,
            prs: [
              { id: "prova-pr-1", sala: trabalhando[0] ?? null, numero: 101, titulo: "Probe", estado: "aberto", vigia: true, checks: "rodando" },
              { id: "prova-pr-2", sala: null, numero: 102, titulo: "Probe", estado: "rascunho", vigia: false, checks: null },
              { id: "prova-pr-3", sala: null, numero: 103, titulo: "Probe", estado: "fechado", vigia: false, checks: "passou" },
            ],
            agenda: [
              { id: "prova-tarefa-1", titulo: "Probe", ligada: true, proxima: null, ultimo: "rodando", sala: null },
              { id: "prova-tarefa-2", titulo: "Probe", ligada: true, proxima: null, ultimo: "ok", sala: null },
            ],
          },
    ),
    fontes: (mundo.fontes ?? []).filter((f) => !["prs", "agenda"].includes(f.id)),
    voce: { ...(mundo.voce ?? {}), visitantes: [] },
  };
}
