
// ===================== Ponerle letra (modal de Stitch) =====================
const FX = [
  ["dynamic", "Dinámico", "Cambia con el ritmo", "VIVE"], ["karaoke", "Karaoke rítmico", "Gradiente dinámico", "SABOR"], ["pop", "Pastilla TikTok", "Cápsula pop-up", "CREMOSO"], ["neon", "Neón kinetic", "Resplandor", "FUEGO"],
  ["slam", "Golpe de beat", "Impacto de escala", "BOOM"], ["glitch", "Glitch urbano", "RGB cyberpunk", "RAW"],
];
const SWATCHES = ["#ff5e62", "#ffd21f", "#8a3ffc", "#19f0ff", "#00e599", "#ffffff"];
function lyricsDialog(client, source, opts = {}) {
  const dlg = document.createElement("dialog"); dlg.className = "lyr-dlg";
  const nets = state.platforms.map((p) => `<option value="${p.id}">${p.network} · ${p.label}</option>`).join("");
  const fonts = (state.lyricFonts ?? []).map((f) => `<option>${esc(f)}</option>`).join("");
  const pos = (state.lyricPositions ?? []).map((p) => `<option value="${p.id}">${esc(p.label)}</option>`).join("");
  const tracks = (state.tracks ?? []).map((t) => `<option value="${esc(t.id)}">♪ ${esc(t.artist ? t.artist + " — " : "")}${esc(t.title ?? t.id)} (${mmss(t.duration)})${t.experimental ? " ⚠" : ""}</option>`).join("");
  dlg.innerHTML = `<div class="ly-head"><span class="ic">▤</span><div><h3>${opts.title ?? "Subtitular el video"}</h3><span class="hint">Video activo: <b id="lyName"></b></span></div>
      <span class="chip on">Voz local + IA a elegir</span>
      <div class="modes"><span class="hint">Idioma en pantalla</span><div class="seg2" id="lyShow"><button data-v="both" class="on">Español + Inglés</button><button data-v="es">Solo ES</button><button data-v="en">Solo EN</button></div><button class="roundbtn" id="lyX" aria-label="Cerrar">✕</button></div></div>
    <div class="ly-body"><div class="ly-left">
      <div class="wz-card-h" style="margin:0"><h3>Efectos cinéticos de subtítulos</h3><span class="hint">6 preajustes</span></div>
      <div class="fx-grid" id="lyFx"></div>
      <div class="ly-fields">
        <label class="field">Color de acento<div class="sw" id="lySw"></div></label>
        <label class="field">Fuente de impacto<select id="lyFont"><option value="">La del efecto</option>${fonts}</select></label>
        <label class="field">Posición en el lienzo<select id="lyPos">${pos}</select></label>
      </div>
      <div class="row" style="margin:0"><label class="field grow">La canción está en<select id="lyLang"><option value="auto">Detectar</option><option value="es">Español</option><option value="en">Inglés</option></select></label>
        <label class="field grow">Destino<select id="lyFmt">${nets}</select></label></div>
      <div class="row" style="margin:0;align-items:flex-end"><label class="field grow">Audio que se subtitula<select id="lyTrack"><option value="">🎬 El audio del video</option>${tracks}</select></label>
        <label class="field" id="lyTFromL" hidden>Desde el segundo de la canción<input type="number" id="lyTFrom" min="0" step="0.5" value="0" style="width:110px" /></label></div>
      <div class="row" id="lyTBtns" hidden style="margin:0"><button type="button" class="btn" id="lyTHear">▶ Escuchar con el video</button><button type="button" class="btn" id="lyTSpots">🔥 Sugerir los mejores segundos</button><span class="hint">El video queda mudo y suena la canción: su letra es la que se subtitula.</span></div>
      <div class="spots" id="lyTSpotsBox" hidden></div>
      <p class="hint" style="margin:0">¿No está la canción? <button type="button" class="linkbtn" id="lyToMusic">Descárgala en Música →</button></p>
      <div class="durbox"><div class="row" style="margin:0;align-items:flex-end"><label class="field">Duración exacta (s)<input type="number" id="lyDur" min="3" step="0.5" style="width:110px" /></label><label class="field">Empieza en el segundo<input type="number" id="lyFrom" min="0" step="0.5" value="0" style="width:110px" /></label><label class="field">IA<select id="lyAi">${aiOptionsHtml(aiDefault())}</select></label><label class="field">Calidad<select id="lyQ"><option value="draft">Borrador (rápido)</option><option value="looks" selected>Normal</option><option value="delivery">Final (lenta)</option></select></label></div>
        <div class="chips" id="lyChips" style="margin-top:10px"></div>
        <p class="hint" id="lyDurInfo" style="margin:8px 0 0"></p></div>
      <p class="hint" id="lyEff" style="margin-top:12px"></p>
      <p class="hint">Si hay menos de 3 palabras reconocibles, la factory lo avisa en vez de inventar texto. Revisa los subtítulos antes de publicar.</p>
    </div>
    <div class="ly-right"><div class="sc-h"><span class="dot"></span>Monitor 9:16<span class="chip" id="lyRes"></span></div>
      <div class="live" id="lyLive"><video muted loop playsinline></video><div class="cap" id="lyCap"></div></div></div></div>
    <div class="ly-head ly-foot"><button class="btn" id="lyNo">Cancelar</button><button class="btn primary" id="lyGo">${opts.cta ?? "Crear video subtitulado"}</button></div>`;
  document.body.append(dlg);
  $("#lyName", dlg).textContent = opts.label ?? source;
  const S = { style: "dynamic", color: SWATCHES[1], show: "both", font: "", pos: "bottom" };
  const live = $("video", dlg); live.src = opts.url ?? mediaUrl(client, source.split("/")[0], source.split("/").slice(1).join("/")); live.play().catch(() => {});
  const paint = () => {
    const fx = (state.lyricStyles ?? []).find((x) => x.id === S.style);
    $("#lyEff", dlg).textContent = fx?.label ?? "";
    $$(".fx", dlg).forEach((b) => b.classList.toggle("on", b.dataset.s === S.style));
    $$(".sw button", dlg).forEach((b) => b.classList.toggle("on", b.dataset.c === S.color));
    const cap = $("#lyCap", dlg), live = $("#lyLive", dlg);
    cap.style.setProperty("--fxc", S.color); cap.style.fontFamily = S.font ? `"${S.font}"` : `var(--font-head)`; cap.style.fontSize = "8cqw";
    cap.style.top = S.pos === "center" ? "44%" : S.pos === "third" ? "66%" : "72%"; cap.style.bottom = "auto";
    clearInterval(S.timer);
    const dyn = S.style === "dynamic";
    $("#lyPos", dlg).disabled = dyn;
    if (dyn) {
      const seq = [["karaoke", "72%", 8], ["slam", "44%", 6.2], ["pop", "66%", 7.5], ["neon", "24%", 8]]; let k = 0;
      const step = () => { const [fx, top, size] = seq[k++ % seq.length]; const c = $("#lyCap", dlg); if (!c) return; c.style.top = top; c.style.fontSize = size + "cqw"; const t = S.show === "en" ? "Your subtitles" : "Tus subtítulos"; c.innerHTML = `<span class="fx-${fx}" data-t="${t}" style="--fxc:${S.color};display:inline-block">${t}</span>${S.show === "both" ? "<small>Your subtitles here</small>" : ""}`; };
      step(); S.timer = setInterval(step, 1500); return;
    }
    const sub = S.show === "both" ? "<small>Your subtitles here</small>" : "";
    const txt = S.show === "en" ? "Your subtitles" : "Tus subtítulos";
    cap.innerHTML = `<span class="fx-${S.style}" data-t="${txt}" style="--fxc:${S.color}">${txt}</span>${sub}`;
    cap.firstChild.style.display = "inline-block";
  };
  const grid = $("#lyFx", dlg);
  for (const [id, label, sub, word] of FX) {
    const b = document.createElement("button"); b.type = "button"; b.className = "fx"; b.dataset.s = id;
    b.innerHTML = `<div class="fp"><span class="fx-${id}" data-t="${word}" style="--fxc:${S.color}">${word}</span></div><b>${label}</b><small>${sub}</small>`;
    b.onclick = () => { S.style = id; S.color = S.color; paint(); $$(".fx .fp span", dlg).forEach((s) => s.style.setProperty("--fxc", S.color)); };
    grid.append(b);
  }
  const sw = $("#lySw", dlg);
  for (const c of SWATCHES) { const b = document.createElement("button"); b.type = "button"; b.dataset.c = c; b.style.background = c; b.onclick = () => { S.color = c; $$(".fx .fp span", dlg).forEach((s) => s.style.setProperty("--fxc", c)); paint(); }; sw.append(b); }
  $$("#lyShow button", dlg).forEach((b) => (b.onclick = () => { S.show = b.dataset.v; $$("#lyShow button", dlg).forEach((x) => x.classList.toggle("on", x === b)); paint(); }));
  $("#lyFont", dlg).onchange = (e) => { S.font = e.target.value; paint(); };
  $("#lyPos", dlg).onchange = (e) => { S.pos = e.target.value; paint(); };
  $("#lyFmt", dlg).value = localGet("factory.format") || "instagram-reels";
  // Duración exacta. El tope es lo que queda de video; la red solo avisa si te pasas de lo que acepta.
  let vdur = 0, full = false;
  const platform = () => state.platforms.find((x) => x.id === $("#lyFmt", dlg).value);
  const fmtT = (t) => { const m = Math.floor(t / 60); return `${m}:${(t - m * 60).toFixed(1).padStart(4, "0")}`; };
  // Canción elegida (o null = audio del video). Con canción, el tramo tampoco puede pasar de lo que queda de ella.
  const song = () => (state.tracks ?? []).find((t) => t.id === $("#lyTrack", dlg).value) ?? null;
  const songLeft = () => { const t = song(); return t?.duration ? t.duration - (Number($("#lyTFrom", dlg).value) || 0) : Infinity; };
  const maxDur = () => { const from = Math.max(0, Number($("#lyFrom", dlg).value) || 0); return Math.max(3, Math.floor(Math.min(1800, vdur ? vdur - from : 90, songLeft()) * 2) / 2); };
  const syncDur = (reset) => {
    const el = $("#lyDur", dlg), max = maxDur(), p = platform(), pmax = p?.max ?? 90;
    el.max = max;
    if (reset) { full = false; el.value = Math.min(pmax, max); }
    else if (!el.value || Number(el.value) > max) el.value = max;
    const d = Number(el.value), from = Number($("#lyFrom", dlg).value) || 0;
    const chips = [15, 30, 60, 90].filter((x) => x < Math.min(pmax, max)).map((x) => [x, `${x} s`, false]);
    if (pmax < max) chips.push([pmax, `Máx. ${p.network} ${pmax} s`, false]);
    chips.push([max, `🎞 Video completo${vdur ? ` (${fmtT(max)})` : ""}`, true]);
    $("#lyChips", dlg).innerHTML = chips.map(([x, label, isFull]) => `<button type="button" class="pillbtn${(isFull ? full : !full && Math.abs(x - d) < 0.01) ? " on" : ""}" data-d="${x}" data-f="${isFull ? 1 : 0}">${label}</button>`).join("");
    $$("#lyChips button", dlg).forEach((btn) => (btn.onclick = () => { el.value = btn.dataset.d; full = btn.dataset.f === "1"; syncDur(); }));
    const over = d > pmax + 0.01;
    const s = song(), sf = Number($("#lyTFrom", dlg).value) || 0;
    $("#lyDurInfo", dlg).innerHTML = `${vdur ? `El video dura ${fmtT(vdur)}. ` : ""}El reel irá de ${fmtT(from)} a ${fmtT(from + d)}.${s ? ` Suena <b>${esc(s.title ?? s.id)}</b> de ${fmtT(sf)} a ${fmtT(sf + d)}.` : ""}${s?.experimental ? ` <b style="color:var(--warn)">⚠ Canción experimental sin licencia: sirve para probar, no para publicar.</b>` : ""}${over ? ` <b style="color:var(--warn)">⚠ Pasa del máximo de ${p.network} ${p.label} (${pmax} s): lo creamos igual, pero esa red no lo aceptará en ese formato.</b>` : ""}${d > 120 ? ` <b>Es largo: el render puede tardar bastante (calcula entre 4 y 8 s por cada segundo de video). «Borrador» va más rápido.</b>` : ""}`;
    const q = $("#lyQ", dlg); if (d > 180 && !q.dataset.touched) q.value = "draft";
  };
  live.onloadedmetadata = () => { vdur = live.duration || 0; syncDur(true); };
  live.ontimeupdate = () => { const from = Number($("#lyFrom", dlg).value) || 0, d = Number($("#lyDur", dlg).value) || 0; if (d && live.currentTime >= from + d) live.currentTime = from; };
  $("#lyDur", dlg).oninput = () => { full = false; const max = maxDur(); if (Number($("#lyDur", dlg).value) > max) $("#lyDur", dlg).value = max; syncDur(); };
  $("#lyQ", dlg).onchange = () => ($("#lyQ", dlg).dataset.touched = "1");
  $("#lyFrom", dlg).oninput = () => { syncDur(); live.currentTime = Number($("#lyFrom", dlg).value) || 0; };
  const res = () => { const p = platform(); $("#lyRes", dlg).textContent = p ? `${p.w}×${p.h}` : ""; syncDur(true); };
  $("#lyFmt", dlg).onchange = res; res(); paint();
  // --- Canción de la biblioteca en lugar del audio del video ---
  const hear = new Audio();
  const stopHear = () => { hear.pause(); clearTimeout(hear._t); $("#lyTHear", dlg).textContent = "▶ Escuchar con el video"; };
  $("#lyTrack", dlg).onchange = () => {
    const on = !!song(); stopHear();
    $("#lyTFromL", dlg).hidden = $("#lyTBtns", dlg).hidden = !on; $("#lyTSpotsBox", dlg).hidden = true;
    if (on) { $("#lyTFrom", dlg).value = 0; if ($("#lyLang", dlg).value === "auto" && song().language) $("#lyLang", dlg).value = song().language; }
    syncDur(true);
  };
  $("#lyTFrom", dlg).oninput = () => { stopHear(); syncDur(); };
  $("#lyTHear", dlg).onclick = () => {
    if (!hear.paused) return stopHear();
    const s = song(); if (!s) return;
    const from = Number($("#lyFrom", dlg).value) || 0, d = Number($("#lyDur", dlg).value) || 15;
    hear.src = "/api/audio?id=" + enc(s.id); hear.currentTime = Number($("#lyTFrom", dlg).value) || 0;
    live.currentTime = from; live.play().catch(() => {}); hear.play().catch(() => {});
    $("#lyTHear", dlg).textContent = "⏸ Parar";
    hear._t = setTimeout(stopHear, Math.min(d, 60) * 1000);
  };
  $("#lyTSpots", dlg).onclick = () => showHotspots($("#lyTSpotsBox", dlg), $("#lyTSpots", dlg), $("#lyTrack", dlg).value, Number($("#lyDur", dlg).value) || 30, (t) => { $("#lyTFrom", dlg).value = Math.round(t); stopHear(); syncDur(); });
  $("#lyToMusic", dlg).onclick = () => { dlg.close(); go("musica"); };
  const close = () => dlg.close();
  dlg.addEventListener("close", () => { clearInterval(S.timer); stopHear(); });
  $("#lyNo", dlg).onclick = $("#lyX", dlg).onclick = close;
  dlg.onclose = () => dlg.remove();
  $("#lyGo", dlg).onclick = async () => {
    const b = { client, source, name: opts.name ?? `reel-${slug(String(opts.label ?? source).replace(/\.mp4$/i, ""))}`.slice(0, 50), fromOutput: !!opts.fromOutput, style: S.style, accent: S.color, show: S.show, font: S.font, position: S.pos, language: $("#lyLang", dlg).value, format: $("#lyFmt", dlg).value, from: Number($("#lyFrom", dlg).value) || 0, duration: Number($("#lyDur", dlg).value) || null, full, quality: $("#lyQ", dlg).value, model: $("#lyAi", dlg).value, track: $("#lyTrack", dlg).value || null, trackFrom: Number($("#lyTFrom", dlg).value) || 0 };
    try { const { id } = await api("/api/lyrics", b); dlg.close(); pollRuns(); if (opts.onStarted) opts.onStarted(id); else bgRun(id, "Subtítulos del video"); } catch (e) { toast(e.message, true); }
  };
  dlg.showModal();
}
