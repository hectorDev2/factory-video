
// ===================== Posproducción: audio y ajustes de un video ya hecho =====================
const pp = { d: null, timer: null };
const ppSrc = (r) => `/api/post/file?f=${enc(r)}&t=${Date.now()}`;
const ppCorto = (r) => r.replace(/^output[\/\\]/, "").replace(/\.audio\.json$/, "");

async function renderPost(arg, filtro = "") {
  const v = $("#v-post");
  pp.sel = pp.d = null;
  v.innerHTML = `<div class="page-h"><div><span class="eyebrow">Biblioteca</span><h1>Posproducción</h1><p class="hint" style="margin:6px 0 0;max-width:660px">Elige cualquier video de tu biblioteca y cambia su narrador, añade subtítulos, cambia la música o quítale el audio. Cada vez se crea un video nuevo; el original no se toca.</p></div></div>
    <section class="card2"><div class="wz-card-h"><h3><span class="stepn">1</span> Elige el video</h3><span class="grow"></span><input id="ppQ" type="search" placeholder="Buscar por nombre…" aria-label="Buscar video" style="max-width:240px" /></div>
      <div class="pp-grid" id="ppGrid" role="listbox" aria-label="Videos de la biblioteca"></div></section>
    <div id="ppCarga" role="status"></div><div id="ppForm"></div><div id="ppJob"></div>`;
  const busqueda = $("#ppQ");
  busqueda.value = filtro;
  const [lista, lib] = await Promise.all([api("/api/post/list").catch(() => null), state.videos?.length ? { videos: state.videos } : api("/api/videos").catch(() => ({ videos: [] }))]);
  if (!busqueda.isConnected) return;
  const disponible = ["hojas", "voces", "audios"].every(k => Array.isArray(lista?.[k]));
  pp.lista = disponible ? lista : null;
  if (!disponible) {
    $("#ppGrid").insertAdjacentHTML("beforebegin", '<p role="alert" class="hint">No se pudieron cargar las opciones de edición. Podés buscar videos mientras tanto. <button type="button" class="btn" id="ppRetry">Reintentar</button></p>');
    $("#ppRetry").onclick = () => renderPost(arg, busqueda.value);
  }
  const todos = (lib.videos ?? []).filter((x) => x.path.endsWith(".mp4"));
  const conHoja = new Set((pp.lista?.hojas ?? []).map((h) => h.ruta.replace(/\.audio\.json$/, "")));
  const pintar = () => {
    const q = $("#ppQ").value.trim().toLowerCase(), g = $("#ppGrid");
    const vs = todos.filter((x) => !q || `${x.name} ${x.client ?? ""}`.toLowerCase().includes(q));
    g.innerHTML = "";
    vs.slice(0, 120).forEach((x) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "pp-card"; b.setAttribute("role", "option"); b.dataset.p = x.path;
      b.disabled = !disponible;
      b.classList.toggle("on", pp.sel === x.path); b.setAttribute("aria-selected", pp.sel === x.path);
      b.innerHTML = `<img loading="lazy" alt=""><span class="pp-n"></span><small>${conHoja.has("output/" + x.path.replace(/\.mp4$/, "")) ? "con su narración guardada" : x.audio ? "con sonido" : "sin sonido"} · ${Math.round(x.duration || 0)} s</small>`;
      $("img", b).src = posterUrl(x); $(".pp-n", b).textContent = x.name;
      b.onclick = () => ppAbrir({ video: "output/" + x.path }, true);
      g.append(b);
    });
    if (!vs.length) g.innerHTML = '<p class="hint">No hay videos con ese nombre.</p>';
  };
  $("#ppQ").oninput = pintar; pintar();
  if (disponible && typeof arg === "string" && arg) ppAbrir({ video: "output/" + arg });
  ppPoll();
}

function ppSeleccionar(ruta) {
  pp.sel = ruta;
  $$("#ppGrid .pp-card").forEach(c => {
    const activa = c.dataset.p === ruta;
    c.classList.toggle("on", activa);
    c.setAttribute("aria-selected", activa);
  });
}

async function ppAbrir(q, desplazar = false) {
  const form = $("#ppForm");
  if (!pp.lista) return;
  // El formulario se reutiliza; solo la última apertura puede reemplazarlo.
  const solicitud = pp.apertura = Symbol();
  const vigente = () => form.isConnected && pp.apertura === solicitud;
  const montar = $("#ppGo");
  ppSeleccionar(q.video ? ppCorto(q.video) : null);
  form.inert = true;
  if (montar) montar.disabled = true;
  $("#ppCarga").textContent = "Abriendo video…";
  let d;
  try {
    d = await api(`/api/post/open?${new URLSearchParams(q)}`);
  } catch (e) {
    if (vigente()) {
      ppSeleccionar(form.dataset.video ?? null);
      if (state.tab === "post") toast(e.message, true);
    }
    return;
  } finally {
    if (vigente()) {
      form.inert = false;
      if (montar) montar.disabled = false;
      $("#ppCarga").textContent = "";
    }
  }
  if (!vigente()) return;
  form.dataset.video = ppCorto(q.video ?? d.video);
  ppSeleccionar(form.dataset.video);
  pp.d = d;
  const audios = (sel, vacio) => `<option value="">${vacio}</option>` + pp.lista.audios.map((a) => `<option value="${esc(a)}"${a === sel ? " selected" : ""}>${esc(ppCorto(a).replace("_audios/", ""))}</option>`).join("");
  const rango = (id, etiqueta, val, max) => `<label class="slider-row" style="display:flex;align-items:center;gap:10px;margin-top:8px;max-width:520px"><span style="width:170px">${etiqueta}</span><input type="range" id="${id}" min="0" max="${max}" step="0.01" value="${val}" /><output>${val}</output></label>`;
  $("#ppForm").innerHTML = `<section class="card2" style="margin-top:14px"><div class="wz-card-h"><h3><span class="stepn">2</span> ¿Qué quieres cambiar?</h3></div>
      <div class="row" style="margin:0"><button class="btn" type="button" data-pa="voz">Cambiar el narrador</button><button class="btn" type="button" data-pa="subs">Añadir subtítulos</button><button class="btn" type="button" data-pa="musica">Cambiar la música</button><label><input type="checkbox" id="ppMudo" /> Quitar todo el audio</label></div>
      <p class="hint" id="ppAviso" style="margin:10px 0 0">Elige un atajo o ajusta lo que quieras abajo. Solo se cambia lo que toques.</p></section>
    <section class="card2" style="margin-top:14px;display:flex;gap:16px;flex-wrap:wrap">
      <video controls preload="metadata" src="${ppSrc(d.video)}" style="width:220px;border-radius:10px;background:#000"></video>
      <p class="hint" style="max-width:420px">Imagen base: ${esc(ppCorto(d.video))}<br>${d.total.toFixed(1)} s · ${d.ancho}×${d.alto} · ${d.conAudio ? "con sonido" : "sin sonido"}</p></section>
    <section class="card2" style="margin-top:14px"><div class="wz-card-h"><h3>Narrador</h3></div>
      <div class="row"><label class="field">Voz<select id="ppVoz">${pp.lista.voces.map((x) => `<option value="${x}"${x === d.voz ? " selected" : ""}>${x[1] === "m" || x[0] === "M" ? "Hombre" : "Mujer"} ${x[0] === "e" ? `Kokoro ${x.slice(3)} (VoiceStudio)` : x}</option>`).join("")}${(pp.lista.clones ?? []).map((c) => `<option value="${c.id}"${c.id === d.voz ? " selected" : ""}>Voz clonada · ${esc(c.nombre)}</option>`).join("")}${(pp.lista.kokoro ?? []).length ? `<optgroup label="Más voces de VoiceStudio (Kokoro)">${pp.lista.kokoro.map((c) => `<option value="${c.id}"${c.id === d.voz ? " selected" : ""}>Kokoro · ${esc(c.nombre)}</option>`).join("")}</optgroup>` : ""}</select></label>
        <button class="btn" type="button" id="ppOir">▶ Oír esta voz</button><audio id="ppMuestra" controls hidden></audio></div>
      <div id="ppFrases" style="margin-top:10px"></div><button class="btn" type="button" id="ppMas">＋ Añadir frase</button>
      <div class="row" style="margin-top:12px"><label class="field">O usar tu propia grabación (reemplaza la voz y el texto)<select id="ppVozFile">${audios(d.vozArchivo, "No, usar la voz de arriba")}</select></label><label class="field">Subir audio<input type="file" id="ppUp" accept="audio/*" /></label></div></section>
    <section class="card2" style="margin-top:14px"><div class="wz-card-h"><h3>Música y volúmenes</h3></div>
      <div class="row"><label class="field">Música<select id="ppMus">${[["generada", "Compuesta por la fábrica"], ["cancion", "Una canción de mi biblioteca"], ["archivo", "Un archivo mío"], ["ninguna", "Sin música"]].map(([k, t]) => `<option value="${k}"${k === d.musica ? " selected" : ""}>${t}</option>`).join("")}</select></label>
        <label class="field" id="ppCancionBox" hidden>Canción<select id="ppCancion">${(pp.lista.canciones ?? []).map((c) => `<option value="${esc(c.id)}">${esc(c.nombre)}</option>`).join("")}</select></label>
        <label class="field" id="ppMusFileBox">Archivo de música<select id="ppMusFile">${audios(d.musicaArchivo, "Elige un audio subido")}</select></label></div>
      ${rango("ppNvoz", "Volumen de la voz", d.niveles.voz, 3)}${rango("ppNmus", "Volumen de la música", d.niveles.musica, 1)}${d.conAudio ? rango("ppNorig", "Sonido original del video", d.niveles.original, 2) : ""}</section>
    <section class="card2" style="margin-top:14px"><div class="wz-card-h"><h3>Imagen</h3></div>
      <label class="hint" style="display:block;margin-bottom:10px"><input type="checkbox" id="ppSubs"${d.subtitulos ? " checked" : ""}${d.ancho === 1080 && d.alto === 1920 ? "" : " disabled"} /> Grabar subtítulos (solo en 1080×1920)</label>
      <label class="field">Parpadeos de ojos en estos segundos<input id="ppBlink" value="${esc(d.parpadeos)}" placeholder="Ej.: 8, 16, 24" /></label></section>
    <p class="pp-bar"><button class="btn primary" type="button" id="ppGo">Montar video nuevo</button></p>`;
  const secs = () => $$("#ppForm > section.card2").slice(2);
  const sync = () => { const m = $("#ppMudo").checked; secs().forEach((x) => { x.style.opacity = m ? ".35" : ""; x.inert = m; }); $("#ppGo").textContent = m ? "Quitar el audio y guardar video nuevo" : "Montar video nuevo"; if (m) $("#ppAviso").textContent = "Se creará una copia sin sonido, sin recodificar la imagen."; };
  $("#ppMudo").onchange = sync;
  const musUi = () => { const k = $("#ppMus").value; $("#ppCancionBox").hidden = k !== "cancion"; $("#ppMusFileBox").hidden = k !== "archivo"; };
  $("#ppMus").onchange = musUi; musUi();
  $$("[data-pa]").forEach((bt) => (bt.onclick = () => {
    $("#ppMudo").checked = false; sync();
    const k = bt.dataset.pa;
    if (k === "voz") { $("#ppVoz").scrollIntoView({ block: "center", behavior: "smooth" }); $("#ppVoz").focus(); $("#ppAviso").textContent = "Elige otra voz, pulsa «Oír esta voz» para probarla y monta."; }
    if (k === "musica") { $("#ppMus").scrollIntoView({ block: "center", behavior: "smooth" }); $("#ppMus").focus(); $("#ppAviso").textContent = "Elige la música y sus volúmenes."; }
    if (k === "subs") { const c = $("#ppSubs"); if (c.disabled) return toast("Los subtítulos solo se graban en videos de 1080×1920", true); c.checked = true; c.scrollIntoView({ block: "center", behavior: "smooth" }); $("#ppAviso").textContent = $$("#ppFrases .pp-tx").some((x) => x.value.trim()) ? "Los subtítulos salen del texto del narrador. Pulsa montar." : "Los subtítulos salen del texto del narrador: escribe qué dice en «Narrador» y monta."; }
  }));

  const fila = (f = { at: 0, text: "" }) => {
    const r = document.createElement("div"); r.className = "row"; r.style.marginBottom = "6px";
    r.innerHTML = `<input type="number" class="pp-at" step="0.1" min="0" value="${f.at}" title="Segundo en que empieza" style="width:90px" /><input class="pp-tx" value="${esc(f.text)}" placeholder="Lo que dice el narrador" style="flex:1;min-width:220px" /><button class="btn" type="button" aria-label="Quitar frase">✕</button>`;
    $("button", r).onclick = () => r.remove();
    $("#ppFrases").append(r);
  };
  d.frases.forEach(fila);
  $("#ppMas").onclick = () => { const u = $$("#ppFrases .pp-at").at(-1); fila({ at: u ? Math.min(d.total - 1, +(Number(u.value) + 8).toFixed(1)) : 0.4, text: "" }); };
  $$("#ppForm input[type=range]").forEach((i) => (i.oninput = () => (i.nextElementSibling.textContent = i.value)));
  $("#ppOir").onclick = async (e) => {
    const b = e.target; b.disabled = true; b.textContent = "Generando…";
    try { const r = await api("/api/post/sample", { voz: $("#ppVoz").value, texto: $("#ppFrases .pp-tx")?.value }); const a = $("#ppMuestra"); a.src = ppSrc(r.ruta); a.hidden = false; a.play().catch(() => {}); }
    catch (err) { toast(err.message, true); }
    b.disabled = false; b.textContent = "▶ Oír esta voz";
  };
  $("#ppUp").onchange = async () => {
    const f = $("#ppUp").files[0]; if (!f) return;
    const r = await (await fetch(`/api/post/upload?file=${enc(f.name)}`, { method: "POST", body: f })).json();
    if (r.error) return toast(r.error, true);
    if (!pp.lista.audios.includes(r.ruta)) { pp.lista.audios.push(r.ruta); for (const id of ["#ppVozFile", "#ppMusFile"]) $(id).add(new Option(ppCorto(r.ruta).replace("_audios/", ""), r.ruta)); }
    toast("Audio subido: elígelo como narración o como música");
  };
  if (desplazar && state.tab === "post") form.scrollIntoView({ behavior: "smooth", block: "start" });
  $("#ppGo").onclick = async () => {
    const form = {
      hoja: d.hoja, video: d.video, voz: $("#ppVoz").value, vozArchivo: $("#ppVozFile").value,
      frases: $$("#ppFrases .row").map((r) => ({ at: $(".pp-at", r).value, text: $(".pp-tx", r).value })),
      musica: $("#ppMus").value, musicaArchivo: $("#ppMusFile").value, musicaId: $("#ppCancion")?.value,
      niveles: { voz: $("#ppNvoz").value, musica: $("#ppNmus").value, original: $("#ppNorig")?.value ?? 0 },
      subtitulos: $("#ppSubs").checked, parpadeos: $("#ppBlink").value, sinAudio: $("#ppMudo").checked,
    };
    if (form.musica === "archivo" && !form.musicaArchivo) return toast("Elige el archivo de música", true);
    try { await api("/api/post/render", form); $("#ppJob").dataset.estado = "en curso"; ppPoll(); } catch (e) { toast(e.message, true); }
  };
}

async function ppPoll() {
  clearTimeout(pp.timer);
  const { job } = await api("/api/post/status").catch(() => ({}));
  const box = $("#ppJob"); if (!box || !job) return;
  if (job.estado === "en curso") { box.innerHTML = `<section class="card2" style="margin-top:14px"><p class="hint">Montando… tarda menos de un par de minutos.</p></section>`; pp.timer = setTimeout(() => state.tab === "post" && ppPoll(), 2000); return; }
  box.innerHTML = job.estado === "error" ? `<pre class="log">${esc(job.log)}</pre>`
    : `<section class="card2" style="margin-top:14px"><div class="wz-card-h"><h3>Listo: ${esc(ppCorto(job.salida))}</h3></div><video controls src="${ppSrc(job.salida)}" style="width:260px;border-radius:10px;background:#000"></video>
      ${/⚠/.test(job.log) ? `<pre class="log">${esc(job.log.split("\n").filter((x) => x.includes("⚠")).join("\n"))}</pre>` : ""}<p><button class="btn" type="button" id="ppSeguir">Seguir ajustando este</button></p></section>`;
  const b = $("#ppSeguir");
  if (b) {
    b.disabled = !pp.lista;
    b.onclick = () => { $("#ppJob").innerHTML = ""; ppAbrir(job.hoja ? { hoja: job.hoja } : { video: job.salida }); };
  }
}
