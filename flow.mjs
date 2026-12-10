// Google Flow: de un guion a (1) cuántos clips generar y de cuántos segundos, (2) el prompt de IMAGEN de cada escena
// y (3) el prompt de ANIMACIÓN de esa imagen. Flow trabaja en dos pasos: primero la imagen fija (que fija personajes
// y estilo) y después "imagen → video", que sólo necesita decir qué se mueve y cómo se mueve la cámara.
import { askJson } from "./ai.mjs";

const BRAIN = "claude:sonnet";
/** Duración máxima de un clip de Flow (Veo). Si tu plan permite otra, pásala en `clipSeconds`. */
export const CLIP_SECONDS = 8;

/**
 * Reparte `total` segundos en clips de a lo sumo `clip` s. Todos duran lo mismo salvo, si hace falta, el último.
 * 60 s con clips de 8 → 8 clips (7×8 + 1×4). Con 6 s → 10 clips. → { count, clip, seconds: [..], waste }
 */
export function planClips(total, clip = CLIP_SECONDS) {
  total = Math.max(1, Math.round(Number(total) || 60));
  clip = Math.max(2, Math.min(CLIP_SECONDS, Math.round(Number(clip) || CLIP_SECONDS)));
  const count = Math.ceil(total / clip);
  const seconds = Array.from({ length: count }, (_, i) => Math.min(clip, total - i * clip));
  return { count, clip, seconds, total, starts: seconds.map((_, i) => i * clip) };
}

/** Lee los tramos que marca el guion: «(0:32–0:40)», «(32–40 s)», «0:09–0:14». → [{ n, a, b, text }] por escena, o [] si no hay. */
export function parseRanges(script) {
  const t = (x) => (x.includes(":") ? x.split(":").reduce((m, v) => m * 60 + Number(v), 0) : Number(x));
  const re = /(\d{1,2}(?::\d{2})?)\s*[–—-]\s*(\d{1,2}(?::\d{2})?)\s*s?\b/g;
  const out = [];
  for (const line of String(script).split("\n")) {
    const head = line.slice(0, 80), m = re.exec(head); re.lastIndex = 0;
    if (m && /^\s*(?:#+\s*)?(?:escena\s*)?\d+[.):\s-]/i.test(head) && t(m[2]) > t(m[1])) out.push({ a: t(m[1]), b: t(m[2]), text: line.trim().slice(0, 90) });
  }
  return out.length >= 2 ? out.map((x, i) => ({ n: i + 1, ...x })) : [];
}

/** Qué escena del guion cae en cada clip (por el punto medio del clip; huecos entre escenas → la anterior). */
export function mapClips(plan, ranges) {
  return plan.seconds.map((s, i) => {
    const mid = plan.starts[i] + s / 2;
    return ranges.find((r) => mid >= r.a && mid < r.b + 1) ?? [...ranges].reverse().find((r) => r.a <= mid) ?? ranges[0];
  });
}

const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/**
 * Pide a la IA el plan completo. → { bible, scenes: [{ number, start, end, seconds, title, imagePrompt, animationPrompt, narration }], plan }
 * `bible` es el bloque de personajes/estilo que se pega IGUAL en todos los prompts de imagen (así Flow mantiene a los personajes).
 */
export async function planFlow({ script, seconds = 60, clipSeconds = CLIP_SECONDS, language = "es", style = "", vertical = true }) {
  const plan = planClips(seconds, clipSeconds);
  const ranges = parseRanges(script), mapping = ranges.length ? mapClips(plan, ranges) : [];
  const prompt = [
    `Eres director de arte de un video ${vertical ? "vertical 9:16" : "horizontal 16:9"} de ${plan.total} s que se hará en Google Flow, en DOS pasos por escena: (A) generar una IMAGEN fija y (B) animarla a video (imagen → video).`,
    `Hay EXACTAMENTE ${plan.count} escenas, una por clip: duraciones ${plan.seconds.join(" s, ")} s. Reparte el guion entre ellas respetando su orden Y sus tiempos: si el guion marca segundos por escena, cada clip debe caer en la escena que ocupa ese tramo. NO omitas ninguna escena del guion, y menos el giro y el cierre: los últimos clips tienen que contar el final (lo que pasa en los últimos segundos del guion). Si faltan clips, resume el montaje, no el final. Cada clip cuenta UN momento con UNA acción clara.`,
    style ? `Estilo visual fijo: ${style}.` : "",
    ranges.length ? "" : null,
    ranges.length ? "REPARTO OBLIGATORIO (calculado con los tiempos del guion; cada clip cuenta la escena que se indica):" : null,
    ...(ranges.length ? plan.seconds.map((s, i) => `- Clip ${i + 1} (${mmss(plan.starts[i])}–${mmss(plan.starts[i] + s)}) → escena ${mapping[i].n}: ${mapping[i].text}`) : []),
    "", "GUION:", script.slice(0, 12000), "",
    "DEVUELVE:",
    "- bible: bloque de continuidad en inglés (3–7 líneas, máx. ~1300 caracteres): el ESTILO DE ANIMACIÓN del guion (técnica, trazo, paleta, luz, rostros) y cada personaje con su aspecto y VESTIMENTA exactos (edad, rasgos, ropa con colores, accesorios), tal como los fija el guion. Se pegará TAL CUAL al principio de cada prompt.",
    "- Si el guion trae por escena «Lugar y luz», «Personajes y vestimenta», «Plano», «Cámara y animación» y «Termina en», respétalos en imagePrompt y animationPrompt; la vestimenta de la escena solo modifica la fija (mojado, sucio…).",
    "- scenes[]: title (corto), narration (lo que dice la voz en esa escena, en " + (language === "en" ? "inglés" : "español") + ", o \"\" si no hay), imagePrompt, animationPrompt.",
    "",
    "REGLAS DEL imagePrompt (en inglés, 2–4 frases, SIN repetir la bible):",
    "- Describe sólo lo que se ve en el PRIMER fotograma: encuadre/plano (wide, medium, close-up), quién está y dónde, postura, expresión, objetos clave, hora y luz.",
    "- Composición en planos (fondo, medio, primer plano), personajes con los pies apoyados y a escala coherente, sin objetos que se crucen con ellos.",
    "- NUNCA pidas texto, letras, carteles legibles, logos ni subtítulos dentro de la imagen (Flow los deforma; el texto se pone después).",
    "- Deja aire en la parte alta y baja para la interfaz de la app" + (vertical ? " (zona segura 260–1480 px de 1920)." : "."),
    "",
    "REGLAS DEL animationPrompt (en inglés, 2–3 frases, para imagen → video):",
    "- NO vuelvas a describir la imagen; di sólo QUÉ se mueve y CÓMO: la acción en orden temporal con tiempos aproximados que quepan en la duración de ESE clip (en un clip de 4 s: «0–2 s … 2–4 s …»; nunca pases de su duración), el movimiento de cámara (slow push-in, pan left, handheld, static) y el ambiente (viento, polvo, humo).",
    "- Un solo gesto principal por clip y movimientos pequeños y creíbles; evita multitudes en movimiento, manos complejas y cambios de plano dentro del clip.",
    "- Si habla alguien, di quién y qué dice entre comillas, sin subtítulos en pantalla; cierra con «no text, no subtitles, no watermark».",
    "- El clip debe terminar en una pose que enlace con la siguiente escena.",
  ].filter(Boolean).join("\n");
  const schema = { type: "object", required: ["bible", "scenes"], properties: {
    bible: { type: "string" },
    scenes: { type: "array", items: { type: "object", required: ["title", "imagePrompt", "animationPrompt"], properties: {
      title: { type: "string" }, narration: { type: "string" }, imagePrompt: { type: "string" }, animationPrompt: { type: "string" } } } } } };
  const r = await askJson(prompt, schema, BRAIN);
  const raw = Array.isArray(r.scenes) ? r.scenes : [];
  if (raw.length < 1) throw new Error("La IA no devolvió escenas");
  const bible = String(r.bible ?? "").trim().slice(0, 1500);
  const scenes = plan.seconds.map((s, i) => {
    const x = raw[Math.min(i, raw.length - 1)] ?? {};
    const start = plan.starts[i];
    return {
      number: i + 1, start, end: start + s, seconds: s, range: `${mmss(start)}–${mmss(start + s)}`,
      title: String(x.title ?? `Escena ${i + 1}`).slice(0, 80), narration: String(x.narration ?? "").slice(0, 400),
      imagePrompt: String(x.imagePrompt ?? "").trim().slice(0, 900), animationPrompt: String(x.animationPrompt ?? "").trim().slice(0, 700),
    };
  });
  return { bible, scenes, plan };
}

/** Prompt de imagen listo para pegar en Flow: la biblia de continuidad + la escena + el formato. */
export function fullImagePrompt(bible, scene, vertical = true) {
  return [bible, scene.imagePrompt, `${vertical ? "Vertical 9:16" : "Horizontal 16:9"} composition, no text, no letters, no watermark.`].filter(Boolean).join("\n");
}
