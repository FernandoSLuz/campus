// Package entry. A bundler cannot infer the deployed static folder from the
// build machine's module URL. Hosts can override this conventional public path.
import { mount } from "./panel.js";
export { validateSnapshot, SnapshotError, SNAPSHOT_VERSION } from "./validate.js";

export const mountCampus = mount.bind(null, "/campus/");
