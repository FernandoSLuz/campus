import { distance } from "./flight-data.js";

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const solid = (node) => node.kind === "planet" || node.kind === "moon";
// The tips sweep back under boost. This sphere includes the full bank and
// roll at the 0.92 flight scale, excluding the translucent engine plume.
export const SHIP_RADIUS = 2.08;
const clearance = (node) => node.radius + SHIP_RADIUS;
// Leave a navigable lane under the lowest station and archive. A floor
// intersecting that lane would push a banking wing back into the scenery.
const LOWEST = -6.5, HIGHEST = 9.5;

// Half-width, bottom, top, back and front of the small installations from
// flight-art.js. Include the extended panels, beacon and the full rock belt.
// The nearest point on each box gives rounded corners once we add the hull.
const satellite = [1.08, -.34, .45, -.36, .79];
const volumes = {
  request: [1.08, -.34, .88, -.59, .79],
  provider: [.81, -.61, 1.37, -.72, .72],
  archive: [2.3, -.71, .79, -.97, 2.2],
};

function gapToInstallation(node, x, y, z, normal) {
  const box = volumes[node.kind] ?? satellite;
  const dx = x - node.x, dy = y - (node.y ?? 0), dz = z - node.z;
  const ax = dx - clamp(dx, -box[0], box[0]);
  const ay = dy - clamp(dy, box[1], box[2]);
  const az = dz - clamp(dz, box[3], box[4]);
  const d = Math.sqrt(ax * ax + ay * ay + az * az);
  if (normal && d < SHIP_RADIUS) {
    normal.x = d ? ax / d : 0;
    normal.y = d ? ay / d : 1;
    normal.z = d ? az / d : 0;
  }
  return d || dy - box[2];
}

function keepClear(pilot, nodes, normal) {
  // Projects, satellites and their rings can share a fairly small volume.
  // Resolve contacts together without letting a secondary push tunnel back
  // into the first object. Keep tangential velocity for a glancing pass.
  for (let pass = 0; pass < 4; pass++) {
    let touched = false;
    for (const n of nodes) {
      let depth;
      if (solid(n)) {
        const d = distance(pilot, n);
        depth = clearance(n) - d;
        if (depth <= 1e-7) continue;
        normal.x = d ? (pilot.x - n.x) / d : 0;
        normal.y = 0;
        normal.z = d ? (pilot.z - n.z) / d : 1;
      } else {
        if (Math.abs(pilot.x - n.x) > 5 || Math.abs(pilot.z - n.z) > 5) continue;
        depth = SHIP_RADIUS - gapToInstallation(n, pilot.x, pilot.y, pilot.z, normal);
        if (depth <= 1e-7) continue;
      }
      touched = true;
      pilot.x += normal.x * depth;
      pilot.y = clamp(pilot.y + normal.y * depth, LOWEST, HIGHEST);
      pilot.z += normal.z * depth;
      const inward = Math.min(0, pilot.vx * normal.x + pilot.vy * normal.y + pilot.vz * normal.z);
      pilot.vx -= inward * normal.x;
      pilot.vy -= inward * normal.y;
      pilot.vz -= inward * normal.z;
    }
    if (!touched) break;
  }
}

// Lift the whole chase rig over a world that would pass between the camera
// and the ship. In the vertical plane of the boom each sphere cuts a circle.
// Its upper tangent is the minimum safe elevation. Ease in a little before
// contact, including when a moon grazes the boom from the side.
export function chaseLift(pilot, arm, nodes) {
  const back = Math.hypot(arm.x, arm.z);
  if (!back) return 0;
  const start = Math.atan2(arm.y, back), reach = Math.hypot(back, arm.y);
  let angle = start;
  const ease = (f) => {
    f = clamp(f, 0, 1);
    return f * f * (3 - 2 * f);
  };
  for (const node of nodes) {
    if (!solid(node)) continue;
    const x = node.x - pilot.x, z = node.z - pilot.z;
    const along = (x * arm.x + z * arm.z) / back;
    if (along <= 0) continue;
    const across = Math.abs(x * arm.z - z * arm.x) / back;
    const r = node.radius + .38;
    if (across > r + 1.38) continue;
    const up = (node.y ?? 0) - pilot.y;
    const d = Math.hypot(along, up);
    if (d > reach + r + 1.38) continue;
    const span = Math.sqrt((r + .16) ** 2 - Math.min(across, r) ** 2);
    const elevation = Math.atan2(up, along) + Math.asin(Math.min(1, span / d));
    const weight = ease(1 - (across - r) / 1.38) * ease(1 - (d - reach - r) / 1.38);
    angle = Math.max(angle, start + (elevation - start) * weight);
  }
  return angle - start;
}

export function approach(node, obstacles) {
  const pilot = { x: 0, y: 2.2, z: 0, vx: 0, vy: 0, vz: 0, heading: 0, pitch: 0, bank: 0, roll: 0, rollDir: 0 };
  if (!node) return pilot;
  // Place the starfighter directly in front of the target looking straight toward it,
  // clear of solid planets/moons in both chase and Cockpit views.
  let best = Infinity;
  const screenZ = (z, y) => (36 * z - 29 * y) / Math.hypot(36, 29);
  const planet = node.kind === "planet";
  const targetY = planet ? 2.4 : Math.max(-2.75, (node.y ?? 0) + 0.55);
  for (let i = 0; i < 24; i++) {
    const heading = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 12;
    for (const gap of planet ? [11.6, 12.6, 10.95] : [4.6, 5.6, 6.7, 7.8, 9]) {
      const x = node.x + Math.sin(heading) * gap;
      const z = node.z + Math.cos(heading) * gap;
      const above = screenZ(z - node.z, 2.8 - (node.y ?? 0));
      const goal = node.radius + (planet ? 2.1 : 2.83);
      let score = Math.abs(heading) * (planet ? 3.5 : 0.78) + Math.abs(above - goal);
      if (Math.abs(x - node.x) > 6) score += 10;
      if (obstacles.some((n) => solid(n) ? distance({ x, z }, n) <= clearance(n)
        : gapToInstallation(n, x, targetY, z) < SHIP_RADIUS)) continue;
      for (const n of obstacles) {
        const projected = Math.hypot(x - n.x, screenZ(z - n.z, 2.8 - (n.y ?? 0)));
        const radius = n.kind === "archive" ? 2.23 : n.radius;
        score += Math.max(0, radius + 2.26 - projected) * (n.id === node.id ? 60 : 12);
      }
      if (score < best) {
        best = score;
        Object.assign(pilot, { x, y: targetY, z, heading, pitch: Math.atan2((node.y ?? 0) - targetY - .45, gap - .4) });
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
  const normal = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < steps; i++) {
    const thrust = 1 - Math.exp(-(length ? 8 : 5.8) * dt);
    pilot.vx += (worldX * k - pilot.vx) * thrust;
    pilot.vz += (worldZ * k - pilot.vz) * thrust;

    // Drift settles at the current altitude. Repainting a parked cockpit
    // must never pull a low satellite approach back to the launch plane.
    const forwardSpeed = -(pilot.vx * sinH + pilot.vz * cosH);
    const targetVy = Math.abs(forwardSpeed) > 0.5 ? Math.sin(pilot.pitch) * forwardSpeed * 0.65 : 0;
    pilot.vy += (targetVy - pilot.vy) * (1 - Math.exp(-5 * dt));

    // Subtle yaw turn assistance when banking with A/D without breaking straight strafing
    const steerBank = clamp(ix * 0.9 + (input.aimX ?? 0) * 0.85, -1, 1);
    pilot.bank += (steerBank - pilot.bank) * (1 - Math.exp(-9 * dt));

    // Advance barrel roll if triggered
    if (pilot.roll > 0) {
      pilot.roll = Math.max(0, pilot.roll - dt / 0.56);
    }

    pilot.x += pilot.vx * dt;
    pilot.y = clamp(pilot.y + pilot.vy * dt, LOWEST, HIGHEST);
    pilot.z += pilot.vz * dt;

    keepClear(pilot, nodes, normal);
    pilot.x = clamp(pilot.x, bounds.left, bounds.right);
    pilot.z = clamp(pilot.z, bounds.back, bounds.front);
  }
  if (Math.hypot(pilot.vx, pilot.vz) < 0.017 && !length) pilot.vx = pilot.vz = 0;
  if (Math.abs(pilot.vy) < 0.012 && !length) pilot.vy = 0;
  if (Math.abs(pilot.bank) < 0.015 && !length) pilot.bank = 0;
  return !!(pilot.vx || pilot.vz || pilot.vy || pilot.bank || pilot.roll > 0 || length);
}

function nearestDock(x, y, z, nodes) {
  let best, gap = 2.65;
  for (const n of nodes) {
    const d = solid(n) ? Math.hypot(x - n.x, y - (n.y ?? 0), z - n.z) - n.radius
      : gapToInstallation(n, x, y, z);
    if (d > gap) continue;
    gap = d;
    best = n;
  }
  return best;
}

// Leave space on the glass for the next reticle before a fast pass
// enters its docking volume. Prediction never grants a docking action.
export function upcomingDock(pilot, nodes, seconds = .215) {
  const { x, y = 0, z, vx = 0, vy = 0, vz = 0 } = pilot;
  return nearestDock(x + vx * seconds, y + vy * seconds, z + vz * seconds, nodes);
}

export function dockable(pilot, nodes, currentId) {
  const { x, y = 0, z, vx = 0, vy = 0, vz = 0 } = pilot;
  const stop = nearestDock(x, y, z, nodes);
  if (!stop || stop.id === currentId || vx * vx + vy * vy + vz * vz < 1) return stop;
  // A high-speed pass can cross several docking volumes in a fraction of
  // a second. Offer the action only while the same target is in reach.
  return stop === upcomingDock(pilot, nodes, .19) ? stop : undefined;
}
