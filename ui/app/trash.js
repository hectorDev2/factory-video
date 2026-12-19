
// ===================== Eliminar videos (a la papelera) =====================
function confirmDelete(videos, onDone) {
  const dlg = document.createElement("dialog"); dlg.className = "lyr-dlg"; dlg.style.width = "min(520px, 92vw)";
  const withProject = videos.some((v) => v.project);
  dlg.innerHTML = `<div class="ly-head"><span class="ic" style="background:rgba(255,94,98,.15)">🗑</span><div><h3>${videos.length === 1 ? "Eliminar este video" : `Eliminar ${videos.length} videos`}</h3><span class="hint" id="delHint">Se mueven a la papelera: puedes recuperarlos de ahí.</span></div></div>
    <div style="padding:16px 22px"><ul class="delist"></ul>
      ${withProject ? '<label class="check"><input type="checkbox" id="delProj" /> También el proyecto editable de cada uno <span class="hint">(si lo quitas, ya no podrás editar sus textos)</span></label>' : ""}
      <label class="check"><input type="checkbox" id="delAll" /> Borrar TODO lo creado para ${videos.length === 1 ? "este video" : "estos videos"} <span class="hint">(video, proyecto, película base, miniaturas y registros) — definitivo, libera espacio en disco</span></label></div>
    <div class="ly-head ly-foot"><button class="btn" id="delNo">Cancelar</button><button class="btn danger" id="delGo">Eliminar ${videos.length === 1 ? "el video" : `los ${videos.length} videos`}</button></div>`;
  const ul = $(".delist", dlg);
  for (const v of videos.slice(0, 6)) { const li = document.createElement("li"); li.textContent = `${v.client ?? "plantillas"} · ${v.name}`; ul.append(li); }
  if (videos.length > 6) { const li = document.createElement("li"); li.className = "hint"; li.textContent = `…y ${videos.length - 6} más`; ul.append(li); }
  document.body.append(dlg);
  $("#delNo", dlg).onclick = () => dlg.close();
  dlg.onclose = () => dlg.remove();
  const goLabel = $("#delGo", dlg).textContent;
  $("#delAll", dlg).onchange = (e) => {
    const all = e.target.checked, proj = $("#delProj", dlg);
    if (proj) { proj.disabled = all; if (all) proj.checked = true; }
    $("#delHint", dlg).textContent = all ? "Se borra para siempre: no se puede recuperar." : "Se mueven a la papelera: puedes recuperarlos de ahí.";
    $("#delGo", dlg).textContent = all ? "Borrar todo para siempre" : goLabel;
  };
  $("#delGo", dlg).onclick = () => {
    const all = $("#delAll", dlg).checked, payload = { paths: videos.map((v) => v.path), project: !!$("#delProj", dlg)?.checked, all };
    dlg.close();
    // Se quitan de la vista ya, y se borran de verdad a los 6 s salvo que se pulse «Deshacer».
    const gone = new Set(payload.paths), keep = state.videos;
    state.videos = state.videos.filter((v) => !gone.has(v.path));
    state.vSel.clear(); closeModal(); refreshVideosView(); updateSelBar();
    undoBar(`${videos.length === 1 ? "Video eliminado" : `${videos.length} videos eliminados`}${all ? " para siempre" : ""}`, async () => {
      try {
      const r = await api("/api/videos/delete", payload);
      if (all) toast(`${r.videos} video${r.videos === 1 ? "" : "s"} borrado${r.videos === 1 ? "" : "s"} con todo lo suyo · ${(r.freed / 1048576).toFixed(0)} MB liberados${r.skipped ? ` · ${r.skipped} sigue${r.skipped === 1 ? "" : "n"} generándose y no se tocó` : ""}`);
      else toast(`${r.videos} video${r.videos === 1 ? "" : "s"} movido${r.videos === 1 ? "" : "s"} a ${r.trash}${r.projects ? ` (y ${r.projects} proyecto${r.projects === 1 ? "" : "s"})` : ""}`);
      await onDone?.();
      } catch (e) { toast(e.message, true); await loadVideos(); refreshVideosView(); }
    }, () => { state.videos = keep; refreshVideosView(); toast("Recuperado"); }, payload);
  };
  dlg.showModal();
}
// Barra «Deshacer» de 6 s con una línea que se vacía. Si se cierra la página antes, la acción se envía igual (sendBeacon).
let undoPending = null;
function undoBar(text, commit, undo, beacon) {
  undoPending?.flush();
  const bar = document.createElement("div"); bar.className = "undobar";
  bar.innerHTML = `<span></span><button class="btn" type="button">↩ Deshacer</button><i></i>`;
  $("span", bar).textContent = text; document.body.append(bar);
  const onUnload = () => navigator.sendBeacon?.("/api/videos/delete", new Blob([JSON.stringify(beacon)], { type: "application/json" }));
  const done = () => { clearTimeout(timer); bar.remove(); removeEventListener("pagehide", onUnload); undoPending = null; };
  const timer = setTimeout(() => { done(); commit(); }, 6000);
  addEventListener("pagehide", onUnload);
  $("button", bar).onclick = () => { done(); undo(); };
  undoPending = { flush: () => { done(); commit(); } };
}
async function afterDelete() {
  state.vSel.clear(); closeModal();
  await loadVideos(); refreshVideosView(); updateSelBar(); drawRuns();
}
function updateSelBar() {
  const bar = $("#selBar"); if (!bar) return;
  const n = state.vSel.size;
  bar.hidden = !state.vSelMode;
  $("#selN").textContent = n ? `${n} seleccionado${n === 1 ? "" : "s"}` : "Toca los videos que quieras quitar";
  $("#selDel").disabled = !n;
  $("#vSelBtn").textContent = state.vSelMode ? "✕ Salir de selección" : "☑ Seleccionar";
}


// ===================== Renombrar y eliminar clientes =====================
function clientsChanged(resp, oldName, newName) {
  if (resp?.clients) state.clients = resp.clients;
  cinfo.clear();
  if (state.client === oldName) {
    state.client = newName ?? null;
    if (newName) localSet("factory.client", newName); else localSet("factory.client", "");
  }
  if (wz.inited) { wz.folders = []; wz.folderClient = null; wz.plan = null; jobFields(); }
  renderClientChrome();
}
function miniDialog(html) {
  const dlg = document.createElement("dialog"); dlg.className = "lyr-dlg"; dlg.style.width = "min(540px, 92vw)";
  dlg.innerHTML = html; document.body.append(dlg);
  dlg.onclose = () => dlg.remove();
  return dlg;
}
function renameClientDialog(name) {
  const dlg = miniDialog(`<div class="ly-head"><span class="ic">✎</span><div><h3>Renombrar cliente</h3><span class="hint">Actual: <b>${esc(name)}</b></span></div></div>
    <div style="padding:16px 22px"><label class="field">Nuevo nombre<input id="rnName" value="${esc(name)}" autocomplete="off" /></label>
      <p class="hint" id="rnInfo" style="margin:10px 0 0"></p>
      <p class="hint" style="margin:8px 0 0">Se renombran su carpeta, sus videos, sus proyectos y las canciones que lleven su nombre.</p></div>
    <div class="ly-head ly-foot"><button class="btn" id="rnNo">Cancelar</button><button class="btn primary" id="rnGo">Renombrar</button></div>`);
  const inp = $("#rnName", dlg), info = $("#rnInfo", dlg);
  const show = () => { const n = slug(inp.value); info.textContent = !n ? "Escribe un nombre." : n === name ? "Es el mismo nombre." : `Se guardará como «${n}».`; $("#rnGo", dlg).disabled = !n || n === name; };
  inp.oninput = show; show();
  $("#rnNo", dlg).onclick = () => dlg.close();
  const go2 = async () => {
    const to = slug(inp.value); if (!to || to === name) return;
    const btn = $("#rnGo", dlg); btn.disabled = true; btn.textContent = "Renombrando…";
    try {
      const r = await api("/api/clients/rename", { from: name, to });
      dlg.close(); clientsChanged(r, name, r.name); toast(`«${name}» ahora se llama «${r.name}»`);
      if (state.tab === "cliente") { state.fichaTab = state.fichaTab ?? "resumen"; await openClient(r.name); } else go(state.tab);
    } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = "Renombrar"; }
  };
  $("#rnGo", dlg).onclick = go2;
  inp.onkeydown = (e) => { if (e.key === "Enter") go2(); };
  dlg.showModal(); inp.select();
}
async function deleteClientDialog(name) {
  const dlg = miniDialog(`<div class="ly-head"><span class="ic" style="background:rgba(255,94,98,.15)">🗑</span><div><h3>Eliminar «${esc(name)}»</h3><span class="hint">Se mueve a la papelera de macOS: puedes recuperarlo.</span></div></div>
    <div style="padding:16px 22px" id="dcBody"><p class="hint">Revisando qué contiene…</p></div>
    <div class="ly-head ly-foot"><button class="btn" id="dcNo">Cancelar</button><button class="btn danger" id="dcGo" disabled>Eliminar cliente</button></div>`);
  $("#dcNo", dlg).onclick = () => dlg.close();
  dlg.showModal();
  let i;
  try { i = await api("/api/clients/info?name=" + enc(name)); } catch (e) { $("#dcBody", dlg).innerHTML = `<p class="hint"></p>`; $("#dcBody p", dlg).textContent = e.message; return; }
  const mb = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);
  const row = (id, label, n, on) => (n ? `<label class="check"><input type="checkbox" id="${id}" ${on ? "checked" : ""} /> ${label} <b>(${n})</b></label>` : "");
  $("#dcBody", dlg).innerHTML = `${i.busy ? '<p class="warn">Este cliente tiene procesos en marcha. Espera a que terminen para eliminarlo.</p>' : ""}
    <p style="margin:0 0 10px">Se eliminará <b>su carpeta de contenido</b> (${i.files} archivo${i.files === 1 ? "" : "s"}). Además puedes elegir:</p>
    ${row("dcVid", "Sus videos terminados", i.videos, true)}${row("dcPro", "Sus proyectos editables", i.projects, true)}${row("dcSong", "Sus canciones (se pueden reutilizar en otros clientes)", i.songs, false)}
    ${!i.videos && !i.projects && !i.songs ? '<p class="hint">No tiene videos, proyectos ni canciones.</p>' : ""}
    <p class="hint" style="margin-top:12px">Ocupa unos ${mb(i.bytes)} en total.</p>`;
  $("#dcGo", dlg).disabled = !!i.busy;
  $("#dcGo", dlg).onclick = async () => {
    const btn = $("#dcGo", dlg); btn.disabled = true; btn.textContent = "Eliminando…";
    try {
      const r = await api("/api/clients/delete", { name, videos: !!$("#dcVid", dlg)?.checked, projects: !!$("#dcPro", dlg)?.checked, songs: !!$("#dcSong", dlg)?.checked });
      dlg.close(); clientsChanged(r, name, null);
      toast(`«${name}» movido a ${r.trash}${r.videos ? ` · ${r.videos} video${r.videos === 1 ? "" : "s"}` : ""}${r.projects ? ` · ${r.projects} proyecto${r.projects === 1 ? "" : "s"}` : ""}${r.songs ? ` · ${r.songs} canción${r.songs === 1 ? "" : "es"}` : ""}`);
      await load(); go("clientes");
    } catch (e) { toast(e.message, true); btn.disabled = false; btn.textContent = "Reintentar"; }
  };
}
