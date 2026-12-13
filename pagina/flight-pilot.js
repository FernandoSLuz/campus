import { distance } from "./flight-data.js";

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const solid = (node) => node.kind === "planet" || node.kind === "moon";
const clearance = (node) => node.radius + 1.58;

export function approach(node, obstacles) {
  const pilot = { x: 0, y: 2.2, z: 0, vx: 0, vy: 0, vz: 0, heading: 0, pitch: 0, bank: 0, roll: 0, rollDir: 0 };
  if (!node) return pilot;
  // Place the starfighter directly in front of the target looking straight toward it,
  // clear of solid planets/moons in both Star Fox chase and Cockpit views.
  let best = Infinity;
  const screenZ = (z, y) => (36 * z - 29 * y) / Math.hypot(36, 29);
  const planet = node.kind === "planet";
  const targetY = planet ? 2.4 : Math.max(0.8, (node.y ?? 0) + 0.55);
  for (let i = 0; i < 24; i++) {
    const heading = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 12;
    for (const gap of planet ? [11.6, 12.6, 10.95] : [4.6, 5.6, 6.7, 7.8, 9]) {
      const x = node.x + Math.sin(heading) * gap;
      const z = node.z + Math.cos(heading) * gap;
      const above = screenZ(z - node.z, 2.8 - (node.y ?? 0));
      const goal = node.radius + (planet ? 2.1 : 2.83);
      let score = Math.abs(heading) * (planet ? 3.5 : 0.78) + Math.abs(above - goal);
      if (Math.abs(x - node.x) > 6) score += 10;
      if (obstacles.some((n) => solid(n) && distance({ x, z }, n) <= clearance(n))) continue;
      for (const n of obstacles) {
        const projected = Math.hypot(x - n.x, screenZ(z - n.z, 2.8 - (n.y ?? 0)));
        const radius = n.kind === "archive" ? 2.23 : n.radius;
        score += Math.max(0, radius + 2.26 - projected) * (n.id === node.id ? 60 : 12);
      }
      if (score < best) {
        best = score;
        Object.assign(pilot, { x, y: targetY, z, heading, pitch: planet ? -0.14 : -0.06 });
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
  if (!Number.isFinite(pilot.y)) pilot.y = 2.2;
  if (!Number.isFinite(pilot.vy)) pilot.vy = 0;
  if (!Number.isFinite(pilot.pitch)) pilot.pitch = 0;
  if (!Number.isFinite(pilot.roll)) pilot.roll = 0;
  if (!Number.isFinite(pilot.rollDir)) pilot.rollDir = 0;

  if (input.jump) {
    // Braking overrides a held stick or key. Its release wakes the pilot.
    pilot.vx = pilot.vy = pilot.vz = pilot.bank = 0;
    return false;
  }

  // Heading-relative 3D flight controls:
  // W/S = forward/reverse along heading, A/D = strafe/bank perpendicular to heading.
  // At heading=0 (default facing -Z), forward is -Z and right is +X.
  const ix = input.x ?? 0;
  const iz = input.z ?? 0;
  const length = Math.hypot(ix, iz);
  const k = (input.run ? 19 : 9) / Math.max(1, length);
  const cosH = Math.cos(pilot.heading);
  const sinH = Math.sin(pilot.heading);
  const worldX = ix * cosH + iz * sinH;
  const worldZ = -ix * sinH + iz * cosH;

  const steps = Math.ceil(seconds * 90) || 1;
  const dt = seconds / steps;
  for (let i = 0; i < steps; i++) {
    const thrust = 1 - Math.exp(-(length ? 8 : 5.8) * dt);
    pilot.vx += (worldX * k - pilot.vx) * thrust;
    pilot.vz += (worldZ * k - pilot.vz) * thrust;

    // Gentle vertical climb/dive when pitching while thrusting forward, easing back near orbital plane
    const forwardSpeed = -(pilot.vx * sinH + pilot.vz * cosH);
    const targetVy = Math.abs(forwardSpeed) > 0.5 ? Math.sin(pilot.pitch) * forwardSpeed * 0.65 : (2.2 - pilot.y) * 0.4;
    pilot.vy += (targetVy - pilot.vy) * (1 - Math.exp(-5 * dt));

    // Subtle yaw turn assistance when banking with A/D (Star Fox feel!) without breaking straight strafing
    const steerBank = clamp(ix * 0.9 + (input.aimX ?? 0) * 0.85, -1, 1);
    pilot.bank += (steerBank - pilot.bank) * (1 - Math.exp(-9 * dt));

    // Advance Star Fox barrel roll if triggered
    if (pilot.roll > 0) {
      pilot.roll = Math.max(0, pilot.roll - dt / 0.56);
    }

    pilot.x += pilot.vx * dt;
    pilot.y = clamp(pilot.y + pilot.vy * dt, -3.5, 9.5);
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
  if (Math.hypot(pilot.vx, pilot.vz) < 0.017 && !length) pilot.vx = pilot.vz = 0;
  if (Math.abs(pilot.vy) < 0.012 && !length) pilot.vy = 0;
  if (Math.abs(pilot.bank) < 0.015 && !length) pilot.bank = 0;
  return !!(pilot.vx || pilot.vz || pilot.bank || pilot.roll > 0 || length);
}

export function dockable(pilot, nodes) {
  let best, gap = 2.65;
  for (const n of nodes) {
    const d = distance(pilot, n) - n.radius;
    if (d > gap) continue;
    gap = d;
    best = n;
  }
  return best;
}
