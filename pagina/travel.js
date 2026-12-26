// One native dialog for the map, transit terminals and the star chart.
// Search only the neutral directory. A match never supplies markup or a URL.
const pageSize = 36;
const categories = {
  planet: "environment", moon: "project", request: "request",
  room: "thread", provider: "provider", usage: "usage", archive: "archive",
};
const names = {
  environment: "Environment", project: "Project", request: "Request", thread: "Thread",
  provider: "Provider", usage: "Usage", archive: "Archive",
};
const fold = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function findStops(places, query, filter = "all", limit = pageSize) {
  const terms = fold(query.trim()).split(/\s+/).filter(Boolean);
  const matches = [];
  for (const stop of places.values()) {
    const kind = categories[stop.kind] ?? stop.kind;
    if (filter !== "all" && filter !== kind && !(filter === "thread" && kind === "request") &&
        !(filter === "provider" && kind === "usage")) continue;
    if (terms.length) {
      const source = fold([stop.label, stop.path, stop.caption, stop.context, stop.equipment?.models.map(m=>m.name).join(" "), stop.typeLabel, names[kind]].join(" "));
      if (!terms.every((term) => source.includes(term))) continue;
    }
    matches.push(stop);
    if (matches.length > limit) break;
  }
  return { items: matches.slice(0, limit), more: matches.length > limit };
}

export function travelPanel(dialog, cover, markProvider) {
  const el = (id) => dialog.querySelector("#" + id);
  const search = el("travel-query"), filter = el("travel-kind"), results = el("travel-results");
  const more = el("travel-more"), all = el("travel-all"), count = el("travel-count");
  let session, limit;
  const text = (element, value) => { if (element.textContent !== value) element.textContent = value; };
  function readings(button, balances) {
    const count = Math.min(3, balances?.length ?? 0);
    while (button.childElementCount > count + 2) button.lastChild.remove();
    for (let i = 0; i < count; i++) {
      const { window, left, fraction } = balances[i];
      let row = button.children[i + 2];
      if (!row) {
        row = document.createElement("span");
        row.className = "limit-row";
        const bar = document.createElement("i");
        bar.setAttribute("aria-hidden", "true");
        row.append(document.createElement("bdi"), document.createElement("strong"), bar);
        button.append(row);
      }
      text(row.firstChild, window);
      text(row.children[1], left);
      const width = 100 * fraction + "%";
      if (row.lastChild.style.getPropertyValue("--remaining") !== width) row.lastChild.style.setProperty("--remaining", width);
      row.classList.toggle("low", fraction <= .2);
      row.classList.toggle("exhausted", fraction === 0);
    }
  }

  function render() {
    const { items, more: hasMore } = findStops(session.places, search.value, filter.value, limit);
    const focused = document.activeElement;
    const former = results.contains(focused) && focused.dataset.stop;
    const previous = results.childElementCount;
    const existing = new Map([...results.children].map((button) => [button.dataset.stop, button]));
    let index = 0;
    for (const stop of items) {
      let button = existing.get(stop.id);
      if (!button) {
        button = document.createElement("button");
        button.type = "button";
        button.dataset.stop = stop.id;
        button.append(document.createElement("bdi"), document.createElement("span"));
        button.lastChild.dir = "auto";
      }
      existing.delete(stop.id);
      if (stop.platform) {
        button.dataset.platform = stop.platform;
        button.style.setProperty("--line-color", stop.design ? "#" + stop.design.accent.toString(16).padStart(6,"0") : "var(--acento, #81bfa9)");
      } else {
        delete button.dataset.platform;
        button.style.removeProperty("--line-color");
      }
      const kind = categories[stop.kind] ?? stop.kind;
      const name = stop.typeLabel ?? names[kind];
      const caption = stop.detail || stop.caption;
      const info = [!caption?.split(" · ").includes(name) && name, stop.path, caption, stop.context,
        stop.balances?.length > 3 && `+${stop.balances.length - 3} more`].filter(Boolean);
      if (button.firstChild.textContent !== stop.label) {
        button.firstChild.textContent = stop.label;
        if (stop.provider) markProvider?.(button.firstChild, stop.provider);
      }
      text(button.children[1], info.join(" · "));
      readings(button, stop.balances);
      if (button.dataset.kind !== kind) button.dataset.kind = kind;
      if (button !== results.children[index]) results.insertBefore(button, results.children[index] ?? null);
      index++;
    }
    for (const obsolete of existing.values()) obsolete.remove();
    more.hidden = !hasMore;
    text(count, !index ? "No matching destinations." : hasMore ? `Showing the first ${index} destinations` :
      `${index} ${index === 1 ? "destination" : "destinations"}`);
    if (focused === more) (results.children[previous] ?? (hasMore ? more : search)).focus();
    else if (former && document.activeElement !== focused) (focused.isConnected ? focused : search).focus();
  }

  function refresh() {
    limit = pageSize;
    render();
    results.scrollTop = 0;
  }
  function select(button) {
    const id = button?.dataset.stop;
    if (!dialog.open || !session.places.has(id)) return;
    const go = session.go;
    dialog.close();
    go(id);
  }
  search.addEventListener("input", refresh);
  filter.addEventListener("change", refresh);
  more.addEventListener("click", () => { limit += pageSize; render(); });
  all.addEventListener("click", () => { session.all?.(); search.focus(); });
  results.addEventListener("click", (e) => select(e.target.closest("button")));
  dialog.addEventListener("keydown", (event) => {
    if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
    const { target, key } = event;
    if (target === search && key === "Enter") {
      event.preventDefault();
      if (!event.repeat) select(results.firstElementChild);
      return;
    }
    if (key !== "ArrowDown" && key !== "ArrowUp") return;
    if (target !== search && target !== more && !results.contains(target)) return;
    let next;
    if (target === search) next = key === "ArrowDown" && results.firstElementChild;
    else if (target === more) next = key === "ArrowUp" && results.lastElementChild;
    else if (key === "ArrowDown") next = target.nextElementSibling ?? (!more.hidden && more);
    else next = target.previousElementSibling ?? search;
    if (next) { event.preventDefault(); next.focus(); }
  });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    session = null;
    results.replaceChildren();
    search.value = "";
    cover(false);
  });

  function context() {
    dialog.classList.toggle("rail-directory", session.owner === "rail");
    text(el("travel-from"), [session.from, session.prompt].filter(Boolean).join(" · "));
    all.hidden = !session.all;
  }
  return {
    get active() { return dialog.open ? session?.owner : null; },
    open(options) {
      if (dialog.open) return;
      session = options;
      text(el("travel-title"), session.title);
      dialog.querySelector("form button").setAttribute("aria-label", `Close ${session.title.toLowerCase()}`);
      context();
      search.value = "";
      filter.value = "all";
      refresh();
      cover(true);
      dialog.showModal();
      dialog.scrollTop = 0;
    },
    update(places, options = {}) {
      if (!dialog.open) return;
      session = { ...session, places, ...options };
      context();
      render();
    },
  };
}
