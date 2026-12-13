import { actionPrompt, instrumentLayout } from "./play-controls.js";

const el = (id) => document.getElementById(id);

export function createHUD(canvas, { platform, wake }) {
  const template = el("player-ui").content.cloneNode(true);
  const hud = template.querySelector(".play-hud");
  canvas.parentElement.append(hud);
  document.body.classList.add("playing");
  document.querySelector("[data-camera]").hidden = false;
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
  let signs = [];
  const prompt = actionPrompt(action);
  const controls = instrumentLayout(hud, wake);
  return {
    jump, stick, knob: stick.firstElementChild, action, change, home,
    get actionInset() { return controls.actionInset; },
    ...prompt,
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
    },
    draw(points, nearby, width, height) {
      prompt.show(nearby);
      // Project in CSS pixels. Reserve room for the toolbar, action and stick.
      const placed = [];
      const size = Math.min(156, width * .36);
      const labelHeight = Math.ceil(14 + controls.rem * .8125 * 1.45);
      const visible = new Set();
      for (const { i, x, y } of points) {
        if (placed.length >= (width < 600 ? 2 : 5)) break;
        if (y < labelHeight + 6 || y > height - 12 || controls.occupied(x - size / 2, y - labelHeight, size, labelHeight)) continue;
        if (x < size / 2 + 6 || x > width - size / 2 - 6) continue;
        if (placed.some((a) => Math.abs(a.x - x) < size + 6 && Math.abs(a.y - y) < labelHeight + 6)) continue;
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
      controls.dispose();
      document.body.classList.remove("playing");
      hud.remove();
    },
  };
}
