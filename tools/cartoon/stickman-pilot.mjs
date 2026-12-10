#!/usr/bin/env node
// Render de prueba deterministicamente: dos pasos, frenada, giro de cabeza y saludo. Sin IA ni modelos externos.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeStickmanBody, renderSvgAt, DURATION } from "./stickman.mjs";

export function renderPilot(outDir, fps = 24) {
  if (!Number.isInteger(fps) || fps < 12 || fps > 60) throw new RangeError("fps debe ser un entero entre 12 y 60");
  fs.mkdirSync(outDir, { recursive: true });
  const body = makeStickmanBody(), count = Math.round(DURATION * fps);
  for (let i = 0; i < count; i++) fs.writeFileSync(path.join(outDir, `f${String(i).padStart(4, "0")}.svg`), renderSvgAt(body, i / fps));
  const report = { style: "stickman-vectorial", duration: DURATION, fps, frames: count, resolution: "720x1280", usesMachineLearning: false, actions: ["anticipa", "camina dos pasos", "frena y se asienta", "mira a cámara", "saluda"] };
  fs.writeFileSync(path.join(outDir, "informe.json"), JSON.stringify(report, null, 2) + "\n");
  return report;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const out = path.resolve(process.argv[2] ?? "output/stickman-pilot"), fps = Number(process.argv[3] ?? 24);
  try { const r = renderPilot(out, fps); console.log(`✅ ${r.frames} SVG · ${r.duration}s · ${r.resolution} · ${r.fps}fps → ${out}`); }
  catch (error) { console.error(`❌ ${error.message}`); process.exitCode = 1; }
}
