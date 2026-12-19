
// ---------- dibujo ----------
function sizeCanvas(c) {
  const r = c.getBoundingClientRect(), dpr = devicePixelRatio || 1;
  if (c.width !== Math.round(r.width * dpr)) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); }
  return { ctx: c.getContext("2d"), w: c.width, h: c.height, dpr };
}
// Para la vista de detalle: unos segundos antes y después de la ventana.
function zoomRange() {
  const pad = Math.max(4, state.dur * 1.2), total = state.track.duration;
  let a = state.start - pad, b = state.start + state.dur + pad;
  if (a < 0) { b -= a; a = 0; } if (b > total) { a -= b - total; b = total; }
  return [Math.max(0, a), b];
}
function drawWave(canvas, [a, end], ticks) {
  const b = end;
  const { ctx, w, h, dpr } = sizeCanvas(canvas);
  const css = getComputedStyle(document.documentElement);
  ctx.clearRect(0, 0, w, h);
  if (!state.peaks) { ctx.fillStyle = css.getPropertyValue("--dim"); ctx.font = `${12 * dpr}px sans-serif`; ctx.fillText("Analizando la canción…", 12 * dpr, h / 2); return; }
  const { peaks, perSecond } = state.peaks;
  const x = (t) => ((t - a) / (b - a)) * w;
  const ws = x(state.start), we = x(state.start + state.dur);
  ctx.fillStyle = css.getPropertyValue("--accent-soft"); ctx.fillRect(ws, 0, we - ws, h);
  const mid = h / 2, bar = Math.max(1, Math.round(2 * dpr));
  for (let px = 0; px < w; px += bar) {
    const t0 = a + (px / w) * (b - a), t1 = a + ((px + bar) / w) * (b - a);
    let m = 0;
    for (let i = Math.floor(t0 * perSecond); i <= Math.min(peaks.length - 1, Math.ceil(t1 * perSecond)); i++) m = Math.max(m, peaks[i]);
    const hh = Math.max(1, m * (h * 0.44));
    ctx.fillStyle = css.getPropertyValue(px >= ws && px <= we ? "--wave-in" : "--wave");
    ctx.fillRect(px, mid - hh, bar - (bar > 1 ? 1 : 0), hh * 2);
  }
  if (ticks && state.beats) {
    for (const b of state.beats.beatTimes) {
      if (b < a || b > end) continue;
      const inWin = b >= state.start - 0.01 && b <= state.start + state.dur;
      ctx.fillStyle = inWin ? "rgba(255,255,255,.55)" : "rgba(255,255,255,.14)";
      ctx.fillRect(x(b), 0, Math.max(1, dpr), 12 * dpr);
      ctx.fillRect(x(b), h - 22 * dpr, Math.max(1, dpr), 8 * dpr);
    }
  }
  ctx.fillStyle = css.getPropertyValue("--accent");
  ctx.fillRect(ws, 0, 2 * dpr, h); ctx.fillRect(we - 2 * dpr, 0, 2 * dpr, h);
  if (ticks) {
    ctx.fillStyle = css.getPropertyValue("--dim"); ctx.font = `${10 * dpr}px ui-monospace, monospace`;
    for (let s = Math.ceil(a); s <= b; s++) {
      const xx = x(s); ctx.fillRect(xx, h - (s % 5 ? 4 : 9) * dpr, 1, (s % 5 ? 4 : 9) * dpr);
      if (s % 5 === 0) ctx.fillText(fmt(s).slice(0, -3), xx + 3 * dpr, h - 4 * dpr);
    }
  }
  if (state.playing) { ctx.fillStyle = "#fff"; ctx.fillRect(x(audio.currentTime), 0, 1.5 * dpr, h); }
}
function draw() {
  if (!state.track || !$("#overview")) return;
  drawWave($("#overview"), [0, state.track.duration], false);
  drawWave($("#zoom"), zoomRange(), true);
}
addEventListener("resize", draw);

// ---------- interacción ----------
function dragOn(box, rangeFn) {
  box.onpointerdown = (e) => {
    if (!state.peaks) return;
    box.setPointerCapture(e.pointerId);
    const r = box.getBoundingClientRect();
    const [a, b] = rangeFn();
    const timeAt = (cx) => a + ((cx - r.left) / r.width) * (b - a);
    const t = timeAt(e.clientX);
    // Dentro de la ventana: se arrastra desde donde la agarraste. Fuera: la ventana salta y se centra ahí.
    const grab = t >= state.start && t <= state.start + state.dur ? t - state.start : state.dur / 2;
    setStart(t - grab);
    box.onpointermove = (ev) => setStart(timeAt(ev.clientX) - grab);
    box.onpointerup = () => { box.onpointermove = null; if (state.playing) audio.currentTime = state.start; };
  };
}

function bindEditor() {
  dragOn($("#overviewBox"), () => [0, state.track.duration]);
  let frozen = null; // la vista de detalle no se mueve mientras arrastras dentro de ella
  const zb = $("#zoomBox");
  dragOn(zb, () => (frozen ??= zoomRange()));
  zb.addEventListener("pointerup", () => (frozen = null));
  $("#play").onclick = () => (state.playing ? stop() : play());
  document.querySelectorAll("[data-beat]").forEach((b) => (b.onclick = () => stepBeat(Number(b.dataset.beat))));
  $("#snap").onchange = () => setStart(state.start);
  $("#startRange").oninput = (e) => setStart(Number(e.target.value));
  $("#startRange").onchange = () => { if (state.playing) audio.currentTime = state.start; };
  $("#startNum").onchange = (e) => { setStart(Number(e.target.value), true); if (state.playing) audio.currentTime = state.start; };
  $("#loudest").onclick = () => setStart(loudestWindow());
  $("#suggestSpots").onclick = () => showHotspots($("#spotsBox"), $("#suggestSpots"), state.track?.id, Math.round(state.dur) || 15, (t) => setStart(t, true));
  $("#saveHook").onclick = saveHook;
  $("#quality").value = localGet("factory.quality") ?? "looks";
  $("#quality").onchange = () => localSet("factory.quality", $("#quality").value);
}

// La ventana del largo del video con más energía media: un buen punto de partida para el coro.
function loudestWindow() {
  const { peaks, perSecond } = state.peaks, n = Math.round(state.dur * perSecond);
  let sum = 0, best = 0, bestAt = 0;
  for (let i = 0; i < peaks.length; i++) {
    sum += peaks[i] ** 2; if (i >= n) sum -= peaks[i - n] ** 2;
    if (i >= n - 1 && sum > best * 1.02) { best = sum; bestAt = i - n + 1; }
  }
  return bestAt / perSecond;
}

function play() {
  audio.currentTime = state.start;
  audio.play().then(() => { state.playing = true; $("#play").textContent = "■"; tick(); }).catch((e) => toast("No se pudo reproducir: " + e.message, true));
}
function stop() {
  audio.pause(); state.playing = false;
  if ($("#play")) $("#play").textContent = "▶";
  draw();
}
function tick() {
  if (!state.playing) return;
  if (audio.currentTime >= state.start + state.dur || audio.currentTime < state.start - 0.5) {
    if ($("#loop")?.checked) audio.currentTime = state.start; else return stop();
  }
  draw(); requestAnimationFrame(tick);
}

addEventListener("keydown", (e) => {
  if (state.tab !== "crear" || wz.step !== 2 || !$("#modal").hidden || !state.track || !$("#play") || e.target.closest("input, select, textarea, button, video")) return;
  if (e.code === "Space") { e.preventDefault(); state.playing ? stop() : play(); }
  if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
    e.preventDefault();
    const dir = e.key === "ArrowLeft" ? -1 : 1;
    e.shiftKey ? setStart(state.start + dir * 0.1, true) : stepBeat(dir);
    if (state.playing) audio.currentTime = state.start;
  }
});

async function saveHook() {
  try {
    await api("/api/hook", { id: state.track.id, hook: state.start });
    state.track.hook = state.start;
    $("#hookInfo").textContent = `(ahora: ${fmt(state.start)})`;
    renderList(); toast(`Hook guardado en ${fmt(state.start)}`);
  } catch (e) { toast(e.message, true); }
}
