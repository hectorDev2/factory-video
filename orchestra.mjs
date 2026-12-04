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
import { SAFE_VERTICAL as SAFE_V } from "./deliver.mjs";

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

// Capa narrativa adaptada de vox-director (Alisa Qian, MIT): arcos, tipos de gancho, tamaños de plano y movimientos.
export const ARCS = [
  ["hook_payoff", "una sola idea (el más seguro): gancho → contexto → crece → recompensa → remate"],
  ["three_act", "cuento con personajes: planteamiento → conflicto que sube → resolución"],
  ["man_in_hole", "caída y remontada (el arco mejor valorado): bien → cae → se hunde → sale → mejor que antes"],
  ["story_spine", "fábula: había una vez… → cada día… → hasta que un día… → por eso… → hasta que al fin… → desde entonces…"],
  ["timeline", "historia o evolución: inicio → hecho → hecho → giro → hoy → lección"],
  ["myth_buster", "desmentir una creencia: el DATO primero → el mito → por qué falla → qué creer"],
  ["how_it_works", "proceso o producto: gancho → qué es → 2–3 pasos mostrados → beneficio → llamada"],
  ["pas", "anuncio: problema → se agrava → solución → prueba → llamada"],
  ["bab", "anuncio: antes → después → el puente (tu producto) → llamada"],
  ["aida", "anuncio a público frío: atención → interés → deseo → acción"],
  ["listicle", "lista: promesa → punto → punto → … → el mejor → resumen"],
  ["origin", "origen de una marca o persona: su mundo → chispa → salto → lucha → logro → hoy"],
];
const HOOKS = ["pregunta_directa", "dato_sorprendente", "adelanto_del_final", "conflicto_en_marcha", "error_comun", "secreto_revelado", "advertencia", "ruptura_de_patron"];
const SIZES = ["EST_WIDE", "WIDE", "MEDIUM", "CLOSE", "DETAIL"];
const MOVES = ["static", "push_in", "pull_out", "pan", "tilt", "parallax", "element", "follow"];
const MOVE_FAMILY = { push_in: "scale", pull_out: "scale", pan: "translate", tilt: "translate", follow: "translate", parallax: "layers", element: "layers", static: "static" };

// Anti-monotonía (la palanca más grande según vox-director): dos escenas vecinas nunca repiten movimiento ni familia,
// ni tamaño de plano; «static» solo para la recompensa o la frase clave (máx. 2 por video). Se corrige en código.
export function varyShots(scenes) {
  let statics = 0;
  return scenes.map((x, i, a) => {
    let move = MOVES.includes(x.move) ? x.move : "push_in", size = SIZES.includes(x.size) ? x.size : "MEDIUM";
    if (move === "static" && ++statics > 2) move = "parallax";
    const prev = i ? a[i - 1]._move : null;
    if (prev && (move === prev || MOVE_FAMILY[move] === MOVE_FAMILY[prev])) {
      const order = ["push_in", "pan", "parallax", "pull_out", "tilt", "element"];
      move = order.find((m) => MOVE_FAMILY[m] !== MOVE_FAMILY[prev] && m !== a[i + 1]?.move) ?? "parallax";
    }
    if (i && size === a[i - 1]._size) size = size === "CLOSE" ? "MEDIUM" : size === "MEDIUM" ? "CLOSE" : size === "DETAIL" ? "CLOSE" : "MEDIUM";
    x._move = move; x._size = size;
    return x;
  }).map(({ _move, _size, ...x }) => ({ ...x, move: _move, size: _size }));
}

const DIRECTION_SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["logline", "emotion", "arc", "hookType", "endingType", "look", "hook", "cast", "scenes", "rhythm", "ending", "never"],
  properties: {
    logline: { type: "string", maxLength: 240 },
    arc: { type: "string", enum: ARCS.map((a) => a[0]) },
    hookType: { type: "string", enum: HOOKS },
    endingType: { type: "string", enum: ["hard_cut", "quick_cta", "loop_close"] },
    emotion: { type: "string", maxLength: 240 },
    look: { type: "object", additionalProperties: false, required: ["palette", "typography", "texture", "light"], properties: {
      palette: { type: "array", minItems: 3, maxItems: 5, items: { type: "string", maxLength: 80 } },
      typography: { type: "string", maxLength: 200 }, texture: { type: "string", maxLength: 200 }, light: { type: "string", maxLength: 200 } } },
    hook: { type: "string", maxLength: 300 },
    cast: { type: "array", maxItems: 8, items: { type: "object", additionalProperties: false, required: ["name", "look"], properties: { name: { type: "string", maxLength: 40 }, look: { type: "string", maxLength: 220 } } } },
    scenes: { type: "array", minItems: 2, maxItems: 24, items: { type: "object", additionalProperties: false, required: ["start", "end", "story", "idea", "must", "size", "move", "camera", "transition"], properties: {
      must: { type: "array", minItems: 1, maxItems: 3, items: { type: "string", maxLength: 90 } }, size: { type: "string", enum: SIZES }, move: { type: "string", enum: MOVES }, start: { type: "number" }, story: { type: "string", maxLength: 200 }, end: { type: "number" }, idea: { type: "string", maxLength: 260 }, camera: { type: "string", maxLength: 160 }, transition: { type: "string", maxLength: 160 }, text: { type: "string", maxLength: 160 } } } },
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
export async function writeDirection({ brain, project, kind, material, update, duration = 0, format = "", safe = null, noSubs = false }) {
  if (!brain) return null;
  update?.({ activity: ["🧠 Claude escribe la dirección"] });
  const prompt = [
    `Eres el director de ${kind}. Otra IA (el obrero) lo construirá en código con HyperFrames y solo ve lo que escribas: tu dirección es un PLAN DE RODAJE, no una lista de gustos.`,
    duration ? `Duración total: ${Math.round(duration)} s${format ? `; formato ${format}` : ""}${safe ? `; zonas que tapa la app (px): ${JSON.stringify(safe)}` : ""}.` : "",
    "Entrega, en español y con decisiones concretas y verificables (cosas que se puedan ver en un fotograma):",
    "- logline: de qué trata en una frase, y emotion: el arco emocional de principio a fin.",
    "- look: palette (3–5 colores con su función; hex si puedes), typography, texture y light.",
    "- hook: qué se ve en el primer segundo. hookType: el tipo de gancho (el 65 % decide en 3 s; nunca gastes la escena 1 en presentar).",
    `- arc: la estructura narrativa que mejor le queda al material (si el material ya trae su estructura, la que lo describe): ${ARCS.map(([k, d]) => `${k} = ${d}`).join("; ")}.`,
    "- endingType: hard_cut (corta en el remate; invita a volver a verlo), quick_cta (≤ 2 s, una acción en 3–5 palabras) o loop_close (la última frase o imagen refleja la primera y el video se repite sin costura: el mejor para retención en TikTok).",
    `- por escena, size (${SIZES.join(" / ")}) y move (${MOVES.join(" / ")}), UNO por escena. Anti-monotonía: dos escenas vecinas no repiten movimiento ni tamaño; alterna familias (escala ↔ desplazamiento ↔ capas); «static» solo en la recompensa o la frase clave. Prohibidos los giros de cámara, dolly-zoom y zooms bruscos.`,
    `- scenes: de 3 a ${Math.min(24, Math.max(8, Math.ceil((duration || 40) / 5)))} escenas que cubran de 0 a ${duration ? Math.round(duration) : "el final"} s sin huecos ni solapes, de 3 a 7 s cada una (ritmo de reel: nada de escenas largas con una sola frase); para cada una: start/end en segundos, story (el momento del MATERIAL que cuenta esta escena, citado o resumido: cada escena sale de él), idea (qué se ve, qué cuenta y, si hay voz, la frase que se dice en ella), camera (plano y movimiento), transition (corte o transición de 0,3–0,6 s; sin fundidos a negro)${noSubs ? ". No propongas texto en pantalla en ningún campo (no uses text)" : " y, si hay texto en pantalla, text"}. Sé breve: cada campo en 1–2 frases.`,
    "- cast: los personajes que salen (vacío si no hay), cada uno con un aspecto que lo distinga de los demás A SIMPLE VISTA y en silueta: estatura y complexión, forma de cabeza/pelo/sombrero, una prenda u objeto propio y su color DE LA PALETA. Dos personajes nunca se parecen (que el prestamista no se confunda con el protagonista).",
    "- must (por escena): 1 a 3 cosas que TIENEN que verse en el fotograma para que la escena se entienda (personaje + acción + objeto clave). Se comprueba al final. Escenas CONSTRUIBLES: como mucho 2–3 personajes y UNA acción clara por escena; si el guion pide algo muy complejo (multitudes, caídas, transformaciones), elige el plano que lo cuenta de forma simple (detalle, sombra, reacción) en vez de pedir algo que se dibujará mal.",
    `- Ningún color fuera de la paleta en ropa, cielo o fondos (los tonos de piel solo si el estilo lleva caras con color). El cierre es una IMAGEN de la historia${noSubs ? ", sin título ni texto" : " con el título encima"}, nunca una tarjeta sobre negro.`,
    "- COHERENCIA (lo que más estropea un video): cada escena cuenta un momento del material o su consecuencia directa, en orden, y quien mira entiende qué pasa sin leer el guion. Prohibidos los planos sueltos o decorativos: símbolos, sueños, objetos, lugares o personajes que el material no trae o que no se explican en la escena anterior o siguiente. Los mismos personajes, lugares y objetos se ven igual de una escena a otra.",
    "- rhythm: cómo sube y baja la energía y dónde caen los cortes fuertes. ending: cómo se siente el último plano.",
    "- never: lo que NO hay que hacer en este video (concreto, no genérico) y los errores fáciles de cometer.",
    "", DIRECTOR_PRINCIPLES, "",
    "No repitas el material: tómalo como dado. Nada de preámbulos ni preguntas.",
    "", "MATERIAL:", clip(material, 7000),
  ].filter(Boolean).join("\n");
  try {
    const d = await askJson(prompt, DIRECTION_SCHEMA, brain);
    d.scenes = varyShots(fitScenes(d.scenes, duration));
    if (noSubs) for (const x of d.scenes) delete x.text; // el obrero dibuja todo lo que el plan ponga aquí
    if (!d.scenes.length || String(d.logline ?? "").length < 10) return null;
    const md = [
      "# Dirección creativa (escrita por Claude)", "",
      `**Idea:** ${d.logline}`, `**Emoción:** ${d.emotion}`, `**Estructura:** ${d.arc ?? "—"} (${ARCS.find((a) => a[0] === d.arc)?.[1] ?? ""}) · **Gancho:** ${d.hookType ?? "—"} · **Final:** ${d.endingType ?? "—"}`, "",
      "## Mirada", ...(d.look.palette ?? []).map((x) => `- Color: ${x}`), `- Tipografía: ${noSubs ? "ninguna, la película va sin texto superpuesto" : d.look.typography}`, `- Textura: ${d.look.texture}`, `- Luz: ${d.look.light}`, "",
      `## Gancho (primer segundo)\n${d.hook}`, "",
      ...(d.cast?.length ? ["## Reparto (cada uno se dibuja con UNA función y se ve igual en todas las escenas)", ...d.cast.map((c) => `- **${c.name}:** ${c.look}`), ""] : []),
      "## Escena por escena", ...d.scenes.map((x, i) => `${i + 1}. **${mmss(x.start)}–${mmss(x.end)}** · ${x.idea}${x.story ? `\n   - Cuenta: ${x.story}` : ""}${x.must?.length ? `\n   - Debe verse: ${x.must.join(" · ")}` : ""}\n   - Cámara: ${x.size ?? ""} · ${x.move ?? ""} — ${x.camera}\n   - Transición: ${x.transition}${x.text ? `\n   - Texto en pantalla: ${x.text}` : ""}`), "",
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
export async function reviewVideo({ runClaude, brain, file, project, context, update, noText = false, direction = null, motion = false, script = "" }) {
  if (!brain || !fs.existsSync(file)) return null;
  const dir = path.join(project, "_review"); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const dur = Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }).stdout) || 0;
  if (!dur) return null;
  const scenes = (direction?.scenes ?? []).filter((x) => x.end > x.start);
  const marks = [{ t: Math.min(0.4, dur / 2), label: "primer fotograma (gancho)" }];
  if (scenes.length) scenes.slice(0, 16).forEach((x, i) => marks.push({ t: Math.min(dur - 0.2, (x.start + x.end) / 2), label: `escena ${i + 1} (${mmss(x.start)}–${mmss(x.end)}): ${clip(x.idea, 140)}${x.story ? ` · cuenta: ${clip(x.story, 120)}` : ""}${x.must?.length ? ` · DEBE VERSE: ${x.must.join(", ")}` : ""}` }));
  else for (let i = 0; i < 6; i++) marks.push({ t: dur * (i + 0.5) / 6, label: `a los ${mmss(dur * (i + 0.5) / 6)}` });
  marks.push({ t: Math.max(0, dur - 0.4), label: "último fotograma (cierre)" });
  const frames = [];
  // En vertical, un recuadro rojo fino marca la zona segura de TikTok/Reels/Shorts (lo de fuera lo tapa la app).
  const [vw, vh] = (spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file], { encoding: "utf8" }).stdout || "").trim().split(",").map(Number);
  const vertical = vh > vw;
  const guide = vertical ? `,drawbox=x=iw*${SAFE_V.left}:y=ih*${SAFE_V.top}:w=iw*${(1 - SAFE_V.left - SAFE_V.right).toFixed(3)}:h=ih*${(1 - SAFE_V.top - SAFE_V.bottom).toFixed(3)}:color=red@0.75:t=2` : "";
  for (const [i, m] of marks.entries()) {
    const out = path.join(dir, `f${i + 1}.jpg`);
    spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(Math.max(0, m.t)), "-i", file, "-frames:v", "1", "-vf", "scale=540:-2" + guide, out]);
    if (fs.existsSync(out)) frames.push(`${out}  ← ${m.label}`);
  }
  if (frames.length < 3) return null;
  // Tiras de movimiento: 6 fotogramas seguidos (medio segundo) a mitad de cada escena. Un fotograma suelto no deja ver
  // brazos que se balancean con la pierna de su lado, pies que patinan o extremidades que saltan o se separan del cuerpo.
  const strips = [];
  if (motion) for (const [i, m] of marks.slice(1, -1).slice(0, 8).entries()) {
    const out = path.join(dir, `m${i + 1}.jpg`);
    spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(Math.max(0, m.t - 0.25)), "-i", file, "-frames:v", "1", "-vf", "fps=12,scale=240:-2,tile=6x1", out]);
    if (fs.existsSync(out)) strips.push(`${out}  ← tira de movimiento de ${m.label.split(":")[0]} (6 fotogramas seguidos, de izquierda a derecha)`);
  }
  update?.({ activity: ["🧠 Claude revisa el resultado contra la dirección"] });
  const prompt = [
    "Eres el director y revisor de un video corto. Mira con la herramienta Read cada imagen (son fotogramas del video, con su etiqueta):",
    ...frames.map((f) => `- ${f}`),
    ...strips.map((f) => `- ${f}`),
    strips.length ? "En las tiras de movimiento revisa a los personajes con cuerpo (si no hay, ignóralas): brazos y piernas unidos al tronco y del mismo largo en toda la tira; al caminar o correr cada brazo va al revés que la pierna de su lado; codos y rodillas no se doblan al revés; los pies de apoyo no patinan ni flotan; nada salta de un fotograma a otro. Si algo falla es un problema GRAVE: di la escena, qué extremidad y el arreglo (usar rig.js: rig.pose con distance, bone() y mixPose)." : "",
    vertical ? "El recuadro ROJO fino de los fotogramas NO es parte del video: marca la zona segura. Lo que queda fuera lo tapa la interfaz de TikTok/Reels (arriba la cabecera, abajo el texto de la publicación, a la derecha los botones). Subtítulos, textos, caras o la acción clave fuera del recuadro es un problema GRAVE." : "",
    context ? `Contexto: ${clip(context, 600)}` : "",
    direction ? `Dirección acordada: ${clip(direction.logline, 200)} · Mirada: ${clip((direction.look?.palette ?? []).join("; "), 200)}. Cierre pedido: ${clip(direction.ending, 160)}. Prohibido: ${clip((direction.never ?? []).join("; "), 300)}.` : "",
    script ? `Historia que debe contar (guion de la persona): ${clip(script, 2500)}` : "",
    "Evalúa y da una nota de 0 a 10 (score) por: (1) el primer fotograma engancha, (2) cada escena muestra lo que su etiqueta pide, (3) texto legible y dentro de la zona segura, (4) continuidad de paleta y estilo, (5) variedad de planos y ritmo, (6) el cierre se siente, (7) COHERENCIA: viendo los fotogramas en orden se entiende la historia; cada escena pertenece a su momento del guion; los personajes, lugares y objetos se ven igual de una escena a otra.",
    "También es GRAVE (va a issues): personajes adultos con tamaños incoherentes entre sí en el mismo plano (uno gigante junto a otro diminuto a la misma distancia) o que cambian de tamaño sin que cambie el plano; un personaje en primer plano mezclado con otros de cuerpo entero; cuerpos montados o encimados unos sobre otros; planos recargados donde no se sabe en 1 s quién es el protagonista ni qué hace; y caras de perfil (nariz hacia un lado) con dos ojos. Indica la escena y el personaje.",
    "Una escena FUERA DE CONTEXTO es GRAVE (va a issues): no se entiende por qué está ahí, no corresponde a su momento del guion, mete objetos, lugares, símbolos o personajes que la historia no trae, o un personaje cambia de aspecto. El arreglo es rehacerla para que muestre su momento del guion con los mismos personajes y lugar.",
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

/**
 * Pie de publicación para TikTok de una película: abre con el conflicto (no con el título), sin destripar el giro,
 * y cierra con una pregunta al público. Es lo que mejor funcionó en la cuenta (Don Dimas: 8,5 % de me gusta y comentarios).
 * → { options: [{ caption, hashtags[] }] } o null.
 */
export async function writeCaption({ brain, title, script, direction = null, language = "es" }) {
  if (!brain) return null;
  const lang = language === "en" ? "inglés" : "español";
  const prompt = [
    `Escribe 3 opciones DISTINTAS de pie de publicación en ${lang} para TikTok de esta película corta: «${title}».`,
    "Reglas (vienen de lo que ya funcionó en la cuenta):",
    "- La primera frase plantea el CONFLICTO o la apuesta con tensión, como si fuera un chisme: «Hizo un pacto con el diablo, pero una sola palabra cambió su destino». Nunca empieces con el título, «Hoy les traigo» ni datos del autor.",
    "- NO destripes el giro final: insinúalo para que vean hasta el final.",
    "- Termina con una PREGUNTA directa al público que invite a comentar (opinión o «¿qué habrías hecho tú?»), no con «sígueme».",
    "- Máximo 150 caracteres sin contar hashtags; máximo 2 emojis.",
    "- 4 o 5 hashtags concretos de la obra, el autor, el país o el género (p. ej. #ricardopalma #tradicionesperuanas #leyendas #historiasdeterror). Prohibidos #fyp, #viral, #parati.",
    direction?.logline ? `Idea del director: ${direction.logline}` : "",
    "", "GUION:", clip(script, 5000),
  ].filter(Boolean).join("\n");
  const schema = { type: "object", properties: { options: { type: "array", items: { type: "object", properties: { caption: { type: "string" }, hashtags: { type: "array", items: { type: "string" } } }, required: ["caption", "hashtags"] } } }, required: ["options"] };
  const r = await askJson(prompt, schema, brain);
  const options = (r.options ?? []).slice(0, 3).map((o) => ({
    caption: String(o.caption ?? "").trim().slice(0, 220),
    hashtags: [...new Set((o.hashtags ?? []).map((t) => "#" + String(t).replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "").toLowerCase()))].filter((t) => t.length > 2 && !/^#(fyp|foryou|viral|parati|xyzbca)$/.test(t)).slice(0, 5),
  })).filter((o) => o.caption);
  return options.length ? { options } : null;
}
