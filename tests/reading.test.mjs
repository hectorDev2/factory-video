// Pruebas del modo de lectura (reading.mjs) y de su efecto en los prompts de obrero, director y revisor.
// tests/fixtures-reading-literal.json guarda los textos COHERENCIA / FUERA DE CONTEXTO y prompts completos
// capturados ANTES del cambio: «literal» tiene que seguir siendo byte a byte lo de siempre.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import * as R from "../reading.mjs";
import { directionPrompt, reviewCriteria } from "../orchestra.mjs";
import { filmPrompt } from "../film.mjs";

const FX = JSON.parse(fs.readFileSync(fileURLToPath(new URL("./fixtures-reading-literal.json", import.meta.url)), "utf8"));
const NON_LITERAL = ["subjetivo", "metaforico", "ideal"];
const FIELDS = ["film", "direction", "review", "offContext"];
// Frases de la prohibición literal (sueños/símbolos/lugares ajenos) que los otros modos no deben arrastrar.
const LITERAL_BANS = [FX.film, FX.direction, FX.review, FX.offContext, "Nada de planos decorativos o simbólicos sueltos, sueños", "Prohibidos los planos sueltos o decorativos: símbolos, sueños"];

// ── Modos y normalización ──
test("READING_MODES: los 4 modos en orden", () => assert.deepEqual(R.READING_MODES, ["literal", "subjetivo", "metaforico", "ideal"]));
test("normReading: válido pasa; inválido ⇒ literal; fallback explícito", () => {
  assert.equal(R.normReading("ideal"), "ideal");
  assert.equal(R.normReading("onirico"), "literal");
  assert.equal(R.normReading(undefined), "literal");
  assert.equal(R.normReading(undefined, null), null);
  assert.equal(R.normReading("x", null), null);
});
test("READING_HELP: una descripción por modo", () => {
  for (const m of R.READING_MODES) assert.ok(String(R.READING_HELP[m] ?? "").length > 10, m);
});

// ── Literal byte a byte ──
test("readingRules(literal): cada campo === al texto actual", () => {
  const r = R.readingRules("literal");
  for (const k of FIELDS) assert.equal(r[k], FX[k], k);
});
test("readingRules: modo inválido o ausente ⇒ literal", () => {
  assert.deepEqual(R.readingRules(), R.readingRules("literal"));
  assert.deepEqual(R.readingRules("nada"), R.readingRules("literal"));
});
test("prompts sin reading: idénticos a antes del cambio", () => {
  assert.equal(directionPrompt(FX.directionArgs), FX.directionPrompt);
  assert.equal(filmPrompt({ root: "C:/nope-root", req: FX.filmPromptReq, project: "C:/nope-proj" }), FX.filmPrompt);
  assert.equal(reviewCriteria(), FX.evalPrefix + FX.review);
  assert.equal(directionPrompt({ ...FX.directionArgs, reading: "literal" }), FX.directionPrompt);
});

// ── Modos no literales ──
test("no literales: invariante común y sin la prohibición literal", () => {
  for (const m of NON_LITERAL) {
    const r = R.readingRules(m, { metaphor: "la casa es un barco" });
    for (const k of FIELDS) {
      assert.ok(r[k].includes(R.READING_INVARIANT), `${m}.${k} sin invariante`);
      for (const ban of LITERAL_BANS) assert.ok(!r[k].includes(ban), `${m}.${k} arrastra la prohibición literal`);
    }
  }
});
test("subjetivo: emoción deforma color/escala/luz y sigue prohibiendo lo ajeno al guion", () => {
  const r = R.readingRules("subjetivo");
  assert.match(r.film, /emoción/); assert.match(r.film, /color/);
  for (const k of FIELDS) assert.match(r[k], /eventos, lugares o símbolos/);
});
test("metaforico: incluye la metáfora en film/direction/review y prohíbe una segunda", () => {
  const r = R.readingRules("metaforico", { metaphor: "la casa es un barco" });
  for (const k of ["film", "direction", "review"]) assert.ok(r[k].includes("la casa es un barco"), k);
  assert.match(r.direction, /equivalente/); assert.match(r.direction, /segunda metáfora/);
});
test("ideal: versión embellecida/onírica sin cambiar hechos ni orden", () => {
  const r = R.readingRules("ideal");
  assert.match(r.film, /onírica/); assert.match(r.film, /hechos/);
});
test("prompts con modo: filmPrompt ideal sin la frase literal; revisor metafórico con la metáfora", () => {
  const p = filmPrompt({ root: "C:/nope-root", req: { ...FX.filmPromptReq, reading: "ideal" }, project: "C:/nope-proj" });
  assert.ok(!p.includes(FX.film)); assert.ok(p.includes(R.readingRules("ideal").film));
  const c = reviewCriteria({ reading: "metaforico", metaphor: "la casa es un barco" });
  assert.ok(c.startsWith(FX.evalPrefix) && c.includes("la casa es un barco"));
  const d = directionPrompt({ ...FX.directionArgs, reading: "subjetivo" });
  assert.ok(!d.includes(FX.direction) && d.includes(R.readingRules("subjetivo").direction));
});

// ── readingIssues ──
const esc = (equivalente) => ({ start: 0, end: 3, texto: "t", equivalente });
test("readingIssues: metafórico sin metáfora y escena 2 sin equivalente ⇒ 2 avisos", () => {
  const r = R.readingIssues({ lectura: { modo: "metaforico", metafora: "" }, escenas: [esc("el ancla"), esc(""), esc("la vela")] });
  assert.equal(r.length, 2);
  assert.match(r[0], /metáfora/); assert.match(r[1], /escena 2/i);
});
test("readingIssues: metafórico completo u otros modos ⇒ []", () => {
  assert.deepEqual(R.readingIssues({ lectura: { modo: "metaforico", metafora: "m" }, escenas: [esc("a")] }), []);
  assert.deepEqual(R.readingIssues({ lectura: { modo: "ideal", metafora: "" }, escenas: [esc("")] }), []);
  assert.deepEqual(R.readingIssues(null), []);
});
