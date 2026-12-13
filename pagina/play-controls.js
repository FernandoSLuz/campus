// Set the arrival button immediately on an explicit jump. A fast Enter
// after Return must work even while the graphics driver prepares a frame.
export function actionPrompt(button) {
  const name = button.querySelector("bdi"), action = button.querySelector("strong");
  const detail = document.createElement("small");
  name.after(detail);
  let current;
  return {
    shows: (place) => current?.id === place.id && current.action === place.action && !button.hidden,
    show(place) {
      if (place === current) return;
      current = place;
      button.hidden = !place;
      if (!place) return;
      button.dataset.arrival = place.id;
      button.title = [place.label, place.caption, place.action].join(" · ");
      name.textContent = place.label;
      detail.hidden = !place.signal;
      detail.textContent = place.signal ?? "";
      action.textContent = place.action;
    },
  };
}

// CSS controls grow with text size and move when a toolbar wraps. Read
// their boxes together on resize, never in the animation or input loops.
export function instrumentLayout(hud, wake) {
  const controls = [...hud.querySelectorAll(".play-tools, .flight-speed, #move-stick, #play-jump, #play-action, #play-hint"),
    document.getElementById("camera-lista")];
  let rem = 16, boxes = [], inset = 0, height = 0;
  const observer = new ResizeObserver(() => {
    const origin = hud.getBoundingClientRect();
    // Keep the framing steady as a pilot or character leaves a stop.
    // Recompute on the next arrival, or clear it on a viewport resize.
    if (height !== origin.height) { height = origin.height; inset = 0; }
    rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    boxes = [];
    for (const item of controls) {
      const box = item.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      if (item.id === "play-action") inset = Math.ceil(origin.bottom - box.top) + 6;
      boxes.push({ left: box.left - origin.left - 6, right: box.right - origin.left + 6,
        top: box.top - origin.top - 6, bottom: box.bottom - origin.top + 6 });
    }
    wake();
  });
  for (const element of [hud, ...controls]) observer.observe(element);
  return {
    get rem() { return rem; },
    get actionInset() { return inset; },
    occupied(left, top, width, height) {
      return boxes.some((box) => left < box.right && left + width > box.left && top < box.bottom && top + height > box.top);
    },
    dispose: () => observer.disconnect(),
  };
}

// Movement is local to the scene. Never steal input from the text list,
// a settings control, a search field or a screen opened over the game.
export function controls(canvas, hud, { platform, flight = false, wake, look, interact, change, home, blocked, signal }) {
  const held = new Set();
  let drag, stickId, brakeId, pressed, x = 0, z = 0, jump = false;
  const on = (target, type, listener) => target.addEventListener(type, listener, { signal });
  const keys = new Set(["KeyW", "KeyS", "KeyA", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
    "ShiftLeft", "ShiftRight", "KeyV", "KeyR", "Enter", ...(platform ? ["Space"] : ["KeyQ", "KeyE"])]);
  function focus() { canvas.focus({ preventScroll: true }); }
  function rest() {
    x = z = 0;
    stickId = null;
    hud.knob.style.transform = "";
  }
  function reset() {
    held.clear();
    drag = null;
    jump = false;
    brakeId = pressed = null;
    rest();
  }
  function requestJump() { jump = true; wake(); }
  on(document, "keydown", (event) => {
    if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.isComposing ||
      !keys.has(event.code) || (event.target !== canvas && event.target !== document.body) || blocked()) return;
    if (event.target === document.body && ["Enter", "Space", "ShiftLeft", "ShiftRight"].includes(event.code)) return;
    event.preventDefault();
    if (event.repeat) return;
    focus();
    switch (event.code) {
      case "KeyR": return home();
      case "KeyV": return change();
      case "Enter": return interact();
      case "Space":
        if (flight) held.add(event.code);
        return requestJump();
    }
    held.add(event.code);
    wake();
  });
  on(document, "keyup", (event) => { if (held.delete(event.code)) wake(); });
  on(window, "blur", reset);
  on(canvas, "blur", reset);
  on(canvas, "pointerdown", (e) => {
    if (blocked() || e.button !== 0) return;
    focus();
    if (platform || drag) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  on(canvas, "pointermove", (e) => {
    if (drag?.id !== e.pointerId || blocked()) return;
    look((drag.x - e.clientX) * .006, (drag.y - e.clientY) * .004);
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  on(canvas, "lostpointercapture", (e) => { if (e.pointerId === drag?.id) drag = null; });
  const stick = hud.stick;
  function steer(e) {
    if (stickId !== e.pointerId) return;
    const rect = stick.getBoundingClientRect();
    const radius = rect.width * .36;
    const dx = e.clientX - rect.left - rect.width / 2, dz = e.clientY - rect.top - rect.height / 2;
    const amount = Math.max(radius, Math.hypot(dx, dz));
    x = dx / amount;
    z = dz / amount;
    hud.knob.style.transform = `translate(${x * radius}px, ${z * radius}px)`;
    if (Math.hypot(x, z) < .12) x = z = 0;
    wake();
  }
  on(stick, "pointerdown", (e) => {
    if (stickId != null || e.button !== 0 || blocked()) return;
    e.preventDefault();
    focus();
    stickId = e.pointerId;
    stick.setPointerCapture(stickId);
    steer(e);
  });
  on(stick, "pointermove", steer);
  for (const type of ["lostpointercapture", "pointerup", "pointercancel"]) {
    on(stick, type, (e) => { if (stickId === e.pointerId) { rest(); wake(); } });
    on(hud.jump, type, (e) => { if (brakeId === e.pointerId) { brakeId = null; wake(); } });
  }
  on(hud.jump, "pointerdown", (e) => {
    if (blocked() || e.button !== 0 || brakeId != null) return;
    e.preventDefault();
    focus();
    if (flight) {
      brakeId = e.pointerId;
      hud.jump.setPointerCapture(brakeId);
    }
    requestJump();
  });
  on(hud.jump, "click", (e) => { if (!e.detail) { focus(); requestJump(); } });
  const prompt = () => [hud.action.dataset.arrival, hud.action.querySelector("strong").textContent];
  on(hud.action, "pointerdown", (event) => {
    if (event.button !== 0) return;
    // Keep scene focus and thumbstick capture on a two-finger action.
    event.preventDefault();
    pressed = prompt();
  });
  on(hud.action, "click", (event) => {
    const current = prompt();
    if (event.detail && (!pressed || pressed.some((value, i) => value !== current[i]))) return;
    pressed = null;
    focus();
    interact();
  });
  on(hud.change, "click", () => { focus(); change(); });
  on(hud.home, "click", () => { focus(); home(); });
  const key = (...codes) => Number(codes.some((code) => held.has(code)));
  return {
    reset,
    sample() {
      const input = {
        x: x + key("KeyD", "ArrowRight") - key("KeyA", "ArrowLeft"),
        z: z + key("KeyS", "ArrowDown") - key("KeyW", "ArrowUp"),
        turn: key("KeyE") - key("KeyQ"),
        run: !!key("ShiftLeft", "ShiftRight") || Math.hypot(x, z) > .88,
        jump: jump || (flight && (held.has("Space") || brakeId != null)),
      };
      jump = false;
      return input;
    },
  };
}
