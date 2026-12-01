// Reparto de roles en los trabajos pesados: Claude es el CEREBRO (dirige y revisa, con llamadas cortas y baratas)
// y Codex (ChatGPT) es el OBRERO (escribe el código, ejecuta comandos y renderiza, que es lo que más tiempo y plan gasta).
//
//   1. Claude escribe DIRECCION.md: las decisiones creativas, en pocas líneas.
//   2. Codex construye el video leyendo el brief y esa dirección.
//   3. Claude mira unos fotogramas del resultado y, si ve algo grave, escribe las correcciones.
//   4. Codex corrige (una sola ronda) y se vuelve a renderizar.
//
// Todo lo de Claude es opcional: si falla, el obrero sigue solo. Se elige en Ajustes → «Obrero».
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { askJson, parseSpec, specToString, loadConfig, aiStatus } from "./ai.mjs";

const BRAIN_DEFAULT = "claude:sonnet";

/** Quién hace qué en este trabajo. `orchestrated` = Codex construye y Claude dirige y revisa. */
export function planRoles(reqModel) {
  const st = aiStatus();
  const ready = (id) => !!st.providers.find((p) => p.id === id)?.ready;
  const spec = parseSpec(reqModel);
  const pref = loadConfig().worker ?? (ready("codex") ? "codex" : "claude");
  const codexWorker = (pref === "codex" || spec.provider === "codex") && ready("codex");
  const brain = ready("claude") ? (spec.provider === "claude" ? specToString(spec) : BRAIN_DEFAULT) : null;
  if (!codexWorker) return { orchestrated: false, worker: spec.provider === "codex" ? reqModel : (spec.provider === "claude" ? reqModel : BRAIN_DEFAULT), brain };
  return { orchestrated: !!brain, worker: "codex:", brain };
}

const clip = (s, n) => String(s ?? "").slice(0, n);

/** Principios de dirección que comparten todos los productos que deciden algo visual (se añaden a sus prompts). */
export const DIRECTOR_PRINCIPLES = [
  "PRINCIPIOS DE DIRECCIÓN (aplícalos):",
  "- Gancho: el primer segundo ya muestra algo claro y atractivo; nunca arranques con negro, logo o título vacío.",
  "- Una idea por escena. Varía la escala del plano (general, medio, detalle) entre escenas vecinas; no repitas el mismo encuadre dos veces seguidas.",
  "- Cada cambio de escena tiene motivo (un verso, un golpe, una emoción), y los cortes caen en el pulso de la música o de la voz.",
  "- Curva de energía: arriba al inicio, respiro, subida al clímax y un cierre claro; no todo a la misma intensidad.",
  "- El movimiento de cámara sigue a la emoción: lento = intimidad o tensión, rápido = energía. Nunca movimiento sin razón.",
  "- Legibilidad: nada importante fuera de la zona segura ni sobre fondos que lo confundan; una sola paleta coherente con un acento.",
  "- El cierre se siente: último plano limpio, no un corte seco a mitad de acción.",
].join("\n");

const DIRECTION_SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["logline", "emotion", "look", "hook", "scenes", "rhythm", "ending", "never"],
  properties: {
    logline: { type: "string", maxLength: 240 },
    emotion: { type: "string", maxLength: 240 },
    look: { type: "object", additionalProperties: false, required: ["palette", "typography", "texture", "light"], properties: {
      palette: { type: "array", minItems: 3, maxItems: 5, items: { type: "string", maxLength: 80 } },
      typography: { type: "string", maxLength: 200 }, texture: { type: "string", maxLength: 200 }, light: { type: "string", maxLength: 200 } } },
    hook: { type: "string", maxLength: 300 },
    scenes: { type: "array", minItems: 2, maxItems: 14, items: { type: "object", additionalProperties: false, required: ["start", "end", "idea", "camera", "transition"], properties: {
      start: { type: "number" }, end: { type: "number" }, idea: { type: "string", maxLength: 260 }, camera: { type: "string", maxLength: 160 }, transition: { type: "string", maxLength: 160 }, text: { type: "string", maxLength: 160 } } } },
    rhythm: { type: "string", maxLength: 300 },
    ending: { type: "string", maxLength: 300 },
    never: { type: "array", minItems: 2, maxItems: 8, items: { type: "string", maxLength: 160 } },
  },
};

const mmss = (t) => `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.round(t % 60)).padStart(2, "0")}`;

/** Une las escenas para que cubran de 0 a `duration` sin huecos ni solapes. */
function fitScenes(scenes, duration) {
  const sc = (Array.isArray(scenes) ? scenes : []).filter((x) => x && Number.isFinite(x.start) && Number.isFinite(x.end)).sort((a, b) => a.start - b.start);
  if (!sc.length || !duration) return sc;
  return sc.map((x, i) => ({ ...x, start: i === 0 ? 0 : sc[i - 1].end > x.start ? sc[i - 1].end : x.start, end: i === sc.length - 1 ? duration : Math.max(x.end, x.start + 0.5) }))
    .map((x, i, a) => ({ ...x, start: i === 0 ? 0 : a[i - 1].end })).filter((x) => x.end - x.start > 0.4);
}

/**
 * Claude escribe la dirección como un plan de rodaje: idea, mirada, gancho, escena por escena con tiempos, cámara y transición,
 * ritmo, cierre y prohibiciones. Guarda DIRECCION.md (para el obrero) y direccion.json (para revisar después). Devuelve el objeto o null.
 */
export async function writeDirection({ brain, project, kind, material, update, duration = 0, format = "", safe = null }) {
  if (!brain) return null;
  update?.({ activity: ["🧠 Claude escribe la dirección"] });
  const prompt = [
    `Eres el director de ${kind}. Otra IA (el obrero) lo construirá en código con HyperFrames y solo ve lo que escribas: tu dirección es un PLAN DE RODAJE, no una lista de gustos.`,
    duration ? `Duración total: ${Math.round(duration)} s${format ? `; formato ${format}` : ""}${safe ? `; zonas que tapa la app (px): ${JSON.stringify(safe)}` : ""}.` : "",
    "Entrega, en español y con decisiones concretas y verificables (cosas que se puedan ver en un fotograma):",
    "- logline: de qué trata en una frase, y emotion: el arco emocional de principio a fin.",
    "- look: palette (3–5 colores con su función; hex si puedes), typography, texture y light.",
    "- hook: qué se ve en el primer segundo.",
    `- scenes: de 3 a ${duration > 90 ? 12 : 8} escenas que cubran de 0 a ${duration ? Math.round(duration) : "el final"} s sin huecos ni solapes; para cada una: start/end en segundos, idea (qué se ve y qué cuenta), camera (plano y movimiento), transition (cómo pasa a la siguiente) y, si hay texto en pantalla, text.`,
    "- rhythm: cómo sube y baja la energía y dónde caen los cortes fuertes. ending: cómo se siente el último plano.",
    "- never: lo que NO hay que hacer en este video (concreto, no genérico) y los errores fáciles de cometer.",
    "", DIRECTOR_PRINCIPLES, "",
    "No repitas el material: tómalo como dado. Nada de preámbulos ni preguntas.",
    "", "MATERIAL:", clip(material, 7000),
  ].filter(Boolean).join("\n");
  try {
    const d = await askJson(prompt, DIRECTION_SCHEMA, brain);
    d.scenes = fitScenes(d.scenes, duration);
    if (!d.scenes.length || String(d.logline ?? "").length < 10) return null;
    const md = [
      "# Dirección creativa (escrita por Claude)", "",
      `**Idea:** ${d.logline}`, `**Emoción:** ${d.emotion}`, "",
      "## Mirada", ...(d.look.palette ?? []).map((x) => `- Color: ${x}`), `- Tipografía: ${d.look.typography}`, `- Textura: ${d.look.texture}`, `- Luz: ${d.look.light}`, "",
      `## Gancho (primer segundo)\n${d.hook}`, "",
      "## Escena por escena", ...d.scenes.map((x, i) => `${i + 1}. **${mmss(x.start)}–${mmss(x.end)}** · ${x.idea}\n   - Cámara: ${x.camera}\n   - Transición: ${x.transition}${x.text ? `\n   - Texto en pantalla: ${x.text}` : ""}`), "",
      `## Ritmo\n${d.rhythm}`, "", `## Cierre\n${d.ending}`, "",
      "## NO hacer", ...(d.never ?? []).map((x) => `- ${x}`), "",
      "(Esta dirección se comprobará al final escena por escena: cada tramo debe verse como lo describe.)", "",
    ].join("\n");
    fs.writeFileSync(path.join(project, "DIRECCION.md"), md);
    fs.writeFileSync(path.join(project, "direccion.json"), JSON.stringify(d, null, 1));
    return d;
  } catch (e) { update?.({ activity: ["⚠ Sin dirección de Claude: el obrero sigue solo (" + clip(e.message, 80) + ")"] }); return null; }
}

/**
 * Claude revisa el resultado contra la dirección: un fotograma por escena (a mitad del tramo) más el primero y el último.
 * Evalúa gancho, que cada escena sea lo que se pidió, legibilidad, continuidad, ritmo y cierre.
 * → { ok, score, issues[] } o null si no pudo revisar.
 */
export async function reviewVideo({ runClaude, brain, file, project, context, update, noText = false, direction = null }) {
  if (!brain || !fs.existsSync(file)) return null;
  const dir = path.join(project, "_review"); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const dur = Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }).stdout) || 0;
  if (!dur) return null;
  const scenes = (direction?.scenes ?? []).filter((x) => x.end > x.start);
  const marks = [{ t: Math.min(0.4, dur / 2), label: "primer fotograma (gancho)" }];
  if (scenes.length) scenes.slice(0, 10).forEach((x, i) => marks.push({ t: Math.min(dur - 0.2, (x.start + x.end) / 2), label: `escena ${i + 1} (${mmss(x.start)}–${mmss(x.end)}): ${clip(x.idea, 140)}` }));
  else for (let i = 0; i < 6; i++) marks.push({ t: dur * (i + 0.5) / 6, label: `a los ${mmss(dur * (i + 0.5) / 6)}` });
  marks.push({ t: Math.max(0, dur - 0.4), label: "último fotograma (cierre)" });
  const frames = [];
  for (const [i, m] of marks.entries()) {
    const out = path.join(dir, `f${i + 1}.jpg`);
    spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(Math.max(0, m.t)), "-i", file, "-frames:v", "1", "-vf", "scale=540:-2", out]);
    if (fs.existsSync(out)) frames.push(`${out}  ← ${m.label}`);
  }
  if (frames.length < 3) return null;
  update?.({ activity: ["🧠 Claude revisa el resultado contra la dirección"] });
  const prompt = [
    "Eres el director y revisor de un video corto. Mira con la herramienta Read cada imagen (son fotogramas del video, con su etiqueta):",
    ...frames.map((f) => `- ${f}`),
    context ? `Contexto: ${clip(context, 600)}` : "",
    direction ? `Dirección acordada: ${clip(direction.logline, 200)} · Mirada: ${clip((direction.look?.palette ?? []).join("; "), 200)}. Cierre pedido: ${clip(direction.ending, 160)}. Prohibido: ${clip((direction.never ?? []).join("; "), 300)}.` : "",
    "Evalúa y da una nota de 0 a 10 (score) por: (1) el primer fotograma engancha, (2) cada escena muestra lo que su etiqueta pide, (3) texto legible y dentro de la zona segura, (4) continuidad de paleta y estilo, (5) variedad de planos y ritmo, (6) el cierre se siente.",
    "Revisa solo lo que HAY en pantalla: nunca pidas añadir contenido nuevo (texto, letra, subtítulos, elementos) que no existe.",
    noText ? "ESTE VIDEO NO DEBE LLEVAR TEXTO: la letra o los subtítulos se le ponen encima después. Que no haya texto es lo correcto y NO es un problema; no pidas añadirlo." : "",
    "En issues pon solo problemas GRAVES y visibles (texto cortado o ilegible, pantallas vacías o negras, una escena que no es lo que pedía su etiqueta, algo prohibido, imágenes deformadas, primer o último plano flojos), cada uno con la escena y cómo arreglarlo con un cambio concreto. Nada de gustos.",
    "Responde SOLO con JSON, sin nada más: {\"score\": 0-10, \"ok\": true|false, \"issues\": [\"Escena N: problema → arreglo\"]}. ok=true si score>=7 y no hay nada grave.",
  ].filter(Boolean).join("\n");
  const r = await runClaude(prompt, project, () => {}, { model: parseSpec(brain).model || "sonnet", tools: ["Read"], effort: "low", timeoutMs: 8 * 60000, pctStep: 0, pctCap: 0 });
  fs.rmSync(dir, { recursive: true, force: true });
  if (!r.ok) return null;
  const m = String(r.summary ?? "").match(/\{[\s\S]*\}/);
  try {
    const j = JSON.parse(m?.[0] ?? ""), issues = (Array.isArray(j.issues) ? j.issues : []).map((x) => clip(x, 320)).slice(0, 8), score = Number(j.score);
    return { ok: j.ok !== false && issues.length === 0, score: Number.isFinite(score) ? score : null, issues };
  } catch { return null; }
}
