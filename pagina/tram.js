// The rail, wheels, seat, and camera sample the same centre line in metres.
// The shallow S-bend leaves the centre of the front walk open at the kiosk.
export const depot = 10.65;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export function track(z) {
  const t = clamp((z - 2.5) / 6.8, 0, 1);
  const x = -1.48 * (t * t * (3 - 2 * t));
  const slope = -1.48 * 6 * t * (1 - t) / 6.8;
  return { x, z, angle: Math.atan(slope) };
}

export function stations(route, anchors) {
  return route.map((stop, i) => {
    const a = anchors[i];
    const z = i === 0 ? depot : a.x === 0 ? -8.06 : Math.max(-9.42, a.z);
    return { id: stop.id, z, side: i === 0 ? 0 : Math.sign(a.x), index: i };
  }).sort((a, b) => b.z - a.z || a.side - b.side);
}

export function departures(route, stops, z) {
  const places = new Map();
  for (const stop of stops) {
    if (Math.abs(stop.z - z) < .8) continue;
    const place = route[stop.index];
    const side = stop.side ? stop.side < 0 ? "West" : "East" : stop.index ? "Terminus" : "Lobby";
    places.set(stop.id, { ...place, path: side, platform: side,
      label: stop.index ? place.label : "Main entrance" });
  }
  return places;
}

export function journey(origin, stop) {
  const distance = Math.abs(stop.z - origin);
  return { id: stop.id, origin, destination: stop.z, side: stop.side, time: 0,
    duration: 1.32 + distance / 5.35, direction: Math.sign(stop.z - origin) || -1 };
}

export function ridePose(ride, time) {
  // Constant cruise speed, cosine acceleration at each end. The acceleration
  // also drives a small amount of suspension compression on the car body.
  const t = clamp(time / ride.duration, 0, 1);
  const a = .26;
  const ramp = (s) => (s - a / Math.PI * Math.sin(Math.PI * s / a)) / 2;
  const progress = t < a ? ramp(t)/(1-a) : t > 1-a ? 1 - ramp(1-t)/(1-a) : (t-a/2)/(1-a);
  const z = ride.origin + (ride.destination - ride.origin) * progress;
  const pose = track(z);
  const k = Math.min(t, 1-t, a) / a;
  const acceleration = Math.sin(k * Math.PI) * Math.sign(.5 - t);
  const speed = Math.abs(ride.destination - ride.origin) / ((1-a)*ride.duration) * (.5-.5*Math.cos(Math.PI*k));
  return { ...pose, progress, speed, pitch: .018 * acceleration, yaw: pose.angle + (ride.direction < 0 ? Math.PI : 0) };
}

export function layTrack(arch, stops) {
  const { orbital, metal, lit, box } = arch;
  const bronze = orbital ? 0x7692bd : 0xb68855;
  const rail = orbital ? 0x091d34 : 0x2f3936;
  const signal = orbital ? 0x44e7ff : 0xffc275;
  const end = Math.min(...stops.map((s) => s.z)) - 1.24;
  const count = Math.ceil((depot + 1.24 - end) / .57);
  for (let j = 0; j < count; j++) {
    const dz = (depot + 1.24 - end) / count;
    const a = track(end+j*dz), b = track(end+(j+1)*dz);
    const theta = Math.atan2(b.x-a.x, dz);
    const x = (a.x+b.x)/2, z = (a.z+b.z)/2;
    for (const side of [-1,1]) {
      const offset = .423 * side;
      const xx = x + offset*Math.cos(theta), zz = z-offset*Math.sin(theta);
      const length = Math.hypot(b.x-a.x,dz) - offset * (b.angle-a.angle);
      metal(xx, .043, zz, .137, .019, length+.012, rail, [0,theta,0]);
      metal(xx, .057, zz, .051, .016, length+.005, bronze, [0,theta,0]);
      if (orbital) lit(xx+.044*side, .055, zz, .018, .008, length*.86, signal, [0,theta,0]);
      else metal(xx, .046, zz, .23, .017, .078, 0x856246, [0,theta,0]);
    }
  }
  const marked = new Set();
  for (const s of stops) {
    const {x,z} = track(s.z);
    if (!marked.has(z)) {
      marked.add(z);
      for (let k = -2; k <= 2; k++) lit(x+k*.13, .054, z, .083,.025,.069,signal);
    }
    if (!s.side) continue;
    const d = s.side;
    box(d*1.39,.05,z,1.29,.014,1.08,orbital?0x243f62:0x214847);
    for (let k = -1; k <= 1; k++) {
      metal(d*(1.33+k*.27),.064,z,.06,.014,.68,bronze);
    }
    for (const e of [-1,1]) lit(d*1.39,.067,z+e*.491,1.22,.02,.032,signal);
  }
}
