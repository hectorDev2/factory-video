#!/usr/bin/env node
// Locuta con PocketTTS de Kyutai (binario oficial en vendor/pockettts, sin Python ni PyTorch; Mac y Windows) las líneas de una película.
// Licencia: código MIT, modelo CC-BY-4.0 (uso comercial dando crédito); la voz «lola» viene de Common Voice. En CREDITS:
//   «Voz: PocketTTS (Kyutai), licencia CC-BY-4.0, voz «lola»».
//
//   node tools/pocket_tts.mjs voice/lines.tsv [--out voice] [--voices '{"n":"lola"}'] [--language spanish]
//
// lines.tsv: clave  inicio  fin  rol  texto   (separado por tabuladores; inicio/fin = hueco de la escena en segundos)
// Escribe <clave>.wav (44,1 kHz, mono, sin silencio al principio ni al final) y <clave>.json [[inicio, duración, frase], ...]
// (tiempos por frase con faster-whisper si LEMO_PY y FWORDS están; si no, por proporción de letras). Si una línea no cabe en su
// hueco se acelera un poco con atempo (como mucho 1,10×, sin cambiar el tono); si aun así no cabe, avisa «NO CABE».
// Las voces de rol son nombres de PocketTTS (lola…) o la ruta de un .wav (clonar: solo voces propias o con permiso).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, "..");
const FASTEST = 1.10;

/** Ruta del binario de PocketTTS instalado en vendor/pockettts (o "" si no está). */
export function pocketBin(root = ROOT) {
  const dir = path.join(root, "vendor", "pockettts");
  if (!fs.existsSync(dir)) return "";
  const exe = process.platform === "win32" ? "pocket-tts.exe" : "pocket-tts";
  for (const d of fs.readdirSync(dir).sort().reverse()) { const f = path.join(dir, d, exe); if (fs.existsSync(f)) return f; }
  return "";
}

const dur = (f) => Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" }).stdout) || 0;

function frases(texto, d, wav) {
  const fr = (texto.match(/[^.!?…]+[.!?…]*["»”)]*/g) ?? [texto]).map((x) => x.trim()).filter(Boolean);
  const py = process.env.LEMO_PY, fw = process.env.FWORDS;
  if (py && fw && fs.existsSync(py) && fs.existsSync(fw)) {
    const r = spawnSync(py, [fw, wav, "es", "", "small"], { encoding: "utf8" });
    let pal = []; try { pal = JSON.parse(r.stdout.slice(r.stdout.indexOf("["))); } catch {}
    if (pal.length) {
      const n = (f) => (f.match(/[\p{L}\p{N}]+/gu) ?? []).length || 1, tot = fr.reduce((s, f) => s + n(f), 0), out = []; let k = 0;
      fr.forEach((f, j) => { const c = j === fr.length - 1 ? pal.length - k : Math.max(1, Math.round(n(f) / tot * pal.length)); const p = pal.slice(k, k + c); k += c;
        if (p.length) out.push([+p[0][1].toFixed(3), +(p.at(-1)[2] - p[0][1]).toFixed(3), f]); });
      if (out.length) return out;
    }
  }
  const tot = fr.reduce((s, f) => s + f.length, 0); let t0 = 0;
  return fr.map((f) => { const x = [+t0.toFixed(3), +(d * f.length / tot).toFixed(3), f]; t0 += d * f.length / tot; return x; });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), opt = (k, d) => { const i = a.indexOf(`--${k}`); return i >= 0 ? a[i + 1] : d; };
  if (!a[0] || a[0] === "-h" || a[0] === "--help") { console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 13).join("\n")); process.exit(0); }
  const bin = pocketBin();
  if (!bin) { console.error("✗ PocketTTS no está instalado en vendor/pockettts"); process.exit(1); }
  const out = path.resolve(opt("out", "voice")), language = opt("language", "spanish");
  const voices = { n: "lola", ...JSON.parse(opt("voices", "{}")) };
  fs.mkdirSync(out, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pocket-"));
  try {
    for (const row of fs.readFileSync(path.resolve(a[0]), "utf8").split(/\r?\n/)) {
      const c = row.split("\t"); if (c.length < 5) continue;
      const [clave, ini, fin, rol] = c, texto = c.slice(4).join("\t").trim();
      const wav = path.join(out, `${clave}.wav`);
      if (fs.existsSync(wav)) continue; // ya locutada: no se rehace
      const hueco = Math.max(Number(fin) - Number(ini) - 0.15, 0), raw = path.join(tmp, `${clave}.wav`);
      const g = spawnSync(bin, ["generate", "-q", "--language", language, "--voice", voices[rol] ?? voices.n, "--text", texto, "--output-path", raw], { encoding: "utf8", windowsHide: true, timeout: 300000 });
      if (g.status !== 0 || !fs.existsSync(raw)) { console.error(`✗ ${clave}: ${(g.stderr || g.error?.message || "").trim().split("\n").pop()}`); process.exit(1); }
      // 44,1 kHz mono, sin silencio en los bordes; si no cabe, un poco más rápido (como mucho 1,10×, mismo tono)
      const trim = "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse";
      const conv = (tempo) => spawnSync("ffmpeg", ["-v", "error", "-y", "-i", raw, "-af", tempo > 1 ? `${trim},atempo=${tempo.toFixed(3)}` : trim, "-ac", "1", "-ar", "44100", "-c:a", "pcm_s16le", wav]);
      conv(1); let d = dur(wav), tempo = 1;
      if (hueco && d > hueco) { tempo = Math.min(FASTEST, d / hueco); conv(tempo); d = dur(wav); }
      fs.writeFileSync(path.join(out, `${clave}.json`), JSON.stringify(frases(texto, d, wav)));
      console.log(`${clave}: ${d.toFixed(2)} s (hueco ${hueco.toFixed(2)})${tempo > 1 ? ` ×${tempo.toFixed(2)}` : ""}${hueco && d > hueco + 0.05 ? "  ⚠ NO CABE" : ""}`);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
