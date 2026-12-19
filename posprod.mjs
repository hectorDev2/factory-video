// Pantalla «Posproducción»: cambiar narrador, texto, música, volúmenes, subtítulos y parpadeos de un video ya hecho.
// Cada montaje escribe una hoja nueva (<nombre>-post-<fecha>.audio.json) y un video nuevo: nunca pisa los anteriores.
// La mezcla la hace flow-audio.mjs en un proceso aparte (`node posprod.mjs montar <hoja>`), para no congelar la interfaz.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { musicaPara } from "./flow-post.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SALIDAS = path.join(ROOT, "output");
const AUDIOS = path.join(SALIDAS, "_audios");
const AUDIO = /\.(mp3|m4a|wav|aac|flac|ogg)$/i;
const KOKORO = ["em_santa", "em_alex", "ef_dora"];   // voces de VoiceStudio (la app tiene que estar abierta)
export const VOCES = ["M1", "M2", "M3", "M4", "M5", "F1", "F2", "F3", "F4", "F5", ...KOKORO];
export const esKok = (v) => /^[a-z]{2}_[a-z]+$/.test(String(v));
export const esClon = (v) => /^clon:[\w-]+$/.test(String(v));   // «clon:<perfil>»: una voz clonada en VoiceStudio (OmniVoice)
const vozDe = (id) => ({ proveedor: KOKORO.includes(id) || esKok(id) || esClon(id) ? "voicestudio" : "supertonic", id });
/** Perfiles clonados de VoiceStudio → [{ id: "clon:<perfil>", nombre }] (vacío si la app no está abierta). */
async function kokoroVS() { try { return (await (await import("./clonar-voz.mjs")).listarKokoro()).map((k) => ({ id: k.id, nombre: k.nombre })); } catch { return []; } }
async function clonesVS() {
  try { const r = await fetch("http://127.0.0.1:3900/profiles", { signal: AbortSignal.timeout(1500) }); return (await r.json()).filter((p) => p.id).map((p) => ({ id: "clon:" + p.id, nombre: p.name })); } catch { return []; }
}
const fallo = (msg, status = 400) => Object.assign(new Error(msg), { status });
const leer = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };
const num = (v, def, min, max) => (Number.isFinite(Number(v)) && v !== "" && v !== null ? Math.min(max, Math.max(min, Number(v))) : def);

/** Ruta dentro de output/ (lo que manda la interfaz); nunca fuera. */
export function enSalidas(rel, ext = /\.mp4$/i, root = ROOT) {
  const base = path.join(root, "output"), f = path.resolve(root, String(rel ?? ""));
  if (!f.startsWith(base + path.sep) || !ext.test(f) || !fs.existsSync(f)) throw fallo("no encuentro ese archivo", 404);
  return f;
}

function medir(video) {
  const j = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", video]).toString());
  const v = j.streams.find((s) => s.codec_type === "video");
  return { total: Number(j.format.duration), ancho: v?.width, alto: v?.height, conAudio: j.streams.some((s) => s.codec_type === "audio") };
}

/** Todo lo que se puede abrir: hojas guardadas (se editan con su texto) y videos sueltos. */
export function lista() {
  const todo = fs.existsSync(SALIDAS) ? fs.readdirSync(SALIDAS, { recursive: true }).map(String) : [];
  const orden = (a, b) => b.fecha - a.fecha, dato = (f) => ({ ruta: path.join("output", f), fecha: fs.statSync(path.join(SALIDAS, f)).mtimeMs });
  const hojas = todo.filter((f) => f.endsWith(".audio.json")).filter((f) => { const h = leer(path.join(SALIDAS, f)); return h?.video && fs.existsSync(path.resolve(ROOT, h.video)); }).map(dato).sort(orden);
  const videos = todo.filter((f) => f.endsWith(".mp4") && !/\.sub\.mp4$|\.tmp\.mp4$/.test(f)).map(dato).sort(orden).slice(0, 80);
  return { hojas, videos, voces: VOCES };
}

/** Estado del formulario a partir de una hoja guardada o de un video suelto. */
export function abrir({ hoja, video }) {
  let h = hoja ? leer(enSalidas(hoja, /\.audio\.json$/i)) : null;
  if (!h && video) {   // un video ya montado trae su hoja al lado: se edita desde su imagen base, sin duplicar el audio
    const v = enSalidas(video), cand = [v.replace(/\.mp4$/i, ".audio.json"), v.replace(/(-final|-sonido)?\.mp4$/i, ".audio.json")].find((f) => fs.existsSync(f));
    const prev = cand && leer(cand);
    if (prev?.video && fs.existsSync(path.resolve(ROOT, prev.video))) { h = prev; hoja = path.relative(ROOT, cand); }
  }
  const base = enSalidas(h ? h.video : video), m = medir(base), mezcla = h?.mezcla ?? {};
  return {
    hoja: hoja ?? null, video: path.relative(ROOT, base), ...m,
    frases: (h?.narracion ?? []).map((n) => ({ at: n.at, text: n.text })),
    voz: h?.voz?.id ?? "M3", vozArchivo: h?.vozArchivo ?? "",
    musica: h?.musicaArchivo ? "archivo" : h?.musica ? "generada" : "ninguna", musicaArchivo: h?.musicaArchivo ?? "",
    niveles: { voz: mezcla.voz ?? 1.5, musica: mezcla.musica ?? 0.14, original: mezcla.original ?? (!h && m.conAudio ? 1 : 0) },
    subtitulos: !!h?.subtitulos, parpadeos: (h?.parpadeos ?? []).join(", "),
  };
}

/** Del formulario a la hoja que entiende flow-audio.mjs. */
export function hojaDe(f, { video, salida, total, conAudio = true, musicaGenerada }) {
  const filas = (f.vozArchivo ? [] : f.frases ?? []).map((x, i) => {
    const text = String(x.text ?? "").replace(/\s+/g, " ").trim();
    const at = typeof x.at === "string" && x.at.trim() ? Number(x.at) : x.at;
    if (text && (!Number.isFinite(at) || at < 0 || at + 1 > total)) {
      throw fallo(`La frase ${i + 1} debe empezar dentro del video y dejar al menos 1 segundo antes del final (${total} s).`);
    }
    return { at, text, fila: i + 1 };
  }).filter((x) => x.text).sort((a, b) => a.at - b.at);
  const narracion = filas.map(({ at, text, fila }, i) => {
    const siguiente = filas[i + 1];
    if (siguiente && at + 1 > siguiente.at) {
      throw fallo(`Las frases ${fila} y ${siguiente.fila} se superponen. Separá los inicios al menos 1 segundo.`);
    }
    const limite = siguiente?.at ?? total;
    const fin = Math.min(limite, Number(Math.max(at + 1, limite - 0.4).toFixed(2)));
    return { id: `n${i + 1}`, at, fin, text };
  });
  const hoja = {
    video, salida, idioma: "es", voz: vozDe(VOCES.includes(f.voz) || esKok(f.voz) || esClon(f.voz) ? f.voz : "M3"), narracion,
    mezcla: { voz: num(f.niveles?.voz, 1.5, 0, 3), musica: num(f.niveles?.musica, 0.14, 0, 1), efectos: 0.17, original: conAudio ? num(f.niveles?.original, 0, 0, 2) : 0 },
  };
  if (f.vozArchivo) hoja.vozArchivo = f.vozArchivo;
  if (f.musica === "archivo" && f.musicaArchivo) hoja.musicaArchivo = f.musicaArchivo;
  else if (f.musica === "generada") hoja.musica = musicaGenerada ?? musicaPara(tramos(narracion, total), total);
  if (f.subtitulos && narracion.length) hoja.subtitulos = f.subtitulos === "papel" ? { estilo: "papel", tam: 64, y: 0.8, ancho: 0.86 } : { tam: 66, y: 0.7 };
  const p = String(f.parpadeos ?? "").split(/[,;\s]+/).map(Number).filter((t) => t > 0 && t < total);
  if (p.length) hoja.parpadeos = p;
  return hoja;
}

/** Deja el video sin sonido: copia la imagen tal cual (segundos, sin recodificar). */
function quitarAudio(base, f) {
  const nombre = path.basename(f.hoja ?? f.video).replace(/(\.audio)?\.(json|mp4)$/i, "").replace(/(-post-\d+|-sonido|-final)+$/, "");
  const salida = path.join(path.dirname(base), `${nombre}-mudo-${new Date().toISOString().replace(/\D/g, "").slice(4, 14)}.mp4`);
  const j = (trabajo = { estado: "en curso", salida: path.relative(ROOT, salida), hoja: "", log: "" });
  const p = spawn("ffmpeg", ["-loglevel", "error", "-y", "-i", base, "-map", "0:v", "-c:v", "copy", "-an", "-movflags", "+faststart", salida]);
  p.stderr.on("data", (t) => (j.log = (j.log + t).slice(-3000)));
  p.on("error", (e) => Object.assign(j, { estado: "error", log: e.message }));
  p.on("close", (code) => (j.estado = code === 0 ? "listo" : "error"));
  return { salida: j.salida };
}

/** Tramos para la música: uno por frase; sin frases, escenas de 8 s. */
function tramos(narracion, total) {
  const cortes = narracion.length > 1 ? [0, ...narracion.slice(1).map((n) => n.at - 0.4), total] : [...Array.from({ length: Math.ceil(total / 8) }, (_, i) => i * 8), total];
  return cortes.slice(0, -1).map((at, i) => ({ at, dur: Math.max(0.5, cortes[i + 1] - at) }));
}

let trabajo = null;   // un montaje a la vez
export const estadoMontaje = () => trabajo;

export function montar(f) {
  if (trabajo?.estado === "en curso") throw fallo("ya hay un montaje en curso; espera a que termine", 409);
  const base = enSalidas(f.video), m = medir(base);
  if (f.subtitulos && (m.ancho !== 1080 || m.alto !== 1920)) throw fallo("los subtítulos solo se graban en videos de 1080×1920");
  for (const a of [f.vozArchivo, f.musica === "archivo" ? f.musicaArchivo : ""]) if (a) enSalidas(a, AUDIO);
  if (f.sinAudio) return quitarAudio(base, f);
  const previa = f.hoja ? leer(enSalidas(f.hoja, /\.audio\.json$/i)) : null;
  const nombre = path.basename(f.hoja ?? f.video).replace(/(\.audio)?\.(json|mp4)$/i, "").replace(/(-post-\d+|-sonido|-final)+$/, "");
  const sello = new Date().toISOString().replace(/\D/g, "").slice(4, 14);
  const salida = path.join(path.dirname(base), `${nombre}-post-${sello}.mp4`), rutaHoja = salida.replace(/\.mp4$/, ".audio.json");
  const hoja = hojaDe(f, { video: path.relative(ROOT, base), salida: path.relative(ROOT, salida), total: m.total, conAudio: m.conAudio, musicaGenerada: previa?.musica });
  if (previa?.efectos) hoja.efectos = previa.efectos;   // los efectos no se editan aquí: se conservan
  fs.writeFileSync(rutaHoja, JSON.stringify(hoja, null, 2));
  const j = (trabajo = { estado: "en curso", salida: hoja.salida, hoja: path.relative(ROOT, rutaHoja), log: "" });
  const p = spawn(process.execPath, [fileURLToPath(import.meta.url), "montar", rutaHoja], { cwd: ROOT });
  const oir = (t) => (j.log = (j.log + t).slice(-3000));
  p.stdout.on("data", (t) => oir(String(t))); p.stderr.on("data", (t) => oir(String(t)));
  p.on("error", (e) => Object.assign(j, { estado: "error", log: e.message }));
  p.on("close", (code) => (j.estado = code === 0 ? "listo" : "error"));
  return { salida: hoja.salida };
}

/** Una frase de prueba con la voz elegida → archivo .wav en output/_audios. */
function muestra(voz, texto, iniciar = spawn) {
  return new Promise((ok, ko) => {
    if (!VOCES.includes(voz) && !esKok(voz) && !esClon(voz)) return ko(fallo("voz desconocida"));
    const p = iniciar(process.execPath, [fileURLToPath(import.meta.url), "muestra", voz, String(texto || "Sonaron las doce. A esa hora, ninguna dama andaba sola.").slice(0, 200)], { cwd: ROOT });
    let out = "", err = "";
    p.once("error", (e) => ko(fallo(`No pude iniciar la muestra: ${e.message}`, 500)));
    p.stdout.on("data", (t) => (out += t)); p.stderr.on("data", (t) => (err += t));
    p.on("close", (code) => { const f = out.match(/^@muestra (.+)$/m)?.[1]; code === 0 && f ? ok(f) : ko(fallo(err.trim().split("\n").pop() || "no pude generar la muestra", 500)); });
  });
}

export function rutasPosprod({ json, body, rawBody, streamFile, canciones, iniciarMuestra }) {
  return {
    "GET /api/post/list": async (req, res) => json(res, { ...lista(), clones: await clonesVS(), kokoro: (await kokoroVS()).filter((k) => !KOKORO.includes(k.id)), canciones: canciones?.listar() ?? [], audios: fs.existsSync(AUDIOS) ? fs.readdirSync(AUDIOS).filter((f) => AUDIO.test(f) && !f.startsWith("muestra-")).map((f) => path.join("output", "_audios", f)) : [] }),
    "GET /api/post/open": (req, res, q) => json(res, abrir({ hoja: q.get("hoja"), video: q.get("video") })),
    "POST /api/post/render": async (req, res) => {
      const f = await body(req);
      if (f.musica === "cancion") {   // una canción de la biblioteca: se copia a _audios y se usa como archivo de música
        const src = canciones?.archivo(String(f.musicaId ?? ""));
        if (!src) return json(res, { error: "no encuentro esa canción en tu biblioteca" }, 400);
        fs.mkdirSync(AUDIOS, { recursive: true });
        const dst = path.join(AUDIOS, `cancion-${path.basename(src)}`);
        if (!fs.existsSync(dst)) fs.copyFileSync(src, dst);
        Object.assign(f, { musica: "archivo", musicaArchivo: path.join("output", "_audios", path.basename(dst)) });
      }
      json(res, montar(f));
    },
    "GET /api/post/status": (req, res) => json(res, { job: trabajo }),
    "POST /api/post/sample": async (req, res) => { const b = await body(req); json(res, { ruta: await muestra(b.voz, b.texto, iniciarMuestra) }); },
    "POST /api/post/upload": async (req, res, q) => {
      const nombre = path.basename(q.get("file") ?? "").replace(/[^\p{L}\p{N}._ -]/gu, "-");
      if (!AUDIO.test(nombre)) return json(res, { error: "solo audio: mp3, m4a, wav, aac, flac u ogg" }, 400);
      fs.mkdirSync(AUDIOS, { recursive: true });
      fs.writeFileSync(path.join(AUDIOS, nombre), await rawBody(req));
      json(res, { ruta: path.join("output", "_audios", nombre) });
    },
    "GET /api/post/file": (req, res, q) => {
      const f = enSalidas(q.get("f"), /\.(mp4|mp3|m4a|wav|aac|flac|ogg)$/i);
      streamFile(req, res, f, { ".mp4": "video/mp4", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".wav": "audio/wav" }[path.extname(f).toLowerCase()] ?? "application/octet-stream");
    },
  };
}

// ---------- procesos aparte ----------
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [orden, a, b] = process.argv.slice(2);
  const audio = await import("./flow-audio.mjs");
  if (orden === "montar") {
    const hoja = leer(a), salida = path.resolve(ROOT, hoja.salida);
    await audio.mezclar(a, { log: console.log });
    if (hoja.parpadeos?.length) {
      const tmp = salida.replace(/\.mp4$/, ".tmp.mp4");
      execFileSync(process.execPath, [path.join(ROOT, "flow-parpadeo.mjs"), salida, tmp, hoja.parpadeos.join(",")], { stdio: "inherit" });
      fs.renameSync(tmp, salida);
    }
  } else if (orden === "calentar") {   // genera las voces por adelantado (quedan en caché) mientras se hace otra cosa
    await audio.locutar(leer(a), () => {});
  } else if (orden === "muestra") {
    const [v] = await audio.locutar({ voz: vozDe(a), narracion: [{ id: "muestra", at: 0, fin: 60, text: b }] }, () => {});
    fs.mkdirSync(AUDIOS, { recursive: true });
    const destino = path.join(AUDIOS, `muestra-${a.replace(/\W+/g, "-")}.wav`);
    fs.copyFileSync(v.file, destino);
    console.log(`@muestra ${path.relative(ROOT, destino)}`);
  }
}
