
// ---------- clientes y sus carpetas ----------
const AUDIO_RE = /\.(mp3|m4a|wav|aac|flac|ogg)$/i, MEDIA_RE = /\.(jpe?g|png|webp|gif|avif|svg|mp4|mov|webm)$/i;
const AUDIO_DIRS = ["audio", "music", "musica", "música", "sonido"];
state.client = null;

function renderSlots(name, have, folders) {
  const box = $("#slots"); if (!box) return; box.innerHTML = "";
  for (const folder of folders) {
    const files = have[folder] ?? [];
    const el = document.createElement("section"); el.className = "slot";
    el.innerHTML = `<div class="slot-head"><h3></h3><span class="count ${files.length ? "ok" : "low"}">${files.length}</span><span class="hint"></span><button class="btn">+ Añadir</button></div><div class="thumbs"></div>`;
    el.querySelector("h3").textContent = `${folder}/`;
    el.querySelector(".hint").textContent = { shots: "capturas de la web o la app", items: "productos, platos, servicios…", logo: "logotipo (PNG con transparencia si puedes)", recorridos: "grabaciones de la web haciendo scroll (video sin audio)" }[folder] ?? "";
    const grid = el.querySelector(".thumbs");
    if (!files.length) grid.innerHTML = '<div class="drop" style="grid-column:1/-1;padding:18px">Suelta aquí las imágenes</div>';
    files.forEach((f, i) => {
      const src = `/api/media/file?project=${encodeURIComponent(name)}&slot=${encodeURIComponent(folder)}&file=${encodeURIComponent(f)}`;
      const d = document.createElement("div"); d.className = "thumb";
      d.innerHTML = `${/\.(mp4|mov|webm)$/i.test(f) ? "<video muted></video>" : '<img loading="lazy" alt="" />'}<span class="n"></span><button class="x" title="Quitar">✕</button><small></small>`;
      d.firstElementChild.src = /\.(mp4|mov|webm)$/i.test(f) ? `${src}#t=0.1` : src;
      if (d.firstElementChild.tagName === "VIDEO") d.firstElementChild.preload = "metadata";
      d.querySelector(".n").textContent = i + 1;
      if (/\.(mp4|mov|webm)$/i.test(f)) {
        const lb = document.createElement("button"); lb.className = "lyr"; lb.textContent = "♪ Subtitular"; lb.title = "Subtitular en español e inglés, con efectos";
        lb.onclick = (e) => { e.stopPropagation(); lyricsDialog(name, `${folder}/${f}`); };
        d.append(lb);
      }
      d.querySelector("small").textContent = f;
      d.title = f;
      d.querySelector(".x").onclick = async (e) => {
        e.stopPropagation();
        await api("/api/media/delete", { project: name, slot: folder, file: f }); openClient(name);
      };
      // Arrastrar una miniatura sobre otra cambia el orden.
      d.draggable = true;
      d.ondragstart = (e) => { e.stopPropagation(); e.dataTransfer.setData("text/x-factory", JSON.stringify({ slot: folder, i })); d.classList.add("dragging"); };
      d.ondragend = () => d.classList.remove("dragging");
      d.ondragover = (e) => { if (e.dataTransfer.types.includes("text/x-factory")) { e.preventDefault(); e.stopPropagation(); d.classList.add("target"); } };
      d.ondragleave = () => d.classList.remove("target");
      d.ondrop = async (e) => {
        const raw = e.dataTransfer.getData("text/x-factory"); if (!raw) return;
        e.preventDefault(); e.stopPropagation(); d.classList.remove("target");
        const from = JSON.parse(raw); if (from.slot !== folder || from.i === i) return;
        const order = [...files]; const [moved] = order.splice(from.i, 1); order.splice(i, 0, moved);
        await api("/api/media/order", { project: name, slot: folder, files: order }); openClient(name);
      };
      grid.append(d);
    });
    bindDrop(el, folder);
    el.querySelector(".slot-head .btn").onclick = (e) => { e.stopPropagation(); pickFiles(folder, false); };
    $("#slots").append(el);
  }
}

// Tarjeta «Web del cliente»: importar, ver lo que se leyó y crear el video de esa web.
function bindSite(name, site) {
  const info = $("#siteInfo"), input = $("#siteUrl");
  input.value = site?.url ?? "";
  if (site) {
    const c = site.colors ?? {}, n = (pre) => site.files.filter((f) => f.startsWith(pre)).length;
    const sw = (hex) => `<span class="swatch"><i style="background:${hex}"></i>${hex}</span>`;
    info.className = "site-info";
    info.innerHTML = `
      <div class="line"><span class="k">Web</span><a href="${site.url}" target="_blank" rel="noopener" class="linkbtn"></a><span class="hint">capturada ${fmtDate(site.capturedAt)}</span></div>
      <div class="line"><span class="k">Colores</span>${[...(c.accents ?? []), c.background, c.ink].filter(Boolean).map(sw).join("")}</div>
      <div class="line"><span class="k">Tipografías</span><span></span></div>
      <div class="line"><span class="k">Secciones</span><span></span></div>
      <div class="line"><span class="k">Se guardó</span><span>${n("shots/")} capturas · ${n("recorridos/")} recorridos en video · ${n("items/")} fotos de productos${site.logo ? " · logo" : ""}</span></div>
      <div class="line"><button class="btn primary" id="siteMake">Crear un video de esta web →</button><span class="hint">Los archivos nuevos empiezan por <code>web-</code>; borra los que no quieras usar.</span></div>`;
    $("a", info).textContent = site.host;
    const spans = info.querySelectorAll(".line:nth-child(3) span:last-child, .line:nth-child(4) span:last-child");
    spans[0].textContent = [site.fonts?.heading, site.fonts?.body].filter(Boolean).join(" · ") || "—";
    spans[1].textContent = (site.nav ?? []).map((x) => x.label).join(" · ") || "—";
    $("#siteMake").onclick = () => { setClient(name); go("crear"); toast(`Elige una canción para el video de ${site.host}`); };
  }
  $("#siteForm").onsubmit = async (e) => {
    e.preventDefault();
    const url = input.value.trim(); if (!url) return toast("Escribe la dirección de la web.", true);
    const btn = $("#siteBtn"); btn.disabled = true;
    $("#siteProg").hidden = false; $("#siteBar").style.width = "2%"; $("#sitePhase").textContent = "Empezando…";
    try {
      const { id } = await api("/api/site/capture", { client: name, url, record: $("#siteRec").checked });
      for (;;) {
        const r = await api("/api/site/status?id=" + encodeURIComponent(id));
        $("#siteBar").style.width = `${r.pct}%`; $("#sitePhase").textContent = `${r.phase}… ${Math.round(r.pct)}%`;
        if (r.status === "listo") { toast(`Web importada: ${r.site.host}`); return openClient(name); }
        if (r.status === "falló") throw new Error(r.error);
        await new Promise((ok) => setTimeout(ok, 1200));
      }
    } catch (err) { $("#sitePhase").textContent = ""; $("#siteProg").hidden = true; toast(err.message, true); btn.disabled = false; }
  };
}

// Tarjeta «Descargar un video por enlace» (yt-dlp).
function bindDownload(name, opts = {}) {
  const fmt = (x) => `${Math.floor(x / 60)}:${(x % 60).toFixed(1).padStart(4, "0")}`;
  let jobId = null;
  const progress = async (id) => {
    jobId = id;
    for (;;) {
      const r = await api("/api/media/ingest/status?id=" + encodeURIComponent(id));
      const secs = Math.round((Date.now() - (r.startedAt ?? Date.now())) / 1000), quiet = Date.now() - (r.updatedAt ?? Date.now()) > 40000;
      $("#dlBar").style.width = `${r.pct ?? 2}%`;
      $("#dlPhase").textContent = `${r.phase ?? ""}… ${Math.round(r.pct ?? 0)}% · ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}${quiet ? " · sin novedades; a veces el sitio tarda, puedes cancelar" : ""}`;
      if (r.status === "listo") { jobId = null; return r; }
      if (r.status === "falló") { jobId = null; throw new Error(r.error); }
      await new Promise((ok) => setTimeout(ok, 1000));
    }
  };
  $("#dlCancel").onclick = () => { if (jobId) api("/api/media/ingest/cancel", { id: jobId }).catch(() => {}); };
  const busy = (on, label) => {
    $("#dlBtn").disabled = on; $("#dlPick").disabled = on; $("#dlProg").hidden = !on;
    if (on) { $("#dlBar").style.width = "2%"; $("#dlPhase").textContent = label; }
  };
  // Descarga final a la carpeta del cliente (todo el video o solo [start, end]).
  const start = async (url, range) => {
    busy(true, "Empezando…");
    try {
      if (name) await api("/api/clients", { name }); // por si el cliente solo existía en esta página
      const { id } = await api("/api/media/ingest", { client: name || undefined, url, folder: "clips", audio: !!$("#dlAudio")?.checked, ...(range ?? {}) });
      const r = await progress(id);
      toast(`Descargado: ${r.title || r.file}${range ? ` (${Math.round(range.end - range.start)} s)` : ""}`);
      if (opts.onDone) { busy(false); return opts.onDone(r, range); }
      return name ? openClient(name) : busy(false);
    } catch (err) { toast(err.message, true); busy(false); }
  };

  // Elegir el tramo: se baja una copia ligera (480p) para escucharla aquí y marcar inicio y fin en vivo.
  const pk = { url: null, dur: 0 };
  const v = $("#pkVideo"), A = $("#pkA"), B = $("#pkB");
  const sync = (who) => {
    let a = Number(A.value), b = Number(B.value);
    if (who === "a" && a > b - 0.5) a = Math.max(0, b - 0.5);
    if (who === "b" && b < a + 0.5) b = Math.min(pk.dur, a + 0.5);
    A.value = a; B.value = b;
    $("#pkSel").style.left = `${(a / pk.dur) * 100}%`; $("#pkSel").style.width = `${((b - a) / pk.dur) * 100}%`;
    $("#pkTimes").textContent = `${fmt(a)} → ${fmt(b)}  ·  ${Math.round(b - a)} s`;
    $("#pkGo").textContent = `Descargar fragmento (${Math.round(b - a)} s)`;
    if (who === "a") v.currentTime = a;
    if (who === "b" && v.paused) v.currentTime = Math.max(a, b - 1.5);
  };
  A.oninput = () => sync("a"); B.oninput = () => sync("b");
  $("#pkSetA").onclick = () => { A.value = Math.min(v.currentTime, Number(B.value) - 0.5); sync(); };
  $("#pkSetB").onclick = () => { B.value = Math.max(v.currentTime, Number(A.value) + 0.5); sync(); };
  v.ontimeupdate = () => { if ($("#pkLoop").checked && !v.paused && v.currentTime >= Number(B.value)) v.currentTime = Number(A.value); };
  $("#pkPlay").onclick = () => { v.currentTime = Number(A.value); v.play(); };
  $("#pkCancel").onclick = () => { v.pause(); v.removeAttribute("src"); $("#dlPicker").hidden = true; $("#dlResults").hidden = false; };
  $("#pkGo").onclick = () => { v.pause(); $("#dlPicker").hidden = true; $("#dlResults").hidden = false; start(pk.url, { start: Number(A.value), end: Number(B.value) }); };
  const pick = async (url) => {
    pk.url = url; busy(true, "Preparando la vista previa (480p)…"); $("#dlPicker").hidden = true;
    try {
      const { id } = await api("/api/media/ingest", { url, preview: true });
      const r = await progress(id);
      busy(false);
      pk.dur = r.duration || 1;
      $("#pkTitle").textContent = r.title ?? url; $("#pkInfo").textContent = `${r.uploader ?? ""} · ${fmt(pk.dur)}`;
      A.max = B.max = pk.dur; A.value = 0; B.value = Math.min(pk.dur, 30);
      v.src = `/api/media/preview?id=${encodeURIComponent(r.preview)}`;
      $("#dlResults").hidden = true; $("#dlPicker").hidden = false; sync(); $("#dlPicker").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) { toast(err.message, true); busy(false); }
  };

  $("#dlForm").onsubmit = (e) => {
    e.preventDefault();
    const url = $("#dlUrl").value.trim(); if (!url) return toast("Pega el enlace del video.", true);
    start(url);
  };
  $("#dlPick").onclick = () => { const url = $("#dlUrl").value.trim(); if (!url) return toast("Pega el enlace del video.", true); pick(url); };
  $("#dlSearch").onsubmit = async (e) => {
    e.preventDefault();
    const q = $("#dlQ").value.trim(); if (!q) return;
    const box = $("#dlResults"); box.textContent = "Buscando…";
    try {
      const { results } = await api("/api/video/search?q=" + encodeURIComponent(q));
      box.innerHTML = "";
      if (!results.length) box.textContent = "Sin resultados.";
      for (const r of results) {
        const row = document.createElement("div"); row.className = "dl-item";
        const m = r.duration ? `${Math.floor(r.duration / 60)}:${String(Math.round(r.duration % 60)).padStart(2, "0")}` : "";
        row.innerHTML = `<img alt="" loading="lazy" /><div><b></b><span class="hint"></span></div><div class="row" style="gap:6px"><button class="btn" data-k="cut">✂ Fragmento</button><button class="btn primary" data-k="all">Todo</button></div>`;
        row.querySelector("img").src = r.thumb;
        row.querySelector("b").textContent = r.title;
        row.querySelector("span").textContent = [r.channel, m].filter(Boolean).join(" · ");
        row.querySelector('[data-k="all"]').onclick = () => start(r.url);
        row.querySelector('[data-k="cut"]').onclick = () => pick(r.url);
        box.append(row);
      }
    } catch (err) { box.textContent = ""; toast(err.message, true); }
  };
}

function bindDrop(el, slotId) {
  el.ondragover = (e) => { if (e.dataTransfer.types.includes("text/x-factory")) return; e.preventDefault(); el.classList.add("over"); };
  el.ondragleave = () => el.classList.remove("over");
  el.ondrop = async (e) => {
    if (e.dataTransfer.types.includes("text/x-factory")) return;
    e.preventDefault(); e.stopPropagation(); el.classList.remove("over");
    const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
    const files = (await Promise.all(entries.map((en) => walk(en, "")))).flat();
    upload(files, slotId);
  };
  if (!slotId) el.onclick = () => pickFiles(null, true);
}

function pickFiles(slotId, dir) {
  const inp = document.createElement("input"); inp.type = "file"; inp.multiple = true;
  if (dir) inp.webkitdirectory = true;
  inp.onchange = () => upload([...inp.files].map((f) => ({ file: f, path: f.webkitRelativePath || f.name })), slotId);
  inp.click();
}

// Recorre carpetas soltadas: devuelve [{file, path: "assets/items/x.jpg"}].
async function walk(entry, prefix) {
  if (entry.isFile) return [{ file: await new Promise((ok, ko) => entry.file(ok, ko)), path: prefix + entry.name }];
  const reader = entry.createReader(), out = [];
  for (;;) {
    const batch = await new Promise((ok, ko) => reader.readEntries(ok, ko));
    if (!batch.length) break;
    for (const en of batch) out.push(...(await walk(en, prefix + entry.name + "/")));
  }
  return out;
}

async function upload(items, slotId) {
  const plan = [], skipped = [];
  for (const { file, path } of items) {
    const parts = path.split("/"), parent = (parts.at(-2) ?? "").toLowerCase();
    if (file.name.startsWith(".")) continue;
    if (AUDIO_RE.test(file.name) && (!slotId || AUDIO_DIRS.includes(parent))) plan.push({ file, kind: "audio" });
    else if (!MEDIA_RE.test(file.name)) skipped.push(path);
    // Soltado en una carpeta concreta → esa. Soltado arriba → la subcarpeta donde está (o "general").
    else plan.push({ file, kind: "media", slot: slotId ?? (parts.length > 2 || (parts.length === 2 && !/^assets$/i.test(parts[0])) ? slug(parts.at(-2)) : "general") });
  }
  if (!plan.length) return toast(`No encontré imágenes, video ni audio.${skipped.length ? `\nIgnorados: ${skipped.length}` : ""}`, true);
  const name = state.client;
  let done = 0, newTracks = [];
  for (const it of plan) {
    toast(`Subiendo ${++done} de ${plan.length}…`);
    const q = new URLSearchParams({ project: name, file: it.file.name, ...(it.slot ? { slot: it.slot } : {}) });
    const res = await fetch(`/api/${it.kind === "audio" ? "music" : "media"}/upload?${q}`, { method: "POST", body: it.file });
    const out = await res.json();
    if (!res.ok) { toast(out.error, true); continue; }
    if (out.id) newTracks.push(out.id);
  }
  Object.assign(state, await api("/api/state"));
  renderList();
  await openClient(name);
  const counts = Object.entries(plan.reduce((m, p) => ((m[p.slot ?? "audio → música"] = (m[p.slot ?? "audio → música"] ?? 0) + 1), m), {})).map(([k, v]) => `${k}: ${v}`).join(" · ");
  toast(`Subido ${counts}${skipped.length ? `\nIgnorados ${skipped.length} (no son imagen, video ni audio)` : ""}`);
}
