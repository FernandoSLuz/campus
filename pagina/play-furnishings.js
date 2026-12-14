// Shared desk proportions match the collision volumes in the two walking
// games. Everything here is part of the static scenery batches.
export const statusColors = {
  waiting: 0xffb732, active: 0x4da3ff, done: 0x38d98a, error: 0xff5c6c, idle: 0x4ca599,
};

export function nextProject(floors = [], current) {
  if (!floors.length) return null;
  const next = floors[(floors.findIndex((f) => f.id === current) + 1) % floors.length];
  return next.id === current ? null : next;
}

export function workstation(arch, signs, place, x, y, z) {
  const { box, metal, lit, pillar, shadow, p, orbital } = arch;
  const color = statusColors[place.status] ?? p.accent;
  const top = y + .92;
  const oak = orbital ? 0x344b70 : 0xb66b42;
  const frame = orbital ? 0x223354 : 0x344457;
  const trim = orbital ? 0x81a6ba : 0xefa867;
  shadow(x, y, z, 2.96, 1.57, .36);
  for (const dx of [-.8, .8]) {
    metal(x + dx, y + .45, z, .075, .83, .68, frame);
    metal(x + dx, y + .045, z, .14, .09, .83, p.metalDark);
  }
  // Recessed drawer, writing mat and front lip.
  box(x + .55, y + .6, z + .025, .40, .39, .68, p.wallAlt);
  for (const dy of [.505, .69]) {
    box(x + .55, y + dy, z + .38, .37, .17, .036, oak);
    metal(x + .55, y + dy + .03, z + .41, .15, .026, .028, frame);
  }
  metal(x, y + .79, z, 1.87, .075, .82, frame);
  box(x, top - .05, z, 1.96, .1, .93, oak);
  box(x, top - .035, z + .467, 1.92, .027, .012, trim);
  box(x - .06, top + .009, z + .185, 1.17, .018, .46, 0x273849);

  // A narrow bezel and a raised base leave the display clear of the keyboard.
  metal(x - .08, top + .03, z - .195, .52, .06, .25, p.metalDark);
  metal(x - .08, top + .21, z - .21, .105, .36, .09, p.metal);
  metal(x - .08, top + .63, z - .17, 1.28, .73, .085, 0x111d30);
  lit(x + .44, top + .29, z - .12, .09, .018, .012, color);
  signs.addMonitorScreen({
    label: place.label || (place.kind === "request" ? "INBOX" : "WORKSPACE"), status: place.status,
    x: x - .08, y: top + .638, z: z - .12, width: 1.207, height: .642,
  });
  metal(x - .18, top + .042, z + .24, .73, .048, .22, p.metalDark);
  for (let i = 0; i < 3; i++) {
    box(x - .18, top + .071, z + .17 + i * .063, .65 - i * .025, .017, .04, i === 2 ? p.metal : p.wallAlt);
  }
  pillar(x + .365, top + .045, z + .216, .078, .062, p.white, { top: .7, seg: 8 });

  // Task light with a narrow luminous diffuser and a radial status beacon.
  pillar(x + .768, top + .04, z - .185, .122, .08, frame, { bucket: "metal" });
  metal(x + .77, top + .34, z - .18, .037, .57, .037, frame);
  metal(x + .74, top + .74, z - .05, .04, .37, .04, frame, [.8, 0, .16]);
  pillar(x + .71, top + .866, z + .083, .127, .105, trim, { top: .55, bucket: "metal" });
  pillar(x + .71, top + .798, z + .083, .11, .03, orbital ? p.accent : 0xffefc4, { bucket: "lit" });
  if (orbital) {
    pillar(x - .842, top + .19, z, .081, .38, p.metalDark, { seg: 8 });
    for (const v of [.09, .2, .31]) pillar(x - .842, top + v, z, .09, .036, color, { bucket: "lit", seg: 8 });
  } else {
    // Ceramic planter, folded leaves. Vary pots subtly by project.
    pillar(x - .824, top + .1, z, .092, .2, p.white, { top: 1.24 });
    for (let i = -1; i <= 1; i++)
      box(x - .824 + i * .063, top + .30, z + i * .03, .057, .242 - Math.abs(i) * .054, .064,
        i === 1 ? 0x74aa53 : p.green, { rot: [.15, .43, -i * .62] });
  }
}

export function rackDetail(arch, place, x, y, z, compact = false) {
  const { metal, lit, shadow, p, orbital } = arch;
  const active = place.status === "active";
  const led = active ? 0x47f5ff : 0x7291ad;
  const dx = compact ? .46 : .52;
  const front = z + (compact ? .42 : .495);
  const high = compact ? 2.12 : 2.38;
  shadow(x, y, z, 3.27, 2.21, .38);
  for (const side of [-1, 1]) {
    const cx = x + dx * side;
    for (const height of [.27, .45, .63, high - .13]) {
      metal(cx, y + height, front, dx * 1.65, .14, .036, 0x0a1221);
      metal(cx - .082, y + height, front + .023, dx, .035, .016, p.metalDark);
      lit(cx + dx * .57, y + height, front + .022, .067, .041, .02, led);
    }
    metal(cx + side * dx * .85, y + high / 2, front + .01, .048, high - .1, .055, p.metal);
    lit(cx + side * dx * .85, y + high - .45, front + .044, .034, .46, .02, active ? p.accent : p.metalDark);
    metal(cx, y + high + .089, z - .18, dx * .97, .14, .32, p.metalDark);
    for (const a of [-.14, 0, .14]) {
      metal(cx + a, y + high + .17, z - .18, .049, .035, .27, orbital ? p.metal : 0x587083);
    }
  }
}

// Build in the furniture's local +Z-facing frame. Turn the display, shadows,
// hardware and sign atlas together before the material batches are compiled.
export function faceAisle(arch, signs, cx, cz, side) {
  if (!side) return { art: arch, panels: signs };
  const yaw = -side * Math.PI / 2;
  const localX = (z) => cx - side * (z - cz);
  const localZ = (x) => cz + side * (x - cx);
  const turn = (rot) => rot ? [rot[0], yaw + rot[1], rot[2], "YXZ"] : [0, yaw, 0];
  const part = (draw) => (x, y, z, w, h, d, c, rot) => draw(localX(z), y, localZ(x), w, h, d, c, turn(rot));
  const art = {
    ...arch, metal: part(arch.metal), glass: part(arch.glass), lit: part(arch.lit),
    box(x, y, z, w, h, d, c, options) {
      arch.box(localX(z), y, localZ(x), w, h, d, c, { ...options, rot: turn(options?.rot) });
    },
    pillar(x, y, z, ...params) { arch.pillar(localX(z), y, localZ(x), ...params); },
    shadow(x, y, z, w, d, a) { arch.shadow(localX(z), y, localZ(x), d, w, a); },
  };
  const face = (draw) => (item) => draw({ ...item, x: localX(item.z), z: localZ(item.x), rotY: (item.rotY ?? 0) + yaw });
  return { art, panels: { addSign: face(signs.addSign), addRackDisplay: face(signs.addRackDisplay), addMonitorScreen: face(signs.addMonitorScreen) } };
}
