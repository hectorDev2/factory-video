// Voz aislada: con Demucs (entorno propio .venv-voz) se separa la voz del resto de la música. Sirve para dos cosas:
//   1. Whisper oye mucho mejor sobre la voz sola (en esta canción pasó de 13 a 40 palabras).
//   2. Los versos que Whisper no logra oír (coros procesados tipo «away-ay-ah») se colocan donde la energía de la voz dice que SÍ se canta.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PY = path.join(HERE, ".venv-voz", "bin", "python");
export const voiceReady = () => fs.existsSync(PY);

/** Separa la voz de `audio`. Devuelve la ruta del WAV de la voz (en `outDir`) o null si no se pudo. */
export function separateVoice(audio, outDir) {
  if (!voiceReady()) return null;
  const dest = path.join(outDir, "vocals.wav");
  if (fs.existsSync(dest)) return dest;
  const tmp = fs.mkdtempSync(path.join(outDir, "sep-"));
  try {
    const r = spawnSync(PY, ["-m", "demucs", "--two-stems=vocals", "-n", "htdemucs", "--shifts=0", "-o", tmp, audio], { encoding: "utf8", timeout: 15 * 60000, maxBuffer: 1 << 26 });
    if (r.status !== 0) return null;
    const found = fs.readdirSync(path.join(tmp, "htdemucs")).map((d) => path.join(tmp, "htdemucs", d, "vocals.wav")).find((f) => fs.existsSync(f));
    if (!found) return null;
    fs.copyFileSync(found, dest);
    return dest;
  } catch { return null; } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

/** Tramos donde se canta: [{s, e}] en segundos, a partir de la energía de la voz aislada. */
export function voiceBursts(wav, { minLen = 0.5, merge = 0.12 } = {}) {
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", wav, "-ac", "1", "-ar", "8000", "-f", "f32le", "-"], { maxBuffer: 1 << 28 });
  if (r.status !== 0 || !r.stdout?.length) return [];
  const x = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, Math.floor(r.stdout.length / 4));
  const hop = 400, n = Math.floor(x.length / hop), db = new Float64Array(n);   // 50 ms
  for (let i = 0; i < n; i++) { let s = 0; for (let k = 0; k < hop; k++) s += x[i * hop + k] ** 2; db[i] = 10 * Math.log10(s / hop + 1e-12); }
  const sorted = [...db].sort((a, b) => a - b), top = sorted[Math.floor(n * 0.97)];
  const thr = Math.max(top - 30, sorted[Math.floor(n * 0.2)] + 8);
  const out = []; let s = null;
  for (let i = 0; i <= n; i++) {
    const on = i < n && db[i] > thr;
    if (on && s === null) s = i;
    if (!on && s !== null) { out.push({ s: s * 0.05, e: i * 0.05 }); s = null; }
  }
  const m = [];
  for (const b of out) { if (m.length && b.s - m.at(-1).e < merge) m.at(-1).e = b.e; else m.push({ ...b }); }
  return m.filter((b) => b.e - b.s >= minLen);
}

const weight = (t) => Math.max(2, String(t).replace(/[^\p{L}\p{N}]/gu, "").length);

/**
 * Coloca los versos que NO se oyeron sobre los tramos de voz.
 * `words` ya alineadas (con `line` = clave del verso y `heard` = si Whisper la oyó). Los versos sin ninguna palabra oída,
 * que quedan entre dos puntos oídos, se reparten entre los tramos de voz de ese hueco (en orden, uno a uno si coinciden en número).
 */
export function placeUnheard(words, bursts, dur) {
  if (!bursts.length) return { words, moved: 0 };
  const lines = []; // [{key, idx:[...]}] en orden
  words.forEach((w, i) => { const l = lines.at(-1); if (l && l.key === w.line) l.idx.push(i); else lines.push({ key: w.line, idx: [i] }); });
  // Un verso «oído» que quedó apretado (menos de 0,2 s por palabra) es una coincidencia falsa de Whisper: se trata como no oído.
  for (const l of lines) if (l.idx.length >= 2 && l.idx.some((i) => words[i].heard)) {
    const span = Math.max(...l.idx.map((i) => words[i].end)) - Math.min(...l.idx.map((i) => words[i].start));
    if (span / l.idx.length < 0.2) for (const i of l.idx) words[i] = { ...words[i], heard: false };
  }
  // «Oído de verdad»: palabras de 3+ letras que Whisper reconoció (una «a» suelta es casualidad).
  const real = (i) => words[i].heard && weight(words[i].text) >= 3;
  // un verso cuenta como oído si Whisper reconoció al menos el 60 % de sus palabras (una sola coincidencia suele ser casualidad)
  const heardIn = (l) => { const got = l.idx.filter(real).length; return got >= 3 || got >= Math.max(1, Math.ceil(l.idx.filter((i) => weight(words[i].text) >= 3).length * 0.6)); };
  let moved = 0;
  for (let a = 0; a < lines.length;) {
    if (heardIn(lines[a])) { a++; continue; }
    let b = a; while (b + 1 < lines.length && !heardIn(lines[b + 1])) b++;
    const prev = lines[a - 1] ? Math.max(...lines[a - 1].idx.filter(real).map((i) => words[i].end), 0) : 0;
    const next = lines[b + 1] ? Math.min(...lines[b + 1].idx.filter(real).map((i) => words[i].start), dur) : dur;
    const group = lines.slice(a, b + 1);
    let bs = bursts.filter((x) => x.e > prev + 0.05 && x.s < next - 0.05).map((x) => ({ s: Math.max(x.s, prev), e: Math.min(x.e, next) }));
    if (bs.length) {
      // más tramos que versos: se unen los más cercanos; menos tramos que versos: varios versos comparten tramo
      while (bs.length > group.length) { let k = 0, g = Infinity; for (let j = 0; j + 1 < bs.length; j++) if (bs[j + 1].s - bs[j].e < g) { g = bs[j + 1].s - bs[j].e; k = j; } bs.splice(k, 2, { s: bs[k].s, e: bs[k + 1].e }); }
      const wl = group.map((l) => l.idx.reduce((s, i) => s + weight(words[i].text), 0));
      const slots = bs.map(() => []);
      if (bs.length === group.length) group.forEach((l, j) => slots[j].push(j));
      else { // reparto de versos en tramos, en orden, según duración
        const tot = bs.reduce((s, x) => s + x.e - x.s, 0); let gi = 0;
        bs.forEach((x, j) => { const share = (x.e - x.s) / tot; let take = Math.max(1, Math.round(share * group.length)); if (j === bs.length - 1) take = group.length - gi; for (let q = 0; q < take && gi < group.length; q++) slots[j].push(gi++); });
      }
      bs.forEach((x, j) => {
        const mine = slots[j]; if (!mine.length) return;
        const sum = mine.reduce((s, g) => s + wl[g], 0); let t = x.s;
        for (const g of mine) {
          const span = (x.e - x.s) * (wl[g] / sum), tw = group[g].idx.reduce((s, i) => s + weight(words[i].text), 0); let u = t;
          for (const i of group[g].idx) { const d = span * (weight(words[i].text) / tw); words[i] = { ...words[i], start: u, end: u + Math.max(d - 0.03, 0.08), placed: true }; u += d; }
          t += span; moved += group[g].idx.length;
        }
      });
    }
    a = b + 1;
  }
  return { words, moved };
}

/** Ataques de la voz: instantes donde empieza una sílaba o un golpe de voz. [{t, k}] (k = fuerza del ataque en dB). */
export function voiceOnsets(wav) {
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", wav, "-ac", "1", "-ar", "8000", "-f", "f32le", "-"], { maxBuffer: 1 << 28 });
  if (r.status !== 0 || !r.stdout?.length) return [];
  const x = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, Math.floor(r.stdout.length / 4));
  const hop = 200, n = Math.floor(x.length / hop), db = new Float64Array(n);   // 25 ms
  for (let i = 0; i < n; i++) { let q = 0; for (let k = 0; k < hop; k++) q += x[i * hop + k] ** 2; db[i] = 10 * Math.log10(q / hop + 1e-12); }
  const top = Math.max(...db), out = [];
  for (let i = 3; i < n - 3; i++) {
    const rise = db[i + 1] - Math.min(db[i - 1], db[i - 2], db[i - 3]);
    if (rise > 6 && db[i + 1] >= db[i] && db[i] > top - 35) {
      const t = i * 0.025;
      if (out.length && t - out.at(-1).t < 0.12) { if (rise > out.at(-1).k) out[out.length - 1] = { t, k: rise }; } else out.push({ t, k: rise });
    }
  }
  return out;
}

/** Ajusta el inicio de cada palabra al ataque de voz más fuerte y cercano (±tol s), sin salir de orden. */
export function snapToOnsets(words, onsets, { tol = 0.4, tolPlaced = 0.6 } = {}) {
  if (!onsets.length) return words;
  const out = words.map((w) => ({ ...w }));
  let prev = -1;
  for (let i = 0; i < out.length; i++) {
    const w = out[i], T = w.placed ? tolPlaced : tol;
    let best = null, bs = -1;
    for (const o of onsets) {
      const d = Math.abs(o.t - w.start); if (d > T || o.t <= prev + 0.1) continue;
      const score = o.k * (1 - d / (T * 1.4));
      if (score > bs) { bs = score; best = o; }
    }
    if (best) { const len = w.end - w.start; w.start = best.t; w.end = Math.max(best.t + 0.08, w.placed ? w.end : best.t + len); }
    if (w.start <= prev) w.start = prev + 0.05;
    prev = w.start;
  }
  // el fin de cada palabra no pasa del inicio de la siguiente
  for (let i = 0; i + 1 < out.length; i++) if (out[i].end > out[i + 1].start) out[i].end = Math.max(out[i].start + 0.08, out[i + 1].start - 0.02);
  return out;
}
