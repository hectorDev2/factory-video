
// ----- detalle de un video: reproductor + música sincronizada + datos + textos -----
// ----- descripción y hashtags: elegir una propuesta, retocarla y guardarla -----
const pieDe = (c) => (c ? `${c.caption}\n\n${(c.hashtags ?? []).join(" ")}`.trim() : "");
async function copiarPie(texto) { try { await navigator.clipboard.writeText(texto); toast("Copiado"); } catch { toast("No se pudo copiar", true); } }

function captionPanel(box, v) {
  const c = v.caption ?? {}, ops = c.options ?? [], sel = c.selected;
  box.innerHTML = `<h4>Descripción y hashtags</h4><div class="cp-ops"></div>
    <textarea class="cp-tx" rows="3" placeholder="Elige una propuesta o escribe la tuya"></textarea>
    <div class="cp-tags" style="display:flex;flex-wrap:wrap;gap:6px;margin:8px 0"></div>
    <div class="row" style="gap:8px"><input class="cp-new" placeholder="+ añadir hashtag" style="width:170px" /><span class="grow"></span>
      <button class="btn" type="button" data-k="ia">✨ ${ops.length ? "Más propuestas" : "Proponer con IA"}</button><button class="btn" type="button" data-k="copiar">Copiar</button><button class="btn primary" type="button" data-k="guardar">Guardar</button></div>`;
  const tx = $(".cp-tx", box), usados = new Set(sel?.hashtags ?? []), todos = [...new Set([...usados, ...ops.flatMap((o) => o.hashtags ?? [])])];
  tx.value = sel?.caption ?? "";
  const actual = () => ({ caption: tx.value.trim(), hashtags: todos.filter((t) => usados.has(t)) });
  const guardar = async () => { const r = await api("/api/videos/caption", { path: v.path, selected: actual() }); v.caption = r.caption; };
  const chips = () => {
    const cont = $(".cp-tags", box); cont.innerHTML = "";
    for (const t of todos) {
      const b = document.createElement("button"); b.type = "button"; b.className = "pillbtn" + (usados.has(t) ? " on" : ""); b.textContent = t; b.setAttribute("aria-pressed", usados.has(t));
      b.onclick = () => { usados.has(t) ? usados.delete(t) : usados.add(t); chips(); };
      cont.append(b);
    }
  };
  for (const o of ops) {
    const row = document.createElement("label"); row.className = "vd-cap-opt";
    const r = document.createElement("input"); r.type = "radio"; r.name = "cp"; r.checked = !!sel && sel.caption === o.caption;
    const p = document.createElement("p"); p.textContent = pieDe(o);
    r.onchange = async () => {
      tx.value = o.caption; usados.clear(); (o.hashtags ?? []).forEach((t) => { usados.add(t); if (!todos.includes(t)) todos.push(t); }); chips();
      try { await guardar(); toast("Descripción elegida"); } catch (e) { toast(e.message, true); }
    };
    row.append(r, p); $(".cp-ops", box).append(row);
  }
  chips();
  $(".cp-new", box).onkeydown = (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const t = "#" + e.target.value.replace(/[^\p{L}\p{N}_]/gu, ""); if (t.length < 2) return;
    if (!todos.includes(t)) todos.push(t); usados.add(t); e.target.value = ""; chips();
  };
  $('[data-k="copiar"]', box).onclick = () => (tx.value.trim() || usados.size ? copiarPie(pieDe(actual())) : toast("Elige o escribe una descripción", true));
  $('[data-k="guardar"]', box).onclick = async () => { try { await guardar(); toast("Guardado"); } catch (e) { toast(e.message, true); } };
  const ia = $('[data-k="ia"]', box);
  ia.onclick = async () => {
    ia.disabled = true; ia.textContent = "Pensando…";
    try { const r = await api("/api/videos/caption/suggest", { path: v.path }); v.caption = r.caption; if (box.isConnected) captionPanel(box, v); }
    catch (e) { toast(e.message, true); ia.disabled = false; ia.textContent = "✨ Proponer con IA"; }
  };
}

function renderVideoDetail(box, v, opts = {}) {
  box.innerHTML = `<div class="vd">
    <div class="vd-player">
      <div class="vd-frame"><video controls playsinline preload="metadata"></video></div>
      <div class="vd-sync" hidden><canvas></canvas><div class="vd-sync-info"><span class="pulse"></span><span></span></div></div>
    </div>
    <div class="vd-info">
      <h3 class="vd-title"></h3>
      <div class="warn vd-warn" hidden>Música experimental sin licencia: sirve para probar, no para publicar.</div>
      <dl class="vd-meta"></dl>
      <div class="vd-actions"></div>
      <div class="vd-caption"></div>
      <details class="vd-texts" hidden><summary>Editar los textos del video</summary><div class="vd-texts-body"><p class="hint">Cargando…</p></div></details>
    </div></div>`;
  const video = $("video", box);
  $(".vd-player", box).style.setProperty("--ar", v.w && v.h ? v.w / v.h : 0.5625);
  video.src = videoUrl(v); video.poster = posterUrl(v);
  $(".vd-title", box).textContent = v.name;
  $(".vd-warn", box).hidden = !v.experimental;

  const meta = [
    ["Cliente", v.client ?? "—"],
    ["Publicación", v.network ?? "Prueba de plantilla"],
    ["Formato", `${mmss(v.duration)} · ${v.w}×${v.h} · ${fmtSize(v.size)}`],
    ["Canción", v.track ? `${v.track.artist ? v.track.artist + " — " : ""}${v.track.title ?? v.track.id}${v.start != null ? ` (desde ${fmt(v.start)})` : ""}` : "—"],
    ["Creado", fmtDate(v.createdAt)],
  ];
  if (v.model) meta.push(["Hecho con", `${aiLabel(v.model)} + HyperFrames`]);
  const dl = $(".vd-meta", box);
  for (const [k, val] of meta) { const dt = document.createElement("dt"), dd = document.createElement("dd"); dt.textContent = k; dd.textContent = val; dl.append(dt, dd); }

  captionPanel($(".vd-caption", box), v);

  const acts = $(".vd-actions", box);
  const a = document.createElement("a"); a.className = "btn primary"; a.href = videoUrl(v); a.download = `${v.name}.mp4`; a.textContent = "Descargar MP4"; acts.append(a);
  const mk = (label, fn) => { const b = document.createElement("button"); b.className = "btn"; b.textContent = label; b.onclick = fn; acts.append(b); return b; };
  if (v.client) mk("♪ Subtitular", () => lyricsDialog(v.client, v.path, { fromOutput: true, url: videoUrl(v), label: v.name }));
  if (v.strip) {
    const sb = mk("🧹 Quitar subtítulos", async () => {
      if (v.strip === "ia" && !confirm("La IA quita el texto de la película y la vuelve a renderizar. Puede tardar bastante y gasta de tu plan. Se guarda como una copia. ¿Seguir?")) return;
      sb.disabled = true; sb.textContent = "Quitando…";
      try {
        const r = await api("/api/output/strip-text", { path: v.path });
        if (r.id) { pollRuns(); bgRun(r.id, "Quitar subtítulos"); }
        else { toast("Copia sin subtítulos creada"); await loadVideos(); refreshVideosView(); closeModal(); return; }
      } catch (e) { toast(e.message, true); }
      sb.disabled = false; sb.textContent = "🧹 Quitar subtítulos";
    });
    sb.title = v.strip === "ia" ? "La IA quita el texto de la película y la vuelve a renderizar; se guarda como una copia" : "Guarda una copia del video sin la letra encima, en segundos";
  }
  mk("✂ Recortar", () => trimPanel(box, v, video)).title = "Quita segundos del inicio o del final; se guarda como una copia";
  if (v.type === "pelicula" && v.project) mk("🛠 Pedir correcciones", async () => {
    const notes = prompt("¿Qué hay que corregir? Di la escena o el segundo y qué cambiar (el resto se mantiene igual).");
    if (!notes?.trim()) return;
    try { const { id } = await api("/api/film/fix", { path: v.path, notes }); closeModal(); pollRuns(); bgRun(id, "Corregir película"); toast("Codex corrige la película…"); } catch (e) { toast(e.message, true); }
  }).title = "Codex retoma la película, hace solo esos cambios y la vuelve a renderizar (gasta poco: esfuerzo bajo)";
  if (v.type === "pelicula") mk("🔁 Rehacer", () => { closeModal(); go("guion", { recreate: v.path }); }).title = "Abre «Película por guion» con el mismo guion, estilo y ajustes, listo para cambiar lo que quieras y volver a hacerla";
  mk("🎛 Cambiar narrador, música o subtítulos", () => { closeModal(); go("post", v.path); }).title = "Cambia el narrador, la música o los subtítulos, o quita el audio; se guarda como un video nuevo";
  mk("🎙 Poner voz clonada", () => { closeModal(); go("voz", v.path); }).title = "Añade una voz clonada que diga tu texto; se guarda como un video nuevo";
  { const db = mk(v.drive ? "✓ En Drive" : "☁ Subir a Drive", () => uploadDrive(v.path, db)); db.title = v.drive ? "Ya está en tu Drive; pulsa para subirlo otra vez (lo reemplaza)" : "Lo sube a tu Google Drive"; }
  mk("📤 Enviar a TikTok", () => tiktokDialog(v)).title = "Lo sube como borrador a la bandeja de tu app de TikTok, ahora o a la hora que elijas";
  mk("🗑 Eliminar", () => confirmDelete([v], afterDelete)).classList.add("danger");
  mk("Mostrar en Finder", () => api("/api/reveal", { path: v.path }).catch((e) => toast(e.message, true)));
  if (v.project) {
    const sb = mk("Abrir en HyperFrames Studio", async () => {
      sb.disabled = true; sb.textContent = "Abriendo…";
      try { const { url } = await api("/api/studio", { project: v.project }); window.open(url, "_blank", "noopener"); }
      catch (e) { toast(e.message, true); }
      sb.disabled = false; sb.textContent = "Abrir en HyperFrames Studio";
    });
    sb.title = "Editor visual con línea de tiempo del proyecto de este video";
  }
  setupSync(box, v, video);
  bindTexts(box, v, opts);
}
