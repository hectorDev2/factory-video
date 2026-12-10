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
  g.push(`${voces.map((_, i) => `[v${i}]`).join("")}amix=inputs=${voces.length}:normalize=0:duration=longest[vo]`, `[vo]asplit=2[vo1][vo2]`);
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
  return { salida, segundos: dur(salida), voces, efectos: fx.length, musica: !!musica };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [hoja, ...rest] = process.argv.slice(2);
  if (!hoja) { console.error("uso: node flow-audio.mjs hoja.audio.json [--solo-voz]"); process.exit(1); }
  const r = await mezclar(hoja, { soloVoz: rest.includes("--solo-voz") });
  console.log(`${r.salida} · ${r.segundos.toFixed(1)} s · ${r.voces.length} frases · ${r.efectos} efectos · música ${r.musica ? "sí" : "no"}`);
}
