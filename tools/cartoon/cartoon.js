// cartoon.js — kit compartido del estilo «Cartoon Motion Graphics 2D» (styles/cartoon-2d). Sin dependencias salvo anatomy.js.
//
// Todo devuelve FORMAS independientes del lienzo: { d (trazado SVG), fill (color o degradado), stroke, lw, depth, alpha }
// o { text, x, y, size, ... }. Se pintan con toCanvas(ctx, formas) en la película (Canvas 2D / @napi-rs/canvas) o con
// toSVG(formas) en las hojas de control. Así la DIRECCIÓN (qué pasa), los PERSONAJES, el ENTORNO y la ANIMACIÓN (cuándo y
// cómo se mueve) quedan separados, y nada se reescribe en cada video.
//
//   import { makeCharacter, drawCharacter, EXPRESSIONS, visemeAt, room, prop, M, fx, toCanvas } from './cartoon/cartoon.js';
//   const ana = makeCharacter({ id: 'ana', headPx: 120, skin: '#f2c7a5', hair: { style: 'coleta', color: '#4a2c1d' },
//                               outfit: { top: { type: 'sudadera', color: '#ff7a59' }, bottom: { type: 'pantalon', color: '#2f3e66' } },
//                               accessories: ['gafas'] });
//   // en cada fotograma:
//   const sk = ana.pose(POSES.sentado({ seatY: -desk.anchors.seatY }), { contacts: true });
//   toCanvas(ctx, [...room({...}), ...prop('escritorio', {...}).shapes,
//                  ...drawCharacter(ana, sk, { x, y, view: 'tres', expression: 'sorpresa', mouth: visemeAt(voz, t), blink: M.blink(t, 3) })]);
//
// Originalidad: personajes, entornos y paletas son genéricos y paramétricos. NUNCA imites personajes, series, logos ni el
// arte distintivo de otros (ni por nombre ni por diseño).

import * as A from "../anatomy.js";
import * as F from "./figure.js";
export { HOLDS, holdReach, keyboard3q, deskTopFor, HAND_K, PERSPECTIVA } from "./holds.js";
import { PERSPECTIVA as PERSP } from "./holds.js";
export { postura, POSTURAS, lineOfAction } from "./figure.js";
import { peloExtra, accesorio, velloShapes, rostroShapes, cejaGrosor, PELOS_NUEVOS, ACC_NUEVOS, VELLOS, NARICES, CEJAS, EDADES, ROSTRO_CLAVES } from "./rasgos.js";
export { VELLOS, NARICES, CEJAS, EDADES, ROSTRO_CLAVES };
export { HANDS, GRIPS, reachObject, figureIssues, figureParts, handGeometry, limbSpine, limbOutline, torsoOutline, sentarse, caminar, caminarEnTiempo, clavesCaminar, ACCIONES, CAPAS, zSide, garmentHull, ropaIssues } from "./figure.js";

const D = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const f = (n) => +(+n).toFixed(2);
const P = (x, y) => ({ x, y });

// ─── COLOR ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const hex = (c) => { const m = String(c).replace("#", ""); const v = m.length === 3 ? m.split("").map((x) => x + x).join("") : m; return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16)); };
const toHex = (rgb) => "#" + rgb.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("");
/** Aclara (k > 0) u oscurece (k < 0) un color, −1 … 1. */
export const shade = (c, k) => toHex(hex(c).map((v) => (k >= 0 ? v + (255 - v) * k : v * (1 + k))));
/** Degradado lineal vertical suave (luz de ambiente desde arriba): controlado, nunca chillón. */
export const soft = (c, y0, y1, k = 0.12) => ({ type: "linear", x0: 0, y0, x1: 0, y1, stops: [[0, shade(c, k)], [1, shade(c, -k)]] });

/** Paletas armónicas listas (cada una: fondo, 2 tonos de pared/suelo, 4 de acento y contorno). */
export const PALETTES = {
  atardecer: { bg: "#ffe8d6", wall: "#ffd6b8", floor: "#d9a07a", accents: ["#ff7a59", "#2f3e66", "#ffc145", "#5cc8a8"], ink: "#2b1d2e" },
  menta:     { bg: "#e6f7f1", wall: "#c9efe2", floor: "#8fc9b5", accents: ["#ff6f91", "#3a4f9a", "#ffd166", "#06a77d"], ink: "#1f2a3a" },
  noche:     { bg: "#20223a", wall: "#2d3058", floor: "#1b1d33", accents: ["#ff9f43", "#7f5af0", "#2cb67d", "#ffd803"], ink: "#0d0e1a" },
  aula:      { bg: "#fff6e0", wall: "#f3e4b8", floor: "#c48b5c", accents: ["#e94f37", "#3f88c5", "#44bba4", "#f6ae2d"], ink: "#2a1f1a" },
  oficina:   { bg: "#eef2f7", wall: "#d8e0ec", floor: "#9aa7b8", accents: ["#ef476f", "#118ab2", "#06d6a0", "#ffd166"], ink: "#1b2430" },
  juego:     { bg: "#1a1446", wall: "#2a1f6e", floor: "#140f35", accents: ["#ff3c8e", "#00e5ff", "#b4ff39", "#ffb800"], ink: "#07051a" },
};

// ─── RENDER (Canvas y SVG) ────────────────────────────────────────────────────────────────────────────────────────────
const byDepth = (shapes) => [...shapes].map((s, i) => [s, i]).sort((a, b) => (a[0].depth ?? 0) - (b[0].depth ?? 0) || a[1] - b[1]).map((x) => x[0]);
function canvasFill(ctx, fill) {
  if (!fill || typeof fill === "string") return fill;
  const g = ctx.createLinearGradient(fill.x0, fill.y0, fill.x1, fill.y1);
  for (const [o, c] of fill.stops) g.addColorStop(o, c);
  return g;
}
/** Pinta formas en un contexto 2D. Contorno grueso y redondeado debajo del relleno (sin costuras entre piezas de un grupo). */
export function toCanvas(ctx, shapes) {
  const P2 = globalThis.Path2D;
  for (const s of byDepth(shapes)) {
    ctx.save(); ctx.globalAlpha = s.alpha ?? 1;
    if (s.text != null) {
      ctx.font = `${s.weight ?? 800} ${s.size}px ${s.font ?? "system-ui, sans-serif"}`; ctx.textAlign = s.align ?? "center"; ctx.textBaseline = "middle";
      if (s.rot) { ctx.translate(s.x, s.y); ctx.rotate(s.rot); ctx.translate(-s.x, -s.y); }
      if (s.stroke) { ctx.lineJoin = "round"; ctx.lineWidth = s.lw ?? s.size * 0.16; ctx.strokeStyle = s.stroke; ctx.strokeText(s.text, s.x, s.y); }
      ctx.fillStyle = canvasFill(ctx, s.fill ?? "#fff"); ctx.fillText(s.text, s.x, s.y); ctx.restore(); continue;
    }
    const path = new P2(s.d);
    if (s.clip) { ctx.clip(new P2(s.clip)); if (s.fill) { ctx.fillStyle = canvasFill(ctx, s.fill); ctx.fill(path, s.rule ?? "nonzero"); } else { ctx.lineCap = ctx.lineJoin = "round"; ctx.strokeStyle = s.stroke; ctx.lineWidth = s.lw ?? 2; ctx.stroke(path); } ctx.restore(); continue; }
    if (s.stroke && s.lw) { ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.strokeStyle = s.stroke; ctx.lineWidth = s.lw * (s.fill ? 2 : 1); ctx.stroke(path); }
    if (s.fill) { ctx.fillStyle = canvasFill(ctx, s.fill); ctx.fill(path, s.rule ?? "nonzero"); }
    ctx.restore();
  }
}
/** Formas → SVG (hojas de personaje, expresiones, poses, previsualizaciones). */
export function toSVG(shapes, { w = 1080, h = 1920, bg = null, viewBox = null } = {}) {
  const defs = [], body = [];
  let gi = 0;
  const paint = (fill) => {
    if (!fill || typeof fill === "string") return fill ?? "none";
    const id = "g" + gi++;
    defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${f(fill.x0)}" y1="${f(fill.y0)}" x2="${f(fill.x1)}" y2="${f(fill.y1)}">${fill.stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join("")}</linearGradient>`);
    return `url(#${id})`;
  };
  for (const s of byDepth(shapes)) {
    const a = s.alpha != null && s.alpha !== 1 ? ` opacity="${s.alpha}"` : "";
    if (s.text != null) {
      const t = String(s.text).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
      body.push(`<text x="${f(s.x)}" y="${f(s.y)}" font-size="${f(s.size)}" font-weight="${s.weight ?? 800}" font-family="${s.font ?? "system-ui, sans-serif"}" text-anchor="${s.align === "left" ? "start" : s.align === "right" ? "end" : "middle"}" dominant-baseline="middle"${s.rot ? ` transform="rotate(${f(s.rot / D)} ${f(s.x)} ${f(s.y)})"` : ""}${a} fill="${paint(s.fill ?? "#fff")}"${s.stroke ? ` stroke="${s.stroke}" stroke-width="${f(s.lw ?? s.size * 0.16)}" paint-order="stroke" stroke-linejoin="round"` : ""}>${t}</text>`);
      continue;
    }
    if (s.clip) { const cid = "c" + gi++; defs.push(`<clipPath id="${cid}"><path d="${s.clip}"/></clipPath>`); body.push(s.fill ? `<path d="${s.d}" fill="${paint(s.fill)}" fill-rule="${s.rule ?? "nonzero"}" clip-path="url(#${cid})"${a}/>` : `<g clip-path="url(#${cid})"><path d="${s.d}" fill="none" stroke="${s.stroke}" stroke-width="${f(s.lw ?? 2)}" stroke-linecap="round" stroke-linejoin="round"${a}/></g>`); continue; }
    if (s.stroke && s.lw && s.fill) body.push(`<path d="${s.d}" fill="none" stroke="${s.stroke}" stroke-width="${f(s.lw * 2)}" stroke-linejoin="round" stroke-linecap="round"${a}/>`);
    body.push(`<path d="${s.d}" fill="${paint(s.fill)}"${s.rule ? ` fill-rule="${s.rule}"` : ""}${s.stroke && s.lw && !s.fill ? ` stroke="${s.stroke}" stroke-width="${f(s.lw)}" stroke-linejoin="round" stroke-linecap="round"` : ""}${a}/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox ?? `0 0 ${w} ${h}`}" width="${w}" height="${h}" font-family="system-ui,sans-serif"><defs>${defs.join("")}</defs>${bg ? `<rect x="-99999" y="-99999" width="199999" height="199999" fill="${bg}"/>` : ""}${body.join("")}</svg>`;
}

// ─── PRIMITIVAS DE TRAZADO ────────────────────────────────────────────────────────────────────────────────────────────
export const ellipse = (cx, cy, rx, ry, rot = 0) => {
  const c = Math.cos(rot), s = Math.sin(rot), p1 = P(cx + rx * c, cy + rx * s), p2 = P(cx - rx * c, cy - rx * s);
  return `M${f(p1.x)},${f(p1.y)} A${f(rx)},${f(ry)} ${f(rot / D)} 1 1 ${f(p2.x)},${f(p2.y)} A${f(rx)},${f(ry)} ${f(rot / D)} 1 1 ${f(p1.x)},${f(p1.y)} Z`;
};
export const rrect = (x, y, w, h, r) => { r = Math.min(r, w / 2, h / 2); return `M${f(x + r)},${f(y)} H${f(x + w - r)} Q${f(x + w)},${f(y)} ${f(x + w)},${f(y + r)} V${f(y + h - r)} Q${f(x + w)},${f(y + h)} ${f(x + w - r)},${f(y + h)} H${f(x + r)} Q${f(x)},${f(y + h)} ${f(x)},${f(y + h - r)} V${f(y + r)} Q${f(x)},${f(y)} ${f(x + r)},${f(y)} Z`; };
export const poly = (pts, close = true) => "M" + pts.map((p) => `${f(p[0])},${f(p[1])}`).join(" L") + (close ? " Z" : "");
/** Curva suave que pasa por los puntos (Catmull-Rom → Bézier). */
export const smoothPath = (pts, close = false) => {
  if (pts.length < 3) return poly(pts, close);
  const q = close ? [pts.at(-1), ...pts, pts[0], pts[1]] : [pts[0], ...pts, pts.at(-1)];
  let d = `M${f(q[1][0])},${f(q[1][1])}`;
  for (let i = 1; i < q.length - 2; i++) {
    const [p0, p1, p2, p3] = [q[i - 1], q[i], q[i + 1], q[i + 2]];
    d += ` C${f(p1[0] + (p2[0] - p0[0]) / 6)},${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)},${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])},${f(p2[1])}`;
  }
  return d + (close ? " Z" : "");
};
// Transforma un trazado (traslación + escala + espejo) sin depender del lienzo.
/** Mueve una forma (también su recorte, si lo tiene): para montar hojas y tiras. */
export const moveShape = (s, t) => (s.text != null ? { ...s, x: s.x + (t.x ?? 0), y: s.y + (t.y ?? 0) } : { ...s, d: transformD(s.d, t), ...(s.clip ? { clip: transformD(s.clip, t) } : {}) });
export function transformD(d, { x = 0, y = 0, sx = 1, sy = 1 } = {}) {
  let i = 0;
  return d.replace(/([MLHVCSQTAZ])([^MLHVCSQTAZ]*)/gi, (_, cmd, args) => {
    const n = (args.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number), C = cmd.toUpperCase();
    if (C === "Z") return "Z";
    if (C === "H") return "H" + n.map((v) => f(x + v * sx)).join(" ");
    if (C === "V") return "V" + n.map((v) => f(y + v * sy)).join(" ");
    if (C === "A") { const o = []; for (let k = 0; k < n.length; k += 7) { const flip = sx * sy < 0 ? 1 - n[k + 4] : n[k + 4]; o.push(`${f(Math.abs(n[k] * sx))},${f(Math.abs(n[k + 1] * sy))} ${f(sx < 0 ? -n[k + 2] : n[k + 2])} ${n[k + 3]} ${flip} ${f(x + n[k + 5] * sx)},${f(y + n[k + 6] * sy)}`); } return "A" + o.join(" "); }
    const o = []; for (let k = 0; k < n.length; k += 2) o.push(`${f(x + n[k] * sx)},${f(y + n[k + 1] * sy)}`);
    return C + o.join(" ");
  });
}

// ─── MOVIMIENTO (primitivas de animación; todo función pura del tiempo) ────────────────────────────────────────────────
export const M = {
  inOut: (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2),
  in: (u) => u * u * u,
  out: (u) => 1 - Math.pow(1 - u, 3),
  /** Sobrepasa y vuelve (overshoot + recuperación). */
  back: (u, s = 1.6) => { u = clamp(u, 0, 1); return 1 + (s + 1) * Math.pow(u - 1, 3) + s * Math.pow(u - 1, 2); },
  /** Anticipación: retrocede un poco antes de ir (prep), luego llega con sobrepaso. */
  anticipate: (u, prep = 0.22, amt = 0.12) => (u < prep ? -amt * Math.sin((Math.PI * u) / prep) : M.back((u - prep) / (1 - prep), 1.3)),
  elastic: (u) => (u <= 0 ? 0 : u >= 1 ? 1 : Math.pow(2, -9 * u) * Math.sin((u * 10 - 0.75) * (2 * Math.PI) / 3) + 1),
  /** Progreso 0..1 de un evento que empieza en t0 y dura d. */
  ev: (t, t0, d) => clamp((t - t0) / d, 0, 1),
  /** Squash & stretch conservando el volumen: v > 0 estira en vertical, v < 0 aplasta. → { sx, sy } */
  squash: (v) => { const sy = 1 + v; return { sx: 1 / Math.sqrt(Math.max(0.2, sy)), sy: Math.sqrt(Math.max(0.2, sy)) * Math.sqrt(Math.max(0.2, sy)) / Math.sqrt(Math.max(0.2, sy)) }; },
  /** Salto completo: agacharse (anticipación) → despegar estirado → arco → aterrizar aplastado → recuperar. → { y, sx, sy, crouch } */
  jump: (t, t0, { dur = 0.9, height = 220 } = {}) => {
    const u = (t - t0) / dur;
    if (u <= 0 || u >= 1.25) return { y: 0, sx: 1, sy: 1, crouch: 0 };
    if (u < 0.18) { const k = Math.sin((Math.PI / 2) * (u / 0.18)); return { y: 0, ...M.sq(-0.18 * k), crouch: 0.5 * k }; }
    if (u < 1) { const a = (u - 0.18) / 0.82, y = -height * 4 * a * (1 - a), v = a < 0.5 ? 0.16 * (1 - a * 2) : -0.06 * (a - 0.5) * 2; return { y, ...M.sq(v), crouch: 0 }; }
    const r = (u - 1) / 0.25, k = Math.sin(Math.PI * (1 - r)) * (1 - r); return { y: 0, ...M.sq(-0.22 * k), crouch: 0.45 * k };
  },
  sq: (v) => { const sy = Math.max(0.3, 1 + v); return { sx: 1 / Math.sqrt(sy), sy: Math.sqrt(sy) * Math.sqrt(sy) }; },
  /** Trayectoria curva de p0 a p1 (bend: cuánto se arquea, en fracción de la distancia; + hacia arriba). */
  arc: (p0, p1, u, bend = 0.25) => { const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2, dx = p1[0] - p0[0], dy = p1[1] - p0[1], L = Math.hypot(dx, dy); const c = [mx + (dy / (L || 1)) * L * bend, my - (Math.abs(dx) / (L || 1)) * L * bend]; const a = (1 - u) ** 2, b = 2 * (1 - u) * u, e = u * u; return [a * p0[0] + b * c[0] + e * p1[0], a * p0[1] + b * c[1] + e * p1[1]]; },
  /** Respiración: escala vertical del torso (≈1,5 %) y subida de hombros. */
  breathe: (t, seed = 0) => 1 + 0.015 * Math.sin((2 * Math.PI * t) / 2.6 + seed * 1.7),
  /** Parpadeo cada ≈every s (0 abiertos … 1 cerrados), con semilla para que dos personajes no parpadeen a la vez. */
  blink: (t, seed = 0, every = 3.4) => { const per = every + ((seed * 0.37) % 1) * 1.1, u = (t + seed * 1.3) % per; return u < 0.14 ? Math.sin((Math.PI * u) / 0.14) : 0; },
  /** Temblor de reacción (susto, impacto) que se apaga. */
  shake: (t, t0, dur = 0.35, amp = 10) => { const u = (t - t0) / dur; if (u < 0 || u > 1) return [0, 0]; const k = (1 - u) * amp; return [Math.sin(t * 90) * k, Math.cos(t * 77) * k * 0.6]; },
  /** Aparición con rebote (escala) para objetos, letras e iconos. */
  pop: (t, t0, d = 0.35) => M.back(M.ev(t, t0, d), 1.9),
  /** Movimiento secundario (pelo, ropa, antena): valor con retraso y sobrepaso respecto al cuerpo. keys = [[t, valor], …] */
  follow: (t, keys, { k = 140, damp = 11 } = {}) => {
    const ease = (x) => { if (x <= 0) return 0; const w0 = Math.sqrt(k), z = damp / (2 * w0); if (z >= 1) return 1 - Math.exp(-w0 * x) * (1 + w0 * x); const wd = w0 * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w0 * x) * (Math.cos(wd * x) + (z * w0 / wd) * Math.sin(wd * x)); };
    let v = keys[0][1]; for (let i = 1; i < keys.length; i++) v += (keys[i][1] - keys[i - 1][1]) * ease(t - keys[i][0]); return v;
  },
};
M.squash = M.sq;

// ─── LABIOS (lip sync) ────────────────────────────────────────────────────────────────────────────────────────────────
/** Forma de boca para una letra (visemas simples y legibles en cartoon). */
export function visemeOf(ch) {
  const c = String(ch).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if ("a".includes(c)) return "A"; if ("ei".includes(c)) return c === "e" ? "E" : "I"; if ("o".includes(c)) return "O"; if ("u".includes(c)) return "U";
  if ("mbp".includes(c)) return "M"; if ("fv".includes(c)) return "F"; if (/[a-zñ]/.test(c)) return "E"; return "X";
}
/**
 * Visema en el instante t a partir de la voz: lines = [[inicio, duración, frase], …] (el .json de cada línea de voice/),
 * desplazadas por offset (inicio de la línea en la película). Fuera de las frases: «X» (boca en reposo).
 */
export function visemeAt(lines, t, offset = 0) {
  for (const [s, d, text] of lines ?? []) {
    const a = offset + s, b = a + d; if (t < a || t > b) continue;
    const letters = String(text).replace(/[^\p{L}]/gu, ""); if (!letters) return "X";
    const i = Math.min(letters.length - 1, Math.floor(((t - a) / d) * letters.length));
    // La boca la marcan sobre todo las VOCALES (abren) y las bilabiales m/b/p (cierran): si la letra es otra consonante,
    // se usa la vocal o bilabial más cercana (así se lee hablar, en vez de un tic de letra en letra).
    for (const k of [0, 1, -1, 2, -2]) { const v = visemeOf(letters[i + k] ?? ""); if (["A", "E", "I", "O", "U", "M"].includes(v) && "aeiouáéíóúmbp".includes(String(letters[i + k]).toLowerCase())) return v; }
    return visemeOf(letters[i]);
  }
  return "X";
}

// ─── PERSONAJES ───────────────────────────────────────────────────────────────────────────────────────────────────────
// Proporciones cartoon: cabeza grande (≈ 1/3,8 del alto), torso compacto, miembros flexibles; sobre el esqueleto de anatomy.js.
export const CARTOON_BUILD = { torso: 1.05, neck: 0.12, head: 1, upper: 0.62, fore: 0.56, hand: 0.36, thigh: 0.78, shin: 0.68, foot: 0.46, ankleH: 0.1, shoulderW: 0.95, hipW: 0.82, rChest: 0.5, rWaist: 0.46, rHip: 0.5, rUpper: [0.15, 0.13], rFore: [0.13, 0.115], rThigh: [0.2, 0.17], rShin: [0.17, 0.15], rNeck: 0.11, headW: 0.94 };
export const HAIR_STYLES = ["corto", "melena", "coleta", "puntas", "rizado", "mono", "calvo", "flequillo", ...PELOS_NUEVOS];
export const ACCESSORIES = ["gafas", "gorra", "auriculares", "pendientes", "lazo", "bufanda", ...ACC_NUEVOS];
export const OUTFITS = { top: ["camiseta", "sudadera", "camisa", "vestido", "chaqueta", "abrigo"], bottom: ["pantalon", "falda", "shorts"] };

/** Plantilla de personaje: proporciones, colores, pelo, ropa y accesorios intercambiables. */
export function makeCharacter({ id = "personaje", headPx = 110, proportions = {}, skin = "#f2c7a5", eyes = "#2b1d2e", cheeks = true,
  hair = { style: "corto", color: "#3b2416" }, outfit = {}, accessories = [], vello = null, rostro = null, ink = "#241a2a", outline = 0.075, seed = 1 } = {}) {
  const body = A.makeBody({ build: { ...CARTOON_BUILD, ...proportions }, headPx: headPx * 0.62 });
  const top = { type: "camiseta", color: "#ff7a59", ...(outfit.top ?? {}) }, bottom = { type: "pantalon", color: "#2f3e66", ...(outfit.bottom ?? {}) };
  const ch = { id, headPx, body, skin, eyes, cheeks, hair, top, bottom, shoes: outfit.shoes ?? "#2b2b33", accessories, vello, rostro, ink, lw: headPx * outline * 0.5, seed, mirada: arguments[0]?.mirada ?? null };
  ch.pose = (p, { contacts = true, view = "tres" } = {}) => { const b = A.bodyInView(body, view); const sk = A.pose(b, { ...p, view }); return contacts ? A.solveContacts(b, sk) : sk; };
  return ch;
}

/** Mirada aprobada del estilo (proporciones del ANCHO de la cara): óvalos oscuros pequeños y separados, sin anillos.
 *  Todos los personajes la heredan; un personaje puede ajustarla con makeCharacter({ mirada: { … } }). */
export const MIRADA = { rx: 0.052, ry: 0.07, sep: 0.4, y: 0.02 };
/** Expresiones reutilizables: cejas (inclinación, altura), ojos (apertura, forma), boca por defecto, mejillas. */
export const EXPRESSIONS = {
  neutral:    { brow: [0, 0], eye: 1, eyeShape: "round", mouth: "neutral" },
  feliz:      { brow: [6, -0.05], eye: 0.85, eyeShape: "happy", mouth: "smile", blush: 0.5 },
  risa:       { brow: [8, -0.08], eye: 0.4, eyeShape: "happy", mouth: "laugh", blush: 0.7 },
  triste:     { brow: [-18, 0.02], eye: 0.75, eyeShape: "droop", mouth: "frown" },
  enfado:     { brow: [24, 0.04], eye: 0.8, eyeShape: "angry", mouth: "grit" },
  sorpresa:   { brow: [0, -0.16], eye: 1.35, eyeShape: "round", mouth: "O" },
  miedo:      { brow: [-14, -0.12], eye: 1.3, eyeShape: "small", mouth: "wobble" },
  pensativo:  { brow: [10, -0.06], eye: 0.8, eyeShape: "side", mouth: "side" },
  cansado:    { brow: [-6, 0.03], eye: 0.5, eyeShape: "half", mouth: "flat" },
  picaro:     { brow: [14, 0], eye: 0.65, eyeShape: "half", mouth: "smirk" },
  determinado:{ brow: [16, 0.02], eye: 0.9, eyeShape: "round", mouth: "flat" },
};
const MOUTHS = ["neutral", "smile", "laugh", "frown", "grit", "O", "wobble", "side", "smirk", "flat", "A", "E", "I", "U", "M", "F", "X"];
export const HAND_POSES = ["relajada", "abierta", "puno", "senalar", "pulgar", "sostener", "saludo"];

function mouthD(kind, cx, cy, w, open = 1) {
  const h = w * 0.55;
  switch (kind) {
    case "smile": return { d: `M${f(cx - w / 2)},${f(cy)} Q${f(cx)},${f(cy + h * 0.9)} ${f(cx + w / 2)},${f(cy)}`, fill: null };
    case "laugh": case "A": return { d: `M${f(cx - w / 2)},${f(cy - h * 0.1)} Q${f(cx)},${f(cy - h * 0.25)} ${f(cx + w / 2)},${f(cy - h * 0.1)} Q${f(cx + w * 0.35)},${f(cy + h * 1.25 * open)} ${f(cx)},${f(cy + h * 1.25 * open)} Q${f(cx - w * 0.35)},${f(cy + h * 1.25 * open)} ${f(cx - w / 2)},${f(cy - h * 0.1)} Z`, fill: "#7a1f3d", tongue: true };
    case "frown": return { d: `M${f(cx - w / 2)},${f(cy + h * 0.45)} Q${f(cx)},${f(cy - h * 0.5)} ${f(cx + w / 2)},${f(cy + h * 0.45)}`, fill: null };
    case "grit": return { d: rrect(cx - w * 0.45, cy - h * 0.2, w * 0.9, h * 0.55, h * 0.2), fill: "#ffffff", teeth: true };
    case "O": return { d: ellipse(cx, cy + h * 0.25, w * 0.22, h * 0.45 * open), fill: "#7a1f3d" };
    case "U": return { d: ellipse(cx, cy + h * 0.15, w * 0.14, h * 0.26), fill: "#7a1f3d" };
    case "E": return { d: `M${f(cx - w * 0.42)},${f(cy)} Q${f(cx)},${f(cy - h * 0.15)} ${f(cx + w * 0.42)},${f(cy)} Q${f(cx)},${f(cy + h * 0.6 * open)} ${f(cx - w * 0.42)},${f(cy)} Z`, fill: "#7a1f3d" };
    case "I": return { d: `M${f(cx - w * 0.45)},${f(cy)} Q${f(cx)},${f(cy + h * 0.35)} ${f(cx + w * 0.45)},${f(cy)} Q${f(cx)},${f(cy + h * 0.12)} ${f(cx - w * 0.45)},${f(cy)} Z`, fill: "#ffffff" };
    case "M": case "flat": case "neutral": return { d: `M${f(cx - w * (kind === "neutral" ? 0.3 : 0.38))},${f(cy + h * 0.1)} Q${f(cx)},${f(cy + h * (kind === "neutral" ? 0.28 : 0.12))} ${f(cx + w * (kind === "neutral" ? 0.3 : 0.38))},${f(cy + h * 0.1)}`, fill: null };
    case "F": return { d: `M${f(cx - w * 0.35)},${f(cy + h * 0.05)} Q${f(cx)},${f(cy - h * 0.05)} ${f(cx + w * 0.35)},${f(cy + h * 0.05)} L${f(cx + w * 0.3)},${f(cy + h * 0.25)} Q${f(cx)},${f(cy + h * 0.35)} ${f(cx - w * 0.3)},${f(cy + h * 0.25)} Z`, fill: "#ffffff" };
    case "wobble": return { d: `M${f(cx - w * 0.4)},${f(cy + h * 0.2)} Q${f(cx - w * 0.2)},${f(cy - h * 0.05)} ${f(cx)},${f(cy + h * 0.2)} Q${f(cx + w * 0.2)},${f(cy + h * 0.45)} ${f(cx + w * 0.4)},${f(cy + h * 0.2)}`, fill: null };
    case "side": return { d: `M${f(cx - w * 0.1)},${f(cy + h * 0.2)} Q${f(cx + w * 0.2)},${f(cy + h * 0.32)} ${f(cx + w * 0.42)},${f(cy + h * 0.05)}`, fill: null };
    case "smirk": return { d: `M${f(cx - w * 0.35)},${f(cy + h * 0.15)} Q${f(cx + w * 0.05)},${f(cy + h * 0.35)} ${f(cx + w * 0.42)},${f(cy - h * 0.12)}`, fill: null };
    default: return { d: `M${f(cx - w * 0.25)},${f(cy + h * 0.15)} L${f(cx + w * 0.25)},${f(cy + h * 0.15)}`, fill: null };
  }
}

/** Mano cartoon con pose (abierta, puño, señalar, pulgar, sostener, saludo), en la dirección del antebrazo. → formas */
export function handShapes(wrist, dirAng, size, pose = "abierta", { fill, ink, lw, depth }) {
  const out = [], r = size * 0.42, c = P(wrist.x + Math.cos(dirAng) * size * 0.45, wrist.y + Math.sin(dirAng) * size * 0.45);
  const finger = (a, len, w = size * 0.13) => { const b = P(c.x + Math.cos(a) * r * 0.6, c.y + Math.sin(a) * r * 0.6), e = P(b.x + Math.cos(a) * len, b.y + Math.sin(a) * len); out.push({ d: A.taper(b, e, w, w * 0.9), fill, stroke: ink, lw, depth }); };
  out.push({ d: ellipse(c.x, c.y, r, r * 0.88, dirAng), fill, stroke: ink, lw, depth });
  const fwd = dirAng, side = dirAng - Math.PI / 2;
  if (pose === "relajada") { out.push({ d: A.taper(P(c.x + Math.cos(fwd) * r * 0.3, c.y + Math.sin(fwd) * r * 0.3), P(c.x + Math.cos(fwd) * r * 1.25, c.y + Math.sin(fwd) * r * 1.25), r * 0.8, r * 0.55), fill, stroke: ink, lw, depth }); finger(side + 0.6, size * 0.2, size * 0.12); }
  else if (pose === "abierta" || pose === "saludo") { for (const k of [-0.5, -0.17, 0.17, 0.5]) finger(fwd + k, size * (pose === "saludo" ? 0.5 : 0.42)); finger(side + 0.3, size * 0.3); }
  else if (pose === "senalar") { finger(fwd, size * 0.62, size * 0.12); finger(side + 0.5, size * 0.22); }
  else if (pose === "pulgar") { finger(side - 0.2, size * 0.45, size * 0.13); }
  else if (pose === "sostener") { for (const k of [-0.35, 0, 0.35]) finger(fwd + k + 0.9, size * 0.3); finger(side + 0.9, size * 0.28); }
  return out;
}

function hairShapes(style, head, R, color, ink, lw, view, depthBack, depthFront) {
  const out = [], { x, y } = head, back = [], front = [];
  const side = view === "perfil" ? 1 : view === "tres" ? 0.8 : 0;
  switch (style) {
    case "calvo": break;
    case "corto": front.push(smoothPath([[x - R * 1.02, y - R * 0.05], [x - R * 0.9, y - R * 0.75], [x - R * 0.2 + side * R * 0.2, y - R * 1.12], [x + R * 0.7, y - R * 0.85], [x + R * 1.02, y - R * 0.15], [x + R * 0.55, y - R * 0.5], [x - R * 0.1, y - R * 0.62], [x - R * 0.7, y - R * 0.35]], true)); break;
    case "flequillo": front.push(smoothPath([[x - R * 1.05, y + R * 0.1], [x - R * 0.95, y - R * 0.8], [x, y - R * 1.15], [x + R * 0.95, y - R * 0.8], [x + R * 1.05, y + R * 0.1], [x + R * 0.8, y - R * 0.3], [x + R * 0.2, y - R * 0.22], [x - R * 0.4, y - R * 0.3], [x - R * 0.85, y - R * 0.25]], true)); break;
    case "melena": back.push(smoothPath([[x - R * 1.15, y + R * 1.05], [x - R * 1.2, y - R * 0.5], [x, y - R * 1.2], [x + R * 1.2, y - R * 0.5], [x + R * 1.15, y + R * 1.05], [x + R * 0.6, y + R * 0.9], [x - R * 0.6, y + R * 0.9]], true));
      front.push(smoothPath([[x - R * 1.0, y - R * 0.05], [x - R * 0.85, y - R * 0.85], [x + R * 0.2, y - R * 1.1], [x + R * 0.95, y - R * 0.65], [x + R * 0.5, y - R * 0.45], [x - R * 0.3, y - R * 0.55]], true)); break;
    case "coleta": back.push(smoothPath([[x - R * 0.9 - side * R * 0.3, y - R * 0.6], [x - R * 1.55, y - R * 0.2], [x - R * 1.6, y + R * 0.7], [x - R * 1.25, y + R * 0.4], [x - R * 1.15, y - R * 0.1]], true));
      front.push(smoothPath([[x - R * 1.02, y - R * 0.1], [x - R * 0.9, y - R * 0.85], [x, y - R * 1.1], [x + R * 0.95, y - R * 0.7], [x + R * 1.0, y - R * 0.2], [x + R * 0.6, y - R * 0.55], [x - R * 0.5, y - R * 0.5]], true)); break;
    case "puntas": front.push(poly([[x - R * 1.0, y - R * 0.1], [x - R * 1.05, y - R * 0.9], [x - R * 0.55, y - R * 0.95], [x - R * 0.45, y - R * 1.45], [x - R * 0.05, y - R * 1.0], [x + R * 0.25, y - R * 1.5], [x + R * 0.45, y - R * 1.0], [x + R * 0.95, y - R * 1.2], [x + R * 0.85, y - R * 0.7], [x + R * 1.05, y - R * 0.2], [x + R * 0.6, y - R * 0.55], [x - R * 0.4, y - R * 0.55]])); break;
    case "rizado": { const pts = [], sx = view === "perfil" ? 0.66 : view === "tres" ? 0.88 : 1, ox = view === "perfil" ? -R * 0.12 : 0; for (let i = 0; i <= 10; i++) { const a = Math.PI * (1.05 + (0.9 * i) / 10), rr = R * (1.12 + (i % 2) * 0.12); pts.push([x + ox + Math.cos(a) * rr * sx, y + Math.sin(a) * rr]); } pts.push([x + ox + R * 0.9 * sx, y - R * 0.3], [x + ox, y - R * 0.6], [x + ox - R * 0.9 * sx, y - R * 0.3]); front.push(smoothPath(pts, true)); break; }
    default: { const e = peloExtra(style, head, R, side, view); if (e) { back.push(...e.back); front.push(...e.front); } break; }
    case "mono": front.push(smoothPath([[x - R * 1.0, y - R * 0.15], [x - R * 0.85, y - R * 0.85], [x, y - R * 1.08], [x + R * 0.85, y - R * 0.85], [x + R * 1.0, y - R * 0.15], [x + R * 0.5, y - R * 0.55], [x - R * 0.5, y - R * 0.55]], true)); front.push(ellipse(x - side * R * 0.5, y - R * 1.25, R * 0.42, R * 0.36)); break;
  }
  for (const d of back) out.push({ d, fill: color, stroke: ink, lw, depth: depthBack });
  for (const d of front) out.push({ d, fill: soft(color, y - R * 1.3, y, 0.1), stroke: ink, lw, depth: depthFront });
  return out;
}

/**
 * Dibuja un personaje con su pose (sk de ch.pose o de anatomy.js). → formas en coordenadas del cuadro.
 * opts: x, y (punto del suelo bajo la pelvis), scale, facing (1 → derecha, −1 → izquierda), view ('frente'|'tres'|'perfil'|'espalda'),
 * expression (EXPRESSIONS), mouth (visema o forma; si no, la de la expresión), blink (0..1), look ([dx, dy] −1..1 mirada),
 * hands ({ L, R }: HAND_POSES), squash ({ sx, sy } desde los pies), hairSway (grados, de M.follow), depth (base de profundidad).
 */
const lum = (hex) => { const m = /^#([0-9a-f]{6})$/i.exec(String(hex)); if (!m) return 0.5; const n = parseInt(m[1], 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
export function drawCharacter(ch, sk, opts = {}) {
  const { x = 0, y = 0, scale = 1, facing = 1, view = sk.view ?? "tres", expression = "neutral", mouth = null, blink = 0, look: look0 = null, lookAt = null, hands = {}, squash = { sx: 1, sy: 1 }, hairSway = 0, depth = 0, breathe = 1, headOnly = false } = opts;
  const B = sk.body ?? ch.body, ink = ch.ink, lw = ch.lw * scale, out = [];
  const T = (q) => P(x + q.x * scale * facing * squash.sx, y + q.y * scale * squash.sy * (q.y < -B.thigh - B.shin ? breathe : 1));
  const td = (d) => transformD(d, { x, y, sx: scale * facing * squash.sx, sy: scale * squash.sy });
  const skin = ch.skin, top = ch.top, bot = ch.bottom, back = view === "espalda";
  // Cuerpo con geometría orgánica (figure.js): miembros continuos, torso de una pieza, ropa como capas de la misma
  // geometría y manos articuladas. Aquí solo se le pone el ESTILO (color, degradado, contorno).
  const yTop = y - B.height * scale, yBot = y;
  const COLOR = { piel: skin, arriba: top.color, abajo: bot.color, zapatos: ch.shoes };
  const farSide = view === "espalda" ? "R" : "L";
  const CONTORNO = opts.contorno ?? true, VOLUMEN = opts.volumen ?? true, SOMBRA_SUELO = opts.sombraSuelo ?? true;
  for (const p of F.figureParts(ch, sk, { x, y, scale: scale * squash.sy, facing, view, hands, flex: opts.flex ?? {}, depth, ropa: opts.ropa ?? {} })) {
    // el lado lejano, un tono más oscuro: separa por profundidad el brazo o la pierna de atrás del torso (silueta clara)
    if (p.layer === "objeto") { out.push({ d: p.d, fill: p.fill ?? null, stroke: ink, lw: p.thin ? lw * 0.5 : lw * 0.85, depth: p.depth, part: p.part, layer: p.layer }); continue; }
    const base = COLOR[p.color] ?? skin, dark = p.color === "zapatos" && lum(base) < 0.22, far = p.side === farSide && view !== "frente";
    // lo lejano más oscuro; si el color ya es muy oscuro (zapatos negros), más claro: los dos pies se leen por separado
    const c = shade(base, (far ? (dark ? 0.28 : -0.16) : 0) + (p.shade ?? 0));
    out.push({ d: p.d, fill: soft(c, yTop, yBot, 0.1), stroke: ink, lw: p.part === "dedo" ? lw * 0.5 : lw * (CONTORNO ? 0.72 : 1), depth: p.depth, part: p.part, layer: p.layer, side: p.side });
  }
  // cabeza grande — con su propia vista si se pide (headView): giro de cabeza independiente del cuerpo
  const hv = opts.headView ?? view, hback = hv === "espalda";
  const R = ch.headPx * 0.5 * scale, hc = T(sk.joints.head), hx = hc.x, hy = hc.y - R * 0.35, dH = depth + 7;   // sobre la ropa del torso, bajo el brazo cercano
  // MIRADA AL OBJETIVO: si no se fija «look», los ojos miran a lookAt o, si una mano usa algo (hold), a su punto de contacto
  const target = lookAt ?? Object.values(hands ?? {}).find((h) => h?.hold)?.hold?.contact ?? null;
  const look = look0 ?? (target ? (() => { const vx = target.x - hx, vy = target.y - hy, n = Math.hypot(vx, vy) || 1; return [(vx / n) * facing, vy / n]; })() : [0, 0]);
  const side = hv === "perfil" ? 1 : hv === "tres" ? 0.8 : 0, dir = facing;
  const X = (u) => hx + u * dir; // u en px, positivo = hacia donde mira
  const headStart = out.length;
  out.push(...hairShapes(ch.hair.style, { x: hx, y: hy }, R, ch.hair.color, ink, lw, hv, dH - 0.2, dH + 0.6).map((s) => ({ ...s, d: facing < 0 ? transformD(s.d, { x: 2 * hx, sx: -1 }) : s.d })));
  const age = ch.rostro?.edad ?? "adulto", nose = ch.rostro?.nariz ?? "recta";
  // La oreja lateral nace detrás del contorno del cráneo; el borde de la cara la tapa parcialmente.
  // Así queda anclada a la cabeza (y no como un símbolo pegado sobre la mejilla).
  if (hv === "perfil") out.push({ d: ellipse(X(-0.52 * R), hy + 0.13 * R, R * 0.17, R * 0.23), fill: skin, stroke: ink, lw: lw * 0.8, depth: dH - 0.08, part: "oreja" });
  const headPath = (points) => smoothPath(points.map(([u, v]) => [X(u * R), hy + v * R]), true);
  const headD = hv === "perfil"
    ? (() => {
      // Perfil reconstruido con el mismo volumen vertical del frente: la frente y el maxilar
      // forman un cráneo continuo, y nariz/labios solo sobresalen suavemente de su eje.
      const tip = nose === "grande" ? 0.78 : nose === "aguilena" ? 0.76 : nose === "chata" ? 0.68 : 0.72;
      const chin = age === "joven" ? 0.82 : age === "mayor" ? 0.88 : 0.85;
      const p = (u, v) => `${f(X(u * R))},${f(hy + v * R)}`;
      return `M${p(-0.48,-0.76)} C${p(-0.34,-0.94)} ${p(0.12,-0.98)} ${p(0.38,-0.78)} C${p(0.57,-0.63)} ${p(0.61,-0.35)} ${p(0.61,-0.12)} C${p(0.62,-0.02)} ${p(0.66,0.035)} ${p(tip,0.10)} C${p(tip+0.015,0.14)} ${p(0.74,0.18)} ${p(0.65,0.205)} C${p(0.63,0.23)} ${p(0.64,0.25)} ${p(0.69,0.275)} C${p(0.70,0.295)} ${p(0.68,0.315)} ${p(0.62,0.33)} C${p(0.64,0.355)} ${p(0.62,0.38)} ${p(0.58,0.40)} C${p(0.54,0.65)} ${p(0.32,0.84)} ${p(0.03,chin)} C${p(-0.31,0.88)} ${p(-0.52,0.60)} ${p(-0.56,0.28)} C${p(-0.60,-0.08)} ${p(-0.56,-0.54)} ${p(-0.48,-0.76)} Z`;
    })()
    : hv === "tres"
      ? headPath([[-0.82,-0.72],[-0.65,-0.96],[-0.23,-1],[0.2,-0.96],[0.58,-0.74],[0.78,-0.42],[0.8,-0.1],[0.88,0.02],[0.76,0.16],[0.69,0.36],[0.59,0.65],[0.32,0.86],[-0.12,0.91],[-0.52,0.72],[-0.76,0.37],[-0.84,-0.05]])
      : ellipse(hx, hy, R * (age === "joven" ? 1.02 : age === "mayor" ? 0.96 : 1), R * (age === "joven" ? 1 : 0.96));
  out.push({ d: headD, part: "cabeza", fill: soft(skin, hy - R, hy + R, 0.08), stroke: ink, lw, depth: dH });
  const volHead = out.slice(headStart);
  // OREJAS: óvalo sencillo que sobresale de la cabeza (de frente y tres cuartos va DETRÁS del contorno: solo asoma lo necesario)
  // o se apoya en el lado de la cara (perfil), inclinado hacia atrás, con una curva interior. Anclada a hx/hy: se mueve con la cabeza.
  const ear = (cx, cy, rx, ry, tilt, dep, inner) => {
    out.push({ d: ellipse(cx, cy, ry, rx, (90 + tilt * dir) * D), fill: skin, stroke: ink, lw: lw * 0.85, depth: dep, part: "oreja" });
    if (inner) out.push({ d: `M${f(cx - dir * rx * 0.25)},${f(cy - ry * 0.48)} Q${f(cx + dir * rx * 0.65)},${f(cy - ry * 0.15)} ${f(cx + dir * rx * 0.12)},${f(cy + ry * 0.02)} Q${f(cx - dir * rx * 0.3)},${f(cy + ry * 0.18)} ${f(cx - dir * rx * 0.15)},${f(cy + ry * 0.42)}`, stroke: ink, lw: lw * 0.42, depth: dep + 0.01, part: "oreja" });
  };
  if (hv === "frente" && !hback) for (const k of [-1, 1]) ear(X(k * R * 0.92), hy + R * 0.1, R * 0.09, R * 0.16, k * 8, dH - 0.1, false);
  if (hv === "tres" && !hback) ear(X(R * 0.66), hy + R * 0.08, R * 0.085, R * 0.15, 10, dH - 0.1, true);
  if (hv === "perfil") {
    const p = (u, v) => `${f(X(u * R))},${f(hy + v * R)}`;
    out.push({ d: `M${p(-0.55,0.04)} C${p(-0.43,-0.03)} ${p(-0.35,0.03)} ${p(-0.39,0.14)} C${p(-0.42,0.24)} ${p(-0.54,0.24)} ${p(-0.55,0.16)}`, stroke: ink, lw: lw * 0.48, depth: dH + 0.05, part: "oreja" });
    out.push({ d: `M${p(-0.51,0.07)} Q${p(-0.43,0.08)} ${p(-0.46,0.16)}`, stroke: ink, lw: lw * 0.42, depth: dH + 0.06, part: "oreja" });
  }
  if (!hback) {
    const E = EXPRESSIONS[expression] ?? EXPRESSIONS.neutral, G = { ...MIRADA, ...(ch.mirada ?? {}) };
    // MIRADA aprobada del estilo: dos óvalos oscuros pequeños y separados, sin anillos. Tamaño y separación en proporción
    // al ANCHO de la cara (2R): se conservan en primer plano y en plano general. La emoción la llevan cejas y párpados.
    const FW = 2 * R, rx0 = G.rx * FW, ry0 = G.ry * FW, ey = hy + G.y * FW;
    const centre = hv === "perfil" ? R * 0.28 : hv === "tres" ? side * R * 0.34 : 0, half = (G.sep * FW) / 2;
    const eyesX = hv === "perfil" ? [centre] : hv === "tres" ? [centre - half * 0.38, centre + half * 0.75] : [-half, half];
    const scale0 = { round: 1, small: 0.78 }[E.eyeShape] ?? 1, wide = E.eyeShape === "round" && E.eye > 1.1 ? 1.22 : 1;
    const ageEye = age === "joven" ? 1.16 : age === "mayor" ? 0.94 : 1;
    eyesX.forEach((u, i) => {
      const far = hv === "tres" && i === 0, ex = X(u), rx = rx0 * (far ? 0.56 : 1) * scale0 * wide * ageEye, ryFull = ry0 * scale0 * wide * ageEye;
      const open = clamp((1 - blink) * (E.eyeShape === "half" ? 0.55 : E.eyeShape === "droop" ? 0.7 : 1), 0, 1), ry = ryFull * open;
      const px = ex + (look[0] + (E.eyeShape === "side" ? 0.6 : 0)) * rx * 0.6 * dir, py = ey + look[1] * ryFull * 0.4;
      if (E.eyeShape === "happy" || open < 0.25) {
        // ojos cerrados o felices: un arco fino
        out.push({ d: `M${f(px - rx * 1.25)},${f(py)} Q${f(px)},${f(py - ryFull * (E.eyeShape === "happy" ? 1.1 : -0.25))} ${f(px + rx * 1.25)},${f(py)}`, stroke: ink, lw: lw * 0.9, depth: dH + 1, part: "ojo" });
      } else if (open < 0.99) {
        // párpado: la mitad de arriba del óvalo queda tapada por una línea recta o inclinada (cansancio, tristeza)
        const tilt = (E.eyeShape === "droop" ? 1 : 0) * ryFull * 0.35 * (i === 0 ? -1 : 1) * dir, top = py - ryFull + (1 - open) * 2 * ryFull;
        out.push({ d: `M${f(px - rx)},${f(top - tilt)} L${f(px + rx)},${f(top + tilt)} Q${f(px + rx)},${f(py + ryFull)} ${f(px)},${f(py + ryFull)} Q${f(px - rx)},${f(py + ryFull)} ${f(px - rx)},${f(top - tilt)} Z`, fill: ch.eyes, depth: dH + 1, part: "ojo" });
        out.push({ d: `M${f(px - rx * 1.3)},${f(top - tilt * 1.3)} L${f(px + rx * 1.3)},${f(top + tilt * 1.3)}`, stroke: ink, lw: lw * 0.8, depth: dH + 1.05 });
      } else {
        out.push({ d: ellipse(px, py, rx, ryFull), fill: ch.eyes, depth: dH + 1, part: "ojo" });
        out.push({ d: ellipse(px + rx * 0.3 * dir, py - ryFull * 0.38, rx * 0.28, rx * 0.28), fill: "#ffffff", alpha: 0.9, depth: dH + 1.1 });   // brillo pequeño
      }
      if (E.eyeShape === "angry") { const k = (i === 0 ? 1 : -1) * dir * (hv === "frente" ? 1 : -1); out.push({ d: `M${f(px - rx * 1.3)},${f(py - ryFull * 0.9 + k * ryFull * 0.5)} L${f(px + rx * 1.3)},${f(py - ryFull * 0.9 - k * ryFull * 0.5)}`, stroke: ink, lw: lw * 0.8, depth: dH + 1.05 }); }
      // ceja: la que más expresa (sorpresa = arriba; enfado = abajo y hacia dentro; miedo/tristeza = el extremo interior sube)
      const [ang, hgt] = E.brow, bw = rx * 1.6, by = ey - ry0 * 2.3 + hgt * R * 0.9, inner = hv === "frente" ? (u < 0 ? 1 : -1) : (i === 0 ? 1 : -1), tilt = ang * D * inner * dir;
      out.push({ d: `M${f(ex - bw * Math.cos(tilt))},${f(by - bw * Math.sin(tilt))} Q${f(ex)},${f(by - bw * 0.22)} ${f(ex + bw * Math.cos(tilt))},${f(by + bw * Math.sin(tilt))}`, stroke: ink, lw: lw * 1.1 * cejaGrosor(ch.rostro), depth: dH + 1.4 });
    });
    // En perfil la nariz ya integra el contorno de la cabeza. En frontal/tres cuartos se dibuja una sola nariz:
    // la específica del personaje si existe, o la línea neutral; nunca dos trazos superpuestos.
    const customNose = ch.rostro?.nariz && ch.rostro.nariz !== "recta";
    if (hv !== "perfil" && !customNose) out.push({ d: `M${f(X(side * R * 0.32))},${f(hy + R * 0.22)} Q${f(X(side * R * 0.32 + R * 0.06))},${f(hy + R * 0.3)} ${f(X(side * R * 0.32 - R * 0.02))},${f(hy + R * 0.33)}`, stroke: ink, lw: lw * 0.8, depth: dH + 0.9, part: "nariz" });
    if (ch.rostro) out.push(...rostroShapes(ch.rostro, { hx, hy, R, X, hv, side, ink, lw, depth: dH + 0.95, skin, noseInSilhouette: hv === "perfil" }));
    // boca
    const mouthU = hv === "perfil" ? R * 0.56 : side * R * 0.3;
    const m = mouthD(mouth && mouth !== "X" ? mouth : E.mouth, X(mouthU), hy + R * 0.48, R * (hv === "perfil" ? 0.16 : hv === "tres" ? 0.4 : 0.5) * (1 + 0.15 * (E.mouth === "laugh")));
    out.push({ d: m.d, fill: m.fill, stroke: ink, lw: lw * 1.05, depth: dH + 1 });
    if (ch.cheeks && (E.blush ?? 0.25) > 0) for (const u of hv === "perfil" ? [R * 0.35] : hv === "tres" ? [R * 0.6] : [-R * 0.55, R * 0.55]) out.push({ d: ellipse(X(u), hy + R * 0.35, R * 0.13, R * 0.08), fill: "#ff7d7d", alpha: 0.25 + 0.4 * (E.blush ?? 0.25), depth: dH + 0.95 });
  }
  if (ch.vello?.tipo && !hback) out.push(...velloShapes(ch.vello.tipo, { hx, hy, R, X, hv, side, ink, lw, depth: dH + 0.92, color: ch.vello.color ?? shade(ch.hair.color, lum(ch.hair.color) > 0.6 ? -0.25 : -0.1) }));
  // accesorios
  for (const acc0 of ch.accessories) {
    const acc = acc0?.tipo ?? acc0;
    // El modo de inspección solo conserva elementos que pertenecen a la cabeza. La capa,
    // chal, bufanda y poncho son vestuario; no deben contaminar una hoja de cráneos.
    const accesorioCabeza = ["llauto", "mascaipacha", "plumas", "orejeras", "chullo", "montera", "sombrero_ala", "jipijapa", "sombrero_copa", "bombin", "tricornio", "bicornio", "morrion", "kepi", "boina", "peineta", "gorguera", "cruz", "gafas", "gorra", "auriculares", "lazo"].includes(acc);
    if (headOnly && !accesorioCabeza) continue;
    if (ACC_NUEVOS.includes(acc)) {
      const parts = accesorio(acc, acc0?.color ?? null, { hx, hy, R, X, dir, hv, hback, side, ink, lw, dH, depth, sk, T });
      const headwear = ["llauto", "mascaipacha", "plumas", "orejeras", "chullo", "montera", "sombrero_ala", "jipijapa", "sombrero_copa", "bombin", "tricornio", "bicornio", "morrion", "kepi", "boina", "peineta", "gorguera", "cruz"].includes(acc);
      const sx = !headwear ? 1 : hv === "perfil" ? 0.78 : hv === "tres" ? 0.9 : 1, tx = hx * (1 - sx);
      out.push(...parts.map((s) => ({ ...s, ...(s.d ? { d: sx === 1 ? s.d : transformD(s.d, { x: tx, sx }) } : {}), ...(s.clip && sx !== 1 ? { clip: transformD(s.clip, { x: tx, sx }) } : {}), part: "accesorio" })));
      continue;
    }
    if (acc === "gafas" && !hback) { const G = { ...MIRADA, ...(ch.mirada ?? {}) }, FW = 2 * R, c0 = hv === "perfil" ? R * 0.5 : hv === "tres" ? side * R * 0.45 : 0, h0 = (G.sep * FW) / 2;
      // montura FINA y lentes amplias alrededor del ojo: un solo anillo, no tres
      for (const u of hv === "perfil" ? [c0] : hv === "tres" ? [c0 - h0 * 0.85, c0 + h0 * 0.95] : [-h0, h0]) out.push({ d: ellipse(X(u), hy + G.y * FW, FW * 0.13, FW * 0.12), stroke: ink, lw: lw * 0.55, depth: dH + 1.6 });
      if (hv !== "perfil") out.push({ d: `M${f(X(hv === "tres" ? c0 - h0 * 0.85 + FW * 0.13 : -h0 + FW * 0.13))},${f(hy + G.y * FW)} L${f(X(hv === "tres" ? c0 + h0 * 0.95 - FW * 0.13 : h0 - FW * 0.13))},${f(hy + G.y * FW)}`, stroke: ink, lw: lw * 0.55, depth: dH + 1.6 }); }
    if (acc === "gorra") { out.push({ d: smoothPath([[hx - R * 1.02, hy - R * 0.25], [hx - R * 0.8, hy - R * 0.95], [hx, hy - R * 1.12], [hx + R * 0.8, hy - R * 0.95], [hx + R * 1.02, hy - R * 0.25]], true), fill: ch.top.color, stroke: ink, lw, depth: dH + 0.7 }); out.push({ d: ellipse(X(R * 0.95), hy - R * 0.28, R * 0.55, R * 0.12), fill: shade(ch.top.color, -0.15), stroke: ink, lw, depth: dH + 0.75 }); }
    if (acc === "auriculares") { out.push({ d: `M${f(hx - R * 1.05)},${f(hy)} Q${f(hx)},${f(hy - R * 1.75)} ${f(hx + R * 1.05)},${f(hy)}`, stroke: ink, lw: lw * 2.2, depth: dH + 0.8 }); for (const k of [-1, 1]) out.push({ d: rrect(hx + k * R * 1.05 - R * 0.17, hy - R * 0.25, R * 0.34, R * 0.5, R * 0.12), fill: "#2b2b33", stroke: ink, lw, depth: dH + 0.85 }); }
    if (acc === "lazo") out.push({ d: `M${f(hx + R * 0.4)},${f(hy - R * 0.95)} L${f(hx + R * 0.1)},${f(hy - R * 1.2)} L${f(hx + R * 0.1)},${f(hy - R * 0.7)} Z M${f(hx + R * 0.4)},${f(hy - R * 0.95)} L${f(hx + R * 0.7)},${f(hy - R * 1.2)} L${f(hx + R * 0.7)},${f(hy - R * 0.7)} Z`, fill: ch.top.color, stroke: ink, lw, depth: dH + 0.8 });
    if (acc === "bufanda") { const n = T(sk.joints.neck); out.push({ d: rrect(n.x - R * 0.55, n.y - R * 0.12, R * 1.1, R * 0.32, R * 0.14), fill: shade(ch.top.color, 0.25), stroke: ink, lw, depth: depth + 3.6 }); }
  }
  if (!headOnly) estilizar();
  return headOnly ? out.slice(headStart) : out;

  // ACABADO (calidad de dibujo): volumen (sombra de borde con luz arriba-izquierda, sombra de la barbilla y del brazo cercano
  // sobre el torso), CONTORNO de grosor variable (silueta exterior gruesa, líneas interiores finas) y SOMBRA en el suelo.
  function estilizar() {
    const parts = out.filter((q) => q.layer === "anatomia" || q.layer === "ropa"), k = lw * 2.1;
    const shadow = (d, clip, depth, alpha, extra = {}) => out.push({ d, clip, fill: "#1b1030", alpha, depth, layer: "sombra", ...extra });
    if (VOLUMEN) {
      const rim = (q, kk = k, alpha = 0.13) => shadow(`${q.d} ${transformD(q.d, { x: -kk, y: -kk * 0.8 })}`, q.d, q.depth + 0.002, alpha, { rule: "evenodd" });
      for (const q of parts) if (q.part !== "dedo" && q.part !== "palma") rim(q);
      for (const q of volHead) if (q.fill && q.d && q.depth >= dH - 0.5 && q.depth <= dH + 0.7) rim(q, R * 0.09, 0.12);
      const torso = parts.filter((q) => q.part === "prenda" || q.part === "torso" || q.part === "falda");
      for (const t of torso) {
        shadow(ellipse(hx, hy + R * 0.98, R * 0.92, R * 0.34), t.d, t.depth + 0.004, 0.2);                       // bajo la barbilla
        for (const a of parts) if ((a.part === "brazo" || a.part === "manga") && a.side !== farSide && a.depth > t.depth) shadow(transformD(a.d, { x: k * 0.9, y: k * 0.6 }), t.d, t.depth + 0.005, 0.16);   // brazo cercano sobre el torso
      }
      for (const far of parts.filter((q) => (q.part === "pierna" || q.part === "zapato") && q.side === farSide))
        for (const near of parts.filter((q) => (q.part === "pierna" || q.part === "zapato") && q.side !== farSide)) shadow(transformD(near.d, { x: -k * 0.8, y: k * 0.2 }), far.d, far.depth + 0.004, 0.14);   // pierna cercana sobre la lejana
    }
    if (VOLUMEN) {   // PLIEGUES discretos, anclados a las articulaciones (no parpadean): codo, rodilla, axila y cintura
      const J = sk.joints, mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), len = (v) => Math.hypot(v.x, v.y) || 1, Hpx = B.height * scale;
      const fold = (d, clipPart, alpha = 0.34, w = 0.42) => out.push({ d, clip: clipPart.d, stroke: ink, lw: lw * w, alpha, depth: clipPart.depth + 0.006, layer: "sombra" });
      // arruga en el lado interior de una flexión: dos líneas que salen del pliegue hacia dentro
      const crease = (a, b, c, clipParts, minFlex, size) => {
        const u1 = { x: a.x - b.x, y: a.y - b.y }, u2 = { x: c.x - b.x, y: c.y - b.y }, n1 = len(u1), n2 = len(u2), dot = (u1.x * u2.x + u1.y * u2.y) / (n1 * n2), flex = 180 - Math.acos(Math.max(-1, Math.min(1, dot))) / D;
        if (flex < minFlex) return;
        const inw = { x: u1.x / n1 + u2.x / n2, y: u1.y / n1 + u2.y / n2 }, ni = len(inw), ix = inw.x / ni, iy = inw.y / ni, px = -iy, py = ix, k2 = Math.min(1, flex / 70);
        for (const sgn of [-1, 1]) for (const cp of clipParts) fold(`M${f(b.x + ix * size * 0.15 + px * sgn * size * 0.12)},${f(b.y + iy * size * 0.15 + py * sgn * size * 0.12)} Q${f(b.x + ix * size * 0.55 + px * sgn * size * 0.3)},${f(b.y + iy * size * 0.55 + py * sgn * size * 0.3)} ${f(b.x + ix * size * 0.95 + px * sgn * size * 0.42)},${f(b.y + iy * size * 0.95 + py * sgn * size * 0.42)}`, cp, 0.18 + 0.2 * k2);
      };
      for (const q of ["L", "R"]) {
        const sleeves = parts.filter((p) => p.side === q && p.layer === "ropa" && p.part === "manga"), legs = parts.filter((p) => p.side === q && p.layer === "ropa" && p.part === "pernera");
        if (sleeves.length) crease(T(J.shoulder[q]), T(J.elbow[q]), T(J.wrist[q]), sleeves, 18, Hpx * 0.05);
        if (legs.length) crease(T(J.hip[q]), T(J.knee[q]), T(J.ankle[q]), legs, 22, Hpx * 0.06);
      }
      // axila y cintura sobre el torso vestido (una curva corta en cada una, hacia atrás respecto a la marcha)
      for (const t of parts.filter((p) => p.layer === "ropa" && p.part === "prenda")) {
        const w = T(J.waist), sh = T(J.chest), back = -dir * Hpx * 0.045;
        fold(`M${f(w.x + back - Hpx * 0.05)},${f(w.y)} Q${f(w.x + back)},${f(w.y + Hpx * 0.018)} ${f(w.x + back + Hpx * 0.06)},${f(w.y - Hpx * 0.004)}`, t, 0.3, 0.45);
        for (const q of ["L", "R"]) { const a = T(J.shoulder[q]); if (q !== farSide) fold(`M${f(a.x + back * 0.2)},${f(a.y + Hpx * 0.055)} Q${f(a.x + back * 0.8)},${f(a.y + Hpx * 0.085)} ${f(a.x + back * 0.5)},${f(a.y + Hpx * 0.125)}`, t, 0.28, 0.4); }
      }
    }
    const solid = [...parts, ...volHead.filter((q) => q.fill && q.d && q.stroke === ink)];
    if (CONTORNO && solid.length) {
      for (const q of volHead) if (q.stroke === ink && q.fill && q.d && q.lw) q.lw = Math.min(q.lw, lw * 0.78);
      const dmin = Math.min(...solid.map((q) => q.depth));
      out.push({ d: solid.map((q) => q.d).join(" "), fill: ink, stroke: ink, lw: lw * 1.55, depth: dmin - 0.05, part: "contorno", layer: "contorno" });
    }
    if (SOMBRA_SUELO) {
      const a = T(sk.joints.ankle.L), b = T(sk.joints.ankle.R), cx = (a.x + b.x) / 2, rx = Math.abs(a.x - b.x) / 2 + B.height * scale * 0.13;
      out.push({ d: ellipse(cx, y + lw * 0.8, rx, rx * 0.17), fill: "#1b1030", alpha: 0.2, depth: -50 + 0.01, part: "sombra_suelo", layer: "sombra" });
    }
  }
}

// ─── ENTORNOS Y ATREZO ────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Habitación con perspectiva de un punto: pared del fondo, suelo con líneas de fuga, paredes laterales, zócalo, ventana y
 * puerta opcionales. tipo: dormitorio | oficina | aula. → formas (profundidad −100…−50: siempre detrás de los personajes)
 */
export function room({ W = 1080, H = 1920, floorY = 1380, vp = null, palette = PALETTES.atardecer, tipo = "dormitorio", window: win = true, door = true } = {}) {
  const pal = palette, v = vp ?? [W * 0.5, floorY - H * 0.26], ink = pal.ink, lw = 4, out = [];
  const back = { x0: W * 0.14, x1: W * 0.86, y0: H * 0.16, y1: floorY - H * 0.1 };
  out.push({ d: rrect(-10, -10, W + 20, H + 20, 0), fill: pal.bg, depth: -100 });
  out.push({ d: poly([[back.x0, back.y0], [back.x1, back.y0], [back.x1, back.y1], [back.x0, back.y1]]), fill: soft(pal.wall, back.y0, back.y1, 0.06), stroke: ink, lw, depth: -95 });
  out.push({ d: poly([[0, 0], [back.x0, back.y0], [back.x0, back.y1], [0, floorY + H * 0.03]]), fill: shade(pal.wall, -0.08), stroke: ink, lw, depth: -96 });
  out.push({ d: poly([[W, 0], [back.x1, back.y0], [back.x1, back.y1], [W, floorY + H * 0.03]]), fill: shade(pal.wall, -0.12), stroke: ink, lw, depth: -96 });
  out.push({ d: poly([[back.x0, back.y1], [back.x1, back.y1], [W, floorY + H * 0.03], [W, H], [0, H], [0, floorY + H * 0.03]]), fill: soft(pal.floor, back.y1, H, 0.08), stroke: ink, lw, depth: -94 });
  for (let i = 1; i < 6; i++) { const bx = lerp(back.x0, back.x1, i / 6), fx = lerp(-W * 0.2, W * 1.2, i / 6); out.push({ d: `M${f(bx)},${f(back.y1)} L${f(fx)},${f(H)}`, stroke: shade(pal.floor, -0.2), lw: 2, depth: -93 }); }
  out.push({ d: poly([[back.x0, back.y1 - 18], [back.x1, back.y1 - 18], [back.x1, back.y1], [back.x0, back.y1]]), fill: shade(pal.wall, -0.2), depth: -92 });
  const anchors = { floorY, backFloorY: back.y1, wall: back };
  if (win) { const wx = lerp(back.x0, back.x1, tipo === "aula" ? 0.08 : 0.58), wy = back.y0 + (back.y1 - back.y0) * 0.14, ww = (back.x1 - back.x0) * 0.32, wh = (back.y1 - back.y0) * 0.42;
    out.push({ d: rrect(wx, wy, ww, wh, 10), fill: { type: "linear", x0: 0, y0: wy, x1: 0, y1: wy + wh, stops: [[0, "#bfe6ff"], [1, "#fff4d6"]] }, stroke: ink, lw, depth: -90 });
    out.push({ d: `M${f(wx + ww / 2)},${f(wy)} V${f(wy + wh)} M${f(wx)},${f(wy + wh / 2)} H${f(wx + ww)}`, stroke: ink, lw: lw * 0.8, depth: -89 }); anchors.window = { x: wx, y: wy, w: ww, h: wh }; }
  if (door) { const dw = (back.x1 - back.x0) * 0.2, dh = (back.y1 - back.y0) * 0.72, dx = lerp(back.x0, back.x1, tipo === "aula" ? 0.74 : 0.08), dy = back.y1 - dh;
    out.push({ d: rrect(dx, dy, dw, dh, 6), fill: soft(shade(pal.accents[1], 0.35), dy, back.y1, 0.08), stroke: ink, lw, depth: -90 });
    out.push({ d: ellipse(dx + dw * 0.82, dy + dh * 0.52, 7, 7), fill: pal.accents[2], stroke: ink, lw: 2, depth: -89 }); anchors.door = { x: dx, y: dy, w: dw, h: dh }; }
  if (tipo === "aula") { const bx = lerp(back.x0, back.x1, 0.42), by = back.y0 + (back.y1 - back.y0) * 0.12, bw = (back.x1 - back.x0) * 0.28, bh = (back.y1 - back.y0) * 0.36; out.push({ d: rrect(bx, by, bw, bh, 8), fill: "#2f5d50", stroke: ink, lw, depth: -90 }); anchors.board = { x: bx, y: by, w: bw, h: bh }; }
  return Object.assign(out, { anchors, vp: v });
}
/** Calle: edificios en dos capas, acera, calzada y farolas. → formas con anchors.floorY */
export function street({ W = 1080, H = 1920, floorY = 1450, palette = PALETTES.atardecer, seed = 3 } = {}) {
  const pal = palette, ink = pal.ink, out = [], rnd = (i) => { const x = Math.sin(i * 91.7 + seed * 13.1) * 43758.5; return x - Math.floor(x); };
  out.push({ d: rrect(-10, -10, W + 20, H + 20, 0), fill: { type: "linear", x0: 0, y0: 0, x1: 0, y1: floorY, stops: [[0, shade(pal.bg, -0.05)], [1, shade(pal.accents[2], 0.55)]] }, depth: -100 });
  for (const [layer, k] of [[0, 0.55], [1, 0.85]]) { let x = -40; for (let i = 0; x < W + 40; i++) { const w = 140 + rnd(i + layer * 50) * 140, h = H * (0.2 + rnd(i * 3 + layer) * 0.25) * k + (layer ? 0 : 120), c = shade(pal.accents[(i + layer) % 4], layer ? 0.35 : 0.55);
    out.push({ d: rrect(x, floorY - h, w - 8, h + 20, 6), fill: soft(c, floorY - h, floorY, 0.06), stroke: ink, lw: layer ? 4 : 3, depth: -95 + layer * 2 });
    for (let r = 0; r < Math.floor(h / 90); r++) for (let cI = 0; cI < Math.floor((w - 30) / 55); cI++) out.push({ d: rrect(x + 18 + cI * 55, floorY - h + 22 + r * 90, 30, 44, 4), fill: rnd(i + r + cI) > 0.6 ? "#ffe9a8" : shade(c, -0.25), depth: -94 + layer * 2 });
    x += w; } }
  out.push({ d: poly([[0, floorY], [W, floorY], [W, floorY + 70], [0, floorY + 70]]), fill: shade(pal.floor, 0.25), stroke: ink, lw: 4, depth: -90 });
  out.push({ d: poly([[0, floorY + 70], [W, floorY + 70], [W, H], [0, H]]), fill: "#4a4e5c", depth: -91 });
  for (let i = 0; i < 6; i++) out.push({ d: rrect(i * 210 + 30, floorY + 200, 110, 16, 6), fill: "#f2f2f2", depth: -89 });
  return Object.assign(out, { anchors: { floorY } });
}

/** Escala del atrezo a la medida del personaje dibujado a `scale`: la silla para que siente con los pies en el suelo, la
 *  mesa a la altura de su cintura sentado. → s para prop(name, { s }). */
export function propScaleFor(ch, name, scale = 1) {
  const B = ch.body;
  if (name === "silla") return ((B.shin + B.ankleH + B.rThigh[1] * 0.6) * scale) / 190;
  if (name === "escritorio") return ((B.shin + B.ankleH + B.torso * 0.42) * scale) / 300;
  if (name === "cama") return ((B.thigh * 0.85) * scale) / 220;
  if (name === "puerta") return ((B.height * 0.5) * scale) / 260;     // pomo a la altura de la cadera/mano
  return scale;
}

/**
 * Atrezo modular. name: escritorio | silla | computadora | portatil | telefono | cama | estanteria | lampara | planta |
 * puerta | ventana | pizarra. x = centro, floorY = suelo (o tablero para objetos de mesa), s = escala, color = principal.
 * → { shapes, anchors } — anchors da los puntos de contacto reales (seatY, topY, screen…) para anatomy.solveContacts.
 */
export function prop(name, { x = 540, floorY = 1380, s = 1, color = "#c98b5a", palette = PALETTES.atardecer, depth = 1, screen = null, surface = 0, look = {} } = {}) {
  const ink = palette.ink, lw = 4 * Math.max(0.6, s), out = [], an = {}, S = (v) => v * s;
  const add = (d, fill, dd = 0, st = ink) => out.push({ d, fill, stroke: st, lw, depth: depth + dd });
  switch (name) {
    case "escritorio": {
      const w = S(520), h = S(300), top = floorY - h, th = S(36) * (look.tablero ?? 1), leg = S(30) * (look.patas ?? 1);
      an.topY = top; an.width = w;
      if (surface > 0) {
        // MESA en perspectiva oblicua (la MISMA de teclado y taza): el fondo se aleja hacia arriba-derecha. Se ven la tapa, el borde frontal y
        // el canto de la derecha; las cuatro patas nacen de las esquinas (las de atrás, más oscuras, quedan tras el tablero y el personaje).
        const sk = surface * (PERSP.recede.x / -PERSP.recede.y), xL = x - w / 2, xR = x + w / 2, dk = shade(color, -0.18);
        const lx = (px, back) => back ? px + sk : px, ly = (back) => back ? -surface : 0;   // desplazamiento del fondo
        for (const [px, back] of [[xL + leg * 0.7, true], [xR - leg * 0.7, true]]) add(rrect(lx(px, back) - leg / 2, top + th - surface, leg, h - th, S(6)), dk, -0.3);   // patas traseras
        add(poly([[xR, top], [xR + sk, top - surface], [xR + sk, top - surface + th], [xR, top + th]]), shade(color, -0.1), 0.12);       // canto derecho
        add(poly([[xL, top], [xR, top], [xR + sk, top - surface], [xL + sk, top - surface]]), shade(color, 0.12), 0.15);               // tapa
        add(rrect(xL, top, w, th, S(6)), soft(color, top, top + th, 0.12), 0.2);                                                        // borde frontal (alineado con el frente de la tapa)
        for (const px of [xL + leg * 0.7, xR - leg * 0.7]) add(rrect(px - leg / 2, top + th, leg, h - th, S(6)), shade(color, -0.15), 0.18);   // patas delanteras hasta el suelo
        an.surface = { y0: top, y1: top - surface, skew: sk / surface, x0: xL, x1: xR };
        // DESGASTE (variantes de la biblioteca: «viejo»…): vetas, rayones, un cerco de taza y el canto astillado, todo sobre el MISMO plano de la tapa
        const dg = look.desgaste ?? 0, vetas = look.vetas ?? 0;
        if (dg > 0 || vetas > 0) {
          let sd = 7; const rnd = () => ((sd = (sd * 16807) % 2147483647) / 2147483647), on = (u, v) => P(xL + u * w + sk * v, top - surface * v), line = (a, b, st, lw2, al = 1) => out.push({ d: `M${f(a.x)},${f(a.y)} L${f(b.x)},${f(b.y)}`, stroke: st, lw: lw2, alpha: al, depth: depth + 0.17 });
          for (let k = 0; k < Math.round(4 + 8 * vetas); k++) { const v = 0.06 + 0.88 * rnd(), u0 = rnd() * 0.5, u1 = u0 + 0.2 + rnd() * 0.4; line(on(u0, v), on(Math.min(u1, 0.98), v), shade(color, -0.22), 1.6 * Math.max(0.6, s), 0.55); }   // vetas paralelas al borde frontal
          for (let k = 0; k < Math.round(dg * 7); k++) { const u = 0.05 + 0.85 * rnd(), v = 0.1 + 0.8 * rnd(), a = on(u, v), b = on(u + 0.04 + rnd() * 0.05, v + (rnd() - 0.5) * 0.12); line(a, b, shade(color, -0.4), 1.8 * Math.max(0.6, s), 0.7); }   // rayones
          if (dg > 0.3) { const c = on(0.72, 0.5); out.push({ d: ellipse(c.x, c.y, S(30), S(30) * 0.28), stroke: shade(color, -0.35), lw: 2.4 * Math.max(0.6, s), alpha: 0.6, depth: depth + 0.17 }); }   // cerco de una taza
          if (dg > 0.5) out.push({ d: poly([[xL, top], [xL + S(34), top], [xL + S(22), top + S(14)], [xL, top + S(20)]]), fill: shade(color, -0.45), depth: depth + 0.25 });   // esquina astillada
          if (dg > 0.2) line(P(xL + S(6), top + th - S(7)), P(xR - S(6), top + th - S(7)), shade(color, -0.3), 2 * Math.max(0.6, s), 0.5);   // canto gastado
        }
      } else {
        add(rrect(x - w / 2, top, w, th, S(10)), soft(color, top, top + th, 0.12), 0.2); for (const k of [-1, 1]) add(rrect(x + k * (w / 2 - S(40)) - S(18), top + S(30), S(36), h - S(30), S(8)), shade(color, -0.15)); add(rrect(x + S(40), top + th, S(180), S(110), S(8)), shade(color, -0.05), 0.1);
      }
      break; }
    case "silla": { const seat = floorY - S(190); add(rrect(x - S(110), seat, S(220), S(34), S(12)), soft(color, seat, seat + S(34), 0.12), 0.2); add(rrect(x - S(120), seat - S(260), S(40), S(270), S(14)), shade(color, -0.1), -0.3); add(rrect(x - S(12), seat + S(30), S(24), S(130), S(8)), "#55555f"); add(`M${f(x - S(80))},${f(floorY - S(6))} L${f(x + S(80))},${f(floorY - S(6))}`, null, 0, ink); an.seatY = seat; an.seatX = x; break; }
    case "computadora": { const by = floorY; add(rrect(x - S(150), by - S(230), S(300), S(190), S(14)), "#2b2d3a", 0.1); add(rrect(x - S(132), by - S(214), S(264), S(156), S(8)), screen ?? { type: "linear", x0: 0, y0: by - S(214), x1: 0, y1: by - S(58), stops: [[0, "#6ee7ff"], [1, "#7f5af0"]] }, 0.15, null); add(rrect(x - S(22), by - S(44), S(44), S(40), S(6)), "#3a3c4a", 0.05); add(rrect(x - S(160), by - S(10), S(220), S(14), S(6)), "#d9dbe6", 0.2); an.screen = { x: x - S(132), y: by - S(214), w: S(264), h: S(156) }; break; }
    case "portatil": { const by = floorY; add(poly([[x - S(150), by], [x + S(150), by], [x + S(120), by - S(18)], [x - S(120), by - S(18)]]), "#c9ccd8", 0.2); add(rrect(x - S(120), by - S(190), S(240), S(172), S(12)), "#2b2d3a", 0.1); add(rrect(x - S(106), by - S(176), S(212), S(144), S(6)), screen ?? "#7fdcff", 0.15, null); an.screen = { x: x - S(106), y: by - S(176), w: S(212), h: S(144) }; break; }
    case "teclado": { const w = S(300), h = S(26), top = floorY - h; add(rrect(x - w / 2, top, w, h, S(8)), soft("#d9dbe6", top, floorY, 0.1), 0.2); for (let r = 0; r < 2; r++) for (let k = 0; k < 9; k++) add(rrect(x - w / 2 + S(14) + k * S(31), top + S(4) + r * S(10), S(26), S(8), S(2)), "#ffffff", 0.25, null); an.keys = { x0: x - w / 2 + S(20), x1: x + w / 2 - S(20), y: top + S(4) }; an.grip = { x, y: top + S(4) }; break; }
    case "raton": { const top = floorY - S(26); add(ellipse(x, top + S(13), S(26), S(15)), soft("#e9ebf2", top, floorY, 0.12), 0.2); add(`M${f(x + S(8))},${f(top + S(2))} L${f(x + S(8))},${f(top + S(12))}`, null, 0.25); an.grip = { x, y: top + S(4) }; break; }
    case "taza": { const top = floorY - S(70); add(rrect(x - S(30), top, S(60), S(70), S(10)), soft(color, top, floorY, 0.12), 0.2); add(`M${f(x + S(30))},${f(top + S(16))} Q${f(x + S(58))},${f(top + S(18))} ${f(x + S(56))},${f(top + S(36))} Q${f(x + S(54))},${f(top + S(54))} ${f(x + S(30))},${f(top + S(52))}`, null, 0.15); an.grip = { x: x + S(48), y: top + S(34) }; an.body = { x, y: top + S(35) }; break; }
    case "telefono": { add(rrect(x - S(40), floorY - S(150), S(80), S(150), S(16)), "#26262e", 0.1); add(rrect(x - S(32), floorY - S(138), S(64), S(118), S(8)), screen ?? "#9ef0ff", 0.15, null); an.screen = { x: x - S(32), y: floorY - S(138), w: S(64), h: S(118) }; an.grip = { x, y: floorY - S(60) }; break; }
    case "cama": { const top = floorY - S(220); add(rrect(x - S(330), top, S(660), S(140), S(30)), soft(color, top, top + S(140), 0.1), 0.1); add(rrect(x - S(300), top - S(50), S(200), S(70), S(30)), "#ffffff", 0.2); add(rrect(x - S(340), top - S(150), S(40), S(370), S(14)), shade(color, -0.2), -0.2); add(rrect(x - S(320), top + S(130), S(640), S(30), S(10)), shade(color, -0.25), 0); an.bedY = top; an.pillow = [x - S(200), top - S(20)]; break; }
    case "estanteria": { const h = S(560), w = S(300), y0 = floorY - h; add(rrect(x - w / 2, y0, w, h, S(10)), shade(color, -0.1), 0); for (let i = 1; i < 4; i++) add(rrect(x - w / 2 + S(12), y0 + i * h / 4 - S(10), w - S(24), S(14), S(4)), shade(color, -0.3), 0.1); for (let i = 0; i < 9; i++) { const sh = i % 3, k = Math.floor(i / 3); add(rrect(x - w / 2 + S(26) + sh * S(80) + (k % 2) * S(16), y0 + k * h / 4 + S(40), S(46), h / 4 - S(56), S(6)), palette.accents[(i + k) % 4], 0.12); } break; }
    case "lampara": { add(`M${f(x)},${f(floorY)} V${f(floorY - S(360))}`, null, 0); add(poly([[x - S(70), floorY - S(360)], [x + S(70), floorY - S(360)], [x + S(40), floorY - S(450)], [x - S(40), floorY - S(450)]]), palette.accents[2], 0.1); add(ellipse(x, floorY - S(4), S(60), S(14)), "#3a3c4a"); an.light = [x, floorY - S(360)]; break; }
    case "planta": { add(poly([[x - S(60), floorY], [x + S(60), floorY], [x + S(75), floorY - S(110)], [x - S(75), floorY - S(110)]]), shade(palette.accents[0], 0.1), 0.1); for (const k of [-1, -0.3, 0.4, 1]) add(ellipse(x + k * S(55), floorY - S(190) + Math.abs(k) * S(40), S(36), S(90), k * 0.5), shade(palette.accents[3], -0.05 * k), 0); break; }
    case "puerta": { add(rrect(x - S(110), floorY - S(520), S(220), S(520), S(10)), soft(color, floorY - S(520), floorY, 0.08), 0); add(ellipse(x + S(80), floorY - S(260), S(10), S(10)), palette.accents[2], 0.1); an.handle = [x + S(80), floorY - S(260)]; an.grip = { x: x + S(80), y: floorY - S(260) }; break; }
    case "ventana": { add(rrect(x - S(150), floorY - S(320), S(300), S(240), S(12)), { type: "linear", x0: 0, y0: floorY - S(320), x1: 0, y1: floorY - S(80), stops: [[0, "#bfe6ff"], [1, "#fff4d6"]] }, 0); add(`M${f(x)},${f(floorY - S(320))} V${f(floorY - S(80))}`, null, 0.1); break; }
    case "pizarra": { add(rrect(x - S(300), floorY - S(380), S(600), S(320), S(12)), "#2f5d50", 0); add(rrect(x - S(310), floorY - S(70), S(620), S(20), S(8)), shade(color, -0.1), 0.1); an.board = { x: x - S(290), y: floorY - S(370), w: S(580), h: S(300) }; break; }
  }
  return { shapes: out, anchors: an };
}

// ─── EFECTOS Y TIPOGRAFÍA ANIMADA ─────────────────────────────────────────────────────────────────────────────────────
export const fx = {
  /** Líneas de velocidad hacia el centro (énfasis, sorpresa). u 0..1 progreso. */
  speedLines: ([cx, cy], { n = 22, r0 = 260, r1 = 1300, u = 1, color = "#ffffff", depth = 50 } = {}) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 + i * 0.37, a0 = r0 + (i % 3) * 40, a1 = lerp(a0, r1, u); return { d: `M${f(cx + Math.cos(a) * a0)},${f(cy + Math.sin(a) * a0)} L${f(cx + Math.cos(a) * a1)},${f(cy + Math.sin(a) * a1)}`, stroke: color, lw: 6 + (i % 3) * 3, alpha: 0.75, depth }; }),
  /** Estallido de impacto (cómic) con su escala (usa M.pop). */
  burst: ([cx, cy], { r = 160, k = 1, color = "#ffd166", ink = "#241a2a", n = 12, depth = 49 } = {}) => [{ d: poly(Array.from({ length: n * 2 }, (_, i) => { const a = (i / (n * 2)) * Math.PI * 2, rr = r * k * (i % 2 ? 0.62 : 1); return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]; })), fill: color, stroke: ink, lw: 6, depth }],
  /** Destello de 4 puntas. */
  sparkle: ([cx, cy], { r = 28, k = 1, color = "#ffffff", depth = 51 } = {}) => [{ d: poly([[cx, cy - r * k], [cx + r * 0.22 * k, cy - r * 0.22 * k], [cx + r * k, cy], [cx + r * 0.22 * k, cy + r * 0.22 * k], [cx, cy + r * k], [cx - r * 0.22 * k, cy + r * 0.22 * k], [cx - r * k, cy], [cx - r * 0.22 * k, cy - r * 0.22 * k]]), fill: color, depth }],
  /** Marcas de emoción sobre la cabeza: «!», «?», gota de sudor, enfado. */
  emote: (kind, [cx, cy], { size = 70, k = 1, ink = "#241a2a", depth = 52 } = {}) => kind === "gota" ? [{ d: `M${f(cx)},${f(cy - size * 0.6 * k)} Q${f(cx + size * 0.35 * k)},${f(cy + size * 0.1 * k)} ${f(cx)},${f(cy + size * 0.3 * k)} Q${f(cx - size * 0.35 * k)},${f(cy + size * 0.1 * k)} ${f(cx)},${f(cy - size * 0.6 * k)} Z`, fill: "#8fd3ff", stroke: ink, lw: 4, depth }]
    : [{ text: kind === "enfado" ? "💢" : kind, x: cx, y: cy, size: size * k, fill: kind === "!" ? "#ff4d4d" : "#ffffff", stroke: ink, lw: 10, depth, weight: 900 }],
  /** Texto cinético: cada palabra aparece con rebote, una tras otra (t0 = inicio, gap entre palabras). */
  kinetic: (text, { x = 540, y = 560, t, t0 = 0, gap = 0.12, size = 96, fill = "#ffffff", stroke = "#241a2a", maxW = 860, depth = 60 } = {}) => {
    const words = String(text).split(/\s+/), lines = [[]]; let w = 0;
    for (const wd of words) { const ww = (wd.length + 1) * size * 0.56; if (w + ww > maxW && lines.at(-1).length) { lines.push([]); w = 0; } lines.at(-1).push(wd); w += ww; }
    const out = []; let i = 0;
    const cw = size * 0.63, sp = size * 0.4, wOf = (wd) => wd.length * cw;
    lines.forEach((ln, li) => { const lineW = ln.reduce((n, wd) => n + wOf(wd), 0) + sp * (ln.length - 1); let cx = x - lineW / 2; for (const wd of ln) { const ww = wOf(wd), k = M.pop(t, t0 + i * gap, 0.32); if (k > 0.01) out.push({ text: wd, x: cx + ww / 2, y: y + li * size * 1.12 + (1 - Math.min(1, k)) * 30, size: size * Math.max(0.01, k), fill, stroke, lw: size * 0.16, depth, weight: 900 }); cx += ww + sp; i++; } });
    return out;
  },
};

// ─── HOJAS DE CONTROL (SVG) ───────────────────────────────────────────────────────────────────────────────────────────
const grid = (items, cell, cols, draw, label) => { const out = []; items.forEach((it, i) => { const cx = (i % cols) * cell + cell / 2, cy = Math.floor(i / cols) * cell * 1.2; out.push(...draw(it, cx, cy), { text: label(it), x: cx, y: cy + cell * 1.12, size: 26, fill: "#333", weight: 700, depth: 99 }); }); return out; };
/** Hoja de personaje: frente, tres cuartos, perfil y espalda a la misma escala. */
export function characterSheet(ch, { cell = 420 } = {}) {
  const views = ["frente", "tres", "perfil", "espalda"];
  const shapes = grid(views, cell, 4, (v, cx, cy) => drawCharacter(ch, ch.pose(A.POSES.de_pie(), { view: v }), { x: cx, y: cy + cell, scale: (cell * 0.9) / ch.body.height / 1.25, view: v, expression: "feliz", hands: { L: "abierta", R: "abierta" } }), (v) => v);
  return toSVG(shapes, { w: cell * 4, h: cell * 1.25, bg: "#f6f3ec" });
}
/** Hoja de expresiones (todas las de EXPRESSIONS). */
export function expressionSheet(ch, { cell = 300 } = {}) {
  const ex = Object.keys(EXPRESSIONS), cols = 5;
  const shapes = grid(ex, cell, cols, (e, cx, cy) => { const sk = ch.pose(A.POSES.de_pie(), { view: "tres" }), sc = (cell * 0.62) / ch.headPx, hy = sk.joints.head.y * sc; return drawCharacter(ch, sk, { x: cx, y: cy + cell * 0.62 - hy, scale: sc, view: "tres", expression: e, headOnly: true }); }, (e) => e);
  return toSVG(shapes, { w: cell * cols, h: Math.ceil(ex.length / cols) * cell * 1.2 + 40, bg: "#f6f3ec" });
}
/** Hoja de bocas (visemas) para el lip sync. */
export function mouthSheet(ch, { cell = 240 } = {}) {
  const vs = ["X", "A", "E", "I", "O", "U", "M", "F"], cols = 8;
  const shapes = grid(vs, cell, cols, (v, cx, cy) => { const sk = ch.pose(A.POSES.de_pie(), { view: "frente" }), sc = (cell * 0.62) / ch.headPx, hy = sk.joints.head.y * sc; return drawCharacter(ch, sk, { x: cx, y: cy + cell * 0.62 - hy, scale: sc, view: "frente", expression: "neutral", mouth: v, headOnly: true }); }, (v) => (v === "X" ? "reposo" : v));
  return toSVG(shapes, { w: cell * cols, h: cell * 1.25, bg: "#f6f3ec" });
}
/** Previsualización de poses (biblioteca de anatomy.js) con el personaje vestido. */
export function poseSheet(ch, names = ["de_pie", "caminar", "correr", "sentado", "arrodillado", "brazos_cruzados", "alcanzar", "sostener"], { cell = 300 } = {}) {
  const cols = 4;
  const shapes = grid(names, cell, cols, (n, cx, cy) => { const sk = ch.pose(A.POSES[n]({ phase: 0.2 })), sc = (cell * 0.85) / ch.body.height / 1.2; return drawCharacter(ch, sk, { x: cx, y: cy + cell, scale: sc, view: "tres", expression: n === "correr" ? "determinado" : "neutral", hands: { L: "relajada", R: n === "alcanzar" ? "senalar" : n === "sostener" ? "sostener" : "relajada" } }); }, (n) => n);
  return toSVG(shapes, { w: cell * cols, h: Math.ceil(names.length / cols) * cell * 1.2 + 40, bg: "#f6f3ec" });
}
/** Hoja de manos. */
export function handSheet(ch, { cell = 180 } = {}) {
  const shapes = grid(HAND_POSES, cell, 6, (p, cx, cy) => handShapes(P(cx - cell * 0.25, cy + cell * 0.55), -0.3, cell * 0.55, p, { fill: ch.skin, ink: ch.ink, lw: 3, depth: 1 }), (p) => p);
  return toSVG(shapes, { w: cell * 6, h: cell * 1.25, bg: "#f6f3ec" });
}

/** Recuadro de lo que REALMENTE se dibuja (formas de drawCharacter/prop): [x0, y0, x1, y1]. Los arcos se expanden por su
 *  radio (conservador). Sirve para montar hojas sin solapes y comprobar que cada celda contiene solo su personaje. */
export function shapesBBox(shapes) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y, r = 0) => { x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); };
  for (const s of shapes) {
    if (s.text != null) { add(s.x, s.y, (s.size ?? 20) * 0.6); continue; }
    if (!s.d || s.layer === "sombra") continue;   // las sombras son acabado: no cuentan para el espacio que ocupa el personaje
    const lw = (s.lw ?? 0) / 2; let cur = [0, 0];
    for (const [, cmd, args] of s.d.matchAll(/([MLQCTSAHVZmlqctsahvz])([^MLQCTSAHVZmlqctsahvz]*)/g)) {
      const n = (args.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
      if (cmd === "A") for (let i = 0; i + 6 < n.length; i += 7) {
        // media elipse (como ellipse()): el centro es el punto medio entre el inicio y el final del arco
        const [rx, ry, rot] = [n[i], n[i + 1], n[i + 2] * Math.PI / 180], ex = n[i + 5], ey = n[i + 6], cx = (cur[0] + ex) / 2, cy = (cur[1] + ey) / 2;
        const hx = Math.hypot(rx * Math.cos(rot), ry * Math.sin(rot)), hy = Math.hypot(rx * Math.sin(rot), ry * Math.cos(rot));
        add(cx - hx, cy - hy, lw); add(cx + hx, cy + hy, lw); cur = [ex, ey];
      }
      else if (cmd === "H" || cmd === "V" || cmd === "Z" || cmd === "z") continue;
      else { for (let i = 0; i + 1 < n.length; i += 2) add(n[i], n[i + 1], lw); if (n.length >= 2) cur = [n.at(-2), n.at(-1)]; }
    }
  }
  return [x0, y0, x1, y1];
}
