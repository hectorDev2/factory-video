// Música de cine compuesta por código (sin descargas ni derechos): cuerdas, metales, piano, latido, ostinato y percusión.
// Sigue una lista de SECCIONES con su ánimo; cada una dice qué suena y con qué fuerza. Mismo guion → misma música.
//   import { componer } from "./tools/musica-epica.mjs";  componer({ dur: 42, secciones: [...], golpes: [...] }, "musica.wav")
// Tonalidad: re menor que se abre a re mayor en el clímax. Es música sintética: suena a maqueta orquestal, no a orquesta real.
import { spawnSync } from "node:child_process";
import fs from "node:fs";

const SR = 44100;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
let semilla = 1;
const rnd = () => { semilla = (semilla + 0x6d2b79f5) | 0; let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Voz sostenida: osciladores desafinados + filtro paso bajo + envolvente + vibrato. */
function tono(f, d, { onda = "saw", a = 0.05, r = 0.3, cents = [0], vib = 0, lp = 0.2, g = 1 } = {}) {
  const n = Math.ceil((d + r) * SR), out = new Float32Array(n);
  const ph = cents.map(() => rnd()), inc = cents.map((c) => f * 2 ** (c / 1200) / SR);
  let y = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, v = vib ? 1 + 0.004 * Math.sin(2 * Math.PI * 5.2 * t) : 1;
    let s = 0;
    for (let k = 0; k < ph.length; k++) {
      ph[k] = (ph[k] + inc[k] * v) % 1;
      s += onda === "saw" ? 2 * ph[k] - 1 : onda === "square" ? (ph[k] < 0.5 ? 1 : -1) : Math.sin(2 * Math.PI * ph[k]);
    }
    y += (s / ph.length - y) * lp;
    const env = Math.min(1, t / a) * (t < d ? 1 : Math.max(0, 1 - (t - d) / r));
    out[i] = y * env * g;
  }
  return out;
}
/** Nota de piano/campana: parciales con caída exponencial. */
function campana(f, d, g = 1, parciales = [1, 2, 3, 4.2]) {
  const n = Math.ceil(d * SR), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR; let s = 0;
    parciales.forEach((p, k) => (s += Math.sin(2 * Math.PI * f * p * t) * Math.exp(-t * (2.2 + k * 1.6)) / (k + 1)));
    out[i] = s * Math.min(1, t / 0.004) * g;
  }
  return out;
}
function bombo(g = 1) {
  const n = Math.ceil(0.5 * SR), out = new Float32Array(n); let ph = 0;
  for (let i = 0; i < n; i++) { const t = i / SR, f = 48 + 90 * Math.exp(-t * 28); ph += f / SR; out[i] = Math.sin(2 * Math.PI * ph) * Math.exp(-t * 7) * g; }
  return out;
}
function ruido(d, { g = 1, caida = 30, agudo = true } = {}) {
  const n = Math.ceil(d * SR), out = new Float32Array(n); let prev = 0;
  for (let i = 0; i < n; i++) { const r = rnd() * 2 - 1, s = agudo ? r - prev : r; prev = r; out[i] = s * Math.exp(-(i / SR) * caida) * g * 0.5; }
  return out;
}
function mezclar(buf, t, arr, g = 1) {
  const i0 = Math.round(t * SR);
  for (let i = 0; i < arr.length && i0 + i < buf.length; i++) if (i0 + i >= 0) buf[i0 + i] += arr[i] * g;
}

const ACORDES = {
  Dm: [50, 57, 65, 69], Bb: [46, 53, 62, 65], Gm: [43, 50, 58, 62], F: [41, 53, 57, 60], A: [45, 52, 61, 64], C: [48, 55, 60, 64],
  D: [50, 57, 66, 69], Am: [45, 52, 57, 60],
};

/**
 * secciones: [{ de, a, tipo, acordes?, g? }] — tipo ∈ "cuerdas" | "piano" | "latido" | "ostinato" | "heroico" | "cierre".
 * silencios: [{ de, a }] — la música baja a casi nada (la caída, el silencio dramático).
 * golpes: [{ t, g }] — bombos graves en esos instantes (golpes de la acción).
 */
export function componer({ dur, secciones, silencios = [], golpes = [] }, salida) {
  semilla = 1; // misma partitura → misma música
  const buf = new Float32Array(Math.ceil(dur * SR));
  const BEAT = 60 / 96;
  for (const s of secciones) {
    const L = s.a - s.de, g = s.g ?? 1, ac = s.acordes ?? ["Dm"];
    const paso = L / ac.length;
    ac.forEach((nombre, k) => {
      const notas = ACORDES[nombre], t0 = s.de + k * paso;
      if (["cuerdas", "ostinato", "heroico", "cierre", "latido", "piano"].includes(s.tipo)) {
        const fuerza = { cuerdas: 0.16, piano: 0.07, latido: 0.12, ostinato: 0.14, heroico: 0.2, cierre: 0.12 }[s.tipo] * g;
        notas.forEach((m, j) => mezclar(buf, t0, tono(hz(m), paso + 0.1, { a: s.tipo === "heroico" ? 0.25 : 1.2, r: 1.0, cents: [-9, 0, 8], lp: 0.045, vib: 1, g: fuerza * (j === 0 ? 1.5 : 1) }), 1));
      }
      if (s.tipo === "heroico") { // metales una octava arriba, a ritmo de negras
        notas.slice(0, 3).forEach((m) => mezclar(buf, t0, tono(hz(m + 12), paso, { a: 0.1, r: 0.4, cents: [-5, 5], lp: 0.1, vib: 1, g: 0.12 * g }), 1));
      }
      if (s.tipo === "ostinato") { // corcheas de bajo pulsadas que van creciendo
        const paso8 = BEAT / 2, n = Math.floor(paso / paso8);
        for (let i = 0; i < n; i++) {
          const t = t0 + i * paso8, crece = 0.5 + 0.9 * ((t - s.de) / L);
          mezclar(buf, t, tono(hz(notas[i % 2 ? 1 : 0] + 12), paso8 * 0.8, { a: 0.005, r: 0.12, cents: [0, 6], lp: 0.09, g: 0.2 * g * crece }), 1);
        }
      }
    });
    if (s.tipo === "piano") { // arpegio solitario, una nota cada ~0.9 s
      const arp = [62, 65, 69, 65, 62, 58, 65, 69, 74, 69]; let i = 0;
      for (let t = s.de + 0.4; t < s.a - 0.5; t += 0.95, i++) mezclar(buf, t, campana(hz(arp[i % arp.length]), 2.2, 0.28 * g), 1);
    }
    if (s.tipo === "latido") { // dum-dum grave, como un corazón
      for (let t = s.de + 0.2; t < s.a; t += 0.86) { mezclar(buf, t, bombo(0.5 * g), 1); mezclar(buf, t + 0.2, bombo(0.32 * g), 1); }
    }
    if (s.tipo === "heroico") {
      const motivo = [62, 65, 69, 74, 72, 70, 69, 65, 67, 69, 70, 72, 74, 74]; // melodía de metales, una nota por pulso
      const durs = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2];
      let t = s.de; let i = 0;
      while (t < s.a - 0.2 && i < motivo.length) {
        const d = durs[i] * BEAT; mezclar(buf, t, tono(hz(motivo[i]), d * 0.95, { a: 0.05, r: 0.2, cents: [-6, 0, 6], lp: 0.13, vib: 1, g: 0.2 * g }), 1);
        t += d; i++;
      }
      for (let t2 = s.de; t2 < s.a - 0.3; t2 += BEAT) { // bombo en cada pulso, caja en el 2 y el 4, platillo en corcheas
        mezclar(buf, t2, bombo(0.9 * g), 1);
        const n = Math.round((t2 - s.de) / BEAT);
        if (n % 2 === 1) mezclar(buf, t2, ruido(0.18, { g: 0.55 * g, caida: 22 }), 1);
        mezclar(buf, t2 + BEAT / 2, ruido(0.05, { g: 0.25 * g, caida: 60 }), 1);
      }
    }
    if (s.tipo === "redoble") { // caja que se acelera hasta el clímax
      let t = s.de, gap = 0.2;
      while (t < s.a) { mezclar(buf, t, ruido(0.1, { g: (0.2 + 0.7 * ((t - s.de) / L)) * g, caida: 28 }), 1); t += gap; gap = Math.max(0.045, gap * 0.93); }
    }
    if (s.tipo === "cierre") {
      [86, 93, 98, 105].forEach((m, i) => mezclar(buf, s.de + 0.1 + i * 0.16, campana(hz(m), 2.2, 0.16 * g, [1, 2.01, 3.99]), 1));
    }
  }
  for (const gp of golpes) mezclar(buf, gp.t, bombo(gp.g ?? 1), 1);
  // silencios: baja la música a casi nada con rampas cortas
  for (const z of silencios) {
    for (let i = Math.round(z.de * SR); i < Math.min(buf.length, Math.round(z.a * SR)); i++) {
      const t = i / SR, rampa = Math.min(1, (t - z.de) / 0.12, (z.a - t) / 0.9);
      buf[i] *= 1 - 0.93 * clamp(rampa, 0, 1);
    }
  }
  // tope suave y salida
  let pico = 0; for (const v of buf) pico = Math.max(pico, Math.abs(v));
  const k = pico > 0 ? 0.8 / pico : 1;
  const out = Buffer.alloc(buf.length * 4);
  for (let i = 0; i < buf.length; i++) out.writeFloatLE(Math.tanh(buf[i] * k * 1.1), i * 4);
  const raw = salida + ".raw";
  fs.writeFileSync(raw, out);
  const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "f32le", "-ar", String(SR), "-ac", "1", "-i", raw, "-af", "aecho=0.8:0.55:60|130|220:0.28|0.18|0.1,aformat=channel_layouts=stereo", "-ar", "44100", salida]);
  fs.rmSync(raw, { force: true });
  if (r.status !== 0) throw new Error(String(r.stderr));
  return salida;
}
