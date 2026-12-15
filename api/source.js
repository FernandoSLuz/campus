import { isDeepStrictEqual } from "node:util";
import { snapshotPieces, snapshotScreen } from "../adaptadores/snapshot.js";
import { compor, diferenca, validar } from "../nucleo/mundo.js";
import { criarLivro } from "../nucleo/registro.js";
import { prepareSnapshot, SnapshotError } from "./validate.js";

// Live local readers poll independent sources. Here a host replaces the
// entire workspace in one transaction. Stage the layout, archive and world
// together so a rejected update can never consume a room or change a detail.
function nextBook(saved, pieces) {
  const book = criarLivro(saved);
  const buildings = new Set(pieces.ambientes.map((a) => a.id));
  for (const id of book.ocupantes("predio")) if (!buildings.has(id)) book.soltar("predio", id, { esquecer: true });
  const groups = new Set([
    ...pieces.projetos.map((p) => "sala:" + p.id),
    ...pieces.threads.filter((t) => !t.encerrada && !t.pai).map((t) => "baia:" + t.id),
  ]);
  for (const [key, group] of Object.entries(saved?.grupos ?? {})) {
    if ((key.startsWith("sala:") || key.startsWith("baia:")) && !groups.has(key)) book.esvaziar(key);
    // Changes of model or project must not grow a permanent color table.
    if (key.startsWith("tom:") && Object.keys(group.ordinais).length > 2048) book.esvaziar(key);
  }
  return book;
}

// A host may stop sending data while a quota clock continues to run.
// Advance wait times at minute precision and never show an expired allowance
// as available when a tab returns. No idle polling for timeless Node hosts.
function nextClock(world) {
  const resets = world.provedores.flatMap((p) => (p.cota?.janelas ?? [])
    .map((j) => j.voltaEm).filter((time) => time > world.agora));
  return resets.length || world.fila.length ? Math.min(world.agora + 60_000, ...resets) : Infinity;
}

export function snapshotSource(initial, readFile, clock = Date.now) {
  const listeners = new Map();
  let world, saved, last, pending, timer, deadline;
  let requests = new Map(), archive = [];
  let stale = false, closed = false;

  function failed() {
    if (stale || closed) return;
    stale = true;
    for (const onFailure of listeners.values()) onFailure?.();
  }

  function update(input) {
    if (closed) throw new Error("Campus viewer is closed");
    try {
      const data = prepareSnapshot(input);
      if (!stale && isDeepStrictEqual(last, data.snapshot)) return;
      const now = clock();
      const pieces = snapshotPieces(data, now, requests);
      const book = nextBook(saved, pieces);
      const nextArchive = [];
      const next = compor(pieces, { livro: book, agora: now, archiveIndex: nextArchive,
        fontes: [{ id: "snapshot", estado: "ok" }] });
      if (validar(next).length) throw new SnapshotError("$", "could not construct a consistent workspace");
      next.modo = "snapshot";
      next.sourceName = data.name;
      next.archiveVersion = (world?.archiveVersion ?? 0) + Number(!isDeepStrictEqual(archive, nextArchive));
      const changes = diferenca(world, next);
      // A metadata-only change (timestamp, source name or tool label) still
      // needs to reach the list and any open session details.
      world = next;
      archive = nextArchive;
      saved = book.exportar();
      requests = new Map(pieces.pedidos.map((p) => [p.thread, p]));
      last = data.snapshot;
      stale = false;
      deadline = nextClock(next);
      schedule();
      for (const send of listeners.keys()) send({ mundo: world, mudancas: changes });
    } catch (error) {
      failed();
      throw error;
    }
  }
  update(initial);

  // Read the file only when a client is present or requesting fresh data.
  // New tabs share any in-flight read. A partial write keeps the previous view.
  async function refresh() {
    if (closed) return null;
    if (!readFile) return advanceClock();
    return pending ??= (async () => {
      try {
        const next = await readFile();
        if (!closed) update(next);
      } catch {
        failed();
      } finally {
        pending = null;
      }
      return advanceClock();
    })();
  }

  function advanceClock() {
    const now = clock();
    if (closed || stale || now < deadline) return world;
    const next = { ...world, agora: now };
    const changes = diferenca(world, next);
    world = next;
    deadline = nextClock(world);
    if (changes.length || world.fila.length) {
      for (const send of listeners.keys()) send({ mundo: world, mudancas: changes });
    }
    return world;
  }

  function schedule() {
    clearTimeout(timer);
    if (closed || !listeners.size) return;
    const delay = readFile ? 1000 : stale ? Infinity : deadline - clock();
    if (!Number.isFinite(delay)) return;
    timer = setTimeout(async () => {
      await refresh();
      schedule();
    }, Math.max(1, Math.min(delay, 60_000))).unref();
  }
  const vivo = {
    get mundo() { return world; },
    get archive() { return archive; },
    get emFalha() { return stale; },
    atual: refresh,
    ouvir(send, onFailure) {
      if (closed) return () => {};
      listeners.set(send, onFailure);
      if (listeners.size === 1) schedule();
      return () => {
        listeners.delete(send);
        if (!listeners.size) clearTimeout(timer);
      };
    },
  };
  const source = { id: "snapshot", vivo, tela: snapshotScreen, replaceable: true, refreshArchive: Boolean(readFile) };
  return {
    update, failed,
    list: () => ({ defaultId: source.id, singleSource: true, tools: [{ id: source.id, state: "ready" }] }),
    source: (id = source.id) => id === source.id ? source : null,
    close() {
      closed = true;
      clearTimeout(timer);
      listeners.clear();
      requests.clear();
      archive = [];
      world = saved = last = null;
    },
  };
}
