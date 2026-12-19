import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { pathToFileURL } from "node:url";

async function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "factory-sync-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = (name) => path.join(dir, name);
  fs.mkdirSync(file(".insforge"));
  fs.writeFileSync(file(".insforge/project.json"), "{}");
  fs.writeFileSync(file("bin.mjs"), 'export const NPX = "./no-cli", NPX_ARGS = [];');
  fs.copyFileSync(new URL("../insforge-sync.mjs", import.meta.url), file("insforge-sync.mjs"));
  return { file, ...await import(pathToFileURL(file("insforge-sync.mjs")).href) };
}

test("InsForge conserva los valores por defecto si faltan configuración y registro", async (t) => {
  const { syncStatus, syncUsoIA } = await fixture(t);
  assert.equal(syncStatus().active, true);
  assert.deepEqual(await syncUsoIA(), { ok: true, n: 0 });
});

test("InsForge no sincroniza con configuración corrupta o ilegible", async (t) => {
  const { file, syncStatus } = await fixture(t);
  const config = file("ai-config.json");
  fs.writeFileSync(config, "{");
  assert.equal(syncStatus().active, false);
  fs.unlinkSync(config);
  fs.mkdirSync(config);
  assert.equal(syncStatus().active, false);
});

test("uso de IA informa la línea inválida sin exponer datos ni mover el marcador", async (t) => {
  const { file, syncUsoIA } = await fixture(t);
  const state = file(".insforge/sync-state.json");
  fs.writeFileSync(state, '{"usoT":1}');
  fs.writeFileSync(file("ai-uso.jsonl"), '{"t":2}\n\nprivado{\n');
  const result = await syncUsoIA();
  assert.equal(result.ok, false);
  assert.match(result.error, /línea 3/);
  assert.doesNotMatch(result.error, /privado/);
  assert.equal(fs.readFileSync(state, "utf8"), '{"usoT":1}');
});

test("uso de IA no reporta éxito cuando no puede leer el registro", async (t) => {
  const { file, syncUsoIA } = await fixture(t);
  fs.mkdirSync(file("ai-uso.jsonl"));
  assert.equal((await syncUsoIA()).ok, false);
});

test("uso de IA rechaza entradas sin fecha válida", async (t) => {
  const { file, syncUsoIA } = await fixture(t);
  for (const line of ["{}", "null", '{"t":1e20}']) {
    fs.writeFileSync(file("ai-uso.jsonl"), line);
    assert.match((await syncUsoIA()).error, /línea 1/);
  }
});
