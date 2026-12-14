import * as THREE from "three";

// Reuse primitive topology across the entire atlas. One indexed buffer for
// hulls and one for luminous trim, including the thin orbital paths. Avoid
// temporarily allocating an unindexed geometry for every panel or asteroid.
export function scenery() {
  const batches = [[], []], shapes = new Map();
  const cube = new THREE.BoxGeometry(), rock = new THREE.IcosahedronGeometry(1, 0);
  function shape(key, create) {
    if (!shapes.has(key)) shapes.set(key, create());
    return shapes.get(key);
  }
  function part(source, color, x, y, z, w, h, d, rotation, lit = false) {
    batches[Number(lit)].push({ source, color, x, y, z, w, h, d, rotation });
  }
  function box(x, y, z, w, h, d, c, rot, lit) { part(cube, c, x, y, z, w, h, d, rot, lit); }
  function ball(x, y, z, w, h, d, c) { part(rock, c, x, y, z, w, h, d); }
  function pillar(x, y, z, r, h, color, top = 1, segments = 8) {
    const column = shape(`pillar/${top}/${segments}`, () => new THREE.CylinderGeometry(top, 1, 1, segments));
    part(column, color, x, y, z, r, h, r);
  }
  function ring(x, y, z, radius, tube, color, rot) {
    const rim = shape(`ring/${radius}/${tube}`, () => new THREE.TorusGeometry(radius, tube, 4, 24));
    part(rim, color, x, y, z, 1, 1, 1, rot, true);
  }
  function band(x, y, z, radius, thickness, color) {
    const path = shape(`band/${radius}/${thickness}`, () =>
      new THREE.RingGeometry(radius, radius + thickness, radius > 4 ? 100 : 56).rotateX(-Math.PI / 2));
    part(path, color, x, y, z, 1, 1, 1, null, true);
  }
  function finish() {
    const root = new THREE.Group();
    const matrix = new THREE.Matrix4(), normal = new THREE.Matrix3(), angle = new THREE.Euler();
    const v = new THREE.Vector3(), rgb = new THREE.Color();
    for (const [lit, batch] of batches.entries()) {
      if (!batch.length) continue;
      let count = 0, faces = 0;
      for (const { source } of batch) {
        count += source.attributes.position.count;
        faces += source.index?.count ?? source.attributes.position.count;
      }
      const xyz = new Float32Array(count * 3), colours = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
      const normals = lit ? null : new Float32Array(xyz.length);
      const indices = count > 65535 ? new Uint32Array(faces) : new Uint16Array(faces);
      let base = 0, face = 0;
      for (const { source, color, x, y, z, w, h, d, rotation } of batch) {
        const pos = source.attributes.position, n = source.attributes.normal;
        if (rotation) matrix.makeRotationFromEuler(angle.set(...rotation));
        else matrix.identity();
        matrix.scale(v.set(w, h, d)).setPosition(x, y, z);
        if (normals) normal.getNormalMatrix(matrix);
        rgb.setHex(color?.hex ?? color);
        for (let i = 0; i < pos.count; i++) {
          const index = (base + i) * 3;
          v.fromBufferAttribute(pos, i).applyMatrix4(matrix).toArray(xyz, index);
          if (normals) v.fromBufferAttribute(n, i).applyNormalMatrix(normal).toArray(normals, index);
          rgb.toArray(colours.array, index);
        }
        const attr = source.index;
        for (let j = 0; j < (attr?.count ?? pos.count); j++) indices[face++] = base + (attr ? attr.getX(j) : j);
        color?.ranges?.push({ attribute: colours, start: base, count: pos.count });
        base += pos.count;
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(xyz, 3));
      geometry.setAttribute("color", colours);
      if (normals) geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
      geometry.setIndex(new THREE.BufferAttribute(indices, 1));
      const material = lit ? new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
        : new THREE.MeshLambertMaterial({ vertexColors: true });
      root.add(new THREE.Mesh(geometry, material));
    }
    return root;
  }
  return { box, ball, pillar, ring, band, finish };
}
