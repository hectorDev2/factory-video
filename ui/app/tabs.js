
// ===================== Pestañas internas y centro «Crear» =====================
// Las pantallas de un mismo grupo (Crear, Biblioteca, Publicar) comparten una barra de pestañas arriba, en vez de una entrada de menú cada una.
function subTabsHtml(view) {
  const group = NAVMAP[view], tabs = SUBTABS[group];
  if (!tabs || !tabs.some(([k]) => k === view)) return "";
  return `<nav class="subtabs" aria-label="${esc(group)}">${tabs.map(([k, l]) => `<button type="button" data-go="${k}" class="${k === view ? "on" : ""}">${esc(l)}</button>`).join("")}</nav>`;
}
const subTabWatchers = new Map();
function watchSubTabs(view) {
  const sec = $("#v-" + view); if (!sec) return;
  const put = () => {
    const first = sec.firstElementChild, html = subTabsHtml(view);
    if (!html) return;
    if (first?.classList?.contains("subtabs")) return;
    sec.querySelectorAll(":scope > .subtabs").forEach((x) => x.remove());
    sec.insertAdjacentHTML("afterbegin", html);
  };
  put();
  if (!subTabWatchers.has(view)) { const mo = new MutationObserver(() => { mo.disconnect(); put(); mo.observe(sec, { childList: true }); }); mo.observe(sec, { childList: true }); subTabWatchers.set(view, mo); }
}
const PRODUCTOS = [
  ["reel", "🎬", "Subtitular un reel", "Trae un video por enlace, elige el tramo y se subtitula con efectos en español, inglés o ambos."],
  ["crear", "🎞", "Video con música e imágenes", "Monta un video de un cliente con su música, sus fotos y sus clips, con los cortes al ritmo."],
  ["motion", "✨", "Motion graphics", "Plantillas animadas con tus textos y cifras: intros, ofertas, frases, antes y después."],
  ["guion", "📖", "Película por guion", "Escribe un guion, elige uno de 99 estilos y la IA dirige, dibuja, narra y musicaliza."],
  ["clip", "🎶", "Videoclip con letra", "Una canción con escenarios animados y su letra dinámica encima, sincronizada con la voz."],
  ["collage", "🗞", "Explicativo collage", "De un tema a un video de carteles de papel recortado: la IA arma las escenas, los dibuja en Flow, los anima y les pone voz. Sin suscripciones."],
  ["voz", "🎙", "Clonar voz", "Clona una voz con ElevenLabs, haz que diga un texto o una letra y pónsela a un video."],
];
async function renderHacer() {
  const v = $("#v-hacer");
  v.innerHTML = `<div class="page-h"><div><span class="eyebrow">Estudio</span><h1>¿Qué quieres crear?</h1><p class="hint" style="margin:6px 0 0;max-width:640px">Elige un tipo de video. Todos usan tu cliente activo y salen en tu Biblioteca.</p></div></div>
    <div class="hub-grid">${PRODUCTOS.map(([k, ic, t, d]) => `<button type="button" class="hub-card" data-go="${k}"><span class="hub-ic">${ic}</span><b>${esc(t)}</b><small>${esc(d)}</small></button>`).join("")}</div>`;
}
async function renderTikTokView() {
  const v = $("#v-tiktok");
  v.innerHTML = `<div class="page-h"><div><span class="eyebrow">Publicar</span><h1>TikTok</h1><p class="hint" style="margin:6px 0 0;max-width:660px">Vincula tu cuenta y mira la cola de envíos. Para mandar un video, abre su tarjeta en Biblioteca y pulsa «Enviar a TikTok».</p></div></div>
    <section class="card2 tk-box" id="tkBox"><p class="hint">Cargando TikTok…</p></section>
    <section class="card2" style="margin-top:14px"><div class="wz-card-h"><h3>Estadísticas de TikTok</h3><span class="hint" id="stOut"></span></div>
      <p class="hint" style="margin:0 0 10px">Importa el archivo de <b>TikTok Studio → Analytics</b> (el resumen diario <i>Overview</i> o la tabla por video <i>Content</i>; sirve .xlsx, .csv o el .zip tal como lo descargas). Se guarda en tu base de InsForge para el estudio de qué publicar.</p>
      <div class="row" style="gap:8px;flex-wrap:wrap"><input type="file" id="stFile" accept=".xlsx,.csv,.zip" /><button class="btn primary" id="stGo" type="button">Importar</button></div></section>
    <section class="card2" style="margin-top:14px"><div class="wz-card-h"><h3>Lo que ya publiqué</h3><span class="hint" id="pbOut"></span></div>
      <p class="hint" style="margin:0 0 10px">Anota qué subiste y cuándo, para poder unirlo con las estadísticas. Una línea por publicación: <code>título | plataforma | AAAA-MM-DD HH:MM</code> (la plataforma y la fecha son opcionales: por defecto TikTok y ahora).</p>
      <textarea id="pbText" rows="5" style="width:100%" placeholder="Before I Lose My Mind | tiktok | 2026-11-29 18:30&#10;Airplanes | tiktok | 2026-11-30 12:00"></textarea>
      <div class="row" style="margin-top:8px"><button class="btn primary" id="pbGo" type="button">Anotar</button></div></section>`;
  renderTikTok($("#tkBox"));
  $("#stGo").onclick = async () => {
    const f = $("#stFile").files[0]; if (!f) return toast("Elige primero el archivo.", true);
    const b = $("#stGo"); b.disabled = true; $("#stOut").textContent = "Importando…";
    try {
      const r = await fetch("/api/tiktok/stats/import?file=" + enc(f.name), { method: "POST", body: await f.arrayBuffer() }), j = await r.json();
      if (!r.ok) throw new Error(j.error || "falló");
      $("#stOut").textContent = `✓ ${j.filas} fila${j.filas === 1 ? "" : "s"} (${j.tipo})`; toast(`Importadas ${j.filas} filas de TikTok (${j.tipo})`);
    } catch (e) { $("#stOut").textContent = "✕ " + e.message; toast(e.message, true); }
    b.disabled = false;
  };
  $("#pbGo").onclick = async () => {
    const items = $("#pbText").value.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const [t, p, d] = l.split("|").map((x) => x.trim()); return { video_name: t, platform: p || "tiktok", published_at: d ? new Date(d.replace(" ", "T")).toISOString() : new Date().toISOString() }; }).filter((x) => x.video_name);
    if (!items.length) return toast("Escribe al menos una línea.", true);
    if (items.some((x) => x.published_at === "Invalid Date")) return toast("Revisa las fechas (AAAA-MM-DD HH:MM).", true);
    const b = $("#pbGo"); b.disabled = true; $("#pbOut").textContent = "Guardando…";
    try { const r = await api("/api/publicaciones", { items }); $("#pbOut").textContent = `✓ ${r.registradas} anotada${r.registradas === 1 ? "" : "s"}${r.fallos.length ? "; fallaron " + r.fallos.length : ""}`; if (!r.fallos.length) $("#pbText").value = ""; }
    catch (e) { $("#pbOut").textContent = "✕ " + e.message; }
    b.disabled = false;
  };
}
