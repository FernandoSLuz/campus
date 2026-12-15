# What works with each tool

Choose the tool that saved the session. A Codex conversation in T3 Code belongs to **T3 Code**. A conversation started in the Codex CLI belongs to **Codex**. The picker opens one source per tab. It does not combine copies of the same conversation from different tools.

All four views use the same source. **History** includes older sessions outside the map. **Archive** in the table means the reader also recognizes a source archive flag. A **command** is a copyable resume hint for an eligible ID. Run it in the original directory with the same profile. A link opens the original tool only if that tool registered its protocol.

## Where to start

| Tool | Sessions and history | Return to the original | Reviewed prompts on this computer |
| --- | --- | --- | --- |
| T3 Code · full connection | Projects, threads, archive, requests and subagents | T3 link when supplied | Separate operating session. Linked routes check the environment. Simulated sends. |
| T3 Code · project folder | Threads in one local project, pending requests and archive when listed | T3 link when supplied | Local CLI. A live project was read and a review ticket was offered. Sends tested with a fictional receiver. |
| Codex | Local threads and archive | Command | Isolated CLI test · UUID in a read-only sandbox |
| Claude Code | Project sessions and reported models | Command | Isolated CLI test · UUID in plan mode |
| GitHub Copilot | CLI sessions and turn events | Command | Isolated CLI test · CLI UUID in plan mode |
| Pi | Saved session files by project | Command | Isolated CLI test · session file with tools disabled |
| DeepSeek Harness | Local session headers | Use the original app | Isolated CLI test · matching headless profile required |
| OpenCode | Local database and archive | Command | Isolated CLI test · session and working directory |
| Hermes Agent | Sessions, tool counts and archive | Command | Isolated CLI test · session ID and selected directory |
| Paseo | Saved agents and archive | Use the original app | Isolated CLI test · queue for an existing agent |
| Orca | Worktrees, agent state and archive | Use the original app | Isolated CLI test · live host chat only. Snapshots and terminal panes stay draft-only. |
| Antigravity | CLI and IDE indexes | Command for CLI only | Signed-out failure checked. Authenticated CLI sends unverified. IDE-only entries need a bridge. |
| Cursor | Local agent transcripts | Command | Signed-out failure checked. Authenticated sends unverified. |
| Emdash | Project tasks, conversations and archive | Use the original app | Experimental provider links. Fictional Emdash records exercised four isolated CLIs. No Emdash desktop send verified. |
| Snapshot API or embed | Sessions, requests and history supplied by the host | Host callback if implemented | Read-only. The host owns actions and permissions. |

**Usage limits** require a report from the source. The full T3 connection supports provider reports and optional usage inputs. A T3 project opened through its CLI does not report balances by itself. Snapshot hosts can supply their own limits. The standalone session readers do not infer quota percentages from model names, message counts or token throughput. For reporting windows and resets, see [Data centers](../README.md#data-centers).

## What the tests establish

An **isolated CLI test** used a real client executable with a temporary profile, a fictional conversation and a local receiver. The receiver checked the session and message. This tests routing without spending an account’s credits. It does not establish compatibility with every client version, login, extension or enterprise policy. Browser tests exercise fictional session indexes in each view.

- Start with **Browse sessions** or **Browse a T3 project…**. The desktop app opens read-only. See [installation](install.md) and [storage locations](tools.md).
- To send, explicitly enable reviewed prompts for a trusted project. Check the tool, environment, project and session before sending. A prompt can change files or cost money. Busy, archived, inaccessible or ambiguous sessions may be draft-only. Respond to approvals and questions in the source app.
- **Queued** and **submitted** describe the handoff to the tool. Check the original conversation if the result is unconfirmed. Campus does not retry automatically. See [delivery details](prompts.md).
- To add your own viewer, start with the [embed guide](embed.md) or [Snapshot API](integration.md). You can integrate a read-only view without exposing provider credentials or a command runner.
