import assert from "node:assert/strict";
import { test } from "node:test";
import { enSalidas, hojaDe } from "../posprod.mjs";

const base = { video: "output/a.mp4", salida: "output/b.mp4", total: 48 };

test("cada frase termina antes de la siguiente y la última antes del final", () => {
  const h = hojaDe({ frases: [{ at: "8.4", text: " dos " }, { at: 0.4, text: "uno" }, { at: 20, text: "" }] }, base);
  assert.deepEqual(h.narracion.map((n) => [n.text, n.at, n.fin]), [["uno", 0.4, 8], ["dos", 8.4, 47.6]]);
});

test("la grabación propia reemplaza la voz; la música propia, la compuesta", () => {
  const h = hojaDe({ frases: [{ at: 0, text: "x" }], vozArchivo: "output/_audios/yo.m4a", musica: "archivo", musicaArchivo: "output/_audios/m.mp3", subtitulos: true, parpadeos: "8, 16, 99" }, base);
  assert.equal(h.narracion.length, 0);
  assert.equal(h.musica, undefined);
  assert.equal(h.musicaArchivo, "output/_audios/m.mp3");
  assert.equal(h.subtitulos, undefined);
  assert.deepEqual(h.parpadeos, [8, 16]);
});

test("no se aceptan rutas fuera de output/", () => {
  assert.throws(() => enSalidas("output/../package.json", /\.json$/), /no encuentro/);
});
