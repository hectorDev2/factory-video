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

/** Claude escribe la dirección creativa (DIRECCION.md). Devuelve el texto o null si no se pudo. */
export async function writeDirection({ brain, project, kind, material, update }) {
  if (!brain) return null;
  update?.({ activity: ["🧠 Claude escribe la dirección"] });
  const prompt = [
    `Eres el director creativo de ${kind}. Otra IA (el obrero) lo construirá en código con HyperFrames y solo ve lo que escribas.`,
    "Escribe la DIRECCIÓN en español: entre 8 y 12 decisiones concretas y cortas (no más de 250 palabras en total) sobre:",
    "mirada y paleta, tipografía, ritmo (qué escena abre con fuerza y cuál cierra), cómo se conectan las escenas, qué NO hacer y los puntos donde es fácil equivocarse (texto fuera de la zona segura, tamaños ilegibles, pantallas vacías).",
    "No repitas el material: tómalo como dado. Nada de preámbulos ni preguntas.",
    "", "MATERIAL:", clip(material, 7000),
  ].join("\n");
  try {
    const r = await askJson(prompt, { type: "object", additionalProperties: false, required: ["direccion"], properties: { direccion: { type: "string", maxLength: 2500 } } }, brain);
    const text = String(r.direccion ?? "").trim();
    if (text.length < 40) return null;
    fs.writeFileSync(path.join(project, "DIRECCION.md"), `# Dirección creativa (escrita por Claude)\n\n${text}\n`);
    return text;
  } catch (e) { update?.({ activity: ["⚠ Sin dirección de Claude: el obrero sigue solo (" + clip(e.message, 80) + ")"] }); return null; }
}

/** Claude mira 6 fotogramas del video y dice si hay algo grave. → { ok, issues[] } o null si no pudo revisar. */
export async function reviewVideo({ runClaude, brain, file, project, context, update, noText = false }) {
  if (!brain || !fs.existsSync(file)) return null;
  const dir = path.join(project, "_review"); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const dur = Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }).stdout) || 0;
  if (!dur) return null;
  const frames = [];
  for (let i = 0; i < 6; i++) {
    const out = path.join(dir, `f${i + 1}.jpg`);
    spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(Math.max(0, dur * (i + 0.5) / 6)), "-i", file, "-frames:v", "1", "-vf", "scale=540:-2", out]);
    if (fs.existsSync(out)) frames.push(out);
  }
  if (frames.length < 3) return null;
  update?.({ activity: ["🧠 Claude revisa el resultado"] });
  const prompt = [
    "Eres el revisor de un video corto. Mira con la herramienta Read estas imágenes, que son fotogramas repartidos a lo largo del video:",
    ...frames.map((f) => `- ${f}`),
    context ? `Contexto: ${clip(context, 600)}` : "",
    "Busca solo problemas GRAVES y visibles: texto cortado o fuera de pantalla, texto ilegible o encimado, pantallas negras o vacías, elementos que tapan lo importante, imágenes deformadas.",
    "Revisa solo lo que HAY en pantalla: nunca pidas añadir contenido nuevo (texto, letra, subtítulos, elementos) que no existe.",
    noText ? "ESTE VIDEO NO DEBE LLEVAR TEXTO: la letra o los subtítulos se le ponen encima después. Que no haya texto es lo correcto y NO es un problema; no pidas añadirlo." : "",
    "No opines del gusto. Responde SOLO con JSON, sin nada más: {\"ok\": true|false, \"issues\": [\"problema concreto y cómo arreglarlo\"]}. ok=true si no hay nada grave.",
  ].filter(Boolean).join("\n");
  const r = await runClaude(prompt, project, () => {}, { model: parseSpec(brain).model || "sonnet", tools: ["Read"], effort: "low", timeoutMs: 6 * 60000, pctStep: 0, pctCap: 0 });
  fs.rmSync(dir, { recursive: true, force: true });
  if (!r.ok) return null;
  const m = String(r.summary ?? "").match(/\{[\s\S]*\}/);
  try { const j = JSON.parse(m?.[0] ?? ""); return { ok: j.ok !== false, issues: (Array.isArray(j.issues) ? j.issues : []).map((x) => clip(x, 300)).slice(0, 6) }; } catch { return null; }
}
