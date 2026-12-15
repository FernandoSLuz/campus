// Run from this checkout with node examples/snapshot/host.mjs.
import { startCampus } from "campus/api";

const workspace = {
  version: 1, name: "Sketchbook",
  sessions: [{ id: "map", title: "Draw the map", status: "running", tokensPerSecond: 24 }],
};
const viewer = await startCampus(workspace, { mode: "explore" });
console.log(viewer.url);
const finished = setTimeout(() => {
  viewer.update({ ...workspace, sessions: [{ id: "map", title: "Draw the map", status: "completed" }] });
}, 6000);

function stop() {
  clearTimeout(finished);
  return viewer.close();
}
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
