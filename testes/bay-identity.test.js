import test from "node:test";
import assert from "node:assert/strict";
import { providerDesign } from "../pacotes/base/provider-design.js";
import { bayIdentity, createSignAtlas } from "../pagina/play-world-art.js";
import { createExploreWorld } from "../pagina/play-explore.js";
import { createPlatformWorld } from "../pagina/play-platform.js";

test("a bay identifies its connector or source, never the manufacturer of a hosted model", () => {
  const desk = { kind: "request", task: { provider: "Company", connector: "Cursor", source: "Orca",
    model: "gpt-5", title: "Approval · Terminal", observed: ["Search"] } };
  assert.equal(bayIdentity(desk).name, "Cursor");
  assert.equal(bayIdentity(desk).key, "cursor");
  assert.equal(bayIdentity(desk).subtitle, "Approval · Terminal");
  const saved = { kind: "room", task: { source: "Claude Code", model: "gpt-5", observed: ["Search", "Edit"] } };
  assert.equal(bayIdentity(saved).key, "claude");
  assert.equal(bayIdentity(saved).subtitle, "Seen · Search +1");
  assert.equal(bayIdentity({ kind: "room", task: { model: "gpt-5" } }), null);
  assert.equal(bayIdentity({ kind: "usage", label: "Data centers" }), null);
});

test("rack lettering separates live, available, historical and unavailable tools", () => {
  const rack = { kind: "provider", label: "Codex", equipment: {
    tools: ["Terminal", "Files"], available: ["Search"], observed: ["Preview"], summary: "2 models" } };
  assert.equal(bayIdentity(rack).subtitle, "In use · Terminal +1");
  assert.equal(bayIdentity({ ...rack, providerState: "offline" }).subtitle, "Offline");
  rack.equipment.tools = [];
  assert.equal(bayIdentity(rack).subtitle, "Available · Search");
  rack.equipment.available = [];
  assert.equal(bayIdentity(rack).subtitle, "Seen · Preview");
  rack.equipment.observed = [];
  assert.equal(bayIdentity(rack).subtitle, "2 models");
});

test("changing and clearing the reported identity reuses the same UVs and mesh", () => {
  const atlas = createSignAtlas("studio");
  const desk = { id: "desk", kind: "room", label: "Review", task: { source: "Codex", observed: ["Search"] } };
  atlas.addNameplate({ place: desk, x: 1, y: 2.31, z: 0, width: 1.94, height: .425, compact: true });
  const mesh = atlas.buildMesh();
  const uv = mesh.geometry.attributes.uv.array.slice();
  assert.equal(atlas.updateRacks([desk]), 0);
  desk.task.observed = ["Files"];
  assert.equal(atlas.updateRacks([desk]), 1);
  desk.task.source = "Claude Code";
  assert.equal(atlas.updateRacks([desk]), 1);
  desk.task = {};
  assert.equal(atlas.updateRacks([desk]), 1);
  assert.equal(atlas.updateRacks([desk]), 0);
  assert.deepEqual(mesh.geometry.attributes.uv.array, uv);
});

test("a full gallery and atrium keep one signage batch with distinct readable texture slots", () => {
  const campus = { currentEnvironment: "a", environments: [..."abcde"].map(id => ({
    id, label: id, key: "env/" + id, floorCount: 1, threadCount: 4, providers: [], floors: [],
  })) };
  const destinations = ["travel", "room", "request", "room", "room", "provider", "provider", "provider", "usage", "archive"]
    .map((kind, i) => ({ id: String(i), kind, label: "Stop " + i, status: "idle" }));
  const branded = destinations.slice(1, 8);
  for (const place of branded) {
    place.design = providerDesign({ id: "codex" });
    if (place.kind === "provider") place.equipment = { tools: [], available: ["Search"] };
    else place.task = { provider: "Codex", observed: ["Preview"] };
  }
  for (const build of [createPlatformWorld, createExploreWorld]) {
    const world = build({ theme: "orbital", destinations, campus });
    const signs = [];
    world.root.traverse(part => { if (part.name === "architectural-signage-atlas") signs.push(part); });
    assert.equal(signs.length, 1, build.name);
    const uv = signs[0].geometry.attributes.uv;
    const slots = [];
    for (let i = 0; i < uv.count; i += 4) {
      const l = uv.getX(i), r = uv.getX(i + 1), t = uv.getY(i), b = uv.getY(i + 2);
      assert.ok(0 < l && l < r && r < 1 && 0 < b && b < t && t < 1);
      for (const s of slots) {
        // The two faces of each atrium blade intentionally share a slot.
        if (l === s.l && r === s.r && t === s.t && b === s.b && build === createExploreWorld) continue;
        assert.ok(l > s.r || r < s.l || b > s.t || t < s.b, "two signs overlap");
      }
      slots.push({ l, r, t, b });
    }
    for (const place of branded) {
      const next = place.kind === "provider" ? { ...place, equipment: { tools: ["Edit"] } } :
        { ...place, task: { ...place.task, observed: ["Edit"] } };
      assert.equal(world.updateRacks([next]), 1, build.name + "/" + place.id);
      assert.equal(world.updateRacks([next]), 0);
    }
  }
});
