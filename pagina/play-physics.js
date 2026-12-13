// Numeric player movement shared by the play modes.  This module deliberately
// has no DOM or Three.js dependency: the host owns rendering and respawning.

const RADIUS = 0.33;
const HEIGHT = 1.75;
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
  const other = axis === "x" ? player.z : player.x;
  const x = axis === "x" ? candidate : other;
  const z = axis === "z" ? candidate : other;
  if (!blockedAt(player, x, z, world)) {
    player[axis] = candidate;
    return;
  }

  // Move to the nearest safe face of each intersected box.  Keeping the
  // correction conservative prevents tunnelling at the maximum frame step.
  let resolved = candidate;
  for (const solid of world.solids ?? []) {
    if (!verticalOverlap(player, solid)) continue;
    const cross = axis === "x"
      ? other > solid.minZ - RADIUS && other < solid.maxZ + RADIUS
      : other > solid.minX - RADIUS && other < solid.maxX + RADIUS;
    if (!cross) continue;
    if (axis === "x") {
      if (amount > 0 && before <= solid.minX - RADIUS + EPSILON && candidate > solid.minX - RADIUS) resolved = Math.min(resolved, solid.minX - RADIUS);
      if (amount < 0 && before >= solid.maxX + RADIUS - EPSILON && candidate < solid.maxX + RADIUS) resolved = Math.max(resolved, solid.maxX + RADIUS);
    } else {
      if (amount > 0 && before <= solid.minZ - RADIUS + EPSILON && candidate > solid.minZ - RADIUS) resolved = Math.min(resolved, solid.minZ - RADIUS);
      if (amount < 0 && before >= solid.maxZ + RADIUS - EPSILON && candidate < solid.maxZ + RADIUS) resolved = Math.max(resolved, solid.maxZ + RADIUS);
    }
  }
  player[axis] = resolved;
  player[axis === "x" ? "vx" : "vz"] = 0;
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

function inElevator(world, x, z, y) {
  for (const shaft of world.elevators ?? []) {
    if (x >= shaft.minX && x <= shaft.maxX && z >= shaft.minZ && z <= shaft.maxZ &&
      y >= shaft.minY - 0.15 && y <= shaft.maxY + 0.15) return shaft;
  }
  return null;
}

export function stepPlayer(player, input = {}, world = {}, dt = 0, options = {}) {
  const delta = clamp(number(dt), 0, 0.08);
  const platform = Boolean(options.platform);
  const side = Boolean(options.side);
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
  const exploreBounds = !platform && (world.surfaces ?? []).length === 1 ? world.surfaces[0] : null;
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
  if (side) { player.z = 0; player.vz = 0; }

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
  if (exploreBounds) {
    player.x = clamp(player.x, exploreBounds.minX + RADIUS, exploreBounds.maxX - RADIUS);
    player.z = clamp(player.z, exploreBounds.minZ + RADIUS, exploreBounds.maxZ - RADIUS);
  }
  if (side) { player.z = 0; player.vz = 0; }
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
