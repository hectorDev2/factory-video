import assert from "node:assert/strict";
import { test } from "node:test";
import { EventEmitter } from "node:events";
import { enSalidas, hojaDe, rutasPosprod } from "../posprod.mjs";

test("la muestra responde con error 500 si no arranca el proceso", async () => {
  const proceso = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter() });
  const rutas = rutasPosprod({ body: async () => ({ voz: "M3" }), iniciarMuestra: () => proceso });
  const respuesta = rutas["POST /api/post/sample"]();
  await Promise.resolve();
  assert.equal(proceso.listenerCount("error"), 1);
  proceso.emit("error", new Error("ENOENT"));
  await assert.rejects(respuesta, { status: 500, message: /iniciar.*muestra/ });
});

const base = { video: "output/a.mp4", salida: "output/b.mp4", total: 48 };

test("rechaza inicios inválidos o sin un segundo disponible antes del final", () => {
  for (const at of [-1, "mal", "", 47.5, 48, 50]) {
    assert.throws(() => hojaDe({ frases: [{ at, text: "hola" }] }, base), { status: 400, message: /frase 1.*video/i });
  }
});

test("detecta solapamientos aun con filas desordenadas y admite un segundo exacto", () => {
  for (const at of [46, 46.5]) {
    const frases = [{ at, text: "dos" }, { at: 46, text: "uno" }];
    assert.throws(() => hojaDe({ frases }, base), { status: 400, message: /frases.*1 segundo/i });
  }
  const frases = [{ at: 46, text: "uno" }, { at: 47, text: "dos" }];
  assert.deepEqual(hojaDe({ frases }, base).narracion.map(n => n.fin), [47, 48]);
});

test("cada frase termina antes de la siguiente y la última antes del final", () => {
  const h = hojaDe({ frases: [{ at: "8.4", text: " dos " }, { at: 0.4, text: "uno" }, { at: 20, text: "" }] }, base);
  assert.deepEqual(h.narracion.map((n) => [n.text, n.at, n.fin]), [["uno", 0.4, 8], ["dos", 8.4, 47.6]]);
});

test("la grabación propia reemplaza la voz; la música propia, la compuesta", () => {
  const h = hojaDe({ frases: [{ at: 99, text: "x" }], vozArchivo: "output/_audios/yo.m4a", musica: "archivo", musicaArchivo: "output/_audios/m.mp3", subtitulos: true, parpadeos: "8, 16, 99" }, base);
  assert.equal(h.narracion.length, 0);
  assert.equal(h.musica, undefined);
  assert.equal(h.musicaArchivo, "output/_audios/m.mp3");
  assert.equal(h.subtitulos, undefined);
  assert.deepEqual(h.parpadeos, [8, 16]);
});

test("no se aceptan rutas fuera de output/", () => {
  assert.throws(() => enSalidas("output/../package.json", /\.json$/), /no encuentro/);
});
