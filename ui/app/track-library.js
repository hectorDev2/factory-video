
// ---------- carga ----------
// ----- canciones generadas con código -----
function initSongGen() {
  const st = state.songStyles ?? [];
  $("#gsKey").innerHTML = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"].map((k) => `<option${k === "A" ? " selected" : ""}>${k}</option>`).join("");
  const fillClients = () => { const c = $("#gaClient"); if (!c) return; const prev = c.value || localGet("factory.client"); c.innerHTML = `<option value="">— elige un cliente —</option>`; for (const n of state.clients) c.add(new Option(n, n)); if (state.clients.includes(prev)) c.value = prev; };
  fillClients(); state.refillGen = fillClients;
  $("#gaGo").onclick = async () => {
    const client = $("#gaClient").value; if (!client) return toast("Elige para qué cliente es la música: Claude necesita ver su web y su contenido.", true);
    const btn = $("#gaGo"); btn.disabled = true; btn.textContent = "La IA está componiendo… (≈15 s)";
    try {
      const r = await api("/api/music/compose", { client, hint: $("#gaHint").value, songSeconds: $("#gaDur").value, videoSeconds: $("#duration")?.value ? parseInt($("#duration").value) : 20, format: $("#format")?.value, model: $("#gaModel").value, notes: $("#notes")?.value ?? "", brand: $("#brand")?.value ?? "" });
      await load(r.id);
      showNewSong(r.id, r.why);
    } catch (e) { toast(e.message, true); }
    btn.disabled = false; btn.textContent = "✨ Crear la música";
  };
  $("#gsDice").onclick = () => { $("#gsSeed").value = 1 + Math.floor(Math.random() * 9999); };
  $("#gsGo").onclick = async () => {
    const btn = $("#gsGo"); btn.disabled = true; btn.textContent = "Creando…";
    try {
      const r = await api("/api/music/generate", { style: $("#gsStyle").value, bpm: $("#gsBpm").value, key: $("#gsKey").value, scale: $("#gsScale").value, dur: $("#gsDur").value, seed: $("#gsSeed").value, name: $("#gsName").value });
      $("#gsName").value = "";
      await load(r.id);
      showNewSong(r.id);
    } catch (e) { toast(e.message, true); }
    btn.disabled = false; btn.textContent = "Crear canción";
  };
}

async function load(selectId) {
  Object.assign(state, await api("/api/state"));
  if (!state.client) { const c = localGet("factory.client"); if (c && state.clients.includes(c)) state.client = c; }
  renderClientChrome(); renderSideFoot(); renderList(); state.refillGen?.();
  if (wz.inited) jobFields();
  if (selectId) await selectTrack(selectId);
  if (state.tab === "musica") drawLocalMatches();
}

function renderList() {
  const box = $("#tracks"); box.innerHTML = "";
  if (!state.tracks.length) box.innerHTML = '<p class="hint" style="padding:12px">Aún no hay canciones. Busca una arriba o copia archivos a music/.</p>';
  const filter = ($("#libFilter").value || "").trim().toLowerCase();
  const shown = state.tracks.filter((t) => !filter || `${t.artist ?? ""} ${t.title ?? t.id}`.toLowerCase().includes(filter));
  $("#libCount").textContent = `Tus canciones · ${state.tracks.length}`;

  // Agrupadas por artista principal (el primero de "J Balvin, Bad Bunny"), en orden alfabético.
  const groups = new Map();
  for (const t of shown) {
    const main = (t.artist ?? "").split(/,|&| feat\.? | ft\.? | x /i)[0].trim() || "Sin artista";
    if (!groups.has(main)) groups.set(main, []);
    groups.get(main).push(t);
  }
  const open = JSON.parse(localGet("factory.closed") ?? "[]");
  for (const [artist, tracks] of [...groups].sort(([a], [b]) => (a === "Sin artista") - (b === "Sin artista") || a.localeCompare(b, "es"))) {
    const g = document.createElement("details");
    g.className = "artist-group";
    g.open = filter || !open.includes(artist) || tracks.some((t) => t.id === state.track?.id);
    g.innerHTML = `<summary><span class="avatar"></span><b></b><small></small></summary>`;
    g.querySelector(".avatar").textContent = artist.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
    g.querySelector("b").textContent = artist;
    g.querySelector("small").textContent = tracks.length;
    g.ontoggle = () => {
      if (filter) return;
      const closed = new Set(JSON.parse(localGet("factory.closed") ?? "[]"));
      g.open ? closed.delete(artist) : closed.add(artist);
      localSet("factory.closed", JSON.stringify([...closed]));
    };
    for (const t of tracks.sort((a, b) => (a.title ?? a.id).localeCompare(b.title ?? b.id, "es"))) {
      const b = document.createElement("button");
      b.className = "track" + (state.track?.id === t.id ? " on" : "");
      b.innerHTML = `<b></b><small></small>`;
      b.querySelector("b").textContent = t.title ?? t.id;
      const others = (t.artist ?? "").includes(",") ? `con ${t.artist.split(",").slice(1).join(",").trim()} · ` : "";
      b.querySelector("small").textContent = `${others}${fmt(t.duration).slice(0, -3)} · hook ${fmt(t.hook ?? 0).slice(0, -3)}`;
      if (t.experimental) b.querySelector("b").insertAdjacentHTML("beforeend", '<span class="badge">exp</span>');
      if (t.generated) b.querySelector("b").insertAdjacentHTML("beforeend", '<span class="badge">código</span>');
      b.onclick = () => selectTrack(t.id);
      g.append(b);
    }
    box.append(g);
  }
  if (state.tracks.length && !shown.length) box.innerHTML = `<p class="hint" style="padding:12px">Nada coincide con “${filter.replace(/[<&]/g, "")}”.</p>`;
}
function localGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function localSet(k, v) { try { localStorage.setItem(k, v); } catch {} }
$("#libFilter").oninput = renderList;

async function selectTrack(id) {
  stop();
  const track = state.tracks.find((t) => t.id === id); if (!track) return;
  initWizard();
  state.track = track;
  renderList();
  $("#editorBox").hidden = false;
  $("#tTitle").textContent = track.title ?? track.id;
  $("#tArtist").textContent = track.artist ?? "";
  $("#tArtist").parentElement.querySelector(".gen-why")?.remove();
  if (track.generated?.why) { const w = document.createElement("p"); w.className = "hint gen-why"; w.style.margin = "6px 0 0"; w.textContent = `♪ ${track.generated.style} · ${track.generated.bpm} BPM · ${track.generated.key} — ${track.generated.why}`; $("#tArtist").parentElement.append(w); }
  $("#tWarn").hidden = !track.experimental;
  $("#videoName").value = slug(`${track.title ?? track.id}`).slice(0, 40);
  $("#hookInfo").textContent = `(ahora: ${fmt(track.hook ?? 0)})`;
  audio.src = "/api/audio?id=" + enc(id);
  state.peaks = null; draw();
  state.beats = null; wz.plan = null; wz.planKey = "";
  api("/api/beats?id=" + enc(id)).then((b) => {
    if (state.track?.id !== id) return;
    state.beats = b.beatTimes?.length ? b : null;
    $("#bpm").textContent = b.bpm ? `${Math.round(b.bpm)} BPM · ` : "";
    setStart(state.start);
  }).catch(() => {});
  state.peaks = await api("/api/peaks?id=" + enc(id));
  setDur(); setStart(track.hook ?? 0); updateSummary();
}

function sfxHint() {
  const h = $("#sfxHint"); if (!h) return;
  h.textContent = state.sfx?.earshot ? "Earshot + Openverse (grabaciones reales con licencia libre)." : "Solo Openverse. Instala Earshot para efectos más limpios: uv tool install \"earshot @ git+https://github.com/Leonxlnx/earshot\"";
}
// Red social: agrupada por red, y limita la duración a lo que admite.
function fillPlatforms() {
  const sel = $("#format"); sel.innerHTML = "";
  for (const net of [...new Set(state.platforms.map((p) => p.network))]) {
    const g = document.createElement("optgroup"); g.label = net;
    for (const p of state.platforms.filter((x) => x.network === net)) g.append(new Option(`${net} · ${p.label}`, p.id));
    sel.append(g);
  }
  sel.value = state.platforms.some((p) => p.id === localGet("factory.format")) ? localGet("factory.format") : "instagram-reels";
  sel.onchange = () => { localSet("factory.format", sel.value); applyPlatform(); };
  applyPlatform();
}
function applyPlatform() {
  const p = state.platforms.find((x) => x.id === $("#format").value);
  const g = (a, b) => (b ? g(b, a % b) : a), d = g(p.w, p.h);
  $("#formatInfo").textContent = `${p.w}×${p.h} · ${p.w / d}:${p.h / d} · hasta ${p.max} s`;
  for (const o of $("#duration").options) o.disabled = Number(o.value) > p.max;
  if (Number($("#duration").value) > p.max) { $("#duration").value = [...$("#duration").options].filter((o) => !o.disabled).at(-1).value; }
  setDur();
}

function setDur() {
  state.dur = Number($("#duration")?.value ?? 15);
  setStart(state.start);
}
// Con "empezar en un beat", el inicio cae siempre en el beat más cercano.
function snapToBeat(t) {
  const bt = state.beats?.beatTimes;
  if (!bt?.length || !$("#snap")?.checked) return t;
  return bt.reduce((best, b) => (Math.abs(b - t) < Math.abs(best - t) ? b : best), bt[0]);
}
function stepBeat(dir) {
  const bt = state.beats?.beatTimes;
  if (!bt?.length) return setStart(state.start + dir);
  const next = dir > 0 ? bt.find((b) => b > state.start + 0.02) : [...bt].reverse().find((b) => b < state.start - 0.02);
  if (next != null) setStart(next);
}
function setStart(t, exact) {
  if (!exact) t = snapToBeat(t);
  const max = Math.max(0, (state.track?.duration ?? 0) - state.dur);
  state.start = Math.round(Math.min(max, Math.max(0, t)) * 100) / 100;
  $("#startTxt").textContent = fmt(state.start);
  const rng = $("#startRange");
  if (rng) { rng.max = Math.max(0, (state.track?.duration ?? 0) - state.dur).toFixed(2); rng.value = state.start; }
  if ($("#startNum") && document.activeElement !== $("#startNum")) $("#startNum").value = state.start.toFixed(2);
  $("#endTxt").textContent = `→ ${fmt(state.start + state.dur)}`;
  draw(); updateSummary();
}
