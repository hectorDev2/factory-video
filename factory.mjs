#!/usr/bin/env node
// Video factory: plantillas HyperFrames parametrizadas + archivos de jobs JSON → MP4 en lote.
//
//   node factory.mjs list                         plantillas y sus variables
//   node factory.mjs new <nombre> [--from <base>] crea una plantilla nueva copiando otra
//   node factory.mjs preview <plantilla>          abre el Studio de la plantilla
//   node factory.mjs render <jobs.json> [--only <video>] [--quality draft|looks|delivery] [--concurrency N] [--fail-fast]
//   node factory.mjs validate <jobs.json>         valida un archivo de jobs sin renderizar
//   node factory.mjs music                        pistas disponibles en music/
//   node factory.mjs fetch <url|búsqueda> [--hook N]  descarga con spotDL a music/ (solo experimental)
//   node factory.mjs ui [--port 4600]             interfaz para elegir qué parte de cada canción usar

import { rutasReverse } from "./reverse.mjs";
import { rutasPosprod } from "./posprod.mjs";
import { rutasDescripcion } from "./descripcion.mjs";
import { sfxStatus } from "./sfx.mjs";
import { aiStatus, loadConfig, saveConfig, parseSpec, specToString, testAi, askJson, FACTORY_CODEX_HOME } from "./ai.mjs";
import { STYLES as SONG_STYLES } from "./synth.mjs";
import { spawn, spawnSync } from "node:child_process";
import http from "node:http";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { FORMAT_IDS, PLATFORMS, readCopy, writeCopy, previewPlan } from "./generate.mjs";
import { LYRIC_STYLES, LYRIC_FONTS, LYRIC_POSITIONS } from "./lyrics.mjs";
import { captureSite, normalizeUrl } from "./site.mjs";
import { createMotion } from "./motion.mjs";
import { filmStyles, filmStatus } from "./film.mjs";
import { songScript } from "./song.mjs";
import { findOfficial } from "./lyricsource.mjs";
import { createTikTok } from "./tiktok.mjs";
import { resumen as budgetSummary, DEFAULT_LIMITS } from "./presupuesto.mjs";
import { vozConfig, vozEstado, vozSintetiza, urlSegura } from "./voz-tts.mjs";
import * as clon from "./clonar-voz.mjs";
import * as collage from "./collage.mjs";
import { componer } from "./musica-eleven.mjs";
import { estado, correrPruebas } from "./estado.mjs";
import { syncStatus, syncAll, syncTodo, registrarPublicacion, importarTikTok } from "./insforge-sync.mjs";
import { findBin, hasBin, NPX, NPX_ARGS, PYTHON, revealArgs } from "./bin.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES = path.join(ROOT, "templates");
const OUTPUT = path.join(ROOT, "output");
const HF_VERSION = "0.9.79"; // fijado para que cada plantilla renderice igual con el tiempo
const MUSIC = path.join(ROOT, "music");
const MEDIA = path.join(ROOT, "media");
const DOWNLOADS = path.join(ROOT, "downloads"); // descargas sueltas (sin cliente)
// Plan de arranque de TikTok (editable por cliente). Los horarios son una prueba, no una regla: cada cuenta debe medir los suyos.
const DEFAULT_MARKETING = {
  channel: "", timezone: "", slots: ["08:00", "21:00", "sáb 12:00"],
  hashtags: { formato: ["#letras", "#lyrics", "#lyricvideo", "#letrasdecanciones"], traduccion: ["#traduccion", "#subtitulado", "#spanishlyrics"], cancion: [], marca: [] },
  notes: "",
};
const FLOWAUTO = { proc: null, log: [], waiting: false, revisar: null };
// El registro y las vistas del piloto se guardan en output/flow/<video>/registro.json: si el servidor se cierra o se cae, al volver se recuperan.
let flowRegT = null;
function flowRegistro(fin = false) {
  if (!FLOWAUTO.out) return;
  clearTimeout(flowRegT);
  flowRegT = setTimeout(() => { try { fs.writeFileSync(path.join(ROOT, FLOWAUTO.out, "registro.json"), JSON.stringify({ log: FLOWAUTO.log, vistas: FLOWAUTO.vistas ?? {}, out: FLOWAUTO.out, plan: FLOWAUTO.plan, code: FLOWAUTO.code, fin, t: Date.now() })); } catch {} }, fin ? 0 : 1500);
}
// El piloto de Flow como un proceso más del «Centro de procesos» (campana): progreso, paso actual, cancelar.
function flowRun() {
  if (!FLOWAUTO.started || !FLOWAUTO.out) return null;
  const vivo = !!FLOWAUTO.proc, log = FLOWAUTO.log ?? [], lg = log.join("\n");
  const fin = !vivo && FLOWAUTO.code != null ? (FLOWAUTO.finishedAt ??= Date.now()) : null;
  if (fin && (Date.now() - fin > 30 * 60000 || FLOWAUTO.descartado === FLOWAUTO.started)) return null;
  const pend = (lg.match(/por generar \(([\d, ]+)\)/g) ?? []).pop()?.match(/\d+/g)?.length ?? 0;
  const hechas = new Set([...lg.matchAll(/✓ Escena (\d+) lista/g)].map((m) => m[1])).size;
  let pct = pend ? Math.round((hechas / pend) * 82) : 0;
  if (/Uniendo/.test(lg)) pct = Math.max(pct, 84); if (/Posproducci/.test(lg)) pct = Math.max(pct, 90); if (FLOWAUTO.final) pct = 100;
  const ultima = [...log].reverse().find((l) => l.trim() && !l.startsWith("⏸")) ?? "";
  const espera = FLOWAUTO.waiting ? (log.filter((l) => l.startsWith("⏸")).pop() ?? "").replace(/^⏸\s*/, "") : "";
  const ok = fin && FLOWAUTO.code === 0;
  const status = vivo ? "trabajando" : ok ? "listo" : "falló";
  const cur = [...lg.matchAll(/▶ Clip (\d+)/g)].pop()?.[1];
  return { id: "flow-auto", kind: "flow", status, phase: espera ? "Necesita tu ayuda" : cur && vivo ? `Escena ${cur} de ${pend || "?"}` : "Piloto de Flow", pct,
    error: !vivo && !ok ? (log.filter((l) => /⛔|✗|Error/.test(l)).pop() ?? "El piloto se detuvo (mira el registro en Flow).") : null,
    createdAt: FLOWAUTO.started, startedAt: FLOWAUTO.started, updatedAt: Date.now(), finishedAt: fin, pid: FLOWAUTO.proc?.pid ?? null, alive: vivo,
    last: (espera ? "⏸ " + espera : ultima).replace(/^\s*·\s*/, "").slice(0, 120), name: path.basename(FLOWAUTO.out), client: "Flow", outputs: [], project: null, stage: null, stalled: false, retryAt: null, hidden: false };
}
(() => {
  try {
    const base = path.join(OUTPUT, "flow");
    const regs = fs.readdirSync(base).map((d) => path.join(base, d, "registro.json")).filter((f) => fs.existsSync(f)).map((f) => ({ f, m: fs.statSync(f).mtimeMs })).sort((a, b) => b.m - a.m);
    if (!regs[0]) return;
    const r = JSON.parse(fs.readFileSync(regs[0].f, "utf8"));
    Object.assign(FLOWAUTO, { log: r.log ?? [], vistas: r.vistas ?? {}, out: r.out, plan: r.plan, code: r.code ?? null });
    if (!r.fin) FLOWAUTO.log.push("⚠ El piloto se interrumpió (el servidor se cerró). Tus escenas, prompts e imágenes están guardados: pulsa «Siguiente escena» para continuar donde se quedó.");
  } catch {}
})();
const RUNS = path.join(ROOT, "runs"); // estado de cada generación con Claude
const BOOT = Date.now().toString(36); // cambia en cada arranque: la página avisa para recargar // media/<cliente>/<carpeta>/<archivo>
const MEDIA_EXT = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", ".svg", ".mp4", ".mov", ".webm"];
const AUDIO_EXT = [".mp3", ".m4a", ".wav", ".aac", ".flac", ".ogg"];
const LOUDNESS = "loudnorm=I=-14:TP=-1.5:LRA=11"; // -14 LUFS: el objetivo de Instagram/TikTok/YouTube
// Claves de fila que no son variables: nombre del archivo de salida y segundo de entrada a la canción.
const RESERVED = new Set(["name", "musicStart", "media"]);

const [cmd, ...rest] = process.argv.slice(2);
const flags = parseFlags(rest);

const commands = { list, new: create, preview, render, validate, music: listMusic, fetch, ui };
if (!commands[cmd]) {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 12).join("\n").replaceAll("// ", ""));
  process.exit(cmd ? 1 : 0);
}
await commands[cmd]();

// ---------- comandos ----------

function list() {
  for (const name of templateNames()) {
    const { vars, duration, width, height } = readTemplate(name);
    console.log(`\n${name}  (${width}×${height}, ${duration}s)`);
    for (const v of vars) console.log(`  ${v.id.padEnd(14)} ${v.type.padEnd(7)} ${JSON.stringify(v.default)}`);
  }
}

function create() {
  const name = flags._[0];
  const from = flags.from ?? "title-card";
  if (!name || !/^[a-z0-9-]+$/.test(name)) fail("Uso: new <nombre-en-kebab-case> [--from <plantilla>]");
  const dest = path.join(TEMPLATES, name);
  if (fs.existsSync(dest)) fail(`La plantilla "${name}" ya existe.`);
  fs.cpSync(templateDir(from), dest, {
    recursive: true,
    filter: (src) => !/[/\\](\.hyperframes|renders|node_modules)([/\\]|$)/.test(src),
  });
  const meta = path.join(dest, "meta.json");
  fs.writeFileSync(meta, JSON.stringify({ id: name, name, createdAt: new Date().toISOString() }, null, 2) + "\n");
  console.log(`Plantilla creada: templates/${name} (copiada de ${from})`);
}

function preview() {
  const dir = templateDir(flags._[0] ?? fail("Uso: preview <plantilla>"));
  hf(["preview", "--background"], dir);
}

function validate() {
  const job = loadJob(flags._[0]);
  console.log(`OK: ${job.rows.length} videos con la plantilla "${job.template}".`);
  return job;
}

function render() {
  const job = validate();
  if (flags.only) {
    job.rows = job.rows.filter((r) => r.name === flags.only);
    if (!job.rows.length) fail(`No hay un video "${flags.only}" en ${flags._[0]}.`);
  }
  const jobName = path.basename(flags._[0], ".json");
  const outDir = path.join(OUTPUT, job.template, jobName);
  fs.mkdirSync(outDir, { recursive: true });

  prepareMedia(job);
  prepareMusic(job);
  flagExperimental(job, outDir);

  const batchFile = path.join(outDir, "batch.json");
  fs.writeFileSync(batchFile, JSON.stringify({ rows: job.rows }, null, 2));

  const args = [
    "render",
    "--batch", batchFile,
    "--output", path.join(outDir, "{name}.mp4"),
    "--quality", flags.quality ?? job.quality ?? "looks",
    "--batch-concurrency", String(flags.concurrency ?? 1),
  ];
  if (flags["fail-fast"]) args.push("--batch-fail-fast");

  const status = hf(args, templateDir(job.template));
  summarize(outDir);
  process.exit(status);
}

// ---------- interfaz ----------

function ui() {
  const port = Number(flags.port ?? 4600);
  // Ctrl+C es la forma normal de cerrar la interfaz: se sale con código 0. Sin esto, en Windows el proceso muere con
  // 0xC000013A (STATUS_CONTROL_C_EXIT) y `npm run ui` lo informa como error (ELIFECYCLE + aviso de node_modules).
  const shutdown = () => { console.log("\nFactory cerrada."); process.exit(0); };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  // La URL de redirección tiene que coincidir EXACTA con la registrada en TikTok for Developers (Login Kit → Desktop).
  const motion = createMotion({ root: ROOT, output: OUTPUT });
  const tiktok = createTikTok({ dir: path.join(ROOT, "social"), outputDir: OUTPUT, redirectUri: `http://localhost:${port}/api/tiktok/callback/`, onDone: (it) => registrarPublicacion({ video_name: it.name, video_path: it.video, platform: "tiktok", published_at: it.at, source: "app", notes: it.status === "publicado" ? "Publicado desde la app" : "Enviado como borrador a la bandeja de TikTok" }) });
  const tiktokCallback = async (req, res, q) => {
    let ok = true, msg;
    try { const u = await tiktok.callback(q); msg = `Cuenta vinculada${u?.name ? `: ${u.name}` : ""}.`; }
    catch (e) { ok = false; msg = e.message; }
    const safe = msg.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
    res.writeHead(ok ? 200 : 400, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    res.end(`<!doctype html><meta charset="utf-8"><title>TikTok</title><body style="font:15px system-ui;background:#111;color:#eee;display:grid;place-items:center;height:100vh;margin:0">
      <div style="text-align:center;max-width:460px"><h2>${ok ? "✅ Listo" : "⚠️ No se pudo vincular"}</h2><p>${safe}</p><p><a style="color:#ff5e62" href="/">Volver a la factory</a></p></div>
      <script>try { window.opener && window.opener.postMessage("tiktok-linked", "*"); } catch {} ${ok ? "setTimeout(() => window.close(), 1500);" : ""}</script>`);
  };
  const routes = {
    ...rutasReverse({ json, body, rawBody, streamFile, notFound }),
    ...rutasPosprod({ json, body, rawBody, streamFile, canciones: { archivo: findTrack, listar: () => (fs.existsSync(MUSIC) ? fs.readdirSync(MUSIC).filter((f) => AUDIO_EXT.includes(path.extname(f).toLowerCase())).map((f) => path.basename(f, path.extname(f))) : []).map((id) => ({ id, nombre: musicLibrary()[id]?.title ?? id })) } }),
    ...rutasDescripcion({ json, body, askJson, video: outputVideo, mediaDir: MEDIA }),
    "GET /api/tiktok/status": (req, res) => json(res, tiktok.status()),
    "POST /api/tiktok/app": async (req, res) => json(res, tiktok.configure(await body(req))),
    "POST /api/tiktok/auth": (req, res) => json(res, { url: tiktok.authUrl() }),
    "GET /api/tiktok/callback/": tiktokCallback,
    "GET /api/tiktok/callback": tiktokCallback,
    "POST /api/tiktok/unlink": async (req, res) => json(res, await tiktok.unlink()),
    "GET /api/tiktok/queue": (req, res) => json(res, { items: tiktok.queue() }),
    "POST /api/tiktok/schedule": async (req, res) => json(res, { item: tiktok.schedule(await body(req)) }),
    "POST /api/tiktok/remove": async (req, res) => json(res, tiktok.remove((await body(req)).id)),
    "POST /api/tiktok/retry": async (req, res) => json(res, tiktok.retry((await body(req)).id)),
    "GET /": (req, res) => sendFile(res, path.join(ROOT, "ui", "index.html"), "text/html; charset=utf-8"),
    "GET /api/version": (req, res) => json(res, { version: BOOT, ui: fs.statSync(path.join(ROOT, "ui", "index.html")).mtimeMs }),
    "GET /api/state": (req, res) => json(res, {
      tracks: trackNames().map((id) => ({ id, duration: probeDuration(findTrack(id)), ...musicLibrary()[id] })),
      templates: templateNames().map((name) => ({ name, ...readTemplate(name), slots: templateSlots(name) })),
      clients: mediaProjects(), sfx: sfxStatus(), tools: toolStatus(), ai: aiStatus(), elevenlabs: clon.configurado(),
      lyricStyles: Object.entries(LYRIC_STYLES).map(([id, label]) => ({ id, label })), lyricFonts: LYRIC_FONTS, lyricPositions: Object.entries(LYRIC_POSITIONS).map(([id, label]) => ({ id, label })),
      songStyles: Object.entries(SONG_STYLES).map(([id, v]) => ({ id, label: v.label, bpm: v.bpm, scale: v.scale })),
      platforms: Object.entries(PLATFORMS).map(([id, p]) => ({ id, network: p.network, label: p.label, w: p.w, h: p.h, max: p.max })),
      jobs: fs.readdirSync(path.join(ROOT, "jobs")).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, "")),
    }),
    "GET /api/audio": (req, res, q) => streamAudio(req, res, findTrack(q.get("id")) ?? notFound()),
    "GET /api/peaks": (req, res, q) => json(res, peaks(q.get("id"))),
    "GET /api/beats": async (req, res, q) => json(res, await trackBeats(q.get("id"))),
    "GET /api/media": (req, res, q) => {
      const project = safeName(q.get("project"));
      const slots = fs.existsSync(path.join(MEDIA, project)) ? fs.readdirSync(path.join(MEDIA, project), { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith(".")).map((d) => d.name) : [];
      json(res, { project, slots: Object.fromEntries(slots.map((sl) => [sl, mediaFiles(project, sl)])) });
    },
    "GET /api/media/file": (req, res, q) => {
      const file = path.join(MEDIA, safeName(q.get("project")), safeName(q.get("slot")), safeName(q.get("file")));
      if (!fs.existsSync(file)) notFound();
      const type = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".avif": "image/avif", ".svg": "image/svg+xml", ".mp4": "video/mp4", ".mov": "video/quicktime", ".webm": "video/webm" }[path.extname(file).toLowerCase()];
      streamFile(req, res, file, type ?? "application/octet-stream");
    },
    "POST /api/media/upload": async (req, res, q) => {
      const project = safeName(q.get("project")), slot = safeName(q.get("slot")), file = safeName(q.get("file"));
      if (!MEDIA_EXT.includes(path.extname(file).toLowerCase())) return json(res, { error: `${file}: solo imágenes o video` }, 400);
      const dir = path.join(MEDIA, project, slot);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, file), await rawBody(req));
      json(res, { ok: true });
    },
    "POST /api/media/order": async (req, res) => {
      const { project, slot, files } = await body(req);
      const dir = path.join(MEDIA, safeName(project), safeName(slot));
      if (!fs.existsSync(dir) || !Array.isArray(files)) return json(res, { error: "orden inválido" }, 400);
      fs.writeFileSync(path.join(dir, ".order.json"), JSON.stringify(files.map(safeName)));
      json(res, { ok: true });
    },
    "POST /api/media/delete": async (req, res) => {
      const { project, slot, file } = await body(req);
      fs.rmSync(path.join(MEDIA, safeName(project), safeName(slot), safeName(file)), { force: true });
      json(res, { ok: true });
    },
    // Plan de cortes de antemano (sin gastar Claude): qué imagen entra en cada beat y con qué transición.
    "POST /api/plan": async (req, res) => {
      const b = await body(req);
      const client = safeName(b.client);
      const track = findTrack(b.track);
      if (!track) return json(res, { error: "elige una canción" }, 400);
      const duration = Number(b.duration), start = Number(b.start);
      if (!(duration >= 5) || !(start >= 0)) return json(res, { error: "fragmento inválido" }, 400);
      const folders = pickFolders(client, b.folderOrder);
      if (!folders.length) return json(res, { error: "este cliente no tiene imágenes" }, 400);
      try { json(res, await previewPlan({ root: ROOT, req: { client, folders, track: { id: b.track, file: track }, start, duration } })); }
      catch (e) { json(res, { error: e.message }, 500); }
    },
    // Ponerle letra (español / inglés, con efectos) a un video de la carpeta de un cliente.
    "POST /api/lyrics": async (req, res) => {
      const b = await body(req);
      const client = safeName(b.client ?? "");
      const source = String(b.source ?? "");
      const fromOutput = !!b.fromOutput;
      const file = fromOutput ? path.resolve(OUTPUT, source) : path.resolve(MEDIA, client, source);
      if (!file.startsWith((fromOutput ? OUTPUT : path.join(MEDIA, client)) + path.sep) || !fs.existsSync(file)) return json(res, { error: "no encuentro ese video" }, 400);
      const name = slug(b.name || `letra-${path.basename(source, path.extname(source))}`).slice(0, 50) || "letra";
      // Canción de la biblioteca en lugar del audio del video: es la que suena y la que se subtitula.
      let music = null;
      if (b.track) {
        const id = String(b.track), tf = findTrack(id);
        if (!tf) return json(res, { error: "esa canción ya no está en tu biblioteca (music/)" }, 400);
        const info = musicLibrary()[id] ?? {};
        music = { id, file: tf, from: Math.max(0, Number(b.trackFrom) || 0), artist: info.artist ?? null, title: info.title ?? id };
      }
      const g = {
        id: `${Date.now().toString(36)}-${name}`, kind: "lyrics", status: "en cola", phase: "En cola", pct: 0, activity: [], createdAt: Date.now(),
        req: { client, name, source, fromOutput, font: LYRIC_FONTS.includes(b.font) ? b.font : null, position: LYRIC_POSITIONS[b.position] ? b.position : "bottom", title: String(b.title ?? name).slice(0, 80), format: PLATFORMS[b.format] ? b.format : "instagram-reels", show: ["both", "es", "en"].includes(b.show) ? b.show : "both",
               language: ["auto", "es", "en"].includes(b.language) ? b.language : "auto", style: LYRIC_STYLES[b.style] ? b.style : "karaoke",
               accent: /^#[0-9a-f]{6}$/i.test(b.accent ?? "") ? b.accent : null, from: Math.max(0, Number(b.from) || 0), duration: Number(b.duration) || null, full: !!b.full, music, customLyrics: String(b.customLyrics || (music && ownLyrics(music.id)) || "").slice(0, 6000), official: b.official && Array.isArray(b.official.lines) ? { start: Number(b.official.start) || 0, lines: b.official.lines.slice(0, 400).map((l) => ({ t: Number(l.t) || 0, text: String(l.text ?? "").slice(0, 300) })) } : null,
               model: specToString(parseSpec(b.model)), quality: ["draft", "looks", "delivery"].includes(b.quality) ? b.quality : "looks" },
      };
      startRun(g);
      json(res, { id: g.id });
    },
    // Buscar videos (como Video Downloader): yt-dlp "ytsearchN:" sin descargar nada.
    "GET /api/video/search": async (req, res, q) => {
      const text = (q.get("q") ?? "").trim();
      if (!text) return json(res, { error: "escribe qué buscar" }, 400);
      const r = await run(ytdlpBin(), ["--no-warnings", "--flat-playlist", "--js-runtimes", `node:${process.execPath}`, "-J", `ytsearch10:${text}`], 60000);
      let data; try { data = JSON.parse(r.log.slice(r.log.indexOf("{"))); } catch { return json(res, { error: r.log.trim().split("\n").pop() || "la búsqueda falló" }, 500); }
      json(res, { results: (data.entries ?? []).filter((e) => e?.id).map((e) => ({
        url: e.url?.startsWith("http") ? e.url : `https://www.youtube.com/watch?v=${e.id}`, title: e.title, channel: e.channel ?? e.uploader ?? "",
        duration: e.duration ?? null, views: e.view_count ?? null, thumb: e.thumbnails?.at(-1)?.url ?? `https://i.ytimg.com/vi/${e.id}/mqdefault.jpg` })) });
    },
    // Descargar un video de YouTube, Instagram, TikTok, Facebook, X… a la carpeta de un cliente (yt-dlp).
    "POST /api/media/ingest": async (req, res) => {
      const b = await body(req);
      const { client, url, folder, preview } = b;
      const audio = !!b.audio && !preview, standalone = !preview && !client;
      const start = Number(b.start), end = Number(b.end);
      const section = Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start ? [start, end] : null;
      const project = preview || standalone ? "" : safeName(client);
      if (!preview && !standalone && !fs.existsSync(path.join(MEDIA, project))) return json(res, { error: "ese cliente no existe" }, 400);
      let u; try { u = new URL(String(url).trim()); } catch { return json(res, { error: "pega un enlace completo (https://…)" }, 400); }
      if (!/^https?:$/.test(u.protocol)) return json(res, { error: "solo enlaces http(s)" }, 400);
      const id = `dl-${Date.now().toString(36)}`;
      const job = { status: "descargando", pct: 1, phase: "Conectando con el sitio", file: null, error: null, startedAt: Date.now(), updatedAt: Date.now() };
      INGEST.set(id, job);
      // La vista previa va a runs/previews (ligera, 480p, se borra sola); la descarga final, a la carpeta del cliente.
      const dir = preview ? path.join(RUNS, "previews") : standalone ? DOWNLOADS : path.join(MEDIA, project, safeName(folder || "clips"));
      fs.mkdirSync(dir, { recursive: true });
      if (preview) for (const f of fs.readdirSync(dir)) { const fp = path.join(dir, f); if (Date.now() - fs.statSync(fp).mtimeMs > 3600e3) fs.rmSync(fp, { recursive: true, force: true }); }
      const tmp = path.join(dir, `.incoming-${id}`);
      fs.mkdirSync(tmp, { recursive: true });
      const bin = ytdlpBin();
      const fmtArgs = preview
        ? ["-f", "b[height<=480][ext=mp4]/bv*[height<=480][vcodec^=avc]+ba[acodec^=mp4a]/b[height<=480]/w", "--max-filesize", "400M"]
        : audio ? ["-f", "bestaudio[ext=m4a]/bestaudio", "-x", "--audio-format", "m4a", "--max-filesize", "200M"]
        : ["-S", "res:1080,vcodec:h264,acodec:aac", "--max-filesize", "700M"];
      const args = ["--no-warnings", "--no-quiet", "--no-playlist", "--newline", "--js-runtimes", `node:${process.execPath}`, ...fmtArgs,
        ...(section && !preview ? ["--download-sections", `*${section[0]}-${section[1]}`, ...(audio ? [] : ["--force-keyframes-at-cuts"])] : []),
        "--progress-template", "download:PCT %(progress._percent_str)s", "--print", "after_move:INFO %(title)s\t%(uploader)s\t%(webpage_url)s\t%(duration)s",
        "--merge-output-format", "mp4", "-o", path.join(tmp, "%(title).80B.%(ext)s"), u.href];
      let info = "", err = "";
      const child = spawn(bin, args, { detached: true, env: { ...process.env, PYTHONUNBUFFERED: "1" } });
      INGEST_CHILD.set(id, child);
      const killAll = () => { try { process.kill(-child.pid, "SIGTERM"); } catch { child.kill(); } };
      child.killAll = killAll;
      const timer = setTimeout(killAll, 900000);
      const secLen = section ? section[1] - section[0] : 0;
      const line = (d) => String(d).split(/[\r\n]+/).forEach((l) => {
        if (!l.trim()) return;
        job.updatedAt = Date.now();
        const m = l.match(/^PCT\s+([\d.]+)%/), ft = l.match(/time=(\d+):(\d+):([\d.]+)/);
        if (m) { job.pct = Math.max(job.pct, Math.min(95, Number(m[1]) * 0.95)); job.phase = "Descargando"; }
        else if (ft && secLen) { const t = Number(ft[1]) * 3600 + Number(ft[2]) * 60 + Number(ft[3]); job.pct = Math.max(job.pct, Math.min(95, (t / secLen) * 95)); job.phase = "Cortando el tramo"; }
        else if (l.startsWith("INFO ")) info = l.slice(5);
        else if (/Merger|Fixup|ExtractAudio/.test(l)) job.phase = "Preparando el archivo";
        else if (/Downloading \d+ time ranges|Destination:/.test(l)) job.phase = section ? "Cortando el tramo" : "Descargando";
        else if (/Downloading \d+ format/.test(l)) { job.phase = "Eligiendo la calidad"; job.pct = Math.max(job.pct, 3); }
        else if (/Extracting URL|Downloading webpage|player API|m3u8|JS challenges|Downloading .*JSON/.test(l)) { job.phase = "Leyendo el enlace"; job.pct = Math.max(job.pct, 2); }
        else if (l.startsWith("ERROR")) err = l;
      });
      child.stdout.on("data", line);
      child.stderr.on("data", (d) => { line(d); });
      child.on("error", (e) => { job.status = "falló"; job.error = e.code === "ENOENT" ? "No encuentro yt-dlp. Instálalo con: brew install yt-dlp" : e.message; });
      child.on("close", async () => {
        clearTimeout(timer); INGEST_CHILD.delete(id);
        if (job.status === "falló") { setTimeout(() => fs.rmSync(tmp, { recursive: true, force: true }), 1500); return; }
        try {
          const ext = audio ? "m4a" : "mp4";
          const got = fs.readdirSync(tmp).find((f) => new RegExp(`\\.${ext}$`, "i").test(f));
          if (!got) throw new Error(err.replace(/^ERROR:\s*(\[[^\]]+\]\s*)?/, "") || "no se pudo descargar ese enlace (¿es privado o necesita iniciar sesión?)");
          const [title, uploader, page, dur] = info.split("\t");
          if (preview) {
            fs.renameSync(path.join(tmp, got), path.join(dir, `${id}.mp4`));
            Object.assign(job, { preview: id, title, uploader, duration: Number(dur) || null, pct: 100, status: "listo" });
          } else {
            const mmss = (x) => `${Math.floor(x / 60)}m${String(Math.round(x % 60)).padStart(2, "0")}s`;
            let name = `${slug(title || path.basename(got, `.${ext}`)).slice(0, 60) || id}${section ? `-${mmss(section[0])}-${mmss(section[1])}` : ""}.${ext}`;
            if (fs.existsSync(path.join(dir, name))) name = name.replace(new RegExp(`\\.${ext}$`), `-${id.slice(3)}.${ext}`);
            fs.renameSync(path.join(tmp, got), path.join(dir, name));
            const srcFile = path.join(dir, ".sources.json");
            const srcs = fs.existsSync(srcFile) ? JSON.parse(fs.readFileSync(srcFile, "utf8")) : {};
            srcs[name] = { url: page || u.href, title, uploader, duration: Number(dur) || null, ...(section ? { from: section[0], to: section[1] } : {}), downloadedAt: new Date().toISOString() };
            fs.writeFileSync(srcFile, JSON.stringify(srcs, null, 2));
            Object.assign(job, { file: name, folder: path.basename(dir), title, uploader, pct: 100, status: "listo" });
          }
        } catch (e) { job.status = "falló"; job.error = e.message; }
        fs.rmSync(tmp, { recursive: true, force: true });
      });
      json(res, { id });
    },
    // ---- Descargas sueltas (sin cliente): lista, reproducir, bajar, borrar y reutilizar ----
    "GET /api/downloads": (req, res) => {
      const srcs = (() => { try { return JSON.parse(fs.readFileSync(path.join(DOWNLOADS, ".sources.json"), "utf8")); } catch { return {}; } })();
      const files = fs.existsSync(DOWNLOADS) ? fs.readdirSync(DOWNLOADS).filter((f) => /\.(mp4|m4a)$/i.test(f)) : [];
      json(res, { files: files.map((f) => { const st = fs.statSync(path.join(DOWNLOADS, f)); return { name: f, kind: f.endsWith(".m4a") ? "audio" : "video", size: st.size, mtime: st.mtimeMs, ...srcs[f] }; }).sort((a, b) => b.mtime - a.mtime) });
    },
    "GET /api/downloads/file": (req, res, q) => {
      const file = path.join(DOWNLOADS, safeName(q.get("name")));
      if (!fs.existsSync(file)) notFound();
      if (q.get("dl")) res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(file))}`);
      streamFile(req, res, file, file.endsWith(".m4a") ? "audio/mp4" : "video/mp4");
    },
    "POST /api/downloads/delete": async (req, res) => {
      const name = safeName((await body(req)).name);
      fs.rmSync(path.join(DOWNLOADS, name), { force: true });
      const sf = path.join(DOWNLOADS, ".sources.json");
      if (fs.existsSync(sf)) { const o = JSON.parse(fs.readFileSync(sf, "utf8")); delete o[name]; fs.writeFileSync(sf, JSON.stringify(o, null, 2)); }
      json(res, { ok: true });
    },
    // Convierte la descarga en una canción de la biblioteca (si es video, extrae el audio).
    "POST /api/downloads/to-music": async (req, res) => {
      const name = safeName((await body(req)).name), file = path.join(DOWNLOADS, name);
      if (!fs.existsSync(file)) return json(res, { error: "no encuentro esa descarga" }, 404);
      let info = {}; try { info = JSON.parse(fs.readFileSync(path.join(DOWNLOADS, ".sources.json"), "utf8"))[name] ?? {}; } catch {}
      const id = slug(path.basename(name, path.extname(name))).slice(0, 60) || `descarga-${Date.now().toString(36)}`;
      const dest = path.join(MUSIC, `${id}.m4a`);
      if (!fs.existsSync(dest)) {
        const r = file.endsWith(".m4a") ? (fs.copyFileSync(file, dest), { ok: true }) : await run("ffmpeg", ["-y", "-v", "error", "-i", file, "-vn", "-c:a", "aac", "-b:a", "192k", dest], 120000);
        if (!r.ok) return json(res, { error: "no pude extraer el audio" }, 500);
      }
      const lib = musicLibrary();
      lib[id] = { ...lib[id], artist: info.uploader ?? "", title: info.title ?? id, hook: lib[id]?.hook ?? 0, source: "descarga", license: "ninguna — solo experimental", experimental: true };
      saveLibrary(lib);
      json(res, { ok: true, id });
    },
    "POST /api/downloads/to-client": async (req, res) => {
      const b = await body(req), name = safeName(b.name), client = safeName(b.client), file = path.join(DOWNLOADS, name);
      if (!fs.existsSync(file) || !name.endsWith(".mp4")) return json(res, { error: "solo se pueden enviar videos que existan" }, 400);
      if (!fs.existsSync(path.join(MEDIA, client))) return json(res, { error: "ese cliente no existe" }, 400);
      const dir = path.join(MEDIA, client, "clips"); fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(file, path.join(dir, name));
      json(res, { ok: true });
    },
    "GET /api/media/preview": (req, res, q) => {
      const file = path.join(RUNS, "previews", `${safeName(q.get("id"))}.mp4`);
      if (!fs.existsSync(file)) notFound();
      streamFile(req, res, file, "video/mp4");
    },
    "POST /api/media/ingest/cancel": async (req, res) => {
      const { id } = await body(req);
      const job = INGEST.get(id), child = INGEST_CHILD.get(id);
      if (!job) return json(res, { error: "descarga desconocida" }, 404);
      if (job.status === "descargando") { job.status = "falló"; job.error = "Cancelado."; child?.killAll?.(); }
      json(res, { ok: true });
    },
    "GET /api/media/ingest/status": (req, res, q) => json(res, INGEST.get(q.get("id")) ?? { status: "falló", error: "descarga desconocida" }),
    // Audio del cliente (la carpeta audio/) → biblioteca de música, a nombre del cliente.
    "POST /api/music/compose": async (req, res) => {
      const b = await body(req);
      const client = safeName(b.client);
      if (!client || !fs.existsSync(path.join(MEDIA, client))) return json(res, { error: "elige un cliente (Claude lee su web y su contenido)" }, 400);
      const reqFile = path.join(RUNS, `compose-${Date.now().toString(36)}.json`);
      fs.mkdirSync(RUNS, { recursive: true });
      fs.writeFileSync(reqFile, JSON.stringify({ client, brand: String(b.brand ?? "").slice(0, 60), notes: String(b.notes ?? "").slice(0, 1500), hint: String(b.hint ?? "").slice(0, 400),
        format: FORMAT_IDS.includes(b.format) ? b.format : "instagram-reels", videoSeconds: Math.min(90, Math.max(5, Number(b.videoSeconds) || 20)),
        songSeconds: Math.min(150, Math.max(20, Number(b.songSeconds) || 45)), model: specToString(parseSpec(b.model)) }));
      const { ok, log } = await run(process.execPath, [path.join(ROOT, "compose-ai.mjs"), reqFile], 200000);
      fs.rmSync(reqFile, { force: true });
      let out; try { out = JSON.parse(log.slice(log.indexOf("{"), log.lastIndexOf("}") + 1)); } catch { out = { error: log.trim().split("\n").pop() || "sin respuesta" }; }
      json(res, out, ok && !out.error ? 200 : 500);
    },
    "POST /api/music/generate": async (req, res) => {
      const b = await body(req);
      if (!SONG_STYLES[b.style]) return json(res, { error: "elige un estilo" }, 400);
      const bpm = Number(b.bpm) || SONG_STYLES[b.style].bpm, dur = Number(b.dur) || 45;
      if (bpm < 60 || bpm > 190) return json(res, { error: "el tempo va de 60 a 190 BPM" }, 400);
      if (dur < 8 || dur > 150) return json(res, { error: "la duración va de 8 a 150 s" }, 400);
      const args = [path.join(ROOT, "synth.mjs"), "--style", b.style, "--bpm", String(bpm), "--key", String(b.key ?? "A").slice(0, 2), "--seed", String(Math.floor(Number(b.seed) || 1)), "--dur", String(dur)];
      if (["minor", "major"].includes(b.scale)) args.push("--scale", b.scale);
      if (String(b.name ?? "").trim()) args.push("--name", String(b.name).trim().slice(0, 60));
      const { ok, log } = await run(process.execPath, args, 120000);
      if (!ok) return json(res, { error: `no se pudo generar: ${log.trim().split("\n").pop()}` }, 500);
      json(res, JSON.parse(log.slice(log.indexOf("{"), log.lastIndexOf("}") + 1)));
    },
    // Canción original con Eleven Music. Su letra queda en music/<id>.letra.txt (fuera de git).
    "POST /api/music/eleven": async (req, res) => {
      const b = await body(req), title = String(b.name ?? "").trim().slice(0, 60) || "Canción original";
      const client = mediaProjects().includes(b.client) ? b.client : null;
      const r = await componer({ idea: b.idea, voz: b.voz, letra: b.letra, segundos: b.segundos });
      const base = slug(`${client ?? "eleven"}-${title}`) || "eleven"; let id = base;
      for (let n = 2; findTrack(id); n++) id = `${base}-${n}`;
      fs.mkdirSync(MUSIC, { recursive: true });
      fs.writeFileSync(path.join(MUSIC, id + ".mp3"), r.audio);
      if (r.letra) fs.writeFileSync(path.join(MUSIC, id + ".letra.txt"), r.letra); else fs.rmSync(path.join(MUSIC, id + ".letra.txt"), { force: true });
      const lib = musicLibrary();
      lib[id] = { artist: client ?? "Eleven Music", title, hook: 0, source: "eleven-music", license: r.licencia };
      saveLibrary(lib);
      json(res, { ok: true, id });
    },
    "POST /api/music/upload": async (req, res, q) => {
      const project = safeName(q.get("project")), file = safeName(q.get("file"));
      const ext = path.extname(file).toLowerCase();
      if (!AUDIO_EXT.includes(ext)) return json(res, { error: `${file}: no es audio` }, 400);
      const title = path.basename(file, ext);
      const id = slug(`${project}-${title}`);
      fs.mkdirSync(MUSIC, { recursive: true });
      fs.writeFileSync(path.join(MUSIC, id + ext), await rawBody(req));
      const lib = musicLibrary();
      lib[id] = { ...lib[id], artist: project, title, hook: lib[id]?.hook ?? 0, source: "cliente", license: "del cliente" };
      saveLibrary(lib);
      json(res, { ok: true, id });
    },
    // Los mejores tramos de una canción: lo más fuerte y repetido (estribillo) y, si vino de YouTube, lo más reproducido.
    "GET /api/track/hotspots": async (req, res, q) => {
      const id = String(q.get("id") ?? ""), file = findTrack(id);
      if (!file) return json(res, { error: "esa canción no existe" }, 404);
      const len = Math.min(120, Math.max(8, Number(q.get("len")) || 30));
      const spots = [];
      const py = spawnSync(PYTHON, [path.join(ROOT, "hotspots.py"), file, String(len), "3"], { encoding: "utf8", maxBuffer: 1 << 24, timeout: 120000 });
      let total = 0;
      try { const d = JSON.parse(py.stdout); total = d.total ?? 0; for (const s of d.spots ?? []) spots.push({ start: s.start, score: s.score, source: "audio", label: s.repeat > 0.8 ? "Fuerte y se repite: suena a estribillo" : "Una de las partes más fuertes" }); } catch {}
      // «Lo más reproducido» de YouTube (solo canciones que se bajaron de YouTube)
      const yt = musicLibrary()[id]?.youtube;
      let youtube = null;
      if (yt) {
        const r = await run(ytdlpBin(), ["--no-warnings", "--skip-download", "--js-runtimes", `node:${process.execPath}`, "-J", `https://www.youtube.com/watch?v=${yt}`], 60000).catch(() => null);
        try {
          const info = JSON.parse(r.log.slice(r.log.indexOf("{")));
          const hm = (info.heatmap ?? []).filter((h) => h.end_time > h.start_time);
          if (hm.length) {
            const bins = hm.map((h) => ({ a: h.start_time, b: h.end_time, v: h.value }));
            const at = (t) => bins.find((x) => t >= x.a && t < x.b)?.v ?? 0;
            const cand = []; for (let t = 0; t + len <= (info.duration ?? total); t += 2) { let sum = 0, k = 0; for (let u = t; u < t + len; u += 2) { sum += at(u); k++; } cand.push({ t, avg: sum / k }); }
            cand.sort((a, b) => b.avg - a.avg);
            const picks = []; for (const c of cand) { if (picks.every((p) => Math.abs(p.t - c.t) >= len * 0.8)) picks.push(c); if (picks.length >= 2) break; }
            youtube = picks.map((p) => ({ start: p.t, score: Math.round(p.avg * 100) / 100, source: "youtube", label: "De lo más reproducido en YouTube" }));
          }
        } catch {}
      }
      json(res, { id, length: len, spots: [...(youtube ?? []), ...spots], youtube: youtube ? true : !!yt ? "sin-datos" : false });
    },
    "POST /api/hook": async (req, res) => {
      const { id, hook } = await body(req);
      if (!findTrack(id) || typeof hook !== "number" || hook < 0) return json(res, { error: "pista u hook inválidos" }, 400);
      const lib = musicLibrary();
      lib[id] = { ...lib[id], hook: Math.round(hook * 100) / 100 };
      saveLibrary(lib);
      json(res, { ok: true });
    },
    "POST /api/jobs/add": async (req, res) => {
      const { job, template, row, replace } = await body(req);
      if (!/^[a-z0-9_-]+$/i.test(job ?? "")) return json(res, { error: "nombre de job inválido" }, 400);
      if (!/^[A-Za-z0-9_.-]+$/.test(row?.name ?? "")) return json(res, { error: "el nombre del video solo admite letras, números, _ . -" }, 400);
      const file = path.join(ROOT, "jobs", `${job}.json`);
      const data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { template, quality: "looks", rows: [] };
      if (data.template !== template) return json(res, { error: `el job ${job} usa la plantilla ${data.template}` }, 400);
      const at = data.rows.findIndex((r) => r.name === row.name);
      if (at >= 0 && !replace) return json(res, { error: `ya hay un video "${row.name}" en ${job}` }, 400);
      if (at >= 0) data.rows[at] = row; else data.rows.push(row);
      fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
      json(res, { ok: true, count: data.rows.length });
    },
    // Generar con Claude + HyperFrames: un video a medida con las carpetas del cliente y el fragmento elegido.
    "POST /api/generate": async (req, res) => {
      const b = await body(req);
      const client = safeName(b.client);
      const track = findTrack(b.track);
      if (!track) return json(res, { error: "elige una canción" }, 400);
      if (!FORMAT_IDS.includes(b.format)) return json(res, { error: "elige la red social" }, 400);
      const duration = Number(b.duration), start = Number(b.start);
      if (b.model && !["claude", "codex"].includes(parseSpec(b.model).provider)) return json(res, { error: "Gemini todavía no puede componer videos (hace falta un agente que escriba archivos): usa Claude o ChatGPT (Codex)" }, 400);
      if (!(duration >= 5 && duration <= PLATFORMS[b.format].max) || !(start >= 0)) return json(res, { error: `${PLATFORMS[b.format].network} ${PLATFORMS[b.format].label} admite hasta ${PLATFORMS[b.format].max} s` }, 400);
      if (start + duration > probeDuration(track) + 0.05) return json(res, { error: "el fragmento se sale de la canción" }, 400);
      const folders = pickFolders(client, b.folderOrder);
      if (!folders.length) return json(res, { error: `"${client}" no tiene imágenes: súbelas en la pestaña Clientes` }, 400);
      const name = slug(`${b.name || client}-${b.format}`);
      const meta = musicLibrary()[b.track] ?? {};
      const g = {
        id: `${Date.now().toString(36)}-${name}`, status: "en cola", phase: "En cola", pct: 0, activity: [], createdAt: Date.now(),
        req: { client, name, folders, track: { id: b.track, file: track, artist: meta.artist, title: meta.title }, start, duration,
               model: specToString(parseSpec(b.model)),
               format: b.format, brand: String(b.brand ?? "").slice(0, 60), cta: String(b.cta ?? "").slice(0, 60),
               notes: String(b.notes ?? "").slice(0, 2000), sfx: b.sfx !== false,
               texts: { hook: String(b.texts?.hook ?? "").slice(0, 120), extra: (Array.isArray(b.texts?.extra) ? b.texts.extra : []).map((t) => String(t).slice(0, 120)).filter(Boolean).slice(0, 20) }, quality: ["draft", "looks", "delivery"].includes(b.quality) ? b.quality : "looks" },
        experimental: !!meta.experimental,
      };
      startRun(g);
      json(res, { id: g.id });
    },
    "GET /api/generate/status": (req, res, q) => {
      const file = path.join(RUNS, `${safeName(q.get("id"))}.json`);
      if (!fs.existsSync(file)) notFound();
      const g = JSON.parse(fs.readFileSync(file, "utf8"));
      // Si el proceso murió sin cerrar su estado, dilo en vez de dejar la barra colgada.
      if (["trabajando", "en cola"].includes(g.status) && g.pid) { try { process.kill(g.pid, 0); } catch { g.status = "falló"; g.error = "El proceso de generación se detuvo inesperadamente."; } }
      const position = g.status === "en cola" ? fs.readdirSync(RUNS).filter((f) => f.endsWith(".json")).map((f) => { try { return JSON.parse(fs.readFileSync(path.join(RUNS, f), "utf8")); } catch { return {}; } }).filter((x) => ["trabajando", "en cola"].includes(x.status) && x.createdAt < g.createdAt).length : -1;
      json(res, { id: g.id, status: g.status, phase: g.phase, pct: g.pct, activity: g.activity, error: g.error, summary: g.summary, limit: g.limit,
                  canContinue: g.status === "falló" && !!g.project && !["rerender", "lyrics"].includes(g.kind), canRender: g.status === "falló" && !!g.project,
                  outputs: g.outputs ?? [], project: g.project, experimental: g.experimental, position, review: g.status === "por aprobar" ? g.review ?? "" : undefined, retryAt: g.retryAt ?? null });
    },
    // Últimas generaciones, para volver a ellas (ver, continuar o renderizar lo que haya).
    "GET /api/runs": (req, res) => {
      if (!fs.existsSync(RUNS)) { const fr = flowRun(); return json(res, { runs: fr ? [fr] : [] }); }
      const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
      const all = fs.readdirSync(RUNS).filter((f) => f.endsWith(".json")).map((f) => { try { return JSON.parse(fs.readFileSync(path.join(RUNS, f), "utf8")); } catch { return null; } })
        .filter((g) => g && g.req?.client && g.kind !== "rerender");
      const runs = all.sort((a, b) => b.createdAt - a.createdAt).slice(0, 30).map((g) => {
        // Solo cuenta como «en proceso» lo que de verdad está vivo: si su proceso murió, se marca como fallido;
        // y se oculta lo fallido que ya no importa (descartado, video ya hecho después o el mismo video terminó).
        let { status, error } = g;
        if (["trabajando", "en cola"].includes(status)) {
          if (g.pid && !alive(g.pid)) { status = "falló"; error = "El proceso se detuvo inesperadamente."; }
          else if (!g.pid && Date.now() - g.createdAt > 120000) { status = "falló"; error = "El proceso nunca arrancó."; }
        }
        const out = path.join(OUTPUT, "ia", g.req.client, `${g.req.name}.mp4`);
        const made = fs.existsSync(out) && fs.statSync(out).mtimeMs > g.createdAt;
        const newer = all.some((x) => x.id !== g.id && x.req.client === g.req.client && x.req.name === g.req.name && x.createdAt > g.createdAt);
        const stalled = status === "trabajando" && g.updatedAt && Date.now() - g.updatedAt > 15 * 60000;
        return { id: g.id, kind: g.kind, status, phase: g.phase, pct: g.pct, error: error ?? g.error, limit: g.limit, createdAt: g.createdAt, name: g.req.name, finishedAt: g.finishedAt, updatedAt: g.updatedAt, startedAt: g.startedAt, pid: g.pid, alive: !!g.pid && alive(g.pid), last: (g.activity ?? []).at(-1) ?? null, cancelled: !!g.cancelled, canResume: g.kind === "film" || (g.kind === "clip" && g.req?.engine === "lemo"),
                 client: g.req.client, format: g.req.format, outputs: g.outputs ?? [], project: g.project, stage: g.stage ?? null, experimental: g.experimental, stalled, retryAt: g.retryAt ?? null,
                 hidden: !!g.dismissed || (status === "falló" && (made || newer)) };
      }).filter((g) => !g.hidden).slice(0, 12);
      const fr = flowRun(); if (fr) runs.unshift(fr);
      json(res, { runs });
    },
    // Cancelar un proceso en marcha o en cola (reel, video con IA, película…): se detiene su grupo de procesos completo
    // (la IA, ffmpeg, el navegador…), se libera el turno y lo ya hecho queda guardado en su carpeta.
    "POST /api/runs/cancel": async (req, res) => {
      const { id } = await body(req);
      if (id === "flow-auto") { if (FLOWAUTO.proc) FLOWAUTO.proc.kill("SIGTERM"); return json(res, { ok: true }); }
      const file = path.join(RUNS, `${safeName(id)}.json`);
      if (!fs.existsSync(file)) notFound();
      const g = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!["trabajando", "en cola"].includes(g.status)) return json(res, { error: "ese proceso ya terminó" }, 400);
      const kill = (sig) => { try { process.kill(-g.pid, sig); } catch { try { process.kill(g.pid, sig); } catch {} } };
      if (g.pid) { kill("SIGTERM"); setTimeout(() => kill("SIGKILL"), 4000).unref(); }
      try { if (Number(fs.readFileSync(path.join(RUNS, ".lock"), "utf8")) === g.pid) fs.rmSync(path.join(RUNS, ".lock")); } catch {}
      Object.assign(g, { status: "falló", phase: "Cancelado", error: "Lo cancelaste. Lo hecho hasta ahora quedó guardado en su carpeta.", cancelled: true, finishedAt: Date.now(), updatedAt: Date.now() });
      fs.writeFileSync(file, JSON.stringify(g, null, 1));
      json(res, { ok: true });
    },
    // Continuar una película cortada (error, cancelada, límite del plan): misma carpeta y, si existe, la misma sesión de Claude.
    // La persona aprueba la historia y la dirección (o pide cambios): se lanza la continuación en la misma carpeta.
    "POST /api/film/approve": async (req, res) => {
      const { id, notes } = await body(req);
      const file = path.join(RUNS, `${safeName(id)}.json`);
      if (!fs.existsSync(file)) notFound();
      const old = JSON.parse(fs.readFileSync(file, "utf8"));
      if (old.status !== "por aprobar") return json(res, { error: "esa película no está esperando aprobación" }, 400);
      const revise = String(notes ?? "").trim().slice(0, 2000);
      // Dos aprobaciones: la historia (texto) y, después, el storyboard (un fotograma por escena).
      const board = old.stage === "storyboard";
      const next = board ? { ...old.req, approved: true, boardApproved: !revise, boardRevise: revise || undefined }
        : { ...old.req, approved: !revise, revise: revise || undefined, boardApproved: undefined, boardRevise: undefined };
      const g = { id: `${Date.now().toString(36)}-${old.req.name}`, kind: "film", status: "en cola", phase: "En cola", pct: board ? 18 : 15, activity: [], createdAt: Date.now(),
        req: next, continuedFrom: old.id };
      old.dismissed = true; fs.writeFileSync(file, JSON.stringify(old, null, 1));
      startRun(g);
      json(res, { id: g.id });
    },
    // Correcciones sobre una película terminada: Codex retoma su carpeta, hace SOLO esos cambios y la vuelve a renderizar.
    "POST /api/film/fix": async (req, res) => {
      const b = await body(req), notes = String(b.notes ?? "").trim().slice(0, 3000);
      if (notes.length < 5) return json(res, { error: "escribe qué hay que corregir" }, 400);
      const file = outputVideo(b.path);
      let meta = {}; try { meta = JSON.parse(fs.readFileSync(file.replace(/\.mp4$/i, ".json"), "utf8")); } catch {}
      if (meta.kind !== "pelicula" || !meta.project || meta.name !== path.basename(file, ".mp4")) return json(res, { error: "solo se corrigen películas con su proyecto" }, 400);
      const runs = fs.readdirSync(RUNS).filter((f) => f.endsWith(".json")).map((f) => { try { return JSON.parse(fs.readFileSync(path.join(RUNS, f), "utf8")); } catch { return null; } })
        .filter((g) => g?.kind === "film" && g.req?.client === meta.client && g.req?.name === meta.name && g.req?.script).sort((a, b) => b.createdAt - a.createdAt);
      const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
      if (runs.some((g) => ["trabajando", "en cola"].includes(g.status) && g.pid && alive(g.pid))) return json(res, { error: "esa película ya se está trabajando" }, 409);
      const base = runs[0]?.req; if (!base) return json(res, { error: "no encuentro cómo se hizo esa película" }, 404);
      const g = { id: `${Date.now().toString(36)}-${meta.name}`, kind: "film", status: "en cola", phase: "En cola", pct: 20, activity: [], createdAt: Date.now(),
        req: { ...base, resume: true, codexResume: true, approved: true, boardApproved: true, revise: undefined, boardRevise: undefined, fix: notes } };
      startRun(g);
      json(res, { id: g.id });
    },
    "POST /api/film/continue": async (req, res) => {
      const { id, voz } = await body(req);
      const file = path.join(RUNS, `${safeName(id)}.json`);
      if (!fs.existsSync(file)) notFound();
      const old = JSON.parse(fs.readFileSync(file, "utf8"));
      if (/^(pockettts|supertonic|elevenlabs|voicestudio):[A-Za-z0-9_-]{1,40}$/.test(voz ?? "")) old.req.voz = voz;
      if (!(old.kind === "film" || (old.kind === "clip" && old.req?.engine === "lemo"))) return json(res, { error: "solo las películas y los videoclips con Lemo se continúan desde aquí" }, 400);
      if (["trabajando", "en cola"].includes(old.status) && old.pid && (() => { try { process.kill(old.pid, 0); return true; } catch { return false; } })()) return json(res, { error: "esa película sigue en marcha" }, 400);
      const g = { id: `${Date.now().toString(36)}-${old.req.name}`, kind: old.kind, status: "en cola", phase: "En cola", pct: Math.min(old.pct ?? 0, 60), activity: [], createdAt: Date.now(),
        req: { ...old.req, resume: old.claudeSession ?? null }, continuedFrom: old.id };
      old.dismissed = true; fs.writeFileSync(file, JSON.stringify(old, null, 1));
      startRun(g);
      json(res, { id: g.id });
    },
    "POST /api/runs/dismiss": async (req, res) => {
      const { id } = await body(req);
      if (id === "flow-auto") { FLOWAUTO.descartado = FLOWAUTO.started; return json(res, { ok: true }); }
      const file = path.join(RUNS, `${safeName(id)}.json`);
      if (!fs.existsSync(file)) notFound();
      const g = JSON.parse(fs.readFileSync(file, "utf8"));
      if (["trabajando", "en cola"].includes(g.status) && g.pid && (() => { try { process.kill(g.pid, 0); return true; } catch { return false; } })()) return json(res, { error: "Eso sigue en marcha" }, 409);
      g.dismissed = true;
      fs.writeFileSync(file, JSON.stringify(g, null, 1));
      json(res, { ok: true });
    },
    // Continuar una generación cortada (límite del plan, error…): misma carpeta y, si se puede, misma sesión de Claude.
    "POST /api/generate/continue": async (req, res) => {
      const { id, model } = await body(req);
      const file = path.join(RUNS, `${safeName(id)}.json`);
      if (!fs.existsSync(file)) notFound();
      const old = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!old.project) return json(res, { error: "esa generación no llegó a crear el proyecto" }, 400);
      const g = { id: `${Date.now().toString(36)}-${old.req.name}`, status: "en cola", phase: "En cola", pct: 0, activity: [], createdAt: Date.now(),
                  req: { ...old.req, resume: old.claudeSession ?? true, model: model ? specToString(parseSpec(model)) : old.req.model }, experimental: old.experimental, project: old.project };
      startRun(g);
      json(res, { id: g.id });
    },
    // Textos editables del video generado (los que Claude marcó con data-copy).
    "GET /api/project/texts": (req, res, q) => {
      const project = projectPath(q.get("project"));
      json(res, { texts: readCopy(project) });
    },
    "POST /api/project/texts": async (req, res) => {
      const b = await body(req);
      const project = projectPath(b.project);
      const changed = writeCopy(project, Object.fromEntries(Object.entries(b.changes ?? {}).map(([k, v]) => [k, String(v).slice(0, 200)])));
      if (!changed && !b.force) return json(res, { changed, id: null });
      const output = path.relative(OUTPUT, path.resolve(OUTPUT, b.output ?? ""));
      if (output.startsWith("..")) return json(res, { error: "salida inválida" }, 400);
      const g = { id: `${Date.now().toString(36)}-textos`, kind: "rerender", status: "en cola", phase: "En cola", pct: 0, activity: [], createdAt: Date.now(),
                  req: { project: path.relative(ROOT, project), output, quality: b.quality ?? "looks" }, experimental: !!b.experimental };
      startRun(g);
      json(res, { changed, id: g.id });
    },
    // Traer una web: capturas, recorrido en video, colores, tipografías, logo y fotos de productos.
    "POST /api/site/capture": async (req, res) => {
      const b = await body(req);
      const client = safeName(slug(b.client ?? ""));
      let url; try { url = normalizeUrl(b.url).href; } catch (e) { return json(res, { error: e.message }, 400); }
      if (sites.running) return json(res, { error: "Ya hay una web capturándose; espera a que termine." }, 409);
      const job = { id: `${Date.now().toString(36)}-${client}`, client, url, status: "trabajando", phase: "Empezando", pct: 1 };
      sites.jobs.set(job.id, job); sites.running = job.id;
      captureSite({ root: ROOT, client, url, record: b.record !== false, onProgress: (p) => Object.assign(job, { phase: p.phase, pct: Math.max(job.pct, p.pct) }) })
        .then((site) => Object.assign(job, { status: "listo", pct: 100, phase: "Listo", site }))
        .catch((e) => Object.assign(job, { status: "falló", error: e.message }))
        .finally(() => { sites.running = null; });
      json(res, { id: job.id });
    },
    "GET /api/site/status": (req, res, q) => {
      const j = sites.jobs.get(q.get("id")) ?? notFound();
      json(res, { id: j.id, status: j.status, phase: j.phase, pct: j.pct, error: j.error, site: j.site });
    },
    "GET /api/site": (req, res, q) => {
      const file = path.join(MEDIA, safeName(q.get("client")), "site.json");
      json(res, { site: fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null });
    },
    // Crear un cliente: su carpeta existe desde el primer momento (antes solo existía al subir un archivo).
    "POST /api/clients": async (req, res) => {
      const { name } = await body(req);
      const client = slug(String(name ?? ""));
      if (!client || client.startsWith(".")) return json(res, { error: "escribe un nombre para el cliente" }, 400);
      fs.mkdirSync(path.join(MEDIA, safeName(client)), { recursive: true });
      json(res, { ok: true, name: client, clients: mediaProjects() });
    },
    // ----- gestionar clientes: qué tiene, datos, renombrar y eliminar -----
    "GET /api/clients/info": (req, res, q) => {
      const name = safeName(q.get("name"));
      if (!fs.existsSync(path.join(MEDIA, name))) return json(res, { error: "ese cliente no existe" }, 404);
      const media = countFiles(path.join(MEDIA, name), /\.(jpe?g|png|webp|gif|avif|svg|mp4|mov|webm)$/i);
      const vids = countFiles(path.join(OUTPUT, "ia", name), /\.mp4$/i);
      const pdir = path.join(ROOT, "projects", name);
      const projects = fs.existsSync(pdir) ? fs.readdirSync(pdir, { withFileTypes: true }).filter((d) => d.isDirectory()).length : 0;
      json(res, { name, files: media.n, bytes: media.bytes + vids.bytes, videos: vids.n, projects, songs: clientSongs(name).length, busy: clientBusy(name) });
    },
    "GET /api/clients/profile": (req, res, q) => {
      const name = safeName(q.get("name"));
      let p = {}; try { p = JSON.parse(fs.readFileSync(path.join(MEDIA, name, "profile.json"), "utf8")); } catch {}
      json(res, { profile: p });
    },
    "POST /api/clients/profile": async (req, res) => {
      const b = await body(req);
      const name = safeName(b.name);
      if (!fs.existsSync(path.join(MEDIA, name))) return json(res, { error: "ese cliente no existe" }, 404);
      const clip = (v, n) => String(v ?? "").trim().slice(0, n);
      const profile = { brand: clip(b.brand, 60), industry: clip(b.industry, 80), web: clip(b.web, 200), cta: clip(b.cta, 80), notes: clip(b.notes, 1500) };
      fs.writeFileSync(path.join(MEDIA, name, "profile.json"), JSON.stringify(profile, null, 2));
      json(res, { ok: true, profile });
    },
    "POST /api/clients/rename": async (req, res) => {
      const b = await body(req);
      const from = safeName(b.from), to = slug(String(b.to ?? ""));
      if (!to || to.startsWith(".")) return json(res, { error: "escribe el nuevo nombre" }, 400);
      if (from === to) return json(res, { ok: true, name: to });
      if (!fs.existsSync(path.join(MEDIA, from))) return json(res, { error: "ese cliente no existe" }, 404);
      if (fs.existsSync(path.join(MEDIA, to))) return json(res, { error: `ya existe un cliente llamado «${to}»` }, 409);
      if (clientBusy(from)) return json(res, { error: "este cliente tiene procesos en marcha; espera a que terminen" }, 409);
      const pairs = [[path.join(MEDIA, from), path.join(MEDIA, to)], [path.join(ROOT, "projects", from), path.join(ROOT, "projects", to)], [path.join(OUTPUT, "ia", from), path.join(OUTPUT, "ia", to)]];
      for (const [a, c] of pairs) if (fs.existsSync(a)) { fs.mkdirSync(path.dirname(c), { recursive: true }); fs.renameSync(a, c); }
      // datos que apuntaban al nombre viejo: videos terminados, canciones y procesos
      const outDir = path.join(OUTPUT, "ia", to);
      if (fs.existsSync(outDir)) for (const f of fs.readdirSync(outDir).filter((x) => x.endsWith(".json"))) {
        try { const p = path.join(outDir, f); const m = JSON.parse(fs.readFileSync(p, "utf8")); m.client = to; if (m.project) m.project = String(m.project).replace(`projects/${from}/`, `projects/${to}/`); fs.writeFileSync(p, JSON.stringify(m, null, 1)); } catch {}
      }
      const lib = musicLibrary(); let touched = false;
      for (const v of Object.values(lib)) {
        if (sameClient(v.artist, from)) { v.artist = to; touched = true; }
        if (v.generated && sameClient(v.generated.for, from)) { v.generated.for = to; touched = true; }
      }
      if (touched) saveLibrary(lib);
      if (fs.existsSync(RUNS)) for (const f of fs.readdirSync(RUNS).filter((x) => x.endsWith(".json"))) {
        try { const p = path.join(RUNS, f); const g = JSON.parse(fs.readFileSync(p, "utf8")); if (g.req?.client !== from) continue; g.req.client = to; if (g.project) g.project = String(g.project).replace(`projects/${from}/`, `projects/${to}/`); fs.writeFileSync(p, JSON.stringify(g, null, 1)); } catch {}
      }
      json(res, { ok: true, name: to, clients: mediaProjects() });
    },
    "POST /api/clients/delete": async (req, res) => {
      const b = await body(req);
      const name = safeName(b.name);
      if (!fs.existsSync(path.join(MEDIA, name))) return json(res, { error: "ese cliente no existe" }, 404);
      if (clientBusy(name)) return json(res, { error: "este cliente tiene procesos en marcha; espera a que terminen" }, 409);
      let where = toTrash(path.join(MEDIA, name)), videos = 0, projects = 0, songs = 0;
      const outDir = path.join(OUTPUT, "ia", name), pdir = path.join(ROOT, "projects", name);
      if (b.videos && fs.existsSync(outDir)) { videos = countFiles(outDir, /\.mp4$/i).n; toTrash(outDir); }
      if (b.projects && fs.existsSync(pdir)) { projects = fs.readdirSync(pdir, { withFileTypes: true }).filter((d) => d.isDirectory()).length; toTrash(pdir); }
      if (b.songs) {
        const lib = musicLibrary();
        for (const id of clientSongs(name)) {
          for (const f of fs.existsSync(MUSIC) ? fs.readdirSync(MUSIC) : []) if (path.basename(f, path.extname(f)) === id && /\.(mp3|m4a|wav|aac|flac|ogg)$/i.test(f)) toTrash(path.join(MUSIC, f));
          delete lib[id]; songs++;
        }
        saveLibrary(lib);
      }
      json(res, { ok: true, trash: where, videos, projects, songs, clients: mediaProjects() });
    },
    // ----- IA: qué herramienta responde a las preguntas cortas (subtítulos y música) -----
    "POST /api/ai/config": async (req, res) => {
      const b = await body(req);
      const patch = {};
      if (b.text !== undefined) patch.text = specToString(parseSpec(b.text));
      if (b.worker === "codex" || b.worker === "claude") patch.worker = b.worker;
      if (b.codexAccount === "factory") patch.codexHome = FACTORY_CODEX_HOME; else if (b.codexAccount === "default") patch.codexHome = "";
      if (typeof b.geminiKey === "string") patch.geminiKey = b.geminiKey.trim().slice(0, 200);
      if (typeof b.junieKey === "string") patch.junieKey = b.junieKey.trim().slice(0, 300);
      if (b.limites && typeof b.limites === "object") {
        const cur = loadConfig().limites ?? {}, next = { ...cur };
        for (const k of Object.keys(DEFAULT_LIMITS)) if (b.limites[k] !== undefined) { const n = Number(b.limites[k]); if (Number.isFinite(n) && n >= 0) next[k] = Math.min(100000, Math.round(n * 100) / 100); }
        patch.limites = next;
      }
      saveConfig(patch);
      json(res, { ok: true, ai: aiStatus(), budget: budgetSummary() });
    },
    "GET /api/estado": (req, res) => json(res, estado(toolStatus(), { ai: aiStatus(), sync: syncStatus(), tiktok: tiktok.status(), presupuesto: budgetSummary() })),
    "POST /api/estado/tests": async (req, res) => json(res, await correrPruebas()),
    "GET /api/budget": (req, res) => json(res, budgetSummary()),
    // ----- Fichas de video en InsForge -----
    "GET /api/sync/status": (req, res) => json(res, syncStatus()),
    "POST /api/sync/config": async (req, res) => { const b = await body(req); const cur = loadConfig().sync ?? {}; saveConfig({ sync: { ...cur, enabled: b.enabled !== false } }); json(res, syncStatus()); },
    // Publicaciones: lo que subiste, dónde y cuándo (para unirlo con las estadísticas).
    "POST /api/publicaciones": async (req, res) => {
      const b = await body(req), st = syncStatus();
      if (!st.active) return json(res, { error: "InsForge no está activo (Ajustes → Fichas en InsForge)." }, 400);
      const lista = Array.isArray(b.items) ? b.items : [b];
      let ok = 0; const fallos = [];
      for (const it of lista.slice(0, 200)) {
        const hashtags = (Array.isArray(it.hashtags) ? it.hashtags : String(it.hashtags ?? "").split(/[\s,]+/)).filter(Boolean).map((h) => "#" + String(h).replace(/^#+/, ""));
        const r = await registrarPublicacion({ video_name: it.video_name ?? it.name, platform: it.platform, published_at: it.published_at, url: it.url, caption: it.caption, hashtags, source: "manual", notes: it.notes });
        r.ok ? ok++ : fallos.push(`${it.video_name ?? it.name}: ${r.error}`);
      }
      json(res, { ok: !fallos.length, registradas: ok, fallos });
    },
    // Estadísticas de TikTok Studio (.xlsx, .csv o .zip): diarias (Overview) o por video (Content).
    "POST /api/tiktok/stats/import": async (req, res, q) => {
      if (!syncStatus().active) return json(res, { error: "InsForge no está activo (Ajustes → Fichas en InsForge)." }, 400);
      try { const r = await importarTikTok(await rawBody(req), String(q.get("file") ?? "datos.xlsx")); r.ok ? json(res, r) : json(res, { error: r.error }, 400); }
      catch (e) { json(res, { error: e.message }, 400); }
    },
    "POST /api/sync/run": async (req, res) => { const st = syncStatus(); if (!st.active) return json(res, { error: st.linked ? "La sincronización está desactivada." : "Este proyecto no está vinculado a InsForge (npx @insforge/cli link)." }, 400); const t = await syncTodo(); json(res, { total: t.videos.total, subidos: t.videos.subidos, fallos: [...t.videos.fallos, ...["musica", "uso", "trabajos"].filter((k) => !t[k].ok).map((k) => `${k}: ${t[k].error}`)], musica: t.musica.n ?? 0, trabajos: t.trabajos.n ?? 0, uso: t.uso.n ?? 0 }); },
    // ----- Voz: edge-tts (Microsoft, en línea) o VoiceStudio (local) -----
    "GET /api/voz/status": async (req, res) => { const c = vozConfig(); json(res, { config: { ...c, apiKey: "", keySet: !!c.apiKey }, estado: c.proveedor !== "edge" ? await vozEstado(c) : null }); },
    "POST /api/voz/config": async (req, res) => {
      const b = await body(req), cur = vozConfig(), next = { ...cur };
      if (["edge", "voicestudio", "supertonic", "pockettts"].includes(b.proveedor)) next.proveedor = b.proveedor;
      if (typeof b.url === "string") { const u = b.url.trim().replace(/\/+$/, ""); if (!urlSegura(u)) return json(res, { error: "La dirección debe ser local (http://127.0.0.1:3900) o https://…" }, 400); next.url = u; }
      if (typeof b.voz === "string") next.voz = b.voz.trim().slice(0, 120);
      if (typeof b.idioma === "string") next.idioma = b.idioma.trim().slice(0, 12) || "es";
      if (typeof b.apiKey === "string") next.apiKey = b.apiKey.trim().slice(0, 200);
      saveConfig({ voz: next });
      json(res, { ok: true, config: { ...next, apiKey: "", keySet: !!next.apiKey }, estado: next.proveedor !== "edge" ? await vozEstado(next) : null });
    },
    "POST /api/voz/test": async (req, res) => {
      const b = await body(req), cfg = vozConfig(), t0 = Date.now();
      try {
        const r = await vozSintetiza(String(b.texto || "Dicen que, bajo las aguas de una laguna en Puno, duerme un tesoro inca.").slice(0, 400), { cfg, voz: b.voz });
        json(res, { ok: true, ms: Date.now() - t0, audio: r.audio.toString("base64"), palabras: r.palabras.length, oraciones: r.oraciones.length, aviso: r.aviso ?? null });
      } catch (e) { json(res, { error: e.message }, 502); }
    },
    // ----- Clonar voz (ElevenLabs): clonar, locutar un texto o letra y ponérselo a un video -----
    // ----- Explicativo collage: tema → 6 carteles en Flow → movimiento → voz → video -----
    "GET /api/collage/estado": (req, res) => json(res, { job: collage.estado(), paletas: Object.fromEntries(Object.entries(collage.PALETAS).map(([k, v]) => [k, { nombre: v.nombre, fichas: v.fichas }])) }),
    "GET /api/collage/flow": async (req, res) => json(res, await collage.comprobarFlow()),
    "POST /api/collage/plan": async (req, res) => { const b = await body(req); json(res, { plan: await collage.planear({ tema: b.tema }) }); },
    "POST /api/collage/crear": async (req, res) => { const b = await body(req); json(res, collage.crear({ plan: b.plan, voz: String(b.voz ?? "em_santa"), paleta: b.paleta, musica: b.musica !== false, subtitulos: b.subtitulos !== false })); },
    "POST /api/collage/cancelar": (req, res) => json(res, collage.cancelar()),
    "GET /api/voces": async (req, res) => {
      const out = { configurado: clon.configurado(), modelos: clon.MODELOS, maxTexto: clon.MAX_TEXTO, audios: clon.listarAudios(), voces: [], cuenta: null, aviso: null };
      if (out.configurado) try { [out.voces, out.cuenta] = await Promise.all([clon.listarVoces(), clon.cuenta()]); } catch (e) { out.aviso = e.message; }
      out.locales = await clon.listarLocales();
      json(res, out);
    },
    "POST /api/voces/cuenta": async (req, res) => { await clon.conectar((await body(req)).apiKey); json(res, { ok: true }); },
    "POST /api/voces/clonar": async (req, res) => {
      const big = () => json(res, { error: "las grabaciones pesan demasiado (máximo 200 MB en total)" }, 413);
      if (Number(req.headers["content-length"]) > 200e6) return big();
      // content-length puede faltar (envío por trozos): se cuenta lo recibido y se corta al pasar el límite
      const parts = []; let size = 0;
      for await (const c of req) { size += c.length; if (size > 200e6) { res.once("finish", () => req.destroy()); return big(); } parts.push(c); }
      const f = await new Response(Buffer.concat(parts), { headers: { "content-type": req.headers["content-type"] ?? "" } }).formData();
      json(res, await clon.clonar({ nombre: f.get("nombre"), archivos: f.getAll("archivos").filter((x) => typeof x !== "string" && x.size), permiso: f.get("permiso") === "1", limpiar: f.get("limpiar") === "1" }));
    },
    // Texto de una canción o de un video: la letra oficial si existe; si no, la transcripción de lo que se oye.
    "POST /api/voces/texto": async (req, res) => {
      const b = await body(req);
      let file, song = null, from = 0, len = Infinity;
      if (b.track) { file = findTrack(String(b.track)) ?? notFound(); song = { id: String(b.track), ...musicLibrary()[b.track] }; }
      else {
        file = outputVideo(b.path);
        try { const m = JSON.parse(fs.readFileSync(file.replace(/\.mp4$/i, ".json"), "utf8")); if (m.track?.title) { song = m.track; from = Number(m.start) || 0; len = videoInfo(file).duration; } } catch {}
      }
      if (b.track && ownLyrics(song.id)) return json(res, { texto: ownLyrics(song.id), oficial: true });
      if (song?.title && !isOriginal(song.id)) {
        const full = b.track ? file : findTrack(String(song.id ?? ""));
        const off = await findOfficial({ artist: song.artist ?? "", title: song.title, duration: full ? probeDuration(full) : undefined });
        const texto = (off?.lines ?? []).filter((l) => l.t >= from - 1.2 && l.t < from + len).map((l) => l.text).join("\n");
        if (texto) return json(res, { texto, oficial: true });
      }
      json(res, { texto: await clon.transcribir(file), oficial: false });
    },
    "POST /api/voces/locutar": async (req, res) => json(res, await clon.locutar(await body(req))),
    "GET /api/voces/audio": (req, res, q) => streamAudio(req, res, clon.archivoAudio(q.get("id")) ?? notFound()),
    "POST /api/voces/eliminar": async (req, res) => {
      const f = clon.archivoAudio((await body(req)).id) ?? notFound(), side = f.replace(/\.mp3$/, ".json");
      toTrash(f); if (fs.existsSync(side)) toTrash(side);
      json(res, { ok: true });
    },
    "POST /api/voces/asignar": async (req, res) => {
      const b = await body(req);
      const r = await clon.ponerVoz({ video: outputVideo(b.path), audio: b.audio, desde: b.desde, mantener: b.mantener, loudness: LOUDNESS });
      json(res, { ok: true, path: path.relative(OUTPUT, r.out).split(path.sep).join("/"), ritmo: r.ritmo });
    },
    "POST /api/ai/test": async (req, res) => {
      const { spec } = await body(req);
      json(res, await testAi(spec));
    },
    // ----- Google Drive (vía rclone: tú autorizas una vez en el navegador; la contraseña nunca pasa por aquí) -----
    // ----- Marketing: horarios, bancos de hashtags y pies con IA (media/<cliente>/marketing.json) -----
    "GET /api/marketing": (req, res, q) => {
      const client = safeName(q.get("client") ?? "");
      let m = {}; try { m = JSON.parse(fs.readFileSync(path.join(MEDIA, client, "marketing.json"), "utf8")); } catch {}
      json(res, { client, ...DEFAULT_MARKETING, ...m });
    },
    "POST /api/marketing": async (req, res) => {
      const b = await body(req), client = safeName(b.client ?? "");
      const dir = path.join(MEDIA, client);
      if (!fs.existsSync(dir)) return json(res, { error: "ese cliente no existe" }, 400);
      const list = (v, n) => (Array.isArray(v) ? v : []).map((x) => String(x).trim().slice(0, 40)).filter(Boolean).slice(0, n);
      const tag = (x) => "#" + String(x).replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "");
      const m = {
        channel: String(b.channel ?? "").slice(0, 60), timezone: String(b.timezone ?? "").slice(0, 60), slots: list(b.slots, 6),
        hashtags: Object.fromEntries(Object.keys(DEFAULT_MARKETING.hashtags).map((k) => [k, list(b.hashtags?.[k], 12).map(tag).filter((t) => t.length > 1)])),
        notes: String(b.notes ?? "").slice(0, 2000),
      };
      fs.writeFileSync(path.join(dir, "marketing.json"), JSON.stringify(m, null, 1));
      json(res, { ok: true });
    },
    // Pie y hashtags para un video: la IA escribe varias opciones, cada una con 3–5 etiquetas de tu banco.
    "POST /api/marketing/caption": async (req, res) => {
      const b = await body(req), client = safeName(b.client ?? "");
      let m = {}; try { m = JSON.parse(fs.readFileSync(path.join(MEDIA, client, "marketing.json"), "utf8")); } catch {}
      const bank = { ...DEFAULT_MARKETING.hashtags, ...(m.hashtags ?? {}) };
      const lang = b.language === "en" ? "inglés" : "español";
      const count = Math.max(1, Math.min(4, Number(b.count) || 3));
      const TONES = { pregunta: "una pregunta que invite a comentar", emocional: "una frase emocional, íntima, que haga sentir la canción", directo: "una frase directa y corta con la idea central", curioso: "un dato o curiosidad que despierte ganas de ver el video" };
      const tone = TONES[b.tone] ?? TONES.pregunta;
      // Artistas de la canción: los de los datos del video, o (si no constan) los que la IA reconozca por el título. Cada pie lleva sus hashtags.
      const artistTag = (n) => "#" + String(n).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
      const splitArtists = (x) => String(Array.isArray(x) ? x.join(",") : x ?? "").split(/\s*(?:,|&|\+|\bfeat\.?|\bft\.?|\bfeaturing\b|\bwith\b|\bof\b|\bx\b|\by\b)\s*/i).map((n) => n.trim()).filter((n) => n.length > 1);
      const known = [...new Set(splitArtists(b.artists))].slice(0, 5);
      const prompt = [
        `Escribe ${count} opciones DISTINTAS de pie para un video corto de TikTok en ${lang}.`,
        `Cliente o canal: ${client}${m.channel ? ` (canal: ${m.channel})` : ""}. Video: «${String(b.title ?? "").slice(0, 120)}»${b.detail ? ` — ${String(b.detail).slice(0, 300)}` : ""}.`,
        `Enfoque: empieza con ${tone}. Máximo 110 caracteres por pie; sin inventar datos; máximo 2 emojis.`,
        `Para cada opción elige entre 3 y 5 hashtags SOLO de este banco, mezclando tipos (formato, traducción, canción o artista, marca) y sin repetir: ${JSON.stringify(bank)}.`,
        known.length ? `ARTISTAS de la canción: ${known.join(", ")}. Cada opción DEBE incluir sus hashtags (${known.map(artistTag).join(" ")}) además de los 3–5 del banco.` : `No consta el artista. El nombre del video suele traerlo al inicio, antes del título de la canción (por ejemplo «ian-asher-phantogram-black-out-days-stay» = artistas Ian Asher y Phantogram, canción «Black Out Days»). Devuélvelos separados en "artists" (los que reconozcas con seguridad; vacío si de verdad no se puede saber): sus hashtags se añaden a cada opción.`,
        "Del banco, los hashtags que son de un artista o canción concretos SOLO sirven si son de ESTE video; no uses los de otras canciones. Evita #fyp y #viral.",
      ].join("\n");
      const schema = { type: "object", properties: { artists: { type: "array", items: { type: "string" } }, options: { type: "array", items: { type: "object", properties: { caption: { type: "string" }, hashtags: { type: "array", items: { type: "string" } } }, required: ["caption", "hashtags"] } } }, required: ["options"] };
      try {
        const r = await askJson(prompt, schema, b.model);
        const artists = [...new Set([...known, ...(known.length ? [] : splitArtists(r.artists))])].slice(0, 5);
        const aTags = artists.map(artistTag).filter((t) => t.length > 2);
        const all = new Set([...Object.values(bank).flat(), ...aTags].map((x) => x.toLowerCase()));
        const options = (r.options ?? []).slice(0, count).map((o) => {
          const tags = [...new Set((o.hashtags ?? []).map((t) => "#" + String(t).replace(/^#+/, "")))].filter((t) => all.has(t.toLowerCase()) && !aTags.includes(t.toLowerCase())).slice(0, 5);
          tags.unshift(...aTags);
          return { caption: String(o.caption ?? "").trim().slice(0, 200), hashtags: tags };
        }).filter((o) => o.caption);
        if (!options.length) throw new Error("La IA no devolvió opciones");
        json(res, { options, bank, artists });
      } catch (e) { json(res, { error: e.message }, 500); }
    },
    // ----- Películas por guion (Lemo-Opuscar) -----
    "GET /api/film/styles": (req, res) => json(res, { styles: filmStyles(ROOT), status: filmStatus(ROOT), noSubs: true }),
    // Voces para la narración (solo de uso comercial) y muestra de una frase para elegir antes de generar.
    "GET /api/voces/catalogo": async (req, res) => json(res, { grupos: await (await import("./voces.mjs")).catalogo() }),
    "POST /api/voz/muestra": async (req, res) => {
      const f = await (await import("./voces.mjs")).muestra(await body(req));
      json(res, { url: `/api/voz/muestra?f=${path.basename(f)}` });
    },
    "GET /api/voz/muestra": async (req, res, q) => streamAudio(req, res, (await import("./voces.mjs")).muestraPath(q.get("f")) ?? notFound()),
    // «Rehacer» una película: guion y ajustes del último trabajo que la hizo (o de su ficha y GUION.md si ya no está).
    "GET /api/film/recreate": (req, res, q) => {
      const file = outputVideo(q.get("path"));
      let meta = {}; try { meta = JSON.parse(fs.readFileSync(file.replace(/\.mp4$/i, ".json"), "utf8")); } catch {}
      const name = meta.name ?? path.basename(file, ".mp4"), client = meta.client;
      const runs = fs.existsSync(RUNS) ? fs.readdirSync(RUNS).filter((f) => f.endsWith(".json")).map((f) => { try { return JSON.parse(fs.readFileSync(path.join(RUNS, f), "utf8")); } catch { return null; } })
        .filter((g) => g?.kind === "film" && g.req?.client === client && g.req?.name === name && g.req?.script && !g.req.strip).sort((a, b) => b.createdAt - a.createdAt) : [];
      const r = runs[0]?.req ?? {};
      let script = r.script ?? "";
      if (!script && meta.project) try { script = fs.readFileSync(path.join(path.resolve(ROOT, meta.project), "GUION.md"), "utf8"); } catch {}
      if (!script) return json(res, { error: "no encuentro el guion de esa película" }, 404);
      const info = videoInfo(file);
      json(res, { client, name: `${name}-v2`, script, style: r.style ?? meta.style, language: r.language ?? meta.language ?? "es", vertical: r.vertical ?? info.h >= info.w,
        seconds: r.seconds ?? Math.round(info.duration), voz: r.voz ?? null, voice: r.voice ?? true, mute: !!r.mute, noSubs: !!r.noSubs, model: r.model ?? meta.model, effort: r.effort ?? "medium" });
    },
    // Layout Pass: el esquema de composición de cada escena (sale del contrato de direccion.json, sin arte).
    "GET /api/film/layout": (req, res, q) => {
      const file = path.join(RUNS, `${safeName(q.get("id") ?? "")}.json`);
      if (!fs.existsSync(file)) notFound();
      const g = JSON.parse(fs.readFileSync(file, "utf8")), dir = path.resolve(ROOT, String(g.project ?? ""));
      if (!g.project || !dir.startsWith(path.join(ROOT, "films") + path.sep)) notFound();
      const svg = path.join(dir, "layout.svg");
      if (!fs.existsSync(svg)) notFound();
      res.writeHead(200, { "Content-Type": "image/svg+xml", "Cache-Control": "no-store", "Content-Security-Policy": "script-src 'none'" });
      fs.createReadStream(svg).pipe(res);
    },
    // Hojas de modelo (4 vistas de cada personaje con anatomy.js), para aprobar junto al storyboard.
    "GET /api/film/modelos": (req, res, q) => {
      const file = path.join(RUNS, `${safeName(q.get("id") ?? "")}.json`);
      if (!fs.existsSync(file)) notFound();
      const g = JSON.parse(fs.readFileSync(file, "utf8")), dir = path.resolve(ROOT, String(g.project ?? ""));
      if (!g.project || !dir.startsWith(path.join(ROOT, "films") + path.sep)) notFound();
      const svg = path.join(dir, "review", "modelos.svg"), png = path.join(dir, "review", "modelos.png"), f = fs.existsSync(png) ? png : svg;
      if (!fs.existsSync(f)) notFound();
      res.writeHead(200, { "Content-Type": f.endsWith(".png") ? "image/png" : "image/svg+xml", "Cache-Control": "no-store", "Content-Security-Policy": "script-src 'none'" });
      fs.createReadStream(f).pipe(res);
    },
    // Storyboard de una película que espera aprobación: la hoja (o un panel con ?n=3).
    "GET /api/film/board": (req, res, q) => {
      const file = path.join(RUNS, `${safeName(q.get("id") ?? "")}.json`);
      if (!fs.existsSync(file)) notFound();
      const g = JSON.parse(fs.readFileSync(file, "utf8")), dir = path.resolve(ROOT, String(g.project ?? ""));
      if (!g.project || !dir.startsWith(path.join(ROOT, "films") + path.sep)) notFound();
      const n = q.get("n"), img = n ? path.join(dir, "review", "storyboard", `${String(Number(n) || 0).padStart(2, "0")}.png`) : path.join(dir, "review", "storyboard.png");
      if (!fs.existsSync(img)) notFound();
      res.writeHead(200, { "Content-Type": "image/png", "Cache-Control": "no-store" });
      fs.createReadStream(img).pipe(res);
    },
    "GET /api/film/poster": (req, res, q) => {
      const slug = String(q.get("slug") ?? "");
      const anim = slug.startsWith("animate-"), own = path.join(ROOT, "styles", slug, "poster.jpg");
      const file = anim ? path.join(ROOT, "vendor", "animate", "styles", slug.slice(8), "sample.png") : fs.existsSync(own) ? own : path.join(ROOT, "vendor", "lemo-opuscar", "styles", slug, "poster.jpg");
      if (!/^[a-z0-9-]+$/.test(slug) || !fs.existsSync(file)) notFound();
      res.writeHead(200, { "Content-Type": anim ? "image/png" : "image/jpeg", "Cache-Control": "max-age=86400" });
      fs.createReadStream(file).pipe(res);
    },
    // Letra oficial (LRCLIB) de una canción y las líneas que caen en el fragmento elegido.
    "GET /api/track/lyrics": async (req, res, q) => {
      const id = String(q.get("id") ?? ""), file = findTrack(id);
      if (!file) return json(res, { error: "esa canción no existe" }, 404);
      const meta = musicLibrary()[id] ?? {}, start = Number(q.get("start")) || 0, len = Number(q.get("len")) || 30;
      if (isOriginal(id)) return json(res, { found: false, own: ownLyrics(id) });
      const off = await findOfficial({ artist: meta.artist ?? "", title: meta.title ?? id, duration: probeDuration(file) });
      if (!off) return json(res, { found: false });
      const lines = off.lines.filter((l) => l.t >= start - 1.2 && l.t < start + len).map((l) => ({ t: Math.round((l.t - start) * 10) / 10, text: l.text }));
      json(res, { found: true, artist: off.artist, title: off.title, drift: off.drift, total: off.lines.length, lines });
    },
    // Videoclip con letra: fondo animado con los beats + canción + letra dinámica (oficial si existe).
    "POST /api/clip": async (req, res) => {
      const b = await body(req);
      const client = safeName(b.client ?? ""), file = findTrack(String(b.track ?? ""));
      if (!file) return json(res, { error: "elige una canción de tu biblioteca" }, 400);
      const lemo = b.engine === "lemo";
      let fstyle = null;
      if (lemo) {
        const fs0 = filmStatus(ROOT);
        if (!fs0.ready) return json(res, { error: fs0.hint }, 400);
        if (parseSpec(b.model).provider !== "claude") return json(res, { error: "Lemo-Opuscar necesita a Claude como director" }, 400);
        fstyle = filmStyles(ROOT).find((x) => x.slug === b.filmStyle && !x.needsImages);
        if (!fstyle) return json(res, { error: "elige un estilo de Lemo-Opuscar de la lista" }, 400);
      } else {
        const st = motion.status();
        if (!st.ready) return json(res, { error: st.hint ?? "faltan herramientas de motion graphics" }, 400);
      }
      const total = probeDuration(file), start = Math.max(0, Math.min(Number(b.start) || 0, Math.max(0, total - 8)));
      const duration = Math.max(8, Math.min(Number(b.duration) || 30, 120, total - start));
      const meta = musicLibrary()[b.track] ?? {};
      const beatTimes = (await trackBeats(b.track).catch(() => ({ beatTimes: [] }))).beatTimes ?? [];
      const beats = beatTimes.filter((t) => t >= start && t <= start + duration).map((t) => t - start);
      let official = null;
      const lyricsText = String(b.lyricsText || ownLyrics(String(b.track)) || "").trim().slice(0, 8000);
      if (b.official !== false && lyricsText.length < 10 && !isOriginal(b.track)) { const o = await findOfficial({ artist: meta.artist ?? "", title: meta.title ?? b.track, duration: total }).catch(() => null); if (o) official = { start, lines: o.lines.filter((l) => l.t >= start - 5 && l.t < start + duration + 5), fullText: o.lines.map((l) => l.text).join("\n").slice(0, 6000) }; }
      const name = slug(b.name || `clip-${b.track}`).slice(0, 50) || "videoclip";
      const g = {
        id: `${Date.now().toString(36)}-${name}`, kind: "clip", status: "en cola", phase: "En cola", pct: 0, activity: [], createdAt: Date.now(),
        req: { client, name, audioFile: file, start, duration, songDuration: total, beats, official, ...(lyricsText.length >= 10 ? { customLyrics: lyricsText } : {}), title: meta.title ?? name, artist: meta.artist ?? null, format: FORMAT_IDS.includes(b.format) ? b.format : "instagram-reels",
               font: LYRIC_FONTS.includes(b.font) ? b.font : null, position: LYRIC_POSITIONS[b.position] ? b.position : "center", language: ["auto", "es", "en"].includes(b.language) ? b.language : "auto",
               style: LYRIC_STYLES[b.style] ? b.style : "karaoke", accent: /^#[0-9a-f]{6}$/i.test(b.accent ?? "") ? b.accent : null, show: ["es", "en", "both"].includes(b.show) ? b.show : "both",
               offset: Math.max(-2, Math.min(2, Number(b.offset) || 0)),
               ...(lemo ? { engine: "lemo", filmStyle: fstyle.slug, filmStyleName: fstyle.name, effort: b.effort === "high" ? "high" : "medium", theme: String(b.theme ?? "").slice(0, 300) } : {}),
               model: specToString(parseSpec(b.model)), quality: ["draft", "looks", "delivery"].includes(b.quality) ? b.quality : "looks" },
      };
      startRun(g);
      json(res, { id: g.id, official: !!official, custom: lyricsText.length >= 10, beats: beats.length });
    },
    // Paso previo de «video de una canción»: recorta el fragmento, lo transcribe y la IA escribe el guion por escenas.
    "POST /api/film/song-script": async (req, res) => {
      const b = await body(req);
      const client = safeName(b.client ?? "");
      const track = findTrack(String(b.track ?? ""));
      if (!track) return json(res, { error: "elige una canción de tu biblioteca" }, 400);
      const name = slug(b.name || path.basename(track, path.extname(track))).slice(0, 50) || "cancion";
      const dir = path.join(ROOT, "films", client, name);
      try {
        json(res, { ...(await songScript({ file: track, start: b.start, duration: b.duration, projectDir: dir, language: b.language === "en" ? "en" : "es", brand: String(b.brand ?? "").slice(0, 80), topic: String(b.topic ?? "").slice(0, 300), model: "codex:" })), name });
      } catch (e) { json(res, { error: e.message }, 500); }
    },
    // Historias propuestas por la IA con la fórmula que funcionó en TikTok, y su guion completo.
    "POST /api/film/ideas": async (req, res) => {
      const b = await body(req);
      try {
        const { proposeStories } = await import("./stories.mjs");
        const styles = filmStyles(ROOT).filter((x) => !x.needsImages).map((x) => ({ slug: x.slug, name: x.name }));
        json(res, await proposeStories({ root: ROOT, topic: String(b.topic ?? "").slice(0, 300), language: b.language === "en" ? "en" : "es", styles }));
      } catch (e) { json(res, { error: e.message }, 500); }
    },
    // Google Flow: cuántos clips, y el prompt de imagen + el de animación de cada escena.
    "POST /api/flow/plan": async (req, res) => {
      const b = await body(req);
      const script = String(b.script ?? "").trim();
      if (script.length < 20) return json(res, { error: "pega el guion primero" }, 400);
      try {
        const { planFlow, parseRanges } = await import("./flow.mjs");
        json(res, await planFlow({ script, seconds: Math.max(8, Math.min(180, Number(b.seconds) || (parseRanges(script).at(-1)?.b) || 60)), clipSeconds: Number(b.clipSeconds) || 8, language: b.language === "en" ? "en" : "es", style: String(b.style ?? "").slice(0, 200), vertical: b.vertical !== false }));
      } catch (e) { json(res, { error: e.message }, 500); }
    },
    "POST /api/flow/clips": async (req, res) => {
      const b = await body(req);
      const { planClips } = await import("./flow.mjs");
      json(res, planClips(b.seconds, b.clipSeconds));
    },
    // Piloto automático de Google Flow (flow-auto.mjs): un solo trabajo a la vez; su terminal es el registro, y «Continuar» = pulsar Enter.
    // Borrador: el guion, la duración, el bloque de continuidad y los prompts de cada escena se guardan en flow-borradores/ (no se pierden al recargar).
    "POST /api/flow/draft": async (req, res) => {
      const b = await body(req), d = b.data ?? {};
      const name = String(d.name ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "sin-nombre";
      const txt = JSON.stringify({ ...d, savedAt: Date.now() });
      if (txt.length > 2e6) return json(res, { error: "borrador demasiado grande" }, 413);
      fs.mkdirSync(path.join(ROOT, "flow-borradores"), { recursive: true });
      fs.writeFileSync(path.join(ROOT, "flow-borradores", `${name}.json`), txt);
      json(res, { ok: true, name, savedAt: Date.now() });
    },
    "GET /api/flow/draft": (req, res, q) => {
      const dir = path.join(ROOT, "flow-borradores");
      const all = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => ({ name: f.slice(0, -5), m: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.m - a.m) : [];
      const want = q.get("name") ? all.find((x) => x.name === q.get("name")) : all[0];
      let draft = null; if (want) try { draft = JSON.parse(fs.readFileSync(path.join(dir, want.name + ".json"), "utf8")); } catch {}
      json(res, { draft, lista: all.slice(0, 20).map((x) => ({ name: x.name, savedAt: x.m })) });
    },
    "POST /api/flow/auto/start": async (req, res) => {
      if (FLOWAUTO.proc) return json(res, { error: "Ya hay un piloto en marcha." }, 409);
      const b = await body(req);
      const scenes = (Array.isArray(b.scenes) ? b.scenes : []).filter((x) => x.imagePrompt && x.animationPrompt);
      if (!scenes.length) return json(res, { error: "No hay escenas con prompt de imagen y de animación." }, 400);
      const name = "flow-ui-" + (String(b.name ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "proyecto");
      const clean = (t) => String(t ?? "").replace(/```/g, "\x27\x27\x27").trim();
      const md = [`# ${name}`, "", "## Bloque de continuidad", "", "```", clean(b.bible), "```", "",
        ...scenes.flatMap((x, i) => [`## Clip ${i + 1} · ${x.range ?? ""} — ${clean(x.title).slice(0, 80)}`, "", "**① Imagen**", "", "```", clean(x.imagePrompt), "```", "", "**② Animación**", "", "```", clean(x.animationPrompt), "```", ""])].join("\n");
      fs.mkdirSync(path.join(ROOT, "docs", "flow"), { recursive: true });
      const plan = path.join(ROOT, "docs", "flow", `${name}.md`);
      fs.writeFileSync(plan, md);
      // texto de cada escena para el narrador y los subtítulos (junto al plan)
      fs.writeFileSync(plan.replace(/\.md$/, ".guion.json"), JSON.stringify({ narracion: scenes.map((x) => String(x.narration ?? x.title ?? "").replace(/\s+/g, " ").trim()) }, null, 2));
      const args = ["flow-auto.mjs", plan];
      const post = b.post ?? {};
      if (post.voz) args.push("--voz");
      if (post.musica) args.push("--musica");
      if (post.subs) args.push("--subtitulos");
      if (/^[\d,-]+$/.test(String(b.clips ?? ""))) args.push("--clips", b.clips);
      if (/^[\w.+@,\s-]+$/.test(String(b.cuentas ?? "")) && String(b.cuentas).trim()) args.push("--cuentas", String(b.cuentas).replace(/\s+/g, ""));
      if (b.soloImagen) args.push("--solo-imagen");
      if (b.pasoAPaso) args.push("--paso-a-paso");
      if (b.una) args.push("--una");
      if (b.conservar) args.push("--conservar");
      if (b.directo) args.push("--directo");
      if (b.motor === "brave" || b.motor === "pw") args.push("--motor", b.motor);
      Object.assign(FLOWAUTO, { finishedAt: null, descartado: null, log: [], vistas: {}, final: null, waiting: false, started: Date.now(), plan: path.relative(ROOT, plan), out: `output/flow/${name}`, code: null });
      const proc = spawn(process.execPath, args, { cwd: ROOT, stdio: ["pipe", "pipe", "pipe"] });
      FLOWAUTO.proc = proc;
      const feed = (d) => { for (const l of String(d).split("\n")) { if (!l.trim()) continue;
        if (l.startsWith("@@REVISAR ")) { try { FLOWAUTO.revisar = JSON.parse(l.slice(10)); } catch {} continue; }
        if (l.startsWith("@@REVISADO")) { FLOWAUTO.revisar = null; continue; }
        if (l.startsWith("@@FINAL ")) { try { FLOWAUTO.final = JSON.parse(l.slice(8)); } catch {} continue; }
        if (l.startsWith("@@VISTA ")) { try { const v = JSON.parse(l.slice(8)); (FLOWAUTO.vistas ??= {})[v.clip] = v; } catch {} continue; }
        FLOWAUTO.log.push(l); if (l.includes("⏸")) FLOWAUTO.waiting = true; } FLOWAUTO.log = FLOWAUTO.log.slice(-300); flowRegistro(); };
      proc.stdout.on("data", feed); proc.stderr.on("data", feed);
      proc.on("close", (c) => { FLOWAUTO.proc = null; FLOWAUTO.waiting = false; FLOWAUTO.code = c; flowRegistro(true); });
      json(res, { ok: true, plan: FLOWAUTO.plan, clips: scenes.length });
    },
    "GET /api/flow/auto/status": (req, res) => {
      const dir = path.join(ROOT, FLOWAUTO.out ?? "output/flow/_");
      let estado = null; try { estado = JSON.parse(fs.readFileSync(path.join(dir, "estado.json"), "utf8")); } catch {}
      json(res, { running: !!FLOWAUTO.proc, vistas: FLOWAUTO.vistas ?? {}, final: FLOWAUTO.final ?? null, revisar: FLOWAUTO.revisar ?? null, waiting: FLOWAUTO.waiting, code: FLOWAUTO.code, log: FLOWAUTO.log, out: FLOWAUTO.out, clips: estado?.clips ?? {} });
    },
    "POST /api/flow/auto/enter": async (req, res) => {
      const b = await body(req);
      if (!FLOWAUTO.proc) return json(res, { error: "No hay piloto en marcha." }, 400);
      FLOWAUTO.waiting = false; FLOWAUTO.revisar = null;
      FLOWAUTO.proc.stdin.write(b.saltar ? "saltar\n" : b.accion === "regenerar" ? "regenerar\n" : "\n");
      json(res, { ok: true });
    },
    // Vista previa de lo que el piloto pide revisar (solo dentro de output/flow).
    "GET /api/flow/auto/file": (req, res, q) => {
      const f = path.resolve(ROOT, String(q.get("p") ?? "")), okDir = [path.join(OUTPUT, "flow"), path.join(ROOT, "temporal", "flow")];
      if (!okDir.some((d) => f.startsWith(d + path.sep)) || !fs.existsSync(f)) return notFound(res);
      sendFile(res, f, /\.mp4$/.test(f) ? "video/mp4" : "image/png");
    },
    "POST /api/flow/auto/stop": (req, res) => { if (FLOWAUTO.proc) FLOWAUTO.proc.kill("SIGTERM"); json(res, { ok: true }); },
    "POST /api/film/story-script": async (req, res) => {
      const b = await body(req), i = b.idea ?? {};
      if (!i.title) return json(res, { error: "falta la historia" }, 400);
      try {
        const { writeStoryScript } = await import("./stories.mjs");
        const style = filmStyles(ROOT).find((x) => x.slug === b.style);
        const idea = Object.fromEntries(["title", "source", "conflict", "twist", "hook", "arc"].map((k) => [k, String(i[k] ?? "").slice(0, 300)]));
        json(res, await writeStoryScript({ idea, seconds: Math.max(30, Math.min(180, Number(b.seconds) || 105)), language: b.language === "en" ? "en" : "es", styleName: style?.name ?? "" }));
      } catch (e) { json(res, { error: e.message }, 500); }
    },
    "POST /api/film": async (req, res) => {
      const b = await body(req);
      const client = safeName(b.client ?? "");
      const style = filmStyles(ROOT).find((x) => x.slug === b.style);
      if (!style) return json(res, { error: "elige un estilo de la lista" }, 400);
      const script = String(b.script ?? "").trim().slice(0, 9000);
      if (script.length < 30) return json(res, { error: "escribe el guion (al menos un par de frases)" }, 400);
      const st = filmStatus(ROOT);
      if (!st.ready) return json(res, { error: st.hint }, 400);
      if (parseSpec(b.model).provider !== "claude") return json(res, { error: "Las películas necesitan a Claude como director (es lo que usa Lemo-Opuscar)" }, 400);
      const name = slug(b.name || style.film || style.slug).slice(0, 50) || "pelicula";
      const g = {
        id: `${Date.now().toString(36)}-${name}`, kind: "film", status: "en cola", phase: "En cola", pct: 0, activity: [], createdAt: Date.now(),
        req: { client, name, style: style.slug, styleName: style.name, script, language: b.language === "en" ? "en" : "es", vertical: b.vertical !== false,
               seconds: Math.min(180, Math.max(8, Number(b.seconds) || 45)), song: !!b.song, mute: !!b.mute, noSubs: !!b.noSubs, voice: b.song || b.mute ? false : b.voice !== false, approve: !b.song && b.approve !== false, storyboard: !b.song && b.approve !== false && b.storyboard !== false, voz: /^(pockettts|supertonic|elevenlabs|voicestudio):[A-Za-z0-9_-]{1,40}$/.test(b.voz ?? "") ? b.voz : undefined, effort: b.effort === "high" ? "high" : "medium", brand: String(b.brand ?? "").slice(0, 80), model: specToString(parseSpec(b.model)) },
      };
      startRun(g);
      json(res, { id: g.id });
    },
    // ----- Motion graphics (kit motion-graphics-viegas) -----
    "GET /api/motion/catalog": (req, res) => json(res, { ...motion.catalog(), status: motion.status() }),
    "POST /api/motion/preview": async (req, res) => json(res, motion.preview(await body(req))),
    "POST /api/motion/render": async (req, res) => json(res, motion.render(await body(req))),
    // Motion graphic dirigido por IA: la persona describe la pieza; Claude dirige, el obrero la construye con el kit y se revisa.
    "POST /api/motion/ia": async (req, res) => {
      const b = await body(req);
      const client = safeName(b.client ?? "");
      if (!client || !fs.existsSync(path.join(MEDIA, client))) return json(res, { error: "elige un cliente" }, 400);
      const brief = String(b.brief ?? "").trim().slice(0, 3000);
      if (brief.length < 20) return json(res, { error: "describe la pieza (qué se anuncia, textos, precios, tono)" }, 400);
      if (parseSpec(b.model).provider !== "claude") return json(res, { error: "Las animaciones necesitan a Claude como director" }, 400);
      const name = slug(b.name || brief.split(/\s+/).slice(0, 5).join(" ")).slice(0, 50) || "animacion";
      const format = ["9x16", "4x5", "1x1", "16x9"].includes(b.format) ? b.format : "9x16";
      const g = {
        id: `${Date.now().toString(36)}-${name}`, kind: "motion", status: "en cola", phase: "En cola", pct: 0, activity: [], createdAt: Date.now(),
        req: { client, name, brief, format, seconds: Math.min(30, Math.max(5, Number(b.seconds) || 12)), template: String(b.template ?? "").slice(0, 60) || null,
               mute: true, effort: b.effort === "high" ? "high" : "medium", model: specToString(parseSpec(b.model)) },
      };
      startRun(g);
      json(res, { id: g.id, name });
    },
    "POST /api/motion/cancel": async (req, res) => { const b = await body(req); json(res, motion.cancel(b.client, b.name)); },
    "GET /api/motion/status": (req, res, q) => json(res, motion.jobStatus(q.get("client"), q.get("name"))),
    "GET /api/motion/sheet": (req, res, q) => {
      const f = motion.sheetPath(q.get("client"), q.get("name"), q.get("id"));
      if (!f) notFound();
      sendFile(res, f, "image/jpeg");
    },
    "GET /api/drive/status": (req, res) => json(res, driveStatus()),
    // Ver los videos que ya están en tu Drive (carpeta «reels-lyrics» por defecto).
    "GET /api/drive/files": async (req, res, q) => {
      const st = driveStatus();
      if (!st.ready) return json(res, { error: st.hint }, 400);
      const folder = driveFolder(q.get("folder"));
      const r = await new Promise((ok) => {
        const p = spawn("rclone", ["lsjson", `${st.remote}${folder}`, "--files-only", "--no-mimetype"]);
        let out = "", err = ""; p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
        p.on("error", () => ok({ code: 1, err: "no encuentro rclone" })); p.on("close", (code) => ok({ code, out, err }));
      });
      if (r.code !== 0) return json(res, { error: /not found/i.test(r.err) ? `La carpeta «${folder}» no existe en tu Drive todavía.` : r.err.trim().split("\n").pop() }, 400);
      let list = []; try { list = JSON.parse(r.out || "[]"); } catch {}
      const have = new Set(fs.existsSync(path.join(OUTPUT, "drive")) ? fs.readdirSync(path.join(OUTPUT, "drive")) : []);
      const files = list.filter((f) => /\.(mp4|mov|m4v|webm)$/i.test(f.Name)).sort((a, b) => String(b.ModTime).localeCompare(String(a.ModTime)))
        .map((f) => ({ name: f.Name, size: f.Size, modified: f.ModTime, local: have.has(f.Name) ? `drive/${f.Name}` : null }));
      json(res, { folder, remote: st.name, files });
    },
    // Vista previa sin descargar: rclone cat → navegador.
    "GET /api/drive/stream": (req, res, q) => {
      const st = driveStatus(); if (!st.ready) notFound();
      const name = path.basename(String(q.get("name") ?? "")); if (!name) notFound();
      const local = path.join(OUTPUT, "drive", name);
      if (fs.existsSync(local)) return streamFile(req, res, local, "video/mp4");
      res.writeHead(200, { "Content-Type": "video/mp4" });
      const p = spawn("rclone", ["cat", `${st.remote}${driveFolder(q.get("folder"))}/${name}`]);
      p.stdout.pipe(res); res.on("close", () => p.kill());
    },
    // Traer videos de Drive a la app (output/drive/): desde ahí ya funcionan Videos, recorte y TikTok.
    "POST /api/drive/pull": async (req, res) => {
      const { names, folder } = await body(req);
      const st = driveStatus();
      if (!st.ready) return json(res, { error: st.hint }, 400);
      if (!Array.isArray(names) || !names.length) return json(res, { error: "elige al menos un video" }, 400);
      const dir = path.join(OUTPUT, "drive"); fs.mkdirSync(dir, { recursive: true });
      const got = [], failed = [];
      for (const n of names.slice(0, 50)) {
        const name = path.basename(String(n)); if (!/\.(mp4|mov|m4v|webm)$/i.test(name)) continue;
        const dest = path.join(dir, name);
        if (fs.existsSync(dest)) { got.push(`drive/${name}`); continue; }
        const r = await new Promise((ok) => {
          const p = spawn("rclone", ["copyto", `${st.remote}${driveFolder(folder)}/${name}`, dest + ".part"]);
          let err = ""; p.stderr.on("data", (d) => (err += d)); p.on("error", () => ok({ code: 1, err: "no encuentro rclone" })); p.on("close", (code) => ok({ code, err }));
        });
        if (r.code === 0) { fs.renameSync(dest + ".part", dest); got.push(`drive/${name}`); } else { fs.rmSync(dest + ".part", { force: true }); failed.push(`${name}: ${r.err.trim().split("\n").pop()}`); }
      }
      json(res, { ok: !failed.length, got, failed });
    },
    "POST /api/drive/upload": async (req, res) => {
      const { paths, folder } = await body(req);
      const st = driveStatus();
      if (!st.ready) return json(res, { error: st.hint }, 400);
      if (!Array.isArray(paths) || !paths.length) return json(res, { error: "elige al menos un video" }, 400);
      const base = String(folder || "reels-lyrics").replace(/[:\\]/g, "-").replace(/^\/+|\/+$/g, "") || "reels-lyrics";
      let sent = 0; const failed = [];
      for (const rel of paths.slice(0, 100)) {
        const file = path.resolve(OUTPUT, String(rel));
        if (!file.startsWith(OUTPUT + path.sep) || !file.endsWith(".mp4") || !fs.existsSync(file)) continue;
        const r = await new Promise((ok) => {
          const p = spawn("rclone", ["copyto", file, `${st.remote}${base}/${driveName(rel)}`, "--drive-chunk-size", "32M"]);
          let err = ""; p.stderr.on("data", (d) => (err += d)); p.on("error", () => ok({ code: 1, err: "no encuentro rclone" })); p.on("close", (code) => ok({ code, err }));
        });
        if (r.code === 0) { sent++; markDrive(rel, driveName(rel)); } else failed.push(`${rel}: ${r.err.trim().split("\n").pop()}`);
      }
      json(res, { ok: !failed.length, sent, failed, folder: base });
    },
    "POST /api/media/folder": async (req, res) => {
      const { project, folder } = await body(req);
      fs.mkdirSync(path.join(MEDIA, safeName(project), safeName(slug(folder ?? ""))), { recursive: true });
      json(res, { ok: true });
    },
    // Generar: encola el render de un video (o de un job entero) y devuelve un id para seguir el progreso.
    "POST /api/render": async (req, res) => {
      const { job, only, quality } = await body(req);
      if (!/^[a-z0-9_-]+$/i.test(job ?? "") || !fs.existsSync(path.join(ROOT, "jobs", `${job}.json`))) return json(res, { error: "no existe ese job" }, 400);
      if (!["draft", "looks", "delivery"].includes(quality ?? "looks")) return json(res, { error: "calidad inválida" }, 400);
      const id = String(++renders.seq);
      renders.jobs.set(id, { id, job, only, quality: quality ?? "looks", status: "en cola", pct: 0, log: "", outputs: [] });
      renders.queue.push(id);
      pumpRenders();
      json(res, { id });
    },
    "GET /api/render/status": (req, res, q) => {
      const r = renders.jobs.get(q.get("id")) ?? notFound();
      json(res, { ...r, log: r.log.split("\n").filter((l) => l.trim() && !l.startsWith("@hf") && !l.includes("[Render:trace]")).slice(-6).join("\n"), position: renders.queue.indexOf(r.id) });
    },
    "GET /api/output": (req, res, q) => {
      const file = path.resolve(OUTPUT, q.get("path") ?? "");
      if (!file.startsWith(OUTPUT + path.sep) || !fs.existsSync(file)) notFound();
      streamFile(req, res, file, "video/mp4");
    },
    // Recortar: crea una COPIA del video entre `from` y `to` (segundos); el original no se toca.
    "POST /api/output/trim": async (req, res) => {
      const b = await body(req);
      const file = path.resolve(OUTPUT, String(b.path ?? ""));
      if (!file.startsWith(OUTPUT + path.sep) || !file.endsWith(".mp4") || !fs.existsSync(file)) return json(res, { error: "no encuentro ese video" }, 404);
      const total = videoInfo(file).duration || 0, from = Math.max(0, Number(b.from) || 0), to = Math.min(total, Number(b.to) || total);
      if (!(to - from >= 0.5)) return json(res, { error: "el recorte debe dejar al menos medio segundo de video" }, 400);
      const base = file.replace(/\.mp4$/, "").replace(/-recorte(-\d+)?$/, "");
      let out = `${base}-recorte.mp4`;
      for (let n = 2; fs.existsSync(out); n++) out = `${base}-recorte-${n}.mp4`;
      const r = await run("ffmpeg", ["-y", "-v", "error", "-i", file, "-ss", String(from), "-t", String(to - from), "-c:v", "libx264", "-preset", "fast", "-crf", "18", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out], 300000);
      if (!r.ok || !fs.existsSync(out)) { fs.rmSync(out, { force: true }); return json(res, { error: "no se pudo recortar: " + (r.log.trim().split("\n").pop() || "ffmpeg falló") }, 500); }
      // misma ficha que el original, con el inicio de la música corrido lo recortado
      try {
        const side = JSON.parse(fs.readFileSync(file.replace(/\.mp4$/, ".json"), "utf8"));
        if (typeof side.start === "number") side.start = Math.round((side.start + from) * 100) / 100;
        if (typeof side.duration === "number") side.duration = Math.round((to - from) * 100) / 100;
        fs.writeFileSync(out.replace(/\.mp4$/, ".json"), JSON.stringify(side, null, 2));
      } catch {}
      json(res, { ok: true, path: path.relative(OUTPUT, out).split(path.sep).join("/"), duration: to - from });
    },
    // Quitar subtítulos: siempre deja una COPIA («…-sin-subtitulos»); el original no se toca.
    "POST /api/output/strip-text": async (req, res) => {
      const b = await body(req);
      const file = path.resolve(OUTPUT, String(b.path ?? ""));
      if (!file.startsWith(OUTPUT + path.sep) || !file.endsWith(".mp4") || !fs.existsSync(file)) return json(res, { error: "no encuentro ese video" }, 404);
      let meta = {}; try { meta = JSON.parse(fs.readFileSync(file.replace(/\.mp4$/, ".json"), "utf8")); } catch {}
      const how = stripKind(file, meta);
      if (!how) return json(res, { error: "a este video no se le puede quitar el texto: no se guardó su versión limpia" }, 400);
      const base = path.basename(file, ".mp4") + "-sin-subtitulos";
      const taken = (n) => fs.existsSync(path.join(path.dirname(file), n + ".mp4")) || (how === "ia" && fs.existsSync(path.join(ROOT, "films", meta.client, n)));
      let name = base;
      for (let n = 2; taken(name); n++) name = base + "-" + n;
      if (how === "rapido") {
        const out = path.join(path.dirname(file), name + ".mp4");
        const r = await run("ffmpeg", ["-y", "-v", "error", "-i", path.join(path.resolve(ROOT, meta.project), "assets", "video.mp4"), "-i", file, "-map", "0:v:0", "-map", "1:a:0?", "-c", "copy", "-shortest", "-movflags", "+faststart", out], 300000);
        if (!r.ok || !fs.existsSync(out)) { fs.rmSync(out, { force: true }); return json(res, { error: "no se pudo quitar el texto: " + (r.log.trim().split("\n").pop() || "ffmpeg falló") }, 500); }
        // Sin «project»: es del original, y borrar esta copia lo borraría.
        const { project: _p, qa: _q, fidelity: _f, officialLyrics: _o, ...rest } = meta;
        fs.writeFileSync(out.replace(/\.mp4$/, ".json"), JSON.stringify({ ...rest, name, source: path.relative(OUTPUT, file).split(path.sep).join("/"), createdAt: Date.now() }, null, 1));
        return json(res, { ok: true, path: path.relative(OUTPUT, out).split(path.sep).join("/") });
      }
      const st = filmStatus(ROOT);
      if (!st.ready) return json(res, { error: st.hint }, 400);
      const films = fs.existsSync(RUNS) ? fs.readdirSync(RUNS).filter((f) => f.endsWith(".json")).map((f) => { try { return JSON.parse(fs.readFileSync(path.join(RUNS, f), "utf8")); } catch { return null; } }).filter((g) => g?.kind === "film" && g.req?.client === meta.client) : [];
      const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
      if (films.some((g) => g.req.strip === meta.name && ["trabajando", "en cola"].includes(g.status) && (!g.pid || alive(g.pid)))) return json(res, { error: "ya se le está quitando el texto a esa película" }, 409);
      const info = videoInfo(file);
      const g = {
        id: Date.now().toString(36) + "-" + name, kind: "film", status: "en cola", phase: "En cola", pct: 0, activity: [], createdAt: Date.now(),
        req: { client: meta.client, name, strip: meta.name, noSubs: true, style: meta.style, styleName: meta.styleName, language: meta.language, seconds: info.duration, vertical: info.h >= info.w,
               mute: !!films.find((x) => x.req.name === meta.name)?.req.mute, model: meta.model,
               keep: { ...(meta.track ? { track: meta.track } : {}), ...(meta.vozProveedor ? { vozProveedor: meta.vozProveedor, noComercial: !!meta.noComercial } : {}) } },
      };
      startRun(g);
      json(res, { id: g.id });
    },
    // Galería: todos los MP4 de output/ con sus datos (de su .json, o deducidos de la ruta).
    "GET /api/videos": (req, res) => json(res, { videos: listVideos() }),
    "GET /api/poster": (req, res, q) => {
      const rel = q.get("path") ?? "";
      const file = path.resolve(OUTPUT, rel);
      if (!file.startsWith(OUTPUT + path.sep) || !file.endsWith(".mp4") || !fs.existsSync(file)) notFound();
      const st = fs.statSync(file);
      const jpg = path.join(OUTPUT, ".posters", `${createHash("sha1").update(`p2:${rel}:${st.mtimeMs}:${st.size}`).digest("hex").slice(0, 16)}.jpg`);
      if (!fs.existsSync(jpg)) {
        fs.mkdirSync(path.dirname(jpg), { recursive: true });
        const dur = videoInfo(file).duration || 5;
        const r = spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-ss", String(Math.min(1, dur * 0.1)), "-t", String(Math.min(10, dur)), "-i", file, "-frames:v", "1", "-vf", "thumbnail=45,scale=420:-2", "-q:v", "4", jpg]);
        if (r.status !== 0 || !fs.existsSync(jpg)) return json(res, { error: "no se pudo sacar la miniatura" }, 500);
      }
      res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "max-age=31536000, immutable" });
      fs.createReadStream(jpg).pipe(res);
    },
    // Abre el proyecto del video en el Studio de HyperFrames (editor visual con línea de tiempo).
    // Quitar videos que no sirven: se mueven a la papelera de macOS (se pueden recuperar), no se borran para siempre.
    // Pone una canción de la biblioteca a un video ya hecho y lo guarda como un video NUEVO al lado del original.
    // La imagen se copia sin recodificar (tarda segundos); el audio se normaliza a -14 LUFS con fundidos.
    "POST /api/videos/music": async (req, res) => {
      const b = await body(req);
      const src = path.resolve(OUTPUT, String(b.path ?? ""));
      if (!src.startsWith(OUTPUT + path.sep) || !src.toLowerCase().endsWith(".mp4") || !fs.existsSync(src)) return json(res, { error: "no encuentro ese video" }, 400);
      const id = String(b.track ?? ""), song = findTrack(id);
      if (!song) return json(res, { error: "elige una canción de tu biblioteca" }, 400);
      const info = musicLibrary()[id] ?? {};
      const vdur = videoInfo(src).duration;
      if (!vdur) return json(res, { error: "no pude leer la duración del video" }, 500);
      const from = Math.max(0, Number(b.trackFrom) || 0);
      const sdur = probeDuration(song);
      if (sdur && from > sdur - 1) return json(res, { error: "la canción termina antes de ese segundo: elige un inicio más temprano" }, 400);
      // ¿El video original tiene audio? (para mezclarlo por debajo si se pide)
      const hasAudio = spawnSync("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", src], { encoding: "utf8" }).stdout?.trim();
      const keep = !!b.keepOriginal && !!hasAudio;
      const D = vdur.toFixed(3), fadeOut = Math.max(0, vdur - 1).toFixed(3);
      // La canción dura lo que el video; si se acaba antes, se rellena con silencio (el video nunca se corta).
      const songChain = `[1:a]atrim=0:${D},asetpts=PTS-STARTPTS,${LOUDNESS},afade=t=in:d=0.3,afade=t=out:st=${fadeOut}:d=1,apad=whole_dur=${D}`;
      const graph = keep ? `${songChain}[m];[0:a]volume=0.25,apad=whole_dur=${D}[o];[m][o]amix=inputs=2:duration=first:normalize=0[a]` : `${songChain}[a]`;
      // Nombre nuevo al lado del original, sin pisar nada.
      const base = `${path.basename(src, ".mp4")}-${slug(info.title ?? id).slice(0, 30) || "cancion"}`;
      let out = path.join(path.dirname(src), `${base}.mp4`);
      for (let n = 2; fs.existsSync(out); n++) out = path.join(path.dirname(src), `${base}-${n}.mp4`);
      const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", src, "-ss", String(from), "-i", song, "-filter_complex", graph,
        "-map", "0:v:0", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-t", D, "-movflags", "+faststart", out], { encoding: "utf8" });
      if (r.status !== 0 || !fs.existsSync(out)) { fs.rmSync(out, { force: true }); return json(res, { error: `ffmpeg no pudo unirlos: ${(r.stderr || r.error?.message || "").trim().split("\n").pop()}` }, 500); }
      // Metadatos: los del original + la canción. Sin «project»: re-renderizar el proyecto volvería al audio de antes.
      let meta = {};
      try { meta = JSON.parse(fs.readFileSync(src.replace(/\.mp4$/, ".json"), "utf8")); } catch {}
      const { project: _p, ...rest } = meta;
      fs.writeFileSync(out.replace(/\.mp4$/, ".json"), JSON.stringify({ ...rest, name: path.basename(out, ".mp4"), track: { id, artist: info.artist ?? null, title: info.title ?? id }, start: from,
        experimental: !!info.experimental, source: path.relative(OUTPUT, src).split(path.sep).join("/"), keepOriginal: keep, createdAt: Date.now() }, null, 1));
      json(res, { ok: true, path: path.relative(OUTPUT, out).split(path.sep).join("/") });
    },
    "POST /api/videos/delete": async (req, res) => {
      const { paths, project, all } = await body(req);
      if (!Array.isArray(paths) || !paths.length) return json(res, { error: "elige al menos un video" }, 400);
      let videos = 0, projects = 0, where = "la papelera de macOS";
      // «Todo»: borrado definitivo de todo lo que se generó para el video (libera espacio de verdad; la papelera no lo hace)
      if (all) {
        let freed = 0, skipped = 0;
        for (const rel of paths.slice(0, 300)) {
          const file = path.resolve(OUTPUT, String(rel));
          if (!file.startsWith(OUTPUT + path.sep) || !file.endsWith(".mp4") || !fs.existsSync(file)) continue;
          const r = purgeVideo(file);
          if (r.busy) { skipped++; continue; }
          freed += r.bytes; videos++; projects += r.projects;
        }
        return json(res, { ok: true, videos, projects, freed, skipped, permanent: true });
      }
      for (const rel of paths.slice(0, 300)) {
        const file = path.resolve(OUTPUT, String(rel));
        if (!file.startsWith(OUTPUT + path.sep) || !file.endsWith(".mp4") || !fs.existsSync(file)) continue;
        const side = file.replace(/\.mp4$/, ".json");
        let meta = {}; try { meta = JSON.parse(fs.readFileSync(side, "utf8")); } catch {}
        where = toTrash(file); videos++;
        if (fs.existsSync(side)) toTrash(side);
        // el proyecto editable solo si se pide y está dentro de projects/
        if (project && meta.project) {
          const dir = path.resolve(ROOT, meta.project);
          if (dir.startsWith(path.join(ROOT, "projects") + path.sep) && fs.existsSync(dir)) { toTrash(dir); projects++; }
        }
      }
      json(res, { ok: true, videos, projects, trash: where });
    },
    "POST /api/studio": async (req, res) => {
      const project = projectPath((await body(req)).project);
      const r = await run(NPX, [...NPX_ARGS, "--yes", `hyperframes@${HF_VERSION}`, "preview", "--background", "--json", "--no-open"], 90000, project);
      let info = null;
      try { info = JSON.parse(r.log.slice(r.log.indexOf("{"), r.log.lastIndexOf("}") + 1)).result; } catch {}
      if (!info?.studioUrl) return json(res, { error: "no se pudo abrir el Studio: " + (r.log.trim().split("\n").pop() || "sin detalle") }, 500);
      json(res, { url: info.studioUrl });
    },
    "POST /api/reveal": async (req, res) => {
      const file = path.resolve(OUTPUT, (await body(req)).path ?? "");
      if (!file.startsWith(OUTPUT + path.sep) || !fs.existsSync(file)) notFound();
      { const [c, a] = revealArgs(file); spawn(c, a, { detached: true, stdio: "ignore" }).on("error", () => {}).unref(); }
      json(res, { ok: true });
    },
    // Búsqueda rápida en YouTube Music con la ytmusicapi que trae spotDL (~1 s, sin pasar por Spotify).
    "GET /api/search": (req, res, q) => {
      const query = q.get("q")?.trim();
      if (!query) return json(res, { results: [] });
      const r = spawnSync(spotdlTool("python"), ["-I", "-c", `
import json, sys
from ytmusicapi import YTMusic
out = []
for x in YTMusic().search(sys.argv[1], filter="songs", limit=12):
    if not x.get("videoId"): continue
    thumbs = x.get("thumbnails") or [{}]
    out.append({"videoId": x["videoId"], "title": x["title"], "artist": ", ".join(a["name"] for a in x.get("artists") or []),
                "album": (x.get("album") or {}).get("name"), "duration": x.get("duration_seconds"), "thumb": thumbs[0].get("url")})
print(json.dumps(out))`, query], { encoding: "utf8", timeout: 30000 });
      if (r.status !== 0) return json(res, { error: (r.stderr || "falló la búsqueda").trim().split("\n").pop() }, 500);
      json(res, { results: JSON.parse(r.stdout) });
    },
    // Escuchar antes de bajar: el audio del resultado se sirve en directo como mp3 (yt-dlp saca la dirección, ffmpeg lo convierte al vuelo). No guarda nada.
    "GET /api/preview": async (req, res, q) => {
      const videoId = q.get("videoId") ?? "";
      if (!/^[\w-]{6,20}$/.test(videoId)) return json(res, { error: "videoId inválido" }, 400);
      const g = await run(spotdlTool("yt-dlp"), ["-q", "--no-warnings", "--no-playlist", "--js-runtimes", `node:${process.execPath}`, "-f", "bestaudio", "-g", `https://music.youtube.com/watch?v=${videoId}`], 40000);
      const url = g.log.trim().split("\n").filter((l) => /^https?:\/\//.test(l)).pop();
      if (!g.ok || !url) return json(res, { error: "no pude abrir ese audio" }, 502);
      res.writeHead(200, { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" });
      const ff = spawn("ffmpeg", ["-v", "error", "-i", url, "-vn", "-t", "600", "-c:a", "libmp3lame", "-b:a", "128k", "-f", "mp3", "-"]);
      ff.stdout.pipe(res); ff.on("error", () => res.end()); ff.on("close", () => res.end());
      res.on("close", () => ff.kill());
    },
    // Descarga directa del resultado elegido con el yt-dlp de spotDL (~3 s).
    "POST /api/download": async (req, res) => {
      const { videoId, title, artist } = await body(req);
      if (!/^[\w-]{6,20}$/.test(videoId ?? "")) return json(res, { error: "videoId inválido" }, 400);
      const id = slug(`${artist}-${title}`);
      const dest = path.join(MUSIC, `${id}.m4a`);
      if (!fs.existsSync(dest)) {
        const tmp = path.join(MUSIC, "_incoming");
        fs.rmSync(tmp, { recursive: true, force: true });
        fs.mkdirSync(tmp, { recursive: true });
        const ok = await run(spotdlTool("yt-dlp"), ["-q", "--no-warnings", "--no-playlist", "--js-runtimes", `node:${process.execPath}`,
          "-f", "bestaudio[ext=m4a]/bestaudio", "-x", "--audio-format", "m4a", "-o", path.join(tmp, "audio.%(ext)s"),
          `https://music.youtube.com/watch?v=${videoId}`], 180000);
        const file = path.join(tmp, "audio.m4a");
        if (!ok.ok || !fs.existsSync(file)) return json(res, { error: ok.log.trim().split("\n").pop() || "falló la descarga" }, 500);
        fs.renameSync(file, dest);
        fs.rmSync(tmp, { recursive: true, force: true });
      }
      const lib = musicLibrary();
      lib[id] = { ...lib[id], artist, title, hook: lib[id]?.hook ?? 0, source: "spotdl (yt-dlp)", youtube: videoId, license: "ninguna — solo experimental", experimental: true };
      saveLibrary(lib);
      json(res, { ok: true, id });
    },
    // Descargar el audio de un enlace de YouTube / YouTube Music y añadirlo a la biblioteca (m4a).
    "POST /api/music/youtube": async (req, res) => {
      const b = await body(req);
      let u; try { u = new URL(String(b.url ?? "").trim()); } catch { return json(res, { error: "pega un enlace completo de YouTube (https://…)" }, 400); }
      if (!/(^|\.)(youtube\.com|youtu\.be)$/i.test(u.hostname)) return json(res, { error: "solo enlaces de youtube.com, music.youtube.com o youtu.be" }, 400);
      const tmp = path.join(MUSIC, "_incoming");
      fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
      const r = await run(ytdlpBin(), ["--no-warnings", "--no-playlist", "--newline", "--js-runtimes", `node:${process.execPath}`, "-f", "bestaudio[ext=m4a]/bestaudio", "-x", "--audio-format", "m4a",
        "--max-filesize", "200M", "--print", "after_move:INFO %(track,title)s\t%(artist,creator,uploader,channel)s\t%(id)s\t%(duration)s", "-o", path.join(tmp, "audio.%(ext)s"), u.href], 300000);
      const file = path.join(tmp, "audio.m4a"), info = (r.log.split("\n").find((l) => l.startsWith("INFO ")) ?? "").slice(5).split("\t");
      if (!r.ok || !fs.existsSync(file)) { fs.rmSync(tmp, { recursive: true, force: true }); return json(res, { error: r.log.trim().split("\n").filter((l) => /ERROR/.test(l)).pop()?.replace(/^ERROR:\s*(\[[^\]]+\]\s*)?/, "") || "no se pudo descargar ese enlace (¿es privado o tiene restricción de edad?)" }, 500); }
      const clean = (s) => String(s ?? "").replace(/\s*[\(\[](official|lyrics?|lyric video|video oficial|audio|hd|hq|4k|visualizer|music video)[^\)\]]*[\)\]]/gi, "").replace(/\s+-\s+Topic$/i, "").trim();
      let title = clean(info[0]) || "youtube", artist = clean(info[1]);
      const dash = title.match(/^(.{2,60}?)\s+[-–]\s+(.{2,100})$/);
      if (dash && (!artist || title.toLowerCase().includes(artist.toLowerCase()))) { artist = clean(dash[1]); title = clean(dash[2]); }
      const id = slug(`${artist}-${title}`).slice(0, 70) || `youtube-${Date.now().toString(36)}`;
      const dest = path.join(MUSIC, `${id}.m4a`);
      const existed = fs.existsSync(dest);
      if (!existed) fs.renameSync(file, dest);
      fs.rmSync(tmp, { recursive: true, force: true });
      const lib = musicLibrary();
      lib[id] = { ...lib[id], artist, title, hook: lib[id]?.hook ?? 0, source: "youtube (yt-dlp)", youtube: info[2] || undefined, license: "ninguna — solo experimental", experimental: true };
      saveLibrary(lib);
      json(res, { ok: true, id, title, artist, existed });
    },
    "POST /api/fetch": async (req, res) => {
      const { query } = await body(req);
      if (!query?.trim()) return json(res, { error: "escribe un enlace o una búsqueda" }, 400);
      const { ok, log } = await run(process.execPath, [fileURLToPath(import.meta.url), "fetch", query.trim()], 300000);
      json(res, ok ? { ok: true, log } : { error: log.trim().split("\n").slice(-3).join("\n") || "falló spotDL" }, ok ? 200 : 500);
    },
  };

  http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    const route = routes[`${req.method} ${url.pathname}`];
    try {
      if (!route) notFound();
      await route(req, res, url.searchParams);
    } catch (e) {
      if (!res.headersSent) json(res, { error: e.message }, e.status ?? 500);
    }
  }).listen(port, "127.0.0.1", () => {
    console.log(`Factory UI → http://localhost:${port}  (Ctrl+C para cerrar)`);
    tiktok.start(); // cola de envíos programados a TikTok
    autoResume(); setInterval(autoResume, 60000); // películas pausadas por el límite de Codex
    // Precalienta lo lento (herramientas, duración de canciones) para que la primera carga sea rápida.
    setImmediate(() => { try { toolStatus(); sfxStatus(); trackNames().forEach((id) => probeDuration(findTrack(id))); } catch {} });
  });
}

// ---------- galería de videos ----------

// Un video terminado de output/ a partir de la ruta que manda la interfaz (nunca fuera de esa carpeta).
function outputVideo(rel) {
  const f = path.resolve(OUTPUT, String(rel ?? ""));
  if (!f.startsWith(OUTPUT + path.sep) || !f.toLowerCase().endsWith(".mp4") || !fs.existsSync(f)) throw Object.assign(new Error("no encuentro ese video"), { status: 404 });
  return f;
}

const probeCache = new Map();
function videoInfo(file) {
  const st = fs.statSync(file), key = `${file}:${st.mtimeMs}`;
  if (probeCache.has(key)) return probeCache.get(key);
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", file], { encoding: "utf8" });
  let info = { duration: 0, w: 0, h: 0, audio: false };
  try { const j = JSON.parse(r.stdout), s = j.streams ?? [], v = s.find((x) => x.codec_type === "video"); info = { duration: Number(j.format?.duration) || 0, w: v?.width ?? 0, h: v?.height ?? 0, audio: s.some((x) => x.codec_type === "audio") }; } catch {}
  probeCache.set(key, info);
  return info;
}

// Registro de los videos ya enviados a Drive (drive-sent.json), para marcarlos en la galería.
const DRIVE_LOG = path.join(ROOT, "drive-sent.json");
function driveLog() { try { return JSON.parse(fs.readFileSync(DRIVE_LOG, "utf8")); } catch { return {}; } }
function markDrive(rel, name) { const l = driveLog(); l[String(rel).replace(/\\/g, "/")] = { name, at: Date.now() }; fs.writeFileSync(DRIVE_LOG, JSON.stringify(l, null, 1)); }

// Nombre claro en Drive: sin carpetas «ia» ni de cliente, todo plano: «<cliente>-<reel>.mp4».
function driveName(rel) {
  const parts = String(rel).split(/[\\/]/).filter(Boolean), file = parts.pop();
  const client = parts.filter((x) => x !== "ia" && x !== "trailer-delivery").pop();
  return client && !file.startsWith(client) ? `${client}-${file}` : file;
}

function driveFolder(f) { return String(f || "reels-lyrics").replace(/[:\\]/g, "-").replace(/\.\./g, "").replace(/^\/+|\/+$/g, "") || "reels-lyrics"; }

// ¿Está rclone listo con una cuenta de Google Drive? Se usa el primer remoto de tipo «drive».
function driveStatus() {
  if (!hasBin("rclone"))
    return { installed: false, ready: false, hint: `Falta rclone. Instálalo con: ${process.platform === "win32" ? "winget install Rclone.Rclone (y reinicia la fábrica)" : "brew install rclone"}` };
  const r = spawnSync("rclone", ["config", "dump"], { encoding: "utf8" });
  let remotes = {}; try { remotes = JSON.parse(r.stdout || "{}"); } catch {}
  const name = Object.keys(remotes).find((k) => remotes[k].type === "drive");
  if (!name) return { installed: true, ready: false, hint: "Falta conectar tu Drive. Ejecuta `rclone config`, elige «n» (nuevo), tipo «drive», y autoriza en el navegador con la cuenta que quieras usar." };
  return { installed: true, ready: true, remote: `${name}:`, name };
}

// Cómo se le puede quitar el texto a un video: "rapido" (la letra va encima de un video limpio que se guardó en el proyecto),
// "ia" (película por guion: se quita del código y se renderiza) o null. Las copias recortadas comparten la ficha del original
// (su nombre no coincide con el archivo) y no se ofrecen: el proyecto tiene el video entero.
function stripKind(file, meta) {
  if (!meta.project || meta.name !== path.basename(file, ".mp4")) return null;
  const dir = path.resolve(ROOT, meta.project), within = (d) => dir.startsWith(path.join(ROOT, d) + path.sep);
  if (["letra", "videoclip"].includes(meta.kind)) return within("projects") && fs.existsSync(path.join(dir, "assets", "video.mp4")) ? "rapido" : null;
  return meta.kind === "pelicula" && within("films") && fs.existsSync(dir) ? "ia" : null;
}

function listVideos() {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith(".")) continue;
      const f = path.join(dir, e.name);
      if (e.isDirectory()) walk(f);
      else if (e.name.endsWith(".mp4")) out.push(f);
    }
  };
  if (fs.existsSync(OUTPUT)) walk(OUTPUT);
  const sent = driveLog();
  return out.map((file) => {
    const rel = path.relative(OUTPUT, file), parts = rel.split(path.sep), st = fs.statSync(file);
    const sidecar = file.replace(/\.mp4$/, ".json");
    let meta = {};
    try { meta = JSON.parse(fs.readFileSync(sidecar, "utf8")); } catch {}
    const ia = parts[0] === "ia";
    const platform = PLATFORMS[meta.format];
    const info = videoInfo(file);
    const project = meta.project ?? (ia && fs.existsSync(path.join(ROOT, "projects", parts[1], path.basename(file, ".mp4"), "index.html")) ? `projects/${parts[1]}/${path.basename(file, ".mp4")}` : null);
    return {
      path: parts.join("/"), type: meta.kind ?? (parts[0] === "film" ? "pelicula" : null), name: path.basename(file, ".mp4"), kind: ia ? "ia" : "plantilla",
      client: meta.client ?? (ia ? parts[1] : null), network: platform ? `${platform.network} ${platform.label}` : null, format: meta.format ?? null,
      track: meta.track ?? null, start: meta.start ?? null, brand: meta.brand ?? null, cta: meta.cta ?? null, model: meta.model ?? null,
      drive: sent[parts.join("/")] ?? null, qa: meta.qa ?? null, caption: meta.caption ?? null, experimental: !!meta.experimental, project, strip: stripKind(file, meta), createdAt: meta.createdAt ?? st.mtimeMs, mtime: st.mtimeMs, size: st.size, ...info,
    };
  }).sort((a, b) => (a.kind === "ia" ? 0 : 1) - (b.kind === "ia" ? 0 : 1) || b.mtime - a.mtime);
}

// Una cola: los renders van de uno en uno (cada uno ya usa varios procesos de Chrome).
const renders = { seq: 0, queue: [], jobs: new Map(), running: false };

function pumpRenders() {
  if (renders.running || !renders.queue.length) return;
  const r = renders.jobs.get(renders.queue[0]);
  renders.running = true;

  r.status = "preparando";
  const args = [fileURLToPath(import.meta.url), "render", path.join("jobs", `${r.job}.json`), "--quality", r.quality];
  if (r.only) args.push("--only", r.only);
  const child = spawn(process.execPath, args, { cwd: ROOT });
  const onData = (d) => {
    r.log += d;
    if (r.log.length > 200000) r.log = r.log.slice(-100000);
    for (const line of String(d).split("\n")) {
      const m = line.match(/^@hf-progress (\{.*\})/);
      if (m) try { const p = JSON.parse(m[1]); r.pct = p.pct ?? r.pct; r.status = { capture: "capturando", encode: "codificando", assemble: "montando" }[p.code] ?? "renderizando"; } catch {}
      if (line.includes("Batch rendering")) r.status = "renderizando";
    }
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);
  child.on("close", (code) => {
    const tpl = JSON.parse(fs.readFileSync(path.join(ROOT, "jobs", `${r.job}.json`), "utf8")).template;
    const outDir = path.join(OUTPUT, tpl, r.job);
    const manifest = path.join(outDir, "manifest.json");
    const rows = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, "utf8")).rows ?? [] : [];
    r.outputs = rows.filter((x) => x.output && fs.existsSync(x.output)).map((x) => path.relative(OUTPUT, x.output));
    r.experimental = fs.existsSync(path.join(outDir, "EXPERIMENTAL.txt"));
    r.status = code === 0 ? "listo" : "falló";
    if (code === 0) r.pct = 100;
    else r.error = r.log.split("\n").filter((l) => /✗|error|Error|inválid|no existe|falta/i.test(l) && !l.startsWith("@hf")).slice(-3).join("\n") || "el render falló";
    renders.queue.shift();
    renders.running = false;
    pumpRenders();
  });
}

// Beats de la canción completa con `hyperframes beats`, cacheados junto a la forma de onda.
async function trackBeats(id) {
  const src = findTrack(id) ?? notFound();
  const cache = path.join(MUSIC, "_peaks", `${id}.beats.json`);
  if (fs.existsSync(cache) && fs.statSync(cache).mtimeMs > fs.statSync(src).mtimeMs) return JSON.parse(fs.readFileSync(cache, "utf8"));
  const { ok, log } = await run(NPX, [...NPX_ARGS, "--yes", `hyperframes@${HF_VERSION}`, "beats", src, "--json"], 180000);
  let out = { bpm: null, beatTimes: [] };
  try { const j = JSON.parse(log.slice(log.indexOf("{"), log.lastIndexOf("}") + 1)); out = { bpm: j.bpm, beatTimes: j.beatTimes ?? [] }; } catch {}
  if (ok) { fs.mkdirSync(path.dirname(cache), { recursive: true }); fs.writeFileSync(cache, JSON.stringify(out)); }
  return out;
}

// Envolvente de la forma de onda: el valor de pico de cada uno de N tramos, calculado una vez y cacheado.
function peaks(id) {
  const src = findTrack(id) ?? notFound();
  const cache = path.join(MUSIC, "_peaks", `${id}.json`);
  if (fs.existsSync(cache) && fs.statSync(cache).mtimeMs > fs.statSync(src).mtimeMs) return JSON.parse(fs.readFileSync(cache, "utf8"));
  const rate = 4000;
  const pcm = spawnSync("ffmpeg", ["-loglevel", "error", "-i", src, "-vn", "-ac", "1", "-ar", String(rate), "-f", "s16le", "-"], { maxBuffer: 1 << 30 }).stdout;
  const samples = pcm.length / 2;
  const perSecond = 50;
  const size = Math.max(1, Math.floor(rate / perSecond));
  const out = [];
  for (let i = 0; i < samples; i += size) {
    let max = 0;
    for (let j = i; j < Math.min(i + size, samples); j++) max = Math.max(max, Math.abs(pcm.readInt16LE(j * 2)));
    out.push(Math.round((max / 32768) * 1000) / 1000);
  }
  const result = { perSecond, peaks: out };
  fs.mkdirSync(path.dirname(cache), { recursive: true });
  fs.writeFileSync(cache, JSON.stringify(result));
  return result;
}

function streamAudio(req, res, file) {
  const type = { ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".wav": "audio/wav", ".aac": "audio/aac", ".flac": "audio/flac", ".ogg": "audio/ogg" }[path.extname(file).toLowerCase()];
  streamFile(req, res, file, type);
}

// Sirve un archivo respetando Range, para que <audio>/<video> puedan saltar a cualquier punto.
function streamFile(req, res, file, type) {
  const size = fs.statSync(file).size;
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? "");
  if (!m) {
    res.writeHead(200, { "Content-Type": type, "Content-Length": size, "Accept-Ranges": "bytes" });
    return fs.createReadStream(file).pipe(res);
  }
  const start = m[1] ? Number(m[1]) : size - Number(m[2]);
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  res.writeHead(206, { "Content-Type": type, "Content-Length": end - start + 1, "Content-Range": `bytes ${start}-${end}/${size}`, "Accept-Ranges": "bytes" });
  fs.createReadStream(file, { start, end }).pipe(res);
}

function sendFile(res, file, type) {
  res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
  fs.createReadStream(file).pipe(res);
}

function json(res, data, status = 200) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

async function rawBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

// Un único componente de ruta, sin "..", sin barras ni caracteres raros.
function safeName(s) {
  const clean = String(s ?? "").normalize("NFC").replace(/[\/\\:*?"<>|\x00-\x1f]/g, "-").trim();
  if (!clean || clean.startsWith(".")) throw Object.assign(new Error("nombre inválido"), { status: 400 });
  return clean;
}

async function body(req) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return JSON.parse(raw || "{}");
}

// Los binarios que spotDL instala en su propio entorno (uv tool install spotdl).
function spotdlTool(name) {
  const bin = findBin("spotdl");
  if (!bin) throw Object.assign(new Error("No encuentro spotdl. Instálalo con: uv tool install spotdl"), { status: 500 });
  // macOS/Linux: el spotdl del PATH es un enlace al entorno de la herramienta. Windows: es una copia, y el entorno
  // está en la carpeta de herramientas de uv (%APPDATA%\uv\tools\spotdl\Scripts), con ejecutables .exe.
  const win = process.platform === "win32", file = win ? `${name}.exe` : name;
  const dirs = [path.dirname(fs.realpathSync(bin))];
  if (win) dirs.push(path.join(process.env.UV_TOOL_DIR ?? path.join(process.env.APPDATA ?? "", "uv", "tools"), "spotdl", "Scripts"));
  const found = dirs.map((d) => path.join(d, file)).find((f) => fs.existsSync(f));
  if (!found) throw Object.assign(new Error(`No encuentro ${name} dentro del entorno de spotdl`), { status: 500 });
  return found;
}

const INGEST = new Map();
const INGEST_CHILD = new Map();
// Qué herramientas hay instaladas (para el pie del menú y Ajustes).
let toolCache = null;
function toolStatus() {
  if (toolCache && Date.now() - toolCache.t < 60000) return toolCache.v;
  const v = toolStatus0();
  toolCache = { t: Date.now(), v };
  return v;
}
function toolStatus0() {
  const has = hasBin;
  const ver = (b, a = ["--version"]) => { const r = spawnSync(b, a, { encoding: "utf8" }); return (r.stdout || r.stderr || "").split("\n")[0].trim().slice(0, 60); };
  const yt = ytdlpBin();
  return {
    ffmpeg: has("ffmpeg") ? { ok: true } : { ok: false, fix: "brew install ffmpeg" },
    whisper: ["whisper-cli", "whisper-cpp"].some(has) ? { ok: true } : { ok: false, fix: "brew install whisper-cpp" },
    ytdlp: spawnSync(yt, ["--version"]).status === 0 ? { ok: true, version: ver(yt) } : { ok: false, fix: "brew install yt-dlp" },
    claude: has("claude") ? { ok: true } : { ok: false, fix: "instala Claude Code" },
  };
}
// YouTube cambia a menudo: de los yt-dlp instalados (el del sistema y el de spotDL) se usa el más reciente.
let ytCache = null;
function ytdlpBin() {
  if (ytCache && Date.now() - ytCache.t < 600000) return ytCache.bin;
  const found = [];
  const w = findBin("yt-dlp");
  if (w) found.push(w);
  try { found.push(spotdlTool("yt-dlp")); } catch {}
  // Si un candidato no arranca, stdout viene undefined: se descarta en vez de romper /api/state.
  const ver = (b) => (spawnSync(b, ["--version"], { encoding: "utf8" }).stdout ?? "").trim();
  const bin = found.map((b) => [b, ver(b)]).filter(([, v]) => v).sort((a, b) => b[1].localeCompare(a[1]))[0]?.[0] ?? "yt-dlp";
  ytCache = { t: Date.now(), bin };
  return bin;
}

function run(cmd, args, timeoutMs, cwd = ROOT) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd });
    let log = "";
    child.stdout.on("data", (d) => (log += d));
    child.stderr.on("data", (d) => (log += d));
    const timer = setTimeout(() => { child.kill(); log += "\nTardó demasiado y se canceló."; }, timeoutMs);
    child.on("close", (code) => { clearTimeout(timer); resolve({ ok: code === 0, log }); });
  });
}

function notFound() {
  throw Object.assign(new Error("no encontrado"), { status: 404 });
}

// ---------- jobs ----------

function loadJob(file) {
  if (!file) fail("Falta el archivo de jobs, p. ej. jobs/ejemplo.json");
  const job = JSON.parse(fs.readFileSync(path.resolve(file), "utf8"));
  if (!job.template) fail(`${file}: falta "template".`);
  if (!Array.isArray(job.rows) || job.rows.length === 0) fail(`${file}: "rows" debe ser una lista no vacía.`);

  const { vars } = readTemplate(job.template);
  const byId = Object.fromEntries(vars.map((v) => [v.id, v]));
  const defaults = job.defaults ?? {};
  const errors = [];
  const names = new Set();

  job.rows = job.rows.map((raw, i) => {
    const row = { ...defaults, ...raw };
    const where = `fila ${i + 1}${row.name ? ` (${row.name})` : ""}`;
    if (typeof row.name !== "string" || !/^[A-Za-z0-9_.-]+$/.test(row.name))
      errors.push(`${where}: "name" es obligatorio y solo admite letras, números, _ . -`);
    else if (names.has(row.name)) errors.push(`${where}: "name" repetido`);
    names.add(row.name);

    if (row.media !== undefined) {
      const slots = templateSlots(job.template);
      if (!slots.length) errors.push(`${where}: la plantilla ${job.template} no pide carpetas de medios`);
      for (const slot of slots) if (!mediaFiles(row.media, slot.id).length)
        errors.push(`${where}: el cliente "${row.media}" no tiene nada en ${slot.id}/ (${slot.label})`);
    }

    if (row.music !== undefined) {
      if (!byId.music) errors.push(`${where}: la plantilla ${job.template} no tiene pista de música`);
      else if (!findTrack(row.music)) errors.push(`${where}: no existe la pista "${row.music}" en music/ (${trackNames().join(", ") || "vacía"})`);
      if (row.musicStart !== undefined && (typeof row.musicStart !== "number" || row.musicStart < 0))
        errors.push(`${where}: "musicStart" debe ser un número de segundos ≥ 0`);
    }

    for (const [key, value] of Object.entries(row)) {
      if (RESERVED.has(key) || key === "music") continue;
      const decl = byId[key];
      if (!decl) { errors.push(`${where}: "${key}" no es una variable de ${job.template} (${Object.keys(byId).join(", ")})`); continue; }
      const err = checkType(decl, value);
      if (err) errors.push(`${where}: "${key}" ${err}`);
    }
    return row;
  });

  if (errors.length) fail(`Jobs inválidos en ${file}:\n  - ${errors.join("\n  - ")}`);
  return job;
}

function checkType(decl, value) {
  switch (decl.type) {
    case "string":
      if (typeof value !== "string") return "debe ser texto";
      if (decl.maxLength && value.length > decl.maxLength) return `supera ${decl.maxLength} caracteres (${value.length})`;
      return;
    case "number":
      if (typeof value !== "number") return "debe ser número";
      if (decl.min != null && value < decl.min) return `es menor que ${decl.min}`;
      if (decl.max != null && value > decl.max) return `es mayor que ${decl.max}`;
      return;
    case "boolean":
      return typeof value === "boolean" ? undefined : "debe ser true/false";
    case "color":
      return /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value) ? undefined : "debe ser un color hex (#rrggbb)";
    case "enum": {
      const ok = (decl.options ?? []).map((o) => o.value);
      return ok.includes(value) ? undefined : `debe ser uno de: ${ok.join(", ")}`;
    }
  }
}

// ---------- medios por cliente ----------

function templateSlots(name) {
  const file = path.join(templateDir(name), "factory.json");
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")).slots ?? [] : [];
}

function mediaFiles(project, slot) {
  const dir = path.join(MEDIA, project ?? "", slot);
  if (!project || !fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter((f) => MEDIA_EXT.includes(path.extname(f).toLowerCase()))
    .sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  // El orden elegido en la interfaz (arrastrando) manda; lo nuevo va al final.
  const orderFile = path.join(dir, ".order.json");
  const order = fs.existsSync(orderFile) ? JSON.parse(fs.readFileSync(orderFile, "utf8")).filter((f) => files.includes(f)) : [];
  return [...order, ...files.filter((f) => !order.includes(f))];
}

function mediaProjects() {
  if (!fs.existsSync(MEDIA)) return [];
  return fs.readdirSync(MEDIA, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
}

// "03-parrilla-familiar.jpg" → "Parrilla familiar" (un prefijo de 2+ cifras sirve solo para ordenar).
function prettyName(file) {
  const base = path.basename(file, path.extname(file)).replace(/^\d{2,}[-_ .]+/, "").replace(/[-_]+/g, " ").trim();
  return base.charAt(0).toUpperCase() + base.slice(1);
}

// Copia los archivos del cliente a assets/ de la plantilla y rellena las variables de cada hueco en orden.
// Si hay menos archivos que huecos, se repiten; los nombres salen del archivo salvo que la fila los fije.
function prepareMedia(job) {
  const slots = templateSlots(job.template);
  const dir = templateDir(job.template);
  const decl = Object.fromEntries(readTemplate(job.template).vars.map((v) => [v.id, v]));
  for (const row of job.rows) {
    if (row.media === undefined) continue;
    for (const slot of slots) {
      const files = mediaFiles(row.media, slot.id);
      const outDir = path.join(dir, "assets", "_factory", "media", row.media, slot.id);
      fs.mkdirSync(outDir, { recursive: true });
      for (let n = 1; n <= slot.count; n++) {
        const file = files[(n - 1) % files.length];
        const src = path.join(MEDIA, row.media, slot.id, file);
        const dest = path.join(outDir, file);
        if (!fs.existsSync(dest) || fs.statSync(dest).mtimeMs < fs.statSync(src).mtimeMs) fs.copyFileSync(src, dest);
        const varId = slot.var.replace("{n}", n);
        row[varId] ??= `assets/_factory/media/${row.media}/${slot.id}/${file}`;
        if (slot.name) {
          const nameId = slot.name.replace("{n}", n);
          row[nameId] ??= prettyName(file);
          const max = decl[nameId]?.maxLength;
          if (max && row[nameId].length > max) fail(`${row.name}: "${row[nameId]}" (de ${file}) pasa de ${max} caracteres; acorta el nombre del archivo.`);
        }
      }
      if (files.length < slot.count) console.warn(`  ${row.name}: ${slot.id} tiene ${files.length} de ${slot.count}; se repiten.`);
    }
    console.log(`▣ ${row.name}: medios de ${row.media}`);
    delete row.media;
  }
}

const sites = { jobs: new Map(), running: null };

// Lanza una generación (o un re-render) como proceso independiente; su estado vive en runs/<id>.json.
// Películas que se pararon por el límite de uso de Codex: cuando llega su hora (retryAt) se retoman solas con Codex
// sobre lo ya hecho. Se revisa cada minuto, así que funciona aunque el Mac se haya dormido a la hora exacta.
function autoResume() {
  let files = []; try { files = fs.readdirSync(RUNS).filter((f) => f.endsWith(".json")); } catch { return; }
  for (const f of files) {
    const file = path.join(RUNS, f);
    let g; try { g = JSON.parse(fs.readFileSync(file, "utf8")); } catch { continue; }
    if (g.kind !== "film" || g.status !== "falló" || !g.retryAt || g.dismissed || g.retried || Date.now() < g.retryAt) continue;
    const n = { id: `${Date.now().toString(36)}-${g.req.name}`, kind: "film", status: "en cola", phase: "En cola", pct: Math.min(g.pct ?? 0, 60), activity: ["⏰ Se liberó el uso de Codex: retomando sin empezar de cero"], createdAt: Date.now(),
      req: { ...g.req, resume: true, codexResume: true, approved: true, revise: undefined }, continuedFrom: g.id, autoResumed: (g.autoResumed ?? 0) + 1 };
    if (n.autoResumed > 3) continue; // tras 3 reanudaciones seguidas, que decida la persona
    Object.assign(g, { retried: true, dismissed: true }); fs.writeFileSync(file, JSON.stringify(g, null, 1));
    startRun(n);
  }
}

function startRun(g) {
  const runFile = path.join(RUNS, `${g.id}.json`);
  fs.mkdirSync(RUNS, { recursive: true });
  fs.writeFileSync(runFile, JSON.stringify(g, null, 1));
  const log = fs.openSync(runFile.replace(/\.json$/, ".log"), "a");
  spawn(process.execPath, [path.join(ROOT, "generate.mjs"), runFile], { cwd: ROOT, detached: true, windowsHide: true, stdio: ["ignore", log, log] }).unref();
}

function projectPath(rel) {
  const p = path.resolve(ROOT, String(rel ?? ""));
  if (!p.startsWith(path.join(ROOT, "projects") + path.sep) || !fs.existsSync(path.join(p, "index.html"))) throw Object.assign(new Error("proyecto no encontrado"), { status: 404 });
  return p;
}

// Carpetas del cliente a usar, en el orden elegido en el asistente (sin orden: todas, por nombre).
function pickFolders(client, order) {
  const all = clientFolders(client).filter((f) => f.files.length);
  if (!Array.isArray(order) || !order.length) return all;
  return order.map((n) => all.find((f) => f.name === n)).filter(Boolean);
}

// Carpetas del cliente con sus archivos en orden (cualquier nombre, cualquier cantidad).
function clientFolders(project) {
  const dir = path.join(MEDIA, project);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith("."))
    .map((d) => ({ name: d.name, files: mediaFiles(project, d.name) }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
}

// ---------- música ----------

function trackNames() {
  if (!fs.existsSync(MUSIC)) return [];
  return fs.readdirSync(MUSIC).filter((f) => AUDIO_EXT.includes(path.extname(f).toLowerCase()))
    .map((f) => path.basename(f, path.extname(f))).sort();
}

function findTrack(id) {
  const file = fs.existsSync(MUSIC) && fs.readdirSync(MUSIC).find((f) => path.basename(f, path.extname(f)) === id && AUDIO_EXT.includes(path.extname(f).toLowerCase()));
  return file ? path.join(MUSIC, file) : null;
}

// Todo lo que se quita va a la papelera de macOS (recuperable), no se borra para siempre.
function toTrash(file) {
  const home = path.join(os.homedir(), ".Trash");
  const trash = fs.existsSync(home) ? home : path.join(OUTPUT, ".papelera");
  fs.mkdirSync(trash, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  let dest = path.join(trash, path.basename(file));
  if (fs.existsSync(dest)) dest = path.join(trash, `${stamp} ${path.basename(file)}`);
  try { fs.renameSync(file, dest); } catch { fs.cpSync(file, dest, { recursive: true }); fs.rmSync(file, { recursive: true, force: true }); }
  return trash.startsWith(path.join(os.homedir(), ".Trash")) ? "la papelera de macOS" : "output/.papelera";
}
// ¿Otro video de output/ (distinto de `except`) usa ese proyecto? Entonces no se puede borrar.
function projectShared(project, except) {
  const want = path.resolve(ROOT, project);
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith(".")) continue;
      const f = path.join(dir, e.name);
      if (e.isDirectory()) { if (walk(f)) return true; continue; }
      if (!e.name.endsWith(".json") || f === except || !fs.existsSync(f.replace(/\.json$/, ".mp4"))) continue;
      try { const m = JSON.parse(fs.readFileSync(f, "utf8")); if (m.project && path.resolve(ROOT, m.project) === want) return true; } catch {}
    }
    return false;
  };
  return fs.existsSync(OUTPUT) && walk(OUTPUT);
}
// Borra para siempre un video y todo lo que se creó para él. Nunca toca nada fuera de output/, projects/, films/, motion/_clips/ ni runs/.
function purgeVideo(file) {
  const side = file.replace(/\.mp4$/, ".json");
  let meta = {}; try { meta = JSON.parse(fs.readFileSync(side, "utf8")); } catch {}
  // Una copia (recortada, con voz…) puede llevar la ficha del original: su nombre y su proyecto son los de otro video.
  // Entonces solo se borra el archivo y su ficha; el proyecto y las generaciones siguen siendo del original.
  const own = !meta.name || meta.name === path.basename(file, ".mp4");
  const client = safeName(meta.client ?? path.basename(path.dirname(file)));
  const name = safeName(own ? meta.name ?? path.basename(file, ".mp4") : path.basename(file, ".mp4"));
  const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  // sus generaciones (runs/<id>.json) — si alguna sigue en marcha, no se borra nada
  const runs = [];
  for (const f of fs.existsSync(RUNS) ? fs.readdirSync(RUNS).filter((f) => f.endsWith(".json")) : []) {
    try {
      const g = JSON.parse(fs.readFileSync(path.join(RUNS, f), "utf8"));
      if (g.req?.client !== client || g.req?.name !== name) continue;
      if (["trabajando", "en cola"].includes(g.status) && g.pid && alive(g.pid)) return { busy: true };
      runs.push(path.join(RUNS, f), path.join(RUNS, f.replace(/\.json$/, ".log")));
    } catch {}
  }
  const inside = (p, base) => p.startsWith(base + path.sep);
  const targets = new Set([file, side, file.replace(/\.mp4$/, ".srt"), ...runs]);
  try { const st = fs.statSync(file); const rel = path.relative(OUTPUT, file).split(path.sep).join("/"); targets.add(path.join(OUTPUT, ".posters", `${createHash("sha1").update(`p2:${rel}:${st.mtimeMs}:${st.size}`).digest("hex").slice(0, 16)}.jpg`)); } catch {}
  let projects = 0;
  if (own && meta.project && !projectShared(meta.project, side)) {
    const dir = path.resolve(ROOT, meta.project);
    if ((inside(dir, path.join(ROOT, "projects")) || inside(dir, path.join(ROOT, "films"))) && fs.existsSync(dir)) { targets.add(dir); projects++; }
  }
  // videoclip con Lemo: la película base, su copia en .clipbase y el fondo animado
  if (own && meta.kind === "videoclip") {
    for (const p of [path.join(ROOT, "films", client, `clip-${name}`), path.join(OUTPUT, ".clipbase", client, `${name}.mp4`), path.join(ROOT, "motion", "_clips", `${client}-${name}`)])
      if (fs.existsSync(p)) { targets.add(p); projects++; }
  }
  let bytes = 0;
  for (const t of targets) {
    if (!fs.existsSync(t)) continue;
    bytes += fs.statSync(t).isDirectory() ? countFiles(t).bytes : fs.statSync(t).size;
    fs.rmSync(t, { recursive: true, force: true });
  }
  return { bytes, projects };
}
function countFiles(dir, re) {
  let n = 0, bytes = 0;
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith(".")) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (!re || re.test(e.name)) { n++; bytes += fs.statSync(p).size; } } };
  if (fs.existsSync(dir)) walk(dir);
  return { n, bytes };
}
const sameClient = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
function clientSongs(name) {
  return Object.entries(musicLibrary()).filter(([, v]) => sameClient(v.artist, name) || sameClient(v.generated?.for, name)).map(([id]) => id);
}
function clientBusy(name) {
  if (!fs.existsSync(RUNS)) return false;
  return fs.readdirSync(RUNS).filter((f) => f.endsWith(".json")).some((f) => {
    try { const g = JSON.parse(fs.readFileSync(path.join(RUNS, f), "utf8")); return ["trabajando", "en cola"].includes(g.status) && g.req?.client === name && (!g.pid || (() => { try { process.kill(g.pid, 0); return true; } catch { return false; } })()); } catch { return false; }
  });
}

// Canciones creadas con Eleven Music: su letra es la guardada aquí; buscarla en internet daría la de otra con el mismo título.
const isOriginal = (id) => musicLibrary()[id]?.source === "eleven-music";
function ownLyrics(id) {
  const f = isOriginal(id) && path.join(MUSIC, `${id}.letra.txt`);
  return f && fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null;
}

function musicLibrary() {
  const file = path.join(MUSIC, "library.json");
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
}

function saveLibrary(lib) {
  fs.writeFileSync(path.join(MUSIC, "library.json"), JSON.stringify(lib, null, 2) + "\n");
}

function listMusic() {
  const lib = musicLibrary();
  const names = trackNames();
  if (!names.length) return console.log("music/ está vacía: copia ahí tus pistas (.mp3, .m4a, .wav…).");
  for (const id of names) {
    const meta = lib[id] ?? {};
    const secs = probeDuration(findTrack(id));
    console.log(`${id.padEnd(24)} ${secs.toFixed(1).padStart(6)}s  hook=${meta.hook ?? 0}s  ${[meta.artist, meta.license].filter(Boolean).join(" · ")}`);
  }
}

// Recorta cada pista desde su hook a la duración del video, con fade y volumen normalizado,
// la deja en assets/ de la plantilla y sustituye el id de la pista por esa ruta en la fila.
function flagExperimental(job, outDir) {
  const lib = musicLibrary();
  const used = [...new Set(job.rows.map((r) => r.musicId).filter((id) => lib[id]?.experimental))];
  for (const r of job.rows) delete r.musicId;
  const note = path.join(outDir, "EXPERIMENTAL.txt");
  if (!used.length) return flags.only || fs.rmSync(note, { force: true });
  fs.writeFileSync(note, `Este lote usa música descargada con spotDL, sin licencia para publicar:\n${used.map((id) => `- ${id} (${lib[id].artist} — ${lib[id].title})`).join("\n")}\n`);
  console.warn(`\n⚠ Música experimental sin licencia (${used.join(", ")}): no publiques estos videos.\n`);
}

// Descarga con spotDL (busca la canción de Spotify en YouTube Music) a music/<artista-titulo>.m4a.
function fetch() {
  const query = flags._.join(" ");
  if (!query) fail("Uso: fetch <url de Spotify | \"artista - canción\"> [--hook <segundos>]");
  const tmp = path.join(MUSIC, "_incoming");
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  const r = spawnSync("spotdl", ["download", query, "--format", "m4a", "--output", path.join(tmp, "{artist}|||{title}.{output-ext}"), "--print-errors"], { stdio: "inherit" });
  if (r.error) fail("No encuentro spotdl. Instálalo con: uv tool install spotdl");

  const lib = musicLibrary();
  const added = [];
  for (const f of fs.readdirSync(tmp).filter((f) => AUDIO_EXT.includes(path.extname(f).toLowerCase()))) {
    const [artist, title] = path.basename(f, path.extname(f)).split("|||");
    const id = slug(`${artist}-${title}`);
    fs.renameSync(path.join(tmp, f), path.join(MUSIC, id + path.extname(f)));
    lib[id] = { ...lib[id], artist, title, hook: Number(flags.hook ?? lib[id]?.hook ?? 0), source: "spotdl", license: "ninguna — solo experimental", experimental: true };
    added.push(id);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  if (!added.length) fail("spotDL no descargó nada.");
  saveLibrary(lib);
  console.log(`\nAñadidas a music/: ${added.join(", ")}\nÚsalas en un job con "music": "<id>" y ajusta "hook" en music/library.json.`);
}

function slug(s) {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}

function prepareMusic(job) {
  const dir = templateDir(job.template);
  const duration = Number(readTemplate(job.template).duration);
  const lib = musicLibrary();
  const outDir = path.join(dir, "assets", "music", "_factory");

  for (const row of job.rows) {
    if (row.music === undefined) { delete row.musicStart; continue; }
    row.musicId = row.music;
    const start = row.musicStart ?? lib[row.music]?.hook ?? 0;
    const src = findTrack(row.music);
    const available = probeDuration(src) - start;
    if (available < duration) fail(`"${row.music}" solo tiene ${available.toFixed(1)}s desde el segundo ${start}; el video dura ${duration}s.`);

    const fadeOut = Math.min(1, duration / 4);
    const file = `${row.music}@${start}s-${duration}s.m4a`;
    const out = path.join(outDir, file);
    if (!fs.existsSync(out)) {
      fs.mkdirSync(outDir, { recursive: true });
      const r = spawnSync("ffmpeg", [
        "-loglevel", "error", "-y", "-ss", String(start), "-t", String(duration), "-i", src,
        "-af", `afade=t=in:d=0.05,afade=t=out:st=${duration - fadeOut}:d=${fadeOut},${LOUDNESS}`,
        "-vn", "-ar", "48000", "-ac", "2", "-c:a", "aac", "-b:a", "192k", "-f", "mp4", out + ".tmp",
      ], { stdio: "inherit" });
      if (r.status !== 0) { fs.rmSync(out + ".tmp", { force: true }); fail(`ffmpeg no pudo preparar "${row.music}".`); }
      fs.renameSync(out + ".tmp", out); // solo se cachea un archivo completo
    }
    console.log(`♪ ${row.name}: ${row.music} desde ${start}s`);
    row.music = `assets/music/_factory/${file}`;
    delete row.musicStart;
  }
}

const durCache = new Map();
function probeDuration(file) {
  const key = `${file}:${fs.existsSync(file) ? fs.statSync(file).mtimeMs : 0}`;
  if (durCache.has(key)) return durCache.get(key);
  const d = probeDuration0(file);
  if (d) durCache.set(key, d);
  return d;
}
function probeDuration0(file) {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" });
  return Number((r.stdout ?? "").trim()) || 0; // sin ffprobe: duración 0 en vez de tirar abajo la carga
}

// ---------- plantillas ----------

function templateNames() {
  return fs.readdirSync(TEMPLATES).filter((d) => fs.existsSync(path.join(TEMPLATES, d, "index.html"))).sort();
}

function templateDir(name) {
  const dir = path.join(TEMPLATES, name);
  if (!fs.existsSync(path.join(dir, "index.html")))
    fail(`No existe la plantilla "${name}". Disponibles: ${templateNames().join(", ")}`);
  return dir;
}

function readTemplate(name) {
  const html = fs.readFileSync(path.join(templateDir(name), "index.html"), "utf8");
  const varsAttr = html.match(/data-composition-variables='([^']*)'/);
  const attr = (a) => html.match(new RegExp(`id="root"[^>]*?${a}="([^"]+)"`, "s"))?.[1];
  return {
    vars: varsAttr ? JSON.parse(varsAttr[1]) : [],
    duration: attr("data-duration"),
    width: attr("data-width"),
    height: attr("data-height"),
  };
}

// ---------- utilidades ----------

function hf(args, cwd) {
  const r = spawnSync(NPX, [...NPX_ARGS, "--yes", `hyperframes@${HF_VERSION}`, ...args], { cwd, stdio: "inherit" });
  return r.status ?? 1;
}

function summarize(outDir) {
  const manifest = path.join(outDir, "manifest.json");
  if (!fs.existsSync(manifest)) return;
  const m = JSON.parse(fs.readFileSync(manifest, "utf8"));
  const rows = m.rows ?? [];
  const done = rows.filter((r) => r.status === "completed" || r.status === "succeeded");
  console.log(`\nFactory: ${done.length}/${rows.length} videos en ${path.relative(ROOT, outDir)}/`);
  for (const r of rows.filter((r) => !done.includes(r))) console.log(`  ✗ ${r.variables?.name ?? r.index}: ${r.error?.message ?? r.error ?? r.status}`);
}

function parseFlags(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) { out._.push(a); continue; }
    const key = a.slice(2);
    const next = argv[i + 1];
    out[key] = next && !next.startsWith("--") ? (i++, next) : true;
  }
  return out;
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}
