import type { Snapshot, ViewOptions } from "./index.js";
export { validateSnapshot, SnapshotError, SNAPSHOT_VERSION } from "./index.js";
export type { Activity, Environment, Limit, Project, Provider, Session, Snapshot, ViewOptions } from "./index.js";

export interface EmbedOptions extends ViewOptions {
  /** Same-origin output folder of campus build-embed. Defaults to /campus/ in a bundle or the static module directory. */
  assets?: string | URL;
  /** Accessible name of this panel. Give different panels distinct titles. */
  title?: string;
  /** Called only when a user chooses the host action in a screen or History. */
  onOpenSession?: (sessionId: string) => void;
}
export interface CampusView extends Required<ViewOptions> {
  rendering: "webgl" | "text";
}
export interface CampusPanel {
  /** The current view. Superseded in-flight mounts reject with AbortError. */
  readonly ready: Promise<Readonly<CampusView>>;
  /** Replace the entire workspace. Safe to call before ready resolves. */
  update(next: Snapshot): void;
  /** Return false for an absent, archived or nested session, or while loading or suspended. */
  focusSession(id: string, options?: { details?: boolean }): boolean;
  setView(view: ViewOptions): Promise<Readonly<CampusView>>;
  /** Release the frame and its resources. Safe to call twice. */
  dispose(): void;
}
export function mountCampus(container: HTMLElement, initial: Snapshot, options?: EmbedOptions): CampusPanel;
