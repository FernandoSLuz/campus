import * as THREE from "three";

// A cross section is [height, half width, half depth, centre z, centre x,
// colour]. Heights are in metres, relative to the part's own joint. Building
// continuous contours keeps the wrists, collars and shoes connected in close-up.
function tailor(group, material) {
  const xyz = [], colours = [], indices = [];
  const tone = new THREE.Color();
  function vertex(x, y, z, colour, light) {
    xyz.push(x, y, z);
    tone.setHex(colour).multiplyScalar(light);
    colours.push(tone.r, tone.g, tone.b);
  }
  function loft(colour, rows, n = 12, exponent = 1) {
    const offset = xyz.length / 3;
    const round = (x) => Math.sign(x) * Math.abs(x) ** exponent;
    for (let r = 0; r < rows.length; r++) {
      const [y, a, b, z = 0, x = 0, tint = colour] = rows[r];
      for (let i = 0; i < n; i++) {
        const angle = i * Math.PI * 2 / n;
        vertex(x + a * round(Math.sin(angle)), y, z + b * round(Math.cos(angle)), tint,
          r === 0 ? .71 : r === 1 ? .89 : 1);
        if (r) {
          const l = offset + n * (r - 1);
          const u = l + i, v = l + (i + 1) % n;
          indices.push(u, v, u + n, v, v + n, u + n);
        }
      }
    }
    // Cap on independent vertices. Horizontal normals must not round the
    // cuffs or turn the sole into a balloon.
    for (const r of [0, rows.length - 1]) {
      const base = xyz.length / 3;
      const colourIndex = rows[r][5] ?? colour;
      for (let i = 0; i < n; i++) {
        const q = (offset + n * r + i) * 3;
        vertex(xyz[q], xyz[q + 1], xyz[q + 2], colourIndex, r ? 1 : .62);
      }
      for (let i = 1; i < n - 1; i++) {
        if (r) indices.push(base, base + i, base + i + 1);
        else indices.push(base, base + i + 1, base + i);
      }
    }
  }
  function part(geometry, colour, x, y, z, rx, ry, rz, pitch = 0, yaw = 0, roll = 0) {
    const start = xyz.length / 3;
    const rotation = new THREE.Euler(pitch, yaw, roll);
    const pos = geometry.attributes.position, index = geometry.index;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.set(pos.getX(i) * rx, pos.getY(i) * ry, pos.getZ(i) * rz).applyEuler(rotation);
      vertex(x + v.x, y + v.y, z + v.z, colour, .94 + .11 * pos.getY(i));
    }
    for (let i = 0; i < index.count; i++) indices.push(start + index.getX(i));
  }
  const oval = (...args) => part(round, ...args);
  const panel = (...args) => part(cube, ...args);
  const stud = (...args) => part(disc, ...args);
  function finish() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = group.name;
    group.add(mesh);
    return mesh;
  }
  return { loft, oval, panel, stud, finish };
}

const round = new THREE.SphereGeometry(1, 10, 7);
const cube = new THREE.BoxGeometry(1, 1, 1);
const disc = new THREE.CylinderGeometry(1, 1, 1, 14);
const skin = 0xc9805f, cheek = 0xe6a37c, hair = 0x35232a, ink = 0x1b2535;
const canvas = 0xe4983a, leather = 0x854129, stitch = 0xfec77a, sole = 0x20212b;
const porcelain = 0xe3ebf2, shell = 0xb0c6da, seal = 0x25344f, lime = 0x74f1e8;
const scarf = 0x157a78, piping = 0x52c0ae, trim = 0xff833a;

function employee({ loft, oval, panel }) {
  // Shaped overshirt with a ribbed hem, collar and folded scarf.
  loft(canvas, [
    [.801, .162, .106, -.015, 0, leather], [.824, .192, .125, -.015, 0, 0xa75726],
    [.862, .201, .137, -.011], [1, .161, .108], [1.12, .165, .115, .003],
    [1.24, .195, .126, .008], [1.317, .218, .108], [1.36, .168, .092],
    [1.385, .096, .081, .002],
  ], 16, .82);
  loft(0xb66430, [[.828, .198, .134, -.015], [.85, .203, .141, -.011]], 16, .82);
  loft(skin, [[1.33, .076, .073], [1.464, .064, .063, .018]], 12);
  loft(scarf, [[1.292, .088, .089, .051], [1.34, .139, .132, .015],
    [1.372, .134, .119], [1.41, .106, .099, -.009, 0, piping]], 16);
  panel(scarf, -.056, 1.242, .146, .075, .187, .021, -.04, 0, -.45);
  panel(piping, -.089, 1.162, .152, .075, .016, .025, -.04, 0, -.45);
  loft(0x733c27, [[.87, .004, .006, .123], [1.005, .004, .006, .108],
    [1.12, .004, .006, .118], [1.238, .004, .006, .134], [1.295, .004, .006, .121]], 6);
  for (const sign of [-1, 1]) {
    panel(leather, sign * .124, .947, .082, .089, .013, .019, 0, sign * .51, sign * .41);
    oval(0xda8261, sign * .122, 1.54, -.002, .024, .037, .024);
    oval(stitch, sign * .134, 1.51, .013, .009, .013, .009);
  }
  // ID in a stitched carrier. A slim cross-body strap follows the back and
  // continues over the left shoulder down to a small leather satchel.
  panel(0x354756, .102, 1.224, .122, .085, .102, .014, .014, .36, -.06);
  panel(0xf9edd2, .105, 1.221, .129, .067, .07, .008, .014, .36, -.06);
  panel(scarf, .106, 1.236, .136, .047, .015, .006, .014, .36, -.06);
  loft(leather, [[.974, .028, .017, -.117, .079], [1.042, .028, .015, -.107, .041],
    [1.17, .028, .014, -.12, -.042], [1.28, .027, .012, -.106, -.1],
    [1.341, .027, .02, -.074, -.133], [1.366, .026, .048, -.013, -.138]], 10, .5);
  loft(leather, [[1.21, .025, .012, .106, -.12], [1.303, .029, .01, .111, -.122],
    [1.341, .026, .017, .073, -.131], [1.366, .026, .046, .018, -.138]], 10, .58);
  loft(0x5c3029, [[.793, .127, .047, -.157, .068], [.821, .153, .063, -.16, .068],
    [.963, .149, .063, -.155, .068], [.995, .127, .054, -.153, .068]], 12, .46);
  loft(leather, [[.895, .145, .064, -.164, .068], [.919, .158, .071, -.161, .068],
    [.994, .155, .067, -.149, .068], [1.018, .133, .046, -.151, .068]], 12, .45);
  panel(stitch, .063, .893, -.233, .045, .043, .014);
  panel(0x5d322b, .063, .895, -.24, .023, .015, .01);

  // Jaw, cheekbone and brow have different silhouettes from the side.
  loft(cheek, [[1.413, .034, .047, .056, 0, 0xbd7458], [1.427, .071, .088, .036],
    [1.47, .103, .119, .023], [1.529, .126, .126, .015],
    [1.609, .129, .123, .013], [1.658, .116, .115, .004], [1.70, .066, .072]], 20, .89);
  for (const s of [-1, 1]) {
    const x = s * .052;
    oval(0xffeed3, x, 1.547, .132, .0225, .015, .007, 0, s * .32);
    oval(0x352532, x - .002, 1.547, .137, .0121, .0158, .006);
    oval(0xfffbeb, x - .005, 1.553, .143, .0038, .0038, .002);
    oval(hair, x, 1.58, .13, .031, .0065, .008, 0, s * .27, s * .06);
    oval(0xe29670, s * .082, 1.509, .109, .017, .008, .005, 0, s * .5);
    oval(0x873e39, s * .015, 1.466, .143, .017, .0038, .0044, 0, s * .11, s * .21);
  }
  loft(0xe39976, [[1.495, .012, .009, .131], [1.503, .018, .019, .144],
    [1.513, .013, .015, .146, 0, 0xf3b08a], [1.563, .008, .006, .135]], 10);
  loft(hair, [[1.435, .047, .033, -.078], [1.484, .1, .071, -.072],
    [1.566, .133, .101, -.048], [1.627, .142, .139, -.006],
    [1.678, .124, .134, -.014, .012], [1.711, .088, .101, -.023, .019],
    [1.723, .042, .059, -.031, .019, 0x623831]], 18);
  oval(0x43282d, -.055, 1.645, .098, .106, .048, .064, -.22, .35, .43);
  oval(0x593231, -.054, 1.676, .102, .088, .026, .05, .01, .42, .42);
  oval(hair, .095, 1.626, .075, .058, .075, .053, -.27, -.31, .32);
  oval(hair, -.114, 1.594, .041, .026, .065, .033, .24);
  oval(scarf, .022, 1.656, -.15, .077, .063, .041, -.46);
  oval(0x44262c, .025, 1.699, -.202, .107, .093, .111, .45);
  oval(0x5d3431, -.019, 1.736, -.193, .076, .052, .085, .38, 0, -.45);
  oval(hair, .044, 1.67, -.244, .08, .055, .072, .56);
}


function astronaut({ loft, oval, panel, stud }) {
  loft(shell, [[.821, .197, .123], [.889, .201, .137], [.976, .174, .12],
    [1.075, .19, .135], [1.226, .218, .151, .014, 0, porcelain],
    [1.294, .221, .141], [1.356, .172, .131], [1.387, .132, .11]], 16, .8);
  loft(seal, [[.873, .213, .15], [.926, .206, .147]], 14, .8);
  loft(ink, [[1.339, .142, .135], [1.398, .147, .135]], 16);
  loft(trim, [[1.366, .151, .135], [1.391, .161, .143]], 16);
  panel(seal, 0, 1.178, .164, .213, .168, .036);
  panel(ink, 0, 1.186, .189, .181, .097, .022);
  for (let i = 0; i < 3; i++) panel(i ? lime : trim, -.048 + .048 * i, 1.199, .202, .034, .018, .008);
  panel(shell, .018, 1.158, .202, .091, .015, .009);
  panel(0x537498, 0, .897, .15, .117, .064, .025);
  // Pack with a raised hatch, thermal fins and mirrored oxygen canisters.
  loft(seal, [[.941, .119, .053, -.166], [1.01, .157, .086, -.17],
    [1.318, .16, .083, -.165], [1.373, .127, .066, -.148]], 12, .39);
  panel(porcelain, 0, 1.165, -.25, .203, .334, .071);
  panel(ink, 0, 1.214, -.289, .165, .14, .016);
  panel(trim, 0, 1.313, -.294, .176, .027, .018);
  for (let i = 0; i < 4; i++) panel(i ? 0x4484a4 : lime, 0, 1.256 - .027 * i, -.30, .128, .011, .007);
  for (const s of [-1, 1]) {
    panel(seal, s * .143, 1.22, .118, .041, .262, .032, 0, s * .45, -s * .21);
    panel(trim, s * .16, 1.258, .124, .044, .05, .019, 0, s * .45, -s * .21);
    const x = s * .169;
    loft(shell, [[.973, .027, .029, -.172, x], [1.016, .05, .048, -.172, x],
      [1.264, .048, .047, -.172, x], [1.298, .026, .028, -.172, x]], 10);
    for (const y of [1.04, 1.225]) loft(0x407796, [[y, .053, .052, -.172, x],
      [y + .029, .053, .052, -.172, x]], 10);
    panel(ink, s * .079, 1.059, -.29, .023, .057, .014);
  }
  // A continuous pressure shell and a wrapped visor. The bands describe
  // an overhead reflection and a soft, dark horizon in the curved glass.
  loft(porcelain, [[1.379, .122, .117], [1.409, .151, .147, .005],
    [1.472, .181, .175], [1.589, .192, .186, -.002],
    [1.669, .162, .151], [1.72, .105, .106], [1.741, .045, .05]], 20);
  loft(seal, [[1.438, .112, .071, .101], [1.481, .157, .105, .101],
    [1.562, .186, .125, .089], [1.624, .174, .106, .106], [1.658, .109, .074, .107]], 20, .78);
  loft(ink, [[1.455, .101, .075, .112, 0, 0x317e9f], [1.483, .136, .11, .113, 0, 0x22526b],
    [1.528, .165, .124, .113, 0, 0x0b1c33], [1.568, .171, .126, .113, 0, 0x0a172d],
    [1.597, .167, .121, .111, 0, 0x193861], [1.61, .157, .117, .108, 0, 0x4186ab],
    [1.627, .142, .103, .111, 0, 0x80cde0], [1.639, .111, .082, .115, 0, 0x2e6178]], 24, .752);
  oval(0xd5ffff, -.09, 1.606, .22, .039, .008, .006, .3, -.33, .08);
  panel(seal, 0, 1.542, -.189, .22, .05, .024);
  panel(lime, 0, 1.542, -.202, .132, .014, .005);
  for (const s of [-1, 1]) {
    for (const [x, r, d, colour] of [[.182, .085, .047, seal], [.211, .064, .031, porcelain],
      [.228, .048, .009, 0x427ba4], [.235, .029, .007, lime]]) {
      stud(colour, s * x, 1.541, -.018, r, d, r, 0, 0, Math.PI / 2);
    }
  }
}

function sleeve({ loft, panel, oval }, side, space) {
  const cloth = space ? shell : canvas;
  loft(cloth, [[-.497, .048, .051], [-.444, .061, .062], [-.369, .072, .069],
    [-.302, .068, .067], [-.276, .072, .073], [-.216, .07, .076],
    [-.114, .083, .084], [-.022, .086, .096], [.035, .072, .083],
    [.064, .038, .047, 0, -.02 * side]], 10);
  if (space) {
    loft(porcelain, [[-.147, .086, .092], [-.095, .095, .103], [-.019, .093, .1], [.044, .08, .088], [.066, .039, .048, 0, -.02 * side]], 12);
    loft(seal, [[-.322, .074, .075], [-.278, .076, .076]], 10);
  }
  loft(space ? trim : 0xaf5425, [[-.18, .082, .086], [-.143, .085, .09]], 12);
  loft(space ? seal : scarf, [[-.522, .05, .047], [-.486, .062, .06], [-.453, .064, .064]], 12);
  panel(space ? 0x236487 : 0x33344a, side * .083, -.112, 0, .019, .088, .087);
  panel(space ? lime : stitch, side * .094, -.105, 0, .006, .018, .053);
  loft(space ? seal : cheek, [[-.646, .023, .036, .014], [-.62, .039, .05, .011],
    [-.566, .045, .059, .003], [-.519, .038, .039]], 10);
  oval(space ? porcelain : skin, -.025 * side, -.569, .05, .023, .044, .021, -.49);
  if (space) oval(shell, .032 * side, -.584, 0, .019, .049, .05);
}

function trousers({ loft, panel, oval }, side, space) {
  const cloth = space ? 0x597593 : 0x263c4c;
  loft(cloth, [[-.735, .057, .066, -.007], [-.672, .066, .072, -.014],
    [-.55, .082, .086, -.019], [-.47, .08, .084, -.009], [-.398, .078, .083, .007],
    [-.364, .083, .09, .012], [-.297, .087, .097],
    [-.18, .098, .107, -.004], [-.091, .096, .106, -.007], [-.026, .083, .088, -.008], [.026, .052, .059, -.006]], 12);
  if (space) {
    loft(shell, [[-.298, .094, .109], [-.164, .103, .122, -.004], [-.082, .103, .117, -.007], [-.048, .094, .103, -.009]], 12);
    loft(seal, [[-.316, .092, .105], [-.291, .096, .11]], 12);
    oval(seal, 0, -.389, .056, .086, .094, .07);
    oval(porcelain, 0, -.377, .089, .074, .078, .05);
    panel(0x2d4870, side * .09, -.217, -.01, .038, .12, .119);
    panel(trim, side * .111, -.215, -.007, .006, .026, .097);
  }
  loft(space ? porcelain : 0x425462, [[-.707, .073, .08, -.012], [-.677, .077, .084, -.012],
    [space ? -.552 : -.645, .088, .095, -.018], [space ? -.505 : -.642, .087, .093, -.015]], 12);
  loft(space ? seal : leather, [[-.862, .082, .143, .047], [-.842, .085, .144, .048],
    [-.797, .079, .128, .042], [-.748, .069, .077, -.003], [-.70, .069, .072, -.009]], 12, .74);
  loft(sole, [[-.88, .081, .145, .049], [-.865, .089, .15, .049], [-.845, .087, .148, .049]], 12, .72);
  loft(space ? trim : stitch, [[-.85, .089, .15, .049], [-.836, .088, .149, .049]], 12, .72);
  for (let j = 0; j < 2; j++) panel(space ? porcelain : 0xedc8a0, 0, -.78 - .025 * j, .075 + .048 * j,
    .099, .012, .019, .43);
}


// Blend only the short sleeves at each bend. Rebuild from the bind pose, then
// rotate around the ankle before the knee so a planted sole stays horizontal.
function joint(group, pivot, ankle = false) {
  const geometry = group.children[0].geometry;
  const { position, normal } = geometry.attributes;
  const points = position.array.slice(), normals = normal.array.slice();
  const weights = [];
  for (let i = 1; i < points.length; i += 3) {
    const amount = THREE.MathUtils.smoothstep(pivot - points[i], -.071, .071);
    if (amount) weights.push({ i, amount, foot: ankle ? THREE.MathUtils.smoothstep(-points[i], .657, .739) : 0 });
  }
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += .73;
  position.setUsage(THREE.DynamicDrawUsage);
  normal.setUsage(THREE.DynamicDrawUsage);
  let previous = 0, tilt = 0;
  return (angle, ankleAngle = 0) => {
    if (angle === previous && ankleAngle === tilt) return;
    previous = angle;
    tilt = ankleAngle;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const ac = Math.cos(ankleAngle), as = Math.sin(ankleAngle);
    for (const { i, amount, foot } of weights) {
      let y = points[i], z = points[i + 1], ny = normals[i], nz = normals[i + 1];
      if (foot) {
        const c = foot === 1 ? ac : Math.cos(ankleAngle * foot);
        const s = foot === 1 ? as : Math.sin(ankleAngle * foot);
        const dy = y + .768;
        y = c * dy - s * z - .768;
        z = s * dy + c * z;
        const n = c * ny - s * nz;
        nz = s * ny + c * nz;
        ny = n;
      }
      const c = amount === 1 ? cos : Math.cos(angle * amount);
      const s = amount === 1 ? sin : Math.sin(angle * amount);
      position.array[i] = pivot + c * (y - pivot) - s * z;
      position.array[i + 1] = s * (y - pivot) + c * z;
      normal.array[i] = c * ny - s * nz;
      normal.array[i + 1] = s * ny + c * nz;
    }
    position.needsUpdate = normal.needsUpdate = true;
  };
}

export function createAvatar({ theme = "studio" } = {}) {
  const space = theme === "orbital";
  const root = new THREE.Group(), body = new THREE.Group();
  root.name = space ? "Orbital astronaut" : "Studio employee";
  body.name = space ? "Pressure suit" : "Field jacket";
  root.add(body);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: space ? .57 : .8, metalness: space ? .22 : .025 });
  const coat = tailor(body, material);
  coat.loft(space ? seal : ink, [[.802, .147, .084], [.841, .18, .124], [.932, .165, .117]], 14);
  if (space) astronaut(coat);
  else employee(coat);
  function limb(side, leg) {
    const pivot = new THREE.Group();
    pivot.position.set(side * (leg ? .102 : space ? .245 : .227), leg ? .88 : 1.298, 0);
    pivot.name = (side < 0 ? "Left " : "Right ") + (leg ? "boot" : "sleeve");
    body.add(pivot);
    const part = tailor(pivot, material);
    if (leg) trousers(part, side, space);
    else sleeve(part, side, space);
    const mesh = part.finish();
    const soles = [];
    const positions = mesh.geometry.attributes.position.array;
    if (leg) for (let i = 0; i < positions.length; i += 3) {
      if (positions[i + 1] < -.777) soles.push(i);
    }
    return { pivot, bend: joint(pivot, leg ? -.384 : -.276, leg), side, soles, positions };
  }
  const legs = [limb(-1, true), limb(1, true)];
  const arms = [limb(-1, false), limb(1, false)];
  coat.finish();
  const matrix = new THREE.Matrix4();
  function plantFeet() {
    body.updateMatrix();
    let low = Infinity;
    for (const { pivot, positions, soles } of legs) {
      pivot.updateMatrix();
      const e = matrix.multiplyMatrices(body.matrix, pivot.matrix).elements;
      for (const i of soles) {
        low = Math.min(low, e[1] * positions[i] + e[5] * positions[i + 1] + e[9] * positions[i + 2] + e[13]);
      }
    }
    body.position.y -= low;
  }
  const half = .384, reach = half * 2;
  // Feet are specified in the direction of travel. Rotate around the hips,
  // leaving the waist sewn to the jacket even in a high knee pose.
  function poseLegs(pelvis, lean) {
    body.rotation.set(lean, 0, 0);
    body.position.set(0, pelvis + .88 * (1 - Math.cos(lean)), -.88 * Math.sin(lean));
    for (const { pivot, bend, height, forward, tip } of legs) {
      const down = reach + pelvis - height;
      const knee = Math.acos(THREE.MathUtils.clamp((down ** 2 + forward ** 2) / (2 * half ** 2) - 1, -1, 1));
      const hip = -Math.atan2(forward, down) - knee * .5;
      pivot.rotation.x = hip - lean;
      bend(knee, tip - hip - knee);
    }
  }

  // Each step has a stance leg and a passing leg. Solve the two equal
  // segments of each leg to put the ankle over the tread centre, then undo
  // the accumulated rotations at the ankle so the boot stays flat.
  function climb(step, flight, up) {
    const index = Math.floor(step), f = step - index;
    const run = (flight.bottomX - flight.topX) / flight.steps;
    const rise = flight.rise / flight.steps * (up ? 1 : -1);
    const ground = (tread) => (THREE.MathUtils.clamp(tread, 0, flight.steps) - step) * rise;
    const ankleOffset = .049;
    const swing = THREE.MathUtils.smoothstep(f, .21, .79);
    // Ascending, lift the toe before reaching the next riser. Reversing
    // the timing on descent keeps the heel clear until the foot passes it.
    const lift = THREE.MathUtils.smoothstep(f, up ? 0 : .46, up ? .54 : 1);
    const rest = index + .5, previous = rest - 1;
    const stance = index % 2 ? 1 : -1;
    const lean = up ? .125 : .031;
    const armSwing = Math.cos(Math.PI * step);
    let pelvis = -.091;
    for (const leg of legs) {
      const planted = leg.side === stance;
      const center = planted ? rest : previous + swing * 2;
      leg.height = planted ? ground(rest) : THREE.MathUtils.lerp(ground(previous), ground(rest + 1), lift) +
        .112 * Math.sin(Math.PI * f);
      leg.tip = 0;
      leg.forward = (center - step) * run - ankleOffset;
      pelvis = Math.min(pelvis, leg.height + Math.sqrt(reach ** 2 - leg.forward ** 2) - reach - .003);
    }
    poseLegs(pelvis, lean);
    for (const { pivot, bend, side } of arms) {
      pivot.rotation.set(.187 - side * .225 * armSwing - lean, 0, side * .128);
      bend(-.487);
    }
  }
  let phase = 0, previousTime = 0;
  function animate({ time = 0, speed = 0, verticalVelocity = 0, grounded = true, stairs, trip } = {}) {
    if (trip?.step != null) {
      previousTime = time;
      return climb(trip.step, stairs, trip.ascending);
    }
    const walk = THREE.MathUtils.smoothstep(speed, 0, 2.6);
    const sprint = THREE.MathUtils.smoothstep(speed, 4.3, 7.6);
    const lean = grounded ? walk * (.06 + .079 * sprint) : .113;
    let stride = .56;
    if (grounded && speed > .01) {
      // Plan each contact in metres. For the stance part of the cycle the
      // ankle travels backward at the player's actual ground speed. During
      // transfer the heel lifts first and the knee swings the toe forward.
      const cycles = .89 + Math.min(speed, 8) * .181;
      phase = (phase + Math.min(.08, Math.max(0, time - previousTime)) * cycles) % 1;
      const length = speed / cycles;
      const contact = Math.min(.5, (.608 + sprint * .085) / length);
      const span = length * contact;
      let pelvis = -.026 * walk;
      for (const leg of legs) {
        const t = (phase + (leg.side < 0 ? .5 : 0)) % 1;
        const f = Math.max(0, (t - contact) / (1 - contact));
        const arc = Math.sin(Math.PI * f);
        const swing = f * f * (3 - 2 * f) - Math.sin(Math.PI * 2 * f) * (.102 + .039 * sprint);
        leg.forward = span * (t <= contact ? .5 - t / contact : swing - .5);
        leg.tip = arc * walk * (.44 + .32 * sprint) * Math.cos(f * 2.45);
        leg.height = arc * walk * (.113 + .117 * sprint) * (1 + .43 * Math.cos(Math.PI * f));
        pelvis = Math.min(pelvis, leg.height + Math.sqrt(reach ** 2 - leg.forward ** 2) - reach - .005 * walk);
      }
      poseLegs(pelvis, lean);
      stride = (legs[1].forward - legs[0].forward) * 1.15 * walk;
    } else {
      body.position.set(0, 0, 0);
      body.rotation.set(lean, 0, 0);
      if (grounded) stride = 0;
      for (const { pivot, bend, side } of legs) {
        const knee = grounded ? 0 : side > 0 ? 1.29 : .96;
        pivot.rotation.x = -.5 * knee - side * stride * .399 - lean;
        bend(knee, grounded ? 0 : .19);
      }
    }
    previousTime = time;
    for (const { pivot, bend, side } of arms) {
      const flex = grounded ? .16 + walk * (.23 + .64 * sprint) : .79;
      pivot.rotation.set(side * stride * (.419 + sprint * .163) + flex * .47 - lean, 0,
        side * (grounded ? .066 + walk * .035 : .47));
      bend(-flex + side * stride * .17);
    }
    if (grounded) plantFeet();
    else body.position.y = THREE.MathUtils.clamp(verticalVelocity * .006, -.043, .043);
  }
  animate();
  return { root, animate };
}
