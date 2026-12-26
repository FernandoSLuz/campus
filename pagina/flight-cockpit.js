import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MARCAS, temMarca } from "../pacotes/base/identidades.js";

const HAS_CANVAS = typeof document !== "undefined" && typeof document.createElement === "function";
const marks = new Map();
function paintBrand(ctx, key, x, y) {
  if (!temMarca(key) || typeof Path2D === "undefined") return false;
  const { caixa, caminho } = MARCAS[key];
  if (!marks.has(key)) marks.set(key, new Path2D(caminho));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(24 / caixa, 24 / caixa);
  ctx.fill(marks.get(key), "evenodd");
  ctx.restore();
  return true;
}

function makeCanvas(w, h) {
  if (!HAS_CANVAS) return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

// Camera-mounted canopy, instruments and projected horizon share the pilot’s pose.
export function createCockpit({ theme = "orbital" } = {}) {
  const warm = theme === "studio";
  const accentHex = warm ? 0xffb856 : 0x38e8ff;
  const accentCss = warm ? "#ffbe63" : "#4cebff";
  const warnCss = "#ffb732";

  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);

  // ── 1. SCULPTED TITANIUM CANOPY FRAME & INSTRUMENT COAMING ────────────────
  const color = new THREE.Color();
  const solidParts = [];
  const trimParts = [];
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const mat4 = new THREE.Matrix4();

  function addBox(target, hex, x, y, z, w, h, d, rot = [0, 0, 0]) {
    const g = cube.toNonIndexed();
    mat4.compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
      new THREE.Vector3(w, h, d),
    );
    g.applyMatrix4(mat4);
    g.deleteAttribute("uv");
    const rgb = new Float32Array(g.attributes.position.count * 3);
    color.setHex(hex);
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
    g.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    target.push(g);
  }

  const hullDark = warm ? 0x221b29 : 0x111c30;
  const hullMid = warm ? 0x3a2e44 : 0x223454;
  const steel = warm ? 0x6c5a74 : 0x4b6894;

  // Armored lower console shell sitting cleanly BEHIND the 3 MFD screens (zero z-clipping!)
  addBox(solidParts, hullDark, 0, -0.50, -1.04, 1.80, 0.28, 0.20, [0.06, 0, 0]);
  // Slim glare-shield lip sitting cleanly ABOVE the center MFD
  addBox(solidParts, hullMid, 0, -0.24, -0.98, 0.44, 0.022, 0.14, [0.06, 0, 0]);
  addBox(trimParts, accentHex, 0, -0.23, -0.91, 0.36, 0.005, 0.006);

  // Canopy pillars frame the edges and leave the sightline clear.
  for (const side of [-1, 1]) {
    // Angled side console backing behind left/right MFDs
    addBox(solidParts, hullDark, side * 0.56, -0.44, -0.95, 0.52, 0.28, 0.12, [0.06, -side * 0.34, 0]);
    // Sleek angled titanium A-pillar canopy struts clearly visible framing left/right viewport edges
    addBox(solidParts, hullMid, side * 0.65, 0.08, -0.84, 0.036, 0.88, 0.052, [0.10, -side * 0.24, side * 0.24]);
    addBox(solidParts, steel, side * 0.632, 0.08, -0.825, 0.012, 0.84, 0.018, [0.10, -side * 0.24, side * 0.24]);
    addBox(trimParts, accentHex, side * 0.625, -0.06, -0.818, 0.006, 0.22, 0.008, [0.10, -side * 0.24, side * 0.24]);
    // Upper corner canopy gussets joining A-pillars into the overhead bow arch
    addBox(solidParts, hullDark, side * 0.46, 0.41, -0.82, 0.26, 0.042, 0.075, [-0.14, -side * 0.14, -side * 0.14]);
  }

  // Sleek upper canopy bow arch framing the very top border
  addBox(solidParts, hullDark, 0, 0.44, -0.83, 0.96, 0.044, 0.08, [-0.14, 0, 0]);
  addBox(solidParts, steel, 0, 0.418, -0.82, 0.82, 0.012, 0.036, [-0.14, 0, 0]);
  addBox(trimParts, accentHex, 0, 0.412, -0.805, 0.36, 0.005, 0.006);

  // Layered instrument housings, inner pressure seals, latch cams and
  // overhead switches share the two existing cockpit batches.
  const panel = (hex,x,y,z,w,h,d,tilt=0) => addBox(solidParts,hex,x,y,z,w,h,d,[0,0,tilt]);
  const strip = (hex,x,y,z,w,h,d,tilt=0) => addBox(trimParts,hex,x,y,z,w,h,d,[0,0,tilt]);
  const ivory = warm ? 0xe7b36e : 0x9db9ce, black=0x061329;
  for (const s of [-1,1]) {
    for (const [off,tint,w] of [[.029,black,.022],[-.029,steel,.011],[-.038,black,.009]]) {
      addBox(solidParts,tint,s*(.65+off),.08,-.848,w,.875,.031,[.1,-s*.24,s*.24]);
    }
    for(let j=0;j<6;j++) {
      const y=-.183+j*.101;
      const x=s*(.649-(y-.08)*.242);
      const z=-.804+(y-.08)*.101;
      panel(hullDark,x,y,z,.057,.031,.016,s*.245);
      panel(ivory,x,y,z+.011,.024,.012,.009,s*.245);
      strip(j<2?accentHex:steel,x-s*.033,y,z-.01,.005,.039,.006,s*.245);
    }
    // A saddle under each side glass anchors the display to its console.
    addBox(solidParts,black,s*.421,-.319,-.951,.373,.231,.05,[0,-s*.34,0]);
    addBox(solidParts,steel,s*.425,-.21,-.955,.362,.013,.055,[0,-s*.34,0]);
    addBox(solidParts,hullMid,s*.427,-.428,-.837,.365,.066,.225,[.26,-s*.34,0]);
    for(let j=0;j<8;j++) {
      const x=s*(.252+j*.043);
      const z=-.807+j*.013;
      panel(black,x,-.407,z,.039,.046,.07);
      panel(j===7?0xcd552e:steel,x,-.391,z+.004,.032,.027,.038);
      strip(j===7?0xff9151:j%3===0?accentHex:ivory,x,-.383,z+.024,.017,.005,.003);
    }
    panel(black,s*.207,-.356,-.926,.043,.231,.053);
    for(let i=0;i<6;i++) {
      const y=-.275-i*.03;
      panel(steel,s*.208,y,-.891,.026,.018,.021);
      strip(i===0?accentHex:ivory,s*.207,y,-.877,.012,.005,.005);
    }
    panel(black,s*.334,.428,-.793,.226,.055,.044);
    for(let i=0;i<6;i++) {
      const x=s*(.258+i*.03);
      panel(steel,x,.424,-.763,.021,.033,.029);
      strip(i===1?0xffb14e:accentHex,x,.409,-.746,.012,.006,.006);
    }
    for(let i=0;i<4;i++){
      const x=s*(.085+i*.028);
      panel(hullMid,x,.427,-.789,.021,.024,.053);
      strip(i<2?accentHex:steel,x,.415,-.76,.013,.006,.014);
    }
  }
  panel(black,0,-.464,-.905,.445,.063,.115);
  panel(steel,0,-.446,-.849,.402,.008,.022);
  for(let j=-6;j<=6;j++) panel(hullMid,j*.029,-.467,-.836,.016,.025,.024);
  const frameMesh = new THREE.Mesh(
    mergeGeometries(solidParts),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.45 }),
  );
  const trimMesh = new THREE.Mesh(
    mergeGeometries(trimParts),
    new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  );
  rig.add(frameMesh, trimMesh);

  // Subtle curved canopy glass rim sheen along the corners
  const glassMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.78, 1.02),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { tint: { value: new THREE.Color(accentHex) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 vUv; uniform vec3 tint;
        void main(){
          vec2 p = vUv * 2.0 - 1.0;
          float edge = smoothstep(0.66, 1.04, length(p * vec2(0.92, 1.05)));
          float sweep = exp(-abs(p.y - p.x * 0.45 - 0.56) * 18.0) * 0.075;
          gl_FragColor = vec4(mix(tint, vec3(0.85, 0.94, 1.0), 0.5), (edge * 0.085 + sweep) * smoothstep(-.83,-.48,p.y));
        }`,
    }),
  );
  glassMesh.position.set(0, .064, -.73);
  glassMesh.scale.setScalar(.82);
  glassMesh.renderOrder = 8;
  rig.add(glassMesh);

  // ── 2. SINGLE MERGED 3-PANEL LIVE MFD MESH (1 DRAW CALL FOR ALL 3 SCREENS!) ──
  const mfdCanvas = makeCanvas(1024, 200);
  const mfdCtx = mfdCanvas?.getContext("2d") ?? null;
  let mfdTex = null;
  if (mfdCanvas) {
    mfdTex = new THREE.CanvasTexture(mfdCanvas);
    mfdTex.colorSpace = THREE.SRGBColorSpace;
    mfdTex.minFilter = THREE.LinearFilter;
    mfdTex.generateMipmaps = false;
  }
  const mfdMat = new THREE.MeshBasicMaterial({ map: mfdTex, color: 0xffffff, toneMapped: false });

  function makeMfdQuad(u0, u1, w, h, x, y, z, rotY) {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv;
    uv.setXY(0, u0, 1); uv.setXY(1, u1, 1); uv.setXY(2, u0, 0); uv.setXY(3, u1, 0);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, rotY, 0, "YXZ")),
      new THREE.Vector3(1, 1, 1),
    );
    g.applyMatrix4(m);
    return g.index ? g.toNonIndexed() : g;
  }

  // Left (Orbital Radar), Center (Systems/Status), Right (Live Provider Usage Bars)
  const mfdMesh = new THREE.Mesh(
    mergeGeometries([
      makeMfdQuad(0.0, 0.33, 0.329, 0.181, -0.42, -0.309, -0.86, 0.34),
      makeMfdQuad(0.335, 0.665, 0.37, 0.192, 0, -0.342, -0.917, 0),
      makeMfdQuad(0.67, 1.0, 0.329, 0.181, 0.42, -0.309, -0.86, -0.34),
    ], false),
    mfdMat,
  );
  mfdMesh.renderOrder = 6;
  rig.add(mfdMesh);

  // ── 3. PROJECTED HOLOGRAPHIC CANOPY GLASS HUD ─────────────────────────────
  const holoCanvas = makeCanvas(512, 320);
  const holoCtx = holoCanvas?.getContext("2d") ?? null;
  let holoTex = null;
  if (holoCanvas) {
    holoTex = new THREE.CanvasTexture(holoCanvas);
    holoTex.colorSpace = THREE.SRGBColorSpace;
    holoTex.minFilter = THREE.LinearFilter;
    holoTex.generateMipmaps = false;
  }
  const holoMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.84, 0.50),
    new THREE.MeshBasicMaterial({
      map: holoTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    }),
  );
  holoMesh.position.set(0, 0.05, -0.91);
  holoMesh.renderOrder = 9;
  rig.add(holoMesh);

  // Keep glass, bezel and keys together. Only the lower shell is widened
  // for a portrait display. The narrow outer consoles slide under the rim.
  const shell = [frameMesh,trimMesh].map(mesh=>{
    const pos=mesh.geometry.attributes.position;
    const base=pos.array.slice();
    return ratio=>{
      for(let i=0;i<pos.count;i++){
        if(base[i*3+1]>-.16) continue;
        const x=base[i*3], r=Math.abs(x);
        const slide=Math.min(.23,r)*Math.max(0,Math.min(1,(.65-r)/.42));
        pos.setX(i,x+Math.sign(x)*slide*(ratio-1));
      }
      pos.needsUpdate=true;
    };
  });
  let consoleScale;
  let lastPaint = -1, lastReadout, lastHorizon;

  function trim(ctx, text, maxW) {
    const s = String(text ?? "");
    if (ctx.measureText(s).width <= maxW) return s;
    let n = s.length;
    while (n > 2 && ctx.measureText(s.slice(0, n) + "…").width > maxW) n--;
    return s.slice(0, n) + "…";
  }

  function paintMFDs({ pilot, planet, nearby, nodes = [], speed = 0, boost = false }) {
    if (!mfdCtx || !mfdTex) return;
    const ctx = mfdCtx;
    ctx.fillStyle = "#040b18";
    ctx.fillRect(0, 0, 1024, 200);

    for (const [x, w, title] of [[4, 330, "ORBITAL RADAR"], [346, 332, "NAVIGATION"], [690, 330, "PROVIDERS   /   LEFT"]]) {
      ctx.fillStyle = "#071429";
      ctx.fillRect(x, 4, w, 192);
      ctx.strokeStyle = accentCss;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x + 1, 5, w - 2, 190);
      ctx.fillStyle = warm ? "rgba(255,184,86,0.18)" : "rgba(76,235,255,0.16)";
      ctx.fillRect(x + 2, 6, w - 4, 34);
      ctx.font = "700 20px monospace";
      ctx.fillStyle = accentCss;
      ctx.fillText(title, x + 12, 28);
    }

    // 1. LEFT MFD — Full Live Orbital Tactical Radar Scope
    const cx = 169, cy = 117, rMax = 69;
    ctx.strokeStyle = "rgba(110, 210, 255, 0.25)";
    ctx.lineWidth = 1.5;
    for (const r of [23, 46, rMax]) {
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - rMax, cy); ctx.lineTo(cx + rMax, cy);
    ctx.moveTo(cx, cy - rMax); ctx.lineTo(cx, cy + rMax);
    ctx.stroke();

    ctx.fillStyle = warm ? "rgba(255,190,99,0.11)" : "rgba(76,235,255,0.11)";
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, rMax, -Math.PI * 0.72, -Math.PI * 0.28);
    ctx.closePath();
    ctx.fill();

    const ch = Math.cos(pilot?.heading ?? 0);
    const sh = Math.sin(pilot?.heading ?? 0);
    for (const n of nodes) {
      const dx = n.x - (pilot?.x ?? 0);
      const dz = n.z - (pilot?.z ?? 0);
      const rx = (dx * ch - dz * sh) * 3.2;
      const ry = (dx * sh + dz * ch) * 3.2;
      const dist = Math.hypot(rx, ry);
      const scale = dist > rMax - 8 ? (rMax - 8) / dist : 1;
      const px = cx + rx * scale;
      const py = cy + ry * scale;
      const locked = nearby?.id === n.id;
      ctx.fillStyle = n.kind === "request" ? warnCss
        : n.kind === "planet" ? accentCss
        : n.kind === "provider" ? (n.status === "active" ? "#4cebff" : "#f5c26b")
        : n.kind === "moon" ? "#c2a8ff" : "#80ffbf";
      ctx.beginPath();
      ctx.arc(px, py, n.kind === "planet" ? 6 : locked ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (locked) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.8;
        ctx.strokeRect(px - 9, py - 9, 18, 18);
      }
    }
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8); ctx.lineTo(cx + 6, cy + 6); ctx.lineTo(cx - 6, cy + 6); ctx.closePath();
    ctx.fill();

    // The glass has roughly 200 CSS pixels across at a typical desk.
    // Keep the current environment and docking status in two large rows.
    ctx.fillStyle = "#f6fbff";
    ctx.font = "700 29px system-ui, sans-serif";
    ctx.fillText(trim(ctx, planet?.label ?? "Deep space", 302), 361, 75);
    ctx.font = "700 20px monospace";
    ctx.fillStyle = planet?.offline ? warnCss : accentCss;
    const mode = planet?.offline ? "OFFLINE" : boost ? "BOOST" : speed < .5 ? "HOLD" : "CRUISE";
    ctx.fillText(`${mode}   /   ${Math.round(speed)} m/s`, 361, 104);
    ctx.fillStyle = nearby ? "#482e16" : "#102c44";
    ctx.fillRect(356, 115, 312, 70);
    ctx.font = "700 18px monospace";
    ctx.fillStyle = nearby ? "#ffcd75" : "#a2c8ee";
    const task = nearby?.task;
    const desk = task && [task.connector || task.provider || task.source, task.title || task.task ||
      (task.observed?.length ? "Seen " + task.observed[0] : nearby.caption)].filter(Boolean).join(" · ");
    const dock = nearby?.equipment?.disabled ? nearby.equipment.status :
      nearby?.equipment?.status || nearby?.equipment?.tools?.[0] || nearby?.equipment?.summary || desk ||
      (nearby?.stats?.requests ? nearby.stats.requests+" waiting" : nearby?.stats?.summary);
    ctx.fillText(trim(ctx,(dock || (nearby ? "DOCK IN RANGE" : "FLIGHT PATH")).toUpperCase(),290),367,138);
    ctx.fillStyle = "#ffffff";
    ctx.font = "650 25px system-ui, sans-serif";
    ctx.fillText(trim(ctx, nearby?.id===planet?.id ? "Browse system" : nearby?.label ?? "Free flight", 289), 367, 170);

    // The detail view owns the full list of limits. These four short rows
    // use the same most constrained balance and never infer missing data.
    const list = planet?.providers ?? [];
    const focus = list.find(p=>p.id===nearby?.id);
    const provs = (focus ? [focus,...list.filter(p=>p!==focus)] : list).slice(0,4);
    if (!provs.length) {
      ctx.font = "650 23px system-ui, sans-serif";
      ctx.fillStyle = "#aec9e2";
      ctx.fillText("No providers in range", 706, 102);
    } else {
      provs.forEach((pr, idx) => {
        const y = 43 + idx * 37;
        const reading = pr.mainBalance;
        const value = pr.equipment?.disabled ? "OFF" : reading?.left?.replace(/\s+left$/i, "") ?? (pr.status === "active" ? "RUN" : "—");
        const tint = pr.equipment?.disabled ? "#91a5c8" : !reading ? "#abc8de" : reading.fraction <= .15 ? "#ff737e" :
          reading.fraction <= .35 ? "#ffc358" : accentCss;
        ctx.font = "700 22px monospace";
        ctx.fillStyle = tint;
        ctx.textAlign = "right";
        ctx.fillText(value, 1003, y + 22);
        ctx.textAlign = "left";
        const available = 251 - ctx.measureText(value).width;
        ctx.font = "650 23px system-ui, sans-serif";
        ctx.fillStyle = "#f2f8ff";
        ctx.fillText(trim(ctx, pr.label, available), 738, y + 22);
        ctx.fillStyle = pr.design && !pr.equipment?.disabled ? "#"+pr.design.accent.toString(16).padStart(6,"0") : "#718794";
        if (!paintBrand(ctx, pr.design?.key, 706, y)) ctx.fillRect(712,y+4,8,18);
        if (!reading || pr.equipment?.disabled) return;
        ctx.fillStyle = "#244363";
        ctx.fillRect(706, y + 27, 296, 5);
        ctx.fillStyle = tint;
        ctx.fillRect(706, y + 27, reading.fraction * 296, 5);
      });
    }

    mfdTex.needsUpdate = true;
  }

  function paintHolo({ heading, speed, boost, dx, dy, bank, pitchPx, nearby }) {
    if (!holoCtx || !holoTex) return;
    const ctx = holoCtx;
    ctx.clearRect(0, 0, 512, 320);

    const cx = 256, cy = 152;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(bank);

    ctx.strokeStyle = accentCss;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.72;
    for (const step of [-56, -28, 0, 28, 56]) {
      const y = step + pitchPx;
      if (Math.abs(y) > 96) continue;
      const gap = step === 0 ? 44 : 56;
      const len = step === 0 ? 112 : 84;
      ctx.beginPath();
      ctx.moveTo(-len, y); ctx.lineTo(-gap, y);
      ctx.moveTo(gap, y); ctx.lineTo(len, y);
      if (step !== 0) {
        const tick = step > 0 ? -7 : 7;
        ctx.moveTo(-gap, y); ctx.lineTo(-gap, y + tick);
        ctx.moveTo(gap, y); ctx.lineTo(gap, y + tick);
      }
      ctx.stroke();
    }
    ctx.restore();

    ctx.strokeStyle = accentCss;
    ctx.globalAlpha = 0.68;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(140, 28); ctx.lineTo(372, 28); ctx.stroke();
    ctx.font = "700 13px monospace";
    ctx.fillStyle = accentCss;
    ctx.textAlign = "center";
    ctx.fillText(`HDG ${String(heading).padStart(3, "0")}°`, cx, 20);

    ctx.globalAlpha = 0.82;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cx, cy, 114, Math.PI * 0.82, Math.PI * 1.18); ctx.stroke();
    ctx.strokeStyle = boost ? warnCss : accentCss;
    ctx.beginPath(); ctx.arc(cx, cy, 114, -Math.PI * 0.18, Math.PI * 0.18); ctx.stroke();
    ctx.textAlign = "left";
    ctx.fillStyle = accentCss;
    ctx.fillText(`${Math.round(speed)}`, 118, cy + 4);

    const ax = cx + dx;
    const ay = cy + dy;
    ctx.strokeStyle = nearby ? warnCss : accentCss;
    ctx.globalAlpha = 0.94;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ax, ay, 13, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ax - 22, ay); ctx.lineTo(ax - 13, ay);
    ctx.moveTo(ax + 13, ay); ctx.lineTo(ax + 22, ay);
    ctx.moveTo(ax, ay - 22); ctx.lineTo(ax, ay - 13);
    ctx.moveTo(ax, ay + 13); ctx.lineTo(ax, ay + 22);
    ctx.stroke();

    holoTex.needsUpdate = true;
  }

  function update({ camera, width, pilot, planet, nearby, nodes, speed, boost, rollAngle, aimX = 0, aimY = 0, now = 0, dt = 0 }) {
    root.position.copy(camera.position);
    root.quaternion.copy(camera.quaternion);

    // Anchor the cockpit to the display. Boost changes the external field
    // of view without shrinking the console. A narrow phone uses the single
    // centre instrument instead of cropping two side screens in half.
    const size = Math.tan(camera.fov * Math.PI / 360) / Math.tan(29 * Math.PI / 180);
    const single = camera.aspect < 1.16 || width < 720;
    const stretch = camera.aspect / 1.52;
    root.scale.set(size * stretch, size, 1);
    const ratio = single ? Math.max(1, Math.min(1.87, (width - 192) * 4.14 / width, 1 / stretch)) : 1;
    if (consoleScale !== ratio) {
      consoleScale = ratio;
      for (const fit of shell) fit(ratio);
      mfdMesh.scale.x = ratio;
    }
    mfdMesh.geometry.setDrawRange(single ? 6 : 0, single ? 6 : 18);
    const reticle = Math.min(1, 1.08 * camera.aspect);
    holoMesh.scale.set(reticle / stretch, reticle, 1);
    const targetX = -(pilot?.bank ?? 0) * 0.016;
    const targetY = -(pilot?.pitch ?? 0) * 0.028 + (boost ? Math.sin(now * 0.06) * 0.002 : 0);
    const targetZ = boost ? .009 : 0;
    const targetRoll = -(pilot?.bank ?? 0) * .033 + Math.sin(rollAngle) * .024;
    // The pilot can be redrawn on resize or a data change without advancing
    // time. Anchor a stationary rig exactly, and damp flight in seconds.
    if (dt > 0) {
      const blend = 1 - Math.exp(-10 * dt);
      rig.position.x += (targetX - rig.position.x) * blend;
      rig.position.y += (targetY - rig.position.y) * blend;
      rig.position.z += (targetZ - rig.position.z) * blend;
      rig.rotation.z += (targetRoll - rig.rotation.z) * blend;
    } else {
      rig.position.set(targetX, targetY, targetZ);
      rig.rotation.z = targetRoll;
    }

    const heading = (Math.round(-pilot.heading * 180 / Math.PI) % 360 + 360) % 360;
    const readout = [planet?.id, nearby?.id, Math.round(speed), boost, heading].join("/");
    if (lastPaint < 0 || now - lastPaint > 95 || (now === lastPaint && readout !== lastReadout) ||
        (!speed && readout !== lastReadout)) {
      lastReadout = readout;
      lastPaint = now;
      paintMFDs({ pilot, planet, nearby, nodes, speed, boost });
    }
    // Looking straight up or moving the reticle can leave the heading,
    // speed and effects clock unchanged. Update just the projection.
    // Use the same screen pixels to draw and compare. The final subpixel
    // step must not leave the reticle a fraction away from its origin.
    const dx = Math.round(aimX * 92), dy = Math.round(aimY * 60);
    const pitchPx = Math.round((pilot.pitch ?? 0) * 140);
    const bank = Math.round(-(pilot.bank ?? 0) * .45 * 114) / 114;
    const horizon = [readout, pitchPx, bank, dx, dy].join("/");
    if (horizon !== lastHorizon) {
      lastHorizon = horizon;
      paintHolo({ heading, speed, boost, dx, dy, bank, pitchPx, nearby });
    }
  }

  function invalidate() { lastPaint = -1; lastHorizon = undefined; }

  function dispose() {
    root.traverse((obj) => {
      obj.geometry?.dispose?.();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        m?.map?.dispose?.();
        m?.dispose?.();
      }
    });
  }

  return { root, update, invalidate, dispose };
}
