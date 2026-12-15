# Contributing to Campus

A first contribution can be small. Fix an unclear label, add a missing failure case or improve a control that is hard to reach on a phone. For a new provider, large dependency or change to what Campus reads, open a proposal before building it so the scope and privacy trade-offs are clear.

Read the [community guidelines](CODE_OF_CONDUCT.md). Use the [security policy](SECURITY.md) for vulnerabilities.

For a tool connector, follow the [reader checklist](docs/tools.md#adding-a-reader). Include the supported storage format, a synthetic record and one example where the input must be rejected. Keep logic for local files and commands out of the renderer.

## Start with the demo

Fork the project, clone your fork and create a branch from the current `main`. From the checkout, run

```sh
git switch -c fix/rack-labels
npm ci --ignore-scripts
npm run demo
```

Open [the demo](http://127.0.0.1:4317/). Try **Style** to compare Studio and Orbital. Stop the server with Ctrl+C. Development checks use fictional data and need no T3 session. Node.js 24 and 26 are covered by the workflow.

| If you are changing | Start in | Check with |
| --- | --- | --- |
| Provider readings or thread state | `adaptadores/` and `nucleo/` | `npm test` and `npm run prova:uso` |
| Links, archived chats or keyboard controls | `pagina/` | `npm run prova:navigation` and `npm run prova:teclado` |
| Search, travel or switching modes | `pagina/play-directory.js`, `pagina/travel.js` and `pagina/waypoint.js` | `npm run prova:destinations` |
| Movement, landmarks or flight | [Gameplay guide](docs/gameplay.md) | `npm run prova:gameplay`, `npm run prova:flight` and `npm run prova:mobile` |
| Camera, signs or mobile layout | `pagina/` and `pacotes/base/` | `npm run prova:zoom`, `npm run prova:leitura` and `npm run prova:sinalizacao` |
| Rack effects or characters | `pagina/steam.js` and `pacotes/` | `npm run prova:steam` and `npm run prova:recorte` |
| A content pack | [Pack guide](docs/packs.md) | `npm run prova:app -- real --pack ./my-pack` |
| Site or package contents | `scripts/`, `bin/` and `package.json` | `npm run prova:site` and `npm run prova:instalar` (see `provas/instalar/README.md` in the checkout) |

## Connect a new tool

Try the [Snapshot API](docs/integration.md) first. Most tools can export session metadata without adding a reader, a dependency or a special case in a view. Check a fictional export with `node bin/campus.mjs snapshot workspace.json --check` and exercise the viewer with `npm run test:snapshot`. For an inline panel, follow the [embed guide](docs/embed.md) and run `npm run test:embed`. Keep permissions and routing in the host. For a built-in reader, describe which extra capability requires local discovery and add tests for missing access, malformed data and recovery.

## Keep the change reviewable

1. Describe the problem in terms of what a user sees. For a fix, add a test that fails before the change. A made-up example is usually enough.
2. Keep T3-specific fields in the adapters. Treat a missing value, a measured zero and a stale reading as different cases. Keep browsing read-only by default. Test opt-in prompt delivery with fictional receivers and no real account.
3. Provide a readable text equivalent for a visual cue. Test keyboard, touch, zoom, reduced motion and the text-only view where relevant. Use English for interface text and documentation. Preserve user text and existing integration identifiers.
4. Keep unrelated formatting, dependency updates and refactors separate. Pair a fix with its regression test. When one change depends on another, put the shared contract first, then the behavior, then the UI. Each commit should be understandable and testable on its own.
5. Use short imperative subjects such as `fix(archive): keep the search when retrying`. Explain the reason in the body when the trade-off is easy to miss. Branch names and subject prefixes are conventions.

## Before opening a pull request

Run the following checks from a clean checkout.

```sh
npm run check
git diff --check
```

For changes visible in the app, also run `npm run test:browser`. It checks startup, navigation, zoom, rack activity, all four modes, travel, enlarged text, provider signs, touch controls and the static demo in sequence. Set `CHROMIUM` to your Chromium or Chrome executable if needed. Use one headless browser at a time for performance checks. See `provas/visual/README.md` in the checkout for visual checks.

Review `git diff --cached` before committing. Keep secrets, local paths, session files, generated builds and real screenshots out of the entire branch history. Read `testes/gravacoes/README.md` in the checkout before adding test data. Include source and license details for new assets or dependencies.

Open a pull request against `main`. Include the reason, how to reproduce it and which checks you ran. For a visible change, attach a fictional demo capture and describe the expected behavior in words. If a test needs a device you lack, say which one. Use a draft for unfinished work.

A maintainer reviews the behavior, scope, privacy and checks. Address requested changes in the same branch. A small accepted pull request normally becomes one squash commit with author credit preserved. A series of independent, meaningful commits can be retained. See [how reviews work](docs/maintaining.md).

By submitting your own work, you agree to contribute it under the project’s [MIT license](LICENSE). Keep third-party notices intact and submit only material you have permission to share.
