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
const LIB = await import(path.join(HERE, "biblioteca", "index.mjs"));
const FUENTE = await import(path.join(HERE, "biblioteca", "fuente.mjs"));
const VEST = await import(path.join(HERE, "biblioteca", "vestuario.mjs"));
const OBJ = await import(path.join(HERE, "objetos.mjs"));
const DEC = await import(path.join(HERE, "decorados.mjs"));
const { capaClima } = await import(path.join(HERE, "clima.mjs"));

export const TIPOS_ACCION = ["esperar", "caminar", "sentarse", "teclear"];
export const TIPOS_OBJETO = ["silla", "escritorio", ...OBJ.TIPOS_PIEZA];
const VISTAS = ["frente", "tres", "perfil"];
const ANGULOS_POSE = ["shoulder", "elbow", "wrist", "hip", "knee", "ankle"];
const ease = (k) => k * k * (3 - 2 * k), clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const cargarFicha = (id) => FUENTE.ficha(id);   // la biblioteca: copia de la base de datos o, sin ella, las semillas del repo

/** Revisa la descripción ANTES de dibujar: referencias, tipos, tiempos y orden de las acciones. → lista de problemas. */
export function validarEscena(spec) {
  const p = [], chars = new Map((spec.personajes ?? []).map((c) => [c.id, c])), objs = new Map((spec.objetos ?? []).map((o) => [o.id, o]));
  if (!chars.size) p.push("la escena no tiene personajes");
  const climaId = typeof spec.clima === "string" ? spec.clima : spec.clima?.id;
  if (climaId && !FUENTE.climas()[climaId]) p.push(`clima «${climaId}» desconocido (${Object.keys(FUENTE.climas()).join(", ")})`);
  if (spec.escenario) { const e = FUENTE.escenarios()[spec.escenario.id]; if (!e) p.push(`escenario «${spec.escenario.id}» desconocido (${Object.keys(FUENTE.escenarios()).join(", ")})`); else if (spec.escenario.variante && !e.variantes?.[spec.escenario.variante]) p.push(`escenario «${spec.escenario.id}» no tiene la variante «${spec.escenario.variante}» (hay: ${Object.keys(e.variantes ?? {}).join(", ")})`); }
  for (const c of chars.values()) {
    try { const f = cargarFicha(c.ficha); if (c.vestuario && c.vestuario !== "auto") VEST.vestir(f, c.vestuario); } catch (e) { p.push(`${c.id}: ${e.message}`); }
    if (!(c.alto > 0)) p.push(`${c.id}: falta «alto» en px`);
    if (c.pies !== undefined && !Number.isFinite(c.pies)) p.push(`${c.id}: «pies» debe ser un número (y de los pies en px)`);
    if (c.mira && !["izquierda", "derecha"].includes(c.mira)) p.push(`${c.id}: «mira» debe ser izquierda o derecha`);
    for (const k of ["view", "headView"]) if (c[k] !== undefined && !VISTAS.includes(c[k])) p.push(`${c.id}: vista «${c[k]}» desconocida (usa: ${VISTAS.join(", ")})`);
    if (c.look !== undefined && (!Array.isArray(c.look) || c.look.length !== 2 || c.look.some((v) => !Number.isFinite(v) || v < -1 || v > 1))) p.push(`${c.id}: «look» debe ser [x, y] con valores entre -1 y 1`);
    if (c.vello !== undefined && c.vello !== null && !C.VELLOS.includes(c.vello.tipo)) p.push(`${c.id}: vello facial «${c.vello.tipo}» desconocido`);
    for (const [side, hand] of Object.entries(c.hands ?? {})) if (!["L", "R"].includes(side) || !C.HAND_POSES.includes(hand)) p.push(`${c.id}: mano «${side}:${hand}» no válida`);
    for (const [side, angles] of Object.entries(c.pose ?? {})) {
      if (!["L", "R"].includes(side) || !angles || typeof angles !== "object") { p.push(`${c.id}: pose «${side}» debe ser un brazo/pierna L o R`); continue; }
      for (const [key, value] of Object.entries(angles)) if (!ANGULOS_POSE.includes(key) || !Number.isFinite(value)) p.push(`${c.id}: ángulo de pose «${side}.${key}» inválido`);
    }
    for (const l of c.lleva ?? []) { if (!OBJ.TIPOS_MANO.includes(l.objeto)) p.push(`${c.id}: no puede llevar «${l.objeto}» (hay: ${OBJ.TIPOS_MANO.join(", ")})`); else { try { LIB.resolver(l.objeto, l.variante ?? "base", l.ajustes); } catch (e) { p.push(`${c.id}: ${e.message}`); } } if (l.mano && !["R", "L"].includes(l.mano)) p.push(`${c.id}: «mano» debe ser R o L`); }
  }
  for (const o of objs.values()) {
    if (!TIPOS_OBJETO.includes(o.tipo)) p.push(`objeto ${o.id}: tipo «${o.tipo}» desconocido (${TIPOS_OBJETO.join(", ")})`);
    if (TIPOS_OBJETO.includes(o.tipo)) { try { LIB.resolver(o.tipo, o.variante ?? "base", o.ajustes); } catch (e) { p.push(`objeto ${o.id}: ${e.message}`); } }
    if (OBJ.TIPOS_PIEZA.includes(o.tipo) && !Number.isFinite(o.x)) p.push(`objeto ${o.id}: la pieza necesita «x»`);
    if (o.tipo === "silla" && !Number.isFinite(o.x)) p.push(`objeto ${o.id}: la silla necesita «x»`);
    if (o.junto && objs.get(o.junto)?.tipo !== "silla") p.push(`objeto ${o.id}: «junto» debe nombrar una silla`);
    if (o.tipo === "escritorio" && !o.junto) p.push(`objeto ${o.id}: el escritorio necesita «junto» (la silla donde se sienta quien lo usa)`);
  }
  const porQuien = new Map();
  for (const sub of spec.subtitulos ?? []) if (typeof sub.texto !== "string" || !sub.texto || !(sub.hasta_t > sub.desde_t) || !(sub.desde_t >= 0)) p.push(`subtítulo inválido: ${JSON.stringify(sub).slice(0, 60)}`);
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
  const meta = { w: 1920, h: 1080, suelo: 900, fondo: "#f6f3ec", ...(spec.meta ?? {}) }, floor = meta.suelo, climaId = typeof spec.clima === "string" ? spec.clima : spec.clima?.id, clima = climaId ? FUENTE.climas()[climaId] : null;
  const decorado = spec.escenario ? (() => { const e = FUENTE.escenarios()[spec.escenario.id], v = { ...e, ...(e.variantes?.[spec.escenario.variante] ?? {}) }, pal = C.PALETTES[v.paleta ?? "atardecer"]; if (v.constructor === "decorado") return DEC.decorado(v.tipo, { W: meta.w, H: meta.h, floorY: floor, hora: v.hora ?? "dia" });
      return v.constructor === "street" ? C.street({ W: meta.w, H: meta.h, floorY: floor, palette: pal }) : C.room({ W: meta.w, H: meta.h, floorY: floor, palette: pal, tipo: v.tipo, window: v.ventana !== false, door: v.puerta !== false }); })() : null;
  const objs = new Map(spec.objetos.map((o) => [o.id, o]));
  const actors = new Map();
  for (const c of spec.personajes) {
    const base = cargarFicha(c.ficha), vest = c.vestuario === "auto" ? VEST.vestuarioPara(base, climaId) : (c.vestuario ?? "base"), vf = VEST.vestir(base, vest);
    const faceSpec = { ...vf, ...(c.vello !== undefined ? { vello: c.vello } : {}), ...(c.rostro ? { rostro: { ...(vf.rostro ?? {}), ...c.rostro } } : {}) };
    const ch = C.makeCharacter(faceSpec), sc = c.alto / ch.body.height, Bt = A.bodyInView(ch.body, c.view ?? "tres");
    actors.set(c.id, { id: c.id, ch, sc, Bt, fy: c.pies ?? floor, x0: c.x ?? 0, mira: c.mira === "izquierda" ? -1 : 1,
      view: c.view ?? "tres", headView: c.headView ?? c.view ?? "tres", look: c.look ?? [0.2, 0], pose: c.pose ?? {}, hands: c.hands ?? {}, expression: c.expression ?? "neutral",
      lleva: c.lleva ?? [], acts: spec.acciones.filter((a) => a.quien === c.id).sort((a, b) => a.desde_t - b.desde_t), seatY: -C.propScaleFor(ch, "silla", 1) * 190 });
  }
  const usaPlanos = (spec.personajes ?? []).some((c) => c.pies !== undefined);   // «pies» = y de los pies: da planos de profundidad
  [...actors.values()].sort((p, q) => p.fy - q.fy).forEach((q, i) => { q.rank = i; });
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
  const desks = new Map(), estaticos = [];
  for (const o of objs.values()) {
    if (o.tipo !== "escritorio") continue;
    const sentarse = spec.acciones.find((a) => a.tipo === "sentarse" && a.en === o.junto), a = actors.get(sentarse?.quien);
    if (!a) continue;
    const silla = objs.get(o.junto), x = silla.x, place = { x, y: floor, scale: a.sc, facing: 1 }, W = (q) => ({ x: x + q.x * a.sc, y: floor + q.y * a.sc });
    const typing = (amount) => { const p = C.postura(A.POSES.sentado({ seatY: a.seatY }), { actividad: "teclear", amount });
      p.L = { ...p.L, hip: p.L.hip - 6, knee: p.L.knee + 18, ankle: (p.L.ankle ?? 0) - 20 };   // el pie lejano retrasado: los dos zapatos se distinguen (≈2 largos de pie)
      return a.ch.pose(p); };
    const sk = typing(1), u = a.ch.body.rFore[1] * 2 * a.sc * C.HAND_K, top = floor + C.deskTopFor(sk) * a.sc, s = (floor - top) / 300, w = 520 * s, sd = u * 2.4;
    const knee = W(sk.joints.knee.R), deskX = knee.x - u * 1.8 + w / 2, sh = W(sk.joints.shoulder.R), wristX = sh.x + (a.ch.body.upper * 0.3 + a.ch.body.fore * 0.92) * a.sc;
    const L = 2.4, rec = C.PERSPECTIVA.recede, an = Math.hypot(rec.x, rec.y), o2 = { x: wristX + 0.5 * u - (rec.x / an) * u * L * 0.47 * 0.55, y: top - sd * 0.12 };
    let kb;
    for (let it = 0; it < 10; it++) {   // si una mano no llega, se ACERCA el teclado (nunca se estira el brazo)
      kb = C.keyboard3q({ o: o2, u, fc: 1, a: rec, L, D: 1.15, ink: a.ch.ink, lw: a.ch.lw * a.sc * 0.7, depth: 0.2 });
      const hs = [["R", 0.26], ["L", 0.7]].map(([side, sp]) => C.holdReach(a.ch, sk, side, "teclado", { kb, s: sp }, place, { t: 0.12, phase: side === "L" ? 0.5 : 0 }));
      const worst = Math.max(...hs.map((r) => (r.ok ? 0 : r.error))); if (!worst) break; o2.x -= worst * 0.7;
    }
    // el teclado ENTERO sobre la tapa (con un margen), no colgando del borde: se mide contra el paralelogramo de la mesa
    const skew = sd * (C.PERSPECTIVA.recede.x / -C.PERSPECTIVA.recede.y), xL = deskX - w / 2, xR = deskX + w / 2, m = u * 0.12;
    for (const [nombre, q] of [["esquina cercana", kb.at(0, 0)], ["esquina izquierda lejana", kb.at(1, 0)], ["esquina derecha cercana", kb.at(0, 1)], ["esquina lejana", kb.at(1, 1)]]) {
      const k = (top - q.y) / sd, x0 = xL + skew * k, x1 = xR + skew * k;
      if (k < m / sd || k > 1 - m / sd || q.x < x0 + m || q.x > x1 - m) estaticos.push(`${o.id}: el teclado (${nombre}) no queda sobre la tapa con margen (${Math.round(q.x)},${Math.round(q.y)})`);
    }
    desks.set(o.id, { o: o2, u, kb, deskX, s, sd, skew, top, w, place, typing, silla });
  }

  const sitPose = (a, u) => A.pose(a.Bt, { ...F.sentarse(a.Bt, u, { seatY: a.seatY }), view: a.view });
  /** Estado de un personaje en el instante t: { sk, x, hands, nota } */
  const poseReposo = (a) => {
    const base = A.POSES.de_pie(), pose = { ...base, ...a.pose, L: { ...base.L, ...(a.pose.L ?? {}) }, R: { ...base.R, ...(a.pose.R ?? {}) } };
    return a.ch.pose(pose, { view: a.view });
  };
  const estado = (a, t) => {
    let prev = null, dirNow = a.mira, x = a.x0, sk = poseReposo(a), hands = {}, nota = "espera";
    for (const ac of a.acts) {
      if (t < ac.desde_t) break;
      const pl = plan.get(ac), k = clamp((t - ac.desde_t) / (ac.hasta_t - ac.desde_t), 0, 1), done = t >= ac.hasta_t;
      if (ac.tipo === "caminar") {
        const u = pl.N * k, p = F.caminar(a.Bt, u, { zancada: pl.zancada, view: a.view }), dir = Math.sign(pl.x1 - pl.x0) || 1;
        x = pl.x0 + dir * u * p.avance * a.sc; nota = done ? "llegó" : "camina";
        sk = A.pose(a.Bt, { ...C.postura(p, { t }), view: a.view }); dirNow = dir;
        if (done) { x = pl.x1; sk = poseReposo(a); }   // al llegar se endereza (los pies se reúnen)
      } else if (ac.tipo === "sentarse") {
        x = pl.x; nota = done ? "sentado" : "se sienta"; sk = sitPose(a, ease(k));
        // si después va a teclear, el torso empieza a inclinarse hacia la mesa en el último tramo (sin saltos al empezar a teclear)
        const sig = a.acts.find((q) => q.tipo === "teclear" && q.desde_t >= ac.hasta_t - 1e-6), d = sig && desks.get(sig.en);
        if (d && k > 0.7) { const m = ease((k - 0.7) / 0.3); sk = a.ch.pose(A.mixPose(sitPose(a, ease(k)).pose, d.typing(1).pose, m)); x = pl.x + m * (pl.silla.x - sk.joints.pelvis.x * a.sc - pl.x); }   // la pelvis sigue sobre el asiento
      } else if (ac.tipo === "teclear") {
        const d = desks.get(ac.en); x = d.silla.x; nota = "teclea"; a.holds = null;   // en la pose de teclear el origen es la pelvis: va sobre el centro del asiento
        const holds = [], base = d.typing(1); let skH = base;
        for (const [side, sp] of [["R", 0.26], ["L", 0.7]]) { const r = C.holdReach(a.ch, skH, side, "teclado", { kb: d.kb, s: sp }, d.place, { t: t - ac.desde_t, phase: side === "L" ? 0.5 : 0 }); skH = r.sk; hands[side] = { hold: r.hold }; holds.push([side, r]); }
        const mix = ease(clamp((t - ac.desde_t) / 0.45, 0, 1));
        if (mix < 1) { sk = a.ch.pose(A.mixPose(base.pose, skH.pose, mix)); hands = {}; }   // los brazos suben a las teclas antes de apoyar las manos
        else { sk = skH; a.holds = holds; }
      }
      prev = ac;
    }
    return { sk, x, hands, nota, acc: prev, facing: dirNow };
  };

  const frame = (t, opts = {}) => {
    const shapes = decorado ? [...decorado] : [{ d: `M0,0 H${meta.w} V${meta.h} H0 Z`, fill: meta.fondo, depth: -70 }, { d: `M0,${floor} H${meta.w}`, stroke: "#1c1730", lw: 4, depth: -9 },
      { d: `M0,${floor} H${meta.w} V${meta.h} H0 Z`, fill: "#e6dfd0", depth: -60 }], checks = [];
    if (clima) shapes.push(...capaClima(clima, { w: meta.w, h: meta.h, floorY: floor, t, seed: 3 }));
    const refH = Math.max(...[...actors.values()].map((q) => q.ch.body.height * q.sc));
    for (const o of objs.values()) {
      if (o.tipo === "silla") { const a = [...actors.values()].find((q) => q.acts.some((ac) => ac.tipo === "sentarse" && ac.en === o.id)) ?? [...actors.values()][0]; const r = LIB.resolver("silla", o.variante, o.ajustes); shapes.push(...C.prop("silla", { x: o.x, floorY: floor, s: C.propScaleFor(a.ch, "silla", a.sc), color: r.color, depth: -1 }).shapes); }
      if (OBJ.TIPOS_PIEZA.includes(o.tipo)) { const r = LIB.resolver(o.tipo, o.variante, o.ajustes); shapes.push(...OBJ.pieza(o.tipo, { x: o.x, floorY: floor, H: refH, color: r.color, t })); }
      if (o.tipo === "escritorio" && desks.has(o.id)) { const d = desks.get(o.id); const r = LIB.resolver("escritorio", o.variante, o.ajustes); shapes.push(...C.prop("escritorio", { x: d.deskX, floorY: floor, s: d.s, color: r.color, depth: -0.5, surface: d.sd, look: r.look }).shapes, ...d.kb.shapes); }
    }
    for (const a of actors.values()) {
      const e = estado(a, t), place = { x: e.x, y: a.fy, scale: a.sc, facing: e.facing }, i0 = shapes.length;
      const hl = { ...(e.hands ?? {}) }; for (const l of a.lleva) hl[l.mano ?? "R"] = "puno";
      for (const l of a.lleva) {   // objeto en la mano: se agarra por el centro de la mano, siguiendo el antebrazo
        const side = l.mano ?? "R", J = e.sk.joints, W = (q) => ({ x: place.x + q.x * a.sc * e.facing, y: place.y + q.y * a.sc }), w = W(J.wrist[side]), el = W(J.elbow[side]), dx = w.x - el.x, dy = w.y - el.y, n = Math.hypot(dx, dy) || 1, Hc = a.ch.body.height * a.sc, r = LIB.resolver(l.objeto, l.variante, l.ajustes);
        shapes.push(...OBJ.objetoMano(l.objeto, { gx: w.x + (dx / n) * Hc * 0.04, gy: w.y + (dy / n) * Hc * 0.04, H: Hc, ang: (dx / n) * 12 * e.facing, t, color: r.color }));
      }
      shapes.push(...C.drawCharacter(a.ch, e.sk, { ...place, view: a.view, headView: a.headView, expression: a.expression,
        hands: { ...a.hands, ...hl }, look: e.acc?.tipo === "teclear" ? [0.4, 0.3] : a.look, contorno: true }));
      const iss = C.figureIssues(e.sk, { allow: { objeto: true } }); if (iss.length) checks.push(`${a.id} t=${t.toFixed(2)} ${e.nota}: ${iss.join("; ")}`);
      if (e.acc?.tipo === "teclear" && a.holds) for (const [side, r] of a.holds) if (!r.ok) checks.push(`${a.id} t=${t.toFixed(2)}: la mano ${side} queda a ${Math.round(r.error)} px de las teclas`);
      if (e.nota === "sentado" || e.nota === "teclea") {
        const j = e.sk.joints, silla = objs.get(e.acc.en === undefined ? "" : e.acc.tipo === "teclear" ? desks.get(e.acc.en).silla.id : e.acc.en), s = C.propScaleFor(a.ch, "silla", a.sc), H = a.ch.body.height * a.sc;
        const seatTop = floor - 190 * s, face = silla.x - 80 * s, pel = { x: e.x + j.pelvis.x * a.sc, y: floor + j.pelvis.y * a.sc };
        const torso = shapes.filter((q) => q.part === "prenda" || q.part === "torso"), tb = C.shapesBBox(torso), feetY = [j.heel.L, j.heel.R, j.toe.L, j.toe.R].map((q) => Math.abs(q.y * a.sc));
        const c = { pelvisAsiento: Math.abs(pel.x - silla.x), caderaAltura: Math.abs(j.pelvis.y - a.seatY) * a.sc, espaldaRespaldo: tb[0] - face, pies: Math.min(feetY[0], feetY[2]) + Math.min(feetY[1], feetY[3]) };
        a.contactos = c;
        if (c.pelvisAsiento > 55 * s) checks.push(`${a.id} t=${t.toFixed(2)}: la pelvis no está sobre el centro del asiento (${Math.round(c.pelvisAsiento)} px)`);
        if (c.caderaAltura > a.Bt.rHip * 1.1 * a.sc) checks.push(`${a.id} t=${t.toFixed(2)}: la cadera no apoya en el asiento (${Math.round(c.caderaAltura)} px)`);
        if (c.espaldaRespaldo > H * 0.18 || c.espaldaRespaldo < -H * 0.12) checks.push(`${a.id} t=${t.toFixed(2)}: la espalda ${c.espaldaRespaldo > 0 ? "queda lejos del" : "atraviesa el"} respaldo (${Math.round(c.espaldaRespaldo)} px)`);
        if (c.pies > H * 0.05) checks.push(`${a.id} t=${t.toFixed(2)}: los pies no apoyan en el suelo (${Math.round(c.pies)} px)`);
        // sombra de contacto discreta entre el cuerpo y el asiento (refuerza el peso sin tapar la silueta)
        shapes.push({ d: C.ellipse(pel.x, seatTop - 1, a.Bt.rHip * a.sc * 1.05, a.Bt.rHip * a.sc * 0.2), fill: "#1b1030", alpha: 0.28, depth: -0.7, layer: "sombra" });
        if (opts.marcas) for (const d of desks.values()) {   // guías de perspectiva: todas las líneas de fondo (mesa, teclado) comparten la misma dirección
          const r = C.PERSPECTIVA.recede, n = Math.hypot(r.x, r.y), len = 420, g = (p0, col) => shapes.push({ d: `M${p0.x},${p0.y} l${(r.x / n) * len},${(r.y / n) * len}`, stroke: col, lw: 2.5, alpha: 0.85, depth: 997 });
          g({ x: d.deskX - d.w / 2, y: d.top }, "#e11d48"); g({ x: d.deskX + d.w / 2, y: d.top }, "#e11d48"); g(d.kb.at(0, 0), "#16a34a"); g(d.kb.at(0, 1), "#16a34a");
        }
        if (opts.marcas) for (const [pt, lab] of [[{ x: pel.x, y: seatTop }, "1 pelvis·asiento"], [{ x: face, y: pel.y - H * 0.12 }, "2 espalda·respaldo"], [{ x: e.x + (j.heel.R.x + j.toe.R.x) * a.sc / 2, y: floor }, "3 pies·suelo"]])
          shapes.push({ d: C.ellipse(pt.x, pt.y, 9, 9), fill: "#ffcc00", stroke: "#111", lw: 2, depth: 998 }, { text: lab, x: pt.x + 14, y: pt.y + (lab[0] === "3" ? 34 : lab[0] === "1" ? -18 : 0), size: 20, fill: "#111", weight: 700, align: "left", depth: 999 });
      }
      if (usaPlanos) {   // sombra de contacto (siempre hacia la derecha, como la de las casas) y orden por profundidad: el que está más cerca del espectador se dibuja delante
        const Hc = a.ch.body.height * a.sc;
        shapes.push({ d: C.ellipse(e.x + Hc * 0.07, a.fy + Hc * 0.006, Hc * 0.2, Hc * 0.032), fill: "#2b1d2e", alpha: 0.28, depth: -58.5 + a.fy / 1000, layer: "sombra" });
        for (let k = i0; k < shapes.length; k++) if (shapes[k].layer !== "sombra") shapes[k].depth = (shapes[k].depth ?? 0) + a.rank * 25;
      }
    }
    for (const sub of spec.subtitulos ?? []) if (t >= sub.desde_t && t < sub.hasta_t) {   // subtítulo: caja oscura con el texto, abajo y centrado
      const w = Math.min(meta.w - 120, 34 * 0.52 * sub.texto.length + 70);
      shapes.push({ d: C.rrect(meta.w / 2 - w / 2, meta.h - 112, w, 70, 16), fill: "#000", alpha: 0.62, depth: 1000 }, { text: sub.texto, x: meta.w / 2, y: meta.h - 77, size: 34, fill: "#fff", weight: 700, depth: 1001 });
    }
    return { shapes, checks };
  };
  const dur = Math.max(...spec.acciones.map((a) => a.hasta_t));
  return { meta, duracion: dur, frame, plan, actors, estaticos };
}

const tc = (t) => { const ms = Math.round(t * 1000), z = (n, l = 2) => String(n).padStart(l, "0"); return `${z(Math.floor(ms / 3600000))}:${z(Math.floor(ms / 60000) % 60)}:${z(Math.floor(ms / 1000) % 60)},${z(ms % 1000, 3)}`; };
/** Subtítulos de la escena en formato SRT (desplazados `offset` segundos, para unir varias escenas). */
export const srt = (spec, offset = 0, n0 = 0) => (spec.subtitulos ?? []).map((s, i) => `${n0 + i + 1}\n${tc(s.desde_t + offset)} --> ${tc(s.hasta_t + offset)}\n${s.texto}\n`).join("\n");

/** Recorre toda la escena a `fps` y reúne cada fallo medido. → { ok, problemas, fotogramas } */
export function verificar(spec, fps = 15) {
  const sc = crearEscena(spec), problemas = new Set(sc.estaticos); let n = 0;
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
  if (rest.includes("--revision")) {   // pose de revisión: el fotograma sentado con los tres contactos marcados, antes del render completo
    const acc = spec.acciones.find((a) => a.tipo === "teclear") ?? spec.acciones.find((a) => a.tipo === "sentarse"), tr = acc.desde_t + 1.2, { shapes, checks } = sc.frame(Math.min(tr, acc.hasta_t), { marcas: true });
    fs.writeFileSync(path.join(out, "revision.svg"), C.toSVG(shapes, { w: sc.meta.w, h: sc.meta.h, bg: sc.meta.fondo }));
    const cont = [...sc.actors.values()].map((a) => ({ quien: a.id, ...a.contactos })); console.log("contactos (px):", JSON.stringify(cont)); console.log(checks.length ? `❌ ${checks.join("\n   ")}` : "✅ tres contactos claros"); process.exit(checks.length ? 1 : 0);
  }
  const total = Math.ceil(sc.duracion * fps) + 1, problemas = new Set(sc.estaticos);
  for (let i = 0; i < total; i++) { const { shapes, checks } = sc.frame(i / fps); checks.forEach((c) => problemas.add(c)); fs.writeFileSync(path.join(out, `f${String(i).padStart(4, "0")}.svg`), C.toSVG(shapes, { w: sc.meta.w, h: sc.meta.h, bg: sc.meta.fondo })); }
  if (spec.subtitulos?.length) fs.writeFileSync(path.join(out, "subtitulos.srt"), srt(spec));
  fs.writeFileSync(path.join(out, "informe.json"), JSON.stringify({ escena: path.basename(file), fotogramas: total, fps, duracion: sc.duracion, aprobado: problemas.size === 0, problemas: [...problemas] }, null, 1));
  console.log(problemas.size ? `❌ ${problemas.size} problemas:\n - ${[...problemas].slice(0, 12).join("\n - ")}` : `✅ ${total} fotogramas sin problemas → ${out}`);
  process.exit(problemas.size ? 1 : 0);
}
