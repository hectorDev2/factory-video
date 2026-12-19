
// ===================== Música (biblioteca, generador y procesos) =====================
const STYLE_INFO = {
  reggaeton: ["💃", "Reggaetón", "baile latino"], house: ["🎧", "House", "club y fiesta"], trap: ["🔥", "Trap", "urbano y fuerte"],
  lofi: ["☕", "Lo-fi", "suave y relajado"], chiptune: ["🎮", "Chiptune", "estilo videojuego"], pop: ["☀️", "Pop", "alegre y comercial"],
};
const speedWord = (bpm) => (bpm < 85 ? "lento" : bpm < 115 ? "moderado" : bpm < 145 ? "rápido" : "muy rápido");
async function renderMusica() {
  const v = $("#v-musica");
  const styles = (state.songStyles ?? []).map((x) => `<option value="${x.id}">${esc(x.label)}</option>`).join("");
  v.innerHTML = `
    <div class="page-h"><div><span class="eyebrow">Biblioteca</span><h1>Música</h1><p class="hint" style="margin:6px 0 0;max-width:620px">Busca una canción que ya tengas, descarga una nueva o crea una tuya. Las que creas aquí no llevan derechos de terceros.</p></div></div>
    <form class="row" id="fetchForm" style="margin:0 0 6px"><input id="fetchQuery" placeholder="Busca en tu biblioteca o descarga una nueva (título, artista, enlace de YouTube o de Spotify)" style="flex:1;min-width:260px" autocomplete="off" /><button class="btn" id="fetchBtn">Buscar en internet</button></form>
    <div class="results local" id="localRes" hidden></div>
    <div class="results" id="results" hidden></div>
    <div class="mus-grid"><div>
      <section class="card2 mk" style="margin-top:16px">
        <div class="wz-card-h"><h3>Crear una canción nueva</h3><span class="hint">¿Cómo quieres crearla?</span></div>
        <div class="modes2" id="mkModes">
          <button type="button" class="mode on" data-m="ai"><b>✨ A medida de un cliente</b><small>La IA lee su web y su contenido y decide cómo debe sonar</small></button>
          <button type="button" class="mode" data-m="man"><b>🎛️ La armo yo</b><small>Eliges el estilo, la velocidad y el ánimo</small></button>
          <button type="button" class="mode" data-m="el"><b>🎤 Cantada o instrumental</b><small>Canción original con tu cuenta de ElevenLabs</small></button>
        </div>

        <div id="mkAi">
          <label class="field">¿Para qué cliente?<select id="gaClient"></select></label>
          <label class="field" style="margin-top:12px">¿Qué sensación debe transmitir? <span class="hint">(opcional)</span><input id="gaHint" placeholder="Ej.: antojo y fiesta, algo bailable" /></label>
          <div class="ideas" id="gaIdeas"></div>
          <button class="btn primary wide big" id="gaGo" type="button">✨ Crear la música</button>
          <p class="hint center" style="margin:8px 0 0">Tarda unos 15 s y usa una llamada corta de la IA que elijas.</p>
          <details class="more"><summary>Más opciones</summary>
            <div class="row" style="margin:10px 0 0"><label class="field">Duración (segundos)<input id="gaDur" type="number" min="20" max="150" value="45" style="width:110px" /></label>
              <label class="field">IA que decide la música<select id="gaModel"></select></label></div>
          </details>
        </div>

        <div id="mkEl" hidden>
          <p class="hint" id="elOff" style="margin:0 0 12px"${state.elevenlabs ? " hidden" : ""}>⚠ Primero conecta tu cuenta de ElevenLabs. <button type="button" class="linkbtn" data-go="voz">Conectar →</button></p>
          <label class="field">¿Cómo debe sonar?<textarea id="elIdea" rows="3" style="width:100%;resize:vertical" placeholder="Ej.: cumbia alegre, 100 BPM, guitarra eléctrica, voz femenina cálida"></textarea></label>
          <label class="field" style="margin-top:12px">Voz<select id="elVoz"><option value="instrumental">Sin voz (instrumental)</option><option value="es">Cantada: la IA escribe la letra en español</option><option value="en">Cantada: la IA escribe la letra en inglés</option><option value="letra">Cantada: con mi letra</option></select></label>
          <label class="field" id="elLetraL" style="margin-top:12px" hidden>Tu letra <span class="hint">(un verso por línea; deja una línea en blanco entre estrofas o escribe [Coro])</span><textarea id="elLetra" rows="9" maxlength="6000" style="width:100%;resize:vertical"></textarea></label>
          <div class="row" style="margin:12px 0 0"><label class="field">Duración (segundos)<input id="elDur" type="number" min="10" max="300" value="60" style="width:110px" /></label>
            <label class="field grow">Nombre<input id="elName" maxlength="60" placeholder="Promo verano" /></label>
            <label class="field">Cliente<select id="elClient"><option value="">— ninguno —</option>${state.clients.map((c) => `<option${c === state.client ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label></div>
          <button class="btn primary wide big" id="elGo" type="button" style="margin-top:16px">🎤 Crear la canción</button>
          <p class="hint" style="margin:10px 0 0">Gasta créditos de tu plan. No nombres artistas ni canciones. <b>Licencia:</b> los planes Starter, Creator y Pro son solo para uso individual; para una empresa hace falta Scale, Business o Enterprise. Salvo el Enterprise completo, no cubre cine, TV ni radio. <a href="https://elevenlabs.io/music-terms" target="_blank" rel="noopener">Ver condiciones</a></p>
        </div>

        <div id="mkMan" hidden>
          <label class="field">1 · Estilo</label>
          <div class="style-tiles" id="gsTiles"></div>
          <select id="gsStyle" hidden>${styles}</select>
          <label class="field" style="margin-top:16px">2 · Velocidad: <b id="gsBpmV"></b></label>
          <input id="gsBpm" type="range" min="60" max="190" value="100" />
          <div class="range-ends"><span>Lento</span><span>Rápido</span></div>
          <label class="field" style="margin-top:12px">3 · Ánimo</label>
          <div class="seg2" id="gsMood"><button type="button" data-v="" class="on">Según el estilo</button><button type="button" data-v="major">😊 Alegre</button><button type="button" data-v="minor">🌙 Oscuro</button></div>
          <select id="gsScale" hidden><option value="">del estilo</option><option value="minor">Menor</option><option value="major">Mayor</option></select>
          <div class="row" style="margin:16px 0 0"><label class="field">Duración (segundos)<input id="gsDur" type="number" min="8" max="150" value="45" style="width:110px" /></label>
            <label class="field grow">Nombre <span class="hint">(opcional)</span><input id="gsName" placeholder="Promo verano" /></label></div>
          <details class="more"><summary>Ajustes técnicos</summary>
            <div class="row" style="margin:10px 0 0"><label class="field">Tonalidad<select id="gsKey"></select></label>
              <label class="field">Variación<span class="gs-seed"><input id="gsSeed" type="number" min="1" value="1" style="width:90px" /><button type="button" class="btn" id="gsDice" title="Otra variación">🎲</button></span></label></div>
            <p class="hint" id="gsHint" style="margin:8px 0 0">La misma variación da siempre la misma canción; cambia el número para otra melodía.</p>
          </details>
          <div class="row" style="margin:16px 0 0"><button class="btn primary big grow" id="gsGo" type="button">Crear canción</button><button class="btn" id="gsAgain" type="button" title="Crea otra con una variación distinta">🎲 Otra variación</button></div>
        </div>
      </section>

      <section class="card2" id="newSong" hidden style="margin-top:16px"></section>
    </div>
    <aside><section class="card2" style="margin:16px 0 0"><div class="wz-card-h"><h3>Procesos</h3></div><div class="runs runs-box"></div><div class="tool-cards"></div></section></aside></div>`;
  initSongGen(); bindFetch();
  $("#gaModel").innerHTML = aiOptionsHtml(aiDefault());
  // dos caminos
  $$("#mkModes .mode").forEach((b) => (b.onclick = () => { $$("#mkModes .mode").forEach((x) => x.classList.toggle("on", x === b)); $("#mkAi").hidden = b.dataset.m !== "ai"; $("#mkMan").hidden = b.dataset.m !== "man"; $("#mkEl").hidden = b.dataset.m !== "el"; }));
  $("#elVoz").onchange = () => ($("#elLetraL").hidden = $("#elVoz").value !== "letra");
  $("#elGo").onclick = async () => {
    const btn = $("#elGo"); btn.disabled = true; btn.textContent = "Creando la canción… (puede tardar unos minutos)";
    try {
      const r = await api("/api/music/eleven", { idea: $("#elIdea").value, voz: $("#elVoz").value, letra: $("#elLetra").value, segundos: $("#elDur").value, name: $("#elName").value, client: $("#elClient").value });
      await load(r.id); showNewSong(r.id); toast("Canción creada");
    } catch (e) { toast(e.message, true); }
    btn.disabled = false; btn.textContent = "🎤 Crear la canción";
  };
  // ideas rápidas
  for (const t of ["Antojo y fiesta", "Calma y lujo", "Energía y confianza", "Diversión juvenil", "Cálido y familiar"]) { const b = document.createElement("button"); b.type = "button"; b.className = "pillbtn"; b.textContent = t; b.onclick = () => { $("#gaHint").value = t; $("#gaHint").focus(); }; $("#gaIdeas").append(b); }
  // estilos como tarjetas
  const sel = $("#gsStyle");
  for (const x of state.songStyles ?? []) { const [emo, name, d] = STYLE_INFO[x.id] ?? ["🎵", x.label, ""]; const b = document.createElement("button"); b.type = "button"; b.className = "stile"; b.dataset.id = x.id; b.innerHTML = `<i>${emo}</i><b>${name}</b><small>${d}</small>`; b.onclick = () => { sel.value = x.id; sel.dispatchEvent(new Event("change")); }; $("#gsTiles").append(b); }
  const bpmLabel = () => { $("#gsBpmV").textContent = `${$("#gsBpm").value} BPM · ${speedWord(Number($("#gsBpm").value))}`; };
  $("#gsBpm").oninput = bpmLabel;
  sel.onchange = () => { const x = (state.songStyles ?? []).find((y) => y.id === sel.value); if (x) { $("#gsBpm").value = x.bpm; } bpmLabel(); $$("#gsTiles .stile").forEach((t) => t.classList.toggle("on", t.dataset.id === sel.value)); };
  sel.onchange();
  $$("#gsMood button").forEach((b) => (b.onclick = () => { $("#gsScale").value = b.dataset.v; $$("#gsMood button").forEach((x) => x.classList.toggle("on", x === b)); }));
  $("#gsAgain").onclick = () => { $("#gsSeed").value = 1 + Math.floor(Math.random() * 9999); $("#gsGo").click(); };
  if (state.client && state.clients.includes(state.client)) $("#gaClient").value = state.client;
  drawRuns();
}

// «Tu nueva canción»: se escucha y se usa sin buscarla en ninguna lista.
function showNewSong(id, why) {
  const t = state.tracks.find((x) => x.id === id), box = $("#newSong"); if (!t || !box) return;
  box.hidden = false; box.innerHTML = `<div class="wz-card-h"><h3>🎉 Tu nueva canción</h3></div><div id="nsRow"></div>${why ? '<p class="eyebrow" style="margin:14px 0 4px">¿Por qué esta música?</p><p class="crit" id="nsWhy"></p>' : ""}`;
  $("#nsRow").append(songRow(t));
  if (why) $("#nsWhy").textContent = why;
  box.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function drawLocalMatches() {
  const box = $("#localRes"), q = ($("#fetchQuery")?.value ?? "").trim().toLowerCase(); if (!box) return;
  box.innerHTML = "";
  if (!q) return (box.hidden = true);
  const hits = state.tracks.filter((t) => `${t.artist ?? ""} ${t.title ?? t.id} ${t.generated?.for ?? ""}`.toLowerCase().includes(q));
  box.hidden = false;
  box.insertAdjacentHTML("beforeend", `<div class="head"><span>${hits.length ? `En tu biblioteca (${hits.length})` : "No está en tu biblioteca"}</span></div>`);
  for (const t of hits.slice(0, 8)) {
    const r = document.createElement("div"); r.className = "songrow"; r.style.margin = "4px 6px";
    r.innerHTML = `<button class="pbtn" title="Escuchar desde el hook">▶</button><div class="st"><b></b><small></small></div><button class="btn primary">Usar en un video</button>`;
    $("b", r).textContent = t.title ?? t.id;
    $("small", r).textContent = [t.generated?.for ?? t.artist, t.generated ? `${t.generated.bpm} BPM` : null, fmt(t.duration).slice(0, -3), t.experimental ? "solo experimental" : null].filter(Boolean).join(" · ");
    const p = $(".pbtn", r);
    p.onclick = () => { if (previewAudio.dataset.id === t.id && !previewAudio.paused) { previewAudio.pause(); p.textContent = "▶"; p.classList.remove("on"); return; } $$(".pbtn.on").forEach((x) => { x.textContent = "▶"; x.classList.remove("on"); }); previewAudio.src = "/api/audio?id=" + enc(t.id); previewAudio.dataset.id = t.id; previewAudio.currentTime = t.hook ?? 0; previewAudio.play(); p.textContent = "❚❚"; p.classList.add("on"); };
    $(".btn", r).onclick = () => useTrack(t.id);
    box.append(r);
  }
}
function bindFetch() {
  $("#fetchForm").onsubmit = fetchSubmit;
  $("#fetchQuery").oninput = drawLocalMatches;
}
