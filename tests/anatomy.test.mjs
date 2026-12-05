// Pruebas del esqueleto anatómico (tools/anatomy.js): node --test tests/
// Incluye regresiones de fallos reales vistos en películas de la fábrica.
import test from "node:test";
import assert from "node:assert/strict";
import { makeBody, pose, POSES, solveContacts, contactReport, solveLimb, clampPose, bodyParts, garment, validate, checkRecorded, record, anatomiaDump, mixPose, keyframes, LIMITS } from "../tools/anatomy.js";

const body = makeBody({ build: "adulto", headPx: 40 });
const len = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

test("cinemática directa: cada hueso conserva su largo en cualquier pose", () => {
  for (const [name, mk] of Object.entries(POSES)) {
    const sk = pose(body, mk());
    for (const s of ["L", "R"]) {
      assert.ok(Math.abs(len(sk.joints.shoulder[s], sk.joints.elbow[s]) - body.upper) < 0.01, `${name}: brazo ${s}`);
      assert.ok(Math.abs(len(sk.joints.elbow[s], sk.joints.wrist[s]) - body.fore) < 0.01, `${name}: antebrazo ${s}`);
      assert.ok(Math.abs(len(sk.joints.hip[s], sk.joints.knee[s]) - body.thigh) < 0.01, `${name}: muslo ${s}`);
      assert.ok(Math.abs(len(sk.joints.knee[s], sk.joints.ankle[s]) - body.shin) < 0.01, `${name}: pierna ${s}`);
    }
  }
});

test("restricciones: rodilla y codo nunca se doblan al revés ni se pasan de su límite", () => {
  const { pose: c, violations } = clampPose({ lean: 0, L: { knee: -30, elbow: -20, shoulder: 300 }, R: {} });
  assert.equal(c.L.knee, LIMITS.knee[0]); assert.equal(c.L.elbow, LIMITS.elbow[0]); assert.equal(c.L.shoulder, LIMITS.shoulder[1]);
  assert.equal(violations.length, 3);
  // con la rodilla doblada, la rodilla queda por DELANTE (x mayor) de la línea cadera→tobillo
  const sk = pose(body, { R: { hip: 40, knee: 80 } }), j = sk.joints;
  assert.ok(j.knee.R.x > (j.hip.R.x + j.ankle.R.x) / 2, "rodilla adelante");
  // con el codo doblado, la muñeca va hacia delante (+x) respecto al codo
  const sk2 = pose(body, { R: { shoulder: 0, elbow: 90 } });
  assert.ok(sk2.joints.wrist.R.x > sk2.joints.elbow.R.x + body.fore * 0.8, "antebrazo hacia delante");
});

test("IK de dos huesos: alcanza lo alcanzable, avisa lo inalcanzable y respeta la flexión", () => {
  const sk = pose(body, {}), sh = sk.joints.shoulder.R;
  const r = solveLimb(body, sk.pose, "R", "brazo", [sh.x + 60, sh.y + 40]);
  assert.ok(r.reached, `error ${r.error}`);
  assert.ok(r.pose.R.elbow >= 0 && r.pose.R.elbow <= LIMITS.elbow[1]);
  const far = solveLimb(body, sk.pose, "R", "brazo", [sh.x + 999, sh.y]);
  assert.equal(far.reached, false);
  const hip = sk.joints.hip.R, leg = solveLimb(body, sk.pose, "R", "pierna", [hip.x + 30, hip.y + body.thigh + body.shin - 40]);
  assert.ok(leg.reached && leg.pose.R.knee > 0, "rodilla doblada hacia atrás");
});

test("contactos: de pie y caminando los pies tocan el suelo; sentado la pelvis va al asiento; arrodillado la rodilla al suelo", () => {
  for (const [name, p] of [["de_pie", POSES.de_pie()], ["caminar", POSES.caminar({ phase: 0.2 })], ["arrodillado", POSES.arrodillado()], ["sentado", POSES.sentado({ seatY: -110 })], ["tumbado", POSES.tumbado({ bedY: -70 })]]) {
    const sk = solveContacts(body, pose(body, p));
    const bad = contactReport(sk).filter((c) => !c.ok && !c.at);
    assert.deepEqual(bad, [], `${name}: ${JSON.stringify(bad)}`);
  }
  const sit = solveContacts(body, pose(body, POSES.sentado({ seatY: -110 })));
  assert.ok(Math.abs(sit.joints.pelvis.y + 110) < 0.5);
});

test("manos a objetos (sostener, trepar, sostener a otra persona) por IK", () => {
  for (const [name, p] of [["alcanzar", POSES.alcanzar({ to: [50, -150] })], ["trepar", POSES.trepar()], ["sostener_persona", POSES.sostener_persona()]]) {
    const sk = solveContacts(body, pose(body, p));
    const hands = contactReport(sk).filter((c) => c.at && c.point === "wrist");
    for (const h of hands) assert.ok(h.err < 12, `${name}: mano ${h.side} a ${h.err} px`);
  }
});

test("contornos orgánicos y ropa separada: trazados válidos con orden de profundidad", () => {
  const sk = solveContacts(body, pose(body, POSES.brazos_cruzados()));
  const parts = [...bodyParts(body, sk), ...garment("habito", body, sk), ...garment("velo", body, sk), ...garment("capa", body, sk)];
  for (const p of parts) assert.match(p.d, /^M-?[\d.]+,-?[\d.]+ /);
  const torso = parts.find((p) => p.name === "torso"), capa = parts.find((p) => p.name === "capa"), brazos = parts.filter((p) => p.name === "antebrazo");
  assert.ok(capa.depth < torso.depth, "la capa va detrás del cuerpo");
  assert.ok(brazos.every((b) => b.depth > torso.depth), "brazos cruzados delante del torso");
  assert.ok(parts.some((p) => p.layer === "ropa") && parts.some((p) => p.layer === "cuerpo"));
});

test("transiciones de pose: mixPose y keyframes (preparación → ejecución → recuperación) no saltan", () => {
  const a = POSES.de_pie(), b = POSES.arrodillado(), c = POSES.de_pie();
  let prev = null;
  for (let u = 0; u <= 1.0001; u += 0.02) {
    const sk = pose(body, keyframes(a, b, c, u));
    if (prev) assert.ok(len(sk.joints.knee.R, prev.joints.knee.R) < body.thigh * 0.4, `salto en u=${u.toFixed(2)}`);
    prev = sk;
  }
  assert.equal(pose(body, mixPose(a, b, 0.5)).violations.length, 0);
});

test("validate: avisa de límites forzados", () => {
  const sk = pose(body, { R: { knee: -40 } });
  assert.ok(validate(sk).some((x) => /knee R/.test(x)));
});

// ── Regresiones de películas reales ─────────────────────────────────────────────────────────────────────────────────
const rec = (id, scene, t, sk, extra = {}) => { record({ id, scene, t, sk, x: 500, y: 1500, scale: 1, facing: 1, ...extra }); return anatomiaDump().at(-1); };

test("regresión «La monja de la llave» esc. 11: una cabeza suelta (sin cuerpo unido) se rechaza", () => {
  const ok = rec("rui", 11, 47.0, solveContacts(body, pose(body, POSES.de_pie())));
  const bad = structuredClone(ok); bad.t = 47.2; bad.joints.head = [bad.joints.head[0] + 160, bad.joints.head[1] + 300];
  const issues = checkRecorded([ok, structuredClone(ok), bad]);
  assert.ok(issues.some((x) => /neck→head/.test(x)), issues.join("\n"));
});

test("regresión: rodilla invertida y pie flotando se rechazan", () => {
  const sk = solveContacts(body, pose(body, POSES.de_pie()));
  const fr = rec("stanislas", 3, 10, sk);
  const inv = structuredClone(fr); inv.t = 10.5;
  const [hx, hy] = inv.joints["hip.R"], [ax, ay] = inv.joints["ankle.R"]; inv.joints["knee.R"] = [(hx + ax) / 2 - 30, (hy + ay) / 2];
  const flo = structuredClone(fr); flo.t = 11; flo.contacts = [{ point: "toe", side: "R", to: "suelo", err: 40, ok: false }];
  const issues = checkRecorded([fr, inv, flo]);
  assert.ok(issues.some((x) => /rodilla R está doblada al revés/.test(x)), issues.join("\n"));
  assert.ok(issues.some((x) => /flota o atraviesa/.test(x)), issues.join("\n"));
});

test("regresión «Duendes»/«Calaveras»: proporciones que cambian entre planos y cuerpos encimados se rechazan; un abrazo permitido no", () => {
  const sk = solveContacts(body, pose(body, POSES.de_pie()));
  const a = rec("violante", 8, 35, sk), b = rec("rui", 8, 35, sk, { x: 505 });
  const grown = structuredClone(a); grown.t = 36; for (const k of ["shoulder.R", "elbow.R"]) grown.joints[k] = grown.joints[k].map((v) => v);
  grown.joints["elbow.R"] = [grown.joints["shoulder.R"][0], grown.joints["shoulder.R"][1] + body.upper * 1.4];
  const issues = checkRecorded([a, structuredClone(a), grown, b]);
  assert.ok(issues.some((x) => /se atraviesan/.test(x)), issues.join("\n"));
  assert.ok(issues.some((x) => /shoulder\.R→elbow\.R mide/.test(x)), issues.join("\n"));
  assert.ok(!checkRecorded([a, b], { allowTouch: [["violante", "rui"]] }).some((x) => /se atraviesan/.test(x)));
});
