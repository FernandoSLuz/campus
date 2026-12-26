import { abrirNavegador } from "./navegador.mjs";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
const nav = await abrirNavegador({forma:"real",largura:960,altura:740,caminho:"/?mode=explore&motion=off"});
const state = "window.campus?.cena?.medidas()";
const read = (fn,...args) => nav.avaliar("("+fn+")(..."+JSON.stringify(args)+")");
const wait = (predicate) => nav.esperarPor(predicate,32000);
const metrics = () => nav.avaliar(state);
const click = id => read(id=>document.getElementById(id).click(),id);
const pick = id => read(id=>document.querySelector("[data-stop="+CSS.escape(id)+"]").click(),id);
const photo = async name => {
  if (!process.env.CAMPUS_PROOF_DIR) return;
  await nav.avaliar("document.fonts.ready.then(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve(true))))");
  writeFileSync(process.env.CAMPUS_PROOF_DIR+"/"+name+".png",await nav.fotografar());
};
try {
  await nav.enviar("Page.enable");
  await nav.enviar("Page.addScriptToEvaluateOnNewDocument",{source:`
    window.faults=[];const ce=console.error;
    console.error=(...a)=>{faults.push(a.join(" ").slice(-1200));ce(...a)};
    addEventListener("error",e=>faults.push(e.message));addEventListener("unhandledrejection",e=>faults.push(String(e.reason)))`});
  for(const [theme,pack] of [["studio","studio"],["orbital","orbital"]]) {
    await nav.enviar("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await nav.enviar("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:3});
    const path="/?mode=explore&pack="+pack+"&motion=off";
    await nav.enviar("Page.navigate",{url:new URL(path,nav.url).href});
    await wait("location.search === "+JSON.stringify(path.slice(1))+" && ("+state+"?.draws>0 || window.faults?.length)");
    assert.deepEqual(await nav.avaliar("window.faults"),[]);
    await read(()=>{campus.estado.fluxo.close();window.scrollTo(0,0)});
    const start=await metrics();
    assert.equal(start.theme,theme);
    console.log(theme,start.tram,start.calls);
    assert.ok(start.tram.stops.length>=4);
    await photo(theme+"-lobby");
    const board=await read(()=>{const b=document.getElementById("board-tram").getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}});
    for(const [type,touchPoints] of [["touchStart",[board]],["touchEnd",[]]]) await nav.enviar("Input.dispatchTouchEvent",{type,touchPoints});
    await wait('document.getElementById("travel").open');
    const options=await read(()=>Array.from(document.querySelectorAll("#travel-results [data-stop]"),b=>[b.dataset.stop,b.querySelector("bdi").textContent]));
    console.log(options);
    const id=options.find(([,title])=>/Claude/i.test(title))?.[0] ?? options.find(([id])=>id.startsWith("provider/"))[0];
    const travel=JSON.stringify(id);
    // Let the browser's native tap highlight fade before recording the new dialog.
    if (process.env.CAMPUS_PROOF_DIR) await new Promise(resolve=>setTimeout(resolve,240));
    await photo(theme+"-schedule");
    await pick(id);
    await wait(state+".tram.destination==="+travel+" && "+state+".tram.progress>.33");
    await nav.avaliar("campus.cena.cobrir(true)");
    const mid=await metrics();
    assert.ok(mid.tram.z<start.tram.z-1 && mid.tram.progress<1);
    assert.equal(mid.nearby,undefined);
    await photo(theme+"-ride");
    await nav.avaliar("campus.cena.cobrir(false)");
    await click("perspective");
    await wait(state+".first && "+state+".draws>"+mid.draws);
    await photo(theme+"-seat");
    await wait(state+".nearby==="+travel+" && !"+state+".tram.destination");
    assert.ok((await metrics()).player.grounded);
    assert.equal(await nav.avaliar("document.getElementById('play-action').dataset.arrival"),id);
    await photo(theme+"-station");
    await click("play-action");
    await wait("document.querySelector('dialog[open]')");
    assert.ok(await read(()=>document.querySelector("dialog[open]").id!=="travel"));
    await read(()=>document.querySelector("dialog[open]").close());
    await wait("!"+state+".coberta");
    await click("board-tram"); await pick("transit");
    await wait(state+".tram.destination==='transit' && "+state+".tram.progress>.03");
    await click("play-action");
    await wait(state+".nearby==='transit' && !"+state+".tram.destination");
    const back=await metrics();
    assert.equal(back.player.z,start.player.z);
    await click("board-tram");
    const room=options.find(([key])=>key.startsWith("room/"))[0];
    await pick(room);
    await wait(state+".tram.progress>.01");
    await click("return-stop");
    await wait(state+".nearby==='transit' && !"+state+".tram.destination");
    await nav.enviar("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
    await click("board-tram");await pick(room);
    await wait(state+".nearby==="+JSON.stringify(room));
    assert.equal((await metrics()).tram.destination,null);
    await nav.enviar("Emulation.setEmulatedMedia",{features:[]});
    assert.deepEqual(await nav.avaliar("window.faults"),[]);
    console.log("PASS",theme,"touch, seating, camera, provider, skip, return, reduced motion");
  }
} catch(e) {
  console.log(await nav.avaliar("[location.search,window.faults,document.body.innerText.slice(-300),window.campus?.cena?.medidas()?.tram]"));
  throw e;
} finally {await nav.fechar()}
