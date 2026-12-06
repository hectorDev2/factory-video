// Decorados históricos del Perú: cada uno es una lista de formas (1920×1080 por defecto) con el suelo en floorY.
// decorado(tipo, { W, H, floorY, hora }) — hora: "dia" | "tarde" | "noche". Para la biblioteca: escenarios.json (constructor "decorado").
import { rrect, poly, smoothPath, ellipse, shade } from "./cartoon.js";

export const TIPOS_DECORADO = ["andenes_inca", "ciudad_inca", "campamento_conquista", "plaza_virreinal", "casona_interior", "pueblo_andino", "calle_republicana", "puerto_callao"];
export const HORAS = ["dia", "tarde", "noche"];

const rnd = (i, seed = 7) => { const x = Math.sin(i * 91.7 + seed * 13.1) * 43758.5; return x - Math.floor(x); };
const CIELO = { dia: ["#8fc7ea", "#e8f4fb"], tarde: ["#f2a36b", "#ffe2b8"], noche: ["#0f1530", "#2b3566"] };

function cadena(W, y0, alto, paso, seed, fill, depth, nieve = false) {   // cordillera: picos suaves
  const pts = [[-40, 1300]]; for (let x = -40, i = 0; x <= W + 80; x += paso, i++) pts.push([x, y0 - alto * (0.35 + 0.65 * rnd(i, seed))]); pts.push([W + 80, 1300]);
  const out = [{ d: smoothPath(pts, true), fill, depth }];
  if (nieve) for (let i = 1; i < pts.length - 1; i++) { const [x, y] = pts[i]; if (y < y0 - alto * 0.78) out.push({ d: poly([[x - paso * 0.22, y + alto * 0.17], [x, y], [x + paso * 0.22, y + alto * 0.17], [x + paso * 0.08, y + alto * 0.1], [x - paso * 0.05, y + alto * 0.14]]), fill: "#f4f8fb", depth: depth + 0.1 }); }
  return out;
}
const piedra = (x, y, w, h, c, depth, seed = 1) => {   // muro de piedra: bloques con juntas
  const out = [{ d: rrect(x, y, w, h, 3), fill: c, stroke: shade(c, -0.55), lw: 3, depth }], fh = 26 + rnd(seed) * 8;
  for (let r = 0; r * fh < h; r++) { const off = (r % 2) * 38; out.push({ d: `M${x},${y + r * fh} H${x + w}`, stroke: shade(c, -0.35), lw: 1.5, depth: depth + 0.01 }); for (let bx = x + off + 70 * rnd(r + seed, 3); bx < x + w; bx += 76 + rnd(r * 7 + bx, 5) * 30) out.push({ d: `M${bx},${y + r * fh} V${Math.min(y + h, y + (r + 1) * fh)}`, stroke: shade(c, -0.35), lw: 1.5, depth: depth + 0.01 }); }
  return out;
};
const trapecio = (cx, yBase, wBase, wTop, h, fill, depth, stroke = "#2b1d2e") => ({ d: poly([[cx - wBase / 2, yBase], [cx - wTop / 2, yBase - h], [cx + wTop / 2, yBase - h], [cx + wBase / 2, yBase]]), fill, stroke, lw: 3, depth });
const ventana = (x, y, w, h, noche, depth, arco = false) => ({ d: arco ? `M${x},${y + h} V${y + w / 2} A${w / 2},${w / 2} 0 0 1 ${x + w},${y + w / 2} V${y + h} Z` : rrect(x, y, w, h, 4), fill: noche ? "#ffd27a" : "#46586e", stroke: "#2b1d2e", lw: 3, depth, lum: !!noche });
const suelo = (W, H, floorY, c, c2 = null, depth = -60) => [{ d: `M-10,${floorY} H${W + 10} V${H + 10} H-10 Z`, fill: c, depth }, { d: `M-10,${floorY} H${W + 10}`, stroke: "#2b1d2e", lw: 4, depth: depth + 0.01 }, ...(c2 ? Array.from({ length: 9 }, (_, i) => ({ d: `M-10,${floorY + 16 + i * ((H - floorY) / 9)} H${W + 10}`, stroke: c2, lw: 2, depth: depth + 0.02 })) : [])];
const adoquines = (W, H, floorY, c) => { const out = suelo(W, H, floorY, c); for (let r = 0; floorY + r * 26 < H; r++) for (let x = (r % 2) * 22; x < W; x += 44) out.push({ d: rrect(x + 2, floorY + 8 + r * 26, 38, 20, 6), fill: shade(c, r % 3 ? 0.06 : -0.06), depth: -59.9 }); return out; };
const balcon = (x, y, w, h, madera, noche, depth) => [   // balcón de cajón limeño: caja cerrada de madera con celosía
  { d: rrect(x, y, w, h, 6), fill: madera, stroke: "#2b1d2e", lw: 3, depth },
  { d: rrect(x - 8, y - 12, w + 16, 16, 4), fill: shade(madera, -0.2), stroke: "#2b1d2e", lw: 3, depth: depth + 0.01 },
  ...[0.2, 0.5, 0.8].map((k) => ({ d: rrect(x + w * k - w * 0.12, y + 14, w * 0.24, h - 28, 4), fill: noche ? "#ffd27a" : "#cfe0ea", stroke: "#2b1d2e", lw: 2, depth: depth + 0.02, lum: !!noche })),
  ...[0.2, 0.5, 0.8].map((k) => ({ d: `M${x + w * k},${y + 14} V${y + h - 14} M${x + w * k - w * 0.12},${y + h / 2} H${x + w * k + w * 0.12}`, stroke: shade(madera, -0.4), lw: 2, depth: depth + 0.03 }))];
const arco = (x, w, yTop, floorY, fill, depth) => ({ d: `M${x},${floorY} V${yTop + w / 2} A${w / 2},${w / 2} 0 0 1 ${x + w},${yTop + w / 2} V${floorY} Z`, fill, stroke: "#2b1d2e", lw: 3, depth });
const techoTeja = (x, y, w, h, c, depth) => ({ d: poly([[x - 14, y + h], [x + w * 0.15, y], [x + w * 0.85, y], [x + w + 14, y + h]]), fill: c, stroke: "#2b1d2e", lw: 3, depth });

function oscurecer(shapes, k) {
  const mix = (c) => (typeof c === "string" && c[0] === "#" ? shade(c, k) : c);
  return shapes.map((s) => (s.lum ? s : { ...s, fill: s.fill && s.fill.type ? { ...s.fill, stops: s.fill.stops.map(([o, c]) => [o, mix(c)]) } : mix(s.fill), stroke: s.stroke }));
}

const BUILD = {
  andenes_inca(W, H, fy, hora) {
    const o = [], noche = hora === "noche";
    o.push({ d: `M-10,-10 H${W + 10} V${fy} H-10 Z`, fill: { type: "linear", x0: 0, y0: 0, x1: 0, y1: fy, stops: [[0, CIELO[hora][0]], [1, CIELO[hora][1]]] }, depth: -100 });
    o.push({ d: ellipse(W * 0.78, 170, 70, 70), fill: noche ? "#f4f1d8" : "#ffd447", stroke: "#2b1d2e", lw: 3, depth: -99, lum: true });
    o.push(...cadena(W, 470, 230, 170, 4, "#7d8fb0", -95, true), ...cadena(W, 560, 170, 140, 9, "#5f7a58", -92));
    for (let t = 0; t < 5; t++) {   // andenes: terrazas en escalera con muro de piedra
      const y = fy - 60 - t * 78, x0 = 60 + t * 70, w = W * 0.62 - t * 40;
      o.push({ d: `M${x0},${y} H${x0 + w} V${y + 78} H${x0} Z`, fill: shade("#6fa05a", -0.05 * t), depth: -85 + t * 0.1 }, ...piedra(x0, y + 22, w, 56, "#a89c8a", -84 + t * 0.1, t + 1));
    }
    o.push(...piedra(W * 0.72, fy - 190, 380, 190, "#a89c8a", -80, 3), trapecio(W * 0.72 + 190, fy, 120, 84, 150, "#3a2a22", -79), techoTeja(W * 0.72 - 20, fy - 330, 420, 150, "#c8a85a", -78));
    o.push(...suelo(W, H, fy, "#b9a98c", "#a8987a"));
    return o;
  },
  ciudad_inca(W, H, fy, hora) {
    const o = [], noche = hora === "noche";
    o.push({ d: `M-10,-10 H${W + 10} V${fy} H-10 Z`, fill: { type: "linear", x0: 0, y0: 0, x1: 0, y1: fy, stops: [[0, CIELO[hora][0]], [1, CIELO[hora][1]]] }, depth: -100 });
    o.push(...cadena(W, 520, 260, 190, 6, "#7d8fb0", -95, true), ...cadena(W, 600, 150, 150, 2, "#5f7a58", -92));
    [[40, 360, 270], [470, 300, 220], [850, 400, 300], [1330, 340, 250]].forEach(([x, w, h], i) => {
      o.push(...piedra(x, fy - h, w, h, i % 2 ? "#a89c8a" : "#9a8e7c", -80 + i * 0.1, i + 1), trapecio(x + w / 2, fy, 100, 66, 140, "#3a2a22", -79 + i * 0.1));
      o.push(trapecio(x + w * 0.2, fy - h * 0.55, 62, 44, 70, ventana(0, 0, 1, 1, noche, 0).fill, -79 + i * 0.1), trapecio(x + w * 0.8, fy - h * 0.55, 62, 44, 70, ventana(0, 0, 1, 1, noche, 0).fill, -79 + i * 0.1));
      o[o.length - 1].lum = o[o.length - 2].lum = noche;
      o.push({ d: poly([[x - 26, fy - h + 8], [x + w / 2, fy - h - 120], [x + w + 26, fy - h + 8]]), fill: "#c8a85a", stroke: "#2b1d2e", lw: 3, depth: -78 + i * 0.1 });
    });
    o.push(...suelo(W, H, fy, "#c2b296", "#b09e80"));
    return o;
  },
  campamento_conquista(W, H, fy, hora) {
    const o = [], noche = hora === "noche";
    o.push({ d: `M-10,-10 H${W + 10} V${fy} H-10 Z`, fill: { type: "linear", x0: 0, y0: 0, x1: 0, y1: fy, stops: [[0, CIELO[hora][0]], [1, CIELO[hora][1]]] }, depth: -100 });
    o.push(...cadena(W, 500, 250, 180, 5, "#8195b5", -95, true), ...cadena(W, 640, 130, 130, 8, "#7a8a58", -92));
    [[160, 330, 260], [760, 380, 290], [1500, 330, 250]].forEach(([x, w, h], i) => {   // carpas de lona con puerta
      o.push({ d: poly([[x, fy], [x + w / 2, fy - h], [x + w, fy]]), fill: i % 2 ? "#e6dcc3" : "#d8ccae", stroke: "#2b1d2e", lw: 3, depth: -80 + i * 0.1 }, { d: poly([[x + w / 2 - 50, fy], [x + w / 2, fy - h * 0.55], [x + w / 2 + 50, fy]]), fill: "#3a2a22", depth: -79.9 + i * 0.1 });
    });
    o.push({ d: rrect(1100, fy - 440, 9, 440, 2), fill: "#5b3a24", stroke: "#2b1d2e", lw: 2, depth: -78 }, { d: poly([[1109, fy - 430], [1300, fy - 400], [1109, fy - 330]]), fill: "#f4efe2", stroke: "#2b1d2e", lw: 3, depth: -78 }, { d: `M1170,${fy - 405} V${fy - 355} M1150,${fy - 385} H1195`, stroke: "#b02a30", lw: 8, depth: -77.9 });
    o.push({ d: ellipse(560, fy + 12, 60, 14), fill: "#2a2020", depth: -70 }, { d: poly([[525, fy + 4], [560, fy - 70], [595, fy + 4]]), fill: "#ff9f1c", stroke: "#2b1d2e", lw: 3, depth: -69, lum: true }, { d: poly([[545, fy + 4], [560, fy - 36], [575, fy + 4]]), fill: "#ffe066", depth: -68.9, lum: true });
    o.push(...suelo(W, H, fy, "#b49a6f", "#a3895f"));
    return o;
  },
  plaza_virreinal(W, H, fy, hora) {
    const o = [], noche = hora === "noche";
    o.push({ d: `M-10,-10 H${W + 10} V${fy} H-10 Z`, fill: { type: "linear", x0: 0, y0: 0, x1: 0, y1: fy, stops: [[0, CIELO[hora][0]], [1, CIELO[hora][1]]] }, depth: -100 });
    o.push(...cadena(W, 420, 150, 200, 3, "#8aa0bd", -96));
    const cx = W / 2;   // catedral: nave central, dos torres con campanario y portada
    o.push({ d: rrect(cx - 330, fy - 330, 660, 330, 4), fill: "#e8d9b0", stroke: "#2b1d2e", lw: 4, depth: -85 });
    for (const k of [-1, 1]) { const tx = cx + k * 260 - 70; o.push({ d: rrect(tx, fy - 560, 140, 560, 4), fill: "#dfcf9f", stroke: "#2b1d2e", lw: 4, depth: -84 }, ventana(tx + 45, fy - 500, 50, 90, noche, -83.9, true), { d: poly([[tx - 8, fy - 560], [tx + 70, fy - 680], [tx + 148, fy - 560]]), fill: "#9a4b3a", stroke: "#2b1d2e", lw: 4, depth: -83.8 }); }
    o.push({ d: rrect(cx - 110, fy - 400, 220, 400, 4), fill: "#cdbb86", stroke: "#2b1d2e", lw: 4, depth: -83 }, arco(cx - 62, 124, fy - 290, fy, "#4a2f22", -82.9), { d: poly([[cx - 110, fy - 400], [cx, fy - 480], [cx + 110, fy - 400]]), fill: "#bda96f", stroke: "#2b1d2e", lw: 4, depth: -82.8 }, ventana(cx - 40, fy - 380, 80, 80, noche, -82.7, true));
    for (const k of [-1, 1]) {   // portales con arcos a los lados y balcón de cajón encima
      const x0 = k < 0 ? 0 : cx + 330, w = k < 0 ? cx - 330 : W - cx - 330;
      o.push({ d: `M${x0},${fy - 250} H${x0 + w} V${fy} H${x0} Z`, fill: "#e4cfa3", stroke: "#2b1d2e", lw: 4, depth: -80 });
      for (let a = 0; a < Math.floor(w / 130); a++) o.push(arco(x0 + 20 + a * 130, 96, fy - 200, fy, "#5a3d2c", -79.9));
      o.push(...balcon(x0 + w * 0.3, fy - 420, 220, 150, "#7a4a2c", noche, -79.8), { d: `M${x0 - 10},${fy - 250} H${x0 + w + 10} V${fy - 420} H${x0 - 10} Z`, fill: "#e4cfa3", stroke: "#2b1d2e", lw: 4, depth: -80.1 });
    }
    o.push(...adoquines(W, H, fy, "#a79d90"));
    return o;
  },
  casona_interior(W, H, fy, hora) {
    const o = [], noche = hora === "noche";
    o.push({ d: `M-10,-10 H${W + 10} V${fy} H-10 Z`, fill: noche ? "#3a3550" : "#e7d6b0", depth: -100 }, { d: `M-10,${fy - 240} H${W + 10} V${fy} H-10 Z`, fill: "#7a4a2c", depth: -99 });   // pared y zócalo de madera
    for (let x = 0; x < W; x += 140) o.push({ d: rrect(x + 12, fy - 220, 116, 190, 6), fill: "#8a5a38", stroke: "#4a2d1a", lw: 3, depth: -98.9 });
    o.push({ d: `M-10,${fy - 245} H${W + 10}`, stroke: "#d4a73a", lw: 6, depth: -98 });
    for (const x of [W * 0.16, W * 0.84]) o.push({ d: `M${x - 90},${fy - 260} V${fy - 560} A90,90 0 0 1 ${x + 90},${fy - 560} V${fy - 260} Z`, fill: noche ? "#1c2340" : "#bfe1f2", stroke: "#4a2d1a", lw: 8, depth: -97 }, { d: `M${x},${fy - 650} V${fy - 260} M${x - 90},${fy - 440} H${x + 90}`, stroke: "#2b1d2e", lw: 5, depth: -96.9 });
    o.push({ d: rrect(W * 0.38, fy - 640, 280, 210, 8), fill: "#b78a4a", stroke: "#4a2d1a", lw: 6, depth: -96 }, { d: rrect(W * 0.38 + 22, fy - 618, 236, 166, 4), fill: "#6f8f6a", depth: -95.9 }, { d: ellipse(W * 0.38 + 140, fy - 560, 38, 46), fill: "#e8c9a0", depth: -95.8 });   // cuadro
    o.push({ d: `M${W / 2},0 V${fy - 800}`, stroke: "#2b1d2e", lw: 4, depth: -90 }, { d: poly([[W / 2 - 100, fy - 700], [W / 2 + 100, fy - 700], [W / 2 + 60, fy - 780], [W / 2 - 60, fy - 780]]), fill: "#d4a73a", stroke: "#2b1d2e", lw: 3, depth: -89 }, ...[-80, -30, 30, 80].map((dx) => ({ d: ellipse(W / 2 + dx, fy - 810, 12, 18), fill: "#ffe9a8", depth: -88.9, lum: true })));
    const sue = suelo(W, H, fy, "#a9794d"); o.push(...sue); for (let r = 0; fy + r * 36 < H; r++) for (let x = (r % 2) * 60; x < W; x += 120) o.push({ d: poly([[x, fy + r * 36 + 18], [x + 60, fy + r * 36], [x + 120, fy + r * 36 + 18], [x + 60, fy + r * 36 + 36]]), fill: (r + x / 120) % 2 ? "#bd8d5c" : "#94653c", depth: -59.9 });
    return o;
  },
  pueblo_andino(W, H, fy, hora) {
    const o = [], noche = hora === "noche";
    o.push({ d: `M-10,-10 H${W + 10} V${fy} H-10 Z`, fill: { type: "linear", x0: 0, y0: 0, x1: 0, y1: fy, stops: [[0, CIELO[hora][0]], [1, CIELO[hora][1]]] }, depth: -100 });
    o.push(...cadena(W, 480, 280, 200, 11, "#7d8fb0", -95, true), ...cadena(W, 640, 170, 150, 12, "#6b8a52", -92));
    [[60, 300, 190], [440, 280, 170], [1290, 320, 200], [1640, 260, 170]].forEach(([x, w, h], i) => {   // casas de adobe con techo de teja
      o.push({ d: rrect(x, fy - h, w, h, 3), fill: "#d4b48a", stroke: "#2b1d2e", lw: 3, depth: -80 + i * 0.1 }, techoTeja(x - 6, fy - h - 90, w + 12, 92, "#b5533c", -79.9 + i * 0.1), ventana(x + w * 0.62, fy - h * 0.72, 56, 70, noche, -79.8, false), { d: rrect(x + w * 0.16, fy - 128, 70, 128, 3), fill: "#5b3a24", stroke: "#2b1d2e", lw: 3, depth: -79.8 });
    });
    o.push({ d: rrect(800, fy - 330, 380, 330, 3), fill: "#efe6d2", stroke: "#2b1d2e", lw: 4, depth: -80 }, techoTeja(780, fy - 420, 420, 92, "#b5533c", -79.9), { d: rrect(1060, fy - 520, 110, 190, 3), fill: "#efe6d2", stroke: "#2b1d2e", lw: 4, depth: -79.8 }, ventana(1090, fy - 480, 50, 74, noche, -79.7, true), arco(900, 140, fy - 250, fy, "#4a2f22", -79.6));
    for (const x of [620, 1230, 1560]) o.push({ d: rrect(x - 7, fy - 210, 14, 210, 3), fill: "#6a4a30", stroke: "#2b1d2e", lw: 2, depth: -76 }, { d: smoothPath([[x - 70, fy - 190], [x - 40, fy - 330], [x, fy - 380], [x + 40, fy - 330], [x + 70, fy - 190]], true), fill: "#4f7a4a", stroke: "#2b1d2e", lw: 3, depth: -75.9 });
    o.push(...suelo(W, H, fy, "#c1a477", "#ae9164"));
    return o;
  },
  calle_republicana(W, H, fy, hora) {
    const o = [], noche = hora === "noche";
    o.push({ d: `M-10,-10 H${W + 10} V${fy} H-10 Z`, fill: { type: "linear", x0: 0, y0: 0, x1: 0, y1: fy, stops: [[0, CIELO[hora][0]], [1, CIELO[hora][1]]] }, depth: -100 });
    const cols = ["#e8c98a", "#9cc4b4", "#e5a99a", "#c3b2d8", "#f0dca0"];
    let x = -30; for (let i = 0; x < W; i++) { const w = 330 + rnd(i) * 60, h = 520 + rnd(i + 5) * 120, c = cols[i % cols.length];
      o.push({ d: rrect(x, fy - h, w, h, 3), fill: c, stroke: "#2b1d2e", lw: 4, depth: -80 + i * 0.01 }, { d: `M${x},${fy - h + 60} H${x + w}`, stroke: shade(c, -0.3), lw: 8, depth: -79.9 });
      o.push(...balcon(x + w * 0.1, fy - h + 130, w * 0.8, 120, "#7a4a2c", noche, -79.8));
      o.push({ d: rrect(x + w * 0.1, fy - 250, 90, 250, 3), fill: "#4a2f22", stroke: "#2b1d2e", lw: 3, depth: -79.8 }, ventana(x + w * 0.5, fy - 220, 60, 130, noche, -79.8), ventana(x + w * 0.74, fy - 220, 60, 130, noche, -79.8));
      x += w; }
    for (const lx of [380, 1080, 1700]) o.push({ d: rrect(lx - 5, fy - 340, 10, 340, 2), fill: "#2b2b36", depth: -70 }, { d: rrect(lx - 24, fy - 400, 48, 70, 8), fill: noche ? "#ffe9a8" : "#d8e6ef", stroke: "#2b1d2e", lw: 3, depth: -69.9, lum: noche }, { d: poly([[lx - 30, fy - 400], [lx, fy - 436], [lx + 30, fy - 400]]), fill: "#2b2b36", depth: -69.8 });
    o.push(...adoquines(W, H, fy, "#9a9186"));
    return o;
  },
  puerto_callao(W, H, fy, hora) {
    const o = [], noche = hora === "noche", mar = fy - 250;
    o.push({ d: `M-10,-10 H${W + 10} V${mar} H-10 Z`, fill: { type: "linear", x0: 0, y0: 0, x1: 0, y1: mar, stops: [[0, CIELO[hora][0]], [1, CIELO[hora][1]]] }, depth: -100 });
    o.push({ d: `M-10,${mar} H${W + 10} V${fy} H-10 Z`, fill: noche ? "#12304a" : "#3f8fb5", depth: -95 });
    for (let i = 0; i < 18; i++) o.push({ d: `M${(i * 137) % W},${mar + 20 + ((i * 53) % 210)} q30,-12 60,0`, stroke: noche ? "#2b5b80" : "#8cc5e0", lw: 4, depth: -94.9 });
    [[360, 0.9], [1100, 1.2], [1620, 0.7]].forEach(([bx, s], i) => {   // barcos de vela
      o.push({ d: poly([[bx - 170 * s, mar + 60], [bx + 190 * s, mar + 60], [bx + 130 * s, mar + 120 * s + 30], [bx - 120 * s, mar + 120 * s + 30]]), fill: "#6a4a30", stroke: "#2b1d2e", lw: 3, depth: -90 + i * 0.1 }, { d: rrect(bx - 5, mar - 280 * s, 10, 340 * s, 2), fill: "#4a3320", depth: -89.9 + i * 0.1 });
      for (const [dy, w] of [[200, 130], [90, 100]]) o.push({ d: poly([[bx - 6, mar - dy * s * 1.2], [bx + w * s, mar - (dy - 40) * s], [bx + (w - 20) * s, mar + 20 - (dy - 90) * s], [bx - 6, mar + 10 - (dy - 90) * s]]), fill: "#f1ead7", stroke: "#2b1d2e", lw: 3, depth: -89.8 + i * 0.1 });
    });
    o.push({ d: `M-10,${fy - 40} H${W + 10} V${fy} H-10 Z`, fill: "#7a5a3c", stroke: "#2b1d2e", lw: 3, depth: -80 });
    for (let x = 30; x < W; x += 150) o.push({ d: rrect(x, fy - 100, 22, 70, 2), fill: "#4a3320", depth: -79.9 });
    for (const [cx, s] of [[300, 1], [1400, 1.2]]) o.push({ d: rrect(cx, fy - 40 - 70 * s, 90 * s, 70 * s, 4), fill: "#b88a4a", stroke: "#2b1d2e", lw: 3, depth: -70 }, { d: `M${cx},${fy - 40 - 35 * s} H${cx + 90 * s} M${cx + 45 * s},${fy - 40 - 70 * s} V${fy - 40}`, stroke: "#6a4a2a", lw: 3, depth: -69.9 });
    o.push(...suelo(W, H, fy, "#8d7d68", "#7a6a56"));
    return o;
  },
};

export function decorado(tipo, { W = 1920, H = 1080, floorY = 900, hora = "dia" } = {}) {
  if (!BUILD[tipo]) throw new Error(`decorado desconocido: ${tipo} (hay: ${TIPOS_DECORADO.join(", ")})`);
  if (!HORAS.includes(hora)) throw new Error(`hora desconocida: ${hora} (dia, tarde, noche)`);
  const s = BUILD[tipo](W, H, floorY, hora);
  return hora === "noche" ? oscurecer(s, -0.5) : hora === "tarde" ? oscurecer(s, -0.08) : s;
}
