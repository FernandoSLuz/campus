import assert from 'node:assert/strict';
import {abrirNavegador} from "./navegador.mjs";
import {writeFileSync} from 'node:fs';
import { pathToFileURL } from "node:url";
import { join } from "node:path";
const demo=process.argv[2] ? pathToFileURL(process.argv[2]) : new URL("../../dist/Campus.html",import.meta.url);
const nav=await abrirNavegador({url:'about:blank',largura:1260,altura:800});
const read=(fn,...xs)=>nav.avaliar(`(${fn})(...${JSON.stringify(xs)})`);
const game='window.campus?.cena?.medidas()';
const wait=s=>nav.esperarPor(s,23000);
const change=async(id,v)=>read((id,v)=>{
 const s=document.getElementById(id);
 if(!s)throw Error('No '+id);s.value=v;if(s.value!==v)throw Error('Missing '+v);
 // The select reflects the next mode immediately. The renderer still
 // belongs to the previous file until a fresh document takes its place.
 window.departing=true;
 s.dispatchEvent(new Event("change",{bubbles:true}));return true
},id,v);
async function inspect(mode,pack){
 await wait(`location.protocol==='file:' && !window.departing && document.readyState==='complete' && document.getElementById('opening').hidden && document.documentElement.dataset.gameplay==='${mode}' && document.documentElement.dataset.staticDemo==='true' && document.querySelector('#gameplay').value==='${mode}' && (${game}?.draws || ${game}?.quadros) && document.documentElement.dataset.pacote==='${pack}'`);
 await read(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(true)))));
 const state=await read(()=>({errors:window.issues,urls:performance.getEntriesByType('resource').map(e=>e.name).filter(s=>!s.startsWith('blob:')&&!s.startsWith('data:')),modules:[...document.querySelectorAll('script[type=importmap]')].length,credit:document.querySelector('#offline-credit')?.href.startsWith("blob:"),dialogs:document.querySelector("dialog[open]")?.id}));
 assert.equal(state.modules,1);
 assert.equal(state.credit,true);
 assert.deepEqual(state.urls,[]);
 assert.deepEqual(state.errors,[]);
 assert.equal(state.dialogs,undefined);
 const picture=await nav.fotografar({formato:"jpeg",qualidade:87});assert.ok(picture.length>33000,`${pack} ${mode} has only ${picture.length} bytes`);
 if(process.env.CAMPUS_PROOF_DIR)writeFileSync(join(process.env.CAMPUS_PROOF_DIR, 'offline-'+mode+'-'+pack+'.jpg'),picture);
 console.log(mode,pack,'ok',picture.length);
}
const key=async(code,key,virtual,type)=>nav.enviar('Input.dispatchKeyEvent',{type,code,key,windowsVirtualKeyCode:virtual});
try{
 await nav.enviar('Page.enable');
 await nav.enviar('Page.addScriptToEvaluateOnNewDocument',{source:`
 window.issues=[];
 addEventListener("error",e=>issues.push(String(e.message||e.error?.stack).slice(0,240)));
 addEventListener("unhandledrejection",e=>issues.push(String(e.reason).slice(0,240)));
 addEventListener("securitypolicyviolation",e=>issues.push([e.violatedDirective,e.blockedURI.slice(0,160)]));
 const origErr=console.error;console.error=(...args)=>{issues.push(args.join(' ').slice(0,180));origErr(...args)}
 `});
 await nav.enviar("Network.enable");
 await nav.enviar("Network.emulateNetworkConditions",{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
 await nav.enviar('Page.navigate',{url:demo.href});
 await inspect("explore","escritorio-facetado");
 await read(()=>document.getElementById("choose-tool").click());
 await wait('document.querySelector("#tool-list [data-tool=codex]")');
 await read(()=>document.querySelector("#tool-list [data-tool=codex]").click());
 assert.ok(await read(()=>document.getElementById("tool-command").hidden));
 assert.match(await read(()=>document.getElementById("tool-result").textContent), /desktop app/);
 await read(()=>document.querySelector("#tool-picker form button").click());
 // The dialog closes before its queued close event restores movement.
 await wait(game+'.coberta === false && !document.querySelector("dialog[open]")');
 await read(()=>{document.querySelector('#tela').focus();return true});
 const z=await nav.avaliar(game+'.player.z');
 await key("KeyW","w",87,"rawKeyDown");await wait(`${game}.player.z < ${z-.4}`);await key("KeyW","w",87,'keyUp');
 await key("KeyV","v",86,"rawKeyDown");await key("KeyV","v",86,'keyUp');
 await wait(game+'.first === true');
 await read(()=>document.querySelector('#return-stop').click());
 await read(()=>document.querySelector('#play-action').click());
 await wait('document.getElementById("travel").open');
 await read(()=>document.querySelector('#travel form button').click());
 await wait('!document.querySelector("dialog[open]")');
 for(const [mode,style] of [
    ["platform","escritorio-facetado"],["flight","escritorio-facetado"],["isometric","escritorio-facetado"],
    ["isometric","estacao-orbital"],["explore","estacao-orbital"],["platform","estacao-orbital"],["flight","estacao-orbital"],
    ["isometric","estacao-orbital"],["isometric","esqueleto"]]){
   const active=await read(()=>document.getElementById("gameplay").value);
   await change(active===mode?"estilo-pacote":"gameplay",active===mode?style:mode);
   await inspect(mode,style);
 }
 console.log("PASS standalone local demo, input, camera, transit menu, both packs in four modes and starter with browser offline");
}catch(e){
 console.error(await read(()=>({
   path:location.search,errors:window.issues?.slice(0,8),text:document.querySelector('#aviso')?.textContent.slice(0,140),
   dialog:document.querySelector("dialog[open]")?.id,
   heading:document.querySelector('#opening')?.textContent,game:document.querySelector('#gameplay')?.value,style:document.documentElement.dataset.pacote,
   assetCount:performance.getEntriesByType('resource').length
 })).catch(()=>null));
 throw e;
}finally{await nav.fechar()}
