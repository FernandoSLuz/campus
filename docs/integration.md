# Add “Open in Campus” to a tool

Campus turns a small JSON export into a local, read-only workspace. Your application owns its storage, authentication and actions. It can show a single session without a custom Campus reader. The same export works in Isometric, Explore, Platform and Flight.

## Install the SDK

With Node.js 24 or 26, download `Campus-0.1.0-rc.3-SDK.tgz` from the [release assets](install.md#pick-a-download). Place it next to your project’s `package.json` and run the following command.

```sh
npm install --ignore-scripts ./Campus-0.1.0-rc.3-SDK.tgz
```

Use the downloaded file to avoid installing an unrelated registry package by name. npm needs registry access or a populated cache for Three.js. The SDK provides the CLI, `campus/api` and `campus/embed`. The offline demo and RC2 installers do not expose this API.

For a Campus source checkout, run `npm ci --ignore-scripts` and substitute `node bin/campus.mjs` for `npx --no-install campus` below.

## Try it in a minute

Save this as `workspace.json` in a private directory.

```json
{
  "version": 1,
  "name": "Sketchbook",
  "sessions": [{ "id": "s1", "title": "Draw the map", "status": "running" }]
}
```

Run these commands in your project and open the printed loopback URL.

```sh
npx --no-install campus snapshot workspace.json --check
npx --no-install campus snapshot workspace.json
```

Change `running` to `completed` and save. The same room updates. To empty the workspace, send `{"version":1,"sessions":[]}`. Press Ctrl+C to close the viewer.

A [full example](../examples/snapshot/workspace.json) includes two environments, provider limits, a subagent, requests and history. Save that file as `full.json` and try it in a different view.

```sh
npx --no-install campus snapshot full.json --mode flight --pack orbital
```

## Pick a connection

| Host | How to connect | Lifecycle |
| --- | --- | --- |
| Any app that exports a file | `campus snapshot workspace.json` | Replace that file while the viewer is open. |
| A CLI, editor or desktop app that launches a process | `campus snapshot -` | Send newline-delimited JSON to stdin. Close stdin to release the viewer. |
| A Node.js or TypeScript app | `startCampus(snapshot)` | Call `viewer.update(snapshot)` and `await viewer.close()`. |
| A panel inside a web interface | [`mountCampus(element, snapshot)`](embed.md) | Call `panel.update(snapshot)` and `panel.dispose()`. |

All four accept the same full document. A new document **replaces** the previous one, including history. Omitted entries disappear. Omitted metrics become unknown. There are no incremental patches, deletes in your app or automatic requests for more data.

### File export

Write the next JSON value to a temporary file in the same private directory, then rename it over the original. Use a regular file. Campus reopens it while viewed, about once a second, and checks again when you return. The first file must be valid. Later missing files and rejected updates show a stale state and preserve the last good workspace. A valid replacement restores it.

Use `--check` alone to validate a file or a single UTF-8 JSON document on stdin. It exits without starting a server. A nonzero exit includes a field location such as `$.sessions[2].providerId`. `--snapshot` is also accepted in place of the `snapshot` subcommand.

### Launch from any language

Use a child process with argument arrays and pipes. For a checkout, the executable is `node` and the arguments are `["/path/to/campus/bin/campus.mjs", "snapshot", "-"]`. The [Python example](../examples/snapshot/host.py) needs only the standard library.

1. Write one compact UTF-8 JSON document and a newline to stdin. Flush before reading stdout.
2. Read the single ready line from stdout. Its shape is `{"event":"ready","version":1,"url":"http://127.0.0.1:4317/?tool=snapshot&mode=isometric&pack=studio"}`. The port varies. Open the returned URL on the **same computer** in a top-level browser tab. Keep the process running.
3. Write one complete replacement per line. Drain stderr for diagnostics. An invalid first document stops startup. A later bad line is skipped and marks the last view stale until the next valid line. Both LF and CRLF work. Empty lines and lines containing only spaces, tabs or carriage returns are ignored within the size limit.
4. Close stdin when the user closes your integration. Wait for the child to exit.

The pipe keeps workspace metadata out of command arguments and requires no shared folder. A slow tab may skip intermediate replacements and resume from the latest complete workspace. A one-shot shell pipe closes the viewer at end of input. Use a file for a persistent static view.

### Node.js and TypeScript

[Install the SDK](#install-the-sdk) and save this example as `viewer.mjs`. Run `node viewer.mjs` to print the URLs, update a session and shut down. To keep a viewer open, use the [CLI example](#try-it-in-a-minute). A session needs only an ID and title. Its status defaults to `idle`.

```js
import { startCampus } from "campus/api";

const session = { id: "s1", title: "Draw the map" };
const view = await startCampus({ version: 1, sessions: [session] });
console.log(view.url);
console.log(view.urlFor({ mode: "platform", pack: "orbital" }));

// In a host event handler, replace the whole snapshot.
view.update({ version: 1, sessions: [{ ...session, status: "completed" }] });

// When the host closes the integration, release the listener and open streams.
await view.close();
```

- `startCampus(snapshot, { port, mode, pack })` returns a promise for a viewer. Each viewer has its own state and layout. It does not register process signal handlers. Keep the viewer alive until the host is done.
- `viewer.port` and `viewer.url` identify the viewer. `viewer.urlFor({ mode, pack })` can open other views of the same data. Options are optional. The defaults are port `0` (a free loopback port), mode `isometric` and pack `studio`. Modes also include `explore`, `platform` and `flight`. The second pack is `orbital`.
- `viewer.update(next)` validates and commits synchronously. A failure throws `SnapshotError` with `path` and leaves the last valid data in place. `viewer.close()` is safe to call twice. Updates after close fail.
- `validateSnapshot(value)` returns a detached copy of valid input or throws `SnapshotError`. Use it for untyped data. `SNAPSHOT_VERSION` is `1`. See the [TypeScript declarations](../api/index.d.ts) and [JSON Schema](../api/snapshot-v1.schema.json), also exported as `campus/snapshot-v1.schema.json`.

If you’re developing Campus itself, run [the Node example](../examples/snapshot/host.mjs) with `node examples/snapshot/host.mjs` from the checkout. To test a custom build in another project, run `npm pack` in the checkout and install the resulting tarball using its actual filename.

## Workspace format v1

Only `version` and `sessions` are required. The optional `name` labels the host. Use short, non-sensitive display strings. IDs are stable across updates and unique within their collection. Start with an ASCII letter or digit, followed by letters, digits, `.`, `_`, `:` or `-`. IDs have at most 96 characters. Times are **Unix milliseconds**, never seconds. Omit absent optional fields in JSON. In JavaScript, an explicit `undefined` on an optional property has the same effect. `null` is invalid.

| Collection | Required per item | Optional |
| --- | --- | --- |
| `environments` | `id`, `name` | The first entry is the local building for layout. Omit the collection for a single default environment. |
| `projects` | `id`, `name` | `environmentId`. Omit the collection in a single environment for one default project. |
| `providers` | `id`, `name` | `environmentId`, `status`, `limits`. Use a separate ID for each provider instance. |
| `sessions` | `id`, `title` | `projectId`, `parentId`, `providerId`, `model`, `status`, `updatedAt`, `activity`, `tokensPerSecond`. |

- `environmentId` and `projectId` can be omitted only when there is exactly one target. A provider must belong to the session's environment. Providers are never inferred.
- A session defaults to idle. Valid states are `idle`, `running`, `paused`, `completed`, `error`, `question`, `approval` and `archived`. Completed work keeps its room. Archived work appears in History. Questions and approvals appear in the queue. Answer them in the original tool.
- A child shares its parent's room and project. Children count as subagents. Running or waiting children appear at the parent desk and requests reach the parent. Keep archived records top-level and parents non-archived. Cycles and chains over 32 parents are rejected.
- Only running sessions may report `tokensPerSecond` (measured output between 0 and 10,000,000). Only a running top-level session may report `activity`, for example `{"type":"read","label":"Review map"}`. Types are `terminal`, `edit`, `read`, `search`, `browser`, `delegate`, `mcp` and `other`. Send a short description only.
- Provider status can be `ready`, `warning`, `offline`, `signed-out` or `missing`. A limit is an object such as `{"id":"week","label":"Weekly","period":"weekly","usedPercent":84}`. It displays **16% left**. Give each limit its own ID within the provider. `period` can be `session`, `daily`, `weekly`, `monthly` or `other`. Both `period` and `resetsAt` are optional. An expired measurement waits for a new reading.
- A document is at most 1 MiB in UTF-8, with up to 12 environments, 64 projects, 48 providers, 12 limits per provider and 1,000 sessions. Up to 128 sessions may be non-archived, including subagents. Send a useful subset when your host has more. Prefer a snapshot when state changes over a frame-by-frame or token-by-token feed.
- Unknown fields and versions fail closed. Labels are single lines without control characters. Names have at most 80 Unicode code points, titles 180, activity labels 24, limit IDs and labels 40. Reserved JavaScript object property names are excluded for models. JSON Schema checks structure. Run the CLI check or Node validator for references, input sizes, activity rules, text safety and scene budgets.

## Privacy and boundaries

The standalone CLI and Node viewer uses 127.0.0.1 and the bundled styles. It does not discover tools, load credentials, run custom packs or offer prompt delivery. It opens no HTTP write endpoint. Open that viewer in a top-level tab with `rel="noopener noreferrer"`. It still restricts reads and framing to its own origin. For an inline panel, [serve the embed assets on your own origin](embed.md). The panel consumes the same snapshots in memory without a separate server. The internal browser routes and world IDs are not integration contracts.

Use a trusted computer. Other local processes able to reach the port can read the displayed metadata. Never expose it through a public proxy. The host controls every label and ID. Strip secrets, prompts, repository paths and names you cannot share **before** export. Validation cannot identify sensitive content inside an ordinary title. Keep private exports out of source control.

## Verify a connector

Run `npm test` for contract and transport tests. Run `npm run test:snapshot` with Chromium for the four views and two styles at phone and desktop sizes. Start with fictional data. Check that moving a session, clearing a limit, rejecting a bad update and closing the host all do what the integration expects.
