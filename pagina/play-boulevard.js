// Side-view scenery. The street runs on a service viaduct. Utility lines
// live below the playable deck so the landing edges stay easy to follow.
export function boulevard(arch, span, end) {
  const { orbital, box, metal, lit, foliage, pillar, glass, p } = arch;
  const street = orbital ? 0x17243c : 0x34545b;
  const edge = orbital ? 0x4b75a3 : 0xa35938;
  const rail = orbital ? 0x63cdf4 : 0xf9c677;
  const line = orbital ? 0x254a73 : 0x647d75;
  if (orbital) {
    // Solar paddles and docked modules sit behind the boarding concourse.
    for (let i = -2; i < span / 11 + 2; i++) {
      const x = i * 11 - 1, y = (i % 3) * 1.4 + 1.68;
      pillar(x, y - 3.2, -13, .39, 5.7, p.metalDark, { seg: 8, bucket: "metal" });
      pillar(x, y, -13, .81, 1.28, 0x433e67, { seg: 8, top: .54, bucket: "metal" });
      lit(x, y + .27, -13, 1.29, .07, 1.18, p.warm);
      metal(x, y - .33, -13, 7.6, .136, .27, p.metal);
      for (const dir of [-1, 1]) {
        for (let j = 0; j < 4; j++) {
          const px = x + dir * (1.29 + j * .82);
          metal(px, y - .31, -12.8, .76, 1.87, .08, 0x394a81, [.63, 0, 0]);
          lit(px, y + .448, -12.22, .72, .034, .038, 0x739ae2);
          lit(px, y - .316, -12.741, .72, .019, .021, 0x5474ae);
        }
      }
    }
  } else {
    // Distant towers, rooftop gardens and glazing in cool, hazy colours.
    for (let i = -3; i < span / 5.8 + 4; i++) {
      const x = i * 5.8 + .7;
      const h = 4.2 + Math.abs(i * 7 + 2) % 5 * 1.58;
      const z = -15 - Math.abs(i % 3) * 2.2;
      box(x, h / 2 - 1.8, z, 5.15, h, 3.8, i % 2 ? 0xb4bdb9 : 0xbda89d);
      metal(x, h - 1.8, z, 5.5, .17, 4.1, 0x648194);
      metal(x + .87, h - 1.51, z, 2.3, .47, 1.76, 0xabc0bc);
      for (let y = -.74; y < h - 2.25; y += 1.06) {
        box(x, y, z + 1.92, 4.82, .76, .06, y > 2 ? 0x75a3b5 : 0x658893);
        box(x + (y > 1 ? .4 : -.91), y, z + 1.97, 1.08, .7, .05, 0x93b9bc);
      }
      for (const off of [-1.38, -.27, .85, 1.96]) box(x + off, h / 2 - 1.89, z + 2, .08, h - .1, .065, 0xd9d6c7);
    }
    // From the upper landing the camera sees down past both ends of
    // the building. Continue the park into the distant city and step down
    // to the planted retaining wall instead of ending the grass in mid-air.
    const mid = end / 2, extent = span + 110;
    box(mid, -4.5, -10, extent, 3.16, 69, 0x788789);
    box(mid, -1.842, -24.24, extent - 2, 2.284, 42, 0x577e58);
    box(mid, -1.858, -4.205, extent - 2.1, 2.378, 2.449, 0xcbb99c);
    for (const z of [-5.36, -3.047]) box(mid, -.643, z, extent - 2.15, .071, .135, 0xf0d6af);
    box(mid, -.71, -10.941, extent - 2.21, .078, 1.962, 0xb3b8a3);
    for (let i = 0; i < 9; i++) {
      const h = 2.26 - i * .248;
      box(mid, -2.963 + h / 2, -2.841 + i * .371, extent - 2.4, h, .371, 0xa9947b);
    }
    for (let j = -4; j < span / 5 + 2; j++) {
      const x = j * 5, z = -7.1 - Math.abs(j % 2) * 1.1;
      const size = .83 + Math.abs(j % 4) * .19;
      foliage(x, -.7, z, size, j);
      arch.shadow(x - .27, -.699, z - .137, 3.72 * size, 2.21 * size, .52);
      if (j % 2 === 0) {
        metal(x - 1.592, .571, -5.718, .095, 2.56, .095, p.metalDark);
        lit(x - 1.592, 1.995, -5.718, .222, .297, .226, 0xffedbb);
        metal(x - 1.592, 2.187, -5.718, .362, .099, .354, p.metalDark);
      } else {
        box(x + .443, -.26, -5.896, 1.966, .117, .568, p.wood);
        box(x + .443, .064, -6.112, 1.967, .369, .105, p.wood);
        for (const dx of [-.251, 1.137]) {
          metal(x + dx, -.477, -5.879, .089, .456, .355, p.metalDark);
          metal(x + dx, -.189, -6.138, .084, .802, .076, p.metalDark);
        }
        arch.shadow(x + .426, -.699, -5.92, 2.36, .863, .43);
      }
    }
    // Keep both ends of the catenary in the plaza, clear of the west sign.
    const catenary = (i) => 3.99 + (i - 5) ** 2 * .029;
    const pole = (i) => -6.47 + i * .824;
    for (const i of [0, 10]) {
      metal(pole(i), 1.91, -3.4, .108, 5.85, .105, p.metalDark);
      metal(pole(i), 4.8, -3.4, .2, .18, .2, p.metal);
    }
    for (let j = 0; j < 10; j++) {
      const x = pole(j + .5);
      const dy = catenary(j + 1) - catenary(j);
      const y = (catenary(j) + catenary(j + 1)) / 2;
      metal(x, y, -3.4, Math.hypot(.824, dy) + .008, .028, .034, 0x425757, [0, 0, Math.atan2(dy, .824)]);
      metal(x, y - .095, -3.4, .044, .18, .05, p.metalDark);
      pillar(x, y - .242, -3.4, .076, .14, 0xffe595, { top: .79, seg: 6, bucket: "lit" });
    }
  }

  // The street is on a masonry plinth in Studio. Only Orbital has a truss.
  if (!orbital) {
    const width = end + 9.9, center = end / 2 - 2.42;
    box(center, -2.548, .262, width, 4.48, 2.68, 0x355052);
    box(center, -.592, 1.615, width - .04, .391, .082, 0x785044);
    for (let i = -5.33; i < end + 3; i += 3.6) {
      metal(i, -.57, 1.699, .129, .441, .14, 0x293a42);
      box(i, -1.833, 1.692, 3.492, 1.906, .169, 0x3c6462);
      for (let j = 0; j < 4; j++) box(i, -1.137 - j * .407, 1.778, 3.329, .074, .04, 0x30494d);
    }
    // Recessed planter along the retaining wall. The soil and coping sit
    // below the foliage so the street view has a visible ground plane.
    box(center, -2.482, 2.926, width, 1.62, 2.221, 0x563f37);
    box(center, -1.754, 4.01, width - .12, .232, .147, 0xc88750);
    box(center, -1.592, 4.01, width - .04, .108, .194, 0xe5b579);
    box(center, -2.344, 4.01, width - .16, .907, .092, 0x935238);
    for (let x = -6.024; x < end + 2.214; x += 2.564) {
      box(x, -2.368, 4.071, .094, .874, .079, 0x583d33);
      lit(x + .285, -2.062, 4.067, .287, .067, .055, 0xffdc92);
    }
    // Low, staggered planting pockets below the pavement. Leave gaps
    // between the leaves so the coping and the building base still read.
    for (let i = -6.28, k = 0; i < end + 2.4; i += 1.255, k++) {
      const size = .82 + .19 * Math.sin(k * 1.23);
      const z = 2.549 + .167 * (k % 4);
      arch.fronds(i, -1.697, z, size, k);
      arch.fronds(i + .709, -1.706, z + .199, .616, k + 2);
      if (k % 3 === 2) {
        const tint = k % 2 ? 0xde8350 : 0xeab969;
        for (let j = 0; j < 3; j++) {
          const x = i + .359 + j * .126, h = .451 + .169 * ((j + k) % 3);
          pillar(x, -1.676 + h / 2, z, .018, h, 0x486e49, { seg: 5 });
          pillar(x, -1.647 + h, z, .064, .141, tint, { seg: 6, top: .64 });
        }
      }
    }
    return;
  }
  const start = -4.88, center = (start + end) / 2, width = end - start;
  box(center, -2.21, -1.82, width, 3.74, 1.64, orbital ? 0x0b1529 : 0x21373d);
  metal(center, -.59, -.42, width + .14, .27, 1.38, edge);
  metal(center, -2.64, -.51, width + .08, .26, 1.28, street);
  for (let j = 0; j < 3; j++) {
    const y = -1.24 - j * .41;
    const tint = j === 0 ? line : j === 1 ? edge : street;
    metal(center, y, -.87, width + .04, j ? .18 : .24, .24, tint);
    if (j === 1) lit(center, y + .03, -.737, width - .14, .032, .016, rail);
  }
  const bays = Math.ceil(width / 3.9), pitch = width / bays;
  for (let j = 0; j < bays; j++) {
    const x = start + (j + .5) * pitch;
    metal(x - pitch * .5 + .16, -2.16, -.59, .24, 3.23, .73, street);
    metal(x, -1.73, -.345, Math.hypot(pitch - .17, 1.8), .121, .18, line,
      [0, 0, (j % 2 ? 1 : -1) * Math.atan2(1.8, pitch - .17)]);
    metal(x, -.814, -.38, .73, .17, .36, p.metalDark);
    lit(x, -.831, -.188, .49, .057, .049, rail);
    for (const offset of [-.44, .44]) {
      metal(x + offset, -.562, .28, .089, .294, .072, street);
    }
  }
}

// Both cameras use this exact section. Street and bridge meet the lift on the
// west. The only change of elevation on the east is the signed stair lobby.
export function buildingPlan(destinations, neighbors) {
  const bays = [[], []];
  const rooms = [], equipment = [];
  for (let i = 1; i < destinations.length; i++) {
    const target = destinations[i];
    (["usage", "provider", "archive"].includes(target.kind) ? equipment : rooms).push(i);
  }
  // Keep hosts together and place archive storage at the quiet end of the
  // gallery. Very large projects can use a second bank of desks upstairs.
  const limit = Math.max(5, Math.ceil(rooms.length / 2));
  bays[0].push(...rooms.slice(0, limit));
  bays[1].push(...rooms.slice(limit), ...equipment);
  const left = 2, pitch = 4.5, upper = 4.2, west = -4.82;
  const columns = Math.max(2, ...bays.map((level) => level.length));
  const end = left + columns * pitch;
  const liftX = west + 1.34, landing = liftX + 1.29;
  const stair = { topX: end + 1.65, bottomX: end + 8.45, z: -1.94, rise: upper, steps: 20 };
  const east = stair.bottomX + 2.12;
  const far = east + (neighbors ? .8 + neighbors * 9 : 0);
  const lanes = [
    { minX: west, maxX: far, minZ: -.767, maxZ: 1.54, y: 0, concourse: true },
    { minX: west, maxX: stair.topX, minZ: -.767, maxZ: 1.54, y: upper },
  ];
  // Stand beside the map so its route and environment legend are visible
  // even with the orthographic camera. Interact at the map itself.
  const stops = [{ x: -.99, y: 0, z: 0, labelX: .474, labelZ: -2.03, labelY: 2.64 }];
  const cx = (column) => left + (column + .5) * pitch;
  bays.forEach((row, level) => row.forEach((i, col) => {
    const x = cx(col), y = level * upper;
    stops[i] = { x: x - .52, y, z: 0, labelX: x, labelY: y + 2.873, labelZ: -2.18, lintel: y + 3.966 };
  }));
  const anchors = stops.map((stop, i) => ({ ...stop, id: destinations[i]?.id, yaw: Math.PI / 2 }));
  const floors = [
    rooms.length ? "Studios" : "Lobby",
    equipment.length ? (rooms.length > limit ? "Studios & services" : "Services") :
      rooms.length > limit ? "Studios" : "Gallery",
  ];
  return { upper, west, liftX, landing, left, end, east, far, stair, lanes, anchors, bays, columns, cx, pitch, floors };
}

// A glazed stairwell with a clear two-metre bypass in front at street level.
// Route the handrail along the wall so it never hides the person climbing.
export function stairwell(arch, signs, plan) {
  const { upper, end, east, stair, floors } = plan;
  const { topX, bottomX, steps, z } = stair;
  const { box, metal, lit, p, orbital, glass } = arch;
  const x = (topX + bottomX) / 2, span = bottomX - topX;
  const run = span / steps, rise = upper / steps;
  const ink = orbital ? 0x16283f : 0x213c41;
  const edge = orbital ? 0x779fc9 : 0xba7142;
  const accent = orbital ? p.accent : 0xffc778;
  box((end + east) / 2, upper - .14, -3.59, east - end, upper * 2 - .28, .24, ink);
  for (let j = 0; j < 6; j++) {
    const cx = end + (east - end) * (j + .5) / 6;
    for (let k = 0; k < 2; k++) {
      box(cx, upper * (k + .5), -3.405, (east - end) / 6 - .09, upper - .19, .108,
        orbital ? [0x263e63, 0x2e5078][(j + k) % 2] : [0x77a39a, 0x8ab8ac][(j + k) % 2]);
      glass(cx, upper * (k + .5), -3.334, (east - end) / 6 - .1, upper - .2, .02);
    }
  }
  for (let i = 0; i < steps; i++) {
    const sx = topX + (i + .5) * run, h = (steps - i - .5) * rise;
    // The cap owns the entire tread. End the riser at its underside.
    box(sx, h - (rise + .064) / 2, z, run, rise - .064, 1.46, edge);
    metal(sx, h - .032, z, run + .004, .064, 1.504, orbital ? p.metal : 0xe2be8e);
    lit(sx, h - .057, z + .761, run * .82, .024, .02, accent);
    if (i > 0 && i % 4 === 0) metal(sx, h + .44, z - .64, .054, .9, .054, ink);
  }
  const angle = [0, 0, -Math.atan2(upper, span)];
  for (const sz of [z - .56, z + .56]) {
    metal(x, upper / 2 - .274, sz, Math.hypot(span, upper) + .12, .204, .12, ink, angle);
  }
  metal(x, upper / 2 + .89, z - .64, Math.hypot(span, upper), .073, .088, p.white, angle);
  // Vertical returns cap the rail and anchor both ends to a landing.
  for (const [sx, y] of [[topX, upper], [bottomX, 0]]) {
    metal(sx, y + .437, z - .64, .083, .914, .088, ink);
    metal(sx, y + .048, z - .64, .126, .096, .132, edge);
    lit(sx, y + .887, z - .64, .098, .078, .1, accent);
  }
  // A wainscot follows the stair stringer so the underside reads as
  // supported from either viewing angle. Leave the access lane open.
  for (let i = 0; i < steps; i++) {
    const y = (steps - i - 1) * rise - .173;
    if (y <= 0) continue;
    box(topX + (i + .5) * run, y / 2, z - .159, run, y, 1.007, ink);
  }
  for (const [cx, cy, target, arrow] of [
    [bottomX + .29, 0, floors[1], "↖"], [topX - .66, upper, floors[0], "↘"],
  ]) {
    // Set both signs inside the glazed opening, clear of the end posts.
    const plaque = cy ? cx + .52 : cx;
    metal(plaque, cy + 2.65, -3.122, 2.54, .82, .366, ink);
    signs.addSign({ title: target, subtitle: cy ? "01   /   STAIRS DOWN" : "02   /   STAIRS UP",
      x: plaque, y: cy + 2.65, z: -2.926, width: 2.43, height: .722, arrow });
    for (const dir of [-1, 1]) lit(cx + dir * .83, cy + .015, -.01, .068, .018, 1.14, accent);
  }
  metal(east - .12, upper - .14, -1.996, .24, upper * 2 - .28, 2.56, ink);
  metal(east - .12, upper * 2 - .39, .27, .24, .22, 2.28, ink);
  metal(east - .12, upper * 1.4, -3.31, .26, .25, .22, accent);
}


// A room is one structural bay deep. Desks, reading seats and equipment sit
// behind the continuous passage, with the same door and column grid upstairs.
export function gallery(arch, signs, plan, destinations, environment, project) {
  const { upper, west, left, end, east, columns, cx, pitch, bays, floors } = plan;
  const { orbital, box, pillar, metal, glass, lit, p, shadow } = arch;
  const frame = orbital ? 0x243b60 : 0x25474a;
  const oak = orbital ? 0x637d9d : 0xab5f39;
  const cedar = orbital ? 0x92aeca : 0xeaad6e;
  const light = orbital ? 0x95e9ff : 0xffe5ac;
  const wall = orbital ? 0x344d70 : 0xe9d7b5;
  const back = -3.59;
  const levels = [0, upper];
  const roof = upper * 2;
  // Continuous load-bearing slabs, fascia, recessed toe and ceiling lights.
  // The bridge stops flush with the lift aperture and stair landing.
  for (const [index, floor] of plan.lanes.entries()) {
    const start = index ? plan.landing : west;
    const width = floor.maxX - start, center = start + width / 2, y = floor.y;
    box(center, y - .138, -1.03, width, .276, 5.21, orbital ? 0x334e70 : 0xd2ad80);
    metal(center, y - .26, 1.48, width + .038, .2, .286, frame);
    box(center, y - .089, 1.588, width + .064, .149, .10, cedar);
    metal(center, y - .238, 1.641, width - .064, .035, .053, oak);
    // Stop the floor inlay at the car. At either landing the moving
    // plate fills that part of the aperture flush with the runner.
    const runner = floor.maxX - plan.landing, mid = floor.maxX - runner / 2;
    box(mid, y + .004, .102, runner, .008, 1.72, orbital ? 0x20304b : index ? 0x416568 : 0x9b543a);
    for (const sz of [-.694, .885]) box(mid, y + .011, sz, runner, .006, .03, orbital ? 0x73add0 : 0xefbc87);
    for (let x = plan.landing + .38; x < floor.maxX; x += 1.12) {
      box(x, y + .008, 1.256, .016, .014, .545, orbital ? 0x162838 : 0x9d7658);
    }
    // A low lip and individual posts delineate both edges in the diorama.
    for (const sx of [west, floor.maxX]) {
      if (sx === west && index) continue;
      const edgeX = sx + (sx === west ? -.034 : .034);
      metal(edgeX, y + .494, .495, .068, .072, 1.934, frame);
      for (const sz of [-.42, 1.39]) metal(edgeX, y + .19, sz, .068, .54, .068, frame);
    }
    if (index) {
      metal(.03, upper + .41, -1.15, 4.44, .053, .084, frame);
      glass(.03, upper + .208, -1.15, 4.42, .4, .042);
      for (const sx of [-2.14, .02, 2.09]) metal(sx, upper + .33, -1.15, .058, .66, .093, oak);
      metal(.03, upper + .672, -1.15, 4.45, .068, .097, oak);
      metal(.02, upper - .314, -.26, 4.4, .099, 3.13, frame);
    }
  }
  // Join the lift tower and the first bay with a sheltered two-storey
  // entrance. The open street level still looks out onto the plaza.
  const entryWidth = left - plan.landing, entryX = plan.landing + entryWidth / 2;
  for (const side of [-1, 1]) {
    const sx = entryX + side * (entryWidth / 2 - .124);
    metal(sx, roof / 2 - .121, -3.129, .19, roof - .242, .234, frame);
    box(sx, upper + 1.924, -2.974, .113, 3.843, .09, oak);
  }
  // Main entrance sign hangs from the bridge, clear of the map canopy.
  for (const x of [-1.416, 1.536]) metal(x, 3.768, -1.685, .067, .368, .093, oak);
  metal(entryX, roof - .184, -.84, entryWidth + .137, .221, 4.984, frame);
  lit(entryX, roof - .203, 1.674, entryWidth - .113, .044, .055, light);
  for (const y of levels) {
    metal(entryX, y + 3.692, -3.051, entryWidth - .215, .179, .214, frame);
    metal(entryX, y + .126, -3.074, entryWidth - .226, .249, .193, frame);
    glass(entryX, y + 1.909, -3.107, entryWidth - .318, 3.48, .046, orbital ? 0x367fa0 : 0x95c6bd);
    for (const sx of [entryX - 1.131, entryX + 1.131]) {
      metal(sx, y + 1.94, -3.041, .062, 3.469, .085, frame);
    }
    // Recess the lobby arches behind the directory but in front of the
    // curtain wall, so both landings read as part of one glazed tower.
    arch.portal(entryX, y, -2.665, entryWidth, 3.847, .267, .994, .196, frame);
    arch.portal(entryX, y, -2.521, entryWidth - .144, 3.775, .057, .922, .055, light, "lit");
  }
  const crown = orbital ? .53 : .966;
  arch.portal(entryX, roof - .19, -.718, entryWidth, crown + .22, 4.62, crown, .099, frame);
  arch.portal(entryX, roof - .19, 1.635, entryWidth, crown + .22, .107, crown, .146, cedar);
  arch.portal(entryX, roof - .19, 1.704, entryWidth - .069, crown + .186, .048, crown - .034, .046, light, "lit");
  // The project count sets the number of roof fins, with a fixed upper
  // bound so a large directory costs no more than a small building.
  const fins = Math.min(5, Math.max(1, environment.floorCount || 1));
  for (let j = -fins; j <= fins; j++) {
    metal(entryX + j * .986 / fins, roof + crown * .5, 1.354, .084, crown, .125, frame);
  }
  // A quieter elevation inside the cutaway. The projecting window frames,
  // sill, reveal and tall coloured doors make the room depth legible.
  for (let k = 0; k < columns; k++) {
    const x = cx(k);
    for (const [level, y] of levels.entries()) {
      const place = destinations[bays[level][k]];
      const technical = place?.kind === "provider" || place?.kind === "usage";
      const tone = technical ? (orbital ? 0x152742 : 0x365663) : wall;
      box(x, y + upper / 2, back, pitch - .008, upper, .24, tone);
      box(x, y + .48, back + .145, pitch - .1, .96, .06, orbital ? 0x263b5d : 0x77513c);
      metal(x, y + .136, back + .185, pitch - .1, .272, .028, frame);
      metal(x, y + .978, back + .211, pitch - .1, .058, .105, cedar);
      const wx = x - .53;
      box(wx, y + 2.08, -3.36, 2.93, 2.07, .127, frame);
      for (let j = -1; j <= 1; j++) {
        const pane = wx + j * .929;
        if (technical) {
          for (let b = 0; b < 7; b++) metal(pane, y + 1.31 + b * .251, -3.28, .87, .147, .125, 0x172534);
        } else {
          box(pane, y + 2.09, -3.284, .876, 1.907, .052,
            orbital ? [0x182b4b, 0x193556, 0x254368][j + 1] : [0x80ada7, 0x95bdb2, 0xaacac2][j + 1]);
          if (orbital) {
            lit(pane - .17, y + 2.45 - j * .3, -3.245, .042, .042, .025, p.white);
            lit(pane + .23, y + 1.94 + j * .24, -3.245, .029, .029, .025, p.accent);
          } else {
            box(pane, y + 1.471, -3.24, .87, .66, .06, j % 2 ? 0x4e8878 : 0x578f7e);
            box(pane + .124, y + 2.61, -3.24, .151, .65, .021, 0xc6dcc7, { rot: [0, 0, -.48] });
          }
          glass(pane, y + 2.09, -3.19, .88, 1.91, .026);
        }
      }
      box(wx, y + 1.086, -3.14, 3.043, .09, .483, cedar);
      metal(wx, y + 2.73, -3.151, 2.917, .059, .096, frame);
      for (let b = 0; b < 6; b++) {
        box(x + 1.152 + b * .146, y + 1.897, -3.301, .091, 3.755, .313, b % 3 ? oak : cedar);
      }
      box(x, y + 3.732, -2.242, pitch - .035, .132, 2.725, frame);
      box(x, y + 3.761, -.781, pitch - .045, .19, .197, oak);
      lit(x, y + 3.637, -1.928, 2.28, .059, .18, light);
      const radius = technical ? .683 : 1.194;
      arch.portal(x, y, -1.143, pitch - .193, 3.695, .394, radius, .18, frame);
      arch.portal(x, y, -.922, pitch - .237, 3.673, .075, radius - .022, .117, cedar);
      arch.portal(x, y + .32, -.957, pitch - .511, 3.216, .039, radius - .159, .045,
        technical ? 0x7addff : light, "lit");
      for (const side of [-1, 1]) {
        const sx = x + side * (pitch / 2 - .181);
        metal(sx, y + .224, -1.108, .23, .444, .437, frame);
        metal(sx, y + .433, -1.086, .242, .058, .477, cedar);
      }
      shadow(x, y + .009, -2.705, 5.12, 2.06, .45);
      // Vacant rooms double as reading nooks.
      if (!place) {
        box(x - .354, y + .273, -2.42, 2.47, .422, .984, frame);
        box(x - .354, y + .787, -2.822, 2.47, .8, .266, frame);
        for (const sx of [-.955, .248]) {
          box(x + sx, y + .51, -2.312, 1.177, .169, .735, orbital ? 0x5977a1 : 0xbd714f);
          box(x + sx, y + .84, -2.6, 1.17, .584, .197, orbital ? 0x7391b8 : 0xe09167,
            { rot: [-.124, 0, 0] });
        }
        pillar(x + 1.395, y + .225, -2.17, .28, .45, p.wall, { top: 1.22 });
        arch.fronds(x + 1.395, y + .388, -2.17, 1.237, k + level);
      }
    }
    for (const side of [-1, 1]) {
      const rx = x + side * pitch / 4;
      const tilt = -side * .159;
      box(rx, roof + .124, -.981, pitch * .506, .218, 5.63, frame, { rot: [0, 0, tilt] });
      box(rx, roof + .118, 1.853, pitch * .505, .119, .08, cedar, { rot: [0, 0, tilt] });
    }
    metal(x, roof - .176, -.865, pitch, .194, 5.09, frame);
    lit(x, roof - .243, 1.692, pitch - .28, .037, .055, light);
  }
  for (let k = 0; k <= columns; k++) {
    const x = left + pitch * k;
    box(x, upper - .052, -2.29, .222, roof - .104, 2.64, frame);
    box(x, upper - .072, -.958, .184, roof - .144, .091, oak);
    for (const y of levels) {
      metal(x, y + .24, -.879, .238, .48, .111, frame);
      lit(x, y + 1.507, -.89, .057, .58, .05, light);
      metal(x, y + 3.761, .123, .232, .158, 3.075, frame);
    }
  }
  const tint = environment.offline ? "offline" : environment.alarm ? "waiting" : "active";
  metal(.06, 3.218, -1.684, 3.756, .871, .22, frame);
  signs.addSign({ title: environment.label, subtitle: project, status: tint, arrow: "→",
    x: .06, y: 3.218, z: -1.554, width: 3.623, height: .755 });
  // A directory on the skybridge, mounted on a backing between the columns.
  metal(.074, upper + 1.471, -1.624, 3.26, 1.398, .155, frame);
  for (const [i, label] of floors.entries()) signs.addSign({ title: label, subtitle: i ? "02  /  BRIDGE" : "01  /  ENTRANCE",
    x: .074, y: upper + 1.16 + i * .649, z: -1.534, width: 3.127, height: .58, arrow: i ? "→" : "↓" });
  for (const sx of [-1.355, 1.501]) metal(sx, upper + .631, -1.624, .089, 1.262, .112, frame);
  const span = east - end;
  metal(end + span / 2, roof - .128, -.91, span + .085, .28, 5.451, frame);
  lit(end + span / 2, roof - .187, 1.832, span - .39, .046, .06, light);
  stairwell(arch, signs, plan);
}
