// O perfil de desenho escolhido pelo nome do renderizador WebGL: GL de software (SwiftShader, llvmpipe)
// desenha sem MSAA e a 8 quadros/s; placa de vídeo, com MSAA e a 12. O que a URL força vence.
import assert from "node:assert/strict";
import { test } from "node:test";

import { pixelDensity, ehDeSoftware, perfilDeDesenho, RITMO_DE_PLACA, RITMO_DE_SOFTWARE } from "../pagina/perfil.js";

const SOFTWARE = [
  "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)",
  "Google SwiftShader",
  "llvmpipe (LLVM 19.1.7, 256 bits)",
  "Mesa/X.org llvmpipe (LLVM 15.0.7, 256 bits)",
  "softpipe",
];
const PLACA = ["ANGLE (NVIDIA, NVIDIA GeForce RTX 3080 (0x00002206) Direct3D11 vs_5_0 ps_5_0, D3D11)", "Apple M2", "Mesa Intel(R) UHD Graphics 620 (KBL GT2)", "AMD Radeon RX 6800 (radeonsi, navi21, LLVM 17.0.6, DRM 3.54, 6.8.0)"];

test("GL de software: sem MSAA e a 8 quadros/s", () => {
  for (const nome of SOFTWARE) {
    assert.equal(ehDeSoftware(nome), true, nome);
    assert.deepEqual(perfilDeDesenho({ renderizador: nome }), { renderizador: nome, software: true, antialias: false, ritmo: RITMO_DE_SOFTWARE });
  }
  assert.equal(RITMO_DE_SOFTWARE, 8);
});

test("placa de vídeo (ou nome desconhecido): com MSAA e a 12", () => {
  for (const nome of [...PLACA, "", undefined]) {
    assert.equal(ehDeSoftware(nome), false, String(nome));
    const p = perfilDeDesenho({ renderizador: nome });
    assert.equal(p.antialias, true);
    assert.equal(p.ritmo, RITMO_DE_PLACA);
  }
  assert.equal(RITMO_DE_PLACA, 12);
});

test("a URL vence a escolha, nos dois sentidos, e o ritmo fica entre 1 e o teto", () => {
  assert.equal(perfilDeDesenho({ renderizador: SOFTWARE[0], antialias: true }).antialias, true);
  assert.equal(perfilDeDesenho({ renderizador: PLACA[0], antialias: false }).antialias, false);
  assert.equal(perfilDeDesenho({ renderizador: SOFTWARE[0], ritmo: 12 }).ritmo, 12);
  assert.equal(perfilDeDesenho({ renderizador: PLACA[0], ritmo: 4 }).ritmo, 4);
  assert.equal(perfilDeDesenho({ renderizador: PLACA[0], ritmo: 60 }).ritmo, 12);
  assert.equal(perfilDeDesenho({ renderizador: PLACA[0], ritmo: 0.2 }).ritmo, 1);
});

test("resolution overrides share one idle budget across all views and preserve Light mode", () => {
  assert.equal(pixelDensity(390, 840, 3, false), 1.5);
  assert.equal(pixelDensity(390, 840, 3, false, 2), 2);
  assert.equal(pixelDensity(390, 840, 3, true, 2, "detail"), 1);
  assert.equal(pixelDensity(390, 840, 3, false, 1.5, "detail"), 2);
  assert.equal(pixelDensity(1280, 720, 1, false, 1.5, "detail"), 1.25);
  assert.ok(pixelDensity(1920, 1080, 2, false, 1.5, "economy") < .7);
  assert.ok(pixelDensity(1920, 1080, 2, false, 1.5, "detail") ** 2 * 1920 * 1080 <= 5_000_001);
  assert.equal(pixelDensity(3840, 2160, 2, false, 2, "detail"), 1);
});
