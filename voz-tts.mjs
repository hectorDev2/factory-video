// Voz de la narración (TTS): proveedor «edge» (las voces en línea de Microsoft, lo que usan hoy las películas) o «voicestudio»
// (VoiceStudio, una app local con su API compatible con ElevenLabs en http://127.0.0.1:3900; no sale nada de tu equipo).
// VoiceStudio es AGPL-3.0 y se usa SOLO como servicio por HTTP (no se copia su código aquí). Ojo con los modelos: sus pesos
// tienen licencia propia (los de OmniVoice son no comerciales); revisa la del modelo que elijas antes de publicar para clientes.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CONFIG = path.join(ROOT, "ai-config.json");
export const VOZ_DEFAULT = { proveedor: "edge", url: "http://127.0.0.1:3900", voz: "", idioma: "es", apiKey: "" };

export function vozConfig() {
  let c = {}; try { c = JSON.parse(fs.readFileSync(CONFIG, "utf8")).voz ?? {}; } catch {}
  const out = { ...VOZ_DEFAULT, ...c };
  out.proveedor = out.proveedor === "voicestudio" ? "voicestudio" : "edge";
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
  if (!urlSegura(cfg.url)) return { ok: false, error: "La dirección debe ser local (http://127.0.0.1:3900) o https." };
  try {
    const r = await fetch(`${cfg.url}/.well-known/voicestudio-speech`, { headers: headers(cfg), signal: withTimeout(4000) });
    if (!r.ok) return { ok: false, error: `VoiceStudio respondió ${r.status}` };
  } catch { return { ok: false, error: "No responde. Abre la app VoiceStudio (usa el puerto 3900) y vuelve a probar." }; }
  try {
    const v = await (await fetch(`${cfg.url}/elevenlabs/v1/voices`, { headers: headers(cfg), signal: withTimeout(6000) })).json();
    const voces = (v.voices ?? []).map((x) => ({ id: x.voice_id, nombre: x.name ?? x.voice_id })).slice(0, 200);
    return { ok: true, voces };
  } catch { return { ok: true, voces: [] }; }
}

/**
 * Locuta un texto. → { audio: Buffer (mp3), palabras: [{texto, ini, fin}], oraciones: [[ini, dur, texto]], aviso? }
 * Los tiempos salen de /with-timestamps (por carácter); si el motor no los trae, se estiman repartiendo la duración.
 */
export async function vozSintetiza(texto, { cfg = vozConfig(), voz, idioma } = {}) {
  if (!urlSegura(cfg.url)) throw new Error("La dirección de VoiceStudio no es segura.");
  const id = encodeURIComponent(voz || cfg.voz || "default");
  const r = await fetch(`${cfg.url}/elevenlabs/v1/text-to-speech/${id}/with-timestamps?output_format=mp3_44100_128`, {
    method: "POST", headers: headers(cfg), signal: withTimeout(180000),
    body: JSON.stringify({ text: String(texto), model_id: "eleven_multilingual_v2", language_code: idioma || cfg.idioma || undefined }),
  });
  if (!r.ok) throw new Error(`VoiceStudio falló (${r.status}): ${(await r.text()).slice(0, 160)}`);
  const j = await r.json();
  const audio = Buffer.from(j.audio_base64 ?? "", "base64");
  if (!audio.length) throw new Error("VoiceStudio no devolvió audio.");
  const al = j.alignment ?? j.normalized_alignment ?? null;
  return { audio, ...tiempos(String(texto), al), aviso: al ? undefined : "sin tiempos del motor: se estimaron" };
}

/** Del alineamiento por carácter a palabras y oraciones. */
export function tiempos(texto, al) {
  const ch = al?.characters, st = al?.character_start_times_seconds, en = al?.character_end_times_seconds;
  if (!Array.isArray(ch) || !st?.length) return { palabras: [], oraciones: [] };
  const palabras = []; let ini = null, buf = "", fin = 0;
  for (let i = 0; i < ch.length; i++) {
    if (/\s/.test(ch[i])) { if (buf) { palabras.push({ texto: buf, ini, fin }); buf = ""; ini = null; } continue; }
    if (ini == null) ini = st[i];
    buf += ch[i]; fin = en?.[i] ?? st[i];
  }
  if (buf) palabras.push({ texto: buf, ini, fin });
  const oraciones = []; let o = [];
  for (const p of palabras) { o.push(p); if (/[.!?…]["»”)]*$/.test(p.texto)) { oraciones.push([o[0].ini, o.at(-1).fin - o[0].ini, o.map((x) => x.texto).join(" ")]); o = []; } }
  if (o.length) oraciones.push([o[0].ini, o.at(-1).fin - o[0].ini, o.map((x) => x.texto).join(" ")]);
  return { palabras, oraciones };
}
