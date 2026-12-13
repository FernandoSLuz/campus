import { createArchBuilder, createSignAtlas, createSkyDome } from "./play-world-art.js";
import { ringedWorld } from "./orbital-horizon.js";

const STATUS_HEX = {
  waiting: 0xffb732,
  active: 0x4da3ff,
  done: 0x38d98a,
  error: 0xff5c6c,
  idle: 0x4ca599,
};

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
  const { p, orbital, box, metal, glass, lit, pillar, foliage, finish } = arch;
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
  if (!orbital) {
    // Distant hillside & sunlit campus city skyline behind the boulevard
    for (let x = -14; x <= spanX + 14; x += 9.5) {
      const i = Math.round(x / 9.5);
      const bh = 7.5 + (Math.abs(i * 7) % 5) * 2.2;
      box(x, bh / 2 - 2.4, -15, 7.6, bh, 4.4, i % 2 ? 0xc2d5d4 : 0xd6cfc2);
      glass(x, bh / 2 - 1.6, -12.75, 6.2, bh - 2.4, 0.08, 0x87b7c4);
      metal(x, bh - 2.35, -15, 7.9, 0.28, 4.6, 0x5c7182);
    }
    // Midground park strip & trees behind the street
    box(spanX / 2 - 4, -2.5, -7.8, spanX + 36, 3.6, 6.2, 0x679869);
    for (let x = -8; x <= spanX + 10; x += 6.2) {
      foliage(x, -0.7, -6.6 - (Math.abs(Math.round(x)) % 2) * 1.4, 1.05, Math.abs(Math.round(x)));
    }
  } else {
    // Orbital distant super-structure trusses & docking beacons
    for (let x = -12; x <= spanX + 12; x += 8.4) {
      const i = Math.round(x / 8.4);
      const h = 4.2 + Math.cos(i * 1.9) * 1.6;
      metal(x, -2.2 + h / 2, -13, 1.1, h, 1.1, 0x2f4166);
      box(x, -2.2 + h, -13, 3.2, 0.24, 2.2, 0x455d87);
      lit(x, -2.2 + h + 0.14, -11.9, 2.6, 0.09, 0.08, i % 2 ? p.warm : p.accent);
    }
  }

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

  // Architectural building foundation & cutaway rear shell behind all interior rooms
  if (interiorStops.length) {
    // Warm architectural travertine/concrete ground terrace & foundation plinth (never pitch black!)
    box(bMidX, -1.85, backZ + 0.65, bWidth + 0.8, 3.7, 1.9, orbital ? 0x1b2b48 : 0xcbc0ae);
    lit(bMidX, 0.04, backZ + 1.62, bWidth + 0.4, 0.06, 0.06, orbital ? p.accent : p.warm);
    // Warm / dark architectural rear interior wall spanning full multi-story height
    box(bMidX, bRoofY / 2, backZ, bWidth, bRoofY, 0.32, orbital ? 0x182742 : 0xefe6d8);
    // Exterior side walls (left west facade with open walk-in archway, right east facade with open archway)
    for (const [wx, dir] of [[bLeft, -1], [bRight, 1]]) {
      // Upper wall above the open ground-floor lobby archway
      box(wx, (bRoofY + 2.6) / 2, backZ + 1.1, 0.36, bRoofY - 2.6, 2.5, p.wall);
      metal(wx, bRoofY / 2, backZ + 0.12, 0.42, bRoofY + 0.2, 0.42, p.metalDark);
      // Entrance awning over the walk-in lobby archway
      metal(wx + dir * 0.55, 2.68, 0, 1.35, 0.16, 2.6, p.roof);
      lit(wx + dir * 1.18, 2.68, 0, 0.08, 0.08, 2.4, orbital ? p.accent : p.warm);
    }
    // Illuminated Building Name Plaque mounted cleanly between structural columns (zero post overlap!)
    const activeFloorCount = Math.max(1, (currentEnv.floors ?? []).filter((f) => f.threadCount > 0).length || currentEnv.floorCount || 1);
    metal(bLeft + 4.4, 4.95, backZ + 0.35, 4.0, 0.84, 0.12, p.metalDark);
    signs.addSign({
      title: currentEnv.label,
      subtitle: `${currentEnv.local ? "THIS MACHINE" : "LINKED"} · ${floorLabel} · ${activeFloorCount}F`,
      status: currentEnv.offline ? "offline" : currentEnv.alarm ? "waiting" : "active",
      x: bLeft + 4.4, y: 4.95, z: backZ + 0.43, width: 3.84, height: 0.74,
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

    // Multi-story architectural floor dividers, structural columns & panoramic rear windows!
    const stories = Math.max(2, Math.ceil(bRoofY / 3.0));
    for (let st = 0; st < stories; st++) {
      const sy = st * 2.85 + 0.45;
      if (sy > bRoofY - 1.2) break;
      // Continuous rear architectural window band + horizontal steel spandrel
      metal(bMidX, sy + 0.02, backZ + 0.16, bWidth - 0.3, 0.12, 0.14, p.metal);
      glass(bMidX, sy + 1.42, backZ + 0.18, bWidth - 1.2, 1.9, 0.06, p.glass);
      // Warm interior recessed ceiling light strip per floor
      lit(bMidX, sy + 2.55, backZ + 0.45, bWidth - 1.4, 0.07, 0.12, orbital ? 0xbef5ff : 0xfff3d4);
      // Crisp Floor Number Plaque mounted inside the left stair/elevator bay (`1F`, `2F`, `3F`)
      signs.addSign({
        title: `${st + 1}F`,
        subtitle: st === 0 ? "LOBBY & WORK" : st === 1 ? floorLabel : "UPPER WING",
        status: "idle",
        x: bLeft + 1.15, y: sy + 1.85, z: backZ + 0.24, width: 1.75, height: 0.54,
      });
    }

    // Structural vertical architectural columns dividing the interior bays
    for (let cx = bLeft + 2.2; cx < bRight - 1.2; cx += 4.4) {
      metal(cx, bRoofY / 2, backZ + 0.22, 0.24, bRoofY, 0.26, p.metalDark);
    }

    // Glowing Glass Elevator Shaft inside the west bay of the building!
    const elX = bLeft + 1.15;
    const elZ = deep ? -1.25 : 0;
    glass(elX, bRoofY / 2, backZ + 0.65, 1.65, bRoofY - 0.5, 0.1, 0x8be2f5);
    for (const dx of [-0.84, 0.84]) {
      metal(elX + dx, bRoofY / 2, backZ + 0.65, 0.12, bRoofY - 0.2, 0.14, p.metalDark);
      lit(elX + dx * 0.92, bRoofY / 2, backZ + 0.72, 0.05, bRoofY - 0.6, 0.05, orbital ? p.accent : p.warm);
    }
    elevators.push({
      minX: elX - 0.95, maxX: elX + 0.95,
      minZ: elZ - 1.2, maxZ: elZ + 1.2,
      minY: 0.45, maxY: maxStopY,
    });
  }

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
        subtitle: "ENTER BUILDINGS TO EXPLORE FLOORS · ENTER TRAVEL",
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
      const provInfo = (currentEnv.providers ?? []).find((pr) => pr.id === place.id);
      signs.addRackDisplay({
        label: place.label,
        signal: place.signal || provInfo?.signal || (place.status === "active" ? "RUNNING" : "STANDBY"),
        fraction: place.balances?.[0]?.fraction ?? provInfo?.fraction ?? null,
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

    // Furnished Thread Workroom inside the cutaway building (desk, glowing monitor, status header!)
    for (const dx of [-0.74, 0.74]) metal(px + dx, y + 0.44, pz, 0.09, 0.84, 0.68, p.metal);
    box(px, y + 0.86, pz, 1.88, 0.1, 0.86, orbital ? 0x3b5378 : p.wood);
    metal(px - 0.1, y + 1.18, pz - 0.12, 0.12, 0.52, 0.1, p.metalDark);
    metal(px - 0.1, y + 1.52, pz - 0.08, 1.24, 0.72, 0.08, p.metalDark);
    signs.addMonitorScreen({
      label: place.label,
      status: place.status,
      x: px - 0.1, y: y + 1.52, z: pz - 0.02, width: 1.14, height: 0.62,
    });
    // Status beacon tower on corner of desk + crisp overhead room plaque
    metal(px + 0.74, y + 1.05, pz + 0.12, 0.16, 0.24, 0.16, p.metalDark);
    lit(px + 0.74, y + 1.22, pz + 0.12, 0.15, 0.15, 0.15, stHex);
    metal(px, y + 2.28, pz + 0.1, 2.22, 0.48, 0.1, p.metalDark);
    lit(px, y + 2.02, pz + 0.14, 2.08, 0.05, 0.04, stHex);
    signs.addSign({
      title: place.label,
      subtitle: place.caption || (place.kind === "request" ? "NEEDS INPUT" : `STUDIO ${idx}`),
      status: place.status,
      x: px, y: y + 2.28, z: pz + 0.16, width: 2.12, height: 0.42,
    });
  }

  for (const { place, i, x, y, z, w, d } of stops) {
    const cz = z - 0.45;
    const px = x + 0.47;
    const pz = z - 1.21;
    const isOutdoor = i === 0;

    if (isOutdoor) {
      // Outdoor landscaped street slab with warm sidewalk edge, lamp & tree
      box(x, y - 0.26, cz, w + 0.6, 0.52, d + 0.4, p.plaza);
      box(x, y - 0.02, cz, w + 0.5, 0.06, d + 0.3, orbital ? 0x263856 : 0xebe0ce);
      lit(x, y - 0.02, cz + d / 2 + 0.16, w * 0.85, 0.06, 0.06, orbital ? p.accent : p.warm);
      // Street lamp & tree framing the outdoor entrance plaza
      metal(x - 1.55, y + 1.6, cz - 1.15, 0.14, 3.2, 0.14, p.metalDark);
      lit(x - 1.35, y + 3.12, cz - 1.15, 0.5, 0.1, 0.22, orbital ? p.accent : 0xfff0cc);
      if (!orbital) foliage(x - 2.2, y - 0.1, cz - 1.55, 0.88, 1);
      // Directional street arrow pointing straight into Building A!
      metal(x + 1.55, y + 0.72, cz - 0.9, 0.1, 1.44, 0.1, p.metalDark);
      signs.addSign({
        title: currentEnv.label,
        subtitle: "ENTER BUILDING",
        arrow: "→",
        status: currentEnv.offline ? "offline" : "active",
        x: x + 1.55, y: y + 1.46, z: cz - 0.82, width: 1.55, height: 0.44,
      });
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
      // Visual architectural diagonal stair stringer connecting from previous floor level
      if (i > 1) {
        const prev = stops[i - 1];
        const dy = y - prev.y;
        if (Math.abs(dy) > 0.2) {
          const sx = (prev.x + x) / 2;
          const sy = (prev.y + y) / 2 - 0.08;
          const sz = (prev.z + z) / 2 - 0.65;
          const tilt = Math.atan2(dy, x - prev.x);
          metal(sx, sy, sz, 1.35, 0.1, 0.65, p.metal, [0, 0, tilt]);
          lit(sx, sy + 0.06, sz + 0.33, 1.25, 0.03, 0.03, orbital ? p.accent : p.warm, [0, 0, tilt]);
        }
      }
    }

    buildRoomFurniture(place, px, y, pz, i);
    solids.push({ minX: px - 1.05, maxX: px + 1.05, minZ: pz - 0.56, maxZ: pz + 0.56, minY: y, maxY: y + 2.18 });
    surfaces.push({
      minX: x - w / 2, maxX: x + w / 2,
      minZ: cz - d / 2, maxZ: cz + d / 2,
      y,
      oneWay: y > 0.6,
    });
    anchors.push({
      id: place.id,
      x: x - 0.52, y, z, yaw: Math.PI / 2,
      labelX: px, labelY: y + 2.68, labelZ: pz,
    });
  }

  // ── 5. NEIGHBORING ENVIRONMENT BUILDINGS CONTINUING DOWN THE AVENUE ───────
  // Walk out the east side of Building A to see & enter every other Environment building!
  let cursorX = bRight + 3.2;
  neighbors.forEach((env, idx) => {
    const nbW = 6.2;
    const nbFloors = Math.max(2, Math.min(4, (env.floorCount || 1) + 1));
    const nbH = nbFloors * 2.55;
    const nbX = cursorX + nbW / 2;
    const nbZ = deep ? -2.2 : -1.45;
    const accentHex = env.offline ? 0x8d99ae : env.alarm ? 0xffb732 : (orbital ? p.accent : p.accent);

    // Connecting boulevard sidewalk walkway leading up to the building's entrance
    box(nbX - 1.2, -0.22, 0, nbW + 3.4, 0.44, 3.0, p.plaza);
    lit(nbX - 1.2, 0.02, 1.4, nbW + 2.6, 0.05, 0.05, accentHex);
    surfaces.push({ minX: cursorX - 2.6, maxX: cursorX + nbW + 0.8, minZ: -1.5, maxZ: 1.5, y: 0 });

    // Multi-story cutaway facade of the neighboring Environment building
    box(nbX, nbH / 2, nbZ, nbW, nbH, 2.2, env.offline ? p.offline : (idx % 2 ? p.wallAlt : p.wall));
    metal(nbX, nbH + 0.2, nbZ, nbW + 0.5, 0.4, 2.5, p.roof);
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
    // Ground-floor illuminated entrance archway portal
    metal(nbX, 2.25, nbZ + 1.35, 2.6, 0.16, 0.7, p.metalDark);
    lit(nbX, 2.25, nbZ + 1.7, 2.4, 0.07, 0.05, accentHex);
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

  const extras = [signs.buildMesh(), createSkyDome(theme)];
  if (orbital) extras.push(ringedWorld(deep ? 8 : 6, deep ? 11 : 8, -28, deep ? 5.2 : 3.2, [1.15, -0.34, -0.2]));
  const root = finish(extras);

  return {
    root,
    surfaces,
    solids,
    elevators,
    portals,
    spawn: { ...anchors[0] },
    anchors,
    fallY: -4.5,
  };
}
