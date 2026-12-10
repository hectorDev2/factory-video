// Abre el perfil del piloto (.flow-perfil) con Brave NORMAL, sin Playwright ni automatización: tiene autocompletado, gestor de
// contraseñas, Sync y extensiones como tu Brave de siempre. Se usa UNA vez para iniciar sesión en tus cuentas de Google; después
// el piloto reutiliza ese perfil y no vuelve a pedirte nada.
//
//   node flow-login.mjs          → abre la ventana (cierra el Brave del piloto si había uno de un intento anterior)
//   node flow-sesion.mjs --probar → comprueba que Flow te reconoce con ese perfil (sin copiar nada)
//
// Para traer tus contraseñas y autocompletado a esa ventana, sin escribirlos a mano, tienes dos caminos (los haces tú, en la ventana):
//   A) Brave Sync: Ajustes → «Sync» → «Ya tengo un código» y pega el código de tu Brave de siempre
//      (en tu Brave: Ajustes → Sync → «Agregar dispositivo»). Trae contraseñas, autocompletado, marcadores…
//   B) Escribir el correo y que Brave ofrezca guardar la contraseña («Guardar») para la próxima vez.
import { spawnSync, spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PERFIL = path.join(ROOT, ".flow-perfil");

// Cierra SOLO los Brave que usan .flow-perfil (nunca tu Brave de uso diario).
const ps = spawnSync("ps", ["-axo", "pid=,command="], { encoding: "utf8" }).stdout.split("\n");
const propios = ps.filter((l) => l.includes(`--user-data-dir=${PERFIL}`) && l.includes("Brave Browser.app/Contents/MacOS/Brave Browser") && !l.includes("--type=")).map((l) => Number(l.trim().split(/\s+/)[0]));
for (const pid of propios) { try { process.kill(pid, "SIGTERM"); console.log(`Cerré el Brave del piloto que seguía abierto (pid ${pid}).`); } catch {} }
if (propios.length) await new Promise((r) => setTimeout(r, 2500));

spawn("open", ["-n", "-a", "Brave Browser", "--args", `--user-data-dir=${PERFIL}`, "--remote-debugging-port=9333", "--remote-debugging-address=127.0.0.1", "--no-first-run", "--no-default-browser-check", "https://accounts.google.com/"], { detached: true, stdio: "ignore" }).unref();
console.log(`
Se abrió una ventana de Brave con el perfil del piloto (${path.relative(ROOT, PERFIL)}/). Es un Brave normal: autocompletado y contraseñas incluidos.

  1. (Opcional) Ajustes → Sync → «Ya tengo un código», para traer tus contraseñas y autocompletado.
  2. Inicia sesión en tus cuentas de Google (en accounts.google.com → «Usar otra cuenta» para añadir las demás).
  3. Abre https://flow.google.com y comprueba que te reconoce.
  4. DÉJALA ABIERTA: el piloto se conecta a esta misma ventana (no inicia otro navegador, así Google no te cierra la sesión).

Luego comprueba con:  node flow-sesion.mjs
`);
