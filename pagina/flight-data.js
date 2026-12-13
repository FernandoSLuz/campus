import { workspaceDirectory, roomKey, archiveKey, environmentStatus } from "./play-directory.js";

export const planetKey = (id) => `planet/${id}`;
export const moonKey = (id) => `moon/${id}`;
export const separation = 44;
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export function buildAtlas(world, host) {
  const { places, floors } = workspaceDirectory(world, host);
  const bodies = new Map(), planets = [], moons = new Map();
  const add = (body) => { bodies.set(body.id, body); return body; };
  const home = (world.ambientes.find((a) => a.local) ?? world.ambientes[0])?.id;
  const columns = Math.ceil(Math.sqrt(world.ambientes.length));
  for (const env of world.ambientes) {
    const i = planets.length;
    const planet = add({
      id: planetKey(env.id), kind: "planet", environment: env.id, label: env.nome,
      caption: environmentStatus(env),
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
        label: `${p.nome} archive`, path: planet.label, caption: `${p.arquivo} archived`,
        action: "Browse archive", activate: () => host.openArchive(p.id),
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
  return { bodies, planets, home };
}

// Only the local system needs detailed meshes. Keep chart entries complete
// and bring a selected object into the last slot of its own orbit on demand.
function visible(items, chosen, count) {
  const list = items.slice(0, count);
  if (chosen && !list.some((item) => item.id === chosen.id)) {
    const match = items.find((item) => item.id === chosen.id);
    if (match) list[count - 1] = match;
  }
  return list;
}
export function orbitHeight(x, z) { return -1.6 + .32 * x + .38 * z; }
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
