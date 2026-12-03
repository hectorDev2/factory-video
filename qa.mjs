// Control de calidad de un video terminado (máster): lo que se ve mal en dos segundos y no se ve en el código.
// Idea tomada de la «fábrica de shorts» de Skilio (su `hoja.py qa`), con ffmpeg: fotogramas negros, tramos congelados,
// duración, volumen y picos de sonido. No arregla nada: avisa, y el resultado se guarda junto al video.
import { spawnSync } from "node:child_process";

const run = (args) => spawnSync("ffmpeg", ["-hide_banner", "-nostats", ...args], { encoding: "utf8", maxBuffer: 1 << 26 });

/**
 * @param file  ruta del MP4
 * @param o     { expectDur?: segundos esperados (±tol), tol?: 1.5, maxDur?: tope duro, audio?: true si debe llevar sonido, lufs?: [-20, -9] }
 * @returns { ok, checks: [{id, level: "ok"|"warn"|"error", label, detail}], stats }
 */
export function qaVideo(file, o = {}) {
  const checks = [], add = (id, level, label, detail = "") => checks.push({ id, level, label, detail });
  const pr = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height,avg_frame_rate,duration", "-show_entries", "format=duration", "-of", "json", file], { encoding: "utf8" });
  let info; try { info = JSON.parse(pr.stdout); } catch { return { ok: false, checks: [{ id: "legible", level: "error", label: "No se pudo leer el video", detail: "" }], stats: {} }; }
  const v = (info.streams ?? []).find((s) => s.codec_type === "video"), a = (info.streams ?? []).find((s) => s.codec_type === "audio");
  const dur = Number(info.format?.duration) || 0, [fn, fd] = String(v?.avg_frame_rate ?? "0/1").split("/").map(Number), fps = fd ? fn / fd : 0;
  const stats = { duration: Math.round(dur * 100) / 100, width: v?.width ?? null, height: v?.height ?? null, fps: Math.round(fps * 10) / 10, audio: !!a };
  if (!v || !dur) { add("legible", "error", "El archivo no tiene video legible"); return { ok: false, checks, stats }; }

  // duración
  if (o.expectDur) {
    const d = Math.abs(dur - o.expectDur);
    add("duracion", d <= (o.tol ?? 1.5) ? "ok" : "warn", d <= (o.tol ?? 1.5) ? "Duración correcta" : "La duración no es la pedida", `${dur.toFixed(1)} s (esperado ${o.expectDur} s)`);
  }
  if (o.maxDur && dur > o.maxDur) add("tope", "error", "Pasa del tope de duración", `${dur.toFixed(1)} s (tope ${o.maxDur} s)`);
  if (fps && fps < 20) add("fps", "warn", "Pocos fotogramas por segundo", `${stats.fps} fps`);

  // fotogramas negros (un fundido a negro al inicio o al final es normal: se ignora lo que toca los bordes)
  const bl = run(["-i", file, "-an", "-vf", "blackdetect=d=0.4:pix_th=0.08", "-f", "null", "-"]).stderr ?? "";
  const blacks = [...bl.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]).filter(([s, e]) => s > 0.5 && e < dur - 0.6);
  add("negros", blacks.length ? "error" : "ok", blacks.length ? "Hay pantallas negras en medio" : "Sin pantallas negras", blacks.slice(0, 4).map(([s, e]) => `${s.toFixed(1)}–${e.toFixed(1)} s`).join(", "));

  // tramos congelados (la imagen no se mueve): a partir de 1,5 s
  const fz = run(["-i", file, "-an", "-vf", "freezedetect=n=0.002:d=1.5", "-f", "null", "-"]).stderr ?? "";
  const starts = [...fz.matchAll(/freeze_start: ([\d.]+)/g)].map((m) => Number(m[1])), durs = [...fz.matchAll(/freeze_duration: ([\d.]+)/g)].map((m) => Number(m[1]));
  const frozen = starts.map((s, i) => [s, s + (durs[i] ?? 0)]).filter(([s]) => s > 0.3);
  add("congelado", frozen.length ? "warn" : "ok", frozen.length ? "Hay tramos en que la imagen no se mueve" : "Imagen siempre en movimiento", frozen.slice(0, 4).map(([s, e]) => `${s.toFixed(1)}–${e.toFixed(1)} s`).join(", "));

  // sonido: volumen integrado y pico verdadero
  if (a) {
    const eb = run(["-i", file, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"]).stderr ?? "";
    const sum = eb.slice(eb.lastIndexOf("Summary:"));
    const lufs = Number(sum.match(/I:\s+(-?[\d.]+) LUFS/)?.[1]), peak = Number(sum.match(/Peak:\s+(-?[\d.]+) dBFS/)?.[1]);
    if (Number.isFinite(lufs)) {
      stats.lufs = lufs; const [lo, hi] = o.lufs ?? [-20, -9];
      add("volumen", lufs < lo || lufs > hi ? "warn" : "ok", lufs < lo ? "Volumen bajo" : lufs > hi ? "Volumen muy alto" : "Volumen en rango", `${lufs} LUFS (ideal ${lo} a ${hi}; las redes usan ~-14)`);
      if (lufs < -50) add("silencio", "error", "El audio está en silencio");
    }
    if (Number.isFinite(peak)) { stats.peak = peak; add("pico", peak > -0.3 ? "warn" : "ok", peak > -0.3 ? "El sonido satura (pico muy alto)" : "Sin saturación", `${peak} dBFS`); }
  } else if (o.audio) add("audio", "error", "El video no tiene audio");

  const ok = !checks.some((c) => c.level === "error");
  return { ok, warnings: checks.filter((c) => c.level !== "ok").length, checks, stats };
}
