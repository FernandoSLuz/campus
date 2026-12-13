import * as THREE from "three";
import { scenery } from "./play-kit.js";

// Width and spacing allow a walking jump in either direction. In the depth
// route the backs of adjacent islands alternate, so the player must steer.
export function createPlatformWorld({ theme, dimension, destinations }) {
  const { p, orbital, part, box, deck, pillar, ring, ball, finish } = scenery(theme);
  const deep = dimension === "3d";
  const surfaces = [], anchors = [], solids = [];
  // Place scenery relative to each camera's horizon. Leave the entire
  // playable lane clear, including the third dimension of the depth route.
  function horizon(z) { return 1.2 + z * (deep ? .49 : .146); }
  if (orbital) {
    const x = deep ? -7 : -3.45, y = horizon(-14) + (deep ? 4.8 : 2.4);
    const r = deep ? 3.3 : 1.5;
    const sphere = new THREE.SphereGeometry(r, 40, 22);
    part(sphere, 0x9383f8, x, y, -14, 1, 1, 1);
    ring(x, y, -14, r * 1.58, r * .069, 0xffbb80, [1.15, -.34, -.2]);
    ring(x, y, -14, r * 1.8, r * .018, 0xf5d7fd, [1.15, -.34, -.2]);
    for (let j = -3; j < 13; j++) {
      const z = -11, x = 5.7 * j + .73, h = 1.6 + Math.cos(j * 2.62);
      const base = horizon(z) - (deep ? 6 : 4.5);
      ball(x, base - .6, z, 2, 1.8, 2, 0x353968);
      pillar(x, base + h / 2, z, .53, h, 0x464d87, .7);
      box(x, base + h, z, 1.23, .12, 1.3, 0x7f7cba);
      box(x, base + h, z + .68, .71, .06, .05, j % 2 ? 0xffb856 : 0x75e0ed, null, true);
    }
  } else {
    for (let i = -5; i <= 14; i++) {
      const x = i * 4.3;
      ball(x, horizon(-18) - 4.85, -18, 6.4, 5.3 + 1.4 * Math.sin(i * 1.7), 2.8, 0x87b8b5);
      ball(x + 1.6, horizon(-12) - 6.3, -12, 5.7, 5.1 + Math.cos(i * 2.53), 2.8, 0x609f8e);
      for (let j = 0; j < 3; j++) {
        const y = horizon(-8) - 4.7 + Math.sin(i * 2.26 + j);
        ball(x + 1.45 * j, y, -8, 1.64, 1.73, 1.45, 0x548967);
      }
      const z = -16, y = horizon(z) + (deep ? 5.3 : 2.1) + Math.cos(i * 3.95);
      for (let j = -2; j <= 2; j++) {
        const h = .31 + .36 * Math.cos(.68 * j);
        ball(x * 2 + j * .95, y + h / 2, z, 1.37, h, .79, 0xfff8ee);
      }
    }
    const envelope = new THREE.SphereGeometry(1, 12, 10);
    for (let j = 0; j < 5; j++) {
      const x = -3.57 + j * 12, z = -10.5;
      const y = horizon(z) + (deep ? 3.6 : 1.97) + .65 * Math.sin(j * 4);
      part(envelope, j % 2 ? 0x495fa7 : 0xed7354, x, y, z, .64, .76, .64);
      for (let i = 0; i < 4; i++) {
        part(envelope, 0xffdfa6, x, y, z, .66, .78, .11, [0, i * Math.PI / 4, 0]);
      }
      for (const side of [-1,1]) box(x + side * .12, y - .89, z, .024, .42, .022, p.dark);
      box(x, y - 1.14, z, .36, .27, .33, p.shade);
      box(x, y - 1, z, .4, .07, .38, p.gold);
    }
  }

  function studioBeacon(kind, x, y, z, index) {
    const c = (dx, dy, dz, w, h, d, color, lit = false) => box(x + dx, y + dy, z + dz, w, h, d, color, null, lit);
    const flower = (dx, dz, color) => {
      pillar(x + dx, y + .27, z + dz, .025, .48, 0x487c5b, .8);
      ball(x + dx, y + .57, z + dz, .12, .12, .12, color);
    };
    c(0, .035, 0, 1.7, .07, 1.05, p.dark);
    if (kind === "travel") {
      // A little wind-sail / checkpoint flag, readable from the side view.
      pillar(x - .55, y + .68, z, .045, 1.35, p.shade, .8);
      c(-.2, 1.18, 0, .65, .48, .06, p.gold, true);
      c(-.2, 1.18, .04, .45, .25, .025, p.mint, true);
      c(-.2, 1.18, -.04, .29, .25, .025, p.roof);
      flower(.45, -.2, 0xdf8a84);
    } else if (kind === "archive") {
      // A seed vault: three colourful drawers under a curved-looking cap.
      c(0, .67, 0, 1.18, 1.26, .58, p.rail);
      c(0, 1.34, 0, 1.34, .1, .7, p.gold, true);
      for (let i = 0; i < 3; i++) c(0, .35 + i * .32, .31, .88, .2, .035, i % 2 ? p.mint : p.light, true);
      flower(-.53, -.18, 0x78a568);
    } else if (kind === "provider" || kind === "usage") {
      // Twin hummingbird feeders: tiny lit windows make providers distinct.
      for (const side of [-1, 1]) {
        c(side * .34, .57, 0, .43, 1.04, .48, p.roof);
        c(side * .34, .76, .255, .28, .22, .025, side < 0 ? p.mint : p.gold, true);
        pillar(x + side * .34, y + 1.08, z, .08, .24, p.shade);
      }
      flower(0, -.26, 0xdf8a84);
    } else {
      // Work/request: a lantern on a pair of stepping stones.
      for (const side of [-1, 1]) c(side * .4, .18, 0, .42, .32, .72, p.shade);
      pillar(x, y + .83, z, .14, 1.25, p.rail, .72);
      c(0, 1.42, 0, .52, .42, .52, p.gold, true);
      c(0, 1.42, .27, .3, .18, .025, p.white, true);
      flower(.5, -.18, 0x548e64);
    }
  }

  function orbitalBeacon(kind, x, y, z, index) {
    const c = (dx, dy, dz, w, h, d, color, lit = false) => box(x + dx, y + dy, z + dz, w, h, d, color, null, lit);
    c(0, .035, 0, 1.78, .07, 1.08, p.dark);
    // All orbital beacons use a common bright docking edge, but each has a
    // different silhouette so the route reads as six playable destinations.
    c(0, .09, .48, 1.56, .08, .06, p.gold, true);
    if (kind === "travel") {
      ring(x, y + .88, z, .68, .09, p.mint, [Math.PI / 2, 0, 0]);
      ring(x, y + .88, z, .46, .025, p.white, [Math.PI / 2, 0, 0]);
      pillar(x, y + .54, z, .12, .84, p.rail, .7);
      c(0, .88, 0, .2, .2, .2, p.gold, true);
    } else if (kind === "archive") {
      for (let i = 0; i < 3; i++) {
        c(-.46 + i * .46, .48, 0, .34, .84, .58, p.rail);
        c(-.46 + i * .46, .55, .31, .22, .16, .025, i % 2 ? p.gold : p.mint, true);
      }
      c(0, .98, 0, 1.35, .1, .7, p.light);
    } else if (kind === "provider" || kind === "usage") {
      // Paired rocket gantries, with a glowing status strip on each nose.
      for (const side of [-1, 1]) {
        c(side * .38, .6, 0, .4, 1.05, .5, p.shade);
        c(side * .38, .9, .27, .26, .26, .03, side < 0 ? p.mint : p.gold, true);
        pillar(x + side * .38, y + 1.24, z, .08, .28, p.stone, .7);
      }
      c(0, 1.37, 0, 1.24, .1, .72, p.rail);
    } else {
      // A compact rocket-turret / work beacon, angled like a launch console.
      c(-.28, .4, 0, .54, .72, .58, p.rail);
      c(.28, .55, 0, .34, 1.04, .42, p.shade);
      c(.28, 1.12, 0, .28, .28, .28, p.gold, true);
      ring(x + .28, y + 1.15, z, .34, .045, p.mint, [0, Math.PI / 2, 0]);
    }
    // Small orbital debris makes the platform feel suspended, not tiled.
    if (index % 2 === 0) ball(x - .78, y - .1, z - .35, .16, .12, .16, p.rail);
  }

  function floatingIsland(x, y, z, w, d, index) {
    deck(x, y, z, w, d, p.light, [{ labelX: x + .47, labelZ: z - .76 }]);
    if (orbital) {
      // Faceted asteroid underside and industrial trim, with a sharp landing edge.
      ball(x, y - .99, z, w * .56, .92, d * .52, p.stone);
      box(x, y - .114, z, w, .22, d, p.light);
      box(x, y - .25, z, w - .12, .08, d - .12, p.rail);
      box(x, y - .34, z, w - .26, .1, d - .25, p.shade);
      // Recessed deck and corner lamps make the collision plane legible
      // before landing, without changing its height or playable span.
      box(x, y - .285, z, w - .52, .035, d - .5, p.dark);
      for (const side of [-1, 1]) {
        box(x + side * (w / 2 - .27), y - .02, z - d / 2 + .2, .12, .05, .2, p.mint, null, true);
        box(x + side * (w / 2 - .27), y - .02, z + d / 2 - .2, .12, .05, .2, p.gold, null, true);
      }
      box(x, y - .325, z + d / 2 - .055, w * .72, .07, .05, p.gold, null, true);
      ring(x, y - .83, z, .72 + .08 * (index % 2), .035, p.mint, [Math.PI / 2, 0, 0]);
    } else {
      // Warm soil, soft faceted underside, grass rim and a few flowers.
      ball(x, y - .94, z, w * .55, .88, d * .5, p.shade);
      box(x, y - .114, z, w, .22, d, p.light);
      box(x, y - .24, z, w - .12, .08, d - .13, 0x6f9c61);
      // A warm inset separates the deck from the cream top and gives the
      // avatar a readable contact shadow on bright Studio islands.
      box(x, y - .285, z, w - .5, .035, d - .48, p.white);
      box(x, y - .305, z + d / 2 - .055, w * .72, .07, .05, p.mint);
      box(x, y - .323, z - d / 2 + .07, w * .56, .035, .045, p.gold, null, true);
      for (const side of [-1, 1]) {
        const fx = x - w / 2 + .5 + (index % 2) * .25;
        const fz = z + side * (d / 2 - .5);
        pillar(fx, y + .16, fz, .025, .32, 0x487c5b, .8);
        ball(fx, y + .38, fz, .11, .11, .11, side < 0 ? 0xdf8a84 : 0x78a568);
      }
    }
  }

  for (const [i, place] of destinations.entries()) {
    const x = i * 4.4, y = [0, .56, 1.18, .97, .3, .67][i % 6];
    const z = deep ? [0, -1.65, -3.3, -1.2, .75, 2.4, .65, -1.1][i % 8] : 0;
    const w = i === 0 ? 3.55 : 3.18;
    const d = deep ? 3.8 : 3;
    // The top face is the exact collision plane. Props are on the back
    // edge so the entire central lane remains clear in the side view.
    const cz = z - .45, px = x + .47, pz = z - 1.21;
    floatingIsland(x, y, cz, w, d, i);
    for (const side of [-1, 1]) {
      box(x + side * (w / 2 - .2), y + .006, z, .11, .012, 1.66, p.mint);
      // Directional edge lights frame the safe landing width while keeping
      // the centre clear for the avatar and its destination prop.
      box(x + side * (w / 2 - .2), y + .018, cz - d / 2 + .22, .1, .025, .34,
        orbital ? p.gold : p.mint, null, true);
      if (!orbital) {
        const root = x + side * .92;
        const edge = cz + d / 2 - .1;
        for (let k = 0; k < 5; k++) {
          const bottom = y - .35 - k * .185;
          const sway = Math.sin(k * 1.25 + i) * .095;
          ball(root + sway, bottom, edge, .15 - k * .017, .18, .13, k % 2 ? 0x75a845 : 0x41856a);
        }
        for (let k = 0; k < 4; k++) ball(root + (k - 1.5) * .26, y - .23, edge, .26, .165, .24, 0x88b255);
      }
    }
    if (orbital) {
      pillar(x, y - .94, cz, .73, .48, p.rail, 1.4);
      pillar(x, y - 1.22, cz, .65, .14, p.mint);
    }
    (orbital ? orbitalBeacon : studioBeacon)(place.kind, px, y, pz, i);
    solids.push({ minX: px - 1.05, maxX: px + 1.05, minZ: pz - .56, maxZ: pz + .56, minY: y, maxY: y + 2.18 });
    surfaces.push({ minX: x - w / 2, maxX: x + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, y });
    anchors.push({ id: place.id, x: x - .52, y, z, yaw: Math.PI / 2, labelX: px, labelY: y + 2.54, labelZ: pz });
  }
  const root = finish();
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthWrite: false, depthTest: false, uniforms: { night: { value: orbital ? 1 : 0 } },
    vertexShader: `varying vec2 uvSky;
      void main() { uvSky = uv; gl_Position = vec4(position.xy, 1., 1.); }`,
    fragmentShader: `uniform float night; varying vec2 uvSky;
      void main() {
        float h = smoothstep(.18, 1., uvSky.y);
        vec3 blue = mix(vec3(1.,.862,.69),vec3(.32,.74,.93),h);
        vec3 space = mix(vec3(.16,.115,.32), vec3(.036,.052,.14), h);
        float glow = exp(-3.75*length(uvSky-vec2(.84,.77)));
        // Broad horizon veils keep Studio airy and give Orbital a cinematic
        // magenta falloff without a texture or extra render pass.
        float horizon=uvSky.y-.28;
        float horizonGlow = exp(-18.*horizon*horizon);
        vec3 studioAtmosphere = vec3(.20,.30,.26) * horizonGlow;
        vec3 orbitalAtmosphere = vec3(.26,.08,.19) * horizonGlow;
        vec3 colour = mix(blue + studioAtmosphere,
          space + orbitalAtmosphere + vec3(.35,.135,.081)*glow, night);
        // One subpixel-safe pinprick per occupied cell replaces hundreds of
        // cube meshes. Work in buffer pixels so portrait stars stay round.
        if(night>.5){
          vec2 cell=gl_FragCoord.xy/24.;
          vec3 key=fract(floor(cell).xyx*vec3(.1031,.103,.0973));
          key+=dot(key,key.yzx+33.33);
          vec3 seed=fract((key.xxy+key.yzz)*key.zyx);
          vec2 d=24.*(fract(cell)-.15-.7*seed.xy);
          float star=1.-smoothstep(0.,.94+seed.z*seed.z,length(d));
          colour+=star*vec3(.83,.87,1.)*smoothstep(.42,.94,seed.z);
        }
        gl_FragColor = vec4(colour,1.);
      }`,
  }));
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  root.add(sky);
  return { root, surfaces, solids, spawn: { ...anchors[0] }, anchors, fallY: -4.5 };
}
