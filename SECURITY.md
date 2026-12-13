# Security policy

## Report a concern privately

For a vulnerability or an accidental disclosure, use **Report a vulnerability** in the repository’s Security area when available. Include the affected revision, impact, and minimal steps using fictional data. State which operating system, Node version and browser you used. Leave out tokens, live links, session files, provider accounts, chat text, logs and raw screenshots.

If private reporting is unavailable, ask the maintainer for a private reporting channel in a new issue containing only that request. Keep details private until the maintainer and reporter agree on disclosure. If a credential has already been exposed, revoke or rotate it through its issuer promptly.

The current `main` branch is the target for fixes until versioned releases are available. The maintainer will reproduce a report privately, review the fix and coordinate publication with the reporter.

## Trust boundaries

- The [tool list](docs/tools.md) is an operator setting. All viewers can select all enabled tools. A URL parameter changes one tab’s selection and grants no additional access. Configure a short allowlist on any shared installation.
- The standalone readers parse local indexes or bounded portions of session files in a worker. They can expose project labels, models, times, counts and session IDs, including those in copyable resume commands. Keep screenshots and exports private. Do not attach a database, transcript or real command to a report.
- Orca is opt-in and can run a local executable. Use an absolute path to a trusted CLI or provide an operator-created snapshot. Keep the host’s search path under your control.

- Use the fictional demo to review unfamiliar code. Packs are JavaScript running in the same page as Campus. Never use a live session while reviewing an untrusted pack or pull request.
- Connect to T3 only with a scoped read-only session. Keep the token outside the checkout in a private file. Session issuance and renewal are separate from Campus.
- A loopback address and host validation limit where requests are accepted. Neither identifies a viewer. Restrict any proxy or tunnel to trusted users. Live views can disclose names, activity, quotas, and conversation content when enabled.
- Cache reading, linked usage over SSH and local output sampling require separate configuration. Use only existing trusted SSH connections. Do not expose databases, raw usage files or provider credentials to browsers.
- Only the output of `npm run site` is intended for static hosting. Inspect that folder before deploying. Never serve the checkout or the connected app as a public demo.
