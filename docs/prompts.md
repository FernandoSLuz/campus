# Write from a room

Open a desk’s **Screen** and choose **Write prompt**. In Flight, open the same session from its destination. You can also search for the room or use the text list. Type multiple lines with Enter. **Review** or Ctrl/⌘ + Enter shows the tool, machine, project and session. Check these, then choose **Send prompt**. A keyboard shortcut alone never sends.

To turn off desktop sending, select **Campus**, choose your active tool and use **Turn off sending and reload**. Wait for any in-progress prompt to finish and copy your drafts first. The project stays open. Cancelled or unanswered sends may already have reached a tool, so check there first.

**Draft only** means the screen can copy text for use in the original app. The static demo, shared views, archived sessions and sources without a safe delivery route never start a tool. Campus keeps the last exchange and drafts for up to 40 rooms in this tab's memory. Reloading, switching tools or closing the tab clears them. Copy an important draft before leaving.

## Enable a local connection

In the [desktop app](install.md#your-first-session), select your tool, choose **Enable reviewed prompts…** and pick the trusted folder that contains your project. This works without a terminal. Windows and macOS installers do not add a `campus` shell command.

For a local web session, run one of these commands from your trusted project with a Linux system package. In a [source checkout](install.md#run-from-source) on any platform, run `npm start --` in place of `campus` from the Campus folder and replace `.` with the full path to your trusted project in quotes.

```sh
campus --tool t3 --t3-project . --prompts t3 --screen content
campus --tools codex,claude,pi --prompt-root . --prompts codex,claude,pi
```

Each line starts its own server. Use one at a time or give each a different `--port`. The picker chooses one tool per tab. A tool may be available to read while sending is off. You can also use `CAMPUS_PROMPTS` and `CAMPUS_PROMPT_ROOT`. Avoid a broad root such as your home directory. Run from a trusted account with a trusted executable search path. The installed tool must already be signed in. No API key goes into a Campus form.

**Sending can cost money or make changes.** The tool runs under the host account, with its own configuration, extensions and permissions. Confirm only text you intend to give that tool. Use the original application for approvals, requests, credentials and changes to permissions. A submitted or queued message has reached the tool. Campus shows a preview of a returned reply. If it exceeds 64 KiB, open the original session for the full answer. When delivery is unconfirmed, check the source before trying again.

## Which session receives the message?

| Tool | Local route and limits |
| --- | --- |
| T3 Code | `--t3-project` uses `t3 thread list` and `thread send` on the selected folder. The T3 project may contain subfolders. Use `--screen content` for the latest messages. An active turn queues follow-ups. Requests still go to T3. |
| Codex | [Codex CLI](https://developers.openai.com/codex/cli/reference/) resumes the recorded UUID via standard input in a read-only sandbox. |
| Claude Code | [Claude Code](https://code.claude.com/docs/en/cli-reference) resumes the recorded UUID in plan mode, with slash commands off. |
| GitHub Copilot | [Copilot CLI](https://docs.github.com/en/copilot/reference/cli-command-reference) uses the stored CLI session UUID in plan mode. |
| Pi | [Pi](https://pi.dev/) uses the stored session file with tools, extensions, skills and templates disabled. |
| DeepSeek Harness | The [headless profile](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/cli-help.md) must have access to that same persisted session. A custom `CAMPUS_DSH_SESSIONS` changes only the reader. Configure the headless profile to use the same store. |
| OpenCode | [OpenCode](https://opencode.ai/docs/cli/) runs against the indexed session in its working directory. |
| Hermes Agent | [Hermes](https://hermes-agent.nousresearch.com/docs/user-guide/cli/) reads the query from standard input. The CLI needs `--quiet` and `--no-restore-cwd` so only the reply appears and the selected working folder stays in effect. |
| Antigravity | `agy` resumes a CLI conversation in plan mode. IDE-only records need a bridge. The selected root is the working directory when the index omits it. |
| Cursor | `cursor-agent` resumes a saved local chat in ask mode, using the selected root where the transcript has no directory. |
| Paseo | [Paseo](https://github.com/getpaseo/paseo/blob/main/packages/cli/src/commands/agent/send.ts) queues a follow-up for an existing agent. Its CLI reads a short-lived private prompt file, removed when it exits. |
| Orca | [Orca](https://orca.dev/docs/cli/reference) needs a live, host-owned chat with a confirmed Orca session ID. Snapshots, worktrees and terminal panes have no native chat route. Campus checks the destination and queue status on the returned chat receipt. The message may be visible in the local process list. |
| Emdash | A [versioned provider link](https://github.com/generalaction/emdash/blob/main/packages/core/src/runtimes/conversations/node/persistence/payload-codecs.ts) can resume a known Codex, Claude Code, Copilot, OpenCode or Cursor session. Older project indexes need a bridge. |

Every native route depends on the installed version and a matching profile. Campus never falls back to the most recent chat. If the CLI is outside the app's search path, set the matching `CAMPUS_<TOOL>_BIN` to an absolute trusted executable or Node script. For example, use `CAMPUS_CODEX_BIN`. On Windows use an executable or the CLI’s JavaScript entry point. Batch files are not executed. The [tool guide](tools.md) lists profile locations.

### Full T3 inventory and linked machines

Use the [full T3 connection](../README.md#connect-to-t3) with a separate `CAMPUS_T3_SEND_TOKEN_FILE` for an existing session that permits `orchestration:operate`. Never reuse the read-only token. Add `--linked` for an already linked environment. Campus checks the exact environment, project, thread and pending requests at review and again before dispatch. A follow-up to the same running turn can queue as its timestamp changes. A different turn requires a new review. A missing, expired or unreadable link cannot fall back to the local thread. No operating session is needed for the single-project CLI path.

### Host bridge for a different version or integration

A trusted operator can set `CAMPUS_PROMPT_BRIDGE` to an absolute executable or Node script. It takes precedence for all enabled prompt tools. Only allow the tools the bridge implements. Campus invokes the bridge directly for one message and writes one UTF-8 JSON object to standard input. It contains `version` (1), `requestId`, `tool`, `environment`, `local`, `project`, `session`, `message` and optional `workspace`, `cwd` and `kind`. Treat metadata as untrusted. Verify the exact account, project and session, enforce workspace boundaries, deduplicate request IDs and reject ambiguous or missing targets. Never evaluate text as a command.

Return one JSON object on standard output, under 64 KiB, then exit successfully. Echo the actual request ID. Report `submitted` or `queued` only after acknowledgement, or `completed` with an optional plain-text `reply`. Return a nonzero exit status for any uncertain outcome. Campus never retries automatically.

```json
{"requestId":"example-request","status":"completed","reply":"The test suite passed."}
```

Prompt mode requires a built-in pack and direct loopback access. Never forward it through a proxy. Requests use an exact origin and a single-use ticket that expires in three minutes. Refreshing the screen does not extend it. A change to the destination or queue requires a new review and keeps your draft. The host checks the room again before dispatch. Another tab cannot send a second message with an old ticket. Turning off sending in a desktop T3 project also disables message content for subsequent reads. These checks help protect against cross-site requests, but do not provide authentication against other software running on the computer. See the [security policy](../SECURITY.md).
