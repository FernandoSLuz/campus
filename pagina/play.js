import * as THREE from "three";
import { createSteam } from "./steam.js";
import { movementBudget, nomeDoRenderizador, perfilDeDesenho, watchViewport } from "./perfil.js";
import { createAvatar } from "./play-avatar.js";
import { controls } from "./play-controls.js";
import { createHUD } from "./play-hud.js";
import { createPlayer, stepPlayer, cameraDistance } from "./play-physics.js";
import { routeFor, keepPositions } from "./play-route.js";
import { applyStudioLighting } from "./play-world-art.js";

function release(root) {
  root?.traverse((part) => {
    part.geometry?.dispose();
    const mats = Array.isArray(part.material) ? part.material : [part.material];
    for (const mat of mats) {
      mat?.map?.dispose?.();
      mat?.dispose?.();
    }
  });
  root?.removeFromParent();
}

const clamp = THREE.MathUtils.clamp;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const point = new THREE.Vector3();
const direction = new THREE.Vector3();

export function createGame(canvas, host, { theme, mode, build }) {
  const platform = mode === "platform", orbital = theme === "orbital";
  const params = new URLSearchParams(location.search);
  let first = !platform && params.get("camera") === "first";
  let side = platform && params.get("dimension") !== "3d";
  let light = !!host.leve, ambient = host.modo, covered = false, suspended = false, disposed = false;
  const profile = perfilDeDesenho({ renderizador: nomeDoRenderizador(), antialias: host.antialias });
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !light && profile.antialias, alpha: false });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(orbital ? 0x0b1228 : 0xb8dff2);
  scene.fog = new THREE.FogExp2(orbital ? 0x0d1530 : 0xcce3ef, orbital ? 0.0085 : 0.0095);

  let studioEnv = applyStudioLighting(renderer, scene, theme, { light });

  // Architectural three-point lighting: sunlit key + sky/ground hemisphere + warm interior bounce
  const sun = new THREE.DirectionalLight(orbital ? 0xddeeff : 0xfff2dc, orbital ? 2.15 : 2.35);
  sun.position.set(12, 18, 10);
  const fill = new THREE.DirectionalLight(orbital ? 0x62c4f5 : 0xffe2be, orbital ? 0.72 : 0.65);
  fill.position.set(-10, 8, -9);
  scene.add(new THREE.HemisphereLight(orbital ? 0xa9c8ff : 0xf2f8ff, orbital ? 0x1d2948 : 0xb8a38c, orbital ? 1.05 : 1.15), sun, fill);

  const avatar = createAvatar({ theme });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.08), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `varying vec2 contact;
      void main(){contact=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 contact;
      void main(){
        float r=dot(contact,contact);
        gl_FragColor=vec4(.06,.08,.16,.44*exp(-4.*r)*(1.-smoothstep(.7,1.,r)));
      }`,
  }));
  shadow.rotation.x = -Math.PI / 2;
  const steam = createSteam(9);
  scene.add(avatar.root, shadow, steam.mesh);

  let timer, nativeRatio, runningVents = [];
  const perspective = new THREE.PerspectiveCamera(56, 1, .06, 180);
  const flat = new THREE.OrthographicCamera(-8, 8, 5, -5, .05, 180);
  let width = 0, height = 0, frame = 0, lastTime = 0, elapsed = 0, draws = 0;
  let layout, route = [], directory, floor, geometryKey, routeKey, model, player, nearby, checkpoint = 0;
  let pitch = 0, respawns = 0, currentEnvironment, lastStop, smoothCamY = 1.4, cameraSettling = false;
  const abort = new AbortController(), { signal } = abort;
  const hud = createHUD(canvas, { platform, wake, go });
  const input = controls(canvas, hud, {
    platform,
    pointerLock: !platform,
    wake,
    look,
    interact,
    change,
    home,
    blocked,
    signal,
  });
  hud.setView(first, side);

  let offscreen = false;
  const budget = movementBudget(profile.software);
  function blocked() {
    return disposed || suspended || covered || offscreen || document.hidden || !!document.querySelector("dialog[open]") ||
      (document.getElementById("ajustes").hasAttribute("popover") && document.getElementById("ajustes").matches(":popover-open"));
  }
  function wake() {
    if (!frame && layout && !blocked()) frame = requestAnimationFrame(draw);
  }
  function pause() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    frame = lastTime = 0;
    input.reset();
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
    nativeRatio = light ? 1 : Math.min(1.5, devicePixelRatio);
    renderer.setDrawingBufferSize(width, height, nativeRatio);
    perspective.aspect = width / height;
    perspective.fov = platform ? clamp(46 / perspective.aspect, 45, 55) : width < height ? 72 : 58;
    perspective.updateProjectionMatrix();
    const half = clamp(6.1 / perspective.aspect, 4.25, 5.65);
    flat.top = half;
    flat.bottom = -half;
    flat.right = half * perspective.aspect;
    flat.left = -flat.right;
    flat.updateProjectionMatrix();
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
    input.releaseLock();
    pause();
    host.aoSuspender(true);
  }, { signal });
  canvas.addEventListener("webglcontextrestored", () => {
    suspended = false;
    studioEnv?.dispose();
    studioEnv = applyStudioLighting(renderer, scene, theme, { light });
    host.aoSuspender(false);
    resize();
  }, { signal });

  function arrive(index, spawn = false) {
    checkpoint = index;
    player = createPlayer(spawn ? layout.spawn : layout.anchors[index]);
    player.grounded = true;
    if (spawn && first) player.yaw = 0;
    pitch = 0;
    smoothCamY = player.y * .84 + 1.18 + (platform ? 1.12 * (1 - THREE.MathUtils.smoothstep(player.x, .2, 3.4)) : 0);
    avatar.root.rotation.y = platform ? Math.PI / 2 : Math.PI - player.yaw;
    input.reset();
    lastTime = 0;
    nearby = route[index];
    hud.show(nearby);
    wake();
  }
  function home() { if (layout) arrive(0, true); }
  function find() {
    const kiosk = route[0];
    if (!kiosk) return;
    input.releaseLock();
    host.travel.open({ owner: "character", title: "Fast travel", go,
      from: `${kiosk.label} · ${kiosk.caption}`, prompt: "Choose a stop, then interact when you arrive.",
      places: directory.destinations ?? directory.places });
  }
  function go(id) {
    const place = (directory.destinations ?? directory.places).get(id);
    if (!place) return;
    if (place.arrive) place.arrive();
    // Remember shared services too. A later live update must not restore
    // a previous project's archive after travelling to the global archive.
    else if (host.selectStop) host.selectStop(id);
    else update(directory, place.floor ?? floor, id, true);
    canvas.focus({ preventScroll: true });
  }
  function update(next, nextFloor, target, travel = false, chosenModel, environment = next.floors.get(nextFloor)?.environment) {
    const changed = nextFloor !== floor || environment !== currentEnvironment;
    currentEnvironment = environment;
    directory = next;
    floor = nextFloor;
    if (travel || changed) model = chosenModel == null ? null : { id: target, value: chosenModel };
    const previous = route[checkpoint]?.id;
    const nextRoute = routeFor(directory, floor, target, theme, environment);
    route = changed ? nextRoute : keepPositions(route, nextRoute);
    if (host.travel.active === "character") {
      host.travel.update(directory.destinations ?? directory.places, { from: `${route[0].label} · ${route[0].caption}` });
    }
    const campus = directory.campus ? {
      ...directory.campus,
      currentEnvironment,
      currentFloor: floor,
      currentFloorLabel: directory.floors.get(floor)?.label ?? directory.environments?.get(currentEnvironment) ?? null,
    } : null;
    // Rack gauges are repainted in place. Include IDs even for same-named
    // destinations so replacements never inherit another provider's panel.
    const shape = JSON.stringify([
      side,
      currentEnvironment,
      floor,
      route.map((p) => [p.id, p.kind, p.label, p.status]),
      (campus?.environments ?? []).map((e) => [e.id, e.label, e.offline, e.alarm, e.floorCount, e.threadCount,
        e.id === currentEnvironment ? e.floors.map((f) => [f.id, f.label]) : null]),
    ]);
    const labels = JSON.stringify(route.map((p) => [p.id, p.label, p.status]));
    if (labels !== routeKey) {
      hud.setRoute(route);
      routeKey = labels;
    }
    const rebuild = shape !== geometryKey;
    if (rebuild) {
      const nextLayout = build({ theme, dimension: side ? "2d" : "3d", destinations: route, campus });
      nextLayout.obstacles = nextLayout.solids.concat(nextLayout.cameraWalls ?? []);
      release(layout?.root);
      layout = nextLayout;
      scene.add(layout.root);
      geometryKey = shape;
    } else {
      const env = campus?.environments.find((e) => e.id === currentEnvironment);
      layout.updateRacks(route, env?.providers);
    }
    runningVents = route.flatMap((p, i) => {
      if (p.kind !== "provider" || !p.output?.total) return [];
      const a = layout.anchors[i];
      return [{ x: a.labelX - .44, y: a.y + 2.14, z: a.labelZ, rate: p.output.rate }];
    });
    steam.setVents(runningVents, light);
    if (travel) arrive(Math.max(0, route.findIndex((p) => p.id === target)));
    else if (!player || changed) home();
    else if (route[checkpoint]?.id !== previous) {
      const moved = route.findIndex((p) => p.id === previous);
      if (moved >= 0) arrive(moved);
      else home();
    }
    // A key already held when a live message arrives must never act on a
    // removed stop. Resolve its proximity again against the latest directory.
    nearest();
    wake();
  }
  function change() {
    if (!layout) return;
    const url = new URL(location.href);
    if (platform) {
      side = !side;
      const id = route[checkpoint].id;
      update(directory, floor, id, true, model?.id === id ? model.value : null, currentEnvironment);
      url.searchParams.set("dimension", side ? "2d" : "3d");
    } else {
      first = !first;
      if (nearby?.kind === "travel") player.yaw = 0;
      pitch = 0;
      url.searchParams.set("camera", first ? "first" : "third");
    }
    history.replaceState(history.state, "", url);
    hud.setView(first, side);
    wake();
  }
  function interact() {
    if (!nearby || blocked() || !hud.shows(nearby)) return;
    if (nearby.kind === "travel") return find();
    if (nearby.kind === "lift") {
      player.liftTarget = nearby.targetY;
      return wake();
    }
    if (nearby.isPortal) {
      input.releaseLock();
      if (nearby.id === "transit") return find();
      return go(nearby.id);
    }
    input.releaseLock();
    (directory.destinations ?? directory.places).get(nearby.id)?.activate?.(model?.id === nearby.id ? model.value : null);
  }
  function look(dx, dy) {
    if (platform || !player) return;
    player.yaw += dx;
    pitch = clamp(pitch + dy, -.75, first ? .75 : .36);
    wake();
  }
  function nearest() {
    nearby = null;
    if (!player.grounded) return;
    let best = platform ? 1.75 : 2.15;
    layout.anchors.forEach((a, i) => {
      const d = distance(a, player);
      if (Math.abs(a.y - player.y) > .25 || d > best) return;
      best = d;
      nearby = route[i];
      checkpoint = i;
    });
    if (!nearby && layout.portals?.length) {
      let bestPortal = 2.25;
      for (const portal of layout.portals) {
        const d = distance(portal, player);
        if (Math.abs(portal.y - player.y) > .45 || d > bestPortal || d > (portal.radius ?? Infinity)) continue;
        bestPortal = d;
        nearby = { ...portal, isPortal: true };
      }
    }
  }
  function move(dt) {
    const inputFrame = input.sample();
    player.yaw += inputFrame.turn * dt * 2.5;
    const { x, z } = inputFrame;
    if (!platform) {
      const s = Math.sin(player.yaw), c = Math.cos(player.yaw);
      inputFrame.x = x * c - z * s;
      inputFrame.z = x * s + z * c;
    }
    // Substeps keep coyote time and small landing pads reliable on slow GPUs.
    const steps = Math.ceil(dt * 120) || 1;
    for (let i = 0; i < steps; i++) {
      if (stepPlayer(player, inputFrame, layout, dt / steps, { platform, side })) {
        respawns++;
        arrive(checkpoint);
        break;
      }
      inputFrame.jump = false;
    }
    nearest();
    if (layout.liftCar) {
      const lift = layout.elevators[0];
      const inside = player.x >= lift.minX && player.x <= lift.maxX && player.z >= lift.minZ && player.z <= lift.maxZ;
      if (inside && (player.liftTarget != null || player.grounded)) layout.liftCar.position.y = clamp(player.y, lift.minY, lift.maxY);
    }
    layout.updateCutaway?.(player);
    const speed = Math.hypot(player.vx, player.vz);
    if (speed > .1) avatar.root.rotation.y = Math.atan2(player.vx, player.vz);
    else if (!platform) avatar.root.rotation.y = Math.PI - player.yaw;
    avatar.root.position.set(player.x, player.y, player.z);
    avatar.animate({ time: elapsed, speed, verticalVelocity: player.vy, grounded: player.grounded });
    shadow.visible = player.grounded;
    shadow.position.set(player.x, player.y + .04, player.z);
    return speed > 0 || !player.grounded || Math.abs(player.vy) > .01 || x || z || inputFrame.turn;
  }
  function cameraForPlayer(dt) {
    const camera = side ? flat : perspective;
    const { x, y, z, yaw } = player;
    avatar.root.visible = !first;
    if (platform) {
      const aspect = width / height;
      const plaza = 1 - THREE.MathUtils.smoothstep(x, .2, 3.4);
      const lead = clamp(aspect * 1.42, .74, 2.4) + plaza * Math.min(1.18, aspect * .65);
      if (side) {
        const zoom = 1 - plaza * .245;
        if (camera.zoom !== zoom) { camera.zoom = zoom; camera.updateProjectionMatrix(); }
      }
      const center = x + lead;
      const targetY = y * .84 + 1.18 + plaza * 1.12;
      const gap = targetY - smoothCamY;
      smoothCamY = Math.abs(gap) < .01 ? targetY : smoothCamY + gap * (1 - Math.exp(-dt * 11));
      cameraSettling = Math.abs(smoothCamY - targetY) >= .01;
      const pullback = clamp(.91 / aspect, 1, 1.1) + plaza * .25;
      camera.position.set(center, smoothCamY + (side ? 1.2 : 4.45 * pullback), z + (side ? 15.2 : 9.45 * pullback));
      camera.lookAt(center, smoothCamY + .43, z - (side ? 0 : .8));
    } else if (first) {
      const speed = Math.hypot(player.vx, player.vz);
      const bob = player.grounded && speed > 0.3 ? Math.sin(elapsed * 10.5) * 0.032 : 0;
      camera.position.set(x, y + 1.62 + bob, z);
      camera.rotation.set(pitch - .02, -yaw, 0, "YXZ");
    } else {
      // Lift the eyeline in the courtyard so the full entrance, nameplate
      // and roof stay together. Follow the same arc back into the atrium.
      const outside = THREE.MathUtils.smoothstep(z, 5, 11);
      point.set(x, y + 1.26 + outside * .93, z);
      function boom(angle) {
        direction.set(-Math.sin(yaw) * Math.cos(angle), Math.sin(angle), Math.cos(yaw) * Math.cos(angle));
        return cameraDistance(point, direction, 5.2 + outside * 1.55, layout.obstacles);
      }
      const angle = .3 - outside * .16 - pitch;
      let d = boom(angle);
      if (d < 3.6 && angle < .72) d = boom(.72);
      avatar.root.visible = d > 2.1;
      camera.position.copy(point).addScaledVector(direction, d);
      camera.lookAt(point);
    }
    return camera;
  }
  function draw(now) {
    frame = 0;
    if (blocked() || !width || !height) { lastTime = 0; return; }
    try {
      const dt = lastTime ? clamp((now - lastTime) / 1000, 0, .08) : 1 / 60;
      elapsed += dt;
      const walking = move(dt);
      const camera = cameraForPlayer(dt);
      const moving = walking || cameraSettling;
      // A large prompt can cover the player's feet on a short display.
      // Shift the projection, leaving collision probes and jump physics alone.
      const offset = first ? 0 : clamp(hud.actionInset - height * .32, 0, height * .22);
      if (offset !== (camera.view?.offsetY ?? 0) || (offset && (camera.view?.fullWidth !== width || camera.view.fullHeight !== height))) {
        camera.setViewOffset(width, height, 0, offset, width, height);
      }
      camera.updateMatrixWorld();
      const animated = steam.fullFrame(ambient === "vivo" && !host.relogioManual, camera, now);
      const ratio = budget(width, height, nativeRatio, light, moving, lastTime && now - lastTime);
      if (ratio !== renderer.getPixelRatio()) renderer.setDrawingBufferSize(width, height, ratio);
      renderer.render(scene, camera);
      draws++;
      const points = [];
      layout.anchors.forEach((a, i) => {
        // Do not project indoor labels through the entrance facade.
        if (!platform && player.z > 6.15 && a.labelZ < 5.4) return;
        if (platform && !layout.inside && i > 1 && player.x < 2.3) return;
        if (first && nearby && i !== checkpoint && distance(a, player) > 4) return;
        point.set(a.labelX, a.labelY, a.labelZ).project(camera);
        if (point.z < -1 || point.z > 1 || Math.abs(point.x) > 1) return;
        points.push({ i, x: (point.x + 1) * width / 2, y: (1 - point.y) * height / 2, d: distance(a, player) });
      });
      hud.draw(points.sort((a, b) => a.d - b.d), nearby, width, height);
      if (lastStop !== nearby?.id) {
        lastStop = nearby?.id;
        host.onApproach?.(nearby);
      }
      lastTime = moving ? now : 0;
      clearTimeout(timer);
      if (moving) wake();
      else if (animated) timer = setTimeout(wake, light || profile.software ? 250 : 1000 / 12);
    } catch (e) { host.aoErro(e); }
  }
  return {
    update, home, find, cover,
    location: () => nearby?.id,
    motion(value) { ambient = value; wake(); },
    light: () => light,
    setLight(value) { light = value; steam.setVents(runningVents, light); resize(); },
    metrics: () => ({
      mode, theme, first, side, pointerLocked: input.locked,
      player: { ...player }, checkpoint, respawns, draws, ambient,
      steam: steam.stats(covered || suspended || document.hidden),
      coberta: covered, suspended, calls: renderer.info.render.calls, nearby: nearby?.id,
      route: route.map((p) => p.id),
    }),
    dispose() {
      disposed = true;
      input.releaseLock();
      pause();
      abort.abort();
      observer.disconnect();
      unwatch();
      hud.dispose();
      studioEnv?.dispose();
      release(avatar.root);
      release(shadow);
      release(steam.mesh);
      release(layout?.root);
      renderer.dispose();
    },
  };
}
