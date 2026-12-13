import * as THREE from "three";
import { controls } from "./play-controls.js";
import { roomKey, providerKey, projectKey, environmentKey } from "./play-directory.js";
import { movementBudget, nomeDoRenderizador, perfilDeDesenho, watchViewport } from "./perfil.js";
import { buildAtlas, planetKey, moonKey, nearestPlanet, sector, distance } from "./flight-data.js";
import { advance, approach, dockable, flightBounds } from "./flight-pilot.js";
import { sky, createPlanets } from "./flight-sky.js";
import { createSector, createSignals, disposeTree } from "./flight-art.js";
import { createShip } from "./flight-ship.js";
import { flightHUD } from "./flight-hud.js";

export function start(canvas, host, { theme }) {
  const abort = new AbortController(), { signal } = abort;
  const profile = perfilDeDesenho({ renderizador: nomeDoRenderizador(), antialias: host.antialias });
  let light = !!host.leve, ambient = host.modo, covered = false, suspended = false, disposed = false;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !light && profile.antialias });
  const scene = new THREE.Scene(), mapCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, .05, 200);
  const pilotCamera = new THREE.PerspectiveCamera(40, 1, .2, 104);
  let camera = pilotCamera;
  const ship = createShip({ theme }), background = sky(renderer, scene, theme);
  const signals = createSignals();
  scene.add(signals.mesh);
  const sun = new THREE.DirectionalLight(0xfff2de, 2.4);
  sun.position.set(-8, 14, 5);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xafbaff, 1.7), sun, ship.root);
  const view = new THREE.Vector3(), silhouette = {};
  let atlas, bounds, selected, model, floor, planet, nearby, pilot, lastStop, lastSystem;
  let system, worlds, systemKey, worldsKey, points = [], nodes = [];
  let timer, frame = 0, last = 0, draws = 0, width, height, overview = false;
  const hud = flightHUD(canvas, { go, travel: host.travel, wake });
  const input = controls(canvas, hud, { platform: true, flight: true, interact, wake, change, home: () => chart(), blocked, signal });
  hud.setView(false);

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
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    frame = last = 0;
    input.reset();
    if (pilot) pilot.vx = pilot.vz = pilot.bank = 0;
  }
  function cover(value) { covered = value; if (value) pause(); else wake(); }
  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setDrawingBufferSize(width, height, light ? 1 : Math.min(1.5, devicePixelRatio));
    wake();
  }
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
    pause();
    host.aoSuspender(true);
  }, { signal });
  canvas.addEventListener("webglcontextrestored", () => {
    background.invalidate();
    suspended = false;
    host.aoSuspender(false);
    resize();
  }, { signal });

  function announce() {
    document.dispatchEvent(new CustomEvent("campus:nivel", { detail: {
      nivel: overview ? "campus" : "predio", rotulo: overview ? "Planet overview" : nearby?.label ?? planet?.label,
    } }));
  }
  function loadSystem(next, target) {
    planet = next;
    nodes = sector(planet, target);
    const key = JSON.stringify(nodes.map((n) => [n.id, n.kind, n.x, n.z, n.status, n.crew]));
    if (key !== systemKey) {
      disposeTree(system);
      system = createSector(nodes, theme, background.field);
      scene.add(system);
      systemKey = key;
    }
  }
  function jump(id, chosenModel) {
    const body = atlas?.bodies.get(id);
    if (!body) return false;
    const next = atlas.bodies.get(planetKey(body.environment)) ?? planet;
    selected = id;
    model = chosenModel;
    if (body.floor) floor = body.floor;
    loadSystem(next, body);
    pilot = approach(nodes.find((n) => n.id === id) ?? next, nodes);
    nearby = body;
    // Re-entering the same planet from Overview still changes the header.
    lastStop = null;
    overview = false;
    points = [];
    hud.setView(overview);
    hud.show(nearby);
    pause();
    wake();
    return true;
  }
  function go(id) {
    const place = atlas?.bodies.get(id);
    if (!place) return;
    // A host selection can itself call focar or verProvedor synchronously.
    place.arrive?.();
    if (selected !== id || overview || !place.arrive) jump(id);
    canvas.focus({ preventScroll: true });
  }
  function chart(id) {
    if (!blocked()) hud.chart(id);
  }
  function interact() {
    if (blocked() || !nearby || overview || !hud.shows(nearby)) return;
    const body = atlas.bodies.get(nearby.id);
    if (!body) return;
    if (body.kind === "planet" || body.kind === "moon") chart(body.id);
    else body.activate?.(selected === body.id ? model : null);
  }
  function change() {
    if (blocked()) return;
    overview = !overview;
    pause();
    points = [];
    hud.setView(overview);
    announce();
    wake();
  }
  function update(world, changes, nextFloor) {
    const previous = planet;
    atlas = buildAtlas(world, host);
    bounds = flightBounds(atlas.planets);
    hud.update(atlas);
    const key = JSON.stringify(atlas.planets.map((p) => [p.id, p.offline]));
    if (key !== worldsKey) {
      disposeTree(worlds);
      worlds = createPlanets(atlas.planets, theme, background.field);
      scene.add(worlds);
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
      if (target && target.environment !== current.environment) return jump(target.id, model);
      const before = nodes.find((n) => n.id === selected);
      if (current.x !== previous.x || current.z !== previous.z) {
        pilot.x += current.x - previous.x;
        pilot.z += current.z - previous.z;
      }
      loadSystem(current, target);
      const after = nodes.find((n) => n.id === selected);
      if (before && after && (after.x - current.x !== before.x - previous.x || after.z - current.z !== before.z - previous.z)) {
        pilot = approach(after, nodes);
      }
      if (selected && !target) {
        selected = null;
        nearby = null;
      } else if (target) nearby = target;
      else if (nearby) {
        const match = dockable(pilot, nodes);
        nearby = match?.id === nearby.id ? match : null;
      }
    }
    wake();
  }

  function positionCamera() {
    const ratio = width / height;
    camera = overview ? mapCamera : pilotCamera;
    const x = overview ? (bounds.right + bounds.left) / 2 : pilot.x;
    const z = overview ? (bounds.front + bounds.back) / 2 : pilot.z - 7.45;
    if (overview) {
      const span = Math.max((bounds.right - bounds.left - 24) / ratio, bounds.front - bounds.back - 23, 36);
      camera.top = span / 2;
      camera.bottom = -camera.top;
      camera.right = camera.top * ratio;
      camera.left = -camera.right;
      camera.position.set(x, 36 + span, z + 29 + span * 29 / 36);
      camera.far = 200 + span * 3;
      camera.lookAt(x, 0, z);
      camera.updateProjectionMatrix();
    } else {
      // Constant bearing keeps steering aligned to the screen. Widen the
      // vertical field on portrait devices to keep the outer lanes in view.
      camera.position.set(x, 15.8, pilot.z + 9.7);
      camera.rotation.x = -.81;
      const inset = hud.actionInset;
      camera.fov = THREE.MathUtils.clamp(Math.max(41 / ratio, 165 * inset / height), 40, 68);
    }
    camera.updateMatrixWorld();
    if (!overview) {
      // Shift the projection just enough to keep both engines above the
      // docking prompt. Picking, reticles and labels use this same camera.
      view.copy(ship.root.position).applyMatrix4(camera.matrixWorldInverse);
      const focal = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
      const bottom = height / 2 + (1.72 - view.y) * focal / -view.z;
      const offset = THREE.MathUtils.clamp(bottom + hud.actionInset - height, 0, height * .35);
      camera.setViewOffset(width, height, 0, offset, width, height);
    }
    background.position(x, z, ratio, renderer.getPixelRatio());
    const scale = camera.projectionMatrix.elements[5] * height / 2;
    let count = 0, globe;
    const visible = overview ? atlas.planets : nodes;
    for (const node of visible) {
      view.set(node.x, node.y, node.z).applyMatrix4(camera.matrixWorldInverse);
      const depth = overview ? 1 : -view.z;
      view.applyMatrix4(camera.projectionMatrix);
      if (Math.abs(view.z) > 1 || Math.abs(view.x) > 1.1 || Math.abs(view.y) > 1.1) continue;
      const screenX = (view.x + 1) * width / 2, screenY = (1 - view.y) * height / 2;
      // The planet leads the sector. Its far-side stations can otherwise
      // leave a label and a tap target on an empty patch of ocean.
      if (globe && depth > globe.depth && Math.hypot(screenX - globe.x, screenY - globe.y) < globe.r) continue;
      const point = points[count++] ??= {};
      point.node = node;
      point.x = screenX;
      point.y = screenY;
      point.depth = depth;
      point.r = node.radius * scale / depth;
      if (!overview && node.kind === "planet") globe = point;
    }
    points.length = count;
    view.copy(ship.root.position).applyMatrix4(camera.matrixWorldInverse);
    silhouette.r = 1.72 * scale / (overview ? 1 : -view.z);
    view.applyMatrix4(camera.projectionMatrix);
    silhouette.x = (view.x + 1) * width / 2;
    silhouette.y = (1 - view.y) * height / 2;
  }
  function draw(now) {
    frame = 0;
    if (!width || !height || blocked()) return;
    try {
      const command = input.sample();
      const dt = last ? Math.min(.085, (now - last) / 1000) : 1 / 60;
      const moving = !overview && advance(pilot, command, dt, nodes, bounds);
      if (moving) {
        const next = nearestPlanet(atlas.planets, pilot);
        selected = null;
        if (next !== planet) loadSystem(next);
        nearby = dockable(pilot, nodes);
      }
      const speed = Math.hypot(pilot.vx, pilot.vz);
      ship.root.position.set(pilot.x, 2.8, pilot.z);
      ship.root.rotation.y = pilot.heading;
      ship.root.scale.setScalar(overview ? 1.65 : .91);
      ship.animate({ time: now / 1000, throttle: speed / 12, turn: pilot.bank, boost: command.run && !command.jump });
      const native = light ? 1 : Math.min(1.5, devicePixelRatio);
      const density = budget(width, height, native, light, moving, last && now - last);
      if (renderer.getPixelRatio() !== density) renderer.setPixelRatio(density);
      system.visible = !overview;
      positionCamera();
      const animate = signals.update(nodes, now, !overview && ambient === "vivo" && !host.relogioManual);
      renderer.render(scene, camera);
      draws++;
      if (!overview) {
        // Reserve scarce portrait label space for docking and pending work.
        const priority = (n) => n.id === nearby?.id ? 4 : n.kind === "request" ? 3 :
          n.kind === "provider" && n.status === "active" ? 2 : n.kind === "planet" ? 1 : 0;
        points.sort((a, b) => priority(b.node) - priority(a.node));
      }
      hud.draw(points, overview ? null : nearby, speed, width, height, overview, silhouette);
      if (!overview && (lastStop !== nearby?.id || lastSystem !== planet?.id)) {
        lastStop = nearby?.id;
        lastSystem = planet?.id;
        host.onApproach?.(nearby);
        announce();
      }
      last = moving ? now : 0;
      clearTimeout(timer);
      if (moving) wake();
      else if (animate) timer = setTimeout(wake, light || profile.software ? 250 : 1000 / 12);
    } catch (error) { host.aoErro(error); }
  }
  function pick(event) {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left, y = event.clientY - rect.top;
    return points.filter((p) => Math.hypot(p.x - x, p.y - y) < Math.max(20, p.r))
      .sort((a, b) => a.r - b.r)[0];
  }
  canvas.addEventListener("pointermove", (event) => {
    if (event.pointerType === "mouse") canvas.toggleAttribute("data-sobre-sinal", !!pick(event));
  }, { signal });
  canvas.addEventListener("click", (event) => {
    if (blocked()) return;
    const hit = pick(event);
    if (hit) go(hit.node.id);
  }, { signal });

  return {
    mostrar: update, focar: (id) => jump(roomKey(id)), find: () => hud.chart(),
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
    cobrir: cover, definirLeve(value) { light = value; resize(); },
    definirMovimento(value) { ambient = value; wake(); }, leve: () => light,
    medidas: () => ({
      mode: "flight", theme, ambient, pilot: { ...pilot }, planetCount: atlas?.planets.length ?? 0,
      ship: { ...silhouette },
      overview, nearby: nearby?.id, coberta: covered, suspended, draws, calls: renderer.info.render.calls,
      pulses: signals.mesh.count, route: nodes.map((n) => n.id),
    }),
    fechar() {
      disposed = true;
      pause();
      abort.abort();
      observer.disconnect();
      unwatch();
      canvas.removeAttribute("data-sobre-sinal");
      hud.dispose();
      background.dispose();
      disposeTree(scene);
      renderer.dispose();
    },
  };
}
