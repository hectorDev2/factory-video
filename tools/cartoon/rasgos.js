// Rasgos del personaje: peinados, vello facial y accesorios (sombreros, tocados, prendas sueltas). Los usa cartoon.js.
// Todo se ancla a la cabeza (hx, hy, R) o a los hombros/cuello del esqueleto, así que se mueve con el personaje.
// Los colores salen del propio accesorio ({ tipo, color }) o de un valor por defecto.
import { ellipse, smoothPath, poly, rrect, shade } from "./cartoon.js";

export const PELOS_NUEVOS = ["trenzas", "partido", "mono_bajo", "cola_alta", "paje", "tupe", "peluca", "rapado"];
export const VELLOS = ["bigote", "perilla", "patillas", "barba", "candado", "patillas_bigote", "barba_bigote"];
export const ACC_NUEVOS = ["llauto", "mascaipacha", "plumas", "orejeras", "chullo", "montera", "sombrero_ala", "jipijapa", "sombrero_copa", "bombin",
  "tricornio", "bicornio", "morrion", "kepi", "boina", "peineta", "manto", "capucha", "poncho", "capa", "chal", "gorguera", "cruz"];

/** Peinados nuevos: devuelve las trazas de detrás y de delante de la cabeza (null si el estilo no es de aquí). */
export function peloExtra(style, { x, y }, R, side, view) {
  const back = [], front = [], P = (pts, c = true) => smoothPath(pts.map(([a, b]) => [x + a * R, y + b * R]), c), E = (a, b, rx, ry, rot = 0) => ellipse(x + a * R, y + b * R, rx * R, ry * R, rot);
  const gorro = () => P([[-1.02, -0.05], [-0.9, -0.75], [-0.2 + side * 0.2, -1.12], [0.7, -0.85], [1.02, -0.15], [0.55, -0.5], [-0.1, -0.62], [-0.7, -0.35]]);
  switch (style) {
    case "trenzas": {
      front.push(gorro());
      const kx = view === "perfil" ? [-0.7] : view === "espalda" ? [-0.45, 0.45] : [-1.0, 1.0];
      for (const k of kx) for (let i = 0; i < 6; i++) back.push(E(k + (i % 2 ? 0.05 : -0.05), 0.55 + i * 0.32, 0.2, 0.2));
      break;
    }
    case "partido":
      back.push(P([[-1.15, 1.2], [-1.2, -0.5], [0, -1.2], [1.2, -0.5], [1.15, 1.2], [0.6, 1.0], [-0.6, 1.0]]));
      front.push(P([[-1.05, 0.5], [-0.95, -0.8], [0, -1.15], [0.95, -0.8], [1.05, 0.5], [0.7, -0.2], [0, -0.72], [-0.7, -0.2]]));
      break;
    case "mono_bajo":
      front.push(gorro());
      if (view === "frente") back.push(E(0, -1.15, 0.4, 0.32));
      else if (view === "espalda") front.push(E(0, 0.1, 0.45, 0.4));
      else back.push(E(-1.0, view === "perfil" ? 0.35 : -0.35, 0.38, 0.34));
      break;
    case "cola_alta":
      front.push(gorro());
      back.push(P([[-0.6, -1.0], [-1.5, -1.2], [-1.8, -0.2], [-1.55, 0.8], [-1.25, 0.0], [-1.0, -0.7]]));
      break;
    case "paje":
      front.push(P([[-1.08, 0.45], [-1.0, -0.8], [0, -1.18], [1.0, -0.8], [1.08, 0.45], [0.85, 0.3], [0.8, -0.3], [0, -0.38], [-0.8, -0.3], [-0.85, 0.3]]));
      break;
    case "tupe":
      front.push(P([[-1.0, -0.05], [-0.95, -0.8], [-0.2, -1.35], [0.7, -1.3], [1.05, -0.4], [1.0, -0.1], [0.55, -0.5], [-0.1, -0.6], [-0.7, -0.35]]));
      break;
    case "peluca":
      back.push(P([[-1.3, 1.0], [-1.45, -0.4], [-0.9, -1.35], [0, -1.55], [0.9, -1.35], [1.45, -0.4], [1.3, 1.0], [0.8, 0.55], [-0.8, 0.55]]));
      front.push(P([[-1.1, 0.0], [-1.0, -0.85], [0, -1.4], [1.0, -0.85], [1.1, 0.0], [0.7, -0.5], [0, -0.7], [-0.7, -0.5]]));
      for (const k of view === "perfil" ? [-0.6] : [-1.2, 1.2]) for (const yy of [0.2, 0.66]) front.push(E(k, yy, 0.3, 0.33));
      break;
    case "rapado":
      front.push(P([[-0.98, -0.1], [-0.9, -0.7], [0, -1.0], [0.9, -0.7], [0.98, -0.1], [0.6, -0.45], [0, -0.55], [-0.6, -0.45]]));
      break;
    default: return null;
  }
  return { back, front };
}

/** Vello facial. c: { hx, hy, R, X, hv, side, ink, lw, depth, color } */
export function velloShapes(tipo, c) {
  const { hx, hy, R, X, hv, side, ink, lw, depth, color } = c, out = [], col = color, partes = { bigote: ["b"], perilla: ["p"], patillas: ["s"], barba: ["B"], candado: ["b", "p"], patillas_bigote: ["s", "b"], barba_bigote: ["B", "b"] }[tipo] ?? [];
  const add = (d, extra = {}) => out.push({ d, fill: col, stroke: ink, lw: lw * 0.8, depth, ...extra });
  const cx = hv === "perfil" ? X(R * 0.6) : X(side * R * 0.3), per = hv === "perfil";
  for (const p of partes) {
    if (p === "b") {
      if (per) add(ellipse(X(R * 0.62), hy + R * 0.37, R * 0.2, R * 0.075, -8 * Math.PI / 180));
      else { const w = R * 0.5, y = hy + R * 0.36; add(`M${cx - w},${y + R * 0.05} Q${cx - w * 0.5},${y - R * 0.1} ${cx},${y} Q${cx + w * 0.5},${y - R * 0.1} ${cx + w},${y + R * 0.05} Q${cx + w * 0.5},${y + R * 0.12} ${cx},${y + R * 0.07} Q${cx - w * 0.5},${y + R * 0.12} ${cx - w},${y + R * 0.05} Z`); }
    }
    if (p === "p") {
      if (per) add(ellipse(X(R * 0.5), hy + R * 0.88, R * 0.13, R * 0.19));
      else add(smoothPath([[cx - R * 0.22, hy + R * 0.76], [cx, hy + R * 0.7], [cx + R * 0.22, hy + R * 0.76], [cx + R * 0.15, hy + R * 1.05], [cx, hy + R * 1.15], [cx - R * 0.15, hy + R * 1.05]], true));
    }
    if (p === "s") {
      if (per) add(smoothPath([[X(-R * 0.1), hy - R * 0.1], [X(R * 0.03), hy - R * 0.1], [X(R * 0.05), hy + R * 0.5], [X(-R * 0.08), hy + R * 0.58]], true));
      else for (const k of [-1, 1]) { if (!(side < 0.9 || k === 1)) continue; const ex = X(k * R * (1.0 - side * 0.3) + side * R * 0.25) - k * R * 0.1 * (X(1) - hx); add(smoothPath([[ex - R * 0.05, hy - R * 0.12], [ex + R * 0.05, hy - R * 0.12], [ex + R * 0.07, hy + R * 0.5], [ex - R * 0.03, hy + R * 0.58]], true)); }
    }
    if (p === "B") {
      if (per) add(smoothPath([[X(-R * 0.2), hy + R * 0.05], [X(-R * 0.1), hy + R * 0.7], [X(R * 0.4), hy + R * 1.0], [X(R * 0.85), hy + R * 0.8], [X(R * 0.6), hy + R * 0.68], [X(R * 0.1), hy + R * 0.5], [X(0), hy + R * 0.1]], true));
      else { const s0 = side * R * 0.15; add(smoothPath([[X(-R * 0.98), hy + R * 0.0], [X(-R * 0.9), hy + R * 0.5], [X(-R * 0.5 + s0), hy + R * 0.95], [X(s0), hy + R * 1.1], [X(R * 0.5 + s0), hy + R * 0.95], [X(R * 0.9), hy + R * 0.5], [X(R * 0.98), hy + R * 0.0], [X(R * 0.74), hy + R * 0.3], [X(R * 0.45 + s0), hy + R * 0.66], [X(s0), hy + R * 0.76], [X(-R * 0.45 + s0), hy + R * 0.66], [X(-R * 0.74), hy + R * 0.3]], true)); }
    }
  }
  return out;
}

const DEF = { llauto: "#c0392b", mascaipacha: "#c0392b", plumas: "#e0b43a", orejeras: "#e0b43a", chullo: "#c0392b", montera: "#7a1f2b", sombrero_ala: "#5a4a3a", jipijapa: "#e8d9a8",
  sombrero_copa: "#1b1a20", bombin: "#2a2630", tricornio: "#1f1f2a", bicornio: "#1f2a44", morrion: "#9aa3ad", kepi: "#2f4f8f", boina: "#2f3a55", peineta: "#5b3a24",
  manto: "#1b1a20", capucha: "#6b4a2e", poncho: "#b8452e", capa: "#7a1f2b", chal: "#8a2f4d", gorguera: "#f4efe2", cruz: "#e0b43a" };

/** Accesorios nuevos. c: { hx, hy, R, X, dir, hv, hback, side, ink, lw, dH, depth, sk, T } */
export function accesorio(tipo, ac, c) {
  const { hx, hy, R, X, dir, hv, hback, side, ink, lw, dH, depth, sk, T } = c, col = ac ?? DEF[tipo], out = [];
  const add = (d, fill, dep, extra = {}) => out.push({ d, fill, stroke: ink, lw, depth: dep, ...extra });
  const rot = (deg) => (deg * Math.PI) / 180;
  const J = sk.joints, n = T(J.neck), SL = T(J.shoulder.L), SR = T(J.shoulder.R), HL = T(J.hip.L), HR = T(J.hip.R);
  const cx = (SL.x + SR.x) / 2, half = Math.abs(SL.x - SR.x) / 2 + R * 0.55, shY = (SL.y + SR.y) / 2, hem = (HL.y + HR.y) / 2 + R * 0.45;
  switch (tipo) {
    case "sombrero_ala": case "jipijapa": {
      const jip = tipo === "jipijapa", bw = R * (jip ? 1.85 : 1.55), top = jip ? 1.3 : 1.55;
      add(ellipse(hx, hy - R * 0.72, bw, R * 0.3), shade(col, -0.08), dH + 0.9);
      add(smoothPath([[hx - R * 0.82, hy - R * 0.72], [hx - R * 0.78, hy - R * top], [hx + R * 0.78, hy - R * top], [hx + R * 0.82, hy - R * 0.72]], true), col, dH + 0.91);
      add(rrect(hx - R * 0.82, hy - R * 0.92, R * 1.64, R * 0.2, R * 0.05), jip ? "#7a4b2a" : shade(col, -0.5), dH + 0.92);
      break;
    }
    case "sombrero_copa":
      add(ellipse(hx, hy - R * 0.8, R * 1.2, R * 0.2), shade(col, 0.05), dH + 0.9);
      add(rrect(hx - R * 0.75, hy - R * 2.3, R * 1.5, R * 1.5, R * 0.12), col, dH + 0.91);
      add(rrect(hx - R * 0.76, hy - R * 1.05, R * 1.52, R * 0.22, R * 0.04), "#7a1f2b", dH + 0.92);
      break;
    case "bombin":
      add(ellipse(hx, hy - R * 0.75, R * 1.15, R * 0.2), shade(col, 0.05), dH + 0.9);
      add(`M${hx - R * 0.85},${hy - R * 0.75} Q${hx - R * 0.85},${hy - R * 1.6} ${hx},${hy - R * 1.6} Q${hx + R * 0.85},${hy - R * 1.6} ${hx + R * 0.85},${hy - R * 0.75} Z`, col, dH + 0.91);
      add(rrect(hx - R * 0.86, hy - R * 0.95, R * 1.72, R * 0.2, R * 0.04), shade(col, 0.3), dH + 0.92);
      break;
    case "tricornio":
      add(poly([[hx - R * 1.5, hy - R * 0.8], [hx - R * 0.95, hy - R * 1.55], [hx - R * 0.35, hy - R * 1.2], [hx + R * 0.35, hy - R * 1.2], [hx + R * 0.95, hy - R * 1.55], [hx + R * 1.5, hy - R * 0.8], [hx + R * 0.5, hy - R * 0.58], [hx - R * 0.5, hy - R * 0.58]]), col, dH + 0.9);
      out.push({ d: `M${hx - R * 1.5},${hy - R * 0.8} L${hx - R * 0.5},${hy - R * 0.58} L${hx + R * 0.5},${hy - R * 0.58} L${hx + R * 1.5},${hy - R * 0.8}`, stroke: "#d4a73a", lw: lw * 1.3, depth: dH + 0.93 });
      add(ellipse(X(R * 0.5), hy - R * 0.82, R * 0.13, R * 0.13), "#c0392b", dH + 0.94, { lw: lw * 0.6 });
      break;
    case "bicornio":
      add(smoothPath([[hx - R * 1.8, hy - R * 0.7], [hx - R * 1.0, hy - R * 1.65], [hx, hy - R * 1.3], [hx + R * 1.0, hy - R * 1.65], [hx + R * 1.8, hy - R * 0.7], [hx + R * 0.9, hy - R * 0.92], [hx, hy - R * 0.98], [hx - R * 0.9, hy - R * 0.92]], true), col, dH + 0.9);
      out.push({ d: `M${hx - R * 1.8},${hy - R * 0.7} Q${hx},${hy - R * 1.0} ${hx + R * 1.8},${hy - R * 0.7}`, stroke: "#d4a73a", lw: lw * 1.3, depth: dH + 0.93 });
      add(ellipse(X(R * 0.2), hy - R * 1.12, R * 0.14, R * 0.14), "#c0392b", dH + 0.94, { lw: lw * 0.6 });
      break;
    case "morrion":
      add(ellipse(hx, hy - R * 0.5, R * 1.45, R * 0.2), shade(col, -0.1), dH + 0.9);
      add(smoothPath([[hx - R * 0.98, hy - R * 0.45], [hx - R * 0.9, hy - R * 1.2], [hx, hy - R * 1.45], [hx + R * 0.9, hy - R * 1.2], [hx + R * 0.98, hy - R * 0.45]], true), col, dH + 0.91);
      add(poly([[hx - R * 0.12, hy - R * 1.45], [hx - R * 0.06, hy - R * 1.78], [hx + R * 0.06, hy - R * 1.78], [hx + R * 0.12, hy - R * 1.45]]), shade(col, -0.25), dH + 0.92);
      add(ellipse(hx, hy - R * 0.62, R * 0.07, R * 0.07), "#d4a73a", dH + 0.93, { lw: lw * 0.5 });
      break;
    case "kepi":
      add(smoothPath([[hx - R * 0.95, hy - R * 0.5], [hx - R * 0.9, hy - R * 1.25], [hx + R * 0.9, hy - R * 1.25], [hx + R * 0.95, hy - R * 0.5]], true), col, dH + 0.9);
      add(rrect(hx - R * 0.96, hy - R * 0.72, R * 1.92, R * 0.2, R * 0.04), shade(col, -0.3), dH + 0.92);
      if (!hback) add(ellipse(X(R * 0.95), hy - R * 0.5, R * 0.55, R * 0.12), shade(col, -0.45), dH + 0.93);
      add(ellipse(X(R * 0.1), hy - R * 0.95, R * 0.12, R * 0.12), "#d4a73a", dH + 0.94, { lw: lw * 0.5 });
      break;
    case "boina":
      add(ellipse(hx - R * 0.1, hy - R * 0.95, R * 1.15, R * 0.45, rot(8)), col, dH + 0.9);
      add(ellipse(hx - R * 0.15, hy - R * 1.38, R * 0.08, R * 0.1), shade(col, -0.3), dH + 0.92);
      break;
    case "chullo": {
      for (const k of [-1, 1]) {
        add(smoothPath([[hx + k * R * 0.85, hy - R * 0.4], [hx + k * R * 1.2, hy - R * 0.2], [hx + k * R * 1.18, hy + R * 0.75], [hx + k * R * 0.95, hy + R * 0.85], [hx + k * R * 0.82, hy + R * 0.3]], true), col, dH - 0.1);
        out.push({ d: `M${hx + k * R * 1.05},${hy + R * 0.8} L${hx + k * R * 1.05},${hy + R * 1.35}`, stroke: shade(col, -0.2), lw: lw * 1.6, depth: dH - 0.1 });
        add(ellipse(hx + k * R * 1.05, hy + R * 1.4, R * 0.1, R * 0.1), "#e0b43a", dH - 0.1, { lw: lw * 0.5 });
      }
      const cap = smoothPath([[hx - R * 1.05, hy - R * 0.2], [hx - R * 0.95, hy - R * 1.0], [hx - R * 0.3, hy - R * 1.5], [hx, hy - R * 1.62], [hx + R * 0.3, hy - R * 1.5], [hx + R * 0.95, hy - R * 1.0], [hx + R * 1.05, hy - R * 0.2], [hx + R * 0.55, hy - R * 0.5], [hx - R * 0.55, hy - R * 0.5]], true);
      add(cap, col, dH + 0.9);
      let zz = ""; for (let i = 0; i <= 8; i++) zz += `${i ? "L" : "M"}${hx - R * 1.0 + i * R * 0.25},${hy - R * (i % 2 ? 0.62 : 0.84)} `;
      out.push({ d: zz, stroke: "#f2c14e", lw: lw * 1.5, depth: dH + 0.92, clip: cap });
      out.push({ d: `M${hx - R * 1.05},${hy - R * 0.38} Q${hx},${hy - R * 0.72} ${hx + R * 1.05},${hy - R * 0.38}`, stroke: shade(col, -0.35), lw: lw * 2.2, depth: dH + 0.91, clip: cap });
      add(ellipse(hx, hy - R * 1.68, R * 0.16, R * 0.16), "#f2c14e", dH + 0.93, { lw: lw * 0.6 });
      break;
    }
    case "montera":
      add(ellipse(hx, hy - R * 0.8, R * 1.35, R * 0.22), shade(col, -0.1), dH + 0.9);
      add(poly([[hx - R * 0.95, hy - R * 0.8], [hx - R * 0.8, hy - R * 1.4], [hx + R * 0.8, hy - R * 1.4], [hx + R * 0.95, hy - R * 0.8]]), col, dH + 0.91);
      add(rrect(hx - R * 0.96, hy - R * 1.0, R * 1.92, R * 0.2, R * 0.04), "#f2c14e", dH + 0.92);
      for (const k of [-1, 0, 1]) add(ellipse(hx + k * R * 0.5, hy - R * 0.9, R * 0.07, R * 0.07), "#fff", dH + 0.93, { lw: lw * 0.4 });
      break;
    case "llauto":
      out.push({ d: `M${hx - R * 1.0},${hy - R * 0.5} Q${hx},${hy - R * 0.78} ${hx + R * 1.0},${hy - R * 0.5}`, stroke: ink, lw: R * 0.26, depth: dH + 0.9 });
      out.push({ d: `M${hx - R * 1.0},${hy - R * 0.5} Q${hx},${hy - R * 0.78} ${hx + R * 1.0},${hy - R * 0.5}`, stroke: col, lw: R * 0.2, depth: dH + 0.91 });
      break;
    case "mascaipacha":
      out.push({ d: `M${hx - R * 1.0},${hy - R * 0.5} Q${hx},${hy - R * 0.78} ${hx + R * 1.0},${hy - R * 0.5}`, stroke: ink, lw: R * 0.26, depth: dH + 0.9 });
      out.push({ d: `M${hx - R * 1.0},${hy - R * 0.5} Q${hx},${hy - R * 0.78} ${hx + R * 1.0},${hy - R * 0.5}`, stroke: "#e0b43a", lw: R * 0.2, depth: dH + 0.91 });
      add(rrect(hx - R * 0.33, hy - R * 0.72, R * 0.66, R * 0.42, R * 0.05), col, dH + 0.92);
      for (let i = 1; i < 6; i++) out.push({ d: `M${hx - R * 0.33 + i * R * 0.11},${hy - R * 0.68} V${hy - R * 0.32}`, stroke: shade(col, -0.35), lw: lw * 0.45, depth: dH + 0.93 });
      break;
    case "plumas": {
      out.push({ d: `M${hx - R * 1.0},${hy - R * 0.55} Q${hx},${hy - R * 0.8} ${hx + R * 1.0},${hy - R * 0.55}`, stroke: ink, lw: R * 0.24, depth: dH + 0.9 });
      out.push({ d: `M${hx - R * 1.0},${hy - R * 0.55} Q${hx},${hy - R * 0.8} ${hx + R * 1.0},${hy - R * 0.55}`, stroke: "#8a2f4d", lw: R * 0.18, depth: dH + 0.91 });
      [[-38, "#e0b43a"], [0, "#c0392b"], [38, "#2f8f83"]].forEach(([deg, fc]) => { const a = rot(deg), bx = hx + Math.sin(a) * R * 0.2, by = hy - R * 0.75, L = R * 0.85; add(ellipse(bx + Math.sin(a) * L * 0.5, by - Math.cos(a) * L * 0.5, R * 0.16, L * 0.5, a), fc, dH + 0.89); });
      break;
    }
    case "orejeras":
      if (!hback) for (const k of hv === "perfil" ? [0] : [-1, 1]) {
        if (hv !== "perfil" && !(side < 0.9 || k === 1)) continue;
        const ex = hv === "perfil" ? X(-R * 0.2) : X(k * R * (1.0 - side * 0.3) + side * R * 0.25);
        add(ellipse(ex, hy + R * 0.36, R * 0.27, R * 0.27), col, dH + 0.2, { lw: lw * 0.7 }); add(ellipse(ex, hy + R * 0.36, R * 0.12, R * 0.12), shade(col, -0.35), dH + 0.21, { lw: lw * 0.4 });
      }
      break;
    case "peineta":
      add(smoothPath([[hx - R * 0.4, hy - R * 0.95], [hx - R * 0.8, hy - R * 1.5], [hx - R * 0.4, hy - R * 1.85], [hx, hy - R * 1.7], [hx + R * 0.4, hy - R * 1.85], [hx + R * 0.8, hy - R * 1.5], [hx + R * 0.4, hy - R * 0.95]], true), col, dH + 0.8);
      for (const k of [-0.45, -0.15, 0.15, 0.45]) out.push({ d: `M${hx + k * R},${hy - R * 1.0} V${hy - R * (1.35 + 0.2 * (1 - Math.abs(k)))}`, stroke: shade(col, 0.4), lw: lw * 0.5, depth: dH + 0.81 });
      break;
    case "manto": {
      const outer = smoothPath([[hx - R * 1.12, hy - R * 0.1], [hx - R * 1.1, hy - R * 1.0], [hx, hy - R * 1.28], [hx + R * 1.1, hy - R * 1.0], [hx + R * 1.12, hy - R * 0.1], [cx + half * 1.05, shY + R * 0.4], [cx + half * 0.9, shY + R * 1.1], [cx, shY + R * 1.3], [cx - half * 0.9, shY + R * 1.1], [cx - half * 1.05, shY + R * 0.4]], true);
      add(outer + " " + ellipse(hx, hy + R * 0.02, R * 0.8, R * 0.92), col, dH + 0.65, { rule: "evenodd" });
      break;
    }
    case "capucha":
      add(smoothPath([[hx - R * 1.2, hy - R * 0.2], [hx - R * 1.1, hy - R * 1.2], [hx, hy - R * 1.45], [hx + R * 1.1, hy - R * 1.2], [hx + R * 1.2, hy - R * 0.2], [cx + half * 0.8, shY + R * 0.5], [cx - half * 0.8, shY + R * 0.5]], true), col, dH - 0.3);
      break;
    case "poncho": {
      const d = smoothPath([[cx - R * 0.35, n.y], [cx - half, shY + R * 0.2], [cx - half * 1.05, hem], [cx, hem + R * 0.12], [cx + half * 1.05, hem], [cx + half, shY + R * 0.2], [cx + R * 0.35, n.y]], true);
      add(d, col, depth + 6.5);
      for (const [i, sc] of [[1, "#f2c14e"], [2, "#2f4f8f"], [3, "#f2c14e"]]) out.push({ d: `M${cx - half * 1.2},${hem - i * R * 0.3} H${cx + half * 1.2}`, stroke: sc, lw: R * 0.1, depth: depth + 6.51, clip: d });
      add(ellipse(cx, n.y + R * 0.05, R * 0.38, R * 0.12), shade(col, -0.5), depth + 6.52, { lw: lw * 0.5 });
      break;
    }
    case "capa":
      add(smoothPath([[cx - R * 0.45, n.y], [cx - half * 0.9, shY + R * 0.3], [cx - half * 0.98, hem + R * 1.0], [cx + half * 0.98, hem + R * 1.0], [cx + half * 0.9, shY + R * 0.3], [cx + R * 0.45, n.y]], true), col, depth - 0.5);
      add(ellipse(cx, n.y + R * 0.1, R * 0.12, R * 0.12), "#e0b43a", depth + 6.4, { lw: lw * 0.5 });
      break;
    case "chal": {
      const d = smoothPath([[cx - R * 0.4, n.y], [cx - half * 0.92, shY + R * 0.1], [cx - half * 0.7, shY + R * 1.1], [cx, shY + R * 1.9], [cx + half * 0.7, shY + R * 1.1], [cx + half * 0.92, shY + R * 0.1], [cx + R * 0.4, n.y]], true);
      add(d, col, depth + 6.4);
      out.push({ d: `M${cx - half * 0.92},${shY + R * 0.1} L${cx - half * 0.7},${shY + R * 1.1} L${cx},${shY + R * 1.9} L${cx + half * 0.7},${shY + R * 1.1} L${cx + half * 0.92},${shY + R * 0.1}`, stroke: shade(col, 0.4), lw: R * 0.09, depth: depth + 6.41, clip: d });
      break;
    }
    case "gorguera":
      for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; add(ellipse(hx + Math.cos(a) * R * 0.82, n.y - R * 0.05 + Math.sin(a) * R * 0.3, R * 0.24, R * 0.24), col, dH - 0.3 + (Math.sin(a) > 0 ? 0.5 : 0), { lw: lw * 0.6 }); }
      break;
    case "cruz": {
      const cy = n.y + R * 0.95;
      out.push({ d: `M${n.x},${cy - R * 0.28} V${cy + R * 0.32} M${n.x - R * 0.17},${cy - R * 0.1} H${n.x + R * 0.17}`, stroke: ink, lw: R * 0.16, depth: depth + 6.4 });
      out.push({ d: `M${n.x},${cy - R * 0.28} V${cy + R * 0.32} M${n.x - R * 0.17},${cy - R * 0.1} H${n.x + R * 0.17}`, stroke: col, lw: R * 0.1, depth: depth + 6.41 });
      break;
    }
  }
  return out;
}

// ─── ROSTRO: nariz, cejas, edad (arrugas, ojeras), pecas y lunar ───
export const NARICES = ["recta", "aguilena", "chata", "grande"];
export const CEJAS = { finas: 0.7, gruesas: 1.9, pobladas: 2.6 };
export const EDADES = { joven: { arrugas: 0, ojeras: 0 }, adulto: { arrugas: 0.25, ojeras: 0.1 }, mayor: { arrugas: 0.85, ojeras: 0.4 } };
export const ROSTRO_CLAVES = ["nariz", "cejas", "edad", "arrugas", "ojeras", "pecas", "lunar"];
export const cejaGrosor = (r) => CEJAS[r?.cejas] ?? 1;

/** r: { nariz, cejas, edad, arrugas 0..1, ojeras 0..1, pecas, lunar }. c: { hx, hy, R, X, hv, side, ink, lw, depth, skin } */
export function rostroShapes(r, c) {
  const { hy, R, X, hv, side, ink, lw, depth, skin, noseInSilhouette = false } = c, out = [], e = { ...(EDADES[r.edad] ?? {}), ...(r.arrugas != null ? { arrugas: r.arrugas } : {}), ...(r.ojeras != null ? { ojeras: r.ojeras } : {}) };
  const per = hv === "perfil", FW = 2 * R, h0 = 0.2 * FW, c0 = per ? R * 0.28 : hv === "tres" ? side * R * 0.34 : 0, ey = hy + 0.04 * R, eyes = per ? [c0] : hv === "tres" ? [c0 - h0 * 0.38, c0 + h0 * 0.75] : [-h0, h0];
  const nx = per ? R * 0.86 : side * R * 0.32, line = (d, a, w = 0.6) => out.push({ d, stroke: ink, lw: lw * w, alpha: a, depth });
  if (!noseInSilhouette && (r.nariz === "aguilena" || r.nariz === "grande")) {
    const k = r.nariz === "grande" ? 1.5 : 1;
    if (per) out.push({ d: `M${X(R * 0.8)},${hy - R * 0.1} Q${X(R * (0.95 + 0.3 * k))},${hy + R * 0.15} ${X(R * 0.86)},${hy + R * (0.3 + 0.08 * k)} L${X(R * 0.7)},${hy + R * 0.3}`, fill: skin, stroke: ink, lw, depth: depth + 0.05, part: "nariz" });
    else { line(`M${X(nx + R * 0.04)},${hy - R * 0.12} Q${X(nx + R * 0.1 * k)},${hy + R * 0.12} ${X(nx + R * 0.08 * k)},${hy + R * 0.3}`, 0.8, 0.9); line(`M${X(nx - R * 0.12 * k)},${hy + R * 0.3} Q${X(nx)},${hy + R * (0.36 + 0.04 * k)} ${X(nx + R * 0.14 * k)},${hy + R * 0.3}`, 0.9, 0.9); }
  } else if (!noseInSilhouette && r.nariz === "chata") out.push({ d: `M${X(nx - R * 0.08)},${hy + R * 0.2} Q${X(nx)},${hy + R * 0.14} ${X(nx + R * 0.08)},${hy + R * 0.2}`, stroke: skin, lw: lw * 2, depth: depth + 0.04, part: "nariz" });
  if (e.ojeras > 0) for (const x of eyes) line(`M${X(x - R * 0.12)},${ey + R * 0.2} Q${X(x)},${ey + R * 0.28} ${X(x + R * 0.12)},${ey + R * 0.2}`, 0.5 * e.ojeras + 0.1, 0.5);
  if (e.arrugas > 0) {
    const a = 0.25 + 0.5 * e.arrugas;
    for (const [i, x] of eyes.entries()) { const out1 = per ? 1 : (hv === "tres" ? (i === 0 ? -1 : 1) : (i === 0 ? -1 : 1)); for (const dy of [-0.05, 0.05]) line(`M${X(x + out1 * R * 0.2)},${ey + dy * R} L${X(x + out1 * R * 0.34)},${ey + (dy * 2.2) * R}`, a, 0.45); }
    if (e.arrugas > 0.4) { for (const k of per ? [] : [-1, 1]) line(`M${X(nx + k * R * 0.2)},${hy + R * 0.3} Q${X(nx + k * R * 0.34)},${hy + R * 0.45} ${X(nx + k * R * 0.3 + (per ? R * 0.1 : 0))},${hy + R * 0.58}`, a, 0.5); for (const dy of [-0.62, -0.5]) if (!per) line(`M${X(-R * 0.4)},${hy + R * dy} Q${X(0)},${hy + R * (dy - 0.05)} ${X(R * 0.4)},${hy + R * dy}`, a * 0.7, 0.45); }
  }
  if (r.pecas) for (const [dx, dy] of [[-0.3, 0.22], [-0.18, 0.3], [-0.05, 0.2], [0.28, 0.22], [0.16, 0.31], [0.4, 0.3], [0.04, 0.3]]) out.push({ d: `M${X((per ? 0.45 : side * 0.3 + dx) * R)},${hy + R * dy} l0.1,0`, stroke: "#8a4f33", lw: lw * 1.1, alpha: 0.7, depth });
  if (r.lunar) out.push({ d: `M${X((per ? 0.5 : side * R * 0.001 / R + 0.36 + side * 0.3) * R)},${hy + R * 0.58} l0.1,0`, stroke: "#2a1d1a", lw: lw * 1.6, depth });
  return out;
}
