// rig.js — esqueleto 2.5D para personajes dibujados en código (Canvas 2D, SVG o lo que sea). Solo matemáticas, sin dependencias.
// ⚠ Para dibujar CUERPOS usa anatomy.js (jerarquía, límites articulares, IK con restricciones, poses, contornos orgánicos,
//   ropa separada, contactos y validación). rig.js sigue sirviendo para la marcha sin patinar (distance), la escala del
//   reparto (makeCast/makeStage/auditShot), la vida en reposo (idle/blink/contactShadow), faceView y los muelles.
//
// POR QUÉ: los fallos típicos de un personaje hecho a mano con senos sueltos son brazos que se balancean juntos (o con la
// pierna del mismo lado), pies que patinan, codos y rodillas doblados al revés, brazos que se separan del hombro y poses
// que saltan de golpe. Este esqueleto los evita por construcción:
//   · rodillas y codos con cinemática inversa de dos huesos: cada hueso conserva SIEMPRE su largo y nace en su articulación;
//   · los pies que pisan quedan clavados en el suelo: la fase de la marcha sale de la DISTANCIA recorrida, no del tiempo;
//   · la cadera baja y sube sola para que el pie de apoyo llegue al suelo (péndulo invertido);
//   · cada brazo se balancea en oposición a la pierna de su lado (brazo izquierdo adelante = pierna derecha adelante);
//   · el hombro sube y se adelanta cuando el brazo se levanta.
//
// USO (el personaje mira a +x; para que mire a la izquierda, dibuja con ctx.scale(-1,1)). y crece hacia abajo; el origen
// (0,0) es el suelo bajo la pelvis.
//
//   import { makeRig, bone, mixPose, audit } from './rig.js';
//   const rig = makeRig({ thigh: 72, shin: 70, upper: 62, fore: 58 });      // medidas en px a escala 1 (opcionales)
//   // en cada fotograma:
//   const x = lerp(200, 900, ease(u));                                     // TÚ decides dónde está el personaje…
//   const sk = rig.pose({ distance: x - 200, gait: 1 });                   // …y la marcha se deriva de esa distancia
//   ctx.translate(x, groundY);
//   for (const name of sk.order) drawPart(name, sk);                       // de atrás hacia delante
//   // con bone(sk.hip.L, sk.knee.L) tienes {x, y, angle, len}: translate(x,y), rotate(angle) y dibuja el muslo
//   // COLGANDO hacia +y con largo len (el mismo dibujo vale para cualquier pose).
//
// POSE (todo opcional; mézclalas con mixPose(a, b, k) y nunca cambies de pose dentro de un if):
//   distance  px recorridos desde el inicio (pon esto cuando el personaje se desplaza; evita que patine)
//   phase     ciclos de marcha (alternativa a distance, para caminar en el sitio / cinta)
//   gait      0 = quieto … 1 = marcha completa (súbelo/bájalo con suavidad al arrancar y al parar)
//   run       0 = caminar … 1 = correr (fase de vuelo, más zancada, codos a 90°)
//   stride    largo de zancada en px (por defecto según la pierna)
//   lean      inclinación del tronco en radianes (+ hacia delante)
//   crouch    0 … 1 agacharse (las rodillas se doblan solas)
//   look      giro de la cabeza en radianes (+ abajo/adelante)
//   armSwing  amplitud del balanceo de brazos en radianes (0,45 por defecto)
//   arms      { L: { to: [x, y], w: 0..1 }, R: {...} }  mano hacia un punto (coordenadas del personaje); w mezcla con el balanceo
//   legs      { L: { to: [x, y], w: 0..1 }, R: {...} }  tobillo hacia un punto (sentarse, arrodillarse, patear)
//   pelvis    [dx, dy] desplazamiento extra de la pelvis (sentado: dy positivo la baja)
//
// RESULTADO sk: pelvis, chest, neck, head (centro), hip/knee/ankle/toe/shoulder/elbow/hand con .L y .R (L = lado lejano,
// R = lado cercano a cámara), reached {handL, handR, footL, footR}, order (orden de dibujo), y medidas del rig.
//
// AUDITORÍA: audit(rig, t => ({ x, pose }), { t0, t1, fps }) recorre la escena y devuelve { ok, issues[] } con pies que
// patinan, saltos de pose de un fotograma a otro, manos/pies que no llegan y brazos que no alternan con las piernas.
// Ejecútala en cada escena con personajes que se mueven y corrige hasta que salga ok.

const TAU = Math.PI * 2;
const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (k) => k * k * (3 - 2 * k);
const frac = (v) => v - Math.floor(v);
const P = (x, y) => ({ x, y });
const add = (p, q) => P(p.x + q.x, p.y + q.y);
const polar = (len, ang) => P(Math.cos(ang) * len, Math.sin(ang) * len);
const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

export const DEFAULT_BODY = {
  thigh: 72, shin: 70, ankle: 10, foot: 34,      // pierna (ankle = altura del tobillo sobre el suelo)
  torso: 118, neck: 20, head: 44,                // pelvis→pecho, pecho→base del cuello, cuello→centro de la cabeza
  upper: 62, fore: 58,                           // brazo y antebrazo (hasta la muñeca)
  hips: 26, shoulders: 44,                       // ancho de cadera y de hombros
  spread: 0.35,                                  // 0 = perfil puro, 1 = casi de frente (separa en x los lados L/R)
};

/** Cinemática inversa de dos huesos. bend = -1 dobla hacia delante (rodilla), +1 hacia atrás (codo). */
export function ik2(root, target, a, b, bend) {
  const dx = target.x - root.x, dy = target.y - root.y;
  const d = Math.hypot(dx, dy);
  const dd = clamp(d, Math.abs(a - b) + 1e-3, a + b - 1e-3);
  const th = Math.atan2(dy, dx);
  const al = Math.acos(clamp((a * a + dd * dd - b * b) / (2 * a * dd), -1, 1));
  return { mid: add(root, polar(a, th + bend * al)), end: add(root, polar(dd, th)), reached: Math.abs(d - dd) < 0.75 };
}

/** Segmento listo para dibujar: translate(x,y) + rotate(angle) y dibuja la pieza colgando hacia +y con largo len. */
export function bone(a, b) {
  return { x: a.x, y: a.y, len: dist(a, b), angle: Math.atan2(b.y - a.y, b.x - a.x) - Math.PI / 2 };
}

/** Mezcla dos poses (números, arreglos y objetos anidados). Para pasar de una pose a otra con keyframes y easing. */
export function mixPose(a = {}, b = {}, k) {
  const out = {};
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const va = a[key], vb = b[key];
    if (typeof va === "number" || typeof vb === "number") out[key] = lerp(va ?? (key === "w" ? 0 : vb), vb ?? (key === "w" ? 0 : va), k);
    else if (Array.isArray(va) || Array.isArray(vb)) out[key] = (va ?? vb).map((v, i) => lerp(va ? va[i] : vb[i], vb ? vb[i] : va[i], k));
    else if ((va && typeof va === "object") || (vb && typeof vb === "object")) out[key] = mixPose(va ?? {}, vb ?? {}, k);
    else out[key] = k < 0.5 ? va : vb;
  }
  return out;
}

export function makeRig(body = {}) {
  const B = { ...DEFAULT_BODY, ...body };
  const leg = B.thigh + B.shin, arm = B.upper + B.fore;

  function gaitParams(p) {
    const gait = clamp(p.gait ?? (p.distance != null || p.phase != null ? 1 : 0), 0, 1);
    const run = clamp(p.run ?? 0, 0, 1);
    const crouch = clamp(p.crouch ?? 0, 0, 1);
    const ext = lerp(0.975, 0.94, run) - 0.42 * crouch;                       // extensión de la pierna de apoyo
    const maxStride = 2 * 0.86 * ext * leg;
    const stride = Math.min(p.stride ?? lerp(0.78, 1.25, run) * leg, maxStride) * gait;
    const duty = lerp(0.62, 0.36, run);                                         // fracción del ciclo con el pie en el suelo
    const travel = stride > 1e-6 ? stride / duty : 0;                           // px recorridos por ciclo
    return { gait, run, crouch, ext, stride, duty, travel };
  }

  function foot(cycle, off, g) {
    const u = frac(cycle + off);
    if (u < g.duty) {                                                           // apoyo: el pie retrocede respecto a la cadera
      const s = u / g.duty;
      return { x: g.stride * (0.5 - s), lift: 0, pitch: 0, stance: true };
    }
    const s = (u - g.duty) / (1 - g.duty);                                      // vuelo: avanza y se levanta
    const e = smooth(s);
    const lift = Math.sin(Math.PI * s) * lerp(0.16, 0.3, g.run) * leg * Math.min(1, g.stride / (0.5 * leg));
    return { x: g.stride * (e - 0.5), lift, pitch: lerp(0.55, -0.25, smooth(s)) * Math.min(1, g.stride / (0.5 * leg)), stance: false };
  }

  function pose(p = {}) {
    const g = gaitParams(p);
    const cycle = p.phase ?? (p.distance != null && g.travel > 0 ? p.distance / g.travel : 0);
    const side = { L: -1, R: 1 };                                               // L lejano, R cercano
    const sx = (s, w) => side[s] * B.spread * w * 0.5;
    const sy = (s, w) => -side[s] * B.spread * w * 0.08;
    const pOff = p.pelvis ?? [0, 0];

    // Pies: L en fase 0, R desfasado medio ciclo. Con gait 0 quedan juntos bajo la cadera.
    const feet = { L: foot(cycle, 0, g), R: foot(cycle, 0.5, g) };
    const ankleT = {}, reached = {};
    for (const s of ["L", "R"]) {
      let t = P(feet[s].x + sx(s, B.hips) + pOff[0], -B.ankle - feet[s].lift);
      const o = p.legs?.[s];
      if (o?.to) t = P(lerp(t.x, o.to[0], o.w ?? 1), lerp(t.y, o.to[1], o.w ?? 1));
      ankleT[s] = t;
    }

    // Altura de cadera: la más alta que deja a cada pie alcanzar su objetivo con la pierna casi extendida.
    let h = Infinity;
    for (const s of ["L", "R"]) {
      const dx = Math.min(Math.abs(ankleT[s].x - sx(s, B.hips) - pOff[0]), 0.98 * g.ext * leg);
      h = Math.min(h, -ankleT[s].y - sy(s, B.hips) + Math.sqrt((g.ext * leg) ** 2 - dx * dx));
    }
    const pelvis = P(pOff[0], -h + pOff[1]);

    // Tronco: inclinación pedida + algo al correr + leve contrabalanceo del paso.
    const lean = (p.lean ?? 0) + 0.16 * g.run * g.gait + 0.25 * g.crouch;
    const spineA = -Math.PI / 2 + lean;
    const chest = add(pelvis, polar(B.torso, spineA));
    const neckA = spineA + (p.look ?? 0) * 0.4;
    const neck = add(chest, polar(B.neck, neckA));
    const head = add(neck, polar(B.head, neckA + (p.look ?? 0) * 0.6));

    const hip = {}, knee = {}, ankle = {}, toe = {}, shoulder = {}, elbow = {}, hand = {};
    for (const s of ["L", "R"]) {
      hip[s] = P(pelvis.x + sx(s, B.hips), pelvis.y + sy(s, B.hips));
      const r = ik2(hip[s], ankleT[s], B.thigh, B.shin, -1);
      knee[s] = r.mid; ankle[s] = r.end; reached["foot" + s] = r.reached;
      const fp = feet[s].stance || g.gait === 0 ? Math.atan2(B.ankle, B.foot) : feet[s].pitch;
      toe[s] = add(ankle[s], polar(B.foot, fp));
    }

    // Brazos: balanceo opuesto a la pierna del mismo lado (= en fase con la pierna contraria).
    const swingAmp = (p.armSwing ?? lerp(0.45, 0.6, g.run)) * g.gait;
    for (const s of ["L", "R"]) {
      const opp = s === "L" ? "R" : "L";
      const sw = g.stride > 1e-6 ? clamp(feet[opp].x / (g.stride / 2), -1, 1) : 0;
      const ang = swingAmp * sw;                                                 // + = mano adelante
      const flex = lerp(0.05, 0.42, g.run) + 0.1 * Math.max(0, sw) * g.gait;
      const base = P(chest.x + sx(s, B.shoulders), chest.y + sy(s, B.shoulders) + B.neck * 0.35);
      let t = add(base, polar(arm * (1 - flex), Math.PI / 2 - ang + lean * 0.5));
      const o = p.arms?.[s];
      if (o?.to) t = P(lerp(t.x, o.to[0], o.w ?? 1), lerp(t.y, o.to[1], o.w ?? 1));
      // El hombro sube y se adelanta al levantar el brazo (evita la costura de marioneta).
      const elev = clamp((base.y - t.y) / arm + 0.3, 0, 1.3);
      shoulder[s] = P(base.x + 0.07 * arm * elev, base.y - 0.12 * arm * elev);
      const r = ik2(shoulder[s], t, B.upper, B.fore, 1);
      elbow[s] = r.mid; hand[s] = r.end; reached["hand" + s] = r.reached;
    }

    return {
      pelvis, chest, neck, head, hip, knee, ankle, toe, shoulder, elbow, hand, reached,
      cycle, travel: g.travel, stance: { L: feet.L.stance, R: feet.R.stance }, body: B,
      // de atrás (lado lejano) hacia delante (lado cercano)
      order: ["armL", "legL", "torso", "head", "legR", "armR"],
    };
  }

  return { body: B, pose, legLength: leg, armLength: arm };
}

/**
 * Recorre una escena y busca fallos de movimiento. scene(t) devuelve { x, y?, pose, scale? } en coordenadas del mundo
 * (x/y = punto del suelo bajo la pelvis). → { ok, issues[] }
 */
export function audit(rig, scene, { t0 = 0, t1 = 1, fps = 30 } = {}) {
  const issues = new Set();
  const L = rig.legLength;
  let prev = null, sync = 0, syncN = 0;
  for (let i = 0; t0 + i / fps <= t1 + 1e-9; i++) {
    const t = t0 + i / fps;
    const { x = 0, y = 0, pose = {}, scale = 1 } = scene(t);
    const sk = rig.pose(pose);
    const w = (p) => P(x + p.x * scale, y + p.y * scale);
    for (const s of ["L", "R"]) {
      if (!sk.reached["foot" + s] && !(pose.legs?.[s]?.to)) issues.add(`t=${t.toFixed(2)}s: el pie ${s} no llega al suelo (zancada o agachado excesivos)`);
      if (!sk.reached["hand" + s] && pose.arms?.[s]?.to) issues.add(`t=${t.toFixed(2)}s: la mano ${s} no llega a su objetivo (está fuera del alcance del brazo)`);
    }
    if (prev) {
      for (const s of ["L", "R"]) {
        if (sk.stance[s] && prev.sk.stance[s] && (pose.gait ?? 1) > 0.05) {
          const slip = Math.abs(w(sk.ankle[s]).x - prev.w(prev.sk.ankle[s]).x) / scale;
          if (slip > 0.03 * L) issues.add(`t=${t.toFixed(2)}s: el pie ${s} patina ${slip.toFixed(1)} px (mueve al personaje con distance = posición recorrida, no con el tiempo)`);
        }
      }
      for (const j of ["hand", "ankle", "elbow", "knee"]) for (const s of ["L", "R"]) {
        const jump = dist(w(sk[j][s]), prev.w(prev.sk[j][s])) / scale;
        if (jump > 0.35 * L) issues.add(`t=${t.toFixed(2)}s: salto brusco de ${j} ${s} (${jump.toFixed(0)} px en un fotograma): mezcla las poses con mixPose y easing`);
      }
    }
    if ((pose.gait ?? 0) > 0.3 && !pose.arms) {
      const armFwd = sk.hand.L.x - sk.shoulder.L.x, legFwd = sk.ankle.L.x - sk.hip.L.x;
      sync += Math.sign(armFwd) * Math.sign(legFwd); syncN++;
    }
    prev = { sk, w };
  }
  if (syncN > 4 && sync / syncN > 0) issues.add("los brazos se balancean con la pierna de su mismo lado; deben ir al revés");
  return { ok: issues.size === 0, issues: [...issues].slice(0, 20) };
}

// ---------------------------------------------------------------------------------------------
// Reparto y escala: el tamaño de cada personaje NO se elige a mano por escena.
//   const cast = makeCast({ fray: 1.0, jeromo: 1.02, nino: 0.62 });      // estaturas relativas, una vez
//   const stage = makeStage({ horizonY: 520, refY: 760, refScale: 1 });   // perspectiva del plano
//   scale = cast.scale("fray", stage, pieY)   // misma regla para todos los que pisan ese suelo
// Un primer plano se hace acercando la CÁMARA (escala del plano entero), nunca agrandando a uno solo.
export function makeCast(heights = {}) {
  const h = { ...heights };
  return {
    heights: h,
    height: (id) => h[id] ?? 1,
    scale: (id, stage, footY) => (h[id] ?? 1) * stage.scaleAt(footY),
  };
}
export function makeStage({ horizonY, refY, refScale = 1, min = 0.15 } = {}) {
  if (!(refY > horizonY)) throw new Error("makeStage: refY debe estar por debajo del horizonte");
  return { horizonY, refY, refScale, scaleAt: (footY) => Math.max(min, refScale * (footY - horizonY) / (refY - horizonY)) };
}
// Comprueba un fotograma: [{ id, scale, footY }] de personajes en el MISMO plano → avisos si alguien
// está fuera de escala respecto a la perspectiva y su estatura (tolerancia ±12 %).
export function auditCast(cast, stage, actors, tol = 0.12) {
  const issues = [];
  for (const a of actors) {
    const want = cast.scale(a.id, stage, a.footY);
    if (Math.abs(a.scale / want - 1) > tol) issues.push(`${a.id}: escala ${a.scale.toFixed(2)} y debería ser ${want.toFixed(2)} (estatura ${cast.height(a.id)} a y=${a.footY})`);
  }
  return { ok: !issues.length, issues };
}

// Vista de la cara según hacia dónde mira la cabeza: 0 = de frente, ±1 = perfil.
//   profile  → UN solo ojo, nariz en el contorno.   three  → dos ojos, el lejano más estrecho y pegado al contorno.
//   front    → dos ojos simétricos, nariz al centro (cabeza frontal, no la silueta de perfil).
export function faceView(turn = 1) {
  const a = Math.abs(turn);
  return a > 0.75 ? { view: "profile", eyes: 1 } : a > 0.25 ? { view: "three", eyes: 2, farEye: 1 - a } : { view: "front", eyes: 2, farEye: 1 };
}

// Comprobación REAL de un plano, con lo que de verdad se dibujó (no con la fórmula que lo calculó):
//   actors = [{ id, stature, top, bottom, left, right, background? }], { frameH }  → caja en px del cuerpo dibujado (cabeza a pies) y estatura del reparto.
// Falla si en el mismo plano un personaje sale desproporcionado frente a otro (más de maxRatio una vez corregida la estatura),
// o si dos cuerpos se tapan más de `overlap` de su ancho (planos confusos). La fábrica la vuelve a pasar sobre escala.json.
export function auditShot(actors = [], { maxRatio = 1.3, overlap = 0.3, frameH = 0, minHero = 0.35 } = {}) {
  const issues = [];
  // Plano demasiado abierto: nadie (salvo figurantes) llega al tamaño mínimo → personajes diminutos, no se lee la escena.
  const fg = actors.filter((x) => x && !x.background && x.bottom > x.top);
  if (frameH && fg.length) {
    const tall = Math.max(...fg.map((x) => x.bottom - x.top));
    if (tall / frameH < minHero) issues.push(`plano demasiado abierto: el personaje más grande ocupa ${Math.round(100 * tall / frameH)} % del alto (mín. ${Math.round(100 * minHero)} %): acerca la cámara`);
  }
  // background: true = figurante lejos, al fondo. Puede ser pequeño, pero claramente (≤ 0,65 del protagonista), nunca a medio tamaño.
  const all = actors.filter((x) => x && x.bottom > x.top && x.right > x.left).map((x) => ({ ...x, n: (x.bottom - x.top) / (x.stature || 1) }));
  const a = all.filter((x) => !x.background), norm = a;
  const ref = Math.max(0, ...a.map((x) => x.n));
  for (const b of all.filter((x) => x.background)) if (ref && b.n / ref > 0.65 && b.n / ref < 0.9) issues.push(`${b.id} (fondo) mide ${Math.round(100 * b.n / ref)} % del protagonista: o está claramente lejos (≤ 65 %) o al mismo nivel`);
  if (norm.length > 1) {
    const big = norm.reduce((m, x) => (x.n > m.n ? x : m)), small = norm.reduce((m, x) => (x.n < m.n ? x : m));
    if (big.n / small.n > maxRatio) issues.push(`${big.id} se ve ${(big.n / small.n).toFixed(1)}× más grande que ${small.id} (máx. ${maxRatio}×): ponlos a la misma profundidad o separa el plano`);
  }
  for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
    const p = a[i], q = a[j];
    const w = Math.min(p.right, q.right) - Math.max(p.left, q.left), h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
    if (w > 0 && h > 0 && w / Math.min(p.right - p.left, q.right - q.left) > overlap) issues.push(`${p.id} y ${q.id} se tapan (${Math.round(100 * w / Math.min(p.right - p.left, q.right - q.left))} % del ancho): sepáralos`);
  }
  return { ok: !issues.length, issues };
}

// ── VIDA EN REPOSO (idea adaptada de bang-motion «kartun panggung», MIT) ──────────────────────────────────────────────
// Un personaje quieto no se congela: respira, mueve un poco la cabeza y parpadea. Todo es función pura del tiempo
// y de una semilla por personaje (así dos personajes no parpadean a la vez y el render es determinista).
const hash = (n) => frac(Math.sin(n * 127.1 + 311.7) * 43758.5453);
// → { lean, look, armSwing, bob }: súmalo a la pose (lean y look en radianes; bob en px hacia arriba).
export function idle(t, seed = 0, amount = 1) {
  const o = hash(seed) * TAU;
  return {
    lean: amount * 0.019 * Math.sin(TAU * t / 1.7 + o),          // tronco ±1,1° cada 1,7 s
    look: amount * 0.03 * Math.sin(TAU * t / 2.3 + o * 1.3),      // cabeza ±1,7° cada 2,3 s
    armSwing: amount * 0.022 * Math.sin(TAU * t / 1.9 + o * 0.7), // brazos ±1–1,5° cada 1,9 s
    bob: amount * 1.5 * (0.5 + 0.5 * Math.sin(TAU * t / 1.7 + o)), // el pecho sube al inhalar
  };
}
// Parpadeo cada ≈3,5 s (±0,6 s según la semilla), 0,13 s de duración → 0 = abiertos … 1 = cerrados.
// Dibuja los ojos con alto (1 - blink(t, seed)) o, a partir de 0,5, una línea curva de párpado.
export function blink(t, seed = 0, every = 3.5, dur = 0.13) {
  const period = every + (hash(seed + 7) - 0.5) * 1.2;
  const u = (t + hash(seed + 3) * period) % period;
  return u < dur ? Math.sin(Math.PI * u / dur) : 0;
}
// Sombra de contacto bajo los pies: lo que «pega» al personaje al suelo (sin ella parece flotar). Dibújala ANTES que
// el personaje, en el suelo (y = pie), y que siga al personaje al caminar. En el aire (lift px) se achica y aclara.
// → { rx, ry, alpha } en px: ctx.ellipse(x, groundY, rx, ry, 0, 0, TAU) con rgba(0,0,0,alpha) o el tono oscuro de la paleta.
export function contactShadow(scale = 1, lift = 0) {
  const k = clamp(1 - lift / 160, 0.35, 1);
  return { rx: 72 * scale * 0.5 * (0.6 + 0.4 * k), ry: 16 * scale * 0.5 * k, alpha: 0.13 * k + 0.05 };
}
// Tamaño mínimo en pantalla: el protagonista de cada plano ocupa ≥ 35 % del alto del cuadro (55–65 % en primer plano).
// Se usa en auditShot con frameH; si nadie llega, el plano está demasiado abierto: acerca la cámara (todo el plano).
export const MIN_HERO = 0.35;

// Muelles en forma cerrada (de cth9191/animate, kit/core.js, MIT): lo que tiene masa se mueve con muelle, no con easing.
// Son funciones puras del tiempo: cualquier fotograma se dibuja solo (render determinista, en paralelo).
//   springMove(t, t0, a, b, SPRING.smooth)    un valor que va de a a b desde el instante t0
//   springTrack(t, [[t0, v0], [t1, v1], …])   un valor con varios destinos: un muelle por cambio, sumados (continuo aunque
//                                             cambie de destino a medio camino: cámara, posiciones, anchos)
export const SPRING = {
  snappy: { k: 320, d: 30 },  // gestos rápidos, objetos pequeños
  smooth: { k: 170, d: 26 },  // personajes, objetos, la cámara
  heavy: { k: 90, d: 19 },    // texto grande, objetos enormes (sin rebote visible)
  playful: { k: 260, d: 14 }, // mascotas, cosas que rebotan a propósito
};
export function springEase(t, k = 170, d = 26) {
  if (t <= 0) return 0;
  const w0 = Math.sqrt(k), z = d / (2 * w0);
  if (z < 1) { const wd = w0 * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + (z * w0 / wd) * Math.sin(wd * t)); }
  return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
}
export const springMove = (t, t0, a, b, p = SPRING.smooth) => a + (b - a) * springEase(t - t0, p.k, p.d);
export function springTrack(t, keys, p = SPRING.smooth) {
  let v = keys[0][1];
  for (let i = 1; i < keys.length; i++) v += (keys[i][1] - keys[i - 1][1]) * springEase(t - keys[i][0], p.k, p.d);
  return v;
}
