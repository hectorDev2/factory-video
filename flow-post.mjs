// Posproducción automática del video unido: narrador (voz local), música (compuesta en el equipo) y subtítulos grabados.
// Se llama desde flow-auto.mjs al terminar de unir los clips; también a mano:  node flow-auto.mjs docs/flow/<plan>.md --posproducir --voz --musica --subtitulos
// El texto de cada escena sale de docs/flow/<plan>.guion.json  →  { "narracion": ["texto escena 1", "texto escena 2", …] }
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const dur = (f) => { try { return Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { stdio: ["ignore", "pipe", "ignore"] }).toString()); } catch { return 0; } };

/** Música con el arco de la historia: tristeza → decisión → esfuerzo → triunfo → calidez, repartida según la posición de cada escena. */
export function musicaPara(tramos, total) {
  const n = tramos.length, secciones = [], golpes = [{ t: 0, g: 0.8 }];
  tramos.forEach((t, i) => {
    const p = n === 1 ? 0 : i / (n - 1), de = t.at, a = Math.min(total, t.at + t.dur);
    if (p < 0.2) secciones.push({ de, a, tipo: "cuerdas", acordes: ["Dm"], g: 0.8 });
    else if (p < 0.4) secciones.push({ de, a, tipo: "piano", acordes: ["Dm", "Bb"], g: 1 }, { de, a, tipo: "cuerdas", acordes: ["Dm", "Bb"], g: 0.45 });
    else if (p < 0.75) secciones.push({ de, a, tipo: "ostinato", acordes: ["Bb", "F", "Gm", "A"], g: 0.7 });
    else if (p < 0.9) { secciones.push({ de, a, tipo: "heroico", acordes: ["Dm", "Bb", "C"], g: 0.7 }); golpes.push({ t: de, g: 0.6 }); }
    else secciones.push({ de, a: Math.max(de + 1, a - 2.1), tipo: "cuerdas", acordes: ["Bb", "F", "Gm", "D"], g: 0.7 }, { de, a: Math.max(de + 1, a - 2.1), tipo: "piano", acordes: ["Bb", "F", "Gm", "D"], g: 0.7 });
  });
  secciones.push({ de: Math.max(0, total - 2.1), a: total, tipo: "cierre", acordes: ["D"], g: 1 });
  return { dur: Number(total.toFixed(1)), silencios: [], golpes, secciones };
}

/** @returns {Promise<string|null>} ruta del video con narrador/música/subtítulos, o null si no había nada que hacer. */
export async function posproducir({ video, salida, textos = [], clips = [], voz = true, musica = true, subs = false, idioma = "es", log = console.log }) {
  if (!voz && !musica && !subs) return null;
  const total = dur(video);
  if (!total) throw new Error("No puedo leer el video unido: " + video);
  // tramo de cada escena: la duración real de su clip; si ya no están (temporales liberados), el video se reparte en partes iguales
  const n = Math.max(textos.length, clips.length) || 1;
  const durs = Array.from({ length: n }, (_, i) => (clips[i] && fs.existsSync(clips[i]) ? dur(clips[i]) : 0));
  const conocidas = durs.filter(Boolean).length === n;
  const tramos = []; let at = 0;
  for (let i = 0; i < n; i++) { const d = conocidas ? durs[i] : total / n; tramos.push({ at, dur: d }); at += d; }
  if (voz && !textos.some((t) => String(t ?? "").trim())) { log("⚠ No hay texto de las escenas para el narrador: sigo sin voz."); voz = false; subs = false; }
  if (!voz && subs) { log("⚠ Los subtítulos salen de la voz: sin narrador no hay subtítulos."); subs = false; }
  if (!voz && !musica) return null;
  const hoja = {
    video: path.relative(ROOT, video), salida: path.relative(ROOT, salida), idioma, voz: { proveedor: "supertonic", id: "M5" },
    narracion: voz ? textos.map((t, i) => ({ id: `n${i + 1}`, at: Number((tramos[i].at + 0.4).toFixed(2)), fin: Number((tramos[i].at + tramos[i].dur - 0.4).toFixed(2)), text: String(t ?? "").replace(/\s+/g, " ").trim() })).filter((x) => x.text) : [],
    mezcla: { voz: 1.5, musica: 0.14, efectos: 0.17 },
  };
  if (musica) hoja.musica = musicaPara(tramos, total);
  if (subs) hoja.subtitulos = { tam: 66, y: 0.7 };
  const f = salida.replace(/\.mp4$/, ".audio.json");
  fs.writeFileSync(f, JSON.stringify(hoja, null, 2));
  log(`🎙 Posproducción: ${[voz && "narrador", musica && "música", subs && "subtítulos"].filter(Boolean).join(" + ")}…`);
  const { mezclar } = await import("./flow-audio.mjs");
  await mezclar(f, { log });
  return salida;
}

/** Texto de cada escena guardado junto al plan. */
export function leerGuion(plan) {
  const f = path.join(path.dirname(plan), path.basename(plan).replace(/\.md$/, "") + ".guion.json");
  try { return JSON.parse(fs.readFileSync(f, "utf8")).narracion ?? []; } catch { return []; }
}
