// Catálogo de voces para la narración de las películas y muestra de una frase para elegir antes de generar.
// Solo voces que se pueden usar comercialmente (la licencia de cada una va a CREDITS):
//   · PocketTTS (Kyutai, local, Mac y Windows): modelo CC-BY-4.0; voces de Common Voice (CC0), VCTK (CC-BY-4.0) y
//     donaciones a Kyutai (CC0). Se excluyen las de Expresso y EARS (solo uso no comercial).
//   · Supertonic 3 (local): modelo OpenRAIL-M.
//   · ElevenLabs (tu cuenta): las voces prediseñadas; gasta caracteres de tu plan (también la muestra).
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(ROOT, ".cache", "voces");

export const POCKET = [
  { id: "lola", nombre: "Lola · mujer, español nativo", credito: "voz «lola» (Common Voice, CC0)" },
  { id: "george", nombre: "George · hombre", credito: "voz «george» (VCTK, CC-BY-4.0)" },
  { id: "paul", nombre: "Paul · hombre", credito: "voz «paul» (VCTK, CC-BY-4.0)" },
  { id: "michael", nombre: "Michael · hombre", credito: "voz «michael» (VCTK, CC-BY-4.0)" },
  { id: "charles", nombre: "Charles · hombre", credito: "voz «charles» (VCTK, CC-BY-4.0)" },
  { id: "javert", nombre: "Javert · hombre (voz donada)", credito: "voz «javert» (donación a Kyutai, CC0)" },
  { id: "marius", nombre: "Marius · hombre (voz donada)", credito: "voz «marius» (donación a Kyutai, CC0)" },
  { id: "vera", nombre: "Vera · mujer", credito: "voz «vera» (VCTK, CC-BY-4.0)" },
  { id: "mary", nombre: "Mary · mujer", credito: "voz «mary» (VCTK, CC-BY-4.0)" },
  { id: "jane", nombre: "Jane · mujer", credito: "voz «jane» (VCTK, CC-BY-4.0)" },
];
export const SUPERTONIC = ["M1", "M2", "M3", "M4", "M5", "F1", "F2", "F3", "F4", "F5"].map((id) => ({ id, nombre: `${id} · ${id[0] === "M" ? "hombre" : "mujer"}${id === "M5" ? " (narrador de siempre)" : id === "F2" ? " (la preferida para mujeres)" : ""}` }));

/** Texto para CREDITS según la voz elegida. */
export function creditoVoz(proveedor, voz) {
  if (proveedor === "pockettts") return `Voz: PocketTTS (Kyutai), modelo CC-BY-4.0, ${POCKET.find((v) => v.id === voz)?.credito ?? `voz «${voz}»`}.`;
  if (proveedor === "supertonic") return `Voz: Supertonic 3 (Supertone Inc., licencia OpenRAIL-M), voz ${voz}.`;
  if (proveedor === "elevenlabs") return "Voz: ElevenLabs (eleven_multilingual_v2), con la cuenta de la persona.";
  return "";
}

/** Voces disponibles en este equipo → [{ proveedor, titulo, aviso?, voces: [{ id, nombre }] }] */
export async function catalogo() {
  const out = [];
  const { pocketBin } = await import("./tools/pocket_tts.mjs");
  if (pocketBin(ROOT)) out.push({ proveedor: "pockettts", titulo: "PocketTTS (local, gratis)", voces: POCKET.map(({ id, nombre }) => ({ id, nombre })) });
  if (fs.existsSync(path.join(ROOT, "vendor", "supertonic", ".venv"))) out.push({ proveedor: "supertonic", titulo: "Supertonic 3 (local, gratis)", voces: SUPERTONIC });
  try {   // VoiceStudio (OmniVoice): perfiles clonados o diseñados. Uso NO comercial.
    const loc = await (await import("./clonar-voz.mjs")).listarLocales();
    const c = await import("./clonar-voz.mjs");
    const perfiles = loc.filter((x) => !c.esKokoro(x.id.slice(6)));
    if (perfiles.length) out.push({ proveedor: "voicestudio", titulo: "VoiceStudio · OmniVoice (tus voces clonadas, NO comercial · ~40 s por frase)", aviso: "Solo para voces tuyas o con permiso. Uso no comercial.", voces: perfiles.map((x) => ({ id: x.id.slice(6), nombre: x.nombre })) });
    const kok = await c.listarKokoro();
    if (kok.length) out.push({ proveedor: "voicestudio", titulo: `VoiceStudio · Kokoro (${kok.length} voces, locales)`, voces: kok.map(({ id, nombre }) => ({ id, nombre })) });
  } catch {}
  try {
    const clon = await import("./clonar-voz.mjs");
    if (clon.configurado()) {
      // Solo las prediseñadas: las clonadas al instante no funcionan en todos los planos y la voz debe ser con permiso.
      const v = (await clon.listarVoces()).filter((x) => !x.clonada && !/arquedas/i.test(x.nombre));
      if (v.length) out.push({ proveedor: "elevenlabs", titulo: "ElevenLabs (tu cuenta · gasta caracteres)", aviso: "Cada muestra y cada película gastan caracteres de tu plan.", voces: v.map((x) => ({ id: x.id, nombre: x.nombre })) });
    }
  } catch {}
  return out;
}

const dur = (f) => Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" }).stdout) || 0;

/** Dice `texto` con esa voz → ruta de un .wav/.mp3 en la caché (la misma petición no se repite). */
export async function muestra({ proveedor, voz, texto }) {
  texto = String(texto ?? "").replace(/\s+/g, " ").trim().slice(0, 220);
  voz = String(voz ?? "");
  if (texto.length < 3) throw Object.assign(new Error("Escribe una frase para escucharla."), { status: 400 });
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(voz)) throw Object.assign(new Error("Elige una voz."), { status: 400 });
  const ext = proveedor === "elevenlabs" ? "mp3" : "wav";
  if (proveedor === "voicestudio") {
    const file = path.join(CACHE, createHash("sha1").update(`${proveedor}|${voz}|${texto}`).digest("hex").slice(0, 20) + ".wav");
    if (fs.existsSync(file) && dur(file) > 0) return file;
    fs.mkdirSync(CACHE, { recursive: true });
    const clon = await import("./clonar-voz.mjs");
    fs.writeFileSync(file, await (clon.esKokoro(voz) ? clon.sintetizarKokoro : clon.sintetizarLocal)(voz, texto));
    return file;
  }
  const file = path.join(CACHE, createHash("sha1").update(`${proveedor}|${voz}|${texto}`).digest("hex").slice(0, 20) + "." + ext);
  if (fs.existsSync(file) && dur(file) > 0) return file;
  fs.mkdirSync(CACHE, { recursive: true });
  const fail = (msg) => Object.assign(new Error(msg), { status: 500 });
  if (proveedor === "pockettts") {
    if (!POCKET.some((v) => v.id === voz)) throw Object.assign(new Error("Esa voz no está en la lista."), { status: 400 });
    const { pocketBin } = await import("./tools/pocket_tts.mjs");
    const r = spawnSync(pocketBin(ROOT), ["generate", "-q", "--language", "spanish", "--voice", voz, "--text", texto, "--output-path", file], { encoding: "utf8", windowsHide: true, timeout: 120000 });
    if (r.status !== 0) throw fail("PocketTTS no pudo: " + (r.stderr || r.error?.message || "").trim().split("\n").pop());
  } else if (proveedor === "supertonic") {
    if (!SUPERTONIC.some((v) => v.id === voz)) throw Object.assign(new Error("Esa voz no está en la lista."), { status: 400 });
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "st-"));
    try {
      fs.writeFileSync(path.join(tmp, "lines.tsv"), `m\t0\t0\tn\t${texto}\n`);
      const py = path.join(ROOT, "vendor", "supertonic", ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
      const r = spawnSync(py, [path.join(ROOT, "tools", "supertonic_tts.py"), path.join(tmp, "lines.tsv"), "--voices", JSON.stringify({ n: voz }), "--out", tmp], { encoding: "utf8", windowsHide: true, timeout: 180000, env: { ...process.env, SUPERTONIC_HOME: path.join(ROOT, "vendor", "supertonic") } });
      if (!fs.existsSync(path.join(tmp, "m.wav"))) throw fail("Supertonic no pudo: " + (r.stderr || "").trim().split("\n").pop());
      fs.copyFileSync(path.join(tmp, "m.wav"), file);
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  } else if (proveedor === "elevenlabs") {
    const { pedir } = await import("./clonar-voz.mjs");
    const r = await pedir(`/v1/text-to-speech/${voz}?output_format=mp3_44100_128`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: texto, model_id: "eleven_multilingual_v2" }), ms: 120000 });
    fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  } else throw Object.assign(new Error("Proveedor de voz desconocido."), { status: 400 });
  if (!(dur(file) > 0)) { fs.rmSync(file, { force: true }); throw fail("La voz no devolvió audio."); }
  return file;
}
export const muestraPath = (name) => /^[a-f0-9]{20}\.(wav|mp3)$/.test(String(name)) ? path.join(CACHE, name) : null;
