// Layout Pass: dibuja el contrato visual de cada escena (direccion.json) como un esquema, SIN arte: dónde está cada sujeto,
// cuánto ocupa, a qué profundidad, hacia dónde mira, qué no puede tapar a qué y la zona que tapa la app. Se aprueba junto con
// la historia, antes de que Codex programe nada: resolver la composición antes de gastar en acabados.
//   import { layoutSVG } from "./tools/layout.mjs";  fs.writeFileSync("layout.svg", layoutSVG(direccion))

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const DEPTH = { frente: { fill: "#2b2b2b", op: 0.92 }, medio: { fill: "#6b6b6b", op: 0.8 }, fondo: { fill: "#a9a9a9", op: 0.7 } };
const KIND = { personaje: "#1f6feb", criatura: "#b3261e", objeto: "#8a6d1f" };
const wrap = (t, n) => { const w = String(t ?? "").split(/\s+/), out = [""]; for (const x of w) { if ((out.at(-1) + " " + x).trim().length > n) out.push(x); else out[out.length - 1] = (out.at(-1) + " " + x).trim(); } return out; };

/** direccion → SVG con un panel 9:16 por escena (o 16:9 si vertical=false). */
export function layoutSVG(direction, { vertical = true, cols = 6, pw = 180 } = {}) {
  const scenes = direction?.scenes ?? [];
  const ph = vertical ? Math.round(pw * 16 / 9) : Math.round(pw * 9 / 16), cap = 92, gap = 14;
  const rows = Math.ceil(scenes.length / cols), W = cols * (pw + gap) + gap, H = rows * (ph + cap + gap) + gap + 30;
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="system-ui, sans-serif">`,
    `<rect width="${W}" height="${H}" fill="#f4f1ea"/>`,
    `<text x="${gap}" y="20" font-size="13" fill="#333">Layout de «${esc(direction?.title ?? direction?.logline?.slice(0, 60) ?? "")}» · azul = personaje · rojo = criatura · ocre = objeto · más oscuro = más cerca · flecha = mirada · rojo punteado = la app lo tapa</text>`];
  scenes.forEach((sc, i) => {
    const ox = gap + (i % cols) * (pw + gap), oy = 30 + gap + Math.floor(i / cols) * (ph + cap + gap);
    const X = (v) => ox + v * pw, Y = (v) => oy + v * ph;
    parts.push(`<g><rect x="${ox}" y="${oy}" width="${pw}" height="${ph}" fill="#fff" stroke="#999"/>`);
    // zona segura (la app tapa lo de fuera)
    if (vertical) parts.push(`<rect x="${X(0.06)}" y="${Y(0.15)}" width="${pw * 0.77}" height="${ph * 0.63}" fill="none" stroke="#d33" stroke-dasharray="3 3" stroke-width="0.8"/>`);
    const subs = [...(sc.subjects ?? [])].sort((a, b) => ["fondo", "medio", "frente"].indexOf(a.depth) - ["fondo", "medio", "frente"].indexOf(b.depth));
    const pos = Object.fromEntries(subs.map((s) => [s.id, s]));
    for (const s of subs) {
      const d = DEPTH[s.depth] ?? DEPTH.medio, col = KIND[s.kind] ?? "#555";
      const h = Math.max(0.05, Math.min(1.2, s.h)) * ph, w = h * (s.kind === "objeto" ? 0.6 : s.visible === "cara" ? 0.75 : s.visible === "busto" ? 0.7 : 0.38);
      const head = s.kind === "objeto" ? 0 : Math.min(w * 0.55, h * (s.visible === "cara" ? 0.6 : s.visible === "busto" ? 0.35 : 0.14));
      const cx = X(s.x), cy = Y(s.y);
      // cuerpo: desde la cara hacia abajo; la cara (x, y) es el centro de la cabeza
      parts.push(`<rect x="${cx - w / 2}" y="${cy - head / 2}" width="${w}" height="${h}" rx="6" fill="${d.fill}" fill-opacity="${d.op * 0.55}" stroke="${col}" stroke-width="1.5"/>`);
      if (head) parts.push(`<circle cx="${cx}" cy="${cy}" r="${head / 2}" fill="${d.fill}" fill-opacity="${d.op}" stroke="${col}" stroke-width="1.5"/>`);
      if (s.id === sc.focus) parts.push(`<circle cx="${cx}" cy="${cy}" r="${(head || w) / 2 + 5}" fill="none" stroke="#f5a400" stroke-width="2"/>`);
      const t = pos[s.lookAt];
      if (t && t !== s) { const ex = X(t.x), ey = Y(t.y), dx = ex - cx, dy = ey - cy, L = Math.hypot(dx, dy) || 1, k = Math.min(1, (head / 2 + 22) / L);
        parts.push(`<line x1="${cx}" y1="${cy}" x2="${cx + dx * k}" y2="${cy + dy * k}" stroke="${col}" stroke-width="1.6" marker-end="url(#a)"/>`); }
      else if (s.lookAt === "camara") parts.push(`<circle cx="${cx}" cy="${cy}" r="3" fill="#fff" stroke="${col}"/>`);
      parts.push(`<text x="${cx}" y="${cy - (head || 10) / 2 - 4}" font-size="9" text-anchor="middle" fill="${col}" font-weight="600">${esc(s.id)}</text>`);
      parts.push(`<text x="${cx}" y="${cy + h - head / 2 - 4}" font-size="7.5" text-anchor="middle" fill="#fff">${esc(s.expression)}</text>`);
    }
    for (const [a, b] of sc.noTouch ?? []) { const A = pos[a], B = pos[b]; if (A && B) parts.push(`<line x1="${X(A.x)}" y1="${Y(A.y)}" x2="${X(B.x)}" y2="${Y(B.y)}" stroke="#d33" stroke-dasharray="2 3" stroke-width="1"/>`); }
    parts.push(`<rect x="${ox}" y="${oy}" width="26" height="18" fill="#111"/><text x="${ox + 13}" y="${oy + 13}" font-size="11" fill="#fff" text-anchor="middle">${String(i + 1).padStart(2, "0")}</text>`);
    parts.push(`<text x="${ox + pw - 4}" y="${oy + 13}" font-size="8" fill="#555" text-anchor="end">${esc(sc.size ?? "")} · ${esc(sc.angle ?? "")}</text>`);
    const lines = [...wrap(sc.intent ?? sc.idea, 36).slice(0, 3), ...((sc.occlusions ?? []).filter((o) => !o.allowed).slice(0, 2).map((o) => `✗ ${o.front} no tapa a ${o.back}`)), `→ ${sc.link ?? ""}`];
    lines.slice(0, 6).forEach((l, k) => parts.push(`<text x="${ox}" y="${oy + ph + 13 + k * 13}" font-size="9.5" fill="${l.startsWith("✗") ? "#b3261e" : "#222"}">${esc(l)}</text>`));
    parts.push(`</g>`);
  });
  parts.splice(1, 0, `<defs><marker id="a" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#333"/></marker></defs>`);
  parts.push("</svg>");
  return parts.join("\n");
}

// Caja aproximada (fracciones del cuadro) de un sujeto del contrato, igual que en el dibujo del layout.
const box = (s) => { const h = s.h, w = h * (16 / 9) * (s.visible === "cara" ? 0.75 : s.visible === "busto" ? 0.7 : 0.38), head = s.visible === "cara" ? 0.6 * h : s.visible === "busto" ? 0.35 * h : 0.14 * h; return [s.x - w / 2, s.y - head / 2, s.x + w / 2, s.y - head / 2 + h]; };

/** Errores del contrato que se ven sin dibujar nada: caras fuera de zona segura, miradas al revés, foco inexistente. */
export function contractIssues(direction, { vertical = true } = {}) {
  const out = [];
  (direction?.scenes ?? []).forEach((sc, i) => {
    const n = i + 1, ids = new Set((sc.subjects ?? []).map((s) => s.id));
    if (sc.focus && !ids.has(sc.focus)) out.push(`Escena ${n}: el foco «${sc.focus}» no está entre los sujetos.`);
    for (const s of sc.subjects ?? []) {
      if (vertical && s.kind !== "objeto" && (s.x < 0.07 || s.x > 0.83 || s.y < 0.15 || s.y > 0.78)) out.push(`Escena ${n}: la cara de ${s.id} (${s.x}, ${s.y}) queda donde la app la tapa.`);
      for (const o of sc.subjects ?? []) {
        if (o === s || o.kind === "objeto" || s.kind === "objeto" || o.id < s.id) continue;
        const allowed = (sc.occlusions ?? []).some((c) => c.allowed && [c.front, c.back].includes(s.id) && [c.front, c.back].includes(o.id));
        const [a, b] = [box(s), box(o)], ix = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), iy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
        if (!allowed && ix > 0 && iy > 0 && ix * iy > 0.3 * Math.min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1]))) out.push(`Escena ${n}: ${s.id} y ${o.id} se enciman (más del 30 % de uno tapa al otro): sepáralos o declara la oclusión.`);
      }
      const t = (sc.subjects ?? []).find((o) => o.id === s.lookAt);
      if (t && Math.abs(t.x - s.x) > 0.08 && ["izquierda", "derecha"].includes(s.facing) && (t.x > s.x) !== (s.facing === "derecha")) out.push(`Escena ${n}: ${s.id} mira a ${t.id} pero está girado al lado contrario.`);
    }
  });
  return out;
}
