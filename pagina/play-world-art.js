import * as THREE from "three";
import { T, percentual } from "../nucleo/textos.js";
import { MARCAS, temMarca } from "../pacotes/base/identidades.js";
import { providerDesign } from "../pacotes/base/provider-design.js";

const HAS_CANVAS = typeof document !== "undefined" && typeof document.createElement === "function";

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
  const providerState = place.providerState ?? fallback?.providerState;
  const issue = providerState === "offline" ? "Offline"
    : Object.hasOwn(T.estadoDoProvedor, providerState) ? T.estadoDoProvedor[providerState] : null;
  const signal = issue || place.signal || fallback?.signal || (status === "active" ? "Running" : "Standby");
  const detail = fraction == null ? place.action : balance?.from || balance?.window;
  return { id, label, status, fraction, signal, detail: detail || "", issue, design: place.design ?? fallback?.design };
}

// A tool seen in a saved session is not evidence of live work or of a
// configured capability. Keep that distinction even on the shortest sign.
function toolLine(prefix, tools) {
  if (!tools?.length) return "";
  return prefix + " · " + tools[0] + (tools.length > 1 ? " +" + (tools.length - 1) : "");
}

export function bayIdentity(place) {
  const rack = place.kind === "provider";
  const task = place.task ?? {};
  const name = (rack ? place.label : task.connector || task.provider || task.source)?.trim();
  if (!name || (!rack && place.kind !== "room" && place.kind !== "request")) return null;
  // Never infer the host from a model name. A source-only session can
  // still show its owning workspace, including its locally bundled mark.
  const { key, accent } = place.design ?? providerDesign({ nome: name });
  let subtitle;
  if (rack) {
    const info = place.equipment ?? {};
    const issue = info.status || (place.providerState === "offline" ? "Offline" :
      Object.hasOwn(T.estadoDoProvedor, place.providerState) && T.estadoDoProvedor[place.providerState]);
    subtitle = issue || (info.disabled ? "Unavailable" :
      toolLine("In use", info.tools) || toolLine("Available", info.available) ||
      toolLine("Seen", info.observed) || info.summary || place.signal || "Data center");
  } else {
    subtitle = task.title || task.request || task.task || toolLine("Seen", task.observed) || task.model || place.caption || "";
  }
  return { name, subtitle, key, accent };
}

// Pack the map, signs and monitors into shelves grouped by height. Each
// overflow page has its own texture so a crowded floor cannot reuse a sign.
export function createSignAtlas(theme, height = 1024) {
  const orbital = theme === "orbital";
  const W = 2048, H = height, gap = 8;
  const pages = [];
  let ctx, quads;
  function alloc(w, h) {
    let page, shelf, loss = Infinity;
    for (const candidate of pages) {
      for (const row of candidate.rows) {
        if (row.height >= h && row.height - h < loss && row.next + w + gap <= row.end) {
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
      shelf = { y: page.next, height: h, next: gap, end: W };
      page.next += h + gap;
      page.rows.push(shelf);
    }
    ctx = page.ctx;
    quads = page.quads;
    const rect = { x: shelf.next, y: shelf.y, w, h, page };
    shelf.next += w + gap;
    // The map is much taller than the monitors packed beside it. Reuse
    // the area under each display without crossing into its neighbour.
    const spare = shelf.height - h - gap;
    if (spare >= 56) page.rows.push({ y: rect.y + h + gap, height: spare, next: rect.x, end: shelf.next });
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
      const list = environments.slice(0, 5);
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
  function addSign({ title, subtitle = "", accent, design, status = "idle", arrow = "", x, y, z, width, height, rotY = 0, rotX = 0, doubleSided = false }) {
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
      const leftPad = design && badge(design.key, 24, 26, 60, bar) ? 94 : 28;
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

      ctx.font = subtitle ? "700 34px system-ui, -apple-system, sans-serif" :
        design ? "750 32px system-ui, sans-serif" : "700 38px system-ui, -apple-system, sans-serif";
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

  // Only the bundled glyphs are valid here. Provider IDs, custom labels and
  // models never supply drawing commands.
  const glyphs = new Map();
  function badge(key, x, y, size, ink) {
    if (!temMarca(key) || typeof Path2D === "undefined") return false;
    const { caixa, caminho } = MARCAS[key];
    if (!glyphs.has(key)) glyphs.set(key, new Path2D(caminho));
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / caixa, size / caixa);
    ctx.fillStyle = ink;
    ctx.fill(glyphs.get(key), "evenodd");
    ctx.restore();
    return true;
  }
  const cssColor = (color) => "#" + color.toString(16).padStart(6, "0");

  const plates = new Map();
  function plateContent(place, title) {
    return bayIdentity(place) ?? { name: title || place.label || "Workspace", subtitle: place.caption || "", accent: 0xbbd5e5 };
  }
  function addNameplate({ place, number, compact, ...face }) {
    if (place.kind === "usage") return addSign(face);
    const identity = plateContent(place, face.title);
    const rect = compact ? alloc(256, 56) : alloc(Math.ceil(face.width * 84 / face.height), 84);
    const plate = { rect, identity, number, title: face.title };
    if (place.id) plates.set(place.id, plate);
    paintPlate(plate);
    placePanel(rect, face);
  }

  function paintPlate({ rect, identity, number }) {
    ctx = rect.page.ctx;
    if (!ctx) return;
    const { name, key, accent, subtitle } = identity;
    const ink = "#081727";
    const enamel = cssColor(accent);
    const scale = rect.h / 112;
    const width = rect.w / scale;
    const left = key ? 128 : 32;
    const room = width - left - (number ? 91 : 14);
    ctx.save();
    ctx.translate(rect.x, rect.y);
    ctx.scale(scale, scale);
    ctx.fillStyle = ink;
    ctx.fillRect(0, 0, width, 112);
    ctx.fillStyle = enamel;
    ctx.fillRect(0, 0, key ? 112 : 14, 112);
    if (key && !badge(key, 15, 15, 82, ink)) {
      ctx.fillStyle = ink;
      ctx.textAlign = "center";
      ctx.font = "900 74px system-ui, sans-serif";
      ctx.fillText(Array.from(name)[0].toUpperCase(), 56, 82, 86);
      ctx.textAlign = "left";
    }
    if (number) {
      ctx.fillStyle = "#24354b";
      ctx.fillRect(width - 78, 0, 78, 112);
      ctx.font = "750 40px system-ui, sans-serif";
      ctx.fillStyle = "#e6eff8";
      ctx.fillText(number, width - 65, 70, 56);
    }
    ctx.fillStyle = "#fff";
    ctx.font = "800 56px system-ui, sans-serif";
    const size = Math.max(36, Math.min(56, Math.floor(room * 56 / ctx.measureText(name).width)));
    ctx.font = "800 " + size + "px system-ui, sans-serif";
    ctx.fillText(trimText(name, room), left, subtitle ? 56 : 74);
    ctx.fillStyle = enamel;
    ctx.font = "700 31px system-ui, sans-serif";
    ctx.fillText(trimText(subtitle, room), left, 96);
    ctx.restore();
  }

  // Percentage and signal changes reuse the same panel, UVs and collision mesh.
  const racks = new Map(), monitors = new Map();
  function addRackDisplay({ id, label, design, issue = null, signal = "", detail = "", fraction = null, status = "idle", x, y, z, width, height, rotY = 0 }) {
    const rect = alloc(256, 160);
    const panel = { rect, label, design, issue, status, signal, detail, fraction };
    if (id) racks.set(id, panel);
    paintRack(panel);
    placePanel(rect, { x, y, z, width, height, rotY });
  }

  function paintRack({ rect, label, design, issue, status, signal, detail, fraction }) {
    ctx = rect.page.ctx;
    if (!ctx) return;
    const { x, y, w, h } = rect;
    const accent = design ? cssColor(design.accent) : "#8cbad4";
    const text = (s, line, size, color, left = 16, right = 16) => {
      ctx.font = `700 ${size}px system-ui, sans-serif`;
      ctx.fillStyle = color;
      ctx.fillText(trimText(s, w - left - right), x + left, y + line);
    };
    ctx.fillStyle = "#091322";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
    const symbol = badge(design?.key, x + 13, y + 11, 32, accent);
    text(label, 36, 26, "#f2f8ff", symbol ? 53 : 14, 32);
    ctx.fillStyle = issue ? "#ffb35d" : status === "active" ? "#4effac" : "#7492a4";
    ctx.beginPath();
    ctx.arc(x + w - 18, y + 27, 6, 0, Math.PI * 2);
    ctx.fill();
    // A known zero has an empty track. Unknown limits and session-only
    // providers show their activity and real action without a false meter.
    if (Number.isFinite(fraction)) {
      const color = fraction <= .15 ? "#ff7782" : fraction <= .35 ? "#ffbf52" : "#47e7b5";
      text(T.uso.livre(percentual(fraction)), 78, 31, color, 16, issue ? 103 : 16);
      if (issue) text(issue, 74, 15, "#ffbf6a", 154, 8);
      ctx.fillStyle = "#273950";
      ctx.fillRect(x + 16, y + 91, w - 32, 18);
      ctx.fillStyle = color;
      ctx.fillRect(x + 16, y + 91, (w - 32) * fraction, 18);
      text(detail || signal, 140, 20, "#cadcf0");
    } else {
      text(signal, 76, 21, issue ? "#ffbf6a" : "#cadcf0");
      ctx.fillStyle = "#143549";
      roundedRect(x + 12, y + 94, w - 24, 50, 6);
      ctx.fill();
      text(detail || "Limit unavailable", 127, 22, accent);
    }
  }

  function updateRacks(route, providers = []) {
    const dirty = new Set();
    for (const place of route) {
      const plate = plates.get(place.id);
      if (plate) {
        const before = plate.identity;
        const next = plateContent(place, plate.title);
        if (before.name !== next.name || before.key !== next.key ||
            before.accent !== next.accent || before.subtitle !== next.subtitle) {
          plate.identity = next;
          paintPlate(plate);
          dirty.add(plate.rect.page);
        }
      }
      const display = monitors.get(place.id);
      if (display && (display.task?.detail !== place.task?.detail || display.label !== place.label ||
          display.task?.source !== place.task?.source || display.design?.key !== place.design?.key || display.status !== place.status)) {
        Object.assign(display,{task:place.task,label:place.label,design:place.design,status:place.status});
        paintMonitor(display);
        dirty.add(display.rect.page);
      }
      const panel = racks.get(place.id);
      if (!panel) continue;
      const reading = rackReadout(place, providers);
      if (panel.fraction === reading.fraction && panel.signal === reading.signal && panel.status === reading.status &&
          panel.label === reading.label && panel.detail === reading.detail && panel.design?.key === reading.design?.key &&
          panel.issue === (reading.issue ?? null)) continue;
      Object.assign(panel, reading);
      paintRack(panel);
      dirty.add(panel.rect.page);
    }
    for (const page of dirty) if (page.texture) page.texture.needsUpdate = true;
    return dirty.size;
  }

  // Keep model and activity changes inside the existing atlas allocation.
  function addMonitorScreen({ id, label, task, design, status = "idle", x,y,z,width,height,rotY=0 }) {
    const rect = alloc(256,136);
    const panel = { rect, label, task, design, status };
    if (id) monitors.set(id,panel);
    paintMonitor(panel);
    placePanel(rect, {x,y,z,width,height,rotY});
  }
  function paintMonitor({ rect, label, task, design, status }) {
    ctx = rect.page.ctx;
    if (!ctx) return;
    ctx.save();
    ctx.translate(rect.x,rect.y);
    const color = STATUS_COLOR[status] || "#86c4ff";
    const accent = design ? cssColor(design.accent) : "#c4d5ec";
    const text = (value,x,y,size,ink,width) => {
      if (!value) return;
      ctx.font = "700 "+size+"px system-ui, sans-serif";
      ctx.fillStyle=ink;
      ctx.fillText(trimText(value,width),x,y);
    };
    ctx.fillStyle="#091423";
    ctx.fillRect(0,0,rect.w,rect.h);
    ctx.fillStyle="#172942";
    ctx.fillRect(0,0,rect.w,38);
    text(label,10,26,21,"#f4f8ff",235);
    ctx.fillStyle="#11273a";
    roundedRect(10,49,72,72,12);
    ctx.fill();
    if (!badge(design?.key,23,62,46,accent)) {
      text(({ active:"›_",done:"✓",waiting:"?",error:"!" })[status] ?? "Ⅱ",33,94,29,color,45);
    }
    text(task?.harness || task?.provider || task?.source || task?.model,94,62,17,accent,155);
    text(task?.request || task?.task || task?.model,94,88,20,"#f2f8ff",156);
    const state = {active:"RUNNING",waiting:"NEEDS INPUT",done:"COMPLETE",error:"FAILED"};
    text(state[status] || "IDLE",94,115,16,color,155);
    ctx.fillStyle=color;
    ctx.fillRect(0,130,rect.w,6);
    ctx.restore();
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
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: texture, toneMapped: false, fog: false }));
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

  return { addCampusMap, addSign, addNameplate, addRackDisplay, updateRacks, addMonitorScreen, buildMesh };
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
  // Hardware is modelled facing +Z in the same frame as the rack face.
  // A room can have several machines, but each topology is created once.
  const fittings = new Map();
  function fitting(shape, x, y, z, diameter, depth, color, bucket = "metal", rotation = null) {
    if (!fittings.has(shape)) {
      const geometry = shape === "rim" ? new THREE.TorusGeometry(.44, .06, 4, 16)
        : shape === "globe" ? new THREE.IcosahedronGeometry(.5, 1)
          : new THREE.CylinderGeometry(.5, .5, 1, 12).rotateX(Math.PI / 2);
      fittings.set(shape, geometry);
    }
    addPart(bucket, fittings.get(shape), color, x, y, z, diameter, diameter, depth, rotation);
  }
  // Sweep a rectangular rail around two jambs and a lintel. The box retains
  // hard edges between its four faces and smooth normals along the bend.
  // Studio uses a laminated arch, Orbital a chamfer with bevelled shoulders.
  const rails = new Map();
  function portal(x, y, z, width, height, depth, radius, gauge, color, bucket = "metal") {
    const key = [width, height, radius, gauge].join("/");
    if (!rails.has(key)) {
      const angles = orbital ? [0, .054, Math.PI / 2 - .054, Math.PI / 2]
        : Array.from({ length: 9 }, (_, i) => i * Math.PI / 16);
      const segments = 2 * angles.length + 1;
      const rail = new THREE.BoxGeometry(1, 1, 1, segments);
      const pos = rail.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const side = pos.getX(i) < 0 ? -1 : 1;
        const n = Math.round((.5 - Math.abs(pos.getX(i))) * segments);
        const inset = pos.getY(i) > 0 ? 0 : gauge;
        const r = radius - inset;
        const a = angles[n - 1] ?? 0;
        pos.setXY(i, side * (width / 2 - radius + r * Math.cos(a)),
          n ? height - radius + r * Math.sin(a) : 0);
      }
      rail.computeVertexNormals();
      rails.set(key, rail);
    }
    addPart(bucket, rails.get(key), color, x, y, z, 1, 1, depth);
  }
  function foliage(x, y, z, s, idx = 0) {
    // A trio of overlapping crowns follows the fork of the trunk. Reuse a
    // low subdivision, with continuous displacement across facet boundaries.
    if (!crown) {
      crown = new THREE.IcosahedronGeometry(1, 1);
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
    const shades = [
      [0x2b644e, 0x497f48, 0x7d9e45], [0x60742b, 0x92a63e, 0xc9b850],
      [0x1c534e, 0x277763, 0x509867], [0x974333, 0xbf5430, 0xe48346],
    ][type];
    pillar(x, y + s * .794, z, s * .134, s * 1.59, 0x624535, { top: .61, seg: 7 });
    const broad = type === 0 || type === 3;
    const spread = s * (broad ? .491 : .334);
    for (const side of [-1, 1]) {
      box(x + side * .217 * s, y + (1.113 + side * .09) * s, z, .106 * s, .693 * s, .116 * s,
        0x694734, { rot: [0, 0, -side * .74] });
      addPart("matte", crown, shades[side < 0 ? 0 : 1], x + side * spread, y + (1.813 + side * .113) * s,
        z + side * .186 * s, .664 * s, .706 * s, .748 * s, [0, idx * 1.731 + side, side * -.231]);
    }
    addPart("matte", crown, shades[2], x, y + s * 2.379, z, s * (broad ? .914 : .685),
      s * (broad ? .751 : .996), s * .794, [0, idx * 1.731, 0]);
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

  return { p, orbital, box, metal, glass, lit, pillar, fitting, portal, foliage, fronds, shadow, tiledFloor, finish, clipToView: visibleRanges(ranges) };
}

// Draw only sky pixels after the depth pass. Clouds and nebulae share
// the same deterministic field and need no external texture or update loop.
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
          dir = position;
          vec3 ray = mat3(viewMatrix) * position;
          gl_Position = (projectionMatrix * vec4(ray, 1.0)).xyww;
        }`,
      fragmentShader: `varying vec3 dir;
        float hash(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }
        float field(vec2 p) {
          vec2 f = fract(p), i = floor(p);
          f = f*f*(3.0-2.0*f);
          return mix(mix(hash(i), hash(i+vec2(1.,0.)), f.x),
                     mix(hash(i+vec2(0.,1.)), hash(i+1.), f.x), f.y);
        }
        float billows(vec2 p) {
          mat2 r = mat2(1.72, 1.22, -1.22, 1.72);
          float a = field(p);
          p = r * p + 17.;
          float b = field(p);
          p = r * p - 5.;
          return .52*a + .27*b + .14*field(p) + .07*field(r*p);
        }
        void main() {
          vec3 d = normalize(dir);
          if (isOrthographic) d = normalize(vec3(d.x * 3.2, .16 + d.y * 3.3, d.z));
          #ifndef ORBITAL
          vec3 sun = normalize(vec3(-10.,14.,8.));
          float glare = max(dot(sun, d), 0.);
          vec3 sky = mix(vec3(1.25,.83,.485),vec3(.116,.55,.776),smoothstep(-.03,.25,d.y));
          sky = mix(sky,vec3(.023,.161,.395),smoothstep(.2,1.,d.y));
          if (d.y > .012) {
            vec2 plane = d.xz * vec2(3.7,2.6) / (.12+d.y);
            float density = billows(plane);
            float cover = smoothstep(.435,.695,density)*smoothstep(.012,.135,d.y);
            vec3 cloud = mix(vec3(2.35,1.52,.91),vec3(.684,.667,.705),smoothstep(.48,.73,density));
            sky = mix(sky,cloud,cover*.94);
          }
          sky += vec3(1.,.74,.42)*(.44*pow(glare,6.) + 1.3*pow(glare,260.) + 8.*smoothstep(.99986,.99996,glare));
          #else
          vec3 sun = normalize(vec3(9.,13.,6.));
          vec2 gases = d.xy * 4. + d.z * vec2(2.5,-1.5);
          float dust = billows(gases);
          float latitude = d.y - .33*d.x + .21*d.z + .36*(dust-.5);
          float band = exp(-8.*abs(latitude));
          vec3 sky = mix(vec3(.003,.008,.032),vec3(.016,.008,.062),smoothstep(-.1,.65,d.y));
          vec3 gas = mix(vec3(.49,.095,.14),vec3(.022,.327,.548),smoothstep(.22,.62,dust));
          sky += gas * band * (.08+.91*smoothstep(.29,.85,dust));
          sky += vec3(.19,.47,.83)*pow(max(0.,dot(d,sun)),24.);
          // The longitude wraps on whole cells so there is no vertical seam.
          vec2 grid = vec2(atan(d.z,d.x) * (472./6.2831853), asin(clamp(d.y,-1.,1.))*75.);
          vec2 cell = floor(grid);
          float mag = hash(cell);
          vec2 local = fract(grid)-.5 - (vec2(hash(cell+2.),hash(cell+47.))-.5)*.52;
          float r = length(local);
          float star = smoothstep(.927,.998,mag)*(1.-smoothstep(.012,.17,r));
          vec3 tint = mix(vec3(.61,.82,1.),vec3(1.,.74,.44),step(.75,hash(cell+8.)));
          sky += tint*(star + step(.991,mag)*.58*exp(-9.*r));
          #endif
          gl_FragColor = vec4(sky,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = 10;
  return dome;
}
