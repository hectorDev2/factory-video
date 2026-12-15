// Calidad de la voz: siglas deletreadas y comprobación de frases cortas (los TTS se comen o cambian la primera sílaba
// cuando la frase es muy corta: «Era ella.» sale «Pera ella»). Se transcribe la toma y, si no coincide, se prueba con contexto.
import { spawnSync } from "node:child_process";

const LETRAS = { A: "a", B: "be", C: "ce", D: "de", E: "e", F: "efe", G: "ge", H: "hache", I: "i", J: "jota", K: "ka", L: "ele", M: "eme", N: "ene", Ñ: "eñe", O: "o", P: "pe", Q: "cu", R: "erre", S: "ese", T: "te", U: "u", V: "uve", W: "uve doble", X: "equis", Y: "ye", Z: "zeta" };
// Palabras cortas en mayúsculas que se leen como palabra (gritos incluidos), no como siglas.
const PALABRAS = new Set("NO SI EL LA YO TU MI SU UN AL DE EN ES LE ME SE TE LO LAS LOS UNA UNO MAS QUE POR CON SIN DEL HAY VEN VAS VOY ERA FUE ASI YA AH OH AY UY EH OJO MAL BIEN SOL MAR PAN VOZ LUZ DIA DOS TRES UNOS".split(" "));

/** «El FBI llamó a mi TV» → «El efe be i llamó a mi te uve»: cada letra de una sigla se dice completa. */
export function deletrear(texto) {
  return String(texto).replace(/(?<![\p{L}\p{N}])[A-ZÑ]{2,3}(?![\p{L}\p{N}])/gu, (s) => (PALABRAS.has(s) ? s : [...s].map((c) => LETRAS[c]).join(" ")));
}

export const palabras = (t) => String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9ñ\s]/g, " ").split(/\s+/).filter(Boolean);
const dist = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
const igual = (a, b) => a === b || 1 - dist(a, b) / Math.max(a.length, b.length) >= 0.8;

/** 1 = la toma dice justo el texto; baja por cada palabra cambiada, perdida o añadida. */
export function parecido(esperado, oido) {
  const a = palabras(esperado), b = palabras(oido); if (!a.length) return 1;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (igual(a[i - 1], b[j - 1]) ? 0 : 1));
  return Math.max(0, 1 - d[a.length][b.length] / Math.max(a.length, b.length));
}

export const esCorta = (t) => palabras(t).length <= 4;

const ff = (args) => { const r = spawnSync("ffmpeg", ["-v", "error", "-y", ...args], { encoding: "utf8" }); if (r.status !== 0) throw new Error(r.stderr.trim().split("\n").pop()); };
/** Recorta [desde, hasta] de un wav con entradas y salidas suaves (sin clics). */
export function recortar(origen, destino, desde, hasta) {
  const len = Math.max(0.2, hasta - desde);
  ff(["-ss", desde.toFixed(3), "-t", len.toFixed(3), "-i", origen, "-af", `afade=t=in:d=0.015,afade=t=out:st=${Math.max(0, len - 0.06).toFixed(3)}:d=0.06`, destino]);
}

/**
 * Deja en `file` la mejor toma de una frase corta. `decir(texto, speed, destino)` sintetiza; `oir(file)` devuelve el texto oído
 * (o null si no hay transcriptor). Prueba: la frase con la siguiente, con la anterior y más despacio; se queda con la que más se parece.
 */
export async function asegurarFrase({ texto, antes, despues, file, decir, oir, tmp, log = () => {} }) {
  const oido = oir(file); if (oido == null) return;
  let mejor = parecido(texto, oido.map((w) => w.text).join(" "));
  if (mejor >= 0.999) return;
  const n = palabras(texto).length, pruebas = [];
  if (despues) pruebas.push(async () => {
    await decir(`${texto} ${despues}`, 1, tmp + ".a.wav"); const w = oir(tmp + ".a.wav"); if (!w || w.length < n) return null;
    const fin = Math.min(w[n - 1].end + 0.12, w[n]?.start ? w[n].start - 0.02 : 1e9); recortar(tmp + ".a.wav", tmp + ".1.wav", 0, Math.max(fin, w[n - 1].end + 0.05));
    return { f: tmp + ".1.wav", p: parecido(texto, w.slice(0, n).map((x) => x.text).join(" ")) };
  });
  if (antes) pruebas.push(async () => {
    const k = palabras(antes).length; await decir(`${antes} ${texto}`, 1, tmp + ".b.wav"); const w = oir(tmp + ".b.wav"); if (!w || w.length < k + 1) return null;
    const ini = Math.max((w[k - 1]?.end ?? 0) + 0.02, w[k].start - 0.1); recortar(tmp + ".b.wav", tmp + ".2.wav", ini, 1e3);
    return { f: tmp + ".2.wav", p: parecido(texto, w.slice(k).map((x) => x.text).join(" ")) };
  });
  pruebas.push(async () => { await decir(texto, 0.92, tmp + ".3.wav"); const w = oir(tmp + ".3.wav"); return w && { f: tmp + ".3.wav", p: parecido(texto, w.map((x) => x.text).join(" ")) }; });
  let elegido = null;
  for (const p of pruebas) { const r = await p().catch((e) => { log(`  (prueba descartada: ${e.message})`); return null; }); if (r && r.p > mejor + 1e-6) { mejor = r.p; elegido = r.f; if (mejor >= 0.999) break; } }
  if (elegido) { const fs = await import("node:fs"); fs.copyFileSync(elegido, file); }
  if (mejor < 0.999) log(`  ⚠ «${texto}» puede sonar mal (la oigo como «${oir(file)?.map((w) => w.text).join(" ")}»): revisa o reescribe esa frase`);
}
