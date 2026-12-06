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
  assert.equal(sql0.length, 6, "un upsert y un historial por tabla");
  assert.ok(sql0.some((q) => /^INSERT INTO public\.biblioteca_atrezo/.test(q) && /ON CONFLICT \(tipo,variante\) DO UPDATE/.test(q)));
  assert.ok(sql0.filter((q) => /biblioteca_historial/.test(q)).every((q) => q.includes("carga inicial")));
  // base de datos al día → nada que subir
  const bd = { personajes: s.personajes.map((r) => ({ ...r, version: 3 })), atrezo: s.atrezo.map((r) => ({ ...r, version: 2 })), escenas: s.escenas.map((r) => ({ ...r, version: 1 })) };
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
  assert.deepEqual(Object.keys(TABLAS), ["personajes", "atrezo", "escenas"]);
});
