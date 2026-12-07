import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { revisarStoryboard, motionPrompt } from "../motion-ai.mjs";

test("storyboard: rangos contiguos que suman la duración", () => {
  const ok = revisarStoryboard("**Escena 1 · A** — 0:00–0:04\n**Escena 2 · B** — 0:04–0:11\n**Escena 3 · C** — 0:11–0:30", 30);
  assert.equal(ok.ok, true); assert.deepEqual(ok.rangos, [[0, 4], [4, 11], [11, 30]]);
});
test("storyboard: detecta huecos, solapes, inicio distinto de 0 y duración errónea", () => {
  assert.match(revisarStoryboard("- **E1** 0–4 s\n- **E2** 5–30 s", 30).problemas.join(), /hueco de 1\.00 s/);
  assert.match(revisarStoryboard("- **E1** 0–5 s\n- **E2** 4–30 s", 30).problemas.join(), /solape/);
  assert.match(revisarStoryboard("- **E1** 1–4 s\n- **E2** 4–30 s", 30).problemas.join(), /no en 0/);
  assert.match(revisarStoryboard("- **E1** 0–4 s\n- **E2** 4–25 s", 30).problemas.join(), /pedido es de 30 s/);
  assert.equal(revisarStoryboard("sin escenas", 30).ok, null);
});
test("storyboard: una cabecera con números («zona segura y 260–1480») no cuenta como escena", () => {
  const r = revisarStoryboard("30.0 s · 1080 × 1920 · zona segura y 260–1480\n\n**Escena 1** — 0–4 s\n- En pantalla: 2–3 cosas\n**Escena 2** — 4–30 s", 30);
  assert.equal(r.ok, true); assert.deepEqual(r.rangos, [[0, 4], [4, 30]]);
});
test("el storyboard del video stickman cuadra con sus 48 s", () => {
  assert.equal(revisarStoryboard(fs.readFileSync(new URL("../docs/stickman-fabrica/storyboard.md", import.meta.url), "utf8"), 48).ok, true);
});
test("el encargo de motion pide storyboard con rangos y apunta a las reglas de movimiento", () => {
  const p = motionPrompt({ root: "/r", req: { brief: "x", format: "9x16", seconds: 12, client: "c", name: "n" }, project: "/r/motion/c-n", tpl: null, info: { profile: {}, photos: [] } });
  assert.match(p, /motion-reglas\/reglas-de-movimiento\.md/); assert.match(p, /rango de tiempo/); assert.match(p, /exactamente en 12 s/); assert.match(p, /entradas de ~0,5 s con rebote/);
  assert.ok(fs.existsSync(new URL("../motion-reglas/reglas-de-movimiento.md", import.meta.url)));
});
