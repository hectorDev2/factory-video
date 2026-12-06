// anatomy.js — esqueleto anatómico reutilizable para TODOS los personajes humanoides de la fábrica.
// Solo matemáticas, sin dependencias: funciona en el navegador, en Node (@napi-rs/canvas) y en SVG.
//
// Qué resuelve (los fallos que se vieron en las películas: brazos que se despegan, cabezas sueltas, rodillas al revés,
// cuerpos de tablas rectas, ropa pegada a la anatomía, pies que flotan):
//   1. JERARQUÍA: pelvis → columna → cuello → cabeza; columna → hombro → codo → muñeca → mano; pelvis → cadera → rodilla
//      → tobillo → punta del pie. Cada hueso nace en el extremo de su padre y conserva su largo (cinemática directa).
//   2. RESTRICCIONES: cada articulación tiene límites anatómicos (el codo y la rodilla solo se doblan hacia su lado,
//      el cuello no gira 180°…). clampPose() los aplica y dice qué se salió.
//   3. IK DE DOS HUESOS con restricciones: la mano o el pie van a un punto (baranda, silla, otro personaje) escogiendo la
//      solución anatómica (codo hacia atrás, rodilla hacia delante).
//   4. CONTORNOS ORGÁNICOS: miembros ahusados (más anchos en la raíz), articulaciones redondeadas que empalman sin costura,
//      torso con pecho, cintura y cadera, manos y pies con forma. Se devuelven como trazados SVG («d»): el ESTILO decide
//      relleno, trazo, textura y luz (conserva la diversidad de Lemo-Opuscar).
//   5. POSES: biblioteca (de pie, sentado, caminar, correr, trepar, arrodillado, apoyado, tumbado, brazos cruzados,
//      alcanzar, sostener con dos manos), mezclables con mixPose, con sus puntos de contacto.
//   6. ROPA separada de la anatomía: prendas con anclajes propios (hombros, cintura, cadera), holgura, caída, vaivén y su
//      propio orden de profundidad.
//   7. CONTACTOS: pies con el suelo, pelvis con el asiento, manos con objetos, espalda con la pared, rodilla con el suelo.
//      solveContacts() ajusta la pose y contactReport() mide el error.
//   8. HOJAS DE MODELO (frente, tres cuartos, perfil, espalda) y DIAGNÓSTICO por capas (esqueleto, silueta, articulaciones,
//      ropa, contactos) para aprobar y validar antes de texturas y adornos.
//   9. VALIDACIÓN: validate() sobre una pose y checkRecorded() sobre lo grabado en una película (anatomia.json): largos de
//      hueso constantes, miembros unidos, rodillas/codos que no se invierten, límites, pies que flotan, cuerpos que se
//      atraviesan.
//
// Convención: el personaje mira a +x; y crece hacia ABAJO; el suelo es y = 0 bajo la pelvis (como rig.js). Ángulos en
// grados en las poses (más fácil de leer), radianes dentro. Para mirar a la izquierda: dibuja con ctx.scale(-1, 1).
//
// USO MÍNIMO:
//   import { makeBody, POSES, pose, solveContacts, bodyParts, garment, render, record } from './anatomy.js';
//   const body = makeBody({ build: 'adulto', headPx: 46 });           // proporciones (una vez por personaje)
//   let sk = pose(body, POSES.sentado({ seatY: -95 }));                // esqueleto con su pose
//   sk = solveContacts(body, sk);                                       // apoya pies/pelvis/manos donde dice la pose
//   const parts = [...bodyParts(body, sk), ...garment('falda', body, sk, { sway })];
//   render(ctx, parts, (part) => ({ fill: '#222', stroke: '#000' })); // el estilo pinta
//   record({ id: 'violante', scene: 11, t, sk, x, y, scale, facing: 1 });  // → anatomia.json para la fábrica

const D = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const P = (x, y) => ({ x, y });
const add = (p, q) => P(p.x + q.x, p.y + q.y);
const polar = (len, ang) => P(Math.cos(ang) * len, Math.sin(ang) * len);
const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const ang = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
const wrapDeg = (d) => ((d + 540) % 360) - 180;
const f = (n) => +n.toFixed(2);

// ─── 1. PROPORCIONES (en alturas de cabeza; un adulto ≈ 7,5 cabezas) ───────────────────────────────────────────────────
// r* = radios de los contornos (mitad del grosor) en alturas de cabeza: raíz → extremo.
export const BUILDS = {
  adulto:   { torso: 2.0, neck: 0.32, head: 1, upper: 1.4, fore: 1.2, hand: 0.62, thigh: 1.85, shin: 1.7, foot: 0.82, ankleH: 0.22, shoulderW: 1.05, hipW: 0.78, rChest: 0.62, rWaist: 0.46, rHip: 0.56, rUpper: [0.22, 0.17], rFore: [0.17, 0.12], rThigh: [0.31, 0.2], rShin: [0.21, 0.13], rNeck: 0.17, headW: 0.78 },
  delgado:  { torso: 2.05, neck: 0.36, head: 1, upper: 1.45, fore: 1.25, hand: 0.62, thigh: 1.95, shin: 1.8, foot: 0.8, ankleH: 0.22, shoulderW: 0.95, hipW: 0.7, rChest: 0.52, rWaist: 0.38, rHip: 0.48, rUpper: [0.18, 0.14], rFore: [0.14, 0.1], rThigh: [0.26, 0.17], rShin: [0.18, 0.11], rNeck: 0.14, headW: 0.74 },
  robusto:  { torso: 2.0, neck: 0.26, head: 1, upper: 1.3, fore: 1.12, hand: 0.66, thigh: 1.7, shin: 1.55, foot: 0.86, ankleH: 0.22, shoulderW: 1.25, hipW: 0.95, rChest: 0.82, rWaist: 0.78, rHip: 0.72, rUpper: [0.28, 0.21], rFore: [0.21, 0.15], rThigh: [0.38, 0.25], rShin: [0.25, 0.16], rNeck: 0.24, headW: 0.84 },
  nino:     { torso: 1.6, neck: 0.25, head: 1, upper: 0.95, fore: 0.85, hand: 0.48, thigh: 1.2, shin: 1.1, foot: 0.62, ankleH: 0.18, shoulderW: 0.8, hipW: 0.66, rChest: 0.5, rWaist: 0.46, rHip: 0.5, rUpper: [0.18, 0.14], rFore: [0.14, 0.11], rThigh: [0.24, 0.17], rShin: [0.17, 0.12], rNeck: 0.15, headW: 0.86 },
  anciano:  { torso: 1.9, neck: 0.3, head: 1, upper: 1.35, fore: 1.15, hand: 0.6, thigh: 1.75, shin: 1.62, foot: 0.8, ankleH: 0.2, shoulderW: 0.95, hipW: 0.8, rChest: 0.56, rWaist: 0.5, rHip: 0.55, rUpper: [0.19, 0.15], rFore: [0.15, 0.11], rThigh: [0.27, 0.18], rShin: [0.18, 0.12], rNeck: 0.16, headW: 0.8, stoop: 14 },
};

// ─── 2. RESTRICCIONES ARTICULARES (grados) ─────────────────────────────────────────────────────────────────────────────
// Convención de signos (personaje mirando a +x):
//   lean      inclinación de la columna: + hacia delante (90 = horizontal, tumbado boca arriba con la cabeza a +x)
//   neck      flexión del cuello respecto a la columna: + barbilla al pecho
//   shoulder  flexión del brazo: 0 colgando, 90 al frente, 180 arriba, − hacia atrás
//   elbow     flexión del codo: 0 recto … 150 (solo hacia delante, NUNCA al revés)
//   wrist     flexión de la muñeca
//   hip       flexión de la cadera: 0 de pie, 90 muslo horizontal al frente, − hacia atrás
//   knee      flexión de la rodilla: 0 recta … 150 (solo hacia atrás, NUNCA al revés)
//   ankle     tobillo: + punta hacia abajo, − punta hacia arriba
export const LIMITS = {
  lean: [-35, 100], neck: [-45, 55], curve: [-25, 35], shrug: [-0.5, 1], pelvisYaw: [-35, 35], chestYaw: [-35, 35],
  shoulder: [-65, 185], elbow: [0, 150], wrist: [-70, 75],
  hip: [-35, 135], knee: [0, 155], ankle: [-30, 50],
};
const SIDE_KEYS = ["shoulder", "elbow", "wrist", "hip", "knee", "ankle"];

/** Medidas en px de un personaje. build: adulto | delgado | robusto | nino | anciano (o un objeto con las mismas claves). */
export function makeBody({ build = "adulto", headPx = 44, spread = 0.35, ...over } = {}) {
  const B = { ...(typeof build === "string" ? BUILDS[build] ?? BUILDS.adulto : build), ...over };
  const u = headPx, px = {};
  for (const [k, v] of Object.entries(B)) px[k] = Array.isArray(v) ? v.map((x) => x * u) : typeof v === "number" ? v * u : v;
  px.stoop = B.stoop ?? 0; // grados de encorvamiento propio (anciano)
  return { build: typeof build === "string" ? build : "custom", headPx: u, spread, ...px,
    height: u * (B.head + B.neck + B.torso + B.thigh + B.shin + B.ankleH) };
}

/** Pose neutra completa (todos los ángulos a 0 salvo lo natural). */
export const NEUTRAL = () => ({ lean: 0, neck: 0, curve: 0, shrug: 0, pelvisYaw: 0, chestYaw: 0, pelvis: [0, null], L: { shoulder: 4, elbow: 8, wrist: 0, hip: 0, knee: 2, ankle: 0 }, R: { shoulder: -4, elbow: 8, wrist: 0, hip: 0, knee: 2, ankle: 0 }, contacts: [{ point: "toe", side: "L", to: "suelo" }, { point: "toe", side: "R", to: "suelo" }] });

/** Aplica los límites. → { pose (corregida), violations: [{ joint, side, value, limit }] } */
export function clampPose(p) {
  const out = structuredClone(p), violations = [];
  for (const k of ["lean", "neck", "curve", "shrug", "pelvisYaw", "chestYaw"]) if (out[k] != null) { const [a, b] = LIMITS[k], v = clamp(out[k], a, b); if (v !== out[k]) violations.push({ joint: k, value: out[k], limit: [a, b] }); out[k] = v; }
  for (const s of ["L", "R"]) for (const k of SIDE_KEYS) {
    if (out[s]?.[k] == null) continue; const [a, b] = LIMITS[k], v = clamp(out[s][k], a, b);
    if (v !== out[s][k]) violations.push({ joint: k, side: s, value: out[s][k], limit: [a, b] }); out[s][k] = v;
  }
  return { pose: out, violations };
}

// ─── 3. CINEMÁTICA DIRECTA (jerarquía padre → hijo) ────────────────────────────────────────────────────────────────────
/**
 * Pose (ángulos) → esqueleto en px. Los ángulos se recortan a sus límites antes de calcular (por construcción, nunca hay
 * codos ni rodillas invertidos). p.pelvis = [x, y] (y = null → altura de pie). → sk con joints y la pose usada.
 */
export function pose(body, p = {}) {
  const base = NEUTRAL(), q = { ...base, ...p, L: { ...base.L, ...(p.L ?? {}) }, R: { ...base.R, ...(p.R ?? {}) } };
  const { pose: c, violations } = clampPose(q);
  const B = body, standH = B.thigh + B.shin + B.ankleH;
  const pelvis = P(c.pelvis?.[0] ?? 0, c.pelvis?.[1] ?? -standH);
  const up = (-90 + c.lean + B.stoop * 0.3) * D, down = up + Math.PI;
  // LÍNEA DE ACCIÓN: curve dobla la columna como un arco continuo (C) repartido entre lumbar y dorsal (+ = se encorva
  // hacia delante, − = pecho arriba); la cabeza sigue la curva. lean inclina el conjunto desde la pelvis.
  const curve = (c.curve ?? 0) * D, wA = up + curve * 0.35;
  const waist = add(pelvis, polar(B.torso * 0.45, wA));
  const chestBend = B.stoop * D * 0.7 + curve * 0.65;
  const chest = add(waist, polar(B.torso * 0.55, wA + chestBend));
  const neckA = wA + chestBend + curve * 0.3 + c.neck * D * 0.5 + B.stoop * D * 0.4;
  const neck = add(chest, polar(B.neck, neckA));
  const headA = neckA + c.neck * D * 0.5;
  const head = add(neck, polar(B.head * 0.5, headA));
  // Separación lateral (L lejano, R cercano a cámara): de frente, los hombros quedan en el borde del pecho y las caderas
  // en el de la pelvis; de perfil casi se superponen. w = medio ancho real de esa parte.
  const sx = (s, w) => (s === "L" ? -1 : 1) * B.spread * w;
  // ROTACIÓN (2.5D): la pelvis y el pecho giran sobre el eje vertical (yaw, + = el lado R va hacia delante). Vista de lado o
  // de tres cuartos: el lado que gira hacia delante avanza en pantalla; de frente, la línea se estrecha (coseno).
  const yawX = (s, yaw, w) => (s === "L" ? -1 : 1) * Math.sin((yaw ?? 0) * D) * w * (1 - B.spread * 0.8);
  const yawK = (yaw) => 1 - (1 - Math.cos((yaw ?? 0) * D)) * B.spread;
  const across = up + Math.PI / 2;                                     // eje perpendicular a la columna (hacia +x de pie)
  const j = { pelvis, waist, chest, neck, head, shoulder: {}, elbow: {}, wrist: {}, hand: {}, hip: {}, knee: {}, ankle: {}, heel: {}, toe: {} };
  const ad = {};
  for (const s of ["L", "R"]) {
    const o = c[s];
    j.shoulder[s] = add(add(add(chest, polar(-B.neck * 0.15 + (c.shrug ?? 0) * B.neck * 0.5, wA + chestBend)), polar(sx(s, Math.max(B.shoulderW * 0.5, B.rChest * (0.72 + 0.5 * B.spread) - B.rUpper[0] * (0.55 - 0.75 * B.spread))) * yawK(c.chestYaw), across)), P(yawX(s, c.chestYaw, B.shoulderW * 0.5), 0));
    const aU = down - o.shoulder * D, aF = aU - o.elbow * D, aH = aF - o.wrist * D;
    j.elbow[s] = add(j.shoulder[s], polar(B.upper, aU)); j.wrist[s] = add(j.elbow[s], polar(B.fore, aF)); j.hand[s] = add(j.wrist[s], polar(B.hand, aH));
    j.hip[s] = add(add(pelvis, polar(sx(s, Math.max(B.hipW * 0.5, B.rHip * (0.72 + 0.5 * B.spread) - B.rThigh[0] * 0.7)) * yawK(c.pelvisYaw), across)), P(yawX(s, c.pelvisYaw, B.hipW * 0.5), 0));
    const aT = down - o.hip * D, aS = aT + o.knee * D, aFt = aS - Math.PI / 2 + o.ankle * D;
    j.knee[s] = add(j.hip[s], polar(B.thigh, aT)); j.ankle[s] = add(j.knee[s], polar(B.shin, aS));
    const fl = B.foot * (1 - 0.6 * B.spread);   // de frente el pie apunta a cámara: se ve corto
    j.heel[s] = add(j.ankle[s], add(polar(B.ankleH * 0.9, aS), polar(-fl * 0.18, aFt)));
    j.toe[s] = add(j.ankle[s], add(polar(B.ankleH * 0.9, aS), polar(fl * 0.82, aFt)));
    ad[s] = { aU, aF, aH, aT, aS, aFt };
  }
  return { joints: j, pose: c, violations, angles: { up, down, neckA, headA, ...ad }, body: B, facing: 1, view: p.view ?? "tres", contacts: c.contacts ?? [] };
}

/** Mezcla dos poses de ángulos (para pasar de una a otra con easing o muelles). */
export function mixPose(a, b, k) {
  const m = (x, y) => (typeof x === "number" && typeof y === "number" ? lerp(x, y, k) : k < 0.5 ? x : y);
  const out = { ...a, ...b, lean: m(a.lean ?? 0, b.lean ?? 0), neck: m(a.neck ?? 0, b.neck ?? 0), curve: m(a.curve ?? 0, b.curve ?? 0), shrug: m(a.shrug ?? 0, b.shrug ?? 0), pelvisYaw: m(a.pelvisYaw ?? 0, b.pelvisYaw ?? 0), chestYaw: m(a.chestYaw ?? 0, b.chestYaw ?? 0) };
  out.pelvis = [m(a.pelvis?.[0] ?? 0, b.pelvis?.[0] ?? 0), a.pelvis?.[1] == null || b.pelvis?.[1] == null ? (k < 0.5 ? a.pelvis?.[1] : b.pelvis?.[1]) ?? null : lerp(a.pelvis[1], b.pelvis[1], k)];
  for (const s of ["L", "R"]) { out[s] = {}; for (const key of SIDE_KEYS) out[s][key] = m(a[s]?.[key] ?? 0, b[s]?.[key] ?? 0); }
  out.contacts = k < 0.5 ? a.contacts : b.contacts;
  return out;
}

// ─── 4. IK DE DOS HUESOS CON RESTRICCIONES ─────────────────────────────────────────────────────────────────────────────
/**
 * Lleva la muñeca (limb = 'brazo') o el tobillo (limb = 'pierna') del lado s a target [x, y] cambiando SOLO los ángulos
 * de ese miembro y respetando los límites. → { pose, reached, error } (error en px; reached si < 2 % del miembro).
 */
export function solveLimb(body, p, side, limb, target) {
  const sk = pose(body, p), j = sk.joints, A = sk.angles;
  const arm = limb === "brazo";
  const root = arm ? j.shoulder[side] : j.hip[side], a = arm ? body.upper : body.thigh, b = arm ? body.fore : body.shin;
  const T = P(target[0], target[1]), d = clamp(dist(root, T), Math.abs(a - b) + 1e-3, a + b - 1e-3);
  const th = ang(root, T), al = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1));
  // Codo: el antebrazo gira hacia delante (aF = aU − flex) → la raíz va a th + al. Rodilla: al revés.
  const aRoot = arm ? th + al : th - al;
  const flex = Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
  const out = structuredClone(p); out[side] = { ...(out[side] ?? {}) };
  if (arm) { out[side].shoulder = wrapDeg((A.down - aRoot) / D); out[side].elbow = 180 - flex / D; }
  else { out[side].hip = wrapDeg((A.down - aRoot) / D); out[side].knee = 180 - flex / D; }
  const got = pose(body, out).joints[arm ? "wrist" : "ankle"][side], error = dist(got, T);
  return { pose: out, reached: error < 0.02 * (a + b), error };
}

// ─── 5. BIBLIOTECA DE POSES ────────────────────────────────────────────────────────────────────────────────────────────
// Cada pose devuelve ángulos + contactos. Las que dependen del entorno reciben sus puntos (en px del personaje, suelo y = 0).
// Mézclalas con mixPose(a, b, k); para acciones complejas usa PREPARACIÓN → EJECUCIÓN → RECUPERACIÓN (keyframes()).
const S = (L, R, extra = {}) => ({ lean: 0, neck: 0, pelvis: [0, null], ...extra, L: { ...NEUTRAL().L, ...L }, R: { ...NEUTRAL().R, ...R } });
const feet = [{ point: "toe", side: "L", to: "suelo" }, { point: "toe", side: "R", to: "suelo" }, { point: "heel", side: "L", to: "suelo" }, { point: "heel", side: "R", to: "suelo" }];
export const POSES = {
  de_pie: () => ({ ...S({}, {}), contacts: feet }),
  /** phase 0..1 del ciclo; stride 0..1 amplitud. El desplazamiento lo da quien mueve al personaje (distance), no el tiempo. */
  caminar: ({ phase = 0, stride = 1 } = {}) => {
    const w = (k) => Math.sin(2 * Math.PI * (phase + k)), lift = (k) => Math.max(0, Math.sin(2 * Math.PI * (phase + k)));
    return { ...S({ hip: 24 * stride * w(0), knee: 8 + 50 * stride * lift(0.25), ankle: 8 * w(0.1), shoulder: -20 * stride * w(0), elbow: 14 },
      { hip: 24 * stride * w(0.5), knee: 8 + 50 * stride * lift(0.75), ankle: 8 * w(0.6), shoulder: -20 * stride * w(0.5), elbow: 14 }, { lean: 4 }),
      contacts: [{ point: "toe", side: w(0) < 0 ? "L" : "R", to: "suelo" }] };
  },
  correr: ({ phase = 0 } = {}) => {
    const w = (k) => Math.sin(2 * Math.PI * (phase + k)), lift = (k) => Math.max(0, Math.sin(2 * Math.PI * (phase + k)));
    return { ...S({ hip: 45 * w(0), knee: 20 + 90 * lift(0.25), ankle: 15 * w(0.1), shoulder: -40 * w(0), elbow: 85 },
      { hip: 45 * w(0.5), knee: 20 + 90 * lift(0.75), ankle: 15 * w(0.6), shoulder: -40 * w(0.5), elbow: 85 }, { lean: 14 }), contacts: [] };
  },
  /** seatY: altura del asiento (negativa: px sobre el suelo); seatX: borde delantero del asiento. */
  sentado: ({ seatY = -95, lean = 4 } = {}) => ({ ...S({ hip: 92, knee: 92, ankle: 0, shoulder: 18, elbow: 55 }, { hip: 88, knee: 88, ankle: 0, shoulder: 14, elbow: 60 }, { lean, pelvis: [0, seatY] }),
    contacts: [{ point: "pelvis", to: "asiento", y: seatY }, { point: "heel", side: "L", to: "suelo" }, { point: "heel", side: "R", to: "suelo" }] }),
  /** Arrodillado sobre una rodilla (R cercana en el suelo) o las dos (both). */
  arrodillado: ({ both = false } = {}) => ({ ...S(both ? { hip: 0, knee: 92, ankle: 40 } : { hip: 85, knee: 88, ankle: 0 }, { hip: 0, knee: 92, ankle: 40, shoulder: 10, elbow: 20 }, { lean: 6 }),
    contacts: both ? [{ point: "knee", side: "L", to: "suelo" }, { point: "knee", side: "R", to: "suelo" }] : [{ point: "knee", side: "R", to: "suelo" }, { point: "heel", side: "L", to: "suelo" }] }),
  /** Apoyado en una pared a la espalda (wallX < 0) o con la mano en la pared delante (hand: [x, y]). */
  apoyado: ({ wallX = -40, hand = null } = {}) => ({ ...S({ hip: 8, knee: 10 }, hand ? { shoulder: 80, elbow: 20 } : { hip: 18, knee: 22 }, { lean: hand ? 12 : -8 }),
    contacts: hand ? [...feet, { point: "wrist", side: "R", to: "pared", at: hand }] : [...feet, { point: "chest", to: "pared", x: wallX }] }),
  /** Tumbado boca arriba sobre una superficie a altura bedY (cabeza hacia +x). */
  tumbado: ({ bedY = -60 } = {}) => ({ ...S({ hip: 0, knee: 6, ankle: 30, shoulder: 2, elbow: 6 }, { hip: 0, knee: 4, ankle: 30, shoulder: 4, elbow: 10 }, { lean: 90, neck: 12, pelvis: [0, bedY] }),
    contacts: [{ point: "pelvis", to: "cama", y: bedY }, { point: "chest", to: "cama", y: bedY }] }),
  brazos_cruzados: () => ({ ...S({ shoulder: 22, elbow: 108, wrist: 5 }, { shoulder: 16, elbow: 112, wrist: 5 }), contacts: feet, front: { armL: true, armR: true } }),
  /** La mano cercana alcanza un punto [x, y]. */
  alcanzar: ({ to = [60, -150] } = {}) => ({ ...S({}, { shoulder: 70, elbow: 20 }), contacts: [...feet, { point: "wrist", side: "R", to: "objeto", at: to }] }),
  /** Las dos manos sostienen un objeto en [x, y] (separadas w px). */
  sostener: ({ at = [40, -140], w = 34 } = {}) => ({ ...S({ shoulder: 55, elbow: 60 }, { shoulder: 55, elbow: 60 }), contacts: [...feet, { point: "wrist", side: "L", to: "objeto", at: [at[0], at[1] - w / 2] }, { point: "wrist", side: "R", to: "objeto", at: [at[0], at[1] + w / 2] }], front: { armL: true } }),
  /** Trepar: manos en la baranda/borde (rail: [x, y]), un pie apoyado (step: [x, y]). phase alterna. */
  trepar: ({ rail = [34, -205], step = [20, -70], phase = 0 } = {}) => ({ ...S({ shoulder: 150, elbow: 30 }, { shoulder: 160, elbow: 20, hip: 70, knee: 95 }, { lean: 10 }),
    contacts: [{ point: "wrist", side: "L", to: "baranda", at: [rail[0] - 8, rail[1]] }, { point: "wrist", side: "R", to: "baranda", at: [rail[0] + 8, rail[1] - 6 * Math.sin(2 * Math.PI * phase)] }, { point: "ankle", side: "R", to: "apoyo", at: step }] }),
  /** Sostener a otra persona que cae (brazos bajo sus hombros en at). */
  sostener_persona: ({ at = [55, -95] } = {}) => ({ ...S({ hip: 85, knee: 95, shoulder: 60, elbow: 40 }, { hip: 0, knee: 95, ankle: 40, shoulder: 70, elbow: 50 }, { lean: 22 }),
    contacts: [{ point: "knee", side: "R", to: "suelo" }, { point: "heel", side: "L", to: "suelo" }, { point: "wrist", side: "L", to: "persona", at: [at[0] - 10, at[1]] }, { point: "wrist", side: "R", to: "persona", at: [at[0] + 10, at[1] + 8] }] }),
};

/** Acción compleja en 3 claves: preparación (anticipación), ejecución y recuperación → pose en el instante u (0..1). */
export function keyframes(prep, exec, rec, u, { split = [0.3, 0.7] } = {}) {
  const e = (k) => k * k * (3 - 2 * k);
  if (u <= split[0]) return mixPose(prep, exec, 0);
  if (u <= split[1]) return mixPose(prep, exec, e((u - split[0]) / (split[1] - split[0])));
  return mixPose(exec, rec, e((u - split[1]) / (1 - split[1])));
}

// ─── 7. CONTACTOS ──────────────────────────────────────────────────────────────────────────────────────────────────────
const pointOf = (sk, c) => (c.side ? sk.joints[c.point]?.[c.side] : sk.joints[c.point]);
/**
 * Ajusta la pose a sus contactos: mueve la pelvis para que pies/rodillas toquen el suelo (y = 0) o se siente en su asiento,
 * y lleva manos/pies con objetivo (at) por IK. → esqueleto final.
 */
export function solveContacts(body, sk0, { floorY = 0 } = {}) {
  let p = structuredClone(sk0.pose);
  for (const c of sk0.contacts ?? []) if (c.at && ["wrist", "ankle"].includes(c.point)) p = solveLimb(body, p, c.side, c.point === "wrist" ? "brazo" : "pierna", c.at).pose;
  let sk = pose(body, p);
  const seat = (sk0.contacts ?? []).find((c) => ["asiento", "cama"].includes(c.to));
  if (seat) {
    sk = pose(body, { ...p, pelvis: [p.pelvis?.[0] ?? 0, seat.y] }); p = sk.pose;
    // sentado: los pies bajan al suelo por IK (la pelvis se queda en el asiento)
    for (const c of (sk0.contacts ?? []).filter((c) => c.to === "suelo" && c.side && ["toe", "heel", "ankle"].includes(c.point))) {
      const q = pointOf(sk, c), an = sk.joints.ankle[c.side]; if (!q || Math.abs(q.y - floorY) < 1) continue;
      p = solveLimb(body, p, c.side, "pierna", [an.x, an.y + (floorY - q.y)]).pose; sk = pose(body, p);
    }
  }
  else {
    // El PRIMER contacto con el suelo manda (rodilla al arrodillarse, pie de apoyo al caminar): la pelvis baja o sube hasta él.
    const ground = (sk0.contacts ?? []).filter((c) => c.to === "suelo"), first = ground[0] && pointOf(sk, ground[0]);
    const low = first ? first.y : Math.max(sk.joints.toe.L.y, sk.joints.toe.R.y);
    sk = pose(body, { ...p, pelvis: [sk.joints.pelvis.x, sk.joints.pelvis.y + (floorY - low)] }); p = sk.pose;
    // Los demás apoyos de pie/talón de OTRA pierna se llevan al suelo por IK (sin mover la pelvis).
    for (const c of ground.slice(1)) {
      if (!c.side || !["toe", "heel", "ankle"].includes(c.point) || (ground[0].side === c.side && ground[0].point !== "knee")) continue;
      const q = pointOf(sk, c), an = sk.joints.ankle[c.side]; if (!q || Math.abs(q.y - floorY) < 1) continue;
      p = solveLimb(body, p, c.side, "pierna", [an.x, an.y + (floorY - q.y)]).pose; sk = pose(body, p);
    }
    for (const c of sk0.contacts ?? []) if (c.at && ["wrist", "ankle"].includes(c.point)) { p = solveLimb(body, sk.pose, c.side, c.point === "wrist" ? "brazo" : "pierna", c.at).pose; sk = pose(body, p); }
  }
  sk.contacts = sk0.contacts; return sk;
}
/** Error de cada contacto en px → [{ ...contacto, err, ok }] */
export function contactReport(sk, { floorY = 0, tol = 4 } = {}) {
  return (sk.contacts ?? []).map((c) => {
    const q = pointOf(sk, c); if (!q) return { ...c, err: Infinity, ok: false };
    let err = 0;
    if (c.to === "suelo") err = Math.abs(q.y - floorY);
    else if (c.y != null) err = Math.abs(q.y - c.y);
    else if (c.x != null) err = Math.abs(q.x - c.x);
    else if (c.at) err = dist(q, P(c.at[0], c.at[1]));
    return { ...c, err: f(err), ok: err <= tol };
  });
}

// ─── 4b. CONTORNOS ORGÁNICOS (trazados SVG «d») ────────────────────────────────────────────────────────────────────────
/** Miembro ahusado de A (radio ra) a B (radio rb), con extremos redondos: empalma sin costura con la pieza vecina. */
export function taper(A, B, ra, rb) {
  const L = dist(A, B) || 1e-6, a = ang(A, B), d = ra - rb, s = clamp(d / L, -0.99, 0.99), phi = Math.acos(s);
  const pA1 = add(A, polar(ra, a + phi)), pA2 = add(A, polar(ra, a - phi)), pB1 = add(B, polar(rb, a + phi)), pB2 = add(B, polar(rb, a - phi));
  return `M${f(pA1.x)},${f(pA1.y)} L${f(pB1.x)},${f(pB1.y)} A${f(rb)},${f(rb)} 0 0 0 ${f(pB2.x)},${f(pB2.y)} L${f(pA2.x)},${f(pA2.y)} A${f(ra)},${f(ra)} 0 1 0 ${f(pA1.x)},${f(pA1.y)} Z`;
}
const ellipseD = (c, rx, ry, rot = 0) => {
  const p1 = add(c, polar(rx, rot)), p2 = add(c, polar(-rx, rot));
  return `M${f(p1.x)},${f(p1.y)} A${f(rx)},${f(ry)} ${f(rot / D)} 1 1 ${f(p2.x)},${f(p2.y)} A${f(rx)},${f(ry)} ${f(rot / D)} 1 1 ${f(p1.x)},${f(p1.y)} Z`;
};
// De frente el torso muestra su ANCHO; de perfil, su PROFUNDIDAD (≈ 70 %). Hombros y caderas se separan en la misma medida.
const torsoK = (B) => 0.72 + 0.5 * B.spread;
/** Torso con pecho, cintura y cadera, curvo (no un rectángulo). */
function torsoD(B, j, A, loose = 0, hem = 0) {
  const n = A.up + Math.PI / 2, w = (r) => r * torsoK(B) + loose;
  const pts = [[j.chest, w(B.rChest)], [j.waist, w(B.rWaist)], [hem ? add(j.pelvis, polar(hem, A.down)) : j.pelvis, w(B.rHip) * (hem ? 1.12 : 1)]];
  const R = pts.map(([q, r]) => add(q, polar(r, n))), L = pts.map(([q, r]) => add(q, polar(-r, n)));
  const top = add(j.chest, polar(B.neck * 0.35 + loose * 0.3, A.up)), bot = add(pts[2][0], polar(hem ? 0 : B.rHip * 0.55, A.down));
  return `M${f(top.x)},${f(top.y)} Q${f(R[0].x)},${f(R[0].y - 0)} ${f(R[0].x)},${f(R[0].y)} Q${f(R[1].x)},${f(R[1].y)} ${f(R[2].x)},${f(R[2].y)} Q${f(bot.x + (R[2].x - bot.x) * 0.5)},${f(bot.y)} ${f(bot.x)},${f(bot.y)} Q${f(bot.x + (L[2].x - bot.x) * 0.5)},${f(bot.y)} ${f(L[2].x)},${f(L[2].y)} Q${f(L[1].x)},${f(L[1].y)} ${f(L[0].x)},${f(L[0].y)} Q${f(L[0].x)},${f(L[0].y)} ${f(top.x)},${f(top.y)} Z`;
}
/** Mano con forma (palma + pulgar) en la dirección del antebrazo. grip: 0 abierta … 1 puño. */
function handD(B, wrist, hand, grip = 0.3) {
  const a = ang(wrist, hand), L = dist(wrist, hand) * lerp(1, 0.72, grip), r = B.rFore[1] * 1.55;
  const tip = add(wrist, polar(L, a)), palm = taper(wrist, tip, r, r * 0.8);
  const th = add(wrist, polar(L * 0.42, a - 0.9)), thumb = taper(add(wrist, polar(L * 0.2, a - 0.3)), th, r * 0.45, r * 0.3);
  return palm + " " + thumb;
}
/** Pie con talón y empeine. */
function footD(B, ankle, heel, toe) { return taper(heel, toe, B.rShin[1] * 1.0, B.rShin[1] * 0.75) + " " + taper(ankle, heel, B.rShin[1], B.rShin[1] * 0.95); }

/**
 * Silueta anatómica por piezas, en orden de dibujo (de atrás hacia delante): [{ name, side, layer, depth, d }].
 * opts.grip = { L, R } (0 abierta … 1 puño); opts.view = 'frente'|'tres'|'perfil'|'espalda' (en espalda, el lado
 * lejano pasa delante). La pose puede pedir brazos delante del torso (front).
 */
export function bodyParts(body, sk, opts = {}) {
  const B = body, j = sk.joints, A = sk.angles, back = (opts.view ?? sk.view) === "espalda";
  const near = back ? "L" : "R", far = back ? "R" : "L", front = sk.pose.front ?? {};
  const parts = [];
  const limb = (s, kind) => {
    if (kind === "pierna") return [
      { name: "muslo", side: s, d: taper(j.hip[s], j.knee[s], B.rThigh[0], B.rThigh[1]) },
      { name: "pierna", side: s, d: taper(j.knee[s], j.ankle[s], B.rThigh[1] * 0.96, B.rShin[1]) },
      { name: "pie", side: s, d: footD(B, j.ankle[s], j.heel[s], j.toe[s]) }];
    return [
      { name: "brazo", side: s, d: taper(j.shoulder[s], j.elbow[s], B.rUpper[0], B.rUpper[1]) },
      { name: "antebrazo", side: s, d: taper(j.elbow[s], j.wrist[s], B.rUpper[1] * 0.95, B.rFore[1]) },
      { name: "mano", side: s, d: handD(B, j.wrist[s], j.hand[s], opts.grip?.[s] ?? 0.3) }];
  };
  const order = [
    [limb(far, "brazo"), front["arm" + far] ? 6 : 0], [limb(far, "pierna"), 1],
    [[{ name: "torso", d: torsoD(B, j, A) }], 2],
    [[{ name: "cuello", d: taper(j.chest, add(j.neck, polar(B.rNeck * 0.4, A.neckA)), B.rNeck * 1.15, B.rNeck) }], 3],
    [[{ name: "cabeza", d: ellipseD(j.head, B.head * 0.5, B.headW * 0.5, A.headA + Math.PI / 2) }], 4],
    [limb(near, "pierna"), 5], [limb(near, "brazo"), front["arm" + near] ? 7 : 6],
  ];
  for (const [list, depth] of order) for (const p of list) parts.push({ ...p, layer: "cuerpo", depth });
  return parts.sort((a, b) => a.depth - b.depth);
}

// ─── 6. ROPA (separada de la anatomía) ─────────────────────────────────────────────────────────────────────────────────
/**
 * Prenda anclada al esqueleto, con su propia holgura (loose, px), caída y vaivén (sway: grados, p. ej. de springTrack).
 * tipos: camisa | manga | pantalon | falda | habito | capa | levita | velo | sombrero.  → [{ name, layer:'ropa', depth, d }]
 * La profundidad la decide la prenda: la capa va detrás de todo; la falda delante de las piernas y detrás de los brazos.
 */
export function garment(type, body, sk, { loose = 6, length = 1, flare = 1, sway = 0, brim = 1 } = {}) {
  const B = body, j = sk.joints, A = sk.angles, n = A.up + Math.PI / 2, out = [];
  const hang = (from, w0, w1, len, depth, name) => {
    const dir = A.down + sway * D, end = add(from, polar(len, dir)), m = n + sway * D;
    const a = add(from, polar(w0, n)), b = add(from, polar(-w0, n)), c = add(end, polar(-w1, m)), d = add(end, polar(w1, m)), hem = add(end, polar(w1 * 0.08, dir));
    out.push({ name, layer: "ropa", depth, d: `M${f(a.x)},${f(a.y)} L${f(d.x)},${f(d.y)} Q${f(hem.x)},${f(hem.y + w1 * 0.06)} ${f(c.x)},${f(c.y)} L${f(b.x)},${f(b.y)} Z` });
  };
  const sleeve = (s, depth) => out.push({ name: "manga", side: s, layer: "ropa", depth, d: taper(j.shoulder[s], j.elbow[s], B.rUpper[0] + loose, B.rUpper[1] + loose) + " " + taper(j.elbow[s], add(j.elbow[s], polar(dist(j.elbow[s], j.wrist[s]) * 0.85 * length, ang(j.elbow[s], j.wrist[s]))), B.rUpper[1] + loose, B.rFore[1] + loose * 1.3) });
  const legs = B.thigh + B.shin;
  switch (type) {
    case "camisa": case "levita": {
      // sigue la forma del torso (pecho, cintura, cadera) con holgura; la levita además baja en faldón desde la cintura
      out.push({ name: type, layer: "ropa", depth: 2.5, d: torsoD(B, j, A, loose, type === "levita" ? 0 : B.rHip * 0.35) });
      if (type === "levita") hang(j.waist, B.rWaist + loose, (B.rHip * 1.3 + loose * 2) * flare, (B.torso * 0.45 + legs * 0.42) * length, 5.7, "faldon");
      sleeve("L", 0.5); sleeve("R", 6.5); break;
    }
    case "manga": sleeve("L", 0.5); sleeve("R", 6.5); break;
    case "pantalon": for (const [s, dp] of [["L", 1.5], ["R", 5.5]]) out.push({ name: "pernera", side: s, layer: "ropa", depth: dp, d: taper(j.hip[s], j.knee[s], B.rThigh[0] + loose, B.rThigh[1] + loose) + " " + taper(j.knee[s], j.ankle[s], B.rThigh[1] + loose, B.rShin[1] + loose * 1.2) }); break;
    case "falda": hang(j.waist, B.rWaist + loose, (B.rHip * 1.6 + loose * 3) * flare, (legs * 0.95 + B.torso * 0.2) * length, 5.8, "falda"); break;
    case "habito": hang(j.chest, B.rChest + loose, (B.rHip * 1.5 + loose * 3) * flare, (B.torso * 0.6 + legs * 0.98) * length, 5.8, "habito"); sleeve("L", 0.5); sleeve("R", 6.6); break;
    case "capa": hang(j.shoulder.R, B.shoulderW * 0.6 + loose, (B.shoulderW + loose * 4) * flare, (B.torso + legs * 0.8) * length, -1, "capa"); break;
    case "velo": out.push({ name: "velo", layer: "ropa", depth: 4.5, d: taper(add(j.head, polar(B.head * 0.15, A.headA + Math.PI)), add(j.chest, polar(-B.rChest * 0.6, n)), B.head * 0.58, B.rChest * 0.85) }); break;
    case "sombrero": {
      const top = add(j.head, polar(B.head * 0.5, A.headA)), rim = add(j.head, polar(B.head * 0.4, A.headA));
      out.push({ name: "copa", layer: "ropa", depth: 4.6, d: taper(rim, add(top, polar(B.head * 0.25, A.headA)), B.headW * 0.42, B.headW * 0.36) });
      out.push({ name: "ala", layer: "ropa", depth: 4.7, d: ellipseD(rim, B.headW * 0.8 * brim, B.head * 0.09, A.headA + Math.PI / 2) });
      break;
    }
  }
  return out;
}

/** Junta y ordena piezas de cuerpo y ropa y las pinta con el estilo: style(part) → { fill, stroke, lineWidth } | null. */
export function render(ctx, parts, style) {
  const P2 = globalThis.Path2D;
  // Por grupo de profundidad: primero el CONTORNO de todas sus piezas (el doble de grueso) y luego los RELLENOS encima.
  // Así hombro, brazo, antebrazo y mano se leen como UNA forma continua (sin las costuras de un muñeco articulado),
  // y cada miembro sigue separado del torso por su contorno.
  for (const group of groupsByDepth(parts)) {
    const items = group.map((p) => [p, style(p)]).filter(([, st]) => st);
    for (const [p, st] of items) if (st.stroke) { ctx.strokeStyle = st.stroke; ctx.lineWidth = (st.lineWidth ?? 2) * 2; ctx.lineJoin = "round"; ctx.stroke(new P2(p.d)); }
    for (const [p, st] of items) if (st.fill) { ctx.fillStyle = st.fill; ctx.fill(new P2(p.d)); }
  }
}
function groupsByDepth(parts) {
  const m = new Map(); for (const p of parts) { const k = p.depth; if (!m.has(k)) m.set(k, []); m.get(k).push(p); }
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
}

// ─── 8. HOJA DE MODELO Y DIAGNÓSTICO ───────────────────────────────────────────────────────────────────────────────────
/** Vistas de la hoja de modelo: frente, tres cuartos, perfil y espalda (spread = cuánto se separan los lados; turn = cara). */
export const VIEWS = { frente: { spread: 1, turn: 0, view: "frente" }, tres: { spread: 0.55, turn: 0.5, view: "tres" }, perfil: { spread: 0.12, turn: 1, view: "perfil" }, espalda: { spread: 1, turn: 0, view: "espalda" } };
/** Cuerpo en una vista concreta (para la hoja de modelo): mismo build y altura, otro spread. */
export const bodyInView = (body, view) => ({ ...body, spread: VIEWS[view]?.spread ?? body.spread });

/**
 * Capas de diagnóstico sobre el dibujo: 'esqueleto' | 'silueta' | 'articulaciones' | 'ropa' | 'contactos'.
 * Las articulaciones que tocaron un límite salen en rojo; los contactos, verdes si se cumplen y rojos si no.
 */
export function drawDiagnostics(ctx, sk, parts = [], layer = "esqueleto", { scale = 1 } = {}) {
  const j = sk.joints, lw = 2 / scale, P2 = globalThis.Path2D;
  ctx.save(); ctx.lineWidth = lw;
  const line = (a, b) => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); };
  const dot = (q, r, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(q.x, q.y, r / scale, 0, Math.PI * 2); ctx.fill(); };
  const bones = [["pelvis", "waist"], ["waist", "chest"], ["chest", "neck"], ["neck", "head"]];
  const sideBones = [["shoulder", "elbow"], ["elbow", "wrist"], ["wrist", "hand"], ["hip", "knee"], ["knee", "ankle"], ["ankle", "toe"], ["ankle", "heel"]];
  if (layer === "esqueleto" || layer === "articulaciones") {
    ctx.strokeStyle = "#0a84ff";
    for (const [a, b] of bones) line(j[a], j[b]);
    for (const s of ["L", "R"]) { ctx.strokeStyle = s === "R" ? "#0a84ff" : "#64a8ff"; line(j.chest, j.shoulder[s]); line(j.pelvis, j.hip[s]); for (const [a, b] of sideBones) line(j[a][s], j[b][s]); }
  }
  if (layer === "articulaciones") {
    const hit = new Set(sk.violations.map((v) => v.joint + (v.side ?? "")));
    for (const k of ["pelvis", "waist", "chest", "neck", "head"]) dot(j[k], 5, hit.has(k === "chest" ? "lean" : k) ? "#ff3b30" : "#ffcc00");
    for (const s of ["L", "R"]) for (const k of ["shoulder", "elbow", "wrist", "hip", "knee", "ankle"]) dot(j[k][s], 5, hit.has(k + s) ? "#ff3b30" : "#ffcc00");
  }
  if (layer === "silueta" || layer === "ropa") {
    ctx.strokeStyle = layer === "ropa" ? "#bf5af2" : "#30d158";
    for (const p of parts.filter((q) => (layer === "ropa" ? q.layer === "ropa" : q.layer === "cuerpo"))) ctx.stroke(new P2(p.d));
  }
  if (layer === "contactos") for (const c of contactReport(sk)) { const q = pointOf(sk, c); if (q) { dot(q, 8, c.ok ? "#30d158" : "#ff3b30"); if (c.at) { ctx.strokeStyle = "#ff9f0a"; line(q, P(c.at[0], c.at[1])); } } }
  ctx.restore();
}
export const DIAG_LAYERS = ["esqueleto", "silueta", "articulaciones", "ropa", "contactos"];

// ─── 9. VALIDACIÓN ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** Problemas de una pose ya calculada: límites forzados y contactos sin cumplir. → string[] */
export function validate(sk, { tol = 4 } = {}) {
  const out = sk.violations.map((v) => `${v.joint}${v.side ? " " + v.side : ""} pedido a ${Math.round(v.value)}° fuera de su límite [${v.limit.join(", ")}]`);
  for (const c of contactReport(sk, { tol })) if (!c.ok) out.push(`contacto ${c.point}${c.side ? " " + c.side : ""} con ${c.to} falla por ${c.err} px`);
  return out;
}

// Grabación para la fábrica: en cada fotograma representativo, record(...) y al final escribe anatomiaDump() en anatomia.json.
const REC = [];
/** x, y, scale: dónde y a qué escala se dibujó el esqueleto en el cuadro (px); facing: 1 a la derecha, −1 a la izquierda. */
export function record({ id, scene, t, sk, x = 0, y = 0, scale = 1, facing = 1, contacts = null }) {
  const W = (q) => [f(x + q.x * scale * facing), f(y + q.y * scale)], j = sk.joints, joints = {};
  for (const k of ["pelvis", "waist", "chest", "neck", "head"]) joints[k] = W(j[k]);
  for (const s of ["L", "R"]) for (const k of ["shoulder", "elbow", "wrist", "hand", "hip", "knee", "ankle", "heel", "toe"]) joints[`${k}.${s}`] = W(j[k][s]);
  REC.push({ id, scene, t: f(t), scale: f(scale), facing, joints, contacts: (contacts ?? contactReport(sk)).map((c) => ({ point: c.point, side: c.side, to: c.to, err: f((c.err ?? 0) * scale), ok: c.ok })) });
}
export const anatomiaDump = () => REC.slice();

/**
 * Revisa lo grabado en una película (anatomia.json): por personaje, los largos de cada hueso deben mantenerse (±12 %),
 * los miembros deben estar unidos, rodillas y codos no se invierten, los contactos se cumplen y dos personajes no se
 * atraviesan (salvo los pares permitidos, p. ej. un abrazo). → string[] (vacío = bien)
 */
export function checkRecorded(frames = [], { allowTouch = [] } = {}) {
  const out = new Set(), J = (fr, k) => fr.joints[k] && P(fr.joints[k][0], fr.joints[k][1]);
  const BONES = [["pelvis", "waist"], ["waist", "chest"], ["chest", "neck"], ["neck", "head"], ...["L", "R"].flatMap((s) => [[`shoulder.${s}`, `elbow.${s}`], [`elbow.${s}`, `wrist.${s}`], [`hip.${s}`, `knee.${s}`], [`knee.${s}`, `ankle.${s}`]])];
  const byId = new Map(); for (const fr of frames) { if (!byId.has(fr.id)) byId.set(fr.id, []); byId.get(fr.id).push(fr); }
  for (const [id, list] of byId) {
    for (const [a, b] of BONES) {
      const lens = list.map((fr) => { const A = J(fr, a), Bq = J(fr, b); return A && Bq ? dist(A, Bq) / (fr.scale || 1) : null; });
      const ok = lens.filter((v) => v != null).sort((x, y) => x - y), med = ok[Math.floor(ok.length / 2)];
      list.forEach((fr, i) => {
        const tag = `${id} · escena ${fr.scene} t=${fr.t} s`;
        if (lens[i] == null) { out.add(`ANATOMÍA · ${tag}: falta ${lens[i] === null && !J(fr, a) ? a : b}: miembro desconectado o sin dibujar`); return; }
        if (med && Math.abs(lens[i] / med - 1) > 0.12) out.add(`ANATOMÍA · ${tag}: el hueso ${a}→${b} mide ${Math.round(100 * lens[i] / med)} % de lo normal en este personaje (proporciones inconsistentes o pieza despegada)`);
      });
    }
    for (const fr of list) {
      const tag = `${id} · escena ${fr.scene} t=${fr.t} s`;
      for (const s of ["L", "R"]) {
        // rodilla: con el personaje mirando a facing, la rodilla queda por DELANTE de la línea cadera→tobillo; el codo, por DETRÁS de hombro→muñeca
        const cross = (a, m, b) => { const A = J(fr, a), M = J(fr, m), Bq = J(fr, b); if (!A || !M || !Bq) return 0; return ((Bq.x - A.x) * (M.y - A.y) - (Bq.y - A.y) * (M.x - A.x)) / Math.max(1, dist(A, Bq)); };
        const knee = cross(`hip.${s}`, `knee.${s}`, `ankle.${s}`) * fr.facing, elbow = cross(`shoulder.${s}`, `elbow.${s}`, `wrist.${s}`) * fr.facing;
        if (knee > 4) out.add(`ANATOMÍA · ${tag}: la rodilla ${s} está doblada al revés`);
        if (elbow < -4) out.add(`ANATOMÍA · ${tag}: el codo ${s} está doblado al revés`);
      }
      for (const c of fr.contacts ?? []) if (c.ok === false) out.add(`ANATOMÍA · ${tag}: el contacto ${c.point}${c.side ? " " + c.side : ""} con ${c.to} no se cumple (${c.err} px): flota o atraviesa`);
    }
  }
  // cuerpos que se atraviesan: torsos (pecho–pelvis) de dos personajes en el mismo instante demasiado cerca
  const byT = new Map(); for (const fr of frames) { const k = `${fr.scene}@${fr.t}`; if (!byT.has(k)) byT.set(k, []); byT.get(k).push(fr); }
  for (const [, list] of byT) for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) {
    const a = list[i], b = list[k]; if (allowTouch.some((p) => p.includes(a.id) && p.includes(b.id))) continue;
    const ca = J(a, "waist"), cb = J(b, "waist"), ra = a.scale * 20, rb = b.scale * 20;
    if (ca && cb && dist(ca, cb) < 0.8 * (ra + rb)) out.add(`ANATOMÍA · escena ${a.scene} t=${a.t} s: ${a.id} y ${b.id} se atraviesan (torsos encimados)`);
  }
  return [...out].slice(0, 15);
}

// ─── SVG (sin canvas): hoja de modelo, hoja de poses y diagnóstico por capas ───────────────────────────────────────────
const svgPath = (d, fill, stroke, w = 2, extra = "") => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round" ${extra}/>`;
function skeletonSVG(sk) {
  const j = sk.joints, L = (a, b, c) => `<line x1="${f(a.x)}" y1="${f(a.y)}" x2="${f(b.x)}" y2="${f(b.y)}" stroke="${c}" stroke-width="2.5"/>`, out = [];
  for (const [a, b] of [["pelvis", "waist"], ["waist", "chest"], ["chest", "neck"], ["neck", "head"]]) out.push(L(j[a], j[b], "#0a84ff"));
  for (const s of ["L", "R"]) { const c = s === "R" ? "#0a84ff" : "#7fb6ff"; out.push(L(j.chest, j.shoulder[s], c), L(j.pelvis, j.hip[s], c)); for (const [a, b] of [["shoulder", "elbow"], ["elbow", "wrist"], ["wrist", "hand"], ["hip", "knee"], ["knee", "ankle"], ["ankle", "toe"], ["ankle", "heel"]]) out.push(L(j[a][s], j[b][s], c)); }
  return out.join("");
}
function jointsSVG(sk) {
  const j = sk.joints, hit = new Set(sk.violations.map((v) => v.joint + (v.side ?? ""))), out = [];
  const C = (q, bad) => `<circle cx="${f(q.x)}" cy="${f(q.y)}" r="5" fill="${bad ? "#ff3b30" : "#ffcc00"}" stroke="#333"/>`;
  for (const k of ["pelvis", "waist", "chest", "neck", "head"]) out.push(C(j[k], false));
  for (const s of ["L", "R"]) for (const k of ["shoulder", "elbow", "wrist", "hip", "knee", "ankle"]) out.push(C(j[k][s], hit.has(k + s)));
  return out.join("");
}
function contactsSVG(sk) {
  return contactReport(sk).map((c) => { const q = pointOf(sk, c); return q ? `<circle cx="${f(q.x)}" cy="${f(q.y)}" r="8" fill="none" stroke="${c.ok ? "#30d158" : "#ff3b30"}" stroke-width="3"/>` : ""; }).join("");
}
/**
 * Hoja en SVG: una columna por pose/vista y una fila por capa (esqueleto, silueta, articulaciones, ropa, contactos, final).
 * items = [{ label, body, sk, parts }]; style(part) → { fill, stroke } para la fila «final».
 */
export function sheetSVG(items, { layers = ["esqueleto", "silueta", "articulaciones", "ropa", "contactos", "final"], cell = 230, style = null } = {}) {
  const pad = 18, W = items.length * cell + pad * 2, H = layers.length * cell * 1.35 + 40;
  const st = style ?? ((p) => p.layer === "ropa" ? { fill: "#3a3f58", stroke: "#15172a" } : { fill: p.name === "cabeza" || p.name === "mano" || p.name === "cuello" ? "#e9c9a8" : "#c9a184", stroke: "#3b2a20" });
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="system-ui,sans-serif"><rect width="${W}" height="${H}" fill="#f6f3ec"/>`];
  items.forEach((it, i) => {
    const h = it.body.height, k = (cell * 1.2) / (h * 1.15);
    out.push(`<text x="${pad + i * cell + cell / 2}" y="24" font-size="15" text-anchor="middle" fill="#222">${it.label}</text>`);
    layers.forEach((layer, r) => {
      const ox = pad + i * cell + cell / 2, oy = 40 + r * cell * 1.35 + cell * 1.25;
      out.push(`<g transform="translate(${f(ox)},${f(oy)}) scale(${f(k)})"><line x1="-200" y1="0" x2="200" y2="0" stroke="#bbb" stroke-width="${f(1 / k)}"/>`);
      const body = it.parts.filter((p) => p.layer === "cuerpo"), ropa = it.parts.filter((p) => p.layer === "ropa");
      if (layer === "esqueleto") out.push(skeletonSVG(it.sk));
      if (layer === "silueta") for (const p of body) out.push(svgPath(p.d, "rgba(48,209,88,.12)", "#1f9a43", 2 / k));
      if (layer === "articulaciones") { for (const p of body) out.push(svgPath(p.d, "none", "#ccc", 1.5 / k)); out.push(skeletonSVG(it.sk), jointsSVG(it.sk)); }
      if (layer === "ropa") { for (const p of body) out.push(svgPath(p.d, "none", "#ccc", 1.5 / k)); for (const p of ropa) out.push(svgPath(p.d, "rgba(191,90,242,.15)", "#8e3bc0", 2 / k)); }
      if (layer === "contactos") { for (const p of body) out.push(svgPath(p.d, "#e8e2d6", "#aaa", 1.5 / k)); out.push(contactsSVG(it.sk)); }
      if (layer === "final") for (const g of groupsByDepth(it.parts)) {
        for (const p of g) { const s = st(p); if (s?.stroke) out.push(svgPath(p.d, "none", s.stroke, (2 * (s.lineWidth ?? 2)) / k)); }
        for (const p of g) { const s = st(p); if (s?.fill) out.push(svgPath(p.d, s.fill, "none", 0)); }
      }
      out.push(`</g>`);
      if (i === 0) out.push(`<text x="6" y="${f(40 + r * cell * 1.35 + 16)}" font-size="12" fill="#666">${layer}</text>`);
    });
  });
  out.push("</svg>");
  return out.join("\n");
}
