import { chartEntries } from "./flight-data.js";
import { actionPrompt, instrumentLayout } from "./play-controls.js";

const el = (id) => document.getElementById(id);
const categories = { planet: "Planet", moon: "Project", room: "Chat", request: "Request", provider: "Provider", archive: "Archive" };
const help = [
  ["Pilot (Chase / Cockpit)", "Click the scene to lock & hide the mouse for mouse steering (Esc releases cursor). Fly with WASD or arrows, hold Shift for afterburner boost, Q/E for barrel roll, and Space to brake."],
  ["Two flight views + Star map", "Press C to switch between Inside Cockpit (live MFDs & holographic HUD) and chase view. Press V for the Galaxy Star Map. Press R to search the Star chart."],
  ["Dock", "Press Enter, click while mouse-locked, or use the action button to browse a planet or moon, open a chat, check usage or browse the archive."],
  ["Read the sky", "Each planet is an environment. Moons are projects. Satellites are chats, with companion drones for subagents and a gold halo for requests. Cyan rings carry active provider stations. Asteroids hold archived chats."],
];

export function flightHUD(canvas, { go, travel, wake }) {
  const fragment = el("player-ui").content.cloneNode(true);
  const hud = fragment.querySelector(".play-hud");
  canvas.parentElement.append(hud);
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

  // Dedicated Cockpit <-> Chase view toggle button right inside the toolbar!
  const secondary = document.createElement("button");
  secondary.type = "button";
  secondary.id = "flight-camera";
  secondary.setAttribute("aria-keyshortcuts", "c");
  secondary.textContent = "Cockpit";
  secondary.title = "Switch to inside Cockpit view (C)";
  change.before(secondary);

  const speed = document.createElement("span");
  speed.className = "flight-speed";
  speed.setAttribute("aria-hidden", "true");
  const reticle = document.createElement("div");
  reticle.className = "target-lock";
  reticle.setAttribute("aria-hidden", "true");

  // Dual-ring aiming reticle (outer tracking ring + inner depth pipper)
  const aim = document.createElement("div");
  aim.className = "flight-aim";
  aim.setAttribute("aria-hidden", "true");
  const aimOuter = document.createElement("div");
  aimOuter.className = "aim-outer";
  const aimInner = document.createElement("div");
  aimInner.className = "aim-inner";
  aim.append(aimOuter, aimInner);
  aim.hidden = true;

  hud.append(speed, reticle, aim);

  const guide = el("guia-passos");
  guide.replaceChildren();
  for (const [title, text] of help) {
    const dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = title;
    dd.textContent = text;
    guide.append(dt, dd);
  }
  document.querySelector(".como-girar").textContent = help[0][1];
  el("guia-teclas").textContent = "C switches Cockpit / Chase. Q/E barrel roll. V opens Star map. R opens Star chart. F opens the list, U opens data centers when available, A opens history or archived chats.";
  document.querySelector("#guia [data-texto=mapaTeclas]").hidden = true;
  canvas.setAttribute("aria-label", help.map((h) => h[1]).join(" ") + " Tab leaves the scene.");
  const prompt = actionPrompt(action);
  const controls = instrumentLayout(hud, wake);

  let atlas, scope, labels = new Map(), isWide = false, isCockpit = false, isLocked = false;

  function refreshHint() {
    if (isWide) {
      hint.textContent = "Select a planet to warp there  ·  V to return to flight";
    } else if (isLocked) {
      hint.textContent = `${isCockpit ? "Cockpit" : "Chase"} · Mouse steer · WASD fly · Shift boost · Q/E roll · C view · Esc release`;
    } else {
      hint.textContent = "Click scene for mouse flight · WASD fly · Shift boost · Q/E roll · C Cockpit · V Map";
    }
  }

  function chart() {
    const anchor = atlas.bodies.get(scope);
    const from = anchor ? `${anchor.label} · ${anchor.caption}` : scope ? "Location unavailable. Showing all systems" : "All systems";
    if (!anchor) scope = null;
    return { from, places: chartEntries(atlas, anchor), all: anchor ? showAll : null };
  }
  function showAll() {
    scope = null;
    const options = chart();
    travel.update(options.places, options);
  }
  marks.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (button) go(button.dataset.body);
  });

  return {
    stick, knob: stick.firstElementChild, action, change, home, jump, secondary,
    get actionInset() { return controls.actionInset; },
    ...prompt,
    update(next) {
      atlas = next;
      if (travel.active === "flight") {
        const options = chart();
        travel.update(options.places, options);
      }
    },
    chart(id) {
      scope = id;
      travel.open({ ...chart(), owner: "flight", title: "Star chart", go, prompt: "Pick a destination, then dock." });
    },
    setPointerLock(locked) {
      isLocked = Boolean(locked);
      hud.classList.toggle("pointer-locked", isLocked);
      refreshHint();
    },
    setCameraMode(cockpit) {
      isCockpit = Boolean(cockpit);
      secondary.textContent = isCockpit ? "Chase" : "Cockpit";
      secondary.title = isCockpit ? "Switch to external chase view (C)" : "Switch to inside Cockpit view (C)";
      hud.classList.toggle("cockpit-active", isCockpit);
      refreshHint();
    },
    setView(wide) {
      isWide = Boolean(wide);
      marks.replaceChildren();
      labels.clear();
      reticle.hidden = true;
      secondary.hidden = isWide;
      if (isWide) prompt.show(null);
      change.textContent = isWide ? "Fly" : "Overview";
      change.title = (isWide ? "Return to flight" : "Galaxy Star Map") + " (V)";
      hud.classList.toggle("wide", isWide);
      refreshHint();
    },
    hasLabel: (id) => labels.has(id),
    draw(points, nearby, velocity, width, height, wide, ship, aimX = 0, aimY = 0, target = null) {
      prompt.show(nearby);
      const speedText = `${String(Math.round(velocity)).padStart(2, "0")} m/s`;
      if (speed.textContent !== speedText) {
        speed.textContent = speedText;
        speed.style.setProperty("--throttle", Math.min(100, Math.round(velocity * 100 / 19)) + "%");
      }

      // Dual-ring depth aim reticle in external chase view when mouse-locked or aiming
      const showAim = !wide && !isCockpit && (isLocked || Math.abs(aimX) > 0.02 || Math.abs(aimY) > 0.02);
      aim.hidden = !showAim;
      if (showAim) {
        const cx = width * 0.5;
        const cy = height * 0.44;
        aimOuter.style.transform = `translate(${Math.round(cx + aimX * width * 0.14)}px, ${Math.round(cy + aimY * height * 0.14)}px) translate(-50%,-50%)`;
        aimInner.style.transform = `translate(${Math.round(cx + aimX * width * 0.24)}px, ${Math.round(cy + aimY * height * 0.22)}px) translate(-50%,-50%)`;
      }

      const lock = nearby && nearby.kind !== "planet" && points.find((p) => p.node.id === nearby.id);
      reticle.hidden = !lock;
      if (lock) {
        reticle.style.width = Math.round(Math.min(180, Math.max(44, 2 * lock.r + 32))) + "px";
        reticle.style.transform = `translate(${Math.round(lock.x)}px,${Math.round(lock.y)}px) translate(-50%,-50%)`;
      }
      const placed = [], keep = new Set();
      const compact = width < 560;
      const rem = controls.rem;
      const h = Math.max(44, Math.ceil(12 + 1.22 * (Math.max(12, .7 * rem) + .875 * rem)));
      // Reserve a safe slot even when the target is behind a globe or outside
      // the projection. A pinned badge never draws a pointer to empty space.
      const list = target && !points.some((p) => p.node.id === target.id)
        ? [{ node: target, x: -1, y: -1, r: 0 }, ...points] : points;
      for (const { node, x, y, r } of list) {
        if (keep.size >= (compact ? 3 : 6)) break;
        const big = node.kind === "planet";
        const min = 21 + Math.max(12, .7 * rem) * 6.75;
        const limit = Math.min(width - 16, Math.max(min, Math.min(width * .39, rem * (big ? 12 : 9.25))));
        const w = Math.round(Math.min(limit, Math.max(min, 31 + rem * .52 * node.label.length)));
        const tracked = node.id === target?.id;
        const outside = x < 5 || x > width - 5 || y < 5 || y > height - 5;
        if (outside && !tracked) continue;
        const retained = labels.get(node.id);
        const middle = Math.max(7, Math.min(width - w - 7, x - w / 2));
        const outer = Math.min(width - w - 7, Math.max(7, x < width / 2 ? x - w + 13 : x - 13));
        const clampedR = Math.min(r, height * 0.26);
        const candidates = outside ? [] : [
          ["top", middle, y - clampedR - h - 10],
          ["right", x + clampedR + 10, y - h / 2],
          ["left", x - clampedR - w - 10, y - h / 2],
          ["top", (middle + outer) / 2, y - clampedR - h - 10],
          ["top", outer, y - clampedR - h - 10],
          ["out", outer, y - clampedR - h - 24],
          ["below", middle, y + clampedR + 10],
        ];
        // Prefer the same side while it fits. A one-pixel movement across a
        // layout threshold should not send labels back and forth across a moon.
        if (retained && !outside) {
          const old = candidates.findIndex(([side]) => side === retained.dataset.side);
          if (old > 0) candidates.unshift(...candidates.splice(old, 1));
          if (Math.hypot(retained.previousLeft + w / 2 - x, retained.previousTop + h / 2 - y) < clampedR + h + w * .7) {
            candidates.push(["pin", retained.previousLeft, retained.previousTop]);
          }
        }
        if (tracked) {
          for (let top = 8; top + h < height - 8; top += h + 8) {
            for (const left of [8, width - w - 8, (width - w) / 2]) candidates.push(["pin", left, top]);
          }
        }
        let placement;
        for (const [side, px, py] of candidates) {
          const left = Math.round(px), top = Math.round(py);
          if (left < 6 || left + w > width - 6 || top < 7 || top + h > height - 10 ||
            controls.occupied(left, top, w, h + (side === "out" ? 19 : 0))) continue;
          const intersects = (p, radius) => {
            const dx = Math.max(0, Math.abs(p.x - left - w / 2) - w / 2);
            const dy = Math.max(0, Math.abs(p.y - top - h / 2) - h / 2);
            return dx * dx + dy * dy < radius * radius;
          };
          if (!wide && !isCockpit && ship?.r && intersects(ship, ship.r)) continue;
          if (!wide && isCockpit && left < width * 0.5 + 95 && left + w > width * 0.5 - 95 &&
            top < height * 0.48 + 75 && top + h > height * 0.48 - 75) continue;
          if (lock && lock.node !== node && intersects(lock, lock.r + 18)) continue;
          if (side !== "pin" && points.some((p) => p.node.id !== node.id && p.r > 9 && p.r < height * 0.28 && intersects(p, p.r * .92))) continue;
          if (placed.some((p) => Math.abs(p.top - top) < h + 8 && left < p.left + p.w + 9 && p.left < left + w + 9)) continue;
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
        if (button.dataset.selected !== String(tracked)) button.dataset.selected = String(tracked);
        if (button.nodeData !== node || button.outside !== outside) {
          button.outside = outside;
          button.nodeData = node;
          button.dataset.kind = node.kind;
          button.dataset.status = node.status ?? "";
          button.firstChild.textContent = node.offline ? "Offline" : outside ? "Off view" : categories[node.kind];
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
      controls.dispose();
      document.body.classList.remove("playing");
      hud.remove();
    },
  };
}
