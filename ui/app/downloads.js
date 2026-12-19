


// ===================== Descargas: video o música desde un enlace, sin cliente ni reel =====================
async function renderDrive() {
  const v = $("#v-drive");
  v.innerHTML = `<div class="page-h"><div><span class="eyebrow">Nube</span><h1>Drive</h1><p class="hint" style="margin:6px 0 0;max-width:660px">Los videos que tienes en tu Google Drive. Míralos aquí, tráelos a la app o envíalos a TikTok como borrador.</p></div></div>
    <section class="card2"><div class="wz-card-h"><h3>Carpeta</h3><span class="hint" id="drCount"></span></div>
      <div class="row" style="gap:8px;flex-wrap:wrap"><input id="drFolder" value="reels-lyrics" style="max-width:260px" /><button class="btn" id="drGo" type="button">Actualizar</button><span class="grow"></span><button class="btn" id="drAll" type="button">Traer todos a la app</button></div>
      <div id="drList" style="margin-top:12px"></div></section>`;
  let files = [];
  const folder = () => $("#drFolder").value.trim() || "reels-lyrics";
  const list = async () => {
    const box = $("#drList"); box.innerHTML = '<p class="hint" style="margin:0">Leyendo tu Drive…</p>';
    try { ({ files } = await api("/api/drive/files?folder=" + enc(folder()))); }
    catch (e) { box.innerHTML = '<p class="hint" style="margin:0"></p>'; $("p", box).textContent = e.message; $("#drCount").textContent = ""; return; }
    $("#drCount").textContent = files.length ? `${files.length} video${files.length > 1 ? "s" : ""}` : "";
    box.innerHTML = files.length ? "" : '<p class="hint" style="margin:0">No hay videos en esta carpeta.</p>';
    for (const f of files) {
      const row = document.createElement("div"); row.className = "dl-item"; row.style.alignItems = "start";
      row.innerHTML = `<div style="font-size:26px;width:44px;text-align:center">☁</div><div style="min-width:0;flex:1"><b></b><span class="hint"></span><div class="dl-play"></div></div><div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-end"><button class="btn" data-k="play">▶ Ver</button><button class="btn" data-k="pull"></button><a class="btn" data-k="save" hidden style="color:inherit;text-decoration:none">⬇ Exportar</a><button class="btn primary" data-k="tt">📤 TikTok</button></div>`;
      $("b", row).textContent = f.name;
      const d = new Date(f.modified);
      $("span", row).textContent = [(f.size / 1048576).toFixed(1) + " MB", isNaN(d) ? "" : d.toLocaleDateString(), f.local ? "ya está en la app" : ""].filter(Boolean).join(" · ");
      const pull = $('[data-k="pull"]', row), save = $('[data-k="save"]', row);
      const setLocal = (rel) => { f.local = rel; pull.textContent = "✓ En la app"; pull.disabled = true; save.hidden = false; save.href = "/api/output?path=" + enc(rel); save.download = f.name; };
      if (f.local) setLocal(f.local); else pull.textContent = "⬇ Traer a la app";
      const fetchIt = async () => { if (f.local) return f.local; const r = await api("/api/drive/pull", { names: [f.name], folder: folder() }); if (!r.got?.length) throw new Error(r.failed?.[0] || "no se pudo traer"); setLocal(r.got[0]); await loadVideos(); return r.got[0]; };
      pull.onclick = async () => { pull.disabled = true; pull.textContent = "Trayendo…"; try { await fetchIt(); toast("Traído a Videos"); } catch (e) { toast(e.message, true); pull.disabled = false; pull.textContent = "⬇ Traer a la app"; } };
      $('[data-k="play"]', row).onclick = () => { const p = $(".dl-play", row); if (p.firstChild) { p.firstChild.pause?.(); p.innerHTML = ""; return; } p.innerHTML = `<video controls autoplay playsinline src="/api/drive/stream?folder=${enc(folder())}&name=${enc(f.name)}" style="max-width:260px;max-height:420px;margin-top:8px;border-radius:10px"></video>`; };
      $('[data-k="tt"]', row).onclick = async (ev) => {
        const b = ev.currentTarget; b.disabled = true; const t = b.textContent; b.textContent = "Trayendo…";
        try { const rel = await fetchIt(); const info = state.videos?.find((x) => x.path === rel); await tiktokDialog({ path: rel, name: f.name.replace(/\.[^.]+$/, ""), client: null, w: info?.w, h: info?.h, experimental: !!info?.experimental }); } catch (e) { toast(e.message, true); }
        b.disabled = false; b.textContent = t;
      };
      box.append(row);
    }
  };
  $("#drGo").onclick = list;
  $("#drAll").onclick = async () => { const todo = files.filter((f) => !f.local).map((f) => f.name); if (!todo.length) return toast("Ya están todos en la app"); const b = $("#drAll"); b.disabled = true; b.textContent = "Trayendo…"; try { const r = await api("/api/drive/pull", { names: todo, folder: folder() }); toast(r.ok ? `${r.got.length} videos traídos` : `Traídos ${r.got.length}; fallaron ${r.failed.length}: ${r.failed[0]}`, !r.ok); await loadVideos(); } catch (e) { toast(e.message, true); } b.disabled = false; b.textContent = "Traer todos a la app"; list(); };
  await list();
}

async function renderDescargas() {
  const v = $("#v-descargas");
  v.innerHTML = `<div class="page-h"><div><span class="eyebrow">Biblioteca</span><h1>Descargas</h1><p class="hint" style="margin:6px 0 0;max-width:660px">Baja un video o solo el audio de YouTube, TikTok, Instagram, Facebook o X, entero o un fragmento. No necesita cliente: luego lo usas como música o lo mandas a un cliente.</p></div></div>
    <div id="dlStand"></div><section class="card2" style="margin-top:14px"><div class="wz-card-h"><h3>Tus descargas</h3><span class="hint" id="dlCount"></span></div><div id="dlList"></div></section>`;
  const list = async () => {
    const { files } = await api("/api/downloads");
    $("#dlCount").textContent = files.length ? `${files.length} archivo${files.length > 1 ? "s" : ""}` : "";
    const box = $("#dlList"); box.innerHTML = "";
    if (!files.length) { box.innerHTML = '<p class="hint" style="margin:0">Aún no hay descargas. Pega un enlace arriba.</p>'; return; }
    for (const f of files) {
      const row = document.createElement("div"); row.className = "dl-item"; row.style.alignItems = "start";
      const mb = (f.size / 1048576).toFixed(1) + " MB";
      row.innerHTML = `<div style="font-size:26px;width:44px;text-align:center">${f.kind === "audio" ? "🎵" : "🎬"}</div><div style="min-width:0"><b></b><span class="hint"></span><div class="dl-play"></div></div><div class="row" style="gap:6px;flex-wrap:wrap;justify-content:flex-end"><button class="btn" data-k="play">▶</button><a class="btn" data-k="save">Bajar</a><button class="btn" data-k="music">Usar como música</button>${f.kind === "video" ? '<button class="btn" data-k="client">Enviar a cliente</button>' : ""}<button class="btn danger" data-k="del">Borrar</button></div>`;
      $("b", row).textContent = f.title || f.name;
      $("span", row).textContent = [f.uploader, f.duration ? mmss(f.duration) : "", mb, f.from != null ? `fragmento ${mmss(f.from)}–${mmss(f.to)}` : ""].filter(Boolean).join(" · ");
      const src = "/api/downloads/file?name=" + enc(f.name);
      $('[data-k="save"]', row).href = src + "&dl=1"; $('[data-k="save"]', row).download = f.name;
      $('[data-k="play"]', row).onclick = () => { const p = $(".dl-play", row); if (p.firstChild) { p.firstChild.pause?.(); p.innerHTML = ""; return; } p.innerHTML = `<${f.kind === "audio" ? "audio" : "video"} controls autoplay playsinline src="${src}" style="width:100%;max-width:420px;margin-top:8px"></${f.kind === "audio" ? "audio" : "video"}>`; };
      $('[data-k="music"]', row).onclick = async () => { try { await api("/api/downloads/to-music", { name: f.name }); toast("Añadida a Música"); Object.assign(state, await api("/api/state")); } catch (e) { toast(e.message, true); } };
      const cb = $('[data-k="client"]', row);
      if (cb) cb.onclick = async () => { const c = prompt("¿A qué cliente? (" + state.clients.join(", ") + ")", state.client || state.clients[0] || ""); if (!c) return; try { await api("/api/downloads/to-client", { name: f.name, client: c }); toast(`Enviado a ${c} (carpeta clips)`); } catch (e) { toast(e.message, true); } };
      $('[data-k="del"]', row).onclick = async () => { if (!confirm("¿Borrar esta descarga?")) return; await api("/api/downloads/delete", { name: f.name }); list(); };
      box.append(row);
    }
  };
  showDl(null, "", { box: $("#dlStand"), noClose: true, standalone: true, onDone: () => list() });
  await list();
}

// Elegir el fragmento sobre la forma de onda: bloque que se arrastra, bordes que se estiran y escucha de la selección.
let clHear = null;
function clipPicker() {
  const cv = $("#clWave"), box = $("#clWaveBox"), ctx = cv.getContext("2d"), inS = $("#clStart"), inD = $("#clDur"), sel = $("#clSel"), trk = $("#clTrack"), btn = $("#clHear");
  clHear?.pause(); const hear = (clHear = new Audio());
  const S = { start: 0, dur: 30 }, P = { peaks: null, per: 50, total: 1 }, MIN = 8, MAX = 120;
  let play = false, raf = 0, hover = null;
  const r1 = (x) => Math.round(x * 10) / 10, clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const total = () => P.total;
  const readInputs = () => { S.dur = clamp(Number(inD.value) || 30, MIN, Math.min(MAX, total())); S.start = clamp(Number(inS.value) || 0, 0, Math.max(0, total() - S.dur)); };
  const writeInputs = () => { inS.value = r1(S.start); inD.value = r1(S.dur); };
  const draw = () => {
    const dpr = devicePixelRatio || 1, w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (!w) return;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    ctx.clearRect(0, 0, w, h);
    const x0 = (S.start / total()) * w, x1 = ((S.start + S.dur) / total()) * w;
    ctx.fillStyle = "rgba(255,94,98,.14)"; ctx.fillRect(x0, 0, x1 - x0, h);
    const bar = Math.max(1, Math.round(2 * dpr));
    if (P.peaks) for (let x = 0; x < w; x += bar) {
      const t0 = (x / w) * total(), t1 = ((x + bar) / w) * total();
      let m = 0; for (let i = Math.floor(t0 * P.per); i <= Math.min(P.peaks.length - 1, Math.ceil(t1 * P.per)); i++) m = Math.max(m, P.peaks[i]);
      const hh = Math.max(1, m * h * 0.46); ctx.fillStyle = x >= x0 && x <= x1 ? "#ff9a8f" : "#4a4a58"; ctx.fillRect(x, h / 2 - hh, bar - 1, hh * 2);
    }
    ctx.fillStyle = "rgba(0,0,0,.35)"; ctx.fillRect(0, 0, x0, h); ctx.fillRect(x1, 0, w - x1, h);
    ctx.fillStyle = "#ff5e62"; const hw = Math.round(6 * dpr);
    for (const [x, on] of [[x0, hover === "l"], [x1, hover === "r"]]) { ctx.fillRect(x - hw / 2, 0, hw, h); ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.fillRect(x - dpr, h * .36, 2 * dpr, h * .28); ctx.fillStyle = "#ff5e62"; }
    ctx.fillRect(x0, 0, x1 - x0, 3 * dpr); ctx.fillRect(x0, h - 3 * dpr, x1 - x0, 3 * dpr);
    if (play) { const px = (hear.currentTime / total()) * w; ctx.fillStyle = "#fff"; ctx.fillRect(px - dpr, 0, 2 * dpr, h); }
    sel.textContent = `${mmss(S.start)} → ${mmss(S.start + S.dur)}  ·  ${Math.round(S.dur)} s`;
    const ticks = $("#clTicks"); if (!ticks.childElementCount) { const step = total() > 150 ? 30 : 15; for (let t = 0; t <= total(); t += step) { const sp = document.createElement("span"); sp.textContent = mmss(t); sp.style.left = `${(t / total()) * 100}%`; ticks.append(sp); } }
  };
  const tAt = (e) => clamp(((e.clientX - cv.getBoundingClientRect().left) / cv.getBoundingClientRect().width) * total(), 0, total());
  const zone = (e) => { const r = cv.getBoundingClientRect(), x = e.clientX - r.left, a = (S.start / total()) * r.width, b = ((S.start + S.dur) / total()) * r.width; return Math.abs(x - a) <= 10 ? "l" : Math.abs(x - b) <= 10 ? "r" : x > a && x < b ? "m" : "out"; };
  let drag = null;
  cv.onpointerdown = (e) => {
    const z = zone(e); cv.setPointerCapture(e.pointerId);
    if (z === "out") { S.start = clamp(r1(tAt(e) - S.dur / 2), 0, total() - S.dur); writeInputs(); drag = { z: "m", off: S.dur / 2 }; }
    else drag = { z, off: tAt(e) - S.start };
    draw();
  };
  cv.onpointermove = (e) => {
    if (!drag) { const z = zone(e); hover = z === "l" || z === "r" ? z : null; cv.style.cursor = z === "l" || z === "r" ? "ew-resize" : z === "m" ? "grab" : "pointer"; draw(); return; }
    const t = tAt(e), end = S.start + S.dur;
    if (drag.z === "l") { const ns = clamp(r1(t), Math.max(0, end - MAX), end - MIN); S.start = ns; S.dur = r1(end - ns); }
    else if (drag.z === "r") S.dur = clamp(r1(t - S.start), MIN, Math.min(MAX, total() - S.start));
    else S.start = clamp(r1(t - drag.off), 0, total() - S.dur);
    writeInputs(); draw();
  };
  cv.onpointerup = cv.onpointercancel = () => { if (drag && play) { hear.currentTime = S.start; } drag = null; };
  inS.oninput = inD.oninput = () => { readInputs(); draw(); };
  inS.onchange = inD.onchange = () => { readInputs(); writeInputs(); draw(); };
  // escuchar solo la selección; la línea blanca avanza por la onda
  const stop = () => { play = false; hear.pause(); cancelAnimationFrame(raf); btn.textContent = "▶ Escuchar la selección"; draw(); };
  const loop = () => { if (!play) return; if (hear.currentTime >= S.start + S.dur) return stop(); draw(); raf = requestAnimationFrame(loop); };
  btn.onclick = () => {
    if (play) return stop();
    hear.src = "/api/audio?id=" + enc(trk.value); hear.currentTime = S.start; play = true; btn.textContent = "⏸ Parar";
    hear.play().then(() => loop()).catch(() => stop());
    hear.onloadedmetadata = () => { hear.currentTime = S.start; };
  };
  // cargar la onda de la canción elegida
  const load = async () => {
    stop(); $("#clWaveMsg").hidden = false; $("#clWaveMsg").textContent = "Cargando la forma de onda…"; $("#clTicks").innerHTML = "";
    const t = state.tracks.find((x) => x.id === trk.value);
    try {
      const d = await api("/api/peaks?id=" + enc(trk.value));
      P.peaks = d.peaks; P.per = d.perSecond || 50; P.total = Math.max(MIN, t?.duration || d.peaks.length / P.per);
      $("#clWaveMsg").hidden = true;
    } catch (e) { P.peaks = null; P.total = Math.max(MIN, t?.duration || 60); $("#clWaveMsg").textContent = "No pude dibujar la onda, pero puedes escribir los segundos."; }
    S.dur = clamp(S.dur, MIN, Math.min(MAX, P.total)); S.start = clamp(S.start, 0, Math.max(0, P.total - S.dur)); writeInputs(); draw();
  };
  trk.onchange = load;
  addEventListener("resize", draw);
  load();
}
