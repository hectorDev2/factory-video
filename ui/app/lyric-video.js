
// ===================== Videoclip con letra: fondo que late + canción + letra dinámica oficial =====================
const cl = { runId: null };
async function renderClip() {
  const v = $("#v-clip");
  if (!state.clients.length) { v.innerHTML = '<div class="page-h"><div><span class="eyebrow">Música</span><h1>Videoclip con letra</h1></div></div><p class="hint">Primero crea un cliente en la pestaña Clientes.</p>'; return; }
  const fx = (state.lyricStyles ?? []).map((x) => `<option value="${esc(x.id)}">${esc(x.label)}</option>`).join("");
  v.innerHTML = `<div class="page-h"><div><span class="eyebrow">Música</span><h1>Videoclip con letra</h1><p class="hint" style="margin:6px 0 0;max-width:660px">Un fondo animado que late con los beats de la canción, la canción y la letra dinámica encima. Usa la letra <b>oficial</b> de la canción cuando existe, así que dice exactamente lo que dice el artista. Sin fotos ni videos: solo fondos, letra y efectos.</p></div></div>
    <section class="card2"><div class="wz-card-h"><h3>1 · La canción y el fragmento</h3><button class="linkbtn" data-go="musica">Buscar o descargar en Spotify / YouTube →</button></div>
      <div class="row"><label class="field" style="flex:2;min-width:220px">Canción<select id="clTrack">${state.tracks.map((t) => `<option value="${esc(t.id)}">${esc(t.artist ? t.artist + " — " : "")}${esc(t.title ?? t.id)} (${mmss(t.duration)})</option>`).join("")}</select></label>
        <button class="btn" id="clSpots" type="button" style="align-self:end">🔥 Sugerir los mejores segundos</button></div>
      <div class="cl-pick"><div class="cl-wave" id="clWaveBox"><canvas id="clWave"></canvas><div class="hint cl-wave-msg" id="clWaveMsg">Cargando la forma de onda…</div></div>
        <div class="cl-ticks" id="clTicks"></div>
        <div class="row" style="margin:10px 0 0;align-items:end;gap:10px;flex-wrap:wrap"><button class="btn primary" id="clHear" type="button">▶ Escuchar la selección</button>
          <label class="field">Desde (s)<input id="clStart" type="number" min="0" step="0.1" value="0" style="width:90px" /></label>
          <label class="field">Duración (s)<input id="clDur" type="number" min="8" max="120" step="0.5" value="30" style="width:90px" /></label>
          <b class="tnum" id="clSel" style="flex:1;min-width:180px"></b></div>
        <p class="hint" style="margin:8px 0 0">Arrastra el bloque para moverlo, o sus bordes para cambiar dónde empieza y termina. Haz clic en la onda para llevar el bloque a ese punto.</p></div>
      <div class="spots" id="clSpotsBox" hidden></div></section>
    <section class="card2" style="margin-top:14px"><div class="wz-card-h"><h3>2 · La letra</h3><button class="btn" id="clLyr" type="button">Buscar la letra oficial</button></div>
      <div id="clLyrOut"><p class="hint" style="margin:0">Pulsa «Buscar la letra oficial» para ver qué líneas caen en tu fragmento. Si no existe, se usa la transcripción de la voz, marcada como «sin verificar».</p></div>
      <label class="field" style="margin-top:12px">Tu propia letra <span class="hint">(opcional; pega la letra COMPLETA: sirve para ubicar el fragmento y, sobre todo, para traducir mejor con el contexto de toda la canción)</span>
        <textarea id="clLyrText" rows="7" style="width:100%;resize:vertical" placeholder="Pega aquí la letra, un verso por línea.&#10;Puede ser la canción entera: la fábrica busca qué versos se oyen en el fragmento que elegiste."></textarea></label>
      <p class="hint" id="clLyrNote" style="margin:6px 0 0"></p>
    </section>
    <section class="card2" style="margin-top:14px"><div class="wz-card-h"><h3>3 · Estilo y resultado</h3></div>
      <div class="row" style="margin-bottom:12px"><label class="field" style="flex:1;min-width:260px">Motor visual<select id="clEng"><option value="motion">Motion graphics: neón, formas y efectos (rápido, ~minutos)</option><option value="lemo">Lemo-Opuscar: escenarios de cine hechos por la IA (lento)</option></select></label></div>
      <div id="clLemo" hidden class="card2" style="margin:0 0 12px;padding:12px">
        <p class="hint" style="margin:0 0 10px">La IA dirige <b>escenarios</b> que cuentan la letra (un lugar o mundo por tramo), con los cortes en los beats y <b>sin texto</b>; después se pone encima la letra oficial sincronizada. Tarda <b>de 30 a 90 minutos</b> y gasta bastante de tu plan de Claude (menos con Sonnet y esfuerzo medio). Prueba antes con un fragmento corto (20–30 s).</p>
        <span class="mk-lbl" style="margin-top:0">Estilo de Lemo</span>
        <input type="hidden" id="clFStyle" />
        <div class="lm-sel" id="clFSel"><div class="lm-img"></div><div><b id="clFName">Elige un estilo</b><small id="clFLine"></small></div></div>
        <div class="lm-tools"><input id="clFSearch" type="search" placeholder="Buscar estilo (en español o inglés): acuarela, neón, anime, mapa, tiza…" autocomplete="off" /><span class="hint" id="clFCount"></span></div>
        <div class="row" id="clFCats" style="gap:6px;flex-wrap:wrap;margin:8px 0 0"></div>
        <div class="gu-grid lm-grid" id="clFGrid"><p class="hint">Cargando estilos…</p></div>
        <label class="field" style="margin-top:12px;max-width:320px">Esfuerzo de la IA<select id="clEffort"><option value="medium">Medio (recomendado)</option><option value="high">Alto (más lento y caro)</option></select></label>
        <label class="field" style="margin-top:8px">Idea o ambiente <span class="hint">(opcional)</span><input id="clTheme" placeholder="Ej.: un viaje nocturno por la ciudad, colores cálidos" /></label></div>
      <div class="row"><label class="field">Cliente<select id="clClient">${state.clients.map((c) => `<option${c === state.client ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
        <label class="field">Nombre<input id="clName" placeholder="mi-videoclip" /></label>
        <label class="field">Efecto de la letra<select id="clFx">${fx}</select></label><label class="field">Color<input id="clAccent" type="color" value="#ff5e62" /></label>
        <label class="field">Idioma de la canción<select id="clLang"><option value="auto">Detectar</option><option value="es">Español</option><option value="en">Inglés</option></select></label>
        <label class="field">Ajuste de sincronía (s)<input id="clOff" type="number" min="-2" max="2" step="0.1" value="0" title="Positivo = la letra sale más tarde; negativo = más temprano" /></label>
        <label class="field">Mostrar<select id="clShow"><option value="both">Original + traducción</option><option value="es">Solo español</option><option value="en">Solo inglés</option></select></label></div>
      <div class="row" style="margin-top:12px"><button class="btn primary big" id="clGo" type="button">🎬 Crear el videoclip</button><button class="btn danger" id="clStop" type="button" hidden>✕ Cancelar</button><span class="hint" id="clMsg">Tarda unos minutos; usa una llamada corta de IA para traducir.</span></div>
      <div id="clRun" hidden><div class="progress"><div id="clBar"></div></div><div class="row" style="margin:8px 0 0"><b id="clSt"></b><span class="hint" id="clTm"></span></div><div id="clRes"></div></div></section>`;
  clipPicker();
  $("#clLyrText").oninput = () => {
    const v = $("#clLyrText").value.trim(), n = v ? v.split(/\n/).filter((x) => x.trim()).length : 0;
    $("#clLyrNote").textContent = v.length >= 10 ? `Se usará tu letra (${n} línea${n === 1 ? "" : "s"}) en lugar de la oficial. Se buscan los versos de tu fragmento y la IA usa la letra completa como contexto para traducir con sentido.` : "";
  };
  let fstyles = null;
  $("#clEng").onchange = async () => {
    const lemo = $("#clEng").value === "lemo"; $("#clLemo").hidden = !lemo;
    $("#clMsg").textContent = lemo ? "Con Lemo tarda de 30 a 90 minutos; puedes seguir usando la fábrica." : "Tarda unos minutos; usa una llamada corta de IA para traducir.";
    if (!lemo || fstyles) return;
    try {
      const d = await api("/api/film/styles"); fstyles = d.styles.filter((x) => !x.needsImages);
      if (!d.status.ready) { $("#clFLine").textContent = "⚠ " + (d.status.hint ?? "Lemo-Opuscar no está listo"); }
      const cats = ["", ...new Set(fstyles.map((x) => x.category))];
      let cat = "", q = "", cur = "";
      const ES = { acuarela: "watercolor", neon: "neon", mapa: "map", mapas: "map", papel: "paper", madera: "woodcut", pintura: "painting oil impasto", dibujo: "drawing sketch pencil", lapiz: "pencil", tiza: "chalkboard", pizarra: "chalkboard whiteboard", anime: "anime cel", dibujos: "cartoon", animados: "cartoon", caricatura: "cartoon", retro: "vintage 1920s 80s", antiguo: "vintage 1920s", viejo: "vintage silent", cine: "film", pelicula: "film", mudo: "silent", noticias: "news", noticiero: "news", juego: "game pixel", juegos: "game pixel", pixeles: "pixel", datos: "data", grafico: "chart graph data", tinta: "ink", vidrio: "glass stained", cristal: "glass", juguete: "toy brick", ladrillos: "brick", miniatura: "miniature tilt-shift", isometrico: "isometric", plano: "blueprint", planos: "blueprint", circuito: "circuit", termico: "thermal", sombras: "shadow silhouette", sombra: "shadow silhouette", grabado: "engraving woodcut", cartel: "poster", futurista: "hologram hud sci-fi", ciudad: "city", fuego: "firefly", luz: "light", luces: "light neon", linea: "line", lineas: "lines", collage: "collage", oscuro: "dark", crayon: "crayon", color: "colored" };
      const cname = { "3D & Miniature": "3D y miniatura", Cartoons: "Dibujos animados", "Data & Maps": "Datos y mapas", "Edit & Documentary": "Edición y documental", "Film & Tape": "Cine y cinta", Games: "Juegos", "Graphic & Type": "Gráfico y tipografía", "Instruments & Evidence": "Instrumentos", "Light & Lines": "Luz y líneas", "Line Diagrams": "Diagramas", "Painting & Illustration": "Pintura e ilustración", "Print & Printmaking": "Grabado e impresión", "Screens & Interfaces": "Pantallas", "Sketch & Board": "Boceto y pizarra", "Traditional Crafts": "Artesanía" };
      const poster = (x) => `/api/film/poster?slug=${enc(x.slug)}`;
      const sel = (x) => { cur = x.slug; $("#clFStyle").value = x.slug; $("#clFName").textContent = x.name + (x.film ? " · " + x.film : ""); $("#clFLine").textContent = x.line ?? "";
        const im = $("#clFSel .lm-img"); im.innerHTML = x.hasPoster ? `<img alt="" src="${poster(x)}">` : ""; $$("#clFGrid .gu-card").forEach((c) => c.classList.toggle("on", c.dataset.slug === cur)); };
      const draw = () => {
        $$("#clFCats .pillbtn").forEach((b) => b.classList.toggle("on", b.dataset.c === cat));
        const norm = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        const terms = norm(q).split(/\s+/).filter(Boolean).map((t) => [t, ...(ES[t] ?? "").split(" ")].filter(Boolean));
        const list = fstyles.filter((x) => { if (cat && x.category !== cat) return false; const hay = norm([x.name, x.film, x.line, x.category, x.slug].join(" ")); return terms.every((alts) => alts.some((a) => hay.includes(a))); });
        $("#clFCount").textContent = `${list.length} de ${fstyles.length}`;
        const grid = $("#clFGrid"); grid.innerHTML = list.length ? "" : '<p class="hint">Ningún estilo coincide.</p>';
        for (const x of list) {
          const c = document.createElement("button"); c.type = "button"; c.dataset.slug = x.slug; c.className = "gu-card" + (x.slug === cur ? " on" : ""); c.innerHTML = '<div class="gu-img"></div><b></b><small></small>';
          if (x.hasPoster) { const im = document.createElement("img"); im.loading = "lazy"; im.alt = ""; im.src = poster(x); $(".gu-img", c).append(im); }
          $("b", c).textContent = x.name; $("small", c).textContent = x.line ?? ""; c.onclick = () => sel(x); grid.append(c);
        }
      };
      $("#clFCats").innerHTML = ""; for (const c of cats) { const b = document.createElement("button"); b.type = "button"; b.className = "pillbtn"; b.dataset.c = c; b.textContent = c ? (cname[c] ?? c) : "Todos"; b.onclick = () => { cat = c; draw(); }; $("#clFCats").append(b); }
      $("#clFSearch").oninput = () => { q = $("#clFSearch").value.trim(); draw(); };
      draw(); sel(fstyles.find((x) => x.slug === "watercolor") ?? fstyles[0]);
    } catch (e) { $("#clFLine").textContent = "⚠ " + e.message; }
  };
  $("#clSpots").onclick = () => showHotspots($("#clSpotsBox"), $("#clSpots"), $("#clTrack").value, Number($("#clDur").value) || 30, (t) => { $("#clStart").value = Math.round(t); $("#clStart").dispatchEvent(new Event("input")); });
  $("#clLyr").onclick = async () => {
    const out = $("#clLyrOut"), btn = $("#clLyr"); btn.disabled = true; out.innerHTML = '<p class="hint" style="margin:0">Buscando…</p>';
    try {
      const r = await api(`/api/track/lyrics?id=${enc($("#clTrack").value)}&start=${Number($("#clStart").value) || 0}&len=${Number($("#clDur").value) || 30}`);
      if (r.own) { $("#clLyrText").value = r.own; $("#clLyrText").oninput(); out.innerHTML = '<p class="hint" style="margin:0">✅ Es una canción tuya: se usa la letra con la que la creaste.</p>'; btn.disabled = false; return; }
      if (!r.found) { out.innerHTML = '<p class="hint" style="margin:0">⚠ No hay letra oficial con tiempos para esta canción. Pega la letra en el cuadro de abajo (<b>recomendado</b>) o se usará la transcripción de la voz (<b>sin verificar</b>).</p>'; return; }
      out.innerHTML = `<p class="hint" style="margin:0 0 8px">✅ Letra oficial encontrada: <b>${esc(r.artist)} — ${esc(r.title)}</b> · ${r.lines.length} líneas en tu fragmento${r.drift > 6 ? ` · ⚠ la duración difiere ${Math.round(r.drift)} s: puede ser otra versión` : ""}</p><ol class="cl-lines"></ol>`;
      for (const l of r.lines) { const li = document.createElement("li"); li.innerHTML = `<small>${mmss(Math.max(0, l.t))}</small><span></span>`; $("span", li).textContent = l.text || "♪"; $(".cl-lines", out).append(li); }
      if (!r.lines.length) $(".cl-lines", out).insertAdjacentHTML("beforebegin", '<p class="hint">Este tramo no tiene letra (instrumental).</p>');
    } catch (e) { out.innerHTML = `<p class="hint" style="margin:0">${esc(e.message)}</p>`; }
    btn.disabled = false;
  };
  $("#clGo").onclick = async () => {
    const track = $("#clTrack").value; if (!track) return toast("No hay canciones: añade una desde Música.", true);
    const name = $("#clName").value.trim() || slug(track).slice(0, 40);
    $("#clGo").disabled = true; $("#clMsg").textContent = "";
    try {
      const r = await api("/api/clip", { client: $("#clClient").value, name, track, start: Number($("#clStart").value) || 0, duration: Number($("#clDur").value) || 30, style: $("#clFx").value, accent: $("#clAccent").value, language: $("#clLang").value, show: $("#clShow").value, lyricsText: $("#clLyrText").value.trim(), model: $("#clEng").value === "lemo" && !/^claude/.test(state.ai?.text ?? "") ? "claude:sonnet" : state.ai?.text, offset: Number($("#clOff").value) || 0, engine: $("#clEng").value, ...($("#clEng").value === "lemo" ? { filmStyle: $("#clFStyle").value, effort: $("#clEffort").value, theme: $("#clTheme").value.trim() } : {}) });
      cl.runId = r.id; $("#clMsg").textContent = r.custom ? "Con tu letra." : r.official ? "Con la letra oficial." : "Sin letra oficial: se usará la transcripción.";
      const box = $("#clRun"); box.hidden = false; $("#clRes").innerHTML = ""; $("#clBar").style.width = "0"; $("#clStop").hidden = false;
      $("#clStop").onclick = async () => { try { await api("/api/runs/cancel", { id: r.id }); } catch (e) { toast(e.message, true); } };
      const run = await pollRun(r.id, { bar: $("#clBar"), status: $("#clSt"), time: $("#clTm") });
      $("#clSt").textContent = "¡Videoclip listo!"; await loadVideos().catch(() => {});
      const fid = typeof run.fidelity === "number" ? `<p class="hint">Fidelidad de la letra: <b>${run.fidelity} %</b> de lo que se oye coincide con la letra oficial${run.officialLyrics ? "" : " (no se pudo usar la oficial)"}.</p>` : "";
      const plan = (run.visualPlan ?? []).length ? `<p class="hint" style="margin:10px 0 4px"><b>Guion visual</b> que diseñó la IA:</p><ol class="cl-lines">${run.visualPlan.map((e) => `<li><small>${mmss(e.inicio)}</small><span><b>${esc(e.animo ?? "")}</b> · ${esc(e.motivo)}${e.motivo2 ? " + " + esc(e.motivo2) : ""}${(e.efectos ?? []).length ? " · " + esc(e.efectos.join(", ")) : ""} — ${esc(e.idea ?? "")}</span></li>`).join("")}</ol>` : "";
      $("#clRes").innerHTML = `<video class="mo-vid" controls playsinline src="/api/output?path=${enc(run.outputs[0])}&m=${Date.now()}"></video><p class="row" style="gap:8px;margin:8px 0 0">${driveBtn(run.outputs[0])}</p>${fid}${plan}<p class="hint"><button class="linkbtn" data-go="videos">Ver en Videos →</button></p>`;
    } catch (e) { if ($("#clSt")) { $("#clSt").textContent = "No se pudo terminar"; $("#clRes").innerHTML = '<pre class="log"></pre>'; $("#clRes pre").textContent = e.message; } else toast(e.message, true); }
    if ($("#clGo")) { $("#clGo").disabled = false; $("#clStop").hidden = true; }
  };
}
