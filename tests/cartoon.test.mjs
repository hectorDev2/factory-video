// Pruebas del kit Cartoon Motion Graphics 2D (tools/cartoon/cartoon.js).
import test from "node:test";
import assert from "node:assert/strict";
import * as C from "../tools/cartoon/cartoon.js";
import * as A from "../tools/anatomy.js";
import * as S from "../tools/cartoon/stickman.mjs";
import * as Story from "../tools/cartoon/stickman-story.mjs";

const ana = C.makeCharacter({ id: "ana", headPx: 120, hair: { style: "coleta", color: "#4a2c1d" }, accessories: ["gafas"] });
const valid = (s) => (s.text != null ? typeof s.text === "string" : /^M-?[\d.]/.test(s.d));

test("squash & stretch conserva el volumen", () => {
  for (const v of [-0.3, -0.1, 0, 0.15, 0.4]) { const { sx, sy } = C.M.sq(v); assert.ok(Math.abs(sx * sx * sy - sy * sx * sx) < 1e-9 && Math.abs(sx * Math.sqrt(sy) - 1) < 1e-9 || Math.abs(sx * sy - Math.sqrt(sy)) < 1e-6); }
  const j = C.M.jump(0.5, 0, { dur: 1, height: 200 }); assert.ok(j.y < -150, "en el aire a mitad del salto");
  assert.ok(C.M.jump(0.05, 0, { dur: 1 }).sy < 1, "anticipación: se aplasta antes de saltar");
});

test("anticipación y sobrepaso", () => {
  assert.ok(C.M.anticipate(0.1) < 0, "retrocede antes de ir");
  assert.ok(Math.max(...Array.from({ length: 50 }, (_, i) => C.M.back(i / 49))) > 1, "sobrepasa");
  assert.ok(Math.abs(C.M.back(1) - 1) < 1e-9, "y vuelve");
});

test("lip sync: visemas desde las líneas de voz", () => {
  const lines = [[0, 1, "Hola mamá"]];
  assert.equal(C.visemeAt(lines, 2), "X");
  const seen = new Set(Array.from({ length: 20 }, (_, i) => C.visemeAt(lines, i / 20)));
  assert.ok(seen.has("A") && seen.has("O") && seen.has("M"), [...seen].join(","));
});

test("personaje: formas válidas en todas las vistas, expresiones y bocas", () => {
  for (const view of ["frente", "tres", "perfil", "espalda"]) for (const expression of Object.keys(C.EXPRESSIONS)) {
    const sh = C.drawCharacter(ana, ana.pose(A.POSES.de_pie(), { view }), { x: 540, y: 1500, view, expression, mouth: "A" });
    assert.ok(sh.length > 10 && sh.every(valid), `${view}/${expression}`);
  }
  assert.ok(C.drawCharacter(ana, ana.pose(A.POSES.de_pie()), { headOnly: true }).length < C.drawCharacter(ana, ana.pose(A.POSES.de_pie())).length);
});

test("rostro: frente, tres cuartos y perfil reconstruyen volumen y rasgos sin duplicar nariz ni ojos", () => {
  const ch = C.makeCharacter({ id: "modelo", headPx: 120, rostro: { nariz: "grande", edad: "adulto" } });
  const render = (view) => C.drawCharacter(ch, ch.pose(A.POSES.de_pie(), { view }), { view, headView: view, headOnly: true });
  const box = (shapes) => C.shapesBBox(shapes.filter((s) => s.part === "cabeza"));
  const front = render("frente"), three = render("tres"), profile = render("perfil");
  const width = (b) => b[2] - b[0], eyeWidths = three.filter((s) => s.part === "ojo").map((s) => { const b = C.shapesBBox([s]); return b[2] - b[0]; });
  assert.equal(front.filter((s) => s.part === "ojo").length, 2);
  assert.equal(three.filter((s) => s.part === "ojo").length, 2);
  assert.equal(profile.filter((s) => s.part === "ojo").length, 1, "perfil muestra un solo ojo");
  assert.ok(width(box(front)) > width(box(three)) && width(box(three)) > width(box(profile)), "el ancho de la cabeza debe proyectarse con cada giro");
  assert.ok(eyeWidths[0] < eyeWidths[1] * 0.7, "el ojo lejano en tres cuartos debe reducirse claramente");
  assert.equal(profile.filter((s) => s.part === "nariz").length, 0, "en perfil la nariz forma parte de la silueta, no se pega encima");
  const hat = C.makeCharacter({ accessories: ["montera"] }), hatWidth = (view) => { const s = C.drawCharacter(hat, hat.pose(A.POSES.de_pie(), { view }), { view, headOnly: true }).filter((x) => x.part === "accesorio"); const b = C.shapesBBox(s); return b[2] - b[0]; };
  assert.ok(hatWidth("frente") > hatWidth("tres") && hatWidth("tres") > hatWidth("perfil"), "el tocado también debe proyectarse con la cabeza");
});

test("stickman: trazo vectorial limpio y microacción continua de caminar, frenar, mirar y saludar", () => {
  const body = S.makeStickmanBody(), walk = S.stateAt(body, 0.9), stop = S.stateAt(body, 2.35), wave = S.stateAt(body, 3.15), end = S.stateAt(body, 3.95);
  assert.ok(walk.x > S.stateAt(body, 0.1).x, "avanza durante la caminata");
  assert.ok(Math.abs(S.stateAt(body, 1.65 + 1 / 24).x - S.stateAt(body, 1.65 - 1 / 24).x) < 45, "frena sin saltar al terminar el ciclo");
  assert.ok(stop.headTurn > 0.8, "al frenar orienta la mirada a cámara");
  assert.ok(wave.pose.R.shoulder > 90 && wave.wave > 0.5, "levanta y anima el brazo del saludo");
  assert.ok(end.pose.R.shoulder < wave.pose.R.shoulder, "el brazo se relaja después del gesto");
  const shapes = S.drawStickman(body, wave), limbs = shapes.filter((s) => ["torso", "brazo", "pierna"].includes(s.part));
  assert.ok(limbs.length >= 10 && limbs.every((s) => !s.fill && s.stroke === S.INK && s.lw === S.STROKE), "extremidades con trazo consistente, sin rellenos anatómicos");
  assert.ok(shapes.some((s) => s.part === "cabeza" && s.fill === "#ffffff"));
  const svg = S.renderSvgAt(body, 3.15);
  assert.match(svg, /width="720" height="1280"/);
});

test("stickman pilot: exporta secuencia vectorial reproducible sin modelos de IA", async () => {
  const fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path");
  const { renderPilot } = await import("../tools/cartoon/stickman-pilot.mjs"), out = fs.mkdtempSync(path.join(os.tmpdir(), "stickman-"));
  try {
    const report = renderPilot(out, 12);
    assert.equal(report.frames, 48);
    assert.equal(report.usesMachineLearning, false);
    assert.ok(fs.existsSync(path.join(out, "f0000.svg")) && fs.existsSync(path.join(out, "f0047.svg")));
    assert.match(fs.readFileSync(path.join(out, "f0000.svg"), "utf8"), /<svg[\s\S]*<\/svg>/);
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
});

test("stickman story: historia de Miguel con accesorios de fábrica, paneos y salida determinista", () => {
  const wide = Story.cameraAt(1), screen = Story.cameraAt(8), props = Story.cameraAt(15), propHold = Story.cameraAt(15.8), final = Story.cameraAt(23.5);
  assert.notEqual(wide.zoom, screen.zoom, "hay acercamiento de cámara al monitor");
  assert.notEqual(screen.centerX, wide.centerX, "la cámara panea entre personajes y pantalla");
  assert.equal(props.shot, "utilería", "hay un plano dedicado a mostrar los accesorios");
  assert.ok(props.zoom >= 1.7, "el plano acerca lo suficiente el teclado y el café");
  assert.ok(propHold.zoom >= 2, "el plano detalle se mantiene el tiempo suficiente para distinguir los props");
  assert.equal(final.shot, "cierre");
  const svg = Story.renderStoryFrame(10);
  assert.match(svg, /LA FÁBRICA/);
  assert.match(svg, /código|render|guion/i);
  assert.match(svg, /viewBox=/);
  assert.equal(svg, Story.renderStoryFrame(10), "el mismo tiempo produce el mismo cuadro");
  const propSvg = Story.renderStoryFrame(15);
  assert.match(propSvg, /TECLADO/);
  assert.match(propSvg, /CAFÉ/);
});

test("cabezas: perfil lateral suave, oreja anatómica y hoja solo de cabezas", () => {
  const ch = C.makeCharacter({ id: "cabeza", headPx: 120, rostro: { nariz: "grande", edad: "adulto" }, accessories: ["montera", { tipo: "poncho", color: "#b8452e" }] });
  const head = (view) => C.drawCharacter(ch, ch.pose(A.POSES.de_pie(), { view }), { view, headView: view, headOnly: true });
  const profile = head("perfil"), three = head("tres"), front = head("frente");
  const bounds = (items) => C.shapesBBox(items);
  const faceBox = (items) => bounds(items.filter((s) => s.part === "cabeza"));
  const [fx0, fy0, fx1, fy1] = faceBox(front), [px0, py0, px1, py1] = faceBox(profile);
  assert.ok(Math.abs((fy1 - fy0) - (py1 - py0)) < 8, "el cráneo conserva su altura en perfil");
  assert.ok(px1 - px0 < 90, "perfil limita la proyección de nariz y boca sin aplastar el cráneo");
  assert.equal(profile.filter((s) => s.part === "ojo").length, 1);
  assert.equal(profile.filter((s) => s.part === "nariz").length, 0);
  const ear = profile.filter((s) => s.part === "oreja");
  assert.ok(ear.length >= 2 && ear.some((s) => s.fill), "perfil debe tener oreja con volumen, no un símbolo flotante");
  const eyeBox = bounds(profile.filter((s) => s.part === "ojo"));
  const earBox = bounds(ear);
  assert.ok((earBox[0] + earBox[2]) / 2 < (eyeBox[0] + eyeBox[2]) / 2, "la oreja queda detrás del ojo");
  const accessoryWidths = [front, three, profile].map((items) => { const b = bounds(items.filter((s) => s.part === "accesorio")); return b[2] - b[0]; });
  assert.ok(accessoryWidths[2] > accessoryWidths[1] * 0.72, "el tocado no se aplasta en perfil");
  assert.ok(profile.every((s) => !["torso", "brazo", "pierna", "zapato"].includes(s.part)), "la hoja de revisión no incluye cuerpos");
  const poncho = C.makeCharacter({ accessories: [{ tipo: "poncho", color: "#b8452e" }] });
  assert.equal(C.drawCharacter(poncho, poncho.pose(A.POSES.de_pie()), { view: "perfil", headOnly: true }).filter((s) => s.part === "accesorio").length, 0, "la hoja de cabeza excluye el poncho");
});

test("atrezo con anclas reales: sentarse en la silla deja los pies en el suelo si la silla es de su talla", () => {
  const floorY = 1500, sc = 1.3, chair = C.prop("silla", { x: 590, floorY, s: C.propScaleFor(ana, "silla", sc) });
  const sk = ana.pose(A.POSES.sentado({ seatY: (chair.anchors.seatY - floorY) / sc }));
  for (const c of A.contactReport(sk)) assert.ok(c.ok, JSON.stringify(c));
  for (const n of ["escritorio", "silla", "computadora", "portatil", "telefono", "cama", "estanteria", "lampara", "planta", "puerta", "ventana", "pizarra"]) assert.ok(C.prop(n, {}).shapes.length > 0, n);
});

test("entornos, efectos, texto cinético y SVG", () => {
  const r = C.room({ tipo: "aula" }); assert.ok(r.anchors.board && r.every(valid));
  assert.ok(C.street({}).length > 20);
  const words = C.fx.kinetic("Hola a todos", { t: 0.2, t0: 0 }); assert.ok(words.length >= 1 && words.length < 3, "las palabras aparecen una tras otra");
  const svg = C.toSVG([...r, ...C.fx.burst([500, 500]), ...words]); assert.match(svg, /^<svg[\s\S]*<\/svg>$/);
  for (const sheet of [C.characterSheet(ana), C.expressionSheet(ana), C.mouthSheet(ana), C.poseSheet(ana), C.handSheet(ana)]) assert.match(sheet, /<path /);
});

test("Character Lab · regresión del programador («El programador que borró el universo»): pasa todos los criterios", async () => {
  const fs = await import("node:fs"), os = await import("node:os"), path = await import("node:path");
  const { runLab } = await import("../tools/cartoon/lab.mjs");
  const spec = JSON.parse(fs.readFileSync(new URL("../tools/cartoon/characters/programador.json", import.meta.url), "utf8"));
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "lab-"));
  const r = await runLab(spec, out);
  assert.ok(r.aprobado, r.problemas.join("\n"));
  for (const f of ["giro.svg", "manos.svg", "poses.svg", "expresiones.svg", "esqueleto.svg", "siluetas.svg", "objetos.svg", "estres.svg", "informe.json"]) assert.ok(fs.existsSync(path.join(out, f)), f);
  fs.rmSync(out, { recursive: true, force: true });
});

test("manos: base unida a la muñeca, pulgar del lado correcto en izquierda/derecha y al girar", () => {
  for (const pose of Object.keys(C.HANDS)) for (const side of ["L", "R"]) for (const facing of [1, -1]) {
    const g = C.handGeometry({ x: 0, y: 0 }, 0, 20, pose, { side, facing });
    const bw = Math.hypot(g.base[0].x - g.base[1].x, g.base[0].y - g.base[1].y);
    assert.ok(Math.abs(bw - 20) < 0.5, `${pose} ${side} ${facing}: base ${bw}`);
    assert.equal(g.fingers.length, 4, "mano cartoon: pulgar + tres dedos");
  }
  const r = C.handGeometry({ x: 0, y: 0 }, 0, 20, "abierta", { side: "R", facing: 1 }), l = C.handGeometry({ x: 0, y: 0 }, 0, 20, "abierta", { side: "L", facing: 1 });
  assert.ok(Math.sign(r.tips[0].y) !== Math.sign(l.tips[0].y), "el pulgar cambia de lado entre la mano izquierda y la derecha");
});

test("miembro continuo: el lado interior del codo nunca se cruza (filete ≥ grosor)", () => {
  for (const bend of [10, 60, 120, 150]) {
    const a = { x: 0, y: 0 }, j = { x: 0, y: 100 }, b = { x: Math.sin(bend * Math.PI / 180) * 90, y: 100 - Math.cos(bend * Math.PI / 180) * 90 };
    const sp = C.limbSpine(a, j, b, [14, 12, 10]);
    for (let i = 1; i < sp.length; i++) assert.ok(sp[i].s >= sp[i - 1].s);
    assert.ok(C.limbOutline(sp).startsWith("M"));
  }
});

test("sentarse se construye desde el asiento: otro personaje y asientos de distinta altura", async () => {
  const fs = await import("node:fs");
  const A = await import("../tools/anatomy.js");
  for (const file of ["programador", "abuela"]) {
    const ch = C.makeCharacter(JSON.parse(fs.readFileSync(new URL(`../tools/cartoon/characters/${file}.json`, import.meta.url), "utf8")));
    const B = A.bodyInView(ch.body, "tres"), knee = B.shin * 1.05;
    for (const k of [0.8, 1, 1.2]) {   // taburete bajo, silla, asiento alto
      const seatY = -knee * k, seq = Array.from({ length: 31 }, (_, i) => A.pose(B, { ...C.sentarse(B, i / 30, { seatY }), view: "tres" }));
      const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), j0 = seq[0].joints, jN = seq.at(-1).joints;
      for (const s of seq) for (const side of ["L", "R"]) assert.ok(d(s.joints.ankle[side], j0.ankle[side]) < B.height * 0.012, `${file} ${k}: el pie ${side} se despega`);
      assert.ok(Math.abs(jN.pelvis.y - seatY) < B.rHip * 1.2, `${file} ${k}: la cadera no termina sobre el asiento (${jN.pelvis.y.toFixed(0)} vs ${seatY.toFixed(0)})`);
      assert.ok(seq[7].pose.lean > 8 && seq[7].joints.pelvis.x < j0.pelvis.x, `${file} ${k}: falta la anticipación`);
      assert.ok(seq.slice(1).every((s, i) => d(s.joints.pelvis, seq[i].joints.pelvis) < B.height * 0.05), `${file} ${k}: salto entre fotogramas`);
      assert.ok(seq.every((s) => !s.violations.length), `${file} ${k}: articulación fuera de límite`);
    }
  }
});

test("mirada aprobada: ojos sin anillos, proporcionales al ancho de la cara, heredados por personajes nuevos", async () => {
  const fs = await import("node:fs"), A = await import("../tools/anatomy.js");
  for (const file of ["programador", "abuela"]) for (const scale of [0.6, 2]) {
    const ch = C.makeCharacter(JSON.parse(fs.readFileSync(new URL(`../tools/cartoon/characters/${file}.json`, import.meta.url), "utf8")));
    const sh = C.drawCharacter(ch, ch.pose(A.POSES.de_pie()), { x: 0, y: 0, scale, view: "frente", expression: "neutral" });
    const eyes = sh.filter((s) => s.fill === ch.eyes);
    assert.equal(eyes.length, 2, `${file}: dos ojos`);
    assert.ok(!sh.some((s) => s.fill === "#ffffff" && s.stroke), `${file}: sin blanco del ojo con contorno (anillos)`);
    const [a, b] = eyes.map((e) => C.shapesBBox([e])), face = 2 * ch.headPx * scale * 0.5;
    const sep = Math.abs((a[0] + a[2]) / 2 - (b[0] + b[2]) / 2), w = a[2] - a[0];
    assert.ok(Math.abs(sep / face - C.MIRADA.sep) < 0.05, `${file} ×${scale}: separación ${(sep / face).toFixed(2)}`);
    assert.ok(w / face < 0.14, `${file} ×${scale}: ojo demasiado grande (${(w / face).toFixed(2)} del ancho)`);
  }
});

test("sustitución de dibujos: ratón, teclado y taza — la muñeca del dibujo coincide con el brazo y el objeto va en su orden", async () => {
  const fs = await import("node:fs"), A = await import("../tools/anatomy.js");
  const ch = C.makeCharacter(JSON.parse(fs.readFileSync(new URL("../tools/cartoon/characters/programador.json", import.meta.url), "utf8")));
  const place = { x: 300, y: 900, scale: 1.6, facing: 1 }, W = (q) => ({ x: place.x + q.x * 1.6, y: place.y + q.y * 1.6 });
  let sk = ch.pose(A.POSES.sentado({ seatY: -C.propScaleFor(ch, "silla", 1) * 190 }));
  const top = place.y + C.deskTopFor(sk) * 1.6, sh = W(sk.joints.shoulder.R), u = ch.body.rFore[1] * 2 * 1.6 * C.HAND_K;
  assert.ok(top < W(sk.joints.knee.R).y - ch.body.rThigh[1] * 1.6, "el tablero queda por encima del regazo");
  const wx = sh.x + (ch.body.upper * 0.3 + ch.body.fore * 0.92) * 1.6;
  const r = C.holdReach(ch, sk, "R", "raton", { o: { x: wx + 0.42 * u, y: top - u * 0.8 } }, place, { t: 0.1 });
  assert.ok(r.ok, `ratón: muñeca a ${r.error.toFixed(1)} px`);
  const shapes = C.drawCharacter(ch, r.sk, { ...place, view: "tres", hands: { R: { hold: r.hold } } });
  const obj = shapes.find((s) => s.layer === "objeto"), palm = shapes.find((s) => s.part === "palma" && s.side === "R");
  assert.ok(obj && palm && palm.depth > obj.depth, "la palma cubre el ratón");
  for (const side of ["R", "L"]) for (const k of ["raton", "taza"]) {
    const h = C.HOLDS[k]({ o: { x: 0, y: 0 }, u: 30, fc: 1, side, near: "R" });
    const thumb = h.parts.at(-1); assert.equal(thumb.part, "dedo");
    assert.ok(side === "R" ? thumb.rel > 0 : thumb.rel < 0, `${k} ${side}: el pulgar de la mano lejana queda detrás del objeto`);
  }
  const kb = C.keyboard3q({ o: { x: 0, y: 0 }, u: 30 }), t0 = C.HOLDS.teclado({ kb, s: 0.3, u: 30, t: 0 }), t1 = C.HOLDS.teclado({ kb, s: 0.3, u: 30, t: 1 / 12 });
  assert.ok(t0.contact.y !== t1.contact.y, "el índice sube y baja al teclear");
});

test("gesto: línea de acción continua, postura por emoción, mirada al objetivo y cadera que ancla las piernas", async () => {
  const fs = await import("node:fs"), A = await import("../tools/anatomy.js");
  const ch = C.makeCharacter(JSON.parse(fs.readFileSync(new URL("../tools/cartoon/characters/programador.json", import.meta.url), "utf8")));
  const n = ch.pose(A.POSES.de_pie());
  for (const e of Object.keys(C.POSTURAS.emocion)) {
    const sk = ch.pose(C.postura(A.POSES.de_pie(), { emocion: e })), la = C.lineOfAction(sk);
    assert.ok(la.kink <= 38 && la.reversals <= 1, `${e}: la columna se quiebra (${la.kink.toFixed(0)}°)`);
    if (e !== "neutral") assert.ok(Math.hypot(sk.joints.head.x - n.joints.head.x, sk.joints.head.y - n.joints.head.y) >= 3, `${e}: la postura no cambia`);
    assert.ok(!sk.violations.length, `${e}: fuera de límites`);
  }
  const triste = ch.pose(C.postura(A.POSES.de_pie(), { emocion: "triste" })), feliz = ch.pose(C.postura(A.POSES.de_pie(), { emocion: "feliz" }));
  assert.ok(triste.joints.head.y > feliz.joints.head.y, "triste baja la cabeza respecto a feliz");
  // mirada: con lookAt a la derecha y abajo, los ojos se desplazan hacia allí
  const eyes = (o) => C.drawCharacter(ch, n, { x: 0, y: 0, scale: 1, view: "frente", ...o }).filter((s) => s.fill === ch.eyes).map((s) => C.shapesBBox([s])[0]);
  const e0 = eyes({}), e1 = eyes({ lookAt: { x: 400, y: 0 } });
  assert.ok(e1[0] > e0[0] && e1[1] > e0[1], "los ojos miran al objetivo");
  // cadera: una pieza que cubre las dos articulaciones de cadera
  const parts = C.figureParts(ch, ch.pose(A.POSES.sentado({ seatY: -C.propScaleFor(ch, "silla", 1) * 190 })), {});
  assert.ok(parts.some((p) => p.part === "cadera"), "las piernas salen de una cadera");
});

test("caminar desde el suelo: el pie apoyado no patina ni flota, el del aire no se hunde", async () => {
  const fs = await import("node:fs"), A = await import("../tools/anatomy.js");
  for (const file of ["programador", "abuela"]) for (const zancada of [0.6, 1, 1.25]) {
    const ch = C.makeCharacter(JSON.parse(fs.readFileSync(new URL(`../tools/cartoon/characters/${file}.json`, import.meta.url), "utf8")));
    const B = A.bodyInView(ch.body, "tres"); let anchor = {};
    for (let i = 0; i <= 48; i++) {
      const u = i / 48, p = C.caminar(B, u, { zancada }), sk = A.pose(B, { ...p, view: "tres" }), j = sk.joints;
      assert.equal(sk.violations.length, 0, `${file} ${zancada}: articulación fuera de límite`);
      for (const s of ["L", "R"]) { const low = Math.max(j.heel[s].y, j.toe[s].y);
        if (p.apoyo[s]) { assert.ok(Math.abs(low) < B.height * 0.01, `${file} ${zancada}: el pie ${s} apoyado flota (${low.toFixed(1)})`);
          const pk = p.pivote[s], ax = u * p.avance + j[pk][s].x; if (anchor[s]?.k !== pk) anchor[s] = { k: pk, x: ax }; else assert.ok(Math.abs(ax - anchor[s].x) < B.height * 0.02, `${file} ${zancada}: el pie ${s} patina (${pk})`); }
        else { anchor[s] = null; assert.ok(low < B.height * 0.005, `${file} ${zancada}: el pie ${s} se hunde`); } }
    }
  }
});

test("locomoción, ropa y profundidad: poses clave, rotación, falda/abrigo que cubren, capas coherentes y giro de cabeza", async () => {
  const fs = await import("node:fs"), A = await import("../tools/anatomy.js");
  for (const file of ["programador", "abuela", "nino", "robusto"]) {
    const ch = C.makeCharacter(JSON.parse(fs.readFileSync(new URL(`../tools/cartoon/characters/${file}.json`, import.meta.url), "utf8")));
    const B = A.bodyInView(ch.body, "tres"), k = C.clavesCaminar(B);
    assert.ok(k.contacto < k.abajo && k.abajo < k.paso && k.paso < k.arriba && k.arriba < 0.5, `${file}: poses clave ${JSON.stringify(k)}`);
    const yLow = A.pose(B, { ...C.caminar(B, k.abajo), view: "tres" }).joints.pelvis.y, yUp = A.pose(B, { ...C.caminar(B, k.arriba), view: "tres" }).joints.pelvis.y;
    assert.ok(yLow > yUp, `${file}: «abajo» más bajo que «arriba»`);
    for (let i = 0; i < 24; i++) {
      const u = i / 24, p = C.caminar(B, u), sk = A.pose(B, { ...p, view: "tres" });
      assert.ok(Math.sign(p.pelvisYaw) === -Math.sign(p.chestYaw) || Math.abs(p.pelvisYaw) < 0.5, "los hombros giran al contrario que la pelvis");
      assert.deepEqual(C.ropaIssues(ch, sk, { ropa: { vx: 300, t: u } }), [], `${file} u=${u.toFixed(2)}`);
      const parts = C.drawCharacter(ch, sk, { x: 0, y: 0, scale: 1, view: "tres", ropa: { vx: 300, t: u } });
      const z = (part, side) => parts.find((q) => q.part === part && (side == null || q.side === side))?.depth;
      assert.ok(z("brazo", "L") < z("prenda") && z("prenda") < z("brazo", "R") && z("pierna", "L") < z("pierna", "R"), `${file}: capas`);
      for (const g of ["falda", "faldon"]) if (z(g) != null) assert.ok(z(g) > z("pierna", "R"), `${file}: la ${g} va sobre la pierna`);
    }
  }
  // giro de cabeza independiente: cuerpo de tres cuartos, cara de frente → dos ojos simétricos respecto a la cabeza
  const ch = C.makeCharacter(JSON.parse(fs.readFileSync(new URL("../tools/cartoon/characters/programador.json", import.meta.url), "utf8")));
  const sk = ch.pose(A.POSES.de_pie());
  const eyes = (o) => C.drawCharacter(ch, sk, { x: 0, y: 0, scale: 1, view: "tres", ...o }).filter((s) => s.fill === ch.eyes).map((s) => { const b = C.shapesBBox([s]); return (b[0] + b[2]) / 2; });
  const [a, b] = eyes({ headView: "frente" }), [c, d] = eyes({});
  assert.ok(Math.abs((b - a) - (d - c)) > 1, "headView cambia la cara sin cambiar el cuerpo");
});

test("caminar con zancada cero mantiene una pose finita", async () => {
  const fs = await import("node:fs"), A = await import("../tools/anatomy.js");
  const ch = C.makeCharacter(JSON.parse(fs.readFileSync(new URL("../tools/cartoon/characters/programador.json", import.meta.url), "utf8")));
  const B = A.bodyInView(ch.body, "tres");
  for (const u of [0, 0.25, 0.5, 0.75]) {
    const p = C.caminar(B, u, { zancada: 0 });
    assert.ok(Number.isFinite(p.L.shoulder) && Number.isFinite(p.R.shoulder));
    assert.ok(Number.isFinite(p.pelvisYaw));
  }
});

test("perfil de caminata: fase, desplazamiento y movimiento secundario coherentes", () => {
  const B = A.bodyInView(ana.body, "tres");
  const opts = { cadencia: 1.2, zancada: 0.8, energia: 0.6 };
  const a = C.caminarEnTiempo(B, 0.2, opts), b = C.caminarEnTiempo(B, 0.2 + 1 / opts.cadencia, opts);
  assert.ok(Math.abs(b.distancia - a.distancia - a.pose.avance) < 1e-8);
  assert.ok(Math.abs(a.pose.L.shoulder - b.pose.L.shoulder) < 1e-8);
  assert.ok(Number.isFinite(a.ropa.vx));
  assert.equal(C.caminarEnTiempo(B, 5, { zancada: 0 }).distancia, 0);
  assert.throws(() => C.caminarEnTiempo(B, 1, { cadencia: -1 }), RangeError);
});

test("taza: asa abierta e índice, pulgar y dedos agrupados reutilizables", () => {
  const args = { o: { x: 100, y: 100 }, u: 35 };
  const abierto = C.HOLDS.taza({ ...args, agarre: 0 });
  const cerrado = C.HOLDS.taza({ ...args, agarre: 1 });
  const role = (h, name) => h.parts.find(p => p.role === name);
  for (const name of ['asa', 'mano', 'pulgar', 'pliegue1', 'pliegue2']) assert.ok(role(cerrado, name), name);
  assert.notEqual(role(abierto, 'pulgar').d, role(cerrado, 'pulgar').d);
  assert.equal(role(abierto, 'asa').d, role(cerrado, 'asa').d);
  assert.ok(role(cerrado, 'asa').rel < role(cerrado, 'mano').rel, 'mano dibujada delante del asa');
  assert.ok(role(cerrado, 'mano').d.includes(' Z'), 'la mano se resuelve como silueta cerrada');
});

test("taza pinza: índice y pulgar separados antes del contacto, asa detrás de ambos", () => {
  const h = C.HOLDS.taza({ o: { x: 0, y: 0 }, u: 40, pinza: 0.4 });
  const role = (name) => h.parts.find((p) => p.role === name);
  for (const name of ["pinza_indice", "pinza_pulgar", "asa", "mano_detras"]) assert.ok(role(name), name);
  assert.ok(role("asa").rel < role("pinza_indice").rel && role("asa").rel < role("pinza_pulgar").rel);
  assert.ok(role("pinza_indice").d !== role("pinza_pulgar").d);
});
