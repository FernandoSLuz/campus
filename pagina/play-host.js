import { createGame } from "./play.js";
import { workspaceDirectory, roomKey, providerKey, projectKey, environmentKey } from "./play-directory.js";

// The host speaks in floors, rooms and providers. Only this bridge needs to
// know how to turn those selections into an arrival in a character mode.
export function start(canvas, host, style) {
  const game = createGame(canvas, { ...host, selectStop: visit }, style);
  let directory, floor, selected, environment;
  function visit(id, model) {
    const place = directory?.destinations.get(id);
    if (!place) return false;
    selected = id;
    floor = place.floor ?? floor;
    environment = directory.floors.get(floor)?.environment ?? place.environment;
    game.update(directory, floor, selected, true, model, environment);
    return true;
  }
  return {
    mostrar(world, changes, next) {
      directory = workspaceDirectory(world, host);
      // A rail arrival can occupy an extension bay without calling visit().
      // Preserve it on the next feed tick while the traveller is still there.
      const at = directory.places.get(game.location());
      if (next === floor && (at?.room || at?.provider) &&
          (at.floor == null || at.floor === next) && (!at.environment || at.environment === environment)) selected = at.id;
      if (next !== floor || !directory.destinations.has(selected)) selected = null;
      floor = next;
      environment = directory.floors.get(next)?.environment ?? (directory.environments.has(environment) ? environment : null);
      game.update(directory, floor, selected, false, null, environment);
    },
    focar(id) { return visit(roomKey(id)); },
    abrirTela(id) { if (!visit(roomKey(id))) return false; host.aoAbrirTela(id); return true; },
    verProvedor(id, model) { return visit(providerKey(id), model); },
    find: game.find,
    destination() {
      const at = game.location();
      if (at && directory?.destinations.has(at)) return at;
      if (floor && directory?.destinations.has(projectKey(floor))) return projectKey(floor);
      return environment ? environmentKey(environment) : null;
    },
    nivel: () => !floor && environment ? { nivel: "predio", campus: true, predio: environment,
      foco: { nivel: "campus" }, mapUsage: environment } : { nivel: "andar", campus: false },
    irPara({ nivel, id, project, stop }) {
      if (nivel === "campus") { game.home(); return true; }
      if (nivel !== "predio" || !directory?.environments.has(id)) return false;
      if (stop) return visit(stop);
      if (project) return visit(projectKey(project));
      if (directory.floors.get(floor)?.environment !== id) floor = null;
      return visit(environmentKey(id));
    },
    cobrir: game.cover, definirMovimento: game.motion, definirLeve: game.setLight,
    leve: game.light, medidas: game.metrics, fechar: game.dispose,
  };
}
