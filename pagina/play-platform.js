import { scenery } from "./play-kit.js";

// Width and spacing allow a walking jump in either direction. In the depth
// route the backs of adjacent islands alternate, so the player must steer.
export function createPlatformWorld({ theme, dimension, destinations }) {
  const { p, orbital, box, pillar, backdrop, landmark, finish } = scenery(theme);
  const deep = dimension === "3d";
  const surfaces = [], anchors = [], solids = [];
  const width = (destinations.length - 1) * 4.4;
  backdrop(width + 14, width / 2, -6);
  for (const [i, place] of destinations.entries()) {
    const x = i * 4.4, y = [0, .56, 1.18, .97, .3, .67][i % 6];
    const z = deep ? [0, -1.65, -3.3, -1.2, .75, 2.4, .65, -1.1][i % 8] : 0;
    const w = i === 0 ? 3.55 : 3.18;
    const d = deep ? 3.8 : 3;
    // The top face is the exact collision plane. Props are on the back
    // edge so the entire central lane remains clear in the side view.
    const cz = z - .45, px = x + .47, pz = z - 1.21;
    box(x, y - .11, cz, w, .22, d, p.light);
    box(x, y - .33, cz, w - .1, .22, d - .14, i % 2 ? p.rail : p.roof);
    box(x, y - .59, cz, w - .32, .3, d - .29, p.dark);
    box(x, y - .325, cz + d / 2 - .062, w * .58, .086, .04, p.gold, null, orbital);
    for (const side of [-1, 1]) {
      box(x + side * (w / 2 - .2), y + .006, z, .11, .012, 1.66, p.mint);
      if (!orbital) {
        pillar(x + side * .87, y - 3.38, cz, .26, 5.35, p.shade);
        pillar(x + side * .87, y - 1, cz, .33, .35, p.rail);
      }
    }
    if (orbital) {
      pillar(x, y - .94, cz, .73, .48, p.rail, 1.4);
      pillar(x, y - 1.22, cz, .65, .14, p.mint);
    }
    landmark(place.kind, px, y, pz);
    solids.push({ minX: px - 1.05, maxX: px + 1.05, minZ: pz - .56, maxZ: pz + .56, minY: y, maxY: y + 2.18 });
    surfaces.push({ minX: x - w / 2, maxX: x + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, y });
    anchors.push({ id: place.id, x: x - .52, y, z, yaw: Math.PI / 2, labelX: px, labelY: y + 2.54, labelZ: pz });
  }
  return { root: finish(), surfaces, solids, spawn: { ...anchors[0] }, anchors, fallY: -4.5 };
}
