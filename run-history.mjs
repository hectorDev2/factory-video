import fs from "node:fs/promises";
import path from "node:path";

// Conservar el orden del directorio incluso cuando terminan primero los archivos chicos.
async function mapLimit(items, fn) {
  const result = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      result[index] = await fn(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(8, items.length) }, worker));
  return result;
}

function resumen(g) {
  if (!g?.req?.client || g.kind === "rerender") return null;
  const { client, name, format, engine } = g.req;
  const { id, kind, status, phase, pct, error, limit, createdAt, finishedAt, updatedAt, startedAt,
    pid, cancelled, outputs, project, stage, experimental, retryAt, dismissed } = g;
  return { id, kind, status, phase, pct, error, limit, createdAt, finishedAt, updatedAt, startedAt,
    pid, cancelled, outputs, project, stage, experimental, retryAt, dismissed,
    req: { client, name, format, engine }, last: g.activity?.at(-1) ?? null };
}

export function createRunHistory(dir, output, { readFile = fs.readFile } = {}) {
  let cache = new Map(), pending;

  async function scan() {
    let names;
    try { names = await fs.readdir(dir); }
    catch (e) {
      if (e.code !== "ENOENT") throw e;
      cache.clear();
      return [];
    }
    const fresh = new Map();
    const rows = await mapLimit(names.filter(name => name.endsWith(".json")), async name => {
      const file = path.join(dir, name);
      try {
        const s = await fs.stat(file, { bigint: true });
        if (!s.isFile()) return null;
        const key = [s.dev, s.ino, s.size, s.ctimeNs, s.mtimeNs].join(":");
        let entry = cache.get(name);
        if (entry?.key !== key) {
          const data = await readFile(file, "utf8");
          let run = null;
          try { run = resumen(JSON.parse(data)); } catch { /* escritura incompleta */ }
          entry = { key, run };
        }
        fresh.set(name, entry);
        return entry.run;
      } catch { return null; } // Desapareció durante el barrido: reintentar en la próxima consulta.
    });
    cache = fresh;
    return rows.filter(Boolean).sort((a, b) => b.createdAt - a.createdAt);
  }

  return async function listar() {
    // Compartir sólo el barrido; PID, tiempo, salidas y lista final son propios de cada consulta.
    pending ??= scan().finally(() => { pending = undefined; });
    const all = await pending;
    const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    const runs = await mapLimit(all.slice(0, 30), async (g) => {
      // Solo cuenta como «en proceso» lo que de verdad está vivo: si su proceso murió, se marca como fallido;
      // y se oculta lo fallido que ya no importa (descartado, video ya hecho después o el mismo video terminó).
      let { status, error } = g;
      if (["trabajando", "en cola"].includes(status)) {
        if (g.pid && !alive(g.pid)) { status = "falló"; error = "El proceso se detuvo inesperadamente."; }
        else if (!g.pid && Date.now() - g.createdAt > 120000) { status = "falló"; error = "El proceso nunca arrancó."; }
      }
      const out = path.join(output, "ia", g.req.client, `${g.req.name}.mp4`);
      const made = status === "falló" && await fs.stat(out).then(s => s.mtimeMs > g.createdAt, () => false);
      const newer = status === "falló" && all.some((x) => x.id !== g.id && x.req.client === g.req.client && x.req.name === g.req.name && x.createdAt > g.createdAt);
      const stalled = status === "trabajando" && g.updatedAt && Date.now() - g.updatedAt > 15 * 60000;
      return { id: g.id, kind: g.kind, status, phase: g.phase, pct: g.pct, error: error ?? g.error, limit: g.limit, createdAt: g.createdAt, name: g.req.name, finishedAt: g.finishedAt, updatedAt: g.updatedAt, startedAt: g.startedAt, pid: g.pid, alive: !!g.pid && alive(g.pid), last: g.last, cancelled: !!g.cancelled, canResume: g.kind === "film" || (g.kind === "clip" && g.req?.engine === "lemo"),
               client: g.req.client, format: g.req.format, outputs: g.outputs ?? [], project: g.project, stage: g.stage ?? null, experimental: g.experimental, stalled, retryAt: g.retryAt ?? null,
               hidden: !!g.dismissed || (status === "falló" && (made || newer)) };
    });
    return runs.filter(g => !g.hidden).slice(0, 12);
  };
}
