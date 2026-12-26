import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// The hull, canopy and engines use separate materials so the ship can animate in a few batches.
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
    if (!part.attributes.normal) part.computeVertexNormals();
    const rgb = new Float32Array(part.attributes.position.count * 3);
    color.setHex(hex);
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
    part.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    batches[Number(lit)].push(part);
  }

  // Join each pair of cross-sections once. A point needs just one vertex,
  // while a cut end needs a separate rim so its flat cap keeps a sharp edge.
  function loft(sections, hex, lit = false, sides = 8) {
    const vertices = [], faces = [];
    function ring([z, x, y, w, h]) {
      const start = vertices.length / 3;
      const count = w || h ? sides : 1;
      for (let i = 0; i < count; i++) {
        const angle = (i + 0.5) * 2 * Math.PI / sides;
        vertices.push(x + w * Math.sin(angle), y + h * Math.cos(angle), z);
      }
      return { start, count };
    }
    let prev = ring(sections[0]);
    for (const section of sections.slice(1)) {
      const curr = ring(section);
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % sides;
        const a = prev.start + i % prev.count, b = curr.start + j % curr.count;
        if (curr.count > 1) faces.push(a, curr.start + i, b);
        if (prev.count > 1) faces.push(a, b, prev.start + j);
      }
      prev = curr;
    }
    for (const end of [false, true]) {
      const section = end ? sections.at(-1) : sections[0];
      if (!section[3] && !section[4]) continue;
      const { start } = ring(section);
      for (let i = 1; i < sides - 1; i++) {
        if (end) faces.push(start, start + i + 1, start + i);
        else faces.push(start, start + i, start + i + 1);
      }
    }
    const geometry = new THREE.BufferGeometry()
      .setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3))
      .setIndex(faces);
    // Curved bodywork shares normals, the folded fins keep their creases.
    if (sides > 8) geometry.computeVertexNormals();
    coat(geometry, hex, lit);
  }

  // Main stealth fuselage + glazed canopy + dorsal tail fin + underbelly intake
  loft([
    [-2.02, 0, 0.02, 0.018, 0.014], [-1.50, 0, 0.045, 0.21, 0.11], [-0.80, 0, 0.06, 0.36, 0.22],
    [0.04, 0, 0.055, 0.45, 0.28], [0.68, 0, 0.035, 0.35, 0.22], [1.02, 0, 0.02, 0.24, 0.16], [1.14, 0, 0.01, 0, 0],
  ], hull, false, 16);
  loft([[-1.28, 0, 0.14, 0.02, 0.015], [-0.84, 0, 0.21, 0.25, 0.16], [-0.30, 0, 0.28, 0.30, 0.18], [0.22, 0, 0.19, 0.24, 0.08]], frame, false, 16);
  loft([[-1.10, 0, 0.23, 0.01, 0.01], [-0.76, 0, 0.31, 0.21, 0.15], [-0.26, 0, 0.33, 0.25, 0.17], [0.02, 0, 0.28, 0.19, 0.11]], glass, true, 16);
  loft([[-0.92, 0, 0.351, 0.016, 0.011], [-0.76, 0, 0.454, 0.016, 0.011], [-0.26, 0, 0.494, 0.016, 0.011]], trim, true);
  loft([[0.18, 0, 0.22, 0.035, 0.08], [0.68, 0, 0.46, 0.03, 0.26], [1.04, 0, 0.56, 0.015, 0.14]], paint);
  loft([[0.58, 0, 0.609, 0.015, 0.016], [0.68, 0, 0.697, 0.015, 0.016], [1.02, 0, 0.687, 0.01, 0.016]], trim, true);
  loft([[-0.18, 0, -0.20, 0.18, 0.05], [0.58, 0, -0.17, 0.14, 0.06], [0.96, 0, -0.08, 0.08, 0.04]], shadow);
  for (let i = 0; i < 3; i++) coat(new THREE.BoxGeometry(0.24 - i * 0.035, 0.018, 0.045).translate(0, 0.308 - i * 0.013, 0.20 + i * 0.105), frame);

  // Swept wings, canted winglets and twin nacelles.
  for (const side of [-1, 1]) {
    loft([[-0.92, 0.20 * side, -0.01, 0.03, 0.02], [-0.18, 0.58 * side, -0.02, 0.36, 0.10],
      [0.48, 1.02 * side, 0.01, 0.72, 0.10], [0.84, 1.54 * side, 0.05, 0.28, 0.06], [1.00, 1.84 * side, 0.06, 0, 0]], hull);
    loft([[-0.22, 0.68 * side, 0.065, 0.04, 0.014], [0.44, 1.18 * side, 0.075, 0.28, 0.03], [0.82, 1.62 * side, 0.11, 0.10, 0.02]], paint);
    loft([[0.24, 1.28 * side, 0.02, 0.035, 0.025], [0.72, 1.62 * side, 0.16, 0.11, 0.22], [1.02, 1.78 * side, 0.38, 0.02, 0.09]], paint);
    loft([[0.46, 1.436 * side, 0.19, 0.021, 0.017], [0.72, 1.62 * side, 0.36, 0.022, 0.018], [0.88, 1.705 * side, 0.408, 0.018, 0.017]], trim, true);
    // Wingtip port (red) / starboard (green) navigation marker
    coat(new THREE.BoxGeometry(0.055, 0.055, 0.14).translate(1.751 * side, 0.421, 0.96), side < 0 ? 0xff4055 : 0x38ff8c, true);
    // Lower canted ventral stabilizer fin
    loft([[0.30, 0.88 * side, -0.04, 0.03, 0.02], [0.74, 1.12 * side, -0.22, 0.08, 0.14], [0.98, 1.22 * side, -0.32, 0.018, 0.05]], mid);
    // Leading-edge energy stripe
    loft([[0.08, 0.91 * side, 0.088, 0.023, 0.012], [0.44, 1.18 * side, 0.103, 0.024, 0.012], [0.70, 1.48 * side, 0.119, 0.024, 0.012]], trim, true);

    const x = side * 0.58;
    loft([[-0.72, x, 0.02, 0.03, 0.02], [-0.34, x, 0.08, 0.19, 0.20], [0.48, x, 0.06, 0.265, 0.26], [0.94, x, 0.035, 0.215, 0.19]], shadow, false, 16);
    loft([[-0.56, x, 0.05, 0.03, 0.02], [-0.18, x, 0.13, 0.21, 0.19], [0.45, x, 0.12, 0.245, 0.23], [0.72, x, 0.10, 0.22, 0.18]], mid, false, 16);
    loft([[0.66, x, 0.03, 0.23, 0.21], [0.88, x, 0.03, 0.235, 0.21], [1.04, x, 0.03, 0.195, 0.165], [1.10, x, 0.03, 0, 0]], frame, false, 16);
    loft([[1.02, x, 0.03, 0.165, 0.14], [1.09, x, 0.03, 0.15, 0.125], [1.12, x, 0.03, 0, 0]], trim, true, 16);
    for (let k = 0; k < 4; k++) {
      coat(new THREE.BoxGeometry(0.19, 0.022, 0.04).translate(x, 0.34 - Math.max(0, k - 1) * 0.018, 0.38 + k * 0.068), frame);
    }
    loft([[-0.55, side * 0.39, 0.13, 0.024, 0.014], [0.30, side * 0.35, 0.22, 0.044, 0.024]], hull);
  }

  // The physical hull and smoked canopy share the scene's lights and HDRI.
  // Keep navigation lights in the canopy batch and the wing sweep in both.
  const sweepUniform = { value: 0 };
  function bodywork(glazed) {
    const material = new THREE.MeshStandardMaterial({
      side: THREE.DoubleSide, vertexColors: true, metalness: glazed ? .04 : .47, roughness: glazed ? .112 : .39,
    });
    material.customProgramCacheKey = () => glazed ? "ship-canopy" : "ship-skin";
    material.onBeforeCompile = (shader) => {
      shader.uniforms.sweep = sweepUniform;
      shader.uniforms.accent = { value: new THREE.Color(trim) };
      shader.vertexShader = `uniform float sweep;
        varying vec3 shipPoint;
        ${shader.vertexShader
          .replace("#include <beginnormal_vertex>", `
            #include <beginnormal_vertex>
            float wingSpan = max(0.0, abs(position.x) - .88);
            if (wingSpan > 0.) objectNormal.x -= sign(position.x) * sweep * .26 * normal.z;
          `)
          .replace("#include <begin_vertex>", `
            #include <begin_vertex>
            transformed.z += wingSpan * sweep * .26;
            shipPoint = position;
          `)}`;
      shader.fragmentShader = `uniform vec3 accent;
        varying vec3 shipPoint;
        ${shader.fragmentShader.replace("#include <metalnessmap_fragment>", `
          #include <metalnessmap_fragment>
          ${glazed ? `
            // Glass is the only dark paint in this batch. The other
            // vertices are distinct port, starboard and engine lights.
            if (max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b) > .35) {
              // The end caps face the chase camera directly. Leave a
              // visible turbine between the narrow core and the hot rim.
              vec2 disc = (vec2(abs(shipPoint.x),shipPoint.y)-vec2(.58,.03))/vec2(.165,.14);
              if (shipPoint.z > 1.01 && length(disc) < 1.04) {
                float radius = length(disc);
                float core = 1. - smoothstep(.06,.39,radius);
                float rim = smoothstep(.71,.84,radius)*(1. - smoothstep(.92,1.02,radius));
                float blades = .5 + .5 * cos(atan(disc.y,disc.x)*12. - radius*2.);
                totalEmissiveRadiance += accent * (.09 + .32 * blades + rim * .94);
                totalEmissiveRadiance += vec3(1.3,1.8,2.1)*core;
              } else {
                totalEmissiveRadiance += diffuseColor.rgb * 2.6;
              }
              diffuseColor.rgb *= .15;
              roughnessFactor = .48;
            }
          ` : `
            float seam = (shipPoint.z - .28 * abs(shipPoint.x)) * 2.4;
            float footprint = max(.016, fwidth(seam));
            float joint = (1. - smoothstep(0., footprint, abs(fract(seam) - .5))) * min(1., .066 / footprint);
            float nozzle = smoothstep(.66, 1.05, shipPoint.z) * (1. - smoothstep(.14, .48, abs(abs(shipPoint.x) - .58)));
            float rib = pow(max(0., cos(16. * atan(shipPoint.y - .03, abs(shipPoint.x) - .58))), 3.);
            diffuseColor.rgb *= (1. - .42 * joint) * (1. - .35 * nozzle * rib);
            roughnessFactor += .26 * joint;
            totalEmissiveRadiance += accent * nozzle * (.08 + .13 * rib);
          `}
        `)}`;
    };
    return material;
  }
  batches.forEach((b, i) => bank.add(new THREE.Mesh(mergeGeometries(b), bodywork(i === 1))));

  // Both jets share a draw. Change plume radius in the shader so the exhaust
  // stays centered in each nozzle even while boosting.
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
        tint: { value: new THREE.Color(trim) },
      },
      side: THREE.DoubleSide,
      transparent: true,
      forceSinglePass: true,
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
          float radius = 0.14 + 0.054 * intensity - 0.11 * t;
          float r = u / max(0.015, radius);
          float diamond = 0.72 + 0.28 * pow(max(0.0, cos(t * 22.0 - time * 28.0)), 4.0);
          float core = exp(-r * r * 2.4 - t * 2.8) * diamond * flicker;
          float halo = exp(-r * r * 0.45 - t * 1.9) * (0.45 + 0.55 * intensity);
          float tipFade = 1.0 - smoothstep(0.45, 1.0, t);
          vec3 hot = vec3(0.95, 0.99, 1.0) * core * .78 + tint * (halo * .58 + core * .75);
          gl_FragColor = vec4(hot, tipFade * (.25 + .7 * intensity));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  jets.position.z = 1.06;
  jets.renderOrder = 3;
  bank.add(jets);

  let currentSweep = 0;

  function animate({ time, dt = 1 / 60, throttle = 0, turn = 0, pitch = 0, boost = false, rollAngle = 0 }) {
    bank.rotation.z = -0.42 * turn + rollAngle;
    bank.rotation.x = pitch * 0.55 - 0.07 * throttle;

    const targetSweep = boost ? 1 : 0;
    currentSweep += (targetSweep - currentSweep) * (dt >= 1 ? 1 : 1 - Math.exp(-10.5 * dt));
    sweepUniform.value = currentSweep;

    const pulse = 0.94 + 0.06 * Math.sin(time * 28);
    const level = Math.max(0.24, Math.min(1.6, throttle * (boost ? 1.55 : 1.05)));
    jets.scale.set(1, 1, (0.58 + level * (boost ? 1.48 : 0.92)) * pulse);
    jets.material.uniforms.intensity.value = level;
    jets.material.uniforms.time.value = time;
  }

  return { root, animate };
}
