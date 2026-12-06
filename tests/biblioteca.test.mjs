process.env.FABRICA_BIBLIOTECA = "semilla";
import test from "node:test";
import assert from "node:assert/strict";
import { diferencias, sqlSubida, TABLAS } from "../biblioteca-sync.mjs";
import * as F from "../tools/cartoon/biblioteca/fuente.mjs";

test("biblioteca ↔ base de datos: las semillas se convierten en filas y el motor las lee desde ellas", () => {
  const s = F.filasSemilla();
  assert.deepEqual(s.personajes.map((p) => p.id).sort(), ["abuela", "nino", "programador", "robusto"]);
  assert.ok(s.atrezo.some((a) => a.tipo === "escritorio" && a.variante === "base") && s.atrezo.some((a) => a.tipo === "escritorio" && a.variante === "viejo"));
  assert.equal(F.modo(), "semilla");
  assert.equal(F.ficha("abuela").id ?? "abuela", F.ficha("abuela").id ?? "abuela");
  assert.throws(() => F.ficha("nadie"), /ficha desconocida/);
});

test("biblioteca ↔ base de datos: solo se sube lo nuevo o cambiado, con versión e historial", () => {
  const s = F.filasSemilla(), vacio = { personajes: [], atrezo: [], escenas: [] };
  const d0 = diferencias(s, vacio);
  assert.equal(d0.atrezo.nuevos.length, s.atrezo.length); assert.ok(d0.atrezo.nuevos.every((r) => r.version === 1));
  const sql0 = sqlSubida(d0, "carga inicial");
  assert.equal(sql0.length, 14, "un upsert y un historial por tabla");
  assert.ok(sql0.some((q) => /^INSERT INTO public\.biblioteca_atrezo/.test(q) && /ON CONFLICT \(tipo,variante\) DO UPDATE/.test(q)));
  assert.ok(sql0.filter((q) => /biblioteca_historial/.test(q)).every((q) => q.includes("carga inicial")));
  // base de datos al día → nada que subir
  const bd = { personajes: s.personajes.map((r) => ({ ...r, version: 3 })), atrezo: s.atrezo.map((r) => ({ ...r, version: 2 })), escenas: s.escenas.map((r) => ({ ...r, version: 1 })), escenarios: s.escenarios.map((r) => ({ ...r, version: 1 })), climas: s.climas.map((r) => ({ ...r, version: 1 })), epocas: s.epocas.map((r) => ({ ...r, version: 1 })), rasgos: s.rasgos.map((r) => ({ ...r, version: 1 })) };
  const d1 = diferencias(s, bd); assert.deepEqual(sqlSubida(d1), []);
  // una corrección aprobada en la semilla (mesa vieja más gastada) sube la versión de ESA pieza y de ninguna otra
  const cambiada = { ...s, atrezo: s.atrezo.map((r) => (r.tipo === "escritorio" && r.variante === "viejo" ? { ...r, look: { ...r.look, desgaste: 1 } } : r)) };
  const d2 = diferencias(cambiada, bd);
  assert.deepEqual(d2.atrezo.cambiados.map((r) => `${r.tipo}/${r.variante}@${r.version}`), ["escritorio/viejo@3"]);
  assert.equal(d2.atrezo.nuevos.length, 0); assert.equal(d2.personajes.cambiados.length, 0);
  assert.match(sqlSubida(d2, "más gastada").join("\n"), /biblioteca_historial.*escritorio\/viejo.*3/s);
  // el SQL no deja pasar la marca de cierre del texto entre dólares
  const sucio = diferencias({ ...s, personajes: [{ id: "x", nombre: "a$fv$b", ficha: { n: "$fv$" } }] }, vacio);
  assert.ok(!sqlSubida(sucio).join("").includes("a$fv$b"));
  assert.deepEqual(Object.keys(TABLAS), ["personajes", "atrezo", "escenas", "escenarios", "epocas", "rasgos", "climas"]);
});

test("vestuario, escenarios y climas: el personaje cambia de ropa sin cambiar de identidad y el clima elige su abrigo", async () => {
  const V = await import("../tools/cartoon/biblioteca/vestuario.mjs"), { capaClima } = await import("../tools/cartoon/clima.mjs");
  const abuela = F.ficha("abuela"), inv = V.vestir(abuela, "invierno");
  assert.equal(inv.outfit.top.type, "abrigo"); assert.equal(inv.skin, abuela.skin); assert.deepEqual(inv.hair, abuela.hair); assert.deepEqual(inv.proportions, abuela.proportions);
  assert.ok(inv.accessories.includes("bufanda")); assert.equal(inv.vestuario, undefined);
  assert.equal(V.vestir(abuela, "base"), abuela);
  assert.throws(() => V.vestir(abuela, "astronauta"), /vestuario «astronauta».*invierno/);
  const prog = F.ficha("programador"); assert.ok(V.vestir(prog, "sudadera").accessories.includes("gafas") && V.vestir(prog, "sudadera").accessories.includes("gorra"), "conserva sus gafas y suma la gorra");
  assert.equal(V.vestuarioPara(abuela, "lluvia"), "lluvia"); assert.equal(V.vestuarioPara(abuela, "calor"), "base"); assert.equal(V.vestuarioPara(F.ficha("robusto"), "calor"), "verano");
  for (const [id, f] of Object.entries(F.personajes())) for (const n of V.vestuarios(f)) { const ch = (await import("../tools/cartoon/cartoon.js")).makeCharacter(V.vestir(f, n)); assert.ok(ch.body.height > 0, `${id}/${n}`); }
  assert.ok(Object.keys(F.escenarios()).includes("calle") && F.escenarios().calle.variantes.noche);
  // el clima es determinista en t y su lluvia se mueve
  const c = F.climas().lluvia, a = capaClima(c, { t: 1.0 }), b = capaClima(c, { t: 1.0 }), d = capaClima(c, { t: 1.2 });
  assert.deepEqual(a, b); assert.notDeepEqual(a.map((s) => s.d), d.map((s) => s.d)); assert.ok(a.some((s) => s.depth === 500), "tinte de luz");
});

test("escena con escenario, clima y vestuario automático", async () => {
  const { validarEscena, verificar } = await import("../tools/cartoon/escena.mjs"), fs = await import("node:fs");
  const spec = JSON.parse(fs.readFileSync(new URL("../tools/cartoon/escenas/calle-lluvia.json", import.meta.url), "utf8"));
  assert.deepEqual(validarEscena(spec), []); assert.equal(verificar(spec, 8).ok, true);
  const mal = structuredClone(spec); mal.clima = "granizo"; mal.escenario.variante = "amanecer"; mal.personajes[0].vestuario = "astronauta";
  const p = validarEscena(mal).join("\n"); for (const f of ["clima «granizo»", "variante «amanecer»", "vestuario «astronauta»"]) assert.match(p, new RegExp(f));
});

test("épocas del Perú (siglos XV–XX): cada traje usa solo rasgos, ropa y escenarios que existen, y se dibuja en las cuatro vistas", async () => {
  const C = await import("../tools/cartoon/cartoon.js"), A = await import("../tools/anatomy.js"), V = await import("../tools/cartoon/biblioteca/vestuario.mjs"), D = await import("../tools/cartoon/decorados.mjs");
  const eps = F.epocas(), rasgos = F.rasgos(), esc = F.escenarios();
  assert.deepEqual(Object.keys(eps), ["siglo15", "siglo16", "siglo17", "siglo18", "siglo19", "siglo20"]);
  const usados = new Set(), ficha = F.ficha("programador");
  for (const [eid, ep] of Object.entries(eps)) {
    assert.ok(ep.escenarios.length && ep.escenarios.every((e) => esc[e] || assert.fail(`${eid}: escenario ${e}`)));
    for (const [tid, t] of Object.entries(ep.trajes)) {
      const q = `${eid}/${tid}`;
      assert.ok(C.OUTFITS.top.includes(t.outfit.top.type) && (!t.outfit.bottom || C.OUTFITS.bottom.includes(t.outfit.bottom.type)), `${q}: prenda`);
      if (t.peinado) { assert.ok(C.HAIR_STYLES.includes(t.peinado.style), `${q}: peinado`); usados.add("peinado/" + t.peinado.style); }
      if (t.vello) { assert.ok(C.VELLOS.includes(t.vello.tipo), `${q}: vello`); usados.add("vello/" + t.vello.tipo); }
      for (const a of t.accesorios) { const k = a.tipo ?? a; assert.ok(C.ACCESSORIES.includes(k), `${q}: accesorio ${k}`); usados.add("accesorio/" + k); }
      const f = V.vestir(ficha, q);
      assert.equal(f.skin, ficha.skin); assert.deepEqual(f.proportions, ficha.proportions); assert.ok(!f.accessories.includes("gafas"), "sin gafas en el pasado");
      const ch = C.makeCharacter(f);
      for (const view of ["frente", "tres", "perfil", "espalda"]) {
        const sh = C.drawCharacter(ch, A.pose(A.bodyInView(ch.body, view), { ...A.POSES.de_pie(), view }), { x: 400, y: 800, scale: 2, view });
        const b = C.shapesBBox(sh); assert.ok(b.every(Number.isFinite) && b[3] > b[1] && b[2] > b[0], `${q}/${view}: dibujo`);
      }
    }
  }
  // el catálogo de rasgos cubre todo lo que trae el motor y todo lo que usan las épocas
  const motor = [...["trenzas", "partido", "mono_bajo", "cola_alta", "paje", "tupe", "peluca", "rapado"].map((x) => "peinado/" + x), ...C.VELLOS.map((x) => "vello/" + x)];
  for (const k of [...motor, ...usados]) assert.ok(rasgos[k], `rasgos.json no describe ${k}`);
  for (const [k, r] of Object.entries(rasgos)) assert.ok(r.epocas.every((e) => eps[e]) && r.descripcion, k);
  // decorados: todos los tipos y horas se construyen con coordenadas válidas
  for (const t of D.TIPOS_DECORADO) for (const h of D.HORAS) { const sh = D.decorado(t, { hora: h }); assert.ok(sh.length > 8 && sh.every((s) => !/NaN|undefined/.test(s.d ?? "")), `${t}/${h}`); }
  assert.throws(() => D.decorado("castillo"), /decorado desconocido/);
  assert.throws(() => V.vestir(ficha, "siglo99/x"), /época «siglo99»/); assert.throws(() => V.vestir(ficha, "siglo17/astronauta"), /no tiene el traje «astronauta»/);
});

test("escena histórica: plaza virreinal al atardecer con trajes del siglo XVII", async () => {
  const { validarEscena, verificar } = await import("../tools/cartoon/escena.mjs"), fs = await import("node:fs");
  const spec = JSON.parse(fs.readFileSync(new URL("../tools/cartoon/escenas/plaza-tapada.json", import.meta.url), "utf8"));
  assert.deepEqual(validarEscena(spec), []); assert.equal(verificar(spec, 8).ok, true);
  const mal = structuredClone(spec); mal.personajes[0].vestuario = "siglo17/dragon"; mal.escenario.variante = "amanecer";
  assert.match(validarEscena(mal).join("\n"), /no tiene el traje «dragon»[\s\S]*variante «amanecer»|variante «amanecer»[\s\S]*no tiene el traje «dragon»/);
});

test("rostro y atrezo de época: rasgos válidos, descritos en el catálogo y dibujables", async () => {
  const C = await import("../tools/cartoon/cartoon.js"), A = await import("../tools/anatomy.js"), LIB = await import("../tools/cartoon/biblioteca/index.mjs"), rasgos = F.rasgos();
  const rostros = [...Object.values(F.personajes()).map((f) => f.rostro), ...Object.values(F.epocas()).flatMap((e) => Object.values(e.trajes).map((t) => t.rostro))].filter(Boolean);
  assert.ok(rostros.length >= 8);
  for (const r of rostros) {
    assert.ok(Object.keys(r).every((k) => C.ROSTRO_CLAVES.includes(k)), JSON.stringify(r));
    if (r.nariz) assert.ok(C.NARICES.includes(r.nariz) && rasgos["nariz/" + r.nariz]); if (r.cejas) assert.ok(C.CEJAS[r.cejas] && rasgos["cejas/" + r.cejas]); if (r.edad) assert.ok(C.EDADES[r.edad] && rasgos["edad/" + r.edad]);
    for (const view of ["frente", "tres", "perfil"]) { const ch = C.makeCharacter({ ...F.ficha("programador"), rostro: r }), sh = C.drawCharacter(ch, A.pose(A.bodyInView(ch.body, view), { ...A.POSES.de_pie(), view }), { x: 300, y: 700, scale: 2, view }); assert.ok(sh.every((s) => !/NaN|undefined/.test(s.d ?? ""))); }
  }
  const mayor = C.drawCharacter(C.makeCharacter({ ...F.ficha("programador"), rostro: { edad: "mayor" } }), A.pose(A.bodyInView(C.makeCharacter(F.ficha("programador")).body, "frente"), { ...A.POSES.de_pie(), view: "frente" }), { view: "frente" }), joven = C.drawCharacter(C.makeCharacter({ ...F.ficha("programador"), rostro: null }), A.pose(A.bodyInView(C.makeCharacter(F.ficha("programador")).body, "frente"), { ...A.POSES.de_pie(), view: "frente" }), { view: "frente" });
  assert.ok(mayor.length > joven.length, "la edad añade arrugas");
  for (const [t, v] of [["escritorio", "virreinal"], ["escritorio", "rustico"], ["silla", "virreinal"], ["silla", "rustica"]]) assert.ok(LIB.resolver(t, v), `${t}/${v}`);
});

test("objetos de mano y piezas: se dibujan, se llevan en la escena y los subtítulos salen en SRT", async () => {
  const O = await import("../tools/cartoon/objetos.mjs"), { validarEscena, verificar, srt } = await import("../tools/cartoon/escena.mjs"), fs = await import("node:fs"), LIB = await import("../tools/cartoon/biblioteca/index.mjs");
  for (const t of O.TIPOS_MANO) { const sh = O.objetoMano(t, { gx: 300, gy: 400, H: 500, t: 0.3 }); assert.ok(sh.length >= 2 && sh.every((s) => !/NaN|undefined/.test(s.d)), t); assert.ok(LIB.resolver(t)); }
  for (const t of O.TIPOS_PIEZA) { const sh = O.pieza(t, { x: 300, floorY: 900, H: 500 }); assert.ok(sh.length >= 2 && sh.every((s) => !/NaN|undefined/.test(s.d)), t); assert.ok(LIB.resolver(t)); }
  assert.throws(() => O.objetoMano("espada", { gx: 0, gy: 0, H: 1 }), /desconocido/);
  const dir = new URL("../tools/cartoon/escenas/ollantay/", import.meta.url), files = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort();
  assert.equal(files.length, 6);
  let total = 0, n = 0;
  for (const f of files) { const spec = JSON.parse(fs.readFileSync(new URL(f, dir), "utf8")); assert.deepEqual(validarEscena(spec), [], f); assert.equal(verificar(spec, 5).ok, true, f); total += 10; n += spec.subtitulos.length; assert.ok(srt(spec, total - 10, n - spec.subtitulos.length).includes("-->")); }
  assert.equal(total, 60);
  const mal = JSON.parse(fs.readFileSync(new URL(files[0], dir), "utf8")); mal.personajes[0].lleva = [{ objeto: "espada" }]; mal.subtitulos = [{ desde_t: 3, hasta_t: 1, texto: "x" }];
  assert.match(validarEscena(mal).join("\n"), /no puede llevar «espada»[\s\S]*subtítulo inválido/);
});
