// Estado de la app: qué funciona, qué se usa de verdad y qué es decorativo.
// Todo se calcula de lo que hay en disco (runs/, output/, ai-uso.jsonl, tests/); nada se guarda.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const p = (...a) => path.join(ROOT, ...a);
const ls = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };

// Archivos .mp4 (recursivo, con tope) y fecha del más reciente.
function mp4s(dir, depth = 3) {
  let n = 0, last = 0;
  const walk = (d, k) => {
    for (const f of ls(d)) {
      const full = path.join(d, f);
      let st; try { st = fs.statSync(full); } catch { continue; }
      if (st.isDirectory()) { if (k > 0 && f !== "node_modules" && f !== "frames") walk(full, k - 1); }
      else if (f.endsWith(".mp4")) { n++; last = Math.max(last, st.mtimeMs); }
    }
  };
  walk(dir, depth);
  return { n, last };
}

function runsPorTipo() {
  const out = {};
  for (const f of ls(p("runs")).filter((x) => x.endsWith(".json"))) {
    let g; try { g = JSON.parse(fs.readFileSync(p("runs", f), "utf8")); } catch { continue; }
    const k = g.kind ?? "otro";
    const o = (out[k] ??= { total: 0, listo: 0, fallo: 0, pendiente: 0, last: 0 });
    o.total++;
    if (g.status === "listo") o.listo++;
    else if (g.status === "falló") o.fallo++;
    else o.pendiente++;
    o.last = Math.max(o.last, g.finishedAt ?? g.createdAt ?? 0);
  }
  return out;
}

function usoIA() {
  const rows = [];
  try { for (const l of fs.readFileSync(p("ai-uso.jsonl"), "utf8").split("\n")) if (l.trim()) { try { rows.push(JSON.parse(l)); } catch {} } } catch {}
  const hoy = new Date().toDateString();
  const por = {};
  for (const r of rows) { const k = r.provider ?? "?"; (por[k] ??= { llamadas: 0, fallos: 0, usd: 0 }); por[k].llamadas++; if (!r.ok) por[k].fallos++; por[k].usd += r.usd ?? 0; }
  return { total: rows.length, hoy: rows.filter((r) => new Date(r.t).toDateString() === hoy).length, porProveedor: por };
}

// Catálogo: rol = clave | util | curiosidad. «uso» sale de lo medido; «archivo» es la prueba de que el código existe.
// El rol es un juicio editorial (ver README): se cambia aquí.
const CATALOGO = [
  { id: "reel", nombre: "Reel con subtítulos", rol: "clave", archivo: "clip.mjs", run: "clip", nota: "Producto 1 del README" },
  { id: "film", nombre: "Película por guion", rol: "clave", archivo: "film.mjs", run: "film", dir: "output/film" },
  { id: "lyrics", nombre: "Videoclip con letra", rol: "clave", archivo: "lyrics.mjs", run: "lyrics" },
  { id: "ia", nombre: "Video con música e imágenes (IA)", rol: "util", archivo: "generate.mjs", dir: "output/ia" },
  { id: "motion", nombre: "Motion graphics (26 plantillas)", rol: "util", archivo: "motion.mjs", dir: "output/motion" },
  { id: "voz", nombre: "Voz / TTS (Supertonic, Pocket, ElevenLabs)", rol: "clave", archivo: "voz-tts.mjs" },
  { id: "clonar", nombre: "Clonar voz", rol: "util", archivo: "clonar-voz.mjs" },
  { id: "tiktok", nombre: "Publicar en TikTok", rol: "util", archivo: "tiktok.mjs" },
  { id: "marketing", nombre: "Marketing: pies y hashtags", rol: "util", archivo: "tiktok.mjs" },
  { id: "sync", nombre: "Sincronización con InsForge", rol: "util", archivo: "insforge-sync.mjs" },
  { id: "presupuesto", nombre: "Tope de gasto de IA", rol: "util", archivo: "presupuesto.mjs" },
  { id: "cartoon", nombre: "Dibujos animados (cartoon / escenas)", rol: "util", archivo: "tools/cartoon/cartoon.js", dir: "output/plaza-andina-factory", nota: "En desarrollo (cambios sin confirmar)" },
  { id: "stickman", nombre: "Stickman piloto", rol: "curiosidad", archivo: "tools/cartoon/stickman.mjs", dir: "output/stickman-pilot", nota: "Experimento sin integrar en la UI" },
  { id: "flow", nombre: "Flow (flow.mjs, flow-audio, flow-montar)", rol: "util", archivo: "flow.mjs", nota: "Nuevo, sin commit" },
  { id: "musica-epica", nombre: "Música épica por código", rol: "curiosidad", archivo: "tools/musica-epica.mjs" },
  { id: "synth", nombre: "Canciones sintetizadas por parámetros", rol: "curiosidad", archivo: "synth.mjs" },
  { id: "sfx", nombre: "Efectos de sonido", rol: "util", archivo: "sfx.mjs" },
  { id: "polyhaven", nombre: "Texturas Poly Haven", rol: "curiosidad", archivo: "tools/polyhaven.mjs" },
  { id: "vistas3d", nombre: "Vistas 3D", rol: "curiosidad", archivo: "tools/vistas3d.js" },
  { id: "anatomy", nombre: "Anatomía / rig de figuras", rol: "curiosidad", archivo: "tools/anatomy.js" },
  { id: "lotes", nombre: "Lotes por plantilla (terminal)", rol: "curiosidad", archivo: "deliver.mjs" },
];

const ROLES = { clave: "Clave", util: "Útil", curiosidad: "Curiosidad / casi inútil" };

export function estado(tools = {}, extra = {}) {
  const runs = runsPorTipo();
  const funciones = CATALOGO.map((c) => {
    const existe = fs.existsSync(p(c.archivo));
    const r = c.run ? runs[c.run] : null;
    const v = c.dir ? mp4s(p(c.dir)) : null;
    const usos = (r?.listo ?? 0) + (v?.n ?? 0);
    const ultimo = Math.max(r?.last ?? 0, v?.last ?? 0);
    let estadoF = !existe ? "falta" : r && r.listo === 0 && r.fallo > 0 ? "falla" : usos > 0 ? "usada" : "sin usar";
    if (!c.run && !c.dir && existe) estadoF = "sin medir";
    return { id: c.id, nombre: c.nombre, rol: c.rol, rolLabel: ROLES[c.rol], archivo: c.archivo, estado: estadoF, usos, fallos: r?.fallo ?? 0, ultimo: ultimo || null, nota: c.nota ?? null };
  });
  const tests = ls(p("tests")).filter((f) => f.endsWith(".test.mjs")).length;
  return {
    t: Date.now(),
    funciones,
    resumen: {
      clave: funciones.filter((f) => f.rol === "clave").length,
      util: funciones.filter((f) => f.rol === "util").length,
      curiosidad: funciones.filter((f) => f.rol === "curiosidad").length,
      sinUsar: funciones.filter((f) => f.estado === "sin usar").length,
      fallan: funciones.filter((f) => f.estado === "falla").length,
    },
    runs,
    ia: usoIA(),
    videos: { total: mp4s(p("output"), 4).n, peliculas: mp4s(p("films"), 4).n },
    herramientas: tools,
    tests: { archivos: tests },
    ...extra,
  };
}

// Corre `npm test` y devuelve el resumen (pasan / fallan). Tope de 3 min.
export function correrPruebas() {
  return new Promise((resolve) => {
    const ch = spawn(process.execPath, ["--test", ...ls(p("tests")).filter((f) => f.endsWith(".test.mjs")).map((f) => p("tests", f))], { cwd: ROOT });
    let out = "";
    const timer = setTimeout(() => ch.kill("SIGKILL"), 180000);
    ch.stdout.on("data", (d) => (out += d)); ch.stderr.on("data", (d) => (out += d));
    ch.on("close", (code) => {
      clearTimeout(timer);
      const num = (k) => Number(out.match(new RegExp(`^# ${k} (\\d+)`, "m"))?.[1] ?? 0);
      const fallos = [...out.matchAll(/^not ok \d+ - (.+)$/gm)].map((m) => m[1]).slice(0, 15);
      resolve({ ok: code === 0, pasan: num("pass"), fallan: num("fail"), saltadas: num("skipped"), fallos, t: Date.now() });
    });
  });
}
