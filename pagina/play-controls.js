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
  const controls = [...hud.querySelectorAll(".play-tools, .chart-zoom, .flight-speed, #move-stick, #play-jump, #play-action, #play-hint"),
    document.getElementById("camera-lista")];
  let rem = 16, boxes = [], inset = 0, height = 0, toolbar = 0;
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
      if (item.matches(".play-tools")) toolbar = Math.ceil(box.bottom - origin.top) + 10;
      if (item.id === "play-action" && !hud.classList.contains("cockpit-active")) {
        inset = Math.ceil(origin.bottom - box.top) + 6;
      }
      boxes.push({ left: box.left - origin.left - 6, right: box.right - origin.left + 6,
        top: box.top - origin.top - 6, bottom: box.bottom - origin.top + 6 });
    }
    wake();
  });
  for (const element of [hud, ...controls]) observer.observe(element);
  return {
    get rem() { return rem; },
    get actionInset() { return inset; },
    get underToolbar() { return Math.max(66, toolbar); },
    occupied(left, top, width, height) {
      return boxes.some((box) => left < box.right && left + width > box.left && top < box.bottom && top + height > box.top);
    },
    dispose: () => observer.disconnect(),
  };
}

// Movement is local to the scene. Never steal input from the text list,
// a settings control, a search field or a screen opened over the game.
// Supports native Pointer Lock (hiding the mouse like a PC 3D game) in Explore
// and Flight, with seamless drag-look + touch fallback when unlocked.
export function controls(canvas, hud, {
  platform,
  flight = false,
  pointerLock = false,
  canLock = () => true,
  onLockedClick = null,
  toggleSecondary = null,
  transit = null,
  onRoll = null,
  wake,
  look = () => {},
  interact,
  change,
  home,
  blocked,
  signal,
}) {
  const held = new Set();
  // A short W/S press can start and finish between two slow frames.
  // Queue the one-shot landing command separately from continuous movement.
  let pendingUp = false, pendingDown = false;
  let drag, stickId, stickRect, brakeId, pressed, x = 0, z = 0, jump = false, locked = false;
  const on = (target, type, listener, opts) => target.addEventListener(type, listener, { signal, ...opts });
  const keys = new Set([
    "KeyW", "KeyS", "KeyA", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
    "ShiftLeft", "ShiftRight", "KeyV", "KeyR", "Enter",
    ...(platform ? ["Space"] : ["KeyQ", "KeyE"]),
    ...(transit ? ["KeyT"] : []),
    ...(flight ? ["KeyC", "KeyQ", "KeyE", "Space"] : []),
  ]);
  function focus() { canvas.focus({ preventScroll: true }); }
  function releaseLock() {
    if (document.pointerLockElement === canvas) {
      try { document.exitPointerLock?.(); } catch { /* ignore */ }
    }
  }
  function syncLock() {
    const next = document.pointerLockElement === canvas;
    if (next === locked) return;
    locked = next;
    hud.setPointerLock?.(locked);
    if (locked) drag = null;
    wake();
  }
  function requestLock() {
    if (!pointerLock || !canLock() || blocked() || typeof canvas.requestPointerLock !== "function") return false;
    try {
      const result = canvas.requestPointerLock();
      if (result && typeof result.catch === "function") result.catch(() => {});
      return true;
    } catch {
      return false;
    }
  }
  function rest() {
    x = z = 0;
    stickId = stickRect = null;
    hud.knob.style.transform = "";
  }
  function reset() {
    held.clear();
    pendingUp = pendingDown = false;
    drag = null;
    jump = false;
    brakeId = pressed = null;
    rest();
    if (blocked()) releaseLock();
  }
  function requestJump() { jump = true; wake(); }

  on(document, "pointerlockchange", syncLock);
  on(document, "pointerlockerror", () => { locked = false; hud.setPointerLock?.(false); });
  on(document, "mousemove", (e) => {
    if (!locked || blocked()) return;
    const dx = Math.max(-120, Math.min(120, e.movementX || 0));
    const dy = Math.max(-120, Math.min(120, e.movementY || 0));
    if (!dx && !dy) return;
    // All look callbacks receive positive right and positive up, whether
    // the device supplies relative movement or a drag across the canvas.
    look(dx * 0.0026, -dy * 0.0022, { locked: true, rawX: dx, rawY: dy });
  });

  on(document, "keydown", (event) => {
    if (event.code === "Escape" && locked) {
      event.preventDefault();
      releaseLock();
      return;
    }
    if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.isComposing ||
      !keys.has(event.code) || (event.target !== canvas && event.target !== document.body && !locked) || blocked()) return;
    if (!locked && event.target === document.body && ["Enter", "Space", "ShiftLeft", "ShiftRight"].includes(event.code)) return;
    event.preventDefault();
    if (event.repeat) return;
    focus();
    switch (event.code) {
      case "KeyR":
        releaseLock();
        return home();
      case "KeyT":
        releaseLock();
        return transit?.();
      case "KeyV":
        return change();
      case "KeyC":
        if (toggleSecondary) return toggleSecondary();
        return;
      case "KeyQ":
        if (flight && onRoll) return onRoll(-1);
        break;
      case "KeyE":
        if (flight && onRoll) return onRoll(1);
        break;
      case "Enter":
        return interact();
      case "Space":
        if (flight) held.add(event.code);
        return requestJump();
    }
    if (platform) {
      pendingUp ||= event.code === "KeyW" || event.code === "ArrowUp";
      pendingDown ||= event.code === "KeyS" || event.code === "ArrowDown";
    }
    held.add(event.code);
    wake();
  });
  on(document, "keyup", (event) => { if (held.delete(event.code)) wake(); });
  on(window, "blur", () => { releaseLock(); reset(); });
  on(canvas, "blur", () => { if (!locked) reset(); });
  on(canvas, "pointerdown", (e) => {
    if (blocked() || e.button !== 0) return;
    focus();
    if (locked) {
      if (onLockedClick) onLockedClick(e);
      else interact();
      return;
    }
    if (e.pointerType === "mouse" && pointerLock && canLock()) {
      requestLock();
    }
    if ((platform && !flight) || drag) return;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* headless / lock transition */ }
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  on(canvas, "pointermove", (e) => {
    if (locked || drag?.id !== e.pointerId || blocked()) return;
    look((e.clientX - drag.x) * .006, (drag.y - e.clientY) * .004, { locked: false, rawX: e.clientX - drag.x, rawY: e.clientY - drag.y });
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  for (const type of ["lostpointercapture", "pointerup", "pointercancel"]) {
    on(canvas, type, (e) => { if (e.pointerId === drag?.id) drag = null; });
  }
  const stick = hud.stick;
  function steer(e) {
    if (stickId !== e.pointerId) return;
    const rect = stickRect;
    if (!rect?.width) return;
    const radius = rect.width * .36;
    const dx = e.clientX - rect.left - rect.width / 2, dz = e.clientY - rect.top - rect.height / 2;
    const amount = Math.max(radius, Math.hypot(dx, dz));
    x = dx / amount;
    z = dz / amount;
    if (platform && Math.abs(x) < .55) {
      pendingUp ||= z < -.55;
      pendingDown ||= z > .55;
    }
    hud.knob.style.transform = `translate(${x * radius}px, ${z * radius}px)`;
    if (Math.hypot(x, z) < .12) x = z = 0;
    wake();
  }
  on(stick, "pointerdown", (e) => {
    if (stickId != null || e.button !== 0 || blocked()) return;
    e.preventDefault();
    focus();
    stickRect = stick.getBoundingClientRect();
    stickId = e.pointerId;
    stick.setPointerCapture(stickId);
    steer(e);
  });
  on(stick, "pointermove", steer);
  // The stick cannot follow a thumb through a viewport rotation. Release
  // the old gesture without forcing a layout read on every pointer move.
  on(window, "resize", () => { if (stickId != null) { rest(); wake(); } });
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
    const origin = pressed;
    pressed = null;
    if (event.detail && (!origin || origin.some((value, i) => value !== current[i]))) return;
    focus();
    interact();
  });
  on(hud.change, "click", () => { focus(); change(); });
  on(hud.home, "click", () => { releaseLock(); focus(); home(); });
  if (hud.secondary) on(hud.secondary, "click", () => { focus(); toggleSecondary?.(); });
  const key = (...codes) => Number(codes.some((code) => held.has(code)));
  return {
    reset,
    releaseLock,
    requestLock,
    get locked() { return locked; },
    sample() {
      const input = {
        x: x + key("KeyD", "ArrowRight") - key("KeyA", "ArrowLeft"),
        z: z + key("KeyS", "ArrowDown") - key("KeyW", "ArrowUp"),
        turn: key("KeyE") - key("KeyQ"),
        run: !!key("ShiftLeft", "ShiftRight") || Math.hypot(x, z) > .88,
        jump: jump || (flight && (held.has("Space") || brakeId != null)),
        up: pendingUp || !!key("KeyW", "ArrowUp") || z < -0.55,
        down: pendingDown || !!key("KeyS", "ArrowDown") || z > 0.55,
      };
      pendingUp = pendingDown = jump = false;
      return input;
    },
  };
}
