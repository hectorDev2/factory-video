// Voz de la narración (TTS): proveedor «edge» (las voces en línea de Microsoft, lo que usan hoy las películas) o «voicestudio»
// (VoiceStudio, una app local con su API compatible con ElevenLabs en http://127.0.0.1:3900; no sale nada de tu equipo).
// VoiceStudio es AGPL-3.0 y se usa SOLO como servicio por HTTP (no se copia su código aquí). Ojo con los modelos: sus pesos
// tienen licencia propia (los de OmniVoice son no comerciales); revisa la del modelo que elijas antes de publicar para clientes.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { spawnSync } from "node:child_process";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CONFIG = path.join(ROOT, "ai-config.json");
export const VOZ_DEFAULT = { proveedor: "edge", url: "http://127.0.0.1:3900", voz: "", idioma: "es", apiKey: "" };

export function vozConfig() {
  let c = {}; try { c = JSON.parse(fs.readFileSync(CONFIG, "utf8")).voz ?? {}; } catch {}
  const out = { ...VOZ_DEFAULT, ...c };
  out.proveedor = ["voicestudio", "supertonic", "pockettts"].includes(out.proveedor) ? out.proveedor : "edge";
  out.url = String(out.url || VOZ_DEFAULT.url).replace(/\/+$/, "");
  return out;
}
/** Solo se acepta una dirección local (o de tu red privada por https): la voz no debe ir a un servidor desconocido. */
export function urlSegura(u) {
  try {
    const x = new URL(u);
    const local = ["127.0.0.1", "localhost", "[::1]"].includes(x.hostname) || /^127\./.test(x.hostname);
    return (x.protocol === "http:" && local) || x.protocol === "https:";
  } catch { return false; }
}
const headers = (c) => ({ "content-type": "application/json", ...(c.apiKey ? { authorization: `Bearer ${c.apiKey}`, "xi-api-key": c.apiKey } : {}) });
const withTimeout = (ms) => AbortSignal.timeout(ms);

/** ¿Responde VoiceStudio? → { ok, voces?, error? } */
export async function vozEstado(cfg = vozConfig()) {
  if (cfg.proveedor === "pockettts") { const { pocketBin } = await import("./tools/pocket_tts.mjs"); return pocketBin(ROOT) ? { ok: true, voces: [{ id: "lola", nombre: "lola (español)" }] } : { ok: false, error: "PocketTTS no está instalado en vendor/pockettts." }; }
  if (cfg.proveedor === "supertonic") { const ok = fs.existsSync(path.join(ROOT, "vendor", "supertonic", "assets", "onnx")) && fs.existsSync(path.join(ROOT, "vendor", "supertonic", ".venv", "bin", "python")); return ok ? { ok: true, voces: ["M1","M2","M3","M4","M5","F1","F2","F3","F4","F5"].map((v) => ({ id: v, nombre: v })) } : { ok: false, error: "Supertonic no está instalado en vendor/supertonic." }; }
  if (!urlSegura(cfg.url)) return { ok: false, error: "La dirección debe ser local (http://127.0.0.1:3900) o https." };
  try {
    const r = await fetch(`${cfg.url}/health`, { headers: headers(cfg), signal: withTimeout(4000) });
    if (!r.ok) return { ok: false, error: `VoiceStudio respondió ${r.status}` };
  } catch { return { ok: false, error: "No responde. Abre la app VoiceStudio (usa el puerto 3900) y vuelve a probar." }; }
  try {
    const v = await (await fetch(`${cfg.url}/v1/audio/voices`, { headers: headers(cfg), signal: withTimeout(6000) })).json();
    const voces = (v.voices ?? []).filter((x) => x.type !== "openai_alias").map((x) => ({ id: x.voice_id ?? x.id, nombre: x.name ?? x.voice_id })).slice(0, 200);
    return { ok: true, voces };
  } catch { return { ok: true, voces: [] }; }
}

async function falla(r) {
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  const code = j?.error?.code ?? j?.detail?.code;
  if (code === "model_licence_required") throw new Error("VoiceStudio pide aceptar la licencia del modelo: ábrelo, entra en Model Catalogue, lee la licencia del modelo y acéptala (o elige otro modelo).");
  throw new Error(`VoiceStudio falló (${r.status}): ${(j?.error?.message ?? j?.detail?.message ?? t).toString().slice(0, 200)}`);
}

/**
 * Locuta un texto con la API compatible con OpenAI de VoiceStudio (/v1/audio/speech).
 * → { audio: Buffer (mp3), palabras: [{texto, ini, fin}], oraciones: [[ini, dur, texto]], aviso? }
 * La voz no trae tiempos: se piden a su propio Whisper (/v1/audio/transcriptions, por palabra) y, si falla, se estiman.
 */
export async function vozSintetiza(texto, { cfg = vozConfig(), voz, idioma } = {}) {
  if (!urlSegura(cfg.url)) throw new Error("La dirección de VoiceStudio no es segura.");
  const r = await fetch(`${cfg.url}/v1/audio/speech`, {
    method: "POST", headers: headers(cfg), signal: withTimeout(300000),
    body: JSON.stringify({ model: cfg.modelo || "omnivoice", input: String(texto), voice: voz || cfg.voz || "default", language: idioma || cfg.idioma || undefined, response_format: "mp3" }),
  });
  if (!r.ok) await falla(r);
  const audio = Buffer.from(await r.arrayBuffer());
  if (audio.length < 1000) throw new Error("VoiceStudio no devolvió audio.");
  let palabras = [], aviso;
  palabras = palabrasLocal(audio, idioma || cfg.idioma || "es");           // faster-whisper de Lemo: sin descargar nada más
  if (!palabras.length) try {
    const fd = new FormData();
    fd.append("file", new Blob([audio], { type: "audio/mpeg" }), "voz.mp3"); fd.append("model", "whisper-1");
    fd.append("language", (idioma || cfg.idioma || "es").slice(0, 2)); fd.append("response_format", "verbose_json"); fd.append("timestamp_granularities[]", "word");
    const t = await fetch(`${cfg.url}/v1/audio/transcriptions`, { method: "POST", headers: cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}, body: fd, signal: withTimeout(180000) });
    if (t.ok) palabras = ((await t.json()).words ?? []).map((w) => ({ texto: String(w.word).trim(), ini: Number(w.start), fin: Number(w.end) })).filter((w) => w.texto);
  } catch {}
  if (!palabras.length) aviso = "sin tiempos de palabra: hay que estimarlos";
  return { audio, palabras, oraciones: oraciones(String(texto), palabras), aviso };
}

/** Reparte las palabras con tiempo entre las frases del texto (por número de palabras de cada frase). */
export function oraciones(texto, palabras) {
  if (!palabras.length) return [];
  const frases = texto.match(/[^.!?…]+[.!?…]*["»”)]*/g)?.map((x) => x.trim()).filter(Boolean) ?? [texto];
  const cuenta = (f) => (f.match(/[\p{L}\p{N}]+/gu) ?? []).length || 1;
  const total = frases.reduce((n, f) => n + cuenta(f), 0), out = [];
  let i = 0;
  frases.forEach((f, k) => {
    const n = k === frases.length - 1 ? palabras.length - i : Math.max(1, Math.round((cuenta(f) / total) * palabras.length));
    const trozo = palabras.slice(i, i + n); i += n;
    if (trozo.length) out.push([trozo[0].ini, trozo.at(-1).fin - trozo[0].ini, f]);
  });
  return out;
}

/** Tiempos por palabra con el faster-whisper de Lemo (el mismo de los subtítulos). [] si no está instalado. */
export function palabrasLocal(audio, idioma = "es") {
  const py = path.join(ROOT, "vendor", "lemo-opuscar", ".venv", "bin", "python"), fw = path.join(ROOT, "fwords.py");
  if (!fs.existsSync(py) || !fs.existsSync(fw)) return [];
  const tmp = path.join(os.tmpdir(), `voz-${process.pid}-${Date.now()}.mp3`);
  try {
    fs.writeFileSync(tmp, audio);
    const r = spawnSync(py, [fw, tmp, String(idioma).slice(0, 2), "", "small"], { encoding: "utf8", maxBuffer: 1 << 26, timeout: 300000 });
    if (r.status !== 0) return [];
    return JSON.parse(r.stdout.slice(r.stdout.indexOf("["))).map(([texto, ini, fin]) => ({ texto: String(texto).trim(), ini, fin })).filter((w) => w.texto);
  } catch { return []; } finally { fs.rmSync(tmp, { force: true }); }
}
