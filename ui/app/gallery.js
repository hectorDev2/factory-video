
// ---------- videos: galería, reproductor y detalle ----------
const posterUrl = (v) => `/api/poster?path=${enc(v.path)}&m=${Math.round(v.mtime)}`;
const videoUrl = (v) => `/api/output?path=${enc(v.path)}&m=${Math.round(v.mtime)}`;
const fmtSize = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} KB`);
const fmtDate = (ms) => new Date(ms).toLocaleString("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
const vKey = (v) => v.client ?? "plantillas";
const isActive = (r) => ["trabajando", "en cola"].includes(r.status);

async function loadVideos() { state.videos = (await api("/api/videos")).videos; return state.videos; }

function filteredVideos() {
  return state.videos.filter((v) => (!state.vClient || (state.vClient === "__drive" ? !!v.drive : state.vClient === "__guion" ? v.type === "pelicula" : vKey(v) === state.vClient)) && (!state.vNet || (v.network ?? "Plantillas") === state.vNet));
}

function refreshVideosView() { if (state.tab === "videos" && $("#vGrid")) { renderVideosSide(); drawGrid(); } }

function drawGrid() {
  const grid = $("#vGrid"); if (!grid) return;
  // red social: opciones según lo que haya
  const nets = [...new Set(state.videos.map((v) => v.network ?? "Plantillas"))].sort();
  const sel = $("#vNet"); sel.innerHTML = ""; sel.add(new Option("Todas las redes", ""));
  for (const n of nets) sel.add(new Option(n, n));
  sel.value = nets.includes(state.vNet) ? state.vNet : (state.vNet = "");
  sel.onchange = () => { state.vNet = sel.value; drawGrid(); };

  const list = filteredVideos();
  const total = list.reduce((a, v) => a + v.size, 0);
  $("#vCount").textContent = `${list.length} video${list.length === 1 ? "" : "s"} · ${fmtSize(total)}`;
  grid.innerHTML = "";
  if (!list.length) {
    grid.innerHTML = '<div class="vempty"><b>Aún no hay videos aquí</b>Crea el primero desde «Crear»: elige una canción, el fragmento y genera.</div>';
    return;
  }
  grid.classList.toggle("selmode", state.vSelMode);
  list.forEach((v, i) => {
    const toggle = () => { state.vSel.has(v.path) ? state.vSel.delete(v.path) : state.vSel.add(v.path); card.classList.toggle("sel", state.vSel.has(v.path)); updateSelBar(); };
    const card = videoCard(v, () => (state.vSelMode ? toggle() : openModal(list, i)));
    if (state.vSelMode) { card.insertAdjacentHTML("afterbegin", '<span class="chk"></span>'); card.classList.toggle("sel", state.vSel.has(v.path)); }
    grid.append(card);
  });
  updateSelBar();
}

function videoCard(v, onOpen) {
  const b = document.createElement("button"); b.className = "vcard" + (v.w / v.h > 1.2 ? " wide" : "");
  b.innerHTML = `<div class="vthumb"><img loading="lazy" alt=""><span class="exp" hidden>exp</span><span class="pill l"></span><span class="pill r"></span><span class="dv" hidden title="Ya está en Drive">☁ Drive</span><span class="qa" hidden></span><span class="play-ico">▶</span></div><div class="vmeta"><b></b><small></small></div>`;
  const thumb = $(".vthumb", b);
  thumb.style.setProperty("--ar", v.w && v.h ? v.w / v.h : 0.5625);
  const img = $("img", b); img.src = posterUrl(v); img.onerror = () => (img.style.display = "none");
  $(".exp", b).hidden = !v.experimental; $(".dv", b).hidden = !v.drive;
  { const q = $(".qa", b), c = v.qa?.checks ?? []; q.hidden = !c.length; if (c.length) { q.textContent = `${v.qa.ok ? "⚠" : "✕"} ${c.length}`; q.classList.toggle("bad", !v.qa.ok); q.title = "Control de calidad:\n" + c.map((x) => `• ${x.label}${x.detail ? " (" + x.detail + ")" : ""}`).join("\n"); } }
  $(".pill.l", b).textContent = v.network ?? "Plantilla";
  $(".pill.r", b).textContent = mmss(v.duration);
  $("b", b).textContent = v.name;
  $("small", b).textContent = `${v.client ?? "plantillas"} · ${fmtDate(v.createdAt)}`;
  // al pasar el cursor, vista previa muda
  let timer;
  b.onmouseenter = () => { timer = setTimeout(() => { const vid = document.createElement("video"); Object.assign(vid, { src: videoUrl(v), muted: true, loop: true, playsInline: true }); thumb.append(vid); vid.play().catch(() => {}); }, 350); };
  b.onmouseleave = () => { clearTimeout(timer); $("video", thumb)?.remove(); };
  b.onclick = onOpen;
  return b;
}

// ----- ventana con el reproductor -----
const modal = { list: [], i: 0 };
function openModal(list, i) {
  modal.list = list; modal.i = i;
  $("#modal").hidden = false; document.body.style.overflow = "hidden";
  showModalVideo();
}
function showModalVideo() {
  const v = modal.list[modal.i]; if (!v) return;
  renderVideoDetail($("#modalBody"), v, { onChange: (fresh) => { modal.list[modal.i] = fresh; refreshVideosView(); } });
  const many = modal.list.length > 1;
  $("#modalPrev").hidden = $("#modalNext").hidden = !many;
}
function stepModal(d) { modal.i = (modal.i + d + modal.list.length) % modal.list.length; showModalVideo(); }
function closeModal() { $("#modal").hidden = true; $("#modalBody").innerHTML = ""; document.body.style.overflow = ""; }
$("#modalX").onclick = $("#modalBg").onclick = closeModal;
$("#modalPrev").onclick = () => stepModal(-1);
$("#modalNext").onclick = () => stepModal(1);
addEventListener("keydown", (e) => {
  if ($("#modal").hidden) return;
  if (e.key === "Escape") closeModal();
  else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !e.target.closest("input, textarea, select, video")) stepModal(e.key === "ArrowLeft" ? -1 : 1);
});
