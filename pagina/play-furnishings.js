import { providerDesign } from "../pacotes/base/provider-design.js";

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

// Both views have room for four neighbouring doors. Always index the
// occupied building first, even when it is beyond the first five records.
export function buildingContext(campus, destinations, orbital) {
  const environments = campus?.environments ?? [];
  const currentEnv = environments.find((e) => e.id === campus?.currentEnvironment) ?? environments[0] ?? {
    id: "main", label: destinations[0]?.caption || (orbital ? "Orbital Station" : "Main Studio"),
    local: true, offline: false, alarm: false, floorCount: 1, floors: [], providers: [],
    threadCount: destinations.filter((d) => d.kind === "room" || d.kind === "request").length,
  };
  const neighbors = environments.filter((e) => e.id !== currentEnv.id).slice(0, 4);
  const floorLabel = campus?.currentFloorLabel || destinations[0]?.caption || "Main Floor";
  return { currentEnv, neighbors, floorLabel };
}

// The same directory fits a street gallery or a free-standing courtyard
// kiosk. Its glass, rail and kick plate are measured from the atlas panel.
export function campusDirectory(arch, signs, currentEnv, neighbors, x, y, z, compact = false) {
  const { orbital, p, portal, metal, lit, box } = arch;
  const frame = orbital ? 0x173255 : 0x1e433e;
  const trim = orbital ? 0xb2cce1 : 0xe2aa69;
  const lamp = orbital ? p.accent : 0xffdf9d;
  const width = compact ? 1.98 : 2.26, height = compact ? 1.42 : 1.54;
  const center = compact ? 1.32 : 1.44, sill = center - height / 2;
  const outer = width + .5, top = center + height / 2 + .41;
  portal(x, y + .07, z, outer, top - .07, .42, .4, .192, frame);
  portal(x, y + .11, z + .22, outer - .056, top - .138, .05, .372, .119, trim);
  portal(x, y + .19, z + .25, outer - .15, top - .265, .027, .325, .038, lamp, "lit");
  for (const side of [-1, 1]) {
    const px = x + side * (outer / 2 - .1);
    metal(px, y + .211, z, .248, .338, .562, frame);
    metal(px, y + .347, z, .26, .037, .58, trim);
  }
  metal(x, y + center, z, width + .135, height + .141, .16, frame);
  metal(x, y + sill - .098, z, width + .125, .083, .616, trim);
  lit(x, y + sill - .133, z + .302, width * .72, .033, .04, lamp);
  box(x, y + top - .214, z, outer - .6, .183, .115, frame);
  lit(x, y + top - .222, z + .074, width * .53, .049, .043, lamp);
  signs.addCampusMap({
    title: compact ? "CAMPUS MAP" : "CAMPUS DIRECTORY",
    subtitle: compact ? "← PROJECT LIFT     ·     WORKSPACES →" : "WALK INTO BUILDINGS · ENTER FOR FAST TRAVEL",
    environments: [currentEnv, ...neighbors], currentId: currentEnv.id,
    x, y: y + center, z: z + .1, width, height,
  });
}

// Free standing bays have no lintel to carry their mark. Attach the plate
// to the existing rack crossbar or two uprights behind the desk display.
export function stationHeader(arch, signs, place, x, y, z) {
  const rack = place.kind === "provider";
  if (!rack) {
    for (const side of [-1, 1]) {
      arch.metal(x + side * .55, y + 1.55, z - .31, .06, 1.25, .07, arch.p.metal);
      arch.metal(x + side * .55, y + 2.15, z - .165, .06, .06, .31, arch.p.metal);
    }
  }
  const width = rack ? 2.41 : 1.94, height = width * 56 / 256;
  arch.metal(x, y + 2.31, z - .04, width + .05, height + .06, .128, arch.p.metalDark);
  signs.addNameplate({ place, compact: true,
    x, y: y + 2.31, z: z + .033, width, height,
  });
}

export function workstation(arch, signs, place, x, y, z) {
  const { box, metal, lit, pillar, shadow, p, orbital } = arch;
  const color = statusColors[place.status] ?? p.accent;
  const top = y + .92;
  const oak = orbital ? 0x344b70 : 0xb66b42;
  const frame = orbital ? 0x223354 : 0x344457;
  const trim = place.design?.accent ?? (orbital ? 0x81a6ba : 0xefa867);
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
  if (place.design) {
    const { accent, secondary } = place.design;
    // Hard enamel survives changes in status. The small LED above it and
    // the monitor header are reserved for the actual state of this desk.
    box(x - .08, top + .253, z - .166, 1.25, .028, .082, accent);
    metal(x - .08, top + .191, z - .208, .133, .118, .097, secondary);
  }
  signs.addMonitorScreen({
    id: place.id, design: place.design, task:place.task,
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
  if (place.task?.request || place.task?.type) {
    taskObject(arch, place.task, x-.842,top,z, color);
  } else if (orbital) {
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

// The object on the left of each display describes the current activity.
// Use the same envelope as the pot and the orbital status column.
function taskObject(arch, task, x, y, z, color) {
  const ink=0x192538, enamel=arch.orbital ? 0x82dceb : 0xffdeae;
  const part=(h,w,a,d,c=ink,dz=0,dx=0,angle=0)=>arch.metal(x+dx,y+h,z+dz,w,a,d,c,[0,0,angle]);
  const lamp=(dx,h,w,a,c=color,angle=0)=>arch.lit(x+dx,y+h,z+.107,w,a,.022,c,[0,0,angle]);
  arch.pillar(x,y+.029,z,.13,.058,ink,{seg:8});
  if(task.request) {
    part(.201,.044,.351,.046,enamel);
    part(.439,.236,.236,.128,ink,0,0,Math.PI/4);
    part(.438,.21,.21,.029,0xffb732,.07,0,Math.PI/4);
    lamp(0,.46,.038,.096,ink);lamp(0,.376,.04,.035,ink);
  } else if(["terminal","aparelho","navegador","visual"].includes(task.type)) {
    const portrait=task.type==="aparelho";
    part(.242,portrait?.17:.255,portrait?.372:.271,.098,ink,.025);
    part(.242,portrait?.137:.225,portrait?.312:.213,.026,enamel,.078);
    if (task.type==="terminal") {
      lamp(-.04,.28,.069,.023,ink,-.62);lamp(-.04,.242,.069,.023,ink,.62);lamp(.04,.218,.067,.02,ink);
    } else {
      lamp(0,.291,.109,.064);lamp(0,.192,.078,.025,ink);
    }
  } else if(["delegacao","mcp","pr"].includes(task.type)) {
    for(let i=-1;i<=1;i++){
      const h=i===0?.42:.284;
      part(h/2,.048,h,.061,enamel,0,i*.087);
      part(h,.074,.082,.078,ink,0,i*.087);
      lamp(i*.087,h,.049,.039);
    }
  } else if (task.type==="busca") {
    part(.143,.047,.237,.044,enamel,0,-.043,-.43);
    arch.fitting("rim",x+.013,y+.317,z+.043,.21,.16,color,"lit");
  } else {
    for(let i=-1;i<=1;i++) part(.208,.064,.334-i*.039,.167,i?enamel:color,0,i*.076);
    lamp(0,.302,.052,.023,ink);
  }
  for (let i=0; i<Math.min(task.agents,3);i++) {
    arch.pillar(x+.207+i*.128,y+.068,z+.297,.047,.117,ink,{top:.84,seg:6});
    arch.pillar(x+.207+i*.128,y+.135,z+.297,.051,.043,color,{top:.76,seg:6,bucket:"lit"});
  }
}

// Each family shares its frame, display and collision envelope. The
// profile above and below the screen belongs to the connector. Quota
// changes repaint the face in the atlas without rebuilding the machinery.
export function rackDetail(arch, place, x, y, z, compact = false) {
  const { orbital, p } = arch;
  const { accent, secondary, shape } = place.design ?? providerDesign();
  const offline = ["offline", "desligado", "ausente", "deslogado"].includes(place.providerState);
  const active = !offline && place.status === "active";
  const enamel = offline ? p.offline : accent;
  const frame = orbital ? 0x273b56 : 0x304751;
  const shell = orbital ? 0x131e37 : 0x172935;
  const black = 0x0a1221;
  const scale = compact ? .9 : 1;
  const front = (compact ? .44 : .51) / scale;
  // The same machinery fits a compact street bay or a full-height atrium.
  const panel = (draw) => (u, v, w, a, b, c, tone, angle) =>
    draw(x + u * scale, y + v * scale, z + w * scale, a * scale, b * scale, c * scale,
      tone, angle ? [0, 0, angle] : null);
  const metal = panel(arch.metal);
  const paint = panel((x, y, z, w, h, d, color, rot) => arch.box(x, y, z, w, h, d, color, { rot }));
  const lamp = active ? panel(arch.lit) : paint;
  const lens = (kind, u, v, w, size, depth, tone, bucket = "metal", rotation) =>
    arch.fitting(kind, x + u * scale, y + v * scale, z + w * scale, size * scale, depth * scale,
      tone, bucket === "lit" && !active ? "matte" : bucket, rotation);
  arch.shadow(x, y, z, 3.27, 2.21, .38);
  // One populated bay per reported model up to the physical limit. The
  // directory keeps the full catalog even for larger instances.
  const slots = Math.min(5,place.equipment?.models?.length ?? 0);
  for(let i=0;i<slots;i++) {
    const u=(i-(slots-1)/2)*.19;
    metal(u,2.145,front-.084,.162,.149,.141,frame);
    lamp(u,2.165,front,.112,.046,.023,enamel);
  }
  if (place.equipment?.agents === true) {
    for (const side of [-1,1]) {
      metal(side*.942,1.955,.012,.139,.475,.256,frame);
      for (let i=0;i<3;i++) lamp(side*.942,1.817+i*.123,.154,.081,.051,.031,secondary);
    }
  }
  metal(0, .121, 0, 1.969, .169, .905, frame);
  metal(0, 1.094, -.122, 1.52, 1.89, .606, shell);
  metal(0, 1.515, front - .111, 1.734, 1.151, .193, black);
  for (const side of [-1, 1]) {
    paint(.84 * side, 1.515, front - .021, .04, 1.109, .029, enamel);
    metal(.793 * side, .588, -.115, .116, .807, .584, frame);
    // Exhaust boots align with the existing live steam emitters.
    metal(.466 * side, 2.072, -.205, .347, .207, .36, frame);
    for (const dx of [-.093, 0, .093]) metal(.466 * side + dx, 2.194, -.205, .039, .064, .269, p.metal);
  }
  lamp(0, .121, .462, 1.608, .059, .041, active ? accent : p.metalDark);

  // Shared service index. Leave the front open like a reading console
  // rather than showing disks or suggesting it has a balance of its own.
  if (place.kind === "usage") {
    for (const side of [-1, 1]) {
      metal(side * .537, .581, .241, .137, .948, .248, p.metal, -.346 * side);
      paint(side * .794, 1.452, .261, .206, 1.496, .277, p.accent);
    }
    paint(0, 2.185, .056, 1.928, .188, .822, p.metal);
    metal(0, .875, .261, 1.709, .104, .483, p.white);
    return;
  }

  if (shape === "turbine") {
    // A pair of radial heat exchangers behind an enamel intake shroud.
    for (const side of [-1, 1]) {
      const u = side * .394;
      lens("hub", u, .564, .273, .692, .242, black);
      lens("rim", u, .564, .417, .707, .493, enamel, "matte");
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        metal(u + .188 * Math.cos(a), .564 + .188 * Math.sin(a), .401,
          .229, .084, .044, secondary, a + side * .412);
      }
      lens("hub", u, .564, .432, .163, .079, enamel, "lit");
      paint(side * .914, 1.235, .062, .175, 1.798, .617, enamel);
      paint(side * .745, 2.188, .106, .541, .188, .627, enamel, -side * .401);
      metal(side * .33, 2.31, .042, .624, .118, .722, secondary);
    }
  } else if (shape === "orb") {
    // Two inclined magnetic races surround the luminous core. Only the
    // near collar is emissive during processing.
    lens("globe", 0, .561, .242, .433, .403, enamel, "lit");
    for (const side of [-1, 1]) {
      lens("rim", 0, .561, .269, .693, .437, side > 0 ? enamel : secondary,
        side > 0 ? "lit" : "metal", [side * .63, 0, side * .59, "ZXY"]);
      paint(side * .692, .581, .237, .185, .772, .242, secondary, side * .224);
      metal(side * .932, 1.526, .087, .121, 1.426, .431, p.metal);
      lamp(side * .93, 1.52, .308, .066, 1.288, .04, enamel);
      paint(side * .68, 2.225, .153, .612, .121, .472, secondary, side * .497);
    }
    lens("globe", 0, 2.247, .152, .346, .324, enamel, "lit");
    lens("rim", 0, 2.216, .158, .585, .194, secondary, "metal", [1.257, 0, .42, "ZXY"]);
  } else if (shape === "prism") {
    // Sawtooth baffles wrap a recessed diagonal duct.
    for (let j = -2; j <= 2; j++) {
      paint(j * .279, .561, .274, .143, .682, .29, j % 2 ? secondary : enamel, -.397);
      lamp(j * .279, .561, .43, .039, .606, .039, active ? enamel : frame, -.397);
    }
    for (const side of [-1, 1]) {
      paint(side * .925, 1.365, .025, .134, 1.776, .688, enamel);
      paint(side * .45, 2.241, .061, 1.066, .134, .682, side === 1 ? secondary : enamel, -.21);
    }
  } else if (shape === "optic") {
    // Paired optical modules with a raised glass lens on each carrier.
    for (const side of [-1, 1]) {
      const u = side * .425;
      lens("hub", u, .561, .281, .638, .268, enamel, "matte");
      lens("hub", u, .561, .406, .506, .083, black);
      lens("globe", u, .561, .441, .35, .143, secondary, "glass");
      lens("hub", u, .561, .455, .165, .03, enamel, "lit");
      paint(side * .934, 1.572, .064, .238, 1.118, .569, secondary);
      lens("hub", u, 2.13, .054, .56, .473, enamel, "matte");
      lens("hub", u, 2.13, .314, .382, .097, black);
      lens("globe", u, 2.13, .364, .284, .096, secondary, "lit");
    }
  } else if (shape === "coil") {
    // Wound horizontal cooling cells and a pair of pressure caps.
    for (const side of [-1, 1]) {
      const u = side * .465;
      arch.pillar(x + u * scale, y + .53 * scale, z + .136 * scale, .231 * scale,
        .774 * scale, secondary, { bucket: "metal", seg: 8 });
      for (let j = 0; j < 4; j++) {
        arch.pillar(x + u * scale, y + (.296 + j * .166) * scale, z + .136 * scale,
          .294 * scale, .076 * scale, j % 2 ? enamel : secondary, { bucket: active ? "lit" : "matte", seg: 8 });
      }
      arch.pillar(x + u * scale, y + 2.214 * scale, z + .077 * scale, .318 * scale,
        .288 * scale, enamel, { top: .717, seg: 10 });
      paint(side * .897, 1.458, .046, .136, 1.518, .628, secondary);
    }
  } else {
    // Solid-state drawers, slide-out carriers or a vertical blade array.
    const vertical = shape === "array", relay = shape === "relay";
    const count = vertical ? 6 : relay ? 2 : 3;
    for (let j = 0; j < count; j++) {
      const offset = (j + .5) / count - .5;
      const u = vertical ? offset * 1.41 : 0, v = vertical ? .565 : .565 + offset * .69;
      metal(u, v, .272, vertical ? .192 : 1.44, vertical ? .624 : .612 / count, .294, frame);
      paint(u, v, .434, vertical ? .136 : 1.287, vertical ? .471 : .354 / count, .044, enamel);
      lamp(u + (vertical ? 0 : .542), v + (vertical ? -.176 : 0), .461,
        vertical ? .079 : .127, .055, .029, active ? secondary : shell);
    }
    for (const side of [-1, 1]) {
      paint(side * .923, 1.196, .016, .155, relay ? 1.52 : 2.022, .692, secondary);
      if (relay) metal(side * .823, 2.201, .006, .271, .556, .568, enamel);
    }
    if (vertical) {
      for (let j = -2; j <= 2; j++) {
        paint(j * .305, 2.199, .197, .202, .521 - Math.abs(j) * .106, .315, enamel);
      }
    } else {
      const layers = relay ? 1 : 3;
      for (let j = 0; j < layers; j++) {
        paint(0, 2.123 + j * .123, .061, 1.947 - j * .262, .094, .721, j === 1 ? secondary : enamel);
      }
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
    fitting(shape, x, y, z, diameter, depth, color, bucket, rotation) {
      arch.fitting(shape, localX(z), y, localZ(x), diameter, depth, color, bucket, turn(rotation));
    },
    pillar(x, y, z, ...params) { arch.pillar(localX(z), y, localZ(x), ...params); },
    shadow(x, y, z, w, d, a) { arch.shadow(localX(z), y, localZ(x), d, w, a); },
  };
  const face = (draw) => (item) => draw({ ...item, x: localX(item.z), z: localZ(item.x), rotY: (item.rotY ?? 0) + yaw });
  return { art, panels: { addSign: face(signs.addSign), addNameplate: face(signs.addNameplate),
    addRackDisplay: face(signs.addRackDisplay), addMonitorScreen: face(signs.addMonitorScreen) } };
}
