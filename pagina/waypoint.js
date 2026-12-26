// A change of renderer starts a new document. Pass only an opaque stop key,
// consume it on the next load and resolve it against that document's world.
// Never serialize a host callback, source link, query string or chat content.
const slot = (url) => "campus.arrival:" + url.pathname;
const route = (url) => ["mode", "pack", "shape", "source"].map((k) => url.searchParams.get(k));
const valid = (id) => typeof id === "string" && id.length < 4096 && /^(?:room|provider|project|environment|archive)\/.+/u.test(id);

export function leaveFor(page, url, id, source, now = Date.now()) {
  try {
    const storage = page.sessionStorage;
    storage.removeItem(slot(url));
    if (valid(id)) storage.setItem(slot(url), JSON.stringify({ route: route(url), id, source, now }));
  } catch {
    // Private or locked-down browsers can still switch modes.
  }
}

export function takeArrival(page, url, now = Date.now()) {
  try {
    const storage = page.sessionStorage;
    const data = storage.getItem(slot(url));
    if (!data) return null;
    storage.removeItem(slot(url));
    const saved = JSON.parse(data);
    if (!valid(saved.id) || !Number.isFinite(saved.now) || saved.now > now || now - saved.now > 30_000 ||
        url.searchParams.has("view") || JSON.stringify(route(url)) !== JSON.stringify(saved.route)) return null;
    return { id: saved.id, source: saved.source };
  } catch {
    return null;
  }
}
