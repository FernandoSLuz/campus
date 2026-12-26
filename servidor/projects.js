import { constants, openSync, closeSync, fstatSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { sessionKey } from "../adaptadores/tools/normalize.js";
import { FERRAMENTAS } from "../nucleo/mundo.js";
import { T } from "../nucleo/textos.js";
import { criarLivro } from "../nucleo/registro.js";
import { findTool } from "../nucleo/tools.js";
import { criarMundoVivo } from "./mundo-vivo.js";
import { projectReaders } from "./tools.js";

// Only recognize these public integration names. Never forward arguments,
// commands, endpoints, custom names or values from either configuration.
const known = new Map([["aws-mcp","AWS MCP"], ["compute-hub","Compute Hub"], ["node_repl","Node REPL"]]);
export function configured(id, home, env) {
  const file = id === "codex" ? join(env.CODEX_HOME || join(home,".codex"),"config.toml")
    : id === "claude" && !env.CLAUDE_CONFIG_DIR ? join(home,".claude.json") : null;
  if (!file) return [];
  let fd;
  try {
    fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const info = fstatSync(fd);
    if (!info.isFile() || info.size > 1024 * 1024) return [];
    const text = readFileSync(fd,"utf8");
    const keys = id === "codex" ?
      [...text.matchAll(/^\s*\[mcp_servers\.["']?([\w-]+)["']?\]\s*(?:#.*)?$/gm)].map(m=>m[1]) :
      Object.keys(JSON.parse(text)?.mcpServers ?? {});
    return [...new Set(keys.map(k=>known.get(k)).filter(Boolean))];
  } catch { return []; }
  finally { if (fd !== undefined) closeSync(fd); }
}

// Each native store and T3 have different project IDs. Only the T3 reader
// can attest a strong, driver-scoped reference. Never join by title, model,
// folder, timestamp, or by an unqualified session ID from two different apps.
const nativeHarness = new Set(["codex","claude","pi","antigravity","copilot","opencode","hermes","dsh"]);
export function combineProjects(readings, { current, alias, session, tools = [] } = {}) {
  const result = { ambientes:[], projetos:[], threads:[], provedores:[], sinais:[] };
  const sessions = new Map(), projects = new Map(), references = new Map(), candidates = [];
  const key = session ?? (current && sessionKey("codex",current));
  for (const [id,reading] of readings) {
    const data = reading?.data;
    const source = findTool(id).name;
    if (!data) {
      result.ambientes.push({id:"local-"+id,nome:source,alcancavel:false,local:true});
      continue;
    }
    const { integrations } = reading;
    result.ambientes.push({...data.ambientes[0],local:true,
      ...((reading.skipped || reading.limited) && {partial:true}),
      ...(integrations?.length && {integrations})});
    const providerKey = k => k ? id + "/" + k : null;
    const providers = new Map(data.provedores.map(p=>[p.id,p]));
    for (const p of providers.values()) result.provedores.push({...p,id:providerKey(p.id)});
    const selected = id === "codex" && key ? data.threads.find(t=>t.id===key) : null;
    const signals = new Map((data.sinais ?? []).map(s=>[s.thread,s]));
    for (const p of data.projetos) {
      const rename = selected?.projeto === p.id && /^[\p{L}\d ._-]{1,48}$/u.test(alias || "");
      const project = {...p,nome:rename ? alias : p.nome,harnesses:[]};
      projects.set(p.id,project);
      result.projetos.push(project);
    }
    for (const raw of data.threads) {
      const {nativeKey,history:profile,...t} = raw;
      const {command,...history} = profile ?? {};
      const project = projects.get(t.projeto);
      if (!project || sessions.has(t.id)) continue;
      const harness = id==="t3" ? t.harness : nativeHarness.has(id) ? source : null;
      const inference = id!=="t3" && (providers.get(t.provedor)?.nome ?? history.provider);
      const name = (t.parentesco ? t.nome.split(" · ")[0] : "Agent") + " · " + t.id.slice(-5);
      const thread = {...t,nome:name,provedor:providerKey(t.provedor),
        ...(harness && {harness}),...(inference && {inference}),
        ...(profile && {history:{...history,harness,provider:inference || null}})};
      let signal = signals.get(t.id);
      const extra = raw === selected ? tools.filter(k=>FERRAMENTAS.includes(k)) : [];
      if (extra.length) signal={...signal,thread:t.id,available:[...new Set([...(signal?.available ?? []),...extra])]};
      const entry={thread,signal,source,project};
      sessions.set(t.id,entry);
      if (id==="t3") {
        if (nativeKey) candidates.push({entry,nativeKey});
      } else {
        references.set(t.id,entry);
        const file = id==="pi" && reading.piFiles?.get(t.id);
        if (file) references.set(file,references.has(file) ? null : entry);
      }
    }
  }
  const parents = new Set([...sessions.values()].map(e=>e.thread.pai).filter(Boolean));
  const paired = new Set();
  for (const {entry:t3,nativeKey} of candidates) {
    const native=references.get(nativeKey);
    if (!native || native.thread.harness!==t3.thread.harness || !native.thread.harness) continue;
    // Pi can identify a single underlying session by file and by UUID.
    // The reader presents current rows first. Keep only its first binding.
    if (paired.has(native)) {
      sessions.delete(t3.thread.id);
      continue;
    }
    paired.add(native);
    // Keep the active desk (including any attached children). A second
    // project membership is a reference, never an extra desk or history row.
    const preferNative = native.thread.parentesco || parents.has(native.thread.id) || (t3.thread.history && !native.thread.history);
    const [main,other] = preferNative ? [native,t3] : [t3,native];
    const a=main.thread,b=other.thread;
    const ref = {id:a.id,provedor:b.provedor,modelo:b.modelo,harness:b.harness,alsoIn:main.source};
    if (b.history) {
      ref.history={...b.history,alsoIn:main.source};
      ref.ended=b.encerradaEm;
    } else if (a.parentesco) {
      // An active native child is already present at its parent's desk.
      // Without its parent in T3, give T3 a directory entry, not a new desk.
      ref.history={tool:"t3",harness:b.harness,model:b.modelo,alsoIn:main.source,
        archived:false,running:a.situacao==="trabalhando"};
      ref.ended=a.atualizadaEm;
    }
    (other.project.aliases ??= []).push(ref);
    a.alsoIn=other.source;
    if (a.history) a.history.alsoIn=other.source;
    if (native.thread.inference) a.inference=native.thread.inference;
    if (!a.history && !b.history) {
      // Only native readers have tool telemetry. Preserve the observation
      // and a recent activity signal even when the desk lives in T3.
      main.signal=native.signal ?? main.signal;
      if (native.thread.situacao==="trabalhando") a.situacao="trabalhando";
      a.atualizadaEm=Math.max(a.atualizadaEm || 0,b.atualizadaEm || 0) || null;
    }
    sessions.delete(b.id);
  }
  // Per-source history includes aliases. Never add these counts to the
  // overall totals, which come exclusively from the canonical sessions.
  function count(project,entry) {
    const label=entry.harness || "Unknown harness";
    if (!project.harnesses.includes(label)) project.harnesses.push(label);
    if (entry.history) {
      project.historyByHarness ??= {};
      project.historyByHarness[label]=(project.historyByHarness[label] || 0)+1;
    }
  }
  for (const p of projects.values()) for (const ref of p.aliases ?? []) count(p,ref);
  for (const {thread,signal,project} of sessions.values()) {
    count(project,thread);
    result.threads.push(thread);
    if (!thread.encerrada && signal) result.sinais.push({...signal,thread:thread.id});
  }
  return result;
}

export function projectSource(ids, {env=process.env, home=env.HOME || homedir(), integrations=false, ...options} = {}) {
  const readers = projectReaders(ids, env, home);
  const adapter = {
    id:"threads", sondar:async()=>({ok:true}),
    async ler() {
      const readings = new Map();
      for (const [id,reader] of readers) {
        try {
          const reading = await reader.read();
          readings.set(id,{...reading, integrations:integrations ? configured(id,home,env) : []});
        } catch { readings.set(id,null); }
      }
      return combineProjects(readings,{...options,current:env.CODEX_THREAD_ID});
    },
  };
  const vivo = criarMundoVivo({adaptadores:[adapter],fonte:{},livro:criarLivro(),modo:"projects",intervaloMs:15000});
  const source = {id:"projects",vivo,async tela(room,world) {
    const project = world.projetos.find(p=>p.id===room.projeto);
    const provider = world.provedores.find(p=>p.id===room.provedor)?.nome;
    const name = world.ambientes.find(a=>a.id===project?.ambiente)?.nome;
    const labels = values => values?.map(k=>T.sensor.ferramenta[k]).join(", ");
    return {nivel:"resumo",session:{tool:project?.ambiente?.slice(6),source:name,
      harness:room.harness,alsoIn:room.alsoIn,provider:room.inference || (project?.ambiente==="local-t3" ? null : provider),model:room.modelo,
      indexOnly:true,activity:T.sensor.ferramenta[room.ferramenta?.tipo],observed:labels(room.observed),available:labels(room.available),
      project:project?.nome, updated:room.atualizadaEm}};
  }};
  return {
    defaultId:source.id, source:(id=source.id)=>id===source.id ? source : null,
    list:()=>({singleSource:true,defaultId:source.id,tools:[{id:source.id,state:"ready"}]}),
    close(){for (const reader of readers.values()) reader.close();},
  };
}
