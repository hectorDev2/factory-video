// Preproducción automática: analista → estilo (top 3) → ficha que manda sobre la dirección.
// La IA solo clasifica, puntúa y redacta; exclusiones, cortes, detección de declamación, caché y markdown son código puro.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import { askJsonFull, loadConfig } from "./ai.mjs";
import { ARCS, PEAKS, HOOKS, SIZES, MOVES, LINKS } from "./orchestra.mjs";
import { READING_MODES, READING_HELP, normReading, readingIssues } from "./reading.mjs";

export const STEPS = ["analysis", "styles", "brief"];
export const DECLAMATION_THRESHOLD = 0.6;
const NOT_FOR_CHARACTERS = /diagram|data|datos|chart|infograf|math/i;
const r3 = (x) => Math.round(x * 1000) / 1000;

// ── Núcleo puro ──

/** Banderas de POST /api/film: la declamación solo existe en canción y reactiva revisar/storyboard. */
export function filmFlags(b = {}) {
  const declamation = !!b.song && !!b.declamation;
  const approve = (!b.song || declamation) && b.approve !== false;
  return { declamation, approve, storyboard: approve && b.storyboard !== false };
}

/** ¿Se miden ritmo, escala, anatomía y contrato? Con guion siempre; en canción solo si es declamación. */
export const fullChecks = (req = {}) => !req.song || !!req.declamation;

/** Bloque de ficha para el material de dirección (vacío si no hay); siempre encabezado como «manda». */
export function briefBlock(brief) {
  const t = String(brief ?? "").trim();
  if (!t) return "";
  return `${t.startsWith("# FICHA") ? "" : "# FICHA (manda sobre la dirección)\n"}${t}\n\n`;
}

/** Quita del catálogo lo que no se puede usar: diagramas/datos si hay personajes y los ✦ si no hay generador de imágenes. */
export function excludeStyles(styles, { hasCharacters = false, imageGen = false } = {}) {
  return (styles ?? []).filter((s) => {
    if (!imageGen && s.needsImages) return false;
    if (hasCharacters && [s.category, ...(s.uses ?? [])].some((x) => NOT_FOR_CHARACTERS.test(String(x ?? "")))) return false;
    return true;
  });
}

/** Segmentos de escena cortados en las pausas de voz (límite en el punto medio de cada gap ≥ minGap). → [{start,end,text}] */
export function pauseCuts(words, { minGap = 0.45, minLen = 3, maxLen = 7 } = {}) {
  if (!words?.length) return [];
  const end = words.at(-1).end, bounds = [];
  for (let i = 1; i < words.length; i++) if (words[i].start - words[i - 1].end >= minGap) bounds.push(r3((words[i].start + words[i - 1].end) / 2));
  let segs = [0, ...bounds, end].slice(0, -1).map((s, i, a) => ({ start: s, end: a[i + 1] ?? end }));
  // fusiona los cortos con el siguiente (el último, con el anterior)
  for (let i = 0; i < segs.length && segs.length > 1;) {
    if (segs[i].end - segs[i].start >= minLen) { i++; continue; }
    if (i < segs.length - 1) { segs[i + 1].start = segs[i].start; segs.splice(i, 1); }
    else { segs[i - 1].end = segs[i].end; segs.splice(i, 1); }
  }
  // parte los largos en trozos iguales
  segs = segs.flatMap((s) => {
    const n = Math.ceil((s.end - s.start) / maxLen - 1e-9);
    if (n <= 1) return [s];
    const len = (s.end - s.start) / n;
    return Array.from({ length: n }, (_, k) => ({ start: r3(s.start + k * len), end: k === n - 1 ? s.end : r3(s.start + (k + 1) * len) }));
  });
  return segs.map((s) => ({ ...s, text: words.filter((w) => { const m = (w.start + w.end) / 2; return m >= s.start && m < s.end || (s.end === end && m === end); }).map((w) => w.text).join(" ") }));
}

/** ¿Es voz hablada con pausas (poema/discurso) y no canto continuo? Combina gaps entre palabras, silencios y ritmo. */
export function detectDeclamation({ words = [], silences = [], duration = 0 } = {}) {
  if (!words.length) return { score: 0, isDeclamation: false, signals: { gapRatio: 0, silenceRatio: 0, rate: 0 } };
  const dur = duration || words.at(-1).end || 1;
  let gaps = 0;
  for (let i = 1; i < words.length; i++) if (words[i].start - words[i - 1].end > 0.4) gaps++;
  const gapRatio = words.length > 1 ? gaps / (words.length - 1) : 0;
  const silenceRatio = (silences ?? []).reduce((a, s) => a + Math.max(0, s.end - s.start), 0) / dur;
  const rate = words.length / dur; // palabras por segundo
  const score = r3(0.5 * Math.min(1, gapRatio / 0.3) + 0.3 * Math.min(1, silenceRatio / 0.15) + 0.2 * (rate <= 2.5 ? 1 : Math.max(0, 1 - (rate - 2.5) / 2)));
  return { score, isDeclamation: score >= DECLAMATION_THRESHOLD, signals: { gapRatio: r3(gapRatio), silenceRatio: r3(silenceRatio), rate: r3(rate) } };
}

/** Ficha → markdown determinista; las secciones vacías se omiten. */
export function briefToMarkdown(b = {}) {
  const out = ["# FICHA (manda sobre la dirección)"];
  const sec = (title, lines) => { const l = lines.filter(Boolean); if (l.length) out.push("", `## ${title}`, ...l); };
  const kv = (k, v) => (v == null || v === "" ? "" : `- **${k}:** ${v}`);
  const t = b.tecnico ?? {}, e = b.estilo ?? {}, a = b.audio ?? {}, h = b.historia ?? {}, m = b.mirada ?? {}, l = b.lectura ?? {};
  sec("Técnico", [kv("Duración", t.duracion != null ? `${t.duracion} s` : null), kv("Formato", t.formato), kv("Idioma", t.idioma)]);
  sec("Estilo", [kv("Slug", e.slug), kv("Por qué", e.porque)]);
  sec("Audio", [kv("Tipo", a.tipo), kv("Notas", a.notas)]);
  sec("Historia", [kv("Logline", h.logline), kv("Arc", h.arc), kv("Gancho", h.hookType), kv("Se queda con", h.peakEmotion)]);
  sec("Reparto", (b.reparto ?? []).map((r) => `- **${r.name}:** ${r.look ?? ""}`));
  sec("Mirada", [kv("Paleta", (m.palette ?? []).join(", ")), kv("Luz", m.luz), kv("Textura", m.textura)]);
  sec("Lectura", [kv("Modo", l.modo), kv("Metáfora", l.metafora)]);
  sec("Escenas", (b.escenas ?? []).map((s, i) => `${i + 1}. ${s.start}–${s.end} s · «${s.texto ?? ""}» · debe verse: ${(s.debeVerse ?? []).join(", ")} · acción: ${s.accion ?? ""}${String(s.equivalente ?? "").trim() ? ` · equivale a: ${s.equivalente}` : ""} · ${s.size ?? ""}/${s.move ?? ""}/${s.link ?? ""}`));
  sec("Prohibidos", (b.prohibidos ?? []).map((p) => `- ${p}`));
  return out.join("\n");
}

/** Guarda el resultado de un paso e invalida los posteriores; si el material cambió (hash), empieza de cero. */
export function mergeCache(prev, step, result, hash) {
  const base = prev && (hash == null || prev.hash === hash) ? { ...prev } : {};
  const i = STEPS.indexOf(step);
  for (const s of STEPS.slice(i + 1)) delete base[s];
  return { ...base, v: 1, hash: hash ?? base.hash, [step]: result };
}

// ── Schemas ──
const str = { type: "string" };
const obj = (properties) => ({ type: "object", additionalProperties: false, required: Object.keys(properties), properties });
const ARC_KEYS = ARCS.map((a) => a[0]);

export const ANALYSIS_SCHEMA = obj({
  kind: { type: "string", enum: ["cuento", "poema", "discurso", "cancion", "explicativo", "anuncio"] },
  summary: str, tone: str, hasCharacters: { type: "boolean" },
  characters: { type: "array", items: obj({ name: str, role: str }) },
  knownText: { type: "boolean" }, literal: str, language: str,
  peakEmotion: { type: "string", enum: PEAKS }, arc: { type: "string", enum: ARC_KEYS },
  readingSuggestion: obj({ mode: { type: "string", enum: READING_MODES }, reason: str }),
});
export const STYLE_RANK_SCHEMA = obj({
  top: { type: "array", minItems: 1, maxItems: 3, items: obj({ slug: str, reasons: { type: "array", minItems: 3, maxItems: 3, items: str } }) },
});
export const FICHA_SCHEMA = obj({
  tecnico: obj({ duracion: { type: "number" }, formato: str, idioma: str }),
  estilo: obj({ slug: str, porque: str }),
  audio: obj({ tipo: { type: "string", enum: ["narracion", "cancion", "declamacion", "mudo"] }, notas: str }),
  historia: obj({ logline: str, arc: { type: "string", enum: ARC_KEYS }, hookType: { type: "string", enum: HOOKS }, peakEmotion: { type: "string", enum: PEAKS } }),
  reparto: { type: "array", items: obj({ name: str, look: str }) },
  mirada: obj({ palette: { type: "array", minItems: 3, maxItems: 5, items: str }, luz: str, textura: str }),
  lectura: obj({ modo: { type: "string", enum: READING_MODES }, metafora: str }),
  escenas: { type: "array", items: obj({ start: { type: "number" }, end: { type: "number" }, texto: str, debeVerse: { type: "array", minItems: 1, maxItems: 3, items: str }, accion: str, equivalente: str, size: { type: "string", enum: SIZES }, move: { type: "string", enum: MOVES }, link: { type: "string", enum: LINKS } }) },
  prohibidos: { type: "array", minItems: 2, maxItems: 8, items: str },
});

// ── Pasos IA (ask inyectable para tests) ──

export async function analyzeMaterial({ text, mode = "text", language = "es", model, ask = askJsonFull }) {
  const prompt = [
    "Eres analista de preproducción de videos cortos. Clasifica el MATERIAL, no lo reescribas.",
    `Modo: ${mode}. Idioma esperado: ${language}.`,
    "Devuelve: kind, summary (1–2 frases), tone, hasCharacters (¿hay personajes que deben verse?), characters, knownText (¿es un texto conocido que debe respetarse literal?), literal (el fragmento que no se puede cambiar, o vacío), language, peakEmotion, arc y readingSuggestion (el modo de lectura que mejor le queda y por qué, en una frase).",
    `Modos de lectura: ${READING_MODES.map((m) => `${m} = ${READING_HELP[m]}`).join("; ")}`,
    `arc: ${ARCS.map(([k, d]) => `${k} = ${d}`).join("; ")}.`,
    "", "MATERIAL:", String(text ?? "").slice(0, 7000),
  ].join("\n");
  return (await ask(prompt, ANALYSIS_SCHEMA, model)).data;
}

/** Top 3 de estilos. `styles` ya viene filtrado por excludeStyles: la IA nunca ve lo prohibido y su salida se re-filtra. */
export async function rankStyles({ analysis, styles, model, ask = askJsonFull }) {
  const prompt = [
    "Eres director de arte. Elige los 3 estilos visuales que mejor cuentan este material, en orden, con 3 razones concretas cada uno.",
    "Usa SOLO slugs de esta lista:",
    ...styles.map((s) => `- ${s.slug}: ${s.name ?? ""}${s.line ? ` — ${s.line}` : ""}`),
    "", "ANÁLISIS:", JSON.stringify(analysis),
  ].join("\n");
  const { data } = await ask(prompt, STYLE_RANK_SCHEMA, model);
  const bySlug = new Map(styles.map((s) => [s.slug, s])), seen = new Set(), top = [];
  for (const t of data?.top ?? []) {
    if (!bySlug.has(t?.slug) || seen.has(t.slug)) continue;
    seen.add(t.slug); top.push({ slug: t.slug, name: bySlug.get(t.slug).name ?? t.slug, reasons: (t.reasons ?? []).slice(0, 3) });
  }
  for (const s of styles) if (top.length < 3 && !seen.has(s.slug)) { seen.add(s.slug); top.push({ slug: s.slug, name: s.name ?? s.slug, reasons: [] }); }
  return top.slice(0, 3);
}

export async function writeBrief({ analysis, style, cuts = [], duration = 0, reading = "literal", model, ask = askJsonFull }) {
  const modo = normReading(reading);
  const prompt = [
    "Eres jefe de preproducción. Escribe la FICHA del video: decisiones concretas que la IA directora debe obedecer.",
    `Estilo elegido: ${style?.slug ?? ""}${style?.name ? ` (${style.name})` : ""}.`,
    duration ? `Duración: ${Math.round(duration)} s.` : "",
    cuts.length ? `Escenas cortadas en las pausas de voz (respeta estos tiempos y el texto literal):\n${cuts.map((c) => `[${c.start}–${c.end}] ${c.text}`).join("\n")}` : "",
    `Modo de lectura ELEGIDO: ${modo} (${READING_HELP[modo]}). lectura.modo = ${modo}; lectura.metafora = ${modo === "metaforico" ? "la ÚNICA metáfora que guía todo el video" : "vacío"}.`,
    `Por escena: texto literal, qué debe verse (1–3), acción física, equivalente (${modo === "metaforico" ? "qué es esta escena dentro de la metáfora" : "vacío"}), size, move y link. prohibidos: 2–8 errores concretos a evitar.`,
    "", "ANÁLISIS:", JSON.stringify(analysis),
  ].filter(Boolean).join("\n");
  const data = (await ask(prompt, FICHA_SCHEMA, model)).data ?? {};
  // El modo lo decide la persona, no la IA: se fuerza en código.
  return { ...data, estilo: { ...(data.estilo ?? {}), slug: style?.slug ?? data.estilo?.slug ?? "" }, lectura: { metafora: "", ...(data.lectura ?? {}), modo } };
}

// ── Orquestación ──

// Silencios del fragmento con ffmpeg silencedetect → [{start,end}].
function silences(file) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-i", file, "-af", "silencedetect=n=-35dB:d=0.3", "-f", "null", "-"], { encoding: "utf8" });
  const out = [], txt = String(r.stderr ?? "");
  let st = null;
  for (const m of txt.matchAll(/silence_(start|end): ([\d.]+)/g)) {
    if (m[1] === "start") st = Number(m[2]); else if (st != null) { out.push({ start: st, end: Number(m[2]) }); st = null; }
  }
  return out;
}

// Escucha la canción: recorta, transcribe y detecta silencios.
async function listenSong({ req, dir }) {
  const { transcribeFragment, probeDuration } = await import("./song.mjs");
  const file = path.resolve(String(req.track ?? ""));
  const total = probeDuration(file);
  if (!total) throw new Error("no pude leer esa canción");
  const start = Math.max(0, Math.min(Number(req.start) || 0, Math.max(0, total - 5)));
  const duration = Math.max(8, Math.min(Number(req.duration) || 45, 120, total - start));
  const { fragment, words } = await transcribeFragment(file, start, duration, dir, req.language);
  return { words, silences: silences(fragment), duration };
}

const hashOf = (req) => crypto.createHash("sha1").update(JSON.stringify(req.mode === "song"
  ? [req.mode, req.track, Number(req.start) || 0, Number(req.duration) || 0, req.language]
  : [req.mode, req.mode === "ideas" ? req.idea : req.script, req.language])).digest("hex");

/**
 * Encadena análisis → estilos → ficha con caché en films/<client>/<name>/preproduccion.json.
 * Sin `step` corre todo; con `step` reutiliza la caché y ejecuta antes los pasos que falten.
 * La ficha solo se escribe con modo de lectura elegido (req.reading ?? el cacheado); sin él se detiene tras los estilos.
 * → { analysis, styles, brief, briefMd, declamation:{auto,score,final}, cachedSteps, reading, needsReading, readingIssues }
 */
export async function preproduce({ root, req, ask = askJsonFull, styles = null, listen = listenSong, imageGen = !!loadConfig().imageGen }) {
  if (req.step != null && !STEPS.includes(req.step)) throw new Error(`step inválido: ${req.step}`);
  const dir = path.join(root, "films", String(req.client ?? ""), String(req.name ?? ""));
  const file = path.join(dir, "preproduccion.json"), hash = hashOf(req);
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(file, "utf8")); } catch {}
  if (cache.hash !== hash) cache = { v: 1, hash };

  const target = req.step ? STEPS.indexOf(req.step) : STEPS.length - 1;
  const missing = STEPS.findIndex((s, i) => i < target && cache[s] == null);
  const from = req.step ? (missing === -1 ? target : missing) : 0;
  const cachedSteps = STEPS.slice(0, from);
  // Sin step solo vale el modo de la petición; con step:"brief" también el cacheado. Sin modo, la ficha espera.
  const chosen = normReading(req.reading, null) ?? (req.step ? cache.reading?.chosen ?? null : null);
  const last = target === STEPS.length - 1 && !chosen ? target - 1 : target;

  const song = req.mode === "song";
  if (song && !cache.audio) { fs.mkdirSync(dir, { recursive: true }); cache.audio = await listen({ req, dir }); }
  const audio = cache.audio;
  const text = song ? (audio?.words ?? []).map((w) => w.text).join(" ") : req.mode === "ideas" ? req.idea : req.script;
  const catalog = styles ?? (await import("./film.mjs")).filmStyles(root);

  for (let i = from; i <= last; i++) {
    const step = STEPS[i];
    let result;
    if (step === "analysis") result = await analyzeMaterial({ text, mode: req.mode, language: req.language, model: req.model, ask });
    else if (step === "styles") result = await rankStyles({ analysis: cache.analysis, styles: excludeStyles(catalog, { hasCharacters: !!cache.analysis?.hasCharacters, imageGen }), model: req.model, ask });
    else {
      const pick = catalog.find((s) => s.slug === req.style) ?? cache.styles?.[0] ?? null;
      const cuts = song ? pauseCuts(audio?.words ?? []) : [];
      result = await writeBrief({ analysis: cache.analysis, style: pick, cuts, duration: song ? audio?.duration : Number(req.duration) || 0, reading: chosen, model: req.model, ask });
    }
    cache = { ...mergeCache(cache, step, result, hash), audio: cache.audio };
    if (step === "analysis") cache.reading = { suggested: result?.readingSuggestion?.mode ?? null, reason: result?.readingSuggestion?.reason ?? "", chosen: cache.reading?.chosen ?? null };
    if (step === "brief") cache.reading = { ...(cache.reading ?? { suggested: null, reason: "" }), chosen };
  }

  const auto = song ? detectDeclamation({ words: audio?.words, silences: audio?.silences, duration: audio?.duration }) : { score: 0, isDeclamation: false };
  const declamation = { auto: auto.isDeclamation, score: auto.score, final: song && typeof req.declamation === "boolean" ? req.declamation : song && auto.isDeclamation };
  cache = { ...cache, declamation, at: new Date().toISOString() };
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(cache, null, 2));
  const reading = { suggested: cache.reading?.suggested ?? null, reason: cache.reading?.reason ?? "", chosen: cache.reading?.chosen ?? null };
  return { analysis: cache.analysis, styles: cache.styles ?? [], brief: cache.brief ?? null, briefMd: cache.brief ? briefToMarkdown(cache.brief) : "", declamation, cachedSteps, reading, needsReading: !reading.chosen && !cache.brief, readingIssues: readingIssues(cache.brief) };
}
