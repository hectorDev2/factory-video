// Objetos de la biblioteca que no son mesa ni silla:
//  · de MANO (se llevan): lanza, baston, antorcha, estandarte, paraguas, quipu → objetoMano(tipo, { gx, gy, H, ang, t, color })
//  · PIEZAS de suelo: duho (asiento inca), brasero, baul, aribalo (vasija inca)   → pieza(tipo, { x, floorY, H, color, t })
// H = altura del personaje en px (todo se escala con ella). El punto de agarre (gx, gy) es el centro de la mano; ang = inclinación en grados.
import { poly, smoothPath, rrect, ellipse, shade } from "./cartoon.js";

export const TIPOS_MANO = ["lanza", "baston", "antorcha", "estandarte", "paraguas", "quipu"];
export const TIPOS_PIEZA = ["duho", "brasero", "baul", "aribalo"];
const INK = "#2b1d2e";

export function objetoMano(tipo, { gx, gy, H, ang = 0, t = 0, color }) {
  const a = (ang * Math.PI) / 180, P = (u, v) => [gx + (u * Math.cos(a) + v * Math.sin(a)) * H, gy + (-v * Math.cos(a) + u * Math.sin(a)) * H];   // u a la derecha, v hacia arriba
  const pl = (pts) => poly(pts.map(([u, v]) => P(u, v))), out = [], D0 = 8.6;
  const add = (d, fill, dep, ex = {}) => out.push({ d, fill, stroke: INK, lw: 2.6, depth: D0 + dep, ...ex });
  const eje = (v0, v1, w, c) => add(pl([[-w, v0], [w, v0], [w, v1], [-w, v1]]), c, 0);
  switch (tipo) {
    case "lanza": {
      const c = color ?? "#7a5a3a"; eje(-0.36, 0.98, 0.0075, c);
      add(pl([[0, 1.2], [0.028, 1.07], [0.02, 0.98], [-0.02, 0.98], [-0.028, 1.07]]), "#c9a15a", 0.1);
      out.push({ d: `M${P(0, 0.95)} L${P(0.02, 0.8)} M${P(0, 0.95)} L${P(-0.02, 0.84)}`, stroke: "#c0392b", lw: 5, depth: D0 + 0.1 });
      break;
    }
    case "baston": { const c = color ?? "#6b4a2e"; eje(-0.5, 0.4, 0.008, c); add(ellipse(...P(0, 0.42), 0.014 * H, 0.014 * H), shade(c, 0.2), 0.1); break; }
    case "antorcha": {
      eje(-0.2, 0.3, 0.0085, color ?? "#6b4a2e"); const fl = 1 + 0.12 * Math.sin(t * 14) + 0.06 * Math.sin(t * 23), s = 0.075 * fl;
      add(pl([[-0.018, 0.3], [0.018, 0.3], [0.03, 0.34], [-0.03, 0.34]]), "#3a2a22", 0.1);
      add(`M${P(-0.03, 0.34)} Q${P(-0.045, 0.34 + s * 0.8)} ${P(0, 0.34 + s * 2.1)} Q${P(0.045, 0.34 + s * 0.8)} ${P(0.03, 0.34)} Z`, "#ff9f1c", 0.2, { lum: true });
      add(`M${P(-0.016, 0.345)} Q${P(-0.022, 0.34 + s * 0.7)} ${P(0, 0.34 + s * 1.4)} Q${P(0.022, 0.34 + s * 0.7)} ${P(0.016, 0.345)} Z`, "#ffe066", 0.3, { lum: true, lw: 0 });
      break;
    }
    case "estandarte": {
      eje(-0.4, 1.12, 0.007, "#5b3a24"); const c = color ?? "#b02a30", top = 1.08, h = 0.3, w = 0.34, pts = [];
      for (let i = 0; i <= 8; i++) { const k = i / 8; pts.push([0.01 + k * w, top - 0.02 * Math.sin(t * 5 + k * 5) * k]); }
      for (let i = 8; i >= 0; i--) { const k = i / 8; pts.push([0.01 + k * w, top - h - 0.03 * Math.sin(t * 5 + k * 5 + 1) * k]); }
      add(smoothPath(pts.map(([u, v]) => P(u, v)), true), c, 0);
      add(ellipse(...P(0.17, top - 0.15 + 0.005 * Math.sin(t * 5 + 2)), 0.05 * H, 0.05 * H), "#f2c14e", 0.1);
      break;
    }
    case "paraguas": {
      const c = color ?? "#2f4f8f"; eje(-0.28, 0.84, 0.006, "#3a2a22"); const n = 6, R0 = 0.3, ptsTop = [];
      for (let i = 0; i <= 24; i++) { const th = Math.PI * (i / 24); ptsTop.push([R0 * Math.cos(Math.PI - th) * -1, 0.84 + R0 * 0.845 * Math.sin(th)]); }
      const edge = []; for (let i = 0; i <= n; i++) { const u = -R0 + (2 * R0 * i) / n; edge.push([u, 0.84 - (i % 1 === 0 ? 0 : 0)]); }
      add(`M${P(-R0, 0.84)} Q${P(-R0, 0.84 + R0 * 0.75)} ${P(0, 0.84 + R0 * 0.75)} Q${P(R0, 0.84 + R0 * 0.75)} ${P(R0, 0.84)} ` + Array.from({ length: n }, (_, i) => `Q${P(R0 - (2 * R0 * (i + 0.84)) / n, 0.47)} ${P(R0 - (2 * R0 * (i + 1)) / n, 0.84)}`).join(" ") + " Z", c, 0.1);
      out.push({ d: [-0.66, -0.33, 0, 0.33, 0.66].map((k) => `M${P(0, 0.84 + R0 * 0.72)} L${P(k * R0, 0.84)}`).join(" "), stroke: shade(c, -0.4), lw: 2, depth: D0 + 0.2 });
      break;
    }
    case "quipu": {
      const cols = ["#c0392b", "#e0b43a", "#2f8f83", "#f1ead7", "#2f4f8f", "#c0392b", "#e0b43a", "#f1ead7"];
      out.push({ d: `M${P(-0.1, 0.01)} L${P(0.1, 0.01)}`, stroke: INK, lw: 9, depth: D0 }, { d: `M${P(-0.1, 0.01)} L${P(0.1, 0.01)}`, stroke: color ?? "#d8c9a0", lw: 5.5, depth: D0 + 0.05 });
      cols.forEach((c, i) => { const u = -0.09 + i * 0.026, len = 0.14 + 0.09 * ((i * 7) % 5) / 4, sw = 0.006 * Math.sin(t * 2 + i); out.push({ d: `M${P(u, 0.01)} L${P(u + sw, 0.01 - len)}`, stroke: INK, lw: 4.4, depth: D0 }, { d: `M${P(u, 0.01)} L${P(u + sw, 0.01 - len)}`, stroke: c, lw: 2.6, depth: D0 + 0.05 }); for (const k of [0.35, 0.6, 0.85].slice(0, 1 + (i % 3))) add(ellipse(...P(u + sw * k, 0.01 - len * k), 0.007 * H, 0.007 * H), c, 0.1, { lw: 1.6 }); });
      break;
    }
    default: throw new Error(`objeto de mano desconocido: ${tipo} (hay: ${TIPOS_MANO.join(", ")})`);
  }
  return out;
}

export function pieza(tipo, { x, floorY, H, color, t = 0 }) {
  const out = [], u = H / 520, add = (d, fill, dep = 0, ex = {}) => out.push({ d, fill, stroke: INK, lw: 3, depth: -0.5 + dep, ...ex });
  switch (tipo) {
    case "duho": { const c = color ?? "#7a5a3a", w = 150 * u, h = 62 * u;   // asiento inca de una pieza, tallado, con lomo curvo
      add(`M${x - w / 2},${floorY - h * 0.55} Q${x},${floorY - h * 0.2} ${x + w / 2},${floorY - h * 0.55} L${x + w / 2},${floorY - h * 0.8} Q${x},${floorY - h * 0.45} ${x - w / 2},${floorY - h * 0.8} Z`, shade(c, 0.1), 0.1);
      add(rrect(x - w * 0.42, floorY - h * 0.62, w * 0.18, h * 0.62, 4), c); add(rrect(x + w * 0.24, floorY - h * 0.62, w * 0.18, h * 0.62, 4), c);
      add(`M${x - w / 2},${floorY - h * 0.8} Q${x},${floorY - h * 0.45} ${x + w / 2},${floorY - h * 0.8} L${x + w / 2},${floorY - h} Q${x},${floorY - h * 0.65} ${x - w / 2},${floorY - h} Z`, c, 0.2);
      out.push({ d: `M${x - w * 0.4},${floorY - h * 0.84} Q${x},${floorY - h * 0.56} ${x + w * 0.4},${floorY - h * 0.84}`, stroke: "#f2c14e", lw: 3, depth: 0 }); break; }
    case "brasero": { const c = color ?? "#4a4a55", w = 110 * u, h = 90 * u, fl = 1 + 0.1 * Math.sin(t * 13);
      add(poly([[x - w * 0.2, floorY], [x - w * 0.12, floorY - h * 0.45], [x + w * 0.12, floorY - h * 0.45], [x + w * 0.2, floorY]]), c);
      add(`M${x - w / 2},${floorY - h * 0.55} Q${x},${floorY - h * 0.2} ${x + w / 2},${floorY - h * 0.55} Z`, shade(c, 0.1), 0.1);
      add(`M${x - w * 0.34},${floorY - h * 0.55} Q${x - w * 0.4},${floorY - h * (0.8 * fl)} ${x},${floorY - h * (1.15 * fl)} Q${x + w * 0.4},${floorY - h * (0.8 * fl)} ${x + w * 0.34},${floorY - h * 0.55} Z`, "#ff9f1c", 0.2, { lum: true });
      add(`M${x - w * 0.16},${floorY - h * 0.56} Q${x - w * 0.2},${floorY - h * 0.75} ${x},${floorY - h * 0.92 * fl} Q${x + w * 0.2},${floorY - h * 0.75} ${x + w * 0.16},${floorY - h * 0.56} Z`, "#ffe066", 0.3, { lum: true, lw: 0 }); break; }
    case "baul": { const c = color ?? "#6b3a22", w = 190 * u, h = 110 * u;
      add(rrect(x - w / 2, floorY - h * 0.68, w, h * 0.68, 6), c); add(`M${x - w / 2},${floorY - h * 0.68} Q${x - w / 2},${floorY - h} ${x},${floorY - h} Q${x + w / 2},${floorY - h} ${x + w / 2},${floorY - h * 0.68} Z`, shade(c, 0.08), 0.1);
      for (const k of [-0.32, 0.32]) out.push({ d: `M${x + k * w},${floorY - h * 0.99} V${floorY}`, stroke: "#c9a15a", lw: 7, depth: 0.2 }); add(rrect(x - 11 * u, floorY - h * 0.74, 22 * u, 24 * u, 3), "#e0b43a", 0.3); break; }
    case "aribalo": { const c = color ?? "#b5532f", w = 100 * u, h = 150 * u;   // vasija inca de cuello largo, base puntiaguda sobre un soporte de piedra
      add(ellipse(x, floorY - 8 * u, w * 0.5, 12 * u), "#8a7e6a"); add(`M${x - w * 0.12},${floorY - 14 * u} Q${x - w * 0.55},${floorY - h * 0.45} ${x - w * 0.3},${floorY - h * 0.78} L${x - w * 0.14},${floorY - h * 0.9} L${x - w * 0.2},${floorY - h} L${x + w * 0.2},${floorY - h} L${x + w * 0.14},${floorY - h * 0.9} L${x + w * 0.3},${floorY - h * 0.78} Q${x + w * 0.55},${floorY - h * 0.45} ${x + w * 0.12},${floorY - 14 * u} Z`, c, 0.1);
      out.push({ d: `M${x - w * 0.42},${floorY - h * 0.5} L${x + w * 0.42},${floorY - h * 0.5} M${x - w * 0.36},${floorY - h * 0.38} L${x + w * 0.36},${floorY - h * 0.38}`, stroke: "#f1ead7", lw: 5, depth: 0.2, clip: `M${x - w * 0.55},${floorY - h} h${w * 1.1} v${h} h${-w * 1.1} Z` }); break; }
    default: throw new Error(`pieza desconocida: ${tipo} (hay: ${TIPOS_PIEZA.join(", ")})`);
  }
  return out;
}
