# Check a reference scene

Use this harness to check the built-in styles against fixed data and cameras. It renders six rooms, a provider bay area and the viewer’s desk. For a new format 1 content pack, start with the [pack guide](../../docs/packs.md) and the app checks. This older harness only loads styles with an `estilo.js` entry.

## Run

Install dependencies with `npm ci`. Chromium runs headless with software rendering. Set `CHROMIUM` to an executable path when it is outside `/usr/bin/chromium`.

```sh
npm run prova:visual -- escritorio-facetado
npm run prova:visual -- estacao-orbital perto
npm run prova:visual -- esqueleto geral
npm run prova:quebras
```

The last command compares a working control with intentionally broken copies. It checks that each bad example fails for the expected reason. Scratch copies are isolated per run.

The default views are `geral` (the entire floor) and `perto` (two rooms and the viewer’s desk). The test writes PNG and JSON files to `provas/visual/saidas/` and exits with a nonzero code on failure.

| Setting | Effect |
| --- | --- |
| `DADOS=falsos` | Default scene with fictional providers and fallback initials |
| `DADOS=variante` | Reassign states, models, effort, environment and project |
| `DADOS=marcas` or `DADOS=marcas-variante` | Show provider and model identities |
| `DADOS=seis` | Add a second provider column, a low balance and a missing balance |
| `DADOS=estados` | Exercise the status examples |
| `TAMANHO=1680x900` | Set the viewport dimensions |
| `TEMPO=0.4` | Capture 0.4 seconds into a model change. Omit for the final frame. |
| `MOVIMENTO=reduzido` | Use an immediate model change |

## Shared scene data

See [pacotes/base](../../pacotes/base). Keep these definitions aligned with the corresponding data files.

- `dados-*.json` describes the fictional environment, project, rooms, queue, models, effort, open screen, previous model and expected answers.
- `planta.js` fixes positions in grid units. A room uses 6 × 5 units. The provider order maps to `VAGAS`.
- `modelos.js` provides `modeloDaSala`, `textoDaSala`, `desenharEsforco`, `telaDaSala`, `trocaDaSala` and `faseDaTroca`. Use the shared strings in `nucleo/textos.js`.
- `paletas.js` assigns stable environment, project and model colors by ID. `marcas.js` supplies recognizable marks or initials. See the [third-party notices](../../THIRD_PARTY_NOTICES.md).
- `palco.js` positions the camera and lights and runs the checks. `kit.js` supplies `pincel`, `rotulo`, `sprite`, `brilho` and `sombra`. Use `pincel({ suave: true })` for rounded shapes. Smoothing retains the vertex colors and costs more triangles.

## Style entry

A reference style in `pacotes/<name>/estilo.js` exports `estilo`. See the [minimal example](../../pacotes/esqueleto/estilo.js) for a complete implementation.

| Property | Meaning |
| --- | --- |
| `nome`, `tema`, `fundo` | Display name, description and background color |
| `paleta.cenario` | Up to 12 neutral colors |
| `paleta.camadas` | `ambientes`, `projetos` and `modelos`, each with at least two palettes of one to three colors |
| `paleta.estado` | Separate colors for `precisaDeVoce`, `trabalhando`, `erro` and `concluido` |
| `paleta.placa` | Up to three extra inks for signs and icons |
| `luz` | Directional color, intensity and position plus ambient color and intensity |
| `montar` | Build the scene from `THREE`, `cena`, `dados`, `planta`, `kit`, `marcas`, `modelos`, `vista`, `cores` and `fase` |

The active color layers are `cores.ambiente`, `cores.projeto` and `cores.modelo(id)`. The transition phase goes from 0 (previous model) to 1 (current model).

## What the checker measures

- The stage owns the directional and ambient lights. Reference styles use `MeshLambertMaterial`, `MeshBasicMaterial`, `SpriteMaterial` or `LineBasicMaterial`. Use only kit textures. Vertex-colored materials stay white with no emissive tint.
- Every environment, project and room must use its assigned palette. A color from a different inactive palette fails. Keep scene colors at least 0.07 away from status colors in the checker’s OKLab chroma plane. Reserve status colors for state.
- A canvas ink covering at least 4% of visible pixels at 50% opacity or higher must match a declared ink, palette color or background within 14 of 255 per channel. Brand and effort drawing calls are checked separately. Sprite tints also count.
- Environment, project, room and provider labels must be visible. The room label identifies the model, effort or missing effort and any open screen. A label uses `userData.rotulo`, visible parents, positive scale and opacity of at least 50%. The wide view keeps all sprites inside the frame unless marked `userData.cenario`. In the close view the two featured rooms and desk must fit.
- Give each room a single depth-tested, ground-supported sign at a consistent offset. Set `userData.placaDaSala` and describe supports in `userData.apoios` with `x`, `z`, `y0` and `y1`. Give each provider a single sign at the front of its bay with `userData.placaDoProvedor`.
- Declare silhouettes in `cena.userData.formas` with `nome`, `tipo`, `sala`, `poli`, `y0`, `y1` and optional `partes`. The projection tests detect intersections and occlusion of signs, people, monitors and marks. Mark provider posts with type `placa` and their `provedor` ID.
- The reference limits are 100 draw calls and 100,000 triangles. A blank, near-uniform or incorrectly sized image fails.

## Human review

Inspect both views. Thin strokes, gradients and translucent details can escape color sampling. Confirm that the actual lettering matches the accessible label and no object hides the text. A shape or icon should reinforce every status color. From the wide view, identify who needs help and which provider has run out of quota. Check finish and readability in the close view.
