/** Read-only host metadata, independent of any native tool or rendering pack. */
export const SNAPSHOT_VERSION: 1;
export class SnapshotError extends Error {
  readonly path: string;
  constructor(path: string, reason: string);
}
export interface Environment {
  id: string;
  name: string;
}
interface EnvironmentMember {
  id: string;
  name: string;
  /** Required when the host supplies more than one environment. */
  environmentId?: string;
}
export type Project = EnvironmentMember;
export interface Limit {
  id: string;
  label: string;
  period?: "session" | "daily" | "weekly" | "monthly" | "other";
  /** Percentage consumed, from 0 to 100. */
  usedPercent: number;
  /** Unix milliseconds. */
  resetsAt?: number;
}
export interface Provider extends EnvironmentMember {
  status?: "ready" | "warning" | "offline" | "signed-out" | "missing";
  limits?: readonly Limit[];
}
export interface Activity {
  type: "terminal" | "edit" | "read" | "search" | "browser" | "delegate" | "mcp" | "other";
  label?: string;
}
export type Session = {
  id: string;
  title: string;
  projectId?: string;
  providerId?: string;
  model?: string;
  /** Unix milliseconds. */
  updatedAt?: number;
} & (
  | { status: "running"; parentId?: never; activity?: Activity; tokensPerSecond?: number }
  | { status: "running"; parentId: string; activity?: never; tokensPerSecond?: number }
  | { status: "archived"; parentId?: never; activity?: never; tokensPerSecond?: never }
  | { status?: "idle" | "paused" | "completed" | "error" | "question" | "approval";
      parentId?: string; activity?: never; tokensPerSecond?: never }
);
export interface Snapshot {
  version: 1;
  name?: string;
  environments?: readonly Environment[];
  projects?: readonly Project[];
  providers?: readonly Provider[];
  sessions: readonly Session[];
}
export interface ViewOptions {
  mode?: "isometric" | "explore" | "platform" | "flight";
  pack?: "studio" | "orbital";
}
export interface CampusOptions extends ViewOptions {
  /** Bind to 127.0.0.1 on a free port by default. */
  port?: number;
}
export interface CampusViewer {
  readonly port: number;
  readonly url: string;
  urlFor(view?: ViewOptions): string;
  /** Synchronous full replacement. Invalid input throws SnapshotError. */
  update(next: Snapshot): void;
  close(): Promise<void>;
}
/** Validate untrusted JSON and return a detached copy or throw SnapshotError. */
export function validateSnapshot(input: unknown): Snapshot;
export function startCampus(initial: Snapshot, options?: CampusOptions): Promise<CampusViewer>;
