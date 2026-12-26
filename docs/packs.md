# Campus Content Packs (Format 1)

> **Security notice:** A content pack is JavaScript code that runs in the browser page where your thread titles and conversation content are shown. **Only install packs you trust.** The Campus server serves static files from the pack folder (`.js`, `.json`, `.css`, `.svg`) and never executes pack code on the server.

A content pack replaces the entire 3D world (floors, rooms, actors, lighting, palette, and optional districts/skyline) without changing the Campus core or adapters.

## Quick Start

From a checkout with `npm ci` complete, scaffold a pack with the eight required hooks.

```sh
node bin/campus.mjs new-pack ./my-pack
npm run demo -- --pack ./my-pack
```

Edit `my-pack/pack.js` (for example `fundo` or `paleta`) and reload the browser. Use `--pack studio`, `--pack orbital` or `--pack starter` to open a built-in pack. Its folder and manifest identifiers stay the same for existing integrations. An existing folder with the requested name takes precedence, so you can also use `--pack ./my-pack` to load your own files.

## Manifest (`pack.json`)

Every pack folder must contain a `pack.json` at its root:

```json
{
  "name": "my-pack",
  "version": "0.1.0",
  "license": "MIT",
  "author": "Your Name",
  "description": "Custom content pack for Campus.",
  "entry": "pack.js",
  "format": 1
}
```

- **Required:** `name` (`[a-z0-9-]`, 1–64 chars), `version` (non-empty string), `entry` (relative `.js` path inside the pack folder), `format` (integer; currently `1`).
- **Recommended:** `license`, `author`, `description` (strings).

## Imports & Base API (`../base/*`)

Packs must never import from `nucleo/` directly. Instead, import from:

- **Base API (`../base/<module>.js`):** served at `/base/` in the browser and mapped automatically for external packs in Node tests:
  - `cabos.js` — shared cable routes, raised crossings, exposed walls and provider terminals
  - `corrente.js` — single-pass lighting for live cable paths
  - `pegadas.js` — shared walking paths for the request queue
  - `pontes.js` — modular bridges, landing gates and disconnected spans
  - `provider-design.js` — shared connector shapes and material colors for equipment, stations and vehicles
  - `identidades.js` — static, attributed vector marks and connector names, also available without WebGL
  - `formato.js` — `FORMATO` (`1`) and `MODULOS_DA_BASE`
  - `kit.js` — `pincel()`, `rotulo()`, `sprite()`, `brilho()`, `sombra()`, `placaDeParede()`
  - `planta.js` — grid layout (`ANDAR`, `CORREDOR`, `SALAS`, `MESA`, `FILA`, `DATA_CENTER`, `VAGAS`, `plantaPara()`)
  - `paletas.js` — deterministic layer palette selection (`escolher()`) and OKLab color distance
  - `terreno.js` — a continuous floor with an optional archive opening, world-space patterns and clearance for lots and footbridges
  - `modelos.js` — `modeloDaSala()`, `textoDaSala()`, `desenharEsforco()`, `telaDaSala()`, `trocaDaSala()`, `racksDoProvedor()`
  - `marcas.js` — monochrome provider/model marks (`desenharMarca()`, `geometriaDaMarca()`, `inicial()`)
  - `gestos.js` — deterministic poses for the built-in characters
  - `volume.js` — sculpted profiles and shared head, hand and foot anchors for both levels of detail
  - `geometria.js` — 2D/3D polygon helpers (`fecho()`, `sobreposicao()`)
  - `textos.js` — UI string table (`T`)
- **three.js:** bare specifiers (`"three"`, `"three/addons/..."`) resolved by the page import map.
- **Pack-local modules:** relative paths (`"./pieces.js"`). Nothing outside the pack imports internal files by name; Campus only imports the `entry` module.

## Entry Module Hooks

The entry module exports named hooks. Passing/returning the wrong type or omitting a required hook produces a clear error in the CLI and page alert while keeping the text list running.

### Required Hooks

| Export | Type / Signature | Returns |
|---|---|---|
| `fundo` | `"#rrggbb"` | Clear color behind the scene |
| `luz` | `{ direcional: { cor, intensidade, posicao: [x,y,z] }, ambiente: { cor, intensidade } }` | Scene lights (created by Campus; packs do not add lights) |
| `paleta` | `{ cenario: ["#..."], camadas: { ambientes: [{}], projetos: [{}], modelos: [{}] }, estado: { precisaDeVoce, trabalhando, erro, concluido }, placa?: ["#..."] }` | Closed palette and 4 reserved state colors |
| `preparar(opcoes)` | `{ THREE, dados, planta, kit, marcas, modelos, cores, vista, medir? }` | Opaque `ctx` passed to subsequent floor/room hooks |
| `montarAndar(ctx, grupo)` | Adds floor slab, title, user desk, queue, provider bays to `grupo` | `{ placasDosProvedores?, filaNaTela? }` or `{}` |
| `montarSala(ctx, sala, grupo, opcoes)` | `opcoes`: `{ fase, trocaSeparada, baiasVazias, baiasDeQuemSai, baiasProntas }` | `{ atores, monitor: { centro, raio, caixa }, porta: [x,z], letreiro, assentos, principal, placa?, formas? }` |
| `poseParada(ator, t, animar)` | Pure function of actor, time `t` (seconds), and `animar` boolean | `{ chave, opcoes }` (`chave` caches identical poses; `opcoes` goes to `malhaDoAtor`) |
| `malhaDoAtor(kit, ator, opcoes, onde)` | `onde`: `{ x, z, rotY }` | `THREE.Mesh` for the actor |

Each entry in `atores` has `{ chave, sala, tipo: "agente"|"subagente", pose, x, z, rotY, aparencia, baia?, caminho?, ausente? }`. Walking speed, path scheduling, and 12 fps clamping live in Campus (`pagina/passagens.js`), not in packs.

### Rack activity

Each provider in the floor data has an `output` summary. Its `total` counts running tasks in this environment, `count` counts those with measurements, and `rate` is their combined approximate output in tokens per second or `null`. A measured zero is valid. The renderer attaches one shared effect to existing `rack` targets, preferring a model in `emCurso`. Keep the rack’s bounding box close to its physical roof. A pack without rack targets still has text readouts and needs no particle code.

### Minimal Entry Example

```js
export const fundo = "#e6e6e6";
export const luz = {
  direcional: { cor: "#ffffff", intensidade: 2.2, posicao: [6, 12, 4] },
  ambiente: { cor: "#ffffff", intensidade: 1.1 },
};
export const paleta = {
  cenario: ["#f2f2f2", "#b8b8b8", "#8c8c8c", "#4d4d4d"],
  camadas: {
    ambientes: [{ laje: "#ece8e1" }, { laje: "#e1e6ec" }],
    projetos: [{ faixa: "#c9c3d9" }, { faixa: "#c3d9cc" }],
    modelos: [{ modelo: "#b9a7c7" }, { modelo: "#a7c1c7" }],
  },
  estado: {
    precisaDeVoce: "#e0a800",
    trabalhando: "#2b7fd9",
    erro: "#d1344b",
    concluido: "#2e9e62",
  },
};
export function preparar(opcoes) { return opcoes; }
export function montarAndar(ctx, grupo) { return {}; }
export function montarSala(ctx, sala, grupo, opcoes) {
  return { atores: [], monitor: { centro: [0, 1, 0], raio: 0.7, caixa: [[0, 0], [0, 1], [0, 0]] }, porta: [0, 0], letreiro: null, assentos: [], principal: [0, 0] };
}
export function poseParada(ator, t, animar) { return { chave: "par", opcoes: { pose: "parado", sentado: true } }; }
export function malhaDoAtor(kit, ator, opcoes, onde) { return kit.pincel().caixa({ l: 0.4, a: 0.9, p: 0.3, cor: "#8c8c8c" }).malha(); }
```

### Optional Loose Hooks

Omitted loose hooks fall back to Campus defaults:

| Export | Default | Purpose |
|---|---|---|
| `BAIAS` | `4` | Max subagent bays rendered per room (`0`–`4`) |
| `FESTA_S` | `0` | Celebration duration in seconds when a thread finishes |
| `poseDeQuemAnda(passo, fase)` | Built-in walk pose | Walking pose for `passo` `0..3`, optionally using `fase` `0..7` for a smoother stride |
| `selo(kit, tipo)` | None | `"+1"` / check sprite on subagent entry/exit |
| `destaqueDaSala(kit, planta, id)` | None | `{ malha }` highlight frame for the selected room |
| `montarEntorno(kit, grupo, dados)` | None | Optional campus landscape in world coordinates. Called when the lots or bridge routes change. |
| `tituloDoAndar(planta)` | `planta.TITULO?.centro` | `[x, z]` anchor of the floor title |
| `LAYOUT`, `ALTURAS` | `null` | Room bay coordinates used by appearance proofs |
| `montar(opcoes)` | `null` | Static scene hook used by `provas/visual/capturar.mjs` |

### Optional Groups

Each optional group is exported as an object. If present, all of its members are required; if omitted, Campus skips drawing that subsystem while the text list and `aria-live` mirror remain intact.

| Group | Required Members |
|---|---|
| `cabos` | `montarCabos(ctx)` → `{ malha, pecas, formas }` |
| `obra` | `montarObra(ctx, sala, [{ baia, f }])` → `Mesh`; `sobe`, `desce`, `espera` (s) |
| `distritos` | `montarDistritos(ctx, grupo, { girando, saindo, simples })`, `lugarDosDistritos(planta)`, `VAGAS`, `caminhao` (s) |
| `ferramentas` | `montarFerramentas(ctx, { simples })` → `{ malha, itens }` |
| `moveis` | `montarMoveis(ctx, lista, { simples })` → `{ caixas, cabecaDoVisitante? }`; `tiques` (per s) |
| `visitante` | `placaDoVisitante(kit)` → `Sprite`; `duracao` (s) |
| `arquivo` | `PORAO`, `LUGAR_DA_PLACA`, `CAIXAS_NA_ESTANTE`, `lugarDaCaixa(i)`, `montarArquivo(kit, dados, grupo)`, `malhaDaCaixa(kit)` |
| `campus` | `corpoDoPredio(predio)`, `montarPredio(kit, predio, opcoes)`, `montarPonte(kit, ponte, opcoes)`, `arrumarPlacas(opcoes)`, `montarAndaime(kit, predio)`, `malhaDoViajante(kit)`, `montarFoco(kit, retangulo)` |

## Visual Rules & Weight Caps

- **4 reserved state colors:** `precisaDeVoce`, `trabalhando`, `erro`, `concluido`. Scenario and layer colors must stay away from them (OKLab hue/chroma distance >= `0.07`).
- **Never color alone:** pair every state color with a distinct shape or icon.
- **Procedural pieces:** flat-shaded vertex-colored geometry built in code (`kit.pincel()`), no image textures, no post-processing, no extra lights.
- **Weight & stillness caps:** at most **100 draw calls** and **100,000 triangles** in the worst-case floor/campus view; at most **12 fps** in Live mode; **0 frames drawn** when the scene is quiet or hidden.

## Testing Your Pack

All 8 generic Campus proofs accept `--pack <folder>` (works for built-in names or any external directory):

```sh
npm run prova:app -- real --pack ./my-pack
npm run prova:recorte -- real --pack ./my-pack
npm run prova:peso -- --pack ./my-pack
npm run prova:quietude -- --pack ./my-pack
npm run prova:teclado -- real --pack ./my-pack
npm run prova:planta -- real --pack ./my-pack
npm run prova:ordem -- --pack ./my-pack
npm run prova:custo -- --pack ./my-pack
```

Run these checks one at a time. Set `CHROMIUM` to the path of the browser executable when it is outside `/usr/bin/chromium`.
