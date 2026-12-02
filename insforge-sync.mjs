// Sincroniza la FICHA de cada video terminado con la base de datos de InsForge (tabla public.videos).
// Solo datos (nombre, tipo, canción, estilo, duración, control de calidad, licencia de la voz…): NO sube los MP4, ni el guion, ni la letra,
// ni claves, ni rutas del equipo. La tabla es privada (RLS sin políticas): solo la clave de administrador del proyecto vinculado puede escribir.
// Se activa solo si el directorio está vinculado (`npx @insforge/cli link`, que crea .insforge/project.json) y no se apagó en Ajustes.
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT = path.join(ROOT, "output");
const CONFIG = path.join(ROOT, "ai-config.json");

export function syncStatus() {
  const linked = fs.existsSync(path.join(ROOT, ".insforge", "project.json"));
  let enabled = true; try { enabled = JSON.parse(fs.readFileSync(CONFIG, "utf8")).sync?.enabled !== false; } catch {}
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
    const p = spawn("npx", ["-y", "@insforge/cli", ...args], { cwd: ROOT, env: { ...process.env, NO_COLOR: "1" } });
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
