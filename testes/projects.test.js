import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync, symlinkSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { projectSessions, sessionKey } from "../adaptadores/tools/normalize.js";
import { combineProjects, configured, projectSource } from "../servidor/projects.js";
import { criarLivro } from "../nucleo/registro.js";
import { compor, validar, diferenca } from "../nucleo/mundo.js";
import { agentDirectory } from "../pagina/agents.js";
import { workspaceDirectory } from "../pagina/play-directory.js";
import { category } from "../adaptadores/tools/observations.js";

const now = Date.parse("2026-09-14T09:00Z");
const run = {id:"same-session-id",provider:"openai",model:"lab",cwd:"/home/user/Atlas",updated:now,state:"running"};
const read = (id,rows)=>projectSessions(id,{rows},{now});
function world(parts) {
  const archiveIndex=[];
  const w = {...compor(parts,{livro:criarLivro(),agora:now,archiveIndex}),modo:"projects"};
  assert.deepEqual(validar(w),[]);
  return {w,archiveIndex};
}
test("overlapping tool catalogs and agent IDs stay scoped to their source and live desk",()=>{
  const active = {...run,activity:"terminal",observed:["leitura","leitura","private"]};
  const same = {...run,activity:"edicao",available:["edicao","secret"]};
  const parts=combineProjects([
    ["codex",read("codex",[active,{...run,id:"older-session",archived:true}])],
    ["pi",read("pi",[same])],["claude",null],
  ],{current:run.id,alias:"Lab",tools:["visual","wrong"]});
  const {w,archiveIndex}=world(parts);
  assert.equal(archiveIndex.length,1);
  assert.doesNotMatch(JSON.stringify({w,archiveIndex}),/wrong|secret|private|home\/user|older-session|same-session-id|command/);
  assert.equal(w.ambientes.at(-1).alcancavel,false);
  assert.equal(new Set(w.provedores.map(p=>p.id)).size,2);
  const {rows,groups}=agentDirectory(w);
  assert.equal(groups.length,2);
  const a=rows.find(r=>r.id===sessionKey("codex",run.id)),b=rows.find(r=>r!==a);
  assert.equal(a.project,"Lab");
  assert.deepEqual([a.task.task,a.task.observed,a.task.available],["Terminal",["Reading code"],["Visual answer"]]);
  assert.deepEqual([b.task.task,b.task.observed,b.task.available],["Editing files",[],["Editing files"]]);
  assert.equal(agentDirectory(w,true).rows.some(r=>r.busy||r.task.task),false);
  const changed=structuredClone(w);
  changed.salas[0].observed=["busca"];
  assert.ok(diferenca(w,changed).length);
  assert.equal(category("functions.exec"),"codigo");
});
test("a busy child stays at its parent's desk and uses its own model, provider and tool",()=>{
  const child={...run,id:"helper",agentName:"Nova",model:"nova",parentId:run.id,provider:"Gemini",activity:"busca",observed:["busca"]};
  const {w}=world(combineProjects([["codex",read("codex",[{...run,state:"idle"},child])]]));
  assert.equal(w.totais.salas,1);
  const [sub,parent]=agentDirectory(w).rows;
  assert.equal(sub.desk,parent.id);
  assert.equal(sub.group.name,"Gemini");
  assert.equal(sub.task.task,"Web search");
  assert.equal(sub.task.model,"nova");
  assert.equal(parent.task.task,null);
  const dir=workspaceDirectory(w,{aoVerUso(){},aoAbrirTela(){}});
  const provider=r=>dir.places.get("provider/"+r.group.provider).equipment;
  assert.deepEqual(provider(sub).tools,["Web search"]);
  assert.deepEqual(provider(parent).tools,[]);
});
test("an index without telemetry remains a source, and stale starts do not become live actions",()=>{
  const {w}=world(combineProjects([["claude",read("claude",[{...run,provider:undefined,
    cwd:"/Users/anon/Documents/Codex/2026-09-12/words-from-title",activity:"terminal",since:now-200000}])]]));
  const [agent]=agentDirectory(w).rows;
  assert.equal(agent.group.name,"Claude Code");
  assert.equal(agent.group.provider,undefined);
  assert.equal(agent.busy,false);
  assert.equal(agent.project,"Workspace");
  assert.deepEqual(agent.task.available,[]);
  assert.throws(()=>projectSource(["orca"]));
  assert.throws(()=>projectSource([]));
});
test("only recognized integration names enter a read-only group",t=>{
  const home=mkdtempSync(join(tmpdir(),"campus-projects-"));
  t.after(()=>rmSync(home,{recursive:true,force:true}));
  mkdirSync(join(home,".codex"));
  writeFileSync(join(home,".codex","config.toml"),'[mcp_servers."compute-hub"]\nkey="hidden"\n[mcp_servers.private]');
  writeFileSync(join(home,"fixture"),JSON.stringify({mcpServers:{"aws-mcp":{secret:"x"},custom:{}}}));
  assert.deepEqual(configured("codex",home,{}),["Compute Hub"]);
  if(process.platform!=="win32") {
    symlinkSync(join(home,"fixture"),join(home,".claude.json"));
    assert.deepEqual(configured("claude",home,{}),[]);
  }
});

test("combined host is loopback only, no commands or chat content reach rooms, screens or history",async t=>{
  const { fixtures, SECRET, SESSION } = await import("../provas/app/tool-fixtures.mjs");
  const { criarServidor } = await import("../servidor/http.js");
  const s=fixtures();
  const session = sessionKey("codex",SESSION);
  const host=projectSource(["codex","claude","codex"],{home:s.home,env:s.env,session,alias:"Lab",tools:["terminal"]});
  const app=criarServidor({tools:host,porta:0,provas:false});
  t.after(async()=>{await app.fechar();s.close();});
  const base="http://127.0.0.1:"+await app.abrir();
  assert.equal(app.servidor.address().address,"127.0.0.1");
  assert.equal((await fetch(base+"/tools.json").then(r=>r.json())).singleSource,true);
  const world=await fetch(base+"/mundo").then(r=>r.json());
  assert.equal(world.modo,"projects");
  assert.equal(world.ambientes.length,2);
  assert.ok(world.ambientes.every(a=>a.local&&a.alcancavel));
  assert.equal(world.salas.filter(s=>s.available).length,1);
  const details=await fetch(base+"/tela/"+session).then(r=>r.json());
  assert.equal(details.session.project,"Lab");
  assert.equal(details.session.available,"Terminal");
  const history=await fetch(base+"/archive").then(r=>r.json());
  assert.ok(history.length);
  const text=JSON.stringify([world,details,history]);
  for (const key of [s.home,SECRET,SESSION,"/private/fleet","command","codex resume","claude --resume"]) assert.ok(!text.includes(key));
  assert.equal((await fetch(base+"/mundo?tool=codex")).status,404);
  assert.ok(!(await fetch(base+"/prompts",{method:"POST"})).ok);
});
