// Motion graphics dirigidos por IA con el kit motion-graphics-viegas: la persona describe la pieza (o parte de una plantilla
// como inspiración) y Claude dirige, el obrero (Codex o Claude) la construye en código con el motor del kit, y se revisa
// dos veces (revisar.py del kit y Claude mirando fotogramas) antes de entregar.
import { PYTHON } from "./bin.mjs";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { parseSpec } from "./ai.mjs";
import { planRoles, writeDirection, reviewVideo } from "./orchestra.mjs";
import { chromeEnv } from "./motion.mjs";

const SIZES = { "9x16": [1080, 1920], "4x5": [1080, 1350], "1x1": [1080, 1080], "16x9": [1920, 1080] };
const slug = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
const IMG = /\.(jpe?g|png|webp|avif|svg)$/i;

export const motionTools = (kit) => [
  "Read", "Write", "Edit", "Glob", "Grep", "TodoWrite",
  "Bash(python3:*)", "Bash(python:*)", "Bash(node:*)", "Bash(npx:*)", "Bash(ffmpeg:*)", "Bash(ffprobe:*)",
  "Bash(cd:*)", "Bash(ls:*)", "Bash(cat:*)", "Bash(mkdir:*)", "Bash(cp:*)", "Bash(mv:*)", "Bash(head:*)", "Bash(tail:*)", "Bash(wc:*)", "Bash(echo:*)", "Bash(pwd:*)", "Bash(test:*)", "Bash(du:*)",
];

function clientInfo(root, client) {
  const dir = path.join(root, "media", client);
  let profile = {}; try { profile = JSON.parse(fs.readFileSync(path.join(dir, "profile.json"), "utf8")); } catch {}
  const photos = [];
  const walk = (d, depth) => { if (depth > 2 || photos.length >= 40) return; let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) { if (e.name.startsWith(".")) continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p, depth + 1); else if (IMG.test(e.name)) photos.push(p); } };
  walk(dir, 0);
  return { profile, photos };
}


/** Comprueba que los rangos de tiempo del STORYBOARD.md sean contiguos, empiecen en 0 y terminen en la duración pedida.
 *  Acepta «0–4 s», «0:00–0:04» y «0.0-4.5». Devuelve { ok, rangos, problemas } (ok = null si no encuentra al menos 2 rangos). */
export function revisarStoryboard(texto, segundos) {
  const num = (s) => { const m = String(s).match(/^(\d+):(\d{2})(?:[.,](\d+))?$/); return m ? +m[1] * 60 + +m[2] + (m[3] ? +("0." + m[3]) : 0) : parseFloat(String(s).replace(",", ".")); };
  const T = "(\\d+(?::\\d{2})?(?:[.,]\\d+)?)", re = new RegExp(T + "\\s*(?:s\\s*)?[–—-]\\s*" + T + "\\s*s?(?![\\d:])", "g");
  const rangos = [];
  for (const l of String(texto).split("\n")) if (/^\s*(#|\*\*|\||[-*]\s*\*\*|\d)/.test(l)) { const m = [...l.matchAll(re)][0]; if (m) rangos.push([num(m[1]), num(m[2])]); }
  if (rangos.length < 2) return { ok: null, rangos, problemas: ["no encontré al menos 2 escenas con su rango de tiempo (por ejemplo «0–4 s»)"] };
  rangos.sort((a, b) => a[0] - b[0]);
  const problemas = [];
  if (Math.abs(rangos[0][0]) > 0.05) problemas.push(`la primera escena empieza en ${rangos[0][0]} s, no en 0`);
  for (let i = 1; i < rangos.length; i++) { const d = rangos[i][0] - rangos[i - 1][1]; if (Math.abs(d) > 0.05) problemas.push(`entre la escena ${i} y la ${i + 1} ${d > 0 ? "hay un hueco" : "hay un solape"} de ${Math.abs(d).toFixed(2)} s`); }
  for (const [a, b] of rangos) if (b <= a) problemas.push(`el rango ${a}–${b} s no avanza`);
  const fin = rangos.at(-1)[1]; if (Math.abs(fin - segundos) > 0.1) problemas.push(`la última escena termina en ${fin} s y el pedido es de ${segundos} s`);
  return { ok: problemas.length === 0, rangos, problemas };
}

export function motionPrompt({ root, req, project, tpl, info }) {
  const kit = path.join(root, "motion-graphics-viegas");
  const [w, h] = SIZES[req.format] ?? SIZES["9x16"];
  const p = info.profile ?? {};
  return [
    `Haz UN motion graphic publicitario con el kit Motion Graphics Viegas (${kit}). El proyecto ya está creado en esta carpeta (${project}) con el motor, los scripts y estilo.json.`,
    `Lee primero ${kit}/SKILL.md (sección «El proceso»), ${kit}/referencias/metodo.md, estilo.md, curvas.md, motor.md y reels.md, y después ${path.join(root, "motion-reglas", "reglas-de-movimiento.md")} (las reglas de movimiento de la fábrica: storyboard primero, tiempos, rebotes, cámara y lista final). Ya está todo decidido: NO hagas preguntas ni esperes OK; no instales nada.`,
    "",
    "ENCARGO:",
    `- Pedido de la persona: ${req.brief}`,
    `- Formato ${w}×${h} (${req.format}), duración ${req.seconds} s, sin audio. Idioma de los textos: español${req.country ? ` de ${req.country}` : " de Perú"}${req.currency ? `; moneda ${req.currency}` : "; los precios en soles (S/)"} salvo que el pedido diga otra cosa.`,
    p.brand ? `- Marca: ${p.brand}${p.industry ? ` (${p.industry})` : ""}.${p.cta ? ` Llamada a la acción habitual: ${p.cta}.` : ""}${p.web ? ` Web: ${p.web}.` : ""}${p.notes ? ` Notas de la marca: ${p.notes.slice(0, 600)}` : ""}` : "",
    info.photos.length ? `- Fotos y logos del cliente (úsalos antes que cualquier otra imagen; cópialos a recursos/ los que uses):\n${info.photos.slice(0, 40).map((f) => "  " + f).join("\n")}` : "- El cliente no tiene fotos: si la pieza necesita una, búscala con scripts/recursos.py (con licencia, anotada en recursos/LICENCIAS.md) o resuélvela con formas, tipografía e iconos.",
    tpl ? `- Plantilla de inspiración: escenas/_inspiracion/${tpl.id}.html («${tpl.nombre}»: ${tpl.descripcion}). Tómala solo como idea de estructura: NO copies su paleta, sus tamaños ni su ritmo si chocan con las reglas de abajo.` : "",
    "",
    "CALIDAD (estos son los fallos que la persona vio en las plantillas y NO pueden repetirse):",
    "- NADA genérico: paleta, tipografía y textura salen del rubro y de la marca (comida = cálida y apetecible, nunca azul tecnológico; lujo = sobrio; fitness = energía…). Si la marca tiene colores, mándalos; si no, propón una paleta propia y escríbela en estilo.json.",
    "- Reglas de movimiento (motion-reglas): nada se mueve en línea recta; entradas de ~0,5 s con rebote y salidas ~60 % más rápidas; contadores de ~1 s con ease-out; lo importante ≥ 1,5 s a la vista; cada clic aprieta (1 → 0,96 → 1); el cursor viaja en arco; los grupos entran escalonados 2–4 fotogramas; paneos con ease-in-out de ≥ 0,8 s; posiciones relativas al centro.",
    "- Movimiento TODO el tiempo: la cámara nunca se para (deriva lenta, parallax, zoom suave) y cada 1–1,5 s algo nuevo ocurre (entra un dato, cambia el plano, se subraya una palabra). Prohibido que todo entre en los primeros 2 s y luego quede congelado.",
    "- Estructura en 3 o 4 tiempos: gancho (0–1,5 s, lo más atractivo ya visible), desarrollo (producto/dato por dato, cada uno con su propio momento), cierre con la marca y la llamada a la acción sostenidos al menos 1,5 s y sin desvanecer a vacío.",
    "- Legibilidad de móvil: textos mínimos 44 px (titulares 90 px o más en 9:16), contraste fuerte, máximo 2 tipografías. Nada de etiquetas diminutas.",
    "- NADA fuera del encuadre ni en la zona segura de Reels/TikTok (reels.md): comprueba bordes de burbujas, precios y sombras. Llena el encuadre: sin tercios vacíos.",
    "- Las fotos son protagonistas: grandes, con movimiento (Ken Burns, máscara que se abre, paralaje), nunca un círculo pequeño quieto.",
    "",
    "CÓMO TRABAJAR:",
    `1. Escribe BRIEF.md y STORYBOARD.md ANTES de tocar código: una entrada por escena, en orden, con su rango de tiempo (por ejemplo «**Escena 2 · Problema** — 4–11 s») y qué se ve, cómo se mueve y qué hace la cámara. Los rangos son contiguos, empiezan en 0 y la última termina exactamente en ${req.seconds} s (la fábrica lo comprueba). No reordenes ni cambies escenas después.`,
    `2. Construye la animación en escenas/pieza.html con el motor del kit (motor/motor.js; 3D con motor3d.js solo si aporta) y deja estilo.json con la paleta y fuentes de esta pieza.`,
    "3. Mira el resultado antes del render completo: `node scripts/render.mjs hoja pieza 12` y abre resultados/hojas/pieza.jpg con Read. Corrige lo que no cumpla las reglas.",
    "4. Render: `node scripts/render.mjs video pieza --calidad hd` → resultados/pieza.mp4. Luego `python3 scripts/revisar.py pieza` y lee resultados/revision.md: todo ≥ 8 o corrige y repite (máximo 3 vueltas).",
    "ENTREGA: resultados/pieza.mp4 y un resumen de 2 líneas de lo que hiciste. Si algo no se pudo, dilo en una línea.",
  ].filter(Boolean).join("\n");
}

export async function makeMotionAI({ root, req, update, deps }) {
  const kit = path.join(root, "motion-graphics-viegas");
  if (!fs.existsSync(path.join(kit, "scripts", "render.mjs"))) throw new Error("Falta la carpeta motion-graphics-viegas");
  const project = path.join(root, "motion", `${slug(req.client)}-${slug(req.name)}`);
  const [w, h] = SIZES[req.format] ?? SIZES["9x16"];
  const step = (phase, pct) => update({ phase, ...(pct != null ? { pct } : {}) });
  step("Preparando el proyecto", 3);
  if (!fs.existsSync(path.join(project, "scripts"))) {
    const r = spawnSync(PYTHON, [path.join(kit, "scripts", "nuevo.py"), project, "--plantilla", "2d", "--escenas", "0", "--ancho", String(w), "--alto", String(h)], { encoding: "utf8" });
    if (r.status !== 0) throw new Error("no pude preparar el proyecto: " + (r.stderr || r.stdout).slice(-200));
  }
  const esc = path.join(project, "escenas");
  fs.mkdirSync(esc, { recursive: true });
  let tpl = null;
  if (req.template) {
    const nichos = path.join(kit, "plantillas", "nichos");
    const cfg = JSON.parse(fs.readFileSync(path.join(nichos, "nichos.json"), "utf8"));
    tpl = cfg.plantillas.find((x) => x.id === req.template) ?? null;
    if (tpl) {
      const insp = path.join(esc, "_inspiracion"); fs.mkdirSync(insp, { recursive: true });
      fs.copyFileSync(path.join(kit, tpl.archivo), path.join(insp, tpl.id + ".html"));
      for (const d of ["_nichos", "fotos"]) fs.cpSync(path.join(nichos, d), path.join(esc, d), { recursive: true });
    }
  }
  const info = clientInfo(root, req.client);
  fs.writeFileSync(path.join(project, "PEDIDO.md"), req.brief);
  const roles = planRoles(req.model);
  const useCodex = roles.orchestrated && !!deps.runCodex;
  let prompt = motionPrompt({ root, req, project, tpl, info }), direction = null;
  if (roles.brain) {
    step("Claude escribe la dirección", 6);
    direction = await writeDirection({ brain: roles.brain, project, kind: "un motion graphic publicitario para redes (sin audio, construido en código con el motor 2D/3D del kit Motion Graphics Viegas)",
      material: `PEDIDO: ${req.brief}\nMarca: ${JSON.stringify(info.profile)}\nFotos del cliente: ${info.photos.length}\nInspiración: ${tpl ? tpl.nombre + " — " + tpl.descripcion : "ninguna"}`,
      update, duration: req.seconds, format: `${req.format} (${w}×${h})` });
    if (direction) prompt += "\n\nLee también DIRECCION.md (el plan de Claude, que dirige este trabajo): síguelo momento a momento salvo que choque con las reglas de CALIDAD. Al final se revisará contra ese plan.";
  }
  const env = { ...chromeEnv() };
  step(useCodex ? "Codex construye la animación · Claude dirige" : "La IA construye la animación", 10);
  const run = useCodex
    ? await deps.runCodex(prompt, project, update, { model: "", addDirs: [kit, path.join(root, "media", req.client)], env, effort: req.effort === "high" ? "high" : "medium", pctStep: 0.6, pctCap: 90, timeoutMs: 60 * 60000 })
    : await deps.runClaude(prompt, project, update, { model: parseSpec(req.model).model || "sonnet", tools: motionTools(kit), addDirs: [kit, path.join(root, "media", req.client)], env, effort: req.effort === "high" ? "high" : "medium", pctStep: 0.6, pctCap: 90, timeoutMs: 60 * 60000 });
  if (!run.ok) throw Object.assign(new Error(`La IA no terminó la animación: ${run.error ?? "sin detalle"}`), { project: path.relative(root, project), session: run.session, limit: run.limit });
  try {
    const sb = revisarStoryboard(fs.readFileSync(path.join(project, "STORYBOARD.md"), "utf8"), req.seconds);
    fs.writeFileSync(path.join(project, "STORYBOARD-CHECK.json"), JSON.stringify(sb, null, 1));
    if (sb.ok === false) update({ activity: [`⚠ El storyboard no cuadra: ${sb.problemas.slice(0, 2).join("; ")}`] });
  } catch { /* sin STORYBOARD.md: la revisión del director lo notará */ }
  const res = path.join(project, "resultados");
  const pick = () => fs.existsSync(path.join(res, "pieza.mp4")) ? path.join(res, "pieza.mp4")
    : (fs.existsSync(res) ? fs.readdirSync(res).filter((f) => f.endsWith(".mp4")).map((f) => path.join(res, f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] : null);
  let found = pick();
  if (!found) throw new Error("La IA terminó, pero no dejó el video (resultados/pieza.mp4)");
  if (roles.brain) {
    try {
      step("Claude revisa la animación", 92);
      const rv = await reviewVideo({ runClaude: deps.runClaude, brain: roles.brain, file: found, project, context: `Motion graphic publicitario ${req.format} (${w}×${h}) sin audio. Pedido: ${req.brief.slice(0, 400)}. Además de lo de siempre, es GRAVE: aspecto genérico de plantilla, paleta que no va con el rubro, algo cortado o fuera del encuadre, textos pequeños para móvil, tramos donde la imagen se queda congelada o vacía, cierre que se desvanece a vacío.`, update, noText: false, direction });
      fs.writeFileSync(path.join(project, "REVISION.json"), JSON.stringify(rv ?? { ok: null }, null, 1));
      if (rv && !rv.ok && rv.issues.length) {
        step("Se corrige lo que vio Claude", 95);
        const fixPrompt = `Un revisor (el director) vio estos problemas graves en ${found} (mantén todo lo que ya funciona):\n${rv.issues.map((x) => "- " + x).join("\n")}\nCorrígelos con cambios mínimos en escenas/pieza.html, vuelve a renderizar con \`node scripts/render.mjs video pieza --calidad hd\` y pasa \`python3 scripts/revisar.py pieza\`. Termina con un resumen de 2 líneas.`;
        const fix = useCodex ? await deps.runCodex(fixPrompt, project, update, { model: "", addDirs: [kit], env, pctStep: 0, pctCap: 96, timeoutMs: 30 * 60000 })
          : await deps.runClaude(fixPrompt, project, update, { model: parseSpec(req.model).model || "sonnet", tools: motionTools(kit), addDirs: [kit], env, pctStep: 0, pctCap: 96, timeoutMs: 30 * 60000 });
        if (fix.ok) found = pick() ?? found;
      }
    } catch (e) { update({ activity: [`⚠ Revisión omitida: ${String(e.message).slice(0, 100)}`] }); }
  }
  step("Guardando la animación", 97);
  const output = path.join(root, "output", "motion", slug(req.client), `${slug(req.name)}.mp4`);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.copyFileSync(found, output);
  fs.writeFileSync(output.replace(/\.mp4$/, ".json"), JSON.stringify({ client: slug(req.client), name: slug(req.name), kind: "motion", mode: "ia", template: tpl?.id ?? null, templateName: tpl?.nombre ?? null, format: req.format, brief: req.brief, model: req.model, project: path.relative(root, project), createdAt: Date.now() }, null, 1));
  return { output, project };
}
