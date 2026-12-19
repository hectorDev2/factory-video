import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizarPlan, frasesDe, camaraDe, cambioDe, PALETAS } from "../collage.mjs";

const esc = (n) => ({ titular: `titular ${n}`, etiqueta: "", narracion: `Frase número ${n}.`, imagen: "a paper collage poster" });
const plan = () => ({ titulo: "Mi video", cierre: "fin", escenas: Array.from({ length: 6 }, (_, i) => esc(i + 1)) });

test("el plan se normaliza: mayúsculas y límites", () => {
  const p = normalizarPlan({ ...plan(), cierre: "lima no tiene lluvia" });
  assert.equal(p.escenas.length, 6);
  assert.equal(p.escenas[0].titular, "TITULAR 1");
  assert.equal(p.cierre, "LIMA NO TIENE LLUVIA");
  const largo = normalizarPlan({ ...plan(), escenas: plan().escenas.map((e) => ({ ...e, titular: "x".repeat(60) })) });
  assert.equal(largo.escenas[0].titular.length, 26);
});

test("el plan exige 6 escenas completas", () => {
  assert.throws(() => normalizarPlan({ ...plan(), escenas: plan().escenas.slice(0, 5) }), /6 escenas/);
  const sin = plan(); sin.escenas[2].narracion = "";
  assert.throws(() => normalizarPlan(sin), /escena 3.*narraci/);
  const sinT = plan(); sinT.escenas[4].titular = " ";
  assert.throws(() => normalizarPlan(sinT), /escena 5.*titular/);
});

test("las frases entran a 0,4 s de cada escena y la pregunta final deja un silencio", () => {
  const p = plan();
  p.escenas[5].narracion = "Eran los cirujanos de Paracas. ¿Te habrías dejado operar?";
  const f = frasesDe(p.escenas);
  assert.equal(f[0].at, 0.4);
  assert.equal(f[1].at, 8.4);
  const a = f.findIndex((x) => x.text.startsWith("Eran"));
  assert.equal(f[a].at, 40.4);
  const gap = f[a + 1].at - f[a].at;
  assert.ok(gap > 3.2, `la pregunta debería esperar (${gap})`);
  assert.ok(f[a + 1].at < 48 - 2, "la pregunta termina antes del cierre");
});

test("cada escena tiene una cámara que se mueve y las paletas traen 5 colores", () => {
  for (let i = 0; i < 6; i++) { const c = camaraDe(i); assert.ok(c.length >= 2 && c[0][0] === 0 && c.at(-1)[0] === 8); }
  for (const p of Object.values(PALETAS)) assert.equal(p.fichas.length, 5);
});

test("la segunda imagen es opcional y entra con la segunda frase, sin salirse de la escena", () => {
  const p = plan(); p.escenas[0].imagen2 = "a close-up";
  const n = normalizarPlan(p);
  assert.equal(n.escenas[0].imagen2, "a close-up");
  assert.equal(n.escenas[1].imagen2, "");
  assert.equal(cambioDe(n.escenas[1]), 4);
  const dos = cambioDe({ narracion: "Una frase de seis palabras aquí. Y otra." });
  assert.ok(dos > 2.5 && dos < 6, `${dos}`);
  assert.equal(cambioDe({ narracion: `${"palabra ".repeat(20)}. Fin.` }), 6);
});
