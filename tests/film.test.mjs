import test from "node:test";
import assert from "node:assert/strict";
import { filmPrompt } from "../film.mjs";
import { hookDirective } from "../orchestra.mjs";

test("film prompt respects the selected style when a style forbids faces", () => {
  const req = { style: "stick-explainer", styleName: "Stick-figure Explainer", vertical: true, seconds: 12, language: "es", mute: true, voice: false, noSubs: false, noText: false, noImages: true, song: false };
  const prompt = filmPrompt({ root: process.cwd(), req, project: "/tmp/diagnostic-film" });

  assert.match(prompt, /STYLE\.md.*(manda|prevalece|prioridad)|invariantes del estilo.*prioridad/i);
  assert.match(prompt, /no dibujes (caras|rostros)|sin (caras|rostros|ojos|bocas)/i);
  assert.match(prompt, /brazos sí pueden conectarse como una curva continua/i);
  assert.match(prompt, /ATREZZO QUE CUENTA/i);
  assert.doesNotMatch(prompt, /En el fotograma 0 se ve un ROSTRO en primer plano/i);
  assert.doesNotMatch(prompt, /Caras con expresión que cambia con la escena/i);
  assert.doesNotMatch(prompt, /al menos 6 cosas que cuentan el lugar/i);
  assert.doesNotMatch(prompt, /primerísimo plano \(ojos, manos/i);
});

test("direction hook is style-native instead of requiring a face unconditionally", () => {
  const hook = hookDirective();
  assert.match(hook, /si el estilo permite rostros/i);
  assert.match(hook, /si no, usa un gancho visual propio del estilo/i);
  assert.match(hook, /no contradigas STYLE\.md/i);
  assert.doesNotMatch(hook, /El fotograma 0 lleva un ROSTRO en primer plano siempre/i);
});
