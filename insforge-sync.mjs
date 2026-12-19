// Sincroniza la FICHA de cada video terminado con la base de datos de InsForge (tabla public.videos).
// Solo datos (nombre, tipo, canción, estilo, duración, control de calidad, licencia de la voz…): NO sube los MP4, ni el guion, ni la letra,
// ni claves, ni rutas del equipo. La tabla es privada (RLS sin políticas): solo la clave de administrador del proyecto vinculado puede escribir.
// Se activa solo si el directorio está vinculado (`npx @insforge/cli link`, que crea .insforge/project.json) y no se apagó en Ajustes.
import { NPX, NPX_ARGS } from "./bin.mjs";
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import os from "node:os";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT = path.join(ROOT, "output");
const CONFIG = path.join(ROOT, "ai-config.json");

const isRecord = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function syncStatus() {
  const linked = fs.existsSync(path.join(ROOT, ".insforge", "project.json"));
  let enabled;
  try {
    const config = JSON.parse(fs.readFileSync(CONFIG, "utf8"));
    const sync = config?.sync === undefined ? {} : config.sync;
    enabled = isRecord(config) && isRecord(sync) && (sync.enabled === undefined || sync.enabled === true);
  } catch (e) {
    enabled = e.code === "ENOENT";
  }
  let project = null; try { const j = JSON.parse(fs.readFileSync(path.join(ROOT, ".insforge", "project.json"), "utf8")); project = { name: j.project_name ?? j.name ?? null, id: j.project_id ?? j.id ?? null }; } catch {}
  return { linked, enabled, active: linked && enabled, project };
}

// Literal SQL seguro: texto entre $fv$…$fv$ (sin esa marca dentro), números validados, nulos.
const lit = (v) => (v == null || v === "" ? "NULL" : typeof v === "number" ? (Number.isFinite(v) ? String(v) : "NULL") : typeof v === "boolean" ? String(v) : `$fv$${String(v).replaceAll("$fv$", "")}$fv$`);
const json = (o) => `$fv$${JSON.stringify(o ?? {}).replaceAll("$fv$", "")}$fv$::jsonb`;
const limpia = (o) => { // fuera rutas del equipo, guion, letras y datos de cuenta
  if (Array.isArray(o)) return o.map(limpia);
  if (o && typeof o === "object") return Object.fromEntries(Object.entries(o).filter(([k, v]) => !/^(script|customLyrics|official|lyrics|audioFile|beats|token|key|secret|password)$/i.test(k) && !(typeof v === "string" && /^\/(Users|home|private|var)\//.test(v))).map(([k, v]) => [k, limpia(v)]));
  return o;
};

function probe(file) {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height,avg_frame_rate", "-show_entries", "format=duration,size", "-of", "json", file], { encoding: "utf8" });
  try {
    const j = JSON.parse(r.stdout), v = (j.streams ?? []).find((s) => s.codec_type === "video") ?? {}, [a, b] = String(v.avg_frame_rate ?? "0/1").split("/").map(Number);
    return { duration: Number(j.format?.duration) || null, size: Number(j.format?.size) || null, width: v.width ?? null, height: v.height ?? null, fps: b ? Math.round((a / b) * 10) / 10 : null };
  } catch { return {}; }
}

/** La fila de un video de output/ (ruta relativa a output/). */
export function filaDe(rel) {
  const file = path.join(OUTPUT, rel), side = file.replace(/\.mp4$/, ".json");
  let m = {}; try { m = JSON.parse(fs.readFileSync(side, "utf8")); } catch {}
  const p = probe(file), parts = rel.split("/");
  const voz = String(m.voz ?? "").toLowerCase();
  const provider = m.vozProveedor ?? (/voicestudio|omnivoice/.test(voz) ? "voicestudio" : /supertonic/.test(voz) ? "supertonic" : /edge/.test(voz) ? "edge" : null);
  return {
    path: rel, name: path.basename(rel, ".mp4"), kind: m.kind ?? (parts[0] === "ia" ? "ia" : "plantilla"), client: m.client ?? (parts[0] === "ia" || parts[0] === "film" ? parts[1] : null),
    title: m.track?.title ?? m.title ?? null, artist: m.track?.artist ?? m.artist ?? null, track_id: m.track?.id ?? null,
    style: m.style ?? m.filmStyle ?? null, style_name: m.styleName ?? null, format: m.format ?? null, language: m.language ?? null, engine: m.engine ?? null, model: m.model ?? null,
    duration_s: p.duration != null ? Math.round(p.duration * 100) / 100 : null, width: p.width ?? null, height: p.height ?? null, fps: p.fps ?? null, size_bytes: p.size ?? null,
    voice_provider: provider, non_commercial: m.noComercial === true || provider === "voicestudio",
    lyrics_fidelity: Number.isFinite(m.fidelity) ? m.fidelity : null, official_lyrics: typeof m.officialLyrics === "boolean" ? m.officialLyrics : null,
    qa_ok: m.qa ? !!m.qa.ok : null, qa_warnings: m.qa ? (m.qa.checks?.length ?? m.qa.warnings ?? 0) : null, qa: m.qa ?? null, ficha: limpia(m),
    created_at: m.createdAt ? new Date(m.createdAt).toISOString() : new Date(fs.statSync(file).mtimeMs).toISOString(),
  };
}

export function sqlDe(r) {
  const cols = ["path", "name", "kind", "client", "title", "artist", "track_id", "style", "style_name", "format", "language", "engine", "model", "duration_s", "width", "height", "fps", "size_bytes", "voice_provider", "non_commercial", "lyrics_fidelity", "official_lyrics", "qa_ok", "qa_warnings", "created_at"];
  const vals = cols.map((c) => (c === "created_at" ? `${lit(r[c])}::timestamptz` : lit(r[c]))).concat([json(r.qa), json(r.ficha)]);
  const all = cols.concat(["qa", "ficha"]);
  return `INSERT INTO public.videos (${all.join(",")}) VALUES (${vals.join(",")}) ON CONFLICT (path) DO UPDATE SET ${all.filter((c) => c !== "path").map((c) => `${c}=EXCLUDED.${c}`).join(",")}, synced_at=now()`;
}

function cli(args, timeoutMs = 90000) {
  return new Promise((resolve) => {
    const p = spawn(NPX, [...NPX_ARGS, "-y", "@insforge/cli", ...args], { cwd: ROOT, windowsHide: true, env: { ...process.env, NO_COLOR: "1" } });
    let out = "", err = ""; const t = setTimeout(() => p.kill(), timeoutMs);
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => resolve({ ok: false, out, err: e.message }));
    p.on("close", (code) => { clearTimeout(t); resolve({ ok: code === 0, out, err }); });
  });
}

/** Sube la ficha de un video (ruta relativa a output/). Nunca lanza: devuelve { ok, error? }. */
export async function syncVideo(rel) {
  try {
    const st = syncStatus(); if (!st.active) return { ok: false, skipped: true, error: !st.linked ? "no vinculado" : "desactivado" };
    if (!fs.existsSync(path.join(OUTPUT, rel))) return { ok: false, error: "no existe el video" };
    const r = await cli(["db", "query", sqlDe(filaDe(rel))]);
    return r.ok ? { ok: true } : { ok: false, error: (r.err || r.out).split("\n").filter(Boolean).slice(-1)[0]?.slice(0, 200) ?? "falló" };
  } catch (e) { return { ok: false, error: String(e.message).slice(0, 200) }; }
}

/** Todos los videos que hay en output/ (menos .clipbase y la papelera). */
export function listaVideos() {
  const out = [];
  const walk = (d) => { for (const e of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) { if (e.name.startsWith(".")) continue; const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (e.name.endsWith(".mp4")) out.push(path.relative(OUTPUT, f).replaceAll(path.sep, "/")); } };
  walk(OUTPUT); return out;
}
export async function syncAll(onProgress) {
  const todos = listaVideos(), res = { total: todos.length, subidos: 0, fallos: [] };
  for (const rel of todos) { const r = await syncVideo(rel); if (r.ok) res.subidos++; else res.fallos.push(`${rel}: ${r.error}`); onProgress?.(res); }
  return res;
}

// ===================== Tablas del estudio: trabajos, uso de IA, música, TikTok y publicaciones =====================
const STATE = path.join(ROOT, ".insforge", "sync-state.json");
const readState = () => { try { return JSON.parse(fs.readFileSync(STATE, "utf8")); } catch { return {}; } };
const writeState = (s) => { try { fs.mkdirSync(path.dirname(STATE), { recursive: true }); fs.writeFileSync(STATE, JSON.stringify(s)); } catch {} };
const iso = (ms) => (ms ? new Date(ms).toISOString() : null);
const num = (v) => { const n = Number(String(v ?? "").replace(/[%\s,]/g, "")); return Number.isFinite(n) && v !== "" && v != null ? n : null; };
const CAST = { timestamptz: (v) => `${lit(v)}::timestamptz`, date: (v) => `${lit(v)}::date`, jsonb: (v) => json(v), textarr: (v) => (Array.isArray(v) && v.length ? `ARRAY[${v.map(lit).join(",")}]::text[]` : "'{}'::text[]") };

/** INSERT multi-fila con ON CONFLICT. cols: [[nombre, tipo?]]. */
function upsertSQL(table, cols, rows, conflict, update = true) {
  const names = cols.map((c) => c[0]);
  const vals = rows.map((r) => `(${cols.map(([n, t]) => (t ? CAST[t](r[n]) : lit(r[n]))).join(",")})`).join(",");
  const set = update ? `DO UPDATE SET ${names.filter((n) => !conflict.includes(n)).map((n) => `${n}=EXCLUDED.${n}`).join(",")}` : "DO NOTHING";
  return `INSERT INTO public.${table} (${names.join(",")}) VALUES ${vals} ON CONFLICT (${conflict.join(",")}) ${set}`;
}
async function subir(table, cols, rows, conflict, update = true) {
  const st = syncStatus(); if (!st.active) return { ok: false, skipped: true, error: !st.linked ? "no vinculado" : "desactivado" };
  if (!rows.length) return { ok: true, n: 0 };
  for (let i = 0; i < rows.length; i += 150) { // por tandas
    const r = await cli(["db", "query", upsertSQL(table, cols, rows.slice(i, i + 150), conflict, update)]);
    if (!r.ok) return { ok: false, error: (r.err || r.out).split("\n").filter(Boolean).slice(-1)[0]?.slice(0, 200) ?? "falló" };
  }
  return { ok: true, n: rows.length };
}

// ---- trabajos
const REQ_OK = ["format", "style", "filmStyle", "filmStyleName", "language", "show", "engine", "duration", "seconds", "vertical", "effort", "voice", "mute", "song", "quality", "model", "kind"];
export function trabajoRow(g) {
  const r = g.req ?? {};
  return {
    id: g.id, kind: g.kind ?? null, status: g.status ?? null, client: r.client ?? null, name: r.name ?? null, created_at: iso(g.createdAt), finished_at: iso(g.finishedAt),
    duration_s: g.createdAt && g.finishedAt ? Math.round((g.finishedAt - g.createdAt) / 100) / 10 : null, phase: g.phase ?? null, error: g.error ? String(g.error).slice(0, 400) : null,
    model: r.model ?? null, engine: r.engine ?? null, style: r.style ?? r.filmStyle ?? null, media_s: num(r.duration ?? r.seconds), cost_usd: num(g.costUsd ?? g.cost),
    resumen: limpia({ ...Object.fromEntries(REQ_OK.filter((k) => r[k] != null).map((k) => [k, r[k]])), summary: typeof g.summary === "string" ? g.summary.slice(0, 300) : undefined, fidelity: g.fidelity, qa: g.qa, sync: g.sync }),
  };
}
const TRABAJOS_COLS = [["id"], ["kind"], ["status"], ["client"], ["name"], ["created_at", "timestamptz"], ["finished_at", "timestamptz"], ["duration_s"], ["phase"], ["error"], ["model"], ["engine"], ["style"], ["media_s"], ["cost_usd"], ["resumen", "jsonb"]];
export const syncTrabajos = (gs) => subir("trabajos", TRABAJOS_COLS, gs.map(trabajoRow), ["id"]);

// ---- uso de IA (desde la última vez)
const USO_COLS = [["t", "timestamptz"], ["provider"], ["tipo"], ["job"], ["model"], ["ms"], ["usd"], ["tokens"], ["ok"]];
export async function syncUsoIA() {
  const last = readState().usoT ?? 0, file = path.join(ROOT, "ai-uso.jsonl");
  let log = "";
  try { log = fs.readFileSync(file, "utf8"); } catch (e) {
    if (e.code !== "ENOENT") return { ok: false, error: "No se pudo leer ai-uso.jsonl" };
  }
  const rows = [];
  for (const [i, line] of log.split("\n").entries()) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch {
      return { ok: false, error: `JSON inválido en ai-uso.jsonl, línea ${i + 1}` };
    }
    if (!Number.isFinite(row?.t) || Number.isNaN(new Date(row.t).getTime())) {
      return { ok: false, error: `Fecha inválida en ai-uso.jsonl, línea ${i + 1}` };
    }
    rows.push(row);
  }
  const nuevas = rows.filter((x) => x.t > last).map((x) => ({ t: iso(x.t), provider: x.provider, tipo: x.tipo, job: path.basename(String(x.job ?? "")) || "-", model: x.model ?? null, ms: x.ms ?? null, usd: num(x.usd), tokens: num(x.tokens), ok: x.ok ?? null }));
  const r = await subir("uso_ia", USO_COLS, nuevas, ["t", "provider", "tipo", "job"], false);
  if (r.ok && nuevas.length) writeState({ ...readState(), usoT: Math.max(...rows.map((x) => x.t)) });
  return r;
}

// ---- música
const MUSICA_COLS = [["track_id"], ["artist"], ["title"], ["hook_s"], ["source"], ["license"], ["experimental"], ["ficha", "jsonb"]];
export function syncMusica() {
  let lib = {}; try { lib = JSON.parse(fs.readFileSync(path.join(ROOT, "music", "library.json"), "utf8")); } catch {}
  const rows = Object.entries(lib).map(([id, m]) => ({ track_id: id, artist: m.artist ?? null, title: m.title ?? null, hook_s: num(m.hook), source: m.source ?? null, license: m.license ?? null, experimental: !!m.experimental, ficha: limpia(m) }));
  return subir("musica", MUSICA_COLS, rows, ["track_id"]);
}

// ---- publicaciones
const PUB_COLS = [["video_name"], ["video_path"], ["platform"], ["published_at", "timestamptz"], ["url"], ["caption"], ["hashtags", "textarr"], ["source"], ["notes"]];
export function registrarPublicacion(p) {
  const pub = { video_name: String(p.video_name ?? "").slice(0, 200), video_path: p.video_path ?? null, platform: String(p.platform || "tiktok").toLowerCase(), published_at: p.published_at ? new Date(p.published_at).toISOString() : new Date().toISOString(),
    url: p.url ?? null, caption: p.caption ? String(p.caption).slice(0, 2200) : null, hashtags: (p.hashtags ?? []).map((h) => String(h).slice(0, 60)).slice(0, 30), source: p.source ?? "manual", notes: p.notes ?? null };
  if (!pub.video_name) return Promise.resolve({ ok: false, error: "falta el nombre del video" });
  return subir("publicaciones", PUB_COLS, [pub], ["video_name", "platform", "published_at"]);
}

// ---- TikTok: leer .xlsx / .csv / .zip y subir
const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12, january: 1, february: 2, march: 3, april: 4, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
const dec = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
function leerXlsx(file) {
  const z = (p) => spawnSync("tar", ["-xOf", file, p], { encoding: "utf8", maxBuffer: 1 << 27 }).stdout || "";
  const ss = [...z("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => dec([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => x[1]).join("")));
  const rows = [];
  for (const r of z("xl/worksheets/sheet1.xml").matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row = [];
    for (const c of r[1].matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /r="([A-Z]+)\d+"/.exec(c[1])?.[1] ?? "A", t = /t="(\w+)"/.exec(c[1])?.[1], v = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? "")?.[1], is = /<t[^>]*>([\s\S]*?)<\/t>/.exec(c[2] ?? "")?.[1];
      let col = 0; for (const ch of ref) col = col * 26 + ch.charCodeAt(0) - 64;
      row[col - 1] = t === "s" ? ss[Number(v)] : t === "inlineStr" ? dec(is ?? "") : v != null ? dec(v) : null;
    }
    rows.push(row);
  }
  return rows;
}
function leerCsv(text) {
  const rows = []; let row = [], cur = "", q = false; const sep = (text.split("\n")[0].match(/;/g) ?? []).length > (text.split("\n")[0].match(/,/g) ?? []).length ? ";" : ",";
  for (let i = 0; i < text.length; i++) { const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === sep) { row.push(cur); cur = ""; } else if (ch === "\n") { row.push(cur.replace(/\r$/, "")); rows.push(row); row = []; cur = ""; } else cur += ch; }
  if (cur || row.length) { row.push(cur); rows.push(row); } return rows;
}
/** Un archivo de TikTok Studio (bytes) → filas de tabla. Acepta .xlsx, .csv y .zip que contenga uno de ellos. */
export function leerTabla(buf, nombre = "") {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tt-"));
  try {
    let f = path.join(dir, path.basename(nombre) || "datos"); fs.writeFileSync(f, buf);
    if (/\.zip$/i.test(f)) { const x = path.join(dir, "x"); fs.mkdirSync(x); spawnSync("tar", ["-xf", f, "-C", x]); const hallados = fs.readdirSync(x, { recursive: true }).map((r) => path.join(x, String(r))).filter((p) => /\.(xlsx|csv)$/i.test(p) && fs.statSync(p).isFile()); if (!hallados.length) throw new Error("el zip no trae .xlsx ni .csv"); f = hallados[0]; }
    return /\.xlsx$/i.test(f) ? leerXlsx(f) : leerCsv(fs.readFileSync(f, "utf8").replace(/^﻿/, ""));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
function fechaDia(txt, anio) {
  const t = norm(txt); let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /(\d{1,2})\s*(?:de)?\s*([a-z]+)(?:\s*(?:de)?\s*(\d{4}))?/.exec(t); if (!m || !MESES[m[2]]) return null;
  return `${m[3] ?? anio}-${String(MESES[m[2]]).padStart(2, "0")}-${String(m[1]).padStart(2, "0")}`;
}
/** Clasifica y sube: «Overview» diario o «Content» por video. → { tipo, filas } */
// A qué video de la fábrica corresponde un título de TikTok (su pie): el nombre del video cuyas palabras (≥ 4 letras)
// aparecen más en el título, o cuyo pie escrito por la fábrica coincide. null si no hay un candidato claro.
const PALABRAS_VACIAS = new Set(["para", "como", "pero", "cuando", "donde", "este", "esta", "todo", "with", "from", "that", "this", "audio", "mejorado", "edge"]);
export function videoDeTitulo(title) {
  const t = norm(title), tw = new Set(t.split(/[^a-z0-9]+/).filter((w) => w.length >= 4));
  let best = null, bestScore = 0;
  for (const rel of listaVideos()) {
    const name = path.basename(rel, ".mp4");
    let side = {}; try { side = JSON.parse(fs.readFileSync(path.join(OUTPUT, rel.replace(/\.mp4$/, ".json")), "utf8")); } catch {}
    if ((side.caption?.options ?? []).some((o) => o.caption && t.includes(norm(o.caption).slice(0, 40)))) return name;
    const nw = name.split("-").filter((w) => w.length >= 4 && !PALABRAS_VACIAS.has(w));
    if (!nw.length) continue;
    const hit = nw.filter((w) => tw.has(w)).length, score = hit / nw.length + hit * 0.01;
    if (hit >= Math.min(2, nw.length) && score > bestScore) { best = name.replace(/-(audio-mejorado|voz-edge)$/, ""); bestScore = score; }
  }
  return best;
}

export async function importarTikTok(buf, nombre = "", anio = new Date().getFullYear()) {
  const t = leerTabla(buf, nombre).filter((r) => r.some((x) => x != null && x !== ""));
  if (t.length < 2) return { ok: false, error: "el archivo no tiene filas" };
  const head = t[0].map(norm), has = (re) => head.findIndex((h) => re.test(h));
  const yA = /(\d{4})-\d{2}-\d{2}/.exec(nombre)?.[1] ?? anio;
  const iFecha = has(/^(date|fecha|dia)$/);
  if (iFecha >= 0 && has(/video views|visualizaciones de video|views/) >= 0 && has(/title|titulo|video link|post/) < 0) {
    const g = (re) => has(re), cV = g(/video views|visualizaciones de video|^views/), cP = g(/profile views|visitas al perfil/), cL = g(/^likes|me gusta/), cC = g(/comments|comentarios/), cS = g(/shares|compartid/);
    const rows = t.slice(1).map((r) => ({ day: fechaDia(r[iFecha], yA), video_views: num(r[cV]) ?? 0, profile_views: num(r[cP]) ?? 0, likes: num(r[cL]) ?? 0, comments: num(r[cC]) ?? 0, shares: num(r[cS]) ?? 0 })).filter((r) => r.day);
    const res = await subir("tiktok_dia", [["day", "date"], ["video_views"], ["profile_views"], ["likes"], ["comments"], ["shares"]], rows, ["day"]);
    return { ...res, tipo: "diario", filas: rows.length };
  }
  const iT = has(/title|titulo|descripcion|caption|video/);
  if (iT < 0) return { ok: false, error: `no reconozco las columnas: ${t[0].join(", ").slice(0, 160)}` };
  const col = (re) => has(re);
  const c = { time: col(/post time|fecha de publicacion|published|hora|date posted|fecha/), v: col(/total views|visualizaciones totales|^views|reproducciones/), l: col(/total likes|^likes|me gusta/), cm: col(/total comments|comentarios/), s: col(/total shares|compartid/), sv: col(/total saves|favorites|guardad|favoritos/), aw: col(/average (time )?watched|average watch|tiempo medio|promedio de reproduccion/), cp: col(/watched full video|completion|vio el video completo|finalizacion|ver completo/), nf: col(/new followers|nuevos seguidores/) };
  const rows = t.slice(1).map((r) => { const d = c.time >= 0 ? new Date(String(r[c.time]).replace(/(\d{1,2})\/(\d{1,2})\/(\d{4})/, "$3-$2-$1")) : null;
    return { title: String(r[iT] ?? "").slice(0, 300), posted_at: d && !isNaN(d) ? d.toISOString() : null, views: num(r[c.v]), likes: num(r[c.l]), comments: num(r[c.cm]), shares: num(r[c.s]), saves: num(r[c.sv]), avg_watch_s: num(r[c.aw]), completion_pct: num(r[c.cp]), new_followers: num(r[c.nf]), raw: Object.fromEntries(t[0].map((h, i) => [h, r[i]]).filter(([, v]) => v != null && v !== "")) }; }).filter((r) => r.title);
  for (const r of rows) r.video_name = videoDeTitulo(r.title);
  const res = await subir("tiktok_video", [["title"], ["posted_at", "timestamptz"], ["views"], ["likes"], ["comments"], ["shares"], ["saves"], ["avg_watch_s"], ["completion_pct"], ["new_followers"], ["raw", "jsonb"], ["video_name"]], rows, ["title", "posted_at"]);
  return { ...res, tipo: "por video", filas: rows.length };
}

/** Al terminar un trabajo: su fila, el uso de IA nuevo y la música (todo en segundo plano, nunca falla el trabajo). */
export async function syncRun(g) { const a = await syncTrabajos([g]); const b = await syncUsoIA(); return { trabajo: a.ok, uso: b.ok }; }

/** Todo lo que se puede subir de una vez: fichas de video, trabajos, uso de IA y música. */
export async function syncTodo() {
  const res = { videos: await syncAll(), musica: await syncMusica(), uso: await syncUsoIA() };
  const runs = (fs.existsSync(path.join(ROOT, "runs")) ? fs.readdirSync(path.join(ROOT, "runs")) : []).filter((f) => f.endsWith(".json")).map((f) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, "runs", f), "utf8")); } catch { return null; } }).filter((g) => g?.id);
  res.trabajos = await syncTrabajos(runs);
  return res;
}
