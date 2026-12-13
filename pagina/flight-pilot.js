import { distance } from "./flight-data.js";

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const solid = (node) => node.kind === "planet" || node.kind === "moon";
const clearance = (node) => node.radius + 1.58;

export function approach(node, obstacles) {
  const pilot = { x: 0, z: 0, vx: 0, vz: 0, heading: 0, bank: 0 };
  if (!node) return pilot;
  // A safe physical spawn can still cover its destination in the oblique
  // camera. Score approaches in projection as well as on the flight plane.
  let best = Infinity;
  const screenZ = (z, y) => (36 * z - 29 * y) / Math.hypot(36, 29);
  const planet = node.kind === "planet";
  for (let i = 0; i < 24; i++) {
    const heading = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 12;
    for (const gap of planet ? [11.58, 10.95, 12.5] : [4.5, 5.6, 6.7, 7.8, 9]) {
      const x = node.x + Math.sin(heading) * gap, z = node.z + Math.cos(heading) * gap;
      const above = screenZ(z - node.z, 2.8 - (node.y ?? 0));
      const goal = node.radius + (planet ? 1.96 : 2.83);
      let score = Math.abs(heading) * (planet ? 3.5 : .78) + Math.abs(above - goal);
      if (Math.abs(x - node.x) > 6) score += 10;
      if (obstacles.some((n) => solid(n) && distance({ x, z }, n) <= clearance(n))) continue;
      for (const n of obstacles) {
        const projected = Math.hypot(x - n.x, screenZ(z - n.z, 2.8 - (n.y ?? 0)));
        const radius = n.kind === "archive" ? 2.23 : n.radius;
        score += Math.max(0, radius + 2.26 - projected) * (n.id === node.id ? 60 : 12);
      }
      if (score < best) {
        best = score;
        Object.assign(pilot, { x, z, heading });
      }
    }
  }
  return pilot;
}

export function flightBounds(planets) {
  let x = 0, z = 0;
  for (const p of planets) { x = Math.max(x, p.x); z = Math.max(z, p.z); }
  return { left: -26, right: x + 26, back: -26, front: z + 26 };
}

export function advance(pilot, input, seconds, nodes, bounds) {
  if (input.jump) {
    // Braking overrides a held stick or key. Its release wakes the pilot.
    pilot.vx = pilot.vz = pilot.bank = 0;
    return false;
  }
  const length = Math.hypot(input.x, input.z);
  const k = (input.run ? 19 : 9) / Math.max(1, length);
  const steps = Math.ceil(seconds * 90) || 1;
  const dt = seconds / steps;
  for (let i = 0; i < steps; i++) {
    const thrust = 1 - Math.exp(-(length ? 8 : 5.8) * dt);
    pilot.vx += (input.x * k - pilot.vx) * thrust;
    pilot.vz += (input.z * k - pilot.vz) * thrust;
    const target = length ? Math.atan2(-input.x, -input.z) : pilot.heading;
    const delta = Math.atan2(Math.sin(target - pilot.heading), Math.cos(target - pilot.heading));
    pilot.heading += delta * (1 - Math.exp(-13 * dt));
    pilot.bank += (clamp(-delta, -1, 1) - pilot.bank) * (1 - Math.exp(-8 * dt));
    pilot.x += pilot.vx * dt;
    pilot.z += pilot.vz * dt;
    for (const n of nodes) {
      if (!solid(n)) continue;
      const d = distance(pilot, n);
      if (d >= clearance(n)) continue;
      const nx = d ? (pilot.x - n.x) / d : 0, nz = d ? (pilot.z - n.z) / d : 1;
      pilot.x = n.x + nx * clearance(n);
      pilot.z = n.z + nz * clearance(n);
      const inward = Math.min(0, pilot.vx * nx + pilot.vz * nz);
      pilot.vx -= inward * nx;
      pilot.vz -= inward * nz;
    }
    pilot.x = clamp(pilot.x, bounds.left, bounds.right);
    pilot.z = clamp(pilot.z, bounds.back, bounds.front);
  }
  if (Math.hypot(pilot.vx, pilot.vz) < .017 && !length) pilot.vx = pilot.vz = 0;
  if (Math.abs(pilot.bank) < .015) pilot.bank = 0;
  return !!(pilot.vx || pilot.vz || pilot.bank || length);
}

export function dockable(pilot, nodes) {
  let best, gap = 2.55;
  for (const n of nodes) {
    const d = distance(pilot, n) - n.radius;
    if (d > gap) continue;
    gap = d;
    best = n;
  }
  return best;
}
