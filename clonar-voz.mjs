// Clonar voces con TU cuenta de ElevenLabs, locutar un texto o una letra con ellas y poner ese audio a un video.
// La clave se guarda en ai-config.json (fuera de git) y los audios en voces/ (fuera de git): un .mp3 y su .json.
// A ElevenLabs solo viajan las muestras de voz que subes y el texto que locutas; los videos no salen de tu equipo.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadConfig, saveConfig } from "./ai.mjs";

const SELF = fileURLToPath(import.meta.url);
const VOCES = path.join(path.dirname(SELF), "voces");
const API = "https://api.elevenlabs.io";
export const MODELOS = [
  { id: "eleven_multilingual_v2", label: "Multilingual v2 (estable)" },
  { id: "eleven_v4", label: "v4 (el más nuevo y expresivo)" },
  { id: "eleven_flash_v2_5", label: "Flash v2.5 (el más rápido)" },
];
export const MAX_TEXTO = 5000;
const MAX_ACELERAR = 1.25; // más rápido que esto, la voz suena atropellada

export const mal = (msg, status = 400) => Object.assign(new Error(msg), { status });
const clave = () => String(loadConfig().elevenlabs?.apiKey ?? "");
export const configurado = () => !!clave();

function ejecutar(cmd, args, ms) {
  return new Promise((resolve) => {
    const c = spawn(cmd, args, { timeout: ms }); let out = "", err = "";
    c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (err += d));
    c.on("error", (e) => resolve({ ok: false, out, err: e.message }));
    c.on("close", (code) => resolve({ ok: code === 0, out, err }));
  });
}
const ultima = (t) => String(t ?? "").trim().split("\n").pop();
function sonda(file) {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type:format=duration", "-of", "json", file], { encoding: "utf8" });
  try { const j = JSON.parse(r.stdout); return { dur: Number(j.format?.duration) || 0, audio: (j.streams ?? []).some((s) => s.codec_type === "audio") }; } catch { return { dur: 0, audio: false }; }
}

export async function pedir(ruta, { key = clave(), ms = 30000, ...opts } = {}) {
  if (!key) throw mal("Conecta primero tu cuenta de ElevenLabs.");
  let r;
  try { r = await fetch(API + ruta, { ...opts, headers: { ...opts.headers, "xi-api-key": key }, signal: AbortSignal.timeout(ms) }); }
  catch (e) { throw mal(e.name === "TimeoutError" ? "ElevenLabs tardó demasiado en responder." : "No pude conectar con ElevenLabs. Revisa tu internet.", 502); }
  if (r.ok) return r;
  const t = await r.text(); let d = null; try { d = JSON.parse(t).detail; } catch {}
  if (["bad_prompt", "bad_composition_plan"].includes(d?.status)) throw mal("ElevenLabs rechazó el pedido: no nombres artistas ni canciones, ni uses letras con derechos." + (d.data?.prompt_suggestion ? ` Prueba con: «${d.data.prompt_suggestion}»` : ""));
  const msg = (Array.isArray(d) ? d.map((x) => x.msg).join("; ") : typeof d === "string" ? d : d?.message) || t.slice(0, 200);
  throw mal(`ElevenLabs respondió ${r.status}: ${msg}`, 502);
}

// ---------- cuenta y voces ----------

export async function listarVoces(key) {
  const out = []; let token = "";
  for (let i = 0; i < 10; i++) {
    const q = new URLSearchParams({ page_size: "100", ...(token ? { next_page_token: token } : {}) });
    const d = await (await pedir(`/v2/voices?${q}`, { key })).json();
    for (const v of d.voices ?? []) out.push({ id: v.voice_id, nombre: v.name, clonada: ["cloned", "professional"].includes(v.category), muestra: v.preview_url ?? null });
    if (!d.has_more || !d.next_page_token) break;
    token = d.next_page_token;
  }
  return [...new Map(out.map((v) => [v.id, v])).values()];
}

/** Uso del plan. null si la clave no tiene permiso para leerlo: no es imprescindible. */
export async function cuenta() {
  try {
    const s = await (await pedir("/v1/user/subscription")).json();
    return { plan: s.tier, usados: s.character_count, limite: s.character_limit, puedeClonar: s.can_use_instant_voice_cloning };
  } catch { return null; }
}

/** Guarda la clave solo si funciona. Vacía = desconectar. */
export async function conectar(apiKey) {
  const key = String(apiKey ?? "").trim().slice(0, 200);
  if (/[^\x21-\x7e]/.test(key)) throw mal("Esa clave tiene espacios o caracteres raros: cópiala de nuevo.");
  if (key) await listarVoces(key);
  saveConfig({ elevenlabs: { apiKey: key } });
}

/** Clona una voz. `archivos` = File[] de audio o video; se pasan a MP3 antes de subirlos. */
export async function clonar({ nombre, archivos, permiso, limpiar }) {
  nombre = String(nombre ?? "").trim().slice(0, 80);
  if (!nombre) throw mal("Ponle un nombre a la voz.");
  if (!permiso) throw mal("Confirma que la voz es tuya o que tienes permiso de su dueño.");
  if (!archivos.length) throw mal("Añade al menos una grabación de la voz.");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "voz-clon-"));
  try {
    const fd = new FormData(); let total = 0;
    fd.append("name", nombre);
    fd.append("remove_background_noise", String(!!limpiar));
    for (const [i, f] of archivos.slice(0, 10).entries()) {
      const src = path.join(tmp, `in${i}`), mp3 = path.join(tmp, `muestra${i}.mp3`);
      fs.writeFileSync(src, Buffer.from(await f.arrayBuffer()));
      const r = await ejecutar("ffmpeg", ["-y", "-v", "error", "-i", src, "-vn", "-ac", "1", "-ar", "44100", "-b:a", "192k", mp3], 120000);
      if (!r.ok) throw mal(`No pude leer el audio de «${f.name}».`);
      const { dur } = sonda(mp3);
      if (dur < 5) throw mal(`«${f.name}» dura menos de 5 segundos: ElevenLabs no lo acepta.`);
      total += dur;
      fd.append("files", new Blob([fs.readFileSync(mp3)], { type: "audio/mpeg" }), `muestra${i}.mp3`);
    }
    if (total < 10) throw mal("Hacen falta al menos 10 segundos de voz en total (lo ideal: 1 a 2 minutos).");
    const d = await (await pedir("/v1/voices/add", { method: "POST", body: fd, ms: 180000 })).json();
    return { id: d.voice_id, nombre, verificar: !!d.requires_verification };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

// ---------- audios ----------

export function archivoAudio(id) {
  const f = /^[a-z0-9-]+$/.test(String(id ?? "")) ? path.join(VOCES, `${id}.mp3`) : null;
  return f && fs.existsSync(f) ? f : null;
}
const ficha = (id) => { try { return JSON.parse(fs.readFileSync(path.join(VOCES, `${id}.json`), "utf8")); } catch { return {}; } };
export function listarAudios() {
  if (!fs.existsSync(VOCES)) return [];
  return fs.readdirSync(VOCES).filter((f) => f.endsWith(".mp3")).map((f) => { const id = f.slice(0, -4); return { ...ficha(id), id }; }).sort((a, b) => (b.creado ?? 0) - (a.creado ?? 0));
}

// ---------- voces clonadas en local (VoiceStudio + OmniVoice, sin cuenta de ElevenLabs) ----------
const VS = "http://127.0.0.1:3900";
export async function listarLocales() {
  let perfiles = [];
  try {
    const r = await fetch(VS + "/profiles", { signal: AbortSignal.timeout(1500) });
    perfiles = (await r.json()).filter((p) => p.id).map((p) => ({ id: "local:" + p.id, nombre: p.name, clonada: true, local: true, muestra: null }));
  } catch { return []; }
  const kokoro = (await listarKokoro()).map((k) => ({ id: "local:" + k.id, nombre: "Kokoro · " + k.nombre, clonada: true, local: true, muestra: null }));
  return [...perfiles, ...kokoro];
}
// Voces Kokoro (motor mlx-audio) y KittenTTS: preestablecidas, las que VoiceStudio declara en /engines.
const IDIOMA = { a: "inglés EE. UU.", b: "inglés UK", e: "español", f: "francés", h: "hindi", i: "italiano", j: "japonés", p: "portugués", z: "chino" };
export const esKokoro = (v) => /^[a-z]{2}_[a-z]+$/.test(String(v));
export async function listarKokoro() {
  try {
    const t = (await (await fetch(VS + "/engines", { signal: AbortSignal.timeout(2500) })).json()).tts;
    const ids = t.backends.find((b) => b.id === "mlx-audio")?.preset_voices ?? [];
    const nom = (id) => `${id.slice(3)[0].toUpperCase() + id.slice(4)} · ${id[1] === "f" ? "mujer" : "hombre"} · ${IDIOMA[id[0]] ?? id[0]}`;
    return ids.map((id) => ({ id, nombre: nom(id), es: id[0] === "e" })).sort((a, b) => b.es - a.es || a.id.localeCompare(b.id));
  } catch { return []; }
}
/** Dice `texto` con una voz Kokoro de VoiceStudio → bytes de un wav. */
export async function sintetizarKokoro(voz, texto) {
  const post = (ruta, init) => fetch(VS + ruta, { ...init, signal: AbortSignal.timeout(300000) }).catch(() => { throw mal("VoiceStudio no responde: ábrelo y vuelve a intentarlo.", 502); });
  await post("/engines/select", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ family: "tts", backend_id: "mlx-audio", model_id: "mlx-community/Kokoro-82M-bf16" }) });
  const r = await post("/v1/audio/speech", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: "tts-1", input: texto, voice: voz, language: voz[0] === "e" ? "es" : "en", response_format: "wav" }) });
  if (!r.ok) throw mal(`VoiceStudio: ${(await r.text()).slice(0, 200)}`, 502);
  return Buffer.from(await r.arrayBuffer());
}
/** Dice `texto` con un perfil de VoiceStudio (OmniVoice) → bytes de un wav. */
export async function sintetizarLocal(perfil, texto) {
  if (!/^[\w-]+$/.test(String(perfil))) throw mal("Voz no válida.");
  const post = (ruta, init) => fetch(VS + ruta, { ...init, signal: AbortSignal.timeout(900000) }).catch(() => { throw mal("VoiceStudio no responde: ábrelo y vuelve a intentarlo.", 502); });
  await post("/engines/select", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ family: "tts", backend_id: "omnivoice", model_id: "k2-fsa/OmniVoice" }) });
  const f = new FormData(); f.set("text", texto); f.set("profile_id", perfil); f.set("engine", "omnivoice"); f.set("language", "Spanish"); f.set("speed", "1");
  const r = await post("/generate", { method: "POST", body: f });
  if (!r.ok) throw mal(`VoiceStudio: ${(await r.text()).slice(0, 200)}`, 502);
  return Buffer.from(await r.arrayBuffer());
}
async function locutarLocal({ texto, voz, nombreVoz }) {
  fs.mkdirSync(VOCES, { recursive: true });
  const id = `voz-${Date.now().toString(36)}`, wav = path.join(VOCES, `${id}.wav`), file = path.join(VOCES, `${id}.mp3`);
  fs.writeFileSync(wav, await (esKokoro(voz.slice(6)) ? sintetizarKokoro : sintetizarLocal)(voz.slice(6), texto));
  const c = await ejecutar("ffmpeg", ["-y", "-v", "error", "-i", wav, "-ac", "1", "-ar", "44100", "-b:a", "192k", file], 120000);
  fs.rmSync(wav, { force: true });
  const { dur } = sonda(file);
  if (!c.ok || !dur) { fs.rmSync(file, { force: true }); throw mal("VoiceStudio no devolvió un audio válido.", 502); }
  const meta = { texto, voz, nombreVoz: String(nombreVoz ?? "").slice(0, 80), modelo: "OmniVoice (local)", duracion: dur, creado: Date.now() };
  fs.writeFileSync(path.join(VOCES, `${id}.json`), JSON.stringify(meta, null, 1));
  return { ...meta, id };
}

export async function locutar({ texto, voz, nombreVoz, modelo }) {
  texto = String(texto ?? "").trim();
  if (!texto) throw mal("Escribe o trae el texto que dirá la voz.");
  if (texto.length > MAX_TEXTO) throw mal(`El texto tiene ${texto.length} caracteres y el máximo es ${MAX_TEXTO}.`);
  if (/^local:[\w-]+$/.test(String(voz ?? ""))) return locutarLocal({ texto, voz, nombreVoz });
  if (!/^[A-Za-z0-9]+$/.test(String(voz ?? ""))) throw mal("Elige una voz.");
  const model_id = MODELOS.some((m) => m.id === modelo) ? modelo : MODELOS[0].id;
  const r = await pedir(`/v1/text-to-speech/${voz}?output_format=mp3_44100_128`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: texto, model_id }), ms: 300000 });
  const audio = Buffer.from(await r.arrayBuffer());
  fs.mkdirSync(VOCES, { recursive: true });
  const id = `voz-${Date.now().toString(36)}`, file = path.join(VOCES, `${id}.mp3`);
  fs.writeFileSync(file, audio);
  const { dur } = sonda(file);
  if (!dur) { fs.rmSync(file, { force: true }); throw mal("ElevenLabs no devolvió un audio válido.", 502); }
  const meta = { texto, voz, nombreVoz: String(nombreVoz ?? "").slice(0, 80), modelo: model_id, duracion: dur, creado: Date.now() };
  fs.writeFileSync(path.join(VOCES, `${id}.json`), JSON.stringify(meta, null, 1));
  return { ...meta, id };
}

/**
 * Pone un audio a un video y lo guarda como video NUEVO al lado del original (la imagen no se recodifica).
 * `mantener`: conserva el sonido del video y lo baja solo mientras habla la voz.
 */
export async function ponerVoz({ video, audio, desde, mantener, loudness }) {
  const voz = archivoAudio(audio);
  if (!voz) throw mal("Elige un audio de voz.");
  const v = sonda(video), a = sonda(voz), at = Math.max(0, Number(desde) || 0), cabe = v.dur - at;
  if (!(cabe > 0.5)) throw mal("La voz empieza cuando el video ya terminó: elige un segundo anterior.");
  const ritmo = Math.max(1, a.dur / cabe);
  if (ritmo > MAX_ACELERAR) throw mal(`La voz dura ${a.dur.toFixed(1)} s y en el video caben ${cabe.toFixed(1)} s. Acorta el texto o elige un video más largo.`);
  const D = v.dur.toFixed(3), fmt = "aformat=sample_rates=48000:channel_layouts=stereo", keep = !!mantener && v.audio;
  const habla = `[1:a]atempo=${ritmo.toFixed(4)},${loudness},${fmt},adelay=${Math.round(at * 1000)}:all=1,apad=whole_dur=${D}`;
  const graph = keep
    ? `${habla},asplit[v][k];[0:a]${fmt},apad=whole_dur=${D}[o];[o][k]sidechaincompress=threshold=0.02:ratio=10:attack=40:release=500[b];[b][v]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.84:level=0[a]`
    : `${habla}[a]`;
  const base = video.replace(/\.mp4$/i, "") + "-voz";
  let out = `${base}.mp4`;
  for (let n = 2; fs.existsSync(out); n++) out = `${base}-${n}.mp4`;
  const r = await ejecutar("ffmpeg", ["-v", "error", "-y", "-i", video, "-i", voz, "-filter_complex", graph, "-map", "0:v:0", "-map", "[a]",
    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-t", D, "-movflags", "+faststart", out], 600000);
  if (!r.ok) { fs.rmSync(out, { force: true }); throw mal(`ffmpeg no pudo unirlos: ${ultima(r.err)}`, 500); }
  // Ficha del original sin «project» (re-renderizarlo volvería al audio de antes) ni el control de calidad de aquel archivo.
  let meta = {}; try { meta = JSON.parse(fs.readFileSync(video.replace(/\.mp4$/i, ".json"), "utf8")); } catch {}
  const { project: _p, qa: _q, ...rest } = meta;
  // Si el sonido se reemplazó, la canción del original ya no suena.
  if (!keep) for (const k of ["track", "start", "experimental"]) delete rest[k];
  fs.writeFileSync(out.replace(/\.mp4$/, ".json"), JSON.stringify({ ...rest, name: path.basename(out, ".mp4"), vozClonada: { audio, nombre: ficha(audio).nombreVoz ?? null }, keepOriginal: keep, createdAt: Date.now() }, null, 1));
  return { out, ritmo };
}

// ---------- texto de un audio o video ----------

/** Transcribe en otro proceso (Whisper bloquea varios minutos y la interfaz debe seguir respondiendo). */
export async function transcribir(file) {
  if (!sonda(file).audio) throw mal("Ese video no tiene sonido: no hay nada que transcribir.");
  const r = await ejecutar(process.execPath, [SELF, "transcribir", file], 900000);
  let d = null; try { d = JSON.parse(ultima(r.out)); } catch {}
  if (!d || d.error) throw mal(d?.error ?? "No se pudo transcribir: " + (ultima(r.err) || "tardó demasiado"), 500);
  return d.texto;
}

if (process.argv[1] && path.resolve(process.argv[1]) === SELF && process.argv[2] === "transcribir") {
  const { fasterWords, whisperWords } = await import("./lyrics.mjs");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "voz-texto-"));
  try {
    fs.mkdirSync(path.join(tmp, "assets"));
    const m4a = path.join(tmp, "assets", "audio.m4a");
    spawnSync("ffmpeg", ["-y", "-v", "error", "-i", process.argv[3], "-vn", "-c:a", "aac", m4a]);
    const w = fasterWords({ file: m4a, language: "auto", model: "small" }) ?? whisperWords({ project: tmp, model: "small", language: "auto" });
    let texto = "";
    // Una pausa de más de 0,7 s empieza una línea nueva.
    (w ?? []).forEach((x, i) => (texto += (i ? (x.start - w[i - 1].end > 0.7 ? "\n" : " ") : "") + x.text));
    console.log(JSON.stringify(w === null ? { error: "Falta Whisper o su modelo: subtitula un reel una vez para que se descargue." } : texto ? { texto } : { error: "No se entendió ninguna palabra." }));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
