#!/usr/bin/env node
// Biblioteca de atrezo de la fábrica: base + variantes por parámetros.
//   node tools/cartoon/biblioteca/index.mjs lista
//   node tools/cartoon/biblioteca/index.mjs hoja [--out carpeta]     → hoja.svg con todas las variantes a la misma escala
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const CATALOGO = JSON.parse(fs.readFileSync(path.join(HERE, "atrezo.json"), "utf8"));

/** Tipos y variantes disponibles: { escritorio: ["base","viejo",…], … } */
export const listar = () => Object.fromEntries(Object.entries(CATALOGO).filter(([k]) => !k.startsWith("_")).map(([k, v]) => [k, ["base", ...Object.keys(v.variantes ?? {})]]));

/** BASE → variante → ajustes de la escena (cada capa pisa a la anterior; `look` se mezcla clave a clave). */
export function resolver(tipo, variante = "base", ajustes = {}) {
  const def = CATALOGO[tipo]; if (!def || tipo.startsWith("_")) throw new Error(`la biblioteca no tiene «${tipo}» (hay: ${Object.keys(listar()).join(", ")})`);
  const v = variante === "base" ? {} : def.variantes?.[variante];
  if (!v) throw new Error(`«${tipo}» no tiene la variante «${variante}» (hay: ${listar()[tipo].join(", ")})`);
  return { color: ajustes.color ?? v.color ?? def.base.color, look: { ...def.base.look, ...(v.look ?? {}), ...(ajustes.look ?? {}) } };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === "lista") { for (const [t, vs] of Object.entries(listar())) console.log(`${t}: ${vs.join(", ")}`); }
  else if (cmd === "hoja") {
    const out = path.resolve(rest[rest.indexOf("--out") + 1] || "."), C = await import(path.join(HERE, "..", "cartoon.js")); fs.mkdirSync(out, { recursive: true });
    const shapes = [], lab = (text, x, y) => ({ text, x, y, size: 26, fill: "#333", weight: 700, depth: 999 }); let row = 0;
    for (const [tipo, vs] of Object.entries(listar())) {
      vs.forEach((v, i) => {
        const r = resolver(tipo, v), cx = 340 + i * 640, floor = 470 + row * 610;
        if (tipo === "escritorio") shapes.push(...C.prop("escritorio", { x: cx, floorY: floor, s: 0.9, color: r.color, depth: 1, surface: 125, look: r.look }).shapes);
        else shapes.push(...C.prop(tipo, { x: cx, floorY: floor, s: 1.1, color: r.color, depth: 1 }).shapes);
        shapes.push({ d: `M${cx - 300},${floor} h620`, stroke: "#1c1730", lw: 3, depth: -9 }, lab(`${tipo} · ${v}`, cx - 120, floor + 44));
      });
      row++;
    }
    const W = 340 + 4 * 640 - 200, H = 470 + row * 610 - 300;
    fs.writeFileSync(path.join(out, "hoja.svg"), C.toSVG(shapes, { w: W, h: H, bg: "#f6f3ec" })); console.log("→", path.join(out, "hoja.svg"));
  } else { console.error("uso: lista | hoja [--out carpeta]"); process.exit(2); }
}
