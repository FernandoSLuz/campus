import test from "node:test";
import assert from "node:assert/strict";
import { departures, depot, journey, ridePose, stations, track } from "../pagina/tram.js";
import { createExploreWorld } from "../pagina/play-explore.js";
import { createTram } from "../pagina/tram-car.js";
import { routeFor } from "../pagina/play-route.js";

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

test("both directions use the same continuous rail and brake at each platform", () => {
  const end = -9.42;
  const out = journey(depot, { id: "desk", z: end, side: -1 });
  const back = journey(end, { id: "transit", z: depot, side: 0 });
  let last = 0;
  for (let i = 0; i <= 100; i++) {
    const t = i / 100;
    const a = ridePose(out, t * out.duration);
    const b = ridePose(back, (1 - t) * back.duration);
    assert.ok(a.progress >= last && a.progress <= 1);
    last = a.progress;
    close(a.x, b.x);
    close(a.z, b.z);
    close(a.speed, b.speed);
    close(a.pitch, -b.pitch);
    close(Math.cos(a.yaw - b.yaw), -1);
    const h = 1e-5;
    close(Math.tan(a.yaw), (track(a.z + h).x - track(a.z - h).x) / (2 * h));
  }
  for (const ride of [out, back]) {
    for (const [time, z] of [[-1, ride.origin], [ride.duration + 1, ride.destination]]) {
      const pose = ridePose(ride, time);
      close(pose.z, z);
      close(pose.speed, 0);
      close(pose.pitch, 0);
    }
  }
});

test("boarding omits both sides of the current platform and preserves IDs after spatial sorting", () => {
  const route = ["transit", "east", "archive", "west"].map(id => ({ id, label: id }));
  const stops = stations(route, [{}, { x: 4, z: 1 }, { x: 0, z: -11 }, { x: -4, z: 1 }]);
  const lobby = departures(route, stops, depot);
  assert.deepEqual([...lobby.keys()], ["west", "east", "archive"]);
  assert.deepEqual([...lobby.values()].map(p => p.platform), ["West", "East", "Terminus"]);
  const midway = departures(route, stops, 1);
  assert.deepEqual([...midway.keys()], ["transit", "archive"]);
  assert.equal(midway.get("transit").label, "Main entrance");
  assert.equal(route[0].label, "transit");
});

test("a distant desk gets a real bay and the vehicle clears the entrance of both buildings", () => {
  const rooms = Array.from({ length: 24 }, (_, i) => ({
    id: "room/" + i, kind: "room", floor: "f", label: "Studio " + i, status: "active", activate() {},
  }));
  const directory = { places: new Map(rooms.map(p => [p.id, p])), floors: new Map([["f", { label: "Floor" }]]) };
  const target = rooms.at(-1).id;
  for (const theme of ["studio", "orbital"]) {
    const destinations = routeFor(directory, "f", target, theme);
    const { stops, solids, anchors } = createExploreWorld({ theme, destinations });
    const stop = stops.find(s => s.id === target);
    assert.equal(anchors[stop.index].id, target);
    assert.ok(departures(destinations, stops, depot).has(target));
    const car = createTram(theme === "orbital");
    const ride = journey(depot, stops.at(-1));
    for (let i = 0; i <= 100; i++) {
      const pose = ridePose(ride, ride.duration * i / 100);
      car.place(pose);
      const c = car.obstacle;
      close((c.minX + c.maxX) / 2, pose.x);
      close((c.minZ + c.maxZ) / 2, pose.z);
      for (const s of solids) {
        assert.ok(c.maxX <= s.minX || c.minX >= s.maxX || c.maxZ <= s.minZ ||
          c.minZ >= s.maxZ || c.maxY <= s.minY || c.minY >= s.maxY, `${theme} hit at z=${pose.z}`);
      }
    }
    car.park();
    close(car.mesh.position.z, depot);
  }
});
