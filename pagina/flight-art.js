import * as THREE from "three";
import { scenery } from "./play-kit.js";
import { orbitHeight } from "./flight-data.js";

export function disposeTree(root) {
  root?.removeFromParent();
  root?.traverse((object) => {
    if (object.isInstancedMesh) object.dispose();
    object.geometry?.dispose();
    object.material?.dispose();
  });
}

// One continuous inclined belt with a separate lane for each live relay.
// The penumbra is the shadow of the actual planet projected onto that belt.
function rings(center, stations, field, theme) {
  const geometry = new THREE.RingGeometry(5.27, stations.at(-1).orbit + .35, 156).rotateX(-Math.PI / 2);
  const a = geometry.attributes.position;
  for (let i = 0; i < a.count; i++) a.setY(i, orbitHeight(a.getX(i), a.getZ(i)) - center.y);
  const states = new Float32Array(5);
  stations.forEach((n, j) => { states[j] = Number(n.status === "active"); });
  const belt = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true,
    uniforms: { field, activeLanes: { value: states }, warm: { value: Number(theme === "studio") },
      outer: { value: stations.at(-1).orbit + .35 } },
    vertexShader: `varying vec3 pos;
      void main(){pos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
      uniform sampler2D field;
      uniform float activeLanes[5], warm, outer;
      varying vec3 pos;
      void main(){
        float r=length(pos.xz), lane=(r-5.65)/.48;
        float d=abs(fract(lane+.5)-.5);
        float activeRing=activeLanes[clamp(int(floor(lane+.5)),0,4)];
        vec3 sun=normalize(vec3(-.48,.25,-.84));
        float behindSun=step(0.0,-dot(pos,sun));
        float sunlight=mix(1.0,smoothstep(3.85,4.65,length(cross(pos,sun))),behindSun);
        vec4 stripes=texture2D(field,vec2(.39,r*.412));
        float dust=texture2D(field,pos.xz*.13).a;
        float width=clamp(fwidth(lane),.04,.23);
        float rim=1.-smoothstep(.0,width*1.45,d);
        float gap=1.-smoothstep(.32,.43,d);
        float threads=sin(r*79.)*(1.-smoothstep(.06,.18,width));
        float opacity=(.39+.55*stripes.z+.17*threads+.19*dust)*gap;
        opacity+=.08+rim*.4;
        opacity*=smoothstep(5.27,5.62,r)*(1.-smoothstep(outer-.32,outer,r));
        vec3 dustColor=mix(vec3(.52,.59,.62),vec3(1.,.75,.45),clamp(stripes.x+.26+warm*.18,0.,1.));
        vec3 color=dustColor*mix(vec3(.13,.25,.32),vec3(1.34,1.15,.94),sunlight)*(.46+stripes.y*.79+.31*dust);
        vec3 light=mix(vec3(1.,.65,.28),vec3(.15,.86,1.),activeRing);
        color+=light*(.085*gap+.69*rim)*(.52+sunlight*.48);
        gl_FragColor=vec4(color,clamp(opacity,0.,.97));
      }`,
  }));
  belt.position.set(center.x, center.y, center.z);
  belt.renderOrder = 2;
  belt.userData.statusLanes = states;
  belt.userData.stationIds = stations.map((station) => station.id);
  return belt;
}

function moons(nodes, field) {
  const rocks = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 32, 20), new THREE.ShaderMaterial({
    uniforms: { field },
    vertexShader: `varying vec3 n, sight;
      varying float phase;
      void main(){
        vec4 p=instanceMatrix*vec4(position,1.);
        phase=dot(instanceMatrix[3].xz,vec2(.168,.21));
        n=normal;
        sight=cameraPosition-(modelMatrix*p).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*p;
      }`,
    fragmentShader: `
      uniform sampler2D field;
      varying float phase;
      varying vec3 n, sight;
      float crater(vec2 p) {
        vec2 id=floor(p);
        vec3 seed=fract(vec3(id.xyx)*vec3(.105,.152,.097));
        seed+=dot(seed,seed.yzx+32.44);
        seed=fract((seed.xxy+seed.yzz)*seed.zyx);
        float r=length(fract(p)-.5+(seed.xy-.5)*.53)/(.09+.175*seed.z);
        return smoothstep(.59,.99,r)-smoothstep(1.,1.41,r)-.61*(1.-smoothstep(.61,.94,r));
      }
      void main() {
        vec3 p=normalize(n);
        float face=clamp(dot(p,normalize(sight)),0.,1.);
        vec2 q=vec2(p.x,.6272*p.y-.7784*p.z)/(1.+.97*max(0.,dot(p,vec3(0.,.7784,.6272))))+phase;
        vec4 r=texture2D(field,q*.88);
        vec4 m=texture2D(field,q*1.52+.023*r.yx);
        float cr=.15*crater(q*8.+.08*m.xy)+.064*crater(q*22.);
        float roughness=m.b*.11+r.b*.145+.12*cr;
        vec2 slope=vec2(dFdx(roughness),dFdy(roughness));
        float elevation=dot(p,normalize(vec3(-.48,.25,-.84)))+dot(slope,vec2(-1.6,1.2));
        float light=smoothstep(-.085,1.,elevation);
        float stone=.23+r.r*.43+.37*m.g+.49*(m.z-.42)+cr;
        vec3 base=mix(vec3(.44,.52,.67),vec3(.96,.89,.8),m.r);
        vec3 color=stone*base*(.094+1.46*light)+vec3(.014,.022,.051);
        color+=vec3(.19,.28,.48)*pow(1.-face,4.)*(.42+light);
        gl_FragColor=vec4(color,1.);
      }`,
  }), nodes.length);
  const matrix = new THREE.Matrix4();
  nodes.forEach(({ x, y, z, radius }, i) => {
    rocks.setMatrixAt(i, matrix.makeScale(radius, radius, radius).setPosition(x, y, z));
  });
  return rocks;
}


// One opaque and one emissive batch for all the small orbital installations.
export function createSector(nodes, theme, field) {
  const { box, ball, pillar, ring, finish } = scenery(theme);
  const root = new THREE.Group(), center = nodes[0];
  const gold = 0xf2aa48, light = 0xb5c2d6, ink = 0x121c31, cyan = 0x55e5ff;
  const stations = nodes.filter((node) => node.kind === "provider");
  const projects = nodes.filter((node) => node.kind === "moon");
  if (projects.length) root.add(moons(projects, field));
  const belt = stations.length ? rings(center, stations, field, theme) : null;
  if (belt) root.add(belt);
  const bands = [], inks = [];
  const indicators = new Map();
  function signalColor(node) {
    if (node.kind === "provider") return node.status === "active" ? cyan : gold;
    return { waiting: 0xffb229, active: 0x5195ff, done: 0x4fd590, error: 0xf96775 }[node.status] ?? light;
  }
  function swatch(node) {
    const value = { hex: signalColor(node), ranges: [] };
    indicators.set(node.id, value);
    return value;
  }
  function band(x, y, z, radius, thickness, color) {
    const rgb = new THREE.Color(color);
    function push(t, r) {
      const dx = r * Math.cos(t), dz = r * Math.sin(t);
      bands.push(x + dx, y, z + dz);
      inks.push(rgb.r, rgb.g, rgb.b);
    }
    for (let i = 0; i < 120; i++) {
      const a = i * Math.PI / 60, b = (i + 1) * Math.PI / 60;
      push(a, radius); push(b, radius); push(b, radius + thickness);
      push(b, radius + thickness); push(a, radius + thickness); push(a, radius);
    }
  }
  if (center?.moons.length) band(center.x, 0, center.z, 11, .025, 0x334259);
  for (const n of nodes) {
    const { kind, x, y, z } = n;
    if (kind === "planet") continue;
    if (kind === "moon") {
      if (n.satellites.length) band(x, .25, z, 2.64, .023, 0x334665);
    } else if (kind === "provider") {
      const signal = swatch(n);
      pillar(x, y, z, .33, 1.14, ink, .96, 12);
      pillar(x, y + .41, z, .36, .29, 0x8091a6, .76, 12);
      pillar(x, y - .51, z, .33, .18, 0x465571, 1.14, 12);
      pillar(x, y + .6, z, .22, .22, ink, .81, 12);
      pillar(x, y + .74, z, .12, .09, light, .54, 12);
      ring(x, y + .14, z, .64, .07, 0x5d7186, [Math.PI / 2, 0, 0]);
      ring(x, y + .197, z, .64, .022, signal, [Math.PI / 2, 0, 0]);
      ring(x, y - .31, z, .34, .032, signal, [Math.PI / 2, 0, 0]);
      for (const sign of [-1, 1]) {
        box(x + .53 * sign, y + .13, z, .48, .13, .17, light);
        box(x, y + .12, z + .46 * sign, .13, .105, .39, 0x6c7c8d);
        box(x + .72 * sign, y + .15, z, .162, .19, .32, ink);
        box(x + .72 * sign, y + .27, z, .118, .045, .17, signal, null, true);
        box(x + .25 * sign, y + .46, z, .025, .68, .025, 0x8f9fb3);
      }
      pillar(x, y + .96, z, .027, .51, 0xcd9562);
      box(x, y + 1.22, z, .069, .069, .069, signal, null, true);
    } else if (kind === "archive") {
      for (let j = 0; j < 24; j++) {
        const r = .08 + .44 * ((j * .69) % 1);
        ball(x + 2.05 * Math.sin(j * 4.07), y + .46 * Math.cos(j * 9), z + .8 * Math.sin(j * 7.32) + .047 * j,
          r, r * .85, r * 1.32, [0x655d59, 0x403e49, 0x998272][j % 3]);
      }
      box(x, y + .29, z, 1, .7, .78, ink);
      for (const side of [-1, 1]) box(x + side * .34, y + .33, z, .09, .82, .87, 0xb88958);
      box(x, y + .68, z, .5, .09, .74, light);
      box(x, y + .36, z + .402, .36, .08, .05, gold, null, true);
    } else {
      pillar(x, y, z, .32, .54, 0xad7a42);
      pillar(x, y + .25, z, .33, .095, 0x8796ae);
      pillar(x, y - .28, z, .32, .11, ink, 1.08);
      box(x, y, z, 1.62, .08, .09, light);
      for (const s of [-1, 1]) {
        box(x + s * .72, y, z, .7, .048, .63, 0x637699);
        for (const offset of [-.214, 0, .214]) box(x + s * .72 + offset, y + .035, z, .195, .029, .58, 0x1f3e78);
        box(x + s * .72, y + .055, z, .65, .012, .025, 0x809aca);
      }
      const tint = swatch(n);
      pillar(x, y + .34, z, .21, .12, ink, .8);
      box(x, y + .41, z, .22, .07, .22, tint, null, true);
      box(x, y + .04, z + .32, .26, .14, .06, tint, null, true);
      if (kind === "request") ring(x, y + .55, z, .59, .052, tint, [1.12, 0, 0]);
      for (let j = 0; j < Math.min(3, n.crew); j++) {
        box(x - .38 + j * .36, y + .18, z + .69, .17, .18, .18, light);
      }
    }
  }
  // A tiny instanced beacon is kept outside the static scenery batch. It lets
  // live status updates recolour provider stations without rebuilding every
  // mesh in the sector.
  const providerBeacons = stations.length ? new THREE.InstancedMesh(
    new THREE.SphereGeometry(.11, 8, 6),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: .92, toneMapped: false }),
    stations.length,
  ) : null;
  if (providerBeacons) {
    const beaconMatrix = new THREE.Matrix4();
    const beaconColor = new THREE.Color();
    stations.forEach((station, index) => {
      beaconMatrix.makeScale(1, 1, 1).setPosition(station.x, station.y + 1.25, station.z);
      providerBeacons.setMatrixAt(index, beaconMatrix);
      beaconColor.setHex(station.status === "active" ? cyan : gold);
      providerBeacons.setColorAt(index, beaconColor);
    });
    providerBeacons.instanceMatrix.needsUpdate = true;
    providerBeacons.instanceColor.needsUpdate = true;
    providerBeacons.frustumCulled = false;
    root.add(providerBeacons);
  }
  if (bands.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(bands, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(inks, 3));
    root.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  }
  root.add(finish());
  root.userData.updateStatus = (nextNodes = []) => {
    const byId = new Map(nextNodes.map((node) => [node.id, node]));
    const rgb = new THREE.Color();
    for (const node of nextNodes) {
      const swatch = indicators.get(node.id);
      if (!swatch || swatch.hex === signalColor(node)) continue;
      swatch.hex = signalColor(node);
      rgb.setHex(swatch.hex);
      for (const { attribute, start, count } of swatch.ranges) {
        for (let i = start; i < start + count; i++) attribute.setXYZ(i, rgb.r, rgb.g, rgb.b);
        attribute.addUpdateRange(start * 3, count * 3);
        attribute.needsUpdate = true;
      }
    }
    if (belt?.userData.statusLanes) {
      belt.userData.stationIds.forEach((id, index) => {
        belt.userData.statusLanes[index] = Number(byId.get(id)?.status === "active");
      });
      belt.material.uniforms.activeLanes.value = belt.userData.statusLanes;
    }
    if (providerBeacons) {
      const color = new THREE.Color();
      stations.forEach((station, index) => {
        color.setHex(byId.get(station.id)?.status === "active" ? cyan : gold);
        providerBeacons.setColorAt(index, color);
      });
      providerBeacons.instanceColor.needsUpdate = true;
    }
  };
  return root;
}

export function updateSectorStatus(root, nodes) {
  root?.userData?.updateStatus?.(nodes);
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
