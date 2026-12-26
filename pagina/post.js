import * as THREE from "three";

// One jittered scene sample per input frame. Never run a second animation
// clock, move the camera's aim or carry a jittered pose over into the HUD.
const sequence = [[0,-1/6],[-1/4,1/6],[1/4,-7/18],[-3/8,-1/18],
  [1/8,5/18],[-1/8,-5/18],[3/8,1/18],[-7/16,7/18]];

const vertexShader = `
  varying vec2 uv0;
  void main() {
    uv0 = position.xy * .5 + .5;
    gl_Position = vec4(position.xy, 0., 1.);
  }`;

const header = `
  varying vec2 uv0;
  uniform sampler2D frame, zBuffer;
  uniform vec2 pixel;
  uniform vec2 rangeZ;
  uniform bool ortho;
  float distanceAt(float z) {
    return ortho ? mix(rangeZ.x,rangeZ.y,z) :
      rangeZ.x * rangeZ.y / (rangeZ.y - z * (rangeZ.y - rangeZ.x));
  }
  vec3 sampleAt(vec2 delta) { return texture2D(frame, uv0 + delta * pixel).rgb; }
`;

// Reproject the current depth into the last frame. History alpha stores
// linear camera distance, avoiding unstable tests on non-linear far depths.
// The opaque subject tags its pixels in the scene alpha channel so a ship
// moving with the chase camera does not blur like the scenery behind it.
const temporal = header + `
  uniform sampler2D history;
  uniform mat4 reprojection, subjectReprojection;
  uniform float shutter;
  uniform vec2 jitterDelta;
  uniform bool valid, cockpit;
  void main() {
    float z = texture2D(zBuffer, uv0).r;
    vec4 sceneColor = texture2D(frame, uv0);
    vec3 color = sceneColor.rgb;
    float depth = distanceAt(z);
    vec4 ndc = vec4(uv0 * 2. - 1., z * 2. - 1., 1.);
    vec4 prev = (sceneColor.a < .5 ? subjectReprojection : reprojection) * ndc;
    vec3 old = prev.xyz / max(1e-6, prev.w) * .5 + .5;
    if (valid && prev.w > 0. && all(greaterThan(old, vec3(0.))) &&
        all(lessThanEqual(old, vec3(1.))) && !(cockpit && depth < 1.8)) {
      vec4 past = texture2D(history, old.xy);
      float expected = distanceAt(old.z);
      vec2 velocity = (uv0 - old.xy - jitterDelta) / pixel;
      float speed = length(velocity);
      if (abs(past.a - expected) < max(.032, .008 * expected)) {
        vec3 a = sampleAt(vec2(1,0)), b = sampleAt(vec2(-1,0));
        vec3 c = sampleAt(vec2(0,1)), d = sampleAt(vec2(0,-1));
        vec3 lo = min(color, min(min(a,b),min(c,d)));
        vec3 hi = max(color, max(max(a,b),max(c,d)));
        vec3 previous = clamp(past.rgb, lo, hi);
        float change = length(previous-color) / (.35 + length(color));
        color = mix(color,previous,.82 / (1. + .045 * speed + change));
      }
      // Shutter in seconds / time between rendered frames. Reject taps
      // across silhouettes and cap the streak during fast turns.
      if (shutter * speed > .85 && speed < 95. && z < 1.) {
        vec2 stepUV = velocity * pixel * min(shutter, 7. / speed) * .25;
        vec3 total = color * 2.;
        float weight = 2.;
        for (int i = -2; i <= 2; i++) {
          if (i == 0) continue;
          vec2 uv = uv0 + stepUV * float(i);
          float dz = abs(distanceAt(texture2D(zBuffer,uv).r) - depth);
          float w = 1. - smoothstep(.01, .07, dz / max(depth,.1));
          total += texture2D(frame,uv).rgb * w;
          weight += w;
        }
        color = total / weight;
      }
    }
    gl_FragColor = vec4(color,depth);
  }`;

const bloom = header + `
  vec3 bright(vec2 off) {
    vec3 c = sampleAt(off);
    float peak = max(max(c.r,c.g),c.b);
    return min(c,vec3(6.)) * smoothstep(.72,1.65,peak);
  }
  void main() {
    vec3 glow = bright(vec2(-1,-1)) + bright(vec2(1,-1)) +
                bright(vec2(-1,1)) + bright(vec2(1,1));
    gl_FragColor = vec4(glow * .25,1.);
  }`;

const finish = header + `
  uniform sampler2D glow, sceneBuffer;
  uniform float bloomStrength, contact;
  uniform bool smoothEdges;
  // Opposite samples cancel on a continuous slope. The short range keeps
  // occlusion local to feet, recesses and joins instead of outlining objects.
  float horizon(vec2 p, float center) {
    float delta = center - distanceAt(texture2D(zBuffer, uv0 + p * pixel).r);
    return clamp(delta * 14.,-1.,1.) * (1. - smoothstep(.13,.74,abs(delta)));
  }
  float pairAO(vec2 axis, float center) {
    return max(0., horizon(axis,center) + horizon(-axis,center));
  }
  float luma(vec3 c) { return dot(c,vec3(.2126,.7152,.0722)); }
  void main() {
    vec3 color = sampleAt(vec2(0.));
    // Sign atlas text is authored for the display. Keep contrast and
    // letterforms independent of exposure, bloom, AO and edge smoothing.
    vec4 raw = texture2D(sceneBuffer,uv0);
    if (abs(raw.a - .625) < .001) {
      gl_FragColor = vec4(raw.rgb,1.);
      #include <colorspace_fragment>
      return;
    }
    if (smoothEdges) {
      vec3 n = sampleAt(vec2(0,1)), s = sampleAt(vec2(0,-1));
      vec3 e = sampleAt(vec2(1,0)), w = sampleAt(vec2(-1,0));
      vec2 gradient = vec2(luma(e-w), luma(n-s));
      float strength = smoothstep(.056,.28,length(gradient));
      vec2 tangent = vec2(-gradient.y,gradient.x) / max(.001,length(gradient));
      vec3 along = (sampleAt(tangent*.74) + sampleAt(-tangent*.74)) * .5;
      color = mix(color,along,.52 * strength);
    }
    float z = texture2D(zBuffer,uv0).r;
    if (z < 1. && contact > 0.) {
      float center = distanceAt(z);
      float ao = pairAO(vec2(2,1),center) + pairAO(vec2(-1,2),center)
               + pairAO(vec2(4,-2),center) + pairAO(vec2(2,4),center);
      color *= 1. - min(.35,ao * .068) * contact;
    }
    vec2 p = pixel * 4.5;
    vec3 blur = texture2D(glow,uv0).rgb * 2.;
    blur += texture2D(glow,uv0 + p).rgb + texture2D(glow,uv0 - p).rgb;
    blur += texture2D(glow,uv0 + vec2(p.x,-p.y)).rgb + texture2D(glow,uv0 + vec2(-p.x,p.y)).rgb;
    vec2 screen = uv0 * 2. - 1.;
    color = (color + blur * (bloomStrength / 6.)) * (1. - .085 * dot(screen,screen));
    gl_FragColor = vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function createPost(renderer, { mode, theme }) {
  const target = (depth = false) => new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, depthBuffer: depth,
    depthTexture: depth ? new THREE.DepthTexture(1, 1) : null,
  });
  const sceneTarget = target(true), glow = target();
  const gl = renderer.getContext();
  const samples = gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA16F,gl.SAMPLES);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0], 3));
  const camera2D = new THREE.Camera();
  const uniform = (value) => ({ value });
  const uniforms = {
    pixel: uniform(new THREE.Vector2()), rangeZ: uniform(new THREE.Vector2()), ortho: uniform(false),
    frame: uniform(sceneTarget.texture), zBuffer: uniform(sceneTarget.depthTexture),
    sceneBuffer: uniform(sceneTarget.texture), glow: uniform(glow.texture), history: uniform(null), smoothEdges: uniform(true),
    valid: uniform(false), cockpit: uniform(false), shutter: uniform(0), jitterDelta: uniform(new THREE.Vector2()),
    reprojection: uniform(new THREE.Matrix4()), subjectReprojection: uniform(new THREE.Matrix4()),
    bloomStrength: uniform(mode === "flight" ? .23 : theme === "orbital" ? .18 : .105),
    contact: uniform(mode === "flight" ? .35 : 1),
  };
  function pass(fragmentShader) {
    const triangle = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false,
      blending: THREE.NoBlending, toneMapped: fragmentShader === finish,
    }));
    triangle.frustumCulled = false;
    return triangle;
  }
  const resolve = pass(temporal), extract = pass(bloom), present = pass(finish);
  const projection = new THREE.Matrix4(), previousVP = new THREE.Matrix4(), inverseVP = new THREE.Matrix4();
  const previousRoot = new THREE.Matrix4(), inverseRoot = new THREE.Matrix4();
  const jitter = new THREE.Vector2(), previousJitter = new THREE.Vector2();
  let read, write, last, previousCamera, index = 0;
  function reset() { previousCamera = null; last = 0; index = 0; }
  function dropHistory() {
    reset();
    read?.dispose();
    write?.dispose();
    read = write = uniforms.history.value = null;
  }
  function render(scene,camera,{now, temporalAA, moving, cockpit, subject, blur}) {
    const {width, height} = renderer.domElement;
    if (sceneTarget.width !== width || sceneTarget.height !== height) {
      dropHistory();
      // Cover small displays at rest without running extra simulation frames.
      sceneTarget.samples = mode !== "map" && width * height < 400000 && samples.includes(4) ? 4 : 0;
      sceneTarget.setSize(width,height);
      glow.setSize(Math.ceil(width/4),Math.ceil(height/4));
      uniforms.pixel.value.set(1/width,1/height);
    }
    const dt = now - last;
    if (previousCamera !== camera || !(dt > 0 && dt <= 180) ||
        uniforms.ortho.value !== !!camera.isOrthographicCamera ||
        uniforms.cockpit.value !== cockpit) reset();
    uniforms.cockpit.value = cockpit;
    uniforms.rangeZ.value.set(camera.near,camera.far);
    uniforms.ortho.value = !!camera.isOrthographicCamera;
    uniforms.frame.value = sceneTarget.texture;
    const accumulate = temporalAA && moving;
    if (accumulate) {
      if (!read) {
        read = target(); write = target();
        read.setSize(width,height); write.setSize(width,height);
      }
      jitter.fromArray(sequence[index++ % sequence.length]).multiply(uniforms.pixel.value);
    } else {
      jitter.set(0,0);
      if (!temporalAA) dropHistory();
      else reset();
    }
    projection.copy(camera.projectionMatrix);
    const m = camera.projectionMatrix.elements;
    if (camera.isOrthographicCamera) { m[12] += 2*jitter.x; m[13] += 2*jitter.y; }
    else { m[8] -= 2*jitter.x; m[9] -= 2*jitter.y; }
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    try {
      renderer.setRenderTarget(sceneTarget);
      if (!renderer.autoClear) renderer.clear();
      renderer.render(scene,camera);
      uniforms.valid.value = accumulate && !!previousCamera;
      if (accumulate) {
        inverseVP.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse);
        uniforms.reprojection.value.multiplyMatrices(previousVP,inverseVP);
        const object = uniforms.subjectReprojection.value.copy(previousVP);
        if (subject) {
          object.multiply(previousRoot).multiply(inverseRoot.copy(subject.matrixWorld).invert());
          previousRoot.copy(subject.matrixWorld);
        }
        object.multiply(inverseVP);
        uniforms.jitterDelta.value.subVectors(jitter,previousJitter);
        uniforms.shutter.value = blur ? Math.min(.5,8.33 / Math.max(1,dt)) : 0;
        uniforms.history.value = read.texture;
        renderer.setRenderTarget(write);
        renderer.render(resolve,camera2D);
        uniforms.frame.value = write.texture;
        [read,write] = [write,read];
        previousVP.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
        previousCamera = camera;
        previousJitter.copy(jitter);
        last = now;
      }
      uniforms.smoothEdges.value = !uniforms.valid.value;
      output();
      return { taa: uniforms.valid.value, blur: uniforms.valid.value && blur, passes: accumulate ? 3 : 2 };
    } finally {
      camera.projectionMatrix.copy(projection);
      camera.projectionMatrixInverse.copy(projection).invert();
      renderer.setRenderTarget(null);
    }
  }
  function output() {
    renderer.setRenderTarget(glow);
    renderer.render(extract,camera2D);
    renderer.setRenderTarget(null);
    renderer.render(present,camera2D);
  }
  // Retain the map's linear colour and depth. A gesture always ends with
  // one centred frame. Quiet animations can then repaint just their tiles.
  const rect = new THREE.Vector4();
  function patch(world,camera,clear) {
    if (clear) {
      renderer.getScissor(rect);
      sceneTarget.scissor.copy(rect).multiplyScalar(renderer.getPixelRatio()).round();
    }
    sceneTarget.scissorTest = clear;
    renderer.setRenderTarget(sceneTarget);
    if (clear) renderer.clear();
    renderer.render(world,camera);
    renderer.setRenderTarget(null);
    sceneTarget.scissorTest = false;
  }
  function flush() {
    uniforms.frame.value = sceneTarget.texture;
    uniforms.smoothEdges.value = true;
    output();
  }
  return {
    render, reset, patch, flush,
    dispose() {
      dropHistory();
      sceneTarget.dispose(); glow.dispose();
      geometry.dispose();
      for (const mesh of [resolve, extract, present]) mesh.material.dispose();
    },
  };
}
