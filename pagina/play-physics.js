// Numeric player movement shared by the play modes.  This module deliberately
// has no DOM or Three.js dependency: the host owns rendering and respawning.

// The pressure suit has the widest shoulders. The employee's hair is
// the highest point, including the small take-off animation.
export const RADIUS = .39;
export const HEIGHT = 1.85;
const WALK_SPEED = 4.8;
const RUN_SPEED = 7.6;
const ACCELERATION = 34;
const AIR_ACCELERATION = 18;
const FRICTION = 28;
const GRAVITY = 21;
const JUMP_SPEED = 8.6;
const COYOTE_TIME = 0.1;
const JUMP_BUFFER = 0.12;
const EPSILON = 1e-7;

const number = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;
const prop = (value, key, fallback = 0) => number(value?.[key], fallback);
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

function rectContains(surface, x, z, radius = 0) {
  return x >= surface.minX - radius && x <= surface.maxX + radius &&
    z >= surface.minZ - radius && z <= surface.maxZ + radius;
}

function solidContains(solid, x, z, radius = 0) {
  return x > solid.minX - radius && x < solid.maxX + radius &&
    z > solid.minZ - radius && z < solid.maxZ + radius;
}

function verticalOverlap(player, solid) {
  return player.y < solid.maxY - EPSILON && player.y + HEIGHT > solid.minY + EPSILON;
}

function blockedAt(player, x, z, world) {
  return (world.solids ?? []).some((solid) => verticalOverlap(player, solid) && solidContains(solid, x, z, RADIUS));
}

function resolveAxis(player, axis, amount, world) {
  if (!amount) return;
  const before = player[axis];
  const candidate = before + amount;
  const alongX = axis === "x";
  const other = alongX ? player.z : player.x;
  let resolved = candidate;
  for (const solid of world.solids ?? []) {
    if (!verticalOverlap(player, solid)) continue;
    const crossMin = (alongX ? solid.minZ : solid.minX) - RADIUS;
    const crossMax = (alongX ? solid.maxZ : solid.maxX) + RADIUS;
    if (other <= crossMin || other >= crossMax) continue;
    const low = (alongX ? solid.minX : solid.minZ) - RADIUS;
    const high = (alongX ? solid.maxX : solid.maxZ) + RADIUS;
    if (before <= low + EPSILON) resolved = Math.min(resolved, low);
    else if (before >= high - EPSILON) resolved = Math.max(resolved, high);
    else {
      // A restored position can already be just inside a partition. Recover
      // through its nearest face, preserving motion parallel to the wall.
      const depth = Math.min(before - low, high - before);
      if (depth > Math.min(other - crossMin, crossMax - other)) continue;
      if (before - low <= high - before) resolved = Math.min(resolved, low);
      else resolved = Math.max(resolved, high);
    }
  }
  player[axis] = resolved;
  if (resolved !== candidate) player[alongX ? "vx" : "vz"] = 0;
}

function surfaceAt(world, x, z, y, canStep = false) {
  let best = null;
  for (const surface of world.surfaces ?? []) {
    if (!rectContains(surface, x, z, RADIUS)) continue;
    const top = number(surface.y);
    if (surface.step) {
      // Resolve a whole flight one tread at a time. The wider collision
      // radius is still used to catch a player landing close to an edge.
      if (canStep && rectContains(surface, x, z) && Math.abs(top - y) < .31) return surface;
      if (x < surface.minX || x > surface.maxX) continue;
    }
    // A one-way landing above a falling player's feet must not hide a lower
    // floor. Only allow a step up while already standing on another surface.
    if (top <= y + (canStep ? .55 : 0) + EPSILON && (!best || top > best.y)) best = surface;
  }
  return best;
}

function landOnSolids(world, x, z, fromY, toY) {
  let top = null;
  for (const solid of world.solids ?? []) {
    if (!solidContains(solid, x, z, RADIUS)) continue;
    if (fromY >= solid.maxY - EPSILON && toY <= solid.maxY + EPSILON) {
      if (top === null || solid.maxY > top) top = solid.maxY;
    }
  }
  return top;
}

export function createPlayer(spawn = {}) {
  return {
    x: number(spawn.x), y: number(spawn.y), z: number(spawn.z), yaw: number(spawn.yaw),
    vx: 0, vy: 0, vz: 0, grounded: false,
    // Publicly harmless state lets hosts display jump status without another
    // bookkeeping object; it is intentionally not part of the input contract.
    coyoteTime: 0, jumpBuffer: 0,
  };
}

// Live directories can resize a gallery while the player is in motion.
// Move the stairs with their passenger, but never reset a jump, a ride, a
// walk or the direction of the camera just because an old stop disappeared.
export function reconcilePlayer(player, before, after, stopId) {
  if (player.stairTrip && before.stair && after.stair) {
    const shift = after.stair.topX - before.stair.topX;
    player.x += shift;
    player.stairTrip.x += shift;
    return;
  }
  if (player.liftTarget != null) return;
  const old = before.anchors.find((a) => a.id === stopId);
  const next = after.anchors.find((a) => a.id === stopId);
  if (old && next && player.grounded && !player.vx && !player.vz &&
      Math.hypot(old.x - player.x, old.y - player.y, old.z - player.z) < .025) {
    // A traveller standing on a pad stays at the selected destination.
    // Preserve their own rotation relative to the counter in its new bay.
    player.x = next.x;
    player.y = next.y;
    player.z = next.z;
    player.yaw += number(next.yaw) - number(old.yaw);
  }
  const lane = after.lanes?.findLast((s) => player.y >= s.y - EPSILON);
  if (lane) player.x = clamp(player.x, lane.minX + RADIUS, lane.maxX - RADIUS);
  // An occupied alcove can become a solid storage bank after a refresh.
  // Slide to the first free position on its own path to the central aisle.
  if (!lane && blockedAt(player, player.x, player.z, after)) {
    const start = player.x;
    for (let distance = .1; distance < Math.abs(start) + .1; distance += .1) {
      const x = Math.sign(start) * Math.max(0, Math.abs(start) - distance);
      if (!blockedAt(player, x, player.z, after)) {
        player.x = x;
        player.vx = 0;
        return;
      }
    }
  }
}

// Do not offer a new action for a split second after landing at the
// outgoing edge of a desk. The current position always gates activation.
// Forecast only the next 150 ms, so arriving or stopping needs no timer.
export function inReach(player, x, z, radius, active) {
  const dx = x - player.x, dz = z - player.z;
  const r2 = radius * radius;
  if (dx * dx + dz * dz > r2) return false;
  if (active) return true;
  const nextX = dx - player.vx * .15, nextZ = dz - player.vz * .15;
  return nextX * nextX + nextZ * nextZ <= r2;
}

export function clearApproach(player, stop, solids) {
  const dx = stop.x - player.x, dz = stop.z - player.z;
  const d = Math.hypot(dx, dz);
  if (d < .01) return true;
  return cameraDistance({ x: player.x, y: player.y + 1.32, z: player.z },
    { x: dx, y: 0, z: dz }, d, solids) >= d;
}

export function inElevator(world, x, z, y) {
  for (const shaft of world.elevators ?? []) {
    if (x >= shaft.minX && x <= shaft.maxX && z >= shaft.minZ && z <= shaft.maxZ &&
      y >= shaft.minY - 0.15 && y <= shaft.maxY + 0.15) return shaft;
  }
  return null;
}

// Walk into the stair flight, follow its incline, then turn back onto the
// landing. In side view this same path takes the walker behind the corridor.
// Enter, the action button and W/S all use these endpoints and the same rail.
function walkStairs(player, input, world, dt) {
  const flight = world.stair;
  if (!flight) return false;
  const { topX, bottomX, rise, z } = flight;
  if (!player.stairTrip && player.grounded && !input.jump &&
      (player.takeStairs || Math.abs(number(input.x)) < .55 && !!input.up !== !!input.down)) {
    const ascending = player.y < rise / 2;
    const landing = world.portals.find((p) => p.kind === "stairs" && p.y === player.y);
    if (landing && Math.hypot(landing.x - player.x, player.z) <= landing.radius &&
        (player.takeStairs || (ascending ? input.up : input.down))) {
      player.stairTrip = { ascending, x: player.x, z: player.z, time: 0 };
      player.coyoteTime = player.jumpBuffer = 0;
    }
    player.takeStairs = false;
  }
  const trip = player.stairTrip;
  if (!trip) return false;
  const enter = .51, climb = flight.steps * .216, leave = .49;
  const t = trip.time = Math.min(enter + climb + leave, trip.time + dt);
  const mix = (a, b, s) => a + (b - a) * s;
  const blend = (f) => f * f * (3 - 2 * f);
  const from = trip.ascending ? bottomX : topX;
  const to = trip.ascending ? topX : bottomX;
  const h = trip.ascending ? rise : 0;
  const x0 = player.x, z0 = player.z, y0 = player.y;
  trip.step = t >= enter && t < enter + climb ? (t - enter) * flight.steps / climb : null;
  trip.align = t >= enter - .163 && t < enter + climb;
  player.grounded = t >= enter + climb + leave;
  if (t < enter) {
    const f = blend(t / enter);
    player.x = mix(trip.x, from, f);
    player.z = mix(trip.z, z, f);
  } else if (t < enter + climb) {
    const f = (t - enter) / climb;
    player.x = mix(from, to, f);
    player.z = z;
    player.y = mix(rise - h, h, f);
  } else {
    const f = player.grounded ? 1 : blend((t - enter - climb) / leave);
    player.x = to + f * (trip.ascending ? -.66 : .29);
    player.z = z * (1 - f);
    player.y = h;
  }
  const inv = dt && !player.grounded ? 1 / dt : 0;
  player.vx = (player.x - x0) * inv;
  player.vz = (player.z - z0) * inv;
  player.vy = (player.y - y0) * inv;
  if (player.grounded) player.stairTrip = null;
  return true;
}

export function stepPlayer(player, input = {}, world = {}, dt = 0, options = {}) {
  const delta = clamp(number(dt), 0, 0.08);
  const platform = Boolean(options.platform);
  const side = Boolean(options.side);
  if (platform && walkStairs(player, input, world, delta)) return false;
  const shaft = platform ? inElevator(world, player.x, player.z, player.y) : null;
  // Start from a landing, never catch a character jumping past the shaft.
  // One deliberate tap is enough for touch users. Keep the cabin on its rail
  // until it docks, even if the stick is released part-way through the ride.
  if (!shaft) player.liftTarget = null;
  if (shaft && player.grounded && !input.jump && Math.abs(number(input.x)) < .55) {
    if (input.up && !input.down && player.y < shaft.maxY - EPSILON) player.liftTarget = shaft.maxY;
    if (input.down && !input.up && player.y > shaft.minY + EPSILON) player.liftTarget = shaft.minY;
  }
  if (shaft && player.liftTarget != null) {
    const gap = player.liftTarget - player.y;
    const speed = 3.8;
    player.vx = player.vz = player.jumpBuffer = player.coyoteTime = 0;
    // Board before leaving either landing. Walking the rider to the same
    // spot from both directions keeps their shoulder clear of the bridge.
    const dx = number(shaft.boardX, player.x) - player.x;
    const dz = number(shaft.boardZ, player.z) - player.z;
    const remaining = Math.hypot(dx, dz);
    if (remaining > EPSILON) {
      const step = Math.min(remaining, speed * delta) / remaining;
      player.vx = delta > 0 ? dx * step / delta : 0;
      player.vz = delta > 0 ? dz * step / delta : 0;
      player.x += dx * step;
      player.z += dz * step;
      player.vy = 0;
      player.grounded = false;
      return false;
    }
    player.grounded = Math.abs(gap) <= speed * delta + EPSILON;
    player.vy = player.grounded ? 0 : Math.sign(gap) * speed;
    player.y = player.grounded ? player.liftTarget : player.y + player.vy * delta;
    if (player.grounded) player.liftTarget = null;
    return false;
  }
  const ix = number(input.x);
  const vertical = shaft && Math.abs(ix) < .55 && (input.up || input.down) && !input.jump;
  const iz = side || vertical ? 0 : number(input.z);
  const length = Math.hypot(ix, iz);
  const nx = length > 1 ? ix / length : ix;
  const nz = length > 1 ? iz / length : iz;
  const target = (input.run ? RUN_SPEED : WALK_SPEED);
  // Explore worlds use a single broad walkable rectangle. Keep the capsule
  // inside it rather than letting a harmless edge walk become a respawn.
  const bounds = platform ? world.lanes?.findLast((s) => player.y >= s.y - EPSILON) ?? world.lanes?.[0]
    : world.surfaces?.length === 1 ? world.surfaces[0] : null;
  const tx = nx * target, tz = nz * target;
  const acceleration = player.grounded ? ACCELERATION : AIR_ACCELERATION;
  const approach = (value, goal, amount) => value < goal ? Math.min(value + amount, goal) : Math.max(value - amount, goal);
  player.vx = approach(player.vx, tx, acceleration * delta);
  player.vz = approach(player.vz, tz, acceleration * delta);
  if (!length) {
    const slow = FRICTION * delta;
    player.vx = Math.abs(player.vx) <= slow ? 0 : player.vx - Math.sign(player.vx) * slow;
    player.vz = Math.abs(player.vz) <= slow ? 0 : player.vz - Math.sign(player.vz) * slow;
  }
  if (side) { if (!world.lanes) player.z = 0; player.vz = 0; }

  const dropThrough = Boolean(platform && input.down && input.jump && player.grounded &&
    surfaceAt(world, player.x, player.z, player.y)?.oneWay);

  player.coyoteTime = player.grounded ? COYOTE_TIME : Math.max(0, player.coyoteTime - delta);
  player.jumpBuffer = (input.jump && !dropThrough) ? JUMP_BUFFER : Math.max(0, player.jumpBuffer - delta);
  if (dropThrough) {
    player.y -= 0.14;
    player.vy = -1.6;
    player.grounded = false;
    player.coyoteTime = 0;
    player.jumpBuffer = 0;
  } else if (platform && player.jumpBuffer > 0 && (player.grounded || player.coyoteTime > 0)) {
    player.vy = JUMP_SPEED;
    player.grounded = false;
    player.coyoteTime = 0;
    player.jumpBuffer = 0;
  }

  const oldY = player.y;
  if (platform || !player.grounded) player.vy -= GRAVITY * delta;
  resolveAxis(player, "x", player.vx * delta, world);
  resolveAxis(player, "z", player.vz * delta, world);
  if (bounds) {
    const x = clamp(player.x, bounds.minX + RADIUS, bounds.maxX - RADIUS);
    const z = clamp(player.z, bounds.minZ + RADIUS, bounds.maxZ - RADIUS);
    if (player.x !== x) player.vx = 0;
    if (player.z !== z) player.vz = 0;
    player.x = x;
    player.z = z;
  }
  const nextY = player.y + player.vy * delta;
  let landed = null;
  if (player.vy <= 0) {
    const surface = surfaceAt(world, player.x, player.z, oldY, player.grounded);
    const descendingOntoSurface = surface && oldY >= surface.y - EPSILON && nextY <= surface.y + EPSILON;
    const steppingUp = surface && player.grounded && surface.y > oldY && surface.y - oldY <= 0.55 + EPSILON;
    const steppingDown = surface?.step && player.grounded && surface.y < oldY && oldY - surface.y < .31;
    if (descendingOntoSurface || steppingUp || steppingDown) landed = surface.y;
    const solidTop = landOnSolids(world, player.x, player.z, oldY, nextY);
    if (solidTop !== null && (landed === null || solidTop > landed)) landed = solidTop;
  }
  if (landed !== null) {
    player.y = landed;
    player.vy = 0;
    player.grounded = true;
    player.coyoteTime = COYOTE_TIME;
  } else {
    player.y = nextY;
    player.grounded = false;
  }
  return player.y < number(world.fallY, -Infinity);
}

export function cameraDistance(origin, direction, maxDistance, solids = []) {
  const max = Math.max(0, number(maxDistance));
  const ox = prop(origin, "x"), oy = prop(origin, "y"), oz = prop(origin, "z");
  const dx = prop(direction, "x"), dy = prop(direction, "y"), dz = prop(direction, "z");
  const length = Math.hypot(dx, dy, dz);
  if (!length || !max) return max;
  const ux = dx / length, uy = dy / length, uz = dz / length;
  let safe = max;
  for (const box of solids ?? []) {
    const pad = 0.08;
    const minX = number(box.minX) - pad, maxX = number(box.maxX) + pad;
    const minY = number(box.minY) - pad, maxY = number(box.maxY) + pad;
    const minZ = number(box.minZ) - pad, maxZ = number(box.maxZ) + pad;
    let enter = -Infinity, exit = Infinity;
    for (const [o, d, lo, hi] of [[ox, ux, minX, maxX], [oy, uy, minY, maxY], [oz, uz, minZ, maxZ]]) {
      if (Math.abs(d) < EPSILON) { if (o < lo || o > hi) { enter = Infinity; break; } }
      else { const a = (lo - o) / d, b = (hi - o) / d; enter = Math.max(enter, Math.min(a, b)); exit = Math.min(exit, Math.max(a, b)); }
    }
    if (enter <= exit && exit >= 0 && enter <= max) safe = Math.min(safe, Math.max(0, enter));
  }
  return clamp(safe, 0, max);
}
