#!/usr/bin/env node
// Biblioteca de la fábrica ↔ base de datos de InsForge (tablas public.biblioteca_*; ver migrations/…_create-biblioteca.sql).
//
//   node biblioteca-sync.mjs estado                   qué hay en las semillas, en la copia local y en la base de datos
//   node biblioteca-sync.mjs subir [--dry] [--motivo "texto"]    semillas → base de datos (solo lo que cambió; sube la versión y guarda el historial)
//   node biblioteca-sync.mjs bajar                    base de datos → copia local (.insforge/biblioteca-cache.json), la que usa el motor
//
// Requiere el proyecto vinculado (`npx @insforge/cli link`) y las tablas creadas (`npx @insforge/cli db migrations up` o `db query` con el .sql).
// Solo datos de la biblioteca: nada de claves, rutas del equipo ni videos.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { NPX, NPX_ARGS } from "./bin.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const F = await import(path.join(ROOT, "tools", "cartoon", "biblioteca", "fuente.mjs"));

const lit = (v) => (v == null || v === "" ? "NULL" : typeof v === "number" ? (Number.isFinite(v) ? String(v) : "NULL") : typeof v === "boolean" ? String(v) : `$fv$${String(v).replaceAll("$fv$", "")}$fv$`);
const jsonb = (o) => `$fv$${JSON.stringify(o ?? {}).replaceAll("$fv$", "")}$fv$::jsonb`;
const estable = (o) => JSON.stringify(o, (k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v));

export const TABLAS = {
  personajes: { tabla: "biblioteca_personajes", clave: ["id"], cols: ["id", "nombre", "ficha"], jsonb: ["ficha"], contenido: (r) => ({ nombre: r.nombre, ficha: r.ficha }) },
  atrezo:     { tabla: "biblioteca_atrezo", clave: ["tipo", "variante"], cols: ["tipo", "variante", "descripcion", "color", "look"], jsonb: ["look"], contenido: (r) => ({ descripcion: r.descripcion, color: r.color, look: r.look }) },
  escenas:    { tabla: "biblioteca_escenas", clave: ["id"], cols: ["id", "titulo", "escena"], jsonb: ["escena"], contenido: (r) => ({ titulo: r.titulo, escena: r.escena }) },
  escenarios: { tabla: "biblioteca_escenarios", clave: ["id"], cols: ["id", "descripcion", "definicion"], jsonb: ["definicion"], contenido: (r) => ({ descripcion: r.descripcion, definicion: r.definicion }) },
  epocas:     { tabla: "biblioteca_epocas", clave: ["id"], cols: ["id", "descripcion", "definicion"], jsonb: ["definicion"], contenido: (r) => ({ descripcion: r.descripcion, definicion: r.definicion }) },
  rasgos:     { tabla: "biblioteca_rasgos", clave: ["id"], cols: ["id", "descripcion", "definicion"], jsonb: ["definicion"], contenido: (r) => ({ descripcion: r.descripcion, definicion: r.definicion }) },
  climas:     { tabla: "biblioteca_climas", clave: ["id"], cols: ["id", "descripcion", "definicion"], jsonb: ["definicion"], contenido: (r) => ({ descripcion: r.descripcion, definicion: r.definicion }) },
};
const claveDe = (def, r) => def.clave.map((k) => r[k]).join("/");

/** Compara semillas con lo que hay en la base de datos. → { nuevos, cambiados, iguales } por tabla (existentes: filas con su versión). */
export function diferencias(semilla, existentes) {
  const out = {};
  for (const [nombre, def] of Object.entries(TABLAS)) {
    const ex = new Map((existentes[nombre] ?? []).map((r) => [claveDe(def, r), r])), d = { nuevos: [], cambiados: [], iguales: [] };
    for (const r of semilla[nombre] ?? []) {
      const e = ex.get(claveDe(def, r));
      if (!e) d.nuevos.push({ ...r, version: 1 });
      else if (estable(def.contenido(e)) !== estable(def.contenido(r))) d.cambiados.push({ ...r, version: (e.version ?? 1) + 1 });
      else d.iguales.push(r);
    }
    out[nombre] = d;
  }
  return out;
}

/** SQL de subida: un upsert por tabla y un registro de historial por fila nueva o cambiada. */
export function sqlSubida(dif, motivo = null) {
  const sql = [];
  for (const [nombre, def] of Object.entries(TABLAS)) {
    const filas = [...dif[nombre].nuevos, ...dif[nombre].cambiados]; if (!filas.length) continue;
    const cols = [...def.cols, "version"], vals = filas.map((r) => `(${cols.map((c) => (def.jsonb.includes(c) ? jsonb(r[c]) : lit(r[c]))).join(",")})`).join(",");
    sql.push(`INSERT INTO public.${def.tabla} (${cols.join(",")}) VALUES ${vals} ON CONFLICT (${def.clave.join(",")}) DO UPDATE SET ${cols.filter((c) => !def.clave.includes(c)).map((c) => `${c}=EXCLUDED.${c}`).join(",")}, updated_at=now()`);
    sql.push(`INSERT INTO public.biblioteca_historial (tabla, clave, version, contenido, motivo) VALUES ${filas.map((r) => `(${lit(nombre)},${lit(claveDe(def, r))},${r.version},${jsonb(def.contenido(r))},${lit(motivo)})`).join(",")}`);
  }
  return sql;
}

function cli(args, timeoutMs = 90000) {
  return new Promise((resolve) => {
    const p = spawn(NPX, [...NPX_ARGS, "-y", "@insforge/cli", ...args], { cwd: ROOT, windowsHide: true, env: { ...process.env, NO_COLOR: "1" } });
    let out = "", err = ""; const t = setTimeout(() => p.kill(), timeoutMs);
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => resolve({ ok: false, out, err: e.message }));
    p.on("close", (code) => { clearTimeout(t); resolve({ ok: code === 0, out, err }); });
  });
}
const vinculado = () => fs.existsSync(path.join(ROOT, ".insforge", "project.json"));
async function consulta(sql) {
  const r = await cli(["--json", "db", "query", sql]); if (!r.ok) throw new Error((r.err || r.out).split("\n").filter(Boolean).slice(-1)[0]?.slice(0, 240) ?? "falló la consulta");
  const j = JSON.parse(r.out.slice(r.out.indexOf("{"))); return j.rows ?? [];
}
/** Lo que hay en la base de datos (o null si las tablas aún no existen). */
export async function leerBD() {
  const out = {};
  for (const [nombre, def] of Object.entries(TABLAS)) out[nombre] = await consulta(`SELECT * FROM public.${def.tabla} ORDER BY ${def.clave.join(",")}`);
  return out;
}

export async function subir({ dry = false, motivo = null } = {}) {
  if (!vinculado()) throw new Error("el proyecto no está vinculado a InsForge (npx @insforge/cli link)");
  const dif = diferencias(F.filasSemilla(), await leerBD()), sql = sqlSubida(dif, motivo);
  const resumen = Object.fromEntries(Object.entries(dif).map(([k, d]) => [k, { nuevos: d.nuevos.length, cambiados: d.cambiados.length, iguales: d.iguales.length }]));
  if (dry || !sql.length) return { resumen, ejecutado: false, sentencias: sql.length };
  for (const q of sql) { const r = await cli(["db", "query", q]); if (!r.ok) throw new Error((r.err || r.out).split("\n").filter(Boolean).slice(-1)[0]?.slice(0, 240) ?? "falló la subida"); }
  return { resumen, ejecutado: true, sentencias: sql.length };
}
export async function bajar() {
  if (!vinculado()) throw new Error("el proyecto no está vinculado a InsForge");
  const bd = await leerBD(), c = { bajadoEn: new Date().toISOString(), ...bd };
  if (!bd.atrezo.length && !bd.personajes.length) throw new Error("la base de datos no tiene biblioteca todavía (sube las semillas con «subir»)");
  fs.mkdirSync(path.dirname(F.RUTA_CACHE), { recursive: true }); fs.writeFileSync(F.RUTA_CACHE, JSON.stringify(c)); return Object.fromEntries(Object.keys(TABLAS).map((k) => [k, bd[k].length]));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [cmd, ...rest] = process.argv.slice(2), motivo = rest.includes("--motivo") ? rest[rest.indexOf("--motivo") + 1] : null;
  try {
    if (cmd === "estado") {
      const s = F.filasSemilla(); console.log(`semillas: ${s.personajes.length} personajes · ${s.atrezo.length} piezas de atrezo · ${s.escenas.length} escenas · ${s.escenarios.length} escenarios · ${s.climas.length} climas · ${s.epocas.length} épocas · ${s.rasgos.length} rasgos`); console.log(`el motor lee de: ${F.modo() === "bd" ? "la copia local de la base de datos" : "las semillas del repositorio"}`);
      if (vinculado()) { try { const bd = await leerBD(); console.log(`base de datos: ${bd.personajes.length} personajes · ${bd.atrezo.length} atrezo · ${bd.escenas.length} escenas · ${bd.escenarios.length} escenarios · ${bd.climas.length} climas · ${bd.epocas.length} épocas · ${bd.rasgos.length} rasgos`); } catch (e) { console.log(`base de datos: sin tablas todavía (${e.message})`); } } else console.log("base de datos: proyecto no vinculado");
    } else if (cmd === "subir") { const r = await subir({ dry: rest.includes("--dry"), motivo }); console.log(JSON.stringify(r, null, 1)); }
    else if (cmd === "bajar") console.log("copia local actualizada:", JSON.stringify(await bajar()));
    else { console.error("uso: estado | subir [--dry] [--motivo texto] | bajar"); process.exit(2); }
  } catch (e) { console.error("❌", e.message); process.exit(1); }
}
