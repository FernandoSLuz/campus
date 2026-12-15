// The wire format is independent of the renderer, local readers and their
// credential stores. Only validated, explicitly listed metadata crosses over.
import { T } from "../nucleo/textos.js";

const states = { running: "trabalhando", completed: "concluido", error: "erro" };
const requests = { question: "pergunta", approval: "aprovacao" };
const health = { ready: "pronto", offline: "desligado", warning: "aviso", "signed-out": "deslogado", missing: "ausente" };
const periods = { session: "sessao", daily: "dia", weekly: "semana", monthly: "mes", other: "outra" };
const tools = { terminal: "terminal", edit: "edicao", read: "leitura", search: "busca", browser: "navegador",
  delegate: "delegacao", mcp: "mcp", other: "generico" };

// Separate namespaces avoid collisions with generated rooms and travel stops.
const environment = (id) => "env:" + id;
const project = (id) => "project:" + id;
const provider = (id) => "provider:" + id;
const session = (id) => "session:" + id;

export function snapshotPieces(data, now, previousRequests) {
  const { environments, projects, providers, sessions, projectEnv, providerEnv, sessionProject } = data;
  const ambientes = environments.map((e, i) => ({ id: environment(e.id), nome: e.name, local: i === 0, conversasLidas: true }));
  const projetos = projects.map((p) => ({ id: project(p.id), nome: p.name, ambiente: environment(projectEnv.get(p.id)) }));
  const models = new Map(providers.map((p) => [p.id, new Set()]));
  const names = new Map(providers.map((p) => [p.id, p.name]));
  const pedidos = [], sinais = [], cotas = [];
  const threads = sessions.map((s) => {
    const id = session(s.id);
    const group = sessionProject.get(s.id);
    const archived = s.status === "archived";
    if (s.providerId && s.model && !archived) models.get(s.providerId).add(s.model);
    if (s.activity) sinais.push({ thread: id, ferramenta: { tipo: tools[s.activity.type], rotulo: s.activity.label } });
    const tipo = requests[s.status];
    if (tipo) {
      const old = previousRequests.get(id);
      pedidos.push({ thread: id, tipo, desde: s.updatedAt ?? (old?.tipo === tipo ? old.desde : now) });
    }
    return {
      id, nome: s.title, projeto: project(group), ambiente: environment(projectEnv.get(group)),
      situacao: states[s.status] ?? "parado", paused: s.status === "paused", encerrada: archived,
      atualizadaEm: s.updatedAt, provedor: s.providerId && provider(s.providerId), modelo: s.model,
      outputRate: s.tokensPerSecond,
      ...(s.parentId && { parentesco: "subagente", pai: session(s.parentId) }),
      ...(archived && { history: { archived: true, model: s.model, provider: names.get(s.providerId) } }),
    };
  });
  const provedores = providers.map((p) => {
    const id = provider(p.id);
    if (p.limits?.length) cotas.push({
      conta: id, provedor: id, rotulo: p.name,
      janelas: p.limits.map((l) => ({ id: l.id, rotulo: l.label, tipo: periods[l.period] ?? "outra",
        usado: l.usedPercent / 100, voltaEm: l.resetsAt })),
    });
    return { id, nome: p.name, ambiente: environment(providerEnv.get(p.id)), estado: health[p.status],
      modelos: [...models.get(p.id)].sort().map((model) => ({ id: model, nome: model, niveis: [] })) };
  });
  return { ambientes, projetos, threads, provedores, sinais, pedidos, cotas };
}

export function snapshotScreen(room, world) {
  return {
    nivel: "resumo",
    session: {
      tool: "snapshot", source: world.sourceName,
      project: world.projetos.find((p) => p.id === room.projeto)?.nome,
      provider: world.provedores.find((p) => p.id === room.provedor)?.nome,
      model: room.modelo, updated: room.atualizadaEm,
      activity: room.ferramenta?.rotulo ?? T.sensor.ferramenta[room.ferramenta?.tipo],
      requestFrom: room.pedido?.de ? room.estagiarios?.find((child) => child.id === room.pedido.de)?.nome : undefined,
      tokensPerSecond: room.outputRate,
      request: room.pedido?.tipo,
    },
  };
}
