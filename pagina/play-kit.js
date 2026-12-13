import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// All scenery is fixed. Bake transforms and face colours once per route, so
// the skyline, the furniture and the landscape cost two draws together.
export function scenery(theme) {
  const orbital = theme === "orbital";
  const p = orbital ? {
    stone: 0x3d557c, light: 0xb4cfe3, shade: 0x202b4d, roof: 0x594999, glass: 0x27446a,
    dark: 0x171e36, rail: 0x8293bd, mint: 0x75e0ed, gold: 0xffb856, white: 0xeafaff,
  } : {
    stone: 0xe5caab, light: 0xf9e5c7, shade: 0x97674a, roof: 0xcc644d, glass: 0x488b93,
    dark: 0x354453, rail: 0x537974, mint: 0x4ca599, gold: 0xf2ae46, white: 0xfff8e5,
  };
  const batches = [[], []];
  const cube = new THREE.BoxGeometry(), rock = new THREE.IcosahedronGeometry(1, 0);
  const matrix = new THREE.Matrix4(), colour = new THREE.Color();
  function part(source, color, x, y, z, w, h, d, rotation, lit = false) {
    matrix.makeRotationFromEuler(new THREE.Euler(...(rotation ?? [0, 0, 0])));
    matrix.scale(new THREE.Vector3(w, h, d)).setPosition(x, y, z);
    const g = source.index ? source.toNonIndexed() : source.clone();
    g.applyMatrix4(matrix);
    g.deleteAttribute("uv");
    const rgb = new Float32Array(g.attributes.position.count * 3);
    colour.setHex(color);
    for (let i = 0; i < rgb.length; i += 3) colour.toArray(rgb, i);
    g.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    batches[Number(lit)].push(g);
    return g;
  }
  // Bake ambient occlusion into a shallow floor grid. The lamps and
  // shadow pools travel with the geometry and need no shadow-map pass.
  function deck(x, y, z, width, depth, color, stops) {
    const floor = new THREE.PlaneGeometry(width, depth, Math.ceil(width * 2), Math.ceil(depth * 2));
    const g = part(floor, color, x, y, z, 1, 1, 1, [-Math.PI / 2, 0, 0]);
    const { position, color: colors } = g.attributes;
    for (let i = 0; i < position.count; i++) {
      const px = position.getX(i), pz = position.getZ(i);
      const u = 2 * (px - x) / width, v = 2 * (pz - z) / depth;
      const edge = Math.max(u * u, v * v);
      let light = 1 - .24 * edge * edge;
      for (const stop of stops) {
        const dx = px - stop.labelX + .19, dz = pz - stop.labelZ - .13;
        const radius = dx * dx * .68 + dz * dz * 1.7;
        if (radius < 6) light *= 1 - .62 * Math.exp(-radius);
      }
      const spill = orbital ? Math.pow(Math.abs(u), 6) * .1 : 0;
      colors.setXYZ(i, colors.getX(i) * light, colors.getY(i) * light + spill, colors.getZ(i) * light + spill);
    }
  }
  function box(x, y, z, w, h, d, c, rot, lit) { part(cube, c, x, y, z, w, h, d, rot, lit); }
  function ball(x, y, z, w, h, d, c) { part(rock, c, x, y, z, w, h, d); }
  function pillar(x, y, z, r, h, color, top = 1, segments = 8) {
    part(new THREE.CylinderGeometry(top, 1, 1, segments, 1, false), color, x, y, z, r, h, r);
  }
  function ring(x, y, z, radius, tube, color, rot = [0, 0, 0]) {
    part(new THREE.TorusGeometry(radius, tube, 6, 32), color, x, y, z, 1, 1, 1, rot, true);
  }
  function finish() {
    const root = new THREE.Group();
    for (const [i, batch] of batches.entries()) {
      if (!batch.length) continue;
      const Material = i ? THREE.MeshBasicMaterial : THREE.MeshLambertMaterial;
      root.add(new THREE.Mesh(mergeGeometries(batch), new Material({ vertexColors: true })));
    }
    return root;
  }
  function tree(x, y, z, s, index) {
    const c = [0x548e64, 0x78a568, 0xdf8a84, 0x458778][index % 4];
    pillar(x, y + s, z, s * .18, 2 * s, 0x77513e, .65);
    ball(x, y + 2.3 * s, z, 1.2 * s, 1.58 * s, 1.2 * s, c);
    ball(x + .67 * s, y + 1.94 * s, z + .23 * s, .72 * s, .92 * s, .77 * s, c);
  }
  function backdrop(width, center, base) {
    if (orbital) {
      // A ringed planet and an uneven star field give the open station a horizon.
      const x = center + 7;
      part(new THREE.IcosahedronGeometry(1, 2), 0x9983df, x, base + 10, -41, 7, 7, 7);
      ring(x, base + 10, -41, 10, .32, 0xffc591, [1.25, .24, -.3]);
      ring(x, base + 10, -41, 11, .075, 0xbca4ff, [1.25, .24, -.3]);
      for (let i = 0; i < 650; i++) {
        const t = 2.4 * i, r = i % 13 ? .078 : .145;
        box(center + 61 * Math.sin(t), 32 * Math.sin(9.21 * i), 61 * Math.cos(t), r, r, r, i % 5 ? 0x8b9fc9 : 0xfff7d5, null, true);
      }
      for (let i = -4; i < 5; i++) {
        const x = center + 9 * i;
        box(x, base - 5, -21, 8.98, .5, 3.5, p.shade);
        box(x, base - 4.69, -19.42, 8.9, .08, .1, p.mint, null, true);
        pillar(x, base - 5.5, -21, 1.85, 6 + 3 * Math.cos(i * 2), p.stone, .72);
        box(x, base - 2.9 + 1.5 * Math.cos(i * 2), -20, 1.85, .21, .4, p.gold, null, true);
      }
    } else {
      box(center, base - 1, 0, 150, 1.8, 135, 0x85b899);
      for (let i = 0; i < 26; i++) {
        const t = i * Math.PI / 13;
        ball(center + 52 * Math.cos(t), base - 2.5, 45 * Math.sin(t), 13, 10 + 6 * Math.sin(i * 3.54), 15, i % 2 ? 0x7db4ac : 0x6eabab);
      }
      for (let i = -5; i <= 5; i++) {
        const x = center + i * 7, z = -23 - (i % 3) * 2, h = 5 + 2.65 * Math.sin(i * 8);
        box(x, base + h / 2, z, 6.5, h, 5, i % 2 ? p.light : 0xe3a17b);
        box(x, base + h, z, 6.9, .45, 5.5, p.roof);
        for (let j = 1; j < h - .25; j += 1.6) box(x, base + j, z + 2.5, 5.95, .86, .1, p.glass);
      }
      for (let i = 0; i < 30; i++) tree(center - width / 2 - 8 + i * (width + 16) / 29, base, -14 - 1.75 * Math.sin(i * 3.6), 1.25 + .45 * Math.cos(i * 2.4), i);
    }
  }
  function landmark(kind, x, y, z) {
    const b = (dx, dy, dz, w, h, d, c, lit = false) => box(x + dx, y + dy, z + dz, w, h, d, c, null, lit);
    b(0, .025, 0, 2.1, .05, 1.12, p.dark);
    if (kind === "travel") {
      if (orbital) {
        for (const side of [-1, 1]) {
          b(.83 * side, .67, 0, .18, 1.3, .38, p.light);
          b(.83 * side, 1.32, 0, .19, .16, .39, p.gold, true);
        }
        ring(x, y + 1.32, z, .82, .105, p.mint);
        ring(x, y + 1.32, z, .59, .022, p.white);
        part(new THREE.OctahedronGeometry(), p.gold, x, y + 1.32, z, .26, .43, .26);
      } else {
        b(0, .98, 0, 1.48, 1.95, .46, p.rail);
        b(0, 1.16, .24, 1.27, 1.17, .07, p.white);
        b(0, 1.12, .288, 1.05, .065, .028, p.roof);
        for (const [i, h] of [[-.42, .4], [0, -.3], [.42, .26]]) {
          b(i, 1.12 + h / 2, .292, .065, Math.abs(h), .025, p.roof);
          b(i, 1.12 + h, .314, .14, .14, .04, p.dark);
        }
        b(0, 2, 0, 1.91, .19, .89, p.gold);
        b(0, 2.13, 0, 1.7, .1, .78, p.roof);
      }
      return;
    }
    if (kind === "archive") {
      for (const side of [-1, 1]) {
        b(.45 * side, .94, 0, .89, 1.8, .75, p.dark);
        for (let i = 0; i < 4; i++) {
          b(.45 * side, .28 + i * .43, .4, .8, .37, .1, i % 2 ? p.rail : p.shade);
          b(.45 * side, .3 + i * .43, .47, .29, .08, .05, p.white);
        }
      }
    } else if (kind === "provider" || kind === "usage") {
      for (const side of [-1, 1]) {
        b(side * .44, 1, 0, .83, 1.95, .85, p.dark);
        b(side * .44, 2, 0, .85, .11, .87, p.rail);
        for (let i = 0; i < 6; i++) {
          b(side * .44, .24 + i * .29, .436, .71, .22, .045, p.glass);
          b(side * .44 + .23, .24 + i * .29, .47, .097, .054, .03, i % 3 ? p.mint : p.gold, true);
        }
      }
    } else {
      for (const side of [-1, 1]) b(.78 * side, .48, 0, .13, .9, .82, p.rail);
      b(0, .94, 0, 2.1, .14, 1, orbital ? p.light : 0xbd794e);
      b(-.18, 1.23, -.19, .16, .49, .15, p.dark);
      b(-.18, 1.59, -.17, 1.31, .83, .13, p.dark);
      b(-.18, 1.59, -.094, 1.18, .69, .026, p.glass);
      for (let i = 0; i < 4; i++) b(-.33 + .05 * (i % 2), 1.79 - i * .13, -.07, .69 - .09 * (i % 3), .045, .02, i === 1 ? p.gold : p.white, true);
      b(-.18, 1.04, .27, .99, .055, .32, p.dark);
      pillar(x + .75, y + 1.16, z, .135, .3, p.gold);
    }
  }
  return { p, orbital, part, box, deck, pillar, ring, ball, tree, backdrop, landmark, finish };
}
