import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { appFiles } from "../ui-assets.mjs";

const ui = ["index.html", ...appFiles].map(file => fs.readFileSync(new URL("../ui/" + file, import.meta.url), "utf8")).join("");

test("Google Flow workflow accepts per-scene image and video materials", () => {
  assert.ok(ui.includes("Google Flow"));
  assert.ok(ui.includes("flowScenes"));
  assert.ok(ui.includes('accept="image/*"'));
  assert.ok(ui.includes('accept="video/*"'));
  assert.ok(ui.includes("flow-${slug(name)"));
  assert.ok(ui.includes("/api/media/upload?${q}"));
  assert.ok(ui.includes("Instrucciones para Claude"));
});

test("six-pose workflow accepts a full timed script and one six-pose sheet per scene", () => {
  assert.ok(ui.includes('data-m="poses"'));
  assert.ok(ui.includes("poseScenes"));
  assert.ok(ui.includes('class="pose-image" type="file" accept="image/*"'));
  assert.ok(ui.includes("poseManifest"));
  assert.ok(ui.includes('script: $("#guScript").value.trim()'));
  assert.ok(!ui.includes("pose-narration"));
  assert.ok(!ui.includes("pose-key"));
});

test("Flow: el plan de clips reparte la duración en clips de hasta 8 s", async () => {
  const { planClips } = await import("../flow.mjs");
  const a = planClips(60, 8);
  assert.equal(a.count, 8);
  assert.deepEqual(a.seconds, [8, 8, 8, 8, 8, 8, 8, 4]);
  assert.equal(a.seconds.reduce((x, y) => x + y), 60);
  assert.equal(planClips(60, 6).count, 10);
  assert.equal(planClips(60, 99).clip, 8); // nunca más del máximo de Flow
  assert.equal(planClips(30).count, 4);
});

test("Flow: cada escena tiene prompt de imagen y de animación y el resumen de clips", () => {
  assert.ok(ui.includes("flow-imgp") && ui.includes("flow-anip"));
  assert.ok(ui.includes("/api/flow/plan"));
  assert.ok(ui.includes("necesitas generar"));
});

test("Flow: la música compuesta por código es la misma con la misma partitura", async (t) => {
  const fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path");
  const { componer } = await import("../tools/musica-epica.mjs");
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "mus-")), partitura = { dur: 2, secciones: [{ de: 0, a: 2, tipo: "cuerdas", acordes: ["Dm"] }], golpes: [{ t: 0.5 }] };
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  componer(partitura, path.join(d, "a.wav")); componer(partitura, path.join(d, "b.wav"));
  assert.ok(fs.statSync(path.join(d, "a.wav")).size > 10000);
  assert.deepEqual(fs.readFileSync(path.join(d, "a.wav")), fs.readFileSync(path.join(d, "b.wav")));
});

test("Flow: la hoja de señales de Too Slow tiene narración, música y efectos dentro de la duración del video", async () => {
  const fs = await import("node:fs");
  const h = JSON.parse(fs.readFileSync(new URL("../docs/flow/too-slow.audio.json", import.meta.url), "utf8"));
  assert.ok(h.narracion.length >= 5 && h.efectos.length >= 10 && h.musica.secciones.length >= 5);
  for (const n of h.narracion) assert.ok(n.at >= 0 && n.fin > n.at && n.fin <= h.musica.dur, n.id);
  for (const e of h.efectos) assert.ok(e.at >= 0 && e.at < h.musica.dur, e.ear);
  for (let i = 1; i < h.narracion.length; i++) assert.ok(h.narracion[i].at >= h.narracion[i - 1].fin, "las frases no se pisan");
});
