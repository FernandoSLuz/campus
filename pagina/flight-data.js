import { projectSignal } from "./world-signals.js";
import { workspaceDirectory, roomKey, archiveKey, archiveCopy, environmentStatus } from "./play-directory.js";

export const planetKey = (id) => `planet/${id}`;
export const moonKey = (id) => `moon/${id}`;
export const separation = 44;
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function buildAtlas(world, host) {
  const { places, floors, harnessFor } = workspaceDirectory(world, host);
  const bodies = new Map(), planets = [], moons = new Map();
  const add = (body) => { bodies.set(body.id, body); return body; };
  const home = (world.ambientes.find((a) => a.local) ?? world.ambientes[0])?.id;
  const columns = Math.ceil(Math.sqrt(world.ambientes.length));
  for (const env of world.ambientes) {
    const i = planets.length;
    const planet = add({
      id: planetKey(env.id), kind: "planet", environment: env.id, label: env.nome,
      caption: environmentStatus(env,world.modo),
      offline: env.alcancavel === false, action: "Browse system",
      x: i % columns * separation, z: Math.floor(i / columns) * separation,
      y: -1.6, radius: 4.35, index: i, moons: [], providers: [],
    });
    planets.push(planet);
  }
  for (const p of world.projetos) {
    const planet = bodies.get(planetKey(p.ambiente));
    if (!planet || p.id === `servidores:${p.ambiente}`) continue;
    const moon = add({
      id: moonKey(p.id), floor: p.id, environment: p.ambiente, kind: "moon",
      label: p.nome, path: planet.label, caption: "Project", action: "Browse project",
      arrive: host.aoIrAoAndar && (() => host.aoIrAoAndar(p.id)), satellites: [],
    });
    moons.set(p.id, moon);
    planet.moons.push(moon);
    if (host.openArchive && p.arquivo) {
      moon.belt = add({
        id: archiveKey(p.id), kind: "archive", floor: p.id, environment: p.ambiente,
        ...archiveCopy(world, p), path: planet.label, activate: () => host.openArchive(p.id),
      });
    }
  }
  const crew = new Map(world.salas.map((s) => [roomKey(s.id), s.subagentes?.total ?? 0]));
  for (const place of places.values()) {
    const environment = place.environment ?? floors.get(place.floor)?.environment ?? home;
    const item = add({ ...place, environment, crew: crew.get(place.id) ?? 0 });
    if (place.kind === "provider") bodies.get(planetKey(environment))?.providers.push(item);
    if (place.floor) moons.get(place.floor)?.satellites.push(item);
  }
  const rooms = new Map();
  for(const room of world.salas) if (!room.arquivada) {
    if (!rooms.has(room.projeto)) rooms.set(room.projeto,[]);
    rooms.get(room.projeto).push(room);
  }
  for(const planet of planets) {
    const local = [];
    for(const moon of planet.moons) {
      const list=rooms.get(moon.floor) ?? [];
      moon.stats=projectSignal(list,harnessFor);
      moon.context=moon.stats.summary;
      local.push(...list);
    }
    planet.stats=projectSignal(local,harnessFor);
    planet.context=planet.stats.summary;
  }
  return { bodies, planets, home };
}

// A physical orbit has a fixed number of slots. The full chart stays
// searchable, including a selected destination outside the first page.
function visible(items, chosen, count) {
  const list = items.slice(0, count);
  if (chosen && !list.some((item) => item.id === chosen.id)) {
    const match = items.find((item) => item.id === chosen.id);
    if (match) list[count - 1] = match;
  }
  return list;
}
export function orbitHeight(x, z) { return -1.6 + .27 * x - .185 * z; }
export function sector(planet, target) {
  if (!planet) return [];
  const nodes = [planet];
  const moon = planet.moons.find((m) => m.floor === target?.floor);
  const angles = [.39, 2.75, -1.96, -.97, 2.04, -2.83, -.25];
  visible(planet.moons, moon, angles.length).forEach((project, i) => {
    const angle = angles[i], dx = Math.cos(angle), dz = Math.sin(angle);
    const x = planet.x + dx * 11, z = planet.z + dz * 11;
    nodes.push({ ...project, x, z, y: 0, radius: 1.18 });
    visible(project.satellites, target, 3).forEach((chat, j) => {
      const a = angle + [1.52, -.99, .26][j];
      nodes.push({ ...chat, x: x + Math.cos(a) * 2.66, z: z + Math.sin(a) * 2.66, y: .25, radius: .58 });
    });
    if (project.belt) nodes.push({ ...project.belt, x: x + dx * 5, z: z + dz * 5, y: -.8, radius: 1.2 });
  });
  visible(planet.providers, target, 5).forEach((provider, j) => {
    const r = 5.65 + j * .48, angle = [.55, 3.15, -1.04, 2.07, -2.53][j];
    const dx = Math.cos(angle) * r, dz = Math.sin(angle) * r;
    nodes.push({ ...provider, x: planet.x + dx, z: planet.z + dz, y: orbitHeight(dx, dz), radius: .78, orbit: r });
  });
  return nodes;
}

// Never use the closest planet to decide which scenery exists. Build this
// only on a new snapshot or explicit chart selection, never during steering.
export function orbitalScene(atlas, target) {
  const systems = new Map();
  const bodies = [];
  for (const planet of atlas.planets) {
    const group = sector(planet, target);
    systems.set(planet.id, group);
    bodies.push(...group);
  }
  const key = JSON.stringify(bodies.map((n) =>
    [n.id, n.kind, n.x, n.y, n.z, n.radius, Math.min(3, n.crew ?? 0), n.design?.key, n.task?.type, n.equipment?.models.length, n.equipment?.agents, n.equipment?.disabled]));
  return { systems, bodies, key, byId: new Map(bodies.map((n) => [n.id, n])) };
}

// Use a camera-to-object segment, including planets whose centres project
// outside the viewport. A 2D disc alone lets far labels shine through the
// curved horizon and can hide a station in front of its own planet.
export function inPlanetShadow(eye, body, planets, inset = 0) {
  const x = body.x - eye.x, y = body.y - eye.y, z = body.z - eye.z;
  const length2 = x * x + y * y + z * z;
  if (length2 < .0001) return false;
  for (const p of planets) {
    if (p.id === body.id) continue;
    const a = p.x - eye.x, b = p.y - eye.y, c = p.z - eye.z;
    const t = (a * x + b * y + c * z) / length2;
    if (t <= 0 || t >= 1) continue;
    const dx = a - t * x, dy = b - t * y, dz = c - t * z;
    if (dx * dx + dy * dy + dz * dz < (p.radius + inset) ** 2) return true;
  }
  return false;
}

// Compass bearings are relative to the nose. A target directly ahead has
// zero bearing even after yawing through a full revolution.
export function bearingTo(pilot, target) {
  const dx = target.x - pilot.x, dz = target.z - pilot.z;
  const angle = Math.atan2(dx, -dz) + pilot.heading;
  return { degrees: Math.round(Math.atan2(Math.sin(angle), Math.cos(angle)) * 180 / Math.PI),
    range: Math.round(Math.hypot(dx, dz, target.y - pilot.y)) };
}

export function nearestPlanet(planets, point) {
  return planets.reduce((best, p) => !best || distance(point, p) < distance(point, best) ? p : best, null);
}

const types = { planet: "Planet", moon: "Moon", provider: "Ring", room: "Satellite", request: "Satellite", archive: "Asteroids" };
export function chartEntries(atlas, scope) {
  const entries = new Map();
  for (const item of atlas.bodies.values()) {
    if (scope?.kind === "planet" && item.environment !== scope.environment) continue;
    if (scope?.kind === "moon" && item.floor !== scope.floor) continue;
    if (scope && (scope.id === item.id || ["archive", "usage"].includes(item.id))) continue;
    const kind = item.id === "archive" ? null : types[item.kind];
    const crew = item.crew ? `${item.crew} subagent${item.crew === 1 ? "" : "s"}` : null;
    entries.set(item.id, { ...item, caption: [kind, item.caption, crew].filter(Boolean).join(" · "),
      detail: item.detail && [kind, item.detail].filter(Boolean).join(" · ") });
  }
  return entries;
}
