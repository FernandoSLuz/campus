import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Procedural interceptor, batched into two shaded meshes and one exhaust
// pass. No texture lookups or per-frame geometry allocations are required.
export function createShip({ theme = "orbital" } = {}) {
  const warm = theme === "studio";
  const paint = warm ? 0xd9472f : 0x2e56d5;
  const hull = warm ? 0xffe0bd : 0xdbe9ff;
  const mid = warm ? 0xd7a78e : 0x8196bd;
  const shadow = warm ? 0x352a37 : 0x182744;
  const frame = warm ? 0x241a25 : 0x111b32;
  const glass = warm ? 0x5b2f35 : 0x07577b;
  const trim = warm ? 0xffb52e : 0x20e5ff;
  const root = new THREE.Group(), bank = new THREE.Group();
  root.add(bank);
  const batches = [[], []], color = new THREE.Color();

  function coat(geometry, hex, lit = false) {
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    part.deleteAttribute("uv");
    part.computeVertexNormals();
    const rgb = new Float32Array(part.attributes.position.count * 3);
    color.setHex(hex);
    for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
    part.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    batches[Number(lit)].push(part);
  }
  // z runs nose to tail. Eight-sided lofts keep a deliberate hard-surface
  // silhouette that remains legible from the top-rear 50 degree camera.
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
        if (w || h) vertices.push(...previous[i], ...slice[i], ...slice[j]);
        vertices.push(...previous[i], ...slice[j], ...previous[j]);
      }
      previous = slice;
    }
    coat(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3)), hex, lit);
  }

  loft([[-1.82, 0, .02, .015, .012], [-1.42, 0, .045, .20, .11], [-.78, 0, .06, .34, .22],
    [.02, 0, .055, .43, .28], [.62, 0, .035, .34, .22], [.96, 0, .02, .22, .15], [1.08, 0, .01, 0, 0]], hull);
  loft([[-1.25, 0, .13, .02, .015], [-.82, 0, .20, .24, .16], [-.32, 0, .27, .29, .18], [.18, 0, .18, .23, .075]], frame);
  loft([[-1.08, 0, .22, .008, .008], [-.76, 0, .30, .20, .15], [-.27, 0, .32, .245, .17], [.00, 0, .27, .19, .11]], glass, true);
  loft([[-.94, -.06, .37, .02, .01], [-.68, -.08, .47, .045, .012], [-.25, -.08, .49, .035, .012]], warm ? 0xffc0a2 : 0xaaf8ff, true);
  loft([[-.72, .04, .47, .012, .008], [-.23, .04, .48, .012, .008]], trim, true);

  for (const side of [-1, 1]) {
    loft([[-.92, .18 * side, -.01, .025, .02], [-.20, .54 * side, -.02, .35, .11], [.47, .91 * side, .01, .72, .12], [.82, 1.37 * side, .05, .29, .07], [.94, 1.63 * side, .06, 0, 0]], hull);
    loft([[-.27, .63 * side, .07, .04, .014], [.42, 1.08 * side, .08, .28, .032], [.79, 1.47 * side, .12, .10, .022]], paint);
    loft([[.28, 1.22 * side, .025, .035, .025], [.72, 1.50 * side, .11, .12, .17], [.98, 1.61 * side, .28, .018, .08]], paint);
    loft([[.48, 1.36 * side, .25, .02, .018], [.84, 1.57 * side, .36, .04, .04]], trim, true);
    const x = side * .57;
    loft([[-.68, x, .02, .025, .02], [-.34, x, .08, .18, .19], [.46, x, .06, .255, .255], [.91, x, .035, .205, .18]], shadow);
    loft([[-.55, x, .045, .026, .02], [-.20, x, .13, .20, .18], [.43, x, .12, .24, .23], [.68, x, .10, .22, .18]], mid);
    loft([[.63, x, .03, .22, .20], [.85, x, .03, .225, .20], [.99, x, .03, .19, .16], [1.06, x, .03, 0, 0]], frame);
    loft([[.99, x, .03, .16, .135], [1.055, x, .03, .145, .12], [1.08, x, .03, 0, 0]], trim, true);
    coat(new THREE.BoxGeometry(.14, .018, .035).translate(x, .245, .58), frame);
    coat(new THREE.BoxGeometry(.08, .014, .025).translate(x, .275, .70), trim, true);
    // Reinforced engine cowlings and luminous navigation strips.
    for (let k = 0; k < 4; k++) {
      coat(new THREE.BoxGeometry(.19, .021, .038).translate(x, .347 - k * .008, .38 + k * .066), frame);
    }
    loft([[.12, side * .887, .118, .022, .012], [.67, side * 1.354, .151, .023, .011]], trim, true);
    loft([[-.55, side * .389, .127, .022, .012], [.29, side * .344, .22, .042, .022]], hull);
  }

  // Both engine plumes share a single draw. Shading the exhaust in local
  // coordinates gives soft edges and a hot centre without a bloom buffer.
  const jets = new THREE.Mesh(mergeGeometries([-.57, .57].map((x) =>
    new THREE.PlaneGeometry(.99, 1).rotateX(-Math.PI / 2).translate(x, .03, .5))),
    new THREE.ShaderMaterial({
      uniforms: { intensity: { value: 0 }, tint: { value: new THREE.Color(trim).convertLinearToSRGB() } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 nozzle;
        void main(){
          nozzle=vec2(uv.x-.5,1.-uv.y);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `varying vec2 nozzle;
        uniform vec3 tint;
        uniform float intensity;
        void main(){
          float t=nozzle.y, u=abs(nozzle.x);
          float r=u/(.12+.042*intensity-.093*t);
          float core=exp(-r*r*1.8-t*3.6);
          float falloff=1.-smoothstep(.31,1.,t);
          float glare=exp(-u*u*20.-t*4.)+.6*exp(-r*r*.39-t*2.5);
          vec3 fire=tint*(glare*.65+core)+vec3(.89,.97,1.)*core;
          gl_FragColor=vec4(fire,falloff*(.79+.21*intensity));
        }`,
    }));
  jets.position.z = .982;
  bank.add(jets);

  loft([[-.10, 0, -.20, .16, .045], [.54, 0, -.17, .13, .06], [.92, 0, -.08, .07, .04]], shadow);
  for (let i = 0; i < 3; i++) coat(new THREE.BoxGeometry(.24 - i * .035, .018, .045).translate(0, .40 - i * .015, .20 + i * .105), frame);
  // Specular strips respond to the ship's bank. A directional reflection
  // field keeps the canopy and metal legible without a cubemap or extra pass.
  const skin = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, vertexColors: true,
    uniforms: { accent: { value: new THREE.Color(trim) } },
    vertexShader: `varying vec3 n, sight, paint, local;
      void main(){
        local=position;
        paint=color;
        n=mat3(modelMatrix)*normal;
        vec4 world=modelMatrix*vec4(position,1.);
        sight=isOrthographic?vec3(0.,.7784,.6272):cameraPosition-world.xyz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `varying vec3 n, sight, paint, local;
      uniform vec3 accent;
      void main(){
        vec3 normal=normalize(n)*(gl_FrontFacing?1.:-1.);
        vec3 eye=normalize(sight);
        vec3 key=vec3(-.696,.582,-.42);
        vec3 bounce=reflect(-eye,normal);
        float facing=clamp(dot(normal,eye),0.,1.);
        float fresnel=pow(1.-facing,3.);
        float sun=max(0.,dot(normal,key));
        float spec=max(0.,dot(key,bounce));
        float panel=smoothstep(-.2,.83,bounce.y-.32*bounce.x);
        float strip=exp(-15.*abs(bounce.y+.22*bounce.x-.42));
        float seam=abs(fract((local.z-.3*abs(local.x))*2.25)-.5);
        float joint=1.-smoothstep(.0,max(.018,fwidth(seam)),seam);
        vec3 base=paint*(.14+sun*.9)*(.95-.3*joint);
        vec3 light=vec3(.61,.78,1.)*(.17*panel+.21*strip+.55*fresnel);
        light+=vec3(1.,.87,.72)*(1.35*pow(spec,36.)+.44*pow(spec,8.));
        #ifdef GLAZED
          base=paint*(.4+1.75*panel);
          base+=accent*.06;
          light*=1.18;
        #endif
        gl_FragColor=vec4(base+light,1.);
        #include <colorspace_fragment>
      }`,
  });
  const canopy = skin.clone();
  canopy.defines = { GLAZED: 1 };
  batches.forEach((batch, i) => bank.add(new THREE.Mesh(mergeGeometries(batch), i ? canopy : skin)));

  function animate({ time, throttle, turn, boost }) {
    bank.rotation.z = -.34 * turn;
    bank.rotation.x = -.08 * throttle;
    const pulse = .94 + .06 * Math.sin(time * 22);
    jets.scale.z = .85 + throttle * (boost ? 1.91 : 1.32) * pulse;
    jets.material.uniforms.intensity.value = throttle;
  }
  return { root, animate };
}
