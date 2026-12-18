// Le pone sonido a un video mudo (o al que Flow dejó con su audio): narrador, música y efectos sincronizados, y lo mezcla.
// El audio original del video se descarta. Todo se define en una hoja de señales (JSON), p. ej. docs/flow/too-slow.audio.json:
//   narracion[]  { id, at, fin, text }   → voz local (Supertonic); si no cabe en [at, fin] la dice más rápido (hasta ×1,15)
//   musica       { dur, secciones[], silencios[], golpes[] }  → tools/musica-epica.mjs
//   efectos[]    { at, ear, vol, dur?, rep?: { n, cada, baja } } → Earshot (efectos generados en tu equipo, sin red)
//   node flow-audio.mjs docs/flow/too-slow.audio.json [--solo-voz]
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { asegurarFrase, deletrear, esCorta } from "./voz-calidad.mjs";
import { codecVideo } from "./encoder.mjs";
import { fasterWords } from "./lyrics.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(ROOT, ".cache", "flow-audio");
const hash = (s) => createHash("sha1").update(String(s)).digest("hex").slice(0, 10);
const run = (cmd, args, opt = {}) => { const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 28, ...opt }); if (r.status !== 0) throw new Error(`${cmd}: ${(r.stderr || r.stdout || r.error?.message || "").trim().split("\n").slice(-3).join(" | ")}`); return r; };
const dur = (f) => Number(run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).stdout) || 0;

/** Narración → { id, file, at, dur, fin, cabe } con la voz local de Supertonic. */
export function narrar(hoja, log = console.log) {
  const dir = path.join(CACHE, "voz"); fs.mkdirSync(dir, { recursive: true });
  const py = path.join(ROOT, "vendor", "supertonic", ".venv", "bin", "python");
  if (!fs.existsSync(py)) throw new Error("Falta Supertonic (vendor/supertonic): es la voz local del narrador.");
  const voz = hoja.voz?.id ?? "M5", lang = hoja.idioma ?? "es";
  const filas = hoja.narracion.map((n) => ({ ...n, clave: `${n.id}-${hash([n.text, voz, lang, n.at, n.fin])}` }));
  const tsv = filas.filter((n) => !fs.existsSync(path.join(dir, `${n.clave}.wav`))).map((n) => `${n.clave}\t${n.at}\t${n.fin}\tn\t${n.text.replace(/\s+/g, " ")}`).join("\n");
  if (tsv) {
    const f = path.join(dir, `_${hash(tsv)}.tsv`); fs.writeFileSync(f, tsv + "\n");
    const r = run(py, [path.join(ROOT, "tools", "supertonic_tts.py"), f, "--lang", lang, "--voices", JSON.stringify({ n: voz }), "--out", dir]);
    log(r.stdout.trim());
  }
  return filas.map((n) => { const file = path.join(dir, `${n.clave}.wav`), d = dur(file); return { id: n.id, file, at: n.at, dur: d, fin: n.fin, cabe: n.at + d <= n.fin + 0.05 }; });
}

/** Voz clonada: perfil de VoiceStudio con OmniVoice (POST /generate, formulario). Tarda decenas de segundos por frase. */
async function generarClon(B, perfil, texto, idioma, speed) {
  const f = new FormData();
  f.set("text", texto); f.set("profile_id", perfil); f.set("engine", "omnivoice"); f.set("language", idioma === "es" ? "Spanish" : idioma); f.set("speed", String(speed));
  let r; try { r = await fetch(B + "/generate", { method: "POST", body: f, signal: AbortSignal.timeout(900000) }); } catch { throw new Error("VoiceStudio no responde: abre la app y vuelve a montar."); }
  if (!r.ok) throw new Error(`VoiceStudio (voz clonada): ${(await r.text()).slice(0, 200)}`);
  return Buffer.from(await r.arrayBuffer());
}
/** Lo mismo con las voces Kokoro de VoiceStudio (app local, http://127.0.0.1:3900): voz.proveedor = "voicestudio". */
export async function narrarVoiceStudio(hoja, log = console.log) {
  const B = "http://127.0.0.1:3900", dir = path.join(CACHE, "voz"); fs.mkdirSync(dir, { recursive: true });
  const post = async (ruta, cuerpo) => {
    let r;
    try { r = await fetch(B + ruta, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(600000) }); }
    catch { throw new Error("VoiceStudio no responde: abre la app y vuelve a montar (o elige una voz M o F)."); }
    if (!r.ok) throw new Error(`VoiceStudio: ${(await r.text()).slice(0, 200)}`);
    return Buffer.from(await r.arrayBuffer());
  };
  const voz = hoja.voz.id, idioma = hoja.idioma ?? "es", out = [], clon = /^clon:/.test(voz);
  let elegido = false;
  const frases = hoja.narracion;
  for (const [i, n] of frases.entries()) {
    const file = path.join(dir, `vs-${hash([n.text, voz, idioma, n.fin - n.at, "v2"])}.wav`);
    const habla = (t) => deletrear(t);   // las siglas se dicen letra por letra
    if (!fs.existsSync(file)) {
      if (!elegido) { await post("/engines/select", clon ? { family: "tts", backend_id: "omnivoice", model_id: "k2-fsa/OmniVoice" } : { family: "tts", backend_id: "mlx-audio", model_id: "mlx-community/Kokoro-82M-bf16" }); elegido = true; }
      const decir = clon ? async (texto, speed, destino) => fs.writeFileSync(destino, await generarClon(B, voz.slice(5), habla(texto), idioma, speed)) : async (texto, speed, destino) => fs.writeFileSync(destino, await post("/v1/audio/speech", { model: "tts-1", input: habla(texto), voice: voz, language: idioma, response_format: "wav", speed }));
      await decir(n.text, 1, file);
      const sobra = dur(file) / Math.max(0.5, n.fin - n.at);   // si no cabe, la dice algo más rápido (sin pasarse: más de ×1,12 se come letras)
      if (sobra > 1) await decir(n.text, Number(Math.min(1.12, sobra).toFixed(2)), file);
      if (!clon && esCorta(n.text)) await asegurarFrase({ texto: habla(n.text), antes: frases[i - 1] && habla(frases[i - 1].text), despues: frases[i + 1] && habla(frases[i + 1].text), file, decir, tmp: file.replace(/\.wav$/, ".try"), log, oir: (f) => fasterWords({ file: f, language: idioma, model: "small" }) });
    }
    const d = dur(file);
    log(`${n.id}: ${d.toFixed(2)} s (hueco ${(n.fin - n.at).toFixed(2)})`);
    out.push({ id: n.id, file, at: n.at, dur: d, fin: n.fin, cabe: n.at + d <= n.fin + 0.05 });
  }
  return out;
}

/** La voz que pida la hoja. */
export const locutar = async (hoja, log) => (hoja.voz?.proveedor === "voicestudio" ? narrarVoiceStudio(hoja, log) : narrar(hoja, log));

/** Un efecto de Earshot (se guarda en la caché: la misma petición no se vuelve a generar). */
function efecto(ear) {
  const dir = path.join(CACHE, "sfx"); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `${hash(ear)}.wav`);
  if (!fs.existsSync(f)) run("earshot", ["make", ear, "-o", f]);
  return f;
}

/** Subtítulos grabados en el video: cada frase se parte en líneas cortas repartidas según lo que dura la voz (Pillow dibuja el texto: este ffmpeg no trae drawtext). */
export function subtitular(hoja, voces, salida, total, log = console.log) {
  const cfg = { tam: 66, y: 0.70, ancho: 0.84, maxPalabras: 5, estilo: "clasico", ...(hoja.subtitulos === true ? {} : hoja.subtitulos) };
  const dir = path.join(CACHE, "subs", hash(JSON.stringify([hoja.narracion, cfg]))); fs.mkdirSync(dir, { recursive: true });
  const trozos = [];
  for (const n of hoja.narracion) {
    const v = voces.find((x) => x.id === n.id); if (!v) continue;
    const partes = n.text.split(/(?<=[.,;:!?…])\s+/).flatMap((p) => { const w = p.split(/\s+/); const k = Math.ceil(w.length / (cfg.estilo === "papel" ? 9 : cfg.maxPalabras)); return Array.from({ length: k }, (_, j) => w.slice(Math.floor((j * w.length) / k), Math.floor(((j + 1) * w.length) / k)).join(" ")); });
    const pesos = partes.map((p) => p.length + 8), suma = pesos.reduce((a, b) => a + b, 0);
    let t = v.at; for (let j = 0; j < partes.length; j++) { const d = (v.dur * pesos[j]) / suma; trozos.push({ texto: partes[j], de: t, a: j === partes.length - 1 ? v.at + v.dur + 0.25 : t + d }); t += d; }
  }
  const py = `
import sys, json
from PIL import Image, ImageDraw, ImageFont
d = json.load(open(sys.argv[1]))
fuente = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", d["tam"])
for i, t in enumerate(d["trozos"]):
    im = Image.new("RGBA", (1080, 1920), (0, 0, 0, 0)); dr = ImageDraw.Draw(im)
    palabras, lineas, actual = t["texto"].split(), [], ""
    for p in palabras:
        prueba = (actual + " " + p).strip()
        if dr.textlength(prueba, font=fuente) > 1080 * d["ancho"] and actual: lineas.append(actual); actual = p
        else: actual = prueba
    lineas.append(actual)
    alto = d["tam"] * 1.25; y = int(1920 * d["y"] - alto * len(lineas) / 2)
    if d.get("estilo") == "papel":   # tira de papel crema con letra oscura, como los carteles del collage
        ws = [dr.textlength(l, font=fuente) for l in lineas]; pad = 26
        x0 = (1080 - max(ws)) / 2 - pad; x1 = (1080 + max(ws)) / 2 + pad
        dr.rectangle((x0 + 7, y - pad * 0.5 + 9, x1 + 7, y + alto * len(lineas) + pad * 0.3 + 9), fill=(0, 0, 0, 90))
        dr.rectangle((x0, y - pad * 0.5, x1, y + alto * len(lineas) + pad * 0.3), fill=(244, 232, 205, 255))
        for k, l in enumerate(lineas):
            dr.text(((1080 - ws[k]) / 2, y + k * alto), l, font=fuente, fill=(32, 28, 22, 255))
        im.save(f"{d['dir']}/s{i:02d}.png"); continue
    for l in lineas:
        w = dr.textlength(l, font=fuente)
        dr.text(((1080 - w) / 2, y), l, font=fuente, fill=(255, 255, 255, 255), stroke_width=7, stroke_fill=(0, 0, 0, 255))
        y += alto
    im.save(f"{d['dir']}/s{i:02d}.png")
`;
  const spec = path.join(dir, "spec.json"); fs.writeFileSync(spec, JSON.stringify({ ...cfg, dir, trozos }));
  run("python3", ["-c", py, spec]);
  const tmp = salida.replace(/\.mp4$/, ".sub.mp4"), args = ["-v", "error", "-y", "-i", salida];
  trozos.forEach((_, i) => args.push("-i", path.join(dir, `s${String(i).padStart(2, "0")}.png`)));
  let prev = "0:v", g = [];
  trozos.forEach((t, i) => { g.push(`[${prev}][${i + 1}:v]overlay=0:0:enable='between(t,${t.de.toFixed(2)},${t.a.toFixed(2)})'[o${i}]`); prev = `o${i}`; });
  args.push("-filter_complex", g.join(";"), "-map", `[${prev}]`, "-map", "0:a", ...codecVideo("final"), "-c:a", "copy", "-movflags", "+faststart", tmp);
  run("ffmpeg", args); fs.renameSync(tmp, salida);
  log(`  subtítulos: ${trozos.length} líneas grabadas`);
}

/** Copia del video con un solo formato de color. Si las escenas mezclan formatos, ffmpeg reinicia el filtro a mitad y se pierden los subtítulos. */
function uniforme(video) {
  const f = path.join(CACHE, `base-${hash(video + fs.statSync(video).mtimeMs)}.mp4`);
  if (!fs.existsSync(f)) {
    fs.mkdirSync(CACHE, { recursive: true });
    run("ffmpeg", ["-v", "error", "-y", "-i", video, "-vf", "scale=out_range=tv,format=yuv420p", ...codecVideo("intermedio"), "-c:a", "copy", `${f}.tmp.mp4`]);
    fs.renameSync(`${f}.tmp.mp4`, f);
  }
  return f;
}

export async function mezclar(rutaHoja, { soloVoz = false, log = console.log } = {}) {
  const hoja = JSON.parse(fs.readFileSync(rutaHoja, "utf8"));
  const original = path.resolve(ROOT, hoja.video), video = hoja.subtitulos || hoja.parpadeos?.length ? uniforme(original) : original, salida = path.resolve(ROOT, hoja.salida), total = dur(video);
  const voces = await locutar(hoja, log), niv = { voz: 1, musica: 0.26, efectos: 0.34, ...(hoja.mezcla ?? {}) }; // la voz manda; música y efectos van de fondo
  for (const v of voces) if (!v.cabe) log(`  ⚠ ${v.id}: dura ${v.dur.toFixed(2)} s y debía acabar en ${v.fin} s (termina en ${(v.at + v.dur).toFixed(2)} s)`);

  let musica = null;
  if (!soloVoz && hoja.musicaArchivo) musica = path.resolve(ROOT, hoja.musicaArchivo);   // tu propia pista (se repite hasta cubrir el video)
  else if (!soloVoz && hoja.musica) {
    const { componer } = await import("./tools/musica-epica.mjs");
    musica = path.join(CACHE, `musica-${hash(JSON.stringify(hoja.musica))}.wav`);
    if (!fs.existsSync(musica)) { fs.mkdirSync(CACHE, { recursive: true }); componer(hoja.musica, musica); }
  }
  // efectos: cada repetición es una entrada propia
  const fx = [];
  if (!soloVoz) for (const e of hoja.efectos ?? []) {
    const file = efecto(e.ear), n = e.rep?.n ?? 1;
    for (let i = 0; i < n; i++) fx.push({ file, at: e.at + i * (e.rep?.cada ?? 0), vol: Math.max(0.05, (e.vol ?? 0.6) - i * (e.rep?.baja ?? 0)) * (0.9 + 0.2 * ((i * 37 % 10) / 10)), dur: e.dur });
  }

  const args = ["-v", "error", "-y", "-i", video], g = [];
  let k = 1;
  const entrada = (file, { at, vol, d, etiqueta, bucle, cadena = "" }) => {
    args.push(...(bucle ? ["-stream_loop", "-1"] : []), "-i", file);
    const ms = Math.round(at * 1000);
    g.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo${cadena}${d ? `,atrim=0:${d},afade=t=out:st=${Math.max(0, d - 0.3)}:d=0.3` : ""},volume=${vol.toFixed(3)},adelay=${ms}|${ms}[${etiqueta}]`);
    k++;
  };
  const hablan = hoja.vozArchivo ? [{ file: path.resolve(ROOT, hoja.vozArchivo), at: 0 }] : voces;   // narrador grabado por ti, o la voz local
  // Voz más limpia: sin graves de ruido, compresión suave para que las palabras flojas se oigan, un poco de presencia y entradas/salidas sin clic.
  const limpia = ",highpass=f=70,acompressor=threshold=0.14:ratio=2.5:attack=8:release=120:makeup=1.6,equalizer=f=3200:t=q:w=1:g=1.5,afade=t=in:d=0.01";
  hablan.forEach((v, i) => entrada(v.file, { at: v.at, vol: niv.voz, etiqueta: `v${i}`, cadena: limpia }));
  g.push(hablan.length ? `${hablan.map((_, i) => `[v${i}]`).join("")}amix=inputs=${hablan.length}:normalize=0:duration=longest[vo]` : `anullsrc=r=48000:cl=stereo,atrim=0:${total.toFixed(3)}[vo]`, musica ? `[vo]asplit=2[vo1][vo2]` : `[vo]anull[vo1]`);
  const mezcla = ["[vo1]"];
  if (musica) {
    entrada(musica, { at: 0, vol: niv.musica, etiqueta: "mu", bucle: !!hoja.musicaArchivo });
    g.push(`[mu][vo2]sidechaincompress=threshold=0.01:ratio=9:attack=10:release=500:makeup=1[mud]`);
    mezcla.push("[mud]");
  }
  if (fx.length) {
    fx.forEach((e, i) => entrada(e.file, { at: e.at, vol: e.vol, d: e.dur, etiqueta: `f${i}` }));
    g.push(`${fx.map((_, i) => `[f${i}]`).join("")}amix=inputs=${fx.length}:normalize=0:duration=longest,volume=${niv.efectos}[fx]`);
    mezcla.push("[fx]");
  }
  if (!soloVoz && niv.original > 0) { g.push(`[0:a]aresample=48000,aformat=channel_layouts=stereo,volume=${Number(niv.original).toFixed(3)}[orig]`); mezcla.push("[orig]"); }   // conservar el sonido del video
  g.push(`${mezcla.join("")}amix=inputs=${mezcla.length}:normalize=0:duration=longest,atrim=0:${total.toFixed(3)},loudnorm=I=-15:TP=-1.5:LRA=9,atrim=0:${total.toFixed(3)},afade=t=out:st=${(total - 0.35).toFixed(2)}:d=0.35[out]`);
  args.push("-filter_complex", g.join(";"), "-map", "0:v", "-map", "[out]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-t", total.toFixed(3), "-movflags", "+faststart", salida);
  fs.mkdirSync(path.dirname(salida), { recursive: true });
  run("ffmpeg", args);
  if (hoja.subtitulos) subtitular(hoja, voces, salida, total, log);
  return { salida, segundos: dur(salida), voces, efectos: fx.length, musica: !!musica };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [hoja, ...rest] = process.argv.slice(2);
  if (!hoja) { console.error("uso: node flow-audio.mjs hoja.audio.json [--solo-voz]"); process.exit(1); }
  const r = await mezclar(hoja, { soloVoz: rest.includes("--solo-voz") });
  console.log(`${r.salida} · ${r.segundos.toFixed(1)} s · ${r.voces.length} frases · ${r.efectos} efectos · música ${r.musica ? "sí" : "no"}`);
}
