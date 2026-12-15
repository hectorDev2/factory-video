import assert from "node:assert/strict";
import { test } from "node:test";
import { deletrear, esCorta, parecido } from "../voz-calidad.mjs";

test("las siglas se dicen letra por letra y las palabras en mayúsculas no", () => {
  assert.equal(deletrear("El FBI llamó a mi TV"), "El efe be i llamó a mi te uve");
  assert.equal(deletrear("NO, ELLA y la ONU"), "NO, ELLA y la o ene u");
  assert.equal(deletrear("Lima, 1750"), "Lima, 1750");
});
test("parecido detecta la primera sílaba cambiada", () => {
  assert.equal(parecido("Era ella.", "Era ella"), 1);
  assert.ok(parecido("Era ella.", "¡Pera ella!") < 1);
  assert.ok(parecido("Corre.", "") < 1);
});
test("esCorta: hasta 4 palabras", () => {
  assert.equal(esCorta("Era ella."), true);
  assert.equal(esCorta("Sonaron las doce y nadie salió"), false);
});
