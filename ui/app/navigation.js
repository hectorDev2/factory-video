
// ===================== Navegación y estructura (diseño de Stitch) =====================
const enc = encodeURIComponent;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const VIEWS = ["inicio", "hacer", "reel", "clientes", "cliente", "crear", "videos", "motion", "guion", "clip", "voz", "collage", "drive", "descargas", "reverse", "post", "tiktok", "marketing", "musica", "ajustes", "estado"];
// Cada pantalla pertenece a una de las 6 entradas del menú; las demás se alcanzan por sus pestañas internas.
const NAVMAP = { inicio: "inicio", hacer: "hacer", reel: "hacer", crear: "hacer", motion: "hacer", guion: "hacer", clip: "hacer", voz: "hacer", collage: "hacer", videos: "biblioteca", drive: "biblioteca", descargas: "biblioteca", reverse: "biblioteca", post: "biblioteca", musica: "biblioteca", marketing: "publicar", tiktok: "publicar", clientes: "clientes", cliente: "clientes", ajustes: "ajustes", estado: "estado" };
const ALIAS = { biblioteca: "videos", publicar: "marketing" };   // lo que abre cada entrada del menú que no es una pantalla
const SUBTABS = {
  hacer: [["reel", "Subtitular un reel"], ["crear", "Video con música e imágenes"], ["motion", "Motion graphics"], ["guion", "Película por guion"], ["clip", "Videoclip con letra"], ["collage", "Explicativo collage"], ["voz", "Clonar voz"]],
  biblioteca: [["videos", "Videos"], ["drive", "Drive"], ["descargas", "Descargas"], ["musica", "Música"], ["reverse", "Reverse"], ["post", "Posproducción"]],
  publicar: [["marketing", "Marketing"], ["tiktok", "TikTok"]],
};
const initials = (s) => String(s ?? "?").split(/[\s-_]+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "?";

let clientTrigger = null;
function closeClientMenu() {
  if (!clientTrigger) return;
  $("#clientMenu").hidden = true;
  clientTrigger.setAttribute("aria-expanded", "false");
  clientTrigger = null;
}
addEventListener("resize", closeClientMenu);
addEventListener("keydown", e => {
  if (e.key === "Escape" && clientTrigger) {
    clientTrigger.focus();
    closeClientMenu();
  }
});
document.addEventListener("focusin", e => {
  if (clientTrigger && !e.target.closest("#clientMenu, #sbClient, #topClient")) closeClientMenu();
});
function closeMenus() { closeClientMenu(); $("#gRes").hidden = true; $$(".dropmenu .menu").forEach((m) => (m.hidden = true)); }
addEventListener("click", (e) => { if (!e.target.closest(".menu, #sbClient, #topClient, .gsearch, .dropmenu")) closeMenus(); });

// Compatibilidad con llamadas antiguas.
function showTab(t) { go({ songs: "crear", clients: state.client ? "cliente" : "clientes" }[t] ?? t); }

function go(view, arg) {
  view = ALIAS[view] ?? view;
  if (!VIEWS.includes(view)) view = "inicio";
  state.tab = view; stop(); closeMenus();
  $$(".view").forEach((v) => (v.hidden = v.id !== "v-" + view));
  $$(".nav2 button").forEach((b) => b.classList.toggle("on", b.dataset.tab === NAVMAP[view]));
  const hash = view === "cliente" && state.client ? `#/cliente/${enc(state.client)}` : `#/${view}`;
  if (location.hash !== hash) history.replaceState(null, "", hash);
  $("#main").scrollTop = 0;
  watchSubTabs(view);
  ({ estado: renderEstado, inicio: renderHome, hacer: renderHacer, tiktok: renderTikTokView, reel: renderReel, clientes: renderClientsList, cliente: () => renderFicha(state.client), crear: enterWizard, videos: renderVideos, motion: renderMotion, guion: renderGuion, clip: renderClip, voz: renderVoz, collage: renderCollage, drive: renderDrive, descargas: renderDescargas, reverse: renderReverse, post: renderPost, marketing: renderMarketing, musica: renderMusica, ajustes: renderAjustes })[view](arg);
}
$$(".nav2 button").forEach((b) => (b.onclick = () => go(b.dataset.tab)));
document.addEventListener("click", (e) => { const g = e.target.closest("[data-go]"); if (g) go(g.dataset.go); });

// ☁ Subir a Drive desde cualquier sitio donde haya un video terminado: botones <button data-drive="ruta"> o uploadDrive(ruta, botón).
const driveBtn = (rel) => `<button class="btn" type="button" data-drive="${esc(rel)}">${state.videos?.find((x) => x.path === rel)?.drive ? "✓ En Drive" : "☁ Subir a Drive"}</button>`;
async function uploadDrive(rel, btn) {
  const label = btn?.textContent;
  if (btn) { btn.disabled = true; btn.textContent = "Subiendo a Drive…"; }
  try {
    const r = await api("/api/drive/upload", { paths: [rel] });
    if (!r.ok) throw new Error(r.failed?.[0] ?? "no se pudo subir");
    toast(`En Drive › ${r.folder}`);
    if (btn) btn.textContent = "✓ En Drive";
    await loadVideos().catch(() => {}); refreshVideosView();
  } catch (e) {
    toast(/rclone|drive/i.test(e.message) ? `${e.message} · Conéctalo en Ajustes → Drive` : e.message, true);
    if (btn) btn.textContent = label;
  }
  if (btn) btn.disabled = false;
}
document.addEventListener("click", (e) => { const b = e.target.closest("[data-drive]"); if (b) uploadDrive(b.dataset.drive, b); });

// Información de cada cliente (carpetas, web) con una caché corta.
const cinfo = new Map();
async function clientInfo(name, fresh) {
  const hit = cinfo.get(name);
  if (hit && !fresh && Date.now() - hit.t < 15000) return hit.v;
  const [m, s] = await Promise.all([api("/api/media?project=" + enc(name)).catch(() => ({ slots: {} })), api("/api/site?client=" + enc(name)).catch(() => ({ site: null }))]);
  const slots = Object.fromEntries(Object.entries(m.slots).filter(([k]) => !k.startsWith(".")));
  const files = Object.values(slots).flat();
  const v = { slots, site: s.site, count: files.length, folders: Object.entries(slots).filter(([, f]) => f.length).length };
  cinfo.set(name, { t: Date.now(), v });
  return v;
}
const mediaUrl = (client, slot, file) => `/api/media/file?project=${enc(client)}&slot=${enc(slot)}&file=${enc(file)}`;
function coverOf(info, name) {
  const pick = ["items", "shots", ...Object.keys(info.slots)].find((k) => (info.slots[k] ?? []).some((f) => !/\.(mp4|mov|webm|svg)$/i.test(f)));
  const f = pick && info.slots[pick].find((x) => !/\.(mp4|mov|webm|svg)$/i.test(x));
  return f ? mediaUrl(name, pick, f) : null;
}
const clientTracks = (name) => state.tracks.filter((t) => (t.artist ?? "").toLowerCase() === name.toLowerCase() || t.generated?.for?.toLowerCase?.() === name.toLowerCase());

// ----- cliente activo (menú lateral y barra superior) -----
function setClient(name, silent) {
  state.client = name || null;
  if (name) localSet("factory.client", name);
  renderClientChrome();
  if ($("#clientSel")) { if (name && ![...$("#clientSel").options].some((o) => o.value === name)) $("#clientSel").add(new Option(name, name)); $("#clientSel").value = name ?? ""; wizClientChanged(); }
}
async function renderClientChrome() {
  const name = state.client;
  for (const p of ["sb", "top"]) {
    $(`#${p}Client`).setAttribute("aria-label", name ? `Cambiar cliente: ${name}` : "Elegir cliente");
    $(`#${p}Av`).textContent = name ? initials(name) : "–";
    $(`#${p}Name`).textContent = name ?? "Sin cliente";
  }
  $("#sbSub").textContent = name ? "Activo" : "Elige uno";
  if (name) { const i = await clientInfo(name).catch(() => null); $("#topSub").textContent = i ? (i.count ? `${i.count} archivos${i.site ? " · web" : ""}` : "Sin contenido") : ""; if (i) $("#topClient").classList.toggle("warn", !i.count); }
  else $("#topSub").textContent = "";
}
function clientMenu(anchor) {
  const m = $("#clientMenu"), open = clientTrigger === anchor;
  closeMenus(); if (open) return;
  m.innerHTML = "";
  for (const c of state.clients) {
    const b = document.createElement("button"); b.className = c === state.client ? "on" : "";
    b.innerHTML = `<span class="av"></span><span class="cs-t"><b></b></span>`; $(".av", b).textContent = initials(c); $("b", b).textContent = c;
    b.onclick = () => { closeMenus(); setClient(c); if (["cliente", "clientes"].includes(state.tab)) go("cliente"); else if (state.tab === "crear") showStep(wz.step); };
    m.append(b);
  }
  m.insertAdjacentHTML("beforeend", `<hr><button data-go="clientes">＋ Nuevo cliente…</button>`);
  const r = anchor.getBoundingClientRect();
  const below = innerHeight - r.bottom - 18, above = r.top - 18;
  const upward = above > below;
  m.style.maxHeight = `min(60vh, ${Math.max(above, below)}px)`;
  m.hidden = false;
  m.style.left = `${Math.max(12, Math.min(r.left, innerWidth - m.offsetWidth - 12))}px`;
  m.style.top = `${upward ? r.top - m.offsetHeight - 6 : r.bottom + 6}px`;
  clientTrigger = anchor;
  anchor.setAttribute("aria-expanded", "true");
  $("button", m).focus({ preventScroll: true });
  m.scrollTop = 0;
}
$("#sbClient").onclick = (e) => { e.stopPropagation(); clientMenu($("#sbClient")); };
$("#topClient").onclick = (e) => { e.stopPropagation(); clientMenu($("#topClient")); };

// ----- pie del menú: herramientas -----
function renderSideFoot() {
  const t = state.tools ?? {};
  const row = (label, k) => `<span class="row2"><span>${label}</span><span><i class="${t[k]?.ok ? "dot-ok" : "dot-bad"}"></i>${t[k]?.ok ? "OK" : "falta"}</span></span>`;
  $("#sideFoot").innerHTML = `${row("claude", "claude")}${row("ffmpeg", "ffmpeg")}${row("whisper", "whisper")}${row("yt-dlp", "ytdlp")}`;
  $("#sideFoot").onclick = () => go("ajustes");
}

// ----- procesos: campana y panel lateral -----
$("#bell").onclick = () => { const d = $("#procDrawer"); d.hidden = !d.hidden; drawRuns(); };
$("#procClose").onclick = () => ($("#procDrawer").hidden = true);

// ----- búsqueda global -----
const URL_RE = /^https?:\/\/\S+$/i;
$("#gQ").oninput = async () => {
  const q = $("#gQ").value.trim().toLowerCase(), box = $("#gRes");
  if (!q) return (box.hidden = true);
  if (!state.videos.length) await loadVideos().catch(() => {});
  const sec = (title, items) => items.length ? `<div class="gh">${title}</div>` : "";
  box.innerHTML = "";
  if (URL_RE.test($("#gQ").value.trim())) {
    const b = document.createElement("button"); b.innerHTML = `<span>⬇</span><span>Descargar este enlace en <b>${esc(state.client ?? "—")}</b>…</span>`;
    b.onclick = () => { box.hidden = true; if (!state.client) return toast("Elige primero un cliente (menú de la izquierda).", true); openClient(state.client, { tab: "contenido", dl: $("#gQ").value.trim() }); $("#gQ").value = ""; };
    box.append(b);
  }
  const add = (title, items, make) => { if (!items.length) return; box.insertAdjacentHTML("beforeend", `<div class="gh">${title}</div>`); items.slice(0, 5).forEach((it) => { const b = document.createElement("button"); make(b, it); box.append(b); }); };
  add("Clientes", state.clients.filter((c) => c.toLowerCase().includes(q)), (b, c) => { b.innerHTML = `<span class="av">${initials(c)}</span><b></b>`; $("b", b).textContent = c; b.onclick = () => { box.hidden = true; $("#gQ").value = ""; openClient(c); }; });
  add("Videos", state.videos.filter((v) => `${v.name} ${v.client}`.toLowerCase().includes(q)), (b, v) => { b.innerHTML = `<span>▶</span><span><b></b><br><small class="hint"></small></span>`; $("b", b).textContent = v.name; $("small", b).textContent = v.client ?? ""; b.onclick = () => { box.hidden = true; $("#gQ").value = ""; go("videos"); setTimeout(() => { const l = filteredVideos(), i = l.findIndex((x) => x.path === v.path); if (i >= 0) openModal(l, i); }, 60); }; });
  add("Canciones", state.tracks.filter((t) => `${t.artist ?? ""} ${t.title ?? t.id}`.toLowerCase().includes(q)), (b, t) => { b.innerHTML = `<span>♪</span><span><b></b><br><small class="hint"></small></span>`; $("b", b).textContent = t.title ?? t.id; $("small", b).textContent = t.artist ?? ""; b.onclick = () => { box.hidden = true; $("#gQ").value = ""; useTrack(t.id); }; });
  if (!box.children.length) box.innerHTML = '<div class="gh">Sin resultados</div>';
  box.hidden = false;
};
$("#gSearch").onsubmit = (e) => { e.preventDefault(); const f = $("#gRes button"); if (f) f.click(); };
