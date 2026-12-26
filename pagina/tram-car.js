import * as THREE from "three";
import { depot, track } from "./tram.js";

// One indexed PBR batch for the whole car. The variable-width sections
// keep the painted coachwork, trim, and recessed bumpers on the same mould.
export function createTram(orbital) {
  const vertices = [], normals = [], colors = [], indices = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const n = new THREE.Matrix3(), v = new THREE.Vector3(), size = new THREE.Vector3(), rgb = new THREE.Color();
  const cube = new THREE.BoxGeometry(), wheel = new THREE.CylinderGeometry(1,1,1,16);
  const gauges = [];
  function part(shape, hex, x,y,z, w,h,d, rx=0,ry=0,rz=0, power=1) {
    const base = vertices.length/3;
    m.compose(v.set(x,y,z),q.setFromEuler(e.set(rx,ry,rz)),size.set(w,h,d));
    n.getNormalMatrix(m);
    rgb.setHex(hex).multiplyScalar(power);
    for (let i=0;i<shape.attributes.position.count;i++) {
      v.fromBufferAttribute(shape.attributes.position,i).applyMatrix4(m).toArray(vertices,vertices.length);
      v.fromBufferAttribute(shape.attributes.normal,i).applyNormalMatrix(n).toArray(normals,normals.length);
      rgb.toArray(colors,colors.length);
    }
    for (let i=0;i<(shape.index?.count ?? shape.attributes.position.count);i++)
      indices.push(base + (shape.index ? shape.index.getX(i) : i));
  }
  const box = (...args) => part(cube,...args);
  const cylinder = (hex,x,y,z,r,h,rx=0,rz=0,power=1) => part(wheel,hex,x,y,z,r,h,r,rx,0,rz,power);
  const shell = orbital ? 0xd1e6ee : 0x13705e, trim = orbital ? 0x526d9d : 0xe8af5d;
  const deep = orbital ? 0x152643 : 0x123936, light = orbital ? 0x4fffff : 0xffe8ad;
  const lamp = orbital ? 0x32c7ff : 0xf24a26, coal = 0x132133;
  const upholstery = orbital ? 0x245797 : 0x90413a;
  const wood = orbital ? 0x2a4560 : 0xbe7747;
  // Chamfered horizontal cross-section with rounded corners on the tram.
  function mould(color,y,top,w,d,bevel,offset=0) {
    const outline = new THREE.Shape();
    const steps = orbital ? 1 : 4;
    for (let c=0; c<4; c++) {
      const angle = c*Math.PI/2;
      const x = (c===0||c===3?1:-1)*(w/2-bevel);
      const z = (c<2?1:-1)*(d/2-bevel);
      for (let k=0;k<=steps;k++) {
        const a = angle + k*Math.PI/(2*steps);
        const u=x+bevel*Math.cos(a), t=z+bevel*Math.sin(a);
        if (!c && !k) outline.moveTo(u,t);
        else outline.lineTo(u,t);
      }
    }
    outline.closePath();
    const g = new THREE.ExtrudeGeometry(outline,{ depth:top-y, bevelEnabled:true, bevelSegments:1,
      steps:1, bevelSize:.014, bevelThickness:.012 });
    part(g,color,0,y,offset,1,1,1,-Math.PI/2);
    g.dispose();
  }
  mould(coal,.226,.302,1.04,1.95,.215);
  mould(shell,.308,.41,1.24,2.09,.277);
  mould(trim,.42,.445,1.25,2.108,.28);
  mould(wood,.455,.476,1.16,2,.234);
  // Leaves space for a seated passenger and for the hands on the grab bar.
  for (let i=-3;i<=3;i++) box(i%2?wood:deep,i*.15,.483,0,.143,.014,1.82);
  mould(deep,.50,.776,.89,.608,.088,-.16);
  mould(trim,.789,.816,.914,.644,.095,-.16);
  mould(upholstery,.826,.881,.945,.659,.106,-.16);
  for(let i=-3;i<=3;i++) box(upholstery,i*.123,1.04,-.573,.118,.474,.102,-.105);
  box(deep,0,1.022,-.656,.946,.522,.107,-.105);
  box(trim,0,1.287,-.646,.947,.044,.115);
  for (const sign of [-1,1]) {
    for (const j of [-1,1]) {
      const z = .644*j;
      const axis = Math.PI/2;
      cylinder(coal,.424*sign,.221,z,.157,.15,0,axis);
      cylinder(trim,.514*sign,.221,z,.119,.04,0,axis);
      cylinder(deep,.539*sign,.221,z,.067,.042,0,axis);
      cylinder(light,.563*sign,.221,z,.034,.028,0,axis,1.65);
      box(shell,.527*sign,.594,z,.144,.262,.584);
      box(trim,.535*sign,.741,z,.142,.036,.604);
      box(deep,.602*sign,.61,z,.033,.129,.474);
      for(let k=-2;k<=2;k++) box(orbital?light:trim,.624*sign,.608,z+k*.087,.02,.079,.028,-.25,0,0,orbital?2:1);
    }
    box(deep,0,.324,1.046*sign,.821,.132,.087);
    box(trim,0,.366,1.093*sign,.766,.029,.023);
    // Doors are open on both sides and guard rails remain below the eye.
    cylinder(trim,.488*sign,.93,-.314,.026,.88);
    cylinder(deep,.49*sign,1.013,-.112,.047,.44,Math.PI/2);
    cylinder(trim,.398*sign,1.02,.256,.028,.564);
    box(shell,0,.675,.819*sign,.976,.392,.281);
    box(trim,0,.872,.826*sign,.951,.038,.292);
    for (const side of [-1,1]) {
      const cx = .346*side;
      cylinder(deep,cx,.702,.978*sign,.108,.05,Math.PI/2);
      cylinder(trim,cx,.702,1.01*sign,.088,.039,Math.PI/2);
      cylinder(sign>0 ? light : lamp,cx,.702,1.036*sign,.067,.031,Math.PI/2,0,3.4);
    }
    box(deep,0,.655,.968*sign,.394,.189,.039);
    for(let j=-1;j<=1;j++) box(trim,0,.655+j*.061,1.003*sign,.325,.018,.028);
    box(deep,.566*sign,.326,0,.086,.083,1.276);
    box(orbital ? light : trim,.614*sign,.332,0,.027,.041,1.24,0,0,0,2);
  }
  // Dashboard and illuminated row of stops, also visible in first person.
  cylinder(trim,0,1.292,.248,.029,.847,0,Math.PI/2);
  cylinder(coal,0,1.291,.248,.033,.615,0,Math.PI/2);
  box(deep,0,1.009,.743,.861,.319,.207,.58);
  box(trim,0,1.066,.652,.793,.249,.027,.58);
  box(coal,0,1.076,.638,.731,.202,.025,.58);
  for(let i=0;i<9;i++) {
    gauges.push(vertices.length/3);
    box(light,(i-4)*.071,1.093,.622,.052,.099,.02,.58);
  }
  // The orbital sled has two induction pods. The ground tram has brass
  // luggage hoops and an enamel number plate over a slatted rear basket.
  if(orbital) {
    for (const side of [-1,1]) {
      const x=.518*side;
      box(deep,x,.763,-.431,.155,.354,1.028,.19);
      box(shell,x,.861,-.434,.167,.182,1.18,.21);
      box(light,x,.972,-.474,.084,.038,.987,.21,0,0,2.4);
      cylinder(coal,x,.983,-1.016,.122,.186,Math.PI/2);
      cylinder(light,x,.983,-1.119,.095,.03,Math.PI/2,0,3.4);
      cylinder(0x295285,x,.983,-1.146,.057,.03,Math.PI/2);
    }
  } else {
    for (const side of [-1,1]) {
      cylinder(trim,side*.387,1.023,-.831,.026,.394);
      cylinder(trim,side*.387,1.203,-.734,.024,.231,Math.PI/2);
    }
    for(let j=0;j<4;j++) box(wood,0,.93+j*.075,-.826,.76,.062,.045);
    box(deep,0,1.041,-.862,.329,.164,.05);
    box(light,0,1.041,-.891,.083,.08,.026,0,0,Math.PI/4);
  }
  cube.dispose(); wheel.dispose();
  const geo = new THREE.BufferGeometry();
  const colorsAttr = new THREE.Float32BufferAttribute(colors,3);
  geo.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute("normal",new THREE.Float32BufferAttribute(normals,3));
  geo.setAttribute("color",colorsAttr);
  geo.setIndex(indices);
  const mesh = new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,metalness:.34,roughness:.35}));
  mesh.name = "campus-tram";
  const obstacle = {minY:0,maxY:1.34};
  let painted = -1;
  function place(pose, accent=light) {
    const {x,z,yaw,pitch=0,progress=0} = pose;
    mesh.position.set(x,0,z);
    mesh.rotation.set(pitch,yaw,0,"YXZ");
    Object.assign(obstacle,{minX:x-.636,maxX:x+.636,minZ:z-1.12,maxZ:z+1.12});
    const count = 1 + Math.round(progress*8), key = accent*10+count;
    if (painted === key) return;
    painted=key;
    for(const [i,start] of gauges.entries()) {
      rgb.setHex(i<count ? accent : 0x22384e).multiplyScalar(i<count?3:1);
      for(let j=0;j<24;j++) colorsAttr.setXYZ(start+j,rgb.r,rgb.g,rgb.b);
    }
    colorsAttr.needsUpdate=true;
  }
  function park(z=depot) { place({...track(z),yaw:z===depot?Math.PI:0}); }
  park();
  return {mesh,obstacle,place,park};
}
