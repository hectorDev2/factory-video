// Películas por guion con Lemo-Opuscar (vendor/lemo-opuscar): 99 estilos, cada película hecha entera en código por la IA.
// La fábrica solo prepara el encargo (guion + estilo + medidas) y deja que Claude siga las guías de la biblioteca
// (AGENTS.md, DIRECTOR.md, TECHNIQUE.md y el STYLE.md del estilo) dentro de la carpeta films/<cliente>/<nombre>/.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { parseSpec } from "./ai.mjs";
import { planRoles, writeDirection, reviewVideo } from "./orchestra.mjs";
import { vozConfig, vozEstado } from "./voz-tts.mjs";
import { hasBin } from "./bin.mjs";

// Duración de un audio (sin importar song.mjs: ese módulo importa generate.mjs y haría un ciclo).
const probeDuration = (file) => Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }).stdout) || 0;

export const filmTools = (lib) => [
  "Read", "Write", "Edit", "Glob", "Grep", "TodoWrite",
  "Bash(sh:*)", "Bash(bash:*)", "Bash(python3:*)", "Bash(python:*)", "Bash(node:*)", "Bash(npm:*)", "Bash(npx:*)", "Bash(uv:*)", "Bash(ffmpeg:*)", "Bash(ffprobe:*)",
  `Bash(${lib}/.venv/bin/python:*)`, `Bash(${lib}/.venv/bin/python3:*)`, `Bash(${lib}/.venv/bin/pip:*)`, `Bash(${lib}/node_modules/.bin/*:*)`,
  "Bash(cd:*)", "Bash(ls:*)", "Bash(cat:*)", "Bash(mkdir:*)", "Bash(cp:*)", "Bash(mv:*)", "Bash(head:*)", "Bash(tail:*)", "Bash(wc:*)", "Bash(echo:*)", "Bash(pwd:*)", "Bash(which:*)", "Bash(test:*)", "Bash(touch:*)", "Bash(du:*)",
];
export const FILM_TIMEOUT_MS = 100 * 60 * 1000;
const DIRS = (root) => ({ lib: path.join(root, "vendor", "lemo-opuscar") });

export function filmStyles(root) {
  const { lib } = DIRS(root), dir = path.join(lib, "styles");
  if (!fs.existsSync(dir)) return [];
  const out = [];
  // los estilos marcados con ✦ dibujan con un generador de imágenes que la persona tiene que aportar
  let img = new Set(); try { img = new Set(fs.readFileSync(path.join(dir, "README.md"), "utf8").split("\n").filter((l) => l.includes("✦")).map((l) => (l.match(/`([a-z0-9-]+)`/) ?? [])[1])); } catch {}
  for (const slug of fs.readdirSync(dir).filter((d) => !d.startsWith("_") && !d.startsWith("."))) {
    const f = path.join(dir, slug, "style.json");
    if (!fs.existsSync(f)) continue;
    try {
      const j = JSON.parse(fs.readFileSync(f, "utf8"));
      out.push({ slug, name: j.en, cn: j.cn, category: j.category_en, film: j.film, line: j.line, uses: j.uses ?? [], needsImages: img.has(slug), hasPoster: fs.existsSync(path.join(dir, slug, "poster.jpg")) });
    } catch {}
  }
  return out.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

export function filmStatus(root) {
  const { lib } = DIRS(root);
  const installed = fs.existsSync(path.join(lib, "AGENTS.md"));
  const deps = installed && fs.existsSync(path.join(lib, "node_modules")) && fs.existsSync(path.join(lib, ".venv"));
  const voice = installed && fs.existsSync(path.join(lib, ".venv"));
  const ffmpeg = hasBin("ffmpeg");
  const claude = hasBin("claude");
  const ready = installed && deps && ffmpeg && claude;
  let hint = null;
  if (!installed) hint = "Falta la biblioteca (vendor/lemo-opuscar)";
  else if (!deps) hint = "Faltan sus paquetes de Lemo-Opuscar (node_modules o .venv)";
  else if (!ffmpeg) hint = "Falta FFmpeg en el PATH";
  else if (!claude) hint = "Falta Claude Code en el PATH";
  return { installed, deps, voice, ffmpeg, claude, ready, hint };
}

export function filmPrompt({ root, req, project }) {
  const { lib } = DIRS(root);
  const size = req.vertical ? "1080×1920 (vertical, usa --size 1080x1920 en las herramientas de render)" : "1920×1080";
  return [
    `Haz una película corta con la biblioteca Lemo-Opuscar, que está en ${lib}.`,
    `Lee primero ${lib}/AGENTS.md (sección Workflow), ${lib}/DIRECTOR.md, ${lib}/TECHNIQUE.md y ${lib}/styles/${req.style}/STYLE.md. El estilo es «${req.styleName}» y es fijo.`,
    `Trabaja SOLO dentro de esta carpeta (${project}); la biblioteca es de lectura: nunca construyas dentro de styles/. Los paquetes ya están instalados en ${lib} (Node en node_modules, Python en .venv).`,
    "",
    "ENCARGO (ya está todo decidido: no hagas preguntas, no pidas storyboard, decide tú lo que falte):",
    `- Idioma de la voz y de los subtítulos: ${req.language === "en" ? "inglés" : "español"}.`,
    req.song ? `- MÚSICA ELEGIDA: el audio ya está en ${req.song.file} (${req.song.seconds} s). Es la banda sonora y es de la persona: úsalo tal cual (no compongas ni reemplaces música, no lo estires ni lo repitas). La película dura EXACTAMENTE ${req.song.seconds} s. Detecta sus beats con las herramientas de la biblioteca y haz que los cortes y los golpes visuales caigan en ellos. ${req.noText ? "Es un VIDEOCLIP: sin narración y SIN NINGÚN TEXTO en pantalla (ni letra, ni títulos, ni subtítulos, ni créditos): la letra se superpone después, así que mantén libre la zona central y evita elementos que compitan con ella. Diseña ESCENARIOS (lugares, mundos, objetos y personajes dibujados) que cuenten la letra y cambien con ella; en TREATMENT.md deja la lista de escenarios con su tramo de tiempo." : "Sin narración: la letra puede aparecer como texto en pantalla (subtítulos animados) según el estilo."} Mezcla solo foley suave por debajo de la música.` : "",
    `- Formato: ${size}. Duración objetivo: ${req.song ? `exactamente ${req.song.seconds}` : `unos ${req.seconds}`} segundos.`,
    req.song ? "" : `- ${req.mute ? "SIN AUDIO: película muda. No generes narración, música ni efectos de sonido (no gastes tiempo en audio); todo se cuenta con imagen y texto en pantalla." : req.voice ? "Con narración (voz sintética) y subtítulos incrustados." : "Sin narración: solo música y efectos; los textos van en pantalla."}`,
    req.voice && !req.mute && !req.song ? "- VOZ NATURAL (importante, un fallo frecuente es la voz robótica): usa la voz neuronal tal cual la entrega el motor, SIN bajar el tono (pitch +0Hz) y con rate cercano a +0 %. NUNCA estires ni comprimas el audio con atempo/asetrate para que quepa en una escena (déjalo en 1.0): si una frase no cabe, vuelve a sintetizarla con un rate algo mayor en el propio motor (+4 %, +8 %, como máximo +12 %) o acorta el texto o la pausa. Nada de reverb, eco ni efectos sobre la voz; como mucho un highpass suave y un compresor suave. Las pausas entre frases las pone el montaje, no un audio más lento." : "",
    req.song && req.mute ? "- La entrega final va SIN AUDIO (se quita al terminar): la canción solo sirve para el ritmo de los cortes; no hace falta foley." : "",
    req.brand ? `- Marca o cliente: ${req.brand}. Puede aparecer su nombre, sin inventar logos.` : "",
    "- La película debe seguir este GUION. Cada párrafo o línea es una escena: respeta su orden y su idea, y reparte el tiempo entre ellas. No inventes datos, cifras ni citas que el guion no traiga.",
    "",
    "GUION:",
    req.script,
    "",
    "Si esta carpeta ya trae trabajo previo (TREATMENT.md, voice/, imágenes, código), NO empieces de cero: revísalo y continúa desde donde quedó.",
    `ENTREGA: deja el video final como ${project}/final.mp4 (H.264${req.mute ? "" : " + AAC"}) y, junto a él, TREATMENT.md y los subtítulos .srt. Si algo no se puede hacer, hazlo lo mejor posible y explícalo en una línea al final; no te detengas a preguntar.`,
  ].filter(Boolean).join("\n");
}

export async function makeFilm({ root, req, update, deps }) {
  const { lib } = DIRS(root);
  const st = filmStatus(root);
  if (!st.ready) throw new Error(st.hint ?? "faltan herramientas para hacer películas");
  const project = path.join(root, "films", req.client, req.name);
  const output = path.join(root, "output", "film", req.client, `${req.name}.mp4`);
  fs.mkdirSync(project, { recursive: true });
  fs.writeFileSync(path.join(project, "GUION.md"), req.script);
  if (req.song) {
    const frag = path.join(project, "music", "fragment.mp3");
    if (!fs.existsSync(frag)) throw new Error("falta el fragmento de la canción: vuelve a armar el guion");
    req.song = { file: frag, seconds: Math.round(probeDuration(frag) * 10) / 10 };
  }
  const step = (phase, pct) => update({ phase, ...(pct != null ? { pct } : {}) });
  step(`La IA dirige la película (estilo ${req.styleName})`, 8);
  const prompt = req.resume ? "Continúa donde lo dejaste: revisa lo que ya hay en esta carpeta (TREATMENT.md, voz, código, renders parciales), termina la película según el encargo original y deja final.mp4. No empieces de cero ni hagas preguntas." : filmPrompt({ root, req, project });
  const roles = planRoles(req.model);
  const useCodex = roles.orchestrated && !!deps.runCodex && !req.resume;
  let workPrompt = prompt, direction = null;
  if (useCodex) {
    step("Claude escribe la dirección de la película", 6);
    direction = await writeDirection({ brain: roles.brain, project, kind: `una película de estilo «${req.styleName}»`, material: `GUION:\n${req.script}\n\nEstilo: ${req.styleName}. Formato: ${req.vertical ? "vertical 9:16" : "horizontal 16:9"}. Duración objetivo: ${req.song ? req.song.seconds : req.seconds} s. Idioma: ${req.language === "en" ? "inglés" : "español"}.`, update, duration: req.song ? req.song.seconds : req.seconds, format: req.vertical ? "vertical 9:16" : "horizontal 16:9" });
    if (direction) workPrompt += "\n\nLee también DIRECCION.md (el plan de rodaje de Claude, que dirige este trabajo, con las escenas, su cámara y sus transiciones): síguela escena por escena salvo que choque con las guías de la biblioteca. Al final se revisará el resultado contra ese plan.";
    // Voz local: si se eligió VoiceStudio y responde, el obrero usa su herramienta en vez de edge-tts.
    const vc = vozConfig();
    if (vc.proveedor === "supertonic" && req.voice && !req.song) {
      const est = await vozEstado(vc);
      if (est.ok) {
        const here = path.dirname(fileURLToPath(import.meta.url));
        fs.mkdirSync(path.join(project, "voice"), { recursive: true });
        fs.copyFileSync(path.join(here, "tools", "supertonic_tts.py"), path.join(project, "voice", "supertonic_tts.py"));
        workPrompt += `\n\nVOZ: la narración se locuta con SUPERTONIC 3 (local, 44,1 kHz), NO con edge-tts. Escribe voice/lines.tsv (clave, inicio, fin, rol, texto; separado por tabuladores; inicio y fin son el hueco de la escena) y ejecuta:\n  SUPERTONIC_HOME=${here}/vendor/supertonic LEMO_PY=${lib}/.venv/bin/python FWORDS=${here}/fwords.py ${here}/vendor/supertonic/.venv/bin/python voice/supertonic_tts.py voice/lines.tsv --voices '{"n":"M5", ...}' --out voice\nDeja <clave>.wav y <clave>.json ([[inicio, duración, frase], ...]) como siempre. El NARRADOR (rol "n") es siempre M5. Para cada personaje elige UNA voz distinta y fija de M1…M4 (masculinas) o F1…F5 (femeninas) según su carácter y no la cambies. La herramienta acelera sola (hasta speed 1.15, en el propio modelo) cuando una frase no cabe en su hueco: si avisa «NO CABE», acorta la pausa o el texto, nunca estires el audio con atempo. Menciona en CREDITS que la voz es de Supertonic 3 (Supertone Inc., licencia OpenRAIL-M).`;
      } else update?.({ activity: ["⚠ Supertonic no está disponible: se usa la voz de siempre (" + est.error + ")"] });
    }
    if (vc.proveedor === "voicestudio" && req.voice && !req.song) {
      const est = await vozEstado(vc);
      if (est.ok) {
        fs.mkdirSync(path.join(project, "voice"), { recursive: true });
        fs.copyFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "tools", "voicestudio_tts.py"), path.join(project, "voice", "voicestudio_tts.py"));
        workPrompt += `\n\nVOZ: la narración se locuta con VoiceStudio (local), NO con edge-tts. Escribe voice/lines.tsv (clave, inicio, fin, rol, texto; separado por tabuladores) y ejecuta:\n  VOICESTUDIO_URL=${vc.url} VOICESTUDIO_VOICE=${vc.voz || "default"} VOICESTUDIO_LANG=${vc.idioma} ${lib}/.venv/bin/python voice/voicestudio_tts.py voice/lines.tsv --out voice\nDeja <clave>.wav y <clave>.json ([[inicio, duración, frase], ...]) como siempre. Si hay varios personajes, pasa --voices '{"rol":"<id de voz>"}' (ids en ${vc.url}/v1/audio/voices). Menciona en CREDITS que la voz es de VoiceStudio.`;
      } else update?.({ activity: ["⚠ VoiceStudio no responde: se usa la voz de siempre (" + est.error + ")"] });
    }
    step(`ChatGPT (Codex) construye la película · Claude dirige (estilo ${req.styleName})`, 8);
  }
  const claude = useCodex ? await deps.runCodex(workPrompt, project, update, {
    model: "", addDirs: [lib], env: { LEMO_OPUSCAR_HOME: lib }, effort: req.effort === "high" ? "high" : "medium", pctStep: 0.25, pctCap: 94, timeoutMs: FILM_TIMEOUT_MS,
  }) : await deps.runClaude(prompt, project, update, {
    resume: req.resume || undefined,
    model: parseSpec(req.model).model || "sonnet", tools: filmTools(lib), effort: req.effort === "high" ? "high" : "medium", pctStep: 0.25, pctCap: 94, timeoutMs: FILM_TIMEOUT_MS, addDirs: [lib], env: { LEMO_OPUSCAR_HOME: lib },
  });
  const fail = (msg) => Object.assign(new Error(msg), { project: path.relative(root, project), session: claude.session, limit: claude.limit });
  if (!claude.ok) throw fail(`La IA no terminó la película: ${claude.error ?? "sin detalle"}`);
  const final = path.join(project, "final.mp4");
  const found = fs.existsSync(final) ? final : fs.readdirSync(project).filter((f) => f.endsWith(".mp4")).map((f) => path.join(project, f))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  if (!found) throw fail("La IA terminó, pero no dejó el video final (final.mp4)");
  let finalFile = found;
  if (useCodex) {
    // Claude mira unos fotogramas; si ve algo grave, Codex corrige una sola vez.
    try {
      step("Claude revisa la película", 95);
      const rv = await reviewVideo({ runClaude: deps.runClaude, brain: roles.brain, file: found, project, context: `Película estilo «${req.styleName}», ${req.vertical ? "vertical" : "horizontal"}`, noText: !!req.noText, update, direction });
      fs.writeFileSync(path.join(project, "REVISION.json"), JSON.stringify(rv ?? { ok: null }, null, 1));
      if (rv && !rv.ok && rv.issues.length) {
        step("Codex corrige lo que vio Claude", 95);
        const fix = await deps.runCodex(`Un revisor (el director) comparó la película con DIRECCION.md y vio estos problemas graves (mantén todo lo que ya funciona) (${found}):\n${rv.issues.map((x) => "- " + x).join("\n")}\nCorrígelos con cambios mínimos en el proyecto y vuelve a dejar el video final en ${final}.${req.noText ? " NO añadas texto, letra ni subtítulos: este video va sin texto en pantalla." : ""} Termina con un resumen de 2 líneas.`, project, update, { model: "", addDirs: [lib], env: { LEMO_OPUSCAR_HOME: lib }, pctStep: 0, pctCap: 95, timeoutMs: 40 * 60000 });
        if (fix.ok && fs.existsSync(final)) finalFile = final;
      }
    } catch (e) { update({ activity: [`⚠ Revisión omitida: ${String(e.message).slice(0, 100)}`] }); }
  }
  step("Guardando la película", 96);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  if (req.mute) {
    // Garantiza el video mudo aunque la IA haya metido audio: se copia la imagen tal cual y se pone una pista de silencio
    // (algunas plataformas y reproductores se llevan mal con MP4 sin pista de audio).
    step("Quitando el audio", 97);
    const tmp = output.replace(/\.mp4$/, ".mute.tmp.mp4");
    const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", finalFile, "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
      "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "64k", "-shortest", "-movflags", "+faststart", tmp], { encoding: "utf8" });
    if (r.status !== 0) { fs.rmSync(tmp, { force: true }); throw fail(`No pude quitar el audio: ${(r.stderr || r.error?.message || "").trim().split("\n").pop()}`); }
    fs.renameSync(tmp, output);
  } else fs.copyFileSync(finalFile, output);
  for (const ext of [".srt"]) { const s = fs.readdirSync(project).find((f) => f.endsWith(ext)); if (s) fs.copyFileSync(path.join(project, s), output.replace(/\.mp4$/, ext)); }
  return { output, project };
}
