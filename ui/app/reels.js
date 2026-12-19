
// ===================== Reel con subtítulos (producto 1) =====================
async function renderReel() {
  const v = $("#v-reel");
  v.innerHTML = `<div class="page-h"><div><span class="eyebrow">Producto 1</span><h1>Reel con subtítulos</h1>
      <p class="hint" style="max-width:660px;margin:6px 0 0">Trae un video de YouTube, Instagram, TikTok, Facebook o X, elige el tramo y la factory lo subtitula con efectos, en español, inglés o ambos. Sale en formato vertical, listo para publicar.</p></div></div>
    <div class="reel-flow">
      <section class="card2"><div class="wz-card-h"><span class="num2">1</span><h3>Trae el video y elige el tramo</h3><span class="grow"></span><label class="field inline">Guardar en el cliente<select id="rClient"></select></label></div>
        <div id="rDl"></div>
        <div id="rExisting"></div></section>
      <section class="card2" id="rOutBox" hidden><div class="wz-card-h"><span class="num2">2</span><h3>Subtitulando</h3></div>
        <div class="progress"><div id="rBar2"></div></div><div class="row" style="margin:8px 0 0"><b id="rSt2"></b><span class="hint" id="rTm2"></span></div><div id="rRes"></div></section>
    </div>`;
  const sel = $("#rClient");
  if (!state.clients.length) { v.querySelector(".reel-flow").innerHTML = '<section class="card2"><p class="hint">Primero crea un cliente: ahí se guardan los videos que traigas. <button class="linkbtn" data-go="clientes">Ir a Clientes</button></p></section>'; return; }
  for (const c of state.clients) sel.add(new Option(c, c));
  if (!state.client || !state.clients.includes(state.client)) setClient(state.clients[0]);
  sel.value = state.client;
  sel.onchange = () => { setClient(sel.value); reelSetup(); };
  reelSetup();
}
function reelSetup() {
  const name = $("#rClient").value;
  showDl(name, null, { box: $("#rDl"), noClose: true, onDone: (r) => reelSubtitle(name, `${r.folder ?? "clips"}/${r.file}`, r.title) });
  clientInfo(name, true).then((info) => {
    const vids = Object.entries(info.slots).flatMap(([slot, files]) => files.filter((f) => /\.(mp4|mov|webm)$/i.test(f)).map((f) => [slot, f]));
    const box = $("#rExisting"); if (!box) return;
    box.innerHTML = vids.length ? `<h4 class="eyebrow" style="margin:18px 0 0">…o usa un video que ya tienes de ${esc(name)}</h4><div class="clipcards"></div>` : "";
    const grid = $(".clipcards", box);
    for (const [slot, f] of vids.slice(0, 18)) {
      const b = document.createElement("button"); b.className = "clipcard"; b.innerHTML = `<video muted preload="metadata"></video><small></small>`;
      $("video", b).src = mediaUrl(name, slot, f) + "#t=0.5"; $("small", b).textContent = `${slot}/${f}`;
      b.onclick = () => reelSubtitle(name, `${slot}/${f}`, f);
      grid.append(b);
    }
  });
}
function reelSubtitle(client, source, label) {
  lyricsDialog(client, source, { label: String(label ?? source), title: "Subtitular el reel", cta: "🎬 Crear reel", onStarted: reelFollow });
}
async function reelFollow(id) {
  const box = $("#rOutBox"); if (!box) return;
  box.hidden = false; $("#rRes").innerHTML = ""; $("#rBar2").style.width = "0";
  box.scrollIntoView({ behavior: "smooth", block: "start" });
  const st = $("#rSt2"), res = $("#rRes");
  try {
    const r = await pollRun(id, { bar: $("#rBar2"), status: st, time: $("#rTm2") });
    if (st.isConnected) st.textContent = "¡Reel listo!";
    await loadVideos();
    const v = state.videos.find((x) => x.path === r.outputs?.[0]);
    if (!v) { res.textContent = `Reel listo en output/${r.outputs?.[0] ?? ""}`; }
    else { const h = document.createElement("div"); res.append(h); renderVideoDetail(h, v); }
    if (r.summary) res.insertAdjacentHTML("beforeend", `<p class="summary" style="margin-top:14px">${esc(r.summary)}</p>`);
  } catch (e) { st.textContent = "No se pudo terminar"; res.innerHTML = `<pre class="log"></pre>`; $("pre", res).textContent = e.message; }
  pollRuns();
}
