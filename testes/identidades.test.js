import test from "node:test";
import assert from "node:assert/strict";
import { provedores } from "../adaptadores/t3/mapear.js";
import { MARCAS, marcaDoProvedor, fabricanteDoModelo, temMarca } from "../pacotes/base/identidades.js";

test("as placas seguem a origem mesmo se o nome mudar, sem modelos ou com catálogos cruzados", () => {
  const conectores = {
    codex: "openai", cursor: "cursor", antigravity: "antigravity", claudeAgent: "claude",
    opencode: "opencode", grok: "grok", pi: "pi", muse: "muse", fx: "fx", kiro: "kiro", gemini: "gemini",
  };
  for (const [driverKind, marca] of Object.entries(conectores)) {
    const [p] = provedores({ providers: [{ providerInstanceId: "local", driverKind, displayName: "Custom", models: [] }] });
    assert.equal(marcaDoProvedor(p), marca);
    assert.ok(temMarca(marca));
    assert.equal(marcaDoProvedor({ ...p, modelos: [{ fabricante: "openai" }] }), marca);
  }
  assert.equal(marcaDoProvedor({ nome: "DeepSeek Harness" }), "deepseek");
  assert.equal(marcaDoProvedor({ nome: "GitHub Copilot" }), "copilot");
  assert.equal(marcaDoProvedor({ origem: "github-copilot" }), "copilot");
  assert.equal(marcaDoProvedor({ nome: "Hermes Agent" }), "hermes");
  assert.equal(marcaDoProvedor({ id: "other", nome: "Other", modelos: [{ fabricante: "openai" }] }), null);
  assert.equal(marcaDoProvedor({ id: "codex", origem: "Unknown" }), null);
  assert.equal(marcaDoProvedor({ nome: "__proto__" }), null);
  assert.equal(marcaDoProvedor({ id: "cursor-impersonation" }), null);
});

test("os símbolos locais são caminhos vetoriais e o modelo pode ter outro fabricante", () => {
  assert.equal(fabricanteDoModelo("openai/gpt-6.3-astra"), "openai");
  assert.equal(fabricanteDoModelo("anthropic/claude-opus"), "anthropic");
  assert.equal(fabricanteDoModelo("composer-2"), "cursor");
  assert.equal(fabricanteDoModelo("unknown"), null);
  assert.ok(MARCAS.openai.caminho.length > 1000);
  for (const { caixa, caminho } of Object.values(MARCAS)) {
    assert.equal(caixa, 24);
    assert.match(caminho, /^M[MLHVCSQTAZmlhvcsqtaz\d., \-]+$/);
  }
});
