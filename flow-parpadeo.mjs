// Parpadeo en primera persona: dos párpados negros se cierran y abren en los segundos indicados (transición sin animar nada).
// El audio se copia tal cual.   node flow-parpadeo.mjs entrada.mp4 salida.mp4 2.5,8,16
import { execFileSync } from "node:child_process";

const [entrada, salida, lista] = process.argv.slice(2);
const tiempos = String(lista ?? "").split(",").map(Number).filter((t) => t > 0);
if (!entrada || !salida || !tiempos.length) { console.error("Uso: node flow-parpadeo.mjs entrada.mp4 salida.mp4 2.5,8,16"); process.exit(1); }

const [w, h] = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", entrada]).toString().trim().split(",").map(Number);
const media = Math.ceil(h / 2);
// 0 = ojos abiertos, 1 = cerrados; cada parpadeo dura 0,36 s y se queda cerrado un instante en el centro
const p = tiempos.map((t) => `clip(1.3*(1-abs(t-${t})/0.18),0,1)`).join("+");
const filtro = `color=black:s=${w}x${media}[a];color=black:s=${w}x${media}[b];` +
  `[0:v][a]overlay=x=0:y='-${media}+${media}*(${p})':shortest=1[v1];[v1][b]overlay=x=0:y='${h}-${media}*(${p})':shortest=1,format=yuv420p[v]`;
execFileSync("ffmpeg", ["-v", "error", "-y", "-i", entrada, "-filter_complex", filtro, "-map", "[v]", "-map", "0:a?", "-c:v", "libx264", "-crf", "18", "-preset", "medium", "-c:a", "copy", "-movflags", "+faststart", salida], { stdio: "inherit" });
console.log(salida);
