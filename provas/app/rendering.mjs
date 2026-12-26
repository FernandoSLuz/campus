// Deterministic WebGL proof. Use an actual moving subject over a contrasting
// surface, not animation timing or screenshots of an idle, unjittered frame.
import assert from "node:assert/strict";
import { abrirNavegador } from "./navegador.mjs";

const nav = await abrirNavegador({ caminho: "/?mode=explore&motion=off&resolution=detail&leve=1", largura: 390, altura: 680 });
try {
  await nav.esperarPor("window.campus?.cena?.medidas()?.draws > 0",30000);
  const proof = await nav.avaliar(`(async () => {
    campus.estado.fluxo.close();
    const T = await import("three"), { createPost } = await import("/post.js");
    const errors = [];
    const report = console.error;
    console.error = (...args) => { errors.push(args.join(" ").slice(-1200)); report(...args); };
    const renderer = new T.WebGLRenderer({ preserveDrawingBuffer:true });
    renderer.setSize(240,160);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    const gl = renderer.getContext();
    const post = createPost(renderer,{ mode:"explore",theme:"studio" });
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(52,1.5,.1,40);
    camera.position.z = 4;
    camera.setViewOffset(240,160,0,6,240,160);
    const before = camera.projectionMatrix.clone();
    const box = new T.BoxGeometry(.66,1.35,.15);
    const paint = new T.MeshBasicMaterial({ color:0xffaa44 });
    paint.onBeforeCompile = s => {
      s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>","#include <opaque_fragment>\\n gl_FragColor.a = 0.;");
    };
    const subject = new T.Mesh(box,paint);
    subject.rotation.z = .27;
    scene.add(subject);
    function draw(now,x,blur,moving=true) {
      subject.position.x = x;
      const result = post.render(scene,camera,{ now,temporalAA:true,moving,subject,blur,cockpit:false });
      if (!camera.projectionMatrix.equals(before) || renderer.getRenderTarget() !== null)
        throw Error("projection or framebuffer leaked");
      const pixels = new Uint8Array(240*160*4);
      gl.readPixels(0,0,240,160,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      return { pixels, result };
    }
    const diff = (a,b) => a.pixels.reduce((n,c,i) => n+Number(i%4===0 && Math.abs(c-b.pixels[i])>2),0);
    const unjittered = draw(5,0,false,false);
    const first = draw(20,-.36,false);
    const aa = draw(36,0,false);
    post.reset();
    draw(20,-.36,true);
    const blurred = draw(36,0,true);
    const idle = draw(52,0,true,false);
    const afterGap = draw(500,.2,true);
    renderer.setSize(252,160);
    const resized = draw(516,.24,true);
    const error = gl.getError();
    post.dispose(); box.dispose(); paint.dispose(); renderer.dispose(); renderer.forceContextLoss();
    console.error = report;
    return { errors, error, first:first.result, second:blurred.result, gap:afterGap.result, resized:resized.result,
      affected:diff(aa,blurred), antialias:diff(aa,unjittered), idle:diff(unjittered,idle) };
  })()`);
  assert.deepEqual(proof.errors,[]);
  assert.equal(proof.error,0);
  assert.equal(proof.first.taa,false);
  assert.ok(proof.second.taa && proof.second.blur);
  assert.equal(proof.gap.taa || proof.resized.taa,false);
  assert.ok(proof.affected > 8 && proof.antialias > 8,JSON.stringify(proof));
  assert.equal(proof.idle,0);
  console.log("Temporal resolve, object velocity, settled frame, resize and history reset passed.",proof);
} finally { await nav.fechar(); }
