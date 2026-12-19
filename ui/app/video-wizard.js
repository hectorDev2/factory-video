
// ===================== Asistente «Crear video» (4 pasos) =====================
const wz = { step: 1, inited: false, folders: [], folderClient: null, plan: null, planKey: "", planTimer: null };
const STEP_NAMES = ["Cliente y formato", "Música y beats", "Contenido y ritmo", "Revisión y render"];

function initWizard() {
  if (wz.inited) return; wz.inited = true;
  fillPlatforms();
  $("#duration").value = localGet("factory.duration") ?? "15";
  $("#duration").onchange = () => { localSet("factory.duration", $("#duration").value); setDur(); wizPlanSoon(); };
  $("#model").innerHTML = agentOptionsHtml(localGet("factory.model"));
  $("#model").onchange = () => { localSet("factory.model", $("#model").value); updateSummary(); };
  $("#quality").value = localGet("factory.quality") ?? "looks";
  const syncQ = () => $$("#qualitySeg button").forEach((b) => b.classList.toggle("on", b.dataset.q === $("#quality").value));
  $$("#qualitySeg button").forEach((b) => (b.onclick = () => { $("#quality").value = b.dataset.q; localSet("factory.quality", b.dataset.q); syncQ(); updateSummary(); }));
  syncQ();
  $("#sfx").checked = localGet("factory.sfx") !== "0";
  $("#sfx").onchange = () => { localSet("factory.sfx", $("#sfx").checked ? "1" : "0"); updateSummary(); };
  bindEditor();
  $$("#stepper li[data-step]").forEach((li) => (li.onclick = () => { const n = Number(li.dataset.step); if (n <= wz.step || stepsOk(n - 1)) showStep(n); }));
  $("#wzBack").onclick = () => showStep(Math.max(1, wz.step - 1));
  $("#wzNext").onclick = () => (wz.step === 4 ? generate() : showStep(wz.step + 1));
  $("#planBtn").onclick = () => planNow(true);
  $("#addSources").onclick = () => { if (state.client) openClient(state.client); };
  ["hook", "extra", "brand", "cta", "notes", "videoName"].forEach((id) => ($("#" + id).oninput = () => { delete $("#" + id).dataset.auto; updateSummary(); }));
  $("#phonePlay").onclick = phonePreview;
  jobFields();
}
function enterWizard() {
  initWizard();
  if (state.client) { $("#clientSel").value = state.client; }
  jobFields(); wizClientChanged();
  showStep(wz.step);
}
function missing(n) {
  const out = [];
  if (n >= 1 && !$("#clientSel")?.value) out.push("Elige un cliente");
  if (n >= 2 && !state.track) out.push("Elige una canción");
  if (n >= 3 && !wz.folders.some((f) => f.on)) out.push("Elige al menos una carpeta de contenido");
  return out;
}
const stepsOk = (upTo) => missing(upTo).length === 0;
function showStep(n) {
  wz.step = n;
  $$(".wz-step").forEach((s) => (s.hidden = s.id !== "wz" + n));
  $$("#stepper li[data-step]").forEach((li) => { const k = Number(li.dataset.step); li.classList.toggle("on", k === n); li.classList.toggle("done", k < n); });
  $("#wzBack").hidden = n === 1;
  $("#wzNext").textContent = n === 4 ? "▶ Generar video" : `Siguiente: ${STEP_NAMES[n]} →`;
  if (n === 2) { renderList(); requestAnimationFrame(() => { if (state.track) { $("#editorBox").hidden = false; draw(); } }); }
  if (n === 3) loadFolders().then(() => planNow());
  if (n === 4) renderReview();
  updateSummary();
  $("#main").scrollTop = 0;
}

// ----- paso 1: cliente -----
async function renderClientCards() {
  const box = $("#clientCards"); box.innerHTML = "";
  if (!state.clients.length) { box.innerHTML = '<p class="hint">Aún no hay clientes. <button class="linkbtn" data-go="clientes">Crea el primero</button> y sube sus imágenes.</p>'; return; }
  for (const c of state.clients) {
    const b = document.createElement("button"); b.type = "button"; b.className = "client-pick" + (c === $("#clientSel").value ? " on" : "");
    b.innerHTML = `<span class="av"></span><span class="cs-t"><b></b><small>…</small></span>`; $(".av", b).textContent = initials(c); $("b", b).textContent = c;
    b.onclick = () => setClient(c);
    box.append(b);
    clientInfo(c).then((i) => { $("small", b).textContent = i.count ? `${i.count} archivos${i.site ? " · web" : ""}` : "sin contenido"; });
  }
}
function wizClientChanged() {
  const name = $("#clientSel")?.value; if (!name) return;
  state.client = name;
  $$(".client-pick").forEach((b, i) => b.classList.toggle("on", b.querySelector("b").textContent === name));
  $("#brand").placeholder = name[0].toUpperCase() + name.slice(1);
  api("/api/clients/profile?name=" + enc(name)).then(({ profile: p }) => {
    // valor inicial desde los datos del cliente; lo que ya escribiste tú no se pisa
    const fill = (id, val) => { const el = $("#" + id); if (!el) return; if (!el.value || el.dataset.auto) { el.value = val || ""; if (val) el.dataset.auto = "1"; else delete el.dataset.auto; } };
    fill("brand", p.brand); fill("cta", p.cta); fill("notes", p.notes);
    updateSummary();
  }).catch(() => {});
  clientInfo(name).then((i) => {
    const site = i.site;
    $("#clientNote").textContent = i.count ? `${i.count} archivos en ${i.folders} carpeta${i.folders === 1 ? "" : "s"}${site ? ` · web ${site.host}` : ""}.` : "Este cliente no tiene imágenes todavía: súbelas en su ficha.";
    $("#cta").placeholder = site ? `${site.host}  ·  Pide ahora` : "Pide ahora · tienda.com";
    $("#hook").placeholder = site?.headings?.[0] ? `Ej.: ${site.headings[0]}` : "¿Antojo de pollito?";
    updateSummary();
  });
  wz.folderClient !== name && (wz.folders = [], wz.plan = null, wz.planKey = "");
  if (wz.step === 3) loadFolders().then(() => planNow());
}

function jobFields() {
  sfxHint();
  const cs = $("#clientSel"); const prev = state.client || cs.value || localGet("factory.client");
  cs.innerHTML = `<option value="">— elige un cliente —</option>`;
  for (const c of state.clients) cs.add(new Option(c, c));
  if (state.clients.includes(prev)) cs.value = prev;
  cs.onchange = () => setClient(cs.value);
  renderClientCards();
  if (cs.value) { state.client = cs.value; renderClientChrome(); wizClientChanged(); }
}

// ----- paso 3: carpetas y plan de cortes -----
async function loadFolders() {
  const name = $("#clientSel").value; if (!name) return;
  if (wz.folderClient === name && wz.folders.length) return renderFolderList();
  const info = await clientInfo(name, true);
  const keep = Object.fromEntries(wz.folders.map((f) => [f.name, f.on]));
  wz.folders = Object.entries(info.slots).filter(([, f]) => f.length && !/^(audio|\.)/.test(f[0] ?? "")).map(([n, files]) => ({ name: n, files, on: keep[n] ?? true }));
  wz.folderClient = name;
  renderFolderList();
}
function renderFolderList() {
  const box = $("#folderList"), name = $("#clientSel").value; box.innerHTML = "";
  $("#folderClient").textContent = name ?? "";
  if (!wz.folders.length) { box.innerHTML = '<p class="hint">Este cliente aún no tiene carpetas con imágenes. Sube contenido en su ficha.</p>'; return; }
  wz.folders.forEach((f, i) => {
    const d = document.createElement("div"); d.className = "fpick" + (f.on ? "" : " off"); d.draggable = true;
    d.innerHTML = `<div class="fh"><span class="grip">⠿</span><b></b><input type="checkbox" /></div><div class="ft"></div><small></small>`;
    $("b", d).textContent = `${String(i + 1).padStart(2, "0")} · ${f.name}`; $("input", d).checked = f.on;
    f.files.filter((x) => !/\.(mp4|mov|webm|svg)$/i.test(x)).slice(0, 3).forEach((x) => { const t = document.createElement("div"); t.style.backgroundImage = `url("${mediaUrl(name, f.name, x)}")`; $(".ft", d).append(t); });
    const nv = f.files.filter((x) => /\.(mp4|mov|webm)$/i.test(x)).length;
    $("small", d).textContent = `${f.files.length} archivo${f.files.length === 1 ? "" : "s"}${nv ? ` · ${nv} video${nv === 1 ? "" : "s"}` : ""}`;
    $("input", d).onchange = (e) => { f.on = e.target.checked; renderFolderList(); wizPlanSoon(); updateSummary(); };
    d.ondragstart = (e) => { e.dataTransfer.setData("text/x-folder", String(i)); d.classList.add("drag"); };
    d.ondragend = () => d.classList.remove("drag");
    d.ondragover = (e) => { if (e.dataTransfer.types.includes("text/x-folder")) e.preventDefault(); };
    d.ondrop = (e) => { const from = Number(e.dataTransfer.getData("text/x-folder")); if (Number.isNaN(from) || from === i) return; e.preventDefault(); const [m] = wz.folders.splice(from, 1); wz.folders.splice(i, 0, m); renderFolderList(); wizPlanSoon(); };
    box.append(d);
  });
}
const folderOrder = () => wz.folders.filter((f) => f.on).map((f) => f.name);
function wizPlanSoon() { clearTimeout(wz.planTimer); if (wz.step === 3) wz.planTimer = setTimeout(() => planNow(), 700); }
async function planNow(force) {
  const box = $("#planBox"), client = $("#clientSel").value;
  if (!client || !state.track || !folderOrder().length) { box.innerHTML = '<p class="hint">Elige cliente, canción y al menos una carpeta para ver dónde caerá cada corte.</p>'; return; }
  const body = { client, track: state.track.id, start: state.start, duration: state.dur, folderOrder: folderOrder() };
  const key = JSON.stringify(body);
  if (!force && key === wz.planKey && wz.plan) return drawPlan(wz.plan);
  box.innerHTML = '<p class="hint">Calculando los cortes sobre los beats…</p>'; $("#planInfo").textContent = "";
  try { wz.plan = await api("/api/plan", body); wz.planKey = key; drawPlan(wz.plan); }
  catch (e) { box.innerHTML = ""; box.textContent = e.message; box.className = "hint"; }
  updateSummary();
}
function drawPlan(p) {
  const box = $("#planBox"); box.className = ""; box.innerHTML = "";
  const D = state.dur;
  $("#planInfo").textContent = `${p.plan.length} escenas · ${p.bpm ? Math.round(p.bpm) + " BPM · " : ""}${p.approx ? "beats aproximados (sin análisis guardado)" : `${p.beats} beats`}${p.unused ? ` · ${p.unused} archivo${p.unused === 1 ? "" : "s"} sin sitio` : ""}`;
  const map = document.createElement("div"); map.className = "beatmap";
  for (const t of p.beatTimes ?? []) { const i = document.createElement("i"); i.style.left = `${(t / D) * 100}%`; i.style.height = `${28 + ((t * 7) % 10) * 3}%`; map.append(i); }
  for (const a of p.accents ?? []) { const i = document.createElement("i"); i.className = "acc"; i.style.left = `${(a / D) * 100}%`; i.style.height = "90%"; map.append(i); }
  p.plan.forEach((s, k) => { if (!k) return; const e = document.createElement("em"); e.style.left = `${(s.from / D) * 100}%`; map.append(e); const sp = document.createElement("span"); sp.style.left = `${(s.from / D) * 100}%`; sp.textContent = s.from.toFixed(1); map.append(sp); });
  box.append(map);
  const strip = document.createElement("div"); strip.className = "cuts";
  const name = $("#clientSel").value;
  const thumb = (rel) => { const [slot, ...f] = (rel ?? "").split("/"); return slot ? mediaUrl(name, slot, f.join("/")) : null; };
  const first = (() => { for (const f of wz.folders.filter((x) => x.on)) { const x = f.files.find((y) => !/\.(mp4|mov|webm|svg)$/i.test(y)); if (x) return mediaUrl(name, f.name, x); } return null; })();
  p.plan.forEach((s, k) => {
    const c = document.createElement("div"); c.className = "cut";
    const img = s.items?.length ? thumb(s.items[0]) : first;
    const isVid = s.video && s.items?.[0];
    c.innerHTML = `<div class="ct"><i class="a"></i><i class="b"></i></div><b></b><small></small>`;
    if (isVid) $(".ct", c).insertAdjacentHTML("afterbegin", `<video muted preload="metadata" src="${img}#t=0.1" style="width:100%;height:100%;object-fit:cover;border-radius:8px"></video>`); else if (img) $(".ct", c).style.backgroundImage = `url("${img}")`;
    $(".a", c).textContent = `${s.from.toFixed(1)}s`; $(".b", c).textContent = `${(s.to - s.from).toFixed(1)}s`;
    $("b", c).textContent = k === 0 ? "Gancho" : k === p.plan.length - 1 ? "Cierre" : `Corte ${k}${s.items?.length > 1 ? ` · ${s.items.length} fotos` : ""}`;
    $("small", c).textContent = s.transition && s.transition !== "—" ? `${s.transition}${s.tdur ? ` · ${s.tdur.toFixed(2)}s` : ""}` : "texto de apertura";
    if (s.why) c.title = s.why;
    strip.append(c);
  });
  box.append(strip);
}

// ----- vista previa vertical -----
let phoneTimer = null;
function phonePreview() {
  if (!wz.plan || !state.track) return toast("Primero elige canción y carpetas: así se calculan los cortes.", true);
  clearInterval(phoneTimer);
  audio.currentTime = state.start; audio.play().catch(() => {}); state.playing = true;
  const name = $("#clientSel").value, t0 = performance.now(), p = wz.plan.plan;
  phoneTimer = setInterval(() => {
    const t = (performance.now() - t0) / 1000;
    if (t >= state.dur) { clearInterval(phoneTimer); audio.pause(); state.playing = false; return; }
    const s = p.find((x) => t >= x.from && t < x.to); const rel = s?.items?.[0]; if (!rel) return;
    const [slot, ...f] = rel.split("/"); if (!/\.(mp4|mov|webm|svg)$/i.test(rel)) $("#phoneImg").src = mediaUrl(name, slot, f.join("/"));
  }, 80);
}

// ----- ficha técnica, faltantes y resumen -----
function updateSummary() {
  if (!$("#ficha")) return;
  const p = state.platforms?.find((x) => x.id === $("#format")?.value), client = $("#clientSel")?.value;
  const q = { draft: "Borrador", looks: "Normal", delivery: "Final" }[$("#quality").value];
  const rows = [["Cliente", client || "—"], ["Formato", p ? `${p.network} ${p.label} · ${p.w}×${p.h}` : "—"], ["Duración", `${state.dur} s`],
    ["Pista", state.track ? (state.track.title ?? state.track.id) : "—"], ["Fragmento", state.track ? `${fmt(state.start).slice(0, -3)} – ${fmt(state.start + state.dur).slice(0, -3)}` : "—"],
    ["Cortes previstos", wz.plan ? String(wz.plan.plan.length) : "—"], ["Calidad", q], ["IA", aiLabel($("#model").value)]];
  $("#ficha").innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("");
  const miss = missing(wz.step);
  $("#missing").innerHTML = miss.map((m) => `<span>⚠ ${m}</span>`).join("");
  $("#wzNext").disabled = !!miss.length && wz.step < 4 || (wz.step === 4 && !!missing(3).length);
  $("#wzModel").textContent = aiLabel($("#model").value);
  $("#phoneFmt").textContent = p ? `${p.w / p.h < 1 ? "9:16" : p.w === p.h ? "1:1" : "16:9"} ${p.network}` : "";
  $("#phText").textContent = $("#hook").value || $("#hook").placeholder || "";
  $("#phName").textContent = client ?? "";
  $("#phTrack").textContent = state.track ? `♪ ${state.track.title ?? state.track.id}` : "";
  const im = $("#phoneImg");
  if (client && wz.folders.length) { for (const f of wz.folders.filter((x) => x.on)) { const x = f.files.find((y) => !/\.(mp4|mov|webm|svg)$/i.test(y)); if (x) { const u = mediaUrl(client, f.name, x); if (!im.src.endsWith(u)) im.src = u; break; } } }
  else if (client) clientInfo(client).then((i) => { const c = coverOf(i, client); if (c && !im.src.endsWith(c)) im.src = c; });
  if (wz.step === 4) renderReview();
  $("#sumMain")?.remove;
}
function renderReview() {
  const p = state.platforms?.find((x) => x.id === $("#format")?.value), box = $("#review"); if (!box) return;
  const rows = [["Cliente", $("#clientSel").value || "—"], ["Red social", p ? `${p.network} ${p.label}` : "—"], ["Canción", state.track?.title ?? "—"], ["Fragmento", state.track ? `${fmt(state.start).slice(0, -3)} → ${fmt(state.start + state.dur).slice(0, -3)} (${state.dur} s)` : "—"],
    ["Carpetas", folderOrder().join(" → ") || "—"], ["Cortes", wz.plan ? `${wz.plan.plan.length} escenas` : "—"], ["Titular", $("#hook").value || "lo escribe Claude"], ["Llamada a la acción", $("#cta").value || "lo escribe Claude"]];
  box.innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join("");
}
