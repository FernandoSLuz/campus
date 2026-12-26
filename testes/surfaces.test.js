import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import * as kit from "../pacotes/base/kit.js";
import { prepararCorrente } from "../pacotes/base/corrente.js";
import { terreno } from "../pacotes/base/terreno.js";
import { createShip } from "../pagina/flight-ship.js";
import { fatiar } from "../pagina/juntar.js";
import { createArchBuilder } from "../pagina/play-world-art.js";
import { createSurfaces } from "../pagina/surfaces.js";

function shaderFor(material) {
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
  const shader = { vertexShader, fragmentShader, uniforms: {} };
  material.onBeforeCompile(shader);
  return shader;
}

test("rebuilding rooms shares filtered surface data and leaves signs and contact decals untouched", () => {
  const surfaces = createSurfaces({ theme: "studio", mode: "explore" });
  const arch = createArchBuilder("studio");
  arch.box(0, 1, 0, 1, 1, 1, arch.p.wall);
  arch.metal(1, 1, 0, 1, 1, 1);
  arch.glass(2, 1, 0, 1, 1, 1);
  arch.lit(3, 1, 0, 1, 1, 1);
  arch.shadow(0, 0, 0, 1, 1);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ map: new THREE.Texture() }));
  const floor = arch.tiledFloor(0, 0, 0, 4, 4);
  floor.material.map = new THREE.Texture(); // the builder runs here without a DOM
  const root = arch.finish([sign, floor]);
  const contact = root.getObjectByName("contact-shadows"), matte = root.getObjectByName("arch-matte");
  const glass = root.getObjectByName("arch-glass"), metal = root.getObjectByName("arch-metal");
  const count = root.children.length, ink = sign.material, shade = contact.material;
  const points = matte.geometry.attributes.position, colors = matte.geometry.attributes.color;
  surfaces.prepare(root);
  const material = matte.material;
  const inserted = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  root.add(inserted);
  surfaces.prepare(root);
  assert.equal(root.children.length, count + 1);
  assert.equal(matte.material, material);
  assert.equal(matte.geometry.attributes.position, points);
  assert.equal(matte.geometry.attributes.color, colors);
  assert.equal(matte.geometry.attributes.uv, undefined);
  assert.equal(contact.material, shade);
  assert.equal(sign.material, ink);
  assert.equal(inserted.material.normalMap, material.normalMap);
  assert.ok(metal.material.metalness > material.metalness);
  assert.ok(glass.material.transparent && !glass.material.depthWrite);
  assert.match(shaderFor(glass.material).fragmentShader, /tint \* totalDiffuse \+ totalSpecular/);
  assert.match(shaderFor(floor.material).fragmentShader, /texture2D\(normalMap, vMapUv\)/);
  const maps = new Set([matte, metal, glass, floor].map(({ material }) => material.normalMap));
  assert.equal(maps.size, 4);
  let released = 0;
  for (const map of maps) {
    assert.equal(map.wrapS, THREE.RepeatWrapping);
    assert.equal(map.wrapT, THREE.RepeatWrapping);
    assert.ok(map.generateMipmaps && map.minFilter === THREE.LinearMipmapLinearFilter);
    assert.equal(map.colorSpace, THREE.NoColorSpace);
    const { data } = map.image;
    for (let channel = 0; channel < 3; channel++)
      assert.ok(data.some((b, i) => i % 4 === channel && b !== data[channel]), "nonconstant slopes and roughness");
    map.addEventListener("dispose", () => released++);
  }
  surfaces.dispose();
  assert.equal(released, maps.size);
});

test("the map keeps its brush shading, animated cable channel and partial redraw copies", () => {
  const surfaces = createSurfaces({ theme: "orbital", mode: "map" });
  const brush = kit.pincel().caixa({ l: 1, a: 1, p: 1, cor: "#5bafe0" });
  const wire = brush.malha(), actor = brush.malha();
  prepararCorrente(wire, []);
  actor.material.userData.comum = true;
  const source = actor.material, root = new THREE.Group().add(wire, actor);
  fatiar(root, { minimo: 0 });
  const copy = wire.userData.recortavel.copia;
  surfaces.prepare(root);
  assert.ok(actor.material.isMeshStandardMaterial && actor.material.userData.comum);
  assert.ok(source.isMeshLambertMaterial && !source.normalMap);
  assert.equal(wire.material, copy.material);
  assert.equal(wire.geometry.attributes.canal, copy.geometry.attributes.canal);
  const shader = shaderFor(wire.material);
  assert.match(shader.vertexShader, /vAcabamento = acabamento/);
  assert.match(shader.fragmentShader, /vCanal\.z/);
  assert.match(shader.fragmentShader, /roughness \* surface\.g/);
  assert.notEqual(wire.material.customProgramCacheKey(), actor.material.customProgramCacheKey());
  let disposed = 0;
  actor.material.addEventListener("dispose", () => disposed++);
  surfaces.dispose();
  assert.equal(disposed, 1);
});

test("authored ground uses a single physical layer while an orbital sky stays unlit", () => {
  const surfaces = createSurfaces({ theme: "orbital", mode: "map" });
  const root = new THREE.Group();
  const add = (campus) => terreno(kit, root, {
    campus, area: { x0: -3, x1: 3, z0: -4, z1: 4 }, cores: { rock: "#ccc" },
    superficie: "vec3 pintar(vec2 p, float px) { return rock; }",
  });
  const ground = add(false), sky = add(true);
  surfaces.prepare(root);
  assert.ok(sky.material.isMeshBasicMaterial);
  assert.ok(ground.material.isMeshStandardMaterial);
  assert.equal(ground.material.defines.CAMPUS, 0);
  assert.equal(ground.geometry.attributes.normal.getY(0), 1);
  const shader = shaderFor(ground.material);
  assert.match(shader.fragmentShader, /pintar\(mapa/);
  assert.ok(shader.uniforms.rock.value.isColor);
  surfaces.dispose();
});

test("both physical ship batches share the wing animation and keep the exhaust shader", () => {
  const ship = createShip({ theme: "orbital" });
  const surfaces = createSurfaces({ theme: "orbital", mode: "flight" });
  const [skin, canopy, jets] = ship.root.children[0].children;
  const exhaust = jets.material;
  surfaces.prepare(ship.root);
  const a = shaderFor(skin.material), b = shaderFor(canopy.material);
  assert.ok(skin.material.isMeshStandardMaterial && canopy.material.isMeshStandardMaterial);
  assert.notEqual(skin.material.roughnessMap, canopy.material.roughnessMap);
  assert.equal(jets.material, exhaust);
  assert.equal(a.uniforms.sweep, b.uniforms.sweep);
  ship.animate({ time: 1, dt: 1, throttle: .8, boost: true });
  assert.equal(a.uniforms.sweep.value, 1);
  assert.match(a.vertexShader, /transformed.z \+= wingSpan/);
  assert.match(b.fragmentShader, /totalEmissiveRadiance \+= diffuseColor/);
  surfaces.dispose();
});
