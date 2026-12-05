// Narración con ElevenLabs (eleven_multilingual_v2, tu cuenta): mismas líneas y mismo formato que supertonic_tts.py.
//   node <fábrica>/tools/eleven_tts.mjs voice/lines.tsv --out voice --voice <id de voz>   (clave: ai-config.json de la fábrica)
// Cada línea se pide UNA vez; solo si no cabe en su hueco se pide otra, más rápida (speed hasta 1.12). Las líneas ya
// locutadas no se repiten (para rehacer una, borra su .wav). Gasta caracteres de tu plan.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const FACTORY = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { pedir } = await import(new URL("../clonar-voz.mjs", import.meta.url));
const argv = process.argv.slice(2), opt = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const VOZ = opt("voice", process.env.VOZ_ID || "JBFqnCBsd6RMkjVDRZzb"); // George por defecto
if (!/^[A-Za-z0-9]{8,40}$/.test(VOZ)) { console.error("✗ id de voz no válido"); process.exit(1); }
const FASTEST = 1.12, here = path.resolve(opt("out", "voice"));
fs.mkdirSync(here, { recursive: true });
const rows = fs.readFileSync(path.resolve(argv[0] && !argv[0].startsWith("--") ? argv[0] : "voice/lines.tsv"), "utf8").trim().split(/\r?\n/).map((l) => l.split("\t")).filter((c) => c.length >= 5);
const dur = (f) => Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" }).stdout) || 0;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "eleven-"));
for (const [i, [clave, ini, fin, , ...t]] of rows.entries()) {
  const texto = t.join("\t"), hueco = Math.max(Number(fin) - Number(ini) - 0.15, 0), wav = path.join(here, `${clave}.wav`);
  if (fs.existsSync(wav)) continue; // ya locutada: no se gasta otra vez
  let speed = 1.0, d = 0;
  for (;;) {
    const r = await pedir(`/v1/text-to-speech/${VOZ}?output_format=mp3_44100_128`, { method: "POST", headers: { "content-type": "application/json" }, ms: 120000,
      body: JSON.stringify({ text: texto, model_id: "eleven_multilingual_v2", seed: 1910, previous_text: rows[i - 1]?.slice(4).join("\t"), next_text: rows[i + 1]?.slice(4).join("\t"),
        voice_settings: { stability: 0.55, similarity_boost: 0.8, style: 0.15, use_speaker_boost: true, speed } }) });
    const mp3 = path.join(tmp, `${clave}.mp3`); fs.writeFileSync(mp3, Buffer.from(await r.arrayBuffer()));
    // a 44,1 kHz mono y sin el silencio del principio y del final (montaje.py pone las pausas)
    spawnSync("ffmpeg", ["-v", "error", "-y", "-i", mp3, "-af", "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse", "-ac", "1", "-ar", "44100", "-c:a", "pcm_s16le", wav]);
    d = dur(wav);
    if (!hueco || d <= hueco || speed >= FASTEST) break;
    speed = Math.min(FASTEST, Math.round(speed * Math.max(d / hueco, 1.04) * 100) / 100);
  }
  // tiempos de cada frase con faster-whisper (como supertonic_tts.py)
  const fr = (texto.match(/[^.!?…]+[.!?…]*["»”)]*/g) ?? [texto]).map((x) => x.trim()).filter(Boolean);
  let out = [];
  const w = spawnSync(process.env.LEMO_PY || path.join(FACTORY, "vendor/lemo-opuscar/.venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python"), [path.join(FACTORY, "fwords.py"), wav, "es", "", "small"], { encoding: "utf8" });
  let pal = []; try { pal = JSON.parse(w.stdout.slice(w.stdout.indexOf("["))); } catch {}
  if (pal.length) {
    const n = (f) => (f.match(/\w+/gu) ?? []).length || 1, tot = fr.reduce((s, f) => s + n(f), 0); let k = 0;
    fr.forEach((f, j) => { const c = j === fr.length - 1 ? pal.length - k : Math.max(1, Math.round(n(f) / tot * pal.length)); const p = pal.slice(k, k + c); k += c;
      if (p.length) out.push([Math.round(p[0][1] * 1000) / 1000, Math.round((p.at(-1)[2] - p[0][1]) * 1000) / 1000, f]); });
  }
  if (!out.length) { const tot = fr.reduce((s, f) => s + f.length, 0); let t0 = 0; out = fr.map((f) => { const x = [Math.round(t0 * 1000) / 1000, Math.round(d * f.length / tot * 1000) / 1000, f]; t0 += d * f.length / tot; return x; }); }
  fs.writeFileSync(path.join(here, `${clave}.json`), JSON.stringify(out));
  console.log(`${clave}: ${d.toFixed(2)} s (hueco ${hueco.toFixed(2)}) speed ${speed}${hueco && d > hueco ? "  ⚠ NO CABE" : ""}`);
}
fs.rmSync(tmp, { recursive: true, force: true });
