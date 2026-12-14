import * as THREE from "three";
import { T, percentual } from "../nucleo/textos.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const HAS_CANVAS = typeof document !== "undefined" && typeof document.createElement === "function";

/**
 * Shared procedural PBR environment map so metallic frames, glass curtain walls,
 * polished floors and monitors pick up realistic reflections without external HDRIs.
 */
export function applyStudioLighting(renderer, scene, theme, { light = false } = {}) {
  const orbital = theme === "orbital";
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = orbital ? 1.01 : .91;

  let envTarget = null;
  let envMap = null;
  if (!light && renderer?.capabilities?.isWebGL2 !== false) {
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new RoomEnvironment();
      envTarget = pmrem.fromScene(envScene, 0.04);
      envMap = envTarget.texture;
      scene.environment = envMap;
      if ("environmentIntensity" in scene) scene.environmentIntensity = orbital ? .70 : .56;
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

// Initial construction and live refresh use the same reading. A shared
// directory is a navigation terminal, and has no single quota of its own.
export function rackReadout(place, providers = []) {
  const { id, label, status = "idle" } = place;
  if (place.kind === "usage") {
    return { id, label, status, fraction: null, signal: place.path || "All environments", detail: place.action || "Directory" };
  }
  const fallback = providers.find((provider) => provider.id === id);
  const balance = place.mainBalance;
  const value = balance?.fraction ?? fallback?.fraction;
  const fraction = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : null;
  const signal = place.signal || fallback?.signal || (status === "active" ? "Running" : "Standby");
  const detail = fraction == null ? place.action : balance?.from || balance?.window;
  return { id, label, status, fraction, signal, detail: detail || "" };
}

// Pack the map, signs and monitors into shelves grouped by height. Each
// overflow page has its own texture so a crowded floor cannot reuse a sign.
export function createSignAtlas(theme) {
  const orbital = theme === "orbital";
  const W = 2048, H = 1024, gap = 8;
  const pages = [];
  let ctx, quads;
  function alloc(w, h) {
    let page, shelf, loss = Infinity;
    for (const candidate of pages) {
      for (const row of candidate.rows) {
        if (row.height >= h && row.height - h < loss && row.next + w + gap <= W) {
          loss = row.height - h;
          page = candidate;
          shelf = row;
        }
      }
    }
    if (!shelf) {
      page = pages.find((p) => p.next + h + gap <= H);
      if (!page) {
        const canvas = makeCanvas(W, H);
        const context = canvas?.getContext("2d") ?? null;
        if (context) {
          context.fillStyle = orbital ? "#0a1224" : "#1a2433";
          context.fillRect(0, 0, W, H);
        }
        page = { canvas, ctx: context, quads: [], rows: [], next: gap };
        pages.push(page);
      }
      shelf = { y: page.next, height: h, next: gap };
      page.next += h + gap;
      page.rows.push(shelf);
    }
    ctx = page.ctx;
    quads = page.quads;
    const rect = { x: shelf.next, y: shelf.y, w, h, page };
    shelf.next += w + gap;
    return rect;
  }

  function trimText(text, maxWidth) {
    if (!ctx) return String(text ?? "");
    const raw = String(text ?? "").trim();
    if (ctx.measureText(raw).width <= maxWidth) return raw;
    let lo = 0;
    const chars = Array.from(raw);
    let hi = chars.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (ctx.measureText(chars.slice(0, mid).join("") + "…").width <= maxWidth) lo = mid;
      else hi = mid - 1;
    }
    return chars.slice(0, lo).join("") + "…";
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

    const face = (angle, tilt) => {
      const matrix = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, angle, 0, "YXZ"));
      matrix.setPosition(x, y, z);
      const point = new THREE.Vector3();
      const xyz = [];
      for (const dy of [height / 2, -height / 2]) for (const dx of [-width / 2, width / 2]) {
        point.set(dx, dy, 0).applyMatrix4(matrix).toArray(xyz, xyz.length);
      }
      quads.push({ xyz, uv: [u0, v1, u1, v1, u0, v0, u1, v0] });
    };
    face(rotY, rotX);
    if (doubleSided) face(rotY + Math.PI, -rotX);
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
    // Keep the typeface at its native aspect ratio on the wide entrance
    // lintels as well as the short desk plates.
    const w = Math.round(Math.max(256, Math.min(832, width * 112 / height))), h = 112;
    const scale = width > 4.5 ? 1 : .75;
    const rect = alloc(Math.ceil(w * scale), h * scale);
    if (ctx) {
      const rx = 0, ry = 0;
      ctx.save();
      ctx.translate(rect.x, rect.y);
      ctx.scale(scale, scale);
      const bar = accent || STATUS_COLOR[status] || (orbital ? "#6be5f5" : "#f5b84c");
      ctx.fillStyle = orbital ? "#0b172c" : "#172334";
      ctx.fillRect(rx, ry, w, h);

      // Left glowing accent stripe + top/bottom crisp hairline
      ctx.fillStyle = bar;
      ctx.fillRect(rx, ry, 14, h);
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.fillRect(rx + 14, ry, w - 14, 2);
      ctx.fillRect(rx + 14, ry + h - 2, w - 14, 2);

      const motif = !arrow && width > 5 && w > 560;
      const leftPad = 28;
      const arrowW = arrow ? 52 : motif ? 109 : 0;
      if (motif) {
        ctx.save();
        ctx.translate(rx + w - 59, ry + 56);
        ctx.strokeStyle = bar;
        ctx.lineWidth = 4;
        ctx.lineJoin = "round";
        if (orbital) {
          ctx.beginPath();
          ctx.arc(0, 0, 24, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.ellipse(0, 0, 43, 10, -.46, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          for (let i = -1; i <= 1; i++) {
            const x = i * 21;
            const top = -21 - i * 9;
            ctx.fillStyle = i ? bar : "#e6eff8";
            ctx.beginPath(); ctx.moveTo(x - 8, top); ctx.lineTo(x + 8, top - 7);
            ctx.lineTo(x + 8, 32 - Math.abs(i) * 9); ctx.lineTo(x - 8, 25 - Math.abs(i) * 9);
            ctx.closePath(); ctx.fill();
          }
        }
        ctx.restore();
      }
      if (arrow) {
        ctx.font = "800 44px system-ui, sans-serif";
        ctx.fillStyle = bar;
        ctx.fillText(arrow, rx + w - 52, ry + 70);
      }

      ctx.font = subtitle ? "700 34px system-ui, -apple-system, sans-serif" : "700 38px system-ui, -apple-system, sans-serif";
      ctx.fillStyle = "#f7fbff";
      ctx.fillText(trimText(title, w - leftPad - arrowW - 14), rx + leftPad, subtitle ? ry + 50 : ry + 68);

      if (subtitle) {
        ctx.font = "650 21px system-ui, -apple-system, sans-serif";
        ctx.fillStyle = bar;
        ctx.fillText(trimText(subtitle.toUpperCase(), w - leftPad - arrowW - 14), rx + leftPad, ry + 86);
      }
      ctx.restore();
    }
    placePanel(rect, { x, y, z, width, height, rotY, rotX, doubleSided });
  }

  // Percentage and signal changes reuse the same panel, UVs and collision mesh.
  const racks = new Map();
  function addRackDisplay({ id, label, signal = "", detail = "", fraction = null, status = "idle", x, y, z, width, height, rotY = 0 }) {
    const rect = alloc(256, 160);
    const panel = { rect, label, status, signal, detail, fraction };
    if (id) racks.set(id, panel);
    paintRack(panel);
    placePanel(rect, { x, y, z, width, height, rotY });
  }

  function paintRack({ rect, label, status, signal, detail, fraction }) {
    ctx = rect.page.ctx;
    if (!ctx) return;
    const { x, y, w, h } = rect;
    const accent = status === "active" ? "#55e5ff" : "#7c9ab6";
    const text = (s, line, size, color) => {
      ctx.font = `700 ${size}px system-ui, sans-serif`;
      ctx.fillStyle = color;
      ctx.fillText(trimText(s, w - 32), x + 16, y + line);
    };
    ctx.fillStyle = "#091322";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
    text(label, 37, 26, "#f2f8ff");
    // A known zero has an empty track. Unknown limits and session-only
    // providers show their activity and real action without a false meter.
    if (Number.isFinite(fraction)) {
      const color = fraction <= .15 ? "#ff7782" : fraction <= .35 ? "#ffbf52" : "#47e7b5";
      text(T.uso.livre(percentual(fraction)), 78, 31, color);
      ctx.fillStyle = "#273950";
      ctx.fillRect(x + 16, y + 91, w - 32, 18);
      ctx.fillStyle = color;
      ctx.fillRect(x + 16, y + 91, (w - 32) * fraction, 18);
      text(detail || signal, 140, 20, "#cadcf0");
    } else {
      text(signal, 76, 21, "#cadcf0");
      ctx.fillStyle = "#143549";
      roundedRect(x + 12, y + 94, w - 24, 50, 6);
      ctx.fill();
      text(detail || "Limit unavailable", 127, 22, "#86ecff");
    }
  }

  function updateRacks(route, providers = []) {
    const dirty = new Set();
    for (const place of route) {
      const panel = racks.get(place.id);
      if (!panel) continue;
      const reading = rackReadout(place, providers);
      if (panel.fraction === reading.fraction && panel.signal === reading.signal && panel.status === reading.status &&
          panel.label === reading.label && panel.detail === reading.detail) continue;
      Object.assign(panel, reading);
      paintRack(panel);
      dirty.add(panel.rect.page);
    }
    for (const page of dirty) if (page.texture) page.texture.needsUpdate = true;
    return dirty.size;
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

      // A status glyph, console prompt and task lane. The strokes are
      // decorative, so the screen never invents a speed or a completion %.
      ctx.save();
      ctx.translate(rx, ry);
      ctx.fillStyle = "#132944";
      roundedRect(9, 36, 74, 78, 10);
      ctx.fill();
      ctx.strokeStyle = bar;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(46, 75, 26, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = bar;
      ctx.font = "700 29px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(({ active: "›_", done: "✓", waiting: "?", error: "!" })[status] ?? "Ⅱ", 46, 84);
      ctx.textAlign = "left";
      for (let i = 0; i < 4; i++) {
        const ox = i === 1 || i === 2 ? 104 : 94;
        ctx.fillStyle = i === 0 ? "#d7f2ff" : bar;
        ctx.fillRect(ox, 39 + i * 13, i % 2 ? 21 : 31, 5);
        ctx.fillStyle = i === 2 ? "#88a6da" : "#526c91";
        ctx.fillRect(ox + (i % 2 ? 27 : 37), 39 + i * 13, 57 - i * 6, 5);
      }
      ctx.font = "700 13px system-ui, sans-serif";
      ctx.fillStyle = bar;
      const state = { active: "RUNNING", waiting: "NEEDS INPUT", done: "COMPLETE", error: "ERROR" };
      ctx.fillText(state[status] ?? "IDLE", 94, 109);
      ctx.restore();
    }
    placePanel(rect, { x, y, z, width, height, rotY });
  }

  function buildPage(page) {
    const { canvas, quads } = page;
    const positions = new Float32Array(quads.length * 12);
    const uv = new Float32Array(quads.length * 8);
    const indices = new Uint16Array(quads.length * 6);
    quads.forEach((face, i) => {
      positions.set(face.xyz, i * 12);
      uv.set(face.uv, i * 8);
      const j = i * 4;
      indices.set([j, j + 2, j + 1, j + 2, j + 3, j + 1], i * 6);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    const texture = canvas ? new THREE.CanvasTexture(canvas) : null;
    page.texture = texture;
    if (texture) {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
    }
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
    mesh.name = "architectural-signage-atlas";
    return mesh;
  }
  function buildMesh() {
    if (!pages.length) return null;
    if (pages.length === 1) return buildPage(pages[0]);
    const signs = new THREE.Group();
    for (const page of pages) signs.add(buildPage(page));
    return signs;
  }

  return { addCampusMap, addSign, addRackDisplay, updateRacks, addMonitorScreen, buildMesh };
}

// Keep one index buffer per material. The architecture is stationary in
// world space. Clipping either end of the street costs no mesh allocations,
// index uploads or extra draw calls as the camera moves through a building.
function visibleRanges(batches) {
  const frustum = new THREE.Frustum(), projection = new THREE.Matrix4();
  return (camera) => {
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const { geometry, sections } of batches) {
      let first = 0, last = sections.length - 1;
      while (first <= last && !frustum.intersectsBox(sections[first].bounds)) first++;
      while (last > first && !frustum.intersectsBox(sections[last].bounds)) last--;
      if (first > last) geometry.setDrawRange(0, 0);
      else geometry.setDrawRange(sections[first].start, sections[last].end - sections[first].start);
    }
  };
}

/**
 * Architectural PBR Scenery Builder:
 * Batches geometry into just 4 lean PBR materials:
 *  0: matte/stone/wood vertex-colored MeshStandardMaterial
 *  1: brushed metallic aluminum/steel MeshStandardMaterial
 *  2: translucent reflective glass MeshStandardMaterial
 *  3: bright emissive architectural lighting strips MeshBasicMaterial
 */
export function createArchBuilder(theme, axis) {
  const orbital = theme === "orbital";
  const p = orbital ? {
    plaza: 0x20314e, floor: 0x2b4064, wall: 0x1e2e4a, wallAlt: 0x283c5e,
    wood: 0x344e7a, metal: 0x7a96bf, metalDark: 0x354b6e, glass: 0x4da0d4,
    roof: 0x324873, accent: 0x55e5ff, warm: 0xffb856, green: 0x2fa886,
    white: 0xe6f6ff, danger: 0xff5c6c, offline: 0x4b586e,
  } : {
    plaza: 0xd2bfa8, floor: 0xe6d8c5, wall: 0xeadfca, wallAlt: 0xcbbba8,
    wood: 0xc28351, metal: 0x76899c, metalDark: 0x445566, glass: 0x7fc0d1,
    roof: 0x4a5f73, accent: 0x3ba89a, warm: 0xf2ae46, green: 0x4f8c60,
    white: 0xfffaf0, danger: 0xd94f5c, offline: 0x75808f,
  };

  const buckets = { matte: [], metal: [], glass: [], lit: [] };
  const cube = new THREE.BoxGeometry(1, 1, 1);
  let crown;
  const cylCache = new Map();
  const matrix = new THREE.Matrix4(), normalMatrix = new THREE.Matrix3();
  const position = new THREE.Vector3(), normal = new THREE.Vector3(), scale = new THREE.Vector3();
  const angle = new THREE.Euler(), rotation = new THREE.Quaternion(), color = new THREE.Color();
  const contacts = [], ranges = [];

  function addPart(bucket, source, hex, x, y, z, w, h, d, rot = null) {
    buckets[bucket].push({ source, hex, x, y, z, w, h, d, rot });
  }

  // Copy a primitive directly into its material batch. Keep shared vertices
  // and reuse scratch vectors instead of cloning a geometry per bolt or panel.
  function batch(parts, name) {
    // Never reorder translucent panes. A long beam belongs to a section
    // by its centre but contributes its entire transformed extent.
    const sections = [];
    const clip = axis && name !== "glass" && parts.length > 48;
    if (clip) parts.sort((a, b) => a[axis] - b[axis]);
    let vertices = 0, indices = 0;
    for (const { source } of parts) {
      vertices += source.attributes.position.count;
      indices += source.index?.count ?? source.attributes.position.count;
    }
    const points = new Float32Array(vertices * 3);
    const normals = new Float32Array(vertices * 3);
    const colors = new Uint8Array(vertices * 3);
    const faces = vertices >= 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
    let base = 0, face = 0;
    let section;
    for (const part of parts) {
      const { source, hex, x, y, z, w, h, d, rot } = part;
      if (clip) {
        const key = Math.floor(part[axis] / 2);
        if (section?.key !== key) {
          section = { key, start: face, end: face, bounds: new THREE.Box3() };
          sections.push(section);
        }
      }
      const pos = source.attributes.position, n = source.attributes.normal;
      const fast = !rot && (source === cube || (w === h && h === d));
      if (!fast) {
        if (rot) rotation.setFromEuler(angle.set(rot[0], rot[1], rot[2], rot[3] ?? "XYZ"));
        else rotation.identity();
        matrix.compose(position.set(x, y, z), rotation, scale.set(w, h, d));
        normalMatrix.getNormalMatrix(matrix);
      }
      color.setHex(hex);
      const rgb = [color.r * 255, color.g * 255, color.b * 255];
      const p = pos.array, ns = n.array, flat = name === "lit" || name === "glass";
      for (let i = 0, offset = base * 3; i < p.length; i += 3, offset += 3) {
        if (fast) {
          points[offset] = x + w * p[i];
          points[offset + 1] = y + h * p[i + 1];
          points[offset + 2] = z + d * p[i + 2];
          normals[offset] = ns[i];
          normals[offset + 1] = ns[i + 1];
          normals[offset + 2] = ns[i + 2];
        } else {
          position.fromArray(p, i).applyMatrix4(matrix).toArray(points, offset);
          normal.fromArray(ns, i).applyNormalMatrix(normalMatrix).toArray(normals, offset);
        }
        // A subtle gradient grounds vertical faces, even without shadow maps.
        const shade = flat ? 1 : .92 + .08 * Math.max(-1, Math.min(1, 2 * p[i + 1])) + .09 * Math.min(0, normals[offset + 1]);
        colors[offset] = Math.round(rgb[0] * shade);
        colors[offset + 1] = Math.round(rgb[1] * shade);
        colors[offset + 2] = Math.round(rgb[2] * shade);
      }
      const index = source.index?.array;
      const count = index?.length ?? pos.count;
      for (let i = 0; i < count; i++) faces[face++] = base + (index ? index[i] : i);
      if (section) {
        section.end = face;
        for (let i = base * 3; i < (base + pos.count) * 3; i += 3) {
          section.bounds.expandByPoint(position.fromArray(points, i));
        }
      }
      base += pos.count;
    }
    const g = new THREE.BufferGeometry();
    if (sections.length) {
      for (const { bounds } of sections) bounds.expandByScalar(.06);
      ranges.push({ geometry: g, sections });
    }
    g.setAttribute("position", new THREE.BufferAttribute(points, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3, true));
    g.setIndex(new THREE.BufferAttribute(faces, 1));
    return g;
  }

  // Soft grounding on a known floor plane. Three concentric ellipses share
  // one transparent batch, no per-light shadow render or extra texture.
  function shadow(x, y, z, width, depth, opacity = .27) {
    contacts.push({ x, y, z, width, depth, opacity });
  }

  function contactMesh() {
    const segments = 12;
    const pos = [], rgba = [], indices = [];
    const ink = new THREE.Color(orbital ? 0x020617 : 0x382c38);
    for (const { x, y, z, width, depth, opacity } of contacts) {
      const start = pos.length / 3;
      pos.push(x, y + .008, z);
      rgba.push(ink.r, ink.g, ink.b, opacity);
      for (const [radius, alpha] of [[.43, .81], [.72, .22], [1, 0]]) {
        const ring = pos.length / 3;
        for (let j = 0; j < segments; j++) {
          const rad = 2 * Math.PI * j / segments;
          pos.push(x + width * radius * .5 * Math.cos(rad), y + .008, z - depth * radius * .5 * Math.sin(rad));
          rgba.push(ink.r, ink.g, ink.b, opacity * alpha);
          const a = ring + j, b = ring + (j + 1) % segments;
          if (ring === start + 1) indices.push(start, a, b);
          else indices.push(a - segments, a, b, a - segments, b, b - segments);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(rgba, 4));
    g.setIndex(indices);
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, depthWrite: false, toneMapped: false,
    }));
    mesh.renderOrder = 1;
    mesh.name = "contact-shadows";
    return mesh;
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
    // One continuous crown. Shared vertices receive the same displacement
    // on both sides of a facet, including the seam around the trunk.
    if (!crown) {
      crown = new THREE.IcosahedronGeometry(1, 2);
      const points = crown.attributes.position;
      for (let i = 0; i < points.count; i++) {
        const u = points.getX(i), v = points.getY(i), w = points.getZ(i);
        const lobe = Math.sin(6 * u + 3 * v) * Math.cos(5 * w - v * 4);
        const spread = 1 - .18 * v + .113 * lobe;
        points.setXYZ(i, u * spread + .108 * v, v + .089 * lobe, w * spread);
      }
      crown.computeVertexNormals();
      // Keep a little faceting in the highlights without hard specular seams.
      const n = crown.attributes.normal;
      for (let i = 0; i < n.count; i++) {
        normal.fromBufferAttribute(n, i).lerp(position.fromBufferAttribute(points, i).normalize(), .58).normalize();
        n.setXYZ(i, normal.x, normal.y, normal.z);
      }
    }
    const type = Math.abs(idx) % 4;
    const leaf = [0x518451, 0x91ac50, 0x2d775f, 0xc56659][type];
    pillar(x, y + s * .794, z, s * .134, s * 1.59, 0x624535, { top: .61, seg: 7 });
    for (const side of [-1, 1]) {
      box(x + side * .217 * s, y + (1.113 + side * .09) * s, z, .106 * s, .693 * s, .116 * s,
        0x694734, { rot: [0, 0, -side * .74] });
    }
    const broad = type === 0 || type === 3;
    addPart("matte", crown, leaf, x, y + s * 2.16, z, s * (broad ? 1.14 : .88),
      s * (broad ? 1.013 : 1.195), s * .961, [0, idx * 1.731, 0]);
  }

  // Folded leaves share the building batch. A tapered, ridged silhouette
  // keeps the planters distinct from the street trees in the distance.
  const blade = new THREE.BufferGeometry();
  blade.setAttribute("position", new THREE.Float32BufferAttribute([
    0, 0, 0,  -.132, .51, .04,   0, .56, -.046,   .132, .51, .04,
    -.092, .81, .109,   .092, .81, .109,  0, .78, .045,   0, 1, .225,
    0, .52, .091,  0, .78, .138,
  ], 3));
  blade.setIndex([0,1,2, 0,2,3, 1,4,6, 1,6,2, 2,6,3, 3,6,5, 4,7,6, 6,7,5,
    0,8,1, 0,3,8, 1,8,9, 1,9,4, 8,3,9, 3,5,9, 4,9,7, 9,5,7]);
  blade.computeVertexNormals();
  function fronds(x, y, z, scale, seed = 0) {
    const shades = [0x32735d, 0x478957, 0x274e4a, 0x719d53, 0x347d67];
    for (let j = 0; j < 9; j++) {
      const tilt = j < 5 ? .694 + .071 * (j % 3) : .115 + .089 * (j % 4);
      const length = scale * (.82 + .18 * Math.cos(j * 1.146 + seed));
      const yaw = j * 2.401 + seed * 1.35;
      addPart("matte", blade, shades[(j + seed) % shades.length], x, y, z,
        scale, length, scale * .67, [tilt, yaw, 0, "YXZ"]);
    }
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
        depthWrite: false, side: THREE.FrontSide,
      })],
    ];
    for (const [name, material] of specs) {
      if (!buckets[name].length) {
        material.dispose();
        continue;
      }
      const mesh = new THREE.Mesh(batch(buckets[name], name), material);
      mesh.name = `arch-${name}`;
      if (name === "glass") mesh.renderOrder = 3;
      root.add(mesh);
    }
    if (contacts.length) root.add(contactMesh());
    for (const extra of extras) if (extra) root.add(extra);
    return root;
  }

  return { p, orbital, box, metal, glass, lit, pillar, foliage, fronds, shadow, tiledFloor, finish, clipToView: visibleRanges(ranges) };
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
      defines: orbital ? { ORBITAL: 1 } : {},
      vertexShader: `varying vec3 dir;
        void main() {
          dir = normalize(position);
          gl_Position = (projectionMatrix * modelViewMatrix * vec4(position, 1.0)).xyww;
        }`,
      fragmentShader: `varying vec3 dir;

        float hash(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        void main() {
          vec3 d = normalize(dir);

          vec3 sunDir = normalize(vec3(0.46, 0.34, -0.82));
          float sunDot = max(0.0, dot(d, sunDir));
          #ifndef ORBITAL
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
          gl_FragColor = vec4(studio, 1.0);
          #else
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
          float star = step(0.955, rnd) * (1.0 - smoothstep(0.02, 0.18, dist));
          vec3 starTint = mix(vec3(0.72, 0.88, 1.0), vec3(1.0, 0.86, 0.68), step(0.68, hash(cell + 91.7)));
          space += star * starTint * (0.55 + 0.65 * hash(cell + 17.3));

          gl_FragColor = vec4(space, 1.0);
          #endif
        }`,
    }),
  );
  dome.frustumCulled = false;
  // Draw the dome after opaque objects and before glass. The depth buffer
  // can reject cloud and star shading behind the building.
  dome.renderOrder = 10;
  return dome;
}
