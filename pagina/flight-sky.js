import * as THREE from "three";

const fullscreen = `varying vec2 coords;
  void main(){coords=uv; gl_Position=vec4(position.xy,1.,1.);}`;

// Bake four repeatable bands of noise into one small GPU lookup. This is
// generated once per WebGL context, independently of the viewport and DPR.
// The sky, oceans, cloud shadows, city lights and lunar rocks share it.
function bake(renderer, field) {
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader: fullscreen,
    fragmentShader: `
      varying vec2 coords;
      vec4 hash(vec2 p){
        vec4 h=fract(p.xxyy*vec4(.1031,.103,.0973,.1099));
        h+=dot(h,h.wzxy+33.33);
        return fract((h.xxyz+h.yzzw)*h.zywx);
      }
      vec4 layer(vec2 p,float span){
        vec2 q=p*span;
        vec2 f=fract(q);
        f=f*f*(3.-2.*f);
        vec2 a=floor(q), b=mod(a+1.,span);
        return mix(mix(hash(a),hash(vec2(b.x,a.y)),f.x),
                   mix(hash(vec2(a.x,b.y)),hash(b),f.x),f.y);
      }
      void main(){
        vec2 p=coords;
        vec4 coarse=layer(p,6.)*.57+layer(p,12.)*.29+layer(p,24.)*.14;
        vec4 detail=layer(p,48.)*.46+layer(p,96.)*.29+layer(p,192.)*.16+layer(p,384.)*.09;
        gl_FragColor=vec4(coarse.xy*.79+detail.xy*.21,detail.z,hash(gl_FragCoord.xy).w);
      }`,
  }));
  quad.frustumCulled = false;
  const previous = renderer.getRenderTarget();
  try {
    renderer.setRenderTarget(field);
    renderer.render(quad, new THREE.Camera());
  } finally {
    renderer.setRenderTarget(previous);
    quad.geometry.dispose();
    quad.material.dispose();
  }
}

// Colour is authored in display space, including sky extinction and the
// directional diffraction around the primary star. No bloom passes.
const dustShader = `
  uniform sampler2D field;
  varying vec2 coords;
  uniform vec2 offset;
  uniform float aspect, warm;
  void main(){
    vec2 v=coords-.5;
    vec2 p=v*vec2(aspect,1.)+offset*.0018;
    vec4 warp=texture2D(field,p*.55+.273);
    vec2 q=mat2(.86,.51,-.51,.86)*p;
    vec4 f=texture2D(field,q*.68+.12*warp.xy+.32);
    vec4 g=texture2D(field,vec2(q.x*1.05,q.y*2.4)+.21*f.yx+.11*warp.xy);
    vec4 flecks=texture2D(field,p*2.1+.147*f.yx);
    float dust=f.r*.7+g.g*.39+flecks.b*.17;
    float w=p.y-.51*p.x-.07+.34*(warp.y-.48)+.24*(f.r-.47);
    float lane=exp(-4.6*abs(w));
    float vein=exp(-13.*abs(w+.052+.15*(g.x-.47)));
    float rift=1.-smoothstep(.36,.65,g.x+.2*(f.b-.5));
    vec3 blue=mix(vec3(.043,.183,.315),vec3(.26,.079,.14),warm);
    vec3 amber=mix(vec3(.515,.26,.145),vec3(.91,.39,.105),warm);
    vec3 gas=mix(blue,amber,smoothstep(.34,.78,warp.x+.12*p.x));
    float veil=(lane+.8*vein)*smoothstep(.28,.97,dust);
    vec3 sky=vec3(.006,.014,.032)+.145*blue*(.4+warp.x);
    sky+=gas*(veil*.84+.17*flecks.b*lane)*(1.-.92*rift);
    sky+=vec3(.07,.13,.22)*smoothstep(.38,.9,f.g)*lane;
    sky+=vec3(.13,.16,.25)*smoothstep(.7,.83,dust)*vein;
    sky*=1.-.36*smoothstep(.32,.74,length(v));
    // The star stays above the orbital plane even in narrow pilot views.
    vec2 d=(coords-vec2(.148,.779))*vec2(aspect,1.)+offset*.00068;
    float r=length(d);
    vec3 sun=mix(vec3(.65,.84,1.),vec3(1.,.69,.39),warm);
    float streak=exp(-abs(d.y)*440.)*exp(-11.*abs(d.x));
    float ray=pow(abs(cos(atan(d.y,d.x)*3.+.32)),24.);
    sky+=sun*(.0019/(r*r+.0027)+.089*exp(-r*4.)+streak*.84+.35*ray*exp(-r*49.));
    sky+=vec3(1.,.93,.84)*(1.4*exp(-135.*r)+1.-smoothstep(.007,.009,r));
    sky+=.14*vec3(.46,.67,1.)*exp(-abs(d.y+.002)*195.)*exp(-3.*abs(d.x));
    sky+=(flecks.a-.5)*.023;
    gl_FragColor=vec4(sky,1.);
  }`;

function starField(offset, aspect, density) {
  let seed = 15354;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const xyz = new Float32Array(3000 * 3);
  for (let i = 0; i < xyz.length; i++) xyz[i] = random();
  const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(xyz, 3)),
    new THREE.ShaderMaterial({
      depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { offset, aspect, density },
      vertexShader: `uniform vec2 offset;
        uniform float aspect, density;
        varying float power;
        void main(){
          power=position.z;
          vec2 p=fract(position.xy-offset*(.002+.004*power)/vec2(aspect,1.));
          gl_Position=vec4(p*2.-1.,1.,1.);
          gl_PointSize=density*(1.1+.73*power+13.*pow(power,100.));
        }`,
      fragmentShader: `varying float power;
        void main(){
          vec2 v=abs(gl_PointCoord-.5)*2.;
          float light=1.-smoothstep(0.,1.,length(v));
          if(power>.95) light=1.31*exp(-length(v)*4.6)+.43*exp(-min(v.x,v.y)*32.)*(1.-max(v.x,v.y));
          gl_FragColor=vec4(mix(vec3(.66,.84,1.),vec3(1.,.81,.59),step(.74,fract(234.*power))),
            light*(.2+.69*power));
        }`,
    }));
  stars.frustumCulled = false;
  stars.renderOrder = -99;
  return stars;
}

export function sky(renderer, scene, theme) {
  const lookup = new THREE.WebGLRenderTarget(512, 512, {
    depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true,
  });
  let ready = false;
  const field = { value: lookup.texture };
  const offset = { value: new THREE.Vector2() }, aspect = { value: 1 }, density = { value: 1 };
  const dust = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthWrite: false, depthTest: false, uniforms: { field, offset, aspect, warm: { value: Number(theme === "studio") } },
    vertexShader: fullscreen, fragmentShader: dustShader,
  }));
  const stars = starField(offset, aspect, density);
  dust.frustumCulled = false;
  dust.renderOrder = -100;
  scene.add(dust, stars);
  return {
    field, invalidate() { ready = false; }, dispose() { lookup.dispose(); },
    position(x, z, ratio, dpr) {
      if (!ready) { bake(renderer, lookup); ready = true; }
      aspect.value = ratio;
      offset.value.set(x, -z);
      density.value = dpr;
      stars.geometry.setDrawRange(0, Math.min(3000, Math.round(2220 * ratio)));
    },
  };
}

const globeVertex = `varying vec3 n, sight;
  void main(){
    n=normal;
    sight=isOrthographic ? vec3(0.,.778413,.627196) : cameraPosition-(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`;
const globeShader = `
  varying vec3 n, sight;
  uniform sampler2D field;
  uniform float seed, frozen, warm;
  uniform vec3 ocean, land, fringe;
  const vec3 axis=vec3(0.,.778413,.627196);
  const vec3 sun=vec3(-.807,.324,-.493);
  void main(){
    vec3 p=normalize(n);
    vec3 eye=normalize(sight);
    float face=clamp(dot(p,eye),0.,1.);
    float day=dot(p,sun);
    float lit=smoothstep(-.14,.71,day);
    vec2 coord=vec2(p.x,.6272*p.y-.7784*p.z);
    // Use the visible hemisphere as a continuous coordinate chart. The
    // radial term compresses distant terrain on the horizon without a seam.
    vec2 uv=coord/(1.+max(0.,dot(p,axis))*.82)+seed;
    vec4 a=texture2D(field,uv*.89);
    vec4 b=texture2D(field,uv*2.56+.235*a.yx);
    vec4 c=texture2D(field,uv*8.6+b.xy*.14);
    vec4 fine=texture2D(field,uv*1.36+.013*b.yx);
    float h=a.r*.61+b.x*.28+c.y*.11+.108*(a.b-.5)+.06*(c.b-.5);
    float coast=smoothstep(.502,.52,h);
    float ice=smoothstep(.87,1.13,abs(p.y)+.23*b.y);
    vec3 beach=mix(ocean,fringe,smoothstep(.42,.523,h)*.58);
    vec3 alpine=mix(land*.55,land*1.25,b.y*.58+c.x*.42);
    alpine+=.31*smoothstep(.6,.84,h+.15*c.b)+.14*(b.b-.5);
    vec3 base=mix(beach,alpine,coast);
    base=mix(base,vec3(.75,.85,.93),ice);
    // Layered weather fronts, lit ridges, and a narrow cast shadow below them.
    vec2 air=vec2(uv.x-.22*uv.y,uv.y*1.53)+.088*(a.yx-.5);
    vec4 wind=texture2D(field,air*1.35+.012);
    vec2 curl=vec2(wind.y,-wind.x)*.064;
    vec4 high=texture2D(field,air*3.6+curl+.11);
    float cloud=wind.x*.63+high.y*.37+.14*(high.z-.5)+.25*(wind.z-.49);
    float cover=smoothstep(.495,.665,cloud);
    float shadow=texture2D(field,air*1.35+.012+vec2(-.008,.005)).r;
    base*=1.-.41*smoothstep(.52,.69,shadow);
    float spec=pow(max(0.,dot(normalize(sun+eye),p)),51.);
    base+=vec3(.76,.88,.97)*spec*(1.-coast)*(.5+.5*fine.g);
    vec3 col=base*(.046+.99*lit);
    col=mix(col,vec3(.94,.97,1.)*(.047+.945*lit)*(.68+.45*high.z),cover);
    // Clustered settlements stay near coastlines on the night side.
    float zone=smoothstep(.41,.75,b.r*.62+c.x*.38);
    vec2 grid=uv*189.;
    vec2 cell=fract(grid)-.5;
    float core=1.-smoothstep(.06,.44,length(cell));
    float sparse=texture2D(field,(floor(grid)+.5)/512.,-2.).w;
    float lights=(core+.16)*smoothstep(.74,.97,sparse)*zone*(1.-smoothstep(.022,.081,abs(h-.535)));
    col+=vec3(1.,.61,.19)*(.045*zone+lights*2.75)*(1.-lit)*(1.-cover*.87);
    col+=vec3(.014,.032,.069)*(1.-lit);
    col+=vec3(.036,.09,.173)*lit*(1.-face);
    float glow=pow(1.-face,3.4);
    vec3 haze=mix(vec3(.123,.532,1.),vec3(1.,.428,.122),warm);
    float line=pow(1.-face,14.);
    float edge=smoothstep(-.66,.91,day);
    col+=haze*(.265+1.05*edge)*glow+vec3(.69,.86,1.)*line*edge;
    col+=vec3(.042,.072,.13)*(.3+edge)*pow(1.-face,1.2);
    col+=vec3(.19,.058,.022)*exp(-abs(day+.026)*16.)*(.25+cover);
    col=mix(col,vec3(dot(col,vec3(.24,.63,.13))),frozen*.86);
    gl_FragColor=vec4(col,1.);
  }`;
const biomes = [
  [0x05254b, 0x99896b, 0x38c1cd], [0x581e1a, 0xd88349, 0xffba66],
  [0x261850, 0xbc869e, 0xd769bc], [0x13446e, 0x82b8df, 0xddeafe],
];

function globe(planet, theme, field) {
  const warm = Number(theme === "studio");
  const [ocean, land, fringe] = biomes[(planet.index + warm) % biomes.length].map((hex) =>
    ({ value: new THREE.Color(hex).convertLinearToSRGB() }));
  const earth = new THREE.Mesh(new THREE.SphereGeometry(planet.radius, 56, 36), new THREE.ShaderMaterial({
    uniforms: { field, seed: { value: .784 + planet.index * .349 }, frozen: { value: Number(planet.offline) },
      warm: { value: warm }, ocean, land, fringe },
    vertexShader: globeVertex, fragmentShader: globeShader,
  }));
  earth.position.set(planet.x, planet.y, planet.z);
  const aura = new THREE.Mesh(earth.geometry, new THREE.ShaderMaterial({
    side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    uniforms: { warm: { value: warm } }, vertexShader: globeVertex,
    fragmentShader: `varying vec3 n, sight; uniform float warm;
      void main(){
        vec3 p=normalize(n);
        float facing=dot(p,normalize(sight));
        float day=smoothstep(-.54,1.,dot(p,vec3(-.807,.324,-.493)));
        float rim=pow(clamp(-facing*1.79,0.,1.),9.);
        gl_FragColor=vec4(mix(vec3(.19,.57,1.),vec3(1.,.408,.137),warm),rim*(.16+1.03*day));
      }`,
  }));
  aura.scale.setScalar(1.201);
  earth.add(aura);
  return earth;
}

export function createPlanets(planets, theme, field) {
  const root = new THREE.Group();
  for (const planet of planets) root.add(globe(planet, theme, field));
  return root;
}
