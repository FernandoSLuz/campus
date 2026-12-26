import { T } from "../nucleo/textos.js";
import { findTool } from "../nucleo/tools.js";
import { nomeDoCentro } from "../nucleo/uso.js";

export const toolNames = values => Array.isArray(values)
  ? [...new Set(values.filter(k=>Object.hasOwn(T.sensor.ferramenta,k)).map(k=>k==="generico" ? "Other tool" : T.sensor.ferramenta[k]))] : [];

// Separate a connector's advertised features from observations in this
// workspace. A session index need not contain a catalog or live telemetry.
const row = (...pieces) => pieces.filter(Boolean).join(" · ");
const count = (n,noun) => n ? n + " " + noun + (n===1 ? "" : "s") : "";

// An instance can be renamed, and many harnesses can use the same model.
// Only a declared harness, a T3 driver or a standalone reader identifies it.
export function harnessOf(room, provider, mode) {
  if (room?.harness) return room.harness;
  if (provider?.origem) return provider.origem === "Claude" ? "Claude Code" : provider.origem;
  const tool = findTool(mode);
  return tool && (tool.group === "Coding tools" || tool.group === "Agent frameworks") ? tool.name : null;
}

export function taskSignal(room, provider, disconnected=false, source, mode) {
  const reported = !disconnected && ((room.estado==="trabalhando" && room.processing!==false) || room.estado==="precisa-de-voce");
  const tool = reported && room.ferramenta?.tipo;
  const type = tool && Object.hasOwn(T.sensor.ferramenta,tool) ? tool : tool ? "generico" : null;
  const task = type ? T.sensor.ferramenta[type] : null;
  const model = provider?.modelos?.find(m=>m.id===room.modelo)?.nome || room.modelo;
  const effort = Object.hasOwn(T.esforco,room.esforco) ? T.esforco[room.esforco] : null;
  const agents = reported ? room.subagentes?.ativos ?? 0 : 0;
  const request = room.pedido ? room.pedido.tipo === "aprovacao" ? "Approval" :
    room.pedido.tipo === "pergunta" ? "Question" : "Needs input" : null;
  const observed = toolNames(room.observed), available = toolNames(room.available);
  const action = request || task || (room.estado === "erro" ? "Failed" : room.estado === "concluido" ? "Complete" : null);
  const harness = harnessOf(room,provider,mode);
  const primary = harness || provider?.nome || source;
  const identity = [...new Set([harness,provider?.nome,room.inference,source,room.alsoIn].filter(Boolean))];
  return { type, task, source, harness, connector:harness || (provider && nomeDoCentro(provider)), observed, available, model, effort, agents, request, provider:provider?.nome,
    title:row(action, request && task && task !== request ? task : null),
    signal:row(primary, model !== primary && model, count(agents,"agent") || effort),
    detail:row(request, task && task!==request ? T.sensor.emUso(task,room.ferramenta?.rotulo) : null,
      ...identity, model, effort, count(agents,"agent"), observed.join(" "),available.join(" ")) };
}

export function providerSignal(provider, rooms, disconnected=false) {
  const models = (provider.modelos ?? []).map(m=>({ name:m.nome || m.id,
    levels: [...new Set((m.niveis ?? []).filter(k=>Object.hasOwn(T.esforco,k)).map(k=>T.esforco[k]))] }));
  const disabled = disconnected || ["offline","desligado","deslogado","ausente"].includes(provider.estado);
  const status = disconnected ? "Offline" : Object.hasOwn(T.estadoDoProvedor,provider.estado) ?
    T.estadoDoProvedor[provider.estado] : null;
  const tools = new Set(), used = new Set(toolNames(provider.observed));
  const available = toolNames(provider.available);
  const sessions = new Set();
  for (const room of rooms) {
    if (room.arquivada) continue;
    for (const agent of [room,...(room.estagiarios ?? [])]) sessions.add(agent);
  }
  for (const r of sessions.values()) {
    if (r.provedor!==provider.id) continue;
    for (const label of toolNames(r.observed)) used.add(label);
    if (disabled || !r.ferramenta || !["trabalhando","precisa-de-voce"].includes(r.estado)) continue;
    const name = taskSignal(r,provider).task;
    if (name) tools.add(name);
  }
  const agents = typeof provider.aceitaSubagentes==="boolean" ? provider.aceitaSubagentes : null;
  const summary = row(count(models.length,"model"), agents===true && "Subagents");
  return { models, agents, disabled, status, tools:[...tools], observed:[...used], available, summary,
    detail:row(status,summary,available.join(", "), [...used].join(", "), tools.size && "In use · "+[...tools].join(", ")) };
}

export function projectSignal(rooms, harnessFor = room => room.harness) {
  let active=0, requests=0, failed=0;
  const harnesses = new Set();
  for (const room of rooms) {
    harnesses.add(harnessFor(room));
    for (const child of room.estagiarios ?? []) harnesses.add(harnessFor(child));
    if (room.pedido) requests++;
    else if (room.estado==="trabalhando" && room.processing!==false) active++;
    else if (room.estado==="erro") failed++;
  }
  return {active, requests, failed, summary:row(count(requests,"request"),failed && failed+" failed",active && active+" running",...harnesses)};
}
