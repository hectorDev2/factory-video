// Ejecutar con node tests/browser/ui-smoke.mjs. Opcional: PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH.
// UI_SMOKE_SCREENSHOTS=1 guarda capturas; UI_SMOKE_ROOT permite comparar una copia local de ui/.
// No levanta el servidor de la aplicación: todas las solicitudes se resuelven en memoria.
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright";
import { uiRoutes } from "../../ui-assets.mjs";

const routes = uiRoutes({ root: process.env.UI_SMOKE_ROOT });
const origin = "http://factory.invalid";
const client = "estudio-de-produccion-audiovisual-y-comunicacion-digital";
const fixtures = {
  "/api/state": { clients: [client], tracks: [], templates: [], jobs: [], tools: {} },
  "/api/media": { slots: {} },
  "/api/site": { site: null },
  "/api/clients/profile": { profile: {} },
  "/api/videos": { videos: [{ path: "demo.mp4", name: "Demo", mtime: 1760000000000, createdAt: 1760000000000,
    size: 2350000, kind: "film", w: 1080, h: 1920, duration: 10, audio: true }] },
  "/api/runs": { runs: [{ id: "smoke", client: "Estudio", name: "Prueba", status: "en cola", pct: 0 }] },
  "/api/post/status": { job: null },
  "/api/post/list": { hojas: [], videos: [{ ruta: "output/demo.mp4", fecha: 1760000000000 }],
    voces: ["M3"], clones: [], kokoro: [], audios: [],
    canciones: [{ id: "pista-1", nombre: "Primera pista" }, { id: "pista-2", nombre: "Segunda pista" }] },
  "/api/post/open": { hoja: null, video: "output/demo.mp4", total: 10, ancho: 1080, alto: 1920,
    conAudio: true, frases: [], voz: "M3", vozArchivo: "", musica: "ninguna", musicaArchivo: "",
    niveles: { voz: 1.5, musica: 0.14, original: 1 }, subtitulos: false, parpadeos: "" },
};
const errors = [];
async function respond(route) {
  const req = route.request();
  const url = new URL(req.url());
  if (url.origin !== origin) return route.fulfill({ contentType: "text/css", body: "" });
  if (req.method() === "GET") {
    const path = url.pathname;
    if (path === "/api/post/file") return route.fulfill({ status: 204 });
    if (path === "/api/post/open" && url.searchParams.get("video") !== "output/demo.mp4") errors.push("Video incorrecto");
    if (path === "/api/poster") return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="160"><rect width="100%" height="100%" fill="#375064"/></svg>' });
    if (fixtures[path]) return route.fulfill({ json: fixtures[path] });
    const handler = routes["GET " + path];
    if (handler) {
      const response = {};
      await handler({ headers: {} }, {
        writeHead(status, headers) { Object.assign(response, { status, headers }); },
        end(body) { response.body = body; },
      });
      return route.fulfill(response);
    }
  }
  errors.push(req.method() + " " + url.pathname);
  return route.fulfill({ status: 404, json: {} });
}

const dir = process.env.UI_SMOKE_SCREENSHOTS === "1" && await mkdtemp(join(tmpdir(), "factory-smoke-"));
if (dir) console.log("Capturas:", dir);
async function checkNavigation(page, device, width, height) {
  if (!await page.locator("#gQ").and(page.getByLabel(/busca/i)).count()) errors.push(device + ": búsqueda sin etiqueta");
  const menu = page.locator("#clientMenu");
  const add = menu.getByRole("button", { name: /Nuevo cliente/ });
  const first = menu.getByRole("button", { name: new RegExp(client) });
  await page.locator("#topClient").press("Enter");
  await first.waitFor();
  assert.ok(await first.evaluate(el => document.activeElement === el));
  await page.keyboard.press("Enter");
  await menu.waitFor({ state: "hidden" });
  assert.equal(await page.locator("#topName").textContent(), client);
  const clipped = await page.locator(".top, #side, .brand2, #sbClient, .nav2, #sideFoot").evaluateAll(els =>
    els.filter(e => e.scrollWidth > e.clientWidth + 1).map(e => [e.id || e.className, e.scrollWidth - e.clientWidth]));
  if (clipped.length) errors.push({ device, clipped });
  for (const anchor of device === "mobile" ? ["topClient"] : ["topClient", "sbClient"]) {
    const trigger = page.locator("#" + anchor);
    if (!await trigger.and(page.getByRole("button", { name: /cliente/i })).count()) errors.push(device + ": " + anchor + " sin nombre");
    await trigger.press("Enter");
    await add.waitFor();
    const expanded = await trigger.getAttribute("aria-expanded");
    assert.ok(await first.evaluate(el => document.activeElement === el));
    await page.keyboard.press("Escape");
    const collapsed = await trigger.getAttribute("aria-expanded");
    const restored = await trigger.evaluate(el => document.activeElement === el);
    const closed = await menu.isHidden();
    if (expanded !== "true" || collapsed !== "false" || !restored || !closed) errors.push({ device, anchor, expanded, collapsed, restored, closed });
    if (closed) await trigger.click();
    await add.waitFor();
    const box = await menu.boundingBox();
    const hit = await add.evaluate(el => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    });
    console.log(device, anchor, box, { hit });
    if (dir) await page.screenshot({ path: join(dir, device + "-" + anchor + ".png") });
    if (!hit || box.x < 0 || box.y < 0 || box.x + box.width > width || box.y + box.height > height) {
      errors.push({ device, anchor, box, hit });
      await trigger.click();
    } else {
      if (device === "mobile") await add.tap();
      else {
        await page.keyboard.press("Tab");
        assert.ok(await add.evaluate(el => document.activeElement === el));
        await page.keyboard.press("Enter");
      }
      await page.locator("#clientName").waitFor();
    }
  }
}

async function filterVideo(page) {
  const search = page.getByRole("searchbox", { name: "Buscar video", exact: true });
  await search.fill("ausente");
  assert.ok(await search.evaluate(el => document.activeElement === el));
  await page.locator("#ppGrid [role=option]").waitFor({ state: "detached" });
  await search.fill("Demo");
  await page.locator("#ppGrid [role=option]").waitFor();
}

async function checkMusic(page, device) {
  await filterVideo(page);
  await page.locator("#ppGrid [role=option]").click();
  await page.getByRole("button", { name: "Cambiar la música", exact: true }).click();
  const music = page.locator("#ppMus"), song = page.locator("#ppCancion");
  assert.ok(await music.evaluate(el => document.activeElement === el));
  await music.selectOption({ label: "Una canción de mi biblioteca" });
  await song.selectOption({ label: "Segunda pista" });
  assert.equal(await song.inputValue(), "pista-2");
  assert.ok(await page.locator("#ppMusFile").isHidden());
  for (const control of [music, song, page.locator("#ppNmus"), page.locator("#ppGo")]) {
    await control.click({ trial: true });
  }
  if (dir) await page.screenshot({ path: join(dir, device + "-music.png") });
  assert.ok(await page.locator("#main").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
}

async function checkOpenRace(page) {
  const a = fixtures["/api/videos"].videos[0], b = { ...a, path: "otro.mp4", name: "Otro" };
  await page.route(origin + "/api/videos", r => r.fulfill({ json: { videos: [a, b] } }));
  await page.reload();
  const open = "**/api/post/open?*", first = page.locator('#ppGrid [data-p="demo.mp4"]');
  const second = page.locator('#ppGrid [data-p="otro.mp4"]'), player = page.locator("#ppForm video");
  await first.click();
  await player.waitFor();
  await page.locator("#ppBlink").fill("2, 4");
  await page.route(open, r => r.fulfill({ json: { error: "Apertura fallida" } }), { times: 1 });
  await second.click();
  await page.getByText("Apertura fallida", { exact: false }).waitFor();
  assert.equal(await first.getAttribute("aria-selected"), "true");
  assert.equal(await second.getAttribute("aria-selected"), "false");
  assert.match(await player.getAttribute("src"), /demo\.mp4/);
  assert.equal(await page.locator("#ppBlink").inputValue(), "2, 4");
  assert.ok(await page.locator("#ppGo").isEnabled());
  if (dir) await page.screenshot({ path: join(dir, "open-error.png") });

  let hold;
  const delayed = new Promise(resolve => { hold = resolve; });
  await page.route(open, r => hold(r), { times: 1 });
  await first.click();
  const slow = await delayed;
  assert.ok(await page.locator("#ppGo").isDisabled());
  const data = fixtures["/api/post/open"];
  await page.route(open, r => r.fulfill({ json: { ...data, video: "output/otro.mp4" } }), { times: 1 });
  await second.click();
  await page.locator('#ppForm video[src*="otro.mp4"]').waitFor();
  const done = page.waitForEvent("requestfinished", r => r === slow.request());
  await slow.fulfill({ json: data });
  await done;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await second.getAttribute("aria-selected"), "true");
  if (dir) await page.screenshot({ path: join(dir, "open-race.png") });
  if (!(await player.getAttribute("src")).includes("otro.mp4")) errors.push("Otro seleccionado pero Demo restaurado");
}

const browser = await chromium.launch({
  headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  args: ["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"],
});
try {
  for (const [device, width, height] of [["desktop", 1440, 900], ["mobile", 390, 844], ["tablet", 900, 900]]) {
    const mobile = device === "mobile";
    const context = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, serviceWorkers: "block", reducedMotion: "reduce" });
    await context.route("**/*", respond);
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.on("pageerror", e => { console.error(e.message); errors.push(e.message); });
    page.on("console", m => {
      if (m.type() === "error" && !(m.location().url === origin + "/api/post/list" && m.text().includes("500"))) errors.push(m.text());
    });
    await page.goto(origin);
    if (device === "desktop") {
      await page.route(origin + "/api/post/list", route => route.fulfill({ status: 500, json: { error: "Fallo simulado" } }), { times: 1 });
    }
    for (const [view, button, ready] of [
      ["inicio", null, ".vcard"],
      ["hacer", '.nav2 [data-tab="hacer"]', '.hub-card[data-go="reel"]'],
      ["clientes", '.nav2 [data-tab="clientes"]', "#clientName"],
      ["videos", '.nav2 [data-tab="biblioteca"]', "#vGrid .vcard"],
      ["post", '#v-videos .subtabs [data-go="post"]', "#ppGrid [role=option]"],
    ]) {
      if (view === "hacer") await page.locator(button).press("Enter");
      else if (button) await page.locator(button).click();
      await page.locator("#v-" + view + " " + ready).waitFor({ state: "visible" });
      if (view === "post" && device === "desktop") {
        const retry = page.locator("#v-post [role=alert] #ppRetry");
        await retry.waitFor();
        assert.ok(await page.locator("#ppGrid [role=option]").isDisabled());
        if (dir) await page.screenshot({ path: join(dir, "desktop-retry.png") });
        await filterVideo(page);
        await retry.click();
        await retry.waitFor({ state: "detached" });
        await page.locator("#ppGrid [role=option]:enabled").waitFor();
        assert.equal(await page.locator("#ppQ").inputValue(), "Demo");
      }
      if (view === "inicio") await page.locator("#v-inicio .runrow").getByText("Estudio · Prueba").waitFor();
      assert.doesNotMatch(await page.locator("#v-" + view).innerText(), /\b(NaN|undefined|Invalid Date)\b/);
      assert.equal(new URL(page.url()).hash, "#/" + view);
      const overflow = await page.locator("html, #main, .view:not([hidden])").evaluateAll(els =>
        els.map(e => [e.id || e.tagName, e.scrollWidth - e.clientWidth]).filter(([, px]) => px > 1));
      console.log(device, view, "overflow:", overflow);
      if (overflow.length) errors.push({ device, view, overflow });
      if (dir) await page.screenshot({ path: join(dir, device + "-" + view + ".png"), animations: "disabled" });
    }
    await checkMusic(page, device);
    if (device === "desktop") await checkOpenRace(page);
    await checkNavigation(page, device, width, height);
    await context.close();
  }
} finally {
  await browser.close();
}
assert.deepEqual(errors, []);
