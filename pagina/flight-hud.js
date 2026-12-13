import { travelPanel } from "./play-hud.js";
import { chartEntries } from "./flight-data.js";

const el = (id) => document.getElementById(id);
const categories = { planet: "Planet", moon: "Project", room: "Chat", request: "Request", provider: "Provider", archive: "Archive" };
const help = [
  ["Pilot", "Fly with WASD, the arrow keys or the thumbstick. Hold Shift or push to the edge to boost. Press Space or Brake to stop."],
  ["Find a destination", "V shows the planets. Select a label or an object to jump there. R searches the whole star chart, including objects outside your view."],
  ["Dock", "Press Enter or use the action button to browse a planet or moon, open a chat, check usage or browse the archive."],
  ["Read the sky", "Each planet is an environment. Moons are projects. Satellites are chats, with small companion drones for subagents and a gold halo for requests. Cyan rings carry active provider stations. In Live mode, lights move faster with higher measured output. Gold rings are idle. Asteroids hold archived chats."],
];

export function flightHUD(canvas, { go, cover }) {
  const fragment = el("player-ui").content.cloneNode(true);
  const hud = fragment.querySelector(".play-hud"), dialog = fragment.querySelector("dialog");
  canvas.parentElement.append(hud);
  document.body.append(dialog);
  document.body.classList.add("playing");
  document.querySelector("[data-camera]").hidden = false;
  const marks = hud.querySelector(".play-signs");
  marks.removeAttribute("aria-hidden");
  marks.className = "flight-labels";
  const stick = el("move-stick"), action = el("play-action"), change = el("perspective"), home = el("return-stop");
  const jump = el("play-jump"), hint = el("play-hint");
  jump.textContent = "Brake";
  home.textContent = "Star chart";
  home.title = "Search the star chart (R)";
  el("travel-title").textContent = "Star chart";
  dialog.querySelector("button").setAttribute("aria-label", "Close star chart");
  const all = document.createElement("button");
  all.textContent = "All destinations";
  all.className = "all-systems";
  el("travel-from").after(all);
  const speed = document.createElement("span");
  speed.className = "flight-speed";
  speed.setAttribute("aria-hidden", "true");
  const reticle = document.createElement("div");
  reticle.className = "target-lock";
  reticle.setAttribute("aria-hidden", "true");
  hud.append(speed, reticle);
  const guide = el("guia-passos");
  guide.replaceChildren();
  for (const [title, text] of help) {
    const dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = title;
    dd.textContent = text;
    guide.append(dt, dd);
  }
  document.querySelector(".como-girar").textContent = help[0][1];
  el("guia-teclas").textContent = "N for next request. F opens the list, U opens data centers and A opens the archive outside the flight scene.";
  document.querySelector("#guia [data-texto=mapaTeclas]").hidden = true;
  canvas.setAttribute("aria-label", help.map((h) => h[1]).join(" ") + " Tab leaves the scene.");
  const travel = travelPanel(dialog, go, cover);
  let atlas, scope, previous, labels = new Map();
  function populate() {
    const anchor = atlas.bodies.get(scope);
    all.hidden = !anchor;
    travel.update(chartEntries(atlas, anchor));
    return anchor ? `${anchor.label} · ${anchor.caption}` : "All systems";
  }
  all.addEventListener("click", () => {
    scope = null;
    el("travel-from").textContent = populate();
    el("travel-query").focus();
  });
  marks.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (button) go(button.dataset.body);
  });
  return {
    stick, knob: stick.firstElementChild, action, change, home, jump,
    update(next) {
      atlas = next;
      if (dialog.open) el("travel-from").textContent = populate();
    },
    chart(id) {
      scope = id;
      travel.open(populate(), "Choose a destination, then dock to interact.");
    },
    setView(wide) {
      marks.replaceChildren();
      labels.clear();
      reticle.hidden = true;
      if (wide) action.hidden = true;
      previous = null;
      change.textContent = wide ? "Pilot view" : "Overview";
      change.title = change.textContent + " (V)";
      hint.textContent = wide ? "Select a planet to fly there  ·  V to return" : "WASD fly  ·  Shift boost  ·  Space brake";
      hud.classList.toggle("wide", wide);
    },
    draw(points, nearby, velocity, width, height, wide, ship) {
      if (previous !== nearby) {
        previous = nearby;
        action.hidden = !nearby;
        if (nearby) {
          action.querySelector("bdi").textContent = nearby.label;
          action.querySelector("strong").textContent = nearby.action;
          action.title = [nearby.label, nearby.caption, nearby.action].join(" · ");
        }
      }
      const speedText = `${String(Math.round(velocity)).padStart(2, "0")} m/s`;
      if (speed.textContent !== speedText) {
        speed.textContent = speedText;
        speed.style.setProperty("--throttle", Math.min(100, Math.round(velocity * 100 / 19)) + "%");
      }
      const lock = nearby && nearby.kind !== "planet" && points.find((p) => p.node.id === nearby.id);
      reticle.hidden = !lock;
      if (lock) {
        reticle.style.width = Math.round(2 * lock.r + 36) + "px";
        reticle.style.transform = `translate(${Math.round(lock.x)}px,${Math.round(lock.y)}px) translate(-50%,-50%)`;
      }
      const placed = [], keep = new Set();
      const compact = width < 560;
      for (const { node, x, y, r } of points) {
        if (keep.size >= (compact ? 3 : 6)) break;
        const big = node.kind === "planet";
        const limit = Math.min(width * .39, big ? 196 : 148);
        const w = Math.round(Math.min(limit, Math.max(91, 31 + 8.3 * node.label.length)));
        if (x < 5 || x > width - 5 || y < 5 || y > height - 5) continue;
        // Try both sides when the zenith is occupied by another body or
        // the flight instruments. The small diamond always faces its target.
        const middle = Math.max(7, Math.min(width - w - 7, x - w / 2));
        const outer = Math.min(width - w - 7, Math.max(7, x < width / 2 ? x - w + 13 : x - 13));
        const candidates = [
          ["top", middle, y - r - 54],
          ["right", x + r + 10, y - 22],
          ["left", x - r - w - 10, y - 22],
          ["top", (middle + outer) / 2, y - r - 54],
          ["top", outer, y - r - 54],
          ["out", outer, y - r - 68],
          ["below", middle, y + r + 10],
        ];
        let placement;
        for (const [side, px, py] of candidates) {
          const left = Math.round(px), top = Math.round(py);
          if (left < 6 || left + w > width - 6 || top < 7 || top > height - (wide ? 85 : 146) ||
            (top < 62 && (left < (compact ? 196 : 256) || left + w > width - (wide ? 62 : 176))) ||
            (!wide && top + 45 > height - 122 && nearby && !compact)) continue;
          const intersects = (p, radius) => {
            const dx = Math.max(0, Math.abs(p.x - left - w / 2) - w / 2);
            const dy = Math.max(0, Math.abs(p.y - top - 22) - 22);
            return dx * dx + dy * dy < radius * radius;
          };
          if (!wide && intersects(ship, ship.r)) continue;
          if (lock && lock.node !== node && intersects(lock, lock.r + 18)) continue;
          if (points.some((p) => p.node.id !== node.id && p.r > 9 && intersects(p, p.r * .96))) continue;
          if (placed.some((p) => Math.abs(p.top - top) < 50 && left < p.left + p.w + 9 && p.left < left + w + 9)) continue;
          placement = { side, left, top, w };
          break;
        }
        if (!placement) continue;
        placed.push(placement);
        const { side, left, top } = placement;
        let button = labels.get(node.id);
        if (!button) {
          button = document.createElement("button");
          button.dataset.body = node.id;
          button.append(document.createElement("small"), document.createElement("bdi"));
          labels.set(node.id, button);
          marks.append(button);
        }
        if (button.nodeData !== node) {
          button.nodeData = node;
          button.dataset.kind = node.kind;
          button.dataset.status = node.status ?? "";
          button.firstChild.textContent = node.offline ? "Offline" : categories[node.kind];
          button.lastChild.textContent = node.label;
          button.title = `Fly to ${node.label} · ${node.caption}`;
        }
        if (button.dataset.side !== side) button.dataset.side = side;
        if (side === "out" || side === "top" || side === "below") {
          const tip = Math.round(Math.max(10, Math.min(w - 10, x - left)));
          if (tip !== button.tip) {
            button.style.setProperty("--tip", tip + "px");
            button.tip = tip;
          }
        }
        if (button.style.width !== w + "px") button.style.width = w + "px";
        if (button.previousLeft !== left || button.previousTop !== top) {
          button.style.transform = `translate(${left}px,${top}px)`;
          button.previousLeft = left;
          button.previousTop = top;
        }
        keep.add(node.id);
      }
      for (const [id, button] of labels) if (!keep.has(id)) {
        button.remove();
        labels.delete(id);
      }
    },
    dispose() {
      document.body.classList.remove("playing");
      hud.remove();
      dialog.remove();
    },
  };
}
