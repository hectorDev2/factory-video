// Presupuesto de la IA: cuánto se permite gastar de Claude y de Codex por día y por trabajo, con un libro de lo gastado.
// La idea viene de la «fábrica de shorts» de Skilio (topes que impiden un gasto desbocado), adaptada a esta fábrica:
//   - cada llamada corta (JSON) y cada sesión larga (construir, revisar, corregir) se apunta en ai-uso.jsonl;
//   - antes de lanzar una, se mira si el tope del día o del trabajo ya se alcanzó: si sí, NO se lanza y se dice por qué;
//   - 0 en un tope = sin tope. Se cambian en Ajustes → Presupuesto de IA (ai-config.json → limites).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const LEDGER = path.join(ROOT, "ai-uso.jsonl");
const CONFIG = path.join(ROOT, "ai-config.json");

export const DEFAULT_LIMITS = {
  claudeCortasDia: 150,   // llamadas cortas a Claude (subtítulos, planes, pies de Marketing…)
  claudeLargasDia: 8,     // sesiones largas de Claude (dirección, revisión, Video con IA)
  claudeUsdDia: 15,       // «precio de API equivalente» que informa el CLI (una medida relativa, no lo que te cobra tu plan)
  codexLargasDia: 10,     // sesiones largas de Codex (construir y corregir)
  largasPorTrabajo: 6,    // sesiones largas (Claude + Codex) en un mismo trabajo: frena los bucles
};
export const LIMIT_LABELS = {
  claudeCortasDia: "Claude · llamadas cortas por día", claudeLargasDia: "Claude · sesiones largas por día",
  claudeUsdDia: "Claude · USD equivalentes por día", codexLargasDia: "Codex · sesiones largas por día", largasPorTrabajo: "Sesiones largas por trabajo",
};

export function limits() {
  let cfg = {}; try { cfg = JSON.parse(fs.readFileSync(CONFIG, "utf8")).limites ?? {}; } catch {}
  const out = { ...DEFAULT_LIMITS };
  for (const k of Object.keys(DEFAULT_LIMITS)) if (Number.isFinite(Number(cfg[k])) && Number(cfg[k]) >= 0) out[k] = Number(cfg[k]);
  return out;
}

function rows() {
  try { return fs.readFileSync(LEDGER, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch { return []; }
}
const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** Lo gastado hoy: { claude: {cortas, largas, usd}, codex: {largas}, porTrabajo: Map } */
export function usoHoy() {
  const t0 = startOfDay(), u = { claude: { cortas: 0, largas: 0, usd: 0 }, codex: { cortas: 0, largas: 0, usd: 0 }, porTrabajo: {} };
  for (const r of rows()) {
    if (r.t < t0 || !u[r.provider]) continue;
    const k = r.tipo === "corta" ? "cortas" : "largas";
    u[r.provider][k]++; u[r.provider].usd += Number(r.usd) || 0;
    if (r.tipo === "larga" && r.job) u.porTrabajo[r.job] = (u.porTrabajo[r.job] ?? 0) + 1;
  }
  return u;
}

/** ¿Se puede lanzar esta llamada? → { ok, error?, aviso? } */
export function revisa(provider, tipo, job = "") {
  if (provider !== "claude" && provider !== "codex") return { ok: true };
  const L = limits(), u = usoHoy(), tope = (n, v) => n > 0 && v >= n;
  const no = (error) => ({ ok: false, error: `Tope de la fábrica: ${error}. Cámbialo en Ajustes → Presupuesto de IA o espera a mañana.` });
  if (provider === "claude") {
    if (tipo === "corta" && tope(L.claudeCortasDia, u.claude.cortas)) return no(`ya se hicieron ${u.claude.cortas} llamadas cortas a Claude hoy (tope ${L.claudeCortasDia})`);
    if (tipo === "larga" && tope(L.claudeLargasDia, u.claude.largas)) return no(`ya se hicieron ${u.claude.largas} sesiones largas de Claude hoy (tope ${L.claudeLargasDia})`);
    if (tope(L.claudeUsdDia, u.claude.usd)) return no(`Claude lleva ${u.claude.usd.toFixed(2)} USD equivalentes hoy (tope ${L.claudeUsdDia})`);
  }
  if (provider === "codex" && tipo === "larga" && tope(L.codexLargasDia, u.codex.largas)) return no(`ya se hicieron ${u.codex.largas} sesiones largas de Codex hoy (tope ${L.codexLargasDia})`);
  if (tipo === "larga" && job && tope(L.largasPorTrabajo, u.porTrabajo[job] ?? 0)) return no(`este trabajo ya usó ${u.porTrabajo[job]} sesiones largas (tope ${L.largasPorTrabajo} por trabajo)`);
  return { ok: true };
}

/** Apunta una llamada ya hecha. */
export function apunta({ provider, tipo, job = "", model = "", ms = 0, usd = null, tokens = null, ok = true }) {
  if (provider !== "claude" && provider !== "codex") return;
  try { fs.appendFileSync(LEDGER, JSON.stringify({ t: Date.now(), provider, tipo, job, model, ms, usd, tokens, ok }) + "\n"); } catch {}
}

/** Para la pantalla: lo gastado hoy contra cada tope, con aviso al 80 %. */
export function resumen() {
  const L = limits(), u = usoHoy();
  const fila = (clave, usado, etiqueta) => ({ clave, etiqueta, usado: Math.round(usado * 100) / 100, tope: L[clave], pct: L[clave] > 0 ? Math.min(100, Math.round((usado / L[clave]) * 100)) : null });
  const filas = [fila("claudeCortasDia", u.claude.cortas, LIMIT_LABELS.claudeCortasDia), fila("claudeLargasDia", u.claude.largas, LIMIT_LABELS.claudeLargasDia),
    fila("claudeUsdDia", u.claude.usd, LIMIT_LABELS.claudeUsdDia), fila("codexLargasDia", u.codex.largas, LIMIT_LABELS.codexLargasDia)];
  const mayor = Object.entries(u.porTrabajo).sort((a, b) => b[1] - a[1])[0];
  return { filas, limites: L, porDefecto: DEFAULT_LIMITS, etiquetas: LIMIT_LABELS, trabajoMasUsado: mayor ? { trabajo: path.basename(mayor[0]), sesiones: mayor[1] } : null,
    avisos: filas.filter((f) => f.pct != null && f.pct >= 80).map((f) => `${f.etiqueta}: ${f.pct} % del tope`) };
}
