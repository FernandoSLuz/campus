import { chartEntries } from "./flight-data.js";
import { actionPrompt, instrumentLayout } from "./play-controls.js";
import { emblema } from "../pacotes/base/identidades.js";

const el = (id) => document.getElementById(id);
const categories = { planet: "Planet", moon: "Project", room: "Chat", request: "Request", provider: "Provider", archive: "Archive" };
const connector = node => node.task?.connector || node.task?.provider || node.task?.source;
function activity(node) {
  const { task, equipment } = node;
  if (task) return task.request || task.task || task.title ||
    (task.observed?.length ? "Seen " + task.observed[0] : node.caption);
  if (equipment) return equipment.status || equipment.tools?.[0] ||
    (equipment.observed?.length ? "Seen " + equipment.observed[0] : null);
}
const help = [
  ["Pilot (Chase / Cockpit)", "Click the scene to lock & hide the mouse for mouse steering (Esc releases cursor). Fly with WASD or arrows, hold Shift for afterburner boost, Q/E for barrel roll, and Space to brake."],
  ["Two flight views + Star map", "Press C to switch between Inside Cockpit (live MFDs & holographic HUD) and chase view. Press V for the Galaxy Star Map. Press R to search the Star chart."],
  ["Explore the map", "Pinch or scroll to zoom, then drag to pan. Fit shows all planets. Select a label to fly there."],
  ["Dock", "Press Enter, click while mouse-locked, or use the action button to browse a planet or moon, open a chat, check usage or browse the archive."],
  ["Read the sky", "Each planet is an environment. Moons are projects. Satellites are chats, with companion drones for subagents and a gold halo for requests. Cyan rings carry active provider stations. Asteroids hold archived chats."],
];

export function flightHUD(canvas, { go, travel, wake, zoom }) {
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
  const prefix = document.createElement("span");
  prefix.textContent = "Star ";
  home.replaceChildren(prefix, "chart");
  home.setAttribute("aria-label", "Star chart");
  home.title = "Search the star chart (R)";

  // Dedicated Cockpit <-> Chase view toggle button right inside the toolbar!
  const secondary = document.createElement("button");
  secondary.type = "button";
  secondary.id = "flight-camera";
  secondary.setAttribute("aria-keyshortcuts", "c");
  secondary.textContent = "Cockpit";
  secondary.title = "Switch to inside Cockpit view (C)";
  change.before(secondary);

  const chartControls = document.createElement("div");
  chartControls.className="chart-zoom";
  chartControls.hidden=true;
  for (const [label,icon,factor] of [["Zoom out","−",1.45],["Fit all systems","Fit",0],["Zoom in","+",1/1.45]]) {
    const b=document.createElement("button");
    b.type="button";
    b.title=label;
    b.setAttribute("aria-label",label);
    b.textContent=icon;
    b.addEventListener("click",()=>zoom(factor));
    chartControls.append(b);
  }
  hud.append(chartControls);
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

  const instruments = document.createElement("div");
  instruments.className = "flight-instruments";
  const tools = hud.querySelector(".play-tools");
  tools.before(instruments);
  instruments.append(tools, speed);
  hud.append(reticle, aim);

  const guide = el("guia-passos");
  guide.dataset.gameplay = "true";
  guide.hidden = false;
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
      hint.textContent = "Pinch or scroll to zoom · Drag to pan · Select a destination to fly";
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

  // A moving contact owns one DOM button. Tracking it switches that same
  // button to a compass readout, independent of screen edges or occlusion.
  const waiting = new Map();
  // Reuse the last projection of each contact to reject slots which are
  // already on their way offscreen. A short-lived gap is not a tap target.
  const drift = new Map();
  let projectionTime;
  function projectMotion(points, now, moving) {
    const dt = now - projectionTime;
    for (const p of points) {
      const id = p.node.id;
      const record = drift.get(id) ?? {};
      const continuous = moving && dt > 1 && dt < 220 && record.time === projectionTime && record.time != null;
      p.leadX = continuous ? (p.x - record.x) * 215 / dt : 0;
      p.leadY = continuous ? (p.y - record.y) * 215 / dt : 0;
      record.x = p.x;
      record.y = p.y;
      record.time = now;
      drift.set(id, record);
    }
    projectionTime = now;
  }
  function marker(node, placement, x, targetInfo) {
    const { side, slot, left, top, w } = placement;
    let button = labels.get(node.id);
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.dataset.body = node.id;
      button.append(document.createElement("small"), document.createElement("bdi"));
      labels.set(node.id, button);
      marks.append(button);
    }
    const changed = button.nodeData !== node;
    if (changed) {
      button.nodeData = node;
      button.dataset.kind = node.kind;
      button.dataset.status = node.status ?? "";
      button.lastChild.textContent = node.label;
      const name = connector(node), tool = activity(node);
      button.activity = [name, tool].filter(Boolean).join(" · ");
      button.title = [...new Set(["Fly to "+node.label, name, tool, node.caption, node.context].filter(Boolean))].join(" · ");
      if (button.markKey !== node.design?.key) {
        button.markKey = node.design?.key;
        button.mark?.remove();
        button.mark = emblema(button.markKey);
        if (button.mark) button.firstChild.after(button.mark);
        button.classList.toggle("has-brand", Boolean(button.mark));
      }
      if (node.design) {
        const accent = "#" + node.design.accent.toString(16).padStart(6,"0");
        button.style.setProperty("--brand", accent);
        if (node.kind === "provider") button.style.setProperty("--accent", accent);
      } else button.style.removeProperty("--accent");
    }
    if (button.hidden) button.hidden = false;
    const tracked = Boolean(targetInfo);
    const alert = node.stats?.requests ? node.stats.requests+" waiting" : node.stats?.failed ? node.stats.failed+" failed" : null;
    const flag = node.stats?.requests ? "▲ " + node.stats.requests : "! " + node.stats?.failed;
    const type = node.offline || node.equipment?.disabled ? node.equipment?.status || "Offline" :
      isWide && alert ? (node.kind==="moon" ? "Moon" : categories[node.kind]) + " " + flag :
      button.activity || (isWide && node.kind === "provider" ? "Station" :
      node.kind === "provider" && node.mainBalance?.left ? node.mainBalance.left :
      categories[node.kind] || "Target");
    button.classList.toggle("needs-action",!!alert && isWide && !node.offline);
    const dense = Boolean(placement.dense);
    if (button.dataset.dense !== String(dense)) button.dataset.dense = String(dense);
    const summary = tracked ? targetInfo.range + " m" + (dense ? "" : " · " + type) : type;
    if (button.firstChild.textContent !== summary) button.firstChild.textContent = summary;
    if (changed || button.dataset.selected !== String(tracked)) {
      button.dataset.selected = String(tracked);
      button.setAttribute("aria-label", (tracked ? "Tracked · " : "") + button.title);
    }
    if (tracked && button.bearing !== targetInfo.degrees) {
      button.bearing = targetInfo.degrees;
      button.style.setProperty("--bearing", button.bearing + "deg");
    }
    if (button.dataset.side !== side) button.dataset.side = side;
    const leader = placement.leader ?? 0;
    if (leader !== button.leader) {
      if (leader) button.style.setProperty("--leader", leader + "px");
      else if (button.leader) button.style.removeProperty("--leader");
      button.leader = leader;
    }
    if (side === "top" || side === "below") {
      const tip = Math.round(Math.max(10, Math.min(w - 10, x - left)));
      if (tip !== button.tip) {
        button.style.setProperty("--tip", tip + "px");
        button.tip = tip;
      }
    }
    if (button.style.width !== w + "px") button.style.width = w + "px";
    if (button.previousLeft !== left || button.previousTop !== top) {
      button.style.transform = `translate3d(${left}px,${top}px,0)`;
      button.previousLeft = left;
      button.previousTop = top;
    }
    button.slotIndex = slot;
  }

  return {
    stick, knob: stick.firstElementChild, action, change, home, jump, secondary,
    get actionInset() { return controls.actionInset; },
    ...prompt,
    update(next) {
      atlas = next;
      for (const id of drift.keys()) if (!atlas.bodies.has(id)) drift.delete(id);
      for (const [id, button] of labels) if (!atlas.bodies.has(id)) {
        button.remove();
        labels.delete(id);
        waiting.delete(id);
      }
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
      if (isWide !== Boolean(wide)) {
        marks.replaceChildren();
        labels.clear();
        waiting.clear();
        drift.clear();
      }
      isWide = Boolean(wide);
      reticle.hidden = true;
      secondary.hidden = isWide;
      chartControls.hidden=!isWide;
      if (isWide) prompt.show(null);
      change.textContent = isWide ? "Fly" : "Overview";
      change.title = (isWide ? "Return to flight" : "Galaxy Star Map") + " (V)";
      hud.classList.toggle("wide", isWide);
      refreshHint();
    },
    hasLabel: (id) => labels.get(id)?.hidden === false,
    draw(points, nearby, velocity, width, height, wide, ship, aimX = 0, aimY = 0, target, targetInfo, moving, now, upcoming) {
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
      const nextLock = upcoming && upcoming.kind !== "planet" && points.find((p) => p.node.id === upcoming.id);
      reticle.hidden = !lock;
      if (lock) {
        reticle.style.width = Math.round(Math.min(180, Math.max(44, 2 * lock.r + 32))) + "px";
        reticle.style.transform = `translate(${Math.round(lock.x)}px,${Math.round(lock.y)}px) translate(-50%,-50%)`;
      }
      projectMotion(points, now, moving);
      const placed = [], keep = new Set(), pending = new Set();
      const compact = width < 560, cockpit = isCockpit && !wide;
      const cap = wide ? 8 : compact ? 2 : cockpit ? 3 : 4;
      const rem = controls.rem;
      const h = Math.max(44, Math.ceil(13 + 1.23 * (Math.max(12, .7 * rem) + .89 * rem)));
      // Reserve the top of the glass for the current course. Never lay
      // contact names over the cockpit instruments or the dorsal reticle.
      const panel = cockpit ? height * .681 : height - (wide ? 66 : 9);
      if (target && targetInfo) {
        const fullWidth = Math.min(width - 24, Math.max(160, Math.round(rem * (target.design ? 17.75 : 11.77))));
        const top = controls.underToolbar;
        // At large type sizes the toolbar can wrap to two rows. Keep a
        // usable course and range on one line in the remaining strip.
        const short = Math.max(44, Math.ceil(13 + rem * 1.1));
        const widths = [fullWidth, fullWidth, Math.min(fullWidth, Math.max(169, Math.floor(width * .43)))];
        // A large cockpit action can leave a narrower strip beside it.
        if (cockpit) widths.push(Math.min(fullWidth, Math.max(169, Math.floor(width * .37))));
        for (let i = 0; i < widths.length && !keep.has(target.id); i++) {
          const dense = i > 0, w = widths[i], height = dense ? short : h;
          for (const left of [12, width - w - 12, Math.round((width - w) * .5)]) {
            if (top + height > panel || controls.occupied(left, top, w, height)) continue;
            const pin = { side: "pin", slot: -1, left, top, w, dense };
            marker(target, pin, 0, targetInfo);
            placed.push(pin);
            keep.add(target.id);
            break;
          }
        }
      }
      for (const point of points) {
        if (placed.length >= cap) break;
        const { node, x, y, r } = point;
        if (keep.has(node.id)) continue;
        const retained = labels.get(node.id);
        const shown = retained?.hidden === false && retained.slotIndex >= 0;
        const gap = shown || wide ? 7 : 16;
        const planet = !wide && node.kind === "planet";
        const ahead = !wide && moving && !shown && !planet && node.id !== nearby?.id;
        if (planet) {
          const dx = Math.max(0, -x, x - width), dy = Math.max(0, -y, y - panel);
          if (Math.hypot(dx, dy) > Math.max(0, r - gap)) continue;
        } else if (x < gap || x > width - gap || y < gap || y > panel - gap) continue;
        if (!wide && r < (shown ? 4 : 7) && node.id !== nearby?.id) continue;
        // During a fast turn, only promote a new contact if there will
        // still be time to read it. A held label or course stays attached.
        if (ahead && (Math.hypot(point.leadX / width, point.leadY / height) > .145 ||
            point.approachingLimb || x + point.leadX < gap || x + point.leadX > width - gap ||
            y + point.leadY < gap || y + point.leadY > panel - gap)) continue;
        const station = wide && node.kind === "provider";
        const branded = Boolean(node.design);
        const min = 22 + Math.max(12, .7 * rem) * (branded ? 8 : station ? 5.48 : 6.78);
        const name = connector(node);
        const chars = branded ? (name ? name.length + 3 : 0) + (activity(node)?.length ?? 0) : 0;
        const limit = Math.min(width - 16, Math.max(min, Math.min(width * (name ? .56 : .39),
          rem * (name ? 14 : node.kind === "planet" ? 12 : 9.25))));
        const w = Math.round(Math.min(limit, Math.max(min, (branded ? 49 : 31) + rem * .52 * node.label.length,
          46 + .42 * rem * chars)));
        const middle = Math.max(gap, Math.min(width - w - gap, x - w / 2));
        const radius = Math.min(r, height * .26);
        // Once an orbit fills the windscreen, let its tag slide onto the
        // visible limb. Preserve its preferred side through the approach.
        const edgeX = (v) => planet ? Math.max(gap, Math.min(width - gap - w, v)) : v;
        const edgeY = (v) => planet ? Math.max(gap, Math.min(panel - gap - h, v)) : v;
        // A distant planet can sweep from the throttle to the compass.
        // Slide its label under those instruments along a shallow ramp
        // instead of flipping it across the planet at each corner.
        let above = y - radius - h - 10;
        if (planet && panel > controls.underToolbar + 3 * h + 36) {
          const course = placed[0]?.side === "pin" ? placed[0] : null;
          let ceiling = controls.underToolbar;
          if (course) {
            const separation = Math.max(middle - course.left - course.w, course.left - middle - w);
            const blend = Math.max(0, Math.min(1, 1 - (separation - 16) / Math.max(w, 115)));
            ceiling += (h + 17) * blend * blend * (3 - 2 * blend);
          }
          above = Math.max(above, Math.min(ceiling, y - h - 8));
        }
        // A planet already beside the cockpit glass can travel down the
        // same side of the aiming area, without flipping across the nose.
        const glass = Math.min(104, width * .135);
        const sideX = (v, right) => {
          if (!cockpit || !planet) return edgeX(v);
          const edge = width / 2 + (right ? glass + gap : -glass - w - gap);
          return edgeX(right ? Math.max(v, edge) : Math.min(v, edge));
        };
        const candidates = [
          ["top", middle, edgeY(above)],
          ["below", middle, edgeY(y + radius + 10)],
          ["right", sideX(x + radius + 10, true), edgeY(y - h / 2)],
          ["left", sideX(x - radius - w - 10, false), edgeY(y - h / 2)],
        ];
        if (station) {
          // A moon or the planet itself can occupy the entire near side.
          // Find the closest clear row or column and draw a leader to it.
          for (const span of [34,64,92,120,150]) {
            candidates.push(["right", x+radius+span, y-h/2], ["left", x-radius-w-span, y-h/2],
              ["top", middle, y-radius-h-span], ["below", middle, y+radius+span]);
          }
        }
        let placement;
        const prior = retained?.slotIndex ?? -1;
        for (let i = -1; i < candidates.length; i++) {
          const slot = i === -1 ? prior : i;
          if (slot < 0 || (i >= 0 && i === prior) || (shown && moving && !planet && i >= 0)) continue;
          const [side, px, py] = candidates[slot];
          const left = Math.round(px), top = Math.round(py);
          if (left < gap || left + w > width - gap || top < gap || top + h > panel - gap ||
            controls.occupied(left, top, w, h)) continue;
          if (ahead) {
            const nextX = left + point.leadX, nextY = top + point.leadY;
            if (nextX < 5 || nextY < 5 || nextX + w > width - 5 || nextY + h > panel - 5 ||
                controls.occupied(nextX, nextY, w, h)) continue;
          }
          const intersects = (p, radius, dx = 0, dy = 0) => {
            const ax = Math.max(0, Math.abs(p.x - left - w / 2 + dx) - w / 2);
            const ay = Math.max(0, Math.abs(p.y - top - h / 2 + dy) - h / 2);
            return ax * ax + ay * ay < radius * radius;
          };
          if (!wide && !cockpit && ship?.r && (intersects(ship, ship.r + gap) ||
              ahead && intersects(ship, ship.r + gap, -point.leadX, -point.leadY))) continue;
          if (cockpit && Math.abs(left + w / 2 - width / 2) < w / 2 + glass &&
            top < height * .61 && top + h > height * .198) continue;
          if (showAim && intersects({ x: width * (.5 + aimX * .14), y: height * (.44 + aimY * .14) }, 41)) continue;
          if (lock && lock.node !== node && intersects(lock, Math.min(92, Math.max(24, lock.r + 18)))) continue;
          if (ahead && nextLock && nextLock.node !== node) {
            const guard = Math.min(92, Math.max(24, nextLock.r + 18));
            if (intersects(nextLock, guard) || intersects(nextLock, guard,
              nextLock.leadX - point.leadX, nextLock.leadY - point.leadY)) continue;
          }
          // A foreground satellite can cross a very large planet. Reserve
          // its centre continuously rather than switching the whole disc
          // on and off at a size threshold. Actual occlusion is tested in 3D.
          if (!shown && points.some((p) => {
            if (p.node.id === node.id || p.r <= (planet ? 24 : 9)) return false;
            const guard = Math.min(p.r, height * .095);
            return intersects(p, guard) || ahead &&
              intersects(p, guard, p.leadX - point.leadX, p.leadY - point.leadY);
          })) continue;
          if (placed.some((p) => Math.abs(p.top - top) < h + gap && left < p.left + p.w + gap && p.left < left + w + gap)) continue;
          placement = { side, slot, left, top, w };
          if ((cockpit && planet || station) && (side === "right" || side === "left")) {
            // A sideways offset around the aiming area can put a moon
            // closer to the tag than the planet. Lead back to its limb.
            const right = side === "right";
            const span = Math.round((right ? left - x : x - left - w) - r - 4);
            const lineX = right ? left - span : left + w, lineY = top + h / 2;
            if (span > 8 && span < width * .24 && Math.abs(lineY - y) < h / 2 &&
                !controls.occupied(lineX, lineY, span, 1) &&
                !placed.some((p) => lineY > p.top && lineY < p.top + h &&
                  lineX < p.left + p.w && lineX + span > p.left)) placement.leader = span;
          }
          if(station && slot>=4 && (side==="top" || side==="below")) {
            const below=side==="below";
            const span=Math.round((below ? top-y : y-top-h)-r-4);
            const lineY=below ? top-span : top+h;
            if (!controls.occupied(x,lineY,1,span) &&
                !placed.some(p=>x>p.left && x<p.left+p.w && p.top+h>lineY && p.top<lineY+span))
              placement.leader=span;
          }
          if (station && slot>=4 && !placement.leader) { placement=null; continue; }
          break;
        }
        if (!placement) continue;
        // A gap that exists for one animation frame is too short to read
        // or tap. Only reveal a new contact once the slot has settled.
        if (!shown && moving && !wide && !planet) {
          // Reserve the candidate immediately. A lower-ranked contact cannot
          // steal the last slot for a single frame as its timer expires.
          placed.push(placement);
          pending.add(node.id);
          if (waiting.get(node.id)?.slot !== placement.slot) waiting.set(node.id, { slot: placement.slot, since: now });
          if (now - waiting.get(node.id).since < 230) continue;
        } else placed.push(placement);
        marker(node, placement, x);
        keep.add(node.id);
      }
      for (const id of waiting.keys()) if (!pending.has(id) || keep.has(id)) waiting.delete(id);
      for (const [id, button] of labels) if (!keep.has(id) && !button.hidden) button.hidden = true;
    },
    dispose() {
      controls.dispose();
      document.body.classList.remove("playing");
      hud.remove();
    },
  };
}
