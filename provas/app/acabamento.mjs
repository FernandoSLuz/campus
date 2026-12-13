// Compara pixels do material de produção com o Lambert sem acabamento, em um só desenho.
// Exercita também os buffers de gestos e pulsos durante o laço real (sem acionar o T3).
import assert from "node:assert/strict";
import { abrirNavegador } from "./navegador.mjs";

async function pixels() {
  const THREE = await import("three");
  const { pincel } = await import("/base/kit.js");
  const render = new THREE.WebGLRenderer({ antialias: false });
  const largura = 96;
  render.setSize(largura, largura);
  const gl = render.getContext();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 8);
  camera.position.z = 3;
  const cena = new THREE.Scene();
  cena.add(new THREE.AmbientLight(0xffffff, 1.3));
  const sol = new THREE.DirectionalLight(0xffffff, 1.5);
  sol.position.set(-1, 1, 2);
  cena.add(sol);
  function desenhar({ curva = 0, emissao = 0, original = false, esfera = false } = {}) {
    const p = pincel();
    const forma = esfera ? new THREE.IcosahedronGeometry(0.9, 0) : new THREE.BoxGeometry(1.75, 1.75, 0.1);
    p.geometria(forma, "#57849c", { emissao, curva, radial: esfera });
    const objeto = p.malha();
    if (original) {
      objeto.material.dispose();
      objeto.material = new THREE.MeshLambertMaterial({ vertexColors: true });
    }
    cena.add(objeto);
    render.render(cena, camera);
    const rgba = new Uint8Array(largura * largura * 4);
    gl.readPixels(0, 0, largura, largura, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    if (gl.getError() !== gl.NO_ERROR || render.info.render.calls !== 1) throw new Error("WebGL");
    cena.remove(objeto);
    objeto.geometry.dispose();
    objeto.material.dispose();
    forma.dispose();
    return (x, y) => rgba[(x + y * largura) * 4 + 1];
  }
  const base = desenhar({ original: true });
  const fosco = desenhar(), ligado = desenhar({ emissao: 0.8 });
  const angular = desenhar({ esfera: true }), curvo = desenhar({ esfera: true, curva: 0.72 });
  let diferentes = 0, silhueta = 0;
  for (let y = 0; y < largura; y++) for (let x = 0; x < largura; x++) {
    if (Math.abs(angular(x, y) - curvo(x, y)) > 2) diferentes++;
    if (Boolean(angular(x, y)) !== Boolean(curvo(x, y))) silhueta++;
  }
  render.dispose();
  return {
    base: base(48, 48), plano: base(48, 82) - base(48, 14),
    sombra: fosco(48, 82) - fosco(48, 14), luz: ligado(48, 48) - fosco(48, 48),
    diferentes, silhueta,
  };
}

for (const pack of ["escritorio-facetado", "estacao-orbital"]) {
  const nav = await abrirNavegador({ forma: "pequena", pack, caminho: "/?movimento=vivo", largura: 1280, altura: 800 });
  try {
    await nav.esperarPor("window.campus?.cena?.medidas().quadros > 0");
    const cor = await nav.avaliar("(" + pixels + ")()");
    assert.ok(cor.base > 25 && cor.base < 230 && !cor.plano && cor.sombra > 3 && cor.luz > 12, JSON.stringify(cor));
    assert.ok(cor.diferentes > 800 && !cor.silhueta, JSON.stringify(cor));
    await nav.esperarPor("campus.cena.medidas().pulsos >= 10 && campus.cena.medidas().cabos.niveis > 1");
    const m = await nav.avaliar("campus.cena.medidas()");
    assert.ok(m.faixasCriadas > 0 && m.faixasCriadas < m.pulsos / 2);
    assert.ok(m.reusosDeGente > m.malhasDeGente);
    await nav.avaliar('campus.cena.definirMovimento("parado")');
    await nav.esperarPor("campus.cena.medidas().cabos.acesos === 0");
    console.log("ok", pack, cor, { pulsos: m.pulsos, faixas: m.faixasCriadas, malhas: m.malhasDeGente, reusos: m.reusosDeGente });
  } finally {
    await nav.fechar();
  }
}
