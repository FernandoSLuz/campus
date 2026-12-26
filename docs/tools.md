# Choose a source

A **source** supplies projects and sessions. A **harness** such as Claude Code or Pi controls the agent loop and its tools. T3 Code is a workspace for several harnesses. In T3, a provider instance selects a configured integration. In Pi, a model provider identifies a route to the model. A model name alone identifies neither the harness nor the billing account.

The single-app picker reads each source separately. The [combined view](../README.md#see-several-local-projects-together) reconciles verified shared sessions across the selected local sources.

The combined view is read-only. On a supported single-source connection, you can [draft a prompt and review its destination](prompts.md). Reading metadata never starts an agent.

## Get connected

In the [desktop app](install.md), launch Campus and choose one source. **Browse sessions** reads the local index. For T3 Code with its local CLI, **Browse a T3 project…** opens a folder in read-only mode. Select a folder inside a project known to the CLI. **Enable reviewed prompts…** is a separate choice for a trusted folder. It enables prompt review in this window and lets you open recent messages in that T3 project. The following terminal steps are for a source checkout.

1. Install Node.js 24 or 26 and run `npm ci --ignore-scripts` from the checkout.
2. On the computer that stores the sessions, run a command from the table below.
3. Open [Campus](http://127.0.0.1:4317/). A local installation starts on a source picker before opening a world or live stream. Select exactly one detected app and choose **Browse sessions**. The picker checks that source before leaving the startup screen. Choose **Demo** to try fictional data if the host offers it. The `?demo=1` query is never treated as proof of demo mode. Bookmark [the picker](http://127.0.0.1:4317/?view=tools) for later.

The first screen groups readers detected on the Campus host separately from readers that need setup. It waits for an explicit choice before reading any session index. A failed check leaves the picker open and does not replace the current world. A host started with `--demo` reports `demoOnly` from `/tools.json`, so the built-in demo may open automatically. A bookmark with a single explicit tool ID opens that source directly, subject to the host allowlist.

| Start with | Command |
| --- | --- |
| A fictional workspace for screenshots and reviews | `npm run demo` |
| Just one installed app | `npm start -- --tool claude` |
| A short list, with Codex selected | `npm start -- --tool codex --tools codex,claude,copilot,antigravity` |
| T3 and two other tools | [Supply a read-only T3 session](../README.md#connect-to-t3), then `npm start -- --tools t3,codex,claude --no-demo` |
| A saved copy of Orca’s worktree report | Set `CAMPUS_ORCA_FILE` to the local JSON file, then `npm start -- --tool orca` |

The table uses the [source checkout](install.md#run-from-source). Linux system packages also provide a `campus` command in place of `npm start --`. Inside the extracted portable Linux folder, use `./Campus`. The Windows and macOS installers open the desktop picker and do not install a shell command. Choose your tool there, or use the source checkout for command-line options.

`--tool` on its own enables only that tool. `--tools` accepts a comma-separated list. If the list excludes T3, the first entry is the server default. The root URL still asks you to choose a tool. Use the printed `?tool=` link for direct access when launching with `--tool` or `--t3-project`. When T3 is enabled without a session, the server can start in demo mode. Selecting only T3, choosing it as the initial tool or specifying `--no-demo` with T3 requires either a valid read token or `--t3-project` with an installed T3 CLI.

**Detected on this host** means a storage location or executable was found. **Browse sessions** checks whether saved sessions can be read. **Needs setup** explains missing data, blocked access or a disabled connection. After saving a session, use **Check again** or **Try again**. Use **All tools** and **Refresh** to rescan storage locations. Restart the desktop app after installing a new CLI.

A phone connected to a private Campus host reads the host’s selected tool. It does not scan the phone. To open a particular view, combine public IDs, for example [Codex in Platform](http://127.0.0.1:4317/?tool=codex&mode=platform&dimension=2d&pack=studio) or [Claude Code in Flight](http://127.0.0.1:4317/?tool=claude&mode=flight&camera=cockpit&pack=orbital). Each tab keeps its own selection.

## What each tool supplies

Paths are defaults on the server. A tilde means the server user’s home directory. Use absolute paths for overrides. Set them before starting the server. These are local format readers. Vendor changes to storage can require a reader update.

| Tool and ID | Where Campus looks | What you can see |
| --- | --- | --- |
| [T3 Code](https://t3.codes/) · `t3` | A project selected with `--t3-project` or a read-only session from `T3_CAMPUS_TOKEN_FILE` | Environments, projects, threads, requests, subagents, original links and provider reports. [Optional settings](../README.md#options) cover linked machines, usage, output rates and screen content. |
| [Orca](https://orca.dev/docs/cli/reference) · `orca` | Explicitly enabled CLI or `CAMPUS_ORCA_FILE` | Worktrees grouped by repository, with agent type and confirmed working state when available. A snapshot cannot certify live activity. |
| [Paseo](https://github.com/getpaseo/paseo/blob/main/docs/data-model.md) · `paseo` | `~/.paseo/agents`, or `PASEO_HOME` plus `agents` | Saved agents, workspace, provider, latest reported model, completion or error and archive flag. Internal agents are skipped. |
| [Emdash](https://github.com/generalaction/emdash/blob/main/apps/emdash-desktop/src/core/services/app-db/node/schema.ts) · `emdash` | The `emdash` app-data folder under the OS configuration directory, `emdash4.db` or `emdash3.db`. Override with `EMDASH_DB_FILE`. | Local chats by task or project, provider and task archive. Deleted and untracked entries are filtered. |
| [Claude Code](https://code.claude.com/docs/en/how-claude-code-works) · `claude` | `~/.claude/projects`, or `CLAUDE_CONFIG_DIR` plus `projects` | Top-level saved sessions, project, last observed model and completed turns where reported. |
| [GitHub Copilot CLI](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-config-dir-reference) · `copilot` | `~/.copilot/session-state`, or `COPILOT_HOME` plus `session-state` | CLI workspaces, model changes and turn events. Chats stored only inside an editor are outside this reader. |
| [Codex](https://developers.openai.com/codex/config-advanced/) · `codex` | `CODEX_HOME` or `~/.codex`. Newest versioned `state_*.sqlite`, with `sessions` and `archived_sessions` JSONL when the index is absent. | Project, model, provider, dates and archive. An index timestamp by itself does not indicate a running agent. |
| [Antigravity](https://antigravity.google/docs/cli-conversations) · `antigravity` | `~/.gemini` or `CAMPUS_ANTIGRAVITY_HOME`, then `antigravity/conversations` and `antigravity-cli/conversations` | Distinct IDE and CLI collections. Step counts for recognized databases. Only file metadata for older binary records. Resume hints apply to CLI conversations. |
| [Cursor](https://cursor.com/changelog/cli-feb-18-2026) · `cursor` | `~/.cursor/projects` or `CAMPUS_CURSOR_PROJECTS`, then project folders containing `agent-transcripts` | Local transcripts in flat or nested JSONL layouts. Encoded paths become anonymous project labels. Nested subagent files are skipped. |
| [OpenCode](https://opencode.ai/docs/cli/) · `opencode` | `OPENCODE_DB` or `opencode/opencode.db` under `XDG_DATA_HOME`, default `~/.local/share` | Sessions by project, model, provider and archive flag if present. |
| [Pi](https://docs.pi.dev/latest/session-format) · `pi` | `PI_CODING_AGENT_SESSION_DIR`, or `sessions` under `PI_CODING_AGENT_DIR`, default `~/.pi/agent` | Session headers, last observed model and provider, stop reasons. |
| [Hermes Agent](https://hermesagent.com/docs/developer-guide/session-storage) · `hermes` | `state.db` under `HERMES_HOME`, default `~/.hermes` | Sessions, dates, model, message and tool counts when available. |
| [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/session) · `dsh` | `sessions` under `DSH_HOME`, default `~/.dsh`. For custom storage, set `CAMPUS_DSH_SESSIONS` to the folder containing the workspace folders or `.segments/sessions.sqlite`. | Session headers and project metadata from SQLite or JSONL generations 0–4, including zstd headers. A newer unreadable generation keeps the older copy out of the map. |

## Reading a world

- In a standalone tool, one building represents its local store. A floor groups sessions by project. Open a desk, search with **/** or use the sidebar. Select **Screen** for local metadata. A copy button appears only when a supported CLI can accept a safe session identifier. Review the command and run it yourself in the original directory and profile. Campus never runs it.
- **History** contains earlier sessions outside the map and entries archived in the source. Open it with **A**. Search by displayed name, project, time, model, provider or resume ID where available. Times use your browser’s time zone. A project with only history stays accessible here.
- Up to 36 sessions occupy the map, with 12 per floor. Explicitly active sessions take priority, then the most recently updated. The directory holds up to 5,000 records. File scans consider at most 20,000 candidates. Check the current tool in the picker for scan limits and unreadable records. Sampling the start and end of a long transcript may miss information in the middle.
- A session is **Saved** until the reader finds a more specific signal. A turn-start event expires after two minutes without a fresh start or confirmation. A change to a file alone does not turn on steam. Standalone indexes do not supply account limits or measured token rates. Use T3’s [data centers](../README.md#data-centers) when those reports are available.
- A source can report a model without specifying its provider. The session is still available. **Data centers** lists reported providers and their sessions. A tool with no such reports omits the empty controls.

## Host and privacy settings

With no explicit list, loopback mode allows T3 and the local file readers. Orca requires an explicit choice in the server configuration. With `--allow-host`, the default narrows to T3. Set `T3_CAMPUS_TOOLS` to provide a fixed list when no CLI selection is given. `--tools all` opts in to every reader, including Orca. Anyone who can access your server can request any enabled source, including one you have never opened yourself. Restrict the list and protect any proxy separately. **Host checks do not authenticate users.**

Standalone readers run on demand in isolated workers. The server checks the selected source about every ten seconds while viewed and stops polling when the last viewer leaves. An idle worker releases its cache after 25 seconds. Only location hints are passed to workers. The server extracts metadata from bounded file reads and read-only database queries. It skips symbolic links in discovered stores. No API key is required.

Project labels, session identifiers, dates, model names and counts can still be sensitive. Session titles, text bodies and full working directories are excluded from standalone responses. T3 screen settings are independent. Keep real profiles, resume commands and snapshots out of public material. Use `npm run demo` or the static build for a recording.

**Orca** uses the fixed command `orca-ide worktree ps --json` on Linux and `orca worktree ps --json` on macOS and Windows. Register the CLI in Orca’s settings and keep its runtime open. On Linux the name `orca` can belong to a screen reader. Use `CAMPUS_ORCA_BIN` for an absolute path to a trusted installation outside your search path. A private JSON snapshot at `CAMPUS_ORCA_FILE` takes precedence and avoids launching a program. Regenerate it to update the view. The raw report may contain private data.

## Why these tools

The [2026 Stack Overflow Developer Survey](https://survey.stackoverflow.co/2026/ai/data) asked about coding assistants used in the previous year. Of 12,255 respondents to this question, 65.5% selected Claude Code, 58.7% GitHub Copilot and 29.5% OpenAI Codex. Participants could select multiple tools. The result covers Copilot broadly, while this connector reads its CLI. It does not establish market share for multi-agent workspaces.

For similar workspaces, [users comparing T3 and alternatives](https://www.reddit.com/r/conductorbuild/comments/1xrqtvx/conductor_users_what_are_you_switching_to/) described switching costs, plugin support and how well different worktree interfaces fit their workflow. We chose Orca, Paseo and Emdash to cover three distinct ways to organize work. All three have inspectable local formats. Comparable usage counts were unavailable.

## Adding a reader

1. Add a public ID and plain-language description in [the catalog](../nucleo/tools.js). Identify the supported tool version or documented schema.
2. Implement bounded discovery and projection in [the reader entry point](../adaptadores/tools/reader.js). Keep paths and commands in server code. Accept no filenames, SQL, executable names or arguments from the browser. Project only documented metadata into the [shared contract](../adaptadores/contrato.js).
3. Check the server allowlist, source-specific caches and immutable session IDs. Include the module in the package allowlist. Keep server code and live data out of the static build.
4. In the source checkout, add fictional fixtures in `provas/app/tool-fixtures.mjs` and reader tests in `testes/tools.test.js` for empty and corrupt stores, concurrent reads, unknown fields, symlinks, private strings and malformed IDs. Verify the current source, screens and history in two tabs.
5. Run `npm run check` and `npm run prova:tools`. For a full pass, run `npm run test:tool-views` with Chromium installed. It discovers every standalone reader in the catalog and checks its fictional sessions, destinations and available provider controls in all four views, alternating between desktop and phone layouts. The [gameplay bridge](gameplay.md#implementing-a-new-tool) gives all four views the same actions.
