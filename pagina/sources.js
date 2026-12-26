// The host sends one canonical session and, only for a proven match, a
// second project membership. Project that one dataset for every renderer.
// No source switch opens another reader or changes the server's permissions.
export function sourceCatalog(world) {
  if (world.modo!=="projects") return [];
  const counts=new Map(world.ambientes.map(e=>[e.id,{
    id:e.id,name:e.nome,online:e.alcancavel!==false,partial:e.partial,projects:0,count:0,shared:0,
  }]));
  for (const p of world.projetos) {
    const s=counts.get(p.ambiente);
    s.projects++;
    s.count+=p.salas+p.arquivo+(p.aliases?.length || 0);
    s.shared+=p.aliases?.length || 0;
  }
  for (const room of world.salas) {
    const s=counts.get(room.ambiente);
    if (s) s.count+=room.subagentes?.total || 0;
  }
  return [...counts.values()];
}

export function sourceView(world,id) {
  if (world.modo!=="projects" || !id) return world;
  const env=world.ambientes.find(e=>e.id===id);
  if (!env) return world;
  const projects=world.projetos.filter(p=>p.ambiente===id).map(p=>({...p}));
  const scoped=world.salas.filter(r=>r.ambiente===id);
  const rooms=new Map(world.salas.map(s=>[s.id,s]));
  for (const p of projects) {
    if (!p.aliases?.length) continue;
    const occupied=new Set(scoped.filter(r=>r.projeto===p.id).map(r=>r.vaga));
    let slot=0;
    for (const ref of p.aliases) {
      if (ref.history) {
        p.history=(p.history || 0)+1;
        p.arquivo++;
        continue;
      }
      const primary=rooms.get(ref.id);
      if (!primary) continue;
      while (occupied.has(slot)) slot++;
      scoped.push({...primary,ambiente:id,projeto:p.id,vaga:slot++,provedor:ref.provedor,
        modelo:ref.modelo,harness:ref.harness,alsoIn:ref.alsoIn,
        subagentes:{total:0,ativos:0},estagiarios:[]});
      p.salas++;
    }
  }
  const subagentes=scoped.reduce((n,s)=>n+s.subagentes.total,0);
  const arquivo=projects.reduce((n,p)=>n+p.arquivo,0);
  const ids=new Set(scoped.map(r=>r.id));
  return {...world,sourceId:id,sourceName:env.nome,ambientes:[{...env,vaga:0}],projetos:projects,salas:scoped,
    provedores:world.provedores.filter(p=>p.ambiente===id),fila:world.fila.filter(f=>ids.has(f.sala)),
    totais:{threads:scoped.length+arquivo+subagentes,salas:scoped.length,subagentes,arquivo,orfaos:0}};
}

// Archive rows stay on demand. A session on the map in one app may be
// archived in the other, so filter by membership, not the global state.
export function sourceHistory(world,rows) {
  if (world.modo!=="projects" || !world.sourceId) return rows;
  const ids=new Set(world.projetos.map(p=>p.id));
  const scoped=rows.filter(r=>ids.has(r.projeto));
  for (const p of world.projetos) for (const r of p.aliases ?? []) {
    if (r.history) scoped.push({id:r.id,projeto:p.id,nome:"Agent · "+r.id.slice(-5),
      encerradaEm:r.ended,link:null,session:r.history});
  }
  return scoped;
}

export function sourceScreen(world,data) {
  if (world?.modo!=="projects" || !world.sourceId || !data.session) return data;
  const sala=world.salas.find(s=>s.id===data.sala?.id);
  if (!sala || sala.projeto===data.sala.projeto) return data;
  return {...data,sala,session:{...data.session,source:world.sourceName,tool:world.sourceId.slice(6),
    project:world.projetos.find(p=>p.id===sala.projeto)?.nome,alsoIn:sala.alsoIn,
    harness:sala.harness,model:sala.modelo,provider:sala.inference}};
}
