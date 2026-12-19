
// Sigue una ejecución (generación o re-render) hasta que termina. `ui` = elementos donde pintar el avance (o null).
async function pollRun(id, ui = { bar: $("#bar"), status: $("#rStatus"), time: $("#rTime"), act: $("#rActivity") }) {
  const t0 = Date.now();
  for (;;) {
    const r = await api("/api/generate/status?id=" + encodeURIComponent(id));
    if (ui) {
      if (ui.bar) ui.bar.style.width = `${r.pct}%`;
      const secs = Math.round((Date.now() - t0) / 1000);
      if (ui.status) ui.status.textContent = r.status === "en cola" && r.position > 0 ? `En cola (${r.position} antes)` : `${r.phase}… ${Math.round(r.pct)}%`;
      if (ui.time) ui.time.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
      if (ui.act) { ui.act.innerHTML = ""; for (const a of r.activity ?? []) { const li = document.createElement("li"); li.textContent = a; ui.act.append(li); } ui.act.scrollTop = ui.act.scrollHeight; }
    }
    const btn = $("#wzNext");
    if (btn && ui?.bar === $("#bar")) btn.textContent = r.status === "listo" ? "▶ Generar video" : `Generando… ${Math.round(r.pct)}%`;
    if (r.status === "listo" || r.status === "por aprobar") return r;
    if (r.status === "falló") throw Object.assign(new Error(r.error || "No se pudo generar"), { run: r });
    await new Promise((ok) => setTimeout(ok, 1500));
  }
}

// Generar: Claude compone el video con HyperFrames y luego se renderiza.
async function generate() {
  const client = $("#clientSel").value;
  if (!client) return toast("Elige un cliente (créalo y sube sus imágenes en la pestaña Clientes).", true);
  const name = slug($("#videoName").value) || slug(`${client}-${state.track.title ?? state.track.id}`).slice(0, 40);
  try {
    const { id } = await api("/api/generate", {
      client, name, track: state.track.id, start: state.start, duration: state.dur, format: $("#format").value, model: $("#model").value,
      brand: $("#brand").value.trim() || $("#brand").placeholder, cta: $("#cta").value.trim(), notes: $("#notes").value, sfx: $("#sfx").checked, quality: $("#quality").value, folderOrder: folderOrder(),
      texts: { hook: $("#hook").value.trim(), extra: $("#extra").value.split("\n").map((t) => t.trim()).filter(Boolean) },
    });
    followRun(id);
  } catch (e) { toast(e.message, true); }
}

// Progreso de una generación y, al acabar, el video (o qué hacer si falló).
async function followRun(id) {
  const btn = $("#wzNext"); btn.disabled = true;
  $("#renderBox").hidden = false; $("#rActions").hidden = true; $("#rActions").innerHTML = "";
  $("#rOut").innerHTML = ""; $("#rLog").hidden = true; $("#rActivity").innerHTML = ""; $("#bar").style.width = "0";
  $("#renderBox").scrollIntoView({ behavior: "smooth", block: "start" });
  try {
    showResult(await pollRun(id));
  } catch (e) {
    if (!$("#rStatus")) { btn.disabled = false; return; }
    $("#rStatus").textContent = e.run?.limit ? "Pausado: se acabó el uso de tu plan de Claude" : "No se pudo terminar";
    $("#rLog").hidden = false;
    $("#rLog").textContent = e.run?.limit
      ? `Tu plan de Claude se reinicia ${e.run.limit}. Lo hecho hasta ahora está guardado: cuando se reinicie, pulsa «Continuar con Claude» y retomará la misma sesión sin empezar de cero. También puedes renderizar ya lo que hay.`
      : e.message;
    if (e.run) failureActions(e.run);
  }
  btn.disabled = false; btn.textContent = "▶ Generar video";
  pollRuns();
}

function failureActions(r) {
  const box = $("#rActions"); box.innerHTML = ""; box.hidden = false;
  if (r.canContinue) {
    const b = document.createElement("button"); b.className = "btn primary"; b.textContent = "Continuar con Claude";
    b.onclick = async () => { try { const { id } = await api("/api/generate/continue", { id: r.id, model: $("#model")?.value }); followRun(id); } catch (e) { toast(e.message, true); } };
    box.append(b);
  }
  if (r.canRender) {
    const b = document.createElement("button"); b.className = "btn"; b.textContent = "Renderizar como está";
    b.onclick = () => renderAsIs(r, true);
    box.append(b);
  }
}

// Renderiza un proyecto tal como quedó (p. ej. si Claude se cortó). inline = dentro de «Crear»; si no, en segundo plano.
async function renderAsIs(r, inline) {
  const parts = r.project.split("/"), out = `ia/${parts[1]}/${parts[2]}.mp4`;
  try {
    const res = await api("/api/project/texts", { project: r.project, changes: {}, force: true, output: out, quality: localGet("factory.quality") ?? "looks", experimental: r.experimental });
    if (inline) {
      $("#renderBox").hidden = false; $("#rActions").hidden = true; $("#rOut").innerHTML = ""; $("#rLog").hidden = true; $("#rActivity").innerHTML = "";
      showResult(await pollRun(res.id));
    } else bgRun(res.id, `Renderizando ${parts[2]}`);
  } catch (e) { toast(e.message, true); }
}

// Sigue una ejecución sin pantalla propia: avisa al terminar y refresca la galería.
async function bgRun(id, label) {
  toast(`${label}…`);
  try { await pollRun(id, null); toast(`Listo: ${label}`); } catch (e) { toast(e.message, true); }
  await loadVideos(); refreshVideosView(); pollRuns();
}

// Resultado dentro de «Crear»: el mismo reproductor que la galería.
async function showResult(r) {
  if (!$("#rOut")) return;
  $("#rStatus").textContent = "¡Listo!";
  await loadVideos();
  const box = $("#rOut"); box.innerHTML = "";
  const v = state.videos.find((x) => x.path === r.outputs?.[0]);
  if (!v) { box.textContent = `Video listo en output/${r.outputs?.[0] ?? ""}`; return; }
  const holder = document.createElement("div"); box.append(holder);
  renderVideoDetail(holder, v);
  if (r.summary) { const p = document.createElement("p"); p.className = "summary"; p.style.margin = "14px 0 0"; p.textContent = r.summary; box.append(p); }
  const go = document.createElement("button"); go.className = "linkbtn"; go.style.marginTop = "12px"; go.textContent = "Ver todos mis videos →";
  go.onclick = () => showTab("videos"); box.append(go);
}
