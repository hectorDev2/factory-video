import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Un único script clásico: los manejadores comparten ámbito y las declaraciones
// de función se conocen desde el inicio. No agregar async/defer ni reordenar.
export const appFiles = [
  "core", "track-library", "waveform", "generation", "gallery", "video-details",
  "video-editing", "processes", "audio-search", "client-media", "navigation",
  "home-clients", "video-wizard", "video-library", "marketing", "downloads",
  "lyric-video", "film", "flow", "poses", "storyboard", "motion", "music",
  "reverse", "postproduction", "settings", "lyrics", "voice", "collage",
  "tabs", "reels", "tiktok", "trash", "ai-options", "boot",
].map(name => `app/${name}.js`);

const assets = {
  "/": ["text/html", ["index.html"]],
  "/ui/base.css": ["text/css", ["base.css"]],
  "/ui/ux-pro.css": ["text/css", ["ux-pro.css"]],
  "/ui/ux-pro.js": ["text/javascript", ["ux-pro.js"]],
  "/ui/app.js": ["text/javascript", appFiles],
};

export function uiRoutes({ root = fileURLToPath(new URL("./ui/", import.meta.url)), version = "test" } = {}) {
  const routes = {}, files = [];
  for (const [url, [type, names]] of Object.entries(assets)) {
    const paths = names.map(name => path.join(root, name));
    files.push(...paths);
    routes["GET " + url] = async (req, res) => {
      const contents = await Promise.all(paths.map(file => readFile(file, "utf8")));
      res.writeHead(200, { "Content-Type": type + "; charset=utf-8", "Cache-Control": "no-store" });
      res.end(contents.join(""));
    };
  }

  // Varias pestañas pueden consultar a la vez: compartir solo la lectura
  // en curso, nunca el resultado (ni los errores) tras una edición.
  let pending;
  routes["GET /api/version"] = async (req, res) => {
    pending ??= Promise.all(files.map(async file => (await stat(file)).mtimeMs))
      .finally(() => { pending = undefined; });
    const times = await pending;
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify({ version, ui: Math.max(...times) }));
  };
  return routes;
}
