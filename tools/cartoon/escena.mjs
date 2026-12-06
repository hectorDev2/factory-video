#!/usr/bin/env node
// Ejecutor de ESCENAS: la dirección de una película es DATOS (personajes, objetos, acciones con tiempos); el motor la dibuja.
//
//   node tools/cartoon/escena.mjs <escena.json> [--out carpeta] [--fps 30]     → escribe f000.svg… + informe.json
//
// Formato (ver tools/cartoon/escenas/oficina.json):
//   { "meta": { "w": 1920, "h": 1080, "suelo": 900, "fondo": "#f6f3ec" },
//     "personajes": [ { "id": "ana", "ficha": "programador", "x": 200, "alto": 520 } ],      // ficha = tools/cartoon/characters/<ficha>.json
//     "objetos":    [ { "id": "silla", "tipo": "silla", "x": 1100 }, { "id": "mesa", "tipo": "escritorio", "junto": "silla" } ],
//     "acciones":   [ { "quien": "ana", "tipo": "caminar", "hasta": "silla", "desde_t": 0, "hasta_t": 3 },
//                     { "quien": "ana", "tipo": "sentarse", "en": "silla", "desde_t": 3, "hasta_t": 4.2 },
//                     { "quien": "ana", "tipo": "teclear", "en": "mesa", "desde_t": 4.2, "hasta_t": 7 } ] }
// Acciones: esperar · caminar (hasta: objeto | x px) · sentarse (en: silla) · teclear (en: escritorio, tras sentarse).
// Todo lo que el motor ya sabe comprobar (anatomía, apoyos, contacto de las manos) se mide en cada fotograma: `verificar`.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const C = await import(path.join(HERE, "cartoon.js"));
const A = await import(path.join(HERE, "..", "anatomy.js"));
const F = await import(path.join(HERE, "figure.js"));

export const TIPOS_ACCION = ["esperar", "caminar", "sentarse", "teclear"];
export const TIPOS_OBJETO = ["silla", "escritorio"];
const ease = (k) => k * k * (3 - 2 * k), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function cargarFicha(id) {
  const file = path.join(HERE, "characters", `${id}.json`);
  if (!fs.existsSync(file)) throw new Error(`ficha desconocida: ${id}`);
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

/** Revisa la descripción ANTES de dibujar: referencias, tipos, tiempos y orden de las acciones. → lista de problemas. */
export function validarEscena(spec) {
  const p = [], chars = new Map((spec.personajes ?? []).map((c) => [c.id, c])), objs = new Map((spec.objetos ?? []).map((o) => [o.id, o]));
  if (!chars.size) p.push("la escena no tiene personajes");
  for (const c of chars.values()) { try { cargarFicha(c.ficha); } catch (e) { p.push(`${c.id}: ${e.message}`); } if (!(c.alto > 0)) p.push(`${c.id}: falta «alto» en px`); }
  for (const o of objs.values()) {
    if (!TIPOS_OBJETO.includes(o.tipo)) p.push(`objeto ${o.id}: tipo «${o.tipo}» desconocido (${TIPOS_OBJETO.join(", ")})`);
    if (o.tipo === "silla" && !Number.isFinite(o.x)) p.push(`objeto ${o.id}: la silla necesita «x»`);
    if (o.junto && objs.get(o.junto)?.tipo !== "silla") p.push(`objeto ${o.id}: «junto» debe nombrar una silla`);
    if (o.tipo === "escritorio" && !o.junto) p.push(`objeto ${o.id}: el escritorio necesita «junto» (la silla donde se sienta quien lo usa)`);
  }
  const porQuien = new Map();
  for (const a of spec.acciones ?? []) {
    if (!TIPOS_ACCION.includes(a.tipo)) p.push(`acción «${a.tipo}» desconocida (${TIPOS_ACCION.join(", ")})`);
    if (!chars.has(a.quien)) { p.push(`acción ${a.tipo}: «${a.quien}» no es un personaje`); continue; }
    if (!(a.hasta_t > a.desde_t) || !(a.desde_t >= 0)) p.push(`${a.quien} ${a.tipo}: tiempos inválidos (${a.desde_t}..${a.hasta_t})`);
    if (a.tipo === "caminar" && typeof a.hasta === "string" && !objs.has(a.hasta)) p.push(`${a.quien} caminar: destino «${a.hasta}» no existe`);
    if ((a.tipo === "sentarse" || a.tipo === "teclear") && !objs.has(a.en)) p.push(`${a.quien} ${a.tipo}: «${a.en}» no existe`);
    (porQuien.get(a.quien) ?? porQuien.set(a.quien, []).get(a.quien)).push(a);
  }
  for (const [q, list] of porQuien) {
    list.sort((x, y) => x.desde_t - y.desde_t);
    list.forEach((a, i) => {
      if (i && a.desde_t < list[i - 1].hasta_t - 1e-6) p.push(`${q}: «${list[i - 1].tipo}» y «${a.tipo}» se solapan en el tiempo`);
      if (a.tipo === "teclear" && !list.slice(0, i).some((b) => b.tipo === "sentarse")) p.push(`${q}: teclear sin sentarse antes`);
      if (a.tipo === "caminar" && list.slice(0, i).some((b) => b.tipo === "sentarse")) p.push(`${q}: caminar estando sentado (no hay acción de levantarse todavía)`);
    });
  }
  return p;
}

/** Prepara el reparto: escalas, sillas, escritorio y teclado resueltos UNA vez; devuelve frame(t) → { shapes, checks }. */
export function crearEscena(spec) {
  const bad = validarEscena(spec); if (bad.length) throw new Error("escena inválida:\n - " + bad.join("\n - "));
  const meta = { w: 1920, h: 1080, suelo: 900, fondo: "#f6f3ec", ...(spec.meta ?? {}) }, floor = meta.suelo;
  const objs = new Map(spec.objetos.map((o) => [o.id, o]));
  const actors = new Map();
  for (const c of spec.personajes) {
    const ch = C.makeCharacter(cargarFicha(c.ficha)), sc = c.alto / ch.body.height, Bt = A.bodyInView(ch.body, "tres");
    actors.set(c.id, { id: c.id, ch, sc, Bt, x0: c.x ?? 0, acts: spec.acciones.filter((a) => a.quien === c.id).sort((a, b) => a.desde_t - b.desde_t), seatY: -C.propScaleFor(ch, "silla", 1) * 190 });
  }
  // sillas: la pelvis sentada cae sobre la silla → de ahí sale el punto donde el personaje se queda de pie
  for (const a of actors.values()) {
    a.sitU1 = A.pose(a.Bt, { ...F.sentarse(a.Bt, 1, { seatY: a.seatY }), view: "tres" });
    a.pelvisDX = a.sitU1.joints.pelvis.x * a.sc;
  }
  const standX = (a, silla) => silla.x - a.pelvisDX;
  // caminar: cuántos ciclos enteros y qué zancada hacen falta para llegar EXACTO (el pie apoyado no patina)
  const plan = new Map();
  for (const a of actors.values()) {
    let x = a.x0;
    for (const ac of a.acts) {
      if (ac.tipo === "caminar") {
        const dest = typeof ac.hasta === "string" ? standX(a, objs.get(ac.hasta)) : ac.hasta, dist = dest - x, ref = F.caminar(a.Bt, 0, {}).avance * a.sc, N = Math.max(1, Math.round(Math.abs(dist) / ref));
        plan.set(ac, { x0: x, x1: dest, N, zancada: Math.abs(dist) / (N * ref) }); x = dest;
      }
      if (ac.tipo === "sentarse") plan.set(ac, { x: x, silla: objs.get(ac.en) });
    }
  }
  // escritorio y teclado: resueltos una vez desde la postura final de teclear (como en el Lab)
  const desks = new Map();
  for (const o of objs.values()) {
    if (o.tipo !== "escritorio") continue;
    const sentarse = spec.acciones.find((a) => a.tipo === "sentarse" && a.en === o.junto), a = actors.get(sentarse?.quien);
    if (!a) continue;
    const silla = objs.get(o.junto), x = standX(a, silla), place = { x, y: floor, scale: a.sc, facing: 1 }, W = (q) => ({ x: x + q.x * a.sc, y: floor + q.y * a.sc });
    const typing = (amount) => a.ch.pose(C.postura(A.POSES.sentado({ seatY: a.seatY }), { actividad: "teclear", amount }));
    const sk = typing(1), u = a.ch.body.rFore[1] * 2 * a.sc * C.HAND_K, top = floor + C.deskTopFor(sk) * a.sc, s = (floor - top) / 300, w = 520 * s, sd = u * 2.6;
    const knee = W(sk.joints.knee.R), deskX = knee.x - u * 1.8 + w / 2, sh = W(sk.joints.shoulder.R), wristX = sh.x + (a.ch.body.upper * 0.3 + a.ch.body.fore * 0.92) * a.sc;
    const L = 2.7, rec = C.PERSPECTIVA.recede, an = Math.hypot(rec.x, rec.y), o2 = { x: wristX + 0.5 * u - (rec.x / an) * u * L * 0.47 * 0.55, y: top - sd * 0.06 };
    let kb;
    for (let it = 0; it < 10; it++) {   // si una mano no llega, se ACERCA el teclado (nunca se estira el brazo)
      kb = C.keyboard3q({ o: o2, u, fc: 1, a: rec, L, D: 1.15, ink: a.ch.ink, lw: a.ch.lw * a.sc * 0.7, depth: 0.2 });
      const hs = [["R", 0.26], ["L", 0.7]].map(([side, sp]) => C.holdReach(a.ch, sk, side, "teclado", { kb, s: sp }, place, { t: 0.12, phase: side === "L" ? 0.5 : 0 }));
      const worst = Math.max(...hs.map((r) => (r.ok ? 0 : r.error))); if (!worst) break; o2.x -= worst * 0.7;
    }
    desks.set(o.id, { o: o2, u, kb, deskX, s, sd, place, typing, silla });
  }

  const sitPose = (a, u) => A.pose(a.Bt, { ...F.sentarse(a.Bt, u, { seatY: a.seatY }), view: "tres" });
  /** Estado de un personaje en el instante t: { sk, x, hands, nota } */
  const estado = (a, t) => {
    let prev = null, x = a.x0, sk = A.pose(a.Bt, { ...A.POSES.de_pie(), view: "tres" }), hands = {}, nota = "espera";
    for (const ac of a.acts) {
      if (t < ac.desde_t) break;
      const pl = plan.get(ac), k = clamp((t - ac.desde_t) / (ac.hasta_t - ac.desde_t), 0, 1), done = t >= ac.hasta_t;
      if (ac.tipo === "caminar") {
        const u = pl.N * k, p = F.caminar(a.Bt, u, { zancada: pl.zancada }), dir = Math.sign(pl.x1 - pl.x0) || 1;
        x = pl.x0 + dir * u * p.avance * a.sc; nota = done ? "llegó" : "camina";
        sk = A.pose(a.Bt, { ...C.postura(p, { t }), view: "tres" }); a.dir = dir;
        if (done) { x = pl.x1; sk = A.pose(a.Bt, { ...A.POSES.de_pie(), view: "tres" }); }   // al llegar se endereza (los pies se reúnen)
      } else if (ac.tipo === "sentarse") {
        x = pl.x; nota = done ? "sentado" : "se sienta"; sk = sitPose(a, ease(k));
        // si después va a teclear, el torso empieza a inclinarse hacia la mesa en el último tramo (sin saltos al empezar a teclear)
        const sig = a.acts.find((q) => q.tipo === "teclear" && q.desde_t >= ac.hasta_t - 1e-6), d = sig && desks.get(sig.en);
        if (d && k > 0.7) sk = a.ch.pose(A.mixPose(sitPose(a, ease(k)).pose, d.typing(1).pose, ease((k - 0.7) / 0.3)));
      } else if (ac.tipo === "teclear") {
        const d = desks.get(ac.en); x = d.place.x; nota = "teclea"; a.holds = null;
        const holds = [], base = d.typing(1); let skH = base;
        for (const [side, sp] of [["R", 0.26], ["L", 0.7]]) { const r = C.holdReach(a.ch, skH, side, "teclado", { kb: d.kb, s: sp }, d.place, { t: t - ac.desde_t, phase: side === "L" ? 0.5 : 0 }); skH = r.sk; hands[side] = { hold: r.hold }; holds.push([side, r]); }
        const mix = ease(clamp((t - ac.desde_t) / 0.45, 0, 1));
        if (mix < 1) { sk = a.ch.pose(A.mixPose(base.pose, skH.pose, mix)); hands = {}; }   // los brazos suben a las teclas antes de apoyar las manos
        else { sk = skH; a.holds = holds; }
      }
      prev = ac;
    }
    return { sk, x, hands, nota, acc: prev };
  };

  const frame = (t) => {
    const shapes = [{ d: `M0,0 H${meta.w} V${meta.h} H0 Z`, fill: meta.fondo, depth: -70 }, { d: `M0,${floor} H${meta.w}`, stroke: "#1c1730", lw: 4, depth: -9 },
      { d: `M0,${floor} H${meta.w} V${meta.h} H0 Z`, fill: "#e6dfd0", depth: -60 }], checks = [];
    for (const o of objs.values()) {
      if (o.tipo === "silla") { const a = [...actors.values()].find((q) => q.acts.some((ac) => ac.tipo === "sentarse" && ac.en === o.id)) ?? [...actors.values()][0]; shapes.push(...C.prop("silla", { x: o.x, floorY: floor, s: C.propScaleFor(a.ch, "silla", a.sc), color: "#3a4f9a", depth: -1 }).shapes); }
      if (o.tipo === "escritorio" && desks.has(o.id)) { const d = desks.get(o.id); shapes.push(...C.prop("escritorio", { x: d.deskX, floorY: floor, s: d.s, color: "#c98b5a", depth: -0.5, surface: d.sd }).shapes, ...d.kb.shapes); }
    }
    for (const a of actors.values()) {
      const e = estado(a, t), place = { x: e.x, y: floor, scale: a.sc, facing: 1 };
      shapes.push(...C.drawCharacter(a.ch, e.sk, { ...place, view: "tres", expression: "neutral", hands: e.hands, look: e.acc?.tipo === "teclear" ? [0.4, 0.3] : [0.2, 0], contorno: true }));
      const iss = C.figureIssues(e.sk, { allow: { objeto: true } }); if (iss.length) checks.push(`${a.id} t=${t.toFixed(2)} ${e.nota}: ${iss.join("; ")}`);
      if (e.acc?.tipo === "teclear" && a.holds) for (const [side, r] of a.holds) if (!r.ok) checks.push(`${a.id} t=${t.toFixed(2)}: la mano ${side} queda a ${Math.round(r.error)} px de las teclas`);
      if (e.nota === "sentado" || e.nota === "teclea") { const j = e.sk.joints; if (Math.abs(j.pelvis.y - a.seatY) > a.Bt.rHip * 1.1) checks.push(`${a.id} t=${t.toFixed(2)}: la cadera no apoya en el asiento`); }
    }
    return { shapes, checks };
  };
  const dur = Math.max(...spec.acciones.map((a) => a.hasta_t));
  return { meta, duracion: dur, frame, plan, actors };
}

/** Recorre toda la escena a `fps` y reúne cada fallo medido. → { ok, problemas, fotogramas } */
export function verificar(spec, fps = 15) {
  const sc = crearEscena(spec), problemas = new Set(); let n = 0;
  for (let t = 0; t <= sc.duracion + 1e-9; t += 1 / fps, n++) for (const c of sc.frame(t).checks) problemas.add(c);
  return { ok: problemas.size === 0, problemas: [...problemas], fotogramas: n, duracion: sc.duracion };
}

// ─── CLI ────────────────────────────────────────────────────────────────────────────────────────────────────────────
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [file, ...rest] = process.argv.slice(2), opt = (k, d) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : d; };
  if (!file) { console.error("uso: node tools/cartoon/escena.mjs escena.json [--out carpeta] [--fps 30]"); process.exit(2); }
  const spec = JSON.parse(fs.readFileSync(file, "utf8")), out = path.resolve(opt("--out", path.join(path.dirname(file), "salida"))), fps = Number(opt("--fps", 30));
  const bad = validarEscena(spec); if (bad.length) { console.error("❌ escena inválida:\n - " + bad.join("\n - ")); process.exit(1); }
  const sc = crearEscena(spec); fs.mkdirSync(out, { recursive: true });
  const total = Math.ceil(sc.duracion * fps) + 1, problemas = new Set();
  for (let i = 0; i < total; i++) { const { shapes, checks } = sc.frame(i / fps); checks.forEach((c) => problemas.add(c)); fs.writeFileSync(path.join(out, `f${String(i).padStart(4, "0")}.svg`), C.toSVG(shapes, { w: sc.meta.w, h: sc.meta.h, bg: sc.meta.fondo })); }
  fs.writeFileSync(path.join(out, "informe.json"), JSON.stringify({ escena: path.basename(file), fotogramas: total, fps, duracion: sc.duracion, aprobado: problemas.size === 0, problemas: [...problemas] }, null, 1));
  console.log(problemas.size ? `❌ ${problemas.size} problemas:\n - ${[...problemas].slice(0, 12).join("\n - ")}` : `✅ ${total} fotogramas sin problemas → ${out}`);
  process.exit(problemas.size ? 1 : 0);
}
