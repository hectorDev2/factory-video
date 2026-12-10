// Monta en un video vertical 1080×1920 los clips que Flow entregó (normalmente 16:9), en el orden dado.
// Cada clip se encaja entero sobre una copia suya desenfocada (no se recorta nada) y se mantiene su audio.
// Cierre opcional: un cuadro de un clip, ampliado, con un texto encima (que Flow no debe generar: lo deforma).
//   node flow-montar.mjs salida.mp4 clip1.mp4 clip2.mp4 … [--cierre clipN.mp4@3.5:640,216] [--texto "DOUBT BUILDS CHAMPIONS."] [--seg 2]
// --cierre archivo@segundo:x,y  → cuadro de ese clip, ampliado alrededor del punto (x,y) del cuadro original.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const W = 1080, H = 1920, FPS = 30;
const sh = (cmd, args) => execFileSync(cmd, args, { stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 28 }).toString();

export function dur(file) { return Number(sh("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).trim()); }
export function tieneAudio(file) { return sh("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", file]).trim() !== ""; }

/** Texto de cierre → PNG transparente 1080×1920 (con el Chrome de HyperFrames, como diagnostico.mjs). */
async function pngTexto(texto, out) {
  const { chromium } = await import("playwright");
  const { navegador } = await import("./tools/cartoon/diagnostico.mjs");
  const exe = navegador();
  const b = await chromium.launch(exe ? { executablePath: exe } : {});
  const p = await b.newPage({ viewport: { width: W, height: H } });
  const esc = texto.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  await p.setContent(`<html><body style="margin:0;background:transparent"><div style="position:absolute;left:60px;right:60px;top:1180px;text-align:center;font:900 112px/1.05 'Arial Black',Impact,sans-serif;color:#fff;letter-spacing:2px;text-shadow:0 6px 0 #000,0 0 40px rgba(0,0,0,.9),0 0 8px rgba(0,0,0,.9)">${esc.replace(/ (?=[^ ]*$)/, "<br>")}</div></body></html>`);
  await p.screenshot({ path: out, omitBackground: true });
  await b.close();
}

export async function montar({ salida, clips, cierre, texto, seg = 2 }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "flow-montar-"));
  const args = ["-v", "error", "-y"];
  clips.forEach((c) => args.push("-i", c));
  const f = [];
  clips.forEach((c, i) => {
    f.push(`[${i}:v]split[a${i}][b${i}]`,
      `[a${i}]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},gblur=sigma=45,eq=brightness=-0.18[bg${i}]`,
      `[b${i}]scale=${W}:-2[fg${i}]`,
      `[bg${i}][fg${i}]overlay=(W-w)/2:(H-h)/2,fps=${FPS},setsar=1,format=yuv420p[v${i}]`);
    f.push(tieneAudio(c) ? `[${i}:a]aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=0.04,afade=t=out:st=${Math.max(0, dur(c) - 0.04).toFixed(3)}:d=0.04[au${i}]`
                         : `anullsrc=r=48000:cl=stereo,atrim=duration=${dur(c).toFixed(3)}[au${i}]`);
  });
  let n = clips.length;
  const order = clips.map((_, i) => `[v${i}][au${i}]`);
  if (cierre) {
    const [, file, t, x, y] = /^(.+)@([\d.]+)(?::(\d+),(\d+))?$/.exec(cierre) ?? [];
    if (!file) throw new Error("--cierre: usa archivo@segundo o archivo@segundo:x,y");
    const frame = path.join(tmp, "cierre.png");
    sh("ffmpeg", ["-v", "error", "-y", "-ss", t, "-i", file, "-frames:v", "1", frame]);
    const [fw, fh] = sh("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", frame]).trim().split("x").map(Number);
    const cw = Math.round(fh * 9 / 16), cx = Math.max(0, Math.min(fw - cw, (x ? Number(x) : fw / 2) - cw / 2));
    const cuadros = Math.round(seg * FPS);
    const png = path.join(tmp, "texto.png");
    if (texto) await pngTexto(texto, png);
    args.push("-i", frame); // un solo cuadro: zoompan crea él mismo los `cuadros` de salida
    const idx = clips.length; let extra = "";
    if (texto) { args.push("-loop", "1", "-t", String(seg), "-i", png); extra = `[${idx + 1}:v]format=rgba,fade=t=in:st=0.3:d=0.4:alpha=1[tx];`; }
    f.push(`${extra}[${idx}:v]crop=${cw}:${fh}:${Math.round(cx)}:0,scale=${W * 2}:${H * 2},zoompan=z='1+0.08*on/${cuadros}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${cuadros}:s=${W}x${H}:fps=${FPS},eq=brightness=-0.08,setsar=1,format=yuv420p[cz]`);
    f.push(texto ? `[cz][tx]overlay=0:0,format=yuv420p[vc]` : `[cz]null[vc]`);
    f.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${seg}[auc]`);
    order.push(`[vc][auc]`); n++;
  }
  f.push(`${order.join("")}concat=n=${n}:v=1:a=1[vo][ao]`);
  const total = clips.reduce((s, c) => s + dur(c), 0) + (cierre ? seg : 0);
  f.push(`[vo]fade=t=out:st=${(total - 0.35).toFixed(2)}:d=0.35[vf]`, `[ao]afade=t=out:st=${(total - 0.35).toFixed(2)}:d=0.35[af]`);
  args.push("-filter_complex", f.join(";"), "-map", "[vf]", "-map", "[af]", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-r", String(FPS), "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", salida);
  fs.mkdirSync(path.dirname(path.resolve(salida)), { recursive: true });
  sh("ffmpeg", args);
  fs.rmSync(tmp, { recursive: true, force: true });
  return { salida, segundos: dur(salida) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const a = process.argv.slice(2), opt = {}, pos = [];
  for (let i = 0; i < a.length; i++) a[i].startsWith("--") ? (opt[a[i].slice(2)] = a[++i]) : pos.push(a[i]);
  if (pos.length < 2) { console.error("uso: node flow-montar.mjs salida.mp4 clip1.mp4 clip2.mp4 … [--cierre clip.mp4@3.5:640,216] [--texto \"…\"] [--seg 2]"); process.exit(1); }
  const [salida, ...clips] = pos;
  const r = await montar({ salida, clips, cierre: opt.cierre, texto: opt.texto, seg: opt.seg ? Number(opt.seg) : 2 });
  console.log(`${r.salida} · ${r.segundos.toFixed(1)} s`);
}
