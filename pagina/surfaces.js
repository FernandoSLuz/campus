import * as THREE from "three";

// One repeating RGBA8 map per finish. R/B store the two components of a
// normal slope, G the roughness multiplier and A the fine albedo variation.
// The packed channels share their footprint, mip chain and texture fetch.
const SIZE = 128;
const finishes = {
  stone: { scale: .67, depth: .26 },
  brushed: { scale: 1.15, depth: .18 },
  glass: { scale: .25, depth: .019 },
  tile: { scale: 1, depth: .42 },
};

function surfaceMap(kind, orbital) {
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  const relief = new Float32Array(SIZE * SIZE);
  const index = (x, y) => (x & (SIZE - 1)) + (y & (SIZE - 1)) * SIZE;
  const byte = (x) => Math.round(255 * Math.max(0, Math.min(1, x)));
  // Integer hash with a fixed seed so rebuilding a room never moves the grain.
  let seed = 0x2f49417;
  const random = () => {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    return (seed >>> 0) / 4294967296 - .5;
  };
  const tile = kind === "tile", glass = kind === "glass";
  const brushed = kind === "brushed" || (tile && orbital);
  for (let y = 0; y < SIZE; y++) {
    const line = random();
    for (let x = 0; x < SIZE; x++) {
      const i = index(x, y);
      const u = x * Math.PI * 2 / SIZE, v = y * Math.PI * 2 / SIZE;
      const wave = Math.sin(3 * v + 2 * Math.sin(u)) * Math.cos(2 * u - v);
      const grit = brushed ? line + .14 * random() + .13 * Math.cos(5 * u + 84 * v)
        : .68 * random() + .11 * Math.cos(21 * u + 15 * v + 4 * wave);
      // Four tile joints per repeat, registered to createFloorTexture.
      const joint = tile && (x % 32 === 0 || y % 32 === 0 || x % 32 === 31 || y % 32 === 31);
      relief[i] = glass ? .45 * wave : (tile ? .11 : .3) * grit + .06 * wave - (joint ? .42 : 0);
      pixels[4 * i + 1] = byte(glass ? .88 + .08 * wave : joint ? 1 : .82 + .27 * grit + .065 * wave);
      pixels[4 * i + 3] = byte(glass ? .5 : .5 + .43 * grit + .19 * wave - (joint ? .35 : 0));
    }
  }
  // Central differences cross the tile boundary as well.
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const k = 4 * index(x, y);
    pixels[k] = byte(.5 + relief[index(x - 1, y)] - relief[index(x + 1, y)]);
    pixels[k + 2] = byte(.5 + relief[index(x, y - 1)] - relief[index(x, y + 1)]);
  }
  const texture = new THREE.DataTexture(pixels, SIZE, SIZE);
  texture.name = `campus-${kind}`;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Most of Campus is batched before reaching the renderer. A triplanar
// projection avoids a new UV stream for every room, recut and moving limb.
// Scale follows the model in metres but translation and rotation keep the
// detail attached to the object. Soft weights avoid seams on round shapes.
const project = `
  vec3 w = vFinishN * vFinishN;
  w *= w;
  w /= max(dot(w, vec3(1.0)), 1e-6);
  vec4 xSample = texture2D(normalMap, vFinishP.zy);
  vec4 ySample = texture2D(normalMap, vFinishP.xz);
  vec4 zSample = texture2D(normalMap, vFinishP.xy);
  vec4 surface = w.x * xSample + w.y * ySample + w.z * zSample;
  vec3 slope = vec3(0., xSample.br * 2. - 1.) * w.x
             + vec3(ySample.r * 2. - 1., 0., ySample.b * 2. - 1.) * w.y
             + vec3(zSample.rb * 2. - 1., 0.) * w.z;
`;

function detail(shader, { kind, terrain, orbital, glazing }) {
  const tile = kind === "tile";
  // The tile plane has its own albedo UV transform. The terrain is a
  // horizontal plane without UVs. Both need just one lookup.
  if (!tile) {
    const varyings = "varying vec3 vFinishP, vFinishN;\n";
    shader.vertexShader = varyings + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vec3 extent = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
      vFinishP = position * extent * ${finishes[kind].scale.toFixed(3)};
      vFinishN = normal;
    `);
    shader.fragmentShader = varyings + shader.fragmentShader;
  }
  if (terrain) shader.fragmentShader = "float campusWater = 0., campusSky = 0.;\n" + shader.fragmentShader;

  const plane = tile ? "vMapUv" : "vFinishP.xz";
  const sample = tile || terrain ? `
      vec4 surface = texture2D(normalMap, ${plane});
      vec3 slope = vec3(surface.r * 2. - 1., 0., (surface.b * 2. - 1.) * ${tile ? "-1." : "1."});
    ` : project;
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <roughnessmap_fragment>", `
      ${sample}
      float roughnessFactor = roughness * surface.g;
      ${terrain && orbital ? "vec3 skyColor = diffuseColor.rgb;" : ""}
      diffuseColor.rgb *= .91 + .18 * surface.a;
      ${terrain ? "roughnessFactor = mix(roughnessFactor, .14, campusWater);" : ""}
    `)
    .replace("#include <normal_fragment_maps>", `
      normal = normalize(normal + faceDirection * normalMatrix * slope * normalScale.x
        / max(1e-5, length(normalMatrix * ${tile ? "vec3(0., 1., 0.)" : "vFinishN"})));
    `);
  if (glazing) {
    // Thin panes transmit the scene already drawn behind them. Only tint
    // the diffuse layer: ordinary alpha blending would attenuate the
    // reflected light a second time after the dielectric Fresnel term.
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      float tint = diffuseColor.a;
      float grazing = 1. - clamp(dot(normal, geometryViewDir), 0., 1.);
      diffuseColor.a = mix(tint, 1., pow(grazing, 5.));
      outgoingLight = (tint * totalDiffuse + totalSpecular + totalEmissiveRadiance) / max(.001, diffuseColor.a);
      #include <opaque_fragment>
    `);
  }
  if (terrain && orbital) {
    // The deck and the distant space backdrop share one material. Outside
    // the deck, keep the authored sky independent of all lights and shadows.
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
      outgoingLight = mix(outgoingLight, skyColor, campusSky);
      #include <opaque_fragment>
    `);
  }
}

function pbr(source) {
  if (source.isMeshStandardMaterial) return source.clone();
  const mat = new THREE.MeshStandardMaterial();
  THREE.Material.prototype.copy.call(mat, source);
  mat.color.copy(source.color);
  if (source.emissive) mat.emissive.copy(source.emissive);
  for (const key of ["map", "alphaMap", "aoMap", "lightMap", "emissiveMap", "emissiveIntensity", "fog", "flatShading"]) {
    if (source[key] !== undefined) mat[key] = source[key];
  }
  return mat;
}

export function createSurfaces({ theme, mode }) {
  const orbital = theme === "orbital";
  const maps = new Map(), replacements = new WeakMap(), common = new Set();

  function prepareMaterial(source, mesh) {
    if (!source) return source;
    if (replacements.has(source)) return replacements.get(source);
    const terrain = mesh.name === "terrain" && source.isMeshBasicMaterial && source.defines?.CAMPUS !== undefined;
    if (terrain && orbital && source.defines.CAMPUS) return source; // only sky in the orbital overview
    if (mesh.name === "arch-lit" && source.isMeshBasicMaterial && !source.map) {
      const lamps = source.clone();
      lamps.color.multiplyScalar(orbital ? 2.3 : 1.75);
      replacements.set(source, lamps);
      replacements.set(lamps, lamps);
      return lamps;
    }
    if (mesh.name === "architectural-signage-atlas" && source.isMeshBasicMaterial) {
      const sign = source.clone();
      sign.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>",
          "#include <opaque_fragment>\n gl_FragColor.a = .625;");
      };
      replacements.set(source,sign);
      replacements.set(sign,sign);
      return sign;
    }
    // Never relight labels, HUD, halos, plasma, authored shaders or shadows.
    if (!terrain && !source.isMeshStandardMaterial && !source.isMeshLambertMaterial) return source;
    if (source.normalMap || source.roughnessMap || source.bumpMap) return source;
    const mat = pbr(source);
    Object.assign(mat.defines, source.defines);
    const glazing = mesh.name === "arch-glass";
    if (terrain) {
      if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals();
      mat.defines.CAMPUS_SURFACE = 1;
      mat.metalness = orbital ? .3 : 0;
      mat.roughness = orbital ? .55 : .91;
    } else if (source.isMeshLambertMaterial) {
      const metal = mode === "flight";
      mat.metalness = metal ? .54 : orbital ? .24 : .045;
      mat.roughness = metal ? .46 : orbital ? .58 : .79;
    } else if (glazing) {
      mat.metalness = 0;
      mat.roughness = .105;
    } else if (mesh.name === "arch-metal") {
      mat.metalness = .72;
    }
    const kind = mat.map && mesh.geometry.type === "PlaneGeometry" ? "tile"
      : mat.roughness <= .17 ? "glass" : mat.metalness >= .29 ? "brushed" : "stone";
    if (!maps.has(kind)) maps.set(kind, surfaceMap(kind, orbital));
    mat.normalMap = mat.roughnessMap = maps.get(kind);
    mat.normalMapType = THREE.ObjectSpaceNormalMap;
    mat.normalScale.setScalar(finishes[kind].depth);
    const key = source.customProgramCacheKey();
    const group = terrain ? theme : glazing ? "pane" : "solid";
    mat.customProgramCacheKey = () => `campus-${kind}-${group}-${key}`;
    mat.onBeforeCompile = (shader, renderer) => {
      source.onBeforeCompile(shader, renderer);
      detail(shader, { kind, terrain, orbital, glazing });
    };
    replacements.set(source, mat);
    replacements.set(mat, mat);
    if (mat.userData.comum) common.add(mat);
    return mat;
  }

  function visit(mesh) {
    if (!mesh.isMesh) return;
    if (Array.isArray(mesh.material)) {
      const materials = mesh.material.map((mat) => prepareMaterial(mat, mesh));
      if (materials.some((mat, i) => mat !== mesh.material[i])) mesh.material = materials;
    } else mesh.material = prepareMaterial(mesh.material, mesh);
  }

  return {
    prepare(root) { root.traverse(visit); },
    dispose() {
      // Rooms own their materials. Shared actor material and procedural
      // maps survive room rebuilds and belong to this renderer alone.
      for (const mat of common) mat.dispose();
      for (const texture of maps.values()) texture.dispose();
      common.clear();
      maps.clear();
    },
  };
}
