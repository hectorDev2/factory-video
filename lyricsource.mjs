// Letra OFICIAL con tiempos (LRCLIB, base abierta) y su alineación con lo que se oye en el audio.
// Sirve para que los subtítulos digan exactamente lo que dice la canción, no lo que la transcripción cree oír.

const API = "https://lrclib.net/api";
const UA = { "User-Agent": "video-factory (letras de canciones)" };

const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9ñ]+/g, "");
const clean = (s) => String(s ?? "").replace(/\(.*?(feat|ft|official|video|remaster|live|lyrics|audio).*?\)|\[.*?\]/gi, " ").replace(/\s+/g, " ").trim();

async function getJson(url) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) });
  if (!r.ok) return null;
  return r.json();
}

// «[01:23.45] texto» → { t: 83.45, text }
export function parseLrc(lrc) {
  const out = [];
  for (const line of String(lrc ?? "").split("\n")) {
    const m = line.match(/^\[(\d+):(\d+(?:\.\d+)?)\]\s*(.*)$/);
    if (m) out.push({ t: Number(m[1]) * 60 + Number(m[2]), text: m[3].trim() });
  }
  return out;
}

/** Busca la letra con tiempos de una canción. Devuelve null si no hay. */
export async function findOfficial({ artist, title, duration }) {
  const a = clean(artist), t = clean(title);
  if (!t) return null;
  const q = (o) => new URLSearchParams(o).toString();
  let hit = null;
  try {
    if (a) hit = await getJson(`${API}/get?${q({ artist_name: a, track_name: t, ...(duration ? { duration: String(Math.round(duration)) } : {}) })}`);
    if (!hit?.syncedLyrics) {
      const list = (await getJson(`${API}/search?${q({ track_name: t, ...(a ? { artist_name: a } : {}) })}`)) ?? [];
      hit = list.filter((x) => x.syncedLyrics).sort((x, y) => Math.abs((x.duration ?? 0) - (duration ?? 0)) - Math.abs((y.duration ?? 0) - (duration ?? 0)))[0] ?? null;
    }
  } catch { return null; }
  if (!hit?.syncedLyrics) return null;
  // si la duración difiere mucho, probablemente es otra versión (remix, en vivo): avisa pero la devuelve
  const drift = duration && hit.duration ? Math.abs(hit.duration - duration) : 0;
  return { lines: parseLrc(hit.syncedLyrics).filter((l) => l.text), artist: hit.artistName, title: hit.trackName, duration: hit.duration ?? null, drift };
}

const tokens = (text) => String(text).split(/\s+/).map((w) => ({ raw: w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}'’]+$/gu, ""), n: norm(w) })).filter((w) => w.n);

/**
 * Pone los tiempos reales de la voz a las palabras de la letra oficial.
 * @param lines  líneas oficiales con tiempo absoluto de la canción
 * @param words  transcripción del fragmento (tiempos relativos al fragmento)
 * @param start  segundo de la canción donde empieza el fragmento
 * @param dur    duración del fragmento
 * @returns { words, fidelity, coverage, matched, heard, official }
 *   fidelity = qué parte de lo que se oyó confirma la letra oficial · coverage = qué parte de la letra oficial se encontró en el audio
 */
export function alignOfficial({ lines, words, start, dur, anchors, trustLines = true }) {
  const inWin = lines.map((l, i) => ({ ...l, end: lines[i + 1]?.t ?? l.t + 4 })).filter((l) => l.t >= start - 1.2 && l.t < start + dur);
  const off = [];
  for (const l of inWin) for (const tk of tokens(l.text)) off.push({ ...tk, lineStart: Math.max(0, l.t - start), lineEnd: Math.min(dur, l.end - start) });
  const heard = words.map((w) => ({ n: norm(w.text), start: w.start, end: w.end })).filter((w) => w.n);
  if (!off.length || !heard.length) return { words: [], fidelity: 0, coverage: 0, matched: 0, heard: heard.length, official: off.length };

  // LCS entre palabras oficiales y oídas (comparación exacta o casi: una letra de diferencia en palabras largas)
  const same = (a, b) => a === b || (a.length > 4 && b.length > 4 && (a.startsWith(b) || b.startsWith(a) || lev1(a, b)));
  const n = off.length, m = heard.length, dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = same(off[i].n, heard[j].n) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const time = new Array(n).fill(null), got = new Array(n).fill(false);
  let i = 0, j = 0, matched = 0;
  while (i < n && j < m) {
    if (same(off[i].n, heard[j].n) && dp[i][j] === dp[i + 1][j + 1] + 1) { time[i] = { start: heard[j].start, end: heard[j].end }; got[i] = true; matched++; i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
  }
  // las que no se oyeron: se reparten DENTRO de su línea. La voz canta al comienzo de la línea (no ocupa todo el hueco hasta la siguiente),
  // así que se estima ~0,42 s por palabra desde el inicio de la línea y se apoya en las palabras sí oídas de esa misma línea.
  for (let i0 = 0; i0 < n;) {
    let i1 = i0; while (i1 + 1 < n && off[i1 + 1].lineStart === off[i0].lineStart) i1++;
    const L = off[i0], cnt = i1 - i0 + 1, span = Math.max(L.lineEnd - L.lineStart, 0.8);
    const lEnd = L.lineStart + Math.min(Math.max(cnt * 0.42, 0.8), Math.max(span - 0.15, 0.8));
    for (let k = i0; k <= i1; k++) {
      if (time[k]) continue;
      let a = k - 1; while (a >= i0 && !time[a]) a--;
      let b = k + 1; while (b <= i1 && !time[b]) b++;
      const run = b - a - 1, pos = k - a - 1;
      let t0 = a >= i0 ? time[a].end : L.lineStart, t1 = b <= i1 ? time[b].start : lEnd;
      if (a < i0 && b <= i1) t0 = Math.max(L.lineStart, t1 - run * 0.5);          // sin ancla antes: pegado a la que sigue
      if (b > i1 && a >= i0) t1 = Math.min(Math.max(lEnd, t0 + 0.2), t0 + run * 0.5); // sin ancla después: no se estira hasta la línea siguiente
      const step = Math.max((t1 - t0) / run, 0.08);
      time[k] = { start: Math.min(t0 + step * pos, dur - 0.1), end: Math.min(t0 + step * (pos + 1), dur) };
    }
    i0 = i1 + 1;
  }
  // Puntos fijos de alta precisión (Parakeet, 0,08 s): las palabras de la letra que también oyó Parakeet, cerca de donde las puso el motor
  // principal, toman su tiempo exacto, y las que quedan entre dos puntos fijos de un mismo verso se reparten entre ellos.
  const fixed = new Array(n).fill(false);
  if (anchors?.length) {
    const hv = anchors.map((w) => ({ n: norm(w.text), start: w.start, end: w.end })).filter((w) => w.n);
    const n2 = hv.length, d2 = Array.from({ length: n + 1 }, () => new Uint16Array(n2 + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = n2 - 1; j >= 0; j--) d2[i][j] = same(off[i].n, hv[j].n) ? d2[i + 1][j + 1] + 1 : Math.max(d2[i + 1][j], d2[i][j + 1]);
    for (let i = 0, j = 0; i < n && j < n2;) {
      if (same(off[i].n, hv[j].n) && d2[i][j] === d2[i + 1][j + 1] + 1) {
        if (Math.abs(hv[j].start - time[i].start) <= 1.3) { time[i] = { start: hv[j].start, end: Math.max(hv[j].end, hv[j].start + 0.08) }; fixed[i] = true; }
        i++; j++;
      } else if (d2[i + 1][j] >= d2[i][j + 1]) i++; else j++;
    }
    // dentro de cada verso, las palabras sin punto fijo entre dos puntos fijos se reparten linealmente
    for (let i0 = 0; i0 < n;) {
      let i1 = i0; while (i1 + 1 < n && off[i1 + 1].lineStart === off[i0].lineStart) i1++;
      const idx = []; for (let k = i0; k <= i1; k++) if (fixed[k]) idx.push(k);
      for (let q = 0; q + 1 < idx.length; q++) {
        const a = idx[q], b = idx[q + 1], mid = b - a - 1;
        if (!mid) continue;
        const slot = Math.max((time[b].start - time[a].end) / mid, 0.06);
        for (let k = a + 1; k < b; k++) { const st = Math.min(time[a].end + slot * (k - a - 1), time[b].start - 0.05); time[k] = { start: Math.max(st, time[a].end), end: Math.max(st, time[a].end) + Math.min(slot, 0.6) }; }
      }
      i0 = i1 + 1;
    }
  }

  // Anclaje a la letra oficial: Whisper adelanta o atrasa las palabras (hasta ~1,5 s). El inicio de cada verso en la letra oficial
  // está sincronizado a mano, así que cada verso se mueve para que su primera palabra caiga ahí; el reparto interno sale del audio.
  let shiftSum = 0, shiftN = 0;
  if (trustLines) for (let i0 = 0; i0 < n;) {
    let i1 = i0; while (i1 + 1 < n && off[i1 + 1].lineStart === off[i0].lineStart) i1++;
    const fx = []; for (let k = i0; k <= i1; k++) if (fixed[k]) fx.push(k);
    if (fx.length) {   // el verso tiene puntos fijos de Parakeet: mandan ellos; lo anterior se reparte desde el inicio del verso, lo posterior se ordena
      const f = fx[0];
      if (f > i0) { const t0 = off[i0].lineStart, t1 = time[f].start, slot = Math.max((t1 - t0) / (f - i0), 0.06); for (let k = i0; k < f; k++) time[k] = { start: Math.max(0, t0 + slot * (k - i0)), end: t0 + slot * (k - i0 + 1) }; }
      let prevEnd = time[fx.at(-1)].end;
      for (let k = fx.at(-1) + 1; k <= i1; k++) { if (time[k].start < prevEnd) { const d = prevEnd - time[k].start; time[k] = { start: time[k].start + d, end: time[k].end + d }; } prevEnd = time[k].end; }
      i0 = i1 + 1; continue;
    }
    const first = time[i0], shift = off[i0].lineStart - first.start;
    if (!fixed[i0] && Math.abs(shift) > 0.12 && Math.abs(shift) <= 2.2 && off[i0].lineStart > 0.2) {
      for (let k = i0; k <= i1; k++) { time[k] = { start: Math.max(0, time[k].start + shift), end: Math.max(0.05, time[k].end + shift) }; }
      shiftSum += shift; shiftN++;
    }
    i0 = i1 + 1;
  }
  const out = off.map((w, k) => ({ text: w.raw, start: Math.max(0, time[k].start), end: Math.max(time[k].end, time[k].start + 0.08) }));
  for (let k = 1; k < out.length; k++) if (out[k].start < out[k - 1].start) out[k].start = out[k - 1].start; // nunca hacia atrás
  return { words: out, meta: off.map((w, k) => ({ line: w.lineStart, heard: got[k] })), fidelity: Math.round((matched / heard.length) * 100), coverage: Math.round((matched / off.length) * 100), matched, heard: heard.length, official: off.length };
}

/**
 * Letra pegada por la persona (sin tiempos): busca en qué parte de ella canta el fragmento y le pone un tiempo aproximado a cada verso.
 * La letra puede ser de la canción entera: solo se queda con los versos que se oyen. Devuelve null si casi nada coincide.
 * @returns { lines: [{t, text}] (t relativo al fragmento), rows: textos de esos versos, matched }
 */
export function locateLyrics({ text, words }) {
  const rows = String(text ?? "").split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !/^[\[(].*[\])]$/.test(s));
  const off = []; rows.forEach((row, li) => tokens(row).forEach((tk) => off.push({ ...tk, li })));
  const heard = (words ?? []).map((w) => ({ n: norm(w.text), start: w.start })).filter((w) => w.n);
  if (!off.length || !heard.length) return null;
  const same = (a, b) => a === b || (a.length > 4 && b.length > 4 && (a.startsWith(b) || b.startsWith(a) || lev1(a, b)));
  const n = off.length, m = heard.length, dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = same(off[i].n, heard[j].n) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const pairs = [];
  for (let i = 0, j = 0; i < n && j < m;) {
    if (same(off[i].n, heard[j].n) && dp[i][j] === dp[i + 1][j + 1] + 1) { pairs.push({ i, j }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
  }
  if (pairs.length < 4) return null;
  // el tramo de la letra donde se concentran las coincidencias (ignora aciertos sueltos fuera de él)
  // los versos de los bordes con una sola palabra suelta en común no cuentan (suelen ser aciertos por casualidad)
  const hits = new Map(), size = new Map();
  for (const p of pairs) hits.set(off[p.i].li, (hits.get(off[p.i].li) ?? 0) + 1);
  for (const o of off) size.set(o.li, (size.get(o.li) ?? 0) + 1);
  const solid = (li) => (hits.get(li) ?? 0) >= Math.max(2, Math.ceil((size.get(li) ?? 1) * 0.4));
  let li0 = off[pairs[0].i].li, li1 = off[pairs.at(-1).i].li;
  while (li0 < li1 && !solid(li0)) li0++;
  while (li1 > li0 && !solid(li1)) li1--;
  const t = new Map();
  for (const p of pairs) { const li = off[p.i].li; if (li >= li0 && li <= li1 && !t.has(li)) t.set(li, heard[p.j].start); }
  const lines = [];
  for (let li = li0; li <= li1; li++) {
    let time = t.get(li);
    if (time == null) {   // verso que no se oyó: se reparte entre el anterior y el siguiente con tiempo
      let a = li - 1; while (a >= li0 && !t.has(a)) a--;
      let b = li + 1; while (b <= li1 && !t.has(b)) b++;
      const ta = a >= li0 ? t.get(a) : null, tb = b <= li1 ? t.get(b) : null;
      time = ta != null && tb != null ? ta + ((tb - ta) * (li - a)) / (b - a) : ta != null ? ta + 3 * (li - a) : Math.max(0, (tb ?? 0) - 3 * (b - li));
    }
    lines.push({ t: Math.max(0, Math.round(time * 100) / 100), text: rows[li] });
  }
  for (let k = 1; k < lines.length; k++) if (lines[k].t < lines[k - 1].t) lines[k].t = lines[k - 1].t;
  return { lines, rows: lines.map((l) => l.text), matched: pairs.length };
}

// ¿difieren en una sola letra? (para tolerar «cantaba» / «cantava»)
function lev1(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, diff = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++diff > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return diff + (a.length - i) + (b.length - j) <= 1;
}
