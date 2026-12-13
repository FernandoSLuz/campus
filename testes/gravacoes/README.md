# Adapter fixtures

These offline fixtures preserve the response structure of a read-only T3 Code 0.1.16-nightly installation. The test adapter in [apoio.js](../apoio.js) matches each `pedido` (tool and arguments) to its `resposta` (response) or `erro` (error). A `nota` describes any synthetic or reconstructed cases.

The sample covers 720 threads across eight pages, including 26 top-level threads and 694 subagents, 12 projects, six environments and ten providers. Tests depend on this shape to catch pagination, orphan and grouping errors.

Keep new fixtures fictional and minimal. IDs, titles, machine names, paths, projects and local provider names have been replaced. Times have been shifted together so the newest reading lands on 15 January 2026 at 15:00 UTC. Thread activity retains only the item type, state and tool name, with external tool names replaced by placeholders. Never include a raw export, message, command, access token or provider account.
