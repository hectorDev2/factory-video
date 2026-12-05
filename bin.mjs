// Busca un programa en el PATH, en cualquier sistema.
// `which` no existe en Windows fuera de Git Bash (PowerShell, cmd): ahí se usa `where.exe`, que viene con Windows.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

// npx en Windows es un script (npx.cmd) y spawn("npx") sin shell da ENOENT. En vez de usar shell (las comillas
// se rompen con espacios y Node lo desaconseja), se lanza el npx-cli.js de npm con este mismo node.
//   spawn(NPX, [...NPX_ARGS, "hyperframes", ...])
const NPX_CLI = path.join(path.dirname(process.execPath), "node_modules", "npm", "bin", "npx-cli.js");
const NPX_DIRECT = process.platform === "win32" && fs.existsSync(NPX_CLI);
export const NPX = NPX_DIRECT ? process.execPath : "npx";
export const NPX_ARGS = NPX_DIRECT ? [NPX_CLI] : [];

// Ruta del primer ejecutable encontrado, o "" si no está.
export function findBin(name) {
  const r = spawnSync(process.platform === "win32" ? "where" : "which", [name], { encoding: "utf8" });
  return r.status === 0 ? (r.stdout ?? "").split(/\r?\n/)[0].trim() : "";
}

export const hasBin = (name) => !!findBin(name);

// Python: en Windows el lanzador «py» (si está) elige el Python 3 instalado; «python3» suele ser el atajo de la Tienda.
export const PYTHON = process.platform === "win32" ? (hasBin("py") ? "py" : "python") : "python3";

// tar que lee .zip: en Windows, el de Git (GNU) suele ir primero en el PATH y confunde «C:\…» con un servidor remoto;
// el que trae Windows (bsdtar, en System32) sí lee zip con rutas normales.
export const TAR = process.platform === "win32" ? path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";

// Muestra un archivo seleccionado en Finder (Mac), el Explorador (Windows) o abre su carpeta (Linux).
export function revealArgs(file) {
  if (process.platform === "darwin") return ["open", ["-R", file]];
  if (process.platform === "win32") return ["explorer.exe", [`/select,${file}`]];
  return ["xdg-open", [path.dirname(file)]];
}

// En Windows, los lanzadores npm .cmd no se pueden pasar directamente a spawn().
// Para las CLI instaladas con npm (Codex, Claude Code) se usa su entrypoint JavaScript con el mismo Node de la factory.
const NPM_ENTRY = { codex: ["@openai", "codex", "bin", "codex.js"], claude: ["@anthropic-ai", "claude-code", "cli.js"] };
export function resolveBin(name) {
  if (process.platform !== "win32") return { executable: name, prefix: [] };
  const r = spawnSync("where", [name], { encoding: "utf8" });
  const hits = r.status === 0 ? (r.stdout ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : [];
  const exe = hits.find((h) => /\.exe$/i.test(h));
  if (exe) return { executable: exe, prefix: [] };
  const cmd = hits.find((h) => /\.cmd$/i.test(h));
  if (cmd && NPM_ENTRY[name]) {
    const entry = path.join(path.dirname(cmd), "node_modules", ...NPM_ENTRY[name]);
    if (fs.existsSync(entry)) return { executable: process.execPath, prefix: [entry] };
  }
  // Cualquier otra CLI de npm (gemini, junie…): el .cmd apunta a su .js con «%dp0%\…»; se lanza ese .js con este Node.
  if (cmd) {
    try {
      const m = fs.readFileSync(cmd, "utf8").match(/"%~?dp0%?\\([^"]+?\.[cm]?js)"/i);
      const entry = m && path.join(path.dirname(cmd), m[1]);
      if (entry && fs.existsSync(entry)) return { executable: process.execPath, prefix: [entry] };
    } catch {}
  }
  return { executable: "", prefix: [] };
}
