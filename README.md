# Campus

[![Campus checks](https://github.com/FernandoSLuz/campus/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/FernandoSLuz/campus/actions/workflows/checks.yml) · [Get Campus](https://fernandosluz.github.io/campus/) · [All releases](https://github.com/FernandoSLuz/campus/releases) · [MIT license](LICENSE) · [Contribute](CONTRIBUTING.md) · [Buy me a coffee](https://www.buymeacoffee.com/fernandosluz)

**Explore your coding sessions as a world.** Each room holds a conversation. Find the agent waiting for an answer, check which provider is running low, or open a desk to review a follow-up.

**[What’s new in RC4](CHANGELOG.md)** · **[Install Campus](docs/install.md)** · **[Compare supported tools](docs/support.md)** · **[Embed in your app](docs/embed.md)** · **[Run from source](docs/install.md#run-from-source)**

| Isometric · See the whole campus | Explore · Walk or take a shortcut |
| --- | --- |
| ![Studio island with two pending requests and provider balances.](https://raw.githubusercontent.com/FernandoSLuz/campus/main/.github/views/isometric.jpg) | ![A character beside the green tram at the Studio entrance.](https://raw.githubusercontent.com/FernandoSLuz/campus/main/.github/views/explore.jpg) |
| **Platform · Take the lift between floors** | **Flight · Navigate between environments** |
| ![An astronaut beside Claude and Antigravity racks above the project desks.](https://raw.githubusercontent.com/FernandoSLuz/campus/main/.github/views/platform.jpg) | ![Cockpit radar and provider gauges facing the ringed planet Lyra Station.](https://raw.githubusercontent.com/FernandoSLuz/campus/main/.github/views/flight.jpg) |

These screenshots use fictional projects. All four views share the same session list. You can also navigate the list with a keyboard, even without WebGL.

## Install or open Campus

- **Try it offline.** From the [release assets](https://github.com/FernandoSLuz/campus/releases), download the single HTML file and open it in your browser. It uses sample data and needs no login. The web ZIP contains the same demo for static hosting.
- **Connect your own sessions.** Choose a [desktop download](docs/install.md), then select the tool that saved the conversation. A chat created inside T3 Code belongs to T3 Code, even when Codex runs it. Standalone sessions work without T3.
- **Write from a desk.** Browsing starts read-only. On your computer, choose a trusted project folder and open **Screen → Write prompt → Review**. Check the destination before sending. A connected tool can spend credits or change files. [See which sessions support delivery](docs/prompts.md).

Campus is a **preview**. Windows and macOS installers are unsigned. [Read the installation notes and verify your download](docs/install.md#pick-a-download).

[Choose a source](#choose-a-source) · [Connect T3](#connect-to-t3) · [Read the meters](#data-centers) · [Controls](docs/gameplay.md) · [Make a pack](docs/packs.md)

## Try the demo

From the root of a checkout, use Node.js 24 or 26 and npm. The demo needs no account, API key or T3 installation.

```sh
npm ci --ignore-scripts
npm run demo
```

Open [localhost](http://127.0.0.1:4317/) and try these actions.

| Action | What to look for |
| --- | --- |
| Press **/** or tap the magnifying glass | Find a thread, request, project, environment, provider or archive. Use the arrows and **Enter** or tap a result. |
| Pick a waiting agent | Read the request in **Screen**. A connected session can open the original T3 thread. |
| Press **U** and choose **Running now** | See work by provider. Choose **Show rack** to follow a task to the server room. |
| Choose **Map** | Pick a building or a bridge. Switch between Studio and Orbital in **Style**. |

For a busy six-building example, stop the first server with Ctrl+C and run `npm run demo -- --demo=campus --pack orbital`. Use only fictional data in screenshots, issues and recordings. The demo script ignores provider configuration inherited from the shell. Passing an explicit `--usage` source will override its sample balances.

## Connect your own tool

The [read-only Snapshot API](docs/integration.md) turns a JSON export into all four views. Your tool controls what it shares. A minimal workspace looks like `{"version":1,"sessions":[{"id":"s1","title":"Draw the map"}]}`.

**Inside your interface** · [Embed Campus](docs/embed.md) in an editor pane, tab or dashboard. With dependencies installed, build a working [sample host](examples/embed/host.js) into a dedicated static directory and serve it from your app.

```sh
node bin/campus.mjs build-embed ./public/campus --example
```

Open `/campus/index.html` on the host. Choose **Details**, open the request in Field Notes and mark it complete. The map updates in place. For production, omit `--example` and call `mountCampus(element, snapshot)` from `/campus/embed.js`.

**In a separate tab** · Try the [sample workspace](examples/snapshot/workspace.json).

```sh
node bin/campus.mjs snapshot examples/snapshot/workspace.json
```

Open the printed URL. For live updates, replace the file, stream JSON lines over stdin or call `startCampus` from `campus/api`. See the [Python host](examples/snapshot/host.py) and [Node host](examples/snapshot/host.mjs). You can also install the SDK tarball from the release assets.

## Choose a source

After `npm ci --ignore-scripts`, run one of the following commands on the computer that stores your sessions.

```sh
npm start -- --tool codex
npm start -- --tools claude,codex,copilot,antigravity
```

Open [Choose a source](http://127.0.0.1:4317/?view=tools), select an app and press **Browse sessions**. To switch later, select **Campus** in the top bar. Each tab keeps its own tool, gameplay and style. **History** lists older sessions and separates them from sessions archived in the original tool. A session may include a command you can copy into your own terminal.

The [connection guide](docs/tools.md) covers T3 Code, Orca, Paseo, Emdash, Codex, Claude Code, GitHub Copilot CLI, Antigravity, Cursor, OpenCode, Pi, Hermes Agent and DeepSeek Harness. It explains which data each can provide and how to choose a custom profile.

## See several local projects together

In a checkout, run `npm run projects -- t3 codex claude antigravity pi`. Open the loopback URL printed by Campus. The service reads only the named local indexes, in sequence, while someone is watching. It has no send controls. Choose **Sources** in any world to open one app's projects, filter by harness, visit a floor or jump to a desk. **History** keeps earlier sessions and their source. Active child agents share their parent's desk.

The optional `t3` index reads project and session metadata from the local T3 v2 SQLite projections. It can show empty projects, archived sessions and harnesses observed in those projects. For the full configured catalog and linked machines, use the separate T3 connection described below. A harness runs the agent and manages its tools. A model provider supplies access to a model. T3 can use several harnesses in a single conversation, so unique sessions and T3 conversations can have different totals.

**All sources** counts a shared native session once. For a match, T3 must report a strong reference with a matching driver and native ID, or an exact file reference for a Pi session already read locally. The same desk can appear in both source views. Each source retains its own history and project assignment. Similar names, directories and models do not establish identity. Without a verifiable link, entries remain separate.

**Available here** lists tools reported for one session. **Observed** refers to calls in a bounded sample. The Codex reader checks at most 64 recent session logs and keeps tool categories only. **Saved** means there is no recent signal of work. Add `--integrations` to check the default configuration for recognized MCP server names. A configured connection can be disabled. An app without a reported provider keeps its own name and symbol.

To save a personal copy, add `--export /path/to/new.json` and use that file as the third argument to `python3 packaging/offline.py /path/to/private.html dist-site /path/to/new.json` after building the static demo. Keep the JSON and HTML outside the site and repository. They contain project names, timestamps, agent aliases and session metadata in clear text. The saved page shows the state at capture time.

## Connect to T3

With the T3 CLI on this machine, select the folder of an existing project. No separate token is necessary for this path.

```sh
npm start -- --tool t3 --t3-project /path/to/project
```

Add `--prompts t3` for reviewed messages or `--screen content` to see recent message text. Use the connection below for a full inventory and linked machines.

Keep the service on your machine. The defaults show project and thread names. **Screen** initially shows structure without message bodies. Only use `--screen content` when everyone who can access Campus is allowed to read the conversations.

If you already have a read-only T3 session, point `T3_CAMPUS_TOKEN_FILE` at a file readable only by your user. Keep that file outside the repository. The following examples use a POSIX shell.

```sh
export T3_CAMPUS_TOKEN_FILE="$HOME/.config/campus/token"
npm start -- --no-demo
```

<details>
<summary>Create a read-only session if you need one</summary>

Check `t3 auth session issue --help` against your installed CLI. The following example requests read access for one hour. It sets private permissions before writing and refuses to overwrite an existing token.

```sh
(
  umask 077
  set -C
  mkdir -p "$HOME/.config/campus" &&
  t3 auth session issue --scope orchestration:read --subject mcp-client --ttl 1h --label campus --token-only > "$HOME/.config/campus/token"
)
```

Then run the connection commands above. Campus cannot create or renew a session for you. After expiry, replace the file privately with a new read-only session and restart Campus.

</details>

Run `npm start -- --help` for the full list. Pass options after npm’s `--` separator, for example `npm start -- --no-demo --usage-cache --token-rate`. Without a token file, `--no-demo` prevents a silent switch to the sample data.

### Options

| Flag | Description |
|---|---|
| `--tool <id>` | Open one tool. With `--tools`, it selects the starting tool from that list. |
| `--tools <ids>` | Comma-separated list of allowed tools, or `all` including the Orca CLI. Also available as `T3_CAMPUS_TOOLS`. |
| `--demo[=shape]` | Run with made-up data (`small`, `real`, `full`, `campus`) |
| `--no-demo` | Refuse the demo fallback when T3 is enabled but has no session |
| `--port <n>` | Port on `127.0.0.1` (default: `4317`) |
| `--pack <folder\|name>` | Content pack folder or built-in name (`studio`, `orbital`, `starter`) |
| `--screen <level>` | Room screen panel level: `summary` (default) or `content` |
| `--usage <file\|url>` | External usage JSON matching T3's `usageLimitSources` v1 schema |
| `--usage-cache` | Opt in to reading provider status/windows/credits from local `~/.t3/caches/` (off by default) |
| `--token-rate` | Estimate local output tokens per second from read-only step counts (off by default) |
| `--linked` | Include projects, rooms and providers from reachable T3 links. Also available as `T3_CAMPUS_LINKED=1` |
| `--allow-host <host>` | Extra `Host` header to accept (repeatable, e.g. for private Tailscale Serve) |

## Exploring the campus

Choose **Gameplay** in the header or open **View**. **Isometric** shows the map. **Explore** lets you walk the central aisle, visit workspaces and switch between first and third person without turning. **Platform** lets you take the stairs or ride the lift between floors in a side view or in 3D. Both character modes start at a fast-travel station. **Flight** puts you at the controls of a ship. Visit an environment planet, browse its project moons or use the star chart to jump to a chat, provider or archive. See the [gameplay guide, controls and playable links](docs/gameplay.md).

**Find** works in every mode, including the text view. Combine part of a name with a project or environment to distinguish similar results. Pick **Requests** to see who needs you. In Explore, Platform and Flight, use the action at your destination to open its screen. Switching modes can carry the selected stop with you in the same tab. A normal reload starts fresh.

Use **Style** to switch between the two built-in scenes. **Providers** lists the instances reported by T3 with their environment names. Pick a model and choose **Show rack** to focus it, even on a machine without projects. Each floor fits six provider bays with three racks per bay. Selecting a room or a model brings its rack into view. The catalog shows whether each instance accepts subagent tasks when T3 reports this. If the initial list is shortened, Campus also searches for GPT models and indicates how many models remain omitted.

By default, linked buildings show connection and load information only. With `--linked`, the server uses its existing read-only T3 session to read each reachable environment. A **Local view** badge means the local floor is ready while other environments are still loading. The map and open panels update automatically. The same `--screen` setting applies to local and linked rooms. By itself, `--usage-cache` reads only this machine. You can [opt in to linked usage](#linked-usage-optional) for individual machines. Offline links and missing data stay labeled. Viewing a rack never starts a model or changes provider settings.

### Camera and signs

Drag to pan. Use the wheel to zoom towards the pointer. Drag with the right or middle mouse button, or hold Shift and drag, to rotate around the center of the view. On a touch screen, pan with one finger or use two fingers to pinch and twist together. Tap a room, monitor, or rack to inspect it.

Wheel and button zoom ease into place. With motion set to **Off** or reduced motion enabled on your device, zoom changes immediately. Campus can temporarily lower the 3D resolution as you move. Text stays sharp and the full resolution returns when you stop.

With the drawing focused, **Q** and **E** turn 90° and **R** restores the original direction. **+** and **−** zoom, **0** fits the current view. Tap the panel icon or press **F** to hide or restore the list. **U** opens **Data centers** even with the list hidden. The arrow keys choose the next room or building in the direction it appears on screen.

Choose **Map** to see your environments. When the project names do not fit above a floor, **Floors** opens a list with full names, thread counts and requests. Open the location beside it to read the full path and inspect the selected thread or provider. Signs with a chevron respond to clicks or taps. Links marked ↗ open T3 in a new tab. **Screen** opens activity and a prompt editor inside Campus. The **Guide** button or **?** explains the controls and symbols.

When a building has no open floor, selecting it or its bridge highlights both on the map. If that environment is reachable and has providers, select either again or choose **View usage** in the location menu to see its data centers.

Tap a bridge or its sign to visit the building at the other end. A gap and closed gates flag an unavailable link. Tap a waiting person or a request badge to open the T3 conversation that needs input, including a request from a subagent. The room’s **Screen** panel also offers **Open request in T3** when a destination is available. If there is no usable link, Campus opens the room screen. The demo stays inside Campus.

Select **Archived chats** or press **A** to search across projects. Tap a floor’s archive sign or storage boxes to open the same view filtered to that project. Search matches titles, project names and environments. A link opens the settled chat in T3. If loading older chats fails, choose **Retry** to keep your filters and reload the directory. Bookmark `/?view=archive` for direct access. The archive indexes settled rooms that have left the floor and are still returned by the source. It never fetches chat contents.

Light travels from a working room to its provider. In **Live**, completed threads celebrate and snoozed threads breathe slowly. Focus an idle room to see the agent glance at the monitors. **Events only** shows transitions, and **Off** keeps the scene still.

Zoom out to spot requests, errors and active rooms. Zoom in to read the model, effort level and current action. The walls facing the camera lower as you turn. On smaller screens, open **View** to change the style, motion or **Light mode**. Light mode keeps the overview simple and brings back the detailed characters in a close-up.

To share a particular view, append `?pack=orbital&motion=events&light=1` to the Campus URL. Choose `studio` or `orbital` for the style, `live`, `events` or `off` for motion, and `1` or `0` for light mode. The static demo also includes `starter`. Existing links and pack folder names still work.

## Data centers

In standalone mode, **On the map** groups sessions by reported provider and model. Select a session to inspect it or **Show rack** to visit the provider. When a tool does not report a provider, Campus leaves the session in its project. Saved sessions alone cannot tell you how much quota remains. The following usage features apply to T3 and the fictional demo.

Select **Data centers** near the top of the sidebar for all environments. Tap the **Data centers** sign on a floor to filter by that building. It opens **Running now** if there is activity but no reported quota. Tap a provider sign, rack or battery to inspect a specific provider. The sidebar summarizes the providers closest to a limit and separates independent groups within a provider. The full panel also works without WebGL. Bookmark `/?view=usage` for limits or `/?view=running` for activity.

- **Usage limits** ranks each provider by its highest percentage used within the selected environment and period. The colored part of each bar shows how much is left. When one of several independent limits runs out, the panel shows how many limits were reached. Each row shows the percentage left, the percentage used and the next reset in your local time when reported. Accounts and limits stay separate. One empty pool can coexist with other available pools.
- **Find** previews up to three current limits per provider. A named weekly limit can run out before the shared weekly allowance. The action at the station shows the tightest balance. A reading from another machine includes its source.
- **Model groups** get separate rows. The battery shows the tightest current limit for each of up to four groups. Select a rack to see related limits side by side. Open its panel for the full list and reset credits. Credit counts stay separate from percentages. A custom T3 name appears alongside the connector that reports the limits.
- The ranking uses the original fractions. Labels show up to two decimal places. A positive amount too small to display as a number appears as `<0.01%`. Expired limits leave the ranking at the reported reset time, even between minutes.
- **Running now** counts working threads and subagents by provider and model. Select a room to visit it or **Show rack** to see the model. These counts describe current activity. They do not measure tokens, cost or quota consumption. If a provider cannot be identified, its tasks remain accessible by room and environment outside the ranking.
- Missing readings stay unknown. After a reset Campus waits for the next reported limit. On a temporary source failure it can keep a labeled previous reading in memory for up to 15 minutes while it retries. Only current readings enter the ranking. Campus reads up to 64 valid windows per account. If a source sends more, Campus flags that account and omits its percentages so an incomplete list cannot suggest a false balance.

### Rack activity

In **Live** mode an active provider vents a little steam from a cabinet. Higher measured output produces larger, denser puffs. Working threads on other floors of the same building count too. Queued tasks, sleeping threads and parents waiting on a child do not produce steam. Choose **Events only** or **Off**, or enable reduced motion on your device, to rely on the labels instead.

Choose **Data centers → Running now** for the numbers. A reading such as `~36 tok/s (1/2)` means that one of two running tasks reported enough data to estimate 36 output tokens per second. An unavailable rate still permits a small activity signal. The animation never uses the remaining quota to guess the speed.

To enable measurements, add `--token-rate` or set `T3_CAMPUS_TOKEN_RATE=1` when connecting to local T3. The separate opt-in uses the built-in `node:sqlite` module and a compatible local T3 projection in `~/.t3/userdata/statev2.sqlite`. Campus selects only the latest output count and timestamp for matching active Codex and OpenCode runs. There are no extra provider requests or remote database reads.

The sampler checks up to 40 active local tasks once per second while the feed is open. It uses distinct steps over the last 20 seconds and updates the display with the regular world refresh. Tool time counts and steps between samples can be missed, so the rate is approximate. New sessions, missing counters, older Node versions without SQLite, other drivers and linked machines show activity without a rate. The animated demo uses fictional readings.

### Linked usage (optional)

T3 can report a provider as ready on one machine while only another machine has its limits. To include a linked machine with an existing SSH connection, run `t3 environment list --json` and pair its `environmentId` with its SSH alias. For example, if the environment ID is `east` and the alias is `laptop`, start Campus with

```sh
T3_CAMPUS_USAGE_SSH=east=laptop npm start -- --no-demo --linked --usage-cache
```

For more machines, separate pairs with commas. Omit the setting to disable it. This requires a known host with noninteractive SSH access and Node on its command path. Nothing needs to be installed on the linked machine beyond Node and T3.

Campus checks each listed, reachable T3 link at most once a minute while the app is in use. Each machine filters its own cache before returning provider IDs, status, usage windows, percentages, reset times and credits. No sign-in prompts or provider API calls are made. A failed check leaves the rooms available. A preview labeled **From** identifies the reporting machine. Open **Usage limits** to see each environment separately. An overall weekly limit and a model-specific weekly limit each have their own bar.

## Create a content pack

The Starter pack implements the eight required hooks. Generate a local copy and preview it with fictional data.

```sh
node bin/campus.mjs new-pack ./my-pack
npm run demo -- --pack ./my-pack
```

[The pack guide](docs/packs.md) explains the format, base API, and checks. **Only install packs you trust.** Their JavaScript runs in the same browser page as the thread list and any conversation text you enable. Review an unfamiliar pack in an isolated demo first.

## Build a static demo

```sh
npm run site
```

Serve the contents of `dist-site/` from a static host at the root or a subdirectory. It includes the fictional worlds, a browser-only runtime, and a **Credits and licenses** link in the guide. It does not need a T3 backend. An existing build can be replaced if it is unchanged. If the builder finds a different folder or local edits, keep them and select an empty directory with `npm run site -- ./another-folder`.

Choose **Style** to switch between Studio, Orbital and Starter. Choose **World** to change the scene. Open **View** on smaller screens for both controls. Try `?pack=orbital&shape=campus&motion=off` to start at a six-building map.

## Privacy and performance

- Campus listens on `127.0.0.1`. It checks the requested host. An extra allowed host does not provide authentication. Anyone with access to the page can read the data it shows.
- Standalone readers show project labels, short session identifiers, dates and reported model or activity metadata. Resume commands include the session ID. No message bodies, working paths or titles are sent by these readers. Restrict the host with `--tools`. Run `npm run demo` for an isolated sample.
- The full T3 inventory uses `orchestration:read`. [Sending](docs/prompts.md) requires separate permission or a selected CLI project. Incoming message bodies, tool output and titles are rendered as text. Avoid sharing any live views, logs, browser storage or exports.
- `--usage-cache` selects provider IDs, enabled and installed flags, status, authentication status, usage windows and reset credits from local JSON files. It excludes account details. The server rechecks the cache when a page connects, when Data centers opens and after a reported reset. Output sampling is a separate option.
- The 3D renderer reuses geometry and updates moving regions. It sleeps when hidden, scrolled out of view, idle or covered by a dialog. On slower frames, Light mode can reduce the moving scene’s resolution while keeping text and controls sharp. Software-rendering tests check reference scenes against 100 draw calls, 100,000 triangles and a Live CPU target of 0.6 of one core. Actual frame rates depend on the browser, hardware and scene.

## Development

Run `npm run check` to test the app and build the static demo. The [packaging guide](docs/packaging.md) covers installers, release verification and draft releases. The [contribution guide](CONTRIBUTING.md) covers focused browser checks, review expectations and the steps for a first pull request. For sensitive reports, follow the [security policy](SECURITY.md).

## License and credits

Open **Guide → Credits and licenses** in the app or the static demo to read the full notices. The [MIT license](LICENSE) names the original developer. Keep the copyright and permission notices with copies or substantial portions of Campus, including modified distributions.

Campus is an independent community project inspired by T3 Office. It has no affiliation with [T3 Code](https://t3.codes/) or Ping Labs. The [third-party notices](THIRD_PARTY_NOTICES.md) identify Three.js and the provider artwork. Names and trademarks remain with their respective owners.

<!-- public-repo-support:start -->
Support this project: [Buy me a coffee](https://www.buymeacoffee.com/fernandosluz).
<!-- public-repo-support:end -->
