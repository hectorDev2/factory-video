// Videoclip con letra: fondo animado que late con los beats (kit de Motion graphics) + la canción + la letra dinámica encima.
// Pasos: 1) fondo musical → 2) unirlo al fragmento de la canción → 3) «Reel con subtítulos» sobre ese video (con la letra oficial si hay).
import { PYTHON } from "./bin.mjs";
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { chromeEnv } from "./motion.mjs";
import { askJson } from "./ai.mjs";
import { DIRECTOR_PRINCIPLES } from "./orchestra.mjs";
import { makeFilm, filmStatus } from "./film.mjs";

const MOTIVOS = ["orbes", "anillos", "rejilla", "lineas", "estrellas", "lluvia", "barras", "sol", "ciudad", "neon", "geometria", "onda", "particulas", "haces"];
const ANIMOS = ["alegre", "triste", "romantico", "energico", "oscuro", "nostalgico", "fiesta", "epico", "misterioso"];
const EFECTOS = ["marco", "bokeh", "glitch", "grano", "scanlines", "destellos", "confeti", "humo", "haces"];
const PLAN_SCHEMA = {
  type: "object",
  properties: {
    escenas: {
      type: "array",
      items: {
        type: "object",
        properties: {
          inicio: { type: "number" }, fin: { type: "number" },
          motivo: { type: "string", enum: MOTIVOS },
          motivo2: { type: "string", enum: [...MOTIVOS, "ninguno"] },
          animo: { type: "string", enum: ANIMOS },
          efectos: { type: "array", items: { type: "string", enum: EFECTOS } },
          a: { type: "string" }, b: { type: "string" },
          energia: { type: "number" }, idea: { type: "string" },
        },
        required: ["inicio", "fin", "motivo", "motivo2", "animo", "efectos", "a", "b", "energia", "idea"],
      },
    },
  },
  required: ["escenas"],
};


/** La letra COMPLETA de la canción (oficial o pegada) y en qué punto de la canción cae el fragmento, para que la IA entienda la historia entera y no solo el tramo. */
export function songContext(req, dur) {
  const full = String(req.official?.fullText || req.customLyrics || "").trim();
  if (full.length < 20) return "";
  const total = Number(req.songDuration) || 0, st = Number(req.start) || 0;
  const where = total > 0 ? `El fragmento va del segundo ${Math.round(st)} al ${Math.round(st + dur)} de una canción de ${Math.round(total)} s (${Math.round((st / total) * 100)} %–${Math.round(Math.min(1, (st + dur) / total) * 100)} % de la canción).` : `El fragmento empieza en el segundo ${Math.round(st)} de la canción.`;
  return `LETRA COMPLETA DE LA CANCIÓN (úsala para entender la historia, el tono, quién habla y cómo evoluciona; ${where} Pinta SOLO el fragmento, pero que su escenario encaje con lo que viene antes y después):\n${full.slice(0, 5000)}`;
}

// La IA lee la letra y diseña el videoclip como un guion: una escena visual por tramo, con su motivo, sus colores y su energía.
export async function planVisuals({ lines, dur, bpm, title, model, plain, context }) {
  const sung = lines.length ? lines.map((l) => `[${l.t.toFixed(1)} s] ${l.text}`).join("\n") : plain ? `(letra pegada por la persona, SIN tiempos y puede ser de la canción entera: usa solo su emoción general)\n${String(plain).slice(0, 1500)}` : "(instrumental o sin letra)";
  const prompt = [
    `Eres director de arte de un videoclip hecho solo con motion graphics (sin fotos ni personas). La canción se llama «${title}» y el fragmento dura ${Math.round(dur)} s${bpm ? ` (~${Math.round(bpm * 60)} BPM)` : ""}.`,
    "", "LETRA CON TIEMPOS (segundos desde el inicio del fragmento):", sung, "",
    ...(context ? [context, ""] : []),
    DIRECTOR_PRINCIPLES, "",
    `Diseña de 3 a 7 escenas que cubran de 0 a ${Math.round(dur)} s sin huecos ni solapes (cada una dura al menos 3 s; el inicio de cada escena debe coincidir con el comienzo de un verso cuando sea posible).`,
    `Para cada una elige: 'animo' (${ANIMOS.join(", ")}) según lo que dice y siente la letra; un 'motivo' principal (${MOTIVOS.join(", ")}) y, si suma, un 'motivo2' como segunda capa (o "ninguno"); y de 0 a 3 'efectos' (${EFECTOS.join(", ")}).`,
    "Guía de motivos: lluvia = tristeza o nostalgia; estrellas = viaje, sueño, infinito; sol = amor, calidez, atardecer; ciudad = noche, calle, fiesta urbana; rejilla = retro, electrónica; lineas = fluidez, mar, viento; barras = energía, ritmo fuerte, estribillo; anillos = pulso, impacto; orbes = suave, ambiental; neon = noche, ciudad, intensidad pop; geometria = moderno, electrónico, caos ordenado; onda = voz, emoción que crece; particulas = ternura, magia, recuerdos; haces = concierto, estribillo grande, épico.",
    "Guía de ánimo y efectos: triste → lluvia o particulas con humo y grano, colores fríos y apagados, energía 1; alegre → sol, barras o geometria con confeti, destellos y colores vivos; romantico → particulas o sol con bokeh, destellos y tonos rosa/dorado; energico → neon, barras o anillos con glitch y marco; oscuro → ciudad, neon o rejilla con humo, scanlines y glitch; nostalgico → sol o lluvia con grano y scanlines, tonos cálidos y gastados; fiesta → neon, haces o geometria con confeti y marco; epico → haces, estrellas o anillos con destellos y humo; misterioso → estrellas, onda o orbes con humo y scanlines. Varía el ánimo entre escenas si la letra cambia de emoción (estrofa suave, estribillo intenso).",
    "Colores 'a' y 'b' en hex (#rrggbb), saturados pero que funcionen sobre fondo oscuro, coherentes con la emoción y distintos entre escenas vecinas. 'energia' de 1 (calma) a 3 (intensa): sube en estribillos. 'idea' es una frase corta en español que describe la escena. No repitas el mismo motivo en dos escenas seguidas.",
  ].join("\n");
  const { escenas } = await askJson(prompt, PLAN_SCHEMA, model);
  const ok = (escenas ?? []).filter((e) => e && MOTIVOS.includes(e.motivo) && /^#[0-9a-f]{6}$/i.test(e.a ?? "") && /^#[0-9a-f]{6}$/i.test(e.b ?? "")).sort((x, y) => x.inicio - y.inicio);
  if (!ok.length) throw new Error("plan vacío");
  // cierra huecos y solapes: cada escena empieza donde termina la anterior; la primera en 0 y la última en la duración
  return ok.map((e, i) => ({ ...e, inicio: i === 0 ? 0 : ok[i - 1].fin ?? e.inicio, fin: i === ok.length - 1 ? dur : ok[i + 1].inicio, energia: Math.max(1, Math.min(3, Math.round(e.energia))), animo: ANIMOS.includes(e.animo) ? e.animo : "neutro", motivo2: MOTIVOS.includes(e.motivo2) && e.motivo2 !== e.motivo ? e.motivo2 : null, efectos: (e.efectos ?? []).filter((f) => EFECTOS.includes(f)).slice(0, 3) }))
    .map((e, i, arr) => ({ ...e, inicio: i === 0 ? 0 : arr[i - 1].fin })).filter((e) => e.fin - e.inicio > 0.5);
}

const fmtOf = (p) => (p.w > p.h ? "16x9" : p.h === 1350 ? "4x5" : p.w === p.h ? "1x1" : "9x16");

function runKit(dir, args, onLine) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [path.join("scripts", "render.mjs"), ...args], { cwd: dir, env: { ...process.env, ...chromeEnv() } });
    let log = "";
    const on = (d) => { log += d; onLine?.(String(d)); };
    p.stdout.on("data", on); p.stderr.on("data", on);
    p.on("error", reject);
    p.on("close", (code) => (code === 0 ? resolve(log) : reject(new Error(log.trim().split("\n").slice(-3).join(" ").slice(0, 300) || `el render terminó con código ${code}`))));
  });
}

// Escenarios con Lemo-Opuscar: la IA dirige un video entero (sin texto) con el fragmento de la canción como banda sonora.
// Después se le pone encima la letra con el mismo motor de siempre.
async function lemoBase({ root, req, update, deps, dur, fmt, base }) {
  const st = filmStatus(root);
  if (!st.ready) throw new Error(st.hint ?? "Lemo-Opuscar no está listo");
  const name = `clip-${req.name}`, dir = path.join(root, "films", req.client, name);
  fs.mkdirSync(path.join(dir, "music"), { recursive: true });
  const frag = path.join(dir, "music", "fragment.mp3");
  if (!fs.existsSync(frag)) {
    const cut = spawnSync("ffmpeg", ["-y", "-v", "error", "-ss", String(req.start ?? 0), "-t", String(dur), "-i", req.audioFile, "-vn", "-c:a", "libmp3lame", "-q:a", "2", frag], { encoding: "utf8" });
    if (cut.status !== 0) throw new Error("no pude cortar el fragmento de la canción: " + (cut.stderr || "").slice(-200));
  }
  const off = req.official?.start ?? req.start ?? 0;
  const lines = (req.official?.lines ?? []).filter((l) => l.text && l.t - off >= -1 && l.t - off < dur).map((l) => `[${Math.max(0, l.t - off).toFixed(1)} s] ${l.text}`);
  const script = [
    `VIDEOCLIP de la canción «${req.title ?? req.name}». Dura exactamente ${dur} s y va con la música elegida.`,
    "Diseña ESCENARIOS: un lugar o mundo visual por tramo de la letra, que cuente lo que dice y sienta su emoción. Cambia de escenario en los versos, sube la intensidad en el estribillo y haz que los cortes y los golpes de imagen caigan en los beats. Sin texto en pantalla.",
    req.theme ? `IDEA DE LA PERSONA: ${req.theme}` : "",
    lines.length ? `LETRA CON TIEMPOS (segundos desde el inicio del video):\n${lines.join("\n")}` : req.customLyrics ? `LETRA (pegada por la persona, sin tiempos; puede ser de la canción entera, usa solo su emoción y sus imágenes):\n${String(req.customLyrics).slice(0, 1500)}` : "(Sin letra disponible: sigue el ritmo y la emoción de la música.)",
    songContext(req, dur),
  ].filter(Boolean).join("\n\n");
  const fr = { client: req.client, name, style: req.filmStyle, styleName: req.filmStyleName ?? req.filmStyle, script, language: req.language === "en" ? "en" : "es", vertical: fmt.h >= fmt.w, seconds: dur,
    song: true, noText: true, voice: false, effort: req.effort === "high" ? "high" : "medium", brand: "", model: req.model, resume: req.resume ?? undefined };
  const out = await makeFilm({ root, req: fr, update: (p) => update(p?.pct != null ? { ...p, pct: p.pct * 0.7 } : p), deps });
  // la película se guarda solo como base: no debe aparecer en la galería junto al videoclip final
  fs.mkdirSync(path.dirname(base), { recursive: true });
  fs.copyFileSync(out.output, base);
  fs.rmSync(out.output, { force: true }); fs.rmSync(out.output.replace(/\.mp4$/, ".srt"), { force: true });
  return out.project;
}

export async function makeClip({ root, req, update, deps }) {
  const { PLATFORMS, makeLyrics } = deps;
  const fmt = PLATFORMS[req.format] ?? PLATFORMS["instagram-reels"];
  const KIT = path.join(root, "motion-graphics-viegas");
  const dur = Math.max(8, Math.min(Number(req.duration) || 30, 120));
  const dir = path.join(root, "motion", "_clips", `${req.client}-${req.name}`);
  const baseRel = path.join(".clipbase", req.client, `${req.name}.mp4`), base = path.join(root, "output", baseRel);
  const step = (phase, pct) => update({ phase, pct });

  const lyricsReq = {
    client: req.client, name: req.name, source: baseRel, fromOutput: true, format: req.format, style: req.style, accent: req.accent, font: req.font, position: req.position,
    language: req.language, show: req.show, title: req.title ?? req.name, artist: req.artist ?? null, from: 0, duration: dur, full: false, model: req.model, quality: req.quality, official: req.official ?? null, customLyrics: req.customLyrics ?? "", offset: req.offset ?? 0,
  };
  if (req.engine === "lemo") {
    step(`Lemo-Opuscar diseña los escenarios (estilo ${req.filmStyleName ?? req.filmStyle})`, 3);
    await lemoBase({ root, req, update, deps, dur, fmt, base });
    update({ phase: "Poniendo la letra sobre los escenarios", pct: 72 });
    return makeLyrics({ root, req: lyricsReq, update: (p) => update(p?.pct != null ? { ...p, pct: 72 + p.pct * 0.28 } : p), deps });
  }
  if (!fs.existsSync(path.join(KIT, "scripts", "render.mjs"))) throw new Error("Falta la carpeta motion-graphics-viegas (el kit de motion graphics)");
  step("Preparando el fondo animado", 4);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(dir), { recursive: true });
  const [w, h] = [fmt.w, fmt.h];
  const mk = spawnSync(PYTHON, [path.join(KIT, "scripts", "nuevo.py"), dir, "--plantilla", "2d", "--escenas", "0", "--ancho", String(w), "--alto", String(h)], { encoding: "utf8" });
  if (mk.status !== 0) throw new Error("no pude preparar el proyecto del fondo: " + (mk.stderr || mk.stdout).slice(-200));
  let html = fs.readFileSync(path.join(root, "clip", "fondo.html"), "utf8");
  // Guion visual: la IA diseña una escena por tramo a partir de la letra (si falla, un fondo único que late).
  step("La IA diseña las escenas del videoclip", 6);
  let escenas = [{ inicio: 0, fin: dur, motivo: "orbes", a: "#0e7490", b: "#a21caf", energia: 2, idea: "Fondo ambiental que late con la música" }];
  try {
    const lines = (req.official?.lines ?? []).filter((l) => l.text && l.t - (req.official?.start ?? 0) >= -1 && l.t - (req.official?.start ?? 0) < dur).map((l) => ({ t: Math.max(0, l.t - (req.official?.start ?? 0)), text: l.text }));
    const bpm = req.beats?.length > 3 ? (req.beats.length - 1) / (req.beats.at(-1) - req.beats[0]) : null;
    escenas = await planVisuals({ lines, dur, bpm, title: req.title ?? req.name, model: req.model, plain: req.customLyrics, context: songContext(req, dur) });
  } catch (e) { update({ planError: e.message }); }
  update({ visualPlan: escenas });
  const params = { formato: fmtOf(fmt), duracion: dur, beats: (req.beats ?? []).map((b) => Math.round(b * 1000) / 1000), escenas };
  html = html.replace(/(<script id="params" type="application\/json">)[\s\S]*?(<\/script>)/, (_, a, b) => `${a}\n${JSON.stringify(params)}\n${b}`);
  fs.mkdirSync(path.join(dir, "escenas"), { recursive: true });
  fs.writeFileSync(path.join(dir, "escenas", "fondo.html"), html);

  step("Dibujando el fondo que late con la música", 10);
  await runKit(dir, ["video", "fondo", "--calidad", "previa"], () => update({}));
  const bg = path.join(dir, "resultados", "fondo-previa.mp4");
  if (!fs.existsSync(bg)) throw new Error("el fondo no se generó");

  step("Uniendo el fondo con la canción", 30);
  fs.mkdirSync(path.dirname(base), { recursive: true });
  const mux = spawnSync("ffmpeg", ["-y", "-v", "error", "-i", bg, "-ss", String(req.start ?? 0), "-t", String(dur), "-i", req.audioFile, "-map", "0:v:0", "-map", "1:a:0",
    "-c:v", "copy", "-af", `afade=t=in:d=0.15,afade=t=out:st=${Math.max(0, dur - 0.5)}:d=0.5`, "-c:a", "aac", "-b:a", "192k", "-shortest", base], { encoding: "utf8" });
  if (mux.status !== 0) throw new Error("no pude unir el fondo con la canción: " + (mux.stderr || "").slice(-200));

  // Letra dinámica encima (el mismo motor del «Reel con subtítulos»); con la letra oficial, solo se traduce.
  const out = await makeLyrics({ root, req: lyricsReq, update: (p) => update(p?.pct != null ? { ...p, pct: 35 + p.pct * 0.65 } : p), deps });
  return out;
}
