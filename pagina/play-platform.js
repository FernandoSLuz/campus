import * as THREE from "three";
import { createArchBuilder, createSignAtlas, createSkyDome } from "./play-world-art.js";
import { boulevard, gallery, lowerWalk, stepsBetween } from "./play-boulevard.js";
import { ringedWorld } from "./orbital-horizon.js";

import { statusColors as STATUS_HEX, workstation, rackDetail, nextProject } from "./play-furnishings.js";

/**
 * Multi-Story Architectural Cutaway Platform Campus:
 * - Outdoor Entrance Plaza with an illuminated Campus Directory Map Sign at spawn.
 * - Active Environment = a full multi-story architectural cutaway building you
 *   walk right inside and climb floor by floor (split-level jumpable stairwell
 *   mezzanines + working glowing Glass Elevator shaft) past furnished studios,
 *   a Data Center with live usage-bar server racks, and an Archive Vault.
 * - Neighboring Environments = real architectural buildings continuing down the
 *   campus avenue with rooftop signs, status cues, and walk-in entrance portals.
 */
export function createPlatformWorld({ theme, dimension, destinations, campus = null }) {
  const arch = createArchBuilder(theme);
  const { p, orbital, box, metal, glass, lit, pillar, foliage, shadow, finish } = arch;
  const signs = createSignAtlas(theme);
  const deep = dimension === "3d";
  const surfaces = [];
  const anchors = [];
  const solids = [];
  const elevators = [];
  const portals = [];

  const envs = campus?.environments ?? [];
  const currentEnv = envs.find((e) => e.id === campus?.currentEnvironment) ?? envs[0] ?? {
    id: "main",
    label: destinations[0]?.caption || (orbital ? "Orbital Deck" : "Main Building"),
    local: true,
    offline: false,
    alarm: false,
    floorCount: 2,
    threadCount: destinations.filter((d) => d.kind === "room" || d.kind === "request").length,
    floors: [],
    providers: [],
  };
  const neighbors = envs.filter((e) => e.id !== currentEnv.id).slice(0, 4);
  const floorLabel = campus?.currentFloorLabel || destinations[0]?.caption || "Main Floor";

  // ── 1. LAYERED PARALLAX SKYLINE / ORBITAL HORIZON ─────────────────────────
  const spanX = Math.max(36, destinations.length * 4.5 + neighbors.length * 10 + 14);
  // ── 2. COMPUTE PLAYABLE STOPS: OUTDOOR PLAZA + MULTI-STORY CUTAWAY BLDG ──
  // Index 0 sits on the Outdoor Entrance Plaza beside the Campus Map.
  // Indices 1..N climb smoothly through the multi-story architectural interior
  // of the Active Environment Building (1F -> 1.5F -> 2F -> 3F -> descending east wing!).
  const levelPattern = [0, 0.45, 1.55, 2.65, 3.75, 2.65, 1.55, 0.45, 1.55, 0.45];
  const depthPattern = [0, -1.25, -2.15, -1.1, 0.4, 1.45, 0.35, -0.95, 0.25, -0.8];

  const stops = destinations.map((place, i) => {
    const x = i * 4.4;
    const y = i === 0 ? 0 : levelPattern[i % levelPattern.length];
    const z = deep ? depthPattern[i % depthPattern.length] : 0;
    const w = i === 0 ? 3.6 : 3.45;
    const d = deep ? 3.8 : 3.0;
    return { place, i, x, y, z, w, d };
  });

  // ── 3. BUILD ACTIVE ENVIRONMENT BUILDING SHELL (ENCLOSING STOPS 1..N) ─────
  const interiorStops = stops.slice(1);
  const bLeft = interiorStops.length ? interiorStops[0].x - 2.0 : 2.6;
  const bRight = interiorStops.length ? interiorStops[interiorStops.length - 1].x + 2.2 : 12.0;
  const bWidth = bRight - bLeft;
  const bMidX = (bLeft + bRight) / 2;
  const maxStopY = interiorStops.reduce((m, s) => Math.max(m, s.y), 0.45);
  const bRoofY = maxStopY + 3.45;
  const backZ = deep ? -4.35 : -2.15;

  // The outside elevation is a single movable batch. Its columns share the
  // same bays as the desks. The entrance stays clear of the playable lane.
  const facade = createArchBuilder(theme);
  const trim = orbital ? 0x436485 : 0x25534e;
  const reveal = orbital ? 0x142944 : 0x173d41;
  const timber = orbital ? 0x6d91ac : 0xb67545;
  const sill = orbital ? 0x83b9d5 : 0xedc79a;
  const front = deep ? 2.15 : 1.63;
  const bays = Math.max(1, interiorStops.length);
  const bay = bWidth / bays;
  const fascia = (x, y, z, w, h, d, color, roll = 0) =>
    facade.box(x, y, front + z, w, h, d, color, { rot: roll ? [0, 0, roll] : null });
  if (interiorStops.length) {
    const band = bRoofY / 2;
    for (let i = 0; i < bays; i++) {
      const x = bLeft + (i + .5) * bay;
      const entry = i === 0;
      fascia(x, bRoofY / 2, -.34, bay - .014, bRoofY, .25, reveal);
      for (let level = 0; level < 2; level++) {
        const y = band * (level + .5);
        const door = entry && level === 0;
        const base = level * band;
        const span = bay - .56;
        const pane = span / 4;
        for (let k = 0; k < 4; k++) {
          const cx = x + (k - 1.5) * pane;
          const teal = orbital ? [0x204f80, 0x2c6a95] : [0x396967, 0x527e77];
          const glow = orbital ? 0x5ca5e1 : 0xefaf62;
          fascia(cx, y, -.14, pane - .05, band - .44, .05,
            !door && (i + k + level * 3) % 7 === 0 ? glow : teal[(k + i + level) % 2]);
          fascia(cx, y + band * .22, -.102, pane - .05, .055, .02, sill);
        }
        fascia(x, base + .13, .02, bay - .03, .26, .31, trim);
        if (door) {
          fascia(x, 1.36, .06, 2.26, 2.64, .26, reveal);
          for (const side of [-1, 1]) {
            fascia(x + side * .501, 1.33, .212, .94, 2.31, .045, orbital ? 0x224065 : 0x264f51);
            fascia(x + side * .122, 1.28, .265, .046, .67, .052, sill);
            fascia(x + side * 1.21, 1.43, .2, .127, 2.79, .3, timber);
          }
          fascia(x, 2.79, .30, bay + .18, .172, 1.33, trim);
          fascia(x, 2.685, .87, bay - .14, .038, .055, 0xffda93);
          fascia(x, .065, .32, 3.16, .13, .75, sill);
        } else {
          for (let j = 0; j < 4; j++) fascia(x + bay / 2 - .44 - j * .165, y, .03, .065, band - .22, .28, timber);
          if (level && !orbital) {
            fascia(x - .37, base + .36, .26, 2.52, .4, .56, 0xb2764c);
            for (let j = 0; j < 5; j++) facade.foliage(x - 1.42 + .52 * j, base + .42, front + .28, .22 + .045 * (j % 3), j % 3);
          }
        }
      }
      fascia(x - bay / 2 + .12, bRoofY / 2, .09, .22, bRoofY, .4, timber);
      for (const sign of [-1, 1]) {
        fascia(x + sign * bay / 4, bRoofY + .17, 0, bay * .514, .2, 1.26, trim, -sign * .19);
        fascia(x + sign * bay / 4, bRoofY + .105, .65, bay * .511, .08, .06, sill, -sign * .19);
      }
    }
  }
  const cutaway = facade.finish();
  cutaway.name = "platform-entry-cutaway";
  function updateCutaway({ x = 0 } = {}) {
    // Lift the elevation clear of the camera over the last steps to the door.
    const progress = THREE.MathUtils.smoothstep(x, bLeft - 1.38, bLeft + .15);
    cutaway.visible = progress < 1;
    cutaway.position.y = progress * (bRoofY + 4);
    return progress >= .96 && x <= bRight + 1;
  }

  boulevard(arch, spanX, bRight + .4);
  if (interiorStops.length) {
    box(bMidX, bRoofY / 2, backZ, bWidth, bRoofY, .32, orbital ? 0x17243e : 0xb77f57);
    box(bMidX, -.21, backZ + .65, bWidth + .8, .42, 1.9, orbital ? p.metalDark : 0x704d40);
    lit(bMidX, .024, backZ + 1.54, bWidth + .4, .045, .055, orbital ? p.accent : p.warm);
    gallery(arch, interiorStops, backZ, bRoofY);
    // Exterior side walls (left west facade with open walk-in archway, right east facade with open archway)
    for (const [wx, dir] of [[bLeft, -1], [bRight, 1]]) {
      const clearance = (dir < 0 ? .45 : stops.at(-1).y) + 2.82;
      box(wx, (bRoofY + clearance) / 2, backZ + .45, .36, bRoofY - clearance, 1.32, p.wall);
      metal(wx, bRoofY / 2, backZ + .12, .42, bRoofY + .2, .42, p.metalDark);
      // Recess the awning behind the jumping lane and the transit board.
      metal(wx + dir * .42, clearance, backZ + .76, .93, .16, 1.44, p.roof);
      lit(wx + dir * .42, clearance, backZ + 1.49, .87, .062, .035, orbital ? p.accent : p.warm);
    }
    // Mount the nameplate above the west entrance, within the opening view.
    const sx = bLeft + Math.min(2.24, bWidth / 2);
    const sy = Math.min(4.45, bRoofY - .53);
    metal(sx, sy, backZ + .53, 3.53, .92, .13, p.metalDark);
    signs.addSign({
      title: currentEnv.label, subtitle: floorLabel, arrow: "→",
      status: currentEnv.offline ? "offline" : currentEnv.alarm ? "waiting" : "active",
      x: sx, y: sy, z: backZ + .612, width: 3.42, height: .812,
    });

    // Architectural roof slab, cornice parapet, skylight ribs, and HUGE ROOFTOP BUILDING SIGN!
    metal(bMidX, bRoofY + 0.22, backZ + 1.4, bWidth + 0.9, 0.44, 3.4, p.roof);
    lit(bMidX, bRoofY + 0.02, backZ + 3.05, bWidth + 0.5, 0.09, 0.1, currentEnv.alarm ? 0xffb732 : (orbital ? p.accent : p.warm));

    // Huge Illuminated Rooftop Billboard Sign for the Active Environment Building!
    const signW = Math.min(9.4, Math.max(5.2, bWidth * 0.65));
    metal(bMidX, bRoofY + 1.24, backZ + 1.6, signW + 0.3, 1.5, 0.22, p.metalDark);
    for (const sx of [-signW * 0.38, signW * 0.38]) {
      metal(bMidX + sx, bRoofY + 0.65, backZ + 1.6, 0.16, 0.8, 0.16, p.metal);
    }
    signs.addSign({
      title: currentEnv.label,
      subtitle: `${currentEnv.local ? "THIS MACHINE" : "LINKED"} · ${floorLabel} · ${Math.max(1, currentEnv.floorCount || 1)}F`,
      status: currentEnv.offline ? "offline" : currentEnv.alarm ? "waiting" : "active",
      x: bMidX, y: bRoofY + 1.24, z: backZ + 1.74, width: signW, height: 1.36,
    });

  }

  // The lift is on the west side of the map. Its shaft never intersects a
  // desk or a jump path. Both landings support the player after release.
  const liftX = -3.48, upper = 3.25;
  const next = nextProject(currentEnv.floors, campus?.currentFloor);
  const liftLight = orbital ? p.accent : 0xffce77;
  const liftTrim = orbital ? 0x417194 : 0x27645c;
  box(liftX, -.245, -.35, 2.76, .49, 3.13, p.plaza);
  box(liftX, upper / 2 + 1, -1.38, 2.58, upper + 2.3, .29, liftTrim);
  glass(liftX, upper / 2 + 1, -1.19, 2.08, upper + 2.12, .044, p.glass);
  for (const side of [-1, 1]) {
    metal(liftX + side * 1.22, 2.79, -1.21, .19, 5.58, .33, p.metalDark);
    lit(liftX + side * 1.02, 2.72, -1.133, .062, 5.42, .054, liftLight);
    metal(liftX + side * .84, 2.6, -1.13, .066, 5.2, .055, p.metal);
  }
  for (let j = 0; j < 9; j++) {
    metal(liftX, .4 + j * .55, -1.12, 1.54, .07, .045, liftTrim);
  }
  for (const y of [0, upper]) {
    const height = y + 2.16;
    metal(liftX, height, -.98, 2.4, .62, .28, p.metalDark);
    signs.addSign({
      title: y ? next?.label ?? "Floor directory" : "Project lift",
      subtitle: y ? "ENTER · S TO DESCEND" : "W / S · RIDE LIFT", arrow: y ? "↓" : "↑",
      x: liftX, y: height, z: -.82, width: 2.29, height: .55,
    });
    surfaces.push({ minX: liftX - 1.38, maxX: liftX + 1.38, minZ: -1.19, maxZ: 1.19, y });
  }
  // Clear centre for the car and rider to pass through the upper landing.
  for (const dir of [-1, 1]) metal(liftX + dir * 1.266, upper - .1, -.09, .198, .2, 2.6, p.roof);
  metal(liftX, upper - .1, -1.235, 2.32, .2, .17, p.roof);
  metal(liftX, 5.76, -.63, 2.95, .18, 1.82, p.roof);
  lit(liftX, 5.64, .23, 2.67, .045, .067, liftLight);
  elevators.push({ minX: liftX - 1.13, maxX: liftX + 1.13, minZ: -.95, maxZ: .95, minY: 0, maxY: upper });
  portals.push(
    { id: "lift", kind: "lift", label: "Project lift", caption: "W or S", action: "Ride up",
      x: liftX, z: 0, y: 0, targetY: upper, radius: .95 },
    { id: next?.key ?? "transit", kind: next ? "project" : "travel", label: next?.label ?? "Floor directory",
      caption: "S to descend", action: next ? "Enter floor" : "Choose floor", x: liftX, z: 0, y: upper, radius: 1.4 },
  );
  const car = createArchBuilder(theme);
  car.lit(liftX, -.074, 0, 2.32, .14, 2.26, p.metalDark);
  car.lit(liftX, -.075, 1.15, 2.18, .07, .05, liftLight);
  for (const dx of [-.98, .98]) car.lit(liftX + dx, .038, 0, .072, .042, 2.09, liftLight);
  const liftCar = car.finish();
  liftCar.name = "project-lift";

  // ── 4. FURNISH EACH STOP: OUTDOOR MAP PLAZA + INTERIOR ROOMS & RACKS ──────
  function buildRoomFurniture(place, px, y, pz, idx) {
    const stHex = STATUS_HEX[place.status] ?? p.accent;
    // Contact base plate
    metal(px, y + 0.035, pz, 2.05, 0.07, 1.04, p.metalDark);

    if (place.kind === "travel") {
      // Outdoor Campus Directory Map Kiosk right at spawn!
      for (const sx of [-1.06, 1.06]) metal(px + sx, y + 1.22, pz, 0.14, 2.38, 0.24, p.metalDark);
      metal(px, y + 2.46, pz, 2.65, 0.18, 0.76, p.roof);
      lit(px, y + 2.36, pz + 0.36, 2.38, 0.06, 0.06, orbital ? p.accent : p.warm);
      metal(px, y + 1.32, pz, 2.1, 1.54, 0.16, p.metalDark);
      signs.addCampusMap({
        title: "CAMPUS MAP",
        subtitle: "← PROJECT LIFT     ·     WORKSPACES →",
        environments: envs,
        currentId: currentEnv.id,
        x: px, y: y + 1.32, z: pz + 0.1, width: 1.98, height: 1.42,
      });
      return;
    }

    if (place.kind === "provider" || place.kind === "usage") {
      // Data Center Server Cabinet with live Usage Gauge painted directly on the rack!
      for (const dx of [-0.46, 0.46]) {
        metal(px + dx, y + 1.08, pz, 0.84, 2.1, 0.78, 0x162236);
        glass(px + dx, y + 1.08, pz + 0.4, 0.74, 1.92, 0.04, 0x3b86b8);
      }
      rackDetail(arch, place, px, y, pz, true);
      const provInfo = (currentEnv.providers ?? []).find((pr) => pr.id === place.id);
      signs.addRackDisplay({ id: place.id,
        label: place.label,
        signal: place.signal || provInfo?.signal || (place.status === "active" ? "RUNNING" : "STANDBY"),
        fraction: place.mainBalance?.fraction ?? provInfo?.fraction ?? null,
        status: place.status,
        x: px, y: y + 1.36, z: pz + 0.44, width: 1.52, height: 0.94,
      });
      signs.addSign({
        title: place.label,
        subtitle: "DATA CENTER",
        status: place.status,
        x: px, y: y + 2.44, z: pz + 0.15, width: 2.05, height: 0.42,
      });
      return;
    }

    if (place.kind === "archive") {
      // Reinforced Archive Vault shelving bay
      for (const dx of [-0.52, 0.52]) {
        metal(px + dx, y + 0.96, pz, 0.92, 1.86, 0.72, 0x1c283d);
        for (let s = 0; s < 3; s++) {
          box(px + dx, y + 0.36 + s * 0.52, pz + 0.34, 0.78, 0.36, 0.08, s % 2 ? p.metal : p.roof);
          lit(px + dx, y + 0.36 + s * 0.52, pz + 0.39, 0.32, 0.06, 0.03, orbital ? p.accent : p.warm);
        }
      }
      signs.addSign({
        title: place.label || "ARCHIVE VAULT",
        subtitle: place.caption || "ARCHIVED CHATS",
        status: "idle",
        x: px, y: y + 2.24, z: pz + 0.16, width: 2.1, height: 0.44,
      });
      return;
    }

    workstation(arch, signs, place, px, y + .072, pz);
    metal(px, y + 2.33, pz + 0.1, 2.22, 0.48, 0.1, p.metalDark);
    lit(px, y + 2.07, pz + 0.14, 2.08, 0.05, 0.04, stHex);
    signs.addSign({
      title: place.label,
      subtitle: place.caption || (place.kind === "request" ? "NEEDS INPUT" : `STUDIO ${idx}`),
      status: place.status,
      x: px, y: y + 2.33, z: pz + 0.16, width: 2.12, height: 0.42,
    });
  }

  for (const { place, i, x, y, z, w, d } of stops) {
    const cz = z - 0.45;
    const px = x + (i ? .47 : .79);
    const pz = z - 1.21;
    const isOutdoor = i === 0;

    if (isOutdoor) {
      // Outdoor landscaped street slab with warm sidewalk edge, lamp & tree
      box(x, y - 0.26, cz, w + 0.6, 0.52, d + 0.4, p.plaza);
      box(x, y - 0.02, cz, w + 0.5, 0.06, d + 0.3, orbital ? 0x263856 : 0xebe0ce);
      lit(x, y - 0.02, cz + d / 2 + 0.16, w * 0.85, 0.06, 0.06, orbital ? p.accent : p.warm);
      // The map faces the playable lane. Its supports double as wayfinding.
      shadow(.32, .01, -1.14, 3.25, 1.3, .32);
      for (let j = 0; j < 4; j++) lit(1.49 + .14 * j, .022, .03, .068, .018, .65, orbital ? p.accent : 0xffcf81);
    } else {
      // Interior Architectural Floor Slab (clean steel I-beam soffit + oak/titanium decking + edge glow!)
      box(x, y - 0.12, cz, w, 0.24, d, orbital ? 0x253754 : 0xece1cf);
      metal(x, y - 0.26, cz, w - 0.08, 0.1, d - 0.08, p.metalDark);
      lit(x, y - 0.12, cz + d / 2 - 0.02, w * 0.84, 0.055, 0.05, STATUS_HEX[place.status] ?? (orbital ? p.accent : p.warm));
      // Sleek front glass safety balustrade on upper floors (leaves floor silhouette unmistakable!)
      if (y > 0.6) {
        glass(x, y + 0.34, cz + d / 2 - 0.08, w - 0.4, 0.56, 0.04, p.glass);
        metal(x, y + 0.62, cz + d / 2 - 0.08, w - 0.36, 0.05, 0.07, p.metal);
      }
      stepsBetween(arch, surfaces, stops[i - 1], stops[i]);
    }

    buildRoomFurniture(place, px, y, pz, i);
    solids.push({ minX: px - 1.05, maxX: px + 1.05, minZ: pz - 0.56, maxZ: pz + 0.56, minY: y, maxY: y + 2.61 });
    surfaces.push({
      minX: x - w / 2, maxX: x + w / 2,
      minZ: cz - d / 2, maxZ: cz + d / 2,
      y,
      oneWay: y >= 2.6,
    });
    anchors.push({
      id: place.id,
      x: x - (isOutdoor ? .734 : .52), y, z, yaw: Math.PI / 2,
      labelX: px, labelY: y + 2.68, labelZ: pz,
    });
  }

  lowerWalk(arch, signs, surfaces, stops);
  // ── 5. NEIGHBORING ENVIRONMENT BUILDINGS CONTINUING DOWN THE AVENUE ───────
  // Walk out the east side of Building A to see & enter every other Environment building!
  const last = stops.at(-1);
  const count = neighbors.length ? Math.max(0, Math.ceil(last.y / 1.32) - 1) : 0;
  // On short projects the last room can be the highest point of the building.
  // Add steps based on the drop so the player can jump back from the street.
  let exitX = last.x + last.w / 2;
  for (let i = 1; i <= count; i++) {
    const x = last.x + i * 3.34, y = last.y * (1 - i / (count + 1));
    const z = last.z * (1 - i / (count + 1));
    box(x, y - .135, z, 2.72, .27, 2.82, p.floor);
    metal(x, y - .29, z, 2.61, .1, 2.71, p.metalDark);
    lit(x, y - .095, z + 1.41, 2.38, .06, .034, liftLight);
    for (const side of [-1, 1]) metal(x + side * .88, y / 2 - .29, z - .89, .14, y, .17, p.metalDark);
    surfaces.push({ minX: x - 1.36, maxX: x + 1.36, minZ: z - 1.41, maxZ: z + 1.41, y });
    exitX = x + 1.36;
  }
  let cursorX = exitX + 1.92;
  neighbors.forEach((env, idx) => {
    const nbW = 6.2;
    const nbFloors = Math.max(2, Math.min(4, (env.floorCount || 1) + 1));
    const nbH = nbFloors * 2.55;
    const nbX = cursorX + nbW / 2;
    const nbZ = deep ? -2.2 : -1.45;
    const accentHex = env.offline ? 0x8d99ae : env.alarm ? 0xffb732 : (orbital ? p.accent : p.accent);

    const minX = cursorX - 1.4;
    const maxX = cursorX + nbW + 1.4;
    box(nbX, -.22, 0, nbW + 2.8, .44, 3, p.plaza);
    lit(nbX, .015, 1.4, nbW + 2.5, .025, .065, accentHex);
    surfaces.push({ minX, maxX, minZ: -1.5, maxZ: 1.5, y: 0 });

    // Multi-story cutaway facade of the neighboring Environment building
    box(nbX, nbH / 2, nbZ, nbW, nbH, 2.2, env.offline ? p.offline : (idx % 2 ? p.wallAlt : p.wall));
    // A shallow folded roof and skylight ridge give each environment a
    // recognizable silhouette from the avenue while keeping the cutaway open.
    for (const side of [-1, 1]) {
      metal(nbX + side * nbW * .24, nbH + .2, nbZ, nbW * .53, .4, 2.5,
        p.roof, [0, 0, side * .065]);
      lit(nbX + side * nbW * .22, nbH + .43, nbZ + .18, nbW * .34, .035, .05,
        accentHex, [0, 0, side * .065]);
    }
    metal(nbX, nbH + .43, nbZ, .22, .12, 2.1, p.metalDark);
    lit(nbX, nbH + 0.02, nbZ + 1.24, nbW + 0.2, 0.08, 0.08, accentHex);
    for (let f = 0; f < nbFloors; f++) {
      const fy = 1.25 + f * 2.45;
      glass(nbX, fy, nbZ + 1.12, nbW - 1.0, 1.65, 0.06, env.offline ? 0x262e3d : p.glass);
      metal(nbX, fy + 0.9, nbZ + 1.14, nbW - 0.7, 0.1, 0.1, p.metalDark);
    }
    // Illuminated Rooftop Building Sign
    metal(nbX, nbH + 1.05, nbZ + 0.8, 5.4, 1.18, 0.2, p.metalDark);
    signs.addSign({
      title: env.label,
      subtitle: env.offline ? "OFFLINE · INSPECT" : env.alarm ? "MEMORY ALARM · ENTER" : `${Math.max(1, env.floorCount || 1)}F · WALK IN`,
      status: env.offline ? "offline" : env.alarm ? "waiting" : "active",
      x: nbX, y: nbH + 1.05, z: nbZ + 0.92, width: 5.15, height: 1.04,
    });
    // An eye-level nameplate is still readable when the roof is offscreen.
    const door = nbZ + 1.24;
    for (const side of [-1, 1]) {
      metal(nbX + side * 1.2, 1.14, door, .15, 2.28, .23, p.metalDark);
      box(nbX + side * .57, 1.08, door, 1.08, 2.16, .059, orbital ? 0x132947 : 0x285458);
      lit(nbX + side * .094, 1.13, door + .045, .042, 1.32, .02, accentHex);
    }
    metal(nbX, 2.47, door, 3.24, .66, .33, p.metalDark);
    signs.addSign({ title: env.label, subtitle: env.offline ? "OFFLINE · INSPECT" : "ENTER BUILDING",
      status: env.offline ? "offline" : "active", x: nbX, y: 2.47, z: door + .18, width: 3.08, height: .585 });
    if (deep) solids.push({ minX: cursorX, maxX: cursorX + nbW, minY: 0, maxY: nbH, minZ: nbZ - 1.1, maxZ: door + .13 });
    portals.push({
      id: env.key,
      kind: "environment",
      label: env.label,
      caption: env.offline ? "Offline environment" : `${Math.max(1, env.floorCount || 1)} floors`,
      status: env.offline ? "idle" : env.alarm ? "waiting" : "active",
      action: env.offline ? "Inspect building" : "Enter building",
      x: nbX,
      y: 0,
      z: 0,
    });
    cursorX += nbW + 2.8;
  });

  const extras = [liftCar, signs.buildMesh(), createSkyDome(theme)];
  if (orbital) extras.push(ringedWorld(deep ? 8 : 6, deep ? 11 : 8, -28, deep ? 5.2 : 3.2, [1.15, -0.34, -0.2]));
  const root = finish(extras);
  root.add(cutaway);

  const world = {
    root,
    updateRacks: signs.updateRacks,
    surfaces,
    solids,
    elevators,
    liftCar,
    portals,
    spawn: { ...anchors[0] },
    anchors,
    cutaway,
    inside: false,
    updateCutaway(player) {
      const state = updateCutaway(player);
      world.inside = state;
      return state;
    },
    fallY: -4.5,
  };
  return world;
}
