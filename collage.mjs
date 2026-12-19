// Explicativo collage: de un tema o un guion a un video 9:16 de carteles de papel recortado, sin suscripciones.
//   1) planear()   la IA parte el tema en 6 escenas (titular, narración, descripción del cartel)
//   2) crear()     carteles en Flow (imágenes: 0 créditos) → movimiento (collage-motion.mjs) → voz, música y subtítulos (Posproducción) → cierre
// Un solo video a la vez. El estado queda en .cache/collage/ para poder volver a la pantalla sin perder el hilo.
import fs from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { askJson } from "./ai.mjs";
import { montar, estadoMontaje, hojaDe } from "./posprod.mjs";
import { codecVideo } from "./encoder.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(ROOT, ".cache", "collage"), SALIDA = path.join(ROOT, "output", "collage");
const BRAIN = "claude:sonnet", PUERTO = 9333, ESCENAS = 6, DUR = 8;
const fallo = (msg, status = 400) => Object.assign(new Error(msg), { status });

export const PALETAS = {
  ocre: { nombre: "Ocre, rojo y azul noche", fichas: ["#f4e8cd", "#e0a526", "#b9462d", "#1d3a52", "#2c7a7b"], texto: "ochre, brick red, deep night blue, warm orange, cream" },
  costa: { nombre: "Mostaza, verde azulado y terracota", fichas: ["#f4e8cd", "#e0a526", "#b9462d", "#1d5a68", "#2c7a7b"], texto: "mustard yellow, deep teal, terracotta red, cream" },
  pastel: { nombre: "Pastel alegre", fichas: ["#fff4df", "#f5b7a6", "#9cc9c0", "#f2d36b", "#8e7cc3"], texto: "soft pastel peach, mint, butter yellow, lavender, cream" },
  noche: { nombre: "Noche con neón", fichas: ["#f2ecd9", "#ff4d6d", "#22d3c5", "#f7c948", "#2a2f6b"], texto: "deep indigo night, hot pink, cyan, golden yellow, cream" },
};
const bloque = (pal) => `STYLE: Vox-style editorial paper-collage explainer poster: layered hand-cut paper cutouts with torn white edges, washi tape corners, soft real paper drop shadows, halftone dot patterns, newsprint scraps, slight print misregistration, aged paper grain. Palette: ${pal.texto}. Figures and objects are PRINTED illustrated paper cut-outs, not 3D, not CGI. No blood, no gore. Vertical 9:16.`;
const HUECO = "Leave the top 22% of the poster as calm plain paper texture, completely empty, for a headline added later. No text, no letters, no numbers anywhere.";

const FIGURA = (desc, pal) => `A single printed paper cut-out of ${desc}. Flat ILLUSTRATION (not a photograph), Vox-style editorial collage, halftone print texture, colors: ${pal.texto}, thick white torn paper edge all around. Only this one subject, whole and centered with wide margins, on a perfectly flat solid pure chroma green (#00FF00) background: no shadows, no scenery, no other objects, no text, no letters, no numbers.`;

// ---------- funciones puras (con pruebas) ----------
const limpia = (s, n) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** Deja el plan listo para crear: 6 escenas, titulares cortos en mayúsculas, texto sin saltos. */
export function normalizarPlan(p) {
  const esc = Array.isArray(p?.escenas) ? p.escenas : [];
  if (esc.length !== ESCENAS) throw fallo(`El plan necesita ${ESCENAS} escenas y trae ${esc.length}.`);
  const plan = {
    titulo: limpia(p.titulo, 80) || "Explicativo",
    cierre: limpia(p.cierre, 60).toUpperCase(),
    escenas: esc.map((e, i) => {
      const narracion = limpia(e.narracion, 220), titular = limpia(e.titular, 26).toUpperCase(), imagen = limpia(e.imagen, 900), imagen2 = limpia(e.imagen2, 900), recorte = limpia(e.recorte, 300);
      if (!narracion) throw fallo(`La escena ${i + 1} no tiene narración.`);
      if (!titular) throw fallo(`La escena ${i + 1} no tiene titular.`);
      if (!imagen) throw fallo(`La escena ${i + 1} no tiene descripción del cartel.`);
      return { titular, etiqueta: limpia(e.etiqueta, 24).toUpperCase(), narracion, imagen, imagen2, recorte };
    }),
  };
  return plan;
}

/** Frases de la voz con su momento de entrada: una por oración, con un silencio antes de una pregunta final. */
export function frasesDe(escenas, dur = DUR) {
  const out = [];
  escenas.forEach((e, i) => {
    const oraciones = e.narracion.match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g)?.map((x) => x.trim()).filter(Boolean) ?? [e.narracion];
    let t = i * dur + 0.4;
    oraciones.forEach((o, k) => {
      out.push({ at: Number(t.toFixed(1)), text: o });
      const palabras = o.split(/\s+/).length, habla = palabras * 0.36 + 0.3;
      t += habla + (oraciones[k + 1]?.startsWith("¿") ? 1.3 : 0.7);
    });
  });
  return out;
}

/** Segundo (dentro de la escena) en que entra la segunda imagen: con la segunda frase; si no la hay, a la mitad. */
export function cambioDe(escena, dur = DUR) {
  const at = frasesDe([escena], dur)[1]?.at;
  return at ? Math.min(Math.max(at - 0.3, 2.5), dur - 2) : dur / 2;
}

const CAMARAS = [
  [[0, 1.0, .5, .5], [8, 1.18, .5, .62]],
  [[0, 1.0, .5, .5], [4, 1.1, .45, .58], [8, 1.25, .58, .62]],
  [[0, 1.05, .5, .25], [8, 1.2, .55, .72]],
  [[0, 1.0, .5, .5], [4, 1.1, .45, .55], [8, 1.14, .52, .52]],
  [[0, 1.0, .5, .5], [8, 1.2, .6, .42]],
  [[0, 1.2, .5, .35], [8, 1.0, .5, .5]],
];
export const camaraDe = (i) => CAMARAS[i % CAMARAS.length];

// ---------- estado ----------
let job = null;
const guardar = () => { try { fs.mkdirSync(CACHE, { recursive: true }); fs.writeFileSync(path.join(CACHE, "job.json"), JSON.stringify(job, null, 1)); } catch {} };
export function estado() {
  if (!job) { try { job = JSON.parse(fs.readFileSync(path.join(CACHE, "job.json"), "utf8")); if (job.estado === "en curso") { job.estado = "error"; job.error = "La fábrica se reinició mientras se creaba el video. Vuelve a crearlo."; } } catch {} }
  return job;
}
const paso = (id, texto, pct) => { job.paso = id; job.texto = texto; if (pct != null) job.pct = Math.round(pct); job.log = (job.log ?? []).concat(`${new Date().toLocaleTimeString("es")} · ${texto}`).slice(-40); guardar(); };
const vivo = () => { if (job?.cancelado) throw fallo("Cancelado."); };

// ---------- 1) planear ----------
export async function planear({ tema, palabras }) {
  tema = String(tema ?? "").trim();
  if (tema.length < 8) throw fallo("Escribe de qué trata el video o pega el guion (al menos una frase).");
  const prompt = `Eres guionista de explicativos virales de TikTok en español (estilo Vox, collage de papel). Parte este tema o guion en EXACTAMENTE ${ESCENAS} escenas de ${DUR} segundos para un video vertical de ~48 s.

TEMA O GUION:
"""${tema.slice(0, 6000)}"""

Reglas:
- Escena 1 = gancho: la afirmación más sorprendente, en una frase. El giro o la respuesta llega entre las escenas 4 y 6.
- "narracion": 1 o 2 oraciones cortas, máximo ${palabras ?? 16} palabras en total, español neutro (sin voseo), sin emojis. La última escena NO deja ideas abiertas: primero la conclusión concreta (qué debe saber o hacer el espectador, una frase afirmativa y firme) y, si quieres, una pregunta corta al final. Nunca termines en una hipótesis o un "quizá".
- "titular": 1 a 3 palabras en mayúsculas que aparecen en grande (máx. 24 letras). Concreto, no genérico.
- "etiqueta": opcional, una frase corta (máx. 22 letras) o cadena vacía.
- "imagen": descripción en INGLÉS del cartel de collage de papel de la escena (qué objetos, personajes, lugar, composición). Si hay personajes, descríbelos igual cada vez (edad, ropa, pelo). Sin sangre. NO pidas texto, letras ni números dentro de la imagen (el titular se pone después).
- "imagen2": segundo cartel en INGLÉS de la MISMA escena, que entra a mitad de la narración: otro encuadre (primer plano de un detalle, o la consecuencia) que ilustre la segunda parte. Se dibuja por separado: repite la descripción completa de personajes y lugar. Mismas reglas que "imagen".
- "recorte": en INGLÉS, UNA sola figura u objeto protagonista de la escena (sin fondo ni lugar), que irá suelto delante del cartel. Si es un personaje, repite su descripción completa.
- Solo datos que puedas sostener; si dudas de una cifra, redáctala como aproximada ("unos", "casi").
- "cierre": la idea que se lleva el espectador, como sentencia afirmativa de 2 s, mayúsculas, máx. 40 letras (no una pregunta).
- "titulo": nombre corto del video.`;
  const r = await askJson(prompt, { type: "object", required: ["titulo", "cierre", "escenas"], properties: { titulo: { type: "string" }, cierre: { type: "string" }, escenas: { type: "array", items: { type: "object", required: ["titular", "narracion", "imagen", "imagen2", "recorte"], properties: { titular: { type: "string" }, etiqueta: { type: "string" }, narracion: { type: "string" }, imagen: { type: "string" }, imagen2: { type: "string" }, recorte: { type: "string" } } } } } }, BRAIN);
  return normalizarPlan(r);
}

// ---------- Flow ----------
const cdpVivo = async () => { try { return (await fetch(`http://127.0.0.1:${PUERTO}/json/version`, { signal: AbortSignal.timeout(1500) })).ok; } catch { return false; } };
const leerFlow = () => { try { return JSON.parse(fs.readFileSync(path.join(CACHE, "flow.json"), "utf8")); } catch { return {}; } };
async function conectar() {
  if (!(await cdpVivo())) { const { abrirBrave } = await import("./flow-pw.mjs"); await abrirBrave(); }
  const { chromium } = await import("playwright");
  const b = await chromium.connectOverCDP(`http://127.0.0.1:${PUERTO}`), ctx = b.contexts()[0];
  let p = ctx.pages().find((x) => /flow\.google\.com\/.*\/collection\//.test(x.url()));
  if (!p) {
    const url = leerFlow().coleccion;
    if (!url) { await b.close(); throw fallo("Abre Flow en el Brave del piloto, entra a un proyecto y a su colección, y déjalo abierto. Después pulsa «Comprobar»."); }
    p = await ctx.newPage(); await p.goto(url, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(3500);
  }
  if (!/\/collection\//.test(p.url())) { await b.close(); throw fallo("Flow no abrió la colección. Entra a mano a un proyecto y a su colección, y vuelve a probar."); }
  fs.mkdirSync(CACHE, { recursive: true }); fs.writeFileSync(path.join(CACHE, "flow.json"), JSON.stringify({ coleccion: p.url() }));
  const modoImagen = await p.locator("button", { hasText: /Nano Banana/ }).first().isVisible().catch(() => false);
  if (!modoImagen) { await b.close(); throw fallo("Flow no está en modo Imagen: cámbialo a «Imagen» (Nano Banana) en la pestaña de Flow y vuelve a probar."); }
  return { b, p, coleccion: p.url() };
}
export async function comprobarFlow() {
  try { const { b, p } = await conectar(); const url = p.url(); await b.close(); return { ok: true, url }; }
  catch (e) { return { ok: false, mensaje: e.message }; }
}

async function dibujar(p, prompt, destino) {
  const tiles = p.locator("flow-image-tile img[data-media-id]");
  const ids = () => tiles.evaluateAll((e) => e.map((x) => x.dataset.mediaId));
  const antes = new Set(await ids());
  const caja = p.getByRole("textbox", { name: /qu[eé] quieres crear/i }).first();
  await caja.click(); await caja.fill(prompt); await p.waitForTimeout(1500);
  if (!(await caja.innerText()).trim()) { await caja.click(); await p.keyboard.insertText(prompt); await p.waitForTimeout(1500); }
  await p.getByRole("button", { name: /iniciar generaci[oó]n/i }).first().click();
  const fin = Date.now() + 180000; let nuevo;
  while (!(nuevo = (await ids()).find((x) => !antes.has(x)))) { vivo(); if (Date.now() > fin) throw fallo("Flow no devolvió la imagen a tiempo. Revisa la pestaña de Flow."); await p.waitForTimeout(3000); }
  await p.waitForTimeout(3500);
  // tamaño original: se abre la imagen y se descarga
  const col = p.url();
  await p.locator(`img[data-media-id="${nuevo}"]`).first().click();
  await p.waitForURL(/\/edit\//, { timeout: 20000 }); await p.waitForTimeout(2500);
  await p.getByRole("button", { name: /descargar|download/i }).first().click(); await p.waitForTimeout(800);
  const [d] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), p.getByText(/Tamaño original/i).first().click()]);
  await d.saveAs(destino);
  await p.goto(col, { waitUntil: "domcontentloaded" }); await p.waitForTimeout(3500);
}

// ---------- 2) crear ----------
const nombreSeguro = (t) => String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "explicativo";
const correr = (cmd, args, opts = {}) => new Promise((ok, ko) => { const p = spawn(cmd, args, { cwd: ROOT, ...opts }); let err = ""; p.stderr?.on("data", (t) => (err += t)); p.stdout?.on("data", (t) => (err += t)); job.proceso = p.pid; p.on("error", ko); p.on("close", (c) => (c === 0 ? ok() : ko(new Error(err.trim().split("\n").slice(-3).join(" | ") || `${cmd} terminó con código ${c}`)))); });

export function crear({ plan, voz, paleta, musica, subtitulos }) {
  if (job?.estado === "en curso") throw fallo("Ya se está creando un video: espera a que termine.", 409);
  plan = normalizarPlan(plan);
  const pal = PALETAS[paleta] ?? PALETAS.ocre, slug = nombreSeguro(plan.titulo);
  const dir = path.join(SALIDA, slug), sb = path.join(dir, "storyboard");
  fs.mkdirSync(sb, { recursive: true });
  fs.writeFileSync(path.join(dir, "plan.json"), JSON.stringify({ plan, voz, paleta, musica, subtitulos }, null, 1));
  job = { estado: "en curso", slug, titulo: plan.titulo, paso: "flow", texto: "Conectando con Flow…", pct: 1, log: [], iniciado: Date.now(), carteles: 0, total: plan.escenas.reduce((n, e) => n + 1 + !!e.imagen2 + !!e.recorte, 0) };
  guardar();
  (async () => {
    const imagenes = [];
    // 0 · la voz: si usa VoiceStudio, tiene que estar abierto (se avisa antes de gastar minutos)
    if (/^(clon:|[a-z]{2}_[a-z]+$)/.test(voz)) {
      paso("carteles", "Comprobando VoiceStudio…", 1);
      const ok = await fetch("http://127.0.0.1:3900/health", { signal: AbortSignal.timeout(3000) }).then((r) => r.ok).catch(() => false);
      if (!ok) throw fallo("VoiceStudio no está abierto y la voz elegida lo necesita. Ábrelo y vuelve a pulsar «Crear el video» (o elige una voz Supertonic).");
    }
    // la voz se genera ya, en otro proceso, mientras Flow dibuja (queda en caché y el montaje la encuentra hecha)
    let vozLista = Promise.resolve();
    try {
      const hoja = hojaDe({ voz, frases: frasesDe(plan.escenas), musica: "ninguna", niveles: {} }, { video: "x.mp4", salida: "x.mp4", total: ESCENAS * DUR });
      const f = path.join(dir, "voz-previa.json"); fs.writeFileSync(f, JSON.stringify(hoja));
      const pr = spawn(process.execPath, [path.join(ROOT, "posprod.mjs"), "calentar", f], { cwd: ROOT, stdio: "ignore" });
      job.procesoVoz = pr.pid;
      vozLista = new Promise((ok) => { pr.on("close", ok); pr.on("error", ok); });
    } catch {}
    // 1 · carteles
    paso("carteles", "Conectando con Flow…", 2);
    let con = await conectar();
    try {
      const carteles = plan.escenas.flatMap((e, i) => [e.imagen, e.imagen2, e.recorte].map((desc, v) => ({ desc, i, v }))).filter((c) => c.desc);
      for (const [n, { desc, i, v }] of carteles.entries()) {
        vivo(); const prompt = (v === 2 ? FIGURA(desc, pal) : `${bloque(pal)} ${desc} ${HUECO}`).replace(/\s+/g, " ");
        const destino = path.join(sb, `full-0${i + 1}${["", "b", "r"][v]}-${createHash("sha1").update(prompt).digest("hex").slice(0, 8)}.jpg`);   // el mismo cartel no se vuelve a dibujar
        (imagenes[i] ??= [])[v] = path.basename(destino);
        for (let intento = 1; !fs.existsSync(destino); intento++) {
          paso("carteles", `Dibujando el cartel ${n + 1} de ${carteles.length}: «${plan.escenas[i].titular}»${intento > 1 ? ` (intento ${intento})` : ""}`, 4 + (n / carteles.length) * 40);
          try { await dibujar(con.p, prompt, destino); }
          catch (e) {   // la pestaña se cerró o Flow se colgó: se reconecta y se repite ese cartel (las imágenes de Flow no cuestan créditos)
            vivo(); if (intento >= 3) throw e;
            paso("carteles", `Flow se cortó (${e.message.split("\n")[0].slice(0, 80)}); reconectando…`);
            await con.b.close().catch(() => {}); await new Promise((r) => setTimeout(r, 4000)); con = await conectar();
          }
        }
        job.carteles = n + 1; guardar();
      }
    } finally { await con.b.close().catch(() => {}); }
    // las figuras sueltas pierden el fondo verde; si una no salió sobre fondo liso, esa escena va sin ella
    for (const [i, [, , r]] of imagenes.entries()) {
      if (!r) continue;
      const png = r.replace(/\.jpg$/, ".png");
      try { await correr("python3", [path.join(ROOT, "tools", "recortar.py"), path.join(sb, r), path.join(sb, png)]); imagenes[i][2] = png; }
      catch { imagenes[i][2] = null; paso("carteles", `La figura de la escena ${i + 1} no salió sobre fondo liso: va sin ella.`); }
    }
    // 2 · movimiento
    vivo(); paso("movimiento", "Animando los carteles: titulares, cámara y transiciones…", 46);
    const motion = { paleta: pal.fichas, escenas: plan.escenas.map((e, i) => ({ img: imagenes[i][0], ...(imagenes[i][1] ? { img2: imagenes[i][1], cambio: cambioDe(e) } : {}), ...(imagenes[i][2] ? { figura: imagenes[i][2] } : {}), dur: DUR, camara: camaraDe(i), titulo: e.titular, tituloAt: 0.4, tituloY: 0.06, ...(e.etiqueta ? { etiqueta: e.etiqueta, etiquetaAt: 2.2, etiquetaX: 300, etiquetaY: 0.3 } : {}) })) };
    fs.writeFileSync(path.join(sb, "motion.json"), JSON.stringify(motion, null, 1));
    const mudo = path.join(dir, `${slug}-motion.mp4`);
    await correr(process.execPath, ["collage-motion.mjs", path.join(sb, "motion.json"), mudo]);
    // 3 · voz, música y subtítulos
    vivo(); paso("voz", "Poniendo la voz, la música y los subtítulos…", 70);
    await vozLista;
    const rel = path.relative(ROOT, mudo);
    const r = montar({ video: rel, voz, vozArchivo: "", frases: frasesDe(plan.escenas), musica: musica ? "generada" : "ninguna", niveles: { voz: 1.5, musica: 0.14, original: 0 }, subtitulos: subtitulos ? "papel" : false, parpadeos: "0", sinAudio: false });
    for (;;) { vivo(); const t = estadoMontaje(); if (t && t.estado !== "en curso") { if (t.estado === "error") throw fallo("No se pudo poner la voz: " + (t.log ?? "").split("\n").slice(-2).join(" ")); break; } await new Promise((r2) => setTimeout(r2, 2000)); }
    // 4 · cierre de 2 s
    vivo(); paso("cierre", "Añadiendo el cierre…", 92);
    const png = path.join(dir, "cierre.png"), final = path.join(dir, `${slug}-${new Date().toISOString().replace(/\D/g, "").slice(4, 12)}.mp4`);
    await correr("python3", [path.join(ROOT, "tools", "tarjeta_cierre.py"), png, plan.cierre || plan.titulo.toUpperCase()]);
    const sonoro = path.join(ROOT, r.salida);
    await correr("ffmpeg", ["-y", "-v", "error", "-i", sonoro, "-loop", "1", "-i", png, "-filter_complex", `[0:v]tpad=stop_mode=clone:stop_duration=2[a];[a][1:v]overlay=enable='gte(t,${ESCENAS * DUR})':shortest=1,fade=t=out:st=${ESCENAS * DUR + 1.5}:d=0.5[v];[0:a]apad=pad_dur=2,afade=t=out:st=${ESCENAS * DUR + 1}:d=1[au]`, "-map", "[v]", "-map", "[au]", "-t", String(ESCENAS * DUR + 2), ...codecVideo("final"), "-c:a", "aac", "-b:a", "192k", final]);
    job.estado = "listo"; job.pct = 100; job.texto = "Listo"; job.salida = path.relative(path.join(ROOT, "output"), final).split(path.sep).join("/"); job.fin = Date.now(); guardar();
  })().catch((e) => { job.estado = "error"; job.error = e.message; job.fin = Date.now(); guardar(); });
  return { slug };
}

export function cancelar() {
  if (job?.estado !== "en curso") return { ok: true };
  job.cancelado = true;
  for (const pid of [job.proceso, job.procesoVoz]) if (pid) try { process.kill(pid); } catch {}
  return { ok: true };
}
