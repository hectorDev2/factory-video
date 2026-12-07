// Convierte una carpeta de SVG (f0000.svg…) en PNG con Chrome sin ventana y los une en mp4 con ffmpeg.
// uso: node tools/cartoon/render.mjs carpeta_svg salida.mp4 [fps=24] [ancho=1080] [alto=1920] [--png carpeta]     (sin .mp4: solo PNG)
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { navegador } from "./diagnostico.mjs";

export async function aPng(dirSvg, dirPng, w, h, { patron = /\.svg$/ } = {}) {
  const { chromium } = await import(path.join(path.dirname(fileURLToPath(import.meta.url)), "../../node_modules/playwright/index.mjs"));
  fs.mkdirSync(dirPng, { recursive: true });
  const b = await chromium.launch({ executablePath: navegador() }), pg = await b.newPage({ viewport: { width: w, height: h } });
  const files = fs.readdirSync(dirSvg).filter((f) => patron.test(f)).sort();
  for (const f of files) { await pg.setContent(`<body style="margin:0">${fs.readFileSync(path.join(dirSvg, f), "utf8")}</body>`); await pg.screenshot({ path: path.join(dirPng, f.replace(/\.svg$/, ".png")), clip: { x: 0, y: 0, width: w, height: h } }); }
  await b.close(); return files.length;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const a = process.argv.slice(2), k = a.indexOf("--png"), pngDir = k >= 0 ? path.resolve(a.splice(k, 2)[1]) : null;
  const [src, out, fps = 24, w = 1080, h = 1920] = a;
  if (!src) { console.error("uso: node tools/cartoon/render.mjs carpeta_svg salida.mp4 [fps] [ancho] [alto] [--png carpeta]"); process.exit(2); }
  const png = pngDir ?? fs.mkdtempSync(path.join(os.tmpdir(), "render-png-")), n = await aPng(path.resolve(src), png, +w, +h);
  console.log(`✅ ${n} PNG → ${png}`);
  if (out?.endsWith(".mp4")) {
    const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(fps), "-i", path.join(png, "f%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "17", path.resolve(out)], { stdio: "inherit" });
    if (r.status) process.exit(r.status); console.log(`✅ ${out}`);
  }
}
