import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Cross-sections run from nose to tail. The upper surface stays readable
// from the flight camera, even when the wing is banked against a bright sky.
export function createShip({ theme = "orbital" } = {}) {
  const warm = theme === "studio";
  const paint = warm ? 0xe84224 : 0x3650dc, hull = warm ? 0xffe6c5 : 0xe5efff;
  const shadow = 0x243455, frame = 0x18243e, glass = 0x077599, trim = warm ? 0xffc14a : 0x20e5ff;
  const root = new THREE.Group(), bank = new THREE.Group();
  root.add(bank);
  const parts = [[], []], jets = [];
  const color = new THREE.Color();
  function coat(geometry, hex, lit = false) {
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    part.deleteAttribute("uv");
    part.computeVertexNormals();
    const rgb = new Float32Array(part.attributes.position.count * 3);
    color.setHex(hex);
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
    part.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    parts[Number(lit)].push(part);
  }
  function loft(sections, hex, lit = false) {
    const vertices = [];
    let previous;
    for (const [z, x, y, w, h] of sections) {
      const slice = [];
      for (let j = 0; j < 8; j++) {
        const angle = (j + .5) * Math.PI / 4;
        slice.push([x + w * Math.sin(angle), y + h * Math.cos(angle), z]);
      }
      if (previous) for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8;
        vertices.push(...previous[i], ...slice[i], ...slice[j], ...previous[i], ...slice[j], ...previous[j]);
      }
      previous = slice;
    }
    coat(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3)), hex, lit);
  }
  loft([[-1.63,0,.03,.02,.01],[-.87,0,.047,.29,.19],[-.24,0,.06,.42,.28],
    [.57,0,.04,.44,.27],[.89,0,.025,.265,.17],[.91,0,0,0,0]], hull);
  loft([[-1.21,0,.18,.018,.014],[-.7,0,.25,.26,.185],[-.15,0,.29,.295,.17],[.12,0,.22,.25,.07]], frame);
  loft([[-1.13,0,.2,.008,.01],[-.69,0,.285,.217,.18],[-.2,0,.31,.237,.18],[-.04,0,.29,.194,.12]], glass, true);
  loft([[-.94,-.065,.369,.022,.01],[-.68,-.091,.457,.047,.009],[-.28,-.092,.471,.025,.01]], 0xa4f7ff, true);
  for (const s of [-1, 1]) {
    // Swept delta wings, outboard paint, winglets and inset engine ducts.
    const wing = [
      [-.79,.22*s,-.01,.025,.02],[-.1,.52*s,-.015,.38,.102],
      [.55,.87*s,.008,.73,.105],[.86,1.35*s,.055,.29,.075],[.91,1.6*s,.055,0,0],
    ];
    loft(wing, hull);
    loft([[-.12,.82*s,.065,.012,.01],[.58,1.31*s,.102,.15,.037],[.81,1.5*s,.122,.07,.025]], paint);
    loft([[.35,1.36*s,.03,.04,.03],[.7,1.53*s,.11,.115,.19],[.95,1.58*s,.29,.02,.085]], paint);
    loft([[.57,1.45*s,.26,.025,.02],[.88,1.56*s,.35,.041,.04]], trim, true);
    const x = s * .565;
    loft([[-.62,x,.03,.02,.02],[-.29,x,.075,.185,.196],[.55,x,.06,.255,.258],[.96,x,.04,.205,.19]], shadow);
    loft([[-.59,x,.04,.026,.02],[-.25,x,.125,.2,.187],[.48,x,.12,.253,.238],[.67,x,.105,.24,.194]], hull);
    loft([[-.26,x,.3,.025,.01],[.48,x,.343,.127,.035],[.69,x,.281,.085,.02]], paint);
    loft([[.82,x,.04,.224,.22],[.96,x,.04,.24,.211],[1.03,x,.04,.195,.181]], frame);
    loft([[1.031,x,.04,.185,.168],[1.075,x,.04,.164,.14],[1.09,x,.04,0,0]], trim, true);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(.156, 1, 12).rotateX(Math.PI / 2).translate(0, 0, .5),
      new THREE.MeshBasicMaterial({ color: trim, transparent: true, opacity: .72, blending: THREE.AdditiveBlending, depthWrite: false }));
    flame.position.set(x, .04, 1.07);
    bank.add(flame);
    jets.push(flame);
  }
  loft([[0,0,.35,.21,.09],[.46,0,.283,.185,.124],[.875,0,.17,.078,.065]], paint);
  for (let j = 0; j < 3; j++) coat(new THREE.BoxGeometry(.21 - j * .034, .022, .04).translate(0, .42 - j * .01, .21 + j * .105), frame);
  const materials = [new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })];
  parts.forEach((batch, i) => bank.add(new THREE.Mesh(mergeGeometries(batch), materials[i])));
  function animate({ time, throttle, turn, boost }) {
    bank.rotation.z = -.34 * turn;
    bank.rotation.x = -.08 * throttle;
    for (const jet of jets) {
      jet.scale.z = .31 + throttle * (boost ? 1.66 : .92) * (.94 + .06 * Math.sin(time * 22));
      jet.material.opacity = .62 + throttle * .32;
    }
  }
  return { root, animate };
}
