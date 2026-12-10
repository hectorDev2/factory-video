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
const esProyecto = (u) => /flow\.google\.com\/(?:[a-z-]+\/)?project\/[\w-]+/.test(String(u ?? ""));

let ctx = null, page = null;
async function pagina() {
  if (page && !page.isClosed()) return page;
  const { chromium } = await import("playwright");
  if (!ctx) {
    ctx = await chromium.launchPersistentContext(PERFIL, {
      executablePath: fs.existsSync(BRAVE) ? BRAVE : undefined, headless: false, viewport: { width: 1280, height: 800 }, acceptDownloads: true,
      ignoreDefaultArgs: ["--use-mock-keychain", "--password-store=basic"],   // que Brave use el llavero real, como tu Brave de siempre
    });
    ctx.on("close", () => { ctx = null; page = null; });
  }
  // UNA sola pestaña: se usa la primera y se cierran las demás (la de inicio, restauradas o ventanas emergentes).
  const todas = ctx.pages();
  page = todas[0] ?? await ctx.newPage();
  for (const x of todas.slice(1)) await x.close().catch(() => {});
  if (!ctx.__unaPestana) { ctx.__unaPestana = true; ctx.on("page", (x) => { if (x !== page) x.close().catch(() => {}); }); }
  page.setDefaultTimeout(20000);
  return page;
}
/** Cierra el navegador del piloto (al terminar toda la película). */
export async function cerrar() { try { await ctx?.close(); } catch {} ctx = null; page = null; }

class Falla extends Error { constructor(error, detalle) { super(detalle ?? error); this.error = error; this.detalle = detalle; } }
const pausar = (ms) => new Promise((r) => setTimeout(r, ms));
async function texto(p) { return (await p.locator("body").innerText({ timeout: 4000 }).catch(() => "")) || ""; }

/** Mira la pantalla: sin sesión → pide iniciar sesión; sin créditos → lo dice; verificación → la cede al usuario. */
async function vigilar(p, donde) {
  const u = p.url();
  if (/accounts\.google\.com/.test(u) || /flow\.google\.com\/about/.test(u)) throw new Falla("verificacion", "Flow no tiene tu sesión en el perfil del piloto: corre «node flow-login.mjs», inicia sesión y vuelve a lanzar.");
  const t = await texto(p);
  if (/sin cr[eé]ditos|no tienes (suficientes )?cr[eé]ditos|cr[eé]ditos insuficientes|alcanzaste el l[ií]mite|not enough credits/i.test(t)) throw new Falla("creditos", `Sin créditos (${donde})`);
  if (/captcha|no soy un robot|actividad inusual|unusual traffic|verifica que eres/i.test(t)) throw new Falla("verificacion", `Verificación pendiente (${donde})`);
}
async function foto(p, nombre, dir) { try { const f = path.join(dir ?? path.join(ROOT, "temporal"), nombre); fs.mkdirSync(path.dirname(f), { recursive: true }); await p.screenshot({ path: f }); return f; } catch { return null; } }
/** Un paso; si falla guarda una captura para diagnosticar y lo reporta como error de interfaz (el piloto te pide ayuda). */
async function paso(p, nombre, fn, dir) {
  try { await vigilar(p, nombre); return await fn(); }
  catch (e) {
    if (e instanceof Falla) throw e;
    const f = await foto(p, `fallo-${nombre.replace(/\W+/g, "-")}.png`, dir);
    throw new Falla("interfaz", `No pude «${nombre}»: ${String(e.message).split("\n")[0]}${f ? ` (captura: ${path.relative(ROOT, f)})` : ""}`);
  }
}

// ---------- piezas ----------
const titulo = async (p, t) => { const b = p.getByRole("textbox", { name: /texto editable|editable text/i }).first(); if (!(await b.isVisible().catch(() => false))) return; if ((await b.inputValue().catch(() => "")) === t) return; await b.click(); await p.keyboard.press("Meta+A"); await p.keyboard.press("Control+A"); await p.keyboard.type(t); await p.keyboard.press("Enter"); await pausar(800); };

async function abrirFlow(p, c) {
  const idx = /^\d+$/.test(String(c.cuenta)) ? `?authuser=${c.cuenta}` : "";
  if (c.proyecto && esProyecto(c.proyecto)) await p.goto(c.proyecto + idx, { waitUntil: "domcontentloaded" });
  else {
    await p.goto("https://flow.google.com/" + idx, { waitUntil: "domcontentloaded" });
    await vigilar(p, "abrir Flow");
    await p.getByText(/proyecto nuevo|new project/i).first().click();
    await p.waitForURL(/\/project\//, { timeout: 30000 });
  }
  await pausar(2500); await vigilar(p, "abrir el proyecto");
}

async function abrirColeccion(p, c) {
  if (c.coleccion) { await p.goto(c.coleccion, { waitUntil: "domcontentloaded" }); await pausar(2000); return; }
  const ya = p.getByText(c.tituloColeccion, { exact: true }).first();
  if (!(await ya.isVisible().catch(() => false))) {
  await p.getByRole("button", { name: /crear colecci[oó]n/i }).first().click();     // el «+» junto a Biblioteca
  await pausar(800);
  await p.keyboard.type(c.tituloColeccion);                                          // el nombre llega seleccionado
  await p.keyboard.press("Enter"); await pausar(1200);
  }
  await p.getByText(c.tituloColeccion, { exact: true }).first().click();             // abrirla desde la barra lateral
  await p.waitForURL(/\/collection\//, { timeout: 15000 });
}

async function renombrarColeccion(p, t) {
  await p.getByRole("button", { name: /m[aá]s opciones para/i }).first().click();
  await p.getByRole("menuitem", { name: /cambiar nombre/i }).or(p.getByText(/^Cambiar nombre$/)).first().click();
  await pausar(400); await p.keyboard.press("Meta+A"); await p.keyboard.press("Control+A"); await p.keyboard.type(t); await p.keyboard.press("Enter"); await pausar(800);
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
  await paso(p, "poner el título del proyecto", () => titulo(p, c.titulo), c.dirFallos);
  await paso(p, "abrir la colección", () => abrirColeccion(p, c), c.dirFallos);
  const coleccion = p.url();
  if (!/\/collection\//.test(coleccion)) throw new Falla("interfaz", "No llegué a la colección (la URL no contiene /collection/)");
  const reusar = process.env.FLOW_REUSAR_IMAGEN === "1" && await hayTarjeta(p);
  if (!reusar) await paso(p, "modo Imagen", () => modo(p, "Imagen"), c.dirFallos);
  if (!reusar) await paso(p, "escribir el prompt de la imagen", async () => {
    const caja = p.getByRole("textbox", { name: /qu[eé] quieres crear/i }).first();
    await caja.click(); await caja.fill(una(c.promptImagen));
    await p.getByRole("button", { name: /iniciar generaci[oó]n/i }).first().click();   // UNA sola vez
  }, c.dirFallos);
  if (!reusar) await paso(p, "esperar la imagen", async () => { await pausar(4000); if (!(await esperarSinPorcentaje(p, 180000))) throw new Error("la imagen no terminó en 3 min"); }, c.dirFallos);
  await paso(p, "abrir la imagen generada", async () => { await abrirTarjeta(p); await p.waitForURL(/\/edit\//, { timeout: 20000 }); await pausar(2500); }, c.dirFallos);
  const imagenUrl = p.url();
  await imagenGrande(p, c.destinoFoto);
  return { coleccion, imagenUrl, proyecto: imagenUrl.replace(/\/edit\/.*/, "") };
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
  await p.getByRole("button", { name: /descargar|download/i }).first().click();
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
