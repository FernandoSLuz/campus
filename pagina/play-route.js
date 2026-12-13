export function keepPositions(previous, route) {
  // Keep an occupied desk or landing pad in place when a feed is reordered.
  // Only fill the holes left by departures. The first slot is always transit.
  if (!previous.length) return route;
  const remaining = new Map(route.map((stop) => [stop.id, stop]));
  const fixed = route.map((_, index) => {
    const id = previous[index]?.id;
    const stop = remaining.get(id);
    if (stop) remaining.delete(id);
    return stop;
  });
  const incoming = remaining.values();
  return fixed.map((stop) => stop ?? incoming.next().value);
}

// Cap physical work per scene. Keep the entire directory searchable. A target
// outside the current group replaces one stop of the same type where possible.
export function routeFor(directory, floor, target, theme, environment = directory.floors.get(floor)?.environment) {
  const rooms = [], services = [], providers = [];
  for (const place of directory.places.values()) {
    if (place.kind === "provider") {
      if (!place.environment || !environment || place.environment === environment) providers.push(place);
    } else if (place.floor == null) services.push(place);
    else if (place.floor === floor) rooms.push(place);
  }
  const available = Math.max(0, 9 - services.length);
  const count = Math.min(rooms.length, Math.max(Math.min(4, available), available - providers.length));
  const route = [...rooms.slice(0, count), ...providers.slice(0, available - count), ...services].slice(0, 9);
  const chosen = directory.places.get(target) ?? directory.destinations?.get(target);
  if (chosen?.activate && !route.includes(chosen)) {
    const index = route.findLastIndex((item) => item.kind === chosen.kind || (item.floor && chosen.floor));
    if (index >= 0) route[index] = chosen;
    else if (route.length < 9) route.push(chosen);
    else route[8] = chosen;
  }
  const transit = { id: "transit", kind: "travel", label: theme === "orbital" ? "Transport beacon" : "Transit kiosk",
    caption: directory.floors.get(floor)?.label ?? directory.environments?.get(environment) ?? "Choose a destination",
    status: "idle", action: "Fast travel" };
  return [transit, ...route];
}
