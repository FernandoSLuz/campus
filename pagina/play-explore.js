import { scenery } from "./play-kit.js";
import { ringedWorld, stationStars } from "./orbital-horizon.js";

export function createExploreWorld({ theme, destinations }) {
  const { p, orbital, box, deck, tree, backdrop, landmark, finish } = scenery(theme);
  const solids = [], anchors = [];
  const surfaces = [{ minX: -9, maxX: 9, minZ: -10, maxZ: 11, y: 0 }];
  backdrop(26, 0, -.55);
  box(0, -.283, 0, 20, .56, 24, p.stone);
  // A broad, graphic arrival court gives the third-person view a readable
  // foreground: inset slabs, a threshold line and a small ceremonial totem.
  // These remain baked into scenery's two batches, so the richer silhouette
  // costs no extra render submissions.
  box(0, -.005, 9.35, 6.8, .018, 2.9, orbital ? p.dark : p.shade);
  box(0, .009, 9.35, 5.9, .012, 2.1, orbital ? p.rail : p.light);
  for (const x of [-2.65, -1.78, 1.78, 2.65]) box(x, .025, 9.35, .08, .02, 2.15, orbital ? p.mint : p.gold, null, true);
  function block(x, z, halfX, halfZ, maxY) {
    solids.push({ minX: x - halfX, maxX: x + halfX, minZ: z - halfZ, maxZ: z + halfZ, minY: 0, maxY });
  }
  // Entry totem / airlock beacon, intentionally offset from the spawn lane.
  const totemX = -3.55;
  block(totemX, 9.2, .525, .36, 2.36);
  box(totemX, 1.18, 9.2, .34, 2.36, .34, p.dark);
  box(totemX, 2.2, 9.2, .5, .16, .5, orbital ? p.gold : p.roof, null, true);
  box(totemX, 1.38, 9.02, .18, .48, .05, orbital ? p.mint : p.glass, null, true);
  box(totemX, .18, 9.2, 1.05, .12, .72, orbital ? p.rail : p.shade);
  // A low perimeter garden and skyline plinths frame the horizon in studio;
  // orbital gets structural ribs and navigation beacons instead.
  if (!orbital) {
    for (const x of [-8.2, -6.7, 6.7, 8.2]) {
      box(x, .05, 8.75, .72, .1, 1.55, 0x6d9a66);
      block(x, 8.75, .37, .66, 3);
      tree(x, .1, 8.75, .55 + Math.abs(x) * .025, Math.round(Math.abs(x)));
    }
    for (const x of [-7.7, 7.7]) {
      block(x, -8.9, .13, .13, 3.7);
      box(x, 1.85, -8.9, .16, 3.7, .16, p.rail);
      box(x, 3.66, -8.9, .46, .14, .46, p.gold, null, true);
    }
  } else {
    for (const x of [-7.6, -5.4, 5.4, 7.6]) {
      block(x, 8.6, .12, .12, 6.8);
      box(x, 3.4, 8.6, .18, 6.8, .18, p.rail);
      box(x, 6.75, 8.6, .56, .12, .56, p.mint, null, true);
    }
    box(0, 6.7, 8.6, 15.4, .16, .16, p.gold, null, true);
    box(0, 6.34, 8.6, 15.4, .07, .07, p.white, null, true);
  }
  // Inlaid pedestrian spine. Each branch stops at the open side of a desk.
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
        // Repeated pressure-door ribs make the orbital interior feel built,
        // rather than an empty corridor, while staying in the scenery batch.
        box(side * 5.9, 3.45, z - 1.4, .08, 3.45, .08, p.gold, null, true);
        box(side * 5.9, 3.45, z + 1.4, .08, 3.45, .08, p.gold, null, true);
      } else {
        box(side * 9.59, .19, z, 1.14, .38, 4.51, p.shade);
        box(side * 9.59, .4, z, 1.08, .06, 4.43, 0x719957);
        tree(side * 9.65, .43, z, .86 + .16 * Math.sin(i * 4), i + 2);
        box(side * 14, 1.6, z, 3, 4.25, 4.59, i % 2 ? p.light : p.white);
        box(side * 12.48, 1.8, z, .1, 2.1, 3.92, p.glass);
        box(side * 14, 3.78, z, 4, .34, 4.6, p.roof);
        // Warm desk-height pools and planter ledges add scale to the office
        // frontage; they are decorative and deliberately outside the route.
        box(side * 8.9, .48, z - 1.63, .42, .07, .72, p.gold, null, true);
        box(side * 8.9, .56, z + 1.63, .42, .07, .72, p.mint, null, true);
        box(side * 8.9, .67, z - 1.63, .12, .24, .12, p.shade);
        box(side * 8.9, .75, z + 1.63, .12, .32, .12, p.shade);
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
    // A quiet contact plate anchors each stop to the floor.  It is scenery
    // only (no solid), so the existing walkable route and collision envelope
    // remain unchanged while furniture no longer appears to float.
    box(x, .012, z, i === 0 ? 2.42 : 2.28, .018, i === 0 ? 1.18 : .88,
      orbital ? p.dark : p.shade);
    if (i && i < 9) {
      box(side * 3.28, .02, z + 1.45, 2.3, .01, .14, p.rail);
      box(x, .021, z + 1.45, .42, .013, .33, p.gold);
      // The offset pair reads as a short approach marker from either side of
      // the spine, giving the player a visual target without HUD-only arrows.
      box(x - side * .54, .026, z + 1.09, .11, .012, .36, orbital ? p.mint : p.gold, null, true);
      box(x + side * .54, .026, z + 1.09, .11, .012, .36, orbital ? p.mint : p.gold, null, true);
    }
    landmark(place.kind, x, 0, z);
    if (i === 0) {
      if (orbital) {
        box(x, .19, z, 1.84, .26, .86, p.rail);
        for (const side of [-1, 1]) {
          box(x + side * .74, .19, z + .44, .26, .054, .035, p.mint, null, true);
          box(x + side * .83, .73, z + .21, .061, .82, .033, p.gold, null, true);
        }
      } else {
        for (const side of [-1, 1]) box(x + side * .76, 1, z, .12, 1.98, .69, p.shade);
        for (const side of [-1, 1]) box(x + side * .56, .39, z + .24, .08, .56, .07, p.gold);
        box(x, .49, z + .33, 1.19, .185, .22, p.rail);
        box(x, .48, z + .45, .81, .038, .027, p.mint, null, true);
        for (let j = 0; j < 7; j++) box(x - .78 + .26 * j, 2.086, z + .396, .255, .139, .085, j % 2 ? p.white : p.roof);
      }
    }
    // Each stop gets a tiny authored vignette: a threshold stripe, a side
    // marker and a warm/cool beacon keyed to the camera-facing approach.
    if (i > 0) {
      box(x + side * .92, .05, z + .14, .12, .1, .58, orbital ? p.mint : p.gold, null, true);
      box(x + side * .92, .35, z + .14, .08, .6, .08, p.dark);
      box(x + side * .92, .68, z + .14, .2, .1, .2, orbital ? p.gold : p.roof, null, true);
    }
    solids.push({ minX: x - 1.05, maxX: x + 1.05, minZ: z - .56, maxZ: z + .56, minY: 0, maxY: 2.18 });
    anchors.push({ id: place.id, x: i ? x - .64 : 1.38, y: 0, z: z + 1.8, yaw: .25,
      labelX: x, labelY: 2.47, labelZ: z });
  }
  deck(0, 0, 0, 20, 24, p.stone, anchors);
  deck(0, .008, 0, 4.2, 23.96, p.light, anchors);
  // Keep the follow camera inside the colonnade even at the edge of the plaza.
  const cameraWalls = [-1, 1].map((side) => ({
    minX: 9 * side - .12, maxX: 9 * side + .12, minZ: -16, maxZ: 17, minY: 0, maxY: 7,
  }));
  const root = finish();
  if (orbital) root.add(stationStars(0), ringedWorld(7, 9.45, -41, 7, [1.25, .24, -.3]));
  return { root, surfaces, solids, cameraWalls, spawn: { x: 0, y: 0, z: 8.8, yaw: 0 }, anchors, fallY: -6 };
}
