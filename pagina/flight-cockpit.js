import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const HAS_CANVAS = typeof document !== "undefined" && typeof document.createElement === "function";

function makeCanvas(w, h) {
  if (!HAS_CANVAS) return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/**
 * First-Person 3D Sculpted Star Citizen × Star Fox Cockpit (only 5 draw calls!):
 * - Curved brushed-titanium & carbon canopy A-pillars + upper bow arch visibly
 *   framing the outer edges of the viewport while keeping the center panoramic!
 * - Raised angled physical dashboard displaying ALL 3 LIVE HIGH-DPI MFDs completely
 *   unclipped (Left: Tactical Orbital Radar · Center: Flight Telemetry · Right: Live Provider Bars!)
 * - Projected 3D Holographic Canopy HUD (Artificial Horizon, Pitch Ladder, Heading Tape, Aim Pipper)
 * - Smooth G-force inertia & banking lag!
 */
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

  // Sculpted Star Citizen canopy A-pillar struts & upper bow arch visibly framing the 16:9 corners!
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
          gl_FragColor = vec4(mix(tint, vec3(0.85, 0.94, 1.0), 0.5), edge * 0.13 + sweep);
        }`,
    }),
  );
  glassMesh.position.set(0, 0.08, -0.90);
  glassMesh.renderOrder = 8;
  rig.add(glassMesh);

  // ── 2. SINGLE MERGED 3-PANEL LIVE MFD MESH (1 DRAW CALL FOR ALL 3 SCREENS!) ──
  const mfdCanvas = makeCanvas(1024, 300);
  const mfdCtx = mfdCanvas?.getContext("2d") ?? null;
  let mfdTex = null;
  if (mfdCanvas) {
    mfdTex = new THREE.CanvasTexture(mfdCanvas);
    mfdTex.colorSpace = THREE.SRGBColorSpace;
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
  // Positioned cleanly IN FRONT of the console backing so ALL 3 live screens are 100% unclipped!
  const mfdMesh = new THREE.Mesh(
    mergeGeometries([
      makeMfdQuad(0.0, 0.33, 0.34, 0.21, -0.44, -0.345, -0.84, 0.34),
      makeMfdQuad(0.335, 0.665, 0.36, 0.19, 0, -0.35, -0.92, 0),
      makeMfdQuad(0.67, 1.0, 0.34, 0.21, 0.44, -0.345, -0.84, -0.34),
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

  let lastPaint = -1;
  let swayX = 0, swayY = 0, swayRoll = 0, swayZ = 0;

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
    ctx.fillRect(0, 0, 1024, 300);

    for (const [x, w, title] of [[4, 330, "ORBITAL RADAR"], [346, 332, "FLIGHT TELEMETRY"], [690, 330, "PROVIDER SYSTEMS"]]) {
      ctx.fillStyle = "#071429";
      ctx.fillRect(x, 4, w, 292);
      ctx.strokeStyle = accentCss;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(x + 1, 5, w - 2, 290);
      ctx.fillStyle = warm ? "rgba(255,184,86,0.18)" : "rgba(76,235,255,0.16)";
      ctx.fillRect(x + 2, 6, w - 4, 32);
      ctx.font = "700 16px monospace";
      ctx.fillStyle = accentCss;
      ctx.fillText(title, x + 12, 28);
    }

    // 1. LEFT MFD — Full Live Orbital Tactical Radar Scope
    const cx = 169, cy = 166, rMax = 104;
    ctx.strokeStyle = "rgba(110, 210, 255, 0.25)";
    ctx.lineWidth = 1.5;
    for (const r of [35, 70, rMax]) {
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
      const rx = (dx * ch - dz * sh) * 4.2;
      const ry = (dx * sh + dz * ch) * 4.2;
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
      ctx.arc(px, py, n.kind === "planet" ? 8 : locked ? 6 : 4, 0, Math.PI * 2);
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

    // 2. CENTER MFD — Systems & Locked Target
    ctx.font = "700 22px system-ui, sans-serif";
    ctx.fillStyle = "#f4faff";
    ctx.fillText(trim(ctx, planet?.label ?? "DEEP SPACE", 300), 360, 72);
    ctx.font = "700 14px monospace";
    ctx.fillStyle = planet?.offline ? "#9aa9c0" : "#56f2a6";
    ctx.fillText(planet?.offline ? "SYSTEM OFFLINE" : "ONLINE · READ-ONLY LINK", 360, 96);

    ctx.fillStyle = "#b5d6f5";
    ctx.fillText(`VEL ${String(Math.round(speed)).padStart(2, "0")} M/S`, 360, 134);
    ctx.fillStyle = boost ? warnCss : accentCss;
    ctx.fillText(boost ? "AFTERBURNER" : "CRUISE", 536, 134);

    ctx.fillStyle = "#10243f";
    ctx.fillRect(360, 144, 300, 16);
    ctx.fillStyle = boost ? warnCss : accentCss;
    ctx.fillRect(362, 146, Math.max(12, Math.min(296, Math.round((speed / 19) * 296))), 12);

    ctx.strokeStyle = nearby ? warnCss : "rgba(120,190,255,0.32)";
    ctx.lineWidth = 2;
    ctx.strokeRect(360, 178, 300, 96);
    ctx.font = "700 14px monospace";
    ctx.fillStyle = nearby ? warnCss : "#8bb2d6";
    ctx.fillText(nearby ? "TARGET LOCK · ENTER DOCK" : "SCANNING SECTOR", 372, 202);
    ctx.font = "700 18px system-ui, sans-serif";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(trim(ctx, nearby ? nearby.label : "Approach any moon or station", 276), 372, 232);
    ctx.font = "600 13px monospace";
    ctx.fillStyle = accentCss;
    ctx.fillText(trim(ctx, nearby ? (nearby.signal || nearby.caption || "") : "C: Star Fox · V: Map · Q/E: Roll", 276), 372, 258);

    // 3. RIGHT MFD — Full Live Provider Telemetry Bars
    const provs = (planet?.providers ?? []).slice(0, 4);
    if (!provs.length) {
      ctx.font = "700 15px monospace";
      ctx.fillStyle = "#8aa7c7";
      ctx.fillText("NO PROVIDERS IN SECTOR", 706, 102);
    } else {
      provs.forEach((pr, idx) => {
        const y = 62 + idx * 56;
        ctx.font = "700 16px system-ui, sans-serif";
        ctx.fillStyle = "#f2f8ff";
        ctx.fillText(trim(ctx, pr.label, 195), 706, y + 14);
        const frac = pr.balances?.[0]?.fraction;
        const active = pr.status === "active";
        ctx.font = "700 14px monospace";
        ctx.fillStyle = active ? "#4cebff" : "#ffca73";
        const pct = typeof frac === "number" ? `${Math.round(frac * 100)}%` : (active ? "RUN" : "IDLE");
        ctx.fillText(pct, 960, y + 14);
        ctx.fillStyle = "#10233d";
        ctx.fillRect(706, y + 24, 296, 16);
        const fillW = typeof frac === "number" ? Math.max(8, Math.round(frac * 292)) : (active ? 196 : 82);
        ctx.fillStyle = typeof frac === "number" && frac <= 0.15 ? "#ff5c6c" : active ? "#4cebff" : "#f5b84c";
        ctx.fillRect(708, y + 26, fillW, 12);
      });
    }

    mfdTex.needsUpdate = true;
  }

  function paintHolo({ pilot, speed = 0, boost = false, aimX = 0, aimY = 0, nearby }) {
    if (!holoCtx || !holoTex) return;
    const ctx = holoCtx;
    ctx.clearRect(0, 0, 512, 320);

    const cx = 256, cy = 152;
    const bank = -(pilot?.bank ?? 0) * 0.45;
    const pitchPx = (pilot?.pitch ?? 0) * 140;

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

    const deg = (((-(pilot?.heading ?? 0) * 180 / Math.PI) % 360) + 360) % 360;
    ctx.strokeStyle = accentCss;
    ctx.globalAlpha = 0.68;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(140, 28); ctx.lineTo(372, 28); ctx.stroke();
    ctx.font = "700 13px monospace";
    ctx.fillStyle = accentCss;
    ctx.textAlign = "center";
    ctx.fillText(`HDG ${String(Math.round(deg)).padStart(3, "0")}°`, cx, 20);

    ctx.globalAlpha = 0.82;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(cx, cy, 114, Math.PI * 0.82, Math.PI * 1.18); ctx.stroke();
    ctx.strokeStyle = boost ? warnCss : accentCss;
    ctx.beginPath(); ctx.arc(cx, cy, 114, -Math.PI * 0.18, Math.PI * 0.18); ctx.stroke();
    ctx.textAlign = "left";
    ctx.fillStyle = accentCss;
    ctx.fillText(`${Math.round(speed)}`, 118, cy + 4);

    const ax = cx + aimX * 92;
    const ay = cy + aimY * 60;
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

  function update({ camera, pilot, planet, nearby, nodes, speed, boost, rollAngle, aimX = 0, aimY = 0, now = 0 }) {
    root.position.copy(camera.position);
    root.quaternion.copy(camera.quaternion);

    const targetX = -(pilot?.bank ?? 0) * 0.04;
    const targetY = -(pilot?.pitch ?? 0) * 0.028 + (boost ? Math.sin(now * 0.06) * 0.002 : 0);
    const targetZ = boost ? 0.036 : 0;
    const targetRoll = -(pilot?.bank ?? 0) * 0.07 + rollAngle * 0.16;
    swayX += (targetX - swayX) * 0.16;
    swayY += (targetY - swayY) * 0.16;
    swayZ += (targetZ - swayZ) * 0.14;
    swayRoll += (targetRoll - swayRoll) * 0.18;
    rig.position.set(swayX, swayY, swayZ);
    rig.rotation.set(0, 0, swayRoll);

    if (lastPaint < 0 || now - lastPaint > 95) {
      lastPaint = now;
      paintMFDs({ pilot, planet, nearby, nodes, speed, boost });
      paintHolo({ pilot, speed, boost, aimX, aimY, nearby });
    }
  }

  function invalidate() { lastPaint = -1; }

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
