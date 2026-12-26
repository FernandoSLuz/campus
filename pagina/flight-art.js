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

// Every system gets its own inclined belt. One instance carries the
// planet's position, outer radius and five independent status bits.
function rings(groups, field, theme) {
  const geometry = new THREE.RingGeometry(5.27, 7.92, 144).rotateX(-Math.PI / 2);
  const a = geometry.attributes.position;
  for (let i = 0; i < a.count; i++) a.setY(i, orbitHeight(a.getX(i), a.getZ(i)) - orbitHeight(0, 0));
  const lanes = new THREE.InstancedBufferAttribute(new Float32Array(groups.length * 2), 2);
  geometry.setAttribute("laneInfo", lanes);
  const belt = new THREE.InstancedMesh(geometry, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true,
    uniforms: { field, warm: { value: Number(theme === "studio") } },
    vertexShader: `attribute vec2 laneInfo; varying vec2 limits; varying vec3 pos;
      void main(){
        limits=laneInfo; pos=position;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      uniform sampler2D field;
      uniform float warm; varying vec2 limits;
      varying vec3 pos;
      void main(){
        float r=length(pos.xz), lane=(r-5.65)/.48;
        float d=abs(fract(lane+.5)-.5);
        float outer=limits.x;
        float activeRing=mod(floor(limits.y/exp2(clamp(floor(lane+.5),0.,4.))+.001),2.);
        vec3 sun=normalize(vec3(-.48,.25,-.84));
        float behindSun=step(0.0,-dot(pos,sun));
        float sunlight=mix(1.0,smoothstep(3.85,4.65,length(cross(pos,sun))),behindSun);
        vec4 stripes=texture2D(field,vec2(.39,r*.412));
        float dust=texture2D(field,pos.xz*.13).a;
        // As the spacing shrinks below a pixel, converge to the average
        // coverage of the dust bands. An edge-on belt no longer sparkles.
        float width=max(.04,fwidth(lane));
        float fade=smoothstep(.19,.71,width);
        float rim=mix(1.-smoothstep(0.,min(.26,width*1.32),d),.112,fade);
        float gap=mix(1.-smoothstep(.32,.43,d),.75,fade);
        float threads=sin(r*79.)*(1.-smoothstep(.06,.18,width));
        float opacity=(.39+.55*stripes.z+.17*threads+.19*dust)*gap;
        opacity+=.052+rim*.28;
        opacity*=smoothstep(5.27,5.62,r)*(1.-smoothstep(outer-.32,outer,r));
        vec3 dustColor=mix(vec3(.52,.59,.62),vec3(1.,.75,.45),clamp(stripes.x+.26+warm*.18,0.,1.));
        vec3 color=dustColor*mix(vec3(.13,.25,.32),vec3(1.33,.88,.51),sunlight)*(.46+stripes.y*.79+.31*dust);
        vec3 light=mix(vec3(1.,.65,.28),vec3(.15,.86,1.),activeRing);
        color+=light*(.062*gap+.48*rim)*(.52+sunlight*.48);
        gl_FragColor=vec4(color,clamp(opacity,0.,.97));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), groups.length);
  const transform = new THREE.Matrix4();
  groups.forEach(({ center, stations }, i) => {
    belt.setMatrixAt(i, transform.makeTranslation(center.x, center.y, center.z));
    lanes.setX(i, stations.at(-1).orbit + .35);
  });
  belt.renderOrder = 2;
  belt.name = "provider-rings";
  belt.userData.repaint = (byId) => {
    let dirty = false;
    groups.forEach(({ stations }, i) => {
      let mask = 0;
      for (const [j, station] of stations.entries()) {
        if ((byId?.get(station.id) ?? station).status === "active") mask |= 1 << j;
      }
      if (lanes.getY(i) !== mask) { lanes.setY(i, mask); dirty = true; }
    });
    if (dirty) lanes.needsUpdate = true;
  };
  belt.userData.repaint();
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
        // A single projection smeared craters into vertical stripes when
        // viewed from the opposite hemisphere. Blend three local faces,
        // keeping the surface fixed to the rock through every camera turn.
        vec3 w=p*p;
        w=w*w*w;
        w/=max(dot(w,vec3(1.)),.0001);
        vec2 a=p.yz+phase, b=p.xz+phase+.367, c=p.xy+phase+.713;
        vec4 fieldColor=texture2D(field,a*.77)*w.x+
          texture2D(field,b*.77)*w.y+texture2D(field,c*.77)*w.z;
        float footprint=length(fwidth(p));
        float detail=1.-smoothstep(.022,.088,footprint);
        float cr=dot(w,vec3(crater(a*6.3),crater(b*6.3),crater(c*6.3)))*.185*detail;
        float rock=fieldColor.g*.39+fieldColor.b*.16+cr*.39;
        vec3 dx=dFdx(p),dy=dFdy(p);
        vec3 tx=cross(dy,p),ty=cross(p,dx);
        float det=dot(dx,tx);
        vec3 grad=(dFdx(rock)*tx+dFdy(rock)*ty)*sign(det)/max(abs(det),1e-8);
        vec3 relief=normalize(p-grad*(.043*detail/(1.+.08*length(grad))));
        float elevation=dot(relief,normalize(vec3(-.48,.25,-.84)));
        float light=smoothstep(-.13,.96,elevation);
        float stone=.22+fieldColor.r*.41+fieldColor.g*.44+(.32*detail+.1)*(fieldColor.b-.45)+cr;
        vec3 base=mix(vec3(.45,.52,.67),vec3(.99,.90,.79),fieldColor.r);
        float bounce=.18+.07*max(0.,-p.y);
        vec3 color=stone*base*(bounce+1.32*light)+vec3(.018,.02,.048);
        color+=vec3(.19,.28,.48)*pow(1.-face,4.)*(.42+light);
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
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
  const { box, ball, pillar, ring, band, finish } = scenery();
  const root = new THREE.Group();
  const groups = [];
  for (const node of nodes) {
    if (node.kind === "planet") groups.push({ center: node, stations: [] });
    else if (node.kind === "provider") groups.at(-1).stations.push(node);
  }
  const gold = 0xf2aa48, light = 0xb5c2d6, ink = 0x121c31, cyan = 0x55e5ff;
  const stations = nodes.filter((node) => node.kind === "provider");
  const projects = nodes.filter((node) => node.kind === "moon");
  if (projects.length) root.add(moons(projects, field));
  const belt = stations.length ? rings(groups.filter((g) => g.stations.length), field, theme) : null;
  if (belt) root.add(belt);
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
  for (const { center } of groups) {
    if (center.moons?.length) band(center.x, 0, center.z, 11, .025, 0x334259);
  }
  for (const n of nodes) {
    const { kind, x, y, z } = n;
    if (kind === "planet") continue;
    if (kind === "moon") {
      if (n.satellites.length) band(x, .25, z, 2.64, .023, 0x334665);
    } else if (kind === "provider") {
      const signal = swatch(n);
      const {accent=light,secondary=gold,shape="stack"} = n.design ?? {};
      const enamel = n.equipment?.disabled ? 0x637084 : accent;
      const edge = n.equipment?.disabled ? 0x627187 : secondary;
      pillar(x, y, z, .33, 1.14, ink, .96, 12);
      pillar(x, y + .41, z, .36, .29, enamel, .76, 12);
      pillar(x, y - .51, z, .33, .18, 0x465571, 1.14, 12);
      pillar(x, y + .6, z, .22, .22, ink, .81, 12);
      pillar(x, y + .74, z, .12, .09, light, .54, 12);
      ring(x, y + .14, z, .64, .07, enamel, [Math.PI / 2, 0, 0]);
      ring(x, y + .197, z, .64, .022, signal, [Math.PI / 2, 0, 0]);
      ring(x, y - .31, z, .34, .032, signal, [Math.PI / 2, 0, 0]);
      for (const sign of [-1, 1]) {
        box(x + .53 * sign, y + .13, z, .48, .13, .17, light);
        box(x, y + .12, z + .46 * sign, .13, .105, .39, 0x6c7c8d);
        box(x + .72 * sign, y + .15, z, .162, .19, .32, ink);
        box(x + .72 * sign, y + .27, z, .118, .045, .17, signal, null, true);
        box(x + .25 * sign, y + .46, z, .025, .68, .025, 0x8f9fb3);
      }
      // A station repeats the silhouette and finish of its indoor rack.
      // The mast is activity, while these enamel modules are identity.
      if (shape==="turbine") {
        for (const side of [-1,1]) {
          const u=x+side*.427;
          ring(u,y+.625,z,.241,.048,enamel,[0,0,0]);
          for(let i=0;i<7;i++) {
            const a=i*Math.PI*2/7;
            box(u+.117*Math.cos(a),y+.625+.117*Math.sin(a),z,.205,.056,.075,edge,[0,0,a+.32]);
          }
          ball(u,y+.625,z,.093,.093,.119,ink);
        }
      } else if (shape==="orb" || shape==="optic") {
        const paired=shape==="optic";
        for (const sign of paired ? [-1,1] : [0]) {
          const u=x+.385*sign, rad=paired?.175:.288;
          ball(u,y+.762,z,rad,rad,rad,enamel);
          ring(u,y+.762,z,rad*1.34,.025,edge,paired?[0,0,0]:[.74,.53,0]);
          if(!paired) ring(u,y+.762,z,.397,.035,enamel,[-.74,-.53,0]);
        }
      } else if (shape==="prism" || shape==="relay") {
        for (const sign of [-1,1]) {
          box(x+sign*.34,y+.646,z,.367,.367,.381,enamel,[0,.24,.785]);
          box(x+sign*.34,y+.646,z+.211,.196,.196,.055,ink,[0,.24,.785]);
          box(x+sign*.34,y+.646,z+.249,.104,.104,.033,edge,[0,.24,.785],true);
        }
        if(shape==="relay") box(x,y+.851,z,1.014,.052,.21,edge);
      } else if (shape==="coil") {
        for(let i=0;i<4;i++) ring(x,y+.465+i*.141,z,.451-i*.047,.041,i%2?edge:enamel,[1.24,i*.24,0]);
      } else if (shape==="array") {
        for(let j=-2;j<=2;j++){
          const h=.68-Math.abs(j)*.132;
          box(x+j*.225,y+.336+h/2,z,.168,h,.216,enamel);
          box(x+j*.225,y+.359+h,z,.156,.043,.195,edge,null,true);
        }
      } else {
        for(let j=0;j<3;j++){
          pillar(x,y+.466+j*.173,z,.452-j*.036,.129,j===1?edge:enamel,1,6);
          pillar(x,y+.542+j*.173,z,.384-j*.036,.026,ink,1,6);
        }
      }
      const slots=Math.min(5,n.equipment?.models.length ?? 0);
      for(let j=0;j<slots;j++) box(x+(j-(slots-1)/2)*.122,y-.108,z+.33,.086,.226,.096,enamel);
      if(n.equipment?.agents===true) for(const side of [-1,1]) {
        pillar(x+side*.54,y-.12,z,.079,.448,edge,.68,6);
        ball(x+side*.54,y-.325,z,.086,.106,.086,enamel);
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
      pillar(x, y, z, .32, .54, n.design?.accent ?? 0xad7a42);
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
      // A camera lens for visual work, an array for agents, and a fold-out
      // slab for code stay inside the satellite's existing flight envelope.
      const tool = n.task?.type;
      const tone=n.design?.secondary ?? light;
      if (["navegador","aparelho","visual","busca"].includes(tool)) {
        ring(x,y,z+.378,.152,.034,tone,[0,0,0]);
        ball(x,y,z+.376,.109,.109,.094,0x275683);
      } else if (tool === "mcp" || tool === "delegacao" || tool === "pr") {
        for(const sign of [-1,1]) box(x+sign*.316,y+.252,z,.067,.303,.078,tone);
      } else if(tool) {
        box(x,y,z+.34,.437,.233,.047,ink);
        for(let i=-1;i<=1;i++) box(x-.033,y+i*.067,z+.378,.233+.067*i,.024,.022,tone,null,true);
      }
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
    belt?.userData.repaint(byId);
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
export function createSignals(capacity = 5) {
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6),
    new THREE.MeshBasicMaterial({ color: 0xe0ffff }), capacity * 6);
  const matrix = new THREE.Matrix4();
  mesh.frustumCulled = false;
  const phases = new Map();
  let previous;
  function update(nodes, time, live) {
    const dt = previous == null ? 0 : Math.min(.25, (time - previous) * .001);
    previous = live ? time : null;
    mesh.count = 0;
    let planet;
    for (const node of nodes) {
      if (node.kind === "planet") planet = node;
      if (node.kind !== "provider" || node.status !== "active" || !planet) continue;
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
  return { mesh, update, capacity, prune(nodes) {
    const active = new Set(nodes.filter((n) => n.kind === "provider" && n.status === "active").map((n) => n.id));
    for (const id of phases.keys()) if (!active.has(id)) phases.delete(id);
  } };
}
