// Optional extension to --linked --usage-cache. Only the operator can choose
// hosts. Never use a discovery result, provider name or browser input as an SSH target.
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { extrairDoCache, RITMO_MS, TETO_DE_ARQUIVOS } from "./cota-cache.js";
import { prefixo, vinculados } from "./vinculados.js";

function snapshot(host) {
  const input = readFileSync(new URL("./usage-snapshot.mjs", import.meta.url));
  return new Promise((resolve, reject) => {
    const proc = execFile("ssh", [
      "-T", "-oBatchMode=yes", "-oStrictHostKeyChecking=yes", "-oUpdateHostKeys=no",
      "-oClearAllForwardings=yes", "-oForwardAgent=no", "-oConnectTimeout=3",
      "--", host, "node --input-type=module -",
    ], { timeout: 5000, maxBuffer: 1024 * 1024, windowsHide: true }, (error, result) => {
      if (error) return reject(new Error("Usage connection unavailable"));
      try { resolve(JSON.parse(result)); }
      catch { reject(new Error("Invalid usage response")); }
    });
    proc.stdin.on("error", () => {}); // An unavailable host can close before the first write.
    proc.stdin.end(input);
  });
}

export function withLinkedUsage(setting, read = snapshot) {
  const hosts = new Map(), recent = new Map();
  for (const pair of setting.split(",")) {
    const [id, alias, ...extra] = pair.trim().split("=");
    if (!id || extra.length || hosts.has(id) || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,252}$/.test(alias ?? "")) {
      throw new Error("Expected T3_CAMPUS_USAGE_SSH=environment-id=ssh-alias (comma-separated)");
    }
    hosts.set(id, alias);
  }
  async function readOne(id, now) {
    const prev = recent.get(id);
    if (prev && now >= prev.at && now - prev.at < RITMO_MS) return prev.rows;
    let rows = [];
    try {
      const data = await read(hosts.get(id));
      const unique = new Map();
      for (const raw of data.slice(0, TETO_DE_ARQUIVOS)) {
        const q = extrairDoCache(raw);
        if (!q || unique.has(q.provedor)) continue;
        // An instance ID is a join key. It is not an account name.
        unique.set(q.provedor, { ...q, conta: null, provedor: prefixo(id) + q.provedor });
      }
      rows = [...unique.values()];
    } catch {
      // Do not let a failed connection take down the environment's rooms.
    }
    recent.set(id, { at: now, rows });
    return rows;
  }
  return { ...vinculados, async ler(source, context) {
    const { pedacos, agora } = context;
    const eligible = pedacos.ambientes.filter((a) => !a.local && hosts.has(a.id) && a.alcancavel
      && (a.vinculo?.expiraEm == null || a.vinculo.expiraEm > agora));
    for (const id of recent.keys()) if (!eligible.some((a) => a.id === id)) recent.delete(id);
    const [linked, readings] = await Promise.all([
      vinculados.ler(source, context),
      Promise.all(eligible.map((a) => readOne(a.id, agora))),
    ]);
    const ids = new Set(linked.provedores?.map((p) => p.id));
    return { ...linked, cotas: readings.flat().filter((q) => ids.has(q.provedor)) };
  } };
}
