// Translate the same read-only world and actions used by the map into stops.
// A stop carries an opaque ID and an optional host action, never a URL or HTML.
import { noAndar } from "../nucleo/mundo.js";
import { compararUso, nomeDoCentro, outputSummary } from "../nucleo/uso.js";
import { T } from "../nucleo/textos.js";

export const roomKey = (id) => `room/${id}`;
export const providerKey = (id) => `provider/${id}`;
const states = { trabalhando: "active", "precisa-de-voce": "waiting", erro: "error", concluido: "done" };

export function workspaceDirectory(world, host) {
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
        id: roomKey(room.id), floor: floor.id, kind: request ? "request" : "room",
        label: room.nome, caption: T.estado[room.estado] ?? "Thread",
        path: path(environments.get(floor.environment), floor.label),
        status: request ? "waiting" : states[room.estado] ?? "idle",
        arrive: host.aoEscolher && (() => host.aoEscolher(room.id)),
        action: request ? "Open request" : "View screen",
        activate: () => request ? host.openRequest(room.id) : host.aoAbrirTela(room.id),
      });
    }
  }
  if (host.aoVerUso) {
    const reports = new Map(compararUso(world).linhas.map((line) => [line.p.id, line]));
    for (const provider of world.provedores) {
      const report = reports.get(provider.id);
      const running = report?.trabalhando;
      add({
        id: providerKey(provider.id), kind: "provider", environment: provider.ambiente,
        label: nomeDoCentro(provider), path: path(environments.get(provider.ambiente), provider.nome),
        status: running ? "active" : "idle", output: outputSummary(report?.tarefas ?? []),
        caption: running == null ? "Activity unavailable" : `${running} running`,
        arrive: host.visitProvider && (() => host.visitProvider(provider.id)),
        action: "View usage", activate: (model) => host.aoVerUso(provider.id, model),
      });
    }
    add({ id: "usage", kind: "usage", status: "idle", label: "Data centers", path: "All environments",
      caption: "Usage and activity", action: "Compare usage", activate: () => host.aoVerUso() });
  }
  if (host.openArchive) {
    add({ id: "archive", kind: "archive", status: "idle", label: "Archived chats", path: "All environments",
      caption: "Archive", action: "Browse archive", activate: () => host.openArchive() });
  }
  return { places, floors };
}
