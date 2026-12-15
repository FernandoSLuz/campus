import { emblema, marcaDoProvedor } from "/base/identidades.js";
import { DEMO, TOOLS, capabilitiesFor, toolFor } from "/nucleo/tools.js";
import { toolAddress } from "./source.js";

const byId = (id) => document.getElementById(id);
const tag = (type, value, className = "") => Object.assign(document.createElement(type), { textContent: value, className });
const shortNames = { t3: "T3", claude: "Claude", copilot: "Copilot", hermes: "Hermes", dsh: "DSH" };
// Generic wayfinding symbols for tools without a bundled vendor mark.
const symbols = {
  orca: "M3 15c5-1 10-6 11-12 4 3 5 8 4 12 M2 18q3 3 6 0t6 0t7 0",
  paseo: "M4 16a3 3 0 1 0 2-1 M17 8a3 3 0 1 0-2-1 M6 15v-5q0-5 5-5h3 M18 8v6q0 5-5 5H9",
  emdash: "M3 12h18 M7 6h10 M7 18h10",
  Workspaces: "M3 5h7v6H3z M14 5h7v6h-7z M3 15h18v4H3z",
  "Coding tools": "M9 6l-6 6 6 6 M15 6l6 6-6 6 M14 3l-4 18",
  "Agent frameworks": "M5 8h14v11H5z M12 4v4 M9 13v1 M15 13v1 M2 12v4 M22 12v4",
  demo: "M12 2L2 7v10l10 5 10-5V7z M2 7l10 5 10-5 M12 12v10",
};
function symbol(group) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const path = document.createElementNS(svg.namespaceURI, "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  path.setAttribute("d", symbols[group] ?? symbols.demo);
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke-width", "1.8");
  path.setAttribute("stroke-linejoin", "round");
  path.setAttribute("stroke-linecap", "round");
  svg.append(path);
  return svg;
}
const labels = { ready: "Ready", detected: "Detected here", missing: "Set up", unreadable: "Check access", disabled: "Not enabled" };

export function toolPicker(onCover) {
  const dialog = byId("tool-picker"), opener = byId("choose-tool"), list = byId("tool-list");
  const body = dialog.querySelector(".tool-body"), details = byId("tool-detail");
  const status = byId("tool-status"), filter = byId("tool-filter"), connect = byId("tool-connect");
  const project = byId("tool-project"), chooseProject = byId("project-connect");
  const result = byId("tool-result"), command = byId("tool-command"), current = byId("current-tool");
  let catalog, selected, currentId, request, lastFocus, invalid, coverage;
  const startup = document.documentElement.dataset.startup === "true";
  let connected = false;

  function canChoose(tool) {
    return catalog?.desktop?.tools?.includes(tool.id) && (tool.id === "t3" || ["ready", "detected"].includes(state(tool)));
  }
  function state(tool) {
    return catalog?.tools.find((item) => item.id === tool.id)?.state ?? "disabled";
  }
  function icon(tool) {
    const mark = tag("span", "", "tool-icon");
    mark.setAttribute("aria-hidden", "true");
    mark.dataset.name = tool.id;
    mark.append(emblema(marcaDoProvedor(tool)) ?? (tool.id === "t3" ? "T3" : symbol(symbols[tool.id] ? tool.id : tool.group)));
    return mark;
  }
  function render() {
    if (!catalog) return;
    const query = filter.value.toLowerCase().trim();
    const group = new Map();
    const candidates = [...TOOLS];
    if (state(DEMO) === "ready") candidates.push(DEMO);
    for (const tool of candidates) {
      if (![tool.name, tool.id, tool.group, tool.reads].join(" ").toLowerCase().includes(query)) continue;
      const section = tool.id === currentId || canChoose(tool) || ["ready", "detected"].includes(state(tool))
        ? "Detected on this host" : "Ready to set up";
      if (!group.has(section)) group.set(section, []);
      group.get(section).push(tool);
    }
    list.replaceChildren();
    status.textContent = invalid || (!group.size ? "No matching tools. Try a different name." :
      catalog.static ? "This demo uses fictional data. Choose a tool for local setup instructions." : "");
    for (const section of ["Detected on this host", "Ready to set up"]) {
      const items = group.get(section);
      if (!items) continue;
      const grid = tag("div", "", "tool-grid");
      for (const tool of items.sort((a, b) => Number(b.id === currentId) - Number(a.id === currentId))) {
        const button = tag("button", "", "tool-card");
        button.type = "button";
        button.setAttribute("role", "radio");
        button.setAttribute("aria-checked", String(tool.id === selected?.id));
        button.tabIndex = -1;
        button.dataset.tool = tool.id;
        const active = tool.id === currentId;
        if (active) button.setAttribute("aria-current", "true");
        button.dataset.state = state(tool);
        const copy = tag("span", "", "tool-copy");
        copy.append(tag("strong", tool.name), tag("span", tool.group || "Sample world"));
        button.append(icon(tool), copy, tag("span", active ? "Current" : canChoose(tool) && state(tool) === "disabled" ? "CLI found" : labels[state(tool)], "tool-state"));
        button.addEventListener("click", () => {
          lastFocus = button;
          showDetail(tool);
        });
        button.addEventListener("keydown", (event) => {
          if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) return;
          const cards = [...list.querySelectorAll('[role="radio"]')];
          const index = cards.indexOf(button);
          const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
          const next = cards[(index + delta + cards.length) % cards.length];
          event.preventDefault();
          for (const card of cards) {
            card.tabIndex = card === next ? 0 : -1;
            card.setAttribute("aria-checked", String(card === next));
          }
          selected = TOOLS.find((item) => item.id === next.dataset.tool) ?? DEMO;
          next.focus();
        });
        grid.append(button);
      }
      list.append(tag("h3", section), grid);
    }
    const first = list.querySelector('[aria-checked="true"]') ?? list.querySelector(".tool-card");
    if (first) first.tabIndex = 0;
  }

  function showDetail(tool) {
    selected = tool;
    list.querySelectorAll('[role="radio"]').forEach((item) => {
      const active = item.dataset.tool === tool.id;
      item.setAttribute("aria-checked", String(active));
      item.tabIndex = active ? 0 : -1;
    });
    const enabled = state(tool) !== "disabled", demo = tool.id === "demo", t3 = tool.id === "t3";
    body.hidden = true;
    details.hidden = false;
    const name = byId("tool-name");
    name.replaceChildren(icon(tool), tool.name);
    byId("tool-explainer").textContent = tool.reads + ". " + (demo ? "No connection is required." :
      t3 ? "Uses the project or connection set up on this device." :
      "Reads the local session index. Open a screen to draft a follow-up.");
    byId("tool-setup").textContent = enabled && ["ready", "detected"].includes(state(tool)) && tool.id !== "orca"
      ? "" : tool.setup ?? "";
    project.hidden = !canChoose(tool);
    chooseProject.disabled = false;
    if (!project.hidden) {
      byId("project-note").textContent = t3
        ? "Pick a trusted T3 project to read recent messages and review follow-ups. Only this window gets prompt access."
        : "Choose a trusted folder for reviewed prompts. You can still browse sessions in other folders.";
      if (t3) byId("tool-setup").textContent = "";
    }
    command.hidden = enabled || !project.hidden;
    command.textContent = enabled ? "" : t3 ? "campus --t3-project . --tool t3" : "campus --tool " + tool.id;
    const same = tool.id === currentId;
    result.textContent = enabled ? (same && connected ? coverage : "") : catalog.static
      ? "Run this command on the computer with your tool after installing Campus." : "Enable this tool on your host to connect.";
    if (!project.hidden && !enabled) result.textContent = "";
    connect.hidden = !enabled;
    connect.textContent = same && connected ? "Return to world" : demo ? "Open demo" : canChoose(tool) ? "Browse sessions" : "Connect";
    connect.disabled = !enabled;
    dialog.scrollTop = 0;
    name.focus({ preventScroll: true });
  }
  function back() {
    request?.abort();
    details.hidden = true;
    body.hidden = false;
    if (lastFocus?.isConnected) lastFocus.focus();
  }
  async function load() {
    request?.abort();
    const job = request = new AbortController();
    status.textContent = "Checking the Campus host…";
    list.replaceChildren();
    catalog = null;
    try {
      const response = await fetch("/tools.json", { cache: "no-store", signal: job.signal });
      const data = await response.json();
      if (job.signal.aborted) return;
      if (!response.ok || !Array.isArray(data.tools)) throw new Error();
      catalog = data;
      render();
    } catch {
      if (!job.signal.aborted) status.textContent = "Can’t read the tool list. Check the connection and refresh.";
    }
  }
  async function openProject() {
    if (!selected || project.hidden || chooseProject.disabled || !canChoose(selected)) return;
    const id = selected.id;
    request?.abort();
    const job = request = new AbortController();
    connect.disabled = chooseProject.disabled = true;
    result.textContent = "Choose the folder in your system window…";
    try {
      const response = await fetch("/desktop/project", {
        method: "POST", redirect: "error", cache: "no-store", mode: "same-origin", signal: job.signal,
        headers: { "X-Campus-Project": catalog.desktop.nonce, "X-Campus-Tool": id },
      });
      const data = await response.json();
      if (request !== job || !dialog.open || details.hidden) return;
      if (data?.cancelled) { result.textContent = "No folder selected."; return; }
      if (!response.ok || !Number.isInteger(data.port) || data.port < 1 || data.port > 65535) throw new Error();
      const target = new URL(toolAddress(location.href, id));
      target.port = data.port;
      target.searchParams.set("desktop", "1");
      location.assign(target);
    } catch {
      if (request === job && !job.signal.aborted) {
        result.textContent = "Couldn’t open the folder. Check the project, installed tool and system folder chooser.";
      }
    } finally {
      if (request === job) {
        chooseProject.disabled = false;
        connect.disabled = state(selected) === "disabled";
      }
    }
  }
  async function choose() {
    if (selected.id === currentId && connected) return dialog.close();
    request?.abort();
    const job = request = new AbortController();
    connect.disabled = true;
    result.textContent = "Reading " + selected.name + "…";
    const timeout = setTimeout(() => job.abort("timeout"), 20_000);
    try {
      const response = await fetch("/mundo?tool=" + encodeURIComponent(selected.id), { signal: job.signal, cache: "no-store" });
      if (!response.ok) throw new Error();
      const world = await response.json();
      if (world.modo !== selected.id || !world.fontes?.some((f) => f.estado === "ok" && f.id !== "cota")) throw new Error();
      if (!job.signal.aborted && dialog.open) location.assign(toolAddress(location.href, selected.id));
    } catch {
      if (job !== request || !dialog.open || details.hidden) return;
      result.textContent = startup ? "Couldn’t connect. Check the tool on this host or choose another one." : "Couldn’t connect. Your current world is still open.";
      byId("tool-setup").textContent = selected.setup ?? "";
      connect.textContent = "Try again";
      connect.disabled = false;
    } finally { clearTimeout(timeout); }
  }
  function open(problem = "", inventory = null) {
    if (dialog.open || document.querySelector("dialog[open]")) return;
    if (currentId === "snapshot") return byId("abrir-guia").click();
    selected = null;
    connect.disabled = true;
    invalid = problem;
    filter.value = "";
    lastFocus = null;
    back();
    document.exitPointerLock?.();
    dialog.classList.toggle("startup-picker", document.documentElement.dataset.startup === "true");
    if (startup) dialog.setAttribute("closedby", "none");
    dialog.showModal();
    onCover(true);
    dialog.scrollTop = 0;
    if (Array.isArray(inventory?.tools)) {
      catalog = inventory;
      render();
    } else load();
  }
  function update(world) {
    const tool = toolFor(world);
    if (capabilitiesFor(world).isolated) {
      currentId = tool.id;
      current.hidden = false;
      current.textContent = tool.name;
      current.title = tool.name;
      opener.title = "Read-only workspace · " + tool.name;
      opener.setAttribute("aria-label", "About this read-only workspace · " + tool.name);
      opener.setAttribute("aria-controls", "guia");
      return;
    }
    if (!tool) return;
    const changed = tool.id !== currentId;
    const source = world.fontes?.find((f) => f.id !== "cota");
    connected = tool === DEMO || (!world.disconnected && (world.fontes ?? []).some((f) => f.id !== "cota" && f.estado === "ok"));
    coverage = source?.coverage ? [
      source.coverage.limited && "Showing the newest sessions within the local scan limit.",
      source.coverage.skipped && `${source.coverage.skipped} entries could not be read.`,
    ].filter(Boolean).join(" ") : "";
    currentId = tool.id;
    current.hidden = tool === DEMO || !!world.loadingLinked;
    if (changed) {
      const compact = shortNames[tool.id];
      if (compact) current.replaceChildren(tag("span", tool.name, "full-source"), tag("span", compact, "short-source"));
      else current.textContent = tool.name;
      const title = "Switch tool · " + tool.name;
      opener.title = title;
      opener.setAttribute("aria-label", title);
      document.title = "Campus · " + tool.name;
      if (dialog.open && !body.hidden) render();
    }
  }
  opener.addEventListener("click", () => open());
  filter.addEventListener("input", render);
  byId("tool-refresh").addEventListener("click", load);
  byId("tool-back").addEventListener("click", back);
  connect.addEventListener("click", choose);
  chooseProject.addEventListener("click", openProject);
  dialog.addEventListener("close", () => {
    // The browser queues close events. A fast reopen already owns a new
    // request and the input lock by the time an older close is delivered.
    if (dialog.open) return;
    if (startup) return open();
    request?.abort();
    onCover(!!document.querySelector("dialog[open]"));
  });
  dialog.addEventListener("keydown", (event) => {
    if (startup && event.key === "Escape") {
      event.preventDefault();
      if (!details.hidden) back();
    }
  });
  dialog.addEventListener("cancel", (event) => {
    if (details.hidden && !startup) return;
    event.preventDefault();
    back();
  });
  return { open, update };
}
