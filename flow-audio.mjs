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

/** Un efecto de Earshot (se guarda en la caché: la misma petición no se vuelve a generar). */
function efecto(ear) {
  const dir = path.join(CACHE, "sfx"); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `${hash(ear)}.wav`);
  if (!fs.existsSync(f)) run("earshot", ["make", ear, "-o", f]);
  return f;
}

/** Subtítulos grabados en el video: cada frase se parte en líneas cortas repartidas según lo que dura la voz (Pillow dibuja el texto: este ffmpeg no trae drawtext). */
export function subtitular(hoja, voces, salida, total, log = console.log) {
  const cfg = { tam: 66, y: 0.70, ancho: 0.84, maxPalabras: 5, ...(hoja.subtitulos === true ? {} : hoja.subtitulos) };
  const dir = path.join(CACHE, "subs", hash(JSON.stringify([hoja.narracion, cfg]))); fs.mkdirSync(dir, { recursive: true });
  const trozos = [];
  for (const n of hoja.narracion) {
    const v = voces.find((x) => x.id === n.id); if (!v) continue;
    const partes = n.text.split(/(?<=[.,;:!?…])\s+/).flatMap((p) => { const w = p.split(/\s+/); const k = Math.ceil(w.length / cfg.maxPalabras); return Array.from({ length: k }, (_, j) => w.slice(Math.floor((j * w.length) / k), Math.floor(((j + 1) * w.length) / k)).join(" ")); });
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
  args.push("-filter_complex", g.join(";"), "-map", `[${prev}]`, "-map", "0:a", "-c:v", "libx264", "-crf", "18", "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "copy", "-movflags", "+faststart", tmp);
  run("ffmpeg", args); fs.renameSync(tmp, salida);
  log(`  subtítulos: ${trozos.length} líneas grabadas`);
}

export async function mezclar(rutaHoja, { soloVoz = false, log = console.log } = {}) {
  const hoja = JSON.parse(fs.readFileSync(rutaHoja, "utf8"));
  const video = path.resolve(ROOT, hoja.video), salida = path.resolve(ROOT, hoja.salida), total = dur(video);
  const voces = narrar(hoja, log), niv = { voz: 1, musica: 0.26, efectos: 0.34, ...(hoja.mezcla ?? {}) }; // la voz manda; música y efectos van de fondo
  for (const v of voces) if (!v.cabe) log(`  ⚠ ${v.id}: dura ${v.dur.toFixed(2)} s y debía acabar en ${v.fin} s (termina en ${(v.at + v.dur).toFixed(2)} s)`);

  let musica = null;
  if (!soloVoz && hoja.musica) {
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
  const entrada = (file, { at, vol, d, etiqueta }) => {
    args.push("-i", file);
    const ms = Math.round(at * 1000);
    g.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo${d ? `,atrim=0:${d},afade=t=out:st=${Math.max(0, d - 0.3)}:d=0.3` : ""},volume=${vol.toFixed(3)},adelay=${ms}|${ms}[${etiqueta}]`);
    k++;
  };
  voces.forEach((v, i) => entrada(v.file, { at: v.at, vol: niv.voz, etiqueta: `v${i}` }));
  g.push(voces.length ? `${voces.map((_, i) => `[v${i}]`).join("")}amix=inputs=${voces.length}:normalize=0:duration=longest[vo]` : `anullsrc=r=48000:cl=stereo,atrim=0:${total.toFixed(3)}[vo]`, musica ? `[vo]asplit=2[vo1][vo2]` : `[vo]anull[vo1]`);
  const mezcla = ["[vo1]"];
  if (musica) {
    entrada(musica, { at: 0, vol: niv.musica, etiqueta: "mu" });
    g.push(`[mu][vo2]sidechaincompress=threshold=0.01:ratio=9:attack=10:release=500:makeup=1[mud]`);
    mezcla.push("[mud]");
  }
  if (fx.length) {
    fx.forEach((e, i) => entrada(e.file, { at: e.at, vol: e.vol, d: e.dur, etiqueta: `f${i}` }));
    g.push(`${fx.map((_, i) => `[f${i}]`).join("")}amix=inputs=${fx.length}:normalize=0:duration=longest,volume=${niv.efectos}[fx]`);
    mezcla.push("[fx]");
  }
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
