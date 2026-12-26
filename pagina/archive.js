import { sourceHistory } from "./sources.js";
import { T } from "/nucleo/textos.js";
import { sessionStamp } from "/nucleo/tools.js";
import { isSessionView, resumeHint, sourcePath } from "./source.js";

const byId = (id) => document.getElementById(id);
const batch = 40;
const when = new Intl.DateTimeFormat(T.idioma, { day: "numeric", month: "short", year: "numeric" });
const normalized = (value) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const text = (tag, value) => Object.assign(document.createElement(tag), { textContent: value });

// These links come from the source. Never construct a thread address from a
// scoping prefix, and never send a user to the demo's placeholder host.
export function threadLink(value) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password ||
      url.hostname === "example.invalid") return null;
    return url.href;
  } catch {
    return null;
  }
}

export function conversationLink(href, title) {
  const a = document.createElement("a");
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.title = T.abrirConversa(title);
  return a;
}

export function createArchive(onCover, host = null) {
  const panel = byId("archive"), open = byId("open-archive"), list = byId("archive-list");
  const search = byId("archive-search"), project = byId("archive-project");
  const retry = byId("archive-retry");
  const clear = byId("archive-clear"), more = byId("archive-more"), status = byId("archive-status");
  let harness = "";
  let world, previous, pending, rows = [], message = "", limit = batch;

  function render(keepFocus = false) {
    const term = normalized(search.value.trim());
    const selection = project.selectedOptions[0].text;
    if (project.title !== selection) {
      project.title = selection;
      byId("archive-selection").textContent = selection;
    }
    const matches = rows.filter((row) => (!harness || row.session?.harness===harness) && (!project.value || row.projeto === project.value) && row.index.includes(term));
    const subset = matches.slice(0, limit);
    const active = keepFocus && document.activeElement?.closest("#archive-list [data-chat]")?.dataset.chat;
    const summary = isSessionView(world) ? (matches.length ? `${subset.length} of ${matches.length} sessions`
      : rows.length ? "No matching sessions" : "No older sessions") : matches.length ? T.archiveSummary(subset.length, matches.length)
      : world.loadingLinked ? "" : rows.length ? T.noMatchingChats : T.noArchived;
    status.textContent = [summary, message].filter(Boolean).join(" · ");
    if (harness) status.textContent = harness+" · "+status.textContent;
    clear.hidden = !harness && !project.value && !search.value;
    retry.hidden = message !== T.archiveUnavailable;
    more.hidden = subset.length >= matches.length;
    const items = subset.map((row) => {
      const item = document.createElement("li");
      const href = threadLink(row.link);
      const actionable = host?.openSession && !host.staleMessage;
      const entry = href ? conversationLink(href, row.nome) : document.createElement(actionable ? "button" : "div");
      if (actionable) {
        entry.type = "button";
        entry.title = "Open session in " + world.sourceName;
        entry.addEventListener("click", () => {
          if (entry.isConnected && panel.open) host.openSession(row.id);
        });
      }
      entry.dataset.chat = row.id;
      const name = text("strong", row.nome);
      name.dir = "auto";
      const context = text("span", row.scope);
      context.dir = "auto";
      const info = document.createElement("small");
      if (Number.isFinite(row.encerradaEm) && Math.abs(row.encerradaEm) <= 8.64e15) {
        const date = text("time", row.session ? sessionStamp(row.encerradaEm) : when.format(row.encerradaEm));
        date.dateTime = new Date(row.encerradaEm).toISOString();
        info.append(date);
      }
      if (row.session) info.append(info.childNodes.length ? " · " : "",
        row.session.archived ? "Archived in the source" : row.session.running ? "Running · outside the map" : "Earlier session");
      else if (!href) info.append(info.childNodes.length ? " · " : "", world.modo === "demo" ? T.demoArchived : T.noChatLink);
      entry.append(name, context);
      if (info.childNodes.length) entry.append(info);
      if (row.session?.command) {
        const resume = document.createElement("details");
        resume.append(text("summary", "Resume in the original directory"), resumeHint(document, row.session.command));
        entry.append(resume);
      }
      if (href || actionable) {
        const arrow = text("span", "↗");
        arrow.className = "archive-arrow";
        arrow.setAttribute("aria-hidden", "true");
        entry.append(arrow);
      }
      item.append(entry);
      return item;
    });
    list.replaceChildren(...items);
    if (active) (list.querySelector('[data-chat="' + CSS.escape(active) + '"]') ?? search).focus({ preventScroll: true });
  }

  function refresh(selected = project.value) {
    const projects = world.projetos.filter((p) => p.arquivo);
    const rooms = world.salas.filter((s) => s.arquivada);
    const names = new Map(world.ambientes.map((a) => [a.id, a.nome]));
    const scopes = new Map(projects.map((p) => [p.id, [names.get(p.ambiente), p.nome].filter(Boolean).join(" · ")]));
    const total = projects.reduce((n, p) => n + p.arquivo, 0);
    const signature = JSON.stringify([world.modo, world.loadingLinked, world.archiveVersion, world.sourceName, host?.staleMessage, [...scopes],
      projects.map((p) => p.arquivo), rooms.map((s) => [s.id, s.projeto, s.nome, s.link, s.encerradaEm])]);
    if (signature === previous) return;
    previous = signature;
    pending?.abort();
    project.replaceChildren(new Option(T.allProjects, ""), ...[...scopes].map(([id, name]) => new Option(name, id)));
    project.value = scopes.has(selected) ? selected : "";
    const show = (source, notice = "") => {
      message = notice;
      rows = source.map((r) => {
        const scope = [scopes.get(r.projeto),r.session?.harness,r.session?.provider,r.session?.model,
          r.session?.alsoIn && "Also in "+r.session.alsoIn].filter(Boolean).join(" · ");
        const stamp = r.session ? sessionStamp(r.encerradaEm) : "";
        return { ...r, scope, index: normalized([r.nome, scope, stamp, r.session?.model, r.session?.provider, r.session?.command].join(" ")) };
      }).sort((a, b) => (b.encerradaEm ?? 0) - (a.encerradaEm ?? 0) || a.nome.localeCompare(b.nome));
      render(true);
    };
    if (world.loadingLinked) return show(rooms, T.loadingLinked);
    if (host) return show(host.history(), host.staleMessage);
    if (rooms.length >= total) return show(rooms);
    if (world.modo === "demo") return show(rooms, T.archiveLimited);
    show(rooms, T.archiveLoading);
    // The live scene only carries the most recent 48 per project. Older
    // results are fetched once, only when the archive is actually open.
    pending = new AbortController();
    const controller = pending;
    const { signal } = controller;
    const timer = setTimeout(() => {
      if (signal.aborted) return;
      controller.abort();
      show(rooms, T.archiveUnavailable);
    }, 15_000);
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
    fetch(sourcePath("/archive"), { signal, cache: "no-store" }).then(async (res) => {
      if (!res.ok) throw new Error();
      const chats = sourceHistory(world,await res.json());
      if (signal.aborted) return;
      if (!Array.isArray(chats) || chats.length !== total) throw new Error();
      // A refresh can land between the live count and this response.
      // Keep the known recent entries if the directory is inconsistent.
      const remaining = new Map(projects.map((p) => [p.id, p.arquivo]));
      const seen = new Set();
      for (const chat of chats) {
        if (!chat || typeof chat.nome !== "string" || typeof chat.id !== "string" ||
          seen.has(chat.id) || !remaining.get(chat.projeto)) throw new Error();
        seen.add(chat.id);
        remaining.set(chat.projeto, remaining.get(chat.projeto) - 1);
      }
      show(chats);
    }).catch(() => {
      if (!signal.aborted) show(rooms, T.archiveUnavailable);
    }).finally(() => clearTimeout(timer));
  }

  function show(projectId = "", term = "", selectedHarness = "") {
    if (!world || panel.open) return;
    previous = null;
    limit = batch;
    harness = selectedHarness;
    search.value = term;
    refresh(projectId);
    panel.showModal();
    panel.scrollTop = 0;
    search.focus({ preventScroll: true });
    onCover(true);
  }

  open.addEventListener("click", () => show());
  retry.addEventListener("click", () => {
    if (retry.hidden) return;
    previous = null;
    search.focus({ preventScroll: true });
    refresh();
  });
  search.addEventListener("input", () => { limit = batch; render(); });
  project.addEventListener("change", () => {
    limit = batch;
    render();
  });
  more.addEventListener("click", () => {
    const first = list.children.length;
    limit += batch;
    render();
    const next = list.children[first]?.firstElementChild;
    if (next) {
      if (!["A", "BUTTON"].includes(next.tagName)) next.tabIndex = -1;
      next.focus();
      next.scrollIntoView({ block: "nearest" });
    }
  });
  clear.addEventListener("click", () => {
    harness = project.value = search.value = "";
    limit = batch;
    render();
    search.focus();
  });
  panel.addEventListener("click", (event) => {
    if (event.target !== panel) return;
    const r = panel.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) panel.close();
  });
  panel.addEventListener("close", () => {
    if (panel.open) return;
    pending?.abort();
    rows = [];
    list.replaceChildren();
    onCover(!!document.querySelector("dialog[open]"));
  });

  return { show, update(data) {
    world = data;
    if (isSessionView(world)) {
      byId("archive-title").textContent = "Session history";
      open.querySelector("strong").textContent = "History";
      panel.querySelector('[data-texto="searchChats"]').textContent = "Search sessions";
      panel.querySelector("form button").setAttribute("aria-label", "Close history");
    }
    open.hidden = false;
    const count = String(data.totais?.arquivo ?? data.projetos.reduce((n, p) => n + (p.arquivo ?? 0), 0));
    if (byId("archive-count").textContent !== count) byId("archive-count").textContent = count;
    if (panel.open) refresh();
  } };
}
