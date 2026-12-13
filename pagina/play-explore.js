import { scenery } from "./play-kit.js";

export function createExploreWorld({ theme, destinations }) {
  const { p, orbital, box, tree, backdrop, landmark, finish } = scenery(theme);
  const solids = [], anchors = [];
  const surfaces = [{ minX: -9, maxX: 9, minZ: -10, maxZ: 11, y: 0 }];
  backdrop(26, 0, -.55);
  box(0, -.28, 0, 20, .56, 24, p.stone);
  // Inlaid pedestrian spine. Each branch stops at the open side of a desk.
  box(0, .004, 0, 4.2, .008, 23.96, p.light);
  for (let i = -5; i <= 5; i++) box(0, .01, i * 2, 19.98, .004, .028, p.rail);
  for (const side of [-1, 1]) {
    box(side * 2.1, .014, 0, .085, .01, 23.97, orbital ? p.mint : p.roof, null, orbital);
    for (let i = -2; i <= 2; i++) {
      const z = i * 4.6;
      if (orbital) {
        // Window bays and angled braces frame the docking concourse.
        box(side * 9.54, 2.3, z, .45, 4.6, .91, p.light);
        box(side * 9.26, 2.3, z, .12, 3.6, .26, p.mint, null, true);
        box(side * 8.4, 5.22, z, 3.1, .43, .92, p.rail, [0, 0, -.58 * side]);
        box(side * 7.25, 6.12, z, .84, .58, 4.6, p.shade);
        box(side * 6.8, 6.12, z, .1, .14, 4.58, p.white, null, true);
      } else {
        box(side * 9.59, .19, z, 1.14, .38, 4.51, p.shade);
        box(side * 9.59, .4, z, 1.08, .06, 4.43, 0x719957);
        tree(side * 9.65, .43, z, .86 + .16 * Math.sin(i * 4), i + 2);
        box(side * 14, 1.6, z, 3, 4.25, 4.59, i % 2 ? p.light : p.white);
        box(side * 12.48, 1.8, z, .1, 2.1, 3.92, p.glass);
        box(side * 14, 3.78, z, 4, .34, 4.6, p.roof);
      }
    }
    const end = side > 0 ? -11 : 11.68;
    box(0, .32, end, 19.94, .64, .2, p.rail);
    box(0, .69, end, 20, .1, .24, p.light);
    box(side * 9.48, .46, 0, .12, .12, 23.9, p.rail);
    if (!orbital) {
      for (let i = 0; i < 6; i++) tree((i * 2 + 1) * side, -.51, 19 + Math.sin(i), 1 + .16 * i, i);
    }
  }
  for (const [i, place] of destinations.entries()) {
    const side = i % 2 ? -1 : 1;
    const x = i === 0 ? 1.85 : i === 9 ? 0 : side * 4.28;
    const z = i === 0 ? 6.9 : i === 9 ? -9.35 : 3.84 - Math.floor((i - 1) / 2) * 4.1;
    if (i && i < 9) {
      box(side * 3.28, .02, z + 1.45, 2.3, .01, .14, p.rail);
      box(x, .021, z + 1.45, .42, .013, .33, p.gold);
    }
    landmark(place.kind, x, 0, z);
    solids.push({ minX: x - 1.05, maxX: x + 1.05, minZ: z - .56, maxZ: z + .56, minY: 0, maxY: 2.18 });
    anchors.push({ id: place.id, x: i ? x - .64 : 1.38, y: 0, z: z + 1.8, yaw: .25,
      labelX: x, labelY: 2.47, labelZ: z });
  }
  // Keep the follow camera inside the colonnade even at the edge of the plaza.
  const cameraWalls = [-1, 1].map((side) => ({
    minX: 9 * side - .12, maxX: 9 * side + .12, minZ: -16, maxZ: 17, minY: 0, maxY: 7,
  }));
  return { root: finish(), surfaces, solids, cameraWalls, spawn: { x: 0, y: 0, z: 8.8, yaw: 0 }, anchors, fallY: -6 };
}
