// Comprobación de composiciones HyperFrames con reparación automática.
// Antes un solo error de fuente («Font family used without @font-face») tiraba el trabajo entero:
// aquí se corrige solo (fuente del kit o una equivalente que el renderer sí resuelve) y, si queda
// algún error, se le da una ronda de arreglo a la IA antes de rendirse.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NPX, NPX_ARGS } from "./bin.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// Fuentes que la factory lleva consigo (woff2 locales).
const KIT_FONTS = {
  anton: { family: "Anton", file: "anton-400.woff2", weight: 400 },
  rajdhani: { family: "Rajdhani", file: "rajdhani-700.woff2", weight: 700 },
};
// Sustituta por familia: condensadas → League Gothic / Oswald; serif → Playfair; resto → Montserrat.
function substitute(name) {
  const n = name.toLowerCase();
  if (/bebas|impact|condensed|gothic|anton|fjalla|teko/.test(n)) return "League Gothic";
  if (/oswald|barlow|roboto condensed/.test(n)) return "Oswald";
  if (/serif|garamond|playfair|lora|merriweather|georgia|times|cormorant|cinzel/.test(n) && !/sans/.test(n)) return "Playfair Display";
  if (/mono|code|courier/.test(n)) return "Roboto";
  if (/black|heavy/.test(n)) return "Archivo Black";
  return "Montserrat";
}

function runCheck(project, HF) {
  const r = spawnSync(NPX, [...NPX_ARGS, ...HF, "check", "--json"], { cwd: project, encoding: "utf8", maxBuffer: 1 << 26 });
  try {
    const report = JSON.parse(r.stdout.slice(r.stdout.indexOf("{")));
    return Object.values(report).flatMap((v) => v?.findings ?? []).filter((f) => f.severity === "error");
  } catch { return []; } // sin informe legible: no bloquea (igual que antes)
}

function sourceFiles(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".") || e.name === "renders") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) sourceFiles(p, out);
    else if (/\.(html|css|js|mjs)$/.test(e.name)) out.push(p);
  }
  return out;
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Arregla las fuentes sin @font-face. Devuelve la lista de cambios hechos.
export function repairFonts(project, errors) {
  const bad = new Set();
  for (const e of errors) {
    const m = String(e.message ?? "").match(/without @font-face declaration:\s*([^.]+)\./i);
    if (m) for (const n of m[1].split(",")) if (n.trim()) bad.add(n.trim().replace(/^["']|["']$/g, ""));
  }
  if (!bad.size) return [];
  const changes = [];
  for (const file of sourceFiles(project)) {
    let src = fs.readFileSync(file, "utf8"), orig = src;
    for (const name of bad) {
      const kit = KIT_FONTS[name.toLowerCase()];
      const to = kit ? kit.family : substitute(name);
      // Solo dentro de declaraciones de fuente (CSS font-family / font: y JS fontFamily).
      const decl = new RegExp(`((?:font-family|fontFamily)\\s*[:=]\\s*[^;}\\n]*?)(["'\`]?)${esc(name)}\\2(?=\\s*[,;"'\`}\\n)])`, "gi");
      src = src.replace(decl, (_, pre, q) => { const w = q || (/\s/.test(to) ? "'" : ""); return `${pre}${w}${to}${w}`; });
      if (kit && src.includes(kit.family) && !new RegExp(`@font-face[^}]*${kit.family}`, "i").test(src) && /<style[^>]*>/.test(src)) {
        const dest = path.join(project, "assets", "fonts", kit.file);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        if (!fs.existsSync(dest)) fs.copyFileSync(path.join(HERE, "clip", "fonts", kit.file), dest);
        src = src.replace(/<style[^>]*>/, (m) => `${m}\n@font-face { font-family: "${kit.family}"; src: url("assets/fonts/${kit.file}") format("woff2"); font-weight: ${kit.weight}; }`);
      }
    }
    if (src !== orig) { fs.writeFileSync(file, src); changes.push(path.relative(project, file)); }
  }
  return [...bad].map((n) => `${n} → ${KIT_FONTS[n.toLowerCase()]?.family ?? substitute(n)}`).concat(changes.length ? [`archivos: ${changes.join(", ")}`] : []);
}

// Comprueba; repara fuentes; si quedan errores y hay `fix`, le pasa los errores a la IA una vez.
// Lanza «La composición tiene N error(es)…» solo si después de todo sigue mal.
export async function checkComposition({ project, HF, update = () => {}, ignore = [], fix = null }) {
  const errs = () => runCheck(project, HF).filter((f) => !ignore.includes(f.code));
  let errors = errs();
  if (errors.length && errors.some((e) => /@font-face/i.test(e.message ?? ""))) {
    const done = repairFonts(project, errors);
    if (done.length) { update({ log: `Fuentes reparadas: ${done.join(" · ")}` }); errors = errs(); }
  }
  if (errors.length && fix) {
    update({ log: `La composición tiene ${errors.length} error(es); la IA los corrige` });
    const list = errors.slice(0, 12).map((e) => `- ${e.code ?? "error"}: ${e.message}${e.fixHint || e.fix ? ` (Fix: ${e.fixHint ?? e.fix})` : ""}${e.file ? ` [${e.file}]` : ""}`).join("\n");
    try { await fix(`\`npx hyperframes check\` da estos errores. Corrígelos en los archivos del proyecto sin rehacer lo que ya está bien, vuelve a ejecutar el check hasta que no haya errores y termina con una línea de resumen. No renderices.\n${list}`); } catch {}
    errors = errs();
    if (errors.some((e) => /@font-face/i.test(e.message ?? ""))) { repairFonts(project, errors); errors = errs(); }
  }
  if (errors.length) throw new Error(`La composición tiene ${errors.length} error(es): ${errors.slice(0, 2).map((e) => e.message).join(" · ")}`);
}
