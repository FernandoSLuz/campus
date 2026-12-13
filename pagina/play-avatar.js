import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// The avatar is intentionally assembled from a small vocabulary of shared,
// low-resolution solids. Rigid pieces are baked into coloured vertex batches
// below, while the animated pivots keep the walk cycle intact.
const GEO = Object.freeze({
  ico: new THREE.IcosahedronGeometry(1, 1),
  icoLow: new THREE.IcosahedronGeometry(1, 0),
  capsule: new THREE.CapsuleGeometry(1, 1, 3, 5),
  box: new THREE.BoxGeometry(1, 1, 1),
  cone: new THREE.ConeGeometry(1, 1, 5),
  torus: new THREE.TorusGeometry(1, .24, 5, 12),
});

const MAT = new Map();
function material(name, color, options = {}) {
  const key = `${name}:${color}:${options.transparent ? "t" : "o"}:${options.flatShading ? "f" : "s"}`;
  if (!MAT.has(key)) MAT.set(key, new THREE.MeshLambertMaterial({
    color, flatShading: options.flatShading ?? false, ...options,
  }));
  return MAT.get(key);
}

function mesh(geometry, mat, scale, position, parent, name) {
  const item = new THREE.Mesh(geometry, mat);
  item.name = name;
  item.scale.set(...scale);
  item.position.set(...position);
  item.castShadow = true;
  item.receiveShadow = true;
  parent.add(item);
  return item;
}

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
  const geometry = mergeGeometries(pieces, false);
  const item = new THREE.Mesh(geometry, BATCH_MATERIAL);
  item.name = name;
  item.castShadow = true;
  item.receiveShadow = true;
  parent.add(item);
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
    suit: material("suit", orbital ? 0xe8edf2 : 0x315b70),
    suitDark: material("suit-dark", orbital ? 0x9bb5ca : 0x203b53),
    accent: material("accent", orbital ? 0x3fc2db : 0xe3a24a),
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
  const chestPanel = mesh(GEO.box, m.suitDark, [.17, .12, .028], [0, 1.27, .238], body, "chest panel");
  rigid(batches, GEO.box, m.accent, [.055, .018, .012], [-.065, 1.30, .27], body, "panel light");
  rigid(batches, GEO.box, m.badge, [.055, .018, .012], [.065, 1.30, .27], body, "panel status");

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-.34, 1.45, 0);
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(.34, 1.45, 0);
  body.add(leftArmPivot, rightArmPivot);
  rigid(batches, GEO.capsule, m.suit, [.115, .21, .115], [-.008, -.20, 0], leftArmPivot, "left arm");
  rigid(batches, GEO.capsule, m.suit, [.115, .21, .115], [.008, -.20, 0], rightArmPivot, "right arm");
  rigid(batches, GEO.icoLow, m.skinLight, [.12, .13, .12], [-.008, -.53, .02], leftArmPivot, "left hand");
  rigid(batches, GEO.icoLow, m.skinLight, [.12, .13, .12], [.008, -.53, .02], rightArmPivot, "right hand");

  rigid(batches, GEO.capsule, m.skin, [.12, .12, .12], [0, 1.55, 0], body, "neck");
  if (mode === "studio") {
    rigid(batches, GEO.ico, m.skin, [.29, .30, .285], [0, 1.69, 0], body, "recognizable face");
    rigid(batches, GEO.icoLow, m.hair, [.338, .25, .327], [0, 1.832, -.026], body, "hair silhouette", [-.12, 0, 0]);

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
    rigid(batches, GEO.box, m.cognac, [.035, .43, .025], [-.03, 1.28, -.27], body, "messenger strap", [0, 0, -.38]);
    rigid(batches, GEO.box, m.suitDark, [.27, .22, .028], [0, 1.48, -.238], body, "employee back yoke");
    rigid(batches, GEO.box, m.badge, [.10, .09, .025], [0, 1.48, -.275], body, "employee back emblem");
    rigid(batches, GEO.box, m.cognac, [.18, .035, .022], [.24, .92, -.39], body, "bag lower clasp");
  } else {
    // The astronaut has a visor rim, compact life-support pack and cyan
    // shoulder marks.  The pack is deliberately shallow so the back remains
    // readable without hiding the walking silhouette.
    rigid(batches, GEO.ico, m.shirt, [.375, .35, .367], [0, 1.714, 0], body, "white helmet shell");
    rigid(batches, GEO.ico, m.visor, [.343, .228, .196], [0, 1.728, .221], body, "blue visor");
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
    mesh(GEO.torus, m.glass, [.11, .11, .11], [0, 1.56, -.29], body, "pack valve");
  }

  // Bake every rigid part once, in the local space of its animated parent.
  // Body, arms and legs therefore remain three smooth, vertex-coloured draws;
  // only the animated chest overlay and translucent valve stay separate.
  for (const [parent, entries] of batches) addRigidBatch(parent, entries, `${parent.name} rigid batch`);

  // Keep animation deterministic and cheap: only transforms change per frame.
  function animate({ time = 0, speed = 0, verticalVelocity = 0, grounded = true } = {}) {
    const moving = Math.min(1, Math.max(0, speed / 1.25));
    const stride = grounded ? moving * Math.sin(time * 11) : .9;
    const airborne = grounded ? 0 : THREE.MathUtils.clamp(verticalVelocity * .012, -.08, .08);
    // Keep the boot soles planted while grounded; only a jump carries the
    // complete rig vertically.  The stride and shoulder counter-swing provide
    // the motion cue without making collision feet hover or sink.
    // A restrained centre-of-mass bob and counter-roll sell weight without
    // breaking the deliberately low-poly silhouette or foot contact.
    body.position.y = bodyBaseY + (grounded ? moving * Math.abs(Math.sin(time * 11)) * .018 : airborne);
    body.rotation.z = moving * Math.sin(time * 3.75) * .018;
    body.rotation.y = moving * Math.sin(time * 5.5) * .012;
    chestPanel.rotation.x = moving * Math.sin(time * 11) * .025;
    leftLegPivot.rotation.x = stride * .5;
    rightLegPivot.rotation.x = -stride * .5;
    // Centered capsule geometry swings around the hip pivot; a tiny lift keeps
    // the trailing boot from clipping the walkable plane.
    leftLegPivot.position.y = .92 + Math.max(0, -stride) * .03;
    rightLegPivot.position.y = .92 + Math.max(0, stride) * .03;
    leftArmPivot.rotation.x = -stride * .28;
    rightArmPivot.rotation.x = stride * .28;
  }

  return { root, animate };
}
