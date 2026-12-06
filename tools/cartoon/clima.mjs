// Clima: capas que se ponen ENCIMA de cualquier escenario (tinte de luz + partículas animadas, deterministas en t).
//   capaClima(def, { w, h, floorY, t, seed }) → formas (profundidad 480+ para lo que cae, 500 para el tinte; charcos sobre el suelo)
// def sale de la biblioteca (climas.json): { tinte:{color,alpha}, gotas:{n,largo,caida,viento,color,grosor}, copos:{…}, bandas:{…}, relampago:{cada,dura}, charcos }.
const lcg = (seed) => { let s = (seed * 2654435761) % 2147483647 || 1; return () => ((s = (s * 48271) % 2147483647) / 2147483647); };
const ell = (cx, cy, rx, ry) => `M${(cx - rx).toFixed(1)},${cy.toFixed(1)} a${rx.toFixed(1)},${ry.toFixed(1)} 0 1 0 ${(2 * rx).toFixed(1)},0 a${rx.toFixed(1)},${ry.toFixed(1)} 0 1 0 ${(-2 * rx).toFixed(1)},0 Z`;
const mod = (a, b) => ((a % b) + b) % b;

export function capaClima(def, { w = 1920, h = 1080, floorY = 900, t = 0, seed = 1 } = {}) {
  const out = [];
  if (!def) return out;
  if (def.gotas) {
    const g = def.gotas, r = lcg(seed + 11), dx = (g.viento / g.caida) * g.largo;
    for (let i = 0; i < g.n; i++) {
      const x0 = r() * (w + g.viento), y0 = r() * (h + g.largo), v = 0.85 + 0.3 * r(), y = mod(y0 + g.caida * v * t, h + g.largo) - g.largo, x = mod(x0 + g.viento * v * t, w + g.viento) - g.viento * 0.4;
      out.push({ d: `M${x.toFixed(1)},${y.toFixed(1)} l${dx.toFixed(1)},${g.largo}`, stroke: g.color, lw: g.grosor, alpha: 0.55 * v, depth: 501 });
    }
  }
  if (def.copos) {
    const c = def.copos, r = lcg(seed + 23);
    for (let i = 0; i < c.n; i++) {
      const x0 = r() * w, y0 = r() * h, ph = r() * 6.28, v = 0.6 + 0.8 * r(), y = mod(y0 + c.caida * v * t, h + 20) - 10, x = mod(x0 + Math.sin(t * 1.3 + ph) * c.deriva, w);
      out.push({ d: ell(x, y, c.radio * v, c.radio * v), fill: c.color, alpha: 0.5 + 0.4 * v / 1.4, depth: 501 });
    }
  }
  if (def.bandas) {
    const b = def.bandas, r = lcg(seed + 37);
    for (let i = 0; i < b.n; i++) { const y = floorY - 40 - i * 90 - r() * 40, x = mod(r() * w + b.velocidad * t * (1 + i * 0.3), w * 1.4) - w * 0.2; out.push({ d: ell(x, y, w * 0.45, 46 + r() * 30), fill: b.color, alpha: b.alpha, depth: 499 }); }
  }
  if (def.charcos) {   // anillos que se abren y se desvanecen sobre el suelo (bajo los personajes)
    const r = lcg(seed + 41);
    for (let i = 0; i < 9; i++) { const x = r() * w, y = floorY + 20 + r() * Math.max(10, h - floorY - 40), ph = mod(t * 0.9 + r(), 1); out.push({ d: ell(x, y, 8 + 34 * ph, (8 + 34 * ph) * 0.26), stroke: "#e8f1ff", lw: 2, alpha: 0.5 * (1 - ph), depth: -8 }); }
  }
  if (def.tinte) out.push({ d: `M0,0 H${w} V${h} H0 Z`, fill: def.tinte.color, alpha: def.tinte.alpha, depth: 500 });
  if (def.relampago) { const ph = mod(t, def.relampago.cada) / def.relampago.dura; if (ph < 1) out.push({ d: `M0,0 H${w} V${h} H0 Z`, fill: "#f4f8ff", alpha: 0.55 * (1 - ph), depth: 502 }); }
  return out;
}
