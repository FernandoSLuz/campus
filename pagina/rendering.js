import * as THREE from "three";
import { currentResolution } from "./perfil.js";
import { radianceMap } from "./radiance.js";
import { createSurfaces } from "./surfaces.js";
import { createPost } from "./post.js";

// The world can be arbitrarily large. Bound screen-space storage by pixel
// count and keep only one sun map per view, fitted to the area in use.
export function renderBudget({ preference, software, light, pixels, floating, map }) {
  const detail = preference === "detail", economy = preference === "economy";
  const compact = (light || software) && !detail;
  const post = floating && !economy && pixels <= 5100000 &&
    (!software || detail || (!map && pixels <= 1050000) || (map && light && pixels <= 400000));
  return {
    post, temporalAA: post && (!software || detail) && pixels <= (light ? 950000 : 3100000),
    shadowSize: economy ? 0 : compact ? 768 : detail ? 2048 : 1536,
  };
}

// Opaque alpha is unused by the display. Mark the rigid player/ship for
// velocity reconstruction without a second geometry or velocity pass.
function tagSubject(root) {
  const seen = new Set();
  root?.traverse(({ material }) => {
    if (!material?.isMeshStandardMaterial || material.transparent || seen.has(material)) return;
    seen.add(material);
    const compile = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => key + "-subject";
    material.onBeforeCompile = (shader,renderer) => {
      compile.call(material,shader,renderer);
      shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>",
        "#include <opaque_fragment>\n gl_FragColor.a = 0.;");
    };
  });
}

export function createRendering(renderer, scene, { theme, mode, sun, profile, subject }) {
  const orbital = theme === "orbital", map = mode === "map", flight = mode === "flight";
  const direction = sun.position.clone().normalize();
  const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  const surfaces = createSurfaces({ theme, mode });
  const measured = new WeakSet();
  const center = new THREE.Vector3();
  const effects = { calls: 0, shadowCalls: 0, totalCalls: 0, passes: 0, taa: false, blur: false };
  let post, environment, shadowSize, dirty = true, shadowCalls = 0, shadowTriangles = 0;
  let floating;

  function restore() {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = flight ? 1.02 : orbital ? 1.18 : map ? .94 : .92;
    renderer.info.autoReset = false;
    floating = renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float");
    environment?.dispose();
    environment = null;
    if (floating) {
      // Prefilter once at setup, before frame accounting. The generator
      // and panorama are not needed again until a context restore.
      const panorama = radianceMap(theme, mode, direction, profile.software ? 256 : 512);
      const pmrem = new THREE.PMREMGenerator(renderer);
      try {
        environment = pmrem.fromEquirectangular(panorama);
      } finally {
        panorama.dispose();
        pmrem.dispose();
      }
    }
    scene.environment = environment?.texture ?? null;
    scene.environmentIntensity = flight ? .72 : orbital ? .56 : .42;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    dirty = true;
    shadowSize = undefined;
    post?.dispose();
    post = null;
  }
  restore();

  function prepare(root) {
    surfaces.prepare(root);
    if (flight) return;
    root.traverse((mesh) => {
      if (!mesh.isMesh || !mesh.material?.isMeshStandardMaterial || measured.has(mesh)) return;
      measured.add(mesh);
      mesh.receiveShadow = true;
      // The floor is a receiver, never a second occluding plane. Static
      // map batches have their back faces pruned by the isometric renderer.
      if (mesh.material.transparent || mesh.name === "terrain" || mesh.userData.copiaDeRecorte ||
          mesh.geometry.type === "PlaneGeometry" || (map && mesh.material.userData.comum)) return;
      mesh.castShadow = true;
      if (map) mesh.material.shadowSide = THREE.DoubleSide;
      const after = mesh.onAfterShadow;
      mesh.onAfterShadow = function (...args) {
        after.apply(this,args);
        shadowCalls = renderer.info.render.calls;
        shadowTriangles = renderer.info.render.triangles;
      };
    });
  }
  prepare(scene);
  tagSubject(subject);

  function shadows(size, focus, radius, moving) {
    if (flight) return;
    if (size !== shadowSize) {
      sun.shadow.dispose();
      sun.shadow.map = null;
      sun.castShadow = renderer.shadowMap.enabled = !!size;
      sun.shadow.mapSize.setScalar(size);
      shadowSize = size;
      dirty = true;
    }
    if (!size) return;
    const shadow = sun.shadow, camera = shadow.camera;
    const extent = Math.max(9, Math.ceil(radius));
    if (dirty || extent !== camera.right || center.distanceToSquared(focus) > 1) {
      center.copy(focus);
      const reach = extent * 2 + 40;
      sun.target.position.copy(center);
      sun.target.updateMatrixWorld();
      sun.position.copy(center).addScaledVector(direction,reach);
      Object.assign(camera, { left: -extent, right: extent, top: extent, bottom: -extent, near: .1, far: reach * 2 });
      camera.updateProjectionMatrix();
      shadow.normalBias = Math.min(.085, extent / size * 1.4);
      shadow.bias = -.00008;
      shadow.radius = map ? 1.8 : 2.4;
      shadow.intensity = orbital ? .79 : .91;
      renderer.shadowMap.needsUpdate = true;
      dirty = false;
    } else renderer.shadowMap.needsUpdate = moving && !map;
  }

  function render(camera, { now, moving, light, focus, radius, cockpit = false, motion }) {
    const { width,height } = renderer.domElement;
    const budget = renderBudget({ preference: currentResolution(), software: profile.software,
      light, pixels: width * height, floating, map });
    if (!map) renderer.info.reset();
    shadowCalls = shadowTriangles = 0;
    shadows(budget.shadowSize,focus,radius,moving);
    let result;
    if (budget.post) {
      post ??= createPost(renderer,{ mode, theme });
      result = post.render(scene,camera,{ now, moving, subject, cockpit, temporalAA: budget.temporalAA,
        blur: motion !== "parado" && !reduced?.matches });
    } else {
      post?.dispose();
      post = null;
      if (!renderer.autoClear) renderer.clear();
      renderer.render(scene,camera);
      result = { passes: 0, taa: false, blur: false };
    }
    const { calls,triangles } = renderer.info.render;
    Object.assign(effects,result,{ calls: calls - shadowCalls - result.passes, shadowCalls, totalCalls: calls,
      triangles: triangles - shadowTriangles - result.passes, totalTriangles: triangles, shadowSize: shadowSize ?? 0, hdr: !!environment });
    return effects;
  }
  return {
    prepare, render, effects, restore,
    invalidate() { dirty = true; post?.reset(); },
    patch(world,camera,clear) {
      if (post) post.patch(world,camera,clear);
      else {
        if (clear) renderer.clear();
        renderer.render(world,camera);
      }
    },
    flush() { post?.flush(); },
    dispose() {
      post?.dispose();
      surfaces.dispose();
      environment?.dispose();
      sun.shadow.dispose();
      scene.environment = null;
    },
  };
}
