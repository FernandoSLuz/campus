// Cada vínculo reutiliza os leitores locais com seu próprio escopo e memória. Só juntamos
// as listas depois dos sensores, para que nenhum id remoto seja lido na máquina local.
import { ler } from "../contrato.js";
import { localEnvironment, readLinks, projetos, threads, provedores, atividade } from "./adaptadores.js";
import { agenda, prs } from "./sensor.js";
import { lerTela } from "./tela.js";
import { thread } from "./mapear.js";

const leitores = [projetos, threads, provedores, atividade, prs, agenda];
const fontes = leitores.map(({ id }) => ({ id, estado: "ok" }));
export const prefixo = (ambiente) => `linked:${encodeURIComponent(ambiente)}:`;
const referencias = {
  projetos: ["id"], threads: ["id", "projeto", "pai", "provedor"], provedores: ["id"],
  sinais: ["thread"], pedidos: ["thread"], prs: ["id", "thread"], agenda: ["id", "thread", "projeto"],
};

function fonteDoAmbiente(fonte, environmentId, local = false) {
  return {
    async chamar(nome, args) {
      // O prédio já foi sondado. Os leitores precisam apenas do seu id.
      if (nome === "t3_environment_read") return { environmentId };
      const resposta = await fonte.chamar(nome, local ? args : { ...args, environmentId });
      if (resposta?.environmentId != null && resposta.environmentId !== environmentId) throw new Error("wrong environment");
      return resposta;
    },
  };
}

// Let a cold visit render the local floor while slower links are being
// checked. The same local identity and discovery interval apply to both paths.
export function discoverLinks(adapter) {
  let cached;
  return { ...adapter, background: true, async ler(source, context) {
    const local = context.pedacos.ambientes.find((a) => a.local);
    if (!local) throw new Error("local environment unavailable");
    const now = context.agora;
    if (!cached || cached.id !== local.id || now < cached.at || now - cached.at >= localEnvironment.cadaMs) {
      cached = { id: local.id, at: now, links: await readLinks(source, local.id) };
    }
    const ambientes = cached.links;
    const extra = await adapter.ler(source, { ...context, pedacos: { ambientes } });
    return { ...extra, ambientes };
  } };
}

export const vinculados = {
  id: "vinculados",
  depois: ["ambientes"],
  async sondar() { return { ok: true }; },
  async ler(fonte, { pedacos, agora, guardado }) {
    const ativos = pedacos.ambientes.filter((a) => !a.local && a.alcancavel && a.id && (a.vinculo?.expiraEm == null || a.vinculo.expiraEm > agora));
    const memorias = guardado?.get("vinculados:memorias") ?? new Map();
    guardado?.set("vinculados:memorias", memorias);
    for (const id of memorias.keys()) if (!ativos.some((a) => a.id === id)) memorias.delete(id);
    const leituras = await Promise.all(ativos.map(async ({ id }) => {
      if (!memorias.has(id)) memorias.set(id, new Map());
      // A própria leitura valida a resposta. Não sondamos outra vez dezenas de ferramentas
      // por vínculo e uma fonte indisponível pode se recuperar na próxima atualização.
      const lido = await ler(leitores, fonteDoAmbiente(fonte, id), fontes, { agora, guardado: memorias.get(id) });
      return { id, ...lido };
    }));
    const saida = { leituras: [] };
    for (const { id, pedacos, fontes } of leituras) {
      const faltam = fontes.filter((f) => f.estado !== "ok").map((f) => f.id);
      saida.leituras.push({ ambiente: id, conversasLidas: !faltam.includes("threads") && !faltam.includes("projetos"), faltam });
      for (const [nome, campos] of Object.entries(referencias)) {
        saida[nome] ??= [];
        for (const item of pedacos[nome]) {
          const copia = { ...item };
          for (const campo of campos) if (copia[campo] != null) copia[campo] = prefixo(id) + copia[campo];
          if (nome === "provedores") copia.ambiente = id;
          saida[nome].push(copia);
        }
      }
    }
    return saida;
  },
};

// A rota HTTP já restringe a seleção às salas do mundo atual. O escopo vem do
// prédio dessa sala, nunca do endereço pedido pelo navegador.
export function threadTarget(room, world) {
  const host = world.ambientes.find((item) => item.id === room.ambiente);
  if (!host || !room.id || room.pedido || room.arquivada) return null;
  if (host.local) return { session: room.id, project: room.projeto, allowQueue: true };
  const scope = prefixo(host.id);
  if (!room.id.startsWith(scope) || !room.projeto.startsWith(scope) || room.id.length <= scope.length) return null;
  return { session: room.id.slice(scope.length), project: room.projeto.slice(scope.length), allowQueue: true };
}

export async function telaDoAmbiente(fonte, sala, mundo, nivel, agora = Date.now()) {
  const a = mundo.ambientes.find((a) => a.id === sala.ambiente);
  if (a?.local) return lerTela(fonte, sala.id, { nivel, pedidoDe: sala.pedido?.de });
  if (!a?.alcancavel || !a.conversasLidas || (a.vinculo?.expiraEm != null && a.vinculo.expiraEm <= agora)) throw new Error("environment unavailable");
  const chave = prefixo(a.id);
  const original = (id) => {
    if (!id.startsWith(chave) || id.length === chave.length) throw new Error("wrong environment");
    return id.slice(chave.length);
  };
  const pedidoDe = sala.pedido?.de;
  const tela = await lerTela(fonteDoAmbiente(fonte, a.id), original(sala.id), { nivel, pedidoDe: pedidoDe ? original(pedidoDe) : null });
  tela.thread = sala.id;
  if (tela.pedido?.de) tela.pedido.de = pedidoDe;
  return tela;
}

// A sampled activity stream and the slower inventory caches are fine for
// rendering. Neither can authorize a prompt. Read the exact destination
// again on offer and on dispatch, through the read-only client.
export function verifiedThreadTarget(source, now = Date.now) {
  return async (room, world) => {
    const target = threadTarget(room, world);
    if (!target) return null;
    const host = world.ambientes.find(h => h.id === room.ambiente);
    const project = world.projetos.find(p => p.id === room.projeto && p.ambiente === host.id);
    const essential = host.local ? ["ambientes", "projetos", "threads", "atividade"] : ["ambientes", "vinculados"];
    if (!project || project.arquivado || world.fontes?.some(f => essential.includes(f.id) && f.estado !== "ok") ||
        host.faltam?.some(id => ["projetos", "threads", "atividade"].includes(id))) return null;
    let expiry = Infinity;
    let access;
    if (!host.local) {
      const result = await source.chamar("t3_environment_links", {});
      const matches = result.links.filter(link => link.environmentId === host.id);
      if (result.environmentId !== world.ambientes.find(h => h.local)?.id || matches.length !== 1) return null;
      const [link] = matches;
      access = link.access;
      expiry = Date.parse(link.expiresAt);
      if (link.status !== "reachable" || !(expiry > now()) || (link.label ?? host.id) !== host.nome ||
          !["approval-required", "auto-accept-edits", "auto", "full-access"].includes(access) ||
          host.vinculo?.acesso !== access) return null;
    } else {
      const current = await source.chamar("t3_environment_read", {});
      if (current.environmentId !== host.id || (current.label ?? host.id) !== host.nome) return null;
    }
    const reader = fonteDoAmbiente(source, host.id, host.local);
    const list = await projetos.ler(reader);
    const current = list.projetos.find(item => item.id === target.project);
    if (!current || current.arquivado || current.nome !== project.nome) return null;
    const { thread: row } = await reader.chamar("t3_thread_read", {
      threadId: target.session, view: "activity", limit: 1, maxCharsPerItem: 120,
    });
    if (!row || row.threadId !== target.session || row.projectId !== target.project ||
        row.settled !== false || row.archived !== false || row.readOnly || row.relationshipToParent === "subagent" ||
        row.delegatedFrom?.threadId || !(expiry > now())) return null;
    if (row.pendingRequestCount !== 0 || row.waitingForInput || row.pendingQuestionRequestIds?.length) {
      return { reason: "Check for requests in T3 before sending." };
    }
    const live = thread(row, host.id);
    const running = live.situacao === "trabalhando";
    const run = row.activeRunId ?? row.latestRunId;
    const provider = live.provedor && !host.local ? prefixo(host.id) + live.provedor : live.provedor;
    if (!["trabalhando", "concluido", "erro", "parado"].includes(live.situacao) ||
        running !== (room.estado === "trabalhando") || (running && !run) ||
        live.nome !== room.nome || live.modelo !== room.modelo || provider !== room.provedor) return null;
    return { ...target, updated: run ?? row.updatedAt, access, runtime: row.runtimeMode };
  };
}
