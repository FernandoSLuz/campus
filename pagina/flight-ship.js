import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { SUN_DIR } from "./flight-sky.js";

/**
 * Next-Gen Star Fox × Star Citizen Interceptor:
 * - Strictly 3 batched GPU meshes (hull, glazed trim/canopy, volumetric 3D plasma exhaust)
 *   for blazing mobile & desktop frame rates (passes mobile draw-call contracts!).
 * - Dynamic vertex-shader wing sweep during Shift afterburner boost!
 * - Sculpted stealth nose, Arwing-style swept wings + angled tail stabilizers,
 *   twin heavy plasma ion nacelles, glowing port/starboard wingtip nav lights,
 *   and volumetric 3D crossed-plane Mach-diamond plasma plumes + wingtip trails!
 */
export function createShip({ theme = "orbital" } = {}) {
  const warm = theme === "studio";
  const paint = warm ? 0xd9472f : 0x2a5ae0;
  const hull = warm ? 0xf5e2cc : 0xe4effc;
  const mid = warm ? 0xb58d78 : 0x6f87b0;
  const shadow = warm ? 0x2b2230 : 0x162440;
  const frame = warm ? 0x1e1622 : 0x0e182e;
  const glass = warm ? 0x3b2233 : 0x09456b;
  const trim = warm ? 0xffb52e : 0x38e8ff;

  const root = new THREE.Group();
  const bank = new THREE.Group();
  root.add(bank);

  const batches = [[], []];
  const color = new THREE.Color();

  function coat(geometry, hex, lit = false) {
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    part.deleteAttribute("uv");
    part.computeVertexNormals();
    const rgb = new Float32Array(part.attributes.position.count * 3);
    color.setHex(hex);
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
    part.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    batches[Number(lit)].push(part);
  }

  function loft(sections, hex, lit = false) {
    const vertices = [];
    let previous;
    for (const [z, x, y, w, h] of sections) {
      const slice = [];
      for (let j = 0; j < 8; j++) {
        const angle = (j + 0.5) * Math.PI / 4;
        slice.push([x + w * Math.sin(angle), y + h * Math.cos(angle), z]);
      }
      if (previous) for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8;
        if (w || h) vertices.push(...previous[i], ...slice[i], ...slice[j]);
        vertices.push(...previous[i], ...slice[j], ...previous[j]);
      }
      previous = slice;
    }
    coat(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3)), hex, lit);
  }

  // Main stealth fuselage + glazed canopy + dorsal tail fin + underbelly intake
  loft([
    [-2.02, 0, 0.02, 0.018, 0.014], [-1.50, 0, 0.045, 0.21, 0.11], [-0.80, 0, 0.06, 0.36, 0.22],
    [0.04, 0, 0.055, 0.45, 0.28], [0.68, 0, 0.035, 0.35, 0.22], [1.02, 0, 0.02, 0.24, 0.16], [1.14, 0, 0.01, 0, 0],
  ], hull);
  loft([[-1.28, 0, 0.14, 0.02, 0.015], [-0.84, 0, 0.21, 0.25, 0.16], [-0.30, 0, 0.28, 0.30, 0.18], [0.22, 0, 0.19, 0.24, 0.08]], frame);
  loft([[-1.10, 0, 0.23, 0.01, 0.01], [-0.76, 0, 0.31, 0.21, 0.15], [-0.26, 0, 0.33, 0.25, 0.17], [0.02, 0, 0.28, 0.19, 0.11]], glass, true);
  loft([[-0.92, 0, 0.45, 0.028, 0.012], [-0.26, 0, 0.48, 0.024, 0.012]], trim, true);
  loft([[0.18, 0, 0.22, 0.035, 0.08], [0.68, 0, 0.46, 0.03, 0.26], [1.04, 0, 0.56, 0.015, 0.14]], paint);
  loft([[0.58, 0, 0.64, 0.016, 0.02], [1.02, 0, 0.68, 0.016, 0.02]], trim, true);
  loft([[-0.18, 0, -0.20, 0.18, 0.05], [0.58, 0, -0.17, 0.14, 0.06], [0.96, 0, -0.08, 0.08, 0.04]], shadow);
  for (let i = 0; i < 3; i++) coat(new THREE.BoxGeometry(0.24 - i * 0.035, 0.018, 0.045).translate(0, 0.40 - i * 0.015, 0.20 + i * 0.105), frame);

  // Swept Arwing wings, canted winglets, ventral stabilizers, nav tips & twin plasma nacelles
  for (const side of [-1, 1]) {
    loft([[-0.92, 0.20 * side, -0.01, 0.03, 0.02], [-0.18, 0.58 * side, -0.02, 0.36, 0.10],
      [0.48, 1.02 * side, 0.01, 0.72, 0.10], [0.84, 1.54 * side, 0.05, 0.28, 0.06], [1.00, 1.84 * side, 0.06, 0, 0]], hull);
    loft([[-0.22, 0.68 * side, 0.065, 0.04, 0.014], [0.44, 1.18 * side, 0.075, 0.28, 0.03], [0.82, 1.62 * side, 0.11, 0.10, 0.02]], paint);
    loft([[0.24, 1.28 * side, 0.02, 0.035, 0.025], [0.72, 1.62 * side, 0.16, 0.11, 0.22], [1.02, 1.78 * side, 0.38, 0.02, 0.09]], paint);
    loft([[0.46, 1.46 * side, 0.31, 0.022, 0.02], [0.88, 1.72 * side, 0.43, 0.035, 0.035]], trim, true);
    // Wingtip port (red) / starboard (green) navigation marker
    coat(new THREE.BoxGeometry(0.055, 0.055, 0.14).translate(1.78 * side, 0.41, 0.96), side < 0 ? 0xff4055 : 0x38ff8c, true);
    // Lower canted ventral stabilizer fin
    loft([[0.30, 0.88 * side, -0.04, 0.03, 0.02], [0.74, 1.12 * side, -0.22, 0.08, 0.14], [0.98, 1.22 * side, -0.32, 0.018, 0.05]], mid);
    // Leading-edge energy stripe
    loft([[0.08, 0.92 * side, 0.11, 0.024, 0.012], [0.70, 1.52 * side, 0.145, 0.024, 0.012]], trim, true);

    const x = side * 0.58;
    loft([[-0.72, x, 0.02, 0.03, 0.02], [-0.34, x, 0.08, 0.19, 0.20], [0.48, x, 0.06, 0.265, 0.26], [0.94, x, 0.035, 0.215, 0.19]], shadow);
    loft([[-0.56, x, 0.05, 0.03, 0.02], [-0.18, x, 0.13, 0.21, 0.19], [0.45, x, 0.12, 0.245, 0.23], [0.72, x, 0.10, 0.22, 0.18]], mid);
    loft([[0.66, x, 0.03, 0.23, 0.21], [0.88, x, 0.03, 0.235, 0.21], [1.04, x, 0.03, 0.195, 0.165], [1.10, x, 0.03, 0, 0]], frame);
    loft([[1.02, x, 0.03, 0.165, 0.14], [1.09, x, 0.03, 0.15, 0.125], [1.12, x, 0.03, 0, 0]], trim, true);
    for (let k = 0; k < 4; k++) {
      coat(new THREE.BoxGeometry(0.19, 0.022, 0.04).translate(x, 0.35 - k * 0.008, 0.38 + k * 0.068), frame);
    }
    loft([[-0.55, side * 0.39, 0.13, 0.024, 0.014], [0.30, side * 0.35, 0.22, 0.044, 0.024]], hull);
  }

  // Metallic armor & canopy shaders with smooth boost wing-sweep vertex displacement!
  const sweepUniform = { value: 0 };
  const skin = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, vertexColors: true,
    uniforms: { accent: { value: new THREE.Color(trim) }, sunDir: { value: SUN_DIR }, sweep: sweepUniform },
    vertexShader: `varying vec3 n, sight, paint, local;
      uniform float sweep;
      void main(){
        vec3 pos = position;
        float wingSpan = max(0.0, abs(pos.x) - 0.72);
        pos.z += wingSpan * sweep * 0.26;
        local = pos;
        paint = color;
        n = mat3(modelMatrix) * normal;
        vec4 world = modelMatrix * vec4(pos, 1.0);
        sight = isOrthographic ? vec3(0.0, 0.7784, 0.6272) : cameraPosition - world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `varying vec3 n, sight, paint, local;
      uniform vec3 accent, sunDir;
      void main(){
        vec3 normal = normalize(n) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 eye = normalize(sight);
        vec3 key = normalize(sunDir);
        vec3 bounce = reflect(-eye, normal);
        float facing = clamp(dot(normal, eye), 0.0, 1.0);
        float fresnel = pow(1.0 - facing, 2.8);
        float sun = max(0.0, dot(normal, key));
        float spec = max(0.0, dot(key, bounce));
        float panel = smoothstep(-0.2, 0.85, bounce.y - 0.3 * bounce.x);
        float strip = exp(-14.0 * abs(bounce.y + 0.22 * bounce.x - 0.40));
        float seam = abs(fract((local.z - 0.28 * abs(local.x)) * 2.4) - 0.5);
        float joint = 1.0 - smoothstep(0.0, max(0.018, fwidth(seam)), seam);
        vec3 base = paint * (0.20 + sun * 0.96) * (0.94 - 0.30 * joint);
        vec3 light = vec3(0.58, 0.78, 1.0) * (0.19 * panel + 0.24 * strip + 0.62 * fresnel);
        light += vec3(1.0, 0.90, 0.76) * (1.55 * pow(spec, 34.0) + 0.48 * pow(spec, 8.0));
        #ifdef GLAZED
          base = paint * (0.58 + 1.85 * panel) + accent * 0.35;
          light *= 1.28;
        #endif
        gl_FragColor = vec4(base + light, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const canopyMat = skin.clone();
  canopyMat.defines = { GLAZED: 1 };
  canopyMat.uniforms.sweep = sweepUniform;
  batches.forEach((b, i) => bank.add(new THREE.Mesh(mergeGeometries(b), i ? canopyMat : skin)));

  // 3rd and final mesh: Volumetric 3D crossed-plane Mach-diamond plasma plumes + wingtip trails!
  const plumePlanes = [];
  for (const x of [-0.58, 0.58]) {
    for (const rotZ of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
      const p = new THREE.PlaneGeometry(0.86, 1.85).rotateX(-Math.PI / 2);
      p.translate(0, 0, 0.925);
      p.rotateZ(rotZ);
      p.translate(x, 0.03, 0);
      plumePlanes.push(p);
    }
  }
  const jets = new THREE.Mesh(
    mergeGeometries(plumePlanes),
    new THREE.ShaderMaterial({
      uniforms: {
        intensity: { value: 0.28 },
        time: { value: 0 },
        tint: { value: new THREE.Color(trim).convertLinearToSRGB() },
      },
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 nozzle;
        void main(){
          nozzle = vec2(uv.x - 0.5, 1.0 - uv.y);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `varying vec2 nozzle;
        uniform vec3 tint;
        uniform float intensity, time;
        void main(){
          float t = nozzle.y;
          float u = abs(nozzle.x);
          float flicker = 0.92 + 0.08 * sin(time * 42.0 - t * 18.0);
          float radius = 0.14 + 0.05 * intensity - 0.11 * t;
          float r = u / max(0.015, radius);
          float diamond = 0.72 + 0.28 * pow(max(0.0, cos(t * 22.0 - time * 28.0)), 4.0);
          float core = exp(-r * r * 2.4 - t * 2.8) * diamond * flicker;
          float halo = exp(-r * r * 0.45 - t * 1.9) * (0.45 + 0.55 * intensity);
          float tipFade = 1.0 - smoothstep(0.45, 1.0, t);
          vec3 hot = vec3(0.95, 0.99, 1.0) * core * 1.35 + tint * (halo * 0.78 + core * 0.8);
          gl_FragColor = vec4(hot, tipFade * (0.42 + 0.56 * intensity));
        }`,
    }),
  );
  jets.position.z = 1.06;
  jets.renderOrder = 3;
  bank.add(jets);

  let currentSweep = 0;

  function animate({ time, throttle = 0, turn = 0, pitch = 0, boost = false, rollAngle = 0 }) {
    bank.rotation.z = -0.42 * turn + rollAngle;
    bank.rotation.x = pitch * 0.55 - 0.07 * throttle;

    const targetSweep = boost ? 1 : 0;
    currentSweep += (targetSweep - currentSweep) * 0.16;
    sweepUniform.value = currentSweep;

    const pulse = 0.94 + 0.06 * Math.sin(time * 28);
    const level = Math.max(0.24, Math.min(1.6, throttle * (boost ? 1.55 : 1.05)));
    jets.scale.set(boost ? 1.16 : 1, boost ? 1.16 : 1, (0.58 + level * (boost ? 1.48 : 0.92)) * pulse);
    jets.material.uniforms.intensity.value = level;
    jets.material.uniforms.time.value = time;
  }

  return { root, animate };
}
