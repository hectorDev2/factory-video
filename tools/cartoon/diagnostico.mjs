// Imagen limpia (para el video) e imagen de diagnóstico (con guías de planos) de un fotograma de una escena.
// uso: node tools/cartoon/diagnostico.mjs escena.json [--t 0] [--out carpeta] [--nombre base]
// La limpia nunca lleva guías ni subtítulos; las guías (bandas de plano, línea de suelo, y de los pies) solo existen en la de diagnóstico.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validarEscena, crearEscena } from "./escena.mjs";
import * as C from "./cartoon.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export function navegador() {   // chrome-headless-shell: CHROME_PATH, o el que haya en las cachés habituales
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  for (const raiz of [path.join(os.homedir(), ".cache/hyperframes/chrome/chrome-headless-shell"), path.join(os.homedir(), "Library/Caches/ms-playwright"), path.join(os.homedir(), ".cache/ms-playwright")]) {
    if (!fs.existsSync(raiz)) continue;
    const buscar = (d, n = 0) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isFile() && e.name === "chrome-headless-shell") return p; if (e.isDirectory() && n < 4) { const r = buscar(p, n + 1); if (r) return r; } } };
    const r = buscar(raiz); if (r) return r;
  }
  throw new Error("no encuentro chrome-headless-shell: define CHROME_PATH");
}

export const guias = (spec, meta) => {   // HTML superpuesto: solo para diagnóstico
  const y0 = meta.suelo, top = Math.max(0, y0 - 300);
  const banda = (a, b, col, txt) => `<div style="position:absolute;left:0;width:${meta.w}px;top:${a}px;height:${b - a}px;background:${col};border-top:3px dashed #fff"><b style="position:absolute;left:14px;top:8px;color:#fff;font:700 30px sans-serif;text-shadow:0 0 6px #000">${txt}</b></div>`;
  const pies = (spec.personajes ?? []).map((c) => { const y = c.pies ?? y0, x = c.x ?? 0; return `<div style="position:absolute;left:${x - 70}px;top:${y - 2}px;width:140px;border-top:4px solid #ffd400"></div><b style="position:absolute;left:${x + 78}px;top:${y - 18}px;color:#ffd400;font:700 26px sans-serif;text-shadow:0 0 5px #000">${c.id} · ${y}</b>`; }).join("");
  return banda(0, top, "rgba(80,120,255,.12)", "FONDO") + banda(top, y0, "rgba(60,200,90,.14)", `CASAS · base común y=${y0}`) + banda(y0, meta.h, "rgba(255,170,40,.14)", "PLAZA · personajes") + pies;
};

export async function generar(spec, { t = 0, out = ".", nombre = "escena" } = {}) {
  const bad = validarEscena(spec); if (bad.length) throw new Error("escena inválida:\n - " + bad.join("\n - "));
  const limpia = { ...spec }; delete limpia.subtitulos;   // el subtítulo es texto: no entra en la imagen limpia
  const sc = crearEscena(limpia), { meta } = sc, svg = C.toSVG(sc.frame(t).shapes, { w: meta.w, h: meta.h, bg: meta.fondo });
  if (/<text|stroke-dasharray|<foreignObject/.test(svg)) throw new Error("la imagen limpia tiene texto o líneas punteadas");
  const { chromium } = await import(path.join(HERE, "../../node_modules/playwright/index.mjs"));
  const b = await chromium.launch({ executablePath: navegador() }), pg = await b.newPage({ viewport: { width: meta.w, height: meta.h } });
  fs.mkdirSync(out, { recursive: true });
  const f = { limpia: path.join(out, `${nombre}-final.png`), diagnostico: path.join(out, `${nombre}-diagnostico.png`) };
  await pg.setContent(`<body style="margin:0">${svg}</body>`); await pg.screenshot({ path: f.limpia, clip: { x: 0, y: 0, width: meta.w, height: meta.h } });
  await pg.setContent(`<body style="margin:0"><div style="position:relative;width:${meta.w}px;height:${meta.h}px">${svg}${guias(spec, meta)}</div></body>`); await pg.screenshot({ path: f.diagnostico, clip: { x: 0, y: 0, width: meta.w, height: meta.h } });
  await b.close(); return f;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [file, ...rest] = process.argv.slice(2), opt = (k, d) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : d; };
  if (!file) { console.error("uso: node tools/cartoon/diagnostico.mjs escena.json [--t 0] [--out carpeta] [--nombre base]"); process.exit(2); }
  const f = await generar(JSON.parse(fs.readFileSync(file, "utf8")), { t: Number(opt("--t", 0)), out: path.resolve(opt("--out", ".")), nombre: opt("--nombre", path.basename(file, ".json")) });
  console.log("✅ limpia:", f.limpia, "\n✅ diagnóstico:", f.diagnostico);
}
