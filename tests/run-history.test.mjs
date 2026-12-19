import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRunHistory } from "../run-history.mjs";

test("historial: relee sólo cambios, detecta reemplazos y descarta bajas", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "history-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const dir = path.join(root, "runs");
  let lecturas = 0;
  const listar = createRunHistory(dir, root, { readFile: (...args) => { lecturas++; return fs.readFile(...args); } });
  assert.deepEqual(await listar(), []);
  await fs.mkdir(dir);
  const guardar = (archivo, id, createdAt, extra = {}) => fs.writeFile(path.join(dir, archivo), JSON.stringify({
    id, createdAt, status: "listo", req: { client: "a", name: id }, ...extra,
  }));
  await guardar("a.json", "a", 2);
  await guardar("b.json", "b", 3);
  await guardar("c.json", "c", 4, { kind: "rerender" });
  await guardar("d.json", "d", 5, { dismissed: true });
  await guardar("e.json", "e", 6, { req: {} });
  await fs.writeFile(path.join(dir, "f.json"), "{");
  const ids = async () => (await listar()).map(g => g.id);
  assert.deepEqual(await Promise.all([ids(), ids()]), [["b","a"], ["b","a"]]);
  assert.equal(lecturas, 6);
  const copia = await listar();
  copia.reverse();
  copia.unshift({ id: "flow" });
  assert.deepEqual(await ids(), ["b","a"]);
  assert.equal(lecturas, 6);
  await guardar("next", "x", 2);
  await fs.rename(path.join(dir, "next"), path.join(dir, "a.json"));
  await fs.unlink(path.join(dir, "b.json"));
  assert.deepEqual(await ids(), ["x"]);
  assert.equal(lecturas, 7);
  await guardar("f.json", "f", 4);
  assert.deepEqual(await ids(), ["f","x"]);
  assert.equal(lecturas, 8);
  await fs.rm(dir, { recursive: true });
  assert.deepEqual(await ids(), []);
});

test("historial: la aparición de una salida oculta el fallo sin modificar el JSON", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "history-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const listar = createRunHistory(root, root);
  await fs.writeFile(path.join(root, "a.json"), JSON.stringify({ id: "a", status: "falló", createdAt: 1, req: { client: "a", name: "demo" } }));
  assert.equal((await listar()).length, 1);
  await fs.mkdir(path.join(root, "ia/a"), { recursive: true });
  await fs.writeFile(path.join(root, "ia/a/demo.mp4"), "");
  assert.deepEqual(await listar(), []);
});
