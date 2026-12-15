// Análisis técnico de cada video terminado → InsForge (tabla public.video_tecnica + fotogramas en el bucket privado «fotogramas»).
// Junta lo que DECIDIÓ la dirección (arco, gancho, final, planos, movimientos, reparto) con lo que se MIDE en el archivo
// (cortes por minuto, primer corte, cobertura de voz, huecos, brillo, saturación, colores) y lo que COSTÓ (tokens, revisión).
// Cruzado con las estadísticas de TikTok (vista public.analisis_videos) dice qué técnica funciona con el público.
// Sin guion completo, sin letras, sin rutas del equipo.
import { NPX, NPX_ARGS } from "./bin.mjs";
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { syncStatus } from "./insforge-sync.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT = path.join(ROOT, "output");
const ff = (args) => spawnSync("ffmpeg", ["-hide_banner", "-nostats", ...args], { encoding: "utf8", maxBuffer: 1 << 28 });
const dur = (f) => Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], { encoding: "utf8" }).stdout) || 0;
const r2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return null; } };

// ---------- medidas del archivo ----------
export function cuts(file) {
  // Cambios de plano: miniaturas cada 0,25 s y picos de diferencia (más de 4 veces la mediana). El detector «scene» de
  // ffmpeg no ve los cortes entre escenas que comparten fondo y paleta, ni las transiciones de medio segundo.
  const W = 18, H = 32, N = W * H * 3;
  const b = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-an", "-vf", `fps=4,scale=${W}:${H}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 }).stdout;
  if (!b?.length) return [];
  const d = []; for (let i = N; i + N <= b.length; i += N) { let s = 0; for (let j = 0; j < N; j++) s += Math.abs(b[i + j] - b[i - N + j]); d.push(s / N); }
  const med = [...d].sort((x, y) => x - y)[Math.floor(d.length / 2)] ?? 0;
  const out = []; let last = -9;
  d.forEach((x, i) => { if (x > Math.max(6, 4 * med) && i - last > 3) { out.push((i + 1) / 4); last = i; } });
  return out;
}
export function looks(file) {
  // brillo/saturación/contraste: medias de signalstats a 1 fps; contraste = desviación de YAVG entre muestras + YHIGH-YLOW medio
  const e = ff(["-i", file, "-an", "-vf", "fps=1,scale=270:-2,signalstats,metadata=print", "-f", "null", "-"]).stderr ?? "";
  const pick = (k) => [...e.matchAll(new RegExp(`lavfi\\.signalstats\\.${k}=([\\d.]+)`, "g"))].map((m) => +m[1]);
  const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
  const hi = pick("YHIGH"), lo = pick("YLOW");
  return { brillo: r2(avg(pick("YAVG"))), saturacion: r2(avg(pick("SATAVG"))), contraste: r2(avg(hi.map((h, i) => h - (lo[i] ?? 0)))) };
}
function colors(file) {
  // 5 colores dominantes: muestras pequeñas → cubos de 32 niveles por canal → los más frecuentes
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-an", "-vf", "fps=0.5,scale=24:42", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 });
  const b = r.stdout; if (!b?.length) return [];
  const count = new Map();
  for (let i = 0; i + 2 < b.length; i += 3) { const k = ((b[i] >> 5) << 6) | ((b[i + 1] >> 5) << 3) | (b[i + 2] >> 5); count.set(k, (count.get(k) ?? 0) + 1); }
  const hex = (k) => "#" + [k >> 6, (k >> 3) & 7, k & 7].map((v) => (v * 32 + 16).toString(16).padStart(2, "0")).join("");
  return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => hex(k));
}
function srtStats(srt, total) {
  if (!srt || !fs.existsSync(srt)) return {};
  const t = (s) => { const m = s.match(/(\d+):(\d+):(\d+)[,.](\d+)/); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000 : 0; };
  const cues = fs.readFileSync(srt, "utf8").split(/\r?\n\r?\n/).map((b) => { const l = b.trim().split(/\r?\n/); const ti = l.findIndex((x) => x.includes("-->")); if (ti < 0) return null; const [a, z] = l[ti].split("-->"); return { a: t(a), z: t(z), text: l.slice(ti + 1).join(" ").trim() }; }).filter(Boolean);
  if (!cues.length) return {};
  let covered = 0, end = 0; for (const c of cues.sort((x, y) => x.a - y.a)) { const a = Math.max(c.a, end); if (c.z > a) covered += c.z - a; end = Math.max(end, c.z); }
  const words = cues.reduce((n, c) => n + c.text.split(/\s+/).filter(Boolean).length, 0);
  return { voz_cobertura_pct: r2(100 * covered / total), palabras_min: r2(words / (total / 60)), hook_text: cues[0].text.slice(0, 160) };
}
export function gaps(file, total) {
  const run = (vf, af) => ff(["-i", file, ...(vf ? ["-vf", vf, "-an"] : ["-af", af, "-vn"]), "-f", "null", "-"]).stderr ?? "";
  const n = (txt, a) => [...txt.matchAll(new RegExp(`${a}: ([\\d.]+)`, "g"))].filter((m) => +m[1] < total - 3).length;
  return n(run("scale=270:-2,freezedetect=n=0.002:d=1.8"), "freeze_start") + n(run(null, "silencedetect=n=-38dB:d=2.2"), "silence_start");
}

// ---------- lo que decidió la dirección y lo que costó ----------
function direction(project) {
  const d = readJson(path.join(project, "direccion.json"));
  if (!d) return {};
  const sc = d.scenes ?? [];
  const tally = (k) => sc.reduce((o, x) => (x[k] ? ((o[x[k]] = (o[x[k]] ?? 0) + 1), o) : o), {});
  return {
    arc: d.arc ?? null, hook_type: d.hookType ?? null, ending_type: d.endingType ?? null, logline: String(d.logline ?? "").slice(0, 240) || null,
    n_escenas: sc.length || null, escena_media_s: sc.length ? r2(sc.reduce((s, x) => s + (x.end - x.start), 0) / sc.length) : null,
    planos: tally("size"), movimientos: tally("move"), reparto_n: Array.isArray(d.cast) ? d.cast.length : null,
    paleta: (d.look?.palette ?? []).map((p) => (String(p).match(/#[0-9a-f]{6}/i) ?? [String(p).slice(0, 30)])[0]).slice(0, 5),
  };
}
function review(project) {
  const r = readJson(path.join(project, "REVISION.json"));
  if (!r) return {};
  const tipos = {}; for (const i of r.issues ?? []) { const k = (String(i).match(/^([A-ZÁÉÍÓÚ]+) ·/) ?? [, "otros"])[1]; tipos[k] = (tipos[k] ?? 0) + 1; }
  return { revision_score: Number.isFinite(r.score) ? r.score : null, revision_issues: (r.issues ?? []).length, issues_tipos: tipos };
}
function spend(project) {
  let tokens = 0, usd = 0;
  try { for (const l of fs.readFileSync(path.join(ROOT, "ai-uso.jsonl"), "utf8").split("\n")) { if (!l.includes(project)) continue; const j = JSON.parse(l); if (j.job !== project) continue; tokens += j.tokens ?? 0; usd += j.usd ?? 0; } } catch {}
  return { tokens_codex: tokens || null, usd_claude: usd ? r2(usd) : null };
}

// ---------- fotogramas: gancho, uno por escena (máx. 8), cierre y hoja de contacto ----------
function frames(file, total, dir, scenes) {
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const marks = [{ t: 0.5, etiqueta: "gancho" }];
  const sc = (scenes ?? []).filter((x) => x.end > x.start);
  if (sc.length) { const step = Math.max(1, Math.ceil(sc.length / 8)); sc.filter((_, i) => i % step === 0).slice(0, 8).forEach((x, i) => marks.push({ t: (x.start + x.end) / 2, etiqueta: `escena ${sc.indexOf(x) + 1}` })); }
  else for (let i = 1; i <= 6; i++) marks.push({ t: total * i / 7, etiqueta: `${Math.round(total * i / 7)} s` });
  marks.push({ t: Math.max(0, total - 0.5), etiqueta: "cierre" });
  const out = [];
  for (const [i, m] of marks.entries()) {
    const f = path.join(dir, `f${String(i).padStart(2, "0")}.jpg`);
    spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(Math.min(m.t, total - 0.1)), "-i", file, "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "5", f]);
    if (fs.existsSync(f)) out.push({ ...m, t: r2(m.t), file: f });
  }
  const sheet = path.join(dir, "hoja.jpg");
  spawnSync("ffmpeg", ["-v", "error", "-y", "-i", file, "-vf", `fps=${(16 / total).toFixed(4)},scale=216:-2,tile=8x2`, "-frames:v", "1", "-q:v", "5", sheet]);
  return { out, sheet: fs.existsSync(sheet) ? sheet : null };
}

function cli(args, timeoutMs = 120000) {
  return new Promise((resolve) => {
    const p = spawn(NPX, [...NPX_ARGS, "-y", "@insforge/cli", ...args], { cwd: ROOT, windowsHide: true, env: { ...process.env, NO_COLOR: "1" } });
    let out = "", err = ""; const t = setTimeout(() => p.kill(), timeoutMs);
    p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
    p.on("error", (e) => resolve({ ok: false, out, err: e.message }));
    p.on("close", (code) => { clearTimeout(t); resolve({ ok: code === 0, out, err }); });
  });
}
async function upload(file, key) {
  const r = await cli(["storage", "upload", file, "--bucket", "fotogramas", "--key", key, "--json"]);
  if (!r.ok) return null;
  let url = null; try { const j = JSON.parse(r.out.slice(r.out.indexOf("{"))); url = j.url ?? j.data?.url ?? null; } catch {}
  return { key, url };
}

const lit = (v) => (v == null || v === "" ? "NULL" : typeof v === "number" ? (Number.isFinite(v) ? String(v) : "NULL") : typeof v === "boolean" ? String(v) : `$fv$${String(v).replaceAll("$fv$", "")}$fv$`);
const jlit = (o, d = {}) => `$fv$${JSON.stringify(o ?? d).replaceAll("$fv$", "")}$fv$::jsonb`;
const alit = (a) => `ARRAY[${(a ?? []).map(lit).join(",")}]::text[]`;

/** Mide un video de output/ (ruta relativa) → fila de video_tecnica (sin subir nada). */
export function analizar(rel, { conFotogramas = true } = {}) {
  const file = path.join(OUTPUT, rel), side = readJson(file.replace(/\.mp4$/, ".json")) ?? {};
  const total = dur(file); if (!total) throw new Error("no se pudo leer el video");
  const project = side.project ? path.join(ROOT, side.project) : null;
  const dir = project ? direction(project) : {};
  const c = cuts(file);
  const srt = fs.existsSync(file.replace(/\.mp4$/, ".srt")) ? file.replace(/\.mp4$/, ".srt") : null;
  const row = {
    name: path.basename(rel, ".mp4"), path: rel, kind: side.kind ?? null, client: side.client ?? null, style: side.style ?? side.filmStyle ?? null, engine: side.engine ?? (side.kind === "pelicula" ? "lemo" : null),
    ...dir,
    pintado: project ? fs.existsSync(path.join(project, "assets", "pintado")) : null,
    duracion_s: r2(total), cortes_min: r2(c.length / (total / 60)), primer_corte_s: c.length ? r2(c[0]) : null,
    ...srtStats(srt, total), huecos: gaps(file, total), ...looks(file), colores: colors(file),
    ...(project ? review(project) : {}), ...(project ? spend(project) : {}),
    pie: side.caption?.options ?? [],
    created_at: new Date(side.createdAt ?? fs.statSync(file).mtimeMs).toISOString(),
  };
  if (conFotogramas) row._frames = frames(file, total, path.join(ROOT, ".insforge", "fotogramas", row.name), readJson(project ? path.join(project, "direccion.json") : "")?.scenes);
  return row;
}

/** Mide y sube un video. Nunca lanza: → { ok, error?, row? } */
export async function syncTecnica(rel) {
  try {
    const st = syncStatus(); if (!st.active) return { ok: false, skipped: true, error: !st.linked ? "no vinculado" : "desactivado" };
    const row = analizar(rel);
    const fr = row._frames; delete row._frames;
    row.fotogramas = [];
    for (const f of fr?.out ?? []) { const u = await upload(f.file, `${row.name}/${path.basename(f.file)}`); if (u) row.fotogramas.push({ t: f.t, etiqueta: f.etiqueta, ...u }); }
    if (fr?.sheet) { const u = await upload(fr.sheet, `${row.name}/hoja.jpg`); if (u) { row.hoja_key = u.key; row.hoja_url = u.url; } }
    const cols = ["name", "path", "kind", "client", "style", "engine", "arc", "hook_type", "ending_type", "hook_text", "logline", "n_escenas", "escena_media_s", "reparto_n", "pintado",
      "duracion_s", "cortes_min", "primer_corte_s", "voz_cobertura_pct", "palabras_min", "huecos", "brillo", "saturacion", "contraste", "revision_score", "revision_issues", "tokens_codex", "usd_claude", "hoja_key", "hoja_url"];
    const vals = cols.map((k) => lit(row[k]))
      .concat([jlit(row.planos), jlit(row.movimientos), jlit(row.issues_tipos), jlit(row.pie, []), jlit(row.fotogramas, []), alit(row.paleta), alit(row.colores), `${lit(row.created_at)}::timestamptz`]);
    const all = cols.concat(["planos", "movimientos", "issues_tipos", "pie", "fotogramas", "paleta", "colores", "created_at"]);
    const sql = `INSERT INTO public.video_tecnica (${all.join(",")}) VALUES (${vals.join(",")}) ON CONFLICT (name) DO UPDATE SET ${all.filter((c) => c !== "name").map((c) => `${c}=EXCLUDED.${c}`).join(",")}, synced_at=now()`;
    const r = await cli(["db", "query", sql]);
    return r.ok ? { ok: true, row } : { ok: false, error: (r.err || r.out).split("\n").filter(Boolean).slice(-1)[0]?.slice(0, 200) ?? "falló" };
  } catch (e) { return { ok: false, error: String(e.message).slice(0, 200) }; }
}
