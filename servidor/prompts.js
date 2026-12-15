import { randomUUID } from "node:crypto";
import { findTool } from "../nucleo/tools.js";

const MAX_BYTES = 64 * 1024;
const LIFETIME = 180_000;
const stale = { status: 409, body: { error: "The session changed. Review the destination again." } };
const bad = { status: 400, body: { error: "Check your message and try again." } };

// Even a configured private reverse proxy is view-only. Browser origin,
// a custom header, an in-memory one-use ticket and a fresh room lookup
// protect different boundaries. The client supplies no routing data.
export function directRequest(req, port) {
  const h = req.headers;
  return req.socket.remoteAddress === "127.0.0.1" &&
    ["127.0.0.1:" + port, "localhost:" + port].includes(h.host) &&
    !Object.keys(h).some((key) => /^(?:forwarded$|x-forwarded-|x-real-ip$)/i.test(key)) &&
    (!h["sec-fetch-site"] || h["sec-fetch-site"] === "same-origin");
}

async function readRequest(req) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > MAX_BYTES) return null;
    chunks.push(chunk);
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
}

export function createPrompts({ delivery, reviewTools = [], now = Date.now }) {
  const tickets = new Map();
  const active = new Map();
  let closed = false;
  let revision = 0;

  async function destination(source, room, world) {
    if (reviewTools.length && !reviewTools.includes(source.id)) return { reason: "Sending is off for this tool." };
    if (closed || !room || source.vivo.emFalha || source.id !== world.modo || source.id === "demo" ||
        room.arquivada || room.estado === "encerrada" || world.loadingLinked) return null;
    const host = world.ambientes.find((item) => item.id === room.ambiente);
    const project = world.projetos.find((item) => item.id === room.projeto && item.ambiente === host?.id);
    if (!host || !project || project.arquivado || host.alcancavel === false || host.conversasLidas === false ||
        (!host.local && (!host.alcancavel || !host.conversasLidas ||
          (host.vinculo?.expiraEm != null && host.vinculo.expiraEm <= now())))) return null;
    if (room.pedido || room.estado === "precisa-de-voce") return { reason: "Answer requests in the original tool." };
    let record;
    try { record = await source.targetFor?.(room, world); }
    catch { return { reason: "The destination could not be verified." }; }
    if (closed || source.vivo.emFalha) return null;
    if (record?.reason) return { reason: record.reason };
    const running = room.estado === "trabalhando";
    if (running && !record?.allowQueue) return { reason: "This session is busy. Keep writing while it finishes." };
    if (!record?.session) return null;
    const tool = source.id;
    const target = { ...record, tool, environment: host.id, local: !!host.local };
    const handler = delivery(target);
    if (!handler?.send) return { reason: handler?.reason ?? "Sending is unavailable." };
    const key = JSON.stringify([target.local ? null : host.id, handler.identity ?? [tool, record.session]]);
    const label = [findTool(tool).name, host.nome, project.nome, room.nome].filter((s, i, a) => s && a.indexOf(s) === i).join(" / ");
    const binding = JSON.stringify([target, room.id, running, running && record.updated ? record.updated : room.atualizadaEm, room.modelo, room.provedor, label, handler.route, handler.note, key]);
    return { key, binding, handler, label, running };
  }

  async function offer(source, room, world, screen) {
    const before = revision;
    const route = await destination(source, room, world);
    if (closed || revision !== before) return { reason: "Refresh the destination before sending." };
    // A random per-monitor id only groups reads. It never supplies a route
    // or authorizes a write. Polling does not renew, mint or evict tickets.
    const view = typeof screen === "string" && /^[a-f0-9-]{36}$/i.test(screen) ? screen : null;
    const time = now();
    let ticket;
    for (const [id, entry] of tickets) {
      if (entry.expires <= time) tickets.delete(id);
      else if (view && entry.view === view && entry.source === source) {
        if (route?.handler && entry.binding === route.binding) ticket = id;
        else tickets.delete(id);
      }
    }
    if (!route?.handler) return route ?? { reason: "No live destination for this screen." };
    if (active.has(route.key)) return { reason: "A message is in progress." };
    if (!ticket) {
      if (tickets.size >= 256) return { reason: "Too many open reviews. Try again in a few minutes." };
      ticket = randomUUID();
      tickets.set(ticket, { source, view, roomId: room.id, key: route.key, binding: route.binding, expires: time + LIFETIME });
    }
    return { ticket, expiresAt: tickets.get(ticket).expires, label: route.label, route: route.handler.route,
      note: route.running ? "This will queue behind the active turn." : route.handler.note };
  }

  async function accept(req, port, invalidate) {
    const h = req.headers;
    if (!directRequest(req, port) || h.origin !== "http://" + h.host ||
        h["x-campus-action"] !== "send" || h["content-encoding"] ||
        !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(h["content-type"] ?? "")) {
      return { status: 403, body: { error: "Only a local Campus tab can send." } };
    }
    if (Number(h["content-length"]) > MAX_BYTES) return { status: 413, body: bad.body };
    let payload;
    try { payload = await readRequest(req); } catch { return bad; }
    if (!payload || Object.keys(payload).length !== 2 || typeof payload.ticket !== "string" ||
        typeof payload.message !== "string" || !payload.message.trim() || payload.message.length > 8000 ||
        /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(payload.message) ||
        !payload.message.isWellFormed()) return bad;
    const entry = tickets.get(payload.ticket);
    tickets.delete(payload.ticket);
    if (!entry || entry.expires <= now() || active.has(entry.key)) return stale;
    if (active.size >= 3) return { status: 429, body: { error: "Other sends are in progress. Please wait." } };
    const { source, roomId, key } = entry;
    const controller = new AbortController();
    revision++;
    active.set(key, controller);
    for (const [id, ticket] of tickets) if (ticket.key === key) tickets.delete(id);
    let sending = false;
    try {
      const world = await source.vivo.atualizar();
      const room = world.salas.find((item) => item.id === roomId);
      const route = await destination(source, room, world);
      if (closed || controller.signal.aborted || req.socket.destroyed || entry.expires <= now() || !route?.handler || route.binding !== entry.binding) return stale;
      sending = true;
      const body = await route.handler.send(payload.message, randomUUID(), controller.signal);
      return { status: 200, body };
    } catch {
      if (!sending) return stale;
      return { status: 502, body: { error: "Delivery is unconfirmed. Check the original session before sending again." } };
    } finally {
      active.delete(key);
      invalidate?.(source, roomId);
    }
  }

  return { offer, accept, reviewTools: [...reviewTools], get sending() { return active.size !== 0; }, close() {
    closed = true;
    for (const controller of active.values()) controller.abort();
    tickets.clear();
  } };
}
