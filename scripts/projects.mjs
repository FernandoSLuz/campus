import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { projectSource } from "../servidor/projects.js";
import { criarServidor } from "../servidor/http.js";

const {values,positionals} = parseArgs({allowPositionals:true,options:{
  integrations:{type:"boolean"}, export:{type:"string"}, open:{type:"boolean"},
  "session-key":{type:"string"}, "session-name":{type:"string"}, "session-tools":{type:"string"},
}});
const tools = projectSource(positionals,{integrations:values.integrations,
  session:values["session-key"],alias:values["session-name"], tools:values["session-tools"]?.split(",")});
if (values.export) {
  try {
    const {vivo,tela} = tools.source();
    const world = {...await vivo.atual(), frozen:true};
    if (!world.salas.length) throw new Error("No sessions found in the selected sources");
    const screens = {};
    for (const s of world.salas) screens[s.id] = await tela(s,world);
    writeFileSync(values.export,JSON.stringify({world,archive:vivo.archive,screens}),{flag:"wx",mode:0o600});
    console.log(world.totais);
  } finally { tools.close(); }
} else {
  const app = criarServidor({tools,porta:0,provas:false});
  const url = "http://127.0.0.1:" + await app.abrir() + "/?mode=explore&pack=studio";
  console.log(url);
  if (values.open && process.platform==="darwin") spawn("open",[url]).on("error",()=>console.error(url));
  for (const signal of ["SIGINT","SIGTERM"]) process.once(signal,async()=>{await app.fechar();});
}
