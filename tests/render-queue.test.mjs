import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createRenderQueue } from "../render-queue.mjs";

function setup(options = {}) {
  const children = [], closed = [];
  const fs = {
    mkdirSync() {}, writeFileSync() {}, openSync: () => 42, closeSync: fd => closed.push(fd),
    existsSync: () => true,
    readFileSync: file => file.endsWith("manifest.json") ? (options.manifest ?? '{"rows":[]}') : '{"template":"demo"}',
  };
  const spawn = () => {
    if (options.fail) throw new Error("sin recursos");
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), unref() {} });
    children.push(child);
    return child;
  };
  const api = createRenderQueue({ root: "/demo", fs, spawn });
  for (const id of ["a", "b"]) {
    api.renders.jobs.set(id, { job: id, log: "", quality: "looks" });
    api.renders.queue.push(id);
  }
  return { ...api, children, closed };
}

test("startRun cierra el log del padre incluso si falla spawn", () => {
  for (const fail of [false, true]) {
    const { startRun, closed } = setup({ fail });
    if (fail) assert.throws(() => startRun({ id: "g" }), /sin recursos/);
    else startRun({ id: "g" });
    assert.deepEqual(closed, [42]);
  }
});

test("error seguido de close no descarta el siguiente render", () => {
  const { pumpRenders, renders, children } = setup();
  pumpRenders();
  children[0].emit("error", new Error("sin recursos"));
  children[0].emit("close", -1);
  assert.match(renders.jobs.get("a").error, /sin recursos/);
  assert.deepEqual(renders.queue, ["b"]);
  children[1].emit("close", 0);
  assert.equal(renders.jobs.get("b").status, "listo");
  assert.equal(renders.running, false);
});

test("un manifiesto inválido no bloquea la cola", () => {
  const { pumpRenders, renders, children } = setup({ manifest: "{" });
  pumpRenders();
  children[0].emit("close", 0);
  assert.equal(renders.jobs.get("a").status, "falló");
  assert.equal(children.length, 2);
});

test("una excepción de spawn libera la cola", () => {
  const { pumpRenders, renders } = setup({ fail: true });
  pumpRenders();
  assert.equal(renders.running, false);
  assert.equal(renders.jobs.get("b").status, "falló");
});
