import { actionPrompt, instrumentLayout } from "./play-controls.js";

const el = (id) => document.getElementById(id);

export function createHUD(canvas, { platform, wake, go }) {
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
    ? "Walk inside buildings, jump up stairwells with Space or ride glowing elevators with W/S. Switch between 2D cutaway and 3D diorama with V."
    : "Click the scene to lock & hide the mouse for full 3D game look (Esc releases the cursor), or drag / press Q and E. Switch first and third person with V.";
  const movement = "Move with WASD, the arrow keys or the thumbstick. Hold Shift or push the stick to the edge to run.";
  document.querySelector(".como-girar").textContent = help;
  canvas.setAttribute("aria-label", `${movement} ${help} Enter interacts. R returns to transit. Tab leaves the scene.`);
  guide.replaceChildren();
  for (const [title, copy] of [
    ["Move", movement],
    [platform ? "Explore buildings & floors" : "Game look (Pointer Lock)", help],
    ["Campus map & fast travel", "Start at the outdoor Campus Map. Use Enter or click Fast travel to jump to any environment, floor, thread or provider. Press R to return to the entrance."],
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

  let signs = [], isFirst = false, isSide = false, isLocked = false;
  const prompt = actionPrompt(action);
  const controls = instrumentLayout(hud, wake);

  function refreshHint() {
    if (platform) {
      hint.textContent = `${isSide ? "A D" : "WASD"} move · Space jump · W/S elevator & floors · Shift run`;
    } else if (isLocked) {
      hint.textContent = "Mouse locked · WASD move · Click or Enter interact · Esc release cursor";
    } else {
      hint.textContent = "Click scene for mouse look · WASD move · Shift run · V camera";
    }
  }

  return {
    jump, stick, knob: stick.firstElementChild, action, change, home,
    get actionInset() { return controls.actionInset; },
    ...prompt,
    setPointerLock(locked) {
      isLocked = Boolean(locked);
      hud.classList.toggle("pointer-locked", isLocked);
      if (reticle) reticle.hidden = !isLocked;
      refreshHint();
    },
    setView(first, side) {
      isFirst = first;
      isSide = side;
      change.textContent = platform ? (side ? "Switch to 3D" : "Switch to 2D") : (first ? "Third person" : "First person");
      hud.classList.toggle("side", side);
      home.title = "Return to Campus Map (R)";
      change.title = `${change.textContent} (V)`;
      refreshHint();
    },
    setRoute(route) {
      signs = route.map((place) => {
        const mark = document.createElement("button");
        mark.type = "button";
        mark.className = "stop-marker";
        mark.dataset.target = place.id;
        mark.title = `Travel to ${place.label}`;
        mark.setAttribute("aria-label", mark.title);
        mark.addEventListener("click", () => go(place.id));
        mark.dataset.status = place.status;
        mark.textContent = place.label;
        mark.dir = "auto";
        return mark;
      });
      marks.replaceChildren(...signs);
    },
    draw(points, nearby, width, height) {
      prompt.show(nearby);
      if (reticle) reticle.classList.toggle("engaged", Boolean(nearby));
      // Project in CSS pixels. Reserve room for the toolbar, action and stick.
      const placed = [];
      const size = Math.min(156, width * .36);
      const labelHeight = Math.max(44, Math.ceil(16 + controls.rem * .8125 * 1.45));
      const visible = new Set();
      for (const { i, x, y } of points) {
        if (placed.length >= (width < 600 ? 2 : 4)) break;
        if (isLocked || signs[i].dataset.target === nearby?.id) continue;
        if (y < labelHeight + 6 || y > height - 12 || controls.occupied(x - size / 2, y - labelHeight, size, labelHeight)) continue;
        if (x < size / 2 + 6 || x > width - size / 2 - 6) continue;
        if (placed.some((a) => Math.abs(a.x - x) < size + 6 && Math.abs(a.y - y) < labelHeight + 6)) continue;
        const transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%,-100%)`;
        if (signs[i].style.transform !== transform) signs[i].style.transform = transform;
        visible.add(i);
        placed.push({ x, y });
      }
      signs.forEach((sign, i) => {
        const hidden = !visible.has(i);
        if (sign.hidden !== hidden) sign.hidden = hidden;
      });
    },
    dispose() {
      controls.dispose();
      document.body.classList.remove("playing");
      hud.remove();
    },
  };
}
