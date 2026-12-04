// Máster de entrega para redes: lo que la app del móvil espera, verificado con ffprobe.
// Idea y cifras adaptadas de ffmpeg-skill (kajisho5, MIT): probar → arreglar solo lo que falta → volver a probar.
//   · vídeo H.264 yuv420p en rango TV (limitado) con etiquetas BT.709: un MP4 en rango completo (yuvj420p / «pc»)
//     o sin etiquetas se ve lavado o con negros aplastados en muchos móviles y en TikTok;
//   · como mucho 60 fps; moov al principio (faststart) para que empiece a reproducirse al instante.
// Si el archivo ya cumple, no se toca (nada de recodificar por recodificar).
import fs from "node:fs";
import { spawnSync } from "node:child_process";

// Zonas que tapa la interfaz de cada app (fracción del cuadro), de ffmpeg-skill/_platforms.py: nada legible ahí.
export const SAFE = {
  tiktok: { top: 0.125, bottom: 0.22, left: 0.06, right: 0.17 },
  reels: { top: 0.13, bottom: 0.22, left: 0.06, right: 0.17 },
  shorts: { top: 0.15, bottom: 0.22, left: 0.05, right: 0.15 },
};
// La más exigente de las tres: un video vertical vale para cualquiera.
export const SAFE_VERTICAL = Object.fromEntries(["top", "bottom", "left", "right"].map((k) => [k, Math.max(...Object.values(SAFE).map((s) => s[k]))]));
export const safePx = (w, h, s = SAFE_VERTICAL) => ({ top: Math.round(h * s.top), bottom: Math.round(h * s.bottom), left: Math.round(w * s.left), right: Math.round(w * s.right) });

function probe(file) {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,pix_fmt,color_range,color_space,color_primaries,color_transfer,r_frame_rate", "-of", "json", file], { encoding: "utf8" });
  try { return JSON.parse(r.stdout).streams ?? []; } catch { return []; }
}

/** Qué le falta al archivo para ser un buen máster de entrega. → string[] (vacío = cumple) */
export function deliveryIssues(file) {
  const v = probe(file).find((s) => s.codec_type === "video");
  if (!v) return ["sin pista de vídeo"];
  const out = [];
  if (v.codec_name !== "h264") out.push(`códec ${v.codec_name} (debe ser h264)`);
  if (v.pix_fmt !== "yuv420p") out.push(`formato ${v.pix_fmt} (debe ser yuv420p)`);
  if (v.color_range === "pc") out.push("rango de color completo (debe ser TV/limitado)");
  if (v.color_space !== "bt709" || v.color_primaries !== "bt709" || v.color_transfer !== "bt709") out.push("sin etiquetas de color BT.709");
  const [n, d] = String(v.r_frame_rate ?? "30/1").split("/").map(Number);
  if (n / (d || 1) > 60.5) out.push(`${(n / d).toFixed(0)} fps (máx. 60)`);
  try { const head = Buffer.alloc(65536); const fd = fs.openSync(file, "r"); fs.readSync(fd, head, 0, head.length, 0); fs.closeSync(fd); const m = head.indexOf("moov"), md = head.indexOf("mdat"); if (m < 0 || (md >= 0 && md < m)) out.push("moov al final (sin faststart)"); } catch {}
  return out;
}

/**
 * Deja `file` listo para subir. Si ya cumple, no hace nada. Si solo falta faststart o las etiquetas, remux sin
 * recodificar; si el rango o el formato están mal, recodifica el vídeo (CRF 17, calidad visual igual) y copia el audio.
 * → { changed, fixed: string[], issues: string[] (lo que quedó mal) }
 */
export function conformDelivery(file) {
  const issues = deliveryIssues(file);
  if (!issues.length) return { changed: false, fixed: [], issues: [] };
  const v = probe(file).find((s) => s.codec_type === "video") ?? {};
  const needsEncode = v.codec_name !== "h264" || v.pix_fmt !== "yuv420p" || v.color_range === "pc" || issues.some((x) => /fps/.test(x));
  const tmp = file.replace(/\.mp4$/i, "") + ".entrega.tmp.mp4";
  const tags = ["-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"];
  const fps = issues.some((x) => /fps/.test(x)) ? ["-r", "30"] : [];
  // Rango completo → limitado con la conversión correcta (si no, se aplastan los negros y se queman los blancos).
  // y la matriz: si venía en BT.601 (bt470bg/smpte170m, o sin etiqueta en un yuvj de imágenes) se convierte a BT.709.
  const m601 = /bt470bg|smpte170m/.test(v.color_space ?? "") || (!v.color_space || v.color_space === "unknown") && /^yuvj/.test(v.pix_fmt ?? "");
  const full = v.color_range === "pc" || /^yuvj/.test(v.pix_fmt ?? "");
  const vf = `scale=in_range=${full ? "full" : "tv"}:out_range=tv:in_color_matrix=${m601 ? "bt601" : "bt709"}:out_color_matrix=bt709,format=yuv420p,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709`;
  const args = needsEncode
    ? ["-v", "error", "-y", "-i", file, "-map", "0:v:0", "-map", "0:a?", "-vf", vf, ...fps, "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-profile:v", "high", ...tags, "-c:a", "copy", "-movflags", "+faststart", tmp]
    : ["-v", "error", "-y", "-i", file, "-map", "0", "-c", "copy", "-bsf:v", "h264_metadata=video_full_range_flag=0:colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1", "-movflags", "+faststart", tmp];
  const r = spawnSync("ffmpeg", args, { encoding: "utf8", maxBuffer: 1 << 26 });
  if (r.status !== 0 || !fs.existsSync(tmp)) { fs.rmSync(tmp, { force: true }); return { changed: false, fixed: [], issues: [...issues, `ffmpeg: ${(r.stderr || "").trim().split("\n").pop()}`] }; }
  const left = deliveryIssues(tmp);
  if (left.length >= issues.length) { fs.rmSync(tmp, { force: true }); return { changed: false, fixed: [], issues: left }; }
  fs.renameSync(tmp, file);
  return { changed: true, fixed: issues.filter((x) => !left.includes(x)), issues: left };
}
