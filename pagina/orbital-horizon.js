import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// A distant gas giant for the walkable station and the landing course.
// Both surfaces share a transform and a draw. Local z is the rotation axis,
// so the planet's equator, the ring plane and their shadows stay aligned.
export function ringedWorld(x, y, z, radius, angles) {
  const globe = new THREE.SphereGeometry(1, 40, 24);
  const rings = new THREE.RingGeometry(1.24, 1.82, 96);
  const geometry = mergeGeometries([globe, rings]);
  const rotation = new THREE.Euler(...angles);
  const sun = new THREE.Vector3(-.68, .55, .48).normalize().applyQuaternion(
    new THREE.Quaternion().setFromEuler(rotation).invert());
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true, depthWrite: true,
    uniforms: { sun: { value: sun } },
    vertexShader: `varying vec3 local;
      varying vec3 viewNormal;
      varying vec3 eye;
      void main() {
        local = position;
        vec4 p = modelViewMatrix * vec4(position, 1.);
        eye = isOrthographic ? vec3(0., 0., 1.) : -p.xyz;
        viewNormal = normalMatrix * normal;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `varying vec3 local;
      varying vec3 viewNormal;
      varying vec3 eye;
      uniform vec3 sun;
      float band(float r, float lo, float hi, float edge) {
        return smoothstep(lo-edge, lo+edge, r) * (1.-smoothstep(hi-edge, hi+edge, r));
      }
      float dust(float r, float edge) {
        return .25*band(r,1.26,1.42,edge) + .9*band(r,1.44,1.61,edge)
          + .62*band(r,1.65,1.72,edge) + .78*band(r,1.77,1.8,edge);
      }
      void main() {
        float r = length(local);
        float edge = max(.002, .65*fwidth(r));
        if (r > 1.1) {
          float amount = dust(r, edge);
          if (amount < .01) discard;
          float facing = dot(local, sun);
          float shadow = length(local-sun*min(facing,0.));
          float light = .14+.86*smoothstep(.94,1.06,shadow);
          float stripe = .5+.5*cos(186.*r)*max(0., 1.-edge*58.);
          vec3 rock = mix(vec3(.93,.34,.16),vec3(1.,.88,.7),stripe);
          gl_FragColor = vec4(rock*light, amount);
        } else {
          vec3 n = normalize(local);
          float day = dot(n,sun);
          float rim = 1.-clamp(dot(normalize(viewNormal), normalize(eye)),0.,1.);
          float latitude = n.z+.018*sin(8.*n.x+3.*n.y)+.007*cos(18.*n.y+2.*n.x);
          float clouds = .5+.28*sin(28.*latitude+1.7*sin(9.*latitude))+.14*cos(57.*latitude)+.08*sin(103.*latitude);
          vec3 albedo = mix(vec3(.1,.06,.36),vec3(.56,.49,1.),clouds);
          albedo = mix(albedo,vec3(.98,.59,.46),.68*band(abs(latitude),.22,.37,.05));
          float towardRing = -n.z/sun.z;
          float shadow = towardRing > 0. ? dust(length(n.xy+sun.xy*towardRing), .025) : 0.;
          vec3 night = vec3(.024,.013,.076);
          vec3 color = night+albedo*smoothstep(-.16,.95,day)*(1.-.6*shadow);
          color += vec3(.14,.32,.62)*pow(rim,3.)*(.4+.6*smoothstep(-.4,.8,day));
          gl_FragColor = vec4(color,1.);
        }
        #include <colorspace_fragment>
      }`,
  });
  material.forceSinglePass = true;
  const planet = new THREE.Mesh(geometry, material);
  planet.rotation.copy(rotation);
  planet.position.set(x, y, z);
  planet.scale.setScalar(radius);
  return planet;
}

// One vertex per star, with a stable spread on the sphere around the plaza.
// Points stay small at first-person distances and do not require a texture.
export function stationStars(center) {
  const count = 650;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const t = i * 2.39996323;
    const y = 1 - (2 * i + 1) / count;
    const r = 61 * Math.sqrt(1 - y * y);
    positions.set([center + r * Math.cos(t), y * 61, r * Math.sin(t)], i * 3);
  }
  const field = new THREE.BufferGeometry();
  field.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const stars = new THREE.Points(field, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec3 tint;
      void main() {
        float seed = fract(position.y*2.79+position.x*.91);
        tint = mix(vec3(.38,.55,1.),vec3(1.,.78,.56),seed);
        gl_PointSize = 1.45+2.7*pow(seed,10.);
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `varying vec3 tint;
      void main(){
        vec2 q = 2.*gl_PointCoord-1.;
        float light = exp(-3.*dot(q,q));
        gl_FragColor = vec4(tint,light);
        #include <colorspace_fragment>
      }`,
  }));
  stars.renderOrder = -2;
  return stars;
}
