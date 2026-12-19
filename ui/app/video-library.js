
// ===================== Videos =====================
async function renderVideos() {
  const v = $("#v-videos");
  v.innerHTML = `<div class="page-h"><div><span class="eyebrow">Galería</span><h1>Videos</h1></div><span class="hint" id="vCount"></span><span class="grow"></span><button class="btn" id="vSelBtn" type="button">☑ Seleccionar</button><select id="vNet" aria-label="Filtrar por red social"></select></div>
    <div class="filters" id="vFilters"></div><div class="runs runs-box"></div><div id="vGrid" class="grid"></div>
    <div class="selbar" id="selBar" hidden><b id="selN"></b><span class="grow"></span><button class="btn" id="selAll" type="button">Seleccionar todos</button><button class="btn" id="selDrive" type="button">☁ Enviar a Drive</button><button class="btn danger" id="selDel" type="button">🗑 Eliminar</button></div>`;
  state.vSelMode = false; state.vSel.clear();
  $("#vSelBtn").onclick = () => { state.vSelMode = !state.vSelMode; if (!state.vSelMode) state.vSel.clear(); drawGrid(); updateSelBar(); };
  $("#selAll").onclick = () => { const l = filteredVideos(); const all = l.every((v) => state.vSel.has(v.path)); l.forEach((v) => (all ? state.vSel.delete(v.path) : state.vSel.add(v.path))); drawGrid(); updateSelBar(); };
  $("#selDrive").onclick = async () => {
    const vs = state.videos.filter((v) => state.vSel.has(v.path)); if (!vs.length) return toast("Elige primero los reels.", true);
    const btn = $("#selDrive"); btn.disabled = true; btn.textContent = "Enviando…";
    try { const r = await api("/api/drive/upload", { paths: vs.map((v) => v.path) }); await loadVideos(); refreshVideosView(); toast(r.ok ? `${r.sent} reel${r.sent === 1 ? "" : "s"} en Drive › ${r.folder}` : `Subidos ${r.sent}; fallaron ${r.failed.length}: ${r.failed[0]}`, !r.ok); }
    catch (e) { toast(e.message, true); }
    btn.disabled = false; btn.textContent = "☁ Enviar a Drive";
  };
  $("#selDel").onclick = () => { const vs = state.videos.filter((v) => state.vSel.has(v.path)); if (vs.length) confirmDelete(vs, afterDelete); };
  $("#vGrid").innerHTML = '<div class="vempty">Cargando…</div>';
  await loadVideos();
  renderVideosSide(); drawGrid(); drawRuns();
}
function renderVideosSide() {
  const box = $("#vFilters"); if (!box) return;
  box.innerHTML = "";
  const counts = {};
  for (const v of state.videos) counts[vKey(v)] = (counts[vKey(v)] ?? 0) + 1;
  const add = (label, key, n) => {
    const b = document.createElement("button"); b.className = "pillbtn" + (state.vClient === key ? " on" : "");
    b.textContent = `${label} · ${n}`; b.onclick = () => { state.vClient = key; renderVideosSide(); drawGrid(); }; box.append(b);
  };
  add("Todos", null, state.videos.length);
  const nd = state.videos.filter((v) => v.drive).length; if (nd) add("☁ En Drive", "__drive", nd);
  const ng = state.videos.filter((v) => v.type === "pelicula").length; if (ng) add("🎞 Guion", "__guion", ng);
  for (const [k, n] of Object.entries(counts).sort(([a], [b]) => a.localeCompare(b, "es"))) add(k, k, n);
}




// Sugerir los mejores tramos de una canción (audio fuerte y repetido; y lo más reproducido en YouTube si hay datos).
async function showHotspots(box, btn, trackId, len, onPick) {
  if (!trackId) return toast("Elige primero una canción.", true);
  const old = btn.textContent; btn.disabled = true; btn.textContent = "Analizando la canción…"; box.hidden = false; box.innerHTML = '<span class="hint">Escuchando la canción…</span>';
  try {
    const r = await api(`/api/track/hotspots?id=${enc(trackId)}&len=${len}`);
    box.innerHTML = "";
    if (!r.spots.length) { box.innerHTML = '<span class="hint">No encontré tramos claros.</span>'; return; }
    for (const sp of r.spots) {
      const b = document.createElement("button"); b.type = "button"; b.className = "spot" + (sp.source === "youtube" ? " yt" : "");
      b.innerHTML = `<b>${mmss(sp.start)}–${mmss(sp.start + len)}</b><small></small>`; $("small", b).textContent = sp.label;
      b.onclick = () => { onPick(sp.start); $$(".spot", box).forEach((x) => x.classList.toggle("on", x === b)); };
      box.append(b);
    }
    if (r.youtube === false) box.insertAdjacentHTML("beforeend", '<span class="hint">«Lo más reproducido» solo está disponible en canciones bajadas de YouTube. Spotify no publica ese dato.</span>');
    else if (r.youtube === "sin-datos") box.insertAdjacentHTML("beforeend", '<span class="hint">YouTube no tiene datos de «lo más reproducido» para esta canción.</span>');
  } catch (e) { box.innerHTML = ""; box.hidden = true; toast(e.message, true); }
  finally { btn.disabled = false; btn.textContent = old; }
}
