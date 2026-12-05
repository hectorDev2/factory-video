// textspy.js — mide TODO el texto que una película dibuja en canvas (fillText / strokeText) en coordenadas de pantalla.
// Idea de cth9191/animate (tools/textcheck.mjs, MIT): un revisor que mira hojas de contacto no ve un texto cortado por
// el borde o encimado con otro; medido no se escapa. La fábrica lee review/textos.json y devuelve lo que falle.
//
// Uso (navegador o Node con @napi-rs/canvas / canvas):
//   import { spyText, spyFrame, spyDump } from "./textspy.js";
//   spyText(ctx);                  // una vez, con el contexto 2D del cuadro final (W×H reales)
//   spyFrame(t);                   // al empezar cada fotograma que se muestree (p. ej. 2 por segundo), con su tiempo en s
//   ... dibujar ...
//   spyDump()                      // → [{ t, s, x0, y0, x1, y1 }]; en Node: fs.writeFileSync("review/textos.json", JSON.stringify(spyDump()))
// Solo cuenta el texto del lienzo del cuadro (mismo tamaño), visible (globalAlpha > 0.05) y no vacío. Las transformaciones
// (translate/scale/rotate) se aplican con getTransform(), así que las cajas son las reales en píxeles del video.

const rec = [];
let now = null;
const patched = new WeakSet();

export function spyText(ctx) {
  const proto = Object.getPrototypeOf(ctx);
  if (patched.has(proto)) return;
  patched.add(proto);
  const W = ctx.canvas.width, H = ctx.canvas.height;
  for (const name of ["fillText", "strokeText"]) {
    const orig = proto[name];
    proto[name] = function (str, x, y, maxW) {
      const s = String(str ?? "");
      if (now != null && s.trim() && this.canvas?.width === W && this.canvas?.height === H && (this.globalAlpha ?? 1) > 0.05) {
        try {
          const m = this.measureText(s), w = maxW != null ? Math.min(m.width, maxW) : m.width;
          const al = this.textAlign, x0 = al === "center" ? x - w / 2 : al === "right" || al === "end" ? x - w : x;
          const asc = m.actualBoundingBoxAscent ?? parseFloat(this.font) * 0.8, desc = m.actualBoundingBoxDescent ?? parseFloat(this.font) * 0.2;
          const bl = this.textBaseline, top = bl === "top" || bl === "hanging" ? y : bl === "middle" ? y - (asc + desc) / 2 : bl === "bottom" || bl === "ideographic" ? y - asc - desc : y - asc;
          const T = this.getTransform ? this.getTransform() : { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
          const pts = [[x0, top], [x0 + w, top], [x0, top + asc + desc], [x0 + w, top + asc + desc]].map(([px, py]) => [T.a * px + T.c * py + T.e, T.b * px + T.d * py + T.f]);
          const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
          rec.push({ t: now, s: s.slice(0, 200), x0: Math.round(Math.min(...xs)), y0: Math.round(Math.min(...ys)), x1: Math.round(Math.max(...xs)), y1: Math.round(Math.max(...ys)) });
        } catch {}
      }
      return orig.apply(this, arguments);
    };
  }
}
/** Empieza a medir un fotograma (tiempo en segundos). spyFrame(null) deja de medir. */
export function spyFrame(t) { now = t == null ? null : Math.round(t * 100) / 100; }
export function spyDump() { return rec.slice(); }
if (typeof globalThis !== "undefined") globalThis.textspy = { spyText, spyFrame, spyDump };
