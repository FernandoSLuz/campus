import * as THREE from "three";
import { starMap } from "./star-map.js";
import { createRendering } from "./rendering.js";
import { controls } from "./play-controls.js";
import { roomKey, providerKey, projectKey, environmentKey } from "./play-directory.js";
import { pixelDensity, movementBudget, nomeDoRenderizador, perfilDeDesenho, watchViewport } from "./perfil.js";
import { buildAtlas, planetKey, moonKey, nearestPlanet, orbitalScene, inPlanetShadow, bearingTo } from "./flight-data.js";
import { advance, approach, chaseLift, dockable, flightBounds, upcomingDock } from "./flight-pilot.js";
import { sky, createPlanets, createJumpLanes, SUN_DIR } from "./flight-sky.js";
import { createSector, createSignals, disposeTree, updateSectorStatus } from "./flight-art.js";
import { createShip } from "./flight-ship.js";
import { createCockpit } from "./flight-cockpit.js";
import { flightHUD } from "./flight-hud.js";

const clamp = THREE.MathUtils.clamp;

export function start(canvas, host, { theme }) {
  const abort = new AbortController(), { signal } = abort;
  const params = new URLSearchParams(location.search);
  const profile = perfilDeDesenho({ renderizador: nomeDoRenderizador(), antialias: host.antialias });
  let light = !!host.leve, ambient = host.modo, covered = false, suspended = false, disposed = false;
  let cockpitMode = params.get("camera") === "cockpit";

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !light && profile.antialias, powerPreference: "high-performance" });

  const scene = new THREE.Scene();
  const mapCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.05, 420);
  const pilotCamera = new THREE.PerspectiveCamera(56, 1, 0.12, 420);
  let camera = pilotCamera;

  const timeUniform = { value: 0 };
  let lastEffectFrame = 0;
  const ship = createShip({ theme });
  const cockpit = createCockpit({ theme });
  cockpit.root.visible = false;
  const background = sky(renderer, scene, theme);
  let signals = createSignals();
  scene.add(signals.mesh, ship.root, cockpit.root);

  // Solar key light and a cool rim on the night side.
  const sun = new THREE.DirectionalLight(theme === "studio" ? 0xffe4c4 : 0xeef5ff, 2.5);
  sun.position.copy(SUN_DIR).multiplyScalar(40);
  const rim = new THREE.DirectionalLight(theme === "studio" ? 0xff9d5c : 0x4cc7ff, 0.85);
  rim.position.copy(SUN_DIR).multiplyScalar(-25);
  scene.add(new THREE.HemisphereLight(0xd2e4ff, 0x162244, 0.88), sun, rim);

  const rendering = createRendering(renderer,scene,{ theme, mode: "flight", sun, profile, subject: ship.root.children[0] });

  const forecast = new THREE.Vector3();
  const arm = new THREE.Vector3(), axis = new THREE.Vector3(), swivel = new THREE.Quaternion();
  const view = new THREE.Vector3(), velocityVec = new THREE.Vector3(), lookTarget = new THREE.Vector3(), silhouette = {};
  let atlas, bounds, selected, model, floor, planet, nearby, pilot, lastStop, lastSystem;
  let system, worlds, lanes, orbits, worldsKey, points = [], nodes = [], orbitBuilds = 0;
  let timer, frame = 0, last = 0, draws = 0, width = 0, height = 0, overview = false;
  let aimX = 0, aimY = 0, smoothFov = 56, smoothChaseLag = 0;
  let boomLift = 0, boostTravel = 0, cameraSettling = false;

  const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  const chartView = starMap(canvas,{active:()=>overview && !blocked(),wake,signal,
    animate:()=>ambient !== "parado" && !host.relogioManual && !reduced?.matches});
  function steerTo(id) {
    if (overview && chartView.target(points.find(p=>p.node.id===id),width,height)) return;
    go(id);
  }
  const hud = flightHUD(canvas, { go:steerTo, travel: host.travel, wake, zoom:chartView.zoom });
  const input = controls(canvas, hud, {
    platform: true,
    flight: true,
    pointerLock: true,
    canLock: () => !overview,
    onLockedClick: interact,
    toggleSecondary: toggleCockpit,
    onRoll: triggerRoll,
    look: steerAim,
    interact,
    wake,
    change,
    home: () => chart(),
    blocked,
    signal,
  });
  hud.setView(false);
  hud.setCameraMode(cockpitMode);

  let offscreen = false;
  const budget = movementBudget(profile.software);
  function blocked() {
    return disposed || suspended || covered || offscreen || document.hidden || !!document.querySelector("dialog[open]") ||
      (document.getElementById("ajustes").hasAttribute("popover") && document.getElementById("ajustes").matches(":popover-open"));
  }
  function wake() {
    if (atlas && !frame && !blocked()) frame = requestAnimationFrame(draw);
  }
  function pause() {
    chartView.stop();
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    frame = last = lastEffectFrame = 0;
    input.reset();
    if (pilot) pilot.vx = pilot.vy = pilot.vz = pilot.bank = 0;
  }
  function cover(value) {
    covered = value;
    if (value) {
      input.releaseLock();
      pause();
    } else wake();
  }
  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setDrawingBufferSize(width, height, pixelDensity(width, height, devicePixelRatio, light));
    wake();
  }
  canvas.addEventListener("campus:resolution", resize, { signal });
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  const unwatch = watchViewport(canvas, (hidden) => {
    offscreen = hidden;
    if (hidden) pause();
    else wake();
  });
  resize();
  document.addEventListener("visibilitychange", () => document.hidden ? pause() : wake(), { signal });
  document.getElementById("ajustes").addEventListener("toggle", () => blocked() ? pause() : wake(), { signal });
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    suspended = true;
    input.releaseLock();
    pause();
    host.aoSuspender(true);
  }, { signal });
  canvas.addEventListener("webglcontextrestored", () => {
    rendering.restore();
    background.invalidate();
    cockpit.invalidate();
    suspended = false;
    host.aoSuspender(false);
    resize();
  }, { signal });

  function steerAim(dx, dy, meta) {
    if (overview || !pilot) return;
    const scale = meta?.locked ? 1.15 : 0.85;
    // A Three.js rotation around +Y turns the nose to the left.
    pilot.heading -= dx * scale;
    pilot.pitch = clamp((pilot.pitch ?? 0) + dy * scale * 0.72, -0.58, 0.58);
    // Responsive reticle deflection that eases back cleanly toward center
    aimX = clamp(aimX + dx * 2.1, -1, 1);
    aimY = clamp(aimY - dy * 2.1, -1, 1);
    wake();
  }

  function triggerRoll(dir) {
    if (overview || !pilot || pilot.roll > 0.1) return;
    pilot.roll = 1;
    pilot.rollDir = dir;
    wake();
  }

  function toggleCockpit() {
    if (overview || blocked()) return;
    cockpitMode = !cockpitMode;
    const url = new URL(location.href);
    if (cockpitMode) url.searchParams.set("camera", "cockpit");
    else url.searchParams.delete("camera");
    history.replaceState(history.state, "", url);
    cockpit.invalidate();
    hud.setCameraMode(cockpitMode);
    wake();
  }

  function announce() {
    document.dispatchEvent(new CustomEvent("campus:nivel", { detail: {
      nivel: overview ? "campus" : "predio",
      rotulo: overview ? "Star map" : nearby?.label ?? planet?.label,
    } }));
  }

  function enterSystem(next) {
    planet = next;
    nodes = orbits.systems.get(planet?.id) ?? [];
    cockpit.invalidate();
  }

  function loadSystem(next, target) {
    const nextOrbits = orbitalScene(atlas, target);
    if (nextOrbits.key !== orbits?.key) {
      const replacement = createSector(nextOrbits.bodies, theme, background.field);
      disposeTree(system);
      system = replacement;
      scene.add(system);
      rendering.prepare(system);
      rendering.invalidate();
      orbitBuilds++;
      const stations = nextOrbits.bodies.filter((n) => n.kind === "provider").length;
      if (stations > signals.capacity) {
        disposeTree(signals.mesh);
        signals = createSignals(stations);
        scene.add(signals.mesh);
      }
    } else updateSectorStatus(system, nextOrbits.bodies);
    orbits = nextOrbits;
    signals.prune(orbits.bodies);
    enterSystem(next);
  }

  function jump(id, chosenModel) {
    rendering.invalidate();
    const body = atlas?.bodies.get(id);
    if (!body) return false;
    const next = atlas.bodies.get(planetKey(body.environment)) ?? planet;
    selected = id;
    model = chosenModel;
    if (body.floor) floor = body.floor;
    loadSystem(next, body);
    pilot = approach(nodes.find((n) => n.id === id) ?? next, nodes);
    aimX = aimY = 0;
    nearby = body;
    lastStop = null;
    overview = false;
    points = [];
    hud.setView(overview);
    hud.setCameraMode(cockpitMode);
    hud.show(nearby);
    cockpit.invalidate();
    pause();
    wake();
    return true;
  }

  function go(id) {
    const place = atlas?.bodies.get(id);
    if (!place) return;
    place.arrive?.();
    if (selected !== id || overview || !place.arrive) jump(id);
    canvas.focus({ preventScroll: true });
  }

  function chart(id) {
    if (blocked()) return;
    input.releaseLock();
    hud.chart(id);
  }

  function interact() {
    if (blocked() || !nearby || overview || !hud.shows(nearby)) return;
    const body = atlas.bodies.get(nearby.id);
    if (!body) return;
    input.releaseLock();
    if (body.kind === "planet" || body.kind === "moon") chart(body.id);
    else body.activate?.(selected === body.id ? model : null);
  }

  function change() {
    if (blocked()) return;
    overview = !overview;
    chartView.reset();
    rendering.invalidate();
    if (overview) input.releaseLock();
    pause();
    points = [];
    hud.setView(overview);
    announce();
    wake();
  }

  function update(world, changes, nextFloor) {
    const previous = planet;
    const previousTarget = atlas?.bodies.get(selected);
    atlas = buildAtlas(world, host);
    bounds = flightBounds(atlas.planets);
    hud.update(atlas);
    const key = JSON.stringify(atlas.planets.map((p) => [p.id, p.offline]));
    if (key !== worldsKey) {
      disposeTree(worlds);
      disposeTree(lanes);
      worlds = createPlanets(atlas.planets, theme, background.field, timeUniform);
      lanes = createJumpLanes(atlas.planets, theme);
      scene.add(worlds, lanes);
      rendering.prepare(worlds);
      rendering.prepare(lanes);
      worldsKey = key;
    }
    const next = atlas.bodies.get(moonKey(nextFloor));
    const changed = floor !== nextFloor && !changes?.length;
    floor = nextFloor;
    const current = atlas.bodies.get(previous?.id);
    if (!pilot || !current) {
      const start = atlas.bodies.get(planetKey(next?.environment ?? atlas.home)) ?? atlas.planets[0];
      if (start) return jump(start.id);
      pilot = approach(null, []);
      selected = nearby = null;
      loadSystem(null);
    } else if (changed && next) {
      return jump(next.id);
    } else {
      const target = atlas.bodies.get(selected);
      // Crossing a system boundary is a pilot decision. A new snapshot must
      // never warp the ship back to a destination in the previous system.
      if (target && previousTarget && nearby?.id === selected && target.environment !== previousTarget.environment) return jump(target.id, model);
      const before = nodes.find((n) => n.id === selected);
      if (current.x !== previous.x || current.z !== previous.z) {
        pilot.x += current.x - previous.x;
        pilot.z += current.z - previous.z;
      }
      loadSystem(current, target);
      const after = nodes.find((n) => n.id === selected);
      if (before && after && nearby?.id === selected && (after.x - current.x !== before.x - previous.x || after.z - current.z !== before.z - previous.z)) {
        pilot = approach(after, nodes);
      }
      if (selected && !target) {
        selected = null;
        nearby = null;
      } else if (target && nearby?.id === target.id) nearby = target;
      else if (nearby) {
        const match = dockable(pilot, nodes);
        nearby = match?.id === nearby.id ? match : null;
      }
    }
    cockpit.invalidate();
    wake();
  }

  function positionCamera(boost, dt, frameDelta) {
    const ratio = width / height;
    camera = overview ? mapCamera : pilotCamera;
    forecast.copy(camera.position);
    cameraSettling = false;
    if (overview || cockpitMode) boomLift = boostTravel = 0;
    const forwardX = -Math.sin(pilot.heading);
    const forwardZ = -Math.cos(pilot.heading);
    const rightX = Math.cos(pilot.heading);
    const rightZ = -Math.sin(pilot.heading);

    if (overview) {
      const fit = Math.max((bounds.right-bounds.left-24)/ratio,bounds.front-bounds.back-23,36);
      const view = chartView.pose;
      const cx = (bounds.right + bounds.left)/2 + view.x*fit*ratio;
      const cz = (bounds.front + bounds.back)/2 + view.y*fit*Math.hypot(36,29)/36;
      const span = fit*view.span;
      cameraSettling = chartView.moving;
      camera.top = span / 2;
      camera.bottom = -camera.top;
      camera.right = camera.top * ratio;
      camera.left = -camera.right;
      camera.position.set(cx, 36 + span, cz + 29 + span * 29 / 36);
      camera.far = 260 + span * 3;
      camera.lookAt(cx, 0, cz);
      camera.updateProjectionMatrix();
    } else if (cockpitMode) {
      // Pilot eye position above the nose.
      const targetFov = clamp(Math.max(58, 46 / ratio) + (boost ? 7 : 0), 54, 78);
      smoothFov += (targetFov - smoothFov) * Math.min(1, dt * 8);
      camera.aspect = ratio;
      camera.fov = smoothFov;
      camera.clearViewOffset();
      camera.updateProjectionMatrix();

      camera.position.set(
        pilot.x + forwardX * 0.4,
        pilot.y + 0.45,
        pilot.z + forwardZ * 0.4,
      );
      lookTarget.set(
        pilot.x + forwardX * 24,
        pilot.y + 0.45 + Math.tan(pilot.pitch - .052) * 23.6,
        pilot.z + forwardZ * 24,
      );
      camera.lookAt(lookTarget);
      // Apply subtle cockpit roll tilt on turns & barrel rolls
      const rollZ = -pilot.bank * 0.14 + (pilot.roll > 0 ? (1 - pilot.roll) * Math.PI * 2 * pilot.rollDir : 0);
      camera.rotateZ(rollZ);
    } else {
      // Keep the whole ship visible above the action prompt.
      const inset = hud.actionInset;
      const baseFov = clamp(Math.max(54, 43 / ratio, 145 * inset / height), 50, 74);
      const targetFov = baseFov + (boost ? 9.5 : 0);
      smoothFov += (targetFov - smoothFov) * Math.min(1, dt * 7);
      camera.aspect = ratio;
      camera.fov = smoothFov;
      camera.clearViewOffset();
      camera.updateProjectionMatrix();

      smoothChaseLag += (pilot.bank * 0.85 - smoothChaseLag) * Math.min(1, dt * 6);
      const extension = boost ? .95 : 0;
      // Keep the ship at a continuous apparent size through a boost tap.
      const follow = last ? 1 - Math.exp(-frameDelta * 11) : 1;
      boostTravel += (extension - boostTravel) * follow;
      const distBack = (ratio < .8 ? 7.6 : 6.4) + boostTravel;
      const liftUp = ratio < 0.8 ? 2.75 : 2.38;

      camera.position.set(
        pilot.x - forwardX * distBack - rightX * smoothChaseLag,
        pilot.y + liftUp - Math.sin(pilot.pitch) * 1.4,
        pilot.z - forwardZ * distBack - rightZ * smoothChaseLag,
      );
      lookTarget.set(
        pilot.x + forwardX * 16 + rightX * (aimX * 1.9),
        pilot.y + 0.35 + Math.sin(pilot.pitch) * 14 - aimY * 1.4,
        pilot.z + forwardZ * 16 + rightZ * (aimX * 1.9),
      );
      camera.lookAt(lookTarget);
      camera.rotateZ(-pilot.bank * 0.06);
      // Rotate eye and orientation together about the ship. Its framing
      // and size stay fixed even when the boom clears a planet behind it.
      arm.copy(camera.position).sub(ship.root.position);
      const lift = chaseLift(pilot, arm, nodes);
      // Clear the near limb immediately. Ease down after crossing the
      // tangent so distant planets and their labels follow a smooth arc.
      boomLift = Math.max(lift, boomLift + (lift - boomLift) * follow);
      cameraSettling = boomLift - lift > .001 || Math.abs(extension - boostTravel) > .005;
      if (boomLift > 0) {
        swivel.setFromAxisAngle(axis.set(-arm.z, 0, arm.x).normalize(), boomLift);
        camera.position.copy(arm.applyQuaternion(swivel)).add(ship.root.position);
        camera.quaternion.premultiply(swivel);
      }
    }

    camera.updateMatrixWorld();
    if (!overview && !cockpitMode) {
      // Keep the fighter silhouette cleanly above the docking action bar on short screens
      view.copy(ship.root.position).applyMatrix4(camera.matrixWorldInverse);
      if (view.z < -0.5) {
        const focal = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
        const bottom = height / 2 + (1.15 - view.y) * focal / -view.z;
        const offset = clamp(bottom + hud.actionInset - height, 0, height * 0.34);
        if (offset > 0.5) camera.setViewOffset(width, height, 0, offset, width, height);
      }
    }

    velocityVec.set(pilot.vx, pilot.vy ?? 0, pilot.vz);
    background.position(camera.position, velocityVec, boost, timeUniform.value, overview);

    const scale = camera.projectionMatrix.elements[5] * height / 2;
    let count = 0;
    const span = chartView.pose.span;
    const visible = overview && span>.72 ? atlas.planets : orbits.bodies;
    // The chase camera swings around a stationary pilot. Use its actual
    // displacement to anticipate occultation, ignoring cuts and warp jumps.
    forecast.subVectors(camera.position, forecast);
    if (last && frameDelta > .001 && forecast.lengthSq() < (frameDelta * 64) ** 2) forecast.divideScalar(frameDelta);
    else forecast.set(pilot.vx, pilot.vy, pilot.vz);
    forecast.multiplyScalar(.24).add(camera.position);
    for (const node of visible) {
      if (overview && node.kind !== "planet" && (node.kind==="moon" ? span>.72 :
          node.kind==="provider" ? span>.48 : span>.32)) continue;
      view.set(node.x, node.y, node.z).applyMatrix4(camera.matrixWorldInverse);
      const depth = overview ? 1 : -view.z;
      if (!overview && depth <= 0.35) continue;
      view.applyMatrix4(camera.projectionMatrix);
      if (Math.abs(view.z) > 1) continue;
      const screenX = (view.x + 1) * width / 2, screenY = (1 - view.y) * height / 2;
      const radius = node.radius * scale / depth;
      // A nearby world's limb can cover the windscreen while its centre
      // is outside. Clip the projected disc, keeping the true centre for picking.
      if (!overview && node.kind === "planet") {
        const dx = Math.max(0, -screenX, screenX - width), dy = Math.max(0, -screenY, screenY - height);
        if (dx * dx + dy * dy > radius * radius) continue;
      } else if (Math.abs(view.x) > 1.08 || Math.abs(view.y) > 1.08) continue;
      const held = hud.hasLabel(node.id);
      if (!overview && inPlanetShadow(camera.position, node, atlas.planets, held ? 0 : .12)) continue;
      const point = points[count++] ??= {};
      point.approachingLimb = !overview && !held && node.kind !== "planet" &&
        inPlanetShadow(forecast, node, atlas.planets, .12);
      point.node = node;
      point.x = screenX;
      point.y = screenY;
      point.depth = depth;
      point.r = radius;
    }
    points.length = count;

    if (!overview && !cockpitMode) {
      view.copy(ship.root.position).applyMatrix4(camera.matrixWorldInverse);
      const dShip = Math.max(0.5, -view.z);
      silhouette.r = 1.15 * scale / dShip;
      view.applyMatrix4(camera.projectionMatrix);
      silhouette.x = (view.x + 1) * width / 2;
      silhouette.y = (1 - view.y) * height / 2;
    } else {
      silhouette.r = 0;
      silhouette.x = -999;
      silhouette.y = -999;
    }
  }

  function draw(now) {
    frame = 0;
    if (!width || !height || blocked()) return;
    try {
      const arrived = overview && chartView.step(now);
      if (arrived) go(arrived);
      const command = input.sample();
      command.aimX = aimX;
      const dt = last ? Math.min(0.085, (now - last) / 1000) : 1 / 60;
      const moving = !overview && advance(pilot, command, dt, nodes, bounds);
      // Keep off/paused frames identical across an event, DPR change or
      // context restore. Resume without fast-forwarding through hidden time.
      const ambientMotion = !overview && ambient === "vivo" && !host.relogioManual;
      if (ambientMotion || moving) {
        if (lastEffectFrame) timeUniform.value += Math.min(.25, (now - lastEffectFrame) * .001);
        lastEffectFrame = now;
      } else lastEffectFrame = 0;
      // Ease aim reticle smoothly back toward neutral boresight
      if (Math.abs(aimX) > 0.005 || Math.abs(aimY) > 0.005) {
        const decay = Math.exp(-3.4 * dt);
        aimX *= decay;
        aimY *= decay;
      } else {
        aimX = aimY = 0;
      }

      if (moving || (command.jump && !nearby)) {
        const next = nearestPlanet(atlas.planets, pilot);
        if (next !== planet) enterSystem(next);
        // A chart lock survives flight. Docking always requires physical proximity.
        nearby = dockable(pilot, nodes, nearby?.id);
      }

      const speed = Math.hypot(pilot.vx, pilot.vz);
      const boosting = command.run && !command.jump && speed > 1.5;
      const rollAngle = pilot.roll > 0 ? (1 - pilot.roll) * Math.PI * 2 * (pilot.rollDir || 1) : 0;

      ship.root.visible = !cockpitMode || overview;
      ship.root.position.set(pilot.x, overview ? 2.8 : pilot.y, pilot.z);
      ship.root.rotation.y = pilot.heading;
      ship.root.scale.setScalar(overview ? 1.65 : 0.92);
      ship.animate({
        time: timeUniform.value, dt: moving ? dt : 1,
        throttle: speed / 12,
        turn: pilot.bank,
        pitch: pilot.pitch,
        boost: boosting,
        rollAngle,
      });

      const native = pixelDensity(width, height, devicePixelRatio, light);
      const density = budget(width, height, native, light, moving || overview && chartView.moving, last && now - last);
      if (renderer.getPixelRatio() !== density) {
        renderer.setDrawingBufferSize(width, height, density);
      }

      system.visible = true;
      if (lanes) lanes.visible = overview;
      // A still scene may have only one frame. Finish the lens adjustment
      // immediately instead of creeping toward its target on each refresh.
      positionCamera(boosting, moving ? dt : 1, dt);

      const flyingInCockpit = cockpit.root.visible && moving;
      cockpit.root.visible = cockpitMode && !overview;
      if (cockpit.root.visible) {
        cockpit.update({
          camera, width, pilot, planet, nearby, nodes, speed, boost: boosting, rollAngle, aimX, aimY,
          now: timeUniform.value * 1000, dt: flyingInCockpit ? dt : 0,
        });
      }

      const animate = signals.update(orbits.bodies, now, ambientMotion && !overview);
      rendering.render(camera, { now, moving: moving || cameraSettling || !!aimX || !!aimY, light, cockpit: cockpit.root.visible, motion: ambient });
      draws++;

      if (!overview) {
        // Keep readable contacts while a new moon is still small. Distance
        // and apparent size vary continuously across the boundary.
        for (const p of points) {
          const n = p.node;
          const priority = n.id === nearby?.id ? 10 : n.kind === "request" ? 4 :
            n.kind === "provider" && n.status === "active" ? 3 : n.kind === "planet" ? (p.r > 22 ? 7 : 2) : 0;
          // Resolve capacity in favour of a contact already being read.
          // The moving pilot can still bring a planet or a dock into focus.
          const retained = hud.hasLabel(n.id) ? 20 : 0;
          p.rank = priority + (n.kind === "planet" || n.id === nearby?.id ? 32 : 0) + retained + Math.min(p.r * .06, 3) - p.depth * .083;
        }
        points.sort((a, b) => b.rank - a.rank || a.depth - b.depth);
      }
      if (overview && chartView.pose.span<=.72) {
        // Give one station a chance at a legible slot before filling the
        // chart with moon labels. Keep waiting projects ahead of idle ones.
        const priority = {planet:7,request:6,provider:4,moon:2,room:1,archive:0};
        const rank = p => p.node.kind==="moon" && p.node.stats?.requests ? 5 : priority[p.node.kind];
        points.sort((a,b)=>rank(b)-rank(a) || b.r-a.r);
      }
      const target = !overview && atlas.bodies.get(selected);
      const location = target && (orbits.byId.get(selected) ?? atlas.bodies.get(planetKey(target.environment)));
      const keepAnimating = moving || cameraSettling || aimX !== 0 || aimY !== 0;
      hud.draw(points, overview ? null : nearby, speed, width, height, overview, silhouette, aimX, aimY,
        target, location && bearingTo(pilot, location), keepAnimating, now, moving && upcomingDock(pilot, nodes));

      if (!overview && (lastStop !== nearby?.id || lastSystem !== planet?.id)) {
        lastStop = nearby?.id;
        lastSystem = planet?.id;
        host.onApproach?.(nearby);
        announce();
      }
      last = keepAnimating ? now : 0;
      clearTimeout(timer);
      if (keepAnimating) wake();
      else if (animate) timer = setTimeout(wake, light || profile.software ? 250 : 1000 / 12);
    } catch (error) { host.aoErro(error); }
  }

  function pick(event) {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left, y = event.clientY - rect.top;
    return points.filter((p) => Math.hypot(p.x - x, p.y - y) < Math.max(20, Math.min(p.r, 120)))
      .sort((a, b) => a.r - b.r)[0];
  }
  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerType === "mouse" && !input.locked) canvas.toggleAttribute("data-sobre-sinal", !!pick(event));
  }, { signal });
  canvas.addEventListener("click", (event) => {
    if (blocked() || input.locked || (overview && chartView.consumed)) return;
    const hit = pick(event);
    if (hit) steerTo(hit.node.id);
  }, { signal });

  return {
    mostrar: update,
    focar: (id) => jump(roomKey(id)),
    find: () => hud.chart(),
    abrirTela(id) { if (!jump(roomKey(id))) return false; host.aoAbrirTela(id); return true; },
    verProvedor: (id, model) => jump(providerKey(id), model),
    destination() {
      if (overview) return "overview";
      if (nearby?.kind === "moon") return projectKey(nearby.floor);
      if (nearby && nearby.kind !== "planet") return nearby.id;
      return planet ? environmentKey(planet.environment) : null;
    },
    nivel() {
      if (overview) return { nivel: "campus", campus: true };
      const focus = atlas?.bodies.get(selected) ?? nearby;
      if (planet && !["room", "request", "provider"].includes(focus?.kind)) {
        return { nivel: "predio", campus: true, predio: planet.environment, foco: { nivel: "campus" },
          mapUsage: planet.environment, project: focus?.floor };
      }
      return { nivel: "andar", campus: false };
    },
    irPara({ nivel, id, project, stop }) {
      if (nivel === "campus") { if (!overview) change(); return true; }
      return jump(stop ?? (project ? moonKey(project) : planetKey(id)));
    },
    cobrir: cover,
    definirLeve(value) { light = value; resize(); },
    definirMovimento(value) { ambient = value; wake(); },
    leve: () => light,
    medidas: () => ({
      mode: "flight", theme, ambient, pilot: { ...pilot }, planetCount: atlas?.planets.length ?? 0,
      ship: { ...silhouette }, eye: camera.position.toArray(), fov: pilotCamera.fov, effectTime: timeUniform.value,
      overview, chart: { ...chartView.pose, moving:chartView.moving }, cockpit: cockpitMode, bloom: rendering.effects.passes > 0, pointerLocked: input.locked,
      selected, nearby: nearby?.id, coberta: covered, suspended, draws, calls: rendering.effects.totalCalls, effects: { ...rendering.effects },
      pulses: signals.mesh.count, route: nodes.map((n) => n.id),
      projected: points.map((p) => p.node.id), orbitBuilds, systemId: planet?.id, orbitSize: orbits?.bodies.length ?? 0,
      systemCount: orbits?.systems.size ?? 0, pixelRatio: renderer.getPixelRatio(),
    }),
    fechar() {
      disposed = true;
      input.releaseLock();
      pause();
      abort.abort();
      observer.disconnect();
      unwatch();
      hud.dispose();
      rendering.dispose();
      background.dispose();
      cockpit.dispose();
      disposeTree(ship.root);
      disposeTree(system);
      disposeTree(worlds);
      disposeTree(lanes);
      disposeTree(signals.mesh);
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
