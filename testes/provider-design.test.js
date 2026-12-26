import assert from "node:assert/strict";
import test from "node:test";
import { MARCAS } from "../pacotes/base/identidades.js";
import { providerDesign } from "../pacotes/base/provider-design.js";
import { workspaceDirectory } from "../pagina/play-directory.js";
import { faceAisle, rackDetail } from "../pagina/play-furnishings.js";
import { createArchBuilder, createSignAtlas, rackReadout } from "../pagina/play-world-art.js";

test("a provider keeps its connector across model changes and opaque session IDs", () => {
  for (const id of Object.keys(MARCAS)) {
    const design = providerDesign({ id });
    assert.equal(design.key, id);
    assert.ok([design.accent, design.secondary].every(c => Number.isInteger(c) && c >= 0 && c <= 0xffffff));
  }
  const custom = { id: "custom", origem: "Claude Code", nome: "Lab", modelos: [{ id: "gpt-5" }] };
  assert.equal(providerDesign(custom).key, "claude");
  assert.equal(providerDesign({ id: "provider-abcdef", nome: "Codex" }).key, "openai");
  assert.equal(providerDesign({ id: "provider-abcdef", nome: "Vertex AI" }).key, "vertex");
  for (const p of [null, { id: "__proto__" }, { id: "claude-copy" }, { id: "claude", origem: "custom" }]) {
    assert.equal(providerDesign(p).key, "generic");
  }
});

test("the desk, cabinet and linked directory share one identity; the balance stays mutable", () => {
  const source = {
    agora: 0, ambientes: [{ id: "a", nome: "Host", local: true }],
    projetos: [{ id: "f", nome: "App", ambiente: "a" }],
    salas: [{ id: "r", nome: "Test", provedor: "lab", ambiente: "a", projeto: "f", estado: "trabalhando" }],
    provedores: [{ id: "lab", nome: "Lab", origem: "Codex", ambiente: "a",
      cota: { janelas: [{ rotulo: "Monthly", tipo: "mes", usado: 1, voltaEm: 50 }] } }],
  };
  const directory = () => workspaceDirectory(source, { aoAbrirTela() {}, aoVerUso() {} });
  const { places, campus } = directory();
  const provider = places.get("provider/lab");
  assert.equal(provider.design.key, "openai");
  assert.equal(provider.design, places.get("room/r").design);
  assert.equal(provider.design, campus.environments[0].providers[0].design);
  assert.equal(provider.status, "active");
  const atlas = createSignAtlas("orbital");
  const reading = rackReadout(provider);
  assert.equal(reading.fraction, 0);
  atlas.addRackDisplay({ ...reading, x: 0, y: 1, z: .51, width: 1.64, height: 1.02 });
  assert.equal(atlas.updateRacks([provider]), 0);
  source.provedores[0].cota.janelas[0].usado = .7;
  const changed = directory().places.get("provider/lab");
  assert.equal(changed.design, provider.design);
  assert.equal(atlas.updateRacks([changed]), 1);
  source.disconnected = true;
  const offline = rackReadout(directory().places.get("provider/lab"));
  assert.equal(offline.fraction, null);
  assert.equal(offline.issue, "Offline");
  assert.equal(rackReadout({ providerState: "desligado" }).signal, "turned off");
});

test("all eight cabinet profiles fit the street and rotated atrium sockets in both themes", () => {
  const shapes = new Map();
  for (const id of Object.keys(MARCAS)) {
    const design = providerDesign({ id });
    shapes.set(design.shape, design);
  }
  assert.equal(shapes.size, 8);
  for (const theme of ["studio", "orbital"]) for (const side of [-1, 0, 1]) {
    const profiles = new Set();
    for (const design of shapes.values()) {
      const arch = createArchBuilder(theme);
      const { art } = faceAisle(arch, {}, 0, 0, side);
      rackDetail(art, { kind: "provider", status: "active", design }, 0, 0, 0, side === 0);
      const parts = arch.finish().children.filter(o => o.name.startsWith("arch-"));
      assert.ok(parts.length <= 4, "reuse the four architecture batches");
      profiles.add(parts.map(p => p.geometry.index.count).join("/"));
      for (const { geometry } of parts) {
        const { position, normal } = geometry.attributes;
        assert.ok(position.array.every(Number.isFinite) && normal.array.every(Number.isFinite));
        geometry.computeBoundingBox();
        const { min, max } = geometry.boundingBox;
        const bound = (axis) => Math.max(-min[axis], max[axis]);
        assert.ok(bound("x") <= (side ? .59 : 1.05) && bound("z") <= (side ? 1.19 : .56),
          `${design.key} must stay inside the existing collision bounds`);
        assert.ok(min.y >= 0 && max.y < 2.5);
      }
    }
    assert.equal(profiles.size, shapes.size, "profiles must differ in geometry, even without colour");
  }
});
