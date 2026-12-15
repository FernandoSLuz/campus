// Unbundled entry. Resolve the frame next to this file, even in a nested app.
import { mount } from "./api/panel.js";
export { validateSnapshot, SnapshotError, SNAPSHOT_VERSION } from "./api/validate.js";

export const mountCampus = mount.bind(null, new URL("./", import.meta.url));
