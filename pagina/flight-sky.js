import * as THREE from "three";

const fullscreen = `varying vec2 coords;
  void main(){coords=uv; gl_Position=vec4(position.xy,1.,1.);}`;

// Bake four repeatable octaves of noise into one compact GPU texture once per context.
// Shared by the 3D volumetric skybox, multi-layer planets, clouds, rings and moons.
function bake(renderer, field) {
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader: fullscreen,
    fragmentShader: `
      varying vec2 coords;
      vec4 hash(vec2 p){
        vec4 h=fract(p.xxyy*vec4(.1031,.103,.0973,.1099));
        h+=dot(h,h.wzxy+33.33);
        return fract((h.xxyz+h.yzzw)*h.zywx);
      }
      vec4 layer(vec2 p,float span){
        vec2 q=p*span;
        vec2 f=fract(q);
        f=f*f*(3.-2.*f);
        vec2 a=floor(q), b=mod(a+1.,span);
        return mix(mix(hash(a),hash(vec2(b.x,a.y)),f.x),
                   mix(hash(vec2(a.x,b.y)),hash(b),f.x),f.y);
      }
      void main(){
        vec2 p=coords;
        vec4 coarse=layer(p,6.)*.57+layer(p,12.)*.29+layer(p,24.)*.14;
        vec4 detail=layer(p,48.)*.46+layer(p,96.)*.29+layer(p,192.)*.16+layer(p,384.)*.09;
        gl_FragColor=vec4(coarse.xy*.79+detail.xy*.21,detail.z,hash(gl_FragCoord.xy).w);
      }`,
  }));
  quad.frustumCulled = false;
  const previous = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(field);
    renderer.render(quad, new THREE.Camera());
  } finally {
    renderer.setRenderTarget(previous);
    quad.geometry.dispose();
    quad.material.dispose();
  }
}

// Keep the sun beside the planet on the initial approach.
export const SUN_DIR = new THREE.Vector3(-0.48, 0.25, -0.84).normalize();

const skySphereVertex = `varying vec3 dir;
  void main(){
    dir = normalize(position);
    gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww;
  }`;

// Full 3D Spherical Volumetric Milky Way, Multi-Color Ionized Nebula, Twinkling
// Star Clusters, and Blazing Solar Corona with Anamorphic Lens Flare.
const skySphereFragment = `
  uniform sampler2D field;
  uniform float warm, time;
  uniform vec3 sunDir;
  varying vec3 dir;

  float hash3(vec3 p) {
    p = fract(p * vec3(443.8975, 397.2973, 491.1871));
    p += dot(p, p.yxz + 19.19);
    return fract((p.x + p.y) * p.z);
  }

  vec2 sphereUV(vec3 d) {
    return vec2(atan(d.z, d.x) / 6.2831853 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.1415926 + 0.5);
  }

  void main() {
    vec3 d = normalize(dir);
    // Tilt galactic plane for sweeping diagonal drama across Chase, Cockpit & Star Map views!
    vec3 g = normalize(vec3(d.x * 0.82 - d.y * 0.42 + d.z * 0.38, d.x * 0.42 + d.y * 0.72 - d.z * 0.55, d.z * 0.74 + d.y * 0.55));
    vec2 uv = sphereUV(g);
    vec2 p = vec2(uv.x * 2.0, uv.y);

    vec4 warp = texture2D(field, p * 0.9 + vec2(0.17, 0.29));
    vec4 f = texture2D(field, p * 1.45 + 0.14 * warp.xy + vec2(0.31, 0.08));
    vec4 h = texture2D(field, vec2(p.x * 2.2, p.y * 3.8) + 0.22 * f.yx);
    vec4 flecks = texture2D(field, p * 4.4 + 0.12 * h.xy);

    float band = exp(-4.8 * abs(g.y + 0.18 * (warp.x - 0.5) + 0.11 * (f.y - 0.5)));
    float core = exp(-12.5 * abs(g.y + 0.04 + 0.12 * (h.x - 0.5)));
    float dust = f.r * 0.62 + h.g * 0.38 + flecks.b * 0.16;
    float rift = 1.0 - smoothstep(0.37, 0.66, h.x + 0.22 * (f.b - 0.5));

    // Sapphire and teal gas with warm dust near the star.
    vec3 deepSpace = mix(vec3(0.008, 0.015, 0.038), vec3(0.016, 0.012, 0.032), warm);
    vec3 coolGas = mix(vec3(0.055, 0.24, 0.44), vec3(0.28, 0.11, 0.24), warm);
    vec3 hotGas = mix(vec3(0.56, 0.27, 0.19), vec3(0.95, 0.46, 0.14), warm);
    vec3 cyanIon = mix(vec3(0.08, 0.46, 0.58), vec3(0.45, 0.26, 0.52), warm);

    vec3 nebula = mix(coolGas, hotGas, smoothstep(0.32, 0.78, warp.x + 0.2 * f.b));
    nebula = mix(nebula, cyanIon, smoothstep(0.52, 0.85, h.y) * 0.55);

    vec3 col = deepSpace + 0.065 * coolGas * (0.35 + warp.x);
    float veil = (band * 0.88 + core * 0.92) * smoothstep(0.24, 0.94, dust);
    col += nebula * (veil * 0.92 + 0.18 * flecks.b * band) * (1.0 - 0.86 * rift);
    col += vec3(0.12, 0.22, 0.36) * smoothstep(0.42, 0.88, f.g) * band * 0.65;
    col += vec3(0.20, 0.24, 0.34) * smoothstep(0.66, 0.84, dust) * core * 0.85;

    // Leave enough range for the sun, stars and emissive wakes after ACES.
    col = pow(col, vec3(1.63)) * vec3(.74, .84, 1.02);

    // Two layers of crisp procedural spherical stars (zero grid artifacts)
    for (int layer = 0; layer < 2; layer++) {
      float scale = layer == 0 ? 155.0 : 310.0;
      vec3 cell = floor(d * scale);
      vec3 local = fract(d * scale) - 0.5;
      float rnd = hash3(cell + float(layer) * 41.7);
      if (rnd > (layer == 0 ? 0.986 : 0.991)) {
        float jitterX = hash3(cell + 13.1) - 0.5;
        float jitterY = hash3(cell + 29.7) - 0.5;
        float jitterZ = hash3(cell + 71.3) - 0.5;
        float dist = length(local - vec3(jitterX, jitterY, jitterZ) * 0.55);
        float twinkle = 0.82 + 0.18 * sin(time * (1.8 + rnd * 5.0) + rnd * 90.0);
        float mag = (1.0 - smoothstep(0.02, 0.38, dist)) * twinkle;
        vec3 starCol = mix(vec3(0.68, 0.86, 1.0), vec3(1.0, 0.84, 0.62), step(0.65, hash3(cell + 97.0)));
        col += starCol * mag * (layer == 0 ? 1.45 : 0.72);
      }
    }

    // Blazing Primary Star + Volumetric Corona + Horizontal Anamorphic Sci-Fi Flare
    vec3 sDir = normalize(sunDir);
    float sDot = max(0.0, dot(d, sDir));
    float ang = acos(clamp(dot(d, sDir), -1.0, 1.0));
    vec3 sunRight = normalize(cross(vec3(0.0, 1.0, 0.0), sDir));
    vec3 sunUp = cross(sDir, sunRight);
    vec2 sunPlane = vec2(dot(d - sDir * sDot, sunRight), dot(d - sDir * sDot, sunUp));

    vec3 sunTint = mix(vec3(0.68, 0.88, 1.0), vec3(1.0, 0.74, 0.44), warm);
    float corona = 0.0028 / (ang * ang + 0.0024) + 0.16 * exp(-ang * 4.5);
    float anamorphic = exp(-abs(sunPlane.y) * 185.0) * exp(-abs(sunPlane.x) * 4.2) * smoothstep(0.5, 0.96, sDot);
    float secondaryFlare = exp(-abs(sunPlane.y) * 65.0) * exp(-abs(sunPlane.x) * 1.9) * smoothstep(0.6, 0.98, sDot);
    float rays = pow(abs(cos(atan(sunPlane.y, sunPlane.x) * 3.0 + 0.25)), 22.0) * exp(-ang * 14.0) * smoothstep(0.65, 0.99, sDot);

    col += sunTint * (corona * 0.78 + anamorphic * 1.15 + secondaryFlare * 0.22 + rays * 0.48);
    col += vec3(1.0, 0.96, 0.90) * (1.85 * exp(-ang * 56.0) + (1.0 - smoothstep(0.011, 0.022, ang)) * 1.6);

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// 3D Parallax Space Dust & Afterburner Quantum Warp Streaks surrounding the ship!
function createSpaceDust(theme) {
  const count = 260;
  const positions = new Float32Array(count * 6); // 2 vertices per streak segment
  const seeds = new Float32Array(count * 6);
  let s = 42197;
  const rand = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < count; i++) {
    const px = (rand() - 0.5) * 36;
    const py = (rand() - 0.5) * 20;
    const pz = (rand() - 0.5) * 36;
    const bright = 0.35 + 0.65 * rand();
    // vertex 0 = head (t=0), vertex 1 = tail (t=1)
    positions.set([px, py, pz, px, py, pz], i * 6);
    seeds.set([bright, 0, rand(), bright, 1, rand()], i * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aMeta", new THREE.BufferAttribute(seeds, 3));

  const anchor = { value: new THREE.Vector3() };
  const vel = { value: new THREE.Vector3(0, 0, -1) };
  const boost = { value: 0 };
  const warm = { value: Number(theme === "studio") };

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { anchor, vel, boost, warm },
    vertexShader: `
      attribute vec3 aMeta;
      uniform vec3 anchor, vel;
      uniform float boost;
      varying float vAlpha, vTint, vTail;
      void main() {
        vec3 box = vec3(36.0, 20.0, 36.0);
        vec3 rel = mod(position - anchor + box * 0.5, box) - box * 0.5;
        vec3 worldPos = anchor + rel;
        float speed = length(vel);
        vec3 stretch = speed > 0.15 ? -vel * (0.045 + boost * 0.085) * aMeta.y : vec3(0.0, 0.0, 0.06 * aMeta.y);
        worldPos += stretch;
        float edge = 1.0 - smoothstep(11.0, 17.5, length(rel));
        vAlpha = aMeta.x * edge * (0.24 + min(0.76, speed * 0.04 + boost * 0.45));
        vTint = aMeta.z;
        vTail = aMeta.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }`,
    fragmentShader: `
      uniform float warm;
      varying float vAlpha, vTint, vTail;
      void main() {
        vec3 c1 = mix(vec3(0.55, 0.88, 1.0), vec3(1.0, 0.80, 0.52), warm);
        vec3 c2 = vec3(0.95, 0.98, 1.0);
        vec3 col = mix(c1, c2, step(0.55, vTint));
        gl_FragColor = vec4(col, vAlpha * (1.0 - vTail * 0.85));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.renderOrder = 4;
  return {
    mesh: lines,
    update(pos, velocity, isBoosting) {
      anchor.value.copy(pos);
      vel.value.copy(velocity);
      boost.value = isBoosting ? 1 : 0;
    },
  };
}

export function sky(renderer, scene, theme) {
  const lookup = new THREE.WebGLRenderTarget(512, 512, {
    depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true,
  });
  let ready = false;
  const field = { value: lookup.texture };
  const time = { value: 0 };

  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(240, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { field, warm: { value: Number(theme === "studio") }, time, sunDir: { value: SUN_DIR } },
      vertexShader: skySphereVertex,
      fragmentShader: skySphereFragment,
    }),
  );
  sphere.frustumCulled = false;
  // Shade the nebula only beyond solid planets, the hull and the cockpit.
  // The sky stays opaque and at far depth so additive effects follow it.
  sphere.renderOrder = 100;

  const dust = createSpaceDust(theme);
  scene.add(sphere, dust.mesh);

  return {
    field,
    invalidate() { ready = false; },
    dispose() {
      lookup.dispose();
      sphere.geometry.dispose();
      sphere.material.dispose();
      dust.mesh.geometry.dispose();
      dust.mesh.material.dispose();
    },
    position(camPos, velocity, isBoosting, elapsed, overview) {
      if (!ready) { bake(renderer, lookup); ready = true; }
      time.value = elapsed;
      sphere.position.copy(camPos);
      dust.mesh.visible = !overview;
      if (!overview) dust.update(camPos, velocity, isBoosting);
    },
  };
}

// The globe and the outer atmosphere share one sphere.
const globeVertex = `varying vec3 n, sight;
  attribute vec3 water, rock, shelf;
  attribute vec2 identity;
  varying vec3 ocean, land, fringe;
  varying float seed, frozen;
  void main(){
    n = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
    ocean = water; land = rock; fringe = shelf;
    seed = identity.x; frozen = identity.y;
    sight = isOrthographic ? vec3(0.0, 0.7784, 0.6272) : cameraPosition - wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

const globeShader = `
  varying vec3 n, sight;
  uniform sampler2D field;
  varying float seed, frozen;
  varying vec3 ocean, land, fringe;
  uniform float warm, time;
  uniform vec3 sunDir;

  // Blend the three dominant projections across the entire sphere.
  vec4 triplanar(vec3 p, float scale, vec2 off) {
    vec3 w = pow(abs(p), vec3(4.0));
    w /= max(0.0001, w.x + w.y + w.z);
    vec4 x = texture2D(field, p.yz * scale + off);
    vec4 y = texture2D(field, p.xz * scale + off + vec2(0.17, 0.43));
    vec4 z = texture2D(field, p.xy * scale + off + vec2(0.61, 0.23));
    return x * w.x + y * w.y + z * w.z;
  }

  void main() {
    vec3 p = normalize(n);
    vec3 eye = normalize(sight);
    vec3 sun = normalize(sunDir);
    float face = clamp(dot(p, eye), 0.0, 1.0);
    float day = dot(p, sun);
    float lit = smoothstep(-0.15, 0.62, day);

    vec2 off = vec2(seed, seed * 1.37);
    vec4 a = triplanar(p, 0.48, off);
    vec4 b = triplanar(p + 0.091 * a.rgg, 1.32, off);
    // Blend high-frequency terrain into view by distance to avoid a sudden
    // relief and cloud pop during an approach.
    float detail = 1.0 - smoothstep(10., 68., length(sight));
    // Use a fixed height field. Changing the blend with range moved whole
    // coastlines and city lights while the camera approached the planet.
    vec4 c = triplanar(p + 0.051 * b.grg, 3.85, off);

    float h = a.r * 0.56 + b.g * 0.30 + c.b * 0.14;
    float edge = clamp(fwidth(h) * .46, .0115, .049);
    float coast = smoothstep(.5035 - edge, .5035 + edge, h);
    float ice = smoothstep(0.83, 1.04, abs(p.y) + 0.18 * b.y);

    // Differentiate the continuous terrain, never the hard coast mask.
    // Resolve its gradient in the tangent plane so mountains keep their
    // sunward side when the view rotates or approaches the surface.
    vec3 dx = dFdx(p), dy = dFdy(p);
    vec3 tx = cross(dy, p), ty = cross(p, dx);
    float det = dot(dx, tx);
    vec3 grad = (dFdx(h) * tx + dFdy(h) * ty) * sign(det) / max(abs(det), 1e-8);
    vec3 ridge = normalize(p - grad * (.018 / (1. + .042 * length(grad))));
    float relief = clamp(dot(ridge - p, sun), -.15, .15) * coast * (1. - ice);
    float bumpLit = lit * (1. + relief * smoothstep(.04, .48, face) * (.18 + .82 * detail));

    vec3 shallow = mix(ocean, fringe, smoothstep(0.38, 0.51, h) * 0.72);
    vec3 terrain = mix(land * 0.48, land * 1.32, clamp(b.y * 0.55 + c.x * 0.45, 0.0, 1.0));
    terrain += 0.34 * smoothstep(0.62, 0.85, h + 0.12 * c.r);
    vec3 base = mix(shallow, terrain, coast);
    base = mix(base, vec3(0.84, 0.91, 0.97), ice);

    // Offset the cloud shadows toward the sun in the same surface pass.
    float cAng = time * 0.015;
    vec3 pCloud = vec3(p.x * cos(cAng) - p.z * sin(cAng), p.y, p.x * sin(cAng) + p.z * cos(cAng));
    vec4 cSwirl = triplanar(pCloud, 0.72, off + vec2(0.4, 0.1));
    vec4 cWisp = triplanar(pCloud + .093 * cSwirl.grg, 1.95, off + vec2(0.2, 0.5));
    float cDensity = cSwirl.r * 0.58 + mix(.5, cWisp.g, .25 + detail * .75) * 0.42;
    float cover = smoothstep(0.52, 0.735, cDensity) * (1.0 - frozen * 0.82);
    float cShadow = triplanar(pCloud - sun * 0.025, 0.72, off + vec2(0.4, 0.1)).r;
    base *= 1.0 - 0.38 * smoothstep(0.50, 0.72, cShadow) * (1.0 - frozen * 0.8);

    // Specular reflection from open water.
    vec3 halfVec = normalize(sun + eye);
    float spec = pow(max(0.0, dot(halfVec, p)), 64.0) * (1.0 - coast) * (1.0 - ice);
    vec3 col = base * (0.061 + 1.28 * bumpLit) + vec3(0.88, 0.95, 1.0) * spec * 1.2 * lit;

    // A soft blue companion illuminates the shadowed hemisphere. Keep
    // the relief visible on approach while the primary casts the rim.
    float fill = smoothstep(-.18, .94, dot(p, normalize(vec3(-.81, .59, .46))));
    vec3 fillColor = vec3(.10, .21, .32) * fill * (1. - lit);
    col += base * fillColor;

    // The thin twilight band warms the tops of clouds.
    float twilight = exp(-abs(day + 0.03) * 14.0);
    vec3 cloudCol = mix(vec3(0.04, 0.07, 0.14), vec3(0.96, 0.98, 1.0), lit) + vec3(0.85, 0.36, 0.14) * twilight * 0.65;
    col = mix(col, cloudCol + fillColor * .64, cover * .84);

    // Night lights cluster along coasts.
    float cityMask = smoothstep(0.42, 0.72, b.r * 0.6 + c.x * 0.4) * coast * (1.0 - ice) * (1.0 - smoothstep(0.015, 0.085, abs(h - 0.53)));
    float citySpark = smoothstep(0.55, 0.84, triplanar(p, 11.5, off).a);
    float nightFactor = (1.0 - lit) * (1.0 - cover * 0.78);
    col += vec3(1.0, 0.66, 0.24) * (.19 * cityMask + 4.5 * cityMask * citySpark) * nightFactor;

    // Faint auroral curtains are confined to polar latitudes at night.
    float pole = abs(p.y + .08 * sin(p.x * 7.0 + p.z * 3.0));
    float ribbon = exp(-72.0 * abs(pole - .82 - .034 * (c.b - .5)));
    float curtain = .28 + .72 * smoothstep(.28, .74, b.a + .09 * sin(34.0 * p.x + time * .08));
    col += mix(vec3(.09, .76, .61), vec3(.69, .30, .14), warm) * ribbon * curtain * nightFactor * .57;

    // Light scattered along the terminator.
    col += vec3(0.59, 0.245, 0.092) * twilight * (0.38 + 0.28 * (1.0 - face));

    // Inner atmospheric Fresnel scattering rim
    float rim = pow(1.0 - face, 3.2);
    float sharpRim = pow(1.0 - face, 10.0);
    vec3 atmoCol = mix(vec3(0.02, 0.55, 1.0), vec3(1.0, 0.48, 0.18), warm);
    float dayEdge = smoothstep(-0.55, 0.85, day);
    col += atmoCol * (0.22 + 1.18 * dayEdge) * rim + vec3(0.06, 0.89, 1.0) * sharpRim * dayEdge * 0.58;
    col += vec3(0.004, 0.012, 0.026) * (1.0 - lit);

    // Offline worlds turn desaturated lunar slate
    col = mix(col, vec3(dot(col, vec3(0.26, 0.61, 0.13))) * 0.72, frozen * 0.88);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Each sector has its own ocean, land and coastal shelf colours.
const biomes = [
  [0x04244d, 0x4b7d5e, 0x35c9d4], // Terran sapphire & emerald
  [0x4e1c17, 0xd87c44, 0xffbe66], // Hurston copper canyon
  [0x103b66, 0x8cc2e8, 0xe4f2ff], // microTech glacial cyan
  [0x281754, 0xc27fa2, 0xdf6dc4], // Crusader violet storm
];

// Position, palette and state vary per instance. Two draws cover the whole
// chart, including the atmospheric shell of each world.
export function createPlanets(planets, theme, field, timeUniform = { value: 0 }) {
  const root = new THREE.Group();
  if (!planets.length) return root;
  const warm = Number(theme === "studio");
  const geo = new THREE.SphereGeometry(1, 56, 36);
  const identity = new THREE.InstancedBufferAttribute(new Float32Array(planets.length * 2), 2);
  const water = new THREE.InstancedBufferAttribute(new Float32Array(planets.length * 3), 3);
  const rock = new THREE.InstancedBufferAttribute(new Float32Array(planets.length * 3), 3);
  const shelf = new THREE.InstancedBufferAttribute(new Float32Array(planets.length * 3), 3);
  for (const [key, value] of Object.entries({ water, rock, shelf, identity })) geo.setAttribute(key, value);
  const uniforms = { field, warm: { value: warm }, time: timeUniform, sunDir: { value: SUN_DIR } };
  const earth = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
    uniforms, vertexShader: globeVertex, fragmentShader: globeShader,
  }), planets.length);
  const aura = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    uniforms, vertexShader: globeVertex,
    fragmentShader: `varying vec3 n, sight; uniform float warm; varying float frozen; uniform vec3 sunDir;
      void main(){
        vec3 p = normalize(n);
        float facing = dot(p, normalize(sight));
        float day = smoothstep(-0.52, 0.92, dot(p, normalize(sunDir)));
        float rim = pow(clamp(-facing * 1.78, 0.0, 1.0), 5.2);
        vec3 tint = mix(vec3(0.035, 0.62, 1.0), vec3(1.0, 0.48, 0.16), warm);
        tint = mix(tint, vec3(0.45, 0.52, 0.65), frozen * 0.75);
        gl_FragColor = vec4(tint * (0.22 + 1.35 * day), rim * (0.35 + 0.65 * day));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), planets.length);
  const matrix = new THREE.Matrix4(), color = new THREE.Color();
  planets.forEach((planet, i) => {
    const { x, y, z, radius: r } = planet;
    const index = planet.index ?? i;
    identity.setXY(i, .784 + index * .349, Number(!!planet.offline));
    const palette = biomes[(index + warm) % biomes.length];
    for (const [j, channel] of [water, rock, shelf].entries()) {
      color.setHex(palette[j]).convertLinearToSRGB().toArray(channel.array, i * 3);
    }
    earth.setMatrixAt(i, matrix.makeScale(r, r, r).setPosition(x, y, z));
    const air = r * 1.19;
    aura.setMatrixAt(i, matrix.makeScale(air, air, air).setPosition(x, y, z));
  });
  earth.name = "planet-surfaces";
  aura.name = "planet-atmospheres";
  aura.renderOrder = 2;
  root.add(earth, aura);
  return root;
}

/** Glowing curved hyperspace jump-lanes connecting planets in the Star Map view. */
export function createJumpLanes(planets, theme) {
  const group = new THREE.Group();
  if (planets.length < 2) return group;
  const home = planets[0];
  const warm = theme === "studio";
  for (let i = 1; i < planets.length; i++) {
    const target = planets[i];
    const start = new THREE.Vector3(home.x, home.y, home.z);
    const end = new THREE.Vector3(target.x, target.y, target.z);
    const mid = start.clone().lerp(end, 0.5);
    mid.y += 4.5;
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    const points = curve.getPoints(36);
    const geo = new THREE.BufferGeometry().setFromPoints(points);
    const color = target.offline ? 0x62708a : (warm ? 0xffb856 : 0x55e5ff);
    const mat = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: target.offline ? 0.38 : 0.78,
    });
    group.add(new THREE.Line(geo, mat));
  }
  return group;
}
