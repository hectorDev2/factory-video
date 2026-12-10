// Cortometraje vectorial determinista: Miguel descubre cómo la Fábrica convierte una pausa en un reel.
import * as A from "../anatomy.js";
import * as C from "./cartoon.js";
import { makeStickmanBody, drawStickman, INK } from "./stickman.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const STORY_DURATION = 24;
export const WORLD = { w: 1080, h: 1920, floor: 1490 };
const OUT = { w: 720, h: 1280 };
const MIGUEL_BODY = makeStickmanBody({ headPx: 50, spread: 0.52 });
const TEAM_BODY = makeStickmanBody({ headPx: 50, spread: 0.4 });
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
const fmt = (x) => Number(x.toFixed(2));
const ink = INK;

const CAM = [
  { t: 0, cx: 540, cy: 960, zoom: 1, shot: "apertura" },
  { t: 3.6, cx: 500, cy: 1120, zoom: 1.08, shot: "Miguel" },
  { t: 6.8, cx: 760, cy: 860, zoom: 1.32, shot: "pantalla" },
  { t: 10.5, cx: 760, cy: 840, zoom: 1.5, shot: "código" },
  { t: 13.4, cx: 790, cy: 1255, zoom: 2.2, shot: "utilería" },
  { t: 16.1, cx: 790, cy: 1255, zoom: 2.2, shot: "utilería" },
  { t: 17, cx: 690, cy: 1000, zoom: 1.4, shot: "demo" },
  { t: 20.2, cx: 540, cy: 960, zoom: 1.06, shot: "remate" },
  { t: 23, cx: 540, cy: 960, zoom: 1.02, shot: "cierre" },
  { t: STORY_DURATION, cx: 540, cy: 960, zoom: 1.02, shot: "cierre" },
];

/** Cámara virtual con zoom y paneos en el lienzo vectorial. */
export function cameraAt(time) {
  const t = clamp(time, 0, STORY_DURATION);
  let i = 0; while (i < CAM.length - 2 && t > CAM[i + 1].t) i++;
  const a = CAM[i], b = CAM[i + 1], k = ease((t - a.t) / (b.t - a.t || 1));
  const zoom = lerp(a.zoom, b.zoom, k), width = WORLD.w / zoom, height = WORLD.h / zoom;
  const cx = lerp(a.cx, b.cx, k), cy = lerp(a.cy, b.cy, k);
  return { shot: a.shot, zoom, centerX: cx, centerY: cy, x: cx - width / 2, y: cy - height / 2, width, height };
}

function bubble(text, x, y, w, h, fill = "#ffffff", depth = 35) {
  return [
    { d: C.rrect(x, y, w, h, 24), fill, stroke: ink, lw: 2.5, depth },
    { d: C.poly([[x + w * 0.28, y + h], [x + w * 0.36, y + h], [x + w * 0.29, y + h + 25]], true), fill, stroke: ink, lw: 2.5, depth },
    { text, x: x + w / 2, y: y + h / 2, size: 25, fill: ink, weight: 700, align: "center", depth: depth + 1 },
  ];
}

function subtitleAt(t) {
  const lines = [
    [0, 3.5, "MIGUEL: Estoy optimizando... la pausa."],
    [3.5, 6.7, "COMPA: ¿Y si la Fábrica lo hace?"],
    [6.7, 9.5, "MIGUEL: ¿Con código y todo?"],
    [9.5, 13.4, "COMPA: Guion, poses, cámara..."],
    [13.4, 17, "Y hasta deja la taza en su sitio."],
    [17, 20.2, "MIGUEL: ¡Eso sí es eficiencia!"],
    [20.2, 23, "MIGUEL: ¿Entonces yo qué hago?"],
    [23, 24.01, "LA FÁBRICA: Dale play, Miguel."],
  ];
  return lines.find(([a, b]) => t >= a && t < b)?.[2] ?? "";
}

function poseBlend(a, b, u) { return A.mixPose(a, b, ease(u)); }
function characterStates(t) {
  const base = A.POSES.de_pie(), sit = A.POSES.sentado({ seatY: -108 });
  const asleep = { ...sit, lean: 23, curve: 17, neck: 24, R: { ...sit.R, shoulder: 20, elbow: 20 }, L: { ...sit.L, shoulder: 22, elbow: 22 } };
  const alert = { ...sit, lean: 5, curve: 2, neck: -7, R: { ...sit.R, shoulder: 35, elbow: 55 }, L: { ...sit.L, shoulder: 22, elbow: 44 } };
  const wow = { ...sit, lean: -8, curve: -6, neck: -8, R: { ...sit.R, shoulder: 118, elbow: 55 }, L: { ...sit.L, shoulder: 35, elbow: 45 } };
  let miguelPose = asleep, headTurn = 0.05;
  if (t >= 5.2 && t < 7.2) miguelPose = poseBlend(asleep, alert, (t - 5.2) / 2);
  else if (t >= 7.2 && t < 16.4) { miguelPose = alert; headTurn = 0.6; }
  else if (t >= 16.4 && t < 17.3) { miguelPose = poseBlend(alert, wow, (t - 16.4) / 0.9); headTurn = 1; }
  else if (t >= 17.3 && t < 20.2) { miguelPose = wow; headTurn = 1; }
  else if (t >= 20.2) { miguelPose = poseBlend(wow, alert, (t - 20.2) / 0.8); headTurn = 1; }

  // Las dos manos llegan a la mesa por IK; después se dibujan delante del borde del escritorio.
  const deskY = (1205 - WORLD.floor) / 1.43;
  miguelPose = A.solveLimb(MIGUEL_BODY, miguelPose, "L", "brazo", [-34, deskY]).pose;
  miguelPose = A.solveLimb(MIGUEL_BODY, miguelPose, "R", "brazo", [42, deskY]).pose;

  const teammate = { ...base, L: { ...base.L, shoulder: -7, elbow: 15 }, R: { ...base.R, shoulder: 4, elbow: 12 } };
  const click = { ...base, lean: 7, R: { ...base.R, shoulder: 88, elbow: 82 }, L: { ...base.L, shoulder: 3, elbow: 14 } };
  const gesture = { ...base, R: { ...base.R, shoulder: 40, elbow: 72 }, L: { ...base.L, shoulder: 25, elbow: 52 } };
  let teammatePose = teammate;
  if (t >= 4.4 && t < 5.8) teammatePose = poseBlend(teammate, click, (t - 4.4) / 0.55);
  else if (t >= 5.8 && t < 6.5) teammatePose = poseBlend(click, teammate, (t - 5.8) / 0.7);
  else if (t >= 9.5 && t < 17) teammatePose = gesture;
  const enter = ease(t / 2.5);
  return {
    // Sentamos a Miguel en el extremo izquierdo del escritorio: queda separado del monitor
    // y sus manos aún alcanzan el teclado, así el gesto se lee también en el plano vertical.
    miguel: { pose: miguelPose, x: 525, headTurn, wave: 0 },
    teammate: { pose: teammatePose, x: lerp(175, 315, enter), headTurn: 0.75, wave: 0 },
  };
}

function sceneShapes(t) {
  const { w, h, floor } = WORLD;
  const p = (d, fill, depth = 0, extra = {}) => ({ d, fill, depth, ...extra });
  const line = (x1, y1, x2, y2, stroke = ink, lw = 4, depth = 0) => ({ d: `M${fmt(x1)},${fmt(y1)} L${fmt(x2)},${fmt(y2)}`, stroke, lw, depth });
  const txt = (text, x, y, size, fill = ink, weight = 700, depth = 30, align = "center") => ({ text, x, y, size, fill, weight, depth, align });
  const progress = ease((t - 6.2) / 12.4);
  const out = [
    p(`M0,0 H${w} V${h} H0 Z`, "#f4f7fb", -100),
    p(`M0,${floor} H${w} V${h} H0 Z`, "#e8e3d9", -90),
    p(`M0,0 H${w} V460 H0 Z`, "#ecf3fb", -89),
    line(0, floor, w, floor, "#b5bac4", 4, -50),
    // ventana y pizarra de storyboard
    p(C.rrect(62, 300, 335, 375, 22), "#ffffff", -30, { stroke: "#7b8795", lw: 4 }),
    p(C.rrect(79, 318, 301, 338, 12), "#d9eef9", -29),
    line(229, 320, 229, 652, "#9cb8c8", 4, -28), line(81, 488, 379, 488, "#9cb8c8", 4, -28),
    p(C.rrect(72, 730, 425, 250, 20), "#ffffff", -20, { stroke: "#ccd4dc", lw: 3 }),
    txt("STORYBOARD", 284, 770, 24, "#536273", 800, -18),
  ];
  const cardColors = ["#ffe082", "#b8e7df", "#d8c9ff", "#ffc6b6"];
  for (let i = 0; i < 4; i++) {
    const x = 96 + i * 94, y = 812 + Math.sin(i * 2.3) * 6;
    out.push(p(C.rrect(x, y, 73, 116, 9), cardColors[i], -17, { stroke: "#667085", lw: 2.2 }));
    out.push(line(x + 12, y + 88, x + 61, y + 88, "#64748b", 2, -16));
  }

  // Escritorio, silla y monitor con editor/código de la Fábrica.
  out.push(p(C.rrect(420, 1340, 160, 45, 14), "#b7c1ce", -5, { stroke: ink, lw: 3 }));
  out.push(line(445, 1380, 435, floor, ink, 8, -4), line(550, 1380, 565, floor, ink, 8, -4));
  out.push(p(C.rrect(615, 570, 425, 500, 28), "#263246", -3, { stroke: ink, lw: 5 }));
  out.push(p(C.rrect(634, 589, 387, 454, 18), "#101a2a", -2));
  out.push(p(C.rrect(634, 589, 387, 45, 15), "#263246", -1));
  for (const [i, color] of [[0, "#ff6b6b"], [1, "#ffd166"], [2, "#6ee7b7"]]) out.push({ d: C.ellipse(657 + i * 28, 611, 7, 7), fill: color, depth: 1 });
  out.push(txt("LA FÁBRICA  /  reel.ts", 842, 611, 19, "#d9e5f5", 700, 2, "left"));
  const code = [
    ["const historia = comic({", "#89ddff"], ["  equipo: ['Miguel', 'dev'],", "#d6deeb"], ["  planos: storyboard(5),", "#c3e88d"], ["  camara: [pushIn, pan],", "#ffcb6b"], ["  props: ['monitor', 'café'],", "#f78c6c"], ["  render: deterministic(),", "#c792ea"], ["});", "#89ddff"],
  ];
  const visibleLines = t < 6.2 ? 2 : Math.min(code.length, 2 + Math.floor(progress * 6));
  for (let i = 0; i < visibleLines; i++) {
    const width = (i === 1 ? 245 : 300) + Math.sin(i * 3.7) * 22;
    out.push(p(C.rrect(654, 675 + i * 45, width, 14, 7), code[i][1], 3));
    out.push(txt(code[i][0], 660, 665 + i * 45, 19, code[i][1], 650, 4, "left"));
  }
  out.push(p(C.rrect(654, 982, 340, 18, 9), "#29364b", 3));
  out.push(p(C.rrect(654, 982, 340 * progress, 18, 9), "#42d3b3", 4));
  out.push(txt(`${Math.round(progress * 100)}%  ${t < 6.2 ? "ESPERANDO" : progress >= 1 ? "LISTO" : "RENDERIZANDO"}`, 824, 1022, 18, "#d9e5f5", 750, 4));
  out.push(line(823, 1070, 823, 1220, ink, 13, -1));
  out.push(p(C.rrect(720, 1212, 206, 22, 10), "#8491a0", -1, { stroke: ink, lw: 3 }));
  // teclado y superficie
  out.push(p(C.rrect(485, 1260, 565, 43, 14), "#c5ced8", 8, { stroke: ink, lw: 3 }));
  out.push(p(C.rrect(672, 1197, 264, 49, 10), "#263246", 9, { stroke: ink, lw: 3 }));
  for (let row = 0; row < 3; row++) for (let c = 0; c < 11; c++) out.push(p(C.rrect(682 + c * 22, 1204 + row * 12, 15, 7, 3), row === 2 && c === 4 ? "#6ee7b7" : "#e4ebf3", 10));
  out.push(line(525, 1298, 514, floor, ink, 12, 7), line(1015, 1298, 1026, floor, ink, 12, 7));

  // Taza de café: primero quieta; cuando la Fábrica termina, se desliza hacia Miguel.
  const mugX = lerp(900, 585, ease((t - 18.5) / 1.8));
  out.push(p(C.rrect(mugX, 1175, 82, 72, 14), "#ffffff", 12, { stroke: ink, lw: 4 }));
  out.push(p(C.rrect(mugX + 5, 1181, 72, 12, 6), "#9b5e3d", 13));
  out.push(p(`M${mugX + 82},1193 C${mugX + 132},1182 ${mugX + 132},1238 ${mugX + 82},1227`, null, 12, { stroke: ink, lw: 5 }));
  out.push(p(`M${mugX + 22},1168 Q${mugX + 10},1142 ${mugX + 25},1125 M${mugX + 55},1168 Q${mugX + 43},1142 ${mugX + 58},1125`, null, 12, { stroke: "#7c8b9a", lw: 4, alpha: 0.8 }));

  // Plano detalle: el acercamiento y las etiquetas hacen inequívocos los props clave.
  if (t >= 13.4 && t < 17) {
    out.push(p(C.rrect(882, 1110, 118, 42, 13), "#fff0d7", 24, { stroke: "#b45309", lw: 2.5 }));
    out.push(txt("CAFÉ", 941, 1133, 18, "#92400e", 900, 25));
    out.push(line(941, 1152, 941, 1170, "#b45309", 3, 24));
    out.push(p(C.rrect(738, 1110, 142, 42, 13), "#d9f6ee", 24, { stroke: "#0f766e", lw: 2.5 }));
    out.push(txt("TECLADO", 809, 1133, 17, "#115e59", 900, 25));
    out.push(line(809, 1152, 809, 1192, "#0f766e", 3, 24));
  }

  // Tarjetas de pipeline aparecen desde la pantalla mientras avanza el render.
  if (t >= 8.5 && t < 18.8) {
    const alpha = Math.min(1, ease((t - 8.5) / 0.5), ease((18.8 - t) / 0.45));
    const cards = [["GUION", "#ffe082"], ["POSES", "#b8e7df"], ["CÁMARA", "#d8c9ff"], ["REEL", "#ffc6b6"]];
    for (let i = 0; i < cards.length; i++) {
      const x = 82 + i * 125, y = 1050 - Math.sin((t - 8.5) * 2 + i) * 13;
      out.push(p(C.rrect(x, y, 106, 88, 15), cards[i][1], 18, { stroke: ink, lw: 2.5, alpha }));
      out.push(txt(cards[i][0], x + 53, y + 45, 18, ink, 850, 19));
      if (i < cards.length - 1) out.push(line(x + 108, y + 45, x + 122, y + 45, "#6e7a89", 3, 19));
    }
  }

  // Desarrolladores; cuerpos de trazo, sin relleno ni ropa. El escritorio cruza delante de las piernas de Miguel.
  const people = characterStates(t), stickOpts = { width: w, height: h, floorY: floor, scale: 1.43, includeBackdrop: false, includeGround: false };
  out.push(...drawStickman(TEAM_BODY, people.teammate, stickOpts));
  const miguelShapes = drawStickman(MIGUEL_BODY, people.miguel, stickOpts);
  out.push(...miguelShapes.filter((s) => !["brazo", "mano", "dedos", "pierna", "pie", "articulacion"].includes(s.part)));
  out.push(p(C.rrect(485, 1248, 565, 38, 13), "#aab4c0", 20, { stroke: ink, lw: 3 }));
  // Piernas sentadas dibujadas con una separación deliberada para evitar que el rig se cruce bajo la mesa.
  const bodyPose = A.pose(MIGUEL_BODY, people.miguel.pose), joints = bodyPose.joints, world = (q) => ({ x: people.miguel.x + q.x * 1.43, y: floor + q.y * 1.43 });
  const stickLine = (a, b, depth = 23, lw = 8) => out.push({ d: `M${fmt(a.x)},${fmt(a.y)} L${fmt(b.x)},${fmt(b.y)}`, stroke: ink, lw, depth, part: "brazo" });
  for (const [side, kx, ax, tx] of [["L", -30, -22, 7], ["R", 34, 43, 78]]) {
    const hip = world(joints.hip[side]), knee = { x: people.miguel.x + kx, y: floor - 104 }, ankle = { x: people.miguel.x + ax, y: floor - 20 }, toe = { x: people.miguel.x + tx, y: floor - 14 };
    stickLine(hip, knee, 21, 8); stickLine(knee, ankle, 21, 8); stickLine(ankle, toe, 21, 8);
  }
  // Antebrazos sobre el escritorio; mientras renderiza, los dedos alternan un golpecito corto en el teclado.
  const shoulderL = world(joints.shoulder.L), shoulderR = world(joints.shoulder.R), typing = t >= 7.2 && t < 17.3;
  const tap = typing ? Math.sin(t * 22) * 5 : 0;
  if (t >= 16.4 && t < 18.5) {
    const k = ease((t - 16.4) / 0.7), highElbow = { x: shoulderR.x + 48, y: shoulderR.y - 82 }, highHand = { x: shoulderR.x + 66, y: shoulderR.y - 153 };
    const lowElbow = { x: shoulderR.x + 32, y: 1231 }, lowHand = { x: shoulderR.x + 48, y: 1238 };
    const elbow = { x: lerp(lowElbow.x, highElbow.x, k), y: lerp(lowElbow.y, highElbow.y, k) }, hand = { x: lerp(lowHand.x, highHand.x, k), y: lerp(lowHand.y, highHand.y, k) };
    stickLine(shoulderR, elbow); stickLine(elbow, hand); stickLine(hand, { x: hand.x + 14, y: hand.y - 13 }, 24, 6);
  } else {
    for (const [shoulder, ex, wx] of [[shoulderL, shoulderL.x + 88, 700], [shoulderR, shoulderR.x + 108, 810]]) {
      const elbow = { x: ex, y: 1235 }, wrist = { x: wx + tap, y: 1230 + Math.abs(tap) * 0.35 };
      stickLine(shoulder, elbow); stickLine(elbow, wrist); stickLine(wrist, { x: wrist.x + 14, y: wrist.y - 2 }, 24, 6);
    }
  }

  if (t < 3.5) out.push(...bubble("optimizar la pausa", 590, 890, 320, 68, "#ffffff", 24));
  if (t >= 4 && t < 7) out.push(...bubble("¿Lo hace solo?", 260, 865, 280, 68, "#ffffff", 24));
  if (t >= 15.3 && t < 18.2) out.push(...bubble("¡Hasta la cámara!", 240, 835, 300, 68, "#e9fbf6", 24));

  if (t >= 17.2 && t < 20.2) {
    const a = ease((t - 17.2) / 0.4);
    out.push(txt("¡REEL LISTO!", 812, 480, 39, "#0f766e", 900, 24), txt("720 × 1280  ·  24 fps", 812, 530, 20, "#475569", 700, 24));
    out.push({ d: C.ellipse(995, 485, 18, 18), fill: "#2dd4bf", alpha: a, depth: 25 });
  }
  if (t >= 23) {
    out.push(p(C.rrect(78, 760, 924, 300, 34), "#17202b", 25, { alpha: 0.96 }));
    out.push(txt("LA FÁBRICA", 540, 865, 68, "#ffffff", 950, 26));
    out.push(txt("De una idea a un reel.", 540, 957, 34, "#a7f3d0", 800, 26));
  }

  // Subtítulos anclados a pantalla: su ubicación se calcula con la cámara para no salir del encuadre.
  const cam = cameraAt(t), caption = subtitleAt(t);
  // La tipografía y la banda viven en coordenadas de pantalla; compensamos el zoom del viewBox
  // para que los subtítulos no crezcan ni se corten en los planos detalle.
  const subScale = OUT.w / cam.width, subHeight = 54 / subScale, subY = cam.y + cam.height - 72 / subScale;
  if (caption) {
    out.push(p(C.rrect(cam.centerX - cam.width * 0.46, subY - subHeight / 2, cam.width * 0.92, subHeight, 14 / subScale), "#101722", 40, { alpha: 0.9 }));
    out.push(txt(caption, cam.centerX, subY, 26 / subScale, "#ffffff", 750, 41));
  }
  if (t < 2.8) out.push(txt("MICRODRAMA DE LA FÁBRICA  ·  01", cam.centerX, cam.y + 72, 18, "#536273", 800, 42));
  return out;
}

export function renderStoryFrame(time) {
  const cam = cameraAt(time), shapes = sceneShapes(clamp(time, 0, STORY_DURATION));
  return C.toSVG(shapes, { w: OUT.w, h: OUT.h, viewBox: `${fmt(cam.x)} ${fmt(cam.y)} ${fmt(cam.width)} ${fmt(cam.height)}` });
}

export function renderStory(outDir, fps = 24) {
  if (!Number.isInteger(fps) || fps < 12 || fps > 60) throw new RangeError("fps debe ser un entero entre 12 y 60");
  fs.mkdirSync(outDir, { recursive: true });
  const total = STORY_DURATION * fps;
  for (let i = 0; i < total; i++) fs.writeFileSync(path.join(outDir, `f${String(i).padStart(4, "0")}.svg`), renderStoryFrame(i / fps));
  const report = { duration: STORY_DURATION, fps, frames: total, resolution: "720x1280", characters: ["Miguel", "compañero"], camera: "paneos y push-in vectoriales", audio: false, usesMachineLearning: false };
  fs.writeFileSync(path.join(outDir, "informe.json"), JSON.stringify(report, null, 2) + "\n");
  return report;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const outDir = path.resolve(process.argv[2] ?? "output/stickman-story"), fps = Number(process.argv[3] ?? 24);
  try { const r = renderStory(outDir, fps); console.log(`✅ ${r.frames} SVG · ${r.duration}s · ${r.resolution} · ${r.fps}fps → ${outDir}`); }
  catch (error) { console.error(`❌ ${error.message}`); process.exitCode = 1; }
}
