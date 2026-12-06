// De dónde lee el motor la biblioteca: la copia local de la base de datos (.insforge/biblioteca-cache.json, la baja `biblioteca-sync.mjs bajar`)
// o, si no existe, las SEMILLAS del repositorio (characters/*.json, biblioteca/atrezo.json, escenas/*.json). FABRICA_BIBLIOTECA=semilla fuerza
// las semillas (las pruebas lo usan para ser deterministas).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url)), CARTOON = path.join(HERE, ".."), ROOT = path.join(CARTOON, "..", "..");
export const RUTA_CACHE = path.join(ROOT, ".insforge", "biblioteca-cache.json");
const leer = (f) => JSON.parse(fs.readFileSync(f, "utf8"));

export function cache() {
  if (process.env.FABRICA_BIBLIOTECA === "semilla" || !fs.existsSync(RUTA_CACHE)) return null;
  try { const c = leer(RUTA_CACHE); return c && typeof c === "object" ? c : null; } catch { return null; }
}
export const modo = () => (cache() ? "bd" : "semilla");

// ─── semillas ───
const semillaPersonajes = () => Object.fromEntries(fs.readdirSync(path.join(CARTOON, "characters")).filter((f) => f.endsWith(".json")).map((f) => [f.replace(/\.json$/, ""), leer(path.join(CARTOON, "characters", f))]));
const semillaAtrezoCat = () => leer(path.join(HERE, "atrezo.json"));
const semillaEscenas = () => { const d = path.join(CARTOON, "escenas"); return Object.fromEntries((fs.existsSync(d) ? fs.readdirSync(d) : []).filter((f) => f.endsWith(".json")).map((f) => [f.replace(/\.json$/, ""), leer(path.join(d, f))])); };

/** Catálogo de atrezo en forma { tipo: { base: {color, look}, variantes: { nombre: {descripcion, color, look} } } }. */
export function atrezo() {
  const c = cache(); if (!c?.atrezo?.length) return semillaAtrezoCat();
  const out = {};
  for (const r of c.atrezo.filter((x) => x.activo !== false)) {
    const t = (out[r.tipo] ??= { base: { color: null, look: {} }, variantes: {} });
    if (r.variante === "base") t.base = { color: r.color, look: r.look ?? {} }; else t.variantes[r.variante] = { descripcion: r.descripcion, color: r.color, look: r.look ?? {} };
  }
  return out;
}
export function personajes() { const c = cache(); return c?.personajes?.length ? Object.fromEntries(c.personajes.filter((x) => x.activo !== false).map((r) => [r.id, r.ficha])) : semillaPersonajes(); }
export function escenas() { const c = cache(); return c?.escenas?.length ? Object.fromEntries(c.escenas.filter((x) => x.activo !== false).map((r) => [r.id, r.escena])) : semillaEscenas(); }
export const ficha = (id) => { const f = personajes()[id]; if (!f) throw new Error(`ficha desconocida: ${id}`); return f; };

const semillaDef = (f) => { const j = leer(path.join(HERE, f)); return Object.fromEntries(Object.entries(j).filter(([k]) => !k.startsWith("_"))); };
export function escenarios() { const c = cache(); return c?.escenarios?.length ? Object.fromEntries(c.escenarios.filter((x) => x.activo !== false).map((r) => [r.id, r.definicion])) : semillaDef("escenarios.json"); }
export function epocas() { const c = cache(); return c?.epocas?.length ? Object.fromEntries(c.epocas.filter((x) => x.activo !== false).map((r) => [r.id, r.definicion])) : semillaDef("epocas.json"); }
export function rasgos() { const c = cache(); return c?.rasgos?.length ? Object.fromEntries(c.rasgos.filter((x) => x.activo !== false).map((r) => [r.id, r.definicion])) : semillaDef("rasgos.json"); }
export function climas() { const c = cache(); return c?.climas?.length ? Object.fromEntries(c.climas.filter((x) => x.activo !== false).map((r) => [r.id, r.definicion])) : semillaDef("climas.json"); }

/** Semillas como filas de las tablas (lo que `subir` compara y envía). */
export function filasSemilla() {
  const cat = semillaAtrezoCat(), atrezoRows = [];
  for (const [tipo, d] of Object.entries(cat)) { if (tipo.startsWith("_")) continue; atrezoRows.push({ tipo, variante: "base", descripcion: "base", color: d.base.color, look: d.base.look ?? {} }); for (const [v, x] of Object.entries(d.variantes ?? {})) atrezoRows.push({ tipo, variante: v, descripcion: x.descripcion ?? null, color: x.color ?? null, look: x.look ?? {} }); }
  return { personajes: Object.entries(semillaPersonajes()).map(([id, f]) => ({ id, nombre: f.name ?? f.id ?? id, ficha: f })), atrezo: atrezoRows, escenas: Object.entries(semillaEscenas()).map(([id, e]) => ({ id, titulo: e.meta?.titulo ?? id, escena: e })),
    escenarios: Object.entries(semillaDef("escenarios.json")).map(([id, d]) => ({ id, descripcion: d.descripcion ?? null, definicion: d })), climas: Object.entries(semillaDef("climas.json")).map(([id, d]) => ({ id, descripcion: d.descripcion ?? null, definicion: d })),
    epocas: Object.entries(semillaDef("epocas.json")).map(([id, d]) => ({ id, descripcion: d.nombre ?? null, definicion: d })), rasgos: Object.entries(semillaDef("rasgos.json")).map(([id, d]) => ({ id, descripcion: d.descripcion ?? null, definicion: d })) };
}
