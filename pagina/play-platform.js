import { createArchBuilder, createSignAtlas, createSkyDome, rackReadout } from "./play-world-art.js";
import { boulevard, gallery, buildingPlan } from "./play-boulevard.js";
import { ringedWorld } from "./orbital-horizon.js";

import { statusColors as STATUS_HEX, workstation, rackDetail, nextProject } from "./play-furnishings.js";

// One walkable building. The camera changes projection without moving a
// single landing, interaction point or piece of furniture.
export function createPlatformWorld({ theme, destinations, campus = null }) {
  const arch = createArchBuilder(theme, "x");
  const { p, orbital, box, metal, glass, lit, shadow, finish } = arch;
  const signs = createSignAtlas(theme);
  const solids = [], elevators = [], portals = [];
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

  const plan = buildingPlan(destinations, neighbors.length);
  const { upper, stair, anchors, lanes, east, far } = plan;
  boulevard(arch, far + 12, far);
  gallery(arch, signs, plan, destinations, currentEnv, floorLabel);

  // The lift is on the west side of the map. Its shaft never intersects a
  // desk or a jump path. Both landings support the player after release.
  const { liftX } = plan, roof = upper + 3.98;
  const next = nextProject(currentEnv.floors, campus?.currentFloor);
  const liftLight = orbital ? p.accent : 0xffce77;
  const liftTrim = orbital ? 0x417194 : 0x27645c;
  box(liftX, roof / 2, -1.38, 2.53, roof - .08, .29, liftTrim);
  glass(liftX, roof / 2, -1.19, 2.08, roof - .16, .044, p.glass);
  for (const side of [-1, 1]) {
    metal(liftX + side * 1.22, roof / 2, -1.21, .19, roof, .33, p.metalDark);
    lit(liftX + side * 1.02, roof / 2, -1.133, .062, roof - .07, .054, liftLight);
    metal(liftX + side * .84, roof / 2, -1.13, .066, roof - .18, .055, p.metal);
  }
  for (let j = 0; j < 14; j++) {
    metal(liftX, .4 + j * .55, -1.12, 1.54, .07, .045, liftTrim);
  }
  for (const y of [0, upper]) {
    const height = y + 2.4;
    metal(liftX, height, -.98, 2.4, .62, .28, p.metalDark);
    signs.addSign({
      title: "Project lift",
      subtitle: y ? "01   /   BACK TO LOBBY" : "02   /   SKYBRIDGE", arrow: y ? "↓" : "↑",
      x: liftX, y: height, z: -.82, width: 2.29, height: .55,
    });
  }
  // Clear centre for the car and rider to pass through the upper landing.
  for (const dir of [-1, 1]) metal(liftX + dir * 1.23, upper - .1, -.09, .12, .2, 2.6, p.roof);
  metal(liftX, upper - .1, -1.235, 2.32, .2, .17, p.roof);
  metal(liftX, roof, -.63, 2.95, .18, 1.82, p.roof);
  lit(liftX, roof - .12, .23, 2.67, .045, .067, liftLight);
  elevators.push({ minX: liftX - 1.13, maxX: liftX + 1.13, minZ: -1, maxZ: 1.3, boardX: liftX, boardZ: 0, minY: 0, maxY: upper });
  portals.push(
    { id: "lift", kind: "lift", label: "Project lift", caption: "W or S", action: "Ride up",
      x: liftX, z: 0, y: 0, targetY: upper },
    { id: "lift/down", kind: "lift", label: "Project lift", caption: "S to descend", action: "Ride down",
      x: liftX, z: 0, y: upper, targetY: 0 },
    // Give the directory its own landing. Touch and Enter now operate the
    // car at both ends without unexpectedly loading another project.
    { id: next?.key ?? "transit", kind: next ? "project" : "travel", label: next?.label ?? "Floor directory",
      caption: "Skybridge directory", action: next ? "Enter floor" : "Choose floor", x: .07, z: 0, y: upper, radius: 1.5 },
  );
  metal(.074, upper + 2.463, -1.624, 3.26, .586, .155, p.metalDark);
  signs.addSign({ title: next?.label ?? "Floor directory", subtitle: next ? "NEXT PROJECT" : "CHOOSE A FLOOR",
    status: "active", x: .074, y: upper + 2.456, z: -1.534, width: 3.127, height: .51 });
  const car = createArchBuilder(theme, "x");
  car.lit(liftX, -.052, .14, 2.34, .12, 2.68, p.metalDark);
  car.lit(liftX, -.052, 1.504, 2.18, .07, .05, liftLight);
  for (const dx of [-.98, .98]) car.lit(liftX + dx, .038, 0, .072, .042, 2.09, liftLight);
  // A rear guard and guide shoes make the moving floor read as a car.
  // The side facing the bridge is completely open at each landing.
  const guard = orbital ? 0x6489b3 : 0x365558;
  for (const side of [-1, 1]) {
    const x = liftX + side * 1.058;
    car.lit(x, .558, -.845, .099, 1.142, .132, guard);
    car.lit(x, .13, -1.004, .216, .438, .243, guard);
    car.lit(x, 1.073, -.763, .094, .073, .035, liftLight);
  }
  car.lit(liftX, 1.088, -.843, 2.189, .078, .124, guard);
  car.lit(liftX, .58, -.843, 2.148, .048, .075, guard);
  car.lit(liftX, -.149, .105, 2.253, .109, 2.412, guard);
  const liftCar = car.finish();
  liftCar.name = "project-lift";


  const stairPortals = [
    { id: "stairs/up", label: plan.floors[1], action: "Go upstairs", caption: "W", y: 0, x: stair.bottomX + .29 },
    { id: "stairs/down", label: plan.floors[0], action: "Go downstairs", caption: "S", y: upper, x: stair.topX - .66 },
  ];
  for (const portal of stairPortals) portals.push({ ...portal, kind: "stairs", z: 0, radius: 1.65 });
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
      signs.addRackDisplay({ ...rackReadout(place, currentEnv.providers),
        x: px, y: y + 1.36, z: pz + 0.44, width: 1.52, height: 0.94,
      });
      for (const side of [-1, 1]) {
        metal(px + side * 1.19, y + 1.261, pz - .196, .126, 2.52, .165, p.metal);
        lit(px + side * 1.19, y + 2.04, pz - .1, .044, .637, .027, stHex);
      }
      metal(px, y + 2.5, pz - .22, 2.49, .113, .293, p.metalDark);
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
    // A task light, equipment shelf or planted end cap gives adjacent studios
    // different silhouettes. Their names live in the interactive lintel.
    const sx = px + (idx % 2 ? 1 : -1) * 1.524;
    shadow(sx, y + .005, pz, 1.36, 1.32, .43);
    if (idx % 3 === 2) {
      box(sx, y + .502, pz, .742, 1.004, .714, p.wood);
      for (let j = 0; j < 3; j++) {
        box(sx, y + .192 + .311 * j, pz + .371, .652, .27, .062, p.wall);
        metal(sx, y + .22 + .311 * j, pz + .423, .239, .031, .034, p.metalDark);
      }
      for (let j = 0; j < 3; j++) box(sx - .053 + j * .037, y + 1.049 + j * .082, pz, .51, .075, .333,
        j === 1 ? p.wallAlt : p.roof, { rot: [0, .115 * j, 0] });
    } else if (!orbital) {
      arch.pillar(sx, y + .178, pz, .191, .356, idx % 2 ? 0x9d4933 : p.white, { top: 1.265 });
      arch.fronds(sx, y + .312, pz, idx % 2 ? 1.139 : .935, idx % 3);
    } else {
      metal(sx, y + .619, pz, .51, 1.236, .621, p.metalDark);
      for (let j = 0; j < 4; j++) {
        metal(sx, y + .209 + j * .265, pz + .345, .435, .197, .082, 0x122642);
        lit(sx, y + .241 + j * .265, pz + .392, .299, .042, .021, j === 3 ? stHex : 0x5683a9);
      }
    }
  }

  anchors.forEach(({ labelX: x, labelZ: z, y }, i) => {
    const place = destinations[i];
    if (!place) return;
    buildRoomFurniture(place, x, y, z, i);
    solids.push({ minX: x - 1.05, maxX: x + 1.05, minZ: z - .56, maxZ: z + .56, minY: y, maxY: y + 2.61 });
  });

  // The avenue is a single grade all the way through the neighbouring doors.
  let cursorX = east + 2.2;
  neighbors.forEach((env, idx) => {
    const nbW = 6.2;
    const nbFloors = Math.max(2, Math.min(4, (env.floorCount || 1) + 1));
    const nbH = nbFloors * 2.55;
    const nbX = cursorX + nbW / 2;
    const nbZ = -2.824;
    const accentHex = env.offline ? 0x8d99ae : env.alarm ? 0xffb732 : p.accent;

    // Continue the gallery's bay spacing, window reveals and timber or
    // steel frame onto the street. A jamb runs through every floor.
    const frame = orbital ? 0x29405f : 0x23484b;
    const reveal = orbital ? 0x668eb8 : 0xbe7642;
    const front = nbZ + 1.1;
    const wall = env.offline ? p.offline : (idx % 2 ? p.wallAlt : p.wall);
    box(nbX, nbH / 2, nbZ, nbW, nbH, 2.2, wall);
    for (const side of [-1, 1]) {
      const post = nbX + side * (nbW / 2 - .145);
      metal(post, (nbH - .08) / 2, front + .084, .29, nbH - .08, .16, frame);
      box(post, nbH / 2, front + .148, .11, nbH - .24, .066, reveal);
      metal(nbX + side * 1.56, nbH + .2, nbZ, 3.27, .36, 2.62, p.roof, [0, 0, -side * .082]);
      metal(nbX + side * 1.66, nbH + .505, front - .3, .094, .48, .102, frame);
    }
    lit(nbX, nbH + .024, front + .23, nbW + .19, .074, .068, accentHex);
    for (let f = 0; f < nbFloors; f++) {
      const y = f * 2.55;
      const panes = f ? 4 : 2;
      const width = f ? 1.231 : 1.016;
      for (let j = 0; j < panes; j++) {
        const sx = nbX + (j - (panes - 1) * .5) * (f ? 1.34 : 4.133);
        const tint = env.offline ? 0x283747 : orbital ? 0x163857 : (j + f) % 2 ? 0x76a5a3 : 0x567e7c;
        box(sx, y + 1.236, front + .055, width + .105, 1.797, .09, frame);
        box(sx, y + 1.236, front + .101, width, 1.667, .046, tint);
        glass(sx, y + 1.246, front + .145, width, 1.664, .02);
        metal(sx, y + 1.699, front + .17, width + .058, .049, .052, frame);
        if (orbital) lit(sx - width * .28, y + .608, front + .171, .233, .044, .046, accentHex);
        else box(sx, y + 1.259, front + .169, .115, .595, .018, 0xbcd6c7, { rot: [0, 0, -.48] });
        metal(sx, y + .342, front + .095, width + .178, .088, .264, reveal);
      }
      if (f) metal(nbX, y - .143, front + .092, nbW + .09, .233, .175, frame);
    }
    metal(nbX, nbH + 1.05, nbZ + .8, 5.4, 1.18, .2, p.metalDark);
    signs.addSign({
      title: env.label,
      subtitle: env.offline ? "OFFLINE · INSPECT" : env.alarm ? "MEMORY ALARM · ENTER" : `${Math.max(1, env.floorCount || 1)}F · WALK IN`,
      status: env.offline ? "offline" : env.alarm ? "waiting" : "active",
      x: nbX, y: nbH + 1.05, z: nbZ + 0.92, width: 5.15, height: 1.04,
    });
    // An eye-level nameplate is still readable when the roof is offscreen.
    const door = front + .18;
    metal(nbX, 2.852, door + .043, 3.52, .123, .556, reveal);
    lit(nbX, 2.844, door + .329, 3.254, .053, .041, accentHex);
    box(nbX, .007, -.042, 2.396, .016, 1.132, frame);
    for (const dx of [-1.024, 1.024]) lit(nbX + dx, .019, -.035, .052, .009, .931, accentHex);
    for (const side of [-1, 1]) {
      metal(nbX + side * 1.2, 1.14, door, .15, 2.28, .23, p.metalDark);
      box(nbX + side * .57, 1.08, door, 1.08, 2.16, .059, orbital ? 0x132947 : 0x285458);
      metal(nbX + side * .119, 1.096, door + .072, .039, .658, .097, p.white);
      glass(nbX + side * .57, 1.39, door + .055, .726, 1.194, .032);
      lit(nbX + side * .935, 1.177, door + .045, .04, 1.664, .025, accentHex);
    }
    metal(nbX, 2.47, door, 3.24, .66, .33, p.metalDark);
    signs.addSign({ title: env.label, subtitle: env.offline ? "OFFLINE · INSPECT" : "ENTER BUILDING",
      status: env.offline ? "offline" : "active", x: nbX, y: 2.47, z: door + .18, width: 3.08, height: .585 });
    solids.push({ minX: cursorX, maxX: cursorX + nbW, minY: 0, maxY: nbH, minZ: nbZ - 1.1, maxZ: door + .183 });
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

  if (orbital) extras.push(ringedWorld(-8, 8, -28, 5.2, [1.15, -.34, -.2]));
  return {
    root: finish(extras), clipToView: arch.clipToView, updateRacks: signs.updateRacks, anchors,
    surfaces: lanes, lanes, stair, solids, elevators, liftCar, portals,
    spawn: { ...anchors[0] }, fallY: -1,
  };
}
