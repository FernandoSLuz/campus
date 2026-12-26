// O espelho em texto: tudo o que o mundo mostra, dito em palavras. A lista lateral da página e os
// testes leem daqui, e o desenho 3D usa as mesmas frases nas placas, para os dois não divergirem.
// As palavras saem de `textos.js`: aqui fica só como elas se juntam.

import { faltaAte } from "./mundo.js";
import { capabilitiesFor, historyCount, isSessionView, sessionCount, sessionStamp } from "./tools.js";
import { T, percentual } from "./textos.js";
import { escopoDaJanela, limitesDaCota, nomeDoCentro } from "./uso.js";

export const NOME_DO_ESTADO = T.estado;
export const NOME_DO_PEDIDO = T.pedido;
export const NOME_DO_ESFORCO = T.esforco;
/** Quantos subagentes ativos são citados pelo nome na linha da sala; o resto vira "+N more". */
export const TETO_DE_SUBAGENTES_NA_FRASE = 3;
/** Subagente ativo: trabalhando ou esperando você (a mesma conta de `sala.subagentes.ativos`). */
const ATIVO = new Set(["trabalhando", "precisa-de-voce"]);

// A child request belongs to the child, even if only the parent has a URL.
export function requestDestination(room) {
  const request = room.pedido;
  return request?.link ?? (request?.de ? null : room.link);
}

export function esperaEmTexto(desde, agora) {
  const min = Math.max(0, Math.round((agora - desde) / 60000));
  return min < 1 ? T.agora : T.ha(min);
}

export function modeloDe(mundo, id, provedor = null) {
  const dono = mundo.provedores.find((p) => p.id === provedor);
  const modelo = dono?.modelos.find((m) => m.id === id);
  if (modelo) return { ...modelo, provedor: dono.id, nomeDoProvedor: dono.nome };
  for (const p of mundo.provedores) for (const m of p.modelos) if (m.id === id) return { ...m, provedor: p.id, nomeDoProvedor: p.nome };
  return id ? { id, nome: id, niveis: [], provedor: null, nomeDoProvedor: null } : null;
}

export function esforcoEmTexto(valor) {
  return T.esforcoEmFrase(valor ? (T.esforco[valor] ?? valor) : null);
}

/** O nome da tela aberta: pelo tipo (navegador, aparelho); tipo desconhecido usa o título que veio. */
export const nomeDaTela = (tela) => T.tela[tela?.tipo] ?? tela?.titulo ?? T.telaGenerica;

/** A ferramenta em uso numa sala: "Reading code (Read)"; sem ferramenta, null. Tipo desconhecido diz "Tool". */
export function ferramentaEmTexto(ferramenta) {
  if (!ferramenta) return null;
  return T.sensor.emUso(T.sensor.ferramenta[ferramenta.tipo] ?? T.sensor.ferramenta.generico, ferramenta.rotulo ?? null);
}

/** Um PR em texto: `nome` ("#12 Título") e `detalhe` (estado, vigia, checagens enquanto aberto). */
export function prEmTexto(pr) {
  const nome = `${T.sensor.numeroDoPr(pr.numero)} ${pr.titulo ?? T.sensor.prSemTitulo}`;
  const partes = [T.sensor.pr[pr.estado] ?? pr.estado];
  if (pr.vigia) partes.push(T.sensor.vigia);
  // Checagem só diz algo de PR aberto; sem fonte de checagens (o T3 não as entrega), "not reported".
  if (pr.estado === "aberto" || pr.estado === "rascunho") partes.push(pr.checks ? T.sensor.checks[pr.checks] : T.sensor.checksSemFonte);
  return { nome, detalhe: partes.join(" · "), texto: `${nome} · ${partes.join(" · ")}` };
}

/** Uma tarefa agendada em texto: `nome` (título) e `detalhe` (ligada, próxima execução, último resultado). */
export function tarefaEmTexto(tarefa, agora) {
  const nome = tarefa.titulo ?? T.sensor.tarefaSemTitulo;
  const partes = [tarefa.ligada ? T.sensor.tarefa.ligada : T.sensor.tarefa.desligada];
  const em = tarefa.ligada && tarefa.proxima != null ? emQuanto(tarefa.proxima, agora) : null;
  if (em) partes.push(T.sensor.proxima(em));
  if (tarefa.ultimo) partes.push(T.sensor.ultimo[tarefa.ultimo]);
  return { nome, detalhe: partes.join(" · "), texto: `${nome} · ${partes.join(" · ")}` };
}

/** Os subagentes ativos de uma sala, em texto: quantos, os primeiros pelo nome com o estado, e quantos mais. */
export function subagentesEmTexto(sala) {
  const total = sala.subagentes?.ativos ?? 0;
  if (!total) return null;
  const nomeados = (sala.estagiarios ?? []).filter((e) => ATIVO.has(e.estado)).slice(0, Math.min(total, TETO_DE_SUBAGENTES_NA_FRASE));
  const nomes = nomeados.map((e) => `${e.nome} (${T.estado[e.estado] ?? e.estado})`).join(", ");
  const mais = total - nomeados.length;
  return `${T.subagentesAtivos(total)}${nomes ? `: ${nomes}` : ""}${mais > 0 ? ` ${T.maisSubagentes(mais)}` : ""}`;
}

/** Campos nomeados para ler na ficha ou numa linha da lista. */
export function camposDaSala(mundo, sala) {
  const partes = [[T.status, T.estado[sala.estado] ?? sala.estado]];
  if (isSessionView(mundo)) {
    if (!capabilitiesFor(mundo).isolated && sala.estado === "parado") partes[0][1] = "Saved";
    const stamp = sessionStamp(sala.atualizadaEm);
    if (stamp) partes.push(["Updated", stamp]);
  }
  if (sala.pedido) partes[0][1] += ` (${(T.pedido[sala.pedido.tipo] ?? T.pedidoDesconhecido).toLowerCase()}, ${esperaEmTexto(sala.pedido.desde, mundo.agora)})`;
  const m = modeloDe(mundo, sala.modelo, sala.provedor);
  if (!isSessionView(mundo)) partes.push([T.nomeModelo, m ? `${m.nome}, ${esforcoEmTexto(sala.esforco)}` : T.modeloNaoInformado]);
  else if (m && !sala.nome.startsWith(m.nome + " · ")) partes.push([T.nomeModelo, m.nome]);
  // Conhecemos o provedor de uma sala mesmo se ela ainda não anuncia o modelo.
  const provedor = mundo.provedores.find((p) => p.id === sala.provedor)?.nome ?? sala.provedor ?? m?.nomeDoProvedor;
  if (mundo.modo==="projects") {
    if (sala.harness) partes.push(["Harness",sala.harness]);
    if (sala.inference) partes.push(["Model provider",sala.inference,T.via(sala.inference)]);
    if (sala.alsoIn) partes.push(["Also in",sala.alsoIn,"Also in "+sala.alsoIn]);
  } else if (provedor) partes.push([T.provedorGenerico, provedor, T.via(provedor)]);
  if (sala.tela) {
    const tela = nomeDaTela(sala.tela);
    partes.push([T.telaGenerica, tela, T.telaAberta(tela)]);
  }
  const ferramenta = ferramentaEmTexto(sala.ferramenta);
  if (ferramenta) partes.push([T.detalhesDaSala, ferramenta]);
  const subagentes = subagentesEmTexto(sala);
  if (subagentes) partes.push([T.participantes, subagentes]);
  if (sala.fixada) partes.push([T.naLista, T.fixada]);
  return partes;
}

export function detalheDaSala(mundo, sala) {
  return camposDaSala(mundo, sala).map(([, valor, frase = valor]) => frase).join(" · ");
}

/** A frase de uma sala: nome e o detalhe. */
export function fraseDaSala(mundo, sala) {
  return `${sala.nome} · ${detalheDaSala(mundo, sala)}`;
}

/**
 * A lista inteira, em blocos: a fila da sua mesa primeiro, depois ambiente → projeto → salas, os
 * provedores e as fontes em obras. Cada linha de sala traz o id e o link para a página montar o foco.
 */
export function lista(mundo) {
  const sessions = isSessionView(mundo);
  const salaPorId = new Map(mundo.salas.map((s) => [s.id, s]));
  const projetoPorId = new Map(mundo.projetos.map((p) => [p.id, p]));
  const fila = mundo.fila.map((f) => {
    const s = salaPorId.get(f.sala);
    const [pedido, projeto, espera] = [T.pedido[f.tipo] ?? T.pedidoDesconhecido, projetoPorId.get(s.projeto)?.nome ?? "", esperaEmTexto(f.desde, mundo.agora)];
    // `nome` e `detalhe` vão separados para a página: um título pode ter " · " dentro.
    return { sala: s.id, link: requestDestination(s), nome: s.nome, detalhe: `${pedido} · ${projeto} · ${espera}`, texto: `${pedido} · ${s.nome} · ${projeto} · ${espera}` };
  });
  const daSala = (id) => {
    const s = id ? salaPorId.get(id) : null;
    return s ? { sala: s.id, estado: s.estado, link: s.link } : { sala: null, estado: null, link: null };
  };
  // Visitantes na sua mesa: "Guest waiting · 24 h link", com a conversa compartilhada e há quanto tempo.
  const visitantes = (mundo.voce?.visitantes ?? []).map((v) => {
    const s = v.sala ? salaPorId.get(v.sala) : null;
    const detalhe = `${s?.nome ?? T.sensor.visitanteSemSala} · ${esperaEmTexto(v.desde, mundo.agora)}`;
    return { id: v.id, ...daSala(v.sala), nome: T.sensor.visitante, detalhe, texto: `${T.sensor.visitante} · ${detalhe}` };
  });
  const ambientes = mundo.ambientes.map((a) => ({
    id: a.id,
    texto: `${a.nome}${a.alcancavel ? "" : ` · ${T.foraDeAlcance}`}`,
    // As conversas deste ambiente não são lidas (outra máquina): o prédio diz isso, nunca "sem conversa".
    naoLidas: a.conversasLidas === false,
    projetos: mundo.projetos
      .filter((p) => p.ambiente === a.id)
      .map((p) => ({
        id: p.id,
        texto: sessions ? `${p.nome} · ${sessionCount(p.salas + p.arquivo)}`
          : `${p.nome} · ${T.threads(p.salas)}${p.arquivo ? ` · ${T.encerradas(p.arquivo)}` : ""}`,
        salas: mundo.salas.filter((s) => s.projeto === p.id && !s.arquivada).map((s) => ({ id: s.id, estado: s.estado, link: requestDestination(s), nome: s.nome, detalhe: detalheDaSala(mundo, s), texto: fraseDaSala(mundo, s) })),
        // O arquivo do andar: a contagem (todas) e as salas que o mundo lista (as mais recentes, até o teto).
        arquivo: arquivoEmTexto(mundo, p),
        // A doca e a sala de máquinas do andar. Linha com sala leva o id e o estado dela (a página faz dela um
        // link que leva à sala); sem sala, é só texto.
        prs: (p.prs ?? []).map((pr) => ({ id: pr.id, ...daSala(pr.sala), ...prEmTexto(pr) })),
        agenda: (p.agenda ?? []).map((t) => ({ id: t.id, ...daSala(t.sala), ...tarefaEmTexto(t, mundo.agora) })),
      })),
  }));
  const provedores = mundo.provedores.map((p) => provedorEmTexto(p, mundo.agora, mundo.ambientes.some((a) => !a.local && a.id === p.ambiente)));
  const fonteDaCota = mundo.fontes.find((f) => f.id === FONTE_DA_COTA && f.estado !== "ok");
  const notaDaCota = fonteDaCota ? T.cotaEmObras(fonteDaCota.motivo ?? T.fonteSemResposta) : null;
  const obras = mundo.fontes.filter((f) => f.estado !== "ok").map((f) => ({ id: f.id, texto: `${T.fonte[f.id] ?? f.id} · ${T.emObrasMarca}${f.motivo ? ` · ${f.motivo}` : ""}` }));
  const genericos = mundo.genericos.map((g) => ({ texto: `${T.generico[g.tipo] ?? g.tipo} · ${g.rotulo}` }));
  const titulo = sessions ? `${sessionCount(mundo.totais.threads)} · ${mundo.totais.salas} on map` : T.resumo(mundo.totais.salas, mundo.fila.length);
  return { titulo, fila, visitantes, campus: campusEmTexto(mundo), passagens: passagensEmTexto(mundo), ambientes, provedores, notaDaCota, obras, genericos };
}

/** O nome de um alarme: "Memory pressure"; tipo fora da tabela diz o próprio tipo. */
export const nomeDoAlarme = (alarme) => (alarme ? (T.campus.alarme[alarme] ?? alarme) : null);

/** A ponte em texto: "Link: Full access · expires in 27 days"; sem vínculo (o local), null. */
export function ponteEmTexto(ambiente, agora) {
  const v = ambiente.vinculo;
  if (!v) return null;
  const partes = [T.campus.acesso[v.acesso] ?? v.acesso ?? T.campus.acessoNaoInformado];
  const em = v.expiraEm != null ? emQuanto(v.expiraEm, agora) : null;
  if (em) partes.push(T.campus.expira(em));
  else if (v.expiraEm != null && v.expiraEm <= agora) partes.push(T.campus.expirou);
  return T.campus.ponte(partes.join(" · "));
}

/** O que se diz de um prédio no campus, item por item: ponte, alcance e motivo, alarme, conversas, atualização, andares, arquivo. */
export function detalhesDoPredio(mundo, a) {
  const projetos = mundo.projetos.filter((p) => p.ambiente === a.id);
  const partes = [];
  const ponte = ponteEmTexto(a, mundo.agora);
  if (ponte) partes.push(ponte);
  if (!a.alcancavel) partes.push(T.campus.fora(a.vinculo?.erro ?? null));
  if (a.alarme) partes.push(T.campus.alarmeEm(nomeDoAlarme(a.alarme)));
  if (a.atualizando) partes.push(T.campus.atualizando(a.atualizando.ate != null ? emQuanto(a.atualizando.ate, mundo.agora) : null));
  if (a.faltam?.length) partes.push(`${T.emObrasMarca} · ${a.faltam.map((id) => T.fonte[id] ?? id).join(", ")}`);
  if (!a.conversasLidas) partes.push(T.campus.naoLidas);
  else {
    const andares = projetos.filter((p) => p.salas > 0);
    const rooms = andares.reduce((n, p) => n + p.salas, 0);
    partes.push(isSessionView(mundo) ? `${sessionCount(rooms)} on map` : T.campus.andares(andares.length, rooms));
  }
  const arquivo = projetos.reduce((n, p) => n + p.arquivo, 0);
  if (arquivo) partes.push(isSessionView(mundo) ? historyCount(arquivo) : T.campus.noArquivo(arquivo));
  return partes;
}

/** O campus em texto: um prédio por ambiente, na ordem das vagas do campus (a mesma posição de sempre). */
export function campusEmTexto(mundo) {
  return [...mundo.ambientes]
    .sort((x, y) => (x.vaga ?? 0) - (y.vaga ?? 0) || (x.id < y.id ? -1 : 1))
    .map((a) => {
      const nome = `${a.nome} · ${a.local ? T.campus.local : T.campus.vinculado}`;
      const detalhes = detalhesDoPredio(mundo, a);
      return { id: a.id, nome, detalhe: detalhes.join(" · "), detalhes, alarme: a.alarme, alcancavel: a.alcancavel, texto: [nome, ...detalhes].join(" · ") };
    });
}

/** Quem atravessa a ponte agora: "Crossing the bridge · Login route · from Lyra Station to Vega Laptop". */
export function passagensEmTexto(mundo) {
  const nomeDe = (id) => mundo.ambientes.find((a) => a.id === id)?.nome ?? id;
  return (mundo.passagens ?? []).map((x) => {
    const s = mundo.salas.find((y) => y.id === x.sala);
    const detalhe = `${T.campus.deAte(nomeDe(x.de), nomeDe(x.para))} · ${esperaEmTexto(x.desde, mundo.agora)}`;
    return { sala: x.sala, estado: s?.estado ?? null, link: s?.link ?? null, nome: s?.nome ?? x.sala, detalhe, texto: `${T.campus.passagem} · ${s?.nome ?? x.sala} · ${detalhe}` };
  });
}

/** O arquivo de um andar: a contagem e, por sala listada, o nome e há quanto tempo foi encerrada. */
export function arquivoEmTexto(mundo, projeto) {
  const salas = mundo.salas
    .filter((s) => s.projeto === projeto.id && s.arquivada)
    .map((s) => {
      const detalhe = [T.estado.encerrada, s.encerradaEm != null ? esperaEmTexto(s.encerradaEm, mundo.agora) : null].filter(Boolean).join(" · ");
      return { id: s.id, link: s.link, nome: s.nome, detalhe, texto: `${s.nome} · ${detalhe}` };
    });
  const total = projeto.arquivo ?? salas.length;
  if (isSessionView(mundo)) return { total, texto: historyCount(total), mais: 0, salas, history: true };
  return { total, texto: T.campus.arquivoDoAndar(total), mais: Math.max(0, total - salas.length), salas };
}

/** O id do adaptador da cota: uma fonte à parte, que não é "o T3" (a falta dela não é falta de leitura). */
export const FONTE_DA_COTA = "cota";

/**
 * Por que não há o que mostrar: o motivo quando todas as fontes do T3 estão em obras (a da cota não
 * conta: com ela de pé e o T3 fora, continua sem leitura). null quando há leitura.
 */
export function motivoSemLeitura(mundo) {
  const fontes = (mundo.fontes ?? []).filter((f) => f.id !== FONTE_DA_COTA && f.id !== "vinculados");
  if (!fontes.length || fontes.some((f) => f.estado === "ok")) return null;
  return fontes[0].motivo ?? T.fonteSemResposta;
}

/** O nome de uma janela de cota: o rótulo da fonte; sem ele, o nome do tipo (Session, Weekly…). A cena usa o mesmo. */
export function nomeDaJanela(janela) {
  return janela?.rotulo || T.janelaDeCota[janela?.tipo] || T.janelaDeCota.outra;
}

/** O tipo completa um nome de grupo sem período ("Overall"). Um
 * prazo explícito ("5-hour") já identifica a sessão na leitura curta. */
export function periodoAdicional(j) {
  const { prazo, tipo } = escopoDaJanela(j);
  const periodo = T.janelaDeCota[tipo];
  if (prazo || tipo === "outra" || !periodo) return null;
  return nomeDaJanela(j).toLowerCase().includes(periodo.toLowerCase()) ? null : periodo;
}

export const janelaComPeriodo = (j) => [nomeDaJanela(j), periodoAdicional(j)].filter(Boolean).join(" · ");

/** Uma janela dita por inteiro: quanto resta (ou sem uso) com o nome dela, e quando reinicia. */
export function janelaEmTexto(janela, agora) {
  const nome = janelaComPeriodo(janela);
  if (janela.voltaEm != null && janela.voltaEm <= agora) return `${T.aguardandoCota} (${nome})`;
  const uso = janela.usado >= 1 ? `${T.semUso} (${nome})` : T.usoRestanteNaJanela(percentual(1 - janela.usado), nome);
  return [uso, voltaEmTexto(janela.voltaEm, agora)].filter(Boolean).join(" · ");
}

/** A conta inteira: a janela mais perto de acabar primeiro, depois as outras na ordem da fonte, e os créditos. */
function contaEmTexto(conta, agora) {
  const limite = limitesDaCota({ ...conta, outras: [] }, agora).atual;
  const escolhida = conta.janelas.find((j) => j.id === (limite?.id ?? conta.janela) && (!limite || j.usado === limite.usado)) ?? conta.janelas[0];
  const partes = [janelaEmTexto(escolhida, agora), ...conta.janelas.filter((j) => j !== escolhida).map((j) => janelaEmTexto(j, agora))];
  if (conta.creditos != null) partes.push(T.creditosDeReset(conta.creditos));
  return partes;
}

/**
 * Um provedor em texto: o estado quando não é "pronto", a janela mais perto de acabar com o nome dela,
 * e em `detalhes` as outras janelas, os créditos de reset e as outras contas. `texto` é tudo numa linha.
 */
export function provedorEmTexto(p, agora, remoto = false) {
  const cabeca = nomeDoCentro(p) === p.nome ? [p.nome] : [nomeDoCentro(p), T.uso.instancia(p.nome)];
  if (p.estado && p.estado !== "pronto") cabeca.push(T.estadoDoProvedor[p.estado] ?? p.estado);
  const c = p.cota;
  let principal;
  let detalhes = [];
  if (!c) principal = remoto ? T.usoRemotoNaoInformado : T.usoNaoInformado;
  else if (c.anteriorEm != null) principal = T.leituraAnterior;
  else if (!c.janelas?.length && c.voltaEm != null && c.voltaEm <= agora) principal = T.aguardandoCota;
  else if (!c.janelas?.length) {
    // Cota sem janelas (a forma antiga, só uso e reset).
    principal = c.usado >= 1 ? [T.semUso, voltaEmTexto(c.voltaEm, agora)].filter(Boolean).join(" · ") : T.usoRestante(percentual(1 - c.usado));
  } else {
    const contas = [c, ...(c.outras ?? [])];
    const vigente = contas[limitesDaCota(c, agora).atual?.indiceConta ?? 0];
    const [primeira, ...resto] = contaEmTexto(vigente, agora);
    const outras = contas.filter((conta) => conta !== vigente);
    principal = outras.length && vigente.conta ? `${vigente.conta}: ${primeira}` : primeira;
    detalhes = [...resto, ...outras.filter((o) => o.janelas?.length).map((o) => `${o.conta ?? T.janelaDeCota.outra}: ${contaEmTexto(o, agora).join(" · ")}`)];
  }
  for (const r of p.reservas ?? []) detalhes.push([r.conta !== p.id && r.conta, T.creditosDeReset(r.creditos)].filter(Boolean).join(" · "));
  if (p.catalogoAnteriorEm != null) detalhes.push(T.catalogoAnterior);
  if (typeof p.aceitaSubagentes === "boolean") detalhes.push(T.disponibilidadeSubagentes(p.aceitaSubagentes));
  const linha = [...cabeca, principal].join(" · ");
  return { id: p.id, principal: linha, detalhes, texto: [linha, ...detalhes].join(" · ") };
}

/** "in 5 min", "in 2 h", "in 4 days": quanto falta até `quando`. Hora que já passou não é dita: null. */
export function emQuanto(quando, agora) {
  const falta = faltaAte(quando, agora);
  return falta ? T.em(falta.n, falta.unidade) : null;
}
/** "resets in 5 min", ou null quando não há hora ou ela já passou. */
export const voltaEmTexto = (quando, agora) => {
  const em = quando == null ? null : emQuanto(quando, agora);
  return em ? T.voltaEm(em) : null;
};
