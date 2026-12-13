import * as THREE from "three";
import { scenery } from "./play-kit.js";
import { orbitHeight } from "./flight-data.js";

const noise = `
float hash(vec3 p) {
  p = fract(p * vec3(.1031,.1030,.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x+p.y)*p.z);
}
float clouds(vec3 p) {
  vec3 a=floor(p), t=fract(p);
  t=t*t*(3.-2.*t);
  vec3 i=vec3(1,0,0);
  return mix(mix(mix(hash(a),hash(a+i),t.x),mix(hash(a+i.yxy),hash(a+i.xxy),t.x),t.y),
    mix(mix(hash(a+i.yyx),hash(a+i.xyx),t.x),mix(hash(a+i.yxx),hash(a+1.),t.x),t.y),t.z);
}
float terrain(vec3 p) {
  return .52*clouds(p)+.28*clouds(p*2.1+11.)+.14*clouds(p*4.4)+.06*clouds(p*9.5);
}`;

// The expensive part of the nebula is interpolated from a coarse grid.
// Stars use screen-space point sprites, preserving their size at any zoom.
export function sky(scene, theme) {
  const shift = new THREE.Vector2(), aspect = { value: 1 }, offset = { value: shift };
  const dust = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 144, 92), new THREE.ShaderMaterial({
    depthWrite: false, depthTest: false,
    uniforms: { offset, aspect, warm: { value: Number(theme === "studio") } },
    vertexShader: `${noise}
      uniform vec2 offset;
      uniform float aspect, warm;
      varying vec3 shade;
      void main() {
        vec2 p = position.xy*vec2(aspect,1.)+offset*.0025;
        float f=terrain(vec3(p*2.1,6.94));
        float w=p.y-.46*p.x-.13+.94*(f-.5);
        float n=terrain(vec3(p*4.,3.5+f));
        float ribbon=exp(-abs(w)*3.)*(.22+.95*n*n);
        float haze=pow(max(0.,f-.17),2.)*(.45+.95*ribbon);
        shade=vec3(.023,.039,.105)+mix(vec3(.053,.132,.261),vec3(.155,.058,.147),warm)*haze;
        shade+=mix(vec3(.172,.124,.345),vec3(.36,.11,.211),warm)*ribbon;
        shade+=vec3(.062,.34,.41)*haze*smoothstep(.2,1.15,-p.x);
        shade+=vec3(.123,.056,.11)*exp(-3.*length(p-vec2(.85,.58)));
        gl_Position=vec4(position.xy,1.,1.);
      }`,
    fragmentShader: `varying vec3 shade;
      void main(){gl_FragColor=vec4(shade,1.);}`,
  }));
  let seed = 15354;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const points = new Float32Array(1850 * 3);
  for (let i = 0; i < points.length; i++) points[i] = random();
  const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(points, 3)),
    new THREE.ShaderMaterial({
      depthWrite: false, depthTest: false, transparent: false, blending: THREE.AdditiveBlending,
      uniforms: { offset, aspect, density: { value: 1 } },
      vertexShader: `uniform vec2 offset;
        uniform float aspect, density;
        varying float power;
        void main() {
          power=position.z;
          vec2 p=fract(position.xy-offset*(.003+.004*power)/vec2(aspect,1.));
          gl_Position=vec4(p*2.-1.,1.,1.);
          gl_PointSize=density*(1.1+power*1.25+12.*pow(power,96.));
        }`,
      fragmentShader: `varying float power;
        void main() {
          vec2 v=abs(gl_PointCoord-.5)*2.;
          float light=1.-smoothstep(0.,1.,length(v));
          if (power>.945) light=exp(-length(v)*4.)+.65*exp(-min(v.x,v.y)*35.)*(1.-max(v.x,v.y));
          gl_FragColor=vec4(mix(vec3(.62,.84,1.),vec3(1.,.8,.63),step(.72,fract(234.*power))),
            light*(.27+.69*power));
        }`,
    }));
  dust.frustumCulled = stars.frustumCulled = false;
  dust.renderOrder = -100;
  stars.renderOrder = -99;
  scene.add(dust, stars);
  return (x, z, ratio, density) => {
    aspect.value = ratio;
    shift.set(x, -z);
    stars.material.uniforms.density.value = density;
  };
}

const globeVertex = `varying vec3 n;
  void main() {
    n=normal;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;
const globeFragment = `${noise}
  varying vec3 n;
  uniform float seed, frozen, warm;
  uniform vec3 sea, reef, soil, snow;
  void main() {
    vec3 p=normalize(n);
    vec3 eye=normalize(vec3(0.,36.,29.));
    vec3 sun=normalize(vec3(-.87,.78,-.12));
    float face=clamp(dot(eye,p),0.,1.);
    float edge=pow(1.-face,2.8);
    vec3 lat=p*3.4+seed;
    float continent=terrain(lat+clouds(lat*2.));
    float ridge=terrain(lat*4.);
    float h=continent+.15*ridge;
    float water=smoothstep(.33,.575,h);
    vec3 ocean=mix(sea,reef,water*water);
    vec3 land=mix(soil*.63,soil*1.16,smoothstep(.27,.69,ridge));
    land=mix(land,snow,smoothstep(.67,.74,h));
    vec3 surface=mix(ocean,land,smoothstep(.564,.574,h));
    surface+=.20*snow*(1.-smoothstep(.002,.01,abs(h-.566)));
    float ice=smoothstep(.92,1.05,abs(p.y)+.2*ridge);
    surface=mix(surface,snow,ice);
    vec3 wind=p*vec3(3.6,10.,3.6)+seed*.7+continent*2.;
    float cover=terrain(wind);
    surface=mix(surface,vec3(.905,.973,1.),smoothstep(.54,.69,cover)*.83);
    float day=dot(p,sun);
    vec3 color=surface*(.085+.91*smoothstep(-.17,1.,day));
    color+=vec3(.031,.064,.161)*(1.-smoothstep(-.33,.62,day));
    float lights=step(.87,hash(floor(p*143.)))*(1.-smoothstep(.001,.04,abs(h-.588)));
    color+=lights*vec3(1.,.64,.22)*(1.-smoothstep(-.55,-.02,day));
    color+=pow(max(dot(p,normalize(eye+sun)),0.),38.)*.125*(1.-smoothstep(.53,.58,h));
    color+=mix(vec3(.32,.82,1.),vec3(1.,.68,.48),warm)*edge*(.42+1.08*smoothstep(-.55,.92,day));
    color=color/(1.+max(vec3(0.),color-.705)*.89);
    color=mix(color,vec3(dot(color,vec3(.24,.63,.13))),frozen*.86);
    gl_FragColor=vec4(color,1.);
  }`;
const colors = [
  [0x073b92, 0x26d5dd, 0x84d5ae, 0xfff2cf], [0x742a52, 0xff9052, 0xffbf79, 0xffeed0],
  [0x231673, 0x7466d8, 0xe9a4d5, 0xfbdeeb], [0x105071, 0x5ab8e7, 0xbbe9fd, 0xffffff],
];
function globe(planet, theme) {
  const warm = Number(theme === "studio");
  const [sea, reef, soil, snow] = colors[(planet.index + warm) % colors.length].map((hex) =>
    ({ value: new THREE.Color(hex).convertLinearToSRGB() }));
  const earth = new THREE.Mesh(new THREE.SphereGeometry(planet.radius, 72, 48), new THREE.ShaderMaterial({
    uniforms: { seed: { value: 7.48 + planet.index * 2.67 }, frozen: { value: Number(planet.offline) },
      warm: { value: warm }, sea, reef, soil, snow },
    vertexShader: globeVertex, fragmentShader: globeFragment,
  }));
  earth.position.set(planet.x, planet.y, planet.z);
  const aura = new THREE.Mesh(earth.geometry, new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    uniforms: { warm: { value: warm } }, vertexShader: globeVertex,
    fragmentShader: `varying vec3 n; uniform float warm;
      void main() {
        float facing=dot(normalize(n),normalize(vec3(0.,36.,29.)));
        float rim=pow(clamp(-facing*1.7,0.,1.),6.);
        gl_FragColor=vec4(mix(vec3(.21,.57,1.),vec3(.96,.39,.23),warm),rim*.7);
      }`,
  }));
  aura.scale.setScalar(1.235);
  earth.add(aura);
  return earth;
}

export function disposeTree(root) {
  root?.removeFromParent();
  root?.traverse((object) => { object.geometry?.dispose(); object.material?.dispose(); });
}

export function createPlanets(planets, theme) {
  const root = new THREE.Group();
  for (const planet of planets) root.add(globe(planet, theme));
  return root;
}

// One opaque and one emissive batch for all the small orbital installations.
export function createSector(nodes, theme) {
  const { box, ball, pillar, ring, finish } = scenery(theme);
  const root = new THREE.Group(), center = nodes[0];
  const gold = 0xffbf60, light = 0xe1f2ff, blue = 0x243870, ink = 0x121c42, cyan = 0x67efff;
  const bands = [], inks = [];
  function band(x, y, z, radius, thickness, color, slope) {
    const rgb = new THREE.Color(color);
    function push(t, r) {
      const dx = r * Math.cos(t), dz = r * Math.sin(t);
      bands.push(x + dx, slope ? orbitHeight(dx, dz) : y, z + dz);
      inks.push(rgb.r, rgb.g, rgb.b);
    }
    for (let i = 0; i < 120; i++) {
      const a = i * Math.PI / 60, b = (i + 1) * Math.PI / 60;
      push(a, radius); push(b, radius); push(b, radius + thickness);
      push(b, radius + thickness); push(a, radius + thickness); push(a, radius);
    }
  }
  if (center?.moons.length) band(center.x, 0, center.z, 11, .027, 0x475e9b);
  for (const n of nodes) {
    const { kind, x, y, z } = n;
    if (kind === "planet") continue;
    if (kind === "moon") {
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(1.18, 2),
        new THREE.MeshStandardMaterial({ color: 0xa8a5cc, flatShading: true, roughness: .94 }));
      rock.position.set(x, y, z);
      root.add(rock);
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4, r = .22 + .12 * i;
        ball(x + r * Math.cos(a), y + Math.sqrt(1.29 - r * r), z + r * Math.sin(a),
          .13 + i * .03, .095, .165 + i * .015, 0x777593);
      }
      if (n.satellites.length) band(x, .25, z, 2.64, .027, 0x566ba3);
    } else if (kind === "provider") {
      const hot = n.status === "active", signal = hot ? cyan : gold;
      band(center.x, 0, center.z, n.orbit - .13, .18, hot ? 0x4ec8dd : 0xc48a62, true);
      band(center.x, 0, center.z, n.orbit + .10, .038, hot ? 0xcafaff : 0xffdd9a, true);
      band(center.x, 0, center.z, n.orbit + .20, .06, hot ? 0x3279b0 : 0x83566a, true);
      pillar(x, y, z, .44, 1.2, ink, .92);
      pillar(x, y + .55, z, .46, .25, light, .68);
      pillar(x, y - .55, z, .46, .23, blue, 1.1);
      ring(x, y + .08, z, .71, .057, signal, [Math.PI / 2, 0, 0]);
      for (const sign of [-1, 1]) {
        box(x + .58 * sign, y, z, .38, .27, .36, light);
        box(x + .76 * sign, y + .18, z, .16, .22, .23, signal, null, true);
      }
      pillar(x, y + .8, z, .055, .53, gold);
      box(x, y + 1.12, z, .14, .14, .14, signal, null, true);
    } else if (kind === "archive") {
      for (let j = 0; j < 24; j++) {
        const r = .08 + .44 * ((j * .69) % 1);
        ball(x + 2.05 * Math.sin(j * 4.07), y + .46 * Math.cos(j * 9), z + .8 * Math.sin(j * 7.32) + .047 * j,
          r, r * .85, r * 1.32, [0x9c796f, 0x6c6176, 0xdeaa81][j % 3]);
      }
      box(x, y + .29, z, 1, .7, .78, gold);
      box(x, y + .69, z, 1.07, .16, .84, light);
    } else {
      box(x, y, z, .52, .54, .62, gold);
      box(x, y + .28, z, .47, .075, .57, light);
      box(x, y, z, 1.62, .11, .1, light);
      for (const s of [-1, 1]) {
        box(x + s * .69, y, z, .6, .08, .68, ink);
        for (const offset of [-.14, .14]) box(x + s * .69 + offset, y + .052, z, .25, .04, .61, 0x507ded);
      }
      const tint = { waiting: 0xffb229, active: 0x5195ff, done: 0x4fd590, error: 0xf96775 }[n.status] ?? light;
      box(x, y + .36, z, .35, .13, .3, tint, null, true);
      if (kind === "request") ring(x, y + .55, z, .59, .052, tint, [1.12, 0, 0]);
      for (let j = 0; j < Math.min(3, n.crew); j++) {
        box(x - .38 + j * .36, y + .18, z + .69, .17, .18, .18, light);
      }
    }
  }
  if (bands.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(bands, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(inks, 3));
    root.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  }
  root.add(finish());
  return root;
}

// The beacon stays lit while a provider works. A train of light moves
// along its own ring only in Live mode, at a speed based on measured output.
export function createSignals() {
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xe0ffff }), 5 * 6);
  const matrix = new THREE.Matrix4();
  mesh.frustumCulled = false;
  const phases = new Map();
  let previous;
  function update(nodes, time, live) {
    const dt = previous == null ? 0 : Math.min(.25, (time - previous) * .001);
    previous = live ? time : null;
    mesh.count = 0;
    const active = nodes.filter((node) => node.kind === "provider" && node.status === "active");
    for (const id of phases.keys()) if (!active.some((n) => n.id === id)) phases.delete(id);
    const planet = nodes[0];
    for (const node of active) {
      const rate = node.output?.rate ?? 0;
      const angle = (phases.get(node.id) ?? Math.atan2(node.z - planet.z, node.x - planet.x)) +
        (live ? dt * (.43 + 1.82 * rate / (rate + 48)) : 0);
      phases.set(node.id, angle);
      if (!live) continue;
      for (let k = 0; k < 6; k++) {
        const x = Math.cos(angle - k * .045) * node.orbit, z = Math.sin(angle - k * .045) * node.orbit;
        const r = .143 - k * .018;
        matrix.makeScale(r, r, r).setPosition(planet.x + x, orbitHeight(x, z) + .08, planet.z + z);
        mesh.setMatrixAt(mesh.count++, matrix);
      }
    }
    mesh.visible = mesh.count > 0;
    if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
    return mesh.visible;
  }
  return { mesh, update };
}
