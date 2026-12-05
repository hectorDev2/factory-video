#!/usr/bin/env node
// Recursos 3D gratis y CC0 de Poly Haven (https://polyhaven.com): HDRIs (luz y cielo), texturas PBR y modelos glTF.
// CC0 = dominio público: se pueden usar en trabajos de clientes sin pedir permiso ni dar crédito (se agradece en CREDITS).
// API pública sin clave (https://api.polyhaven.com). Idea tomada de mcp-for-blender (ahujasid); este código es propio.
//
//   node tools/polyhaven.mjs buscar <hdris|textures|models> "<palabras>" [--n 12]
//        → id · nombre · categorías (las palabras se buscan en id, nombre, categorías y etiquetas; en inglés)
//   node tools/polyhaven.mjs bajar <id> [--res 1k|2k|4k] [--out carpeta] [--fmt hdr|exr|jpg|png]
//        → HDRI: <id>_<res>.hdr · textura: diffuse, normal (GL), roughness, AO, displacement · modelo: <id>.gltf + texturas
//        Por defecto 1k (de sobra para video 1080p) en <carpeta>/polyhaven/<id>/. Se guarda una copia en la caché de la
//        fábrica (.cache/polyhaven) para no bajar dos veces lo mismo.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const API = "https://api.polyhaven.com";
const UA = { "User-Agent": "video-factory/1.0" }; // Poly Haven pide un User-Agent propio
const CACHE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".cache", "polyhaven");
const TYPES = { hdris: "hdris", hdri: "hdris", textures: "textures", texture: "textures", models: "models", model: "models" };
const MAPS = { Diffuse: "diffuse", nor_gl: "normal_gl", Rough: "roughness", AO: "ao", Displacement: "displacement", arm: "arm" };

async function getJson(url) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`Poly Haven respondió ${r.status} (${url})`);
  return r.json();
}
async function download(url, file) {
  const cached = path.join(CACHE, new URL(url).pathname.replace(/^\/file\/ph-assets\//, ""));
  if (!fs.existsSync(cached)) {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(180000) });
    if (!r.ok) throw new Error(`no pude bajar ${url} (${r.status})`);
    fs.mkdirSync(path.dirname(cached), { recursive: true });
    fs.writeFileSync(cached + ".part", Buffer.from(await r.arrayBuffer()));
    fs.renameSync(cached + ".part", cached);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.copyFileSync(cached, file);
  return file;
}

/** → [{ id, name, categories, tags }] ordenados por cuántas palabras coinciden y luego por popularidad. */
export async function buscar(tipo, query = "", n = 12) {
  const t = TYPES[tipo];
  if (!t) throw new Error("tipo: hdris, textures o models");
  const all = await getJson(`${API}/assets?t=${t}`);
  const words = String(query).toLowerCase().split(/[\s,]+/).filter(Boolean);
  return Object.entries(all)
    .map(([id, a]) => {
      const hay = [id, a.name, ...(a.categories ?? []), ...(a.tags ?? [])].join(" ").toLowerCase();
      return { id, name: a.name, categories: a.categories ?? [], tags: a.tags ?? [], hits: words.filter((w) => hay.includes(w)).length, pop: a.download_count ?? 0 };
    })
    .filter((x) => !words.length || x.hits)
    .sort((a, b) => b.hits - a.hits || b.pop - a.pop)
    .slice(0, n)
    .map(({ hits, pop, ...x }) => x);
}

/** Baja un recurso a <out>/polyhaven/<id>/ → { id, type, files: [rutas], license: "CC0" } */
export async function bajar(id, { res = "1k", out = ".", fmt } = {}) {
  if (!/^[a-z0-9_-]+$/i.test(id)) throw new Error("id no válido");
  const info = await getJson(`${API}/info/${id}`), files = await getJson(`${API}/files/${id}`);
  const dir = path.join(out, "polyhaven", id), got = [];
  const pick = (byRes) => byRes?.[res] ?? byRes?.["1k"] ?? Object.values(byRes ?? {})[0];
  if (files.hdri) {
    const r = pick(files.hdri), f = r?.[fmt ?? "hdr"] ?? r?.hdr ?? r?.exr;
    if (!f) throw new Error("ese HDRI no tiene archivo en esa resolución");
    got.push(await download(f.url, path.join(dir, path.basename(new URL(f.url).pathname))));
  } else if (files.gltf && info.type === 2) {
    const g = pick(files.gltf)?.gltf;
    if (!g) throw new Error("ese modelo no tiene glTF");
    got.push(await download(g.url, path.join(dir, path.basename(new URL(g.url).pathname))));
    for (const [rel, f] of Object.entries(g.include ?? {})) got.push(await download(f.url, path.join(dir, rel)));
  } else {
    for (const [k, name] of Object.entries(MAPS)) {
      const r = pick(files[k]), f = r?.[fmt ?? "jpg"] ?? r?.jpg ?? r?.png;
      if (f) got.push(await download(f.url, path.join(dir, `${id}_${name}_${res}${path.extname(new URL(f.url).pathname)}`)));
    }
  }
  fs.writeFileSync(path.join(dir, "LICENCIA.txt"), `«${info.name}» de Poly Haven (https://polyhaven.com/a/${id}), autores: ${Object.keys(info.authors ?? {}).join(", ")}. Licencia CC0 (dominio público).\n`);
  return { id, name: info.name, type: ["hdri", "texture", "model"][info.type] ?? "?", files: got, license: "CC0" };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, a, b] = process.argv.slice(2), opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
  try {
    if (cmd === "buscar" || cmd === "search") for (const x of await buscar(a, b ?? "", Number(opt("n", 12)))) console.log(`${x.id} · ${x.name} · ${x.categories.join(", ")}`);
    else if (cmd === "bajar" || cmd === "get") { const r = await bajar(a, { res: opt("res", "1k"), out: opt("out", "."), fmt: opt("fmt") }); console.log(`${r.type} «${r.name}» (CC0):`); r.files.forEach((f) => console.log("  " + f)); }
    else { console.log(fs.readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 11).join("\n")); process.exit(cmd ? 2 : 0); }
  } catch (e) { console.error("✗ " + e.message); process.exit(1); }
}
