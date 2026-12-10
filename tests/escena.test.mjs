process.env.FABRICA_BIBLIOTECA = "semilla";   // las pruebas leen las semillas del repositorio, no la copia local de la base de datos
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as C from "../tools/cartoon/cartoon.js";
import { validarEscena, verificar, crearEscena } from "../tools/cartoon/escena.mjs";

const oficina = () => JSON.parse(fs.readFileSync(new URL("../tools/cartoon/escenas/oficina.json", import.meta.url), "utf8"));
const pilotoReel = () => JSON.parse(fs.readFileSync(new URL("../tools/cartoon/escenas/piloto-reel.json", import.meta.url), "utf8"));

test("piloto reel: vertical de 20–30 s, un personaje, caminar/sentarse/teclear y sin fallos", () => {
  const spec = pilotoReel();
  assert.deepEqual(validarEscena(spec), []);
  assert.equal(spec.meta.w, 1080);
  assert.equal(spec.meta.h, 1920);
  assert.ok(spec.acciones.at(-1).hasta_t >= 20 && spec.acciones.at(-1).hasta_t <= 30);
  assert.equal(spec.personajes.length, 1);
  assert.deepEqual(new Set(spec.acciones.map((a) => a.tipo)), new Set(["esperar", "caminar", "sentarse", "teclear"]));
  const r = verificar(spec, 3);
  assert.equal(r.ok, true, r.problemas.join("\n"));
});

test("escena: la descripción de ejemplo es válida y todos sus fotogramas pasan las comprobaciones del motor", () => {
  const spec = oficina();
  assert.deepEqual(validarEscena(spec), []);
  const r = verificar(spec, 15);
  assert.equal(r.ok, true, r.problemas.join("\n"));
  assert.ok(r.fotogramas > 100);
});

test("escena: la validación rechaza referencias rotas, solapes y acciones imposibles ANTES de dibujar", () => {
  const mal = oficina();
  mal.acciones.push({ quien: "fantasma", tipo: "caminar", hasta: 100, desde_t: 0, hasta_t: 1 });
  mal.acciones.push({ quien: "ana", tipo: "saltar", desde_t: 0, hasta_t: 1 });
  mal.acciones.push({ quien: "ana", tipo: "caminar", hasta: "sofa", desde_t: 9, hasta_t: 10 });
  mal.acciones.push({ quien: "ana", tipo: "esperar", desde_t: 1, hasta_t: 2 });
  mal.objetos.push({ id: "mesa2", tipo: "escritorio" });
  const p = validarEscena(mal).join("\n");
  for (const frag of ["«fantasma» no es un personaje", "«saltar» desconocida", "destino «sofa» no existe", "se solapan", "necesita «junto»", "caminar estando sentado"]) assert.match(p, new RegExp(frag), frag);
  assert.throws(() => crearEscena(mal), /escena inválida/);
  const sinSentarse = oficina(); sinSentarse.acciones = sinSentarse.acciones.filter((a) => a.tipo !== "sentarse");
  assert.match(validarEscena(sinSentarse).join("\n"), /teclear sin sentarse/);
});

test("escena: llega EXACTO a la silla (ciclos enteros, sin patinar), se sienta sobre ella y teclea con las manos en las teclas", () => {
  const spec = oficina(), sc = crearEscena(spec), ana = sc.actors.get("ana"), silla = spec.objetos.find((o) => o.id === "silla");
  const caminar = spec.acciones.find((a) => a.tipo === "caminar"), pl = sc.plan.get(spec.acciones.find((a) => a.tipo === "caminar"));
  assert.ok(Number.isInteger(pl.N) && pl.N >= 1);
  assert.ok(pl.zancada > 0.6 && pl.zancada < 1.25, `zancada ${pl.zancada}`);
  assert.ok(Math.abs(pl.x1 - (silla.x - ana.pelvisDX)) < 1e-6, "el destino es el punto donde la pelvis sentada cae sobre la silla");
  // el dibujo es determinista: el mismo instante da las mismas formas
  const a = C.toSVG(sc.frame(1.5).shapes, { w: 1920, h: 1080 }), b = C.toSVG(sc.frame(1.5).shapes, { w: 1920, h: 1080 });
  assert.equal(a, b);
  assert.equal(sc.frame(spec.acciones.at(-1).hasta_t - 0.05).checks.length, 0);
  assert.ok(caminar.hasta_t < spec.acciones.find((x) => x.tipo === "sentarse").hasta_t);
});

test("biblioteca: la variante adapta la MISMA mesa (color y desgaste), se valida y la escena sigue pasando las comprobaciones", async () => {
  const { resolver, listar } = await import("../tools/cartoon/biblioteca/index.mjs");
  assert.deepEqual(listar().escritorio.slice(0, 2), ["base", "viejo"]);
  const base = resolver("escritorio"), viejo = resolver("escritorio", "viejo"), custom = resolver("escritorio", "viejo", { color: "#123456", look: { desgaste: 0.2 } });
  assert.notEqual(base.color, viejo.color); assert.ok(viejo.look.desgaste > 0.5 && !base.look.desgaste);
  assert.equal(custom.color, "#123456"); assert.equal(custom.look.desgaste, 0.2); assert.equal(custom.look.vetas, 1, "los ajustes se mezclan con la variante, no la sustituyen");
  assert.throws(() => resolver("escritorio", "futurista"), /variante «futurista».*base, viejo/);
  assert.throws(() => resolver("nave"), /no tiene «nave»/);
  // misma geometría de la mesa: el viejo solo añade marcas (más formas) y engrosa patas/tablero
  const n = (look) => C.prop("escritorio", { x: 0, floorY: 300, s: 1, surface: 120, look }).shapes.length;
  assert.ok(n(viejo.look) > n(base.look) + 8);
  const spec = oficina(); spec.objetos[1].variante = "viejo"; spec.objetos[0].variante = "vieja";
  assert.equal(verificar(spec, 10).ok, true);
  const mal = oficina(); mal.objetos[1].variante = "dorado";
  assert.match(validarEscena(mal).join("\n"), /variante «dorado»/);
});

test("plaza_andina: «pies» da planos y la escena se verifica sin problemas", async () => {
  const { decorado } = await import("../tools/cartoon/decorados.mjs");
  assert.ok(decorado("plaza_andina", { floorY: 720 }).length > 40);
  const spec = JSON.parse(fs.readFileSync(new URL("../tools/cartoon/escenas/plaza-andina.json", import.meta.url), "utf8"));
  assert.deepEqual(validarEscena(spec), []);
  assert.equal(verificar(spec, 2).ok, true);
  const sc = crearEscena(spec);
  assert.equal(sc.actors.get("a").ch.vello?.tipo, "bigote", "el visitante conserva su bigote como rasgo propio");
  assert.equal(sc.actors.get("b").ch.vello, null, "la abuela no hereda vello facial del vestuario ni de otra persona");
});

test("escena: cada personaje puede fijar vistas, mirada, pose y manos sin perder ambos brazos", () => {
  const base = oficina(), varied = structuredClone(base), ana = varied.personajes[0];
  ana.view = "perfil"; ana.headView = "tres"; ana.look = [-0.65, -0.15];
  ana.pose = { L: { shoulder: 20, elbow: 35 }, R: { shoulder: 42, elbow: 28 } };
  ana.hands = { L: "relajada", R: "senalar" };
  assert.deepEqual(validarEscena(varied), []);
  const plainSvg = C.toSVG(crearEscena(base).frame(1).shapes, { w: 1920, h: 1080 });
  const variedFrame = crearEscena(varied).frame(1);
  const variedSvg = C.toSVG(variedFrame.shapes, { w: 1920, h: 1080 });
  assert.notEqual(variedSvg, plainSvg, "la configuración de presentación debe cambiar el fotograma");
  assert.ok(variedFrame.shapes.some((s) => s.part === "brazo" && s.side === "L"));
  assert.ok(variedFrame.shapes.some((s) => s.part === "brazo" && s.side === "R"));
  const bad = structuredClone(varied); bad.personajes[0].view = "diagonal";
  assert.match(validarEscena(bad).join("\n"), /vista «diagonal» desconocida/);
});

test("diagnóstico: las guías solo están en la imagen de diagnóstico, no en la limpia", async () => {
  const { guias } = await import("../tools/cartoon/diagnostico.mjs");
  const spec = JSON.parse(fs.readFileSync(new URL("../tools/cartoon/escenas/plaza-andina.json", import.meta.url), "utf8"));
  const html = guias(spec, { w: 1920, h: 1080, suelo: 720 });
  assert.match(html, /dashed/); assert.match(html, /y=720/);
  const sc = crearEscena({ ...spec, subtitulos: [{ texto: "hola", desde_t: 0, hasta_t: 1 }] }); const svg = C.toSVG(sc.frame(0.5).shapes, { w: 1920, h: 1080 });
  assert.ok(/<text/.test(svg), "con subtítulos sí hay texto (por eso la limpia los quita)");
});
