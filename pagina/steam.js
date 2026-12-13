// One transparent batch for the floor. Each vent belongs to a real cabinet
// in the current pack. Puffs share a clock, geometry and shader, and never
// participate in picking, write depth or need a texture or a light.
import * as THREE from "three";
import { TETO_DE_PROVEDORES } from "./mundo-para-cena.js";

const MAX_PUFFS = 7;

// The lowest setting still signals a running task during a tool call or
// without telemetry. Neither task count nor quota is a speed measurement.
export function steamLevel(rate) {
  return Number.isFinite(rate) && rate > 0 ? rate / (rate + 48) : 0;
}

const vertexShader = `
  uniform float seconds;
  attribute vec3 plume;
  varying vec2 point;
  varying float opacity;
  void main() {
    float heat = plume.x;
    float seed = plume.y;
    // Keep time continuous across sampling updates, even in a long session.
    float age = fract(seconds * .58 + plume.z);
    float drift = age * (.25 + .10 * heat);
    float rise = age * (.97 + .72 * heat);
    float radius = (.115 + age * .20) * (.86 + heat * .42);
    vec4 center = modelViewMatrix * vec4(position + vec3(0., rise, 0.), 1.);
    center.x += drift * (sin(5.6 * age + seed) - .75);
    center.xy += (uv * 2. - 1.) * radius;
    gl_Position = projectionMatrix * center;
    point = uv * 2. - 1.;
    opacity = smoothstep(.0, .13, age) * (1. - smoothstep(.32, 1., age));
  }`;

// Three softly joined lobes with a cool underside and a warm top edge.
// Color literals are in linear space, converted once by three.js.
const fragmentShader = `
  varying vec2 point;
  varying float opacity;
  void main() {
    float d = min(length(point - vec2(-.34, -.12)) - .47,
                  length(point - vec2( .33, -.07)) - .43);
    d = min(d, length(point - vec2(-.05, .22)) - .55);
    float alpha = (1. - smoothstep(-.13, .15, d)) * opacity;
    vec3 shade = mix(vec3(.36, .55, .68), vec3(.96, .99, 1.), smoothstep(-.57, .2, point.y));
    gl_FragColor = vec4(shade, alpha * .74);
    #include <colorspace_fragment>
  }`;

export function createSteam(limit = TETO_DE_PROVEDORES) {
  const CAPACITY = limit * MAX_PUFFS;
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(CAPACITY * 12), 3);
  const plumes = new THREE.BufferAttribute(new Float32Array(CAPACITY * 12), 3);
  const uv = new THREE.BufferAttribute(new Float32Array(CAPACITY * 8), 2);
  const indices = [];
  for (let q = 0; q < CAPACITY * 4; q += 4) {
    indices.push(q, q + 1, q + 2, q, q + 2, q + 3);
    uv.set([0, 0, 1, 0, 1, 1, 0, 1], q * 2);
  }
  geometry.setIndex(indices);
  geometry.setAttribute("uv", uv);
  geometry.setAttribute("position", positions);
  geometry.setAttribute("plume", plumes);
  const seconds = { value: 0 };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    uniforms: { seconds }, vertexShader, fragmentShader, transparent: true, depthWrite: false,
  }));
  mesh.name = "Rack steam";
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.raycast = () => {};
  const projected = new THREE.Vector3();
  let vents = [], visible = [], key, cameraVersion, lastTick, lastDraw, puffs = 0;

  function sync(providers, targets, light) {
    const next = [];
    for (const p of providers) {
      if (!p.output?.total || next.length >= limit) continue;
      const cabinets = targets.filter((a) => a.provedor === p.id && a.tipo === "rack");
      const rack = cabinets.find((a) => p.emCurso.includes(a.modelo)) ?? cabinets[0];
      if (!rack) continue; // Optional pack without physical racks.
      const { min, max } = rack.caixa;
      // The centre rail runs along the roof. Vent from the outboard grille.
      next.push({ x: min.x + (max.x - min.x) * .25, y: max.y + .08,
        z: min.z + (max.z - min.z) * .65, rate: p.output.rate });
    }
    return setVents(next, light);
  }

  function setVents(racks, light) {
    const next = racks.slice(0, limit).map(({ x, y, z, rate }) => {
      const heat = steamLevel(rate);
      const count = light ? 2 + Math.round(2 * heat) : 3 + Math.round(4 * heat);
      return { x, y, z, count, heat };
    });
    const signature = JSON.stringify(next);
    if (key === signature) return false;
    key = signature;
    vents = next;
    cameraVersion = null;
    puffs = 0;
    for (const [i, vent] of vents.entries()) {
      const { x, y, z, heat, count } = vent;
      for (let j = 0; j < count; j++, puffs++) {
        for (let k = puffs * 4; k < puffs * 4 + 4; k++) {
          positions.setXYZ(k, x, y, z);
          plumes.setXYZ(k, heat, i * 2.4 + j * 1.7, j / count + i * .37);
        }
      }
    }
    geometry.setDrawRange(0, puffs * 6);
    positions.needsUpdate = plumes.needsUpdate = true;
    return true;
  }

  // The ortho camera gives every puff the same pixel scale. Bound the full
  // path including drift and radius once per view, not once per particle.
  function frame({ enabled, sparse = false, now, camera, version, width, height, px, dirty }) {
    const draw = enabled && vents.length > 0 && px >= 10;
    if (version !== cameraVersion || draw !== lastDraw) {
      dirty.push(...visible);
      visible = [];
      if (draw) for (const vent of vents) {
        projected.set(vent.x, vent.y, vent.z).project(camera);
        const x = (projected.x + 1) * width / 2, y = (projected.y + 1) * height / 2;
        const h = vent.heat;
        const r = [Math.floor(x - (.79 + .25 * h) * px) - 3, Math.floor(y - .2 * px) - 3,
          Math.ceil(x + (.36 + .15 * h) * px) + 3, Math.ceil(y + (1.25 + .86 * h) * px) + 3];
        if (r[2] >= 0 && r[0] <= width && r[3] >= 0 && r[1] <= height) visible.push(r);
      }
      cameraVersion = version;
      lastDraw = draw;
      mesh.visible = visible.length > 0;
      lastTick = null;
    }
    if (!mesh.visible) return false;
    const tick = sparse ? 3 * Math.floor(now * .004) : Math.floor(now * .012);
    if (lastTick !== tick) {
      lastTick = tick;
      seconds.value = tick / 12;
      dirty.push(...visible);
    }
    return true;
  }

  // Perspective views redraw a full frame. The map's orthographic dirty
  // rectangles cannot be used to decide whether these vents are on screen.
  function fullFrame(enabled, camera, now) {
    mesh.visible = enabled && vents.some((v) => {
      projected.set(v.x, v.y + .45, v.z).project(camera);
      return Math.abs(projected.x) < 1.15 && Math.abs(projected.y) < 1.3 && Math.abs(projected.z) < 1;
    });
    if (mesh.visible) seconds.value = Math.floor(now * .012) / 12;
    return mesh.visible;
  }

  return { mesh, sync, frame, setVents, fullFrame,
    get vents() { return vents; },
    intersects: ([x0, y0, x1, y1]) => visible.some(([a, b, c, d]) => a < x1 && b < y1 && c > x0 && d > y0),
    stats: (hidden = false) => ({ vents: vents.length, visible: !hidden && mesh.visible ? visible.length : 0,
      puffs: !hidden && mesh.visible ? puffs : 0 }),
  };
}
