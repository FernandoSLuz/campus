// One directory feeds the HUD in every world. A desk is the navigation target.
// A child has its own activity, model and connector even when it shares a desk.
import { sourceCatalog } from "./sources.js";
import { providerDesign } from "../pacotes/base/provider-design.js";
import { emblema } from "../pacotes/base/identidades.js";
import { sessionStamp, capabilitiesFor } from "../nucleo/tools.js";
import { taskSignal, toolNames } from "./world-signals.js";

const line = (...values) => values.filter(Boolean).join(" · ");
const byId = rows => new Map(rows.map(r=>[r.id,r]));
const node = (tag,css,text) => {
  const el = document.createElement(tag);
  if (css) el.className = css;
  if (text != null) el.textContent = text;
  return el;
};
export function agentDirectory(world, disconnected=false) {
  const projects = byId(world.projetos), providers = byId(world.provedores), envs = byId(world.ambientes);
  const rows = [], grouped = new Map();
  const localIndex = !capabilitiesFor(world).usage;
  for (const desk of world.salas) {
    if (desk.arquivada) continue;
    const project = projects.get(desk.projeto), env = envs.get(project?.ambiente);
    const source = env?.nome, integrations = env?.integrations ?? [];
    for (const a of [desk,...(desk.estagiarios ?? [])]) {
      const p = providers.get(a.provedor);
      const offline = disconnected || env?.alcancavel===false || ["offline","desligado","deslogado","ausente"].includes(p?.estado);
      const task = taskSignal(a,p,offline,source,world.modo);
      const harness=task.harness || (world.modo==="projects" ? "Unknown harness" : null);
      const inference=a.inference || (env?.id!=="local-t3" && localIndex ? p?.nome : null);
      const name = p?.nome || (localIndex && source) || "Unknown provider";
      const id = JSON.stringify([env?.id,p?.id]);
      let group = grouped.get(id);
      if (!group) {
        const design = providerDesign(p ?? {nome:localIndex && source});
        group = {id,name,source,provider:p?.id,integrations,design,count:0,active:0,available:toolNames(p?.available)};
        grouped.set(id,group);
      }
      const busy = !offline && a.estado==="trabalhando" && a.processing!==false;
      const state = offline ? "Offline" : task.request || (busy ? "Working" : a.estado==="erro" ? "Failed"
        : a.estado==="concluido" ? "Complete" : a.processing===false ? "Paused" : localIndex ? "Saved" : "Idle");
      const headline = busy && task.task ? task.task : state;
      const rank = offline ? 5 : task.request ? 0 : busy ? 1 : state==="Failed" ? 2 : state==="Complete" ? 3 : 4;
      const role = desk===a ? null : "Subagent";
      group.count++;
      if (busy) group.active++;
      const search = line(name,source,harness,inference,a.alsoIn,project?.nome,role,a.nome,task.connector,task.model,task.effort,state,task.task,
        ...task.observed,...task.available,...group.available,...integrations).toLocaleLowerCase();
      rows.push({id:a.id,desk:desk.id,project:project?.nome,floor:desk.projeto,agent:a.nome,role,
        owner:role && desk.nome,group,task,harness,inference,alsoIn:a.alsoIn,state,busy,rank,headline,search,updated:desk.atualizadaEm});
    }
  }
  const order = new Map(world.ambientes.map((env,i)=>[env.nome,i]));
  const groups = [...grouped.values()].sort((a,b)=>order.get(a.source)-order.get(b.source) || a.name.localeCompare(b.name));
  rows.sort((a,b)=>Math.min(2,a.rank)-Math.min(2,b.rank) ||
    Number(!!b.task.available.length)-Number(!!a.task.available.length) || a.rank-b.rank || (b.updated||0)-(a.updated||0) || a.id.localeCompare(b.id));
  return {groups,rows};
}
function brand(el,g) {
  el.style.setProperty("--brand","#"+g.design.accent.toString(16).padStart(6,"0"));
  const icon = node("span","ag-icon");
  icon.append(emblema(g.design.key) || g.name.slice(0,2).toUpperCase());
  el.append(icon);
}
function facts(title,values,kind="history") {
  const block = node("div","ag-facts");
  block.dataset.kind=kind;
  block.append(node("span","ag-label",title));
  for (const value of values) block.append(node("span","ag-bit",value));
  return block;
}
function card(r) {
  const el = node("article","ag-card");
  const head = node("div","ag-head");
  brand(head,r.harness ? identity(r.harness) : r.group);
  const names = node("div","ag-names");
  names.append(node("bdi","",r.project),node("span","",line(r.group.source,r.harness && r.harness!==r.group.source && r.harness,r.group.name!==r.group.source && r.group.name!==r.harness && r.group.name!==r.inference && r.group.name)));
  head.append(names,node("span","ag-status",r.state));
  el.dataset.busy = String(r.busy);
  el.append(head);
  const info = node("p","ag-desc",line(r.agent,r.task.model && !r.agent?.includes(r.task.model) && r.task.model,r.task.effort));
  el.append(info);
  if (r.owner) el.append(node("p","ag-desc","Subagent of "+r.owner));
  if (r.inference || !r.group.provider || r.group.source==="T3 Code") {
    el.append(node("p","ag-desc",line("Model provider",r.inference || "Not reported")));
  }
  if (r.alsoIn) el.append(node("p","ag-shared","Also in "+r.alsoIn+" · counted once"));
  if (r.task.task) el.append(facts("Activity",[r.task.task],"current"));
  if (r.task.observed.length) el.append(facts("Observed",r.task.observed));
  if (r.task.available.length) el.append(facts("Available here",r.task.available,"available"));
  if (!r.task.task && !r.task.observed.length && !r.task.available.length) el.append(node("p","ag-desc","No tool data for this session"));
  const footer = node("div","ag-end");
  const go = node("button","ag-go","Go to desk →");
  go.dataset.desk = r.desk;
  go.dataset.agent = r.id;
  go.setAttribute("aria-label","Go to desk · "+line(r.project,r.agent));
  footer.append(node("time","",sessionStamp(r.updated)),go);
  el.insertBefore(footer,el.querySelector(".ag-facts"));
  return el;
}

const identity = name => ({name,design:name==="T3 Code" ? {key:"t3",accent:0xdbb9ff} : providerDesign({nome:name})});
const fold = value=>value.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
const plural = (n,noun) => n+" "+noun+(n===1 ? "" : "s");

function projectButton(p,filter,rows) {
  const b=node("button","ag-project");
  b.dataset.project=p.id;
  const title=node("span","ag-names");
  const desks=filter ? rows.filter(r=>r.floor===p.id && !r.role).length : p.salas;
  const history=filter ? p.historyByHarness?.[filter] || 0 : p.arquivo;
  const names=filter || line(...(p.harnesses ?? []));
  title.append(node("bdi","",p.nome));
  if (names) title.append(node("span","",names));
  b.append(title,node("span","ag-total",desks+history ? line(desks && desks+" on map",history && history+" earlier") : "Empty"),
    node("span","ag-arrow","›"));
  return b;
}
function options(select, values, first) {
  const current=select.value;
  select.replaceChildren(new Option(first,""),...values.map(([id,label])=>new Option(label,id)));
  if (values.some(([id])=>id===current)) select.value=current;
}

export function agentPanel({focus,cover,chooseSource,history,visit}) {
  const get = id=>document.getElementById(id);
  const glance = get("agent-glance"), tabs=get("agent-tabs"), board=get("agent-board"), search=get("agent-query");
  const list=get("agent-list"), count=get("agent-count"), tools=get("agent-tools");
  const project=get("source-project"),harness=get("source-harness"),actions=get("source-actions");
  let data, world, channel, selected, disconnected, current, floor, rack, scope, limit;
  let sources=[],allWorld,aggregate=false;
  function changeSource(id) {
    project.value=harness.value=search.value="";
    limit=16;
    if (id===(world.sourceId || "")) rebuild();
    else chooseSource(id);
    board.scrollTop=0;
  }
  function filters() {
    get("source-filters").hidden=!aggregate;
    actions.hidden=!aggregate;
    if (!aggregate) return;
    const projects=[...world.projetos].sort((a,b)=>a.nome.localeCompare(b.nome,undefined,{numeric:true}));
    const env=new Map(world.ambientes.map(e=>[e.id,e.nome]));
    options(project,projects.map(p=>[p.id,line(p.nome,!world.sourceId && env.get(p.ambiente))]),"All ("+projects.length+")");
    const choices=new Set(projects.filter(p=>!project.value || p.id===project.value).flatMap(p=>p.harnesses ?? []));
    for (const row of data.rows) if (row.harness && (!project.value || row.floor===project.value)) choices.add(row.harness);
    options(harness,[...choices].sort().map(h=>[h,h]),"All");
  }
  function showList() {
    const q = fold(search.value.trim()).split(/\s+/).filter(Boolean);
    const rows = data.rows.filter(r=>(!scope || scope===r.group.id) &&
      (!aggregate || ((!project.value || r.floor===project.value) && (!harness.value || r.harness===harness.value))) &&
      q.every(word=>fold(r.search).includes(word)));
    const g = data.groups.find(g=>g.id===scope);
    tools.replaceChildren();
    if (g) {
      const sessions = data.rows.filter(r=>r.group===g);
      const observed = [...new Set(sessions.flatMap(r=>r.task.observed))];
      const now = [...new Set(sessions.map(r=>r.task.task).filter(Boolean))];
      if (now.length) tools.append(facts(world.frozen ? "At capture" : "In use",now,"current"));
      if (g.available.length) tools.append(facts("Provider tools",g.available,"available"));
      if (observed.length) tools.append(facts("Observed across sessions",observed));
      if (g.integrations.length) tools.append(facts("Configured in "+g.source,g.integrations,"setup"));
    }
    count.textContent = line(rows.length+" on map",rows.filter(r=>r.busy).length+" working",
      world.frozen ? "At capture" : disconnected ? "Disconnected" : null);
    if (aggregate) {
      actions.replaceChildren();
      const p=world.projetos.find(p=>p.id===project.value);
      const source=world.sourceId && world.ambientes[0];
      const earlier=source && harness.value
        ? (p ? [p] : world.projetos).reduce((n,v)=>n+(v.historyByHarness?.[harness.value] || 0),0)
        : p ? p.arquivo : world.totais.arquivo;
      if (source?.integrations?.length) tools.append(facts("Configured in "+source.nome,source.integrations,"setup"));
      if (p) {
        const floor=node("button","","Visit floor");
        floor.onclick=()=>{board.close();visit(p);};
        actions.append(floor);
      }
      if (earlier) {
        const older=node("button","",line("History",(source || !harness.value) && !q.length && earlier)+" →");
        older.onclick=()=>{board.close();history(p?.id || "",search.value.trim(),harness.value);};
        actions.append(older);
      }
      const shared=sources.reduce((n,s)=>n+s.shared,0);
      const heading=!source && !p && !harness.value && !q.length;
      const summary=heading && shared ? shared+" shared · counted once" : source?.partial ? "Partial index" :
        source && source.alcancavel===false ? "Source unavailable" : "";
      if (summary) actions.prepend(node("span","ag-note",summary));
      actions.hidden=!actions.childElementCount;
      if (source && !p && (!q.length || !rows.length)) {
        const projects=world.projetos.filter(p=>(!harness.value || p.harnesses?.includes(harness.value)) && q.every(word=>fold(p.nome).includes(word)))
          .sort((a,b)=>Number(!!b.salas)-Number(!!a.salas) || Number(!!b.arquivo)-Number(!!a.arquivo) ||
            a.nome.localeCompare(b.nome,undefined,{numeric:true}));
        count.textContent=line(source.nome,plural(projects.length,"project"),rows.length+" on map");
        const children=projects.slice(0,limit).map(p=>projectButton(p,harness.value,rows));
        if (!projects.length) children.push(node("p","ag-empty",source.alcancavel===false ? "This index could not be read." : "No matching projects"));
        list.replaceChildren(...children);
        moreButton(projects);
        return;
      }
      if (p) count.textContent=line(p.nome,harness.value,rows.length+" on map");
    }
    const picked = rows.find(r=>r.id===selected);
    if (picked && picked===channel && !search.value.trim()) rows.unshift(...rows.splice(rows.indexOf(picked),1));
    const children = rows.slice(0,limit).map(card);
    if (!rows.length) children.push(node("p","ag-empty",aggregate && project.value && !q.length && !harness.value
      ? world.projetos.find(p=>p.id===project.value)?.arquivo ? "Open History for earlier sessions." : "No sessions recorded in this project."
      : "No matching sessions on the map"));
    list.replaceChildren(...children);
    moreButton(rows);
  }
  function moreButton(rows) {
    if (rows.length>limit) {
      const more = node("button","ag-more","Show more · "+(rows.length-limit));
      more.dataset.more = "true";
      list.append(more);
    }
  }
  function rebuild() {
    if (!board.open) return;
    const before = document.activeElement?.dataset, scroll = board.scrollTop;
    const all = node("button","",aggregate ? "" : "All");
    board.classList.toggle("by-source",aggregate);
    get("agent-title").textContent=aggregate ? "Sources" : "Agents";
    get("agent-board").querySelector("form button").setAttribute("aria-label",aggregate ? "Close sources" : "Close agents");
    tabs.setAttribute("aria-label",aggregate ? "Select a source" : "Filter by provider or source");
    if (aggregate) {
      const info=node("span","ag-names");
      info.append(node("bdi","","All sources"),node("span","",allWorld.totais.threads+" unique"));
      all.append(info);
    }
    all.dataset.group = "";
    tabs.replaceChildren(all);
    if (!data.groups.some(g=>g.id===scope)) scope="";
    const choices=aggregate ? sources.map(s=>({...s,...identity(s.name)})) : data.groups;
    for (const g of choices) {
      const tab = node("button","");
      tab.dataset.group=g.id;
      brand(tab,g);
      const info=node("span","ag-names");
      info.append(node("bdi","",g.name),node("span","",aggregate ? g.online ? plural(g.count,"session") : "Unavailable" : line(g.name===g.source ? "Source" : g.source,g.count)));
      tab.append(info);
      tabs.append(tab);
    }
    for (const b of tabs.children) b.setAttribute("aria-pressed",String(b.dataset.group===(aggregate ? world.sourceId || "" : scope)));
    get("agent-date").textContent = world.frozen ? "Saved · "+sessionStamp(world.agora) :
      disconnected ? "Connection lost" : world.modo==="projects" ? "Local · read only" : "On the map";
    filters();
    showList();
    if (before && (before.group!=null || before.agent || before.project)) {
      const next = [...board.querySelectorAll("[data-group],[data-agent],[data-project]")].find(el=>
        before.group!=null ? before.group===el.dataset.group : before.project ? before.project===el.dataset.project : before.agent===el.dataset.agent);
      (next ?? search).focus({preventScroll:true});
    }
    board.scrollTop=scroll;
  }
  function open(group="") {
    if (!world || board.open) return;
    scope=aggregate ? "" : group;
    if (aggregate && group) chooseSource(group);
    project.value=harness.value="";
    limit=16;
    search.value="";
    board.showModal();
    cover(true);
    rebuild();
    board.scrollTop=0;
  }
  function update({mundo,fullWorld,atual,andar,rack:provider,desconectado}) {
    const refresh = world!==mundo || disconnected!==desconectado;
    const key = provider?.provedor;
    if (!refresh && current===atual && floor===andar && rack===key) return;
    world=mundo; disconnected=desconectado; current=atual; floor=andar; rack=key;
    if (refresh) {
      aggregate=world.modo==="projects";
      allWorld=fullWorld || world;
      sources=sourceCatalog(allWorld);
      data=agentDirectory(world,disconnected);
    }
    if (channel?.desk!==current) selected=null;
    channel=data.rows.find(r=>r.id===selected) || data.rows.find(r=>r.desk===current) ||
      data.rows.find(r=>rack && r.group.provider===rack) || data.rows.find(r=>r.floor===floor) || data.rows[0];
    glance.hidden=!channel && !aggregate;
    if (!channel && aggregate) glance.replaceChildren(node("button","ag-focus","Choose a source →"));
    if (channel) {
      const r=channel;
      const focus=node("button","ag-focus");
      focus.setAttribute("aria-haspopup","dialog");
      focus.setAttribute("aria-controls","agent-board");
      brand(focus,r.harness ? identity(r.harness) : r.group);
      const text=node("span","ag-names");
      text.append(node("bdi","",line(r.group.source,r.harness && r.harness!==r.group.source && r.harness,r.project)),
        node("span","",line(r.headline,r.role || r.task.model || r.agent)));
      focus.append(text,node("span","ag-link",aggregate ? "Sources ↗" : "Agents ↗"));
      glance.replaceChildren(focus);
      if (world.modo==="projects") {
        const bar = node("div","ag-rail");
        for (const s of sources) {
          const g={...s,...identity(s.name)};
          const b=node("button","");
          b.dataset.group=g.id;
          b.title=line(g.name,plural(g.count,"session"));
          b.setAttribute("aria-label",b.title);
          b.setAttribute("aria-pressed",String(g.id===world.sourceId));
          brand(b,g);
          b.append(node("span","",g.name));
          bar.append(b);
        }
        glance.append(bar);
      }
    }
    if (refresh) rebuild();
  }
  glance.addEventListener("click",e=>open(e.target.closest("button")?.dataset.group));
  tabs.addEventListener("click",e=>{
    const tab=e.target.closest("button");
    if (!tab) return;
    if (aggregate) return changeSource(tab.dataset.group);
    scope=tab.dataset.group;
    limit=16;
    rebuild();
  });
  function chooseProject(id) {
    const p=world.projetos.find(p=>p.id===id);
    if (p && !world.sourceId) chooseSource(p.ambiente);
    project.value=id;
    search.value="";
    limit=16;
    filters();
    showList();
    board.scrollTop=0;
  }
  project.addEventListener("change",()=>chooseProject(project.value));
  harness.addEventListener("change",()=>{limit=16;showList();});
  search.addEventListener("input",()=>{limit=16;showList();});
  list.addEventListener("click",e=>{
    const b=e.target.closest("button");
    if (b?.dataset.project) return chooseProject(b.dataset.project);
    if (b?.dataset.more) {
      const index=limit;
      limit+=16;
      showList();
      const next=list.children[index];
      (next?.matches("button") ? next : next?.querySelector("button"))?.focus();
    } else if (b?.dataset.desk) {
      const r=data.rows.find(r=>r.id===b.dataset.agent);
      if (!r) return;
      channel=r;
      selected=r.id;
      current=null;
      board.close();
      focus(r.desk);
    }
  });
  board.addEventListener("close",()=>cover(false));
  return {update,open};
}
