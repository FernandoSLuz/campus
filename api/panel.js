// Browser entry point. Mount only a trusted copy of the static Campus assets
// on the host's own origin. No cross-window message bus, credentials or API URL.
import { snapshotSource } from "./source.js";
import { checkOptions, selection } from "./views.js";
import { cabecalhoDaSala } from "../nucleo/screen.js";

const connect = Symbol.for("campus.embed.v1");
const defaults = { mode: "isometric", pack: "studio" };
const mounts = new WeakSet();

function frameAddress(assets, location) {
  if (typeof assets !== "string" && !(assets instanceof URL)) {
    throw new TypeError("Expected an assets directory URL");
  }
  const base = new URL(assets, location.href);
  if (!["https:", "http:"].includes(base.protocol) || base.origin !== location.origin ||
      base.username || base.password || base.search || base.hash) {
    throw new TypeError("Serve Campus assets from the host application's own HTTP(S) origin");
  }
  if (!base.pathname.endsWith("/")) base.pathname += "/";
  return new URL("pagina/frame.html", base);
}

function optionsFor(options) {
  checkOptions(options, ["mode", "pack", "assets", "title", "onOpenSession"]);
  const { assets, title = "Campus workspace", onOpenSession } = options;
  if (typeof title !== "string" || !title.trim()) throw new TypeError("Expected a descriptive panel title");
  if (onOpenSession !== undefined && typeof onOpenSession !== "function") throw new TypeError("Expected an onOpenSession callback");
  return { title, assets, onOpenSession, view: selection(options, defaults) };
}

/** Own one panel inside a connected host element. The host owns its siblings. */
export function mount(defaultAssets, container, initial, options = {}) {
  if (typeof document === "undefined" || !(container instanceof HTMLElement) ||
      !container.isConnected || container.ownerDocument !== document) {
    throw new TypeError("Mount Campus into a connected HTML element in the current document");
  }
  if (mounts.has(container)) throw new Error("This element already contains a Campus panel");
  const { title, assets, onOpenSession, view } = optionsFor(options);
  const entry = frameAddress(assets === undefined ? defaultAssets : assets, window.location);
  const source = snapshotSource(initial);
  const { vivo, tela } = source.source();
  const preferences = new Map();
  const storage = {
    getItem: (key) => preferences.get(key) ?? null,
    setItem: (key, value) => preferences.set(key, value),
    removeItem: (key) => preferences.delete(key),
  };
  const before = document.activeElement;
  let active, disposed = false;

  function ensureMounted() {
    if (disposed) throw new Error("Campus panel is disposed");
  }

  // A host callback receives the original, current ID only. Never dispatch a
  // stale action after an update, a change of view or a panel being removed.
  function open(id) {
    if (!onOpenSession || vivo.emFalha || !id?.startsWith("session:")) return;
    if (vivo.mundo.salas.some((room) => room.id === id || room.pedido?.de === id) ||
        vivo.archive.some((row) => row.id === id)) onOpenSession(id.slice("session:".length));
  }

  function mount(view, arrival = null) {
    const frame = document.createElement("iframe");
    frame.title = title;
    frame.referrerPolicy = "no-referrer";
    frame.setAttribute("allow", "camera 'none'; microphone 'none'; geolocation 'none'");
    frame.setAttribute("data-campus-embed", "");
    Object.assign(frame.style, { display: "block", width: "100%", height: "100%", border: "0" });
    const address = new URL(entry);
    address.search = new URLSearchParams({ mode: view.mode, pack: view.pack }).toString();
    frame.src = address.href;
    let resolve, reject;
    const ready = new Promise((yes, no) => { resolve = yes; reject = no; });
    // A framework can unmount before any code observes ready.
    ready.catch(() => {});
    const panel = { view, frame, ready };
    const current = () => !disposed && active === panel && frame.isConnected;
    let connected = false, off;
    const timeout = setTimeout(() => fail("Campus took too long to start"), 30_000);

    function stop() {
      clearTimeout(timeout);
      delete frame[connect];
      off?.();
      try {
        panel.controls?.dispose();
      } finally {
        panel.controls = null;
        frame.remove();
        panel.error?.remove();
      }
    }
    panel.dispose = () => {
      stop();
      reject(new DOMException("Campus panel was replaced or disposed", "AbortError"));
    };
    function fail(message) {
      if (disposed || active !== panel || panel.error) return;
      stop();
      const notice = document.createElement("p");
      notice.setAttribute("role", "alert");
      notice.textContent = message + ". Check the Campus assets directory and page policy.";
      panel.error = notice;
      container.append(notice);
      reject(new Error(notice.textContent));
    }

    // This handshake is scoped to this exact element and expected document.
    // Refuse fallback HTML, redirects and navigations to other frames.
    frame[connect] = async (doc, boot) => {
      if (connected || !current() || doc !== frame.contentDocument || doc.URL !== address.href) return;
      connected = true;
      delete frame[connect];
      const valid = () => current() && frame.contentDocument === doc;
      const bridge = {
        storage, arrival,
        get staleMessage() {
          return vivo.emFalha ? "The host sent an invalid update. Showing the last valid workspace." : "";
        },
        subscribe(send, stale) {
          if (!valid()) return () => {};
          off?.();
          const leave = vivo.ouvir(send, stale);
          off = leave;
          vivo.atual();
          send({ mundo: vivo.mundo, mudancas: [{ tipo: "tudo" }] });
          if (vivo.emFalha) stale();
          return leave;
        },
        screen(id) {
          if (!valid()) return null;
          const world = vivo.mundo;
          const room = world.salas.find((row) => !row.arquivada && row.id === id);
          return room ? { ...tela(room, world), sala: cabecalhoDaSala(room, world) } : null;
        },
        history: () => valid() ? vivo.archive : [],
        openSession: onOpenSession && ((id) => { if (valid()) open(id); }),
        navigate(mode, pack, stop) {
          if (valid()) mount(selection({ mode, pack }, view), stop);
        },
      };
      try {
        const controls = await boot(bridge);
        if (!valid()) return controls.dispose();
        clearTimeout(timeout);
        panel.controls = controls;
        resolve(Object.freeze({ ...view, rendering: controls.rendering }));
      } catch {
        fail("Campus could not initialize");
      }
    };
    frame.addEventListener("load", () => {
      if (!connected) fail("Campus could not load the expected viewer");
    }, { once: true });
    const previous = active;
    active = panel;
    previous?.dispose();
    container.append(frame);
    return ready;
  }

  function dispose() {
    if (disposed) return;
    const restore = document.activeElement === active?.frame;
    disposed = true;
    active?.dispose();
    active = null;
    preferences.clear();
    source.close();
    mounts.delete(container);
    if (restore && before?.isConnected) before.focus?.({ preventScroll: true });
  }

  mounts.add(container);
  try { mount(view); } catch (error) { dispose(); throw error; }
  return Object.freeze({
    get ready() { ensureMounted(); return active.ready; },
    update(next) { ensureMounted(); source.update(next); },
    focusSession(id, { details = false } = {}) {
      ensureMounted();
      if (typeof id !== "string" || typeof details !== "boolean") throw new TypeError("Expected a session ID and boolean details option");
      return active.controls?.focus("session:" + id, details) ?? false;
    },
    setView(options) {
      ensureMounted();
      checkOptions(options, ["mode", "pack"]);
      const next = selection(options, active.view);
      if (!active.error && next.mode === active.view.mode && next.pack === active.view.pack) return active.ready;
      return mount(next, active.controls?.destination());
    },
    dispose,
  });
}
