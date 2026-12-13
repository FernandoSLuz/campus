import { createGame } from "./play.js";
import { workspaceDirectory, roomKey, providerKey } from "./play-directory.js";

// The host speaks in floors, rooms and providers. Only this bridge needs to
// know how to turn those selections into an arrival in a character mode.
export function start(canvas, host, style) {
  const game = createGame(canvas, host, style);
  let directory, floor, selected;
  function visit(id, model) {
    const place = directory?.places.get(id);
    if (!place) return false;
    selected = id;
    floor = place.floor ?? floor;
    game.update(directory, floor, selected, true, model);
    return true;
  }
  return {
    mostrar(world, changes, next) {
      directory = workspaceDirectory(world, host);
      if (next !== floor || !directory.places.has(selected)) selected = null;
      floor = next;
      game.update(directory, floor, selected);
    },
    focar(id) { return visit(roomKey(id)); },
    abrirTela(id) { if (!visit(roomKey(id))) return false; host.aoAbrirTela(id); return true; },
    verProvedor(id, model) { return visit(providerKey(id), model); },
    nivel: () => ({ nivel: "andar", campus: false }),
    irPara({ nivel }) { if (nivel === "campus") game.home(); return true; },
    cobrir: game.cover, definirMovimento: game.motion, definirLeve: game.setLight,
    leve: game.light, medidas: game.metrics, fechar: game.dispose,
  };
}
