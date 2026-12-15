import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { etiquetas, guardar, narracion } from "../descripcion.mjs";

test("guardar la descripción elegida conserva los datos del video y las opciones", () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "desc-")), video = path.join(d, "x-final.mp4");
  fs.writeFileSync(path.join(d, "x-final.json"), JSON.stringify({ client: "acme" }));
  guardar(video, { nuevas: [{ caption: "Una", hashtags: ["lima", "#Lima antigua"] }] });
  const c = guardar(video, { elegida: { caption: " Elegida ", hashtags: "#a #a b" } });
  assert.equal(c.options.length, 1);
  assert.deepEqual(c.selected, { caption: "Elegida", hashtags: ["#a", "#b"] });
  assert.equal(JSON.parse(fs.readFileSync(path.join(d, "x-final.json"))).client, "acme");
  fs.writeFileSync(path.join(d, "x.audio.json"), JSON.stringify({ narracion: [{ text: "Hola." }, { text: "Adiós." }] }));
  assert.equal(narracion(video), "Hola. Adiós.");
  fs.rmSync(d, { recursive: true, force: true });
});

test("los hashtags se limpian", () => assert.deepEqual(etiquetas("#año, miedo!  #"), ["#año", "#miedo"]));
