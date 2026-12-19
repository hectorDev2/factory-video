import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { Script } from "node:vm";
import { appFiles, uiRoutes } from "../ui-assets.mjs";

const read = file => fs.readFileSync(new URL("../" + file, import.meta.url), "utf8");
const ui = read("ui/index.html");

test("UI: los estilos base preceden a los ajustes UX en el head", () => {
  const base = ui.indexOf('href="/ui/base.css"');
  const ux = ui.indexOf('href="/ui/ux-pro.css"');
  assert.ok(base > 0 && ux > base && ux < ui.indexOf("</head>"));
  assert.ok(read("ui/base.css").includes(":root"));
  assert.ok(read("ui/ux-pro.css").includes("prefers-reduced-motion"));
});

test("UI: se carga el script clásico de UX después de la aplicación", () => {
  assert.ok(ui.includes('</script>\n<script id="ux-pro-js" src="/ui/ux-pro.js"></script>'));
  new Script(read("ui/ux-pro.js"));
});

test("UI: solo se exponen los recursos públicos registrados y el aviso de versión", async () => {
  assert.ok(read("factory.mjs").includes("...uiRoutes({ version: BOOT })"));
  const routes = uiRoutes();
  const files = ["base.css", "ux-pro.css", "ux-pro.js"];
  assert.deepEqual(Object.keys(routes).sort(), [
    "GET /", "GET /api/version", "GET /ui/app.js", ...files.map(file => "GET /ui/" + file),
  ].sort());
  assert.equal((await request("/")).body, ui);
  for (const file of files) {
    const { type, body } = await request("/ui/" + file);
    assert.equal(type, file.endsWith(".css") ? "text/css; charset=utf-8" : "text/javascript; charset=utf-8");
    assert.equal(body, read("ui/" + file));
  }
});

async function request(path, routes = uiRoutes()) {
  const res = {
    writeHead(code, headers) { assert.equal(code, 200); this.type = headers["Content-Type"]; },
    end(body) { this.body = String(body); },
  };
  await routes["GET " + path]({}, res);
  return res;
}

test("UI: el servidor entrega un único script clásico de aplicación antes de UX", async () => {
  assert.deepEqual([...ui.matchAll(/<script[^>]*>/g)].map(m => m[0]), [
    '<script src="/ui/app.js">', '<script id="ux-pro-js" src="/ui/ux-pro.js">',
  ]);
  const app = await request("/ui/app.js");
  assert.match(app.type, /^text\/javascript/);
  const sources = appFiles.map(file => read("ui/" + file));
  for (const source of sources) new Script(source);
  assert.equal(app.body, sources.join(""));
  assert.deepEqual(appFiles.toSorted(), fs.readdirSync(new URL("../ui/app/", import.meta.url)).filter(file => file.endsWith(".js")).map(file => "app/" + file).sort());
  new Script(app.body);
  assert.ok(app.body.trimEnd().endsWith("load().then(() => { route(); pollRuns(); });"));
});

test("UI: las funciones y los controles compartidos existen al iniciar la carga", async () => {
  const { body } = await request("/ui/app.js");
  const controls = new Map();
  const calls = [];
  const sandbox = {
    document: {
      querySelector(selector) {
        if (!controls.has(selector)) controls.set(selector, { addEventListener() {} });
        return controls.get(selector);
      },
      querySelectorAll: () => [],
      addEventListener() {},
    },
    addEventListener() {}, setInterval() {},
    Audio: class { addEventListener() {} },
    MutationObserver: class { observe() {} },
    fetch(url) { calls.push(url); return new Promise(() => {}); },
  };
  new Script(body).runInNewContext(sandbox, { timeout: 1000 });
  assert.deepEqual(calls, ["/api/state"]);
  assert.equal(controls.get("#libFilter").oninput, sandbox.renderList);
  assert.equal(controls.get("#modalX").onclick, sandbox.closeModal);
  for (const fn of ["go", "route", "renderPost", "pollRuns", "flowPlan", "savePoseManifest", "renderEstado"]) {
    assert.equal(typeof sandbox[fn], "function", fn);
  }
});

test("UI: un recurso faltante falla antes de enviar 200 y se puede reintentar", async () => {
  const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const root = await mkdtemp(join(tmpdir(), "ui-assets-"));
  try {
    const routes = uiRoutes({ root });
    const res = { writeHead(code) { this.code = code; }, end() {} };
    await assert.rejects(routes["GET /"]({}, res), { code: "ENOENT" });
    assert.equal(res.code, undefined);
    await writeFile(join(root, "index.html"), "hola");
    await routes["GET /"]({}, res);
    assert.equal(res.code, 200);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});


test("UI: la versión detecta cambios de HTML, estilos, UX y aplicación sin reiniciar", async t => {
  const { mkdtemp, mkdir, writeFile, utimes, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const root = await mkdtemp(join(tmpdir(), "ui-version-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "app"));
  const files = ["index.html", "base.css", "ux-pro.css", "ux-pro.js", ...appFiles];
  const routes = uiRoutes({ root, version: "arranque" });
  const getVersion = async () => JSON.parse((await request("/api/version", routes)).body);
  await assert.rejects(getVersion(), { code: "ENOENT" });
  await Promise.all(files.map(file => writeFile(join(root, file), "")));
  let previous = await getVersion();
  assert.equal(previous.version, "arranque");
  assert.equal(typeof previous.ui, "number");
  let time = Math.ceil(Date.now() / 1000);
  for (const file of ["index.html", "base.css", "ux-pro.css", "ux-pro.js", "app/flow.js"]) {
    time += 2;
    await utimes(join(root, file), time, time);
    const current = await getVersion();
    assert.notEqual(previous.ui, current.ui, file);
    previous = current;
  }
  await writeFile(join(root, "app/flow.js"), "updated");
  assert.equal((await request("/ui/app.js", routes)).body, "updated");
});
