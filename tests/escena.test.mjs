import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import * as C from "../tools/cartoon/cartoon.js";
import { validarEscena, verificar, crearEscena } from "../tools/cartoon/escena.mjs";

const oficina = () => JSON.parse(fs.readFileSync(new URL("../tools/cartoon/escenas/oficina.json", import.meta.url), "utf8"));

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
