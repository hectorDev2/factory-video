// Escenas de 8 s a partir de imágenes fijas (0 créditos): movimiento de cámara, niebla que se desplaza y farol que titila.
//   node flow-fijas.mjs escenas.json
// escenas.json: [{ "imagen": "a.jpg", "salida": "clip-01.mp4", "camara": [[seg, zoom, x, y], …], "paso": 0 }]
//   x, y = punto de la imagen que queda al centro (0–1); entre puntos se interpola suave. paso = píxeles de balanceo al caminar.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DUR = 8, FPS = 24;
const spec = process.argv[2];
if (!spec) { console.error("Uso: node flow-fijas.mjs escenas.json"); process.exit(1); }
const base = path.dirname(path.resolve(spec));

// niebla: ruido muy suave que se repite sin costura en horizontal
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fijas-")), niebla = path.join(tmp, "niebla.png");
execFileSync("python3", ["-c", `
import sys, random
from PIL import Image, ImageFilter
random.seed(7)
n = Image.new("L", (18, 16)); n.putdata([random.randint(0, 255) for _ in range(18 * 16)])
t = Image.new("L", (54, 16))
for i in range(3): t.paste(n, (i * 18, 0))
t = t.resize((3240, 960), Image.BICUBIC).filter(ImageFilter.GaussianBlur(40)).crop((1080, 0, 2160, 960))
a = Image.new("L", (1080, 960)); a.putdata([int(max(0, v - 90) * 0.42 * max(0, 1 - abs((i // 1080) - 480) / 480)) for i, v in enumerate(t.getdata())])
f = Image.new("RGBA", (1080, 960), (170, 190, 215, 0)); f.putalpha(a)
w = Image.new("RGBA", (2160, 960)); w.paste(f, (0, 0)); w.paste(f, (1080, 0)); w.save(sys.argv[1])
`, niebla]);

/** Expresión de ffmpeg que interpola suave (smoothstep) entre los puntos [t, valor]. */
function curva(puntos) {
  const t = `(on/${FPS})`;
  let e = String(puntos.at(-1)[1]);
  for (let i = puntos.length - 2; i >= 0; i--) {
    const [a, va] = puntos[i], [b, vb] = puntos[i + 1];
    const u = `clip((${t}-${a})/${b - a},0,1)`;
    e = `if(lt(${t},${b}),${va}+(${vb - va})*(${u}*${u}*(3-2*${u})),${e})`;
  }
  return e;
}

for (const s of JSON.parse(fs.readFileSync(spec, "utf8"))) {
  const salida = path.resolve(base, s.salida), col = (k) => curva(s.camara.map((p) => [p[0], p[k]]));
  const paso = s.paso ?? 0;
  const z = col(1), x = `clip(iw*(${col(2)})-iw/zoom/2,0,iw-iw/zoom)`, y = `clip(ih*(${col(3)})-ih/zoom/2+${paso}*abs(sin(PI*on/${FPS}*1.7)),0,ih-ih/zoom)`;
  const filtro = `[0:v]scale=2160:3840:force_original_aspect_ratio=increase,crop=2160:3840,zoompan=z='${z}':x='${x}':y='${y}':d=${DUR * FPS}:s=1080x1920:fps=${FPS}[c];` +
    `[1:v]format=rgba[n];[c][n]overlay=x='-mod(t*28,1080)':y=620:shortest=1,` +
    `eq=brightness='0.012*sin(t*9)*sin(t*3.7)':eval=frame,scale=out_range=tv,format=yuv420p[v]`;
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", path.resolve(base, s.imagen), "-loop", "1", "-framerate", String(FPS), "-i", niebla,
    "-filter_complex", filtro, "-map", "[v]", "-t", String(DUR), "-c:v", "libx264", "-crf", "18", "-preset", "medium", salida], { stdio: "inherit" });
  console.log(salida);
}
fs.rmSync(tmp, { recursive: true, force: true });
