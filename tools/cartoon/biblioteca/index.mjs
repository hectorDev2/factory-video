#!/usr/bin/env node
// Biblioteca de atrezo de la fábrica: base + variantes por parámetros.
//   node tools/cartoon/biblioteca/index.mjs lista
//   node tools/cartoon/biblioteca/index.mjs hoja [--out carpeta]     → hoja.svg con todas las variantes a la misma escala
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
import { atrezo, modo } from "./fuente.mjs";
export { modo };

/** Tipos y variantes disponibles: { escritorio: ["base","viejo",…], … } */
export const listar = () => Object.fromEntries(Object.entries(atrezo()).filter(([k]) => !k.startsWith("_")).map(([k, v]) => [k, ["base", ...Object.keys(v.variantes ?? {})]]));

/** BASE → variante → ajustes de la escena (cada capa pisa a la anterior; `look` se mezcla clave a clave). */
export function resolver(tipo, variante = "base", ajustes = {}) {
  const def = atrezo()[tipo]; if (!def || tipo.startsWith("_")) throw new Error(`la biblioteca no tiene «${tipo}» (hay: ${Object.keys(listar()).join(", ")})`);
  const v = variante === "base" ? {} : def.variantes?.[variante];
  if (!v) throw new Error(`«${tipo}» no tiene la variante «${variante}» (hay: ${listar()[tipo].join(", ")})`);
  return { color: ajustes.color ?? v.color ?? def.base.color, look: { ...def.base.look, ...(v.look ?? {}), ...(ajustes.look ?? {}) } };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === "lista") { for (const [t, vs] of Object.entries(listar())) console.log(`${t}: ${vs.join(", ")}`); }
  else if (cmd === "hoja") {
    const out = path.resolve(rest[rest.indexOf("--out") + 1] || "."), C = await import(path.join(HERE, "..", "cartoon.js")), O = await import(path.join(HERE, "..", "objetos.mjs")); fs.mkdirSync(out, { recursive: true });
    const shapes = [], lab = (text, x, y) => ({ text, x, y, size: 26, fill: "#333", weight: 700, depth: 999 }); let row = 0;
    for (const [tipo, vs] of Object.entries(listar())) {
      vs.forEach((v, i) => {
        const r = resolver(tipo, v), cx = 340 + i * 640, floor = 470 + row * 610;
        if (O.TIPOS_MANO.includes(tipo)) shapes.push(...O.objetoMano(tipo, { gx: cx - 120, gy: floor - 250, H: 520, color: r.color }));
        else if (O.TIPOS_PIEZA.includes(tipo)) shapes.push(...O.pieza(tipo, { x: cx, floorY: floor, H: 520 * 1.3, color: r.color }));
        else if (tipo === "escritorio") shapes.push(...C.prop("escritorio", { x: cx, floorY: floor, s: 0.9, color: r.color, depth: 1, surface: 125, look: r.look }).shapes);
        else shapes.push(...C.prop(tipo, { x: cx, floorY: floor, s: 1.1, color: r.color, depth: 1 }).shapes);
        shapes.push({ d: `M${cx - 300},${floor} h620`, stroke: "#1c1730", lw: 3, depth: -9 }, lab(`${tipo} · ${v}`, cx - 120, floor + 44));
      });
      row++;
    }
    const W = 340 + 4 * 640 - 200, H = 470 + row * 610 - 300;
    fs.writeFileSync(path.join(out, "hoja.svg"), C.toSVG(shapes, { w: W, h: H, bg: "#f6f3ec" })); console.log("→", path.join(out, "hoja.svg"));
  } else if (cmd === "vestuario") {   // hoja de vestuario: cada personaje con todas sus ropas, de pie y a la misma escala
    const out = path.resolve(rest[rest.indexOf("--out") + 1] || "."), C = await import(path.join(HERE, "..", "cartoon.js")), A = await import(path.join(HERE, "..", "..", "anatomy.js")), V = await import("./vestuario.mjs"), FU = await import("./fuente.mjs");
    fs.mkdirSync(out, { recursive: true }); const shapes = [], cw = 250, rowH = 470; let r = 0, maxc = 0;
    for (const [id, base] of Object.entries(FU.personajes())) {
      V.vestuarios(base).forEach((n, k) => {
        const ch = C.makeCharacter(V.vestir(base, n)), sc = 330 / ch.body.height, cx = 150 + k * cw, y = 120 + 340 + r * rowH, Bt = A.bodyInView(ch.body, "tres");
        shapes.push(...C.drawCharacter(ch, A.pose(Bt, { ...A.POSES.de_pie(), view: "tres" }), { x: cx, y, scale: sc, view: "tres", expression: "neutral" }), { text: n, x: cx, y: y + 36, size: 22, fill: "#333", weight: 700, depth: 999 });
        maxc = Math.max(maxc, k + 1);
      });
      shapes.push({ text: id, x: 24, y: 150 + r * rowH, size: 26, fill: "#111", weight: 800, align: "left", depth: 999 }); r++;
    }
    fs.writeFileSync(path.join(out, "vestuario.svg"), C.toSVG(shapes, { w: 150 + maxc * cw, h: 120 + r * rowH + 20, bg: "#f6f3ec" })); console.log("→", path.join(out, "vestuario.svg"));
  } else if (cmd === "epocas") {   // una lámina por época: su decorado y todos sus trajes, repartidos entre los cuatro personajes
    const out = path.resolve(rest[rest.indexOf("--out") + 1] || "."), C = await import(path.join(HERE, "..", "cartoon.js")), A = await import(path.join(HERE, "..", "..", "anatomy.js")), V = await import("./vestuario.mjs"), FU = await import("./fuente.mjs"), DEC = await import(path.join(HERE, "..", "decorados.mjs"));
    fs.mkdirSync(out, { recursive: true }); const fichas = Object.values(FU.personajes()), esc = FU.escenarios(), solo = rest.includes("--solo") ? rest[rest.indexOf("--solo") + 1] : null;
    for (const [eid, ep] of Object.entries(FU.epocas())) {
      if (solo && solo !== eid) continue;
      const e0 = esc[ep.escenarios[0]], shapes = e0?.constructor === "decorado" ? DEC.decorado(e0.tipo, { hora: e0.hora ?? "dia" }) : C.street({ W: 1920, H: 1080, floorY: 900, palette: C.PALETTES[e0?.paleta ?? "atardecer"] }), names = Object.keys(ep.trajes), n = names.length, gap = 1920 / n;
      names.forEach((t, i) => {
        const ch = C.makeCharacter(V.vestir(fichas[i % fichas.length], `${eid}/${t}`)), sc = 500 / ch.body.height, view = "tres", Bt = A.bodyInView(ch.body, view);
        shapes.push(...C.drawCharacter(ch, A.pose(Bt, { ...A.POSES.de_pie(), view }), { x: gap * (i + 0.5), y: 900, scale: sc, view, facing: i % 2 ? -1 : 1, expression: "neutral", depth: i * 0.01 }), { text: t.replaceAll("_", " "), x: gap * (i + 0.5), y: 960, size: 26, fill: "#1b1730", stroke: "#fff", lw: 7, weight: 800, depth: 999 });
      });
      shapes.push({ text: ep.nombre, x: 960, y: 52, size: 44, fill: "#fff", stroke: "#1b1730", lw: 10, weight: 800, depth: 999 });
      fs.writeFileSync(path.join(out, `${eid}.svg`), C.toSVG(shapes, { w: 1920, h: 1080 })); console.log("→", `${eid}.svg`);
    }
  } else { console.error("uso: lista | hoja | vestuario | epocas [--out carpeta] [--solo siglo17]"); process.exit(2); }
}
