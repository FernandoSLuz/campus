import { createArchBuilder, createSignAtlas, createSkyDome, rackReadout } from "./play-world-art.js";
import { atriumPlan, atriumInterior } from "./play-atrium.js";
import { ringedWorld } from "./orbital-horizon.js";

import { statusColors as STATUS_HEX, workstation, rackDetail, nextProject, faceAisle } from "./play-furnishings.js";

/**
 * Architectural 3D Explore Campus:
 * - Outdoor landscaped entry courtyard with an illuminated Campus Directory Map
 *   and directional wayfinding pylons.
 * - Flanking architectural buildings for neighboring environments (walk-up portals).
 * - Walk-in glass-and-timber / titanium Main Environment Building with soaring
 *   skylight atrium, lobby directory + elevator, glass-walled work studios with
 *   overhead plaques, chilled-aisle Data Center with live usage-bar racks, and
 *   a rear Archive Vault.
 */
export function createExploreWorld({ theme, destinations, campus = null }) {
  const arch = createArchBuilder(theme, "z");
  const { p, orbital, box, metal, glass, lit, pillar, foliage, shadow, tiledFloor, finish } = arch;
  const signs = createSignAtlas(theme);
  const solids = [];
  const anchors = [];
  const portals = [];
  const cameraWalls = [];

  // Broad walkable ground covering outdoor courtyard + indoor main building atrium
  const surfaces = [{ minX: -11.2, maxX: 11.2, minZ: -13.6, maxZ: 14.4, y: 0 }];

  function solid(minX, maxX, minZ, maxZ, maxY, minY = 0) {
    solids.push({ minX, maxX, minZ, maxZ, minY, maxY });
  }
  function block(x, z, hx, hz, maxY) {
    solid(x - hx, x + hx, z - hz, z + hz, maxY);
  }

  const envs = campus?.environments ?? [];
  const currentEnv = envs.find((e) => e.id === campus?.currentEnvironment) ?? envs[0] ?? {
    id: "main",
    label: destinations[0]?.caption || (orbital ? "Orbital Station" : "Main Studio"),
    local: true,
    offline: false,
    alarm: false,
    floorCount: 1,
    threadCount: destinations.filter((d) => d.kind === "room" || d.kind === "request").length,
    floors: [],
  };
  const neighbors = envs.filter((e) => e.id !== currentEnv.id).slice(0, 4);
  const floorLabel = campus?.currentFloorLabel || destinations[0]?.caption || "Main Floor";

  // ── 1. GROUND & OUTDOOR CAMPUS PROMENADE ──────────────────────────────────
  const floorMesh = tiledFloor(0, 0.002, 0.4, 24.4, 30.2, 2.4);
  // Wide landscaped campus surround outside the walkable boundary
  box(0, -0.34, 0.4, 24.4, 0.68, 30.2, p.plaza);
  if (!orbital) {
    box(0, -0.58, 0, 140, 0.9, 140, 0x6f9e73);
    // Distant campus skyline silhouette ring for realistic horizon depth
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + 0.18;
      const dist = 42 + (i % 3) * 7;
      const bx = Math.cos(ang) * dist;
      const bz = Math.sin(ang) * dist;
      const bh = 9 + (i % 4) * 3.8;
      box(bx, bh / 2 - 0.2, bz, 8.2, bh, 7.6, i % 2 ? 0xd9cbb8 : 0xc5d1d8);
      glass(bx, bh / 2 + 0.4, bz + (bz < 0 ? 3.84 : -3.84), 6.8, bh - 2.2, 0.08, p.glass);
      metal(bx, bh - 0.1, bz, 8.5, 0.35, 7.9, p.roof);
    }
  } else {
    // Orbital station structural exterior deck trusses
    for (let i = -3; i <= 3; i++) {
      box(i * 10, -2.2, -26, 9.6, 0.6, 4.2, p.metalDark);
      lit(i * 10, -1.85, -24.1, 8.8, 0.09, 0.1, p.accent);
      pillar(i * 10, -4.4, -26, 0.7, 4.6, p.metal, { bucket: "metal", seg: 8 });
    }
  }

  // Luminous promenade center runner leading straight from spawn through the main entrance
  box(0, .014, 9.864, 3.6, .016, 9.472, orbital ? 0x18253d : 0xcab294);
  box(0, .014, -3.536, 3.6, .016, 17.328, orbital ? 0x14243e : 0x386357);
  box(0, .025, 5.161, 3.618, .026, .173, orbital ? p.metal : 0xcd8e52);
  for (const side of [-1, 1]) {
    box(side * 1.882, .022, 1.2, .15, .023, 26.4, orbital ? p.metalDark : 0x4b695d);
    // Broad shadow of the canopy and narrow amber ribbons guide the eye
    // to the open walkway. Nothing on the route uses a coplanar decal.
    shadow(side * 1.5, .035, 5.01, 6.44, 4.61, .38);
    lit(side * 1.836, .04, 1.2, .047, .014, 26.22, orbital ? p.accent : 0xffc175);
    for (let j = 0; j < 13; j++) {
      const cz = 13.8 - j * 2;
      box(side * 1.705, .027, cz, .16, .009, .075, orbital ? p.metal : 0x977754);
      box(side * 1.704, .026, cz - .164, .16, .006, .032, orbital ? p.metalDark : 0xb09474);
    }
    for (const az of [10.14, 9.67, 5.28, 4.81, -1.5, -6.5]) {
      box(side * .178, .033, az, .388, .012, .104, orbital ? 0x69c0db : az > 5.16 ? 0x42675e : 0xc8ae78,
        { rot: [0, -side * .48, 0] });
    }
  }

  // A planted forecourt in Studio, life-support cabinets and lit ribs on
  // the station. Keep the route to the directory and entrance unobstructed.
  for (const side of [-1, 1]) {
    const x = side * 3.61;
    shadow(x, .004, 6.61, 3.53, 2.76, .39);
    if (orbital) {
      block(x, 6.51, .96, .57, 1.68);
      metal(x, .35, 6.51, 1.88, .70, 1.1, 0x172139);
      metal(x, .701, 6.51, 1.92, .09, 1.14, p.metal);
      for (let j = -1; j <= 1; j++) {
        const cx = x + j * .53;
        pillar(cx, 1.127, 6.5, .214, .78, p.metalDark, { bucket: "metal", seg: 8 });
        pillar(cx, 1.53, 6.5, .22, .148, p.metal, { top: .68, bucket: "metal", seg: 8 });
        for (const yy of [.865, 1.4]) pillar(cx, yy, 6.5, .22, .039, j ? p.accent : p.warm, { bucket: "lit", seg: 8 });
        lit(cx, .48, 7.07, .3, .047, .029, j ? p.accent : p.warm);
      }
    } else {
      block(x, 6.52, .98, .62, 2.29);
      box(x, .21, 6.52, 1.93, .42, 1.18, 0x885139);
      box(x, .44, 6.52, 2.01, .12, 1.23, 0xd9a873);
      box(x, .512, 6.52, 1.84, .039, 1.1, 0x336648);
      for (let j = -1; j <= 1; j++) arch.fronds(x + j * .59, .485, 6.5, j ? .834 : 1.315, j + 1);
    }
    const seatX = side * 5.89;
    block(seatX, 10.65, .99, .37, .94);
    shadow(seatX, .003, 10.65, 2.88, 1.52);
    for (const dx of [-.72, .72]) metal(seatX + dx, .238, 10.65, .093, .476, .56, p.metalDark);
    for (let j = 0; j < 4; j++) {
      box(seatX, .492, 10.384 + j * .179, 1.93, .074, .155, p.wood);
      if (j < 2) box(seatX, .662 + j * .18, 10.333, 1.93, .146, .089, p.wood);
    }
    for (const dx of [-.69, .69]) metal(seatX + dx, .614, 10.269, .066, .58, .047, p.metalDark);
  }

  // Outdoor promenade perimeter benches, planters, street lamps & trees
  for (const side of [-1, 1]) {
    // Leave a direct approach to both street entrances, including the
    // second pair. Keep the islands on the median between their paths.
    for (const z of [9.96]) {
      const px = side * 8.6;
      if (!orbital) {
        box(px, 0.28, z, 2.2, 0.56, 1.8, p.wallAlt);
        box(px, 0.58, z, 2.0, 0.08, 1.6, 0x588c5c);
        foliage(px, 0.62, z, 0.92, Math.abs(Math.round(z + side)));
        block(px, z, 1.12, 0.92, 3.6);
      } else {
        metal(px, 1.8, z, 0.28, 3.6, 0.28, p.metal);
        lit(px, 3.55, z, 0.55, 0.14, 0.55, p.accent);
        block(px, z, 0.35, 0.35, 3.6);
      }
    }
    // Outdoor architectural light bollards along the courtyard entry path
    for (const z of [13.95, 8.69]) {
      const lx = side * 4.9;
      metal(lx, 1.59, z, 0.16, 3.18, 0.16, p.metalDark);
      metal(lx - side * 0.35, 3.24, z, 0.9, 0.12, 0.24, p.metal);
      lit(lx - side * 0.45, 3.16, z, 0.62, 0.06, 0.16, orbital ? p.accent : 0xfff0cc);
      block(lx, z, 0.2, 0.2, 3.3);
    }
  }

  // Outdoor Wayfinding Pylon on the left side of the plaza (points to Wings & Zones)
  const pylonX = -3.4;
  const pylonZ = 9.8;
  shadow(pylonX, .003, pylonZ, 2.16, 1.34, .41);
  block(pylonX, pylonZ, .48, .32, 2.8);
  block(pylonX + .08, pylonZ + .14, .86, .06, 2.5);
  metal(pylonX, 1.35, pylonZ, 0.24, 2.7, 0.24, p.metalDark);
  box(pylonX, 0.12, pylonZ, 0.92, 0.24, 0.64, p.roof);
  lit(pylonX, 2.72, pylonZ, 0.34, 0.08, 0.34, orbital ? p.accent : p.warm);
  // Directional blades mounted cleanly in front of the pylon post (zero Z intersection!)
  box(pylonX + 0.08, 2.25, pylonZ + 0.14, 1.72, 0.46, 0.08, p.metalDark, { bucket: "metal" });
  signs.addSign({
    title: currentEnv.label,
    subtitle: "MAIN ENTRANCE AHEAD",
    arrow: "↑",
    status: currentEnv.offline ? "offline" : "active",
    x: pylonX + 0.08, y: 2.25, z: pylonZ + 0.195, width: 1.66, height: 0.42, doubleSided: false,
  });
  box(pylonX + 0.08, 1.70, pylonZ + 0.14, 1.72, 0.46, 0.08, p.metalDark, { bucket: "metal" });
  signs.addSign({
    title: neighbors[0]?.label ?? (orbital ? "Transport beacon" : "Transit kiosk"),
    subtitle: neighbors[0] ? (neighbors[0].offline ? "OFFLINE WING" : "LINKED BUILDING") : "DIRECTORY & FAST TRAVEL",
    arrow: neighbors[0] ? "←" : "→",
    status: neighbors[0]?.offline ? "offline" : neighbors[0]?.alarm ? "waiting" : "idle",
    x: pylonX + 0.08, y: 1.70, z: pylonZ + 0.195, width: 1.66, height: 0.42,
  });

  // ── 2. NEIGHBORING ENVIRONMENT BUILDINGS FLANKING THE COURTYARD ───────────
  const flankSlots = [12.51, 7.64].flatMap((z) => [1, -1].map((face) => ({
    x: -13.6 * face, z, face, rotY: face * Math.PI / 2, portalX: -9.58 * face,
  })));
  neighbors.forEach((env, idx) => {
    const slot = flankSlots[idx];
    if (!slot) return;
    const floors = Math.max(2, Math.min(4, (env.floorCount || 1) + 1));
    const bh = floors * 2.4;
    const bw = 4.6;
    const bd = 4.24;
    const bodyCol = env.offline ? p.offline : (idx % 2 ? p.wallAlt : p.wall);
    const accentHex = env.offline ? 0x8d99ae : env.alarm ? 0xffb732 : p.accent;

    // Building shell + architectural cornice + glazed floor bands
    box(slot.x, bh / 2, slot.z, bw, bh, bd, bodyCol);
    metal(slot.x, bh + 0.18, slot.z, bw + 0.36, 0.36, bd + 0.36, p.roof);
    lit(slot.x + slot.face * (bw / 2 + 0.16), bh + 0.18, slot.z, 0.08, 0.14, bd * 0.88, accentHex);

    for (let f = 1; f < floors; f++) {
      const fy = 1.2 + f * 2.35;
      glass(slot.x + slot.face * (bw / 2 + 0.03), fy, slot.z, 0.08, 1.55, bd - 0.9, env.offline ? 0x2a3140 : p.glass);
      metal(slot.x + slot.face * (bw / 2 + 0.05), fy + 0.84, slot.z, 0.14, 0.12, bd - 0.6, p.metalDark);
    }

    // Entrance canopy & illuminated glass doorway facing the courtyard
    const doorX = slot.x + slot.face * (bw / 2 + 0.55);
    metal(doorX, 2.55, slot.z, 1.3, 0.16, 2.8, p.metalDark);
    lit(doorX + slot.face * 0.67, 2.55, slot.z, 0.06, 0.09, 2.6, accentHex);
    glass(slot.x + slot.face * (bw / 2 + 0.06), 1.25, slot.z, 0.09, 2.3, 2.1, env.offline ? 0x262c38 : 0x5bd4e8);

    for (const side of [-1, 1]) {
      const x = slot.x + slot.face * (bw / 2 + .14);
      metal(x, 1.235, slot.z + side * 1.116, .23, 2.47, .135, p.metalDark);
      lit(x + slot.face * .125, 1.292, slot.z + side * .979, .046, 2.338, .036, accentHex);
      metal(x, 1.216, slot.z + side * .041, .062, 2.342, .041, p.metalDark);
      glass(x, 1.27, slot.z + side * 1.613, .093, 1.698, .694, p.glass);
      box(-slot.face * 9.715, .019, slot.z + side * .79, 2.88, .012, .043, p.metal);
    }
    box(-slot.face * 9.715, .009, slot.z, 2.88, .013, 1.51, orbital ? 0x243657 : 0x507167);
    // The same name is readable from across the plaza and at eye level.
    signs.addSign({
      title: env.label, x: doorX + slot.face * .68, y: 2.8, z: slot.z, width: 2.75, height: .48,
      rotY: slot.rotY, status: env.offline ? "offline" : "active",
    });
    metal(doorX + slot.face * .609, 2.813, slot.z, .11, .544, 2.8, p.metalDark);
    cameraWalls.push({ minX: slot.x - bw / 2, maxX: slot.x + bw / 2,
      minZ: slot.z - bd / 2, maxZ: slot.z + bd / 2, minY: 0, maxY: bh + .34 });
    // Rooftop Environment Name Sign facing the plaza
    const signX = slot.x + slot.face * (bw / 2 + 0.24);
    metal(signX, bh + 0.96, slot.z, 0.14, 1.18, 4.32, p.metalDark);
    signs.addSign({
      title: env.label,
      subtitle: env.offline ? "OFFLINE · INSPECT STATUS" : env.alarm ? "MEMORY ALARM · LINKED" : `${Math.max(1, env.floorCount || 1)}F · LINKED MACHINE`,
      status: env.offline ? "offline" : env.alarm ? "waiting" : "active",
      x: signX + slot.face * 0.09, y: bh + 0.96, z: slot.z, width: 4.2, height: 1.06, rotY: slot.rotY,
    });

    // Offline hazard bollards or alarm rooftop beacon
    if (env.offline) {
      for (const dz of [-0.9, 0, 0.9]) {
        block(doorX + slot.face * .35, slot.z + dz, .092, .092, .925);
        metal(doorX + slot.face * 0.35, 0.45, slot.z + dz, 0.14, 0.9, 0.14, 0x222938);
        lit(doorX + slot.face * 0.35, 0.85, slot.z + dz, 0.18, 0.12, 0.18, 0xffb732);
      }
    } else if (env.alarm) {
      lit(slot.x, bh + 0.62, slot.z, 0.52, 0.48, 0.52, 0xffb732);
    }

    portals.push({
      id: env.key,
      kind: "environment",
      label: env.label,
      caption: env.offline ? "Offline environment" : "Linked environment building",
      status: env.offline ? "idle" : env.alarm ? "waiting" : "active",
      action: env.offline ? "Inspect building" : "Enter building",
      x: slot.portalX, y: 0, z: slot.z, radius: 1.57,
    });
  });

  // ── 3. MAIN WALK-IN ENVIRONMENT BUILDING (z = +5.4 to -14.2) ──────────────
  const bMinX = -10.6;
  const bMaxX = 10.6;
  const bFrontZ = 5.4;
  const bBackZ = -14.2;
  const bH = 5.6;
  const doorHalf = 2.45; // Wide 4.9m walk-in doorway!

  // Building front facade walls left & right of open entrance archway
  const frontWallW = (bMaxX - doorHalf);
  box(0, 4.69, bFrontZ, doorHalf * 2, 1.8, .4, orbital ? 0x1d2e46 : 0x355d53);
  // A planted roof in Studio and a docking gantry on Orbital give the two
  // entrances different silhouettes. The centre remains clear for the sign.
  metal(0, bH + .02, bFrontZ, 21.52, .21, 1.02, orbital ? 0x17283f : 0x2d534e);
  lit(0, bH - .046, bFrontZ + .53, 20.84, .036, .062, orbital ? p.accent : 0xffd18a);
  for (const side of [-1, 1]) {
    const x = side * 5.82;
    metal(x, bH + .147, bFrontZ - .45, 5.86, .185, 1.58, orbital ? p.metal : p.wallAlt);
    if (orbital) {
      for (let j = 0; j < 6; j++) {
        const sx = side * (3.31 + j * .9);
        metal(sx, 6.28, bFrontZ - .59, .824, 1.09, .086, 0x294c82, [-.59, 0, 0]);
        metal(sx, 6.23, bFrontZ - .8, .085, .91, .14, p.metalDark);
        lit(sx, 6.732, bFrontZ - .889, .75, .038, .057, p.accent);
      }
      pillar(side * 2.77, 6.38, bFrontZ - .34, .084, 1.51, p.metalDark, { bucket: "metal" });
      pillar(side * 2.77, 7.19, bFrontZ - .34, .09, .162, p.warm, { bucket: "lit" });
    } else {
      box(x, 5.96, bFrontZ - .4, 5.73, .311, 1.42, 0x93553a);
      for (let j = 0; j < 7; j++) {
        const offset = 3.46 + j * .773;
        foliage(side * offset, 5.86, bFrontZ - .50, .35 + .069 * (j % 3), j + (side > 0 ? 1 : 3));
      }
      for (const k of [-2.63, -1.32, 0, 1.32, 2.63]) metal(x + k, 6.18, bFrontZ + .35, .052, .7, .06, 0x2d534e);
      metal(x, 6.51, bFrontZ + .35, 5.41, .064, .083, 0x315454);
    }
  }
  for (const side of [-1, 1]) {
    const cx = side * (doorHalf + frontWallW / 2);
    // Metal reveals around the window and a recessed timber sill.
    metal(cx, .91, bFrontZ + .127, frontWallW + .044, .131, .433, orbital ? 0x17283f : 0x34584f);
    metal(cx, 3.868, bFrontZ + .138, frontWallW + .044, .143, .415, orbital ? 0x1d3051 : 0x34584f);
    // Lower architectural plinth + upper spandrel + full-height glass curtain wall
    box(cx, 0.45, bFrontZ, frontWallW, 0.9, 0.38, p.wallAlt);
    box(cx, 4.75, bFrontZ, frontWallW, 1.7, 0.42, p.wall);
    glass(cx, 2.45, bFrontZ, frontWallW - 0.4, 3.05, 0.1, p.glass);
    for (let j = 0; j < 11; j++) {
      const sx = side * (doorHalf + .32 + j * .714);
      box(sx, 4.76, bFrontZ + .253, .124, 1.62, .186, orbital ? p.metalDark : p.wood);
      if (orbital && j % 3 === 0) lit(sx, 4.22, bFrontZ + .354, .063, .43, .04, p.accent);
    }
    for (const j of [0, 1, 2, 3, 4]) {
      const ax = side * (3.38 + j * .61);
      metal(ax, 3.534, bFrontZ + .586, .11, .13, 1.6, orbital ? p.metalDark : 0x9b633b);
    }
    for (const front of [-1, 1]) {
      const bx = side * (doorHalf - .072);
      const bz = bFrontZ + front * .27;
      metal(bx, 1.8, bz, .213, 3.6, .264, orbital ? 0x375579 : 0x2c5147);
      lit(bx - side * .055, 1.79, bz + .138, .039, 3.23, .019, orbital ? p.accent : 0xffdb91);
    }
    // Steel curtain-wall mullions
    for (let m = 0; m <= 3; m++) {
      const mx = side * (doorHalf + (m / 3) * (frontWallW - 0.15));
      metal(mx, bH / 2, bFrontZ, 0.22, bH, 0.46, p.metalDark);
    }
    // Collidable front wall segments (leaving center entrance wide open!)
    solid(
      Math.min(side * (doorHalf - .18), side * bMaxX),
      Math.max(side * (doorHalf - .18), side * bMaxX),
      bFrontZ - .41, bFrontZ + .41, bH,
    );
  }

  // Open automatic sliding glass doors parked neatly inside the entrance frame
  for (const side of [-1, 1]) {
    glass(side * (doorHalf + 0.95), 1.65, bFrontZ - .24, 1.6, 3.2, 0.06, 0x99e0f2);
    metal(side * (doorHalf + 0.16), 1.65, bFrontZ - .24, 0.08, 3.28, 0.1, p.metal);
  }

  // Grand entrance awning canopy + Crisp Illuminated Building Facade Sign at eye-friendly height!
  metal(0, 3.68, bFrontZ + 0.66, 9.2, 0.22, 1.8, p.roof);
  lit(0, 3.57, bFrontZ + 1.52, 8.8, 0.07, 0.07, orbital ? p.accent : p.warm);
  cameraWalls.push({ minX: -4.6, maxX: 4.6, minZ: bFrontZ - .28, maxZ: bFrontZ + 1.57, minY: 3.53, maxY: bH });
  cameraWalls.push({ minX: -bMaxX, maxX: bMaxX, minZ: bBackZ, maxZ: bFrontZ, minY: 5.18, maxY: bH });
  // Folded roof planes make the entrance read as a real building from the
  // courtyard. The two shallow slopes frame the planted atrium and leave the
  // doorway open, with one shared material batch for mobile rendering.
  for (const side of [-1, 1]) {
    metal(side * 5.42, 6.02, bFrontZ - .05, 5.88, .18, 1.72,
      orbital ? p.metal : p.wood, [0, 0, side * .075]);
    lit(side * 5.42, 5.91, bFrontZ + .81, 5.42, .045, .045,
      orbital ? p.accent : 0xffd18a, [0, 0, side * .075]);
  }
  metal(0, 4.44, bFrontZ + .432, 6.67, 1.29, .145, p.metalDark);
  for (const side of [-1, 1]) {
    metal(side * 3.44, 4.43, bFrontZ + .393, .17, 1.37, .29, orbital ? 0x213455 : 0x34584f);
    for (const y of [4.04, 4.38, 4.72]) lit(side * 3.44, y, bFrontZ + .55, .072, .189, .034, orbital ? p.accent : p.warm);
  }
  const activeFloorCount = Math.max(1, (currentEnv.floors ?? []).filter((f) => f.threadCount > 0).length || currentEnv.floorCount || 1);
  const envSubtitle = currentEnv.offline
    ? "OFFLINE ENVIRONMENT"
    : `${currentEnv.local ? "THIS MACHINE" : "LINKED"} · ${floorLabel} · ${activeFloorCount}F`;
  signs.addSign({
    title: currentEnv.label,
    subtitle: envSubtitle,
    status: currentEnv.alarm ? "waiting" : currentEnv.offline ? "offline" : "active",
    x: 0, y: 4.44, z: bFrontZ + .521, width: 6.55, height: 1.184,
  });

  // Side panoramic glass curtain walls (x = ±10.6) + Back architectural wall (z = -14.2)
  for (const side of [-1, 1]) {
    const wx = side * bMaxX;
    const len = bFrontZ - bBackZ;
    const midZ = (bFrontZ + bBackZ) / 2;
    box(wx, 0.35, midZ, 0.34, 0.7, len, p.wallAlt);
    box(wx, bH - 0.4, midZ, 0.38, 0.8, len, p.roof);
    glass(wx, 2.95, midZ, 0.09, 4.4, len - 0.4, p.glass);
    for (let z = bBackZ; z <= bFrontZ; z += 4.9) {
      metal(wx, (bH - .8) / 2, z, .376, bH - .8, .34, p.metalDark);
    }
    // The camera and walker share the real wall, including the half-depth
    // of the last mullion. An extended camera plane traps the pivot outside.
    block(wx, midZ, .2, len / 2 + .17, bH);
  }
  // Every occupied bay, quiet nook, service cabinet and column takes its
  // position from the same grid. A solid end wall closes the circulation loop.
  const plan = atriumPlan(destinations);
  box(0, (bH - .5) / 2, bBackZ, bMaxX * 2, bH - .5, .42, p.wall);
  metal(0, bH - .215, bBackZ, bMaxX * 2 + .4, .57, .6, p.roof);
  for (const side of [-1, 1]) {
    box(side * 7.042, bH - .06, (bFrontZ + bBackZ) / 2, 7.18, .24, bFrontZ - bBackZ, p.roof);
    for (const [z, length] of [[3.736, 3.368], [-13.06, 2.23]]) {
      box(side * 1.728, 5.454, z, 3.453, .214, length, p.roof);
    }
  }
  atriumInterior(arch, signs, block, plan, floorLabel, destinations);

  // Glass Elevator & Floor Directory Core inside the front-left lobby (x = -8.4, z = 3.0)
  const elX = -8.6;
  const elZ = 2.9;
  block(elX, elZ, 1.35, 1.15, 5.4);
  metal(elX, 2.7, elZ, 2.5, 5.4, 2.1, p.metalDark);
  glass(elX + 1.26, 2.7, elZ, 0.08, 4.8, 1.65, 0x8be2f5);
  lit(elX + 1.29, 2.7, elZ - 0.88, 0.08, 4.8, 0.08, orbital ? p.accent : p.warm);
  lit(elX + 1.29, 2.7, elZ + 0.88, 0.08, 4.8, 0.08, orbital ? p.accent : p.warm);
  // A centre-parting pair of doors faces the player's landing. The call
  // panel and the action share the same side of the lobby.
  for (const side of [-1, 1]) {
    metal(elX + 1.319, 1.352, elZ + side * .392, .058, 2.702, .754, orbital ? 0x254875 : 0x3f6a64);
    lit(elX + 1.352, 1.645, elZ + side * .054, .017, .796, .036, p.warm);
  }
  metal(elX + 1.345, 1.318, elZ + .967, .089, .584, .23, p.metalDark);
  for (const y of [1.219, 1.412]) lit(elX + 1.395, y, elZ + .967, .031, .118, .105, p.accent);
  box(-4.488, .015, 3.289, 5.026, .017, 1.361, orbital ? 0x233850 : 0x995938);
  // Elevator floor directory header sign
  const otherFloor = nextProject(currentEnv.floors, campus?.currentFloor);
  signs.addSign({
    title: "ELEVATOR · FLOORS",
    subtitle: otherFloor ? `NEXT: ${otherFloor.label}` : `${Math.max(1, currentEnv.floorCount || 1)} FLOOR ACTIVE`,
    arrow: "↕",
    status: "active",
    x: elX + 1.33, y: 3.45, z: elZ, width: 1.9, height: 0.56, rotY: Math.PI / 2,
  });
  portals.push({
    id: otherFloor ? otherFloor.key : "transit",
    kind: otherFloor ? "project" : "travel",
    label: otherFloor ? `Elevator → ${otherFloor.label}` : "Floor elevator",
    caption: otherFloor ? `Switch to ${otherFloor.label}` : "Choose any floor or environment",
    status: "active",
    action: otherFloor ? `Go to ${otherFloor.label}` : "Choose floor",
    x: elX + 2.1,
    y: 0,
    z: elZ,
  });

  // ── 5. DESTINATION STOPS: KIOSK + GLASS STUDIOS + DATA CENTER + ARCHIVE ──

  function buildWorkStudio(place, x, z, side, row) {
    const stHex = STATUS_HEX[place.status] ?? p.accent;
    // Semi-enclosed glass studio bay (open toward center aisle so player walks right in!)
    const bayW = 3.2;
    const bayD = 2.9;
    const wallH = 2.65;
    const outerX = x + side * (bayW / 2 - 0.06);
    // Floor accent rug inside studio bay
    box(x, 0.014, z, bayW - 0.16, 0.016, bayD - 0.16, orbital ? 0x1d2e4c : 0xe5d8c4);
    // Back & side frosted-glass architectural partitions framed in brushed aluminum
    for (const dz of [-bayD / 2, bayD / 2]) {
      block(x, z + dz, bayW / 2, .06, wallH);
      metal(x, 0.06, z + dz, bayW, 0.12, 0.08, p.metalDark);
      metal(x, wallH, z + dz, bayW, 0.1, 0.08, p.metalDark);
      glass(x, wallH / 2, z + dz, bayW - 0.18, wallH - 0.24, 0.05, p.glass);
    }
    // Steel corner posts + overhead header beam facing the center aisle
    const entryX = x - side * (bayW / 2 - 0.08);
    for (const dz of [-bayD / 2, bayD / 2]) {
      metal(entryX, wallH / 2, z + dz, 0.12, wallH, 0.12, p.metalDark);
      metal(outerX, wallH / 2, z + dz, 0.12, wallH, 0.12, p.metalDark);
    }
    // Overhead architectural fascia beam with glowing status light strip & crisp Room Sign!
    metal(entryX, wallH + 0.24, z, 0.16, 0.56, bayD, p.metalDark);
    lit(entryX - side * 0.09, wallH - 0.02, z, 0.05, 0.07, bayD - 0.2, stHex);
    signs.addSign({
      title: `${orbital ? "Module" : "Studio"} ${String(row * 2 + (side < 0 ? 1 : 2)).padStart(2, "0")}`,
      subtitle: place.caption || (place.kind === "request" ? "NEEDS INPUT" : "THREAD STUDIO"),
      status: place.status,
      x: entryX - side * 0.11, y: wallH + 0.24, z, width: bayD - 0.22, height: 0.48,
      rotY: side > 0 ? -Math.PI / 2 : Math.PI / 2,
    });

    const mx = x + side * .31;
    const { art, panels } = faceAisle(arch, signs, mx, z, side);
    workstation(art, panels, place, mx, .024, z);
    block(mx, z, side ? .53 : 1, side ? 1 : .53, 2.1);
    if (side) {
      // The timber screen closes the rear of each booth. Between the
      // dividers a full aisle faces the workstation and its monitor.
      const screenX = x + side * 1.43;
      block(screenX, z, .105, bayD / 2, 2.68);
      box(screenX, 1.35, z, .129, 2.7, bayD - .081, orbital ? 0x23334d : 0x385d58);
      for (let i = -5; i <= 5; i++) box(screenX - side * .088, 1.32, z + i * .25,
        .071, 2.624, .088, orbital ? 0x3f5e7e : 0xba794a);
      metal(x, 2.666, z, 3.12, .133, bayD - .052, orbital ? p.metalDark : 0x39524e);
      lit(x, 2.586, z, .132, .039, 1.9, orbital ? p.accent : 0xffebbe);
      shadow(x, .03, z, 4.32, 3.24, .393);
      cameraWalls.push({ minX: x - 1.6, maxX: x + 1.6, minZ: z - 1.49, maxZ: z + 1.49,
        minY: 2.53, maxY: 3.17 });
    }
  }

  function buildServerBay(place, x, z, side) {
    const { art, panels } = faceAisle(arch, signs, x, z, side);
    const { box, lit, metal, glass } = art;
    const active = place.status === "active";
    const stHex = active ? 0x55e5ff : 0xf5b84c;
    // Chilled-aisle architectural platform + overhead DATA CENTER bay frame
    box(x, 0.02, z, 2.7, 0.04, 1.65, 0x111e33);
    lit(x, 0.045, z + 0.78, 2.5, 0.02, 0.08, stHex);
    // Twin tall glass-fronted dark server cabinets
    for (const dx of [-0.52, 0.52]) {
      metal(x + dx, 1.18, z, 0.94, 2.36, 0.92, 0x162236);
      metal(x + dx, 2.38, z, 0.98, 0.08, 0.96, p.metal);
      glass(x + dx, 1.18, z + 0.47, 0.84, 2.18, 0.04, 0x3b86b8);
    }
    // The rack face owns the LEDs and the central usage display.
    rackDetail(art, place, x, .043, z);
    panels.addRackDisplay({ ...rackReadout(place, currentEnv.providers),
      x: x, y: 1.56, z: z + 0.51, width: 1.64, height: 1.02,
    });
    // Overhead illuminated bay header
    metal(x, 2.78, z, 2.4, 0.46, 0.16, p.metalDark);
    panels.addSign({
      title: place.label,
      subtitle: place.kind === "usage" ? "ALL DATA CENTERS" : "DATA CENTER RACK",
      status: active ? "active" : "idle",
      x, y: 2.78, z: z + 0.1, width: 2.26, height: 0.4,
    });
    for (const dx of [-1.125, 1.125]) metal(x + dx, 1.42, z, .087, 2.74, .093, p.metal);
    block(x, z, side ? .59 : 1.19, side ? 1.19 : .59, 2.56);
  }

  function buildArchiveVault(place, x, z, side = 0) {
    const { art, panels } = faceAisle(arch, signs, x, z, side);
    const { box, metal, lit } = art;
    const width = side ? 2.78 : 4.2;
    // Reinforced Archive Vault alcove at rear center of the atrium
    box(x, 0.03, z, width, 0.06, 1.8, p.metalDark, { bucket: "metal" });
    for (const dx of side ? [-.6, .6] : [-1.25, 0, 1.25]) {
      metal(x + dx, 1.12, z - 0.15, 1.06, 2.24, 0.84, 0x1b273b);
      for (let shelf = 0; shelf < 4; shelf++) {
        box(x + dx, 0.34 + shelf * 0.48, z + 0.28, 0.9, 0.36, 0.1, shelf % 2 ? p.metal : p.roof);
        lit(x + dx, 0.34 + shelf * 0.48, z + 0.34, 0.34, 0.06, 0.03, orbital ? p.accent : p.warm);
      }
    }
    metal(x, 2.78, z + 0.1, width - .28, 0.62, 0.2, p.metalDark);
    panels.addSign({
      title: place.label || "ARCHIVE VAULT",
      subtitle: place.caption || "SETTLED & ARCHIVED CHATS",
      status: "idle",
      x, y: 2.78, z: z + 0.22, width: width - .42, height: 0.52,
    });
    for (const dx of [-1, 1]) metal(x + dx * (width / 2 - .243), 1.4, z - .16, .084, 2.78, .155, p.metalDark);
    block(x, z, side ? .65 : 1.94, side ? 1.27 : .65, 2.8);
    if (!side) {
      // Attach the drawer banks to the recessed back wall. There is no
      // phantom passage between them and the shelf behind.
      block(x, z - .926, 2.095, .581, 2.31);
      box(x, 1.147, z - .941, 4.18, 2.293, 1.07, orbital ? 0x172942 : 0x284645);
      box(x, 2.308, z - .586, 4.186, .112, 1.816, orbital ? p.metal : p.wood);
      for (const side of [-1, 1]) {
        const px = x + side * 2.474;
        block(px, z + .05, .414, .421, 2);
        shadow(px, .01, z + .05, 1.87, 1.883, .41);
        if (orbital) {
          pillar(px, .847, z + .05, .349, 1.694, 0x283f59, { bucket: "metal" });
          for (const h of [.151, 1.285, 1.623]) pillar(px, h, z + .05, .371, .064, p.accent, { bucket: "lit" });
        } else {
          pillar(px, .279, z + .05, .312, .559, 0xb87046, { top: 1.29 });
          arch.fronds(px, .408, z + .05, 1.198, side > 0 ? 2 : 0);
        }
      }
    }
  }

  // Place destination stops: index 0 = Outdoor Campus Map Pavilion; 1..8 = Inside Atrium Wings; 9 = Rear Archive/End Bay
  for (const [i, place] of destinations.entries()) {
    if (i === 0) {
      // Outdoor Campus Directory Map Kiosk — angled cleanly on the right of the entry promenade
      const kx = 2.61;
      const kz = 9.35;
      shadow(kx, .025, kz, 4.16, 2.14, .43);
      box(kx, .06, kz, 2.85, .12, 1.25, p.roof);
      for (const dx of [-1.24, 1.24]) {
        box(kx + dx, .49, kz, .29, .74, .37, orbital ? 0x345883 : p.wood);
        lit(kx + dx, 1.66, kz + .145, .052, 1.53, .049, orbital ? p.accent : 0xffcd72);
      }
      metal(kx, .49, kz, 2.23, .13, .55, p.metalDark);
      lit(kx, .48, kz + .282, .63, .034, .018, orbital ? p.accent : p.warm);
      for (const sx of [-1.24, 1.24]) metal(kx + sx, 1.32, kz, 0.14, 2.52, 0.26, p.metalDark);
      metal(kx, 2.62, kz, 2.95, 0.18, 0.82, p.roof);
      lit(kx, 2.52, kz + .412, 2.68, 0.06, 0.06, orbital ? p.accent : p.warm);
      metal(kx, 1.44, kz, 2.38, 1.66, 0.16, p.metalDark);
      signs.addCampusMap({
        title: "CAMPUS DIRECTORY",
        subtitle: "WALK INTO BUILDINGS · ENTER FOR FAST TRAVEL",
        environments: envs,
        currentId: currentEnv.id,
        x: kx, y: 1.44, z: kz + 0.1, width: 2.26, height: 1.54,
      });
      block(kx, kz, 1.44, 0.52, 2.7);
      anchors.push({
        id: place.id,
        x: 1.45, y: 0, z: 10.95, yaw: .61,
        labelX: kx, labelY: 2.95, labelZ: kz,
      });
      continue;
    }

    if (i === plan.end) {
      const ax = 0;
      const az = -11.9;
      if (place.kind === "archive") buildArchiveVault(place, ax, az);
      else if (place.kind === "provider" || place.kind === "usage") buildServerBay(place, ax, az, 0);
      else {
        workstation(arch, signs, place, ax, .024, az);
        block(ax, az, 1, .55, 2.1);
      }
      anchors.push({
        id: place.id,
        x: 0, y: 0, z: az + 2.1, yaw: 0,
        labelX: ax, labelY: 3.15, labelZ: az,
      });
      continue;
    }

    const { x, z, side, row } = plan.bays.find((bay) => bay.id === i);

    // Floor approach runner stripe connecting main atrium corridor to each bay
    const technical = place.kind === "provider" || place.kind === "usage";
    box(side * 2.935, .016, z, 1.965, .018, 1.17, orbital ? 0x294261 : technical ? 0x37545c : 0x975c41);
    for (const dz of [-.503, .503]) box(side * 2.89, .029, z + dz, 1.798, .008, .032,
      orbital ? 0x82aec5 : technical ? 0x8ec6ba : 0xe2aa69);
    lit(x - side * 1.77, .032, z, .086, .014, .99, STATUS_HEX[place.status] ?? p.accent);

    if (place.kind === "provider" || place.kind === "usage") buildServerBay(place, x, z, side);
    else if (place.kind === "archive") buildArchiveVault(place, x, z, side);
    else buildWorkStudio(place, x, z, side, row);

    anchors.push({
      id: place.id,
      x: x - side * 2.15,
      y: 0,
      z,
      yaw: side * Math.PI / 2,
      // Pin the accessible name above the physical header facing the aisle.
      // A rear-wall point projects onto the header while the camera turns.
      labelX: x - side * 1.63,
      ventX: x,
      labelY: 3.26,
      labelZ: z,
    });
  }

  const extras = [floorMesh, signs.buildMesh(), createSkyDome(theme)];
  if (orbital) extras.push(ringedWorld(10, 14.5, -52, 9.5, [1.18, 0.26, -0.28]));
  const root = finish(extras);

  return {
    root,
    clipToView: arch.clipToView, updateRacks: signs.updateRacks,
    surfaces,
    solids,
    cameraWalls,
    portals,
    spawn: { x: 0, y: 0, z: 12.0, yaw: 0 },
    anchors,
    fallY: -6,
  };
}
