// Piloto automático de Google Flow: repite lo que harías a mano (imagen → Animar → descargar) para cada clip de un plan
// de docs/flow/*.md, rotando entre tus cuentas de Google cuando una se queda sin créditos o falla.
// Si aparece algo que sólo tú puedes resolver (verificación, captcha, un botón que no encuentra), se detiene, te avisa
// y esperas a que lo arregles en la ventana: al pulsar Enter en la terminal continúa donde se quedó.
//
//   node flow-auto.mjs docs/flow/too-slow.md                  → todos los clips, cuentas 0,1,2,3
//   node flow-auto.mjs docs/flow/too-slow.md --clips 1-3      → sólo esos clips
//   node flow-auto.mjs docs/flow/too-slow.md --cuentas 1,2    → índices de cuenta (flow.google.com/?authuser=N)
//   node flow-auto.mjs docs/flow/too-slow.md --seco           → sólo lee el plan, no abre el navegador
//   node flow-auto.mjs docs/flow/too-slow.md --paso-a-paso    → te muestra cada imagen y cada escena y espera tu visto bueno (en la UI o con Enter)
//   node flow-auto.mjs docs/flow/too-slow.md --solo-imagen    → genera imágenes (0 créditos) y no anima
//   node flow-auto.mjs docs/flow/too-slow.md --motor brave   → en vez de abrir un navegador nuevo, Claude maneja TU Brave real (con tus sesiones)
//   node flow-auto.mjs docs/flow/too-slow.md --una            → una sola escena por pasada (la siguiente la lanzas tú)
//   node flow-auto.mjs docs/flow/too-slow.md --unir          → une en un solo video las escenas ya descargadas (también se hace solo al terminar la última)
//   node flow-auto.mjs docs/flow/too-slow.md --conservar     → no borra los clips temporales al terminar (por defecto se borra temporal/flow/<video>/ tras unir)
//   node flow-auto.mjs --revisar [--cuentas 0,1,2,3,4,5]      → tabla: qué correo y cuántos créditos tiene cada índice de cuenta
//
// Cada video tiene su propio proyecto en Flow, en cada cuenta que use. Su nombre dice el avance: «video» si está completo,
// «video-2-4» si van 2 de 4 clips (el conteo suma las cuentas).
// La primera vez se abre un Chrome con perfil propio (.flow-perfil): inicia sesión ahí en tus 4 cuentas (Google no deja
// automatizar el inicio de sesión) y no hará falta repetirlo. Los clips bajan a output/flow/<plan>/clip-NN.mp4 y el avance
// queda en estado.json: si se corta, al relanzar sigue por el clip que falte.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import readline from "node:readline";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));

/** Lee un plan .md → { bible, clips: [{ n, titulo, imagen, animacion }] }. */
export function leerPlan(md) {
  const bloques = (t) => [...t.matchAll(/```\n?([\s\S]*?)```/g)].map((m) => m[1].trim());
  const [cabeza, ...resto] = md.split(/^## Clip /m);
  const bible = bloques(cabeza.split(/^## Bloque de continuidad.*$/m)[1] ?? "")[0] ?? "";
  const clips = resto.map((s) => {
    const n = Number(s.match(/^(\d+)/)?.[1]);
    const [imagen, animacion] = bloques(s);
    return { n, titulo: s.split("\n")[0].replace(/^\d+\s*·\s*/, "").trim(), imagen, animacion };
  }).filter((c) => c.n && c.imagen && c.animacion);
  return { bible, clips };
}
/** Los prompts van en UNA sola línea: en el cuadro de Flow un salto de línea equivale a pulsar Enter, que envía el texto a medias. */
export const unaLinea = (t) => String(t ?? "").replace(/\s*\n\s*/g, " ").replace(/\s{2,}/g, " ").trim();
export const promptDirecto = (bible, c) => unaLinea([bible, "SCENE: " + c.imagen, "ACTION: " + c.animacion, "Vertical 9:16, no text, no subtitles, no watermark."].filter(Boolean).join(" "));
const conTexto = (c) => /exact text/i.test(c.imagen ?? "");   // la escena pide un cartel o globo con letras: no se prohíbe el texto
export const promptImagen = (bible, c) => unaLinea([bible, c.imagen, conTexto(c) ? "Vertical 9:16 composition, only the requested lettering, spelled exactly, no other text, no watermark." : "Vertical 9:16 composition, no text, no letters, no watermark."].filter(Boolean).join(" "));

/** Lo que el usuario ve en pantalla → qué hacer. */
export function clasificar(texto) {
  if (/sin cr[eé]ditos|cr[eé]ditos insuficientes|no tienes (suficientes )?cr[eé]ditos|not enough credits|out of credits|l[ií]mite (diario|de uso)|alcanzaste el l[ií]mite|quota/i.test(texto)) return "creditos";
  if (/verifica que eres|confirma que eres|captcha|no soy un robot|actividad inusual|unusual traffic|verify it'?s you|verificaci[oó]n/i.test(texto)) return "verificacion";
  return null;
}

const parseClips = (s, total) => {
  if (!s) return Array.from({ length: total }, (_, i) => i + 1);
  return s.split(",").flatMap((x) => { const [a, b] = x.split("-").map(Number); return b ? Array.from({ length: b - a + 1 }, (_, i) => a + i) : [a]; });
};

// ---------- pausa para que tomes el control ----------
function avisar(msg) {
  process.stdout.write("\x07");
  if (process.platform === "darwin") spawn("osascript", ["-e", `display notification ${JSON.stringify(msg)} with title "Flow: te necesito"`], { stdio: "ignore" });
}
async function pausa(msg) {
  console.log(`\n⏸  ${msg}\n   Arréglalo en la ventana de Chrome y pulsa Enter aquí para continuar (o escribe «saltar» para pasar a la siguiente cuenta).`);
  avisar(msg);
  const rl = readline.createInterface({ input: process.stdin });
  const r = await new Promise((ok) => rl.once("line", ok));
  rl.close();
  return /^saltar/i.test(r.trim()) ? "saltar" : "seguir";
}
class CuentaAgotada extends Error {}

// ---------- navegador ----------
async function abrir(perfil) {
  const { chromium } = await import("playwright");
  const base = { headless: false, viewport: { width: 1280, height: 800 }, acceptDownloads: true };
  // Navegador con ventana visible: CHROME_PATH, o Chrome / Brave / Edge si están instalados (el chrome-headless-shell de HyperFrames no sirve: no tiene ventana).
  const exe = process.env.CHROME_PATH || ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"].find((x) => fs.existsSync(x));
  if (exe) { console.log("Navegador del piloto:", exe); return chromium.launchPersistentContext(perfil, { ...base, executablePath: exe }); }
  try { return await chromium.launchPersistentContext(perfil, { ...base, channel: "chrome" }); }
  catch { return chromium.launchPersistentContext(perfil, base); }
}

const visible = async (loc, ms = 1500) => loc.first().waitFor({ state: "visible", timeout: ms }).then(() => true, () => false);
async function pantalla(page) { return (await page.locator("body").innerText({ timeout: 3000 }).catch(() => "")) + " " + page.url(); }

/** Mira la pantalla: si hay créditos agotados lanza CuentaAgotada; si hay verificación, te cede el control. */
async function vigilar(page, ctx) {
  const k = clasificar(await pantalla(page));
  if (k === "creditos") throw new CuentaAgotada(ctx);
  if (/accounts\.google\.com/.test(page.url()) || k === "verificacion") {
    if ((await pausa(`Verificación o inicio de sesión pendiente (${ctx}).`)) === "saltar") throw new CuentaAgotada("saltada por ti");
  }
}
/** Ejecuta un paso; si falla (la interfaz cambió, un botón no apareció) te lo pasa a ti en vez de romper. */
async function paso(page, nombre, fn) {
  for (;;) {
    try { await vigilar(page, nombre); return await fn(); }
    catch (e) {
      if (e instanceof CuentaAgotada) throw e;
      if ((await pausa(`No pude «${nombre}»: ${String(e.message).split("\n")[0]}. Hazlo tú a mano en la ventana.`)) === "saltar") throw new CuentaAgotada("saltada por ti");
      return null;   // lo hiciste a mano: se da por hecho y se sigue
    }
  }
}

// ---------- revisión paso a paso ----------
/** Pide tu visto bueno. La UI muestra `archivo` (imagen o video) y responde con una línea: «» aprobar · «regenerar» · «saltar». */
async function consultar(tipo, clip, archivo, rel) {
  console.log(`\n🔎 Revisa la ${tipo} del clip ${clip.n}: ${rel}`);
  console.log("@@REVISAR " + JSON.stringify({ tipo, clip: clip.n, archivo: rel }));
  avisar(`Revisa la ${tipo} del clip ${clip.n}`);
  const rl = readline.createInterface({ input: process.stdin });
  const r = await new Promise((ok) => rl.once("line", ok));
  rl.close();
  console.log("@@REVISADO");
  return /^regenerar|^repetir/i.test(r.trim()) ? "regenerar" : /^saltar/i.test(r.trim()) ? "saltar" : "ok";
}

/** Foto de la imagen principal que Flow muestra (la de mayor área en pantalla). */
async function fotoImagen(page, destino) {
  const r = await page.evaluate(() => {
    let best = null;
    for (const i of document.querySelectorAll("img")) { const b = i.getBoundingClientRect(); const a = b.width * b.height; if (b.width > 120 && (!best || a > best.a)) best = { a, x: b.x, y: b.y, width: b.width, height: b.height }; }
    return best;
  });
  await page.screenshot(r ? { path: destino, clip: { x: Math.max(0, r.x), y: Math.max(0, r.y), width: r.width, height: r.height } } : { path: destino });
}

// ---------- un clip ----------
async function generarClip({ page, clip, bible, salida, soloImagen, pasoAPaso, proyecto }) {
  const rel = (f) => path.relative(ROOT, f);
  const nn = String(clip.n).padStart(2, "0");
  const ajustes = () => page.getByRole("button", { name: /configuraci[oó]n/i }).first();
  for (let intento = 0; intento < 6; intento++) {
    if (intento) await page.goto(proyecto, { waitUntil: "domcontentloaded" });
    await paso(page, "poner modo Imagen 9:16", async () => {
      await ajustes().click({ timeout: 8000 });
      await page.getByRole("button", { name: /^Imagen$/ }).first().click({ timeout: 4000 });
      await page.keyboard.press("Escape");
    });
    await paso(page, "escribir el prompt de la imagen y generar", async () => {
      const caja = page.getByRole("textbox", { name: /qu[eé] quieres crear/i }).first();
      await caja.click({ timeout: 8000 });
      await caja.fill(promptImagen(bible, clip));
      await page.getByRole("button", { name: /iniciar generaci[oó]n/i }).first().click({ timeout: 4000 });
    });
    await paso(page, "abrir la imagen generada", async () => {
      await page.waitForTimeout(4000);
      // la primera tarjeta de la cuadrícula es la más reciente; mientras genera muestra «NN%»
      await page.waitForFunction(() => ![...document.querySelectorAll("main *, body *")].some((e) => e.children.length === 0 && /^\d{1,2}%$/.test(e.textContent.trim())), null, { timeout: 180000 });
      await page.locator("img").first().click({ timeout: 8000 });
      await page.waitForTimeout(2500);
    });
    if (!pasoAPaso) break;
    const foto = path.join(salida, `clip-${nn}-imagen.png`);
    await fotoImagen(page, foto);
    const r = await consultar("imagen", clip, foto, rel(foto));
    if (r === "saltar") throw new CuentaAgotada("clip saltado por ti");   // no se usa más esta cuenta para este clip
    if (r === "ok") break;
    console.log("↻ Regenero la imagen (0 créditos).");
  }
  if (soloImagen) return null;
  await paso(page, "pulsar Animar", async () => {
    const b = page.getByRole("button", { name: /^Animar$/ }).first();
    await b.waitFor({ state: "visible", timeout: 60000 });
    for (let i = 0; i < 40 && (await b.isDisabled()); i++) await page.waitForTimeout(1500);   // se habilita al terminar la imagen
    await b.click({ timeout: 8000 });
  });
  await paso(page, "escribir cómo se mueve y generar el video", async () => {
    const caja = page.getByRole("textbox", { name: /c[oó]mo deber[ií]a moverse/i }).first();
    await caja.click({ timeout: 8000 });
    await caja.fill(unaLinea(clip.animacion));
    await page.locator('button[type="submit"], button:has-text("Iniciar generación")').last().click({ timeout: 4000 }).catch(() => page.keyboard.press("Enter"));
  });
  const destino = path.join(salida, `clip-${nn}.mp4`);
  await paso(page, "esperar el video y descargarlo", async () => {
    await page.waitForTimeout(8000);
    const fin = Date.now() + 10 * 60000;
    while (Date.now() < fin) {                      // Veo tarda 1–4 min
      await vigilar(page, "esperando el video");
      if (await page.locator("video").first().isVisible().catch(() => false)) break;
      await page.waitForTimeout(5000);
    }
    const [d] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), page.getByRole("button", { name: /descargar|download/i }).first().click({ timeout: 8000 })]);
    await d.saveAs(destino);
  });
  if (!fs.existsSync(destino)) return null;
  if (pasoAPaso) {
    const r = await consultar("escena (video)", clip, destino, rel(destino));
    if (r === "regenerar") { fs.renameSync(destino, destino.replace(/\.mp4$/, `-descartado-${Date.now()}.mp4`)); return "repetir"; }
    if (r === "saltar") return null;
  }
  return destino;
}

/** Lee de la pantalla de Flow el correo de la cuenta activa y sus créditos. → { correo, creditos } o null si no hay sesión. */
export async function leerCuenta(page) {
  await page.goto(page.url().split("?")[0].replace(/\/project.*/, "/") , { waitUntil: "domcontentloaded" }).catch(() => {});
  const av = page.getByRole("button", { name: /cuenta de google|detalles de la cuenta|google account/i }).first();
  if (!(await visible(av, 8000))) return null;
  const correo = (await av.getAttribute("aria-label").catch(() => "")).match(/[\w.+-]+@[\w.-]+/)?.[0] ?? null;
  await av.click().catch(() => {});
  await page.waitForTimeout(1500);
  const t = await pantalla(page);
  const creditos = Number(t.match(/(\d[\d.,]*)\s+cr[eé]ditos de Google Flow/i)?.[1]?.replace(/[.,]/g, "")) ;
  await page.keyboard.press("Escape").catch(() => {});
  return { correo, creditos: Number.isFinite(creditos) ? creditos : null };
}

async function revisar(cuentas) {
  const ctx = await abrir(path.join(ROOT, ".flow-perfil"));
  const page = ctx.pages()[0] ?? await ctx.newPage();
  const filas = [];
  for (const n of cuentas) {
    await page.goto(`https://flow.google.com/?authuser=${n}`, { waitUntil: "domcontentloaded" }).catch(() => {});
    await page.waitForTimeout(2500);
    if (/accounts\.google\.com/.test(page.url())) { filas.push({ authuser: n, correo: "(sin sesión)", creditos: null }); continue; }
    filas.push({ authuser: n, ...((await leerCuenta(page)) ?? { correo: "(no se pudo leer)", creditos: null }) });
  }
  console.table(filas);
  fs.mkdirSync(path.join(ROOT, "output", "flow"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "output", "flow", "cuentas.json"), JSON.stringify({ t: Date.now(), cuentas: filas }, null, 2));
  await ctx.close();
}


// ---------- nombre del proyecto en Flow: «video» si está completo, «video-2-4» (2 de 4) si falta ----------
export const nombreProyecto = (nombre, hechos, total) => (hechos >= total ? nombre : `${nombre}-${hechos}-${total}`);

/** Cambia el título del proyecto abierto (el cuadro «Texto editable» de arriba). Es cosmético: si falla, avisa y sigue. */
async function renombrar(page, titulo) {
  try {
    const t = page.getByRole("textbox", { name: /texto editable|editable text/i }).first();
    await t.click({ timeout: 8000 });
    await page.keyboard.press("Meta+A").catch(() => {}); await page.keyboard.press("Control+A").catch(() => {});
    await page.keyboard.type(titulo);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(800);
    console.log(`🏷  Proyecto en Flow: «${titulo}»`);
    return true;
  } catch (e) { console.log(`⚠ No pude renombrar el proyecto a «${titulo}» (${String(e.message).split("\n")[0]}). Cámbialo a mano si quieres.`); return false; }
}

/** Pone en cada proyecto del video su nombre según el avance total (todas las cuentas suman al mismo conteo). */
async function etiquetar(page, estado, nombre, total, cuentaActual, guardar) {
  const hechos = Object.values(estado.clips).filter((c) => c.archivo).length;
  const titulo = nombreProyecto(nombre, hechos, total);
  const cuentas = hechos >= total ? Object.keys(estado.proyectos) : [String(cuentaActual)];
  estado.nombres ??= {};
  for (const c of cuentas) {
    if (estado.nombres[c] === titulo) continue;
    const u = estado.proyectos[c]; if (!u) continue;
    await page.goto(`${u.split("?")[0]}?authuser=${c}`, { waitUntil: "domcontentloaded" });
    if (await renombrar(page, titulo)) { estado.nombres[c] = titulo; guardar(); }
  }
}


// ---------- motor «Brave real»: Claude maneja tu navegador con tus sesiones (ver flow-brave.mjs) ----------
// Carpeta temporal del trabajo: <proyecto>/temporal/flow/<video>/ (clips y fotos). Al terminar y unir, se borra y se libera el espacio.
// Lo que se conserva: output/flow/<video>/ con el video final, estado.json y registro.json.
const TEMPORAL = path.join(ROOT, "temporal", "flow");
const enTemporal = (d) => (path.resolve(d) + path.sep).startsWith(TEMPORAL + path.sep);
const dirSize = (d) => { let n = 0; for (const e of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) { const p = path.join(d, e.name); n += e.isDirectory() ? dirSize(p) : fs.statSync(p).size; } return n; };

/** Borra la carpeta temporal SOLO si el video final existe y dura lo que la suma de los clips. Marca los clips como «liberados» para no volver a generarlos. */
export function liberar({ estado, todos, temp, final, guardar }) {
  if (!enTemporal(temp)) { console.log("🧹 No borro: la carpeta no está dentro de temporal/flow/."); return false; }
  if (!final || !fs.existsSync(final)) { console.log("🧹 No borro nada: falta el video final."); return false; }
  const dur = (f) => { try { return Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { stdio: ["ignore", "pipe", "ignore"] }).toString()); } catch { return 0; } };
  const suma = todos.map((c) => estado.clips[c.n]?.archivo).filter((a) => a && fs.existsSync(a)).reduce((m, a) => m + dur(a), 0);
  if (dur(final) < suma * 0.9) { console.log(`🧹 No borro: el video final (${dur(final).toFixed(1)} s) es más corto que los clips (${suma.toFixed(1)} s).`); return false; }
  const mb = dirSize(temp) / 1048576;
  fs.rmSync(temp, { recursive: true, force: true });
  for (const c of todos) if (estado.clips[c.n]) estado.clips[c.n].liberado = true;
  estado.finalizado = { archivo: path.relative(ROOT, final), t: Date.now() }; guardar();
  console.log(`🧹 Liberé ${mb.toFixed(1)} MB: borré la carpeta temporal ${path.relative(ROOT, temp)}. Queda el video final: ${path.relative(ROOT, final)}`);
  return true;
}

/** Si había clips/fotos de una ejecución anterior en output/flow/<video>/, los pasa a la carpeta temporal y corrige las rutas guardadas. */
export function migrarATemporal(estado, salida, temp, guardar) {
  let n = 0;
  for (const nm of fs.existsSync(salida) ? fs.readdirSync(salida) : []) {
    if (!/^clip-\d+.*\.(mp4|png)$/.test(nm)) continue;
    fs.mkdirSync(temp, { recursive: true }); fs.renameSync(path.join(salida, nm), path.join(temp, nm)); n++;
  }
  for (const c of Object.values(estado.clips)) if (c.archivo && path.dirname(c.archivo) === salida) c.archivo = path.join(temp, path.basename(c.archivo));
  if (n) { guardar(); console.log(`📦 Moví ${n} archivo(s) de la ejecución anterior a ${path.relative(ROOT, temp)}.`); }
}

/** Une los clips ya descargados, en orden, en un solo video vertical (flow-montar.mjs). Con `parcial` une los que haya aunque falten. */
/** Narrador + música + subtítulos sobre el video unido (flags --voz --musica --subtitulos). Devuelve el video con sonido, o el mismo si no se pidió nada. */
async function sonorizar({ video, todos, estado, plan, salida, nombreVideo, post = {} }) {
  const { voz = false, musica = false, subs = false } = post;
  if (!video || (!voz && !musica)) return video;
  try {
    const { posproducir, leerGuion } = await import("./flow-post.mjs");
    const out = await posproducir({ video, salida: path.join(salida, `${nombreVideo}-final.mp4`), textos: leerGuion(plan), clips: todos.map((c) => estado.clips[c.n]?.archivo), voz, musica, subs });
    if (out && fs.existsSync(out)) { console.log(`🎙 Video con sonido: ${path.relative(ROOT, out)}`); console.log("@@FINAL " + JSON.stringify({ archivo: path.relative(ROOT, out), segundos: Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", out], { stdio: ["ignore", "pipe", "ignore"] }).toString()) })); return out; }
  } catch (e) { console.log(`⚠ La posproducción falló (${String(e.message).split("\n")[0]}). Queda el video unido sin sonido; los clips se conservan.`); return null; }
  return video;
}

async function unir({ estado, todos, salida, nombreVideo, parcial = false }) {
  const hechos = todos.map((c) => estado.clips[c.n]?.archivo).filter((a) => a && fs.existsSync(a));
  if (!hechos.length) { console.log("No hay clips descargados que unir."); return null; }
  if (!parcial && hechos.length < todos.length) return null;
  const { montar } = await import("./flow-montar.mjs");
  const out = path.join(salida, `${nombreVideo}${hechos.length < todos.length ? `-parcial-${hechos.length}de${todos.length}` : ""}.mp4`);
  console.log(`🎞 Uniendo ${hechos.length} escena(s)…`);
  const r = await montar({ salida: out, clips: hechos });
  console.log(`🎞 Video final: ${path.relative(ROOT, r.salida)} · ${r.segundos.toFixed(1)} s`);
  console.log("@@FINAL " + JSON.stringify({ archivo: path.relative(ROOT, r.salida), segundos: r.segundos }));
  return r.salida;
}

/** Recoge el video que el navegador acaba de descargar en ~/Downloads (el .mp4 final, o el temporal «.com.brave.Browser.*» si ya está completo) y lo copia a `destino`. */
async function recogerDescarga(desde, destino, { esperaMs = 120000 } = {}) {
  // Brave guarda en <proyecto>/temporal/ (carpeta de descargas elegida por el usuario); se mira también ~/Downloads por si acaso.
  const dirs = [path.join(ROOT, "temporal"), path.join(os.homedir(), "Downloads")];
  const { execFileSync } = await import("node:child_process");
  const valido = (f) => { try { return Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { stdio: ["ignore", "pipe", "ignore"] }).toString()) > 1; } catch { return false; } };
  const fin = Date.now() + esperaMs, vistos = new Map();
  while (Date.now() < fin) {
    const cand = dirs.filter((d) => fs.existsSync(d)).flatMap((dir) => fs.readdirSync(dir).filter((n) => /\.mp4$/i.test(n) || /^\.com\.(brave|google\.Chrome)\./.test(n)).map((n) => path.join(dir, n)))
      .map((f) => ({ f, st: fs.statSync(f) })).filter((x) => x.st.mtimeMs >= desde - 2000).sort((a, b) => b.st.mtimeMs - a.st.mtimeMs);
    for (const { f, st } of cand) {
      const prev = vistos.get(f); vistos.set(f, st.size);
      if (prev === st.size && st.size > 50000 && valido(f)) {   // tamaño estable y video válido
        fs.mkdirSync(path.dirname(destino), { recursive: true }); fs.copyFileSync(f, destino);
        // el original de la raíz de temporal/ ya es un duplicado: se borra (solo ahí, solo si la copia quedó idéntica; ~/Downloads no se toca)
        if (path.dirname(f) === path.join(ROOT, "temporal") && fs.statSync(destino).size === st.size) fs.unlinkSync(f);
        return true;
      }
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  return false;
}

const esColeccion = (u) => /^https:\/\/flow\.google\.com\/(?:[a-z-]+\/(?:\d+\/)?)?project\/[\w-]+\/collection\/[\w-]+/.test(String(u ?? ""));
const esProyecto = (u) => /^https:\/\/flow\.google\.com\/(?:[a-z-]+\/(?:\d+\/)?)?project\/[\w-]+/.test(String(u ?? ""));
/** Avisa a la UI (sin detenerse) de cómo va cada escena: imagen lista → animando → lista. */
const vista = (o) => console.log("@@VISTA " + JSON.stringify(o));

// Créditos conocidos por cuenta (archivo local, no se sube a git): { "correo": { creditos, actualizado } }. Se descuentan 10 por escena; sirven para usar primero la cuenta con más.
const CRED_ARCHIVO = path.join(ROOT, "flow-cuentas.json");
export const leerCreditos = () => { try { return JSON.parse(fs.readFileSync(CRED_ARCHIVO, "utf8")); } catch { return {}; } };
export const guardarCreditos = (o) => fs.writeFileSync(CRED_ARCHIVO, JSON.stringify(o, null, 2));
async function pilotoBrave({ marcarSinCreditos = () => {}, plan, post, motorPw, pendientes, todos, bible, cuentas, estado, guardar, salida, temp, conservar, nombreVideo, total, soloImagen, pasoAPaso, directo, gastarCreditos = () => {} }) {
  fs.mkdirSync(temp, { recursive: true });
  const { etapa } = await import(motorPw ? "./flow-pw.mjs" : "./flow-brave.mjs");
  const rel = (x) => path.relative(ROOT, x);
  estado.imagenes ??= {};
  estado.colecciones ??= {};
  for (const [k, u] of Object.entries(estado.colecciones)) if (!esColeccion(u)) delete estado.colecciones[k];
  for (const [k, u] of Object.entries(estado.proyectos)) if (!esProyecto(u)) { console.log(`🧹 Descarto una dirección de proyecto inválida guardada para la cuenta ${k}.`); delete estado.proyectos[k]; }
  guardar();
  let ci = 0; const agotadas = new Set();
  const siguiente = (c) => { agotadas.add(c); ci++; };
  for (const clip of pendientes) {
    const nn = String(clip.n).padStart(2, "0");
    const foto = path.join(temp, `clip-${nn}-imagen.png`), destino = path.join(temp, `clip-${nn}.mp4`);
    for (;;) {
      if (agotadas.size >= cuentas.length) { console.log("\n⛔ Todas las cuentas están agotadas o saltadas. Relanza más tarde: continúa desde el clip " + clip.n + "."); return; }
      const cuenta = cuentas[ci % cuentas.length];
      if (agotadas.has(cuenta)) { ci++; continue; }
      const hechos = Object.values(estado.clips).filter((c) => c.archivo).length;
      console.log(`\n▶ Clip ${clip.n} «${clip.titulo}» con la cuenta ${cuenta} (Brave real)`);

      // MODO AUTOMÁTICO (sin pausas): una sola sesión hace imagen → animar → descargar en la misma pestaña de Flow.
      if (!pasoAPaso && !soloImagen) {
        const previa = directo ? undefined : estado.imagenes[clip.n];
        const t0 = Date.now();
        const r = await etapa({ tipo: "escena", cuenta, proyecto: estado.proyectos[cuenta], coleccion: estado.colecciones[cuenta], imagenUrl: previa && String(previa.cuenta) === String(cuenta) && esProyecto(previa.imagenUrl) ? previa.imagenUrl : undefined,
          titulo: nombreVideo, tituloColeccion: nombreProyecto(nombreVideo, hechos + 1, total), directo, promptDirecto: promptDirecto(bible, clip), promptImagen: promptImagen(bible, clip), prompt: unaLinea(clip.animacion), destinoVideo: destino, destinoFoto: foto, dirFallos: temp, onProyecto: (u) => { if (esProyecto(u)) { estado.proyectos[cuenta] = u; guardar(); } } }, { onLinea: console.log });
        if (r.imagenUrl && esProyecto(r.imagenUrl)) { estado.imagenes[clip.n] = { ...r, cuenta }; if (esProyecto(r.proyecto)) estado.proyectos[cuenta] = r.proyecto; if (esColeccion(r.coleccion)) estado.colecciones[cuenta] = r.coleccion; guardar(); try { fs.copyFileSync(r.captura, foto); } catch {} vista({ clip: clip.n, estado: "animando…", imagen: rel(foto) }); }
        if (r.error === "cuenta") { console.log(`↻ ${r.detalle ?? "Cuenta sin sesión"}. Cambio a la siguiente.`); siguiente(cuenta); continue; }
        if (r.error === "creditos") { console.log(`↻ Cuenta ${cuenta} sin créditos. Cambio a la siguiente.`); marcarSinCreditos(cuenta); siguiente(cuenta); continue; }
        if (r.error) {
          const h = await pausa(r.error === "verificacion" ? `Flow pide verificación en la cuenta ${cuenta}.` : `Claude no pudo completar la escena ${clip.n}: ${r.detalle ?? r.error}.`);
          if (h === "saltar") siguiente(cuenta);
          continue;      // reintenta la escena; si la imagen ya existe, no se genera otra
        }
        if (!(r.archivo && fs.existsSync(destino)) && !(await recogerDescarga(t0, destino))) {
          await pausa(`El video de la escena ${clip.n} no apareció en temporal/ ni en Descargas. Bájalo desde Flow (flecha de descarga → 720p) y guárdalo como ${rel(destino)}.`);
        }
        if (!fs.existsSync(destino)) { console.log(`⚠ Falta ${rel(destino)}; la escena ${clip.n} queda pendiente.`); vista({ clip: clip.n, estado: "falta el video", imagen: rel(foto) }); break; }
        if (r.enColeccion === false) console.log("⚠ El video no aparece dentro de la colección: muévelo tú a «" + nombreProyecto(nombreVideo, hechos + 1, total) + "».");
        vista({ clip: clip.n, estado: "escena lista", imagen: rel(foto), video: rel(destino) });
        estado.clips[clip.n] = { archivo: destino, cuenta, t: Date.now() }; guardar();
        console.log(`✓ Escena ${clip.n} lista → ${rel(destino)}`);
        gastarCreditos(cuenta, directo ? 10 : 10);
        break;
      }

      // 1) UNA imagen por escena. Si ya existe (de un intento anterior o de una ejecución anterior) se reutiliza: solo se genera otra si tú lo pides.
      let img = estado.imagenes[clip.n];
      if (img && String(img.cuenta) === String(cuenta) && esProyecto(img.imagenUrl)) console.log(`♻ Reutilizo la imagen del clip ${clip.n} (no genero otra).`);
      else {
        img = await etapa({ tipo: "imagen", cuenta, proyecto: estado.proyectos[cuenta], coleccion: estado.colecciones[cuenta], titulo: nombreVideo, tituloColeccion: nombreProyecto(nombreVideo, hechos, total), prompt: promptImagen(bible, clip) }, { onLinea: console.log });
        if (!img.error && (!esProyecto(img.proyecto) || !esProyecto(img.imagenUrl))) { delete estado.proyectos[cuenta]; guardar(); img = { error: "interfaz", detalle: `Flow no devolvió una dirección válida (${String(img.proyecto).slice(0, 60)})` }; }
        if (!img.error) {
          img.cuenta = cuenta; estado.imagenes[clip.n] = img; estado.proyectos[cuenta] = img.proyecto; if (esColeccion(img.coleccion)) estado.colecciones[cuenta] = img.coleccion; else console.log("⚠ Flow no devolvió la colección: la imagen quedó en el proyecto; revisa que esté en la colección."); estado.nombres ??= {}; estado.nombres[cuenta] = nombreProyecto(nombreVideo, hechos, total); guardar();
          try { fs.copyFileSync(img.captura, foto); } catch { console.log("⚠ No pude copiar la captura de la imagen; míralo en Flow."); }
        }
      }
      if (img.error === "cuenta") { console.log(`↻ ${img.detalle ?? "Cuenta sin sesión"}. Cambio a la siguiente.`); siguiente(cuenta); continue; }
      if (img.error === "creditos") { console.log(`↻ Cuenta ${cuenta} sin créditos. Cambio a la siguiente.`); siguiente(cuenta); continue; }
      if (img.error) {
        const r = await pausa(img.error === "verificacion" ? `Flow pide verificación en la cuenta ${cuenta}.` : `Claude no pudo generar la imagen: ${img.detalle ?? img.error}.`);
        if (r === "saltar") siguiente(cuenta);
        continue;      // reintenta SOLO lo que falló (aquí, la imagen: no existía)
      }
      vista({ clip: clip.n, estado: soloImagen ? "imagen lista" : "animando…", imagen: rel(foto) });
      if (soloImagen) { estado.clips[clip.n] = { archivo: null, cuenta, t: Date.now() }; guardar(); break; }

      // visto bueno ANTES de gastar créditos (solo si lo pediste)
      if (pasoAPaso) {
        const r = await consultar("imagen", clip, foto, rel(foto));
        if (r === "saltar") { console.log(`⤼ Clip ${clip.n} saltado.`); break; }
        if (r === "regenerar") { delete estado.imagenes[clip.n]; guardar(); console.log("↻ Genero otra imagen (0 créditos)."); continue; }
      }

      // 2) animar esa misma imagen (gasta créditos)
      const vid = await etapa({ tipo: "animar", cuenta, imagenUrl: img.imagenUrl, coleccion: estado.colecciones[cuenta], titulo: nombreVideo, tituloColeccion: nombreProyecto(nombreVideo, hechos + 1, total), prompt: unaLinea(clip.animacion) }, { onLinea: console.log });
      if (vid.error === "cuenta") { console.log(`↻ ${vid.detalle ?? "Cuenta sin sesión"}. Cambio a la siguiente.`); siguiente(cuenta); continue; }
      if (vid.error === "creditos") { console.log(`↻ Cuenta ${cuenta} sin créditos. Cambio a la siguiente.`); delete estado.imagenes[clip.n]; guardar(); siguiente(cuenta); continue; }
      if (vid.error) {
        const r = await pausa(vid.error === "verificacion" ? `Flow pide verificación en la cuenta ${cuenta}.` : `Claude no pudo animar: ${vid.detalle ?? vid.error}. Si el video ya salió en Flow, descárgalo como ${rel(destino)} y pulsa continuar.`);
        if (r === "saltar") siguiente(cuenta);
        else if (!fs.existsSync(destino)) continue;      // reintenta SOLO la animación con la misma imagen
      } else {
        try {
          if (!/^https:\/\//.test(vid.videoSrc ?? "")) throw new Error("la dirección del video no es descargable (" + String(vid.videoSrc).slice(0, 30) + ")");
          const r = await fetch(vid.videoSrc); if (!r.ok) throw new Error("HTTP " + r.status);
          fs.writeFileSync(destino, Buffer.from(await r.arrayBuffer()));
        } catch (e) {
          console.log(`⚠ La descarga directa no funciona (${e.message}); uso el botón de descarga de Flow (720p, tamaño original).`);
          const t0 = Date.now();
          const d = vid.paginaUrl ? await etapa({ tipo: "descargar", cuenta, paginaUrl: vid.paginaUrl }, { onLinea: console.log }) : { error: "interfaz", detalle: "sin página del video" };
          if (!d.error && await recogerDescarga(t0, destino)) console.log(`⬇ Video recogido de Descargas → ${rel(destino)}`);
          else await pausa(`No pude descargar solo el video del clip ${clip.n}${d.error ? ` (${d.detalle ?? d.error})` : " (no apareció en Descargas)"}. Bájalo desde Flow (flecha de descarga → 720p) y guárdalo como ${rel(destino)}.`);
        }
      }
      if (!fs.existsSync(destino)) { console.log(`⚠ Falta ${rel(destino)}; el clip queda pendiente.`); vista({ clip: clip.n, estado: "falta el video", imagen: rel(foto) }); break; }
      if (vid?.enColeccion === false) console.log("⚠ La escena no aparece dentro de la colección: muévela tú a la colección «" + nombreProyecto(nombreVideo, hechos + 1, total) + "» (o dímelo y ajusto el paso).");
      vista({ clip: clip.n, estado: "escena lista", imagen: rel(foto), video: rel(destino) });
      if (pasoAPaso) {
        const r = await consultar("escena (video)", clip, destino, rel(destino));
        if (r === "regenerar") { fs.renameSync(destino, destino.replace(/\.mp4$/, `-descartado-${Date.now()}.mp4`)); delete estado.imagenes[clip.n]; guardar(); console.log("↻ Repito la escena desde una imagen nueva."); continue; }
        if (r === "saltar") break;
      }
      estado.clips[clip.n] = { archivo: destino, cuenta, t: Date.now() }; guardar();
      console.log(`✓ Clip ${clip.n} → ${rel(destino)}`);
      break;
    }
  }
  console.log(`\nListo. Clips en ${rel(temp)}.`);
  if (!soloImagen) { const quedan = todos.filter((c) => !estado.clips[c.n]?.archivo).length; if (quedan) console.log(`Faltan ${quedan} escena(s) para unir el video final.`); else { let fin = await unir({ estado, todos, salida, nombreVideo }); if (fin) { fin = (await sonorizar({ video: fin, todos, estado, plan, salida, nombreVideo, post })) ?? null; } if (fin) { if (conservar) console.log("📌 Conservo los clips temporales (--conservar)."); else liberar({ estado, todos, temp, final: fin, guardar }); } } }
}

// ---------- principal ----------
async function main() {
  const [plan, ...rest] = process.argv.slice(2);
  if (plan === "--revisar") { const i = rest.indexOf("--cuentas"); return revisar((i < 0 ? "0,1,2,3,4,5" : rest[i + 1]).split(",").map(Number)); }
  if (!plan) { console.error("Uso: node flow-auto.mjs docs/flow/<plan>.md [--clips 1-3] [--cuentas 0,1,2,3] [--seco] [--solo-imagen]"); process.exit(1); }
  const flag = (n) => { const i = rest.indexOf(n); return i < 0 ? null : (rest[i + 1] ?? true); };
  const { bible, clips } = leerPlan(fs.readFileSync(path.resolve(plan), "utf8"));
  if (!clips.length) throw new Error("El plan no tiene clips con imagen y animación.");
  const quiero = new Set(parseClips(flag("--clips"), clips.length));
  const motorBrave = ["brave", "pw"].includes(flag("--motor"));
  // «actual» = la cuenta que ya está abierta; con Brave real conviene dar correos (cambia desde el menú de la foto de perfil)
  let marcarSinCreditos = () => {}, gastarCreditos = () => {};
  let cuentas = String(flag("--cuentas") || (motorBrave ? "actual" : "0,1,2,3")).split(",").map((x) => x.trim()).filter(Boolean).map((x) => (/^\d+$/.test(x) ? Number(x) : x));
  const nombre = path.basename(plan).replace(/\.md$/, "");
  const nombreVideo = nombre.replace(/^flow-ui-/, "");   // así se llama el proyecto en Flow
  const salida = path.join(ROOT, "output", "flow", nombre);
  const temp = path.join(TEMPORAL, nombre);
  const fEstado = path.join(salida, "estado.json");
  fs.mkdirSync(salida, { recursive: true });
  const estado = fs.existsSync(fEstado) ? JSON.parse(fs.readFileSync(fEstado, "utf8")) : { clips: {}, proyectos: {} };
  const guardar = () => fs.writeFileSync(fEstado, JSON.stringify(estado, null, 2));
  migrarATemporal(estado, salida, temp, guardar);
  const hecho = (c) => estado.clips[c.n]?.liberado || (estado.clips[c.n]?.archivo && fs.existsSync(estado.clips[c.n].archivo));
  const pendientes = clips.filter((c) => quiero.has(c.n) && !hecho(c));
  console.log(`${clips.length} clips en el plan · ${pendientes.length} por generar (${pendientes.map((c) => c.n).join(", ") || "ninguno"}) · cuentas ${cuentas.join(",")}`);
  if (estado.finalizado && fs.existsSync(path.join(ROOT, estado.finalizado.archivo)) && !pendientes.length && !flag("--posproducir")) { console.log(`✓ Este video ya está terminado: ${estado.finalizado.archivo}`); return; }
  if (flag("--motor") === "pw") {   // las cuentas se resuelven por correo: el número /u/N depende del orden en que iniciaste sesión
    const { cuentasConSesion } = await import("./flow-pw.mjs");
    const dispo = await cuentasConSesion();
    if (!dispo.length) throw new Error("El Brave del piloto no tiene ninguna cuenta con sesión: corre «node flow-login.mjs», inicia sesión y déjala abierta.");
    const cr0 = leerCreditos();
    console.log("👤 Cuentas con sesión: " + dispo.map((d) => `${d.email} (/u/${d.idx}${cr0[d.email] ? ` · ≈${cr0[d.email].creditos} créditos` : ""})`).join(" · "));
    const pedidas = cuentas.filter((x) => x !== "actual");
    const sel = pedidas.length ? pedidas.map((x) => (typeof x === "number" ? dispo.find((d) => d.idx === x) : dispo.find((d) => d.email === String(x).toLowerCase()))).filter(Boolean) : dispo;
    if (!sel.length) throw new Error("Ninguna de las cuentas pedidas tiene sesión en el Brave del piloto.");
    const emailDe = Object.fromEntries(dispo.map((d) => [d.idx, d.email]));
    estado.sinCreditos ??= {};
    // Flow restablece los créditos todos los días a las 12:02 a. m.: una cuenta marcada «sin créditos» vale hasta el próximo reinicio
    const ultimoReinicio = (() => { const d = new Date(); d.setHours(0, 2, 0, 0); return d.getTime(); })();
    const cred = leerCreditos();
    const reciente = (d) => (estado.sinCreditos[d.email] ?? 0) > Math.max(ultimoReinicio, cred[d.email]?.actualizado ?? 0);   // si me avisaste de más créditos después, la marca ya no vale
    const aptas = sel.filter((d) => !reciente(d)).sort((a, b) => (cred[b.email]?.creditos ?? 50) - (cred[a.email]?.creditos ?? 50));   // primero la cuenta con más créditos
    for (const d of sel.filter(reciente)) console.log(`⏭ ${d.email} se quedó sin créditos hoy: la salto hasta las 12:02 a. m.`);
    if (!aptas.length) throw new Error("Todas las cuentas están sin créditos (marcadas desde el último reinicio de las 12:02 a. m.). Borra «sinCreditos» de estado.json si ya se restablecieron.");
    cuentas = aptas.map((d) => d.idx);
    marcarSinCreditos = (idx) => { estado.sinCreditos[emailDe[idx]] = Date.now(); guardar(); const c = leerCreditos(); c[emailDe[idx]] = { creditos: 0, actualizado: Date.now() }; guardarCreditos(c); };
    gastarCreditos = (idx, n) => { const c = leerCreditos(), e = emailDe[idx]; if (e && c[e]) { c[e].creditos = Math.max(0, c[e].creditos - n); guardarCreditos(c); } };
  }
  const post = { voz: !!flag("--voz"), musica: !!flag("--musica"), subs: !!flag("--subtitulos") };
  if (flag("--posproducir")) {   // sonorizar un video ya unido (output/flow/<video>/<video>.mp4)
    const v = path.join(salida, `${nombreVideo}.mp4`);
    if (!fs.existsSync(v)) throw new Error("No existe el video unido " + path.relative(ROOT, v));
    const o = await sonorizar({ video: v, todos: clips, estado, plan: path.resolve(plan), salida, nombreVideo, post });
    console.log(o && o !== v ? `✓ ${path.relative(ROOT, o)}` : "No se pidió voz ni música (--voz --musica --subtitulos)."); return;
  }
  if (flag("--unir")) { await unir({ estado, todos: clips, salida, nombreVideo, parcial: true }); return; }
  if (flag("--seco")) return;
  if (!pendientes.length) { const v = await unir({ estado, todos: clips, salida, nombreVideo }); if (v) await sonorizar({ video: v, todos: clips, estado, plan: path.resolve(plan), salida, nombreVideo, post }); return; }
  // Una escena por pasada: se genera la imagen, (con tu visto bueno) se anima, y se para. La siguiente la lanzas tú cuando quieras.
  if (flag("--una")) {
    const quedan = pendientes.length - 1;
    pendientes.splice(1);
    console.log(`Una escena por vez: ahora la escena ${pendientes[0].n}${quedan ? `; después quedan ${quedan} (lánzalas cuando quieras)` : " (es la última)"}.`);
  }

  if (["brave", "pw"].includes(flag("--motor"))) return pilotoBrave({ marcarSinCreditos, plan: path.resolve(plan), post, motorPw: flag("--motor") === "pw", pendientes, todos: clips, bible, cuentas, estado, guardar, salida, temp, conservar: !!flag("--conservar"), nombreVideo, total: clips.length, soloImagen: !!flag("--solo-imagen"), pasoAPaso: !!flag("--paso-a-paso"), directo: !!flag("--directo"), gastarCreditos });
  const ctx = await abrir(path.join(ROOT, ".flow-perfil"));
  const page = ctx.pages()[0] ?? await ctx.newPage();
  let ci = 0;
  const agotadas = new Set();
  for (const clip of pendientes) {
    for (;;) {
      if (agotadas.size >= cuentas.length) { console.log("\n⛔ Todas las cuentas están agotadas o saltadas. Relanza más tarde: continúa desde el clip " + clip.n + "."); await ctx.close(); return; }
      const cuenta = cuentas[ci % cuentas.length];
      if (agotadas.has(cuenta)) { ci++; continue; }
      try {
        console.log(`\n▶ Clip ${clip.n} «${clip.titulo}» con la cuenta ${cuenta}`);
        let url = estado.proyectos[cuenta];
        if (!url) {
          await page.goto(`https://flow.google.com/?authuser=${cuenta}`, { waitUntil: "domcontentloaded" });
          await vigilar(page, `abrir Flow con la cuenta ${cuenta}`);
          await paso(page, "crear un proyecto nuevo", async () => { await page.getByText(/proyecto nuevo|new project/i).first().click({ timeout: 15000 }); await page.waitForURL(/\/project\//, { timeout: 20000 }); });
          url = page.url(); estado.proyectos[cuenta] = url; guardar();
          await renombrar(page, nombreProyecto(nombreVideo, Object.values(estado.clips).filter((c) => c.archivo).length, clips.length)); estado.nombres ??= {}; estado.nombres[cuenta] = nombreProyecto(nombreVideo, Object.values(estado.clips).filter((c) => c.archivo).length, clips.length); guardar();
        } else await page.goto(url, { waitUntil: "domcontentloaded" });
        const archivo = await generarClip({ page, clip, bible, salida: temp, soloImagen: !!flag("--solo-imagen"), pasoAPaso: !!flag("--paso-a-paso"), proyecto: url });
        if (archivo === "repetir") { console.log("↻ Repito el clip " + clip.n + " desde la imagen."); continue; }
        estado.clips[clip.n] = { archivo, cuenta, t: Date.now() }; guardar();
        await etiquetar(page, estado, nombreVideo, clips.length, cuenta, guardar);
        console.log(`✓ Clip ${clip.n} ${archivo ? "→ " + path.relative(ROOT, archivo) : "(imagen lista)"}`);
        break;
      } catch (e) {
        if (!(e instanceof CuentaAgotada)) throw e;
        console.log(`↻ Cuenta ${cuenta} fuera (${e.message}). Cambio a la siguiente.`);
        agotadas.add(cuenta); ci++;
      }
    }
  }
  console.log(`\nListo. Clips en ${path.relative(ROOT, salida)}. Para montarlos: node flow-montar.mjs …`);
  await ctx.close();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main().then(() => process.exit(0), (e) => { console.error("✗", e.message); process.exit(1); });   // la conexión con Brave mantendría vivo el proceso: se cierra al terminar
