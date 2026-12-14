// The atrium has an uninterrupted north/south walk, a public lobby at the
// south end and paired studio or machine bays opening off the same grid.
// Return the original route indices so a sign, its monitor and its action
// continue to refer to one stop even if service and desk records interleave.
export function atriumPlan(destinations) {
  const ids = destinations.slice(1).map((_, i) => i + 1);
  const weight = (i) => ({ provider: 1, usage: 1, archive: 2 })[destinations[i].kind] ?? 0;
  ids.sort((a, b) => weight(a) - weight(b));
  const last = ids.at(-1);
  const end = ids.length > 8 || (last && destinations[last].kind === "archive") ? ids.pop() : null;
  const bays = Array.from({ length: 8 }, (_, n) => {
    const row = Math.floor(n / 2), side = n % 2 ? 1 : -1;
    return { id: ids[n], side, row, x: side * 5.45, z: .2 - row * 3.45 };
  });
  return { bays, end };
}

export function atriumInterior(arch, signs, block, plan, floor, destinations) {
  const { p, orbital, box, metal, glass, lit, shadow, pillar, foliage } = arch;
  const frame = orbital ? 0x182845 : 0x203e3d;
  const trim = orbital ? 0x607fa5 : 0xa05c36;
  const edge = orbital ? 0x9abdd6 : 0xdda067;
  const light = orbital ? 0x8de9fa : 0xffdda0;
  const shade = orbital ? 0x1f3554 : 0x355f54;
  const back = -13.78;

  // Recessed terminus, lit oak ribs and two wraparound shelving banks.
  // The open central alcove takes the actual archive, or a project sign
  // on a floor without an archive. Nothing projects into the turning circle.
  block(0, back, 10.32, .23, 5.1);
  box(0, 2.56, back, 20.6, 5.12, .34, frame);
  box(0, 2.07, back + .18, 5.91, 4.14, .104, shade);
  for (let i = -10; i <= 10; i++) {
    box(.271 * i, 2.29, back + .288, .128, 4.58, .15, i % 2 ? trim : edge);
  }
  const end = destinations[plan.end];
  if (!end) {
    metal(0, 2.36, back + .416, 4.69, 1.16, .151, frame);
    signs.addSign({ title: floor, subtitle: "Atrium   /   return to the lobby", arrow: "↓",
      x: 0, y: 2.36, z: back + .505, width: 4.55, height: 1.016 });
  }
  metal(0, 4.275, -12.67, 6.67, .382, 2.467, frame);
  box(0, 4.318, -11.411, 6.644, .17, .074, trim);
  lit(0, 4.068, -11.599, 6.272, .048, .086, light);
  shadow(0, .023, -12.13, 8.95, 4.73, .57);
  for (const side of [-1, 1]) {
    const spine = side * 3.08;
    block(spine, -12.76, .214, 1.124, 4.24);
    box(spine, 2.05, -12.759, .415, 4.1, 2.241, frame);
    box(spine, 2.02, -11.603, .34, 4.04, .113, trim);
    lit(spine - side * .121, 2.22, -11.535, .045, 3.42, .031, light);
    // A deep sill and piers terminate the perimeter path. Books use a
    // handful of continuous spines, and become cooling fins on the station.
    const bank = side * 6.77;
    block(bank, -13.34, 3.394, .536, 3.95);
    box(bank, 1.935, -13.32, 6.77, 3.87, .64, frame);
    for (let j = 0; j <= 4; j++) {
      box(bank, .304 + j * .806, -13.047, 6.726, .097, .583, trim);
    }
    for (let k = 0; k < 4; k++) {
      const bx = side * (4.24 + k * 1.673);
      box(bx - side * .805, 1.916, -13.042, .115, 3.812, .604, trim);
      for (let j = 0; j < 4; j++) {
        const y = .354 + j * .806;
        if (orbital || (j + k) % 3 === 0) {
          box(bx, y + .292, -12.962, 1.358, .581, .303, orbital ? 0x283f65 : 0x7a6047);
          metal(bx, y + .31, -12.793, .495, .123, .046, edge);
          lit(bx, y + .309, -12.764, .256, .048, .015, light);
        } else {
          const colors = [0x90714e, 0xc1834d, 0x54766d, 0x97604d, 0xd1b485];
          for (let m = 0; m < 5; m++) {
            const h = .46 + ((m * 3 + k + j) % 5) * .061;
            box(bx + (m - 2) * .258, y + h / 2, -12.95, .243, h, .293, colors[(m + j + k) % 5]);
          }
        }
      }
    }
    // The entrance signs sit on the first pair of piers. The centre of the
    // entrance remains clear even when a third-person camera follows behind.
    const entry = side * 5.42;
    metal(entry, 3.143, 1.947, 3.36, .79, .253, frame);
    signs.addSign({ title: side < 0 ? "Floor elevator" : floor, subtitle: side < 0 ? "West lobby" : "Atrium   /   studios",
      arrow: side < 0 ? "←" : "↑", x: entry, y: 3.143, z: 2.091, width: 3.225, height: .665 });
    // Joined columns, light tracks and a glazed strip of roof follow the
    // same 3.45 m pitch as the entrances, including the final service bay.
    for (const sx of [3.754, 7.08]) {
      box(side * sx, 3.31, -5.016, .196, .283, 13.974, frame);
      box(side * sx, 3.506, -5.016, .236, .121, 13.997, trim);
    }
    for (let n = 0; n <= 4; n++) {
      const z = 1.925 - n * 3.45;
      for (const sx of [3.756, 7.08]) {
        const x = side * sx;
        block(x, z, .148, .151, 5.35);
        box(x, 2.66, z, .255, 5.32, .266, frame);
        box(x, .274, z, .295, .548, .3, trim);
        lit(x - side * .133, 1.97, z, .022, 2.124, .056, light);
        metal(x, 4.99, z, .578, .51, .489, trim);
        shadow(x, .021, z, 1.39, 1.64, .51);
      }
      box(side * 6.952, 5.198, z, 7.071, .275, .225, frame);
      if (side > 0) box(0, 5.26, z, 7.372, .178, .226, trim);
      if (n < 4) {
        const y = 5.406, cz = z - 1.725;
        glass(side * 1.718, y, cz, 3.306, .074, 3.327, orbital ? 0x4e84b1 : 0x9ac3ba);
        lit(side * 3.437, 5.048, cz, .059, .075, 2.988, light);
      }
    }
    box(side * 3.447, 5.233, -4.976, .187, .298, 14.099, frame);
    // Perimeter seating is outside both the studio doors and the lift.
    for (const z of [-1.528, -8.427]) {
      const x = 9.753 * side;
      block(x, z, .611, 1.462, 1.06);
      shadow(x, .004, z, 2.872, 4.3, .477);
      box(x, .252, z, .984, .471, 2.866, frame);
      for (const k of [-1, 0, 1]) {
        box(x - side * .044, .526, z + k * .948, 1.018, .183, .904, trim);
        box(x + side * .383, .862, z + k * .948, .189, .714, .908, shade);
      }
    }
  }
  box(0, 5.347, -4.984, .16, .146, 14.063, frame);
  metal(0, 4.47, 5.091, 4.374, .855, .142, frame);
  signs.addSign({ title: "Exit to plaza", subtitle: "Transit   /   environments", arrow: "↑",
    x: 0, y: 4.47, z: 5.006, width: 4.24, height: .783, rotY: Math.PI });

  // Vacant modules are reading nooks. Removing the last chat leaves a
  // furnished floor with a clear return route, never a wall of fake desks.
  for (const { id, x, z, row, side } of plan.bays) {
    const place = destinations[id];
    const server = place?.kind === "provider" || place?.kind === "usage";
    if (place && !server) continue;
    const rear = x + side * 1.369;
    block(rear, z, .187, 1.541, 3.247);
    box(rear, 1.603, z, .325, 3.206, 3.051, server ? 0x1a3049 : shade);
    metal(x, 3.133, z, 3.208, .173, 3.178, frame);
    lit(x - side * .605, 3.031, z, .097, .033, 2.611, server ? 0x80d5f5 : light);
    shadow(x, .021, z, 5.258, 4.561, .49);
    if (server) {
      for (const dz of [-1.388, 1.388]) {
        block(x, z + dz, 1.54, .087, 3.141);
        metal(x, 1.487, z + dz, 2.961, 2.973, .106, 0x223b53);
        lit(x - side * 1.49, 1.795, z + dz, .047, 1.671, .071, 0x70bfd6);
      }
      for (const dz of [-.416, .416]) {
        metal(x + side * .187, 2.746, z + dz, .135, .634, .146, p.metal);
      }
      continue;
    }
    block(x + side * .46, z, .684, 1.236, 1.629);
    box(x + side * .685, .37, z, .83, .717, 2.261, trim);
    box(x + side * .566, .778, z, 1.086, .11, 2.444, edge);
    for (const dz of [-.43, .43]) {
      box(x + side * .698, .446, z + dz, .85, .548, .768, frame);
    }
    pillar(x + side * .58, .959, z - .773, .16, .252, p.wall, { top: 1.27 });
    foliage(x + side * .58, 1.048, z - .773, .296, row);
    for (let i = 0; i < 3; i++) {
      box(x + side * .538, .884 + .091 * i, z + .54, .364, .087, .582, i % 2 ? trim : p.wallAlt);
    }
  }
}
