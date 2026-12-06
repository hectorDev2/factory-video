// SUSTITUCIÓN DE DIBUJOS para las interacciones con objetos (técnica de animación 2D): para cada objeto y su ángulo de cámara
// (tres cuartos ligeramente elevada) hay un DIBUJO DE MANO diseñado a propósito. El objeto se coloca primero; el dibujo dice
// dónde va la muñeca, qué dedos se ven y qué parte de la mano queda detrás del objeto; el brazo se anima por IK hasta esa
// muñeca. La distancia en píxeles es una comprobación adicional: lo que manda es que se LEA la acción.
//
//   const kb = keyboard3q({ o, u, fc, a })            // teclado plano sobre el tablero, con teclas visibles
//   const h = holdReach(ch, sk, "R", "raton", { o }, place, { t })   // → { sk, hold, error, ok, tooFar }
//   drawCharacter(ch, h.sk, { ...place, hands: { R: { hold: h.hold } } })   // dibuja mano + objeto en su orden
//
// Unidades: u = ancho de la muñeca en px del cuadro (B.rFore[1] * 2 * scale). Marco local de cada objeto: X hacia delante
// (lejos del personaje, según facing), Y hacia arriba.
import * as A from "../anatomy.js";

const P = (x, y) => ({ x, y }), add = (a, b) => P(a.x + b.x, a.y + b.y), sub = (a, b) => P(a.x - b.x, a.y - b.y), mul = (a, k) => P(a.x * k, a.y * k);
const len = (a) => Math.hypot(a.x, a.y), nrm = (a) => mul(a, 1 / (len(a) || 1)), dist = (a, b) => len(sub(a, b));
const f = (v) => String(Math.round(v * 10) / 10);

/** Catmull-Rom → Bézier (curva suave por los puntos). */
export function smooth(pts, closed = true) {
  const n = pts.length, g = (i) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${f(pts[0].x)},${f(pts[0].y)}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
    d += ` C${f(p1.x + (p2.x - p0.x) / 6)},${f(p1.y + (p2.y - p0.y) / 6)} ${f(p2.x - (p3.x - p1.x) / 6)},${f(p2.y - (p3.y - p1.y) / 6)} ${f(p2.x)},${f(p2.y)}`;
  }
  return d + (closed ? " Z" : "");
}
/** Dedo (o asa): tubo por una línea de puntos, ancho w0 → w1, punta redondeada. */
export function tube(pts, w0, w1 = w0 * 0.85) {
  const n = pts.length, L = [], R = [];
  pts.forEach((p, i) => {
    const t = nrm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])), nn = P(-t.y, t.x), w = (w0 + (w1 - w0) * (i / (n - 1))) / 2;
    L.push(add(p, mul(nn, w))); R.push(add(p, mul(nn, -w)));
  });
  const t0 = nrm(sub(pts[1], pts[0])), t1 = nrm(sub(pts[n - 1], pts[n - 2]));
  return smooth([add(pts[0], mul(t0, -w0 * 0.3)), ...L, add(pts[n - 1], mul(t1, w1 * 0.5)), ...R.reverse()]);
}
/** Las manos cartoon se exageran: el dibujo de mano y su objeto miden HAND_K × el ancho de la muñeca. */
export const HAND_K = 1.4;
/** Cámara compartida del estilo (tres cuartos algo elevada): hacia dónde se aleja en pantalla una superficie horizontal y
 *  cuánto se aplastan los círculos vistos desde arriba. Mesa, teclado, taza y asientos usan LA MISMA. */
export const PERSPECTIVA = { recede: { x: 0.6, y: -0.8 }, elev: 0.28 };
const frame = (o, u, fc) => (X, Y) => P(o.x + X * u * fc, o.y - Y * u);
/** Borde de la muñeca perpendicular al antebrazo real (la mano nace del ancho del brazo, sin costura). */
function wristEdge(w, from, u, fdir, uw = u / HAND_K) {
  u = uw;
  const d = fdir != null ? P(Math.cos(fdir), Math.sin(fdir)) : nrm(sub(w, from)), p = P(-d.y, d.x);
  const a = add(w, mul(p, u * 0.5)), b = add(w, mul(p, -u * 0.5));
  return a.y < b.y ? [a, b] : [b, a];   // [arriba, abajo]
}

// ─── Teclado plano en tres cuartos elevada ────────────────────────────────────────────────────────────────────────────
/**
 * Teclado tumbado sobre el tablero, visto desde arriba en tres cuartos: se ven las teclas. o = esquina del lado del
 * personaje y más cerca de cámara (sobre el tablero); a = dirección (en pantalla) de su lado largo, que se aleja de cámara;
 * L, D = largo y fondo en u. → { shapes, slot(s, dx) → punto sobre las teclas (s 0..1 a lo largo, dx 0..1 hacia delante) }
 */
export function keyboard3q({ o, u, fc = 1, a = PERSPECTIVA.recede, L = 3.4, D = 1.3, color = "#d9dbe6", ink = "#1c1730", lw = 3, depth = 0 }) {
  const A_ = mul(nrm(a), u), B_ = P(fc * u, 0), at = (s, d) => add(o, add(mul(A_, s * L), mul(B_, d * D)));
  const shapes = [];
  const c = [at(0, 0), at(0, 1), at(1, 1), at(1, 0)];
  const lip = P(0, u * 0.16);   // grosor: la cara que da a cámara
  shapes.push({ d: `M${f(c[0].x)},${f(c[0].y)} L${f(c[1].x)},${f(c[1].y)} L${f(c[1].x + lip.x)},${f(c[1].y + lip.y)} L${f(c[0].x + lip.x)},${f(c[0].y + lip.y)} Z`, fill: "#a9acbb", stroke: ink, lw, depth: depth - 0.01, obj: true });
  shapes.push({ d: `M${c.map((q) => `${f(q.x)},${f(q.y)}`).join(" L")} Z`, fill: color, stroke: ink, lw, depth, obj: true });
  const rows = 4, cols = 11, m = 0.07;
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    const s0 = m + (k / cols) * (1 - 2 * m), s1 = s0 + (1 - 2 * m) / cols * 0.8, d0 = m + (r / rows) * (1 - 2 * m), d1 = d0 + (1 - 2 * m) / rows * 0.75;
    const q = [at(s0, d0), at(s0, d1), at(s1, d1), at(s1, d0)];
    shapes.push({ d: `M${q.map((p) => `${f(p.x)},${f(p.y)}`).join(" L")} Z`, fill: "#ffffff", stroke: ink, lw: lw * 0.35, depth: depth + 0.002, obj: true });
  }
  return { shapes, at, u, fc, A: A_, B: B_, L, D };
}

// ─── Dibujos de mano por interacción ──────────────────────────────────────────────────────────────────────────────────
// Cada uno → { wrist, from (de dónde llega el antebrazo, para orientar la muñeca), contact (punto que debe tocar),
//               parts: [{ d, part: 'palma'|'dedo'|'objeto', rel (orden: <0 detrás del objeto), fill? }] }
export const HOLDS = {
  /** Ratón sobre la mesa: el dorso es una curva continua desde la muñeca que cubre el ratón; índice sobre el botón,
   *  corazón detrás, pulgar al costado (solo la mano cercana lo muestra). o = parte trasera del ratón, sobre el tablero. */
  raton({ o, u, fc = 1, side = "R", near = "R", t = 0, fdir = null, color = "#e9ebf2" }) {
    const L = frame(o, u, fc), click = Math.max(0, Math.sin(t * Math.PI * 3)) ** 10;
    const wrist = L(-0.42, 0.5), from = L(-1.5, 1.05), [wt, wb] = wristEdge(wrist, from, u, fdir);
    const mouse = [L(0, 0.03), L(0.05, 0.28), L(0.4, 0.5), L(0.86, 0.47), L(1.25, 0.27), L(1.4, 0.08), L(1.3, 0), L(0.12, 0)];
    const parts = [
      { d: smooth(mouse), part: "objeto", fill: color, rel: 0 },
      { d: `M${f(L(1.0, 0.44).x)},${f(L(1.0, 0.44).y)} L${f(L(1.36, 0.15).x)},${f(L(1.36, 0.15).y)}`, part: "objeto", fill: null, rel: 0.01, thin: true },
      { d: smooth([wt, L(0.08, 0.95), L(0.58, 0.92), L(0.95, 0.72), L(0.98, 0.54), L(0.6, 0.5), L(0.18, 0.4), wb]), part: "palma", rel: 0.1 },
      { d: tube([L(0.8, 0.78), L(1.08, 0.66), L(1.27, 0.48)], u * 0.22), part: "dedo", rel: 0.12, shade: -0.07 },
      { d: tube([L(0.85, 0.63), L(1.13, 0.5 + 0.06 * click), L(1.32, 0.3 + 0.1 * click)], u * 0.24), part: "dedo", rel: 0.14 },
    ];
    // pulgar al costado del ratón: delante si es la mano cercana, detrás del ratón si es la lejana
    parts.push({ d: tube([L(0.12, 0.34), L(0.3, 0.22), L(0.48, 0.2)], u * 0.21), part: "dedo", rel: side === near ? 0.16 : -0.05 });
    return { wrist, from, contact: L(1.3, 0.3), parts, click };
  },
  /** Taza sujeta por el asa (el asa mira a la mano): primero los dedos que pasan por detrás del asa, luego la taza, luego el
   *  dorso y el pulgar encima del asa. o = centro del asa. */
  taza({ o, u, fc = 1, side = "R", near = "R", fdir = null, color = "#ff7a59", coffee = "#5a3a2a", agarre = 1, pinza = null }) {
    const L = frame(o, u, fc), wrist = L(-0.78, 0.02), from = L(-1.9, -0.55), [wt, wb] = wristEdge(wrist, from, u, fdir);
    const ell = (cx, cy, rx, ry) => { const c = L(cx, cy); return `M${f(c.x - rx * u)},${f(c.y)} A${f(rx * u)},${f(ry * u)} 0 1 1 ${f(c.x + rx * u)},${f(c.y)} A${f(rx * u)},${f(ry * u)} 0 1 1 ${f(c.x - rx * u)},${f(c.y)} Z`; };
    const b0 = L(0.32, 0.62), b1 = L(0.32, -0.5), b2 = L(1.38, -0.5), b3 = L(1.38, 0.62), bc = L(0.85, -0.78);
    const body = `M${f(b0.x)},${f(b0.y)} L${f(b1.x)},${f(b1.y)} Q${f(bc.x)},${f(bc.y)} ${f(b2.x)},${f(b2.y)} L${f(b3.x)},${f(b3.y)} Z`;
    const clampGrip = Math.max(0, Math.min(1, agarre));
    if (pinza != null) {
      const close = Math.max(0, Math.min(1, pinza));
      const parts = [
        { d: body, part: "objeto", fill: color, rel: 0 },
        { d: ell(0.85, 0.62, 0.53, 0.53 * PERSPECTIVA.elev), part: "objeto", fill: color, rel: 0.01 },
        { d: ell(0.85, 0.62, 0.42, 0.42 * PERSPECTIVA.elev * 0.9), part: "objeto", fill: coffee, rel: 0.02 },
        { d: tube([L(0.34, 0.47), L(-0.16, 0.5), L(-0.64, 0.38), L(-0.7, 0.05), L(-0.64, -0.3), L(-0.16, -0.44), L(0.34, -0.36)], u * 0.14, u * 0.14), part: "objeto", role: "asa", fill: color, rel: 0.03 },
        // Palma y dedos restantes quedan detrás de la taza para que no compitan con el gesto de pinza.
        { d: smooth([wt, L(-0.86, 0.34), L(-0.62, 0.47), L(-0.42, 0.43), L(-0.34, 0.2), L(-0.38, -0.18), L(-0.55, -0.38), L(-0.82, -0.29), wb]), part: "palma", role: "mano_detras", rel: -0.04 },
        // Índice rodea el canto exterior del asa; su yema apunta hacia el pulgar.
        { d: tube([L(-0.72, 0.18), L(-0.48, 0.16), L(-0.3, 0.12), L(-0.2, 0.04), L(-0.29, -0.05), L(-0.43, -0.03)], u * 0.15, u * 0.13), part: "dedo", role: "pinza_indice", rel: 0.14 },
        // Pulgar llega desde el lado opuesto. Un hueco pequeño persiste hasta el último instante de cierre.
        { d: tube([L(-0.66, 0.43), L(-0.48, 0.49), L(-0.3, 0.39), L(-0.19, 0.3 - 0.2 * close)], u * 0.18, u * 0.15), part: "dedo", role: "pinza_pulgar", rel: side === near ? 0.17 : -0.07 },
      ];
      const thumb = parts.pop(); parts.push(thumb);
      return { wrist, from, contact: L(-0.2, 0.1), parts };
    }
    const parts = [
      { d: body, part: "objeto", fill: color, rel: 0 },
      { d: ell(0.85, 0.62, 0.53, 0.53 * PERSPECTIVA.elev), part: "objeto", fill: color, rel: 0.01 },
      { d: ell(0.85, 0.62, 0.42, 0.42 * PERSPECTIVA.elev * 0.9), part: "objeto", fill: coffee, rel: 0.02 },
      // Asa completa detrás de la mano: las dos uniones permanecen visibles y el centro queda oculto al cerrar.
      { d: tube([L(0.34, 0.47), L(-0.16, 0.5), L(-0.64, 0.38), L(-0.7, 0.05), L(-0.64, -0.3), L(-0.16, -0.44), L(0.34, -0.36)], u * 0.14, u * 0.14), part: "objeto", role: "asa", fill: color, rel: 0.03 },
      // Silueta continua muñeca→nudillos→dedos: el contorno exterior no se fragmenta en tubos separados.
      { d: smooth([wt, L(-0.62, 0.46), L(-0.46, 0.62), L(-0.26, 0.67), L(-0.08, 0.62), L(0.03, 0.5), L(-0.02, 0.42), L(-0.2, 0.43), L(-0.3, 0.34), L(-0.26, 0.23), L(-0.08, 0.2), L(0.02, 0.1), L(-0.03, 0.01), L(-0.22, 0.03), L(-0.32, -0.06), L(-0.28, -0.17), L(-0.1, -0.2), L(-0.03, -0.29), L(-0.1, -0.4), L(-0.32, -0.43), L(-0.5, -0.35), wb]), part: "palma", role: "mano", rel: 0.1 },
      // Pulgar apoyado arriba del asa. Su trayectoria cierra progresivamente, sin mover la muñeca.
      { d: tube([L(-0.62, 0.43), L(-0.48, 0.72), L(-0.22 + 0.1 * clampGrip, 0.69 - 0.16 * clampGrip), L(-0.08, 0.54)], u * 0.19, u * 0.16), part: "dedo", role: "pulgar", rel: side === near ? 0.16 : -0.07 },
      // Tres pliegues cortos nacen en las yemas y terminan antes del dorso.
      { d: `M${f(L(-0.22,0.37).x)},${f(L(-0.22,0.37).y)} Q${f(L(-0.12,0.32).x)},${f(L(-0.12,0.32).y)} ${f(L(-0.08,0.25).x)},${f(L(-0.08,0.25).y)}`, part: "dedo", role: "pliegue1", rel: 0.18, thin: true },
      { d: `M${f(L(-0.25,0.1).x)},${f(L(-0.25,0.1).y)} Q${f(L(-0.14,0.06).x)},${f(L(-0.14,0.06).y)} ${f(L(-0.1,-0.01).x)},${f(L(-0.1,-0.01).y)}`, part: "dedo", role: "pliegue2", rel: 0.18, thin: true },
    ];
    const thumb = parts.splice(parts.findIndex((p) => p.role === "pulgar"), 1)[0];
    parts.push(thumb); // contrato de HOLDS: el pulgar es la última pieza y conserva su orden near/far.
    return { wrist, from, contact: L(-0.15, 0.1), parts };
  },
  /** Teclear: mano sobre las teclas, dorso desde la muñeca, cuatro dedos que bajan a la fila de teclas; el índice sube,
   *  pulsa y vuelve (t). kb = keyboard3q(...), s = posición a lo largo del teclado (0..1). */
  teclado({ kb, s = 0.3, u, fc = 1, side = "R", near = "R", t = 0, fdir = null, phase = 0 }) {
    // Visto desde arriba en tres cuartos: un DORSO redondeado (de la muñeca a los nudillos) y cuatro YEMAS cortas que
    // asoman por delante y bajan a la fila de teclas. El índice se levanta, pulsa y vuelve.
    const { at } = kb, ua = nrm(kb.A), fw = P(fc, 0), up = P(0, -1), sp = s;
    const thumbDir = side === "R" ? 1 : -1;                 // palma abajo: el pulgar de la derecha mira al lado lejano (+a)
    const onKeys = (d, k) => add(at(sp, d), mul(ua, k * u)); // punto sobre el teclado: d = fondo (0..1), k = desplazamiento a lo largo
    const wrist = add(add(onKeys(0, 0), mul(fw, -u * 0.55)), mul(up, u * 0.32));
    const from = add(wrist, P(-fc * u * 1.6, u * 0.45));
    const [wt, wb] = wristEdge(wrist, from, u, fdir);
    const knuck = add(onKeys(0.42, 0), mul(up, u * 0.26));  // centro de los nudillos, algo por encima de las teclas
    const press = (i) => { const ph = (t * 3 + phase + i * 0.31) % 1, v = Math.max(0, Math.sin(ph * Math.PI * 2)); return i === 0 ? v : 0.25 * v; };
    const parts = [];
    for (let i = 0; i < 3; i++) {   // mano cartoon de cuatro dedos: índice, corazón, anular (+ pulgar)
      const k = thumbDir * (0.3 - i * 0.3), lift = press(i);
      const kn = add(knuck, mul(ua, k * u));
      const tip = add(onKeys(0.8, k * 1.05), mul(up, u * (0.04 + 0.3 * lift)));
      const mid = add(mul(add(kn, tip), 0.5), mul(up, u * (0.1 + 0.12 * lift)));
      parts.push({ d: tube([kn, mid, tip], u * 0.21, u * 0.18), part: "dedo", rel: 0.1 + (i === 0 ? 0.004 : 0), shade: -0.025 * i });
    }
    // pulgar: corto, por el lado del pulgar, bajo el dorso, hacia la barra espaciadora
    parts.push({ d: tube([add(add(wrist, mul(fw, u * 0.35)), mul(ua, thumbDir * u * 0.3)), add(onKeys(0.3, thumbDir * 0.5), mul(up, u * 0.12)), add(onKeys(0.5, thumbDir * 0.48), mul(up, u * 0.03))], u * 0.22, u * 0.19), part: "dedo", rel: 0.095 });
    // dorso: cúpula redondeada de la muñeca a los nudillos
    const kL = add(knuck, mul(ua, thumbDir * u * 0.46)), kR = add(knuck, mul(ua, -thumbDir * u * 0.42)), crest = add(mul(add(wrist, knuck), 0.5), mul(up, u * 0.2));
    parts.push({ d: smooth([wt, add(crest, mul(ua, thumbDir * u * 0.38)), add(kL, mul(fw, u * 0.06)), add(knuck, add(mul(fw, u * 0.14), mul(up, u * 0.02))), add(kR, mul(fw, u * 0.06)), add(crest, mul(ua, -thumbDir * u * 0.36)), wb]), part: "palma", rel: 0.12 });
    const tip0 = add(onKeys(0.8, thumbDir * 0.3 * 1.05), mul(up, u * (0.04 + 0.3 * press(0))));
    return { wrist, from, contact: tip0, parts, pressing: press(0) < 0.15 };
  },
};

/**
 * Coloca la mano `side` en el dibujo de sustitución `kind` (objeto YA colocado) y anima el brazo por IK hasta su muñeca.
 * spec: { o } (raton/taza) o { kb, s } (teclado); place = { x, y, scale, facing } del personaje; opts = { t, phase, color }.
 * → { sk, hold (para drawCharacter: hands[side] = { hold }), error (px de la muñeca), ok, tooFar }
 */
export function holdReach(ch, sk, side, kind, spec, place, opts = {}) {
  const B = sk.body ?? ch.body, { x, y, scale, facing = 1 } = place, uw = B.rFore[1] * 2 * scale, u = uw * HAND_K;
  const near = (sk.view ?? "tres") === "espalda" ? "L" : "R";
  const build = (fdir) => HOLDS[kind]({ ...spec, ...opts, u, fc: facing, side, near, fdir });
  let hold = build(null);
  const res = A.solveLimb(B, sk.pose, side, "brazo", [(hold.wrist.x - x) / (scale * facing), (hold.wrist.y - y) / scale]);
  const sk2 = A.pose(B, { ...res.pose, view: sk.view });
  sk2.contacts = sk.contacts;
  const W = (q) => P(x + q.x * scale * facing, y + q.y * scale), w = W(sk2.joints.wrist[side]), e = W(sk2.joints.elbow[side]);
  hold = build(Math.atan2(w.y - e.y, w.x - e.x));   // la muñeca del dibujo, perpendicular al antebrazo real
  const error = dist(w, hold.wrist), shoulder = W(sk2.joints.shoulder[side]), reach = (B.upper + B.fore) * scale;
  const ok = error <= uw * 0.3, tooFar = !ok && dist(shoulder, hold.wrist) > reach * 0.97 ? Math.round(dist(shoulder, hold.wrist) - reach * 0.9) : 0;
  return { sk: sk2, hold, error, ok, tooFar, u };
}

/** Altura del tablero (px del personaje, negativa) para trabajar sentado con los hombros relajados: a la altura del codo
 *  con el brazo colgando. sk = pose sentada. */
export function deskTopFor(sk) {
  const B = sk.body, j = sk.joints;
  return Math.min(j.shoulder.L.y, j.shoulder.R.y) + B.upper * 0.92;
}
