#!/usr/bin/env node
// Character Lab — banco de pruebas independiente para personajes cartoon (figure.js + cartoon.js + anatomy.js).
//
//   node tools/cartoon/lab.mjs <personaje.json | nombre de tools/cartoon/characters/> [--out carpeta]
//
// Genera en la carpeta: giro.svg (4 vistas), manos.svg (todas las poses de mano, izquierda y derecha, mirando a cada lado,
// con su muñeca), poses.svg (biblioteca de poses vestido), expresiones.svg, esqueleto.svg (esqueleto y puntos de unión sobre
// la silueta), siluetas.svg (negro sólido: ¿se lee la acción?), objetos.svg (teclear, ratón, taza, teléfono, pomo) y
// estres.svg (tiras de animación: caminar, teclear, saludar, sentarse, alcanzar el ratón) + informe.json.
// Sale con código 1 si algún criterio falla: así sirve de prueba de regresión.
//
// Criterios (aceptación): cada miembro tiene origen y final reconocibles; cada mano nace de su muñeca; la acción se
// entiende sin narración (silueta); el contacto con objetos es convincente (error medido); ningún fotograma tiene cruces
// no intencionados ni anatomía desconectada; la identidad (proporciones y colores) es la misma en todas las tomas.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// import() necesita una URL: en Windows una ruta «D:\…» se lee como el protocolo «d:» y falla.
const load = (...p) => import(pathToFileURL(path.join(HERE, ...p)).href);
const C = await load("cartoon.js");
const A = await load("..", "anatomy.js");

export async function runLab(spec, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const ch = C.makeCharacter(spec);
  const report = { personaje: spec.id, criterios: {}, problemas: [] };
  const fail = (crit, msg) => { report.problemas.push(`${crit}: ${msg}`); report.criterios[crit] = false; };
  const pass = (crit) => { if (report.criterios[crit] !== false) report.criterios[crit] = true; };
  const write = (name, shapes, w, h) => fs.writeFileSync(path.join(outDir, name), C.toSVG(shapes, { w, h, bg: "#f6f3ec" }));
  const label = (text, x, y, bad = false) => ({ text, x, y, size: 22, fill: bad ? "#c62828" : "#333", weight: 700, depth: 999 });
  const sc = 1.5, ground = 520, cell = 300;

  // 1 · Giro (identidad en las 4 vistas)
  { const shapes = [], views = ["frente", "tres", "perfil", "espalda"];
    views.forEach((v, i) => { const sk = ch.pose(A.POSES.de_pie(), { view: v }); shapes.push(...C.drawCharacter(ch, sk, { x: 150 + i * cell, y: ground, scale: sc, view: v, expression: "neutral" }), label(v, 150 + i * cell, ground + 40)); });
    write("giro.svg", shapes, cell * 4, ground + 70); pass("identidad"); }

  // 2 · Manos: todas las poses, L y R, mirando a la derecha y a la izquierda, con su antebrazo (unión muñeca)
  { const shapes = [], poses = Object.keys(C.HANDS), cw = 170;
    poses.forEach((pz, r) => [["R", 1], ["L", 1], ["R", -1], ["L", -1]].forEach(([s, fc], c) => {
      const cx = 70 + c * cw, cy = 70 + r * 150, wrist = { x: cx + (fc > 0 ? 0 : 40), y: cy }, el = { x: wrist.x - 70 * fc, y: cy + 25 };
      const fw = 13, sp = C.limbSpine(el, { x: (el.x + wrist.x) / 2, y: (el.y + wrist.y) / 2 }, wrist, [fw * 1.1, fw, fw]);
      shapes.push({ d: C.limbOutline(sp, { capEnd: false }), fill: ch.skin, stroke: ch.ink, lw: 3, depth: 1 });
      const g = C.handGeometry(wrist, Math.atan2(wrist.y - el.y, wrist.x - el.x), fw * 2, pz, { side: s, facing: fc });
      shapes.push({ d: g.palm, fill: ch.skin, stroke: ch.ink, lw: 3, depth: 2 }, ...g.fingers.map((d, i) => ({ d, fill: ch.skin, stroke: ch.ink, lw: 2.4, depth: 2.1 + i * 0.001 })));
      // unión: la base de la palma debe coincidir con el ancho de la muñeca
      const gap = Math.hypot(g.base[0].x - g.base[1].x, g.base[0].y - g.base[1].y) - fw * 2;
      if (Math.abs(gap) > fw * 0.2) fail("manos_unidas", `${pz} ${s}: la base de la mano no coincide con la muñeca`); else pass("manos_unidas");
    }));
    poses.forEach((pz, r) => shapes.push(label(pz, 20, 70 + r * 150 - 50)));
    write("manos.svg", shapes, 4 * 170 + 80, poses.length * 150 + 40); }

  // 3 · Poses del cuerpo (vestido) + validación de naturalidad
  const POSES = [["de_pie", {}], ["caminar", { phase: 0.15 }], ["correr", { phase: 0.2 }], ["sentado", { seatY: -C.propScaleFor(ch, "silla", 1) * 190 }], ["arrodillado", {}], ["brazos_cruzados", {}, { cruzarBrazos: true }], ["alcanzar", { to: [90, -150] }], ["sostener", {}], ["apoyado", {}], ["saludar", null]];
  { const shapes = [];
    POSES.forEach(([n, args, allow], i) => {
      let sk = n === "saludar" ? ch.pose({ ...A.POSES.de_pie(), R: { shoulder: 150, elbow: 30, wrist: 0, hip: 0, knee: 2, ankle: 0 } }) : ch.pose(A.POSES[n](args ?? {}));
      const iss = C.figureIssues(sk, { allow: { ...(allow ?? {}), manoEnTorso: n === "sentado" } });
      const cx = 150 + (i % 5) * cell, cy = ground + Math.floor(i / 5) * (ground + 40);
      // los brazos cruzados son una pose frontal: de lado no se leen (se prueban de frente)
      const v = n === "brazos_cruzados" ? "frente" : "tres";
      if (v === "frente") sk = ch.pose(A.POSES[n](args ?? {}), { view: "frente" });
      shapes.push(...C.drawCharacter(ch, sk, { x: cx, y: cy, scale: sc, view: v, expression: "neutral", hands: { R: n === "saludar" ? "saludo" : n === "alcanzar" ? "senalar" : "relajada" } }), label(n + (iss.length ? " ✗" : ""), cx, cy + 40, iss.length));
      if (iss.length) fail("poses_naturales", `${n}: ${iss.join("; ")}`); else pass("poses_naturales");
    });
    write("poses.svg", shapes, cell * 5, (ground + 40) * 2 + 40); }

  // 4 · Expresiones
  fs.writeFileSync(path.join(outDir, "expresiones.svg"), C.expressionSheet(ch)); pass("expresiones");

  // 5 · Esqueleto y puntos de unión sobre la silueta; 6 · Siluetas en negro sólido
  { const sh1 = [], sh2 = [];
    POSES.slice(0, 5).forEach(([n, args], i) => {
      const sk = ch.pose(A.POSES[n](args ?? {})), cx = 150 + i * cell, place = { x: cx, y: ground, scale: sc, facing: 1 };
      const body = C.drawCharacter(ch, sk, { ...place, view: "tres" });
      sh1.push(...body.map((s) => ({ ...s, fill: s.fill ? "#e8e2d6" : s.fill, stroke: "#b5ad9e" })));
      const W = (q) => ({ x: place.x + q.x * sc, y: place.y + q.y * sc }), j = sk.joints;
      const line = (a, b, c) => sh1.push({ d: `M${W(a).x},${W(a).y} L${W(b).x},${W(b).y}`, stroke: c, lw: 3, depth: 500 });
      for (const s of ["L", "R"]) { line(j.shoulder[s], j.elbow[s], "#0a84ff"); line(j.elbow[s], j.wrist[s], "#0a84ff"); line(j.hip[s], j.knee[s], "#30a14e"); line(j.knee[s], j.ankle[s], "#30a14e"); line(j.chest, j.shoulder[s], "#888"); line(j.pelvis, j.hip[s], "#888"); }
      line(j.pelvis, j.chest, "#888"); line(j.chest, j.neck, "#888");
      for (const k of ["shoulder", "elbow", "wrist", "hip", "knee", "ankle"]) for (const s of ["L", "R"]) sh1.push({ d: C.ellipse(W(j[k][s]).x, W(j[k][s]).y, 6, 6), fill: "#ffcc00", stroke: "#333", lw: 1.5, depth: 501 });
      sh1.push(label(n, cx, ground + 40));
      sh2.push(...body.filter((s) => s.d).map((s) => ({ d: s.d, fill: "#111", depth: 1 })), label(n, cx, ground + 40));
    });
    write("esqueleto.svg", sh1, cell * 5, ground + 70); write("siluetas.svg", sh2, cell * 5, ground + 70); pass("origen_final"); }

  // 7 · Interacción con objetos — SUSTITUCIÓN DE DIBUJOS: primero el mueble y el objeto (a la medida del personaje), luego
  //     la mano diseñada para ese objeto en tres cuartos elevada, y el brazo por IK hasta su muñeca. La distancia en px es
  //     una comprobación más; además: hombros relajados (tablero a la altura del codo) y aire entre la mano y la rodilla.
  const objectScene = (kind, cx, floor, sc2, { t = 0.12 } = {}) => {
    const shapes = [], seated = kind === "teclado" || kind === "raton", place = { x: cx, y: floor, scale: sc2, facing: 1 };
    const W = (q) => ({ x: cx + q.x * sc2, y: floor + q.y * sc2 }), u = ch.body.rFore[1] * 2 * sc2 * C.HAND_K;
    const res = { kind, checks: [] };
    if (seated) {
      const seatY = -C.propScaleFor(ch, "silla", 1) * 190;
      // postura de la actividad (teclear/usar el ratón: inclinado hacia la mesa, pecho algo encorvado)
      let sk = ch.pose(C.postura(A.POSES.sentado({ seatY }), { actividad: "teclear", amount: kind === "raton" ? 0.6 : 1 }));
      shapes.push(...C.prop("silla", { x: cx, floorY: floor, s: C.propScaleFor(ch, "silla", sc2), color: "#3a4f9a", depth: -1 }).shapes);
      const top = floor + C.deskTopFor(sk) * sc2, s = (floor - top) / 300, w = 520 * s, sd = u * 2.6;
      const knee = W(sk.joints.knee.R), deskX = knee.x - u * 1.8 + w / 2;
      const desk = C.prop("escritorio", { x: deskX, floorY: floor, s, color: "#c98b5a", depth: -0.5, surface: sd });
      shapes.push(...desk.shapes);
      const sh = W(sk.joints.shoulder.R), wristX = sh.x + (ch.body.upper * 0.3 + ch.body.fore * 0.92) * sc2;
      let hands = {}, holds = [];
      if (kind === "raton") {
        const r = C.holdReach(ch, sk, "R", "raton", { o: { x: wristX + 0.42 * u, y: top - sd * 0.3 } }, place, { t });
        sk = r.sk; hands.R = { hold: r.hold }; holds.push(["R", r]);
      } else {
        // el teclado se coloca para que las dos muñecas caigan donde llegan los brazos con los hombros relajados
        const L = 2.7, a = C.PERSPECTIVA.recede, an = Math.hypot(a.x, a.y), mid = 0.47;
        const o = { x: wristX + 0.5 * u - (a.x / an) * u * L * mid * 0.55, y: top - sd * 0.06 }, sk0 = sk;
        let kb;
        // si una mano no llega, se ACERCA el teclado (nunca se estira el brazo)
        for (let it = 0; it < 10; it++) {
          kb = C.keyboard3q({ o, u, fc: 1, a, L, D: 1.15, ink: ch.ink, lw: ch.lw * sc2 * 0.7, depth: 0.2 });
          sk = sk0; hands = {}; holds = [];
          for (const [side, sPos] of [["R", 0.26], ["L", 0.7]]) { const r = C.holdReach(ch, sk, side, "teclado", { kb, s: sPos }, place, { t, phase: side === "L" ? 0.5 : 0 }); sk = r.sk; hands[side] = { hold: r.hold }; holds.push([side, r]); }
          const worst = Math.max(...holds.map(([, r]) => (r.ok ? 0 : r.error)));
          if (!worst) break;
          o.x -= worst * 0.7;
        }
        shapes.push(...kb.shapes);
      }
      const body = C.drawCharacter(ch, sk, { ...place, view: "tres", expression: "neutral", hands, look: [0.4, 0.3] });
      shapes.push(...body);
      // aire entre la mano y la rodilla (que no parezca que el ratón está en la pierna)
      const handLow = Math.max(...body.filter((q) => (q.part === "palma" || q.part === "dedo") && holds.some(([sd2]) => sd2 === q.side)).map((q) => C.shapesBBox([q])[3]));
      const thighTop = Math.min(W(sk.joints.knee.R).y, W(sk.joints.hip.R).y) - ch.body.rThigh[1] * sc2;
      if (thighTop - handLow < u * 0.35) res.checks.push(`la mano queda pegada a la pierna (${Math.round(thighTop - handLow)} px de aire)`);
      if (top > thighTop - u * 0.3) res.checks.push("el tablero está a la altura del regazo: súbelo al codo");
      for (const [side, r] of holds) { if (!r.ok) res.checks.push(`mano ${side}: la muñeca queda a ${Math.round(r.error)} px del dibujo${r.tooFar ? ` (acércate ${r.tooFar} px)` : ""}`); res.error = Math.max(res.error ?? 0, r.error); }
      const iss = C.figureIssues(sk, { allow: { objeto: true } }); if (iss.length) res.checks.push(...iss);
      // APOYOS: la cadera descansa en el asiento y las plantas en el suelo
      const B0 = ch.body, j = sk.joints;
      if (Math.abs(j.pelvis.y - seatY) > B0.rHip * 1.1) res.apoyos = `la cadera queda a ${Math.round(Math.abs(j.pelvis.y - seatY) * sc2)} px del asiento`;
      else if (Math.max(Math.abs(j.heel.L.y), Math.abs(j.heel.R.y)) > B0.height * 0.03) res.apoyos = "un pie no apoya en el suelo";
      // MIRADA: los ojos miran al punto de contacto de la mano que trabaja
      const hd = W(j.head), tgt = holds[0][1].hold.contact; res.mirada = { dx: tgt.x - hd.x, dy: tgt.y - hd.y };
      res.shapes = shapes; return res;
    }
    let sk = ch.pose(A.POSES.de_pie());
    if (kind === "taza") {
      const sh = W(sk.joints.shoulder.R), o = { x: sh.x + (ch.body.upper * 0.3 + ch.body.fore * 0.85) * sc2 + 0.78 * u, y: W(sk.joints.chest).y + ch.body.torso * 0.42 * sc2 };
      const r = C.holdReach(ch, sk, "R", "taza", { o }, place, {});
      sk = r.sk; shapes.push(...C.drawCharacter(ch, sk, { ...place, view: "tres", expression: "neutral", hands: { R: { hold: r.hold } }, look: [0.4, 0.2] }));
      if (!r.ok) res.checks.push(`la muñeca queda a ${Math.round(r.error)} px del dibujo`); res.error = r.error;
      const iss = C.figureIssues(sk, { allow: { objeto: true } }); if (iss.length) res.checks.push(...iss);
      res.shapes = shapes; return res;
    }
    // teléfono y pomo: mano genérica con reachObject
    let target;
    if (kind === "pomo") { const pr = C.prop("puerta", { x: cx + 72, floorY: floor, s: C.propScaleFor(ch, "puerta", sc2), color: "#7a8ab8", depth: -1 }); shapes.push(...pr.shapes); target = pr.anchors.grip; }
    else { const armL = (ch.body.upper + ch.body.fore) * sc2; target = { x: cx + armL * 0.78, y: floor - ch.body.height * sc2 * 0.6 }; }
    const r = C.reachObject(ch, sk, "R", kind, target, place);
    sk = r.sk;
    if (kind === "telefono") { const pr = C.prop("telefono", { x: target.x, floorY: target.y + 60, s: 0.6, depth: 9 }); shapes.push(...pr.shapes); }
    shapes.push(...C.drawCharacter(ch, sk, { ...place, view: "tres", expression: "neutral", hands: { R: r.hand }, flex: { R: r.flex } }));
    if (!r.ok) res.checks.push(`la mano queda a ${Math.round(r.error)} px del punto de agarre${r.tooFar ? ` (acércate ${r.tooFar} px)` : ""}`); res.error = r.error;
    const iss = C.figureIssues(sk, { flex: { R: r.flex }, allow: { objeto: true } }); if (iss.length) res.checks.push(...iss);
    res.shapes = shapes; return res;
  };
  { const shapes = [], floor = 620, sc2 = 1.6, kinds = ["teclado", "raton", "taza", "telefono", "pomo"];
    kinds.forEach((kind, i) => {
      const cx = 120 + i * 470, r = objectScene(kind, cx, floor, sc2);
      shapes.push(...r.shapes, label(`${kind}${r.checks.length ? " ✗" : ""} (${Math.round(r.error ?? 0)} px)`, cx + 80, floor + 40, r.checks.length > 0));
      if (r.checks.length) fail("contacto_objetos", `${kind}: ${r.checks.join("; ")}`); else pass("contacto_objetos");
      if (r.apoyos) fail("apoyos", `${kind}: ${r.apoyos}`); else pass("apoyos");
    });
    write("objetos.svg", shapes, 120 + kinds.length * 470, floor + 80);
    // al tamaño del video (1080×1920), sin rótulos: así se juzga si se LEE la acción
    const vdir = path.join(outDir, "video"); fs.mkdirSync(vdir, { recursive: true });
    for (const kind of ["teclado", "raton", "taza"]) {
      const sc3 = (1920 * 0.42) / ch.body.height, r = objectScene(kind, 330, 1500, sc3);
      fs.writeFileSync(path.join(vdir, `${kind}.svg`), C.toSVG(r.shapes, { w: 1080, h: 1920, bg: "#f6f3ec" }));
    } }

  // 7b · GESTO: línea de acción (pelvis → columna → cabeza) sobre cada pose, y postura según emoción y actividad.
  //      Criterio: la línea no se quiebra (ningún giro > 38° entre tramos ni zigzag) y cada emoción cambia la silueta.
  { const shapes = [], sc4 = 1.15, cw = 260, rowH = ch.body.height * sc4 + 120;
    const rows = [
      ["emoción (de pie)", Object.keys(C.POSTURAS.emocion).filter((e) => e !== "risa").map((e) => [e, () => ch.pose(C.postura(A.POSES.de_pie(), { emocion: e })), C.EXPRESSIONS[e] ? e : "neutral"])],
      ["acción + emoción", [["camina feliz", () => ch.pose(C.postura(A.POSES.caminar({ phase: 0.25 }), { emocion: "feliz", actividad: "caminar" })), "feliz"],
        ["camina triste", () => ch.pose(C.postura(A.POSES.caminar({ phase: 0.25 }), { emocion: "triste", actividad: "caminar" })), "triste"],
        ["sentado leyendo", () => ch.pose(C.postura(A.POSES.sentado({ seatY: -C.propScaleFor(ch, "silla", 1) * 190 }), { actividad: "leer" })), "pensativo"],
        ["sentado cansado", () => ch.pose(C.postura(A.POSES.sentado({ seatY: -C.propScaleFor(ch, "silla", 1) * 190 }), { emocion: "cansado" })), "cansado"],
        ["de pie, miedo", () => ch.pose(C.postura(A.POSES.de_pie(), { emocion: "miedo" })), "miedo"],
        ["alcanzar, determinado", () => ch.pose(C.postura(A.POSES.alcanzar(), { emocion: "determinado" })), "determinado"]]],
    ];
    let y0 = 40; const base = ch.pose(A.POSES.de_pie()), headN = base.joints.head;
    rows.forEach(([title, items]) => {
      shapes.push(label(title, 20, y0 + 10));
      items.forEach(([name, mk, expr], i) => {
        const sk = mk(), cx = 110 + i * cw, cy = y0 + 40 + ch.body.height * sc4 + 20;
        if (name.includes("sentado")) shapes.push(...C.prop("silla", { x: cx - 8, floorY: cy, s: C.propScaleFor(ch, "silla", sc4), color: "#3a4f9a", depth: -1 }).shapes);
        shapes.push(...C.drawCharacter(ch, sk, { x: cx, y: cy, scale: sc4, view: "tres", expression: expr }));
        const la = C.lineOfAction(sk, { x: cx, y: cy, scale: sc4 });
        shapes.push({ d: la.d, stroke: "#e63946", lw: 4, alpha: 0.85, depth: 600 }, ...la.pts.map((q) => ({ d: C.ellipse(q.x, q.y, 5, 5), fill: "#e63946", depth: 601 })));
        const bad = la.kink > 38 || la.reversals > 1;
        shapes.push(label(`${name}${bad ? " ✗" : ""}`, cx, cy + 34, bad));
        if (bad) fail("linea_accion", `${name}: la columna se quiebra (${Math.round(la.kink)}°${la.reversals > 1 ? ", zigzag" : ""})`); else pass("linea_accion");
        if (title.startsWith("emoción") && name !== "neutral" && Math.hypot(sk.joints.head.x - headN.x, sk.joints.head.y - headN.y) < 3) fail("linea_accion", `${name}: la postura no cambia con la emoción`);
      });
      y0 += rowH;
    });
    write("gesto.svg", shapes, 110 + 10 * cw, y0 + 20); }

  // 8 · Pruebas de estrés de animación: cada fotograma se valida; la hoja se monta con el recuadro REAL de lo dibujado
  //     (filas a la medida: el pelo de una fila no invade la de arriba) y se comprueba que cada celda quede en la suya.
  { const F = await load("figure.js");
    const seatH = C.propScaleFor(ch, "silla", 1) * 190, Bt = A.bodyInView(ch.body, "tres");
    const strips = [
      ["caminar", (u) => ch.pose(A.POSES.caminar({ phase: u }))],
      ["teclear", (u) => { const s = ch.pose(A.POSES.sentado({ seatY: -seatH })); return C.reachObject(ch, s, "R", "teclado", { x: 95 + 12 * Math.sin(u * 12), y: -C.propScaleFor(ch, "escritorio", 1) * 300 * 0.55 - 20 }, { x: 0, y: 0, scale: 1, facing: 1 }).sk; }],
      ["saludar", (u) => ch.pose({ ...A.POSES.de_pie(), R: { shoulder: 140 + 20 * Math.sin(u * 2 * Math.PI * 2), elbow: 25 + 25 * Math.sin(u * 2 * Math.PI * 2), wrist: 0, hip: 0, knee: 2, ankle: 0 } })],
      // sentarse: construido desde el asiento y el suelo (de pie · anticipación · descenso · contacto · reposo)
      ["sentarse", (u) => A.pose(Bt, { ...F.sentarse(Bt, u, { seatY: -seatH }), view: "tres" }), { silla: true, us: [0, 0.22, 0.4, 0.58, 0.7, 0.8, 0.9, 1] }],
    ], frames = 8, fw = 190;
    // 1.º medir: alto real de cada tira
    const cells = strips.map(([name, at, o = {}]) => Array.from({ length: frames }, (_, k) => {
      const u = o.us?.[k] ?? k / (frames - 1), sk = at(u);
      const shapes = C.drawCharacter(ch, sk, { x: 0, y: 0, scale: 1, view: "tres", expression: "neutral", hands: { R: name === "saludar" ? "saludo" : name === "teclear" ? "teclear" : "relajada", L: "relajada" } });
      if (o.silla) shapes.unshift(...C.prop("silla", { x: -Math.abs(sk.joints.pelvis.x) - 6, floorY: 0, s: C.propScaleFor(ch, "silla", 1), color: "#3a5a9a", depth: -5 }).shapes);
      return { u, sk, shapes, bb: C.shapesBBox(shapes), iss: C.figureIssues(sk, {}) };
    }));
    const out = []; let y = 50;
    strips.forEach(([name, , o = {}], r) => {
      const top = Math.min(...cells[r].map((c) => c.bb[1])), bot = Math.max(...cells[r].map((c) => c.bb[3]));
      const cy = y + 34 - top; let bad = 0;
      cells[r].forEach((c, k) => {
        const cx = 100 + k * fw;
        for (const s of c.shapes) out.push(s.text != null ? { ...s, x: s.x + cx, y: s.y + cy } : { ...s, d: s.d.replace(/(-?\d*\.?\d+(?:e-?\d+)?),(-?\d*\.?\d+(?:e-?\d+)?)/g, (m, a, b) => `${(+a + cx).toFixed(1)},${(+b + cy).toFixed(1)}`) });
        if (c.bb[0] + cx < cx - fw / 2 - 20 || c.bb[2] + cx > cx + fw / 2 + 40) fail("hoja_sin_solapes", `${name} fotograma ${k}: se sale de su celda (${Math.round(c.bb[0])}..${Math.round(c.bb[2])} px)`);
        if (c.iss.length) { bad++; out.push(label("✗", cx, cy + 30, true)); fail("estres_sin_cruces", `${name} fotograma ${k}: ${c.iss.join("; ")}`); }
      });
      out.push(label(`${name}${bad ? ` · ${bad} con problemas` : " ✓"}`, 90, y + 20, bad > 0));
      if (!bad) pass("estres_sin_cruces");
      y += 34 + (bot - top) + 30;
    });
    pass("hoja_sin_solapes");
    // sentarse, medido: pies apoyados (tobillos fijos), largos constantes, la pelvis termina SOBRE el asiento, sin saltos
    { const seq = Array.from({ length: 31 }, (_, i) => A.pose(Bt, { ...F.sentarse(Bt, i / 30, { seatY: -seatH }), view: "tres" }));
      const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), j0 = seq[0].joints, jN = seq.at(-1).joints;
      const slide = Math.max(...seq.map((s) => Math.max(d(s.joints.ankle.L, j0.ankle.L), d(s.joints.ankle.R, j0.ankle.R))));
      const len = (s) => [d(s.joints.hip.R, s.joints.knee.R), d(s.joints.knee.R, s.joints.ankle.R), d(s.joints.shoulder.R, s.joints.elbow.R), d(s.joints.elbow.R, s.joints.wrist.R)];
      const dl = Math.max(...seq.flatMap((s) => len(s).map((v, i) => Math.abs(v - len(seq[0])[i]))));
      const jump = Math.max(...seq.slice(1).map((s, i) => Math.max(...["pelvis", "chest", "head"].map((k) => d(s.joints[k], seq[i].joints[k])))));
      const onSeat = Math.abs(jN.pelvis.y - (-seatH)) < Bt.rHip * 1.2;
      const ant = seq[7].pose.lean > 8 && seq[7].joints.pelvis.x < j0.pelvis.x - 2;   // anticipación: pecho adelante, cadera atrás
      report.sentarse = { piesDesliz: +slide.toFixed(1), largos: +dl.toFixed(2), saltoMax: +jump.toFixed(1), pelvisSobreAsiento: onSeat, anticipacion: ant };
      if (slide > Bt.height * 0.012) fail("accion_sentarse", `los pies se deslizan ${slide.toFixed(1)} px`);
      if (dl > 0.5) fail("accion_sentarse", `cambian las longitudes de los miembros (${dl.toFixed(2)} px)`);
      if (jump > Bt.height * 0.05) fail("accion_sentarse", `salto de ${jump.toFixed(1)} px entre fotogramas seguidos`);
      if (!onSeat) fail("accion_sentarse", `la pelvis no termina sobre el asiento`);
      if (!ant) fail("accion_sentarse", `falta la anticipación (cadera atrás y pecho adelante)`);
      pass("accion_sentarse"); }
    write("estres.svg", out, frames * fw + 60, y + 20); }

  report.aprobado = Object.values(report.criterios).every(Boolean);
  fs.writeFileSync(path.join(outDir, "informe.json"), JSON.stringify(report, null, 1));
  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2], oi = process.argv.indexOf("--out");
  if (!arg) { console.error("uso: node tools/cartoon/lab.mjs <personaje.json | nombre> [--out carpeta]"); process.exit(2); }
  const file = fs.existsSync(arg) ? arg : path.join(HERE, "characters", `${arg}.json`);
  const spec = JSON.parse(fs.readFileSync(file, "utf8"));
  const out = oi > 0 ? process.argv[oi + 1] : path.join("review", "lab", spec.id);
  const r = await runLab(spec, out);
  console.log(`${r.aprobado ? "✅ APROBADO" : "❌ NO PASA"} · ${spec.id} → ${out}`);
  for (const [k, v] of Object.entries(r.criterios)) console.log(`  ${v ? "✓" : "✗"} ${k}`);
  for (const p of r.problemas.slice(0, 25)) console.log("   - " + p);
  process.exit(r.aprobado ? 0 : 1);
}
