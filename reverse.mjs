// Pantalla «Reverse»: de qué está compuesto un video. El análisis lo hace `estudio.mjs --fondo` (rea-video, en tu equipo);
// aquí se lanza, se sigue su avance y se ordena lo que dejó en estudios/a-fondo/<id>/.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const BASE = path.join(ROOT, "estudios", "a-fondo");
const SUBIDOS = path.join(ROOT, "estudios", "subidos");
const VIDEO = /\.(mp4|mov|webm)$/i;
const TIPOS = { live_action: "Cámara real", ai_video: "Video generado por IA", avatar: "Avatar", cg_3d: "Render 3D", code_render: "Gráficos o plantilla", screen_capture: "Captura de pantalla", still_motion: "Imagen fija con movimiento", static_hold: "Imagen quieta", anim_2d: "Animación 2D", stop_motion: "Stop motion", film_footage: "Material de archivo" };
const CORTES = { cut: "corte", fade: "fundido", slide: "deslizamiento", wipe: "barrido", dissolve: "disolvencia", start: "" };
const leer = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };

let job = null;   // solo un análisis a la vez: usa mucha memoria

/** Carpeta de un análisis; nunca fuera de estudios/a-fondo. */
export function carpeta(id, base = BASE) {
  const d = path.resolve(base, String(id ?? ""));
  if (path.dirname(d) !== path.resolve(base) || !fs.existsSync(d)) throw Object.assign(new Error("no encuentro ese análisis"), { status: 404 });
  return d;
}

export function lista(base = BASE) {
  if (!fs.existsSync(base)) return [];
  return fs.readdirSync(base).map((id) => ({ id, b: path.join(base, id, "breakdown.json") })).filter((x) => fs.existsSync(x.b))
    .map((x) => ({ id: x.id, titulo: leer(path.join(base, x.id, "origen.json"))?.titulo ?? x.id, fecha: fs.statSync(x.b).mtimeMs }))
    .sort((a, b) => b.fecha - a.fecha);
}

function rutaVideo(dir) {
  const local = path.join(dir, "video.mp4"), o = leer(path.join(dir, "origen.json"))?.origen;
  return fs.existsSync(local) ? local : o && VIDEO.test(o) && fs.existsSync(o) ? o : null;
}

/** Lo medido y lo explicado, ya ordenado para la pantalla. */
export function ficha(id, base = BASE) {
  const dir = carpeta(id, base), d = leer(path.join(dir, "breakdown.json"));
  if (!d) throw Object.assign(new Error("ese análisis no terminó"), { status: 404 });
  const s = d.summary ?? {}, a = d.audio ?? {}, src = d.source ?? {}, pct = (x) => `${Math.round((x ?? 0) * 100)} %`;
  const medidas = [
    ["Duración", `${Number(s.duration ?? src.duration ?? 0).toFixed(1)} s`],
    ["Formato", `${src.width}×${src.height} · ${Math.round(src.fps)} fps`],
    ["Planos", `${s.shots ?? d.shots?.length ?? 0} (media ${s.avg_shot_s ?? "?"} s)`],
    ["Hecho con (estimado, falla a menudo)", (s.production_mix ?? []).map((p) => `${TIPOS[p.label] ?? p.label} ${pct(p.ratio)}`).join(", ") || "?"],
    ["Transiciones", Object.entries(s.transitions ?? {}).filter(([k]) => CORTES[k] !== "").map(([k, n]) => `${CORTES[k] ?? k} ${n}`).join(", ") || "ninguna"],
    ["Voz", a.voice?.present ? `en el ${pct(a.voice.ratio)} del video` : "no se detecta"],
    ["Música", a.music?.present ? `en el ${pct(a.music.ratio)} del video` : "no se detecta"],
    ["Efectos de sonido", String(a.sfx?.events?.length ?? 0)],
    ["Certeza del análisis", pct(s.confidence)],
  ];
  const planos = (d.shots ?? []).map((p, i) => {
    const n = p.index ?? i + 1, foto = `frames/scene_${String(n).padStart(2, "0")}_mid.jpg`;
    const tipo = p.survey_look?.answer;
    return { n, desde: p.start, hasta: p.end, dura: p.duration, tipo: TIPOS[tipo] ?? tipo ?? "", entra: CORTES[p.transition_in] ? `entra con ${CORTES[p.transition_in]}` : "", foto: fs.existsSync(path.join(dir, foto)) ? foto : null };
  });
  const pistas = [["Voz", "stems/vocals.wav"], ["Música", "stems/music.wav"], ["Efectos", "stems/effects.wav"]]
    .filter(([, f]) => fs.existsSync(path.join(dir, f))).map(([nombre, archivo]) => ({ nombre, archivo }));
  return { id, titulo: leer(path.join(dir, "origen.json"))?.titulo ?? id, medidas, planos, pistas, ia: leer(path.join(dir, "ficha.json")), video: !!rutaVideo(dir), informe: fs.existsSync(path.join(dir, "report.html")) };
}

export function iniciar(origen, { verIA = true } = {}) {
  if (job?.estado === "en curso") throw Object.assign(new Error("ya hay un video analizándose; espera a que termine"), { status: 409 });
  const o = String(origen ?? "").trim();
  if (!/^https?:\/\//i.test(o) && !(path.resolve(o).startsWith(SUBIDOS + path.sep) && fs.existsSync(o))) throw Object.assign(new Error("pega un enlace (https://…) o sube un archivo"), { status: 400 });
  const j = (job = { estado: "en curso", id: null, log: "" });
  const p = spawn(process.execPath, [path.join(ROOT, "estudio.mjs"), "--fondo", o, ...(verIA ? [] : ["--sin-ia"])], { cwd: ROOT });
  if (process.platform === "darwin" && p.pid) spawn("caffeinate", ["-i", "-w", String(p.pid)], { stdio: "ignore" }).unref();   // que el Mac no se duerma a mitad
  const oir = (t) => { j.log = (j.log + t).slice(-4000); j.id ??= j.log.match(/^@carpeta (.+)$/m)?.[1] ?? null; };
  p.stdout.on("data", (t) => oir(String(t))); p.stderr.on("data", (t) => oir(String(t)));
  p.on("error", (e) => Object.assign(j, { estado: "error", error: e.message }));
  p.on("close", (code) => Object.assign(j, code === 0 ? { estado: "listo" } : { estado: "error", error: j.log.trim().split("\n").slice(-4).join("\n") }));
}

export function estado() {
  if (!job) return null;
  const paso = job.id ? leer(path.join(BASE, job.id, "progress.json"))?.step : "descargando";
  return { estado: job.estado, id: job.id, paso, error: job.error };
}

export function rutasReverse({ json, body, rawBody, streamFile, notFound }) {
  return {
    "GET /api/reverse/list": (req, res) => json(res, { items: lista() }),
    "GET /api/reverse/status": (req, res) => json(res, { job: estado() }),
    "GET /api/reverse/ficha": (req, res, q) => json(res, ficha(q.get("id"))),
    "POST /api/reverse/start": async (req, res) => { const b = await body(req); iniciar(b.origen, { verIA: b.verIA !== false }); json(res, { ok: true }); },
    "POST /api/reverse/explicar": async (req, res) => { const dir = carpeta((await body(req)).id); await (await import("./estudio.mjs")).explicar(dir); json(res, { ok: true }); },
    "POST /api/reverse/upload": async (req, res, q) => {
      const nombre = path.basename(q.get("file") ?? "").replace(/[^\p{L}\p{N}._ -]/gu, "-");
      if (!VIDEO.test(nombre)) return json(res, { error: "solo videos mp4, mov o webm" }, 400);
      fs.mkdirSync(SUBIDOS, { recursive: true });
      const f = path.join(SUBIDOS, nombre);
      fs.writeFileSync(f, await rawBody(req));
      json(res, { origen: f });
    },
    "GET /api/reverse/file": (req, res, q) => {
      const dir = carpeta(q.get("id")), rel = q.get("f") ?? "";
      const file = rel === "video" ? rutaVideo(dir) : path.resolve(dir, rel);
      if (!file || (rel !== "video" && !file.startsWith(dir + path.sep)) || !fs.existsSync(file)) notFound();
      const tipo = { ".html": "text/html; charset=utf-8", ".jpg": "image/jpeg", ".png": "image/png", ".wav": "audio/wav", ".mp3": "audio/mpeg", ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm" }[path.extname(file).toLowerCase()] ?? "application/octet-stream";
      streamFile(req, res, file, tipo);
    },
  };
}
