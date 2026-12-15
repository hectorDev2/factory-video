import test from "node:test";
import assert from "node:assert/strict";
import { rendimiento } from "../estudio.mjs";

test("rendimiento: múltiplo de la mediana, sin los videos recién subidos", () => {
  const v = (id, vistas, dias, me_gusta = 0) => ({ id, vistas, dias, me_gusta });
  const r = rendimiento([v("a", 100, 10), v("b", 300, 10, 30), v("c", 200, 10), v("nuevo", 9000, 1), v("sin", null, 10)]);
  assert.equal(r.mediana, 200);
  assert.deepEqual(r.videos.map((x) => x.id), ["b", "c", "a"]);
  assert.equal(r.videos[0].multiplo, 1.5);
  assert.equal(r.videos[0].me_gusta_pct, 10);
});
