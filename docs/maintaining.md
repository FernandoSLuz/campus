# Reviewing contributions

This guide describes how to decide whether a change belongs in Campus. See [Contributing](../CONTRIBUTING.md) for the contributor’s side of the review.

## Triage

1. Read the goal and the smallest example. Confirm the device, style, motion setting and data source where relevant. Ask for fictional examples only. Route sensitive reports through the [security policy](../SECURITY.md).
2. Reproduce a bug on the current `main` before trying the fix. Give priority to data exposure, incorrect balances, broken destinations and inaccessible controls. Link duplicate reports to the one that will track the work.
3. For a proposal, agree on who benefits and what they should see. Check whether a pack can solve it without changing the core. Explain scope decisions and offer a smaller path when possible.

## Review a pull request

Start with the diff, including workflow, lockfile and test changes. Code from a fork can run arbitrary commands. Use an isolated checkout with a clean home directory, demo data, no live T3 session, SSH agent or credentials. Keep privileged steps out of pull request checks.

| Change | What to verify |
| --- | --- |
| Fix | The reproducer fails on the old revision and passes on the proposed revision. The test exercises the cause. |
| Provider or adapter | The read stays opt-in where required. A missing, stale or offline source stays distinct from zero. Compare simultaneous accounts without leaking one account’s rate to another. |
| Session reader | Check a current upstream format, a damaged store and simultaneous tabs with different tools. Run `npm run prova:tools`. Before release, run `npm run test:tool-views` to check every standalone reader in every mode and both styles with fictional data. Inspect the data returned to the browser, including History, and verify an explicit demo cannot reach any reader. |
| Destinations or tool actions | Change modes with a selected stop. Reorder or remove the selection during a live update. Check the global and project archives, pending requests and a provider without a project. Verify that travel alone cannot send a response or approve a request. |
| Layout or motion | Use both styles, a narrow viewport, mouse and touch controls, keyboard navigation and reduced motion. Check the corresponding text in the sidebar. |
| Pack, dependency or distribution | Inspect the source, license, lockfile, notices and package contents. Confirm the static site contains only fictional data. |

Run `npm ci --ignore-scripts`, `npm run check` and the relevant browser checks. Read the results for the latest revision. If a check fails, reproduce and explain it before merging. Separate required fixes from optional suggestions. When requesting changes, say which behavior fails and how to verify the correction.

## Decide and merge

- Accept a focused change when it resolves the agreed problem, protects existing data and behavior, passes the checks and has no unresolved review requests. Ask another maintainer to review changes to data access, workflow permissions or dependencies when available.
- Use a squash merge for a single change with work-in-progress commits. Use a rebase merge to preserve a short series when each commit is independently usable and tested. Keep prerequisite contracts first, behavior and its tests together, then interface and documentation.
- Check the proposed title, author and `Co-authored-by` trailers. Preserve contributor credit and the [MIT notice](../LICENSE). Include the pull request number and a short reason for the change. Never expose an author’s private email in a correction.
- After merging, check `main` and close the linked issue with a verification note. Revert a regression with a new commit and a test. If a change is declined, explain the decision and when it could be reconsidered.

## Repository setup

When the project is hosted, set `main` as the default branch. Enable issues, private vulnerability reporting, squash merges and rebase merges. After the first successful workflow run, protect `main` against deletion and force pushes. Require pull requests, resolved discussions and the `Node 24`, `Node 26` and `Browser` checks. Require an independent approval once there are enough active maintainers to review each other’s work.

A merge is separate from a release. Follow the [release guide](packaging.md) to test the desktop packages, offline demo and draft release workflow. Before tagging a version, install from a fresh clone, run the checks, review `npm pack --dry-run` and verify the generated site and its credits. Keep the package private until publication is intentional. Record user-facing changes, known limits and contributor credit in the release notes.
