// Translate the same read-only world and actions used by the map into stops.
// A stop carries an opaque ID and an optional host action, never a URL or HTML.
import { noAndar } from "../nucleo/mundo.js";
import { compararUso, nomeDoCentro, otherReports, outputSummary } from "../nucleo/uso.js";
import { T, percentual } from "../nucleo/textos.js";
import { janelaComPeriodo } from "../nucleo/texto.js";
import { isSessionView } from "./source.js";
import { capabilitiesFor, sessionCount } from "../nucleo/tools.js";

export const roomKey = (id) => `room/${id}`;
export const providerKey = (id) => `provider/${id}`;
export const projectKey = (id) => `project/${id}`;
export const environmentKey = (id) => `environment/${id}`;
export const archiveKey = (id) => `archive/${id}`;
const states = { trabalhando: "active", "precisa-de-voce": "waiting", erro: "error", concluido: "done" };

export const environmentStatus = (env) => env.alcancavel === false ? "Offline" :
  env.conversasLidas === false ? "Threads unavailable" : "Environment";

// Match the map's group and source rules. Activity always belongs to this
// instance, even if another machine supplies an explicitly attributed limit.
function providerReading(report, measured, disconnected) {
  const output = outputSummary(report.tarefas);
  const running = report.trabalhando != null ? T.uso.atividade(report.trabalhando)
    : report.mapped ? `${sessionCount(report.mapped)} on map` : T.uso.semLeitura;
  const activity = [running, T.uso.speed(output)].filter(Boolean).join(" · ");
  if (disconnected) return { output, caption: activity, signal: running };
  const other = !report.atual && otherReports(report.p, measured)[0];
  const source = other || report;
  // Live throughput belongs to the HUD and vents. Baking it into the sign
  // would rebuild the entire room on each change in token rate.
  if (!source.atual) return { output, caption: activity, signal: running };
  const from = other && T.uso.reportedBy(other.maquina.nome);
  const multiple = source.janelas.some((j) => j.indiceConta > 0);
  const balance = (j) => ({
    window: [multiple && T.uso.conta(j.indiceConta + 1), janelaComPeriodo(j)].filter(Boolean).join(" · "),
    left: T.uso.livre(percentual(1 - j.usado)), fraction: 1 - j.usado,
  });
  const balances = source.grupos.filter((g) => g.atual).map((g) => balance(g.atual));
  const main = balance(source.atual);
  const detail = [activity, from].filter(Boolean).join(" · ");
  const caption = [detail, ...balances.map((b) => `${b.window} · ${b.left}`)].join(" · ");
  // Put the source first so truncation cannot present a remote reading as local.
  const signal = from ? [from, main.left].join(" · ") : [main.left, main.window].join(" · ");
  return { output, caption, detail, balances, signal, mainBalance: { ...main, from: from || null } };
}

export function archiveCopy(world, project) {
  const local = isSessionView(world);
  const noun = local ? "history" : "archive";
  return {
    label: project ? `${project.nome} ${noun}` : local ? "Session history" : "Archived chats",
    caption: project ? `${project.arquivo} ${local ? "earlier sessions" : "archived"}` : local ? "History" : "Archive",
    action: `Browse ${noun}`,
  };
}

export function workspaceDirectory(world, host) {
  const sessions = isSessionView(world);
  const withUsage = capabilitiesFor(world).usage;
  const places = new Map();
  const environments = new Map(world.ambientes.map((a) => [a.id, a.nome]));
  const floors = new Map(world.projetos.map((p) => [p.id, { id: p.id, environment: p.ambiente, label: p.nome }]));
  const path = (...names) => names.filter(Boolean).join(" › ");
  function add(place) {
    places.set(place.id, place);
  }
  if (host.aoAbrirTela) {
    for (const room of noAndar(world)) {
      const floor = floors.get(room.projeto);
      if (!floor) continue;
      const request = Boolean(room.pedido && host.openRequest);
      add({
        id: roomKey(room.id), room: room.id, floor: floor.id, environment: floor.environment, kind: request ? "request" : "room",
        label: room.nome, caption: sessions && !withUsage && room.estado === "parado" ? "Saved" : T.estado[room.estado] ?? "Thread",
        path: path(environments.get(floor.environment), floor.label),
        status: request ? "waiting" : states[room.estado] ?? "idle",
        arrive: host.aoEscolher && (() => host.aoEscolher(room.id)),
        action: request ? "Open request" : sessions ? "Session details" : "View screen",
        ...(sessions ? { typeLabel: "Session" } : {}),
        activate: () => request ? host.openRequest(room.id) : host.aoAbrirTela(room.id),
      });
    }
  }
  if (host.aoVerUso && (!sessions || world.provedores.length || world.salas.some((s) => s.estado === "trabalhando"))) {
    const { linhas, medidas } = compararUso(world);
    const reports = new Map(linhas.map((line) => [line.p.id, line]));
    for (const provider of world.provedores) {
      const report = reports.get(provider.id);
      const label = nomeDoCentro(provider);
      add({
        id: providerKey(provider.id), provider: provider.id, kind: "provider", environment: provider.ambiente,
        label, path: path(environments.get(provider.ambiente), label !== provider.nome && provider.nome),
        status: report.trabalhando ? "active" : "idle",
        ...providerReading(report, medidas, world.disconnected),
        arrive: host.visitProvider && (() => host.visitProvider(provider.id)),
        action: withUsage ? "View usage" : "See sessions", activate: (model) => host.aoVerUso(provider.id, model),
      });
    }
    add({ id: "usage", kind: "usage", status: "idle", label: "Data centers", path: "All environments",
      caption: withUsage ? "Usage and activity" : "Session providers",
      action: withUsage ? "Compare usage" : "See providers", activate: () => host.aoVerUso() });
  }
  if (host.openArchive) {
    add({ id: "archive", kind: "archive", status: "idle", path: "All environments",
      ...archiveCopy(world), activate: () => host.openArchive() });
  }
  // Buildings and floors open at transit. Do not let long lists of projects
  // displace desks, racks or the two shared services from a physical route.
  const destinations = new Map(places);
  if (host.visitLocation) {
    for (const env of world.ambientes) {
      const id = environmentKey(env.id);
      destinations.set(id, { id, kind: "environment", label: env.nome, environment: env.id,
        caption: environmentStatus(env), arrive: () => host.visitLocation(env.id) });
    }
    for (const p of world.projetos) {
      if (!environments.has(p.ambiente) || p.id === `servidores:${p.ambiente}`) continue;
      const id = projectKey(p.id);
      const location = { floor: p.id, environment: p.ambiente, path: environments.get(p.ambiente) };
      if (p.history && !p.salas && host.openArchive) {
        const open = () => host.openArchive(p.id);
        const key = archiveKey(p.id);
        destinations.set(key, { ...location, id: key, kind: "archive", status: "idle",
          ...archiveCopy(world, p), arrive: open, activate: open });
        continue;
      }
      destinations.set(id, { ...location, id, kind: "project", label: p.nome,
        caption: p.salas === 0 ? "No active threads" : "Project", arrive: () => host.visitLocation(p.ambiente, p.id) });
      if (host.openArchive && p.arquivo > 0) {
        const key = archiveKey(p.id);
        destinations.set(key, { ...location, id: key, kind: "archive", status: "idle", ...archiveCopy(world, p),
          arrive: () => host.visitLocation(p.ambiente, p.id, key), activate: () => host.openArchive(p.id) });
      }
    }
  }
  const activeRooms = noAndar(world);
  const campus = {
    environments: world.ambientes.map((env) => {
      const envFloors = world.projetos
        .filter((p) => p.ambiente === env.id && p.id !== `servidores:${env.id}` && !(p.history && !p.salas))
        .map((p) => ({
          id: p.id,
          key: projectKey(p.id),
          label: p.nome,
          threadCount: activeRooms.filter((r) => r.projeto === p.id).length,
          archiveCount: p.arquivo ?? 0,
        }));
      const envProviders = [...places.values()]
        .filter((pl) => pl.kind === "provider" && pl.environment === env.id)
        .map((pl) => ({
          id: pl.id,
          label: pl.label,
          status: pl.status,
          signal: pl.signal ?? "",
          fraction: pl.mainBalance?.fraction ?? null,
        }));
      return {
        id: env.id,
        key: environmentKey(env.id),
        label: env.nome,
        local: Boolean(env.local),
        offline: env.alcancavel === false,
        alarm: Boolean(env.alarme),
        threadsUnavailable: env.conversasLidas === false,
        floorCount: envFloors.length,
        threadCount: envFloors.reduce((sum, f) => sum + f.threadCount, 0),
        floors: envFloors,
        providers: envProviders,
      };
    }),
  };
  return { places, floors, environments, destinations, campus };
}
