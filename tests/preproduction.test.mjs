// Pruebas de la preproducción automática (preproduction.mjs): núcleo puro + pasos IA con dobles de `ask`.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as P from "../preproduction.mjs";
import { HOOKS, SIZES, MOVES, ARCS, PEAKS, LINKS } from "../orchestra.mjs";

const CAT = [
  { slug: "diagram", category: "Diagram", uses: [] },
  { slug: "data-viz", category: "Charts", uses: ["Datos"] },
  { slug: "cartoon", category: "Cartoon", uses: ["Historias cortas"] },
  { slug: "magic", category: "Painting", uses: [], needsImages: true },
];

// ── excludeStyles ──
test("excludeStyles: con personajes quita diagrama/datos (por category y uses)", () => {
  const r = P.excludeStyles(CAT.slice(0, 3), { hasCharacters: true, imageGen: true });
  assert.deepEqual(r.map((s) => s.slug), ["cartoon"]);
});
test("excludeStyles: sin generador de imágenes quita los ✦", () => {
  const r = P.excludeStyles(CAT, { hasCharacters: false });
  assert.ok(!r.some((s) => s.slug === "magic"));
  assert.equal(r.length, 3);
});
test("excludeStyles: sin restricciones devuelve el catálogo completo", () => {
  assert.equal(P.excludeStyles(CAT, { hasCharacters: false, imageGen: true }).length, 4);
});

// ── pauseCuts ──
const W = (a) => a.map(([start, end], i) => ({ start, end, text: `w${i}` }));
test("pauseCuts: escenario de la spec, límite en el punto medio del gap (2.4)", () => {
  const r = P.pauseCuts(W([[0, 1], [1.1, 2], [2.8, 3.5], [3.6, 4]]), { minGap: 0.4, minLen: 0, maxLen: 99 });
  assert.equal(r.length, 2);
  assert.equal(r[0].end, 2.4);
  assert.equal(r[1].start, 2.4);
  assert.equal(r[0].text, "w0 w1");
});
test("pauseCuts: palabras contiguas ⇒ un único segmento", () => {
  const r = P.pauseCuts(W([[0, 1], [1, 2], [2, 3], [3, 4]]), { minLen: 0, maxLen: 99 });
  assert.equal(r.length, 1);
});
test("pauseCuts: fusiona segmentos más cortos que minLen", () => {
  const r = P.pauseCuts(W([[0, 1], [2, 3], [4, 9], [10, 15]]), { minGap: 0.45, minLen: 3, maxLen: 7 });
  assert.ok(r.every((s) => s.end - s.start >= 3), JSON.stringify(r));
});
test("pauseCuts: parte segmentos más largos que maxLen y cubre 0→fin sin huecos", () => {
  const words = W(Array.from({ length: 20 }, (_, i) => [i, i + 1]));
  const r = P.pauseCuts(words, { minLen: 3, maxLen: 7 });
  assert.ok(r.length >= 3);
  assert.ok(r.every((s) => s.end - s.start <= 7 + 1e-9), JSON.stringify(r));
  assert.equal(r[0].start, 0); assert.equal(r.at(-1).end, 20);
  for (let i = 1; i < r.length; i++) assert.equal(r[i].start, r[i - 1].end);
});
test("pauseCuts: [] ⇒ []", () => assert.deepEqual(P.pauseCuts([]), []));

// ── detectDeclamation ──
test("detectDeclamation: poema con pausas y silencios ⇒ declamación", () => {
  const words = W(Array.from({ length: 12 }, (_, i) => [i * 2, i * 2 + 1.2]));
  const silences = Array.from({ length: 10 }, (_, i) => ({ start: i * 2 + 1.25, end: i * 2 + 1.9 }));
  const r = P.detectDeclamation({ words, silences, duration: 24 });
  assert.equal(r.isDeclamation, true);
  assert.ok(r.score >= P.DECLAMATION_THRESHOLD && r.signals);
});
test("detectDeclamation: canción densa / rap sin silencios ⇒ no", () => {
  const words = W(Array.from({ length: 80 }, (_, i) => [i * 0.3, i * 0.3 + 0.28]));
  assert.equal(P.detectDeclamation({ words, silences: [], duration: 24 }).isDeclamation, false);
});
test("detectDeclamation: words vacío ⇒ score 0 sin error", () => {
  const r = P.detectDeclamation({ words: [], silences: [], duration: 10 });
  assert.equal(r.score, 0); assert.equal(r.isDeclamation, false);
});

// ── briefToMarkdown ──
const FICHA = {
  tecnico: { duracion: 30, formato: "9:16", idioma: "es" }, estilo: { slug: "cartoon", porque: "personajes" },
  audio: { tipo: "declamacion", notas: "voz grave" }, historia: { logline: "Un gato", arc: "three_act", hookType: "pregunta_directa", peakEmotion: "asombro" },
  reparto: [{ name: "Gato", look: "negro" }], mirada: { palette: ["#000", "#fff", "#f00"], luz: "dura", textura: "papel" },
  escenas: [{ start: 0, end: 4, texto: "Era un gato", debeVerse: ["gato"], accion: "salta", size: "WIDE", move: "pan", link: "next_step" },
    { start: 4, end: 8, texto: "y saltó", debeVerse: ["salto"], accion: "cae", size: "CLOSE", move: "push_in", link: "slam" }],
  prohibidos: ["texto en pantalla", "fundidos"],
};
test("briefToMarkdown: encabezado, escenas con tiempos y texto literal, prohibidos", () => {
  const md = P.briefToMarkdown(FICHA);
  assert.ok(md.startsWith("# FICHA (manda sobre la dirección)"));
  assert.ok(md.includes("«Era un gato»") && md.includes("0–4 s") && md.includes("- fundidos"));
  assert.equal(md, P.briefToMarkdown(FICHA), "determinista");
});
test("briefToMarkdown: secciones vacías se omiten sin romper", () => {
  const md = P.briefToMarkdown({ historia: { logline: "x" } });
  assert.ok(!md.includes("Prohibidos") && md.includes("x"));
  assert.doesNotThrow(() => P.briefToMarkdown({}));
});

// ── mergeCache ──
const FULL = { v: 1, hash: "h", analysis: { a: 1 }, styles: [{ slug: "x" }], brief: { b: 1 } };
test("mergeCache: analysis borra styles y brief", () => {
  const r = P.mergeCache(FULL, "analysis", { a: 2 }, "h");
  assert.deepEqual(r.analysis, { a: 2 }); assert.equal(r.styles, undefined); assert.equal(r.brief, undefined);
});
test("mergeCache: styles borra brief; brief conserva todo", () => {
  const s = P.mergeCache(FULL, "styles", [{ slug: "y" }], "h");
  assert.equal(s.brief, undefined); assert.deepEqual(s.analysis, { a: 1 });
  const b = P.mergeCache(FULL, "brief", { b: 2 }, "h");
  assert.deepEqual(b.styles, [{ slug: "x" }]); assert.deepEqual(b.brief, { b: 2 });
});
test("mergeCache: hash distinto ⇒ caché vacía", () => {
  const r = P.mergeCache(FULL, "brief", { b: 3 }, "otro");
  assert.equal(r.analysis, undefined); assert.equal(r.hash, "otro"); assert.deepEqual(r.brief, { b: 3 });
});

// ── rankStyles ──
const fakeAsk = (data, log = []) => async (prompt, schema, model) => { log.push({ prompt, schema, model }); return { data }; };
test("rankStyles: descarta inventados/excluidos/duplicados; la IA solo ve el catálogo filtrado", async () => {
  const log = [];
  const ask = fakeAsk({ top: [{ slug: "cartoon", reasons: ["a", "b", "c"] }, { slug: "no-existe", reasons: [] }, { slug: "cartoon", reasons: [] }, { slug: "diagram", reasons: [] }] }, log);
  const styles = P.excludeStyles(CAT.slice(0, 3), { hasCharacters: true, imageGen: true });
  const r = await P.rankStyles({ analysis: { hasCharacters: true }, styles, model: "m", ask });
  assert.equal(r[0].slug, "cartoon"); assert.deepEqual(r[0].reasons, ["a", "b", "c"]);
  assert.equal(r.length, 1, "solo hay 1 permitido");
  assert.ok(!log[0].prompt.includes("diagram")); assert.equal(log[0].model, "m");
});
test("rankStyles: >3 recortado a 3; <3 rellenado con los primeros permitidos", async () => {
  const styles = ["a", "b", "c", "d", "e"].map((slug) => ({ slug, name: slug.toUpperCase() }));
  const five = await P.rankStyles({ analysis: {}, styles, ask: fakeAsk({ top: ["e", "d", "c", "b", "a"].map((slug) => ({ slug, reasons: ["r"] })) }) });
  assert.deepEqual(five.map((s) => s.slug), ["e", "d", "c"]);
  const one = await P.rankStyles({ analysis: {}, styles, ask: fakeAsk({ top: [{ slug: "c", reasons: ["r"] }] }) });
  assert.deepEqual(one.map((s) => s.slug), ["c", "a", "b"]);
  assert.equal(one[1].name, "A");
});

// ── schemas ──
test("schemas: enums vienen de orchestra y sin propiedades extra", () => {
  const H = P.FICHA_SCHEMA.properties.historia.properties, E = P.FICHA_SCHEMA.properties.escenas.items.properties;
  assert.deepEqual(H.hookType.enum, HOOKS); assert.deepEqual(H.peakEmotion.enum, PEAKS); assert.deepEqual(H.arc.enum, ARCS.map((a) => a[0]));
  assert.deepEqual(E.size.enum, SIZES); assert.deepEqual(E.move.enum, MOVES); assert.deepEqual(E.link.enum, LINKS);
  assert.deepEqual(P.ANALYSIS_SCHEMA.properties.arc.enum, ARCS.map((a) => a[0]));
  for (const s of [P.ANALYSIS_SCHEMA, P.STYLE_RANK_SCHEMA, P.FICHA_SCHEMA]) assert.equal(s.additionalProperties, false);
});

// ── analyzeMaterial / writeBrief ──
test("analyzeMaterial y writeBrief: pasan el modelo y el material a la IA", async () => {
  const log = [];
  const a = await P.analyzeMaterial({ text: "Había una vez", mode: "text", language: "es", model: "codex:", ask: fakeAsk({ kind: "cuento" }, log) });
  assert.equal(a.kind, "cuento"); assert.equal(log[0].model, "codex:"); assert.ok(log[0].prompt.includes("Había una vez"));
  assert.equal(log[0].schema, P.ANALYSIS_SCHEMA);
  const b = await P.writeBrief({ analysis: a, style: { slug: "cartoon", name: "Cartoon" }, cuts: [{ start: 0, end: 3, text: "hola" }], duration: 30, model: "claude:sonnet", ask: fakeAsk(FICHA, log) });
  assert.equal(b.estilo.slug, "cartoon"); assert.equal(log[1].model, "claude:sonnet"); assert.ok(log[1].prompt.includes("cartoon") && log[1].prompt.includes("hola"));
  assert.equal(log[1].schema, P.FICHA_SCHEMA);
});

// ── preproduce ──
const scriptedAsk = (calls) => async (prompt, schema) => {
  const k = schema === P.ANALYSIS_SCHEMA ? "analysis" : schema === P.STYLE_RANK_SCHEMA ? "styles" : "brief";
  calls.push(k);
  if (k === "analysis") return { data: { kind: "cuento", hasCharacters: true, summary: "s", language: "es", readingSuggestion: { mode: "subjetivo", reason: "lo cuenta el miedo" } } };
  if (k === "styles") return { data: { top: [{ slug: "cartoon", reasons: ["a", "b", "c"] }] } };
  return { data: { ...FICHA, estilo: { slug: "?", porque: "p" } } };
};
const tmpRoot = () => fs.mkdtempSync(path.join(os.tmpdir(), "prepro-"));
const STYLES = CAT.slice(0, 3).map((s) => ({ ...s, name: s.slug }));

test("preproduce: cadena completa, re-ejecutar brief y caché en disco", async () => {
  const root = tmpRoot(), calls = [];
  try {
    const req = { client: "c", name: "n", mode: "text", script: "Había una vez un gato", model: "m", reading: "literal" };
    const r = await P.preproduce({ root, req, ask: scriptedAsk(calls), styles: STYLES });
    assert.deepEqual(calls, ["analysis", "styles", "brief"]);
    assert.equal(r.styles[0].slug, "cartoon"); assert.ok(r.briefMd.startsWith("# FICHA")); assert.equal(r.brief.estilo.slug, "cartoon");
    const f = path.join(root, "films", "c", "n", "preproduccion.json");
    const disk = JSON.parse(fs.readFileSync(f, "utf8")); assert.equal(disk.v, 1); assert.ok(disk.hash && disk.at && disk.analysis);
    calls.length = 0;
    const r2 = await P.preproduce({ root, req: { ...req, step: "brief", style: "diagram" }, ask: scriptedAsk(calls), styles: STYLES });
    assert.deepEqual(calls, ["brief"]); assert.equal(r2.brief.estilo.slug, "diagram", "style fuerza el estilo de ③");
    assert.deepEqual(r2.cachedSteps, ["analysis", "styles"]);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
test("preproduce: paso sin caché ejecuta antes lo que falta", async () => {
  const root = tmpRoot(), calls = [];
  try {
    await P.preproduce({ root, req: { client: "c", name: "n", mode: "ideas", idea: "un faro", step: "styles" }, ask: scriptedAsk(calls), styles: STYLES });
    assert.deepEqual(calls, ["analysis", "styles"]);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
test("preproduce: canción usa listen + detectDeclamation; override manual gana", async () => {
  const root = tmpRoot(), calls = [];
  const words = W(Array.from({ length: 80 }, (_, i) => [i * 0.3, i * 0.3 + 0.28]));
  const listen = async () => ({ words, silences: [], duration: 24 });
  try {
    const req = { client: "c", name: "n", mode: "song", track: "x.mp3", start: 0, duration: 24 };
    const r = await P.preproduce({ root, req, ask: scriptedAsk(calls), styles: STYLES, listen });
    assert.equal(r.declamation.auto, false); assert.equal(r.declamation.final, false);
    const o = await P.preproduce({ root, req: { ...req, step: "brief", declamation: true }, ask: scriptedAsk(calls), styles: STYLES, listen });
    assert.equal(o.declamation.auto, false); assert.equal(o.declamation.final, true);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

// ── Lote 2: reglas de /api/film y de film.mjs ──
test("filmFlags: sin canción, approve/storyboard como siempre y sin declamación", () => {
  assert.deepEqual(P.filmFlags({}), { declamation: false, approve: true, storyboard: true });
  assert.deepEqual(P.filmFlags({ approve: false }), { declamation: false, approve: false, storyboard: false });
  assert.deepEqual(P.filmFlags({ storyboard: false }), { declamation: false, approve: true, storyboard: false });
});
test("filmFlags: canción sin declamación apaga revisar/storyboard; con declamación los enciende", () => {
  assert.deepEqual(P.filmFlags({ song: true }), { declamation: false, approve: false, storyboard: false });
  assert.deepEqual(P.filmFlags({ song: true, declamation: true }), { declamation: true, approve: true, storyboard: true });
  assert.deepEqual(P.filmFlags({ declamation: true }).declamation, false); // sin canción no hay declamación
});
test("fullChecks: guion o declamación ⇒ true; canción cantada ⇒ false", () => {
  assert.equal(P.fullChecks({}), true);
  assert.equal(P.fullChecks({ song: { file: "x" } }), false);
  assert.equal(P.fullChecks({ song: { file: "x" }, declamation: true }), true);
});
test("briefBlock: sin ficha ⇒ vacío; con ficha ⇒ marcada como que manda", () => {
  assert.equal(P.briefBlock(""), "");
  assert.equal(P.briefBlock(undefined), "");
  const b = P.briefBlock("- hook: pregunta");
  assert.match(b, /^# FICHA \(manda sobre la dirección\)/);
  assert.match(b, /hook: pregunta\n\n$/);
  assert.equal(P.briefBlock("# FICHA (manda sobre la dirección)\nx"), "# FICHA (manda sobre la dirección)\nx\n\n");
});

// ── Modo de lectura ──
const RM = ["literal", "subjetivo", "metaforico", "ideal"];
test("schemas: readingSuggestion, lectura y escenas[].equivalente (estrictos)", () => {
  const S = P.ANALYSIS_SCHEMA.properties.readingSuggestion, L = P.FICHA_SCHEMA.properties.lectura, E = P.FICHA_SCHEMA.properties.escenas.items;
  assert.deepEqual(S.properties.mode.enum, RM); assert.deepEqual(S.required, ["mode", "reason"]);
  assert.deepEqual(L.properties.modo.enum, RM); assert.deepEqual(L.required, ["modo", "metafora"]);
  assert.ok(E.required.includes("equivalente") && P.FICHA_SCHEMA.required.includes("lectura") && P.ANALYSIS_SCHEMA.required.includes("readingSuggestion"));
});
const BASE = { client: "c", name: "n", mode: "text", script: "Había una vez un gato" };
test("preproduce: sin modo se detiene tras estilos (2 llamadas, brief null, needsReading)", async () => {
  const root = tmpRoot(), calls = [];
  try {
    const r = await P.preproduce({ root, req: BASE, ask: scriptedAsk(calls), styles: STYLES });
    assert.deepEqual(calls, ["analysis", "styles"]);
    assert.equal(r.brief, null); assert.equal(r.needsReading, true);
    assert.deepEqual(r.reading, { suggested: "subjetivo", reason: "lo cuenta el miedo", chosen: null });
    assert.deepEqual(r.readingIssues, []);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
test("preproduce: step brief con modo escribe la ficha con lectura forzada y cachea chosen", async () => {
  const root = tmpRoot(), calls = [];
  try {
    await P.preproduce({ root, req: BASE, ask: scriptedAsk(calls), styles: STYLES });
    calls.length = 0;
    const r = await P.preproduce({ root, req: { ...BASE, step: "brief", reading: "metaforico" }, ask: scriptedAsk(calls), styles: STYLES });
    assert.deepEqual(calls, ["brief"]);
    assert.equal(r.brief.lectura.modo, "metaforico"); assert.equal(r.reading.chosen, "metaforico"); assert.equal(r.needsReading, false);
    assert.ok(r.readingIssues.length > 0, "ficha metafórica sin metáfora ⇒ avisos");
    const disk = JSON.parse(fs.readFileSync(path.join(root, "films", "c", "n", "preproduccion.json"), "utf8"));
    assert.equal(disk.reading.chosen, "metaforico");
    calls.length = 0;
    const again = await P.preproduce({ root, req: { ...BASE, step: "brief" }, ask: scriptedAsk(calls), styles: STYLES });
    assert.deepEqual(calls, ["brief"]); assert.equal(again.brief.lectura.modo, "metaforico", "usa el modo cacheado");
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
test("preproduce: step brief sin modo alguno no escribe la ficha", async () => {
  const root = tmpRoot(), calls = [];
  try {
    await P.preproduce({ root, req: BASE, ask: scriptedAsk(calls), styles: STYLES });
    calls.length = 0;
    const r = await P.preproduce({ root, req: { ...BASE, step: "brief" }, ask: scriptedAsk(calls), styles: STYLES });
    assert.deepEqual(calls, []); assert.equal(r.brief, null); assert.equal(r.needsReading, true);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
test("preproduce: re-análisis conserva chosen; material distinto lo borra", async () => {
  const root = tmpRoot(), calls = [];
  try {
    await P.preproduce({ root, req: { ...BASE, reading: "ideal" }, ask: scriptedAsk(calls), styles: STYLES });
    const r = await P.preproduce({ root, req: { ...BASE, step: "analysis" }, ask: scriptedAsk(calls), styles: STYLES });
    assert.equal(r.reading.chosen, "ideal"); assert.equal(r.reading.suggested, "subjetivo");
    const o = await P.preproduce({ root, req: { ...BASE, script: "Otro cuento", step: "analysis" }, ask: scriptedAsk(calls), styles: STYLES });
    assert.equal(o.reading.chosen, null);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
test("writeBrief: fuerza lectura.modo aunque la IA diga otro", async () => {
  const b = await P.writeBrief({ analysis: {}, style: { slug: "cartoon" }, reading: "ideal", ask: fakeAsk({ ...FICHA, lectura: { modo: "literal", metafora: "" } }) });
  assert.equal(b.lectura.modo, "ideal");
});
test("briefToMarkdown: sección Lectura y «equivale a» por escena", () => {
  const md = P.briefToMarkdown({ ...FICHA, lectura: { modo: "metaforico", metafora: "la casa es un barco" }, escenas: FICHA.escenas.map((s, i) => ({ ...s, equivalente: i ? "el mástil" : "la quilla" })) });
  assert.ok(md.includes("## Lectura") && md.includes("la casa es un barco"));
  assert.ok(md.includes("equivale a: la quilla") && md.includes("equivale a: el mástil"));
  assert.ok(!P.briefToMarkdown(FICHA).includes("equivale a"), "vacío ⇒ no aparece");
});
