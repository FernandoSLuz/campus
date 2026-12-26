import { actionPrompt, instrumentLayout } from "./play-controls.js";

const el = (id) => document.getElementById(id);

export function createHUD(canvas, { platform, wake, go, transit, orbital }) {
  const template = el("player-ui").content.cloneNode(true);
  const hud = template.querySelector(".play-hud");
  canvas.parentElement.append(hud);
  document.body.classList.add("playing");
  document.querySelector("[data-camera]").hidden = false;
  const marks = hud.querySelector(".play-signs");
  marks.removeAttribute("aria-hidden");
  const action = el("play-action"), change = el("perspective"), home = el("return-stop"), hint = el("play-hint");
  const jump = el("play-jump"), stick = el("move-stick");
  jump.hidden = !platform;

  let rail, riding = false;
  if (transit) {
    home.setAttribute("aria-label","Return to the entrance");
    rail = document.createElement("button");
    rail.id = "board-tram";
    rail.type = "button";
    rail.title = orbital ? "Ride the station maglev (T)" : "Ride the campus tram (T)";
    rail.textContent = orbital ? "Maglev" : "Tram";
    rail.setAttribute("aria-keyshortcuts","t");
    rail.setAttribute("aria-haspopup","dialog");
    rail.hidden = true;
    rail.addEventListener("click",transit);
    change.after(rail);
  }
  let reticle = null;
  if (!platform) {
    reticle = document.createElement("div");
    reticle.className = "game-reticle";
    reticle.setAttribute("aria-hidden", "true");
    reticle.hidden = true;
    hud.append(reticle);
  }

  const guide = el("guia-passos");
  const help = platform
    ? "Walk right past the studios to the stairs. Use W or S at the stairs or the lift, or tap the action button. Space jumps. V switches between 2D and 3D."
    : "Click the scene to hide the pointer. Move the mouse or drag to look around. W moves where you face. Q and E turn. V switches cameras. Esc releases the pointer.";
  const movement = "Move with WASD, the arrow keys or the thumbstick. Hold Shift or push the stick to the edge to run.";
  document.querySelector(".como-girar").textContent = help;
  canvas.setAttribute("aria-label", `${movement} ${help} Enter interacts. R returns to transit. Tab leaves the scene.`);
  guide.dataset.gameplay = "true";
  guide.hidden = false;
  guide.replaceChildren();
  for (const [title, copy] of [
    ["Move", movement],
    [platform ? "Explore buildings and floors" : "Look around", help],
    ["Fast travel", "At the entrance, press Enter or tap Fast travel. Choose an environment, floor, thread or provider. Press R to return to the entrance."],
    ...(rail ? [["Ride the line", "Use T or the rail button to choose a stop on this floor. V switches to the seat view. Enter skips the ride. R returns to the entrance."]] : []),
    ["Open a stop", "Walk up to any studio desk, server rack, building entrance or archive vault. Press Enter or click while mouse-locked to open it."],
    ["Change gameplay", "Choose Gameplay in the header or View. Map takes you back to Isometric."],
  ]) {
    const dt = document.createElement("dt"), dd = document.createElement("dd");
    dt.textContent = title;
    dd.textContent = copy;
    guide.append(dt, dd);
  }
  el("guia-teclas").textContent = "Focus the scene and use F for the list. Use U for data centers when available. A opens history or archived chats outside the scene.";
  document.querySelector("#guia [data-texto=mapaTeclas]").hidden = true;

  let markerWidth = 0;
  let signs = [], retained = new Set(), current = null, isSide = false, isLocked = false, isFirst = false;
  const waiting = new Map();
  const prompt = actionPrompt(action);
  const controls = instrumentLayout(hud, wake);

  function refreshHint() {
    if (riding) {
      hint.textContent = "V camera · Enter skip ride · R return to entrance";
      return;
    }
    if (platform) {
      hint.textContent = `${isSide ? "A D" : "WASD"} move · Space jump · W/S stairs & lift · Shift run`;
    } else if (isLocked) {
      hint.textContent = "WASD move · V camera · Click or Enter interact · Esc release cursor";
    } else {
      hint.textContent = "Click scene for mouse look · WASD move · Shift run · V camera";
    }
  }

  return {
    jump, stick, knob: stick.firstElementChild, action, change, home,
    railEnabled(enabled) {
      if (rail) rail.hidden = !enabled;
    },
    ride(active) {
      riding = active;
      hud.classList.toggle("riding", active);
      if (rail) rail.disabled = active;
      refreshHint();
    },
    progress(fraction) {
      action.style.setProperty("--trip", Math.round(fraction * 100) + "%");
    },
    get actionInset() { return controls.actionInset; },
    ...prompt,
    setPointerLock(locked) {
      isLocked = Boolean(locked);
      hud.classList.toggle("pointer-locked", isLocked);
      if (reticle) reticle.hidden = !isLocked || !isFirst;
      refreshHint();
    },
    setView(first, side) {
      isSide = side;
      isFirst = first;
      if (reticle) reticle.hidden = !isLocked || !isFirst;
      const nextView = platform ? (side ? "3D" : "2D") : (first ? "third person" : "first person");
      change.textContent = `Switch to ${nextView}`;
      hud.classList.toggle("side", side);
      home.title = "Return to the entrance (R)";
      change.title = `${change.textContent} (V)`;
      refreshHint();
    },
    setRoute(route) {
      const existing = new Map(signs.map((button) => [button.dataset.target, button]));
      signs = route.map((place) => {
        let mark = existing.get(place.id);
        if (!mark) {
          mark = document.createElement("button");
          mark.type = "button";
          mark.className = "stop-marker";
          mark.dataset.target = place.id;
          mark.hidden = true;
          mark.append(document.createElement("bdi"));
          mark.addEventListener("click", () => {
            if (current?.id === mark.dataset.target) action.click();
            else go(mark.dataset.target);
          });
          marks.append(mark);
        }
        existing.delete(place.id);
        mark.dataset.status = place.status;
        if (place.cue) mark.dataset.cue = place.cue;
        else delete mark.dataset.cue;
        if (place.design) mark.style.setProperty("--enamel","#"+place.design.accent.toString(16).padStart(6,"0"));
        else mark.style.removeProperty("--enamel");
        const label = mark.firstElementChild;
        if (label.textContent !== place.label) label.textContent = place.label;
        return mark;
      });
      for (const [id, button] of existing) {
        retained.delete(id);
        waiting.delete(id);
        button.remove();
      }
    },
    draw(points, nearby, width, height, head, moving, now) {
      current = nearby;
      prompt.show(nearby);
      if (reticle) reticle.classList.toggle("engaged", Boolean(nearby));
      const placed = [], next = new Set(), candidates = new Set();
      // Two signs can share a row with 8px at each edge and a 16px gap.
      // Labels can use two lines so the same width works with wider system fonts.
      const size = Math.max(44, Math.min(172, Math.floor(width / 2) - 16));
      if (size !== markerWidth) {
        markerWidth = size;
        marks.style.setProperty("--sign-width", `${size}px`);
      }
      // Match two lines at .8125rem × 1.3, plus padding and borders.
      const h = Math.max(44, Math.ceil(8 + 2 * controls.rem * .8125 * 1.3));
      // Give a visible sign a small lead over a newly approaching neighbour.
      // Retain the same button on arrival. Its action changes from travel to
      // opening the stop without an intervening frame of empty space.
      for (const p of points) {
        const id = signs[p.i].dataset.target;
        p.rank = p.d - (retained.has(id) ? 1.1 : 0) - (nearby?.id === id ? 1.3 : 0);
      }
      points.sort((a, b) => a.rank - b.rank || a.i - b.i);
      for (const { i, x, y } of points) {
        if (placed.length >= (width < 600 ? 2 : 4)) break;
        const mark = signs[i], id = mark.dataset.target;
        if (i === 0) continue;
        const margin = retained.has(id) ? 6 : 16;
        if (x < 0 || x > width || y < -6 || y > height) continue;
        const left = Math.round(Math.max(7, Math.min(width - size - 7, x - size / 2)));
        if (Math.abs(left + size / 2 - x) > size * .5 - margin) continue;
        let top = Math.round(y - (platform ? h * .5 : h));
        if (head && Math.abs(left + size / 2 - head.x) < size / 2 + head.r) {
          top = Math.min(top, Math.floor(head.y - h - 8));
        }
        if (top < margin || top + h > height - margin || controls.occupied(left, top, size, h)) continue;
        if (placed.some((a) => Math.abs(a.left - left) < size + margin && Math.abs(a.top - top) < h + margin)) continue;
        // A rapid sweep past a doorway can expose a legible slot for one
        // frame. Wait for steady visibility while turning, and show signs
        // immediately once stationary so idle scenes never need polling.
        if (!platform && moving && !retained.has(id) && id !== nearby?.id) {
          candidates.add(id);
          const sample = waiting.get(id) ?? { since: now, x, y, time: now };
          const dt = now - sample.time;
          const dx = x - sample.x, dy = y - sample.y;
          const lead = dt > 1 && dt < 240 ? 175 / dt : 0;
          const px = x + dx * lead, py = top + dy * lead;
          if (px < 12 || px > width - 12 || py < 8 || py + h > height - 8 ||
              Math.hypot(dx, dy) * lead > width * .18 ||
              controls.occupied(Math.max(7, Math.min(width - size - 7, px - size / 2)), py, size, h)) sample.since = now;
          waiting.set(id, { since: sample.since, x, y, time: now });
          if (now - sample.since < 150) {
            // Reserve the gap while the nearest door settles.
            placed.push({ left, top });
            continue;
          }
        }
        const transform = `translate3d(${left}px, ${top}px, 0)`;
        if (mark.style.transform !== transform) mark.style.transform = transform;
        const subject = [mark.textContent,mark.dataset.cue].filter(Boolean).join(" · ");
        const title = nearby?.id === id ? `${nearby.action} · ${subject}` : `Travel to ${subject}`;
        if (mark.title !== title) {
          mark.title = title;
          mark.setAttribute("aria-label", title);
          mark.dataset.arrived = String(nearby?.id === id);
        }
        next.add(id);
        placed.push({ left, top });
      }
      signs.forEach((sign) => {
        const hidden = !next.has(sign.dataset.target);
        if (sign.hidden !== hidden) sign.hidden = hidden;
      });
      for (const id of waiting.keys()) if (!candidates.has(id) || next.has(id)) waiting.delete(id);
      retained = next;
    },
    dispose() {
      controls.dispose();
      document.body.classList.remove("playing");
      hud.remove();
    },
  };
}
