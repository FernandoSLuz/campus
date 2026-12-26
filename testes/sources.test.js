import test from "node:test";
import assert from "node:assert/strict";
import { projectSessions, sessionKey } from "../adaptadores/tools/normalize.js";
import { combineProjects } from "../servidor/projects.js";
import { compor, validar, diferenca } from "../nucleo/mundo.js";
import { criarLivro } from "../nucleo/registro.js";
import { sourceCatalog,sourceView,sourceHistory,sourceScreen } from "../pagina/sources.js";
import { agentDirectory } from "../pagina/agents.js";

const now=Date.parse("2026-10-01T12:00Z");
const file="/private/never-share/session.jsonl";
const pi={cwd:"/private/Work",id:"secret-id",provider:"openrouter",model:"claude-sonnet",sessionFile:file,updated:now,state:"running",activity:"leitura"};
function make({archived=false,nativeArchived=false,link=sessionKey("pi-file",file),harness="Pi",extra=[],reverse=false}={}) {
  const t3=projectSessions("t3",{rows:[{id:"t3-primary",cwd:"/private/Studio",provider:harness,model:"claude-sonnet",updated:now,archived}]},{now});
  Object.assign(t3.data.threads[0],{harness,nativeKey:link});
  const app=projectSessions("pi",{rows:[{...pi,archived:nativeArchived},...extra]},{now});
  const inputs=[["t3",t3],["pi",app]];
  const archiveIndex=[];
  const parts=combineProjects(reverse ? inputs.reverse() : inputs);
  const all={...compor(parts,{livro:criarLivro(),agora:now,archiveIndex}),modo:"projects"};
  const views=[all,sourceView(all,"local-pi"),sourceView(all,"local-t3")];
  for (const world of views) {
    assert.deepEqual(validar(world),[]);
    const rows=sourceHistory(world,archiveIndex);
    assert.equal(rows.length,world.totais.arquivo);
    const ids=[...world.salas,...rows].map(s=>s.id);
    assert.equal(new Set(ids).size,world.totais.threads);
    assert.equal(ids.length,world.totais.threads);
    assert.doesNotMatch(JSON.stringify([world,rows]),/private|secret-id|nativeKey|pi-file-|command|resume/);
  }
  return {views,archiveIndex};
}
test("one verified desk, both project memberships and two separate native sessions in the same folder",()=>{
  const extra=[{...pi,id:"independent",sessionFile:file+"-other"}];
  const {views:[all,native,t3]}=make({extra});
  assert.equal(all.totais.threads,2);
  assert.equal(t3.totais.threads,1);
  assert.deepEqual(sourceCatalog(all).map(s=>[s.name,s.count]),[["T3 Code",1],["Pi",2]]);
  const desk=t3.salas[0];
  assert.equal(desk.harness,"Pi");
  assert.equal(desk.inference,"OpenRouter");
  assert.equal(desk.ferramenta.tipo,"leitura");
  const mirror=native.salas.find(s=>s.id===desk.id);
  assert.equal(mirror.projeto,native.projetos[0].id);
  assert.equal(mirror.alsoIn,"T3 Code");
  assert.equal(agentDirectory(native).rows.length,2);
  assert.equal(new Set(native.salas.map(s=>s.vaga)).size,2);
  const screen=sourceScreen(native,{sala:desk,session:{tool:"t3",source:"T3 Code",project:"Studio"}});
  assert.equal(screen.session.project,"Work");
  assert.equal(screen.session.source,"Pi");
  assert.equal(screen.session.alsoIn,"T3 Code");
  assert.equal(make({extra,reverse:true}).views[2].salas[0].id,desk.id);
  assert.equal(sourceView(all,"absent"),all);
});
test("strong references reconcile on-map and history in every combination",()=>{
  for(const archived of [true,false]) for(const nativeArchived of [true,false]) {
    const {views:[all,native,t3]}=make({archived,nativeArchived});
    assert.equal(all.totais.threads,1);
    assert.equal(all.totais.arquivo,Number(archived && nativeArchived));
    assert.equal(native.totais.arquivo,Number(nativeArchived));
    assert.equal(t3.totais.arquivo,Number(archived));
    assert.equal(t3.projetos[0].historyByHarness?.Pi ?? 0,Number(archived));
    assert.equal(native.projetos[0].historyByHarness?.Pi ?? 0,Number(nativeArchived));
  }
});
test("same model, different file or wrong harness cannot collapse sessions",()=>{
  assert.equal(make({harness:"Claude Code"}).views[0].totais.threads,2);
  assert.equal(make({link:sessionKey("pi-file",file+"-other")}).views[0].totais.threads,2);
  const a=make().views[0],b=structuredClone(a);
  b.projetos.find(p=>p.aliases).aliases[0].modelo="next";
  assert.ok(diferenca(a,b).some(c=>c.campos.includes("aliases")));
});
test("native active parent and children survive a T3 link, without adopting unrelated session IDs",()=>{
  const codex=projectSessions("codex",{rows:[{...pi,provider:"openai"},{...pi,id:"child",parentId:pi.id}]},{now});
  const t3=projectSessions("t3",{rows:[{...pi,id:"controller",provider:"Codex"}]},{now});
  Object.assign(t3.data.threads[0],{harness:"Codex",nativeKey:sessionKey("codex",pi.id)});
  const claude=projectSessions("claude",{rows:[pi]},{now});
  const parts=combineProjects([["t3",t3],["codex",codex],["claude",claude]]);
  const w={...compor(parts,{livro:criarLivro(),agora:now}),modo:"projects"};
  assert.equal(w.totais.threads,3);
  assert.equal(w.totais.salas,2);
  assert.equal(sourceView(w,"local-codex").salas[0].subagentes.ativos,1);
  assert.equal(sourceView(w,"local-t3").salas[0].subagentes.ativos,0);
  assert.equal(sourceView(w,"local-claude").totais.threads,1);
});

test("both a file and native ID from Pi still yield one session",()=>{
  const native=projectSessions("pi",{rows:[pi]},{now});
  const t3=projectSessions("t3",{rows:["main","older"].map((id,i)=>({...pi,id,archived:!!i,provider:"Pi"}))},{now});
  const keys=[sessionKey("pi-file",file),sessionKey("pi",pi.id)];
  for (const [i,row] of t3.data.threads.entries()) Object.assign(row,{harness:"Pi",nativeKey:keys[i]});
  const parts=combineProjects([["pi",native],["t3",t3]]);
  const all={...compor(parts,{livro:criarLivro(),agora:now}),modo:"projects"};
  assert.equal(all.totais.threads,1);
  assert.deepEqual(sourceCatalog(all).map(s=>s.count),[1,1]);
  assert.equal(sourceView(all,"local-t3").projetos[0].historyByHarness,undefined);
});

test("a strong T3 reference to an active child never adds a second agent",()=>{
  const codex=projectSessions("codex",{rows:[pi,{...pi,id:"child",parentId:pi.id}]},{now});
  const t3=projectSessions("t3",{rows:[{...pi,id:"controller",provider:"Codex"}]},{now});
  Object.assign(t3.data.threads[0],{harness:"Codex",nativeKey:sessionKey("codex","child")});
  const parts=combineProjects([["t3",t3],["codex",codex]]);
  const all={...compor(parts,{livro:criarLivro(),agora:now}),modo:"projects"};
  assert.equal(all.totais.threads,2);
  assert.equal(all.totais.subagentes,1);
  const t3view=sourceView(all,"local-t3");
  assert.equal(t3view.totais.threads,1);
  const [alias]=sourceHistory(t3view,[]);
  assert.equal(alias.id,all.salas[0].estagiarios[0].id);
  assert.equal(alias.session.running,true);
});
