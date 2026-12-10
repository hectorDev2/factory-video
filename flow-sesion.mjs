// Usa TU sesión de Brave con Playwright, sin volver a iniciar sesión.
// Brave no deja que un programa controle su carpeta de uso diario (desde Chromium 136), pero sí una COPIA en otra carpeta.
// Se copia solo lo imprescindible a .flow-perfil/ (que está en .gitignore): las cookies, el estado de cifrado, las preferencias y el
// almacenamiento local. NO se copian las contraseñas guardadas (Login Data), ni el historial, ni IndexedDB (1,9 GB).
// Las cookies están cifradas con la clave «Brave Safe Storage» del llavero de macOS: la primera vez, macOS puede preguntarte si
// permites que Brave la use. Pulsa «Permitir».
//
//   node flow-sesion.mjs            → comprueba que Flow te reconoce con el perfil del piloto (abre una ventana de Brave un momento)
//   node flow-sesion.mjs --probar   → lo mismo
//   node flow-sesion.mjs --copiar   → (experimental, no funciona en este Brave) copia las cookies de tu Brave
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const PERFIL = path.join(ROOT, ".flow-perfil");
const FUENTE = path.join(os.homedir(), "Library/Application Support/BraveSoftware/Brave-Browser");
export const BRAVE = "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser";

const COPIAR = [
  ["Local State", "Local State"],
  ["Default/Cookies", "Default/Cookies"],                       // en este Brave están aquí (en otras versiones, en Default/Network/)
  ["Default/Cookies-journal", "Default/Cookies-journal"],
  ["Default/Network/Cookies", "Default/Network/Cookies"],
  ["Default/Network/Cookies-journal", "Default/Network/Cookies-journal"],
  ["Default/Preferences", "Default/Preferences"],
  ["Default/Local Storage", "Default/Local Storage"],
];

export function copiarSesion(log = console.log) {
  if (!fs.existsSync(FUENTE)) throw new Error("No encuentro el perfil de Brave en " + FUENTE);
  let n = 0;
  for (const [a, b] of COPIAR) {
    const src = path.join(FUENTE, a), dst = path.join(PERFIL, b);
    if (!fs.existsSync(src)) continue;
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.cpSync(src, dst, { recursive: true, force: true });
    n++; log(`  copiado: ${a}`);
  }
  if (!n) throw new Error("No se copió nada.");
  return n;
}

/** Se conecta al Brave del piloto (lo abre si no está) y mira si Flow te reconoce. No cierra nada. */
export async function probarSesion({ log = console.log } = {}) {
  const { abrirBrave, PUERTO } = await import("./flow-pw.mjs");
  const { chromium } = await import("playwright");
  await abrirBrave();
  const nav = await chromium.connectOverCDP(`http://127.0.0.1:${PUERTO}`);
  try {
    const ctx = nav.contexts()[0];
    const page = ctx.pages().find((x) => /flow\.google\.com/.test(x.url())) ?? await ctx.newPage();
    await page.goto("https://flow.google.com/", { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForTimeout(5000);
    const url = page.url();
    if (/accounts\.google\.com/.test(url)) return { ok: false, motivo: "Flow te manda a iniciar sesión", url };
    const av = page.getByRole("button", { name: /cuenta de google|google account|detalles de la cuenta/i }).first();
    const etiqueta = await av.getAttribute("aria-label", { timeout: 15000 }).catch(() => null);
    const correo = etiqueta?.match(/[\w.+-]+@[\w.-]+/)?.[0] ?? null;
    return correo ? { ok: true, correo, url } : { ok: false, motivo: "Flow abrió pero no veo tu cuenta (pantalla de bienvenida: falta iniciar sesión)", url };
  } finally { await nav.close().catch(() => {}); }   // solo se desconecta
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // OJO: la copia de cookies de tu Brave no funciona (Brave no puede descifrarlas en otro perfil) y SOBRESCRIBIRÍA la sesión que inicies en .flow-perfil.
  // Por eso por defecto solo COMPRUEBA; copiar es opt-in con --copiar.
  if (process.argv.includes("--copiar")) { console.log("Copiando cookies de tu Brave a .flow-perfil/ (sobrescribe la sesión de ese perfil)…"); copiarSesion(); process.exit(0); }
  console.log("Abriendo Flow con el perfil del piloto (.flow-perfil)…");
  const r = await probarSesion();
  console.log(r.ok ? `✓ Sesión reconocida: ${r.correo}` : `✗ ${r.motivo}\n  ${r.url}\n  Inicia sesión una vez con:  node flow-login.mjs`);
  process.exit(r.ok ? 0 : 1);
}
