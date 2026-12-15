// Generador de historias y guiones para las películas de TikTok.
// Aplica lo que ya funcionó en la cuenta: historias peruanas con conflicto claro, giro ingenioso o trampa y humor negro
// (Don Dimas de la Tijereta: 8,5 % de me gusta y el único con comentarios), contadas con gancho → planteamiento → tensión → giro → remate.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { askJson } from "./ai.mjs";
import { ARCS } from "./orchestra.mjs";

const BRAIN = "claude:sonnet";
const ROOT = path.dirname(fileURLToPath(import.meta.url));

const LESSONS = [
  "LO QUE FUNCIONA EN ESTA CUENTA (datos reales de TikTok):",
  "- Lo mejor: historias PERUANAS con un conflicto claro, una TRAMPA o giro ingenioso y humor negro (Don Dimas de la Tijereta, de Ricardo Palma: engaña al diablo con la palabra «almilla»).",
  "- Lo que menos: historias atmosféricas o poéticas sin conflicto ni giro (poesía, leyendas contemplativas): bonitas, pero no generan comentarios.",
  "- La gente comenta cuando la historia le hace tomar partido («¿quién tenía razón?») o le recuerda algo propio (miedo, barrio, abuela).",
].join("\n");

// Lecciones de canales de éxito que la persona aprobó (node estudio.mjs <canal> --aplicar).
function studyLessons(root) {
  try { const all = Object.values(JSON.parse(fs.readFileSync(path.join(root, "estudios", "lecciones.json"), "utf8"))).flat().slice(-12);
    return all.length ? ["APRENDIDO DE CANALES DE ÉXITO (aplícalo sin copiar sus historias):", ...all.map((l) => `- ${l}`)].join("\n") : "";
  } catch { return ""; }
}

// Películas ya hechas (para no repetir historias).
function madeFilms(root) {
  const dir = path.join(root, "output", "film");
  const out = new Set();
  try { for (const c of fs.readdirSync(dir)) for (const f of fs.readdirSync(path.join(dir, c))) if (f.endsWith(".mp4")) out.add(f.replace(/\.mp4$/, "").replace(/-(audio-mejorado|voz-edge|v\d+)$/, "")); } catch {}
  return [...out];
}

/** Propone `count` historias. → { ideas: [{ title, source, conflict, twist, hook, why, style }] } */
export async function proposeStories({ root, topic = "", language = "es", count = 3, styles = [] }) {
  const made = madeFilms(root);
  const prompt = [
    `Propón ${count} historias DISTINTAS para películas cortas animadas de TikTok (1:30–2:00) en ${language === "en" ? "inglés" : "español"}, para un público peruano y latino.`,
    topic ? `Tema o pedido de la persona: ${topic}` : "Sin tema fijo: elige tú, priorizando tradiciones de Ricardo Palma con trampa o giro, y leyendas o casos de miedo peruanos.",
    "", LESSONS, studyLessons(root), "",
    "Cada historia tiene que tener: un conflicto que se entienda en una frase, un GIRO o trampa ingeniosa al final, y un remate (humor negro, ironía o escalofrío).",
    "Solo historias REALES de obras o tradiciones existentes (di la fuente exacta) o de dominio público; no inventes leyendas ni atribuyas obras falsas. Si es de autor, que sea de dominio público en Perú (autor fallecido hace más de 70 años).",
    made.length ? `YA HECHAS (no las repitas): ${made.join(", ")}.` : "",
    `Elige para cada una la estructura (arc) que mejor la cuenta: ${ARCS.filter(([k]) => ["three_act", "man_in_hole", "hook_payoff", "story_spine", "myth_buster", "timeline"].includes(k)).map(([k, d]) => `${k} = ${d}`).join("; ")}.`,
    "Para cada una: arc, title (título corto y atractivo), source (obra y autor, o «leyenda popular de …»), conflict (1 frase), twist (el giro, 1 frase), hook (la primera frase del narrador, que plantee el conflicto sin revelar el giro), why (por qué funcionará en TikTok, 1 frase)" + (styles.length ? " y style (el slug del estilo visual que mejor le queda, de esta lista)." : "."),
    styles.length ? `ESTILOS: ${styles.map((s) => `${s.slug} (${s.name})`).join(", ")}` : "",
  ].filter(Boolean).join("\n");
  const schema = { type: "object", required: ["ideas"], properties: { ideas: { type: "array", items: { type: "object", required: ["title", "source", "conflict", "twist", "hook", "why"], properties: {
    arc: { type: "string" }, title: { type: "string" }, source: { type: "string" }, conflict: { type: "string" }, twist: { type: "string" }, hook: { type: "string" }, why: { type: "string" }, style: { type: "string" } } } } } };
  const r = await askJson(prompt, schema, BRAIN);
  const slugs = new Set(styles.map((s) => s.slug));
  const ideas = (r.ideas ?? []).slice(0, count).map((x) => ({
    title: String(x.title ?? "").slice(0, 80), source: String(x.source ?? "").slice(0, 160), conflict: String(x.conflict ?? "").slice(0, 240),
    twist: String(x.twist ?? "").slice(0, 240), hook: String(x.hook ?? "").slice(0, 240), why: String(x.why ?? "").slice(0, 240),
    style: slugs.has(x.style) ? x.style : null, arc: ARCS.some(([k]) => k === x.arc) ? x.arc : "three_act",
  })).filter((x) => x.title);
  if (!ideas.length) throw new Error("La IA no propuso historias");
  return { ideas };
}

/** Escribe el guion completo de una historia con la fórmula de la cuenta. → { script, name } */
export async function writeStoryScript({ root = ROOT, idea, seconds = 105, language = "es", styleName = "" }) {
  const words = Math.round(seconds * 1.4);
  const prompt = [
    `Escribe el GUION de una película corta animada para TikTok (vertical 9:16) de ${seconds} s como máximo, en ${language === "en" ? "inglés" : "español"}${styleName ? `, estilo visual «${styleName}»` : ""}.`,
    `Historia: «${idea.title}» — ${idea.source}. Conflicto: ${idea.conflict} Giro: ${idea.twist}`,
    "", LESSONS, studyLessons(root), "",
    "ESTRUCTURA OBLIGATORIA:",
    `1. GANCHO (0–3 s): adelanto del momento más tenso. Primera frase del narrador: «${idea.hook}» (puedes pulirla). Sin títulos ni presentación.`,
    "2. PLANTEAMIENTO rápido: quién es el protagonista y qué quiere (sin paisajes lentos).",
    "3. TENSIÓN: el problema crece; diálogos cortos y con personalidad.",
    "4. GIRO: la trampa o revelación, precedida de UNA pausa dramática corta. No lo adelantes antes.",
    "5. REMATE: humor negro, ironía o escalofrío en 1–2 frases.",
    "6. CIERRE (≤3 s) en BUCLE: la última frase o imagen refleja la primera (el video vuelve a empezar sin costura y la gente lo ve dos veces), con el título y la fuente encima y una PREGUNTA al público en pantalla que invite a comentar.",
    `Estructura narrativa: ${idea.arc ?? "three_act"} (${ARCS.find(([k]) => k === idea.arc)?.[1] ?? "planteamiento → conflicto que sube → resolución"}); encaja los pasos 2–5 en ella.`,
    "Cada 3–5 s cambia algo en la imagen: si una frase del narrador dura más, parte la escena en dos planos (uno general que sitúa y un detalle que remata) mientras la voz sigue.",
    "",
    `REGLAS: entre 6 y 9 escenas con tiempos (MM:SS – MM:SS) que sumen como mucho ${seconds} s; unas ${words} palabras de voz en total (narración + diálogos), para que la voz cubra casi todo el video; cada escena cuenta UN momento con UNA acción clara y construible (2–3 personajes como mucho); describe a cada personaje con un rasgo visual que lo distinga; respeta la historia original (puedes resumir, no cambiar el giro).`,
    "FORMATO: título en mayúsculas, una línea de fuente, «Idea y ambiente» (2–4 frases con paleta de 4–5 colores), «Guion cinematográfico» con «ESCENA N — TÍTULO (MM:SS – MM:SS)», lo que se ve, y Narrador:/Personaje: con su texto entre «», y al final «Dirección sonora» en 3–4 viñetas. Máximo 5500 caracteres. Sin preámbulos.",
  ].join("\n");
  const r = await askJson(prompt, { type: "object", required: ["script"], properties: { script: { type: "string" } } }, BRAIN);
  const script = String(r.script ?? "").trim().slice(0, 6000);
  if (script.length < 300) throw new Error("La IA no escribió el guion");
  const name = idea.title.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);
  return { script, name };
}
