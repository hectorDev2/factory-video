
// Cuenta los segundos mientras algo tarda, para que se vea que sigue trabajando.
function ticking(el, label) {
  const t0 = Date.now(); el.textContent = label;
  const id = setInterval(() => (el.textContent = `${label} ${Math.round((Date.now() - t0) / 1000)} s`), 1000);
  return () => clearInterval(id);
}

async function fetchSubmit(e) {
  e.preventDefault();
  const q = $("#fetchQuery").value.trim(); if (!q) return;
  const btn = $("#fetchBtn"); btn.disabled = true;
  if (/open\.spotify\.com|spotify:/.test(q)) {
    // Enlace de Spotify: spotDL completo (busca en Spotify y luego en YouTube Music). Tarda 30–60 s.
    const done = ticking(btn, "Bajando…");
    try {
      const before = new Set(state.tracks.map((t) => t.id));
      await api("/api/fetch", { query: q });
      $("#fetchQuery").value = "";
      const { tracks } = await api("/api/state");
      const fresh = tracks.find((t) => !before.has(t.id));
      await load(fresh?.id);
      toast(fresh ? `Añadida: ${fresh.title ?? fresh.id}` : "Ya la tenías");
    } catch (err) { toast(err.message, true); }
    done(); btn.textContent = "Buscar"; btn.disabled = false;
    return;
  }
  if (/^https?:\/\/([\w-]+\.)*(youtube\.com|youtu\.be)\//i.test(q)) {
    // Enlace de YouTube / YouTube Music: se baja el audio directo (m4a) y se añade a la biblioteca.
    const done = ticking(btn, "Bajando…");
    try {
      const r = await api("/api/music/youtube", { url: q });
      $("#fetchQuery").value = "";
      await load(r.id);
      toast(r.existed ? `Ya la tenías: ${r.title}` : `Añadida: ${r.artist ? r.artist + " — " : ""}${r.title}`);
    } catch (err) { toast(err.message, true); }
    done(); btn.textContent = "Buscar"; btn.disabled = false;
    return;
  }
  const done = ticking(btn, "Buscando…");
  try { showResults(q, (await api("/api/search?q=" + encodeURIComponent(q))).results); }
  catch (err) { toast(err.message, true); }
  done(); btn.textContent = "Buscar"; btn.disabled = false;
}

let prevAudio = null;   // vista previa que está sonando (solo una a la vez)
function showResults(q, results) {
  if (prevAudio) { prevAudio.audio.pause(); prevAudio = null; }
  const box = $("#results"); box.hidden = false; box.innerHTML = "";
  const head = document.createElement("div"); head.className = "head";
  head.innerHTML = `<span></span><button title="Cerrar">✕</button>`;
  head.querySelector("span").textContent = results.length ? `Resultados para “${q}”` : `Nada para “${q}”`;
  head.querySelector("button").onclick = () => { if (prevAudio) { prevAudio.audio.pause(); prevAudio = null; } box.hidden = true; };
  box.append(head);
  const have = new Set(state.tracks.map((t) => t.id));
  for (const r of results) {
    const b = document.createElement("button"); b.className = "result";
    b.innerHTML = `<img alt="" loading="lazy" /><span><b></b><small></small></span><span class="pv" role="button" tabindex="0" title="Escuchar antes de bajar">▶</span><span class="act"></span>`;
    const pv = b.querySelector(".pv");
    const stopPv = (e) => { e.stopPropagation(); e.preventDefault(); };
    const togglePv = (e) => {
      stopPv(e);
      if (prevAudio && prevAudio.btn === pv) { prevAudio.audio.pause(); prevAudio.btn.textContent = "▶"; prevAudio = null; return; }
      if (prevAudio) { prevAudio.audio.pause(); prevAudio.btn.textContent = "▶"; prevAudio = null; }
      const audio = new Audio("/api/preview?videoId=" + encodeURIComponent(r.videoId));
      prevAudio = { audio, btn: pv }; pv.textContent = "…";
      audio.onplaying = () => { if (prevAudio?.btn === pv) pv.textContent = "⏸"; };
      audio.onended = () => { pv.textContent = "▶"; if (prevAudio?.btn === pv) prevAudio = null; };
      audio.onerror = () => { pv.textContent = "▶"; if (prevAudio?.btn === pv) prevAudio = null; toast("No pude reproducir esa vista previa", true); };
      audio.play().catch(() => {});
    };
    pv.onclick = togglePv; pv.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") togglePv(e); };
    if (r.thumb) b.querySelector("img").src = r.thumb;
    b.querySelector("b").textContent = r.title;
    b.querySelector("small").textContent = [r.artist, r.duration && fmt(r.duration).slice(0, -3)].filter(Boolean).join(" · ");
    const act = b.querySelector(".act");
    act.textContent = have.has(slug(`${r.artist}-${r.title}`).slice(0, 60)) ? "ya la tienes" : "+ bajar";
    b.onclick = async () => {
      if (b.disabled) return;
      b.disabled = true;
      const done = ticking(act, "bajando…");
      try {
        const { id } = await api("/api/download", r);
        done(); act.textContent = "✓";
        await load(id);
        toast(`Añadida: ${r.title}`);
      } catch (err) { done(); act.textContent = "reintentar"; b.disabled = false; toast(err.message, true); }
    };
    box.append(b);
  }
}
