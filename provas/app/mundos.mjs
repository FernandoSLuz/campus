// Mundos de prova da sala dos servidores e dos cabos, montados em cima do mundo de demonstração que a
// página já recebeu (window.campus.estado.mundo). Cada função é autocontida: a prova a manda para a página
// como texto (`(${f})(mundo, opcoes)`), então nada aqui pode depender de outro módulo.

/**
 * O pior caso do peso (pedido do marco 2, item 8): o andar mais cheio com todas as salas trabalhando,
 * 6 provedores usados pelo andar, cada um com bateria (duas janelas) e galão (créditos de reset).
 * Os 3 provedores a mais são inventados e o código não os conhece (marca genérica).
 */
export function piorCaso(mundo, { andar = null } = {}) {
  const projeto = andar ?? [...mundo.projetos].sort((a, b) => b.salas - a.salas)[0].id;
  const HORA = 3600 * 1000;
  const NOVOS = [
    { id: "kestrel", nome: "Kestrel", modelos: ["Kite 1", "Kite 2", "Kite 3"] },
    { id: "marlin", nome: "Marlin", modelos: ["Reef 1", "Reef 2", "Reef 3"] },
    { id: "osprey", nome: "Osprey", modelos: ["Talon 1", "Talon 2", "Talon 3"] },
  ];
  const novos = NOVOS.map((p) => ({ id: p.id, nome: p.nome, estado: "pronto", cota: null, modelos: p.modelos.map((nome, i) => ({ id: `${p.id}-${i + 1}`, nome, niveis: ["low", "medium", "high"], tom: 40 + i })) }));
  // Seis provedores ao todo: os três primeiros da demonstração e os três inventados. (Provedor com cota
  // entra no andar mesmo sem uso; com mais de seis na lista, o andar teria mais vãos que o pior caso pedido.)
  const provedores = [...mundo.provedores.slice(0, 3).map((p) => ({ ...p, modelos: p.modelos.map((m) => ({ ...m })) })), ...novos];
  provedores.forEach((p, i) => {
    const sessao = Math.round((0.2 + 0.1 * i) * 100) / 100;
    const semana = Math.round((0.35 + 0.08 * i) * 100) / 100;
    const maior = semana >= sessao ? { id: "seven_day", usado: semana, voltaEm: mundo.agora + 50 * HORA } : { id: "five_hour", usado: sessao, voltaEm: mundo.agora + 2 * HORA };
    p.estado = "pronto";
    p.cota = {
      usado: maior.usado,
      voltaEm: maior.voltaEm,
      janela: maior.id,
      janelas: [
        { id: "five_hour", tipo: "sessao", rotulo: "Session", usado: sessao, voltaEm: mundo.agora + 2 * HORA },
        { id: "seven_day", tipo: "semana", rotulo: "Weekly", usado: semana, voltaEm: mundo.agora + 50 * HORA },
      ],
      creditos: 1 + (i % 3),
      conta: null,
    };
  });
  // As salas do andar se espalham pelos 6 provedores e por todos os modelos de cada um.
  const todos = provedores.flatMap((p) => p.modelos.slice(0, 3).map((m) => ({ provedor: p.id, modelo: m.id })));
  let k = 0;
  const salas = mundo.salas.map((s) => {
    // Sala do arquivo (marco 4) não está no andar: fica como veio.
    if (s.projeto !== projeto || s.arquivada) return s;
    const alvo = todos[k++ % todos.length];
    return { ...s, estado: "trabalhando", pedido: null, provedor: alvo.provedor, modelo: alvo.modelo };
  });
  const daqui = new Set(salas.filter((s) => s.projeto === projeto && !s.arquivada).map((s) => s.id));
  return { ...mundo, provedores, salas, fila: mundo.fila.filter((f) => !daqui.has(f.sala)) };
}

/**
 * O pior caso do sensor (marco 3, item 1), por cima do `piorCaso` do marco 2: toda sala do andar com uma
 * ferramenta (sete tipos, então seis bancadas e a genérica acesas), 12 PRs no projeto (todos os estados,
 * com vigia e os três checks), 8 tarefas agendadas rodando, a fila da praça cheia (pedidos de outros
 * andares) e um visitante. Com `mesclar`, o primeiro PR aberto passa a mesclado (o caminhão sai).
 */
export function piorCasoDoSensor(mundo, { andar = null, mesclar = false, visitante = true } = {}) {
  const projeto = andar ?? [...mundo.projetos].sort((a, b) => b.salas - a.salas)[0].id;
  const TIPOS = ["terminal", "edicao", "leitura", "busca", "navegador", "pr", "frobnicador-quantico"];
  let k = 0;
  const salas = mundo.salas.map((s) => (s.projeto !== projeto || s.arquivada ? s : { ...s, ferramenta: { tipo: TIPOS[k % TIPOS.length], rotulo: TIPOS[k++ % TIPOS.length] === "frobnicador-quantico" ? "frobnicate" : null } }));
  const daqui = salas.filter((s) => s.projeto === projeto && !s.arquivada);
  const ESTADOS = ["aberto", "rascunho", "aberto", "fechado", "aberto", "rascunho", "aberto", "aberto", "fechado", "aberto", "rascunho", "aberto"];
  const CHECKS = [null, "rodando", "falhou", "passou"];
  const prs = ESTADOS.map((estado, i) => ({ id: `pr-${i + 1}`, sala: daqui[i % daqui.length]?.id ?? null, numero: 100 + i, titulo: `Change ${i + 1}`, estado: mesclar && i === 0 ? "mesclado" : estado, vigia: i % 3 === 0, checks: CHECKS[i % 4] }));
  const agenda = Array.from({ length: 8 }, (_, i) => ({ id: `tarefa-${i + 1}`, titulo: `Task ${i + 1}`, ligada: true, proxima: mundo.agora + (i + 1) * 60_000, ultimo: "rodando", sala: null }));
  const projetos = mundo.projetos.map((p) => (p.id === projeto ? { ...p, prs, agenda } : p));
  const fora = salas.filter((s) => s.projeto !== projeto && !s.arquivada).slice(0, 10);
  const fila = fora.map((s, i) => ({ sala: s.id, tipo: i % 2 ? "aprovacao" : "pergunta", desde: mundo.agora - (i + 1) * 60_000 }));
  return { ...mundo, salas, projetos, fila, voce: { ...(mundo.voce ?? {}), visitantes: visitante ? [{ id: "visitante-1", desde: mundo.agora, ate: mundo.agora + 24 * 3600_000 }] : [] } };
}

/**
 * O pior caso da escala (marco 4, item 1), por cima do `piorCasoDoSensor`: as 24 salas do andar mais cheio
 * com as 4 baias tomadas, 96 subagentes trabalhando de uma vez, cada um no modelo da sala dele.
 */
export function piorCasoDaEscala(mundo, { andar = null, baias = 4 } = {}) {
  const projeto = andar ?? [...mundo.projetos].sort((a, b) => b.salas - a.salas)[0].id;
  const salas = mundo.salas.map((s) => {
    if (s.projeto !== projeto || s.arquivada) return s;
    const estagiarios = Array.from({ length: baias }, (_, k) => ({ id: `${s.id}-sub-${k + 1}`, nome: `Helper ${k + 1}`, estado: "trabalhando", provedor: s.provedor, modelo: s.modelo, baia: k }));
    return { ...s, estado: "trabalhando", estagiarios, subagentes: { total: baias, ativos: baias } };
  });
  return { ...mundo, salas };
}
