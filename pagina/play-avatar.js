import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";

// The avatar is intentionally assembled from a small vocabulary of shared,
// low-resolution solids. Rigid pieces are baked into coloured vertex batches
// below, while the animated pivots keep the walk cycle intact.
const GEO = Object.freeze({
  ico: new THREE.IcosahedronGeometry(1, 1),
  icoLow: new THREE.IcosahedronGeometry(1, 0),
  capsule: new THREE.CapsuleGeometry(1, 1, 3, 8),
  box: new THREE.BoxGeometry(1, 1, 1),
  cone: new THREE.ConeGeometry(1, 1, 5),
  torus: new THREE.TorusGeometry(1, .24, 5, 12),
  sphere: new THREE.SphereGeometry(1, 12, 8),
});

const MAT = new Map();
function material(name, color, options = {}) {
  const key = `${name}:${color}:${options.transparent ? "t" : "o"}:${options.flatShading ? "f" : "s"}`;
  if (!MAT.has(key)) MAT.set(key, new THREE.MeshLambertMaterial({
    color, flatShading: options.flatShading ?? false, ...options,
  }));
  return MAT.get(key);
}

// Keep the primary character surfaces rounded. The silhouette and authored
// accessories provide the stylisation, while soft normals prevent the toy-
// plastic look on faces, jackets and helmets.
const BATCH_MATERIAL = new THREE.MeshLambertMaterial({ vertexColors: true });

function addRigidBatch(parent, entries, name) {
  if (!entries.length) return;
  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Euler();
  const pieces = entries.map(({ geometry, mat, scale, position, angles }) => {
    const piece = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    rotation.set(...angles);
    matrix.compose(
      new THREE.Vector3(...position),
      new THREE.Quaternion().setFromEuler(rotation),
      new THREE.Vector3(...scale),
    );
    piece.applyMatrix4(matrix);
    piece.deleteAttribute("uv");
    const rgb = new Float32Array(piece.attributes.position.count * 3);
    const color = mat.color;
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
    piece.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    return piece;
  });
  const geometry = mergeVertices(mergeGeometries(pieces, false));
  const item = new THREE.Mesh(geometry, BATCH_MATERIAL);
  item.name = name;
  item.castShadow = true;
  item.receiveShadow = true;
  parent.add(item);
}

// A short blend at an elbow or knee, then a rigid forearm or boot. Rest
// positions are immutable. Only vertices below the joint need an update.
// Each limb keeps one draw, with no per-frame mesh or material allocation.
function joint(parent, pivot, feather) {
  const geometry = parent.children[0].geometry;
  const { position, normal } = geometry.attributes;
  const points = position.array.slice(), normals = normal.array.slice();
  const movable = [], weights = [];
  for (let i = 1; i < points.length; i += 3) {
    const amount = THREE.MathUtils.smoothstep(pivot - points[i], -feather, feather);
    if (amount) { movable.push(i); weights.push(amount); }
  }
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += .55;
  position.setUsage(THREE.DynamicDrawUsage);
  normal.setUsage(THREE.DynamicDrawUsage);
  let last = 0;
  return (angle) => {
    if (last === angle) return;
    last = angle;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    for (let j = 0; j < movable.length; j++) {
      const i = movable[j], weight = weights[j];
      const c = weight === 1 ? cos : Math.cos(angle * weight);
      const s = weight === 1 ? sin : Math.sin(angle * weight);
      const y = points[i] - pivot, z = points[i + 1];
      position.array[i] = pivot + c * y - s * z;
      position.array[i + 1] = s * y + c * z;
      normal.array[i] = c * normals[i] - s * normals[i + 1];
      normal.array[i + 1] = s * normals[i] + c * normals[i + 1];
    }
    position.needsUpdate = normal.needsUpdate = true;
  };
}

function rigid(batches, geometry, mat, scale, position, parent, name, angles = [0, 0, 0]) {
  let entries = batches.get(parent);
  if (!entries) batches.set(parent, entries = []);
  entries.push({ geometry, mat, scale, position, angles, name });
}

function makeMaterials(theme) {
  const orbital = theme === "orbital";
  return {
    skin: material("skin", 0xd59a78),
    skinLight: material("skin-light", 0xe4b393),
    hair: material("hair", orbital ? 0x26364d : 0x30243d),
    hairLight: material("hair-light", orbital ? 0x435a76 : 0x604665),
    eye: material("eye", 0x1a2030),
    mouth: material("mouth", 0x6e3342),
    suit: material("suit", orbital ? 0xc1d4ed : 0x2c5967),
    suitDark: material("suit-dark", orbital ? 0x53698c : 0x223950),
    accent: material("accent", orbital ? 0x1395bd : 0xd48738),
    shirt: material("shirt", orbital ? 0xf8fafc : 0xe9edf0),
    trousers: material("trousers", orbital ? 0x344d67 : 0x293649),
    boots: material("boots", 0x202633),
    visor: material("visor", 0x193f5b),
    visorLight: material("visor-light", orbital ? 0x9beeff : 0x6dd9d3),
    badge: material("badge", orbital ? 0xf0b75d : 0x5bd0c5),
    cognac: material("cognac-leather", 0x9a5b35),
    leatherDark: material("leather-dark", 0x5b3528),
    glass: material("glass", 0x7ed5e6, { transparent: true, opacity: 0.34 }),
  };
}

/** Create the 1.75m Campus character, standing with feet at the origin. */
export function createAvatar({ theme = "studio" } = {}) {
  const mode = theme === "orbital" ? "orbital" : "studio";
  const m = makeMaterials(mode);
  const root = new THREE.Group();
  root.name = mode === "orbital" ? "Orbital astronaut" : "Studio employee";

  const body = new THREE.Group();
  body.name = "animated body";
  // The primitive kit is authored in convenient proportions; this final
  // vertical fit makes the world-space character 1.75m tall while leaving the
  // root at the player's feet (rather than introducing a hidden root offset).
  body.scale.y = .86;
  const bodyBaseY = -.0373;
  body.position.y = bodyBaseY;
  root.add(body);
  const batches = new Map();

  // Limbs use shoulder/hip pivots, with hands and boots as children.  This
  // keeps cuffs connected during the walk cycle instead of rotating detached
  // pieces around their own centres.
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-.15, .92, 0);
  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(.15, .92, 0);
  body.add(leftLegPivot, rightLegPivot);
  rigid(batches, GEO.capsule, m.trousers, [.135, .26, .135], [0, -.37, 0], leftLegPivot, "left leg");
  rigid(batches, GEO.capsule, m.trousers, [.135, .26, .135], [0, -.37, 0], rightLegPivot, "right leg");
  rigid(batches, GEO.icoLow, m.boots, [.18, .09, .26], [0, -.80, .065], leftLegPivot, "left boot");
  rigid(batches, GEO.icoLow, m.boots, [.18, .09, .26], [0, -.80, .065], rightLegPivot, "right boot");

  rigid(batches, GEO.icoLow, m.trousers, [.29, .18, .20], [0, .91, 0], body, "hips");
  rigid(batches, GEO.ico, m.suit, [.36, .43, .235], [0, 1.25, 0], body, "faceted torso");
  rigid(batches, GEO.icoLow, m.shirt, [.16, .20, .245], [0, 1.41, .045], body, "shirt front");
  rigid(batches, GEO.box, m.suitDark, [.17, .12, .028], [0, 1.27, .238], body, "chest panel");
  rigid(batches, GEO.box, m.accent, [.055, .018, .012], [-.065, 1.30, .27], body, "panel light");
  rigid(batches, GEO.box, m.badge, [.055, .018, .012], [.065, 1.30, .27], body, "panel status");

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-.34, 1.45, 0);
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(.34, 1.45, 0);
  body.add(leftArmPivot, rightArmPivot);
  rigid(batches, GEO.capsule, m.suit, [.115, .21, .115], [-.008, -.20, 0], leftArmPivot, "left arm");
  rigid(batches, GEO.capsule, m.suit, [.115, .21, .115], [.008, -.20, 0], rightArmPivot, "right arm");
  rigid(batches, GEO.icoLow, mode === "orbital" ? m.visor : m.skinLight, [.111, .119, .111], [-.008, -.53, .02], leftArmPivot, "left hand");
  rigid(batches, GEO.icoLow, mode === "orbital" ? m.visor : m.skinLight, [.111, .119, .111], [.008, -.53, .02], rightArmPivot, "right hand");

  rigid(batches, GEO.capsule, m.skin, [.12, .12, .12], [0, 1.55, 0], body, "neck");
  if (mode === "studio") {
    rigid(batches, GEO.sphere, m.skin, [.275, .29, .27], [0, 1.69, 0], body, "recognizable face");
    rigid(batches, GEO.ico, m.hair, [.333, .223, .322], [0, 1.838, -.034], body, "hair silhouette", [-.12, 0, 0]);
    rigid(batches, GEO.ico, m.hair, [.271, .174, .184], [.013, 1.744, -.145], body, "tapered nape");
    rigid(batches, GEO.ico, m.hairLight, [.22, .066, .152], [.037, 1.984, -.102], body, "parting", [.22, .39, .052]);

    // Face details sit on +Z: readable in front view, while the hair and pack
    // make the rear silhouette distinctive for the usual third-person camera.
    rigid(batches, GEO.icoLow, m.eye, [.035, .045, .022], [-.105, 1.72, .272], body, "left eye");
    rigid(batches, GEO.icoLow, m.eye, [.035, .045, .022], [.105, 1.72, .272], body, "right eye");
    rigid(batches, GEO.cone, m.skinLight, [.035, .055, .035], [0, 1.67, .30], body, "nose", [Math.PI / 2, 0, 0]);
    rigid(batches, GEO.box, m.mouth, [.10, .018, .018], [0, 1.59, .274], body, "smile");

    rigid(batches, GEO.ico, m.hair, [.301, .242, .22], [0, 1.72, -.106], body, "hair back");
    rigid(batches, GEO.icoLow, m.hairLight, [.23, .14, .19], [-.11, 1.925, .116], body, "swept fringe");
    // A bright tie and clipped badge give the employee a recognizable role
    // without putting labels or textures into the 3D world.
    rigid(batches, GEO.cone, m.accent, [.055, .17, .045], [0, 1.30, .255], body, "gold tie", [0, 0, Math.PI]);
    rigid(batches, GEO.box, m.badge, [.12, .10, .025], [.20, 1.34, .245], body, "employee badge");
    rigid(batches, GEO.box, m.suitDark, [.38, .035, .19], [0, 1.10, -.22], body, "back seam");
    // A cognac messenger bag makes the employee identifiable from the usual
    // rear camera: flap, body and a contrasting diagonal strap.
    rigid(batches, GEO.box, m.cognac, [.24, .25, .10], [.24, 1.05, -.28], body, "messenger bag");
    rigid(batches, GEO.box, m.leatherDark, [.22, .055, .018], [.24, 1.17, -.34], body, "messenger flap");
    rigid(batches, GEO.box, m.cognac, [.041, .61, .029], [.012, 1.331, -.275], body, "messenger strap", [0, 0, .78]);
    rigid(batches, GEO.box, m.suitDark, [.27, .22, .028], [0, 1.48, -.238], body, "employee back yoke");
    rigid(batches, GEO.box, m.badge, [.10, .09, .025], [0, 1.48, -.275], body, "employee back emblem");
    rigid(batches, GEO.box, m.leatherDark, [.18, .023, .019], [.24, .954, -.335], body, "bag lower clasp");
  } else {
    // The astronaut has a visor rim, compact life-support pack and cyan
    // shoulder marks.  The pack is deliberately shallow so the back remains
    // readable without hiding the walking silhouette.
    rigid(batches, GEO.sphere, m.shirt, [.36, .34, .35], [0, 1.714, 0], body, "white helmet shell");
    rigid(batches, GEO.sphere, m.visor, [.329, .218, .19], [0, 1.728, .221], body, "blue visor");
    rigid(batches, GEO.box, m.visorLight, [.18, .025, .018], [-.10, 1.80, .405], body, "visor glint", [0, 0, -.18]);
    rigid(batches, GEO.ico, m.accent, [.075, .132, .13], [-.35, 1.72, 0], body, "left helmet radio");
    rigid(batches, GEO.ico, m.accent, [.075, .132, .13], [.35, 1.72, 0], body, "right helmet radio");
    rigid(batches, GEO.box, m.suitDark, [.39, .4, .14], [0, 1.29, -.27], body, "life support pack");
    rigid(batches, GEO.box, m.accent, [.20, .045, .025], [0, 1.43, -.36], body, "pack status bar");
    rigid(batches, GEO.box, m.suitDark, [.24, .06, .025], [0, 1.16, -.36], body, "pack lower rail");
    rigid(batches, GEO.box, m.shirt, [.045, .12, .025], [-.27, 1.27, -.355], body, "pack left vent");
    rigid(batches, GEO.box, m.shirt, [.045, .12, .025], [.27, 1.27, -.355], body, "pack right vent");
    rigid(batches, GEO.box, m.accent, [.055, .17, .035], [-.27, 1.40, .18], body, "left shoulder mark");
    rigid(batches, GEO.box, m.accent, [.055, .17, .035], [.27, 1.40, .18], body, "right shoulder mark");
    rigid(batches, GEO.torus, m.visorLight, [.11, .11, .11], [0, 1.56, -.29], body, "pack valve");
  }

  // Arms and legs retain independent pivots. Accessories ride with their
  // parent, including the chest badge, without adding a separate draw.
  const space = mode === "orbital";
  for (const [side, arm, leg] of [[-1, leftArmPivot, leftLegPivot], [1, rightArmPivot, rightLegPivot]]) {
    rigid(batches, GEO.ico, space ? m.suitDark : m.shirt, [.107, .07, .11], [0, -.422, .012], arm, "cuff");
    rigid(batches, GEO.box, m.accent, [.032, .077, .116], [side * .117, -.16, 0], arm, "sleeve tab");
    rigid(batches, GEO.ico, m.boots, [.163, .086, .218], [0, -.77, .089], leg, "toe cap");
    rigid(batches, GEO.box, space ? m.suitDark : m.leatherDark, [.266, .032, .321], [0, -.853, .075], leg, "boot sole");
    rigid(batches, GEO.box, m.badge, [.144, .023, .055], [0, -.703, .16], leg, "instep strap");
    if (space) {
      rigid(batches, GEO.ico, m.suitDark, [.143, .11, .126], [0, -.454, .043], leg, "knee cup");
      rigid(batches, GEO.box, m.visor, [.09, .29, .147], [side * .213, 1.27, -.29], body, "air supply");
      rigid(batches, GEO.box, m.accent, [.068, .038, .046], [side * .208, 1.365, -.36], body, "coupler");
      rigid(batches, GEO.ico, m.visor, [.064, .095, .092], [side * .39, 1.72, 0], body, "receiver");
      rigid(batches, GEO.icoLow, m.visorLight, [.024, .053, .05], [side * .445, 1.72, 0], body, "radio LED");
      rigid(batches, GEO.box, m.trousers, [.065, .243, .072], [side * .182, 1.30, .184], body, "safety harness", [0, 0, -side * .31]);
    } else {
      rigid(batches, GEO.ico, m.skin, [.051, .079, .055], [side * .28, 1.68, .049], body, "ear");
      rigid(batches, GEO.ico, m.hair, [.104, .12, .13], [side * .199, 1.839, -.13], body, "hair sweep");
      rigid(batches, GEO.box, m.shirt, [.094, .079, .042], [side * .102, 1.47, .23], body, "collar", [0, 0, side * .54]);
      rigid(batches, GEO.box, m.hair, [.078, .012, .018], [side * .11, 1.795, .25], body, "brow", [0, 0, side * -.12]);
      rigid(batches, GEO.icoLow, m.shirt, [.011, .011, .009], [side * .105 + .008, 1.734, .292], body, "catchlight");
    }
  }
  if (space) {
    rigid(batches, GEO.box, m.trousers, [.314, .25, .037], [0, 1.26, -.35], body, "equipment hatch");
    for (let i = 0; i < 3; i++)
      rigid(batches, GEO.box, m.visorLight, [.217, .018, .02], [0, 1.21 + i * .051, -.373], body, "heat exchanger");
    rigid(batches, GEO.box, m.visor, [.279, .054, .036], [0, 1.742, -.352], body, "helmet trim");
    rigid(batches, GEO.box, m.visorLight, [.139, .019, .015], [0, 1.742, -.375], body, "helmet beacon");
  } else {
    rigid(batches, GEO.box, m.accent, [.051, .058, .021], [.24, 1.131, -.361], body, "brass buckle");
    rigid(batches, GEO.box, m.suitDark, [.522, .061, .12], [0, .963, .104], body, "coat hem");
  }

  for (const [parent, entries] of batches) addRigidBatch(parent, entries, `${parent.name} rigid batch`);
  const leftKnee = joint(leftLegPivot, -.385, .088);
  const rightKnee = joint(rightLegPivot, -.385, .088);
  const leftElbow = joint(leftArmPivot, -.251, .072);
  const rightElbow = joint(rightArmPivot, -.251, .072);

  // Measure just the soles. This keeps the planted boot on the landing as the
  // torso leans and the back foot lifts, including the first frame of a sprint.
  const footMatrix = new THREE.Matrix4();
  const soles = [leftLegPivot, rightLegPivot].map((leg) => {
    const pos = leg.children[0].geometry.attributes.position;
    const sole = [];
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) > -.76) continue;
      sole.push(i * 3);
    }
    return { leg, points: pos.array, sole };
  });
  function groundFoot() {
    body.updateMatrix();
    let height = Infinity;
    for (const { leg, points, sole } of soles) {
      leg.updateMatrix();
      const e = footMatrix.multiplyMatrices(body.matrix, leg.matrix).elements;
      for (const i of sole) {
        height = Math.min(height, e[1] * points[i] + e[5] * points[i + 1] + e[9] * points[i + 2] + e[13]);
      }
    }
    if (Number.isFinite(height)) body.position.y -= height;
  }

  let phase = 0, previousTime = 0;
  function animate({ time = 0, speed = 0, verticalVelocity = 0, grounded = true } = {}) {
    const moving = Math.min(1, Math.max(0, speed / 1.25));
    const sprint = THREE.MathUtils.clamp((speed - 4) / 3.6, 0, 1);
    // Integrate cadence so crossing the walk/run threshold cannot flip feet.
    if (grounded) phase += Math.min(.08, Math.max(0, time - previousTime)) * moving * (9.6 + 3.5 * sprint);
    previousTime = time;
    const stride = grounded ? moving * Math.sin(phase) : .72;
    const swing = Math.cos(phase);
    const flex = moving * (.49 + .45 * sprint);
    const left = grounded ? flex * Math.max(0, -swing) : .93;
    const right = grounded ? flex * Math.max(0, swing) : .43;
    leftKnee(left);
    rightKnee(right);
    const elbow = grounded ? .073 + moving * (.23 + .46 * sprint) : .56;
    leftElbow(-elbow - .13 * stride);
    rightElbow(-elbow + .13 * stride);
    const airborne = grounded ? 0 : THREE.MathUtils.clamp(verticalVelocity * .012, -.08, .08);
    body.position.y = bodyBaseY + airborne;
    body.rotation.z = stride * .019;
    body.rotation.x = .044 * moving + .042 * sprint + (grounded ? 0 : .04);
    body.rotation.y = stride * .051;
    leftLegPivot.rotation.x = stride * .5 - left * .49;
    rightLegPivot.rotation.x = -stride * .5 - right * .49;
    // Centered capsule geometry swings around the hip pivot; a tiny lift keeps
    // the trailing boot from clipping the walkable plane.
    leftLegPivot.position.y = .92 + Math.max(0, -stride) * .03;
    rightLegPivot.position.y = .92 + Math.max(0, stride) * .03;
    leftArmPivot.rotation.x = -stride * (.34 + sprint * .14) + elbow * .24;
    rightArmPivot.rotation.x = stride * (.34 + sprint * .14) + elbow * .24;
    leftArmPivot.rotation.z = grounded ? -.036 : -.41;
    rightArmPivot.rotation.z = -leftArmPivot.rotation.z;
    if (grounded && moving) groundFoot();
  }

  return { root, animate };
}
