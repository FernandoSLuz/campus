import * as THREE from "three";

// An offline, linear-radiance panorama. The same direction drives both the
// specular solar disc and the light that casts shadows. Regenerate on context
// restoration instead of keeping a second copy of the prefiltered image.
export function radianceMap(theme, mode, sun, width = 256) {
  const space = mode === "flight", night = theme === "orbital" || space;
  const height = width / 2, data = new Uint16Array(width * height * 4);
  const sky = new THREE.Color(night ? 0x263c71 : 0x71b6ed);
  const horizon = new THREE.Color(night ? 0x627eca : 0xffe1b6);
  const ground = new THREE.Color(night ? 0x1d2a47 : 0xa17c64);
  const panel = new THREE.Color(night ? 0x8eeaff : 0xfff3d0);
  const glow = new THREE.Color(night ? 0xff9860 : 0xffae53);
  const light = new THREE.Color(night ? 0xe0edff : 0xffddb1);
  const rgb = new THREE.Color(), ray = new THREE.Vector3();
  const add = (color, amount) => {
    rgb.r += color.r * amount;
    rgb.g += color.g * amount;
    rgb.b += color.b * amount;
  };
  const encode = THREE.DataUtils.toHalfFloat;
  for (let row = 0, i = 0; row < height; row++) {
    const latitude = Math.PI * ((row + .5) / height - .5);
    const y = Math.sin(latitude), r = Math.cos(latitude);
    for (let x = 0; x < width; x++) {
      const a = 2 * Math.PI * ((x + .5) / width - .5);
      ray.set(r * Math.cos(a), y, r * Math.sin(a));
      const facing = Math.max(0, ray.dot(sun));
      rgb.copy(horizon).lerp(y > 0 ? sky : ground, Math.min(1, Math.sqrt(Math.abs(y)) * 1.38));
      rgb.multiplyScalar(y > 0 ? 1.17 : .55);
      if (space) {
        // A blue planet below the ship with a sunlit atmospheric limb.
        const limb = y + .27 + .29 * ray.z;
        rgb.multiplyScalar(.24);
        if (limb < 0) add(panel, .14 + .22 * facing);
        add(panel, 2.9 * Math.exp(-Math.abs(limb) * 37));
      } else {
        // Skyline and glazed clerestories reflect as irregular verticals.
        const bay = (a / Math.PI + 1) * 14;
        const roof = .13 + .084 * Math.cos(Math.floor(bay) * 4.8);
        if (y > -.07 && y < roof) {
          rgb.multiplyScalar(.34);
          if (bay % 1 < .82 && y > -.024 && y < roof - .04) {
            add(bay % 3 < 1 ? glow : panel, night ? 1.95 : .54);
          }
        }
        if (y > .32 && y < .62 && Math.cos(4 * a + .4) > .68)
          add(panel, night ? 3.4 : 1.58);
      }
      add(glow, Math.pow(Math.max(0, -ray.x * sun.x - ray.z * sun.z + y * sun.y), 24) * (night ? 3.5 : .72));
      add(light, 1.8 * facing ** 24 + 55 * facing ** 1250);
      data[i++] = encode(rgb.r);
      data[i++] = encode(rgb.g);
      data[i++] = encode(rgb.b);
      data[i++] = encode(1);
    }
  }
  const map = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  map.mapping = THREE.EquirectangularReflectionMapping;
  map.colorSpace = THREE.LinearSRGBColorSpace;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.wrapS = THREE.RepeatWrapping;
  map.needsUpdate = true;
  return map;
}
