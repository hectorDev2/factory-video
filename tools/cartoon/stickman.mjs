// Renderer stickman: conserva el esqueleto/IK de Factory, pero usa trazos simples en vez de anatomía y ropa rellenas.
import * as A from "../anatomy.js";
import * as F from "./figure.js";
import * as C from "./cartoon.js";

export const INK = "#17202b";
export const STROKE = 7;
export const DURATION = 4;
const W = 720, H = 1280, FLOOR = 1010, SCALE = 1.8, START_X = 55;
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const fmt = (n) => Number(n.toFixed(2));
const smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const mix = (a, b, u) => A.mixPose(a, b, smooth(u));
const pose = (base, overrides) => ({ ...base, ...overrides, L: { ...base.L, ...(overrides.L ?? {}) }, R: { ...base.R, ...(overrides.R ?? {}) } });

export function makeStickmanBody({ headPx = 46, spread = 0.32 } = {}) {
  return A.makeBody({ build: "adulto", headPx, spread });
}

/** Microacción de 4 s: anticipar → caminar dos ciclos → frenar/settle → mirar a cámara → saludar. */
export function stateAt(body, time, { scale = SCALE, startX = START_X } = {}) {
  const t = clamp(time, 0, DURATION), neutral = A.POSES.de_pie();
  const anticipation = pose(neutral, { lean: 9, curve: 5, R: { shoulder: -12, elbow: 24 }, L: { shoulder: -10, elbow: 20 } });
  const walking0 = F.caminar(body, 0, { zancada: 0.92, view: "tres", pista: 0.32 });
  const walking = (u) => F.caminar(body, u, { zancada: 0.92, view: "tres", pista: 0.32 });
  const brake = pose(neutral, { lean: -11, curve: -3,
    R: { ...neutral.R, shoulder: 22, elbow: 48, hip: 8, knee: 12 }, L: { ...neutral.L, shoulder: 18, elbow: 38, hip: 7, knee: 10 } });
  const finish = walking(2), targetX = startX + finish.avance * 2 * scale;
  let current, x = startX, headTurn = 0, wave = 0;

  if (t < 0.22) current = mix(neutral, anticipation, t / 0.22);
  else if (t < 0.35) current = mix(anticipation, walking0, (t - 0.22) / 0.13);
  else if (t < 1.65) {
    const u = 2 * (t - 0.35) / 1.3;
    current = walking(u);
    x = startX + current.avance * u * scale;
  } else if (t < 2.05) { current = mix(finish, brake, (t - 1.65) / 0.4); x = targetX; }
  else {
    current = { ...brake };
    // El cuerpo rebota una sola vez y se asienta; el cuello/cabeza llegan un poco después.
    const settleT = t - 2.05, spring = Math.exp(-8 * settleT) * Math.cos(13 * settleT);
    current.lean = -11 * spring;
    current.curve = -3 * spring;
    current.R = { ...brake.R, shoulder: 22 * spring, elbow: 48 + 7 * spring };
    current.L = { ...brake.L, shoulder: 18 * spring, elbow: 38 + 5 * spring };
    headTurn = smooth((t - 1.88) / 0.46);
    current.neck = -6 * headTurn + 2.5 * spring;
    if (t >= 2.42 && t < 2.76) {
      const k = smooth((t - 2.42) / 0.34);
      current.R = { ...current.R, shoulder: current.R.shoulder + (112 - current.R.shoulder) * k, elbow: current.R.elbow + (65 - current.R.elbow) * k };
    } else if (t >= 2.76 && t < 3.58) {
      const k = (t - 2.76) / 0.82, oscillation = Math.sin(k * Math.PI * 6);
      current.R = { ...current.R, shoulder: 112 + oscillation * 5, elbow: 65 + oscillation * 18 };
      wave = 1;
    } else if (t >= 3.58) {
      const k = clamp((t - 3.58) / 0.42, 0, 1), settle = 1 - Math.exp(-7 * k) * Math.cos(9 * k), shoulder = 112 * (1 - settle);
      current.R = { ...current.R, shoulder, elbow: 65 * (1 - settle) + 8 * settle };
    }
    x = targetX;
  }
  return { pose: current, x, headTurn, wave, time: t };
}

const point = (q, x, floorY, scale) => ({ x: x + q.x * scale, y: floorY + q.y * scale });
const path = (pts) => "M" + pts.map((p) => `${fmt(p.x)},${fmt(p.y)}`).join(" L");

/** Dibuja por articulaciones, con una sola tinta y anchura de línea constante. */
export function drawStickman(body, state, { width = W, height = H, floorY = FLOOR, scale = SCALE, ink = INK, stroke = STROKE,
  includeBackdrop = true, includeGround = true, includeShadow = true } = {}) {
  const sk = A.pose(body, state.pose), j = sk.joints, out = [];
  if (includeBackdrop) out.push({ d: `M0,0 H${width} V${height} H0 Z`, fill: "#fbfaf6", depth: -100 });
  if (includeGround) out.push({ d: `M0,${floorY} H${width}`, stroke: "#c9c4ba", lw: 2, depth: -50 });
  if (includeShadow) out.push({ d: C.ellipse(state.x, floorY + 5, 74, 13), fill: "#17202b", alpha: 0.11, depth: -40 });
  const P = (q) => point(q, state.x, floorY, scale);
  const seg = (a, b, part, depth) => out.push({ d: path([P(a), P(b)]), stroke: ink, lw: stroke, depth, part });
  const poly = (points, part, depth) => out.push({ d: path(points.map(P)), stroke: ink, lw: stroke, depth, part });

  // Lejano primero: hombros/caderas quedan unidos por líneas, no por piezas rellenas.
  for (const side of ["L", "R"]) {
    const z = side === "L" ? 0 : 2;
    seg(j.hip[side], j.knee[side], "pierna", z);
    seg(j.knee[side], j.ankle[side], "pierna", z);
    seg(j.heel[side], j.toe[side], "pie", z);
  }
  if (state.wave) {
    const hand = P(j.hand.R);
    for (const angle of [-2.2, -1.72, -1.24]) out.push({ d: path([hand, { x: hand.x + Math.cos(angle) * 14 * scale, y: hand.y + Math.sin(angle) * 14 * scale }]), stroke: ink, lw: stroke * 0.72, depth: 7, part: "dedos" });
  }
  poly([j.pelvis, j.waist, j.chest, j.neck], "torso", 3);
  seg(j.shoulder.L, j.shoulder.R, "torso", 3);
  for (const side of ["L", "R"]) {
    const z = side === "L" ? 4 : 6;
    seg(j.shoulder[side], j.elbow[side], "brazo", z);
    seg(j.elbow[side], j.wrist[side], "brazo", z);
    seg(j.wrist[side], j.hand[side], "mano", z);
  }

  // Articulaciones redondas, pequeñas y alineadas al trazo; mantienen legible la pose sin “bolas” grandes.
  for (const side of ["L", "R"]) for (const joint of [j.elbow[side], j.knee[side]]) {
    const q = P(joint); out.push({ d: C.ellipse(q.x, q.y, stroke * 0.52, stroke * 0.52), fill: ink, depth: 7 });
  }
  const head = P(j.head), radius = body.head * scale * 0.54;
  out.push({ d: C.ellipse(head.x, head.y, radius, radius), fill: "#ffffff", stroke: ink, lw: stroke * 0.58, depth: 8, part: "cabeza" });
  const eyeY = head.y - radius * 0.12, eyeR = Math.max(2.7, radius * 0.075), nearX = head.x + radius * 0.3;
  out.push({ d: C.ellipse(nearX, eyeY, eyeR, eyeR), fill: ink, depth: 9, part: "ojo" });
  const farEyeX = head.x - radius * 0.28 * state.headTurn;
  if (state.headTurn > 0.12) out.push({ d: C.ellipse(farEyeX, eyeY, eyeR * state.headTurn, eyeR), fill: ink, alpha: state.headTurn, depth: 9, part: "ojo" });
  out.push({ d: `M${fmt(head.x + radius * 0.06)},${fmt(head.y + radius * 0.3)} Q${fmt(head.x + radius * 0.24)},${fmt(head.y + radius * 0.42)} ${fmt(head.x + radius * 0.4)},${fmt(head.y + radius * 0.28)}`, stroke: ink, lw: stroke * 0.38, depth: 9, part: "boca" });
  return out;
}

export function renderSvgAt(body, time, options = {}) {
  const { width = W, height = H, floorY = FLOOR, scale = SCALE, startX = START_X, ...drawOptions } = options;
  const state = stateAt(body, time, { scale, startX });
  return C.toSVG(drawStickman(body, state, { width, height, floorY, scale, ...drawOptions }), { w: width, h: height });
}
