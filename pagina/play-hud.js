const el = (id) => document.getElementById(id);
const pageSize = 36;

export function travelPanel(dialog, go, cover) {
  const search = el("travel-query"), results = el("travel-results"), more = el("travel-more");
  let places, last, limit;
  function render() {
    const term = search.value.trim().toLowerCase();
    const found = [];
    for (const place of places.values()) {
      if (term && ![place.label, place.path, place.caption].some((s) => s?.toLowerCase().includes(term))) continue;
      found.push([place.id, place.label, place.path, place.caption]);
      if (found.length > limit) break;
    }
    const signature = JSON.stringify(found);
    if (last === signature) return;
    last = signature;
    const focused = document.activeElement;
    const hadFocus = results.contains(focused) || focused === more;
    const nextIndex = results.childElementCount;
    const buttons = found.slice(0, limit).map(([id, label, path, caption]) => {
      const button = document.createElement("button");
      button.dataset.stop = id;
      const title = document.createElement("bdi"), info = document.createElement("span");
      title.textContent = label;
      info.textContent = [path, caption].filter(Boolean).join(" · ");
      button.append(title, info);
      return button;
    });
    results.replaceChildren(...buttons);
    more.hidden = found.length <= limit;
    if (!buttons.length) results.textContent = "No matching destinations.";
    if (hadFocus) {
      const match = focused === more ? buttons[nextIndex] : buttons.find((b) => b.dataset.stop === focused.dataset.stop);
      (match ?? search).focus();
    }
  }
  search.addEventListener("input", () => { limit = pageSize; render(); });
  more.addEventListener("click", () => { limit += pageSize; render(); });
  results.addEventListener("click", (event) => {
    const id = event.target.closest("button")?.dataset.stop;
    if (!places.has(id)) return;
    dialog.close();
    go(id);
  });
  dialog.addEventListener("close", () => cover(false));
  return {
    open(from, prompt = "Choose a stop, then interact when you arrive.") {
      if (dialog.open) return;
      el("travel-from").textContent = `${from} · ${prompt}`;
      limit = pageSize;
      search.value = "";
      render();
      cover(true);
      dialog.showModal();
      dialog.scrollTop = 0;
    },
    update(next) { places = next; if (dialog.open) render(); },
  };
}

export function createHUD(canvas, { platform, go, cover }) {
  const template = el("player-ui").content.cloneNode(true);
  const hud = template.querySelector(".play-hud"), dialog = template.querySelector("dialog");
  canvas.parentElement.append(hud);
  document.body.append(dialog);
  document.body.classList.add("playing");
  document.querySelector("[data-camera]").hidden = false;
  const travel = travelPanel(dialog, go, cover);
  const marks = hud.querySelector(".play-signs");
  const action = el("play-action"), change = el("perspective"), home = el("return-stop"), hint = el("play-hint");
  const jump = el("play-jump"), stick = el("move-stick");
  jump.hidden = !platform;
  const guide = el("guia-passos");
  const help = platform ? "Use Space or Jump to cross gaps. Falling returns you to the last checkpoint. Switch between side view and depth with V." :
    "Drag the scene or use Q and E to turn. Switch between first and third person with V.";
  const movement = "Move with WASD, the arrow keys or the thumbstick. Hold Shift or push the stick to the edge to run.";
  document.querySelector(".como-girar").textContent = help;
  canvas.setAttribute("aria-label", `${movement} ${help} Enter interacts. R returns to transit. Tab leaves the scene.`);
  guide.replaceChildren();
  for (const [title, copy] of [
    ["Move", movement], [platform ? "Jump between stops" : "Look around", help],
    ["Fast travel", "Use Enter or tap Fast travel at the kiosk or beacon. Search across environments. Press R or Return to go back to transit."],
    ["Open a stop", "Approach a desk, rack or archive. Press Enter or tap the action to open it. The list gives you direct access without walking or jumping."],
    ["Change gameplay", "Choose Gameplay in the header or View. Map takes you back to Isometric."],
  ]) {
    const dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = title;
    dd.textContent = copy;
    guide.append(dt, dd);
  }
  el("guia-teclas").textContent = "N for next request. Focus the scene and use F for the list or U for data centers. A opens the archive outside the scene.";
  document.querySelector("#guia [data-texto=mapaTeclas]").hidden = true;
  let signs = [], current;
  return {
    travel, jump, stick, knob: stick.firstElementChild, action, change, home,
    setView(first, side) {
      change.textContent = platform ? (side ? "Switch to 3D" : "Switch to 2D") : (first ? "Third person" : "First person");
      hud.classList.toggle("side", side);
      home.title = "Return to fast travel (R)";
      change.title = `${change.textContent} (V)`;
      hint.textContent = platform ? `${side ? "A D" : "WASD"} move · Space jump · Shift run` : "WASD move · Shift run · Drag to look";
    },
    setRoute(route) {
      signs = route.map((place) => {
        const mark = document.createElement("span");
        mark.dataset.status = place.status;
        mark.textContent = place.label;
        mark.dir = "auto";
        return mark;
      });
      marks.replaceChildren(...signs);
      current = undefined;
    },
    draw(points, nearby, width, height) {
      if (current !== nearby) {
        current = nearby;
        action.hidden = !nearby;
        if (nearby) {
          action.title = [nearby.label, nearby.caption, nearby.action].join(" · ");
          action.querySelector("bdi").textContent = nearby.label;
          action.querySelector("strong").textContent = nearby.action;
        }
      }
      // Project in CSS pixels. Reserve room for the toolbar, action and stick.
      const placed = [];
      const size = Math.min(156, width * .36);
      const visible = new Set();
      for (const { i, x, y } of points) {
        if (placed.length >= (width < 600 ? 2 : 5)) break;
        if (y < 43 || y > height - 114 || (y < 100 && (x < 295 || x + size / 2 > width - 60))) continue;
        if (x < size / 2 + 6 || x > width - size / 2 - 6) continue;
        if (placed.some((a) => Math.abs(a.x - x) < size + 6 && Math.abs(a.y - y) < 40)) continue;
        signs[i].style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%,-100%)`;
        visible.add(i);
        placed.push({ x, y });
      }
      signs.forEach((sign, i) => {
        const hidden = !visible.has(i);
        if (sign.hidden !== hidden) sign.hidden = hidden;
      });
    },
    dispose() {
      document.body.classList.remove("playing");
      hud.remove();
      dialog.remove();
    },
  };
}
