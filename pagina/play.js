import * as THREE from "three";
import { createSteam } from "./steam.js";
import { pixelDensity, movementBudget, nomeDoRenderizador, perfilDeDesenho, watchViewport } from "./perfil.js";
import { createBatchedAvatar } from "./play-avatar.js";
import { controls } from "./play-controls.js";
import { createHUD } from "./play-hud.js";
import { createPlayer, stepPlayer, cameraDistance, clearApproach, inReach, inElevator, reconcilePlayer } from "./play-physics.js";
import { routeFor, keepPositions } from "./play-route.js";
import { depot, departures, journey, ridePose } from "./tram.js";
import { createTram } from "./tram-car.js";
import { createRendering } from "./rendering.js";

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
  scene.fog = new THREE.FogExp2(orbital ? 0x233968 : 0xc9e0e6, orbital ? .012 : platform ? .009 : .0085);
  const sun = new THREE.DirectionalLight(orbital ? 0xcce8ff : 0xffdbab, orbital ? 3.4 : 3.9);
  sun.position.set(...(orbital ? [9,13,6] : [-10,14,8]));
  const rim = new THREE.DirectionalLight(orbital ? 0xffa575 : 0x91ceff, orbital ? 1.84 : .92);
  rim.position.set(orbital ? -8 : 9, 5, -12);
  scene.add(new THREE.HemisphereLight(orbital ? 0x94cdff : 0xc7e5ff, orbital ? 0x444586 : 0xc3a084, orbital ? 1.05 : .62), sun, rim);

  const avatar = createBatchedAvatar({ theme });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.08), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `varying vec2 contact;
      void main(){contact=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    uniforms: { weight: { value: 1 } },
    fragmentShader: `varying vec2 contact;
      uniform float weight;
      void main(){
        float r=dot(contact,contact);
        gl_FragColor=vec4(.06,.08,.16,weight*.49*exp(-3.7*r)*(1.-smoothstep(.7,1.,r)));
      }`,
  }));
  shadow.rotation.x = -Math.PI / 2;
  const steam = createSteam(9);
  scene.add(avatar.root, shadow, steam.mesh);
  const tram = platform ? null : createTram(orbital);
  if (tram) scene.add(tram.mesh);
  let ride, rideAction;
  const reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
  const rendering = createRendering(renderer,scene,{ theme, mode, sun, profile, subject: avatar.root.children[0] });

  let timer, nativeRatio, runningVents = [];
  const perspective = new THREE.PerspectiveCamera(56, 1, .06, 180);
  const flat = new THREE.OrthographicCamera(-8, 8, 5, -5, .05, 180);
  let width = 0, height = 0, frame = 0, lastTime = 0, elapsed = 0, draws = 0;
  let layout, route = [], directory, floor, geometryKey, routeKey, model, player, nearby, checkpoint = 0;
  let boomLength, facing, turned = false;
  let pitch = 0, respawns = 0, currentEnvironment, lastStop, smoothCamY = 1.4, cameraSettling = false;
  const abort = new AbortController(), { signal } = abort;
  const hud = createHUD(canvas, { platform, wake, go, orbital, transit: tram && railDirectory });
  const input = controls(canvas, hud, {
    platform,
    pointerLock: !platform,
    canLock: () => !ride,
    transit: tram && railDirectory,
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
    nativeRatio = pixelDensity(width, height, devicePixelRatio, light);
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
    suspended = false;
    rendering.restore();
    host.aoSuspender(false);
    resize();
  }, { signal });

  function arrive(index, spawn = false) {
    if (ride) {
      ride = rideAction = null;
      hud.ride(false);
      avatar.seat(false);
    }
    if (tram && (spawn || (Math.abs(layout.anchors[index].x - tram.mesh.position.x) < 1.04 &&
        Math.abs(layout.anchors[index].z - tram.mesh.position.z) < 1.52))) tram.park();
    rendering.invalidate();
    checkpoint = index;
    player = createPlayer(spawn ? layout.spawn : layout.anchors[index]);
    player.grounded = true;
    if (spawn && first) player.yaw = 0;
    pitch = 0;
    smoothCamY = player.y + 1.55 + (platform ? 1.36 * (1 - THREE.MathUtils.smoothstep(player.x, .2, 5.8)) : 0);
    boomLength = undefined;
    turned = cameraSettling = false;
    facing = avatar.root.rotation.y = platform ? Math.PI / 2 : Math.PI - player.yaw;
    input.reset();
    lastTime = 0;
    nearby = route[index];
    hud.show(nearby);
    wake();
  }
  function home() { if (layout) arrive(0, true); }
  function railOrigin() {
    return layout.stops.reduce((best, stop) =>
      Math.abs(player.z - stop.z) < Math.abs(player.z - best) ? stop.z : best, depot);
  }
  function railOptions() {
    const places = departures(route,layout.stops,railOrigin());
    // Large floors are paged by routeFor. A chosen room gets a real bay
    // before departure, including when it was outside the first nine stops.
    const onStage = new Set(route.map(p => p.id));
    for (const p of directory.places.values()) {
      if (onStage.has(p.id)) continue;
      if (p.floor ? p.floor !== floor : p.kind !== "provider" || p.environment && p.environment !== currentEnvironment) continue;
      places.set(p.id, { ...p, platform: "Extension" });
    }
    return places;
  }
  function railDirectory() {
    if (ride || !layout?.stops || layout.stops.length < 2 || blocked()) return;
    input.releaseLock();
    host.travel.open({
      owner: "rail", title: orbital ? "Station maglev" : "Campus tram",
      from: route[0].caption, prompt: "Choose a stop on this floor. Use Skip ride to arrive immediately.",
      places: railOptions(), go: board,
    });
  }
  function board(id) {
    if (ride || !layout?.stops || !railOptions().has(id)) return;
    const origin = railOrigin();
    if (!route.some(p => p.id === id)) update(directory,floor,id,false,null,currentEnvironment);
    const stop = layout.stops.find(s => s.id === id);
    if (!stop) return;
    const dest = route[stop.index];
    canvas.focus({ preventScroll: true });
    lastStop = undefined;
    model = null;
    if (reducedMotion?.matches || Math.abs(stop.z - origin) < .8) return arrive(stop.index,id==="transit");
    ride = journey(origin,stop);
    rideAction = { id: "ride", action: "Skip ride", label: stop.index ? dest.label : "Main entrance",
      caption: orbital ? "Station maglev" : "Campus tram" };
    nearby = null;
    input.reset();
    hud.ride(true);
    hud.progress(0);
    hud.show(rideAction);
    avatar.seat(true);
    pitch = 0;
    lastTime = 0;
    rendering.invalidate();
    wake();
  }
  function alight() {
    const stop = layout.stops.find(s => s.id === ride.id);
    if (!stop || !stop.index) return home();
    tram.place(ridePose(ride,ride.duration),route[stop.index].design?.accent);
    arrive(stop.index);
  }
  function drive(dt) {
    ride.time += dt;
    if (ride.time >= ride.duration || reducedMotion?.matches) { alight(); return; }
    const pose = ridePose(ride,ride.time);
    const {x,z,yaw,progress} = pose;
    const dest = route.find(p => p.id === ride.id);
    tram.place(pose,dest?.design?.accent);
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    avatar.root.position.set(x-.16*dx,.896,z-.16*dz);
    avatar.root.rotation.y = yaw;
    avatar.animate({time:elapsed,speed:0,verticalVelocity:0,grounded:true});
    avatar.root.visible = !first;
    shadow.visible = false;
    Object.assign(player,{x,z,y:.48,yaw:Math.PI-yaw,vx:dx*pose.speed,vz:dz*pose.speed});
    hud.progress(progress);
    const tilt = ride.side * THREE.MathUtils.smoothstep(progress,.72,1);
    if (first) {
      perspective.position.set(x-dx*.197,1.681,z-dz*.197);
      perspective.lookAt(x+dx*3+tilt*2,.87,z+dz*3);
    } else {
      // Follow inside the door jambs. The low angle keeps the whole seat
      // in view underneath the lintel, even on portrait screens.
      const follow = width < height ? 3.72 : 4.23;
      const lateral = Math.sin(progress*Math.PI)*.74;
      const cx = clamp(x-dx*2.15 + lateral*dz,-1.43,1.43);
      const cz = clamp(z-dz*follow,-10.85,15.5);
      perspective.position.set(cx,2.38,cz);
      perspective.lookAt(x+dx*.89+tilt*1.04,1.15,z+dz*.89);
    }
    return perspective;
  }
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
    // A background refresh must keep the extension bay occupied while its
    // passenger is en route. Explicit navigation always takes precedence.
    const pinned = !changed && !travel && ride && directory.places.get(ride.id);
    const stay = pinned && (pinned.floor == null || pinned.floor === floor) &&
      (pinned.environment == null || pinned.environment === environment);
    const nextRoute = routeFor(directory, floor, stay ? pinned.id : target, theme, environment);
    route = changed ? nextRoute : keepPositions(route, nextRoute);
    // A disappearing desk must never hand a pending action to the next
    // occupant of that bay. Return a stationary visitor to the directory.
    // Keep a passer-by, a jump, a stair trip or an active ride in motion.
    const lostStop = !ride && player?.grounded && !player.vx && !player.vz && !player.stairTrip &&
      player.liftTarget == null && previous && nearby?.id === previous && !route.some((p) => p.id === previous);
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
      currentEnvironment,
      floor,
      route.map((p) => [p.id, p.kind, p.label, p.status, p.design?.key, p.design?.accent, p.providerState, p.task?.type, p.task?.request, Math.min(3,p.task?.agents??0), p.equipment?.models.length, p.equipment?.agents]),
      (campus?.environments ?? []).map((e) => [e.id, e.label, e.offline, e.alarm, e.floorCount, e.threadCount,
        e.id === currentEnvironment ? e.floors.map((f) => [f.id, f.label]) : null]),
    ]);
    const labels = JSON.stringify(route.map((p) => [p.id, p.label, p.status,p.cue,p.design?.key]));
    if (labels !== routeKey) {
      hud.setRoute(route);
      routeKey = labels;
    }
    const rebuild = shape !== geometryKey;
    if (rebuild) {
      const nextLayout = build({ theme, dimension: side ? "2d" : "3d", destinations: route, campus });
      if (tram) {
        tram.mesh.visible = nextLayout.stops?.length > 1;
        hud.railEnabled(tram.mesh.visible);
        if (tram.mesh.visible) nextLayout.solids.push(tram.obstacle);
      }
      nextLayout.obstacles = nextLayout.solids.concat(nextLayout.cameraWalls ?? []);
      if (player && !ride && layout && !travel && !changed && !lostStop) reconcilePlayer(player, layout, nextLayout, previous);
      release(layout?.root);
      layout = nextLayout;
      scene.add(layout.root);
      rendering.prepare(layout.root);
      rendering.invalidate();
      geometryKey = shape;
    } else {
      const env = campus?.environments.find((e) => e.id === currentEnvironment);
      layout.updateRacks(route, env?.providers);
    }
    runningVents = route.flatMap((p, i) => {
      if (p.kind !== "provider" || !p.output?.total) return [];
      const a = layout.anchors[i];
      return [{ x: a.ventX ?? a.labelX - .44, y: a.y + 2.14, z: a.labelZ, rate: p.output.rate }];
    });
    steam.setVents(runningVents, light);
    if (travel) arrive(Math.max(0, route.findIndex((p) => p.id === target)));
    else if (!player || changed || lostStop || (ride && !route.some(p => p.id === ride.id))) home();
    else if (ride) {
      const s = layout.stops.find(p => p.id === ride.id);
      if (s.z !== ride.destination) {
        const origin = ridePose(ride,ride.time).z;
        ride = journey(origin,s);
      }
      const label = s.index ? route[s.index].label : "Main entrance";
      if (rideAction.label !== label) rideAction = {...rideAction,label};
    }
    else if (route[checkpoint]?.id !== previous) checkpoint = Math.max(0, route.findIndex((p) => p.id === previous));
    // A key already held when a live message arrives must never act on a
    // removed stop. Resolve its proximity again against the latest directory.
    if (!ride) nearest();
    if (host.travel.active === "rail") host.travel.update(railOptions(), { from: route[0].caption });
    wake();
  }
  function change() {
    if (!layout) return;
    const url = new URL(location.href);
    if (platform) {
      side = !side;
      // Same building, same player, including during a jump or lift ride.
      url.searchParams.set("dimension", side ? "2d" : "3d");
    } else {
      first = !first;
      boomLength = undefined;
      cameraSettling = false;
      pitch = clamp(pitch, -.75, first ? .75 : .36);
      url.searchParams.set("camera", first ? "first" : "third");
    }
    history.replaceState(history.state, "", url);
    hud.setView(first, side);
    wake();
  }
  function interact() {
    if (ride && !blocked()) return alight();
    if (!nearby || blocked() || !hud.shows(nearby)) return;
    if (nearby.kind === "rail") return railDirectory();
    if (nearby.kind === "travel") return find();
    if (nearby.kind === "stairs") {
      player.takeStairs = true;
      return wake();
    }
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
    if (platform || !player || ride) return;
    // Compass bearings increase clockwise, just like E and mouse-right.
    player.yaw += dx;
    turned ||= !!dx;
    pitch = clamp(pitch + dy, -.75, first ? .75 : .36);
    wake();
  }
  function nearest() {
    const active = nearby?.id;
    nearby = null;
    if (!player.grounded) return;
    const radius = platform ? 1.75 : 2.15;
    let best = radius;
    layout.anchors.forEach((a, i) => {
      const x = platform && i === 0 ? a.labelX : a.x;
      if (Math.abs(a.y - player.y) > .25 || !inReach(player, x, a.z, radius, active === route[i].id)) return;
      const d = Math.hypot(x - player.x, a.z - player.z);
      if (d > best) return;
      if (!platform && !clearApproach(player, a, layout.solids)) return;
      best = d;
      nearby = route[i];
      checkpoint = i;
    });
    if (!nearby && tram?.mesh.visible && distance(player,tram.mesh.position) < 1.88) {
      nearby = {id:"tram",kind:"rail",label:orbital ? "Station maglev" : "Campus tram",action:"Choose stop"};
    }
    if (!nearby && layout.portals?.length) {
      let bestPortal = 2.25;
      for (const portal of layout.portals) {
        const d = distance(portal, player);
        if (Math.abs(portal.y - player.y) > .45 || d > bestPortal || d > (portal.radius ?? Infinity)) continue;
        // The prompt covers the same rectangular landing as the controls.
        // A circular test strands the near edge after switching to 2D.
        if (portal.kind === "lift" && platform && !inElevator(layout, player.x, player.z, player.y)) continue;
        if (!platform && !clearApproach(player, portal, layout.solids)) continue;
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
    // Substeps keep landings and the player capsule reliable on slow GPUs.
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
      const inside = inElevator(layout, player.x, player.z, player.y);
      // The car is also the bridge landing. Summon it while it is out of
      // frame, before a walker coming from the stairs can reach the opening.
      if (inside && player.liftTarget != null) layout.liftCar.position.y = player.y;
      else if (player.grounded) layout.liftCar.position.y = clamp(player.y, lift.minY, lift.maxY);
    }
    const speed = Math.hypot(player.vx, player.vz);
    // Stay facing the last step after releasing a strafe or walking back.
    // A deliberate look while stationary turns the shoulders with the view.
    if (player.stairTrip?.align) facing = player.stairTrip.ascending ? -Math.PI / 2 : Math.PI / 2;
    else if (speed > .1) facing = Math.atan2(player.vx, player.vz);
    else if (!platform && (turned || inputFrame.turn || first)) facing = Math.PI - player.yaw;
    turned = false;
    const difference = facing - avatar.root.rotation.y;
    const turn = Math.atan2(Math.sin(difference), Math.cos(difference));
    avatar.root.rotation.y += Math.abs(turn) > .012 && player.stairTrip?.step == null ? turn * (1 - Math.exp(-dt * 19)) : turn;
    avatar.root.position.set(player.x, player.y, player.z);
    avatar.animate({ time: elapsed, speed, verticalVelocity: player.vy, stairs: layout.stair, trip: player.stairTrip,
      grounded: player.grounded || !!player.stairTrip || player.liftTarget != null });
    // The shadow stays on the walkway during a jump. Keep the landing
    // visible in side view and soften the contact with increasing height.
    const air = platform && !player.grounded && player.liftTarget == null && !player.stairTrip;
    const surface = air ? layout.lanes.findLast((lane) => lane.y <= player.y)?.y ?? 0 : player.y;
    const height = Math.max(0, player.y - surface);
    shadow.visible = player.stairTrip?.step == null;
    shadow.material.uniforms.weight.value = 1 / (1 + height);
    shadow.scale.set(1 + .32 * height, (side ? 1.7 : 1) * (1 + .19 * height), 1);
    shadow.position.set(player.x, surface + .04, player.z);
    return Math.abs(turn) > .012 || speed > 0 || !player.grounded || Math.abs(player.vy) > .01 || x || z || inputFrame.turn;
  }
  function cameraForPlayer(dt) {
    const camera = side ? flat : perspective;
    const { x, y, z, yaw } = player;
    if (platform) {
      avatar.root.visible = true;
      const aspect = width / height;
      const plaza = 1 - THREE.MathUtils.smoothstep(x, .2, 5.8);
      const lead = clamp(aspect * .87, .31, 1.45) + plaza * Math.min(1.3, aspect * .62);
      if (side) {
        const zoom = 1.12 - plaza * .38;
        if (camera.zoom !== zoom) { camera.zoom = zoom; camera.updateProjectionMatrix(); }
      }
      const center = x + lead;
      // Frame the room during a jump, the actual rider between floors. The
      // perspective camera stays on the street side, clear of the lintels.
      const floor = layout.lanes.findLast((s) => y >= s.y)?.y ?? 0;
      const focusY = player.stairTrip || player.liftTarget != null ? y : floor + (y - floor) * .24;
      const targetY = focusY + 1.55 + plaza * 1.36;
      const gap = targetY - smoothCamY;
      smoothCamY = Math.abs(gap) < .01 ? targetY : smoothCamY + gap * (1 - Math.exp(-dt * 10));
      cameraSettling = Math.abs(smoothCamY - targetY) >= .01;
      const pullback = clamp(.88 / aspect, 1, 1.12) + plaza * .32;
      camera.position.set(center + (side ? 0 : 2.4), smoothCamY + (side ? .94 : 2.35 * pullback), side ? 16 : 9.65 * pullback);
      camera.lookAt(center, smoothCamY, side ? 0 : -.27);
    } else if (first) {
      avatar.root.visible = false;
      const speed = Math.hypot(player.vx, player.vz);
      const bob = player.grounded && speed > 0.3 ? Math.sin(elapsed * 10.5) * 0.032 : 0;
      camera.position.set(x, y + 1.62 + bob, z);
      camera.rotation.set(pitch - .02, -yaw, 0, "YXZ");
    } else {
      // Lift the eyeline in the courtyard so the full entrance, nameplate
      // and roof stay together. Follow the same arc back into the atrium.
      const outside = THREE.MathUtils.smoothstep(z, 5, 11);
      point.set(x, y + 1.49 + outside * .70, z);
      // A collision only shortens the boom. Changing its angle here used to
      // yank the view down and invert a small upward look near every door.
      const angle = .265 - outside * .125 - pitch;
      direction.set(-Math.sin(yaw) * Math.cos(angle), Math.sin(angle), Math.cos(yaw) * Math.cos(angle));
      const limit = cameraDistance(point, direction, 5.2 + outside * 1.55, layout.obstacles);
      cameraSettling = boomLength != null && limit - boomLength > .012;
      boomLength = cameraSettling ? limit - (limit - boomLength) * Math.exp(-dt * 9) : limit;
      avatar.root.visible = boomLength >= (avatar.root.visible ? 1.03 : 1.22);
      camera.position.copy(point).addScaledVector(direction, boomLength);
      // Keep the heading even if a collision puts the camera at the pivot.
      camera.rotation.set(-angle, -yaw, 0, "YXZ");
    }
    return camera;
  }
  function draw(now) {
    frame = 0;
    if (blocked() || !width || !height) { lastTime = 0; return; }
    try {
      const dt = lastTime ? clamp((now - lastTime) / 1000, 0, .08) : 1 / 60;
      elapsed += dt;
      const railCamera = ride && drive(lastTime ? clamp((now-lastTime)/1000,0,.24) : dt);
      const walking = railCamera || move(dt);
      const camera = railCamera || cameraForPlayer(dt);
      const moving = Boolean(walking || cameraSettling);
      // A large prompt can cover the player's feet on a short display.
      // Shift the projection, leaving collision probes and jump physics alone.
      const offset = first ? 0 : clamp(hud.actionInset - height * .32, 0, height * .22);
      if (offset !== (camera.view?.offsetY ?? 0) || (offset && (camera.view?.fullWidth !== width || camera.view.fullHeight !== height))) {
        camera.setViewOffset(width, height, 0, offset, width, height);
      }
      camera.updateMatrixWorld();
      layout.clipToView(camera);
      const animated = steam.fullFrame(ambient === "vivo" && !host.relogioManual, camera, now);
      const ratio = budget(width, height, nativeRatio, light, moving, lastTime && now - lastTime);
      if (ratio !== renderer.getPixelRatio()) renderer.setDrawingBufferSize(width, height, ratio);
      rendering.render(camera, { now, moving: Boolean(moving), light, focus: avatar.root.position,
        radius: platform ? 18 : 16, motion: ambient });
      draws++;
      const points = [];
      if (!ride) layout.anchors.forEach((a, i) => {
        // Do not project indoor labels through the entrance facade.
        if (!platform && player.z > 6.15 && a.labelZ < 5.4) return;
        if (platform && Math.abs(a.y - player.y) > 2.12) return;
        // In the main aisle the placards in the next pair of bays are
        // readable. Name the closer doors first so more distant ones never
        // float over a nearer studio while it crosses the viewport edge.
        if (!platform && (distance(a, player) > (a.x === 0 ? 10 : 5.78) || player.z < 4.1 && a.labelZ > 5.4)) return;
        // The name hangs from a fixed lintel above jump height. This point
        // is independent of the rear desk position used by the vent effect.
        if (a.lintel != null) point.set(a.labelX, a.lintel, -.58);
        else point.set(a.labelX, a.labelY, a.labelZ);
        point.project(camera);
        if (point.z < -1 || point.z > 1 || Math.abs(point.x) > 1) return;
        points.push({ i, x: (point.x + 1) * width / 2, y: (1 - point.y) * height / 2, d: distance(a, player) });
      });
      let head = null;
      if (!platform && avatar.root.visible) {
        point.set(player.x, player.y + 1.86, player.z).project(camera);
        head = { x: (point.x + 1) * width / 2, y: (1 - point.y) * height / 2, r: height * .057 };
      }
      hud.draw(points, rideAction ?? nearby, width, height, head, moving, now);
      if (!ride && lastStop !== nearby?.id) {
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
      boomLength, avatarVisible: avatar.root.visible, facing: avatar.root.rotation.y,
      viewDirection: (side ? flat : perspective).getWorldDirection(new THREE.Vector3()).toArray(),
      steam: steam.stats(covered || suspended || document.hidden),
      coberta: covered, suspended, calls: rendering.effects.totalCalls, effects: { ...rendering.effects }, nearby: nearby?.id,
      route: route.map((p) => p.id),
      tram: tram && {x:tram.mesh.position.x,z:tram.mesh.position.z,stops:layout.stops,
        destination:ride?.id ?? null, progress:ride ? ridePose(ride,ride.time).progress : null},
    }),
    dispose() {
      disposed = true;
      input.releaseLock();
      pause();
      abort.abort();
      observer.disconnect();
      unwatch();
      hud.dispose();
      rendering.dispose();
      release(avatar.root);
      release(shadow);
      release(tram?.mesh);
      release(steam.mesh);
      release(layout?.root);
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
