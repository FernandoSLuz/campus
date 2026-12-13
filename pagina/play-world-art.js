import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const HAS_CANVAS = typeof document !== "undefined" && typeof document.createElement === "function";

/**
 * Shared procedural PBR environment map so metallic frames, glass curtain walls,
 * polished floors and monitors pick up realistic reflections without external HDRIs.
 */
export function applyStudioLighting(renderer, scene, theme, { light = false } = {}) {
  const orbital = theme === "orbital";
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = orbital ? 1.12 : 1.06;

  let envTarget = null;
  let envMap = null;
  if (!light && renderer?.capabilities?.isWebGL2 !== false) {
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new RoomEnvironment();
      envTarget = pmrem.fromScene(envScene, 0.04);
      envMap = envTarget.texture;
      scene.environment = envMap;
      if ("environmentIntensity" in scene) scene.environmentIntensity = orbital ? 0.85 : 0.92;
      envScene.dispose();
      pmrem.dispose();
    } catch {
      envTarget = null;
    }
  }
  return {
    dispose() {
      if (scene.environment === envMap) scene.environment = null;
      envTarget?.dispose();
    },
  };
}

function makeCanvas(width, height) {
  if (!HAS_CANVAS) return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Generate a lightweight procedural repeating architectural surface texture
 * (polished travertine tiles for Studio, brushed titanium deck plates for Orbital).
 */
export function createFloorTexture(theme) {
  const canvas = makeCanvas(256, 256);
  if (!canvas) return null;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const orbital = theme === "orbital";
  ctx.fillStyle = orbital ? "#22304b" : "#ded2bf";
  ctx.fillRect(0, 0, 256, 256);

  // Subtle architectural tile seams & micro-variation
  const tile = 64;
  for (let y = 0; y < 256; y += tile) {
    for (let x = 0; x < 256; x += tile) {
      const shade = ((x * 7 + y * 13) % 19) - 9;
      ctx.fillStyle = orbital
        ? `rgba(${38 + shade}, ${54 + shade}, ${82 + shade}, 0.42)`
        : `rgba(${228 + shade}, ${214 + shade}, ${194 + shade}, 0.45)`;
      ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
      ctx.strokeStyle = orbital ? "rgba(116, 178, 224, 0.16)" : "rgba(116, 98, 78, 0.18)";
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, tile - 2, tile - 2);
      if (orbital) {
        ctx.fillStyle = "rgba(125, 226, 240, 0.14)";
        ctx.fillRect(x + 6, y + 6, 4, 4);
        ctx.fillRect(x + tile - 10, y + tile - 10, 4, 4);
      }
    }
  }
  // Fine stone / brushed grain
  for (let i = 0; i < 420; i++) {
    const px = (i * 73) % 256;
    const py = (i * 139) % 256;
    ctx.fillStyle = orbital ? "rgba(255,255,255,0.035)" : "rgba(80,62,46,0.045)";
    ctx.fillRect(px, py, orbital ? 12 : 3, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Unified High-DPI Signage Atlas: packs ALL architectural maps, building signs,
 * directional wayfinding arrows, floor plaques, room headers, live monitors and
 * provider rack usage gauges onto ONE shared CanvasTexture (= 1 single draw call!).
 */
export function createSignAtlas(theme) {
  const orbital = theme === "orbital";
  const W = 2048;
  const H = 1024;
  const canvas = makeCanvas(W, H);
  const ctx = canvas?.getContext("2d") ?? null;
  if (ctx) {
    ctx.fillStyle = orbital ? "#0a1224" : "#1a2433";
    ctx.fillRect(0, 0, W, H);
  }

  let cursorX = 8;
  let cursorY = 8;
  let rowH = 0;
  const quads = [];

  function alloc(w, h) {
    const pw = Math.min(W - 16, Math.max(64, Math.ceil(w)));
    const ph = Math.min(H - 16, Math.max(32, Math.ceil(h)));
    if (cursorX + pw + 8 > W) {
      cursorX = 8;
      cursorY += rowH + 8;
      rowH = 0;
    }
    if (cursorY + ph + 8 > H) {
      // Fallback safely to last valid slot if saturated
      return { x: 8, y: Math.max(8, H - ph - 8), w: pw, h: ph };
    }
    const rect = { x: cursorX, y: cursorY, w: pw, h: ph };
    cursorX += pw + 8;
    rowH = Math.max(rowH, ph);
    return rect;
  }

  function trimText(text, maxWidth) {
    if (!ctx) return String(text ?? "");
    const raw = String(text ?? "").trim();
    if (ctx.measureText(raw).width <= maxWidth) return raw;
    let lo = 0;
    let hi = raw.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (ctx.measureText(raw.slice(0, mid) + "…").width <= maxWidth) lo = mid;
      else hi = mid - 1;
    }
    return raw.slice(0, Math.max(1, lo)) + "…";
  }

  function roundedRect(x, y, w, h, r) {
    if (!ctx) return;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function placePanel(rect, { x, y, z, width, height, rotY = 0, rotX = 0, doubleSided = false }) {
    const u0 = (rect.x + 1) / W;
    const u1 = (rect.x + rect.w - 1) / W;
    const v1 = 1 - (rect.y + 1) / H;
    const v0 = 1 - (rect.y + rect.h - 1) / H;

    const makeFace = (flip) => {
      const g = new THREE.PlaneGeometry(width, height);
      const uv = g.attributes.uv;
      uv.setXY(0, u0, v1);
      uv.setXY(1, u1, v1);
      uv.setXY(2, u0, v0);
      uv.setXY(3, u1, v0);
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY + (flip ? Math.PI : 0), 0, "YXZ")),
        new THREE.Vector3(1, 1, 1),
      );
      g.applyMatrix4(m);
      return g.index ? g.toNonIndexed() : g;
    };
    quads.push(makeFace(false));
    if (doubleSided) quads.push(makeFace(true));
  }

  const STATUS_COLOR = {
    waiting: "#ffb732",
    active: "#4da3ff",
    done: "#38d98a",
    error: "#ff5c6c",
    offline: "#8d99ae",
    idle: orbital ? "#6be5f5" : "#4ca599",
  };

  /** Crisp illuminated Campus Directory Map Board painted on the kiosk. */
  function addCampusMap({ title, subtitle, environments = [], currentId, x, y, z, width, height, rotY = 0, rotX = 0 }) {
    const rect = alloc(512, 360);
    if (ctx) {
      const { x: rx, y: ry, w, h } = rect;
      // Glass dark architectural backdrop
      const grad = ctx.createLinearGradient(rx, ry, rx, ry + h);
      grad.addColorStop(0, orbital ? "#0a1930" : "#152232");
      grad.addColorStop(1, orbital ? "#060e1f" : "#1c2d3d");
      ctx.fillStyle = grad;
      ctx.fillRect(rx, ry, w, h);

      // Subtle blueprint grid
      ctx.strokeStyle = orbital ? "rgba(96, 224, 245, 0.11)" : "rgba(255, 214, 148, 0.09)";
      ctx.lineWidth = 1;
      for (let gx = rx + 24; gx < rx + w; gx += 32) {
        ctx.beginPath(); ctx.moveTo(gx, ry + 64); ctx.lineTo(gx, ry + h - 14); ctx.stroke();
      }
      for (let gy = ry + 64; gy < ry + h; gy += 32) {
        ctx.beginPath(); ctx.moveTo(rx + 14, gy); ctx.lineTo(rx + w - 14, gy); ctx.stroke();
      }

      // Header bar
      ctx.fillStyle = orbital ? "#0f2948" : "#22374a";
      ctx.fillRect(rx, ry, w, 62);
      ctx.fillStyle = orbital ? "#6be5f5" : "#f5b84c";
      ctx.fillRect(rx, ry + 59, w, 3);

      ctx.font = "700 22px system-ui, -apple-system, sans-serif";
      ctx.fillStyle = "#f4f8ff";
      ctx.fillText(trimText(title || "CAMPUS DIRECTORY", w - 36), rx + 18, ry + 30);
      ctx.font = "600 13px system-ui, -apple-system, sans-serif";
      ctx.fillStyle = orbital ? "#8ce8f8" : "#ffd68a";
      ctx.fillText(trimText(subtitle || "WALK INSIDE ANY BUILDING · ENTER FOR FAST TRAVEL", w - 36), rx + 18, ry + 50);

      // Site map diagram on the left half + building index on the right
      const list = environments.length ? environments.slice(0, 5) : [
        { id: "main", label: "Main Studio", local: true, offline: false, floorCount: 2, threadCount: 6 },
      ];
      const mapX = rx + 18, mapY = ry + 78, mapW = 212, mapH = h - 102;
      ctx.strokeStyle = orbital ? "rgba(107, 229, 245, 0.38)" : "rgba(245, 184, 76, 0.38)";
      ctx.lineWidth = 2;
      roundedRect(mapX, mapY, mapW, mapH, 10);
      ctx.stroke();

      // Main promenade line
      ctx.strokeStyle = orbital ? "rgba(107, 229, 245, 0.55)" : "rgba(255, 220, 160, 0.55)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(mapX + 24, mapY + mapH - 28);
      ctx.lineTo(mapX + mapW - 20, mapY + mapH - 28);
      ctx.stroke();

      // "YOU ARE HERE" glowing marker
      ctx.fillStyle = "#ff5c6c";
      ctx.beginPath();
      ctx.arc(mapX + 32, mapY + mapH - 28, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = "700 11px system-ui, sans-serif";
      ctx.fillStyle = "#ffccd2";
      ctx.fillText("YOU ARE HERE", mapX + 46, mapY + mapH - 24);

      // Mini building footprints in site plan
      const slots = list.length;
      const bw = Math.min(48, Math.floor((mapW - 36) / Math.max(1, slots)) - 8);
      list.forEach((env, idx) => {
        const bx = mapX + 22 + idx * (bw + 10);
        const bh = Math.min(118, 44 + Math.max(1, env.floorCount || 1) * 20);
        const by = mapY + mapH - 52 - bh;
        const active = env.id === currentId || (!currentId && idx === 0);
        ctx.fillStyle = env.offline
          ? "rgba(130, 145, 168, 0.35)"
          : active
            ? (orbital ? "rgba(92, 225, 242, 0.42)" : "rgba(245, 184, 76, 0.44)")
            : "rgba(100, 155, 210, 0.25)";
        ctx.strokeStyle = env.offline ? "#8d99ae" : active ? (orbital ? "#6be5f5" : "#ffd066") : "#6e9bc4";
        ctx.lineWidth = active ? 2.5 : 1.5;
        roundedRect(bx, by, bw, bh, 5);
        ctx.fill();
        ctx.stroke();
        ctx.font = "700 13px system-ui, sans-serif";
        ctx.fillStyle = "#ffffff";
        ctx.fillText(String.fromCharCode(65 + idx), bx + bw / 2 - 5, by + 20);
      });

      // Right column: Building Directory Legend
      const colX = rx + 244;
      const colW = w - 260;
      list.forEach((env, idx) => {
        const rowY = ry + 80 + idx * 50;
        const active = env.id === currentId || (!currentId && idx === 0);
        ctx.fillStyle = active ? (orbital ? "rgba(85,229,255,0.16)" : "rgba(245,184,76,0.16)") : "rgba(255,255,255,0.04)";
        roundedRect(colX, rowY, colW, 42, 7);
        ctx.fill();

        const dotColor = env.offline ? "#8d99ae" : env.alarm ? "#ffb732" : "#38d98a";
        ctx.fillStyle = dotColor;
        ctx.beginPath();
        ctx.arc(colX + 16, rowY + 21, 5.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.font = "700 15px system-ui, sans-serif";
        ctx.fillStyle = "#ffffff";
        const code = `BLDG ${String.fromCharCode(65 + idx)} · `;
        ctx.fillText(trimText(code + env.label, colW - 36), colX + 30, rowY + 18);

        ctx.font = "500 12px system-ui, sans-serif";
        ctx.fillStyle = env.offline ? "#a9b7cc" : env.alarm ? "#ffd275" : (orbital ? "#8ce8f8" : "#c7deef");
        const activeF = Math.max(1, (env.floors ?? []).filter((f) => f.threadCount > 0).length || env.floorCount || 1);
        const meta = env.offline
          ? "OFFLINE · VIEW STATUS"
          : `${activeF}F · ${env.threadCount ?? 0} chats${env.local ? " · THIS PC" : ""}`;
        ctx.fillText(trimText(meta, colW - 36), colX + 30, rowY + 35);
      });
    }
    placePanel(rect, { x, y, z, width, height, rotY, rotX });
  }

  /** Crisp Building Rooftop / Overhead Zone Sign (e.g. "LYRA STATION · THIS MACHINE", "DATA CENTER"). */
  function addSign({ title, subtitle = "", accent, status = "idle", arrow = "", x, y, z, width, height, rotY = 0, rotX = 0, doubleSided = false }) {
    const rect = alloc(384, 112);
    if (ctx) {
      const { x: rx, y: ry, w, h } = rect;
      const bar = accent || STATUS_COLOR[status] || (orbital ? "#6be5f5" : "#f5b84c");
      ctx.fillStyle = orbital ? "#0b172c" : "#172334";
      ctx.fillRect(rx, ry, w, h);

      // Left glowing accent stripe + top/bottom crisp hairline
      ctx.fillStyle = bar;
      ctx.fillRect(rx, ry, 14, h);
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.fillRect(rx + 14, ry, w - 14, 2);
      ctx.fillRect(rx + 14, ry + h - 2, w - 14, 2);

      const leftPad = 28;
      const arrowW = arrow ? 52 : 0;
      if (arrow) {
        ctx.font = "800 44px system-ui, sans-serif";
        ctx.fillStyle = bar;
        ctx.fillText(arrow, rx + w - 52, ry + 70);
      }

      ctx.font = subtitle ? "700 30px system-ui, -apple-system, sans-serif" : "700 36px system-ui, -apple-system, sans-serif";
      ctx.fillStyle = "#f7fbff";
      ctx.fillText(trimText(title, w - leftPad - arrowW - 14), rx + leftPad, subtitle ? ry + 50 : ry + 68);

      if (subtitle) {
        ctx.font = "600 18px system-ui, -apple-system, sans-serif";
        ctx.fillStyle = bar;
        ctx.fillText(trimText(subtitle.toUpperCase(), w - leftPad - arrowW - 14), rx + leftPad, ry + 86);
      }
    }
    placePanel(rect, { x, y, z, width, height, rotY, rotX, doubleSided });
  }

  /** Live Provider Server Rack Panel with painted graphical usage gauge! */
  function addRackDisplay({ label, signal = "", fraction = null, status = "idle", x, y, z, width, height, rotY = 0 }) {
    const rect = alloc(256, 160);
    if (ctx) {
      const { x: rx, y: ry, w, h } = rect;
      const active = status === "active";
      ctx.fillStyle = "#091322";
      ctx.fillRect(rx, ry, w, h);
      ctx.strokeStyle = active ? "#55e5ff" : "#3a506b";
      ctx.lineWidth = 4;
      ctx.strokeRect(rx + 2, ry + 2, w - 4, h - 4);

      ctx.font = "700 24px system-ui, sans-serif";
      ctx.fillStyle = "#f2f8ff";
      ctx.fillText(trimText(label, w - 28), rx + 14, ry + 38);

      ctx.font = "600 16px system-ui, sans-serif";
      ctx.fillStyle = active ? "#6be5f5" : "#f5c26b";
      ctx.fillText(trimText(signal || (active ? "ACTIVE" : "STANDBY"), w - 28), rx + 14, ry + 66);

      // Usage tank bar
      const bx = rx + 14, by = ry + 88, bw = w - 28, bh = 24;
      ctx.fillStyle = "#16263d";
      roundedRect(bx, by, bw, bh, 6);
      ctx.fill();
      if (typeof fraction === "number" && Number.isFinite(fraction)) {
        const clamped = Math.max(0, Math.min(1, fraction));
        ctx.fillStyle = clamped <= 0.15 ? "#ff5c6c" : clamped <= 0.35 ? "#ffb732" : "#38d98a";
        if (clamped > 0.01) {
          roundedRect(bx + 2, by + 2, Math.max(8, (bw - 4) * clamped), bh - 4, 4);
          ctx.fill();
        }
      } else {
        ctx.fillStyle = active ? "#4da3ff" : "#4b6280";
        roundedRect(bx + 2, by + 2, (bw - 4) * (active ? 0.65 : 0.25), bh - 4, 4);
        ctx.fill();
      }

      // Status LED row
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i < (active ? 5 : 2) ? (active ? "#55e5ff" : "#f5b84c") : "#23364f";
        ctx.fillRect(rx + 14 + i * 38, ry + 128, 28, 12);
      }
    }
    placePanel(rect, { x, y, z, width, height, rotY });
  }

  /** Glowing workstation monitor screen with crisp code lines & status bar. */
  function addMonitorScreen({ label, status = "idle", x, y, z, width, height, rotY = 0 }) {
    const rect = alloc(220, 128);
    if (ctx) {
      const { x: rx, y: ry, w, h } = rect;
      const bar = STATUS_COLOR[status] || "#6be5f5";
      ctx.fillStyle = "#0a1424";
      ctx.fillRect(rx, ry, w, h);
      ctx.fillStyle = bar;
      ctx.fillRect(rx, ry, w, 24);
      ctx.font = "700 13px system-ui, sans-serif";
      ctx.fillStyle = "#08101c";
      ctx.fillText(trimText(label, w - 16), rx + 8, ry + 16);

      // Stylized code/terminal lines
      const widths = [0.76, 0.52, 0.86, 0.64, 0.44, 0.72];
      widths.forEach((ratio, i) => {
        ctx.fillStyle = i === 1 ? bar : i % 2 ? "#7bb8ff" : "#cfe6ff";
        ctx.fillRect(rx + 12 + (i % 3) * 10, ry + 36 + i * 14, (w - 42) * ratio, 6);
      });
    }
    placePanel(rect, { x, y, z, width, height, rotY });
  }

  function buildMesh() {
    if (!quads.length) return null;
    const geometry = mergeGeometries(quads, false);
    let texture = null;
    if (canvas) {
      texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      texture.needsUpdate = true;
    }
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      color: 0xffffff,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = "architectural-signage-atlas";
    return mesh;
  }

  return { addCampusMap, addSign, addRackDisplay, addMonitorScreen, buildMesh };
}

/**
 * Architectural PBR Scenery Builder:
 * Batches geometry into just 4 lean PBR materials:
 *  0: matte/stone/wood vertex-colored MeshStandardMaterial
 *  1: brushed metallic aluminum/steel MeshStandardMaterial
 *  2: translucent reflective glass MeshStandardMaterial
 *  3: bright emissive architectural lighting strips MeshBasicMaterial
 */
export function createArchBuilder(theme) {
  const orbital = theme === "orbital";
  const p = orbital ? {
    plaza: 0x20314e, floor: 0x2b4064, wall: 0x1e2e4a, wallAlt: 0x283c5e,
    wood: 0x344e7a, metal: 0x7a96bf, metalDark: 0x354b6e, glass: 0x4da0d4,
    roof: 0x324873, accent: 0x55e5ff, warm: 0xffb856, green: 0x2fa886,
    white: 0xe6f6ff, danger: 0xff5c6c, offline: 0x4b586e,
  } : {
    plaza: 0xdfd3bf, floor: 0xf2e8d9, wall: 0xf7f2e8, wallAlt: 0xe7dac7,
    wood: 0xc28351, metal: 0x76899c, metalDark: 0x445566, glass: 0x7fc0d1,
    roof: 0x4a5f73, accent: 0x3ba89a, warm: 0xf2ae46, green: 0x4f8c60,
    white: 0xfffaf0, danger: 0xd94f5c, offline: 0x75808f,
  };

  const buckets = { matte: [], metal: [], glass: [], lit: [] };
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const ico = new THREE.IcosahedronGeometry(1, 1);
  const cylCache = new Map();
  const matrix = new THREE.Matrix4();
  const color = new THREE.Color();

  function addPart(bucket, source, hex, x, y, z, w, h, d, rot = null) {
    matrix.compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot ?? [0, 0, 0]))),
      new THREE.Vector3(w, h, d),
    );
    const g = source.index ? source.toNonIndexed() : source.clone();
    g.applyMatrix4(matrix);
    g.deleteAttribute("uv");
    const count = g.attributes.position.count;
    const rgb = new Float32Array(count * 3);
    color.setHex(hex);
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
    g.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    buckets[bucket].push(g);
    return g;
  }

  function box(x, y, z, w, h, d, hex, { bucket = "matte", rot = null } = {}) {
    return addPart(bucket, cube, hex, x, y, z, w, h, d, rot);
  }
  function metal(x, y, z, w, h, d, hex = p.metal, rot = null) {
    return addPart("metal", cube, hex, x, y, z, w, h, d, rot);
  }
  function glass(x, y, z, w, h, d, hex = p.glass, rot = null) {
    return addPart("glass", cube, hex, x, y, z, w, h, d, rot);
  }
  function lit(x, y, z, w, h, d, hex = p.accent, rot = null) {
    return addPart("lit", cube, hex, x, y, z, w, h, d, rot);
  }
  function pillar(x, y, z, r, h, hex, { top = 1, seg = 10, bucket = "matte" } = {}) {
    const key = `${top}:${seg}`;
    if (!cylCache.has(key)) cylCache.set(key, new THREE.CylinderGeometry(top, 1, 1, seg, 1, false));
    return addPart(bucket, cylCache.get(key), hex, x, y, z, r, h, r);
  }
  function foliage(x, y, z, s, idx = 0) {
    const leaf = [0x4c8d5e, 0x629e68, 0x3f7e6c, 0xd4857a][idx % 4];
    pillar(x, y + s * 0.85, z, s * 0.14, s * 1.7, 0x6d4b37, { top: 0.72, seg: 7 });
    addPart("matte", ico, leaf, x, y + s * 2.05, z, s * 1.05, s * 1.28, s * 1.05);
    addPart("matte", ico, leaf, x + s * 0.56, y + s * 1.75, z + s * 0.22, s * 0.68, s * 0.78, s * 0.68);
  }

  /** Textured tiled ground slab for crisp perspective scale & depth cues. */
  function tiledFloor(x, y, z, width, depth, repeatScale = 2.6) {
    const tex = createFloorTexture(theme);
    if (tex) tex.repeat.set(Math.max(1, width / repeatScale), Math.max(1, depth / repeatScale));
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({
        color: tex ? 0xffffff : p.plaza,
        map: tex,
        roughness: orbital ? 0.36 : 0.62,
        metalness: orbital ? 0.42 : 0.06,
      }),
    );
    mesh.position.set(x, y, z);
    return mesh;
  }

  function finish(extras = []) {
    const root = new THREE.Group();
    const specs = [
      ["matte", new THREE.MeshStandardMaterial({ vertexColors: true, roughness: orbital ? 0.58 : 0.78, metalness: orbital ? 0.14 : 0.04 })],
      ["metal", new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.44 })],
      ["lit", new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })],
      ["glass", new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.12, metalness: 0.2, transparent: true, opacity: orbital ? 0.32 : 0.26,
        depthWrite: false, side: THREE.DoubleSide,
      })],
    ];
    for (const [name, material] of specs) {
      if (!buckets[name].length) {
        material.dispose();
        continue;
      }
      const mesh = new THREE.Mesh(mergeGeometries(buckets[name], false), material);
      mesh.name = `arch-${name}`;
      if (name === "glass") mesh.renderOrder = 3;
      root.add(mesh);
    }
    for (const extra of extras) if (extra) root.add(extra);
    return root;
  }

  return { p, orbital, box, metal, glass, lit, pillar, foliage, tiledFloor, finish };
}

/**
 * Crisp atmospheric Sky Dome for Explore & Platform (replaces flat fog box).
 */
export function createSkyDome(theme) {
  const orbital = theme === "orbital";
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(110, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { orbital: { value: orbital ? 1 : 0 } },
      vertexShader: `varying vec3 dir;
        void main() {
          dir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `varying vec3 dir;
        uniform float orbital;
        float hash(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        void main() {
          vec3 d = normalize(dir);
          float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 sunDir = normalize(vec3(0.46, 0.34, -0.82));
          float sunDot = max(0.0, dot(d, sunDir));
          // Studio golden-afternoon sky with realistic Rayleigh horizon gradient & soft clouds
          vec3 zenith = vec3(0.18, 0.44, 0.78);
          vec3 horizon = vec3(0.84, 0.90, 0.96);
          vec3 ground = vec3(0.56, 0.65, 0.72);
          vec3 studio = d.y >= 0.0 ? mix(horizon, zenith, pow(clamp(d.y, 0.0, 1.0), 0.58)) : mix(horizon, ground, clamp(-d.y * 4.0, 0.0, 1.0));
          studio += vec3(1.0, 0.86, 0.62) * (0.24 * pow(sunDot, 8.0) + 1.15 * pow(sunDot, 220.0));
          if (d.y > 0.02) {
            vec2 cuv = d.xz / (d.y + 0.28) * 1.45;
            float w1 = sin(cuv.x * 2.2 + sin(cuv.y * 1.7)) * cos(cuv.y * 2.1);
            float w2 = sin(cuv.x * 4.7 - cuv.y * 3.3);
            float cloud = smoothstep(0.32, 0.88, 0.5 + 0.34 * w1 + 0.16 * w2) * smoothstep(0.02, 0.22, d.y) * (1.0 - smoothstep(0.65, 0.98, d.y));
            studio = mix(studio, vec3(1.0, 0.98, 0.95), cloud * 0.48);
          }

          // Orbital deep-space nebula sky with Milky Way band & star pinpoints
          vec3 space = mix(vec3(0.02, 0.04, 0.10), vec3(0.06, 0.09, 0.21), smoothstep(-0.2, 0.6, d.y));
          float band = exp(-5.5 * abs(d.y - 0.38 * d.x + 0.14 * sin(d.z * 3.2)));
          vec3 neb = mix(vec3(0.08, 0.24, 0.46), vec3(0.44, 0.16, 0.34), 0.5 + 0.5 * sin(d.x * 4.0 + d.z * 2.5));
          space += neb * band * 0.42;
          space += vec3(0.65, 0.86, 1.0) * (0.14 * pow(sunDot, 10.0) + 1.4 * pow(sunDot, 260.0));
          vec2 grid = vec2(atan(d.z, d.x) * 42.0, asin(clamp(d.y, -1.0, 1.0)) * 42.0);
          vec2 cell = floor(grid);
          vec2 local = fract(grid) - 0.5;
          float rnd = hash(cell);
          float jitterX = hash(cell + 19.3) - 0.5;
          float jitterY = hash(cell + 47.1) - 0.5;
          float dist = length(local - vec2(jitterX, jitterY) * 0.52);
          float star = step(0.955, rnd) * smoothstep(0.18, 0.02, dist);
          vec3 starTint = mix(vec3(0.72, 0.88, 1.0), vec3(1.0, 0.86, 0.68), step(0.68, hash(cell + 91.7)));
          space += star * starTint * (0.55 + 0.65 * hash(cell + 17.3));

          vec3 col = mix(studio, space, orbital);
          gl_FragColor = vec4(col, 1.0);
        }`,
    }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = -10;
  return dome;
}
