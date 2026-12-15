// Motor Playwright del piloto de Flow: UN solo Brave (perfil .flow-perfil) y UNA sola pestaña para toda la película.
// Sin IA en cada escena: hace imagen → animar (Veo 3.1 Lite) → descargar con los controles de Flow, y no cierra la pestaña entre escenas.
// Requiere haber iniciado sesión una vez en ese perfil:  node flow-login.mjs   (y comprobar con  node flow-sesion.mjs).
// Tiene la misma interfaz que flow-brave.mjs: etapa({ tipo: "escena" | "imagen" | "animar" | "descargar", … }) → { ok, … } | { error, detalle }.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PERFIL = path.join(ROOT, ".flow-perfil");
const BRAVE = "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser";
const una = (t) => String(t ?? "").replace(/\s*\n\s*/g, " ").replace(/\s{2,}/g, " ").trim();
const esProyecto = (u) => /flow\.google\.com\/(?:[a-z-]+\/(?:\d+\/)?)?project\/[\w-]+/.test(String(u ?? ""));

let ctx = null, page = null, navegador = null;
export const PUERTO = 9333;
const vivo = async () => { try { return (await fetch(`http://127.0.0.1:${PUERTO}/json/version`, { signal: AbortSignal.timeout(1500) })).ok; } catch { return false; } };

/** Abre el Brave del piloto como un Brave NORMAL (sin banderas de automatización: Google no le cierra la sesión) con un puerto local para que el piloto se conecte. */
export async function abrirBrave() {
  if (await vivo()) return;
  const { spawn } = await import("node:child_process");
  spawn("open", ["-n", "-a", "Brave Browser", "--args", `--user-data-dir=${PERFIL}`, `--remote-debugging-port=${PUERTO}`, "--remote-debugging-address=127.0.0.1", "--no-first-run", "--no-default-browser-check", "https://flow.google.com/"], { detached: true, stdio: "ignore" }).unref();
  for (let i = 0; i < 40 && !(await vivo()); i++) await new Promise((r) => setTimeout(r, 500));
  if (!(await vivo())) throw new Falla("verificacion", "No pude abrir el Brave del piloto (puerto " + PUERTO + ").");
}

async function pagina() {
  if (page && !page.isClosed()) return page;
  const { chromium } = await import("playwright");
  if (!navegador?.isConnected()) { await abrirBrave(); navegador = await chromium.connectOverCDP(`http://127.0.0.1:${PUERTO}`); ctx = navegador.contexts()[0]; }
  // UNA pestaña: la de Flow que ya esté abierta; si no, se crea una. Las demás pestañas del navegador no se tocan.
  page = ctx.pages().find((x) => /flow\.google\.com/.test(x.url())) ?? await ctx.newPage();
  page.setDefaultTimeout(20000);
  // Con DevTools abierto sobre la página, los clics de ratón del puerto de depuración se cuelgan para siempre: se cierra cualquier DevTools
  for (const x of ctx.pages()) if (/^devtools:/.test(x.url())) { console.log("   · cierro DevTools (bloquea los clics)"); await x.close().catch(() => {}); }
  // Flow anima casi todo (carrusel, paneles) y los clics «reales» de Playwright esperan a que se queden quietos: si en 6 s no entra, el clic se hace desde dentro de la página
  const Loc = page.locator("body").constructor;
  if (!Loc.__clicJS) {
    Loc.__clicJS = true; const original = Loc.prototype.click;
    Loc.prototype.click = async function (opts) {
      try { return await original.call(this, { ...opts, timeout: Math.min(opts?.timeout ?? 20000, 6000) }); }
      catch (e) {
        if (!/Timeout/i.test(String(e.message))) throw e;
        // clic de ratón REAL en el centro del elemento (Flow ignora los clics sintéticos en «Iniciar generación»); si no tiene caja, clic desde la página
        const loc = this.first(); const b = await loc.boundingBox().catch(() => null);
        if (b && b.width > 0) { await this.page().mouse.click(b.x + b.width / 2, b.y + b.height / 2); return; }
        return loc.evaluate((el) => (el.closest("button,[role=button],a") ?? el).click());
      }
    };
  }
  try {   // la ventana del piloto suele abrir pequeña (950×568) y Flow esconde botones: se agranda una vez
    const cdp = await ctx.newCDPSession(page); const { windowId } = await cdp.send("Browser.getWindowForTarget");
    await cdp.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal", left: 0, top: 30, width: 1440, height: 900 } }); await cdp.detach();
  } catch {}
  return page;
}
/** Cuentas de Google con sesión en el Brave del piloto: [{ idx, email }]. Se miran /u/0 … /u/5 y se quedan las que Flow reconoce (sin repetir correos). */
export async function cuentasConSesion(max = 6) {
  const p = await pagina(), vistas = new Map();
  for (let i = 0; i < max; i++) {
    await p.goto(`https://flow.google.com/u/${i}/`, { waitUntil: "domcontentloaded" }).catch(() => {});
    await pausar(3500);
    if (/accounts\.google\.com|\/about/.test(p.url())) continue;
    const et = await p.getByRole("button", { name: /cuenta de google|google account/i }).first().getAttribute("aria-label", { timeout: 6000 }).catch(() => null);
    const email = et?.match(/[\w.+-]+@[\w.-]+/)?.[0]?.toLowerCase();
    if (email && !vistas.has(email)) vistas.set(email, i);
  }
  return [...vistas].map(([email, idx]) => ({ idx, email }));
}

/** Cierra el navegador del piloto (al terminar toda la película). */
export async function cerrar() { try { await navegador?.close(); } catch {} navegador = null; ctx = null; page = null; }   // solo se desconecta: el Brave sigue abierto con tu sesión

class Falla extends Error { constructor(error, detalle) { super(detalle ?? error); this.error = error; this.detalle = detalle; } }
const pausar = (ms) => new Promise((r) => setTimeout(r, ms));
async function texto(p) { return (await p.locator("body").innerText({ timeout: 4000 }).catch(() => "")) || ""; }

/** Mira la pantalla: sin sesión → pide iniciar sesión; sin créditos → lo dice; verificación → la cede al usuario. */
async function vigilar(p, donde) {
  const u = p.url();
  if (/accounts\.google\.com/.test(u) || /flow\.google\.com\/about/.test(u)) throw new Falla("verificacion", "Flow no tiene tu sesión en el perfil del piloto: corre «node flow-login.mjs», inicia sesión y vuelve a lanzar.");
  if (await p.locator(".credit-banner-error").first().isVisible().catch(() => false)) throw new Falla("creditos", `Sin créditos (${donde})`);   // «Te quedaste sin créditos de Google Flow…»
  const t = await texto(p);
  if (/sin cr[eé]ditos|no tienes (suficientes )?cr[eé]ditos|cr[eé]ditos insuficientes|alcanzaste el l[ií]mite|not enough credits/i.test(t)) throw new Falla("creditos", `Sin créditos (${donde})`);
  if (/captcha|no soy un robot|actividad inusual|unusual traffic|verifica que eres/i.test(t)) throw new Falla("verificacion", `Verificación pendiente (${donde})`);
}
async function foto(p, nombre, dir) { try { const f = path.join(dir ?? path.join(ROOT, "temporal"), nombre); fs.mkdirSync(path.dirname(f), { recursive: true }); await p.screenshot({ path: f }); return f; } catch { return null; } }
/** Un paso; si falla guarda una captura para diagnosticar y lo reporta como error de interfaz (el piloto te pide ayuda). */
async function paso(p, nombre, fn, dir) {
  try {
    console.log(`   · ${nombre}…`);
    const abre = nombre === "abrir el proyecto";           // esta etapa NAVEGA: antes de ella la pestaña aún es la de la cuenta anterior (su aviso de créditos no cuenta)
    if (!abre) await vigilar(p, nombre);
    const r = await fn();
    if (abre) await vigilar(p, nombre);
    return r;
  }
  catch (e) {
    if (e instanceof Falla) throw e;
    const f = await foto(p, `fallo-${nombre.replace(/\W+/g, "-")}.png`, dir);
    throw new Falla("interfaz", `No pude «${nombre}»: ${String(e.message).split("\n")[0]}${f ? ` (captura: ${path.relative(ROOT, f)})` : ""}`);
  }
}

// ---------- piezas ----------
const titulo = async (p, t) => { const b = p.getByRole("textbox", { name: /texto editable|editable text/i }).first(); if (!(await b.isVisible().catch(() => false))) return; if ((await b.inputValue().catch(() => "")) === t) return; await b.click({ timeout: 4000 }); await p.keyboard.press("Meta+A"); await p.keyboard.press("Control+A"); await p.keyboard.type(t); await p.keyboard.press("Enter"); await pausar(800); };

/** Flow elige la cuenta por la ruta: https://flow.google.com/u/1/project/<id> (cuenta número 1). Sin número, la cuenta activa. */
const conCuenta = (url, cuenta) => { if (!/^\d+$/.test(String(cuenta))) return url; return String(url).replace(/^(https:\/\/flow\.google\.com)(?:\/u\/\d+)?(\/|$)/, `$1/u/${cuenta}$2`); };

async function abrirFlow(p, c) {
  if (c.proyecto && esProyecto(c.proyecto)) await p.goto(conCuenta(c.proyecto, c.cuenta), { waitUntil: "domcontentloaded" });
  else {
    await p.goto(conCuenta("https://flow.google.com/", c.cuenta), { waitUntil: "domcontentloaded" });
    await pausar(2500); await vigilar(p, "abrir Flow");
    // el banner promocional (carrusel) mueve el botón «Proyecto nuevo»: se cierra y se pulsa el botón por su clase
    await p.getByRole("button", { name: /descartar banner/i }).first().click({ timeout: 2500 }).catch(() => {});
    await pausar(800);
    // «Proyecto nuevo» es un botón o, en cuentas sin proyectos, una tarjeta que se mueve sobre el carrusel: se busca por el texto y se pulsa sin esperar a que se quede quieta
    // en la portada nueva de Flow el botón vive en la pestaña «Proyectos»
    if (!(await p.getByText(/^\s*Proyecto nuevo\s*$/i).first().isVisible().catch(() => false))) { await p.getByText(/^\s*Proyectos\s*$/).first().click({ timeout: 4000 }).catch(() => {}); await pausar(1500); }
    const nuevo = p.getByText(/^\s*Proyecto nuevo\s*$/i).first();
    await nuevo.waitFor({ state: "visible", timeout: 15000 });
    // clic desde dentro de la página: el carrusel anima la tarjeta y los clics «reales» esperan a que se quede quieta (comprobado: este sí funciona)
    await p.evaluate(() => { const e = [...document.querySelectorAll("*")].find((x) => x.children.length === 0 && /^\s*Proyecto nuevo\s*$/i.test(x.textContent)); (e?.closest("button,[role=button],a") ?? e)?.click(); });
    await p.waitForURL(/\/project\//, { timeout: 30000 });
    c.onProyecto?.(p.url());
  }
  await pausar(2500); await vigilar(p, "abrir el proyecto");
}

async function abrirColeccion(p, c) {
  if (c.coleccion) { await p.goto(conCuenta(c.coleccion, c.cuenta), { waitUntil: "domcontentloaded" }); await pausar(2000); return; }
  const nombre = c.tituloColeccion, plano = (t) => String(t).replace(/\s+/g, "");
  const existe = () => p.evaluate((n) => [...document.querySelectorAll("*")].some((e) => e.children.length === 0 && e.textContent.replace(/\s+/g, "") === n), plano(nombre));
  if (!(await existe())) {                               // crearla (el «+» junto a Biblioteca); el nombre llega seleccionado
    await p.getByRole("button", { name: /crear colecci[oó]n/i }).first().click();
    await pausar(900); await p.keyboard.type(nombre); await p.keyboard.press("Enter"); await pausar(1800);
    if (!(await existe())) throw new Error("no se creó la colección «" + nombre + "»");
  }
  // entrar: clic de RATÓN real sobre el nombre (barra lateral primero, luego la tarjeta del centro)
  for (let i = 0; i < 4; i++) {
    const pos = await p.evaluate(({ n, i }) => {
      const r = [...document.querySelectorAll("*")].filter((e) => e.children.length === 0 && e.textContent.replace(/\s+/g, "") === n).map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0 && b.height > 0).sort((a, b) => a.x - b.x);
      const x = r[i % Math.max(1, r.length)]; return x ? { x: x.x + x.width / 2, y: x.y + x.height / 2 } : null;
    }, { n: plano(nombre), i });
    console.log(`   · clic en «${nombre}» (intento ${i + 1}, ${pos ? Math.round(pos.x) + "," + Math.round(pos.y) : "no lo veo"})`);
    if (pos) await p.mouse.click(pos.x, pos.y);
    if (await p.waitForURL(/\/collection\//, { timeout: 6000 }).then(() => true).catch(() => false)) return;
  }
  throw new Error("no pude entrar en la colección «" + nombre + "»");
}

async function renombrarColeccion(p, t) {
  // SOLO el menú de la colección («Más opciones para <colección>»), nunca el del proyecto («…para el proyecto»), que tiene «Borrar»
  await p.getByRole("button", { name: /m[aá]s opciones para(?! el proyecto)/i }).first().click();
  await p.getByRole("menuitem", { name: /cambiar nombre/i }).first().click();
  await p.waitForSelector("input:focus, textarea:focus, [contenteditable='true']:focus", { timeout: 6000 });   // solo se escribe si hay un campo de texto activo
  await pausar(300); await p.keyboard.press("Meta+A"); await p.keyboard.press("Control+A"); await p.keyboard.type(t); await p.keyboard.press("Enter"); await pausar(800);
}

async function modo(p, cual) {            // «Imagen» | «Video» en el panel de ajustes de la barra de crear
  await p.getByRole("button", { name: /bot[oó]n de configuraci[oó]n|settings/i }).first().click();
  await p.getByText(cual, { exact: true }).first().click({ timeout: 4000 }).catch(() => {});   // ya suele estar en este modo
  await pausar(400); await p.keyboard.press("Escape");
}

async function esperarSinPorcentaje(p, ms) {
  const fin = Date.now() + ms;
  while (Date.now() < fin) {
    await vigilar(p, "generando");
    const gen = await p.evaluate(() => [...document.querySelectorAll("body *")].some((e) => e.children.length === 0 && /^\d{1,2}%$/.test(e.textContent.trim())));
    if (!gen) return true;
    await pausar(3000);
  }
  return false;
}

async function imagenGrande(p, destino) {   // captura de la imagen más grande de la pantalla
  const r = await p.evaluate(() => { let b = null; for (const i of document.querySelectorAll("img")) { const x = i.getBoundingClientRect(), a = x.width * x.height; if (x.width > 120 && (!b || a > b.a)) b = { a, x: x.x, y: x.y, width: x.width, height: x.height }; } return b; });
  if (destino) { fs.mkdirSync(path.dirname(destino), { recursive: true }); await p.screenshot(r ? { path: destino, clip: { x: Math.max(0, r.x), y: Math.max(0, r.y), width: r.width, height: r.height } } : { path: destino }); }
}

/** Tarjeta más reciente de la colección: <img class="image" data-media-id="…" alt="Tarjeta que muestra…"> (la primera de la cuadrícula). */
const TARJETA = "img.image[data-media-id], [data-media-id]";
async function abrirTarjeta(p, tipo = "imagen") {
  const t = tipo === "video" ? p.locator("flow-video-tile").first() : p.locator(TARJETA).first();     // la tarjeta de video es <flow-video-tile>
  await t.waitFor({ state: "visible", timeout: 20000 });
  await t.click();
}
const hayTarjeta = (p) => p.locator(TARJETA).first().isVisible().catch(() => false);

async function parteImagen(p, c) {
  await paso(p, "abrir el proyecto", () => abrirFlow(p, c), c.dirFallos);
  // (no se renombra el proyecto: es solo estético y su botón «⋮» abre un menú con «Borrar»)
  c.onProyecto?.(p.url());
  await paso(p, "abrir la colección", () => abrirColeccion(p, c), c.dirFallos);
  const coleccion = p.url();
  if (!/\/collection\//.test(coleccion)) throw new Falla("interfaz", "No llegué a la colección (la URL no contiene /collection/)");
  const reusar = process.env.FLOW_REUSAR_IMAGEN === "1" && await hayTarjeta(p);
  if (!reusar) await paso(p, "modo Imagen", () => modo(p, "Imagen"), c.dirFallos);
  const antesImg = await p.locator(TARJETA).count();
  if (!reusar) await paso(p, "escribir el prompt de la imagen", async () => {
    const caja = p.getByRole("textbox", { name: /qu[eé] quieres crear/i }).first();
    await caja.click(); await caja.fill(una(c.promptImagen)); await pausar(1500);
    if (!(await caja.innerText().catch(() => "")).trim()) { await caja.click(); await p.keyboard.insertText(una(c.promptImagen)); await pausar(1500); }   // el cuadro a veces ignora fill()
    await p.getByRole("button", { name: /iniciar generaci[oó]n/i }).first().click();   // UNA sola vez
  }, c.dirFallos);
  if (!reusar) await paso(p, "esperar la imagen", async () => {
    const fin = Date.now() + 180000;
    while ((await p.locator(TARJETA).count()) <= antesImg) { if (Date.now() > fin) throw new Error("no apareció la imagen nueva (¿se envió el prompt?)"); await vigilar(p, "generando la imagen"); await pausar(2500); }
    if (!(await esperarSinPorcentaje(p, 120000))) throw new Error("la imagen no terminó en 2 min");
  }, c.dirFallos);
  await paso(p, "abrir la imagen generada", async () => { await abrirTarjeta(p); await p.waitForURL(/\/edit\//, { timeout: 20000 }); await pausar(2500); }, c.dirFallos);
  const imagenUrl = p.url();
  await imagenGrande(p, c.destinoFoto);
  return { coleccion, imagenUrl, proyecto: imagenUrl.replace(/\/edit\/.*/, "") };
}

/** Escena DIRECTA: sin imagen previa. Modo Video (Veo 3.1 Lite, 720p, 8 s, ≤10 créditos) con el prompt completo (bloque base + escena + movimiento). */
async function parteDirecto(p, c) {
  await paso(p, "abrir el proyecto", () => abrirFlow(p, c), c.dirFallos);
  c.onProyecto?.(p.url());
  await paso(p, "abrir la colección", () => abrirColeccion(p, c), c.dirFallos);
  const coleccion = p.url();
  if (!/\/collection\//.test(coleccion)) throw new Falla("interfaz", "No llegué a la colección (la URL no contiene /collection/)");
  await paso(p, "modo Video: Veo 3.1 Lite, 720p y costo", async () => {
    await p.getByRole("button", { name: /bot[oó]n de configuraci[oó]n|settings/i }).first().click();
    await pausar(700);
    await p.getByText("Video", { exact: true }).first().click({ timeout: 5000 });
    await pausar(900);
    const t = await texto(p);
    const chip = await p.locator("button", { hasText: /Video\s*·/ }).first().innerText().catch(() => "");
    if (!/Veo 3\.1\s*-?\s*Lite/i.test(t)) throw new Error("el modelo no es «Veo 3.1 - Lite»");
    if (!/720p/.test(chip)) throw new Error(`la resolución quedó en «${chip}», no en 720p`);
    const costo = Number(t.match(/usar[aá]\s+(\d+)\s+cr[eé]ditos/i)?.[1] ?? NaN);
    if (Number.isFinite(costo) && costo > 10) throw new Error(`cuesta ${costo} créditos (> 10)`);
    await p.keyboard.press("Escape");
  }, c.dirFallos);
  const antes = await contarVideos(p, coleccion);
  await paso(p, "escribir el prompt del video y generar", async () => {
    const caja = p.getByRole("textbox", { name: /qu[eé] quieres crear/i }).first();
    await caja.click(); await caja.fill(una(c.promptDirecto));
    await p.getByRole("button", { name: /iniciar generaci[oó]n/i }).first().click();   // UNA sola vez
  }, c.dirFallos);
  return { coleccion, antes, proyecto: coleccion.replace(/\/collection\/.*/, "") };
}
async function parteAnimar(p, c, imagenUrl) {
  if (!/\/edit\//.test(p.url()) || p.url() !== imagenUrl) await p.goto(imagenUrl, { waitUntil: "domcontentloaded" });
  await pausar(2500);
  await paso(p, "pulsar Animar", async () => {
    const b = p.getByRole("button", { name: /^Animar$/ }).first();
    await b.waitFor({ state: "visible" });
    for (let i = 0; i < 40 && (await b.isDisabled()); i++) await pausar(1500);
    await b.click(); await pausar(1000);
  }, c.dirFallos);
  await paso(p, "elegir Veo 3.1 Lite, 720p y comprobar el costo", async () => {
    const caja = p.getByRole("textbox", { name: /c[oó]mo deber[ií]a moverse/i }).first();
    await caja.waitFor({ state: "visible" });
    await p.locator("button", { hasText: /Video\s*·/ }).first().click();           // chip de ajustes: «Video · 360p · 8 s»
    await pausar(800);
    const panel = async () => (await texto(p));
    if (!/Veo 3\.1\s*-?\s*Lite/i.test(await panel().then((t) => t.split("9:16").pop() ?? ""))) {
      await p.locator("button,[role=combobox],[role=button]", { hasText: /Omni|Veo/ }).last().click({ timeout: 8000 });   // desplegable del modelo
      await pausar(600);
      await p.locator("[role=option],[role=menuitem],mat-option", { hasText: /Veo 3\.1\s*-?\s*Lite/i }).first().click({ timeout: 8000 });
      await pausar(800);
    }
    await p.getByText("720p", { exact: true }).last().click({ timeout: 4000 }).catch(() => {});
    await pausar(600);
    const t = await panel();
    const costo = Number(t.match(/usar[aá]\s+(\d+)\s+cr[eé]ditos/i)?.[1] ?? NaN);
    const chip = await p.locator("button", { hasText: /Video\s*·/ }).first().innerText().catch(() => "");
    if (!/720p/.test(chip)) throw new Error(`la resolución quedó en «${chip}», no en 720p`);
    if (!/Veo 3\.1\s*-?\s*Lite/i.test(t)) throw new Error("no pude dejar el modelo en «Veo 3.1 - Lite»");
    if (Number.isFinite(costo) && costo > 10) throw new Error(`cuesta ${costo} créditos (> 10)`);
    await p.keyboard.press("Escape");
  }, c.dirFallos);
  await paso(p, "escribir el prompt de animación y generar", async () => {
    const caja = p.getByRole("textbox", { name: /c[oó]mo deber[ií]a moverse/i }).first();
    await caja.click(); await caja.fill(una(c.prompt));
    await p.getByRole("button", { name: /iniciar generaci[oó]n|generar|enviar/i }).last().click().catch(() => p.keyboard.press("Enter"));
  }, c.dirFallos);
}

const contarVideos = async (p, col) => { await p.goto(col, { waitUntil: "domcontentloaded" }); await pausar(3500); return p.locator("flow-video-tile").count(); };

/** Espera a que la colección tenga un video MÁS que antes (el nuevo) y lo abre; nunca abre uno anterior. */
async function esperarVideoYAbrir(p, c) {
  await pausar(10000);
  const fin = Date.now() + 9 * 60000;
  for (;;) {                                           // Veo tarda 1–5 min
    await vigilar(p, "esperando el video");
    if ((await contarVideos(p, c.coleccionUrl)) > (c.antes ?? 0)) break;
    if (Date.now() > fin) throw new Error("el video nuevo no apareció en 9 min");
    await pausar(15000);
  }
  await abrirTarjeta(p, "video");
  await p.waitForURL(/\/edit\//, { timeout: 20000 }); await pausar(2500);
  // la tarjeta aparece en cuanto EMPIEZA a generarse (con «32 %»): se espera a que termine antes de descargar
  if (!(await esperarSinPorcentaje(p, Math.max(60000, fin - Date.now() + 4 * 60000)))) throw new Error("el video no terminó de generarse");
  await pausar(2000);
  if (!(await p.locator("video").first().isVisible().catch(() => false))) throw new Error("la tarjeta abierta no es un video");
  return p.url();
}

async function descargar(p, destino) {
  await p.getByRole("button", { name: /descargar|download/i }).first().click({ timeout: 6 * 60000 });   // deshabilitado mientras se genera: Playwright espera a que se habilite
  await pausar(600);
  const [d] = await Promise.all([p.waitForEvent("download", { timeout: 90000 }), p.getByText(/Tamaño original/i).first().click()]);   // «720p · Tamaño original»
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  await d.saveAs(destino);
}

// ---------- interfaz pública ----------
export async function etapa(c, { onLinea = () => {} } = {}) {
  try {
    const p = await pagina();
    if (c.tipo === "imagen") { onLinea("🎭 Playwright: generando la imagen…"); const r = await parteImagen(p, c); return { ok: true, ...r, captura: c.destinoFoto }; }
    if (c.tipo === "animar") {
      onLinea("🎭 Playwright: animando…");
      await parteAnimar(p, c, c.imagenUrl);
      const pag = await esperarVideoYAbrir(p, { ...c, coleccionUrl: c.coleccion });
      if (c.coleccion && c.tituloColeccion) await paso(p, "renombrar la colección", async () => { await p.goto(c.coleccion, { waitUntil: "domcontentloaded" }); await renombrarColeccion(p, c.tituloColeccion); await p.goto(pag, { waitUntil: "domcontentloaded" }); }, c.dirFallos);
      return { ok: true, paginaUrl: pag, enColeccion: true };
    }
    if (c.tipo === "descargar") { await p.goto(c.paginaUrl, { waitUntil: "domcontentloaded" }); await pausar(2500); await paso(p, "descargar el video", () => descargar(p, c.destinoVideo), c.dirFallos); return { ok: true }; }
    if (c.tipo === "escena" && c.directo) {
      onLinea("🎭 Playwright: video directo (sin imagen) con Veo 3.1 Lite…");
      const r = await parteDirecto(p, c);
      onLinea("🎭 Playwright: esperando el video (1–5 min)…");
      const pag = await esperarVideoYAbrir(p, { ...c, coleccionUrl: r.coleccion, antes: r.antes });
      onLinea("🎭 Playwright: descargando…");
      await paso(p, "descargar el video", () => descargar(p, c.destinoVideo), c.dirFallos);
      if (r.coleccion && c.tituloColeccion) { try { await p.goto(r.coleccion, { waitUntil: "domcontentloaded" }); await pausar(1500); await renombrarColeccion(p, c.tituloColeccion); } catch (e) { onLinea(`⚠ No pude renombrar la colección a «${c.tituloColeccion}» (${String(e.message).split("\n")[0]}).`); } }
      return { ok: true, proyecto: r.proyecto, coleccion: r.coleccion, paginaUrl: pag, enColeccion: true, descargado: true, archivo: c.destinoVideo };
    }
    if (c.tipo === "escena") {
      let r = c.imagenUrl ? { imagenUrl: c.imagenUrl, coleccion: c.coleccion, proyecto: c.proyecto } : (onLinea("🎭 Playwright: imagen…"), await parteImagen(p, c));
      onLinea("🎭 Playwright: animando con Veo 3.1 Lite…");
      const antes = r.coleccion ? await contarVideos(p, r.coleccion) : 0;      // videos que ya había (p. ej. de otras escenas)
      await parteAnimar(p, c, r.imagenUrl);
      onLinea("🎭 Playwright: esperando el video (1–5 min)…");
      const pag = await esperarVideoYAbrir(p, { ...c, coleccionUrl: r.coleccion, antes });
      onLinea("🎭 Playwright: descargando…");
      await paso(p, "descargar el video", () => descargar(p, c.destinoVideo), c.dirFallos);
      let enColeccion = true;
      if (r.coleccion && c.tituloColeccion) { try { await p.goto(r.coleccion, { waitUntil: "domcontentloaded" }); await pausar(1500); await renombrarColeccion(p, c.tituloColeccion); } catch (e) { onLinea(`⚠ No pude renombrar la colección a «${c.tituloColeccion}» (${String(e.message).split("\n")[0]}).`); } }
      return { ok: true, proyecto: r.proyecto, coleccion: r.coleccion, imagenUrl: r.imagenUrl, paginaUrl: pag, captura: c.destinoFoto, enColeccion, descargado: true, archivo: c.destinoVideo };
    }
    throw new Falla("interfaz", "etapa desconocida");
  } catch (e) {
    if (e instanceof Falla) return { error: e.error, detalle: e.detalle };
    return { error: "interfaz", detalle: String(e.message).split("\n")[0] };
  }
}
