// Collage de papel en movimiento SIN créditos: cada imagen fija se mueve como animación «stop motion» (12 imágenes por segundo,
// pequeños temblores de papel, grano) con una cámara que viaja entre puntos.
//   node flow-collage.mjs escenas.json
// escenas.json: [{ "imagen": "a.jpg", "salida": "clip-01.mp4", "dur": 8, "camara": [[seg, zoom, x, y], …] }]
//   x, y = punto de la imagen que queda al centro (0–1); entre puntos se interpola suave.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const FPS = 24, SALTO = 2;   // se redibuja cada 2 fotogramas = 12 imágenes/s: el aire de papel recortado
const spec = process.argv[2];
if (!spec) { console.error("Uso: node flow-collage.mjs escenas.json"); process.exit(1); }
const base = path.dirname(path.resolve(spec));
const tt = `(floor(on/${SALTO})*${SALTO}/${FPS})`;
function curva(puntos) {
  let e = String(puntos.at(-1)[1]);
  for (let i = puntos.length - 2; i >= 0; i--) {
    const [a, va] = puntos[i], [b, vb] = puntos[i + 1];
    const u = `clip((${tt}-${a})/${b - a},0,1)`;
    e = `if(lt(${tt},${b}),${va}+(${vb - va})*(${u}*${u}*(3-2*${u})),${e})`;
  }
  return e;
}
for (const s of JSON.parse(fs.readFileSync(spec, "utf8"))) {
  const dur = s.dur ?? 8, col = (k) => curva(s.camara.map((p) => [p[0], p[k]]));
  const k = `floor(on/${SALTO})`;   // temblor distinto en cada imagen redibujada (determinista)
  const z = `(${col(1)})*(1+0.0025*sin(${k}*7.31))`;
  const x = `clip(iw*(${col(2)})-iw/zoom/2+2.2*sin(${k}*12.9898),0,iw-iw/zoom)`, y = `clip(ih*(${col(3)})-ih/zoom/2+2.2*sin(${k}*78.233),0,ih-ih/zoom)`;
  const filtro = `[0:v]scale=1620:2880:force_original_aspect_ratio=increase,crop=1620:2880,zoompan=z='${z}':x='${x}':y='${y}':d=${dur * FPS}:s=1080x1920:fps=${FPS},noise=alls=9:allf=t,format=yuv420p[v]`;
  const salida = path.resolve(base, s.salida);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", path.resolve(base, s.imagen), "-filter_complex", filtro, "-map", "[v]", "-t", String(dur), "-c:v", "libx264", "-crf", "18", "-preset", "medium", salida], { stdio: "inherit" });
  console.log(salida);
}
