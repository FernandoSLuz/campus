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
    box(span / 2 - 4, -2.5, -8.51, span + 36, 3.6, 6.2, 0x42785d);
    for (let j = -3; j < span / 5 + 2; j++) {
      foliage(j * 5, -.7, -7.1 - Math.abs(j % 2) * 1.1, .83 + Math.abs(j % 4) * .19, j);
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

  // The recesses in the plinth are behind the jump lane. The landing pads
  // and their shadows always have a clean silhouette against this background.
  const start = -4.88, center = (start + end) / 2, width = end - start;
  box(center, -2.21, -1.82, width, 3.74, 1.64, orbital ? 0x0b1529 : 0x21373d);
  metal(center, -.59, -.42, width, .27, 1.38, edge);
  metal(center, -2.64, -.51, width, .26, 1.28, street);
  for (let j = 0; j < 3; j++) {
    const y = -1.24 - j * .41;
    const tint = j === 0 ? line : j === 1 ? edge : street;
    metal(center, y, -.87, width, j ? .18 : .24, .24, tint);
    if (j === 1) lit(center, y + .03, -.737, width, .032, .016, rail);
  }
  const bays = Math.ceil(width / 3.9), pitch = width / bays;
  for (let j = 0; j < bays; j++) {
    const x = start + (j + .5) * pitch;
    metal(x - pitch * .5 + .12, -2.16, -.59, .24, 3.23, .8, street);
    metal(x, -1.73, -.345, Math.hypot(pitch - .17, 1.8), .121, .18, line,
      [0, 0, (j % 2 ? 1 : -1) * Math.atan2(1.8, pitch - .17)]);
    metal(x, -.814, -.38, .73, .17, .36, p.metalDark);
    lit(x, -.831, -.188, .49, .057, .049, rail);
    for (const offset of [-.44, .44]) {
      metal(x + offset, -.57, .28, .089, .31, .072, street);
    }
  }
}

// Use one layout for both the visible treads and the controller. The short
// flight spans the actual gap, even where the 3D route turns into the screen.
export function stepsBetween(arch, surfaces, a, b) {
  const { orbital, metal, lit, p } = arch;
  const left = a.x + a.w / 2, right = b.x - b.w / 2;
  const count = Math.max(1, Math.ceil(Math.abs(b.y - a.y) / .29) - 1);
  const rise = (b.y - a.y) / (count + 1), run = (right - left) / count;
  const z = (a.z + b.z) / 2;
  const depth = Math.abs(a.z - b.z) + 1.31;
  for (let i = 0; i < count; i++) {
    const x = left + (i + .5) * run, y = a.y + (i + 1) * rise;
    const h = Math.abs(rise) + .055;
    metal(x, y - h / 2, z, run, h, depth, orbital ? 0x324a70 : 0x947152);
    metal(x, y - .032, z, run + .013, .064, depth + .025, orbital ? 0x647fa0 : 0xd9b689);
    lit(x, y - .036, z + depth / 2 + .019, run * .82, .031, .017, orbital ? p.accent : p.warm);
    surfaces.push({ minX: left + i * run, maxX: left + (i + 1) * run,
      minZ: z - depth / 2, maxZ: z + depth / 2, y, step: true });
  }
}

export function lowerWalk(arch, signs, surfaces, stops) {
  const { orbital, metal, lit, p } = arch;
  for (let i = 1; i < stops.length; i++) {
    if (stops[i].y < 2.6) continue;
    const from = i;
    while (stops[i + 1]?.y >= 2.6) i++;
    const first = stops[from], last = stops[i];
    const minX = first.x - 2.78, maxX = last.x + (i + 1 < stops.length ? 2.78 : 1.79);
    const minZ = Math.min(...stops.slice(from, i + 1).map((s) => s.z)) - 2.37;
    const maxZ = Math.max(...stops.slice(from, i + 1).map((s) => s.z)) + 1.54;
    const x = (minX + maxX) / 2, z = (minZ + maxZ) / 2;
    const width = maxX - minX, depth = maxZ - minZ;
    const accent = orbital ? p.accent : 0xffc571;
    metal(x, -.108, z, width, .328, depth, orbital ? 0x23395b : 0x506f6a);
    lit(x, -.058, maxZ + .006, width - .29, .052, .024, accent);
    const panelZ = Math.max(minZ + .11, first.z ? -3.61 : -1.51);
    metal(x, 1.26, panelZ, 3.01, .72, .16, p.metalDark);
    signs.addSign({ title: "Lower concourse", subtitle: "JUMP UP AT THE EXIT", arrow: i + 1 < stops.length ? "↔" : "←",
      x, y: 1.26, z: panelZ + .092, width: 2.92, height: .655 });
    for (const dir of [-1, 1]) {
      metal(x + dir * 1.25, .52, panelZ, .1, .97, .1, p.metalDark);
      for (let j = 0; j < 3; j++) {
        const px = x + dir * (width * .5 - .23 - .17 * j);
        lit(px, .069, z, .076, .019, depth * .85, accent);
      }
    }
    surfaces.push({ minX, maxX, minZ, maxZ, y: .056, concourse: true });
  }
}

// Repeated architectural bays replace a flat solid wall behind the desks.
// Trim recesses, window panes and the fronts of columns occupy distinct planes.
export function gallery(arch, stops, back, roof) {
  const { orbital, box, metal, lit, glass, p } = arch;
  const shade = orbital ? 0x101e36 : 0x25565e;
  const trim = orbital ? 0x5b7897 : 0xa66140;
  for (const { x, i, y, z } of stops) {
    const left = x - 1.96;
    metal(left, roof / 2, back + .27, .19, roof, .26, shade);
    for (let start = .19; start + 1.74 < roof; start += 2.86) {
      const h = Math.min(2.45, roof - start - .23);
      const mid = start + h / 2;
      box(x + .21, mid, back + .186, 3.9, h, .042, orbital ? 0x0e1f39 : 0x396b70);
      for (const offset of [-1.16, 0, 1.16]) {
        const cx = x + .21 + offset;
        const tint = orbital ? (i % 2 ? 0x273959 : 0x2b3d66) : (i % 2 ? 0x79acb1 : 0x64989b);
        box(cx, mid, back + .218, 1.09, h - .17, .021, tint);
        glass(cx, mid, back + .246, 1.078, h - .2, .021, orbital ? 0x3264a4 : 0xbde3df);
        box(cx, mid + h * .23, back + .268, 1.088, .042, .035, shade);
        if (orbital) {
          for (let k = 0; k < 3; k++) lit(cx + .14 - k * .174, mid + .48, back + .275, .084, .038, .027, k === 0 ? p.warm : p.accent);
        }
      }
      metal(x + .21, start + .065, back + .315, 3.86, .126, .2, trim);
      box(x + .21, start + h - .1, back + .327, 3.87, .15, .26, shade);
      lit(x + .21, start + h - .185, back + .43, 2.97, .048, .064, orbital ? p.accent : 0xffe2a6);
      for (let k = 0; k < 3; k++) box(left + .16 + k * .093, mid, back + .302, .055, h - .052, .1, trim);
    }
    // Light but visible steel brackets under each landing.
    const high = y - .286;
    if (high > .31) for (const offset of [-1.19, 1.19]) {
      metal(x + offset, high / 2, z - .75, .108, high, .213, shade);
      metal(x + offset * .86, high - .25, z - .73, .101, .64, .108, trim, [0, 0, Math.sign(offset) * -.72]);
    }
  }
}
