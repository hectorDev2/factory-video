
// Recortar un video: línea de tiempo con miniaturas y dos manijas que se arrastran; se guarda como copia.
function trimPanel(box, v, video) {
  let p = $(".vd-trim", box); if (p) { p.remove(); return; }
  const dur = v.duration || video.duration || 1, MIN = 0.5, f1 = (x) => x.toFixed(1);
  const clock = (x) => `${Math.floor(x / 60)}:${(x % 60).toFixed(1).padStart(4, "0")}`;
  const st = { a: 0, b: dur, loop: false };
  p = document.createElement("div"); p.className = "vd-trim";
  p.innerHTML = `<style>
    .vd-trim{margin:12px 0;padding:14px;border:1px solid var(--line,#2a2a2a);border-radius:12px;display:grid;gap:12px}
    .tr-track{position:relative;height:72px;border-radius:8px;background:#0b0b10;touch-action:none;user-select:none;cursor:pointer;margin:0 8px}
    .tr-strip{position:absolute;inset:0;display:flex;border-radius:8px;overflow:hidden;opacity:.9}.tr-strip canvas{flex:1;min-width:0;height:100%;object-fit:cover}
    .tr-dim{position:absolute;top:0;bottom:0;background:rgba(0,0,0,.68);pointer-events:none}
    .tr-sel{position:absolute;top:-2px;bottom:-2px;border-top:3px solid var(--accent,#ff5e3a);border-bottom:3px solid var(--accent,#ff5e3a);pointer-events:none}
    .tr-h{position:absolute;top:-6px;bottom:-6px;width:16px;margin-left:-8px;border-radius:6px;background:var(--accent,#ff5e3a);cursor:ew-resize;display:grid;place-items:center;outline:none;box-shadow:0 2px 8px rgba(0,0,0,.5)}
    .tr-h::after{content:"";width:3px;height:22px;border-radius:2px;background:rgba(255,255,255,.85)}
    .tr-h:focus-visible{box-shadow:0 0 0 3px rgba(255,255,255,.7)}
    .tr-play{position:absolute;top:-4px;bottom:-4px;width:2px;margin-left:-1px;background:#fff;pointer-events:none;box-shadow:0 0 6px #fff}
    .tr-row{display:flex;gap:8px;align-items:end;flex-wrap:wrap}.tr-row .field{margin:0}.tr-row input{width:92px}
    .tr-ticks{display:flex;justify-content:space-between;margin:-6px 8px 0;font-size:11px;opacity:.6;font-variant-numeric:tabular-nums}
  
</style>
  <div class="row" style="justify-content:space-between"><b>Recortar el video</b><span class="hint">Arrastra las dos manijas de color; el video de arriba te muestra ese punto.</span></div>
  <div class="tr-track" id="trTrack"><div class="tr-strip"></div><div class="tr-dim" id="trDimA" style="left:0"></div><div class="tr-dim" id="trDimB" style="right:0"></div><div class="tr-sel" id="trSel"></div>
    <div class="tr-play" id="trPlay"></div><div class="tr-h" id="trHA" tabindex="0" role="slider" aria-label="Inicio"></div><div class="tr-h" id="trHB" tabindex="0" role="slider" aria-label="Fin"></div></div>
  <div class="tr-ticks"><span>0:00</span><span>${clock(dur / 2)}</span><span>${clock(dur)}</span></div>
  <div class="tr-row"><label class="field">Empieza en (s)<input id="trA" type="number" min="0" step="0.1" /></label><label class="field">Termina en (s)<input id="trB" type="number" min="0" step="0.1" /></label>
    <button class="btn" id="trSetA" type="button" title="Usa el punto donde está el video">⇤ Empezar aquí</button><button class="btn" id="trSetB" type="button" title="Usa el punto donde está el video">Terminar aquí ⇥</button>
    <button class="btn" id="trAll" type="button">Restablecer</button></div>
  <div class="tr-row"><button class="btn" id="trWatch" type="button">▶ Ver el tramo</button><b class="tnum" id="trInfo" style="flex:1;min-width:160px"></b><button class="btn" id="trCancel" type="button">Cancelar</button><button class="btn primary" id="trGo" type="button">✂ Crear copia recortada</button></div>`;
  $(".vd-actions", box).after(p);
  const track = $("#trTrack", p), q = (id) => $(id, p);
  const pct = (t) => `${(t / dur) * 100}%`;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const draw = () => {
    q("#trHA").style.left = pct(st.a); q("#trHB").style.left = pct(st.b);
    q("#trDimA").style.width = pct(st.a); q("#trDimB").style.width = pct(dur - st.b);
    q("#trSel").style.left = pct(st.a); q("#trSel").style.width = pct(st.b - st.a);
    q("#trA").value = f1(st.a); q("#trB").value = f1(st.b);
    const keep = st.b - st.a, cut = dur - keep;
    q("#trInfo").textContent = `Queda ${f1(keep)} s de ${f1(dur)} s${cut > 0.05 ? ` (quitas ${f1(cut)} s)` : ""}`;
    q("#trGo").disabled = keep < MIN || (st.a < 0.05 && st.b > dur - 0.05);
  };
  const setA = (t) => { st.a = clamp(t, 0, st.b - MIN); draw(); };
  const setB = (t) => { st.b = clamp(t, st.a + MIN, dur); draw(); };
  // arrastrar manijas (y tocar la pista para ir a ese punto)
  const at = (e) => clamp(((e.clientX - track.getBoundingClientRect().left) / track.getBoundingClientRect().width) * dur, 0, dur);
  for (const [id, set, get] of [["#trHA", setA, () => st.a], ["#trHB", setB, () => st.b]]) {
    const h = q(id);
    h.onpointerdown = (e) => { e.preventDefault(); e.stopPropagation(); h.setPointerCapture(e.pointerId); h._drag = true; video.pause(); };
    h.onpointermove = (e) => { if (!h._drag) return; set(at(e)); video.currentTime = get(); };
    h.onpointerup = h.onpointercancel = () => { h._drag = false; };
    h.onkeydown = (e) => { const d = e.key === "ArrowLeft" ? -0.1 : e.key === "ArrowRight" ? 0.1 : 0; if (!d) return; e.preventDefault(); set(get() + d * (e.shiftKey ? 10 : 1)); video.currentTime = get(); };
  }
  track.onpointerdown = (e) => { video.currentTime = at(e); };
  q("#trA").onchange = () => { setA(Number(q("#trA").value) || 0); video.currentTime = st.a; };
  q("#trB").onchange = () => { setB(Number(q("#trB").value) || dur); video.currentTime = Math.max(st.a, st.b - 0.5); };
  q("#trSetA").onclick = () => setA(video.currentTime); q("#trSetB").onclick = () => setB(video.currentTime);
  q("#trAll").onclick = () => { st.a = 0; st.b = dur; draw(); };
  // ver solo el tramo elegido, en bucle
  const watch = q("#trWatch");
  watch.onclick = () => { st.loop = !st.loop; if (st.loop) { video.currentTime = st.a; video.play(); } else video.pause(); watch.textContent = st.loop ? "⏸ Parar" : "▶ Ver el tramo"; };
  const tick = () => {
    if (!p.isConnected) return;
    q("#trPlay").style.left = pct(video.currentTime);
    if (st.loop && !video.paused && video.currentTime >= st.b) video.currentTime = st.a;
    if (st.loop && video.paused && !track.querySelector(".tr-h:active")) { st.loop = false; watch.textContent = "▶ Ver el tramo"; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  q("#trCancel").onclick = () => { st.loop = false; video.pause(); p.remove(); };
  q("#trGo").onclick = async () => {
    const btn = q("#trGo"); btn.disabled = true; btn.textContent = "Recortando…"; video.pause();
    try {
      const r = await api("/api/output/trim", { path: v.path, from: st.a, to: st.b });
      toast(`Copia creada (${f1(r.duration)} s)`); await loadVideos(); refreshVideosView(); closeModal();
    } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = "✂ Crear copia recortada"; }
  };
  draw();
  // miniaturas: se sacan del propio video con un reproductor oculto (sin trabajo extra en el servidor)
  (async () => {
    const hid = document.createElement("video"); hid.muted = true; hid.preload = "auto"; hid.src = video.currentSrc || video.src;
    const strip = $(".tr-strip", p), N = Math.max(6, Math.min(16, Math.round(track.clientWidth / 56)));
    try {
      await new Promise((ok, no) => { hid.onloadeddata = ok; hid.onerror = no; });
      const ar = (hid.videoWidth || 9) / (hid.videoHeight || 16);
      for (let i = 0; i < N && p.isConnected; i++) {
        const cv = document.createElement("canvas"); cv.height = 72; cv.width = Math.max(8, Math.round(72 * ar)); strip.append(cv);
        hid.currentTime = Math.min(dur - 0.05, ((i + 0.5) / N) * dur);
        await new Promise((ok) => { hid.onseeked = ok; });
        cv.getContext("2d").drawImage(hid, 0, 0, cv.width, cv.height);
      }
    } catch {}
    hid.removeAttribute("src"); hid.load();
  })();
}

// Forma de onda del fragmento con sus beats, siguiendo el video: se ve que la música y los cortes van juntos.
const syncCache = {};
const syncData = (id) => (syncCache[id] ??= Promise.all([api("/api/peaks?id=" + enc(id)), api("/api/beats?id=" + enc(id))]).then(([peaks, beats]) => ({ peaks, beats })));

async function setupSync(box, v, video) {
  if (!v.track?.id || v.start == null) return;
  let data; try { data = await syncData(v.track.id); } catch { return; }
  const token = (box._vd = {});
  const wrap = $(".vd-sync", box), canvas = $("canvas", wrap), pulse = $(".pulse", wrap), label = $(".vd-sync-info span:last-child", wrap);
  wrap.hidden = false;
  const beats = (data.beats.beatTimes ?? []).map((b) => b - v.start).filter((b) => b >= -0.001 && b <= v.duration);
  label.textContent = beats.length
    ? `Música del video${data.beats.bpm ? ` · ${Math.round(data.beats.bpm)} BPM` : ""} · las rayas son los beats y el punto se enciende en cada uno`
    : "Música del video";
  const draw = () => {
    if (box._vd !== token || !box.isConnected) return false;
    const dpr = devicePixelRatio || 1, w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (!w) return true;
    if (canvas.width !== w) { canvas.width = w; canvas.height = h; }
    const ctx = canvas.getContext("2d"), t = video.currentTime, { peaks, perSecond } = data.peaks, dur = v.duration;
    ctx.clearRect(0, 0, w, h);
    const bar = Math.max(1, Math.round(2 * dpr));
    ctx.fillStyle = "rgba(255,90,54,.5)";
    for (const b of beats) ctx.fillRect(Math.round((b / dur) * w), 0, Math.max(1, Math.round(dpr)), h);
    for (let x = 0; x < w; x += bar) {
      const t0 = v.start + (x / w) * dur, t1 = v.start + ((x + bar) / w) * dur;
      let m = 0; for (let i = Math.floor(t0 * perSecond); i <= Math.min(peaks.length - 1, Math.ceil(t1 * perSecond)); i++) m = Math.max(m, peaks[i]);
      const hh = Math.max(1, m * h * 0.46);
      ctx.fillStyle = (x / w) * dur <= t ? "#ffb4a1" : "#4a4a55";
      ctx.fillRect(x, h / 2 - hh, bar - 1, hh * 2);
    }
    ctx.fillStyle = "#fff"; ctx.fillRect((t / dur) * w, 0, 1.5 * dpr, h);
    const last = beats.filter((b) => b <= t).pop();
    pulse.classList.toggle("hit", !video.paused && last != null && t - last < 0.1);
    return true;
  };
  const loop = () => { if (draw() && !video.paused) requestAnimationFrame(loop); };
  for (const ev of ["play", "playing"]) video.addEventListener(ev, loop);
  for (const ev of ["timeupdate", "seeked", "pause", "loadedmetadata"]) video.addEventListener(ev, draw);
  canvas.onclick = (e) => { video.currentTime = (e.offsetX / canvas.clientWidth) * v.duration; };
  draw();
}

// Textos editables del video (los que Claude marcó con data-copy): se cambian y se vuelve a renderizar, sin Claude.
function bindTexts(box, v, opts) {
  const det = $(".vd-texts", box);
  det.hidden = !v.project;
  if (!v.project) return;
  let loaded = false;
  det.ontoggle = async () => {
    if (!det.open || loaded) return;
    loaded = true;
    const body = $(".vd-texts-body", det);
    try {
      const { texts } = await api("/api/project/texts?project=" + enc(v.project));
      if (!texts.length) { body.innerHTML = '<p class="hint">Este video se compuso antes de que existieran los textos editables, así que no tiene textos marcados. Los videos nuevos sí los tienen.</p>'; return; }
      body.innerHTML = '<div class="texts"></div><div class="row"><button class="btn primary">Aplicar y renderizar</button><span class="hint">Tarda ~30 s · no usa Claude</span></div><div class="mini" hidden><div class="progress thin"><div></div></div><b></b></div>';
      for (const t of texts) {
        const l = document.createElement("label"); l.innerHTML = "<span></span><input />";
        l.querySelector("span").textContent = t.key; l.querySelector("span").title = t.file;
        const inp = l.querySelector("input"); inp.value = t.text; inp.dataset.key = t.key; inp.dataset.orig = t.text;
        $(".texts", body).append(l);
      }
      const apply = $("button", body);
      apply.onclick = async () => {
        const changes = {};
        body.querySelectorAll("input[data-key]").forEach((i) => { if (i.value.trim() !== i.dataset.orig) changes[i.dataset.key] = i.value.trim(); });
        if (!Object.keys(changes).length) return toast("No cambiaste ningún texto.");
        apply.disabled = true; $(".mini", body).hidden = false;
        try {
          const res = await api("/api/project/texts", { project: v.project, changes, output: v.path, quality: "looks", experimental: v.experimental });
          await pollRun(res.id, { bar: $(".mini .progress div", body), status: $(".mini b", body) });
          const fresh = (await loadVideos()).find((x) => x.path === v.path) ?? v;
          renderVideoDetail(box, fresh, opts); opts.onChange?.(fresh);
          toast(`Textos aplicados (${res.changed})`);
        } catch (e) { toast(e.message, true); apply.disabled = false; }
      };
    } catch (e) { body.innerHTML = ""; body.textContent = e.message; }
  };
}
