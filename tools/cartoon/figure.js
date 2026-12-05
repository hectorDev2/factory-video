// figure.js — construcción orgánica de personajes cartoon (v2). Sobre el esqueleto de anatomy.js.
//
// Separación estricta en cuatro capas:
//   1. ANATOMÍA   (esta capa): líneas medias de cada miembro con su grosor (hombro→codo→muñeca; cadera→rodilla→tobillo),
//                 torso continuo con los hombros incluidos, manos con falanges. Nada de color.
//   2. ROPA       qué tramos de esa misma geometría cubre cada prenda (manga hasta el codo, pernera, camiseta = torso)
//                 y cuánto la ensancha. Nunca un polígono suelto encima de otro.
//   3. CARA       expresión, boca, ojos (cartoon.js).
//   4. ESTILO     colores, contorno, degradado (cartoon.js / el estilo de la película).
//
// Principios (de los fallos del «programador»): cada miembro es UN contorno Bézier continuo con la articulación
// redondeada (radio ≥ su grosor: nunca se pliega sobre sí mismo); la mano nace del ancho de la muñeca y sigue la dirección
// del antebrazo (flexión de muñeca limitada); las manos tienen versión izquierda y derecha y orientación de palma; el
// contacto con objetos se resuelve por IK hasta el punto de agarre del objeto; y la validación rechaza lo forzado,
// no solo lo imposible.

import * as A from "../anatomy.js";

const D = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const f = (n) => +(+n).toFixed(2);
const P = (x, y) => ({ x, y });
const sub = (a, b) => P(a.x - b.x, a.y - b.y), addp = (a, b) => P(a.x + b.x, a.y + b.y), mul = (a, k) => P(a.x * k, a.y * k);
const len = (a) => Math.hypot(a.x, a.y), norm = (a) => { const l = len(a) || 1; return P(a.x / l, a.y / l); };
const perp = (a) => P(-a.y, a.x);
const dist = (a, b) => len(sub(a, b));

// ─── Curva suave cerrada por puntos (Catmull-Rom → Bézier) ────────────────────────────────────────────────────────────
function smoothClosed(pts) {
  const n = pts.length, q = (i) => pts[(i + n) % n];
  let d = `M${f(q(0).x)},${f(q(0).y)}`;
  for (let i = 0; i < n; i++) {
    const p0 = q(i - 1), p1 = q(i), p2 = q(i + 1), p3 = q(i + 2);
    d += ` C${f(p1.x + (p2.x - p0.x) / 6)},${f(p1.y + (p2.y - p0.y) / 6)} ${f(p2.x - (p3.x - p1.x) / 6)},${f(p2.y - (p3.y - p1.y) / 6)} ${f(p2.x)},${f(p2.y)}`;
  }
  return d + " Z";
}

// ─── 1. MIEMBRO CONTINUO ──────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Línea media de un miembro de dos huesos con la articulación redondeada (filete de radio ≥ el grosor en la articulación,
 * así el lado interior nunca se cruza consigo mismo). → [{ p, w, s }] muestras con su semigrosor y fracción de recorrido.
 */
export function limbSpine(a, j, b, [wa, wj, wb], { samples = 22 } = {}) {
  const u1 = norm(sub(j, a)), u2 = norm(sub(b, j)), L1 = dist(a, j), L2 = dist(j, b);
  const turn = Math.acos(clamp(u1.x * u2.x + u1.y * u2.y, -1, 1));
  let t = 0;
  if (turn > 0.02) { const r = wj * 1.25; t = Math.min(r * Math.tan(turn / 2), 0.45 * L1, 0.45 * L2); }
  const T1 = sub(j, mul(u1, t)), T2 = addp(j, mul(u2, t));
  const pts = [];
  const seg = (p, q, n) => { for (let i = 0; i < n; i++) pts.push(addp(p, mul(sub(q, p), i / n))); };
  seg(a, T1, Math.max(2, Math.round(samples * 0.4)));
  for (let i = 0; i < 8; i++) { const k = i / 8, m = (1 - k) ** 2, n2 = 2 * (1 - k) * k, e = k * k; pts.push(P(m * T1.x + n2 * j.x + e * T2.x, m * T1.y + n2 * j.y + e * T2.y)); }
  seg(T2, b, Math.max(2, Math.round(samples * 0.4))); pts.push(b);
  const acc = [0]; for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + dist(pts[i], pts[i - 1]));
  const total = acc.at(-1) || 1, sj = (L1 - t * 0.5) / (L1 + L2 - t) || 0.5;
  // remuestreo UNIFORME por longitud de arco: con puntos desiguales la curva suave hace bultos en los tramos rectos
  const N = samples + 8, out = [];
  for (let n = 0, i = 0; n <= N; n++) {
    const target = (total * n) / N; while (i < acc.length - 2 && acc[i + 1] < target) i++;
    const k = (target - acc[i]) / ((acc[i + 1] - acc[i]) || 1), p = addp(pts[i], mul(sub(pts[i + 1], pts[i]), clamp(k, 0, 1))), sN = n / N;
    out.push({ p, s: sN, w: sN < sj ? lerp(wa, wj, sN / sj) : lerp(wj, wb, (sN - sj) / (1 - sj)) });
  }
  return out;
}
/** Contorno cerrado de un tramo [s0, s1] de la línea media (para la manga, la pernera o el miembro entero). */
export function limbOutline(spine, { s0 = 0, s1 = 1, extra = 0, capStart = true, capEnd = true } = {}) {
  const sm = spine.filter((q) => q.s >= s0 - 1e-6 && q.s <= s1 + 1e-6);
  if (sm.length < 2) return "";
  const L = [], R = [];
  sm.forEach((q, i) => {
    const a = sm[Math.max(0, i - 1)].p, b = sm[Math.min(sm.length - 1, i + 1)].p, n = perp(norm(sub(b, a))), w = q.w + extra;
    L.push(addp(q.p, mul(n, w))); R.push(addp(q.p, mul(n, -w)));
  });
  const cap = (c, dir, w, k) => Array.from({ length: k }, (_, i) => { const ang = Math.atan2(dir.y, dir.x) - Math.PI / 2 + (Math.PI * (i + 1)) / (k + 1); return addp(c, P(Math.cos(ang) * w, Math.sin(ang) * w)); });
  const first = sm[0], last = sm.at(-1), dEnd = norm(sub(last.p, sm.at(-2).p)), dStart = norm(sub(sm[0].p, sm[1].p));
  const ring = [...L, ...(capEnd ? cap(last.p, dEnd, last.w + extra, 3).reverse() : []), ...R.reverse(), ...(capStart ? cap(first.p, dStart, first.w + extra, 3).reverse() : [])];
  return smoothClosed(ring);
}

// ─── 2. TORSO CONTINUO (hombros incluidos) ────────────────────────────────────────────────────────────────────────────
/** Torso de una pieza: cuello, hombros redondeados (deltoides), pecho, cintura, cadera. extra = holgura (ropa). */
export function torsoOutline(B, sk, { extra = 0, hem = 0 } = {}) {
  const j = sk.joints, A0 = sk.angles;
  // dirección LOCAL de la columna en cada nivel: el contorno sigue la línea de acción (si la columna se curva, el torso
  // también; con una sola dirección el pecho y el cuello se desplazan y sale un pico en la espalda)
  const dirAt = (a, b) => { const v = P(b.x - a.x, b.y - a.y), l = Math.hypot(v.x, v.y) || 1; return P(v.x / l, v.y / l); };
  const flip = Math.sign(Math.cos(A0.up + Math.PI / 2) * -dirAt(j.pelvis, j.chest).y + Math.sin(A0.up + Math.PI / 2) * dirAt(j.pelvis, j.chest).x) || 1;
  const nOf = (d) => P(-d.y * flip, d.x * flip);
  const uP = dirAt(j.pelvis, j.waist), uW = dirAt(j.pelvis, j.chest), uC = dirAt(j.waist, j.neck), uN = dirAt(j.chest, j.head);
  const nP = nOf(uP), nW = nOf(uW), nC = nOf(uC), nN = nOf(uN);
  const n = nC, upv = uC;
  const k = 0.72 + 0.5 * B.spread, w = (r) => r * k + extra;
  const pelvisLow = addp(j.pelvis, mul(uP, -B.rHip * 0.55 - hem));
  const del = B.rUpper[0] * 1.05 + extra;
  // el hombro lejano solo asoma de frente; de lado queda detrás del torso (si no, sale una «joroba» en la espalda)
  const delFar = del * (0.25 + 0.75 * B.spread);
  const sL = j.shoulder.L, sR = j.shoulder.R;
  const backTop = addp(j.chest, mul(nC, -w(B.rChest)));
  const pts = [
    addp(j.neck, mul(nN, -B.rNeck * 1.1 - extra * 0.5)),
    B.spread >= 0.6 ? addp(addp(sL, mul(upv, del * 0.85)), mul(n, -del * 0.2)) : addp(backTop, mul(upv, B.rChest * 0.6)),   // arriba del hombro lejano
    B.spread >= 0.6 ? addp(sL, mul(n, -delFar)) : addp(backTop, mul(upv, B.rChest * 0.3)),                                  // hombro lejano, por fuera
    addp(j.chest, mul(nC, -w(B.rChest))), addp(j.waist, mul(nW, -w(B.rWaist))), addp(j.pelvis, mul(nP, -w(B.rHip))),
    addp(pelvisLow, mul(nP, -w(B.rHip) * 0.6)), addp(pelvisLow, mul(nP, w(B.rHip) * 0.6)),
    addp(j.pelvis, mul(nP, w(B.rHip))), addp(j.waist, mul(nW, w(B.rWaist))), addp(j.chest, mul(nC, w(B.rChest))),
    addp(sR, mul(n, del)),                                              // hombro cercano, por fuera
    addp(addp(sR, mul(upv, del * 0.85)), mul(n, del * 0.2)),
    addp(j.neck, mul(nN, B.rNeck * 1.1 + extra * 0.5)),
  ];
  return smoothClosed(pts);
}

// ─── 3. MANOS (falanges, izquierda/derecha, orientación) ──────────────────────────────────────────────────────────────
// Curl por dedo [pulgar, índice, corazón, anular, meñique] 0 = estirado … 1 = cerrado; spread = apertura en grados;
// palm: 'frente' (se ve la palma o el dorso con los 4 dedos), 'canto' (de lado: los dedos se apilan).
export const HANDS = {
  relajada:  { curl: [0.35, 0.3, 0.35, 0.4, 0.45], spread: 4, palm: "canto" },
  abierta:   { curl: [0.05, 0, 0, 0, 0], spread: 14, palm: "frente" },
  puno:      { curl: [0.75, 1, 1, 1, 1], spread: 0, palm: "canto" },
  senalar:   { curl: [0.7, 0, 1, 1, 1], spread: 0, palm: "canto" },
  agarrar:   { curl: [0.55, 0.7, 0.72, 0.74, 0.76], spread: 2, palm: "canto" },
  pinza:     { curl: [0.45, 0.45, 0.9, 0.95, 1], spread: 2, palm: "canto" },
  teclear:   { curl: [0.25, 0.45, 0.45, 0.45, 0.45], spread: 6, palm: "frente", down: true },
  pulgar:    { curl: [0, 1, 1, 1, 1], spread: 0, palm: "canto", thumbUp: true },
  saludo:    { curl: [0.05, 0, 0, 0, 0], spread: 16, palm: "frente" },
  paz:       { curl: [0.7, 0, 0, 1, 1], spread: 12, palm: "frente" },
  ofrecer:   { curl: [0.1, 0.15, 0.15, 0.15, 0.2], spread: 8, palm: "frente", up: true },
  telefono:  { curl: [0.3, 0.6, 0.65, 0.7, 0.75], spread: 2, palm: "canto" },
};
/**
 * Geometría de una mano cartoon. wrist = punto de la muñeca; dir = ángulo del antebrazo (rad); width = ancho de la muñeca;
 * side: 'L'|'R'; facing: 1|-1; flex = flexión de muñeca en grados (±40).
 * Palma pequeña y redondeada que NACE del ancho de la muñeca; dedos gruesos de dos falanges que se doblan hacia la palma
 * (curl), dibujados ENCIMA de la palma para que se lean; pulgar del lado correcto según la mano y la orientación.
 * → { palm, fingers: [d…] (pulgar el último), tips: [{x,y}] (pulgar primero), grip, base, axis }  (px del cuadro)
 */
export function handGeometry(wrist, dir, width, pose = "relajada", { side = "R", facing = 1, flex = 0 } = {}) {
  const H = typeof pose === "string" ? HANDS[pose] ?? HANDS.relajada : pose;
  const a = dir + clamp(flex, -40, 40) * D, ux = P(Math.cos(a), Math.sin(a));
  const thumbSide = (side === "R" ? -1 : 1) * facing, uy = mul(perp(ux), thumbSide);   // +uy = lado del pulgar
  const pw = width * 1.06, pl = width * 0.88;   // algo menos de volumen que antes
  const L = (x, y) => addp(wrist, addp(mul(ux, x), mul(uy, y)));
  const palmPts = [L(0, -width * 0.5), L(pl * 0.45, -pw * 0.55), L(pl * 0.95, -pw * 0.42), L(pl * 1.02, 0), L(pl * 0.95, pw * 0.42), L(pl * 0.45, pw * 0.56), L(0, width * 0.5)];
  const fingers = [], tips = [];
  const front = H.palm === "frente";
  const fw = pw * (front ? 0.27 : 0.3), fl = [pl * 0.75, pl * 0.95, pl * 1.0, pl * 0.9, pl * 0.78];
  const baseAng = Math.atan2(ux.y, ux.x);
  // los dedos se doblan hacia el lado de la palma (−uy, lejos del pulgar): de frente, hacia la cámara se acortan
  const curlRot = -thumbSide;
  // mano cartoon de CUATRO dedos (pulgar + tres): menos formas, se lee mejor a tamaño de móvil
  [1, 2, 3].forEach((i, k) => {
    const across = front ? (1 - k) * pw * 0.3 : (1 - k) * pw * 0.08 - pw * 0.05;   // de canto, casi apilados
    const base = L(pl * 0.86, across);
    const c = H.curl[i], spreadA = front ? (1 - k) * H.spread * D * thumbSide : 0;
    const a1 = baseAng + spreadA + curlRot * c * 70 * D * (front ? 0.55 : 1);
    const a2 = a1 + curlRot * c * 95 * D * (front ? 0.55 : 1);
    const k1 = addp(base, P(Math.cos(a1) * fl[i] * 0.55, Math.sin(a1) * fl[i] * 0.55));
    const tip = addp(k1, P(Math.cos(a2) * fl[i] * (front ? 0.5 - 0.2 * c : 0.5), Math.sin(a2) * fl[i] * (front ? 0.5 - 0.2 * c : 0.5)));
    fingers.push(limbOutline(limbSpine(base, k1, tip, [fw, fw * 0.95, fw * 0.85], { samples: 8 }))); tips.push(tip);
  });
  // pulgar: del lado del pulgar, cerca de la muñeca; arriba si «pulgar»
  const tb = L(pl * 0.3, pw * 0.4), tc = H.curl[0];
  const t0 = baseAng + thumbSide * (H.thumbUp ? 80 : 32) * D;
  const t1 = t0 - thumbSide * tc * 45 * D, t2 = t1 - thumbSide * tc * 60 * D;
  const tk = addp(tb, P(Math.cos(t1) * fl[0] * 0.55, Math.sin(t1) * fl[0] * 0.55)), ttip = addp(tk, P(Math.cos(t2) * fl[0] * 0.5, Math.sin(t2) * fl[0] * 0.5));
  fingers.push(limbOutline(limbSpine(tb, tk, ttip, [fw * 1.05, fw * 0.95, fw * 0.85], { samples: 8 }))); tips.unshift(ttip);
  const grip = L(pl * 0.85, -pw * 0.1);
  return { palm: smoothClosed(palmPts), fingers, tips, grip, base: [L(0, -width * 0.5), L(0, width * 0.5)], axis: ux };
}

// ─── 4. INTERACCIÓN CON OBJETOS ───────────────────────────────────────────────────────────────────────────────────────
// Cada objeto declara cómo se agarra: el punto de contacto (contact), la pose de mano y desde dónde llega la muñeca.
export const GRIPS = {
  teclado: { pose: "teclear", reach: "frente", wristOffset: [-0.95, -0.25], contact: "tips" },   // yemas sobre la fila de teclas
  raton: { pose: "agarrar", reach: "frente", wristOffset: [-0.75, -0.2], contact: "grip" },
  taza: { pose: "agarrar", reach: "frente", wristOffset: [-0.7, 0], contact: "grip" },
  telefono: { pose: "telefono", reach: "frente", wristOffset: [-0.6, 0.15], contact: "grip" },
  pomo: { pose: "agarrar", reach: "frente", wristOffset: [-0.75, 0], contact: "grip" },
  baranda: { pose: "agarrar", reach: "arriba", wristOffset: [-0.6, 0.1], contact: "grip" },
};
/**
 * Lleva la mano `side` al objeto: target = punto de agarre en px del cuadro; place = { x, y, scale, facing } del personaje.
 * → { sk (nueva pose), hand (pose de mano), flex, ok, error } — usa IK de anatomy.js y mide el contacto con la geometría real.
 */
export function reachObject(ch, sk, side, kind, target, place) {
  const G = GRIPS[kind] ?? GRIPS.taza, B = sk.body, { x, y, scale, facing = 1 } = place;
  const hs = B.hand * 1.25 * scale;
  // muñeca: un poco antes del objeto en la dirección de llegada (para que la mano, no la muñeca, toque el objeto)
  const W = (q) => P(x + q.x * scale * facing, y + q.y * scale);
  let wt = P(target.x + G.wristOffset[0] * hs * facing, target.y + G.wristOffset[1] * hs), res, sk2, flex = 0, error = Infinity, c;
  // Hasta 6 vueltas: IK de la muñeca → geometría real de la mano → se corrige la muñeca por lo que falta al punto de contacto
  for (let it = 0; it < 12; it++) {
    res = A.solveLimb(B, sk.pose, side, "brazo", [(wt.x - x) / (scale * facing), (wt.y - y) / scale]);
    sk2 = A.pose(B, { ...res.pose, view: sk.view });
    const w = W(sk2.joints.wrist[side]), e = W(sk2.joints.elbow[side]), dir = Math.atan2(w.y - e.y, w.x - e.x);
    const want = Math.atan2(target.y - w.y, target.x - w.x);
    flex = clamp(((want - dir + 3 * Math.PI) % (2 * Math.PI) - Math.PI) / D, -40, 40);
    const g = handGeometry(w, dir, B.rFore[1] * 2 * scale, G.pose, { side, facing, flex });
    c = G.contact === "tips" ? g.tips.slice(1).reduce((m, q, _, arr) => P(m.x + q.x / arr.length, m.y + q.y / arr.length), P(0, 0)) : g.grip;
    error = dist(c, target);
    if (error < hs * 0.08) break;
    wt = P(wt.x + (target.x - c.x), wt.y + (target.y - c.y));
  }
  sk2.contacts = sk.contacts;
  // fuera de alcance: cuánto debe acercarse el personaje (px del cuadro) — la escena mueve al personaje, no estira el brazo
  const shoulder = W(sk2.joints.shoulder[side]), reach = (B.upper + B.fore) * scale + hs * 0.8, d0 = dist(shoulder, target);
  const ok = error <= hs * 0.3;
  const tooFar = !ok && d0 > reach * 0.97 ? Math.round(d0 - reach * 0.9) : 0;   // el brazo (con la mano) no llega
  return { sk: sk2, hand: G.pose, flex, error, tooFar, ok };
}

// ─── 5. VALIDACIÓN (forzado, no solo imposible) ───────────────────────────────────────────────────────────────────────
const segX = (p1, p2, p3, p4) => { const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x); if (Math.abs(d) < 1e-9) return false; const u = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d, v = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d; return u > 0.02 && u < 0.98 && v > 0.02 && v < 0.98; };
/**
 * Revisa una pose de personaje cartoon. allow = { cruzarBrazos, manosACara, cruzarPiernas } para gestos intencionados.
 * → string[] (vacío = pasa): extremidades sin origen claro, codos o rodillas forzados («brazo en Z»), antebrazos que
 * cruzan el torso o el otro brazo sin motivo, piernas que se cruzan, muñecas dobladas de más.
 */
export function figureIssues(sk, { allow = {}, flex = {} } = {}) {
  const out = [], j = sk.joints, p = sk.pose;
  // De perfil o tres cuartos los miembros se superponen en proyección (teclear, caminar): eso es natural. Los cruces solo
  // son ambiguos DE FRENTE (una mano que pasa al otro lado del cuerpo, piernas en tijera).
  const frontal = (sk.body?.spread ?? 0.35) >= 0.8;
  for (const s of ["L", "R"]) {
    const sh = p[s].shoulder, el = p[s].elbow;
    // «brazo en Z»: el brazo cuelga (hombro < 35°) pero el antebrazo vuelve hacia arriba cruzando el cuerpo (codo > 115°)
    if (sh < 35 && el > 115 && !allow.manosACara && !allow.cruzarBrazos && !allow.objeto) out.push(`brazo ${s} en «Z»: brazo abajo y antebrazo doblado hacia arriba (${Math.round(sh)}° / ${Math.round(el)}°): sube el brazo o estira el codo`);
    // codo detrás del hombro y mano delante, con el antebrazo cruzando la línea de la columna
    if (frontal && !allow.cruzarBrazos && segX(j.elbow[s], j.wrist[s], j.neck, j.pelvis) && !(allow.manosACara && j.wrist[s].y < j.chest.y)) out.push(`antebrazo ${s} cruza el torso sin motivo: silueta ambigua`);
    // mano dentro de la silueta del torso sin motivo (ni de frente ni de lado se lee la acción)
    const nearSide = (sk.view === "espalda" ? "L" : "R") === s; // la mano lejana detrás del cuerpo es una oclusión natural
    const tx = Math.abs(j.wrist[s].x - j.chest.x), inTorso = nearSide && tx < (sk.body?.rChest ?? 20) * 0.5 && j.wrist[s].y > j.chest.y && j.wrist[s].y < j.pelvis.y;
    if (inTorso && !allow.manosACara && !allow.cruzarBrazos && !allow.manoEnTorso) out.push(`mano ${s} escondida dentro del torso: la acción no se lee`);
    if (Math.abs(flex[s] ?? 0) > 40) out.push(`muñeca ${s} doblada ${Math.round(flex[s])}° (máx. 40°)`);
    if (p[s].knee > 130 && p[s].hip < 40) out.push(`pierna ${s} plegada de forma forzada`);
  }
  if (frontal && !allow.cruzarBrazos && segX(j.elbow.L, j.wrist.L, j.elbow.R, j.wrist.R)) out.push("los dos antebrazos se cruzan sin motivo");
  if (frontal && !allow.cruzarPiernas && segX(j.knee.L, j.ankle.L, j.knee.R, j.ankle.R)) out.push("las piernas se cruzan");
  for (const v of sk.violations ?? []) out.push(`${v.joint}${v.side ? " " + v.side : ""} pedido fuera de su límite`);
  return out;
}

// ─── 6. DIBUJO (las cuatro capas juntas) ─────────────────────────────────────────────────────────────────────────────
/**
 * Cuerpo cartoon con geometría orgánica, ropa como capas de la misma geometría, manos articuladas. Devuelve formas
 * { d, part, layer, side, depth, color } SIN estilo: cartoon.js les pone contorno, degradado y paleta.
 * opts: x, y, scale, facing, view, hands: { L, R } (pose de HANDS o objeto), flex: { L, R }, outfit: { top, bottom, shoes }.
 */
export function figureParts(ch, sk, { x = 0, y = 0, scale = 1, facing = 1, view = sk.view ?? "tres", hands = {}, flex = {}, depth = 0 } = {}) {
  const B = sk.body ?? ch.body, W = (q) => P(x + q.x * scale * facing, y + q.y * scale), j = sk.joints;
  const back = view === "espalda", near = back ? "L" : "R", far = back ? "R" : "L";
  const top = ch.top, bot = ch.bottom, out = [];
  const tskW = { ...sk, joints: Object.fromEntries(Object.entries(j).map(([k, v]) => [k, v.x != null ? W(v) : Object.fromEntries(Object.entries(v).map(([s, q]) => [s, W(q)]))])) };
  const sB = { ...B, rNeck: B.rNeck * scale, rChest: B.rChest * scale, rWaist: B.rWaist * scale, rHip: B.rHip * scale, rUpper: B.rUpper.map((v) => v * scale) };
  tskW.angles = { ...sk.angles, up: facing > 0 ? sk.angles.up : Math.PI - sk.angles.up };
  const sleeve = { camiseta: 0.38, vestido: 0.3, camisa: 1, sudadera: 1, chaqueta: 1 }[top.type] ?? 0.4;
  const leg = { pantalon: 1, shorts: 0.45, falda: 0 }[bot.type] ?? 1;
  const dz = (s, base) => depth + (s === near ? base + 5 : base);
  const fk = (s) => (s === far && view !== "frente" ? 0.93 : 1);   // lo lejano, un poco más fino (profundidad)
  for (const s of [far, near]) {
    // piernas: un contorno de cadera a tobillo; la pernera cubre el tramo que toque
    const ls = limbSpine(W(j.hip[s]), W(j.knee[s]), W(j.ankle[s]), [B.rThigh[0] * scale * fk(s), B.rThigh[1] * scale * 0.95 * fk(s), B.rShin[1] * scale * fk(s)]);
    out.push({ d: limbOutline(ls, { capStart: false }), part: "pierna", layer: "anatomia", side: s, depth: dz(s, 1), color: "piel" });
    if (leg > 0) out.push({ d: limbOutline(ls, { s1: leg, extra: 1.2 * scale, capStart: false, capEnd: leg >= 1 }), part: "pernera", layer: "ropa", side: s, depth: dz(s, 1.1), color: "abajo" });
    // pie / zapato: de tobillo a punta, con talón
    const sp = limbSpine(W(j.heel[s]), W(j.ankle[s]), W(j.toe[s]), [B.rShin[1] * scale * 1.05, B.rShin[1] * scale * 1.1, B.rShin[1] * scale * 1.0]);
    out.push({ d: limbOutline(sp), part: "zapato", layer: "ropa", side: s, depth: dz(s, 1.2), color: "zapatos" });
  }
  // CADERA: una pieza que envuelve pelvis y articulaciones de cadera; las piernas salen de ella (también sentado)
  { const pts = [];
    for (const [q, r] of [[W(j.hip.L), B.rThigh[0] * scale * 1.02], [W(j.hip.R), B.rThigh[0] * scale * 1.02], [W(j.pelvis), B.rHip * scale * 0.92]]) for (let k = 0; k < 18; k++) pts.push(P(q.x + Math.cos(k / 18 * 2 * Math.PI) * r, q.y + Math.sin(k / 18 * 2 * Math.PI) * r));
    const hull = convexHull(pts);
    out.push({ d: smoothClosed(hull.filter((_, i) => i % 2 === 0)), part: "cadera", layer: leg > 0 ? "ropa" : "anatomia", depth: depth + 1.6, color: leg > 0 ? "abajo" : "piel" }); }
  // torso continuo + prenda de arriba con la MISMA forma (más holgura); falda/vestido como campana desde la cintura
  out.push({ d: torsoOutline(sB, tskW), part: "torso", layer: "anatomia", depth: depth + 2, color: "piel" });
  out.push({ d: torsoOutline(sB, tskW, { extra: 1.5 * scale, hem: top.type === "sudadera" ? B.rHip * scale * 0.25 : 0 }), part: "prenda", layer: "ropa", depth: depth + 2.1, color: "arriba" });
  if (bot.type === "falda" || top.type === "vestido") for (const g of A.garment("falda", B, sk, { loose: B.rHip * 0.12, length: top.type === "vestido" ? 0.62 : 0.5 })) out.push({ d: transform(g.d, x, y, scale, facing), part: "falda", layer: "ropa", depth: depth + 3.2, color: top.type === "vestido" ? "arriba" : "abajo" });
  // brazos: un contorno de hombro a muñeca; la manga cubre su tramo; la mano nace del ancho de la muñeca
  for (const s of [far, near]) {
    const as = limbSpine(W(j.shoulder[s]), W(j.elbow[s]), W(j.wrist[s]), [B.rUpper[0] * scale * fk(s), B.rUpper[1] * scale * fk(s), B.rFore[1] * scale * fk(s)]);
    const zb = s === near ? 6 : 0.4;
    out.push({ d: limbOutline(as, { capEnd: false }), part: "brazo", layer: "anatomia", side: s, depth: depth + zb, color: "piel" });
    if (sleeve > 0) out.push({ d: limbOutline(as, { s1: sleeve, extra: 1.6 * scale, capEnd: sleeve >= 1 }), part: "manga", layer: "ropa", side: s, depth: depth + zb + 0.1, color: "arriba" });
    const w = W(j.wrist[s]), e = W(j.elbow[s]), dir = Math.atan2(w.y - e.y, w.x - e.x);
    // sustitución de dibujos (holds.js): la mano diseñada para ese objeto, con el objeto intercalado en su orden
    if (hands[s]?.hold) { for (const q of hands[s].hold.parts) out.push({ d: q.d, part: q.part, layer: q.part === "objeto" ? "objeto" : "anatomia", side: s, depth: depth + zb + 0.3 + q.rel, color: "piel", fill: q.part === "objeto" ? q.fill : undefined, shade: q.shade ?? 0, thin: q.thin }); continue; }
    const g = handGeometry(w, dir, B.rFore[1] * 2 * scale, hands[s] ?? "relajada", { side: s, facing, flex: flex[s] ?? 0 });
    out.push({ d: g.palm, part: "palma", layer: "anatomia", side: s, depth: depth + zb + 0.3, color: "piel" });
    g.fingers.forEach((d, i) => out.push({ d, part: "dedo", layer: "anatomia", side: s, depth: depth + zb + 0.32 + i * 0.001, color: "piel" }));
  }
  return out;
}
function transform(d, x, y, scale, facing) {
  return d.replace(/(-?[\d.]+),(-?[\d.]+)/g, (_, a, b) => `${f(x + +a * scale * facing)},${f(y + +b * scale)}`);
}

// ─── 7. ACCIONES FÍSICAS (a partir del entorno: qué inicia, qué queda apoyado, qué contacto termina) ─────────────────
/**
 * Sentarse en un asiento. Se construye desde el asiento y el suelo, no desde poses sueltas:
 *   inicia la CADERA (retrocede), quedan APOYADAS las dos plantas (tobillos fijos todo el rato), termina el CONTACTO de la
 *   pelvis con el asiento; después el torso se endereza y las manos descansan en los muslos.
 * Cinco momentos: 0 de pie · 0,22 anticipación (cadera atrás, pecho adelante) · 0,58 descenso (caderas y rodillas se
 * doblan con los pies apoyados) · 0,8 contacto (la pelvis toca el asiento y se detiene) · 1 reposo.
 * seatY = altura del asiento (px del personaje, negativa: sobre el suelo); seatBack = cuánto detrás de los pies queda la pelvis.
 * → pose de anatomy.js (ángulos) para el instante u (0..1). Las longitudes de brazos y piernas no cambian (cinemática directa).
 */
export function sentarse(body, u, { seatY, seatBack = null, view = "tres" } = {}) {
  const B = body, stand = A.pose(B, { view }), j0 = stand.joints;
  const feet = { L: { ...j0.ankle.L }, R: { ...j0.ankle.R } };                 // apoyos fijos de ambos pies
  const standY = j0.pelvis.y;
  const sY = seatY - B.rHip * 0.35;                                             // la pelvis queda un poco por encima del cojín
  // cuánto retrocede la cadera: la que deja la rodilla sobre el pie (espinilla casi vertical) con el muslo entero entre
  // cadera y rodilla. Depende de la altura del asiento: en un taburete bajo la cadera va más cerca de los pies.
  const footX = (feet.L.x + feet.R.x) / 2, kneeY = (feet.L.y + feet.R.y) / 2 - B.shin * 0.97, dy = sY - kneeY;
  const back = seatBack ?? (footX - j0.pelvis.x) + Math.sqrt(Math.max(B.thigh ** 2 * 0.92 - dy * dy, (B.thigh * 0.45) ** 2));
  const keys = [
    { u: 0, x: 0, y: standY, lean: 0, arms: 0 },
    { u: 0.22, x: -back * 0.18, y: standY + B.thigh * 0.06, lean: 20, arms: 0.35 },   // anticipación: cadera atrás, pecho adelante
    { u: 0.58, x: -back * 0.7, y: lerp(standY, sY, 0.7), lean: 30, arms: 0.55 },      // descenso: el peso va atrás y abajo
    { u: 0.8, x: -back, y: sY, lean: 20, arms: 0.8 },                                // contacto: la pelvis toca el asiento
    { u: 1, x: -back, y: sY, lean: 3, arms: 1 },                                     // reposo: torso derecho, manos en los muslos
  ];
  const e = (k) => k * k * (3 - 2 * k);
  let k = 0; while (k < keys.length - 2 && u > keys[k + 1].u) k++;
  const a = keys[k], b = keys[k + 1], t = e(clamp((u - a.u) / (b.u - a.u || 1), 0, 1));
  const x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t), lean = lerp(a.lean, b.lean, t), armsW = lerp(a.arms, b.arms, t);
  // la pelvis no puede alejarse de los pies más de lo que dan las piernas (si no, se queda donde llega)
  let p = { ...A.NEUTRAL(), view, lean, pelvis: [x, y], contacts: [] };
  for (const s of ["L", "R"]) p = solveLimb(B, p, s, "pierna", [feet[s].x, feet[s].y]).pose;
  // manos: de colgando a descansar sobre el muslo (60 % de cadera a rodilla, encima)
  const sk = A.pose(B, p);
  for (const s of ["L", "R"]) {
    const h = sk.joints.hip[s], kn = sk.joints.knee[s], target = [lerp(h.x, kn.x, 0.62), lerp(h.y, kn.y, 0.62) - B.rThigh[0] * 1.1];
    const hang = { ...p[s], shoulder: lerp(4, 22, armsW * (1 - armsW) * 4 * 0.5), elbow: 10 };
    const rest = solveLimb(B, p, s, "brazo", target).pose[s];
    p[s] = { ...p[s], shoulder: lerp(hang.shoulder, rest.shoulder, e(clamp((armsW - 0.55) / 0.45, 0, 1))), elbow: lerp(hang.elbow, rest.elbow, e(clamp((armsW - 0.55) / 0.45, 0, 1))) };
  }
  return { ...p, contacts: u >= 0.8 ? [{ point: "pelvis", to: "asiento", y: sY }, { point: "heel", side: "L", to: "suelo" }, { point: "heel", side: "R", to: "suelo" }] : [{ point: "heel", side: "L", to: "suelo" }, { point: "heel", side: "R", to: "suelo" }] };
}
function solveLimb(B, p, side, limb, target) { return A.solveLimb(B, p, side, limb, target); }
export const ACCIONES = { sentarse };

function convexHull(pts) {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y), cr = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo.at(-2), lo.at(-1), q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (up.length >= 2 && cr(up.at(-2), up.at(-1), q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

// ─── 8. GESTO: línea de acción y postura según emoción y actividad ────────────────────────────────────────────────────
/**
 * Variaciones de postura (se SUMAN a la pose de la acción): lean = inclinación desde la pelvis, curve = arco de la columna
 * (+ encorvado, − pecho arriba), neck = cabeza (+ abajo), shrug = hombros (+ arriba). Pequeñas: la acción manda.
 */
export const POSTURAS = {
  emocion: {
    neutral: {}, feliz: { lean: -3, curve: -8, neck: -6, shrug: 0.1 }, risa: { lean: -6, curve: -12, neck: -12, shrug: 0.2 },
    triste: { lean: 6, curve: 18, neck: 16, shrug: -0.4 }, cansado: { lean: 8, curve: 22, neck: 14, shrug: -0.45 },
    enfado: { lean: 9, curve: 4, neck: 8, shrug: 0.35 }, miedo: { lean: -8, curve: 14, neck: 10, shrug: 0.85 },
    sorpresa: { lean: -7, curve: -12, neck: -8, shrug: 0.55 }, determinado: { lean: 8, curve: -2, neck: 5, shrug: 0.15 },
    pensativo: { lean: 2, curve: 6, neck: 10, shrug: 0 }, picaro: { lean: 4, curve: -3, neck: 6, shrug: 0.15 },
  },
  actividad: {
    quieto: {}, teclear: { lean: 9, curve: 8, neck: 6 }, leer: { lean: 6, curve: 10, neck: 18 }, hablar: { lean: 3, neck: -3 },
    escuchar: { lean: 4, neck: 6 }, esperar: { curve: 5, shrug: -0.1 }, caminar: { lean: 5, curve: 2 },
  },
};
/** Aplica emoción + actividad (+ respiración leve con t en segundos) a una pose de anatomy.js. amount escala la variación. */
export function postura(pose, { emocion = "neutral", actividad = "quieto", t = null, amount = 1 } = {}) {
  const e = POSTURAS.emocion[emocion] ?? {}, a = POSTURAS.actividad[actividad] ?? {}, out = { ...pose };
  for (const k of ["lean", "curve", "neck", "shrug"]) out[k] = (pose[k] ?? 0) + ((e[k] ?? 0) + (a[k] ?? 0)) * amount;
  if (t != null) { out.shrug += 0.05 * Math.sin((t / 3.6) * 2 * Math.PI); out.curve += 1.2 * Math.sin((t / 3.6) * 2 * Math.PI); }
  return out;
}
/** Línea de acción pelvis → cintura → pecho → cuello → cabeza: curva suave por esos puntos y su peor «quiebre» (°). */
export function lineOfAction(sk, { x = 0, y = 0, scale = 1, facing = 1 } = {}) {
  const j = sk.joints, W = (q) => P(x + q.x * scale * facing, y + q.y * scale);
  const pts = [j.pelvis, j.waist, j.chest, j.neck, j.head].map(W);
  const ang = pts.slice(1).map((q, i) => Math.atan2(q.y - pts[i].y, q.x - pts[i].x));
  const turns = ang.slice(1).map((a, i) => (((a - ang[i]) / D + 540) % 360) - 180);
  const kink = Math.max(...turns.map(Math.abs)), reversals = turns.filter((t, i) => i && Math.sign(t) !== Math.sign(turns[i - 1]) && Math.abs(t) > 6 && Math.abs(turns[i - 1]) > 6).length;
  const d = `M${pts.map((q) => `${f(q.x)},${f(q.y)}`).join(" L")}`;
  return { pts, d, kink, reversals, turns };
}
