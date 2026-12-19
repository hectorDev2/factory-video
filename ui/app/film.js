
// ===================== Guion → película (Lemo-Opuscar: 99 estilos hechos en código) =====================
const gu = { data: null, cat: "", style: null };
async function renderGuion(arg) {
  const v = $("#v-guion");
  v.innerHTML = `<div class="page-h"><div><span class="eyebrow">Películas</span><h1>De un guion a una película</h1><p class="hint" style="margin:6px 0 0;max-width:660px">Escribe o pega tu guion, elige uno de los 99 estilos (acuarela, noticiero, pizarra, neón…) y la IA dirige, dibuja, narra y musicaliza una película entera, hecha en código.</p></div></div>
    <div id="guWarn"></div>
    <div class="chips" id="guMode" style="margin-bottom:12px"><button class="pillbtn on" data-m="text">✍ Ya tengo el guion</button><button class="pillbtn" data-m="ideas">💡 Que la IA proponga la historia</button><button class="pillbtn" data-m="song">🎵 Desde una canción</button><button class="pillbtn" data-m="flow">🎥 Google Flow · automático</button><button class="pillbtn" data-m="poses">🕹 Guion + láminas de 6 poses</button></div>
    <section class="card2" id="guIdeas" hidden style="margin-bottom:14px"><div class="wz-card-h"><h3>A · Elige una historia</h3></div>
      <div class="row"><label class="field" style="flex:1;min-width:260px">Tema <small>(opcional)</small><input id="guITopic" placeholder="Ej.: Ricardo Palma con diablos, leyendas de miedo de Lima, la Casa Matusita…" /></label>
        <button class="btn primary" id="guIGo" type="button" style="align-self:end">💡 Proponer 3 historias</button></div>
      <p class="hint" id="guIMsg" style="margin:8px 0 0">Historias peruanas con conflicto, giro y remate: la fórmula de Don Dimas. Eliges una y la IA escribe el guion completo (lo puedes corregir).</p>
      <div class="gu-ideas" id="guIList"></div></section>
    <section class="card2" id="guSong" hidden style="margin-bottom:14px"><div class="wz-card-h"><h3>A · La canción y el fragmento</h3><button class="linkbtn" data-go="musica">Buscar o descargar en Spotify / YouTube →</button></div>
      <div class="row"><label class="field" style="flex:2;min-width:220px">Canción de tu biblioteca<select id="guTrack"></select></label>
        <label class="field">Desde el segundo<input id="guStart" type="number" min="0" value="0" /></label>
        <label class="field">Duración (s)<input id="guSDur" type="number" min="8" max="120" value="40" /></label>
        <button class="btn" id="guHear" type="button" style="align-self:end">▶ Escuchar el fragmento</button>
        <button class="btn" id="guSpots" type="button" style="align-self:end">🔥 Sugerir los mejores segundos</button></div>
      <div class="spots" id="guSpotsBox" hidden></div>
      <div class="row" style="margin-top:10px"><label class="field" style="flex:1;min-width:260px">Idea o tema del video <small>(opcional)</small><input id="guTopic" placeholder="Ej.: una noche de fiesta en la ciudad" /></label>
        <button class="btn primary" id="guMake" type="button" style="align-self:end">✨ Armar el guion con la IA</button></div>
      <p class="hint" id="guSongMsg" style="margin:8px 0 0">Codex escucha el fragmento, saca la letra y propone las escenas. Después puedes corregir el guion antes de hacer la película.</p></section>
    <section class="card2 gu-brief"><div class="wz-card-h"><h3 id="guH1">1 · Tu guion</h3><span class="hint" id="guCount"></span></div>
      <textarea id="guScript" rows="9" placeholder="Escena 1: …&#10;Escena 2: …&#10;(Cada párrafo o línea será una escena. Mejor claro y corto.)"></textarea>
      <div class="row" style="margin-top:12px"><label class="field">Cliente<select id="guClient"></select></label><label class="field">Nombre<input id="guName" placeholder="mi-pelicula" /></label>
        <label class="field">Idioma<select id="guLang"><option value="es">Español</option><option value="en">Inglés</option></select></label>
        <label class="field">Formato<select id="guFmt"><option value="v">Vertical 9:16 (redes)</option><option value="h">Horizontal 16:9</option></select></label>
        <label class="field">Duración (s)<input id="guSec" type="number" min="20" max="180" value="45" /></label>
        <label class="field">IA directora<select id="guModel"><option value="claude:sonnet">Claude Sonnet · gasta menos (recomendada con Pro)</option><option value="claude:opus">Claude Opus · máxima calidad</option></select></label><label class="field">Esfuerzo<select id="guEffort"><option value="medium">Medio · más rápido y barato</option><option value="high">Alto · más cuidado</option></select></label><label class="check" style="align-self:end"><input type="checkbox" id="guVoice" checked /> Con narración</label><label class="check" style="align-self:end" title="Antes de construir (lo que más tarda y gasta) te enseña la historia escena por escena para aprobarla o pedir cambios"><input type="checkbox" id="guApprove" checked /> Revisar la historia antes de construir</label><label class="check" style="align-self:end" title="Después de aprobar la historia, Codex dibuja un fotograma por escena (con el código de la película) para que lo apruebes con imágenes antes del render"><input type="checkbox" id="guBoard" checked /> Storyboard con dibujos</label><label class="check" style="align-self:end" title="El video sale mudo (con una pista de silencio): ideal para ponerle después un sonido o la canción desde la biblioteca de TikTok o Instagram"><input type="checkbox" id="guMute" /> <span id="guMuteLbl">Sin audio (video mudo)</span></label><label class="check" style="align-self:end" title="Ningún texto sobre la imagen: ni narración, ni letra, ni versos, ni títulos. Solo queda el de los objetos dibujados, como un cartel"><input type="checkbox" id="guNoSubs" /> Sin subtítulos</label></div>
      <div class="row" id="guVozRow" style="margin-top:12px;align-items:end"><label class="field">Voz de la narración<select id="guVoz"><option value="">La de Ajustes</option></select></label>
        <label class="field grow">Frase de prueba<input id="guVozTxt" maxlength="220" placeholder="Pulsa 🎲 para elegir una frase de tu guion" /></label>
        <button class="btn" type="button" id="guVozRand" title="Elige una frase al azar de tu guion">🎲 Frase al azar</button>
        <button class="btn" type="button" id="guVozPlay">▶ Escuchar</button><audio id="guVozAudio" hidden></audio></div>
      <p class="hint" id="guVozHint" style="margin:6px 0 0">Solo voces de uso comercial. Escúchalas con una frase de tu historia antes de generar.</p>
    </section>
    <section class="card2" id="guFlow" hidden style="margin-top:14px">
      <div class="wz-card-h"><h3>🎥 Google Flow · automático</h3><span class="hint" id="flowDraftSt"></span><span class="hint">Pega el guion arriba → genera los prompts → el piloto hace todo en Flow (imagen, animar, descargar) rotando tus cuentas.</span></div>
      <div class="row" style="margin-bottom:12px;align-items:end"><label class="field">Duración del video (s) <small class="hint" id="flowSecHint" style="font-weight:400"></small><input id="flowSec" type="number" min="8" max="180" value="60" /></label>
        <label class="field">Duración de cada clip<select id="flowClip"><option value="8">8 s (máximo de Flow)</option><option value="6">6 s</option><option value="4">4 s</option></select></label>
        <button class="btn primary" id="flowPlan" type="button">✨ Generar prompts de imagen y animación</button><span class="hint" id="flowPlanStatus"></span></div>
      <div class="hint" id="flowSummary" style="margin:0 0 12px"></div>
      <label class="field" id="flowBibleBox" hidden style="margin-bottom:12px">Bloque de continuidad (se pega al inicio de cada prompt de imagen para que los personajes no cambien)<textarea id="flowBible" rows="4"></textarea></label>
      <div id="flowScenes" class="gu-ideas"></div>
      <div class="card2" id="flowAuto" style="margin-top:6px"><div class="wz-card-h"><h3>🤖 Piloto automático de Flow</h3></div>
        <p class="hint" style="margin:0 0 10px">Repite tu flujo en Flow, en tu Brave real (Claude lo maneja con tus sesiones) o en un navegador propio (perfil .flow-perfil):: imagen → Animar → descargar, rotando entre tus cuentas. Si hay verificación o falla algo, se detiene y te pide ayuda aquí.</p>
        <div class="row" style="margin-bottom:10px"><label class="field">Navegador<select id="faMotor"><option value="pw">Playwright (perfil del piloto; inicia sesión una vez con flow-login)</option><option value="brave">Mi Brave real (con mis sesiones, vía Claude)</option><option value="own">Navegador propio del piloto (hay que iniciar sesión una vez)</option></select></label></div>
        <div class="row" style="align-items:end;margin-bottom:10px"><label class="field">Clips (vacío = todos)<input id="faClips" placeholder="1-3" style="width:90px" /></label>
          <label class="field">Cuentas (correos separados por coma; vacío = la que está abierta en Flow)<input id="faCuentas" placeholder="polbarazorda@gmail.com, otra@gmail.com" style="width:340px" /></label>
          <label class="check"><input type="checkbox" id="faPaso" /> Pedirme el visto bueno (imagen y escena) antes de seguir</label>
          <label class="check"><input type="checkbox" id="faLimpiar" checked /> Al terminar, borrar los clips temporales (libera espacio; queda el video final)</label>
          <label class="check"><input type="checkbox" id="faUna" /> Una escena por vez (la siguiente la lanzo yo)</label>
          <label class="check"><input type="checkbox" id="faDirecto" checked /> Video directo: sin imagen previa; el bloque base (estilo y personajes) va completo en el prompt de cada escena (10 créditos por escena, personajes más parejos)</label>
          <label class="check"><input type="checkbox" id="faImg" /> Solo imágenes (0 créditos, sin animar)</label>
          <label class="check"><input type="checkbox" id="faVoz" checked /> Narrador al terminar (voz local en español)</label>
          <label class="check"><input type="checkbox" id="faMus" checked /> Música de fondo (compuesta en tu equipo)</label>
          <label class="check"><input type="checkbox" id="faSub" /> Subtítulos grabados en el video</label></div>
        <div class="row"><button class="btn primary" id="faStart" type="button">▶ Generar todas las escenas</button><button class="btn" id="faGo" type="button" hidden>✋ Ya lo resolví, continuar</button><button class="btn" id="faSkip" type="button" hidden>↻ Saltar cuenta</button><button class="btn" id="faStop" type="button" hidden>■ Detener</button></div>
        <div id="faSig" hidden style="margin-top:12px;padding:12px 14px;border:1px solid var(--accent, #7c5cff);border-radius:10px;background:rgba(124,92,255,.10)"></div>
        <div id="faProceso" hidden style="margin-top:12px;padding:12px 14px;border:1px solid var(--line);border-radius:10px"></div>
        <div id="faFinal" hidden style="margin-top:12px"></div>
        <div id="faVistas" style="display:flex;gap:12px;flex-wrap:wrap;margin-top:12px"></div>
        <div id="faRev" hidden style="margin-top:12px;padding:12px;border:1px solid var(--line);border-radius:10px"><b id="faRevT"></b><div id="faRevM" style="margin:10px 0"></div>
          <div class="row"><button class="btn primary" id="faOk" type="button">✓ Aprobar y seguir</button><button class="btn" id="faRe" type="button">↻ Regenerar</button><button class="btn" id="faNo" type="button">⤼ Saltar este clip</button></div></div>
        <pre class="activity" id="faLog" style="white-space:pre-wrap;max-height:240px;overflow:auto;margin-top:10px" hidden></pre></div>
      <details style="margin-top:14px"><summary class="hint" style="cursor:pointer">Modo manual (subir a mano los clips que hiciste en Flow)</summary>
      <p class="hint" style="margin:0 0 12px">Pegá el guion arriba: cada línea o párrafo crea una escena. Agregá la imagen de referencia y los clips/imágenes que generaste en Flow. Se guardan dentro de la carpeta del cliente para que Claude pueda unirlos después.</p>
      <div class="row" style="margin-bottom:12px"><label class="field">Imagen de referencia de personajes<input id="flowRefs" type="file" accept="image/*" multiple /></label><span class="hint" id="flowRefNames"></span><button class="btn" id="flowRefresh" type="button">↻ Actualizar escenas desde el guion</button></div>
      <div class="row" style="margin-top:12px"><button class="btn primary" id="flowSave" type="button">⬆ Guardar materiales y preparar instrucciones</button><span class="hint" id="flowStatus"></span></div>
      <label class="field" style="margin-top:12px">Instrucciones para Claude (se copian al portapapeles)<textarea id="flowHandoff" rows="7" readonly placeholder="Al guardar los materiales aparece el pedido para unirlos escena por escena."></textarea></label>
      <p class="hint" style="margin:6px 0 0">Importante: esto carga y ordena archivos, no ejecuta Google Flow ni renderiza la película. La unión automática será una etapa posterior.</p>
      </details>
    </section>
    <section class="card2" id="guPoses" hidden style="margin-top:14px">
      <div class="wz-card-h"><h3>Guion por escena + láminas de 6 poses</h3><span class="hint">Una lámina por escena · 6 poses clave · voz sincronizada por escena</span></div>
      <p class="hint" style="margin:0 0 12px">Pegá arriba el guion completo con sus tiempos, narración y acciones. No hace falta volver a cargar cada pose: adjuntá solamente una lámina de seis viñetas por escena. Yo interpretaré el movimiento y los momentos clave a partir del guion y las imágenes.</p>
      <div class="row" style="margin-bottom:12px"><label class="field grow">Estilo visual<input id="poseStyle" value="Pixel art de cuento ilustrado" placeholder="Ej.: pixel art 16-bit, acuarela, stickman…" /></label><label class="field grow">Continuidad de personajes<input id="poseContinuity" placeholder="Rasgos, vestuario y proporciones que no deben cambiar" /></label></div>
      <div class="row" style="margin-bottom:12px;align-items:end"><label class="field">Cantidad de escenas<input id="poseCount" type="number" min="1" max="30" value="10" /></label><label class="field">Duración por escena (s)<input id="poseSeconds" type="number" min="1" max="60" value="6" /></label><span class="hint" id="poseTotal">Duración total: 60 s</span><button class="btn" id="poseRefresh" type="button">↻ Crear / actualizar escenas</button></div>
      <div id="poseScenes" class="gu-ideas"></div>
      <div class="row" style="margin-top:12px"><button class="btn primary" id="poseExport" type="button">⬆ Guardar láminas y exportar manifiesto</button><span class="hint" id="poseStatus"></span></div>
      <label class="field" style="margin-top:12px">Manifiesto listo para entregar<textarea id="poseManifest" rows="8" readonly placeholder="Al exportar se genera el JSON con tiempos, narración, seis poses y rutas de las láminas."></textarea></label>
      <div class="row" style="margin-top:8px"><button class="btn" id="poseDownload" type="button" disabled>⬇ Descargar JSON</button><button class="btn" id="poseCopy" type="button" disabled>Copiar JSON</button></div>
      <p class="hint" style="margin-top:8px">Aclaración: esta pantalla prepara el paquete de entrada. La interpolación y la sincronización de voz requieren que el motor de render consuma el manifiesto; esta UI todavía no genera el video.</p>
    </section>
    <section class="card2" style="margin-top:14px"><div class="wz-card-h"><h3>2 · Elige el estilo</h3><span class="hint" id="guPick">Ninguno elegido</span></div>
      <div class="chips" id="guCats"></div><div class="gu-grid" id="guGrid"></div></section>
    <section class="card2" style="margin-top:14px"><div class="wz-card-h"><h3>3 · Hacer la película</h3></div>
      <p class="hint" style="margin:0 0 12px">Tarda <b>30–60 minutos</b> y gasta bastante de tu plan de Claude (menos con Sonnet y esfuerzo medio). Mientras tanto puedes seguir usando la fábrica.</p>
      <div class="row"><button class="btn primary big" id="guGo" type="button">🎞 Hacer la película</button><span class="hint" id="guMsg"></span></div>
      <div id="guRun" hidden><div class="progress"><div id="guBar"></div></div><div class="row" style="margin:8px 0 0"><b id="guSt"></b><span class="hint" id="guTm"></span></div><ul class="act" id="guAct"></ul><div id="guRes"></div></div></section>`;
  try { gu.data = await api("/api/film/styles"); } catch (e) { $("#guGrid").textContent = e.message; return; }
  const st = gu.data.status;
  if (!st.ready) $("#guWarn").innerHTML = `<section class="card2" style="border-color:var(--warn);margin-bottom:14px"><b>Falta un paso para poder hacer películas</b><p class="hint" style="margin:6px 0 0">${esc(st.hint ?? "")}</p></section>`;
  $("#guClient").innerHTML = state.clients.map((c) => `<option${c === state.client ? " selected" : ""}>${esc(c)}</option>`).join("");
  const sc = $("#guScript"); sc.oninput = () => ($("#guCount").textContent = `${sc.value.length} / 6000`);
  drawGuionStyles();
  setupVozPicker();
  $("#guGo").onclick = startFilm;
  gu.mode = "text";
  $("#guTrack").innerHTML = state.tracks.map((t) => `<option value="${esc(t.id)}">${esc(t.artist ? t.artist + " — " : "")}${esc(t.title ?? t.id)} (${mmss(t.duration)})</option>`).join("");
  $$("#guMode button").forEach((b) => (b.onclick = () => {
    gu.mode = b.dataset.m; $$("#guMode button").forEach((x) => x.classList.toggle("on", x === b));
    $("#guSong").hidden = gu.mode !== "song"; $("#guIdeas").hidden = gu.mode !== "ideas"; $("#guFlow").hidden = gu.mode !== "flow"; $("#guPoses").hidden = gu.mode !== "poses"; $("#guH1").textContent = gu.mode === "song" || gu.mode === "ideas" || gu.mode === "flow" ? "B · El guion (revísalo y corrígelo)" : "1 · Tu guion";
    for (const id of ["guSec", "guVoice"]) { const l = $("#" + id).closest("label"); if (l) l.hidden = gu.mode === "song" || gu.mode === "flow"; }
    for (const id of ["guLang", "guFmt", "guModel", "guEffort", "guVoice", "guApprove", "guBoard", "guMute", "guNoSubs"]) { const el = $("#" + id); const l = el?.closest("label"); if (l) l.hidden = gu.mode === "flow"; }
    $("#guVozRow").hidden = gu.mode === "flow"; $("#guVozHint").hidden = gu.mode === "flow";
    $("#guGrid").closest("section").hidden = gu.mode === "flow" || gu.mode === "poses"; $("#guGo").closest("section").hidden = gu.mode === "flow" || gu.mode === "poses";
    $("#guScript").hidden = false; $("#guCount").hidden = false;
    if (gu.mode === "poses") { $("#guH1").textContent = "Guion completo con tiempos y acciones"; $("#guScript").placeholder = "Escena 1 (00–06): narración… Acción: pose 1; pose 2; … pose 6.\nEscena 2 (06–12): …"; }
    else { $("#guScript").placeholder = "Escena 1: …\nEscena 2: …\n(Cada párrafo o línea será una escena. Mejor claro y corto.)"; }
    if (gu.mode === "flow") flowBuildScenes();
    if (gu.mode === "poses") poseBuildScenes();
    $("#guMuteLbl").textContent = gu.mode === "song" ? "Sin audio (sincronizado a la canción, para ponerla desde TikTok)" : "Sin audio (video mudo)";
  }));
  $("#flowRefresh").onclick = flowBuildScenes;
  $("#flowRefs").onchange = () => { $("#flowRefNames").textContent = [...$("#flowRefs").files].map((f) => f.name).join(" · "); };
  $("#flowSave").onclick = saveFlowMaterials;
  $("#flowPlan").onclick = flowPlan;
  $("#flowSec").oninput = () => { $("#flowSec").dataset.manual = "1"; $("#flowSecHint").textContent = "fijada por ti"; };
  $("#flowSec").ondblclick = () => flowAutoDuracion(true);   // doble clic = volver a la detectada
  $("#guScript").addEventListener("input", () => { clearTimeout(window.__flowDur); window.__flowDur = setTimeout(() => flowAutoDuracion(), 500); });
  flowRestaurar().then(() => flowAutoDuracion());
  $("#faStart").onclick = faStart;
  $("#faUna").onchange = () => { $("#faStart").textContent = $("#faUna").checked ? "▶ Siguiente escena" : "▶ Generar todas las escenas"; }; $("#faUna").onchange(); $("#faOk").onclick = () => api("/api/flow/auto/enter", {}).then(faPoll); $("#faRe").onclick = () => api("/api/flow/auto/enter", { accion: "regenerar" }).then(faPoll); $("#faNo").onclick = () => api("/api/flow/auto/enter", { saltar: true }).then(faPoll); $("#faGo").onclick = () => api("/api/flow/auto/enter", {}).then(faPoll); $("#faSkip").onclick = () => api("/api/flow/auto/enter", { saltar: true }).then(faPoll); $("#faStop").onclick = () => api("/api/flow/auto/stop", {}).then(faPoll);
  faPoll();
  const flowSum = () => { const t = Math.max(8, Number($("#flowSec").value) || 60), c = Number($("#flowClip").value) || 8, n = Math.ceil(t / c); $("#flowSummary").innerHTML = `<b>Para ${t} s con clips de ${c} s necesitas generar ${n} clips</b> (${n} imágenes + ${n} animaciones)${t % c ? ` · el último dura ${t % c} s` : ""}.`; };
  $("#flowSec").oninput = flowSum; $("#flowClip").onchange = flowSum; flowSum();
  $("#poseRefresh").onclick = poseBuildScenes;
  $("#poseCount").oninput = $("#poseSeconds").oninput = () => { $("#poseTotal").textContent = `Duración total: ${(Number($("#poseCount").value) || 0) * (Number($("#poseSeconds").value) || 0)} s`; };
  $("#poseExport").onclick = savePoseManifest;
  $("#poseDownload").onclick = downloadPoseManifest;
  $("#poseCopy").onclick = async () => { try { await navigator.clipboard.writeText($("#poseManifest").value); toast("Manifiesto copiado."); } catch { $("#poseManifest").select(); document.execCommand("copy"); toast("Manifiesto copiado."); } };
  // Mudo y narración se excluyen: sin audio no hay voz.
  $("#guMute").onchange = () => { const m = $("#guMute").checked; $("#guVoice").disabled = m; if (m) $("#guVoice").checked = false; };
  const hear = new Audio();
  $("#guHear").onclick = () => {
    if (!hear.paused) { hear.pause(); $("#guHear").textContent = "▶ Escuchar el fragmento"; return; }
    hear.src = "/api/audio?id=" + enc($("#guTrack").value); hear.currentTime = Number($("#guStart").value) || 0; hear.play().catch(() => {}); $("#guHear").textContent = "⏸ Parar";
    clearTimeout(hear._t); hear._t = setTimeout(() => { hear.pause(); $("#guHear").textContent = "▶ Escuchar el fragmento"; }, (Number($("#guSDur").value) || 40) * 1000);
  };
  $("#guSpots").onclick = () => showHotspots($("#guSpotsBox"), $("#guSpots"), $("#guTrack").value, Number($("#guSDur").value) || 40, (t) => { $("#guStart").value = Math.round(t); });
  // Historias propuestas por la IA → guion completo.
  $("#guIGo").onclick = async () => {
    const btn = $("#guIGo"), msg = $("#guIMsg"), list = $("#guIList");
    btn.disabled = true; btn.textContent = "Pensando historias… (≈30 s)"; list.innerHTML = "";
    try {
      const { ideas } = await api("/api/film/ideas", { topic: $("#guITopic").value.trim(), language: $("#guLang").value });
      msg.textContent = "Elige una: la IA escribe el guion con gancho, giro, remate y pregunta final.";
      for (const it of ideas) {
        const c = document.createElement("div"); c.className = "gu-idea";
        c.innerHTML = "<b></b><small></small><p class='c'></p><p class='h'></p><p class='w hint'></p><button class='btn primary' type='button'>✍ Escribir este guion</button>";
        $("b", c).textContent = it.title; $("small", c).textContent = it.source;
        $(".c", c).textContent = "Conflicto: " + it.conflict; $(".h", c).textContent = "Gancho: «" + it.hook + "»"; $(".w", c).textContent = it.why;
        const go = $("button", c);
        go.onclick = async () => {
          if (it.style && !gu.style) { gu.style = it.style; drawGuionStyles(); }
          go.disabled = true; go.textContent = "Escribiendo el guion… (≈1 min)";
          if (Number($("#guSec").value) < 90) $("#guSec").value = 105; // la fórmula necesita 1:30–2:00
          try {
            const r = await api("/api/film/story-script", { idea: it, style: gu.style ?? it.style, seconds: Number($("#guSec").value) || 105, language: $("#guLang").value });
            $("#guScript").value = r.script; $("#guScript").oninput(); $("#guName").value = r.name;
            toast("Guion listo: revísalo y elige el estilo");
            $("#guScript").scrollIntoView({ behavior: "smooth", block: "center" });
          } catch (e) { toast(e.message, true); }
          go.disabled = false; go.textContent = "✍ Escribir este guion";
        };
        list.append(c);
      }
    } catch (e) { msg.textContent = e.message; toast(e.message, true); }
    btn.disabled = false; btn.textContent = "💡 Proponer 3 historias";
  };
  $("#guMake").onclick = async () => {
    const name = $("#guName").value.trim() || slug($("#guTrack").value).slice(0, 40);
    if (!$("#guClient").value) return toast("Primero crea un cliente.", true);
    if (!$("#guTrack").value) return toast("No hay canciones en tu biblioteca: añade una desde Música.", true);
    hear.pause(); $("#guHear").textContent = "▶ Escuchar el fragmento";
    const btn = $("#guMake"), msg = $("#guSongMsg"); btn.disabled = true; btn.textContent = "Escuchando y escribiendo… (1–2 min)"; msg.textContent = "Recortando el fragmento, sacando la letra y escribiendo las escenas…";
    try {
      const r = await api("/api/film/song-script", { client: $("#guClient").value, name, track: $("#guTrack").value, start: Number($("#guStart").value) || 0, duration: Number($("#guSDur").value) || 40, language: $("#guLang").value, topic: $("#guTopic").value.trim(), brand: $("#guClient").value, model: "codex:" });
      $("#guScript").value = r.script; $("#guScript").oninput(); gu.songName = r.name; gu.songSec = r.duration; $("#guName").value = r.name;
      msg.textContent = `Listo: ${r.scenes} escenas para ${r.duration} s${r.words ? "" : " (no se entendió letra: la IA se basó en el tema)"}. Corrige lo que quieras y elige el estilo.`;
      $("#guScript").scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (e) { msg.textContent = e.message; toast(e.message, true); }
    btn.disabled = false; btn.textContent = "✨ Armar el guion con la IA";
  };
  if (arg?.recreate) fillRecreate(arg.recreate);
}
// Voz de la narración: catálogo (solo comerciales) + muestra con una frase del guion antes de generar.
async function setupVozPicker() {
  const sel = $("#guVoz"), hint = $("#guVozHint");
  try {
    const { grupos } = await api("/api/voces/catalogo");
    sel.innerHTML = '<option value="">La de Ajustes</option>' + grupos.map((g) => `<optgroup label="${esc(g.titulo)}">${g.voces.map((v) => `<option value="${esc(g.proveedor)}:${esc(v.id)}">${esc(v.nombre)}</option>`).join("")}</optgroup>`).join("");
    const saved = localGet("factory.voz"); if (saved && [...sel.options].some((o) => o.value === saved)) sel.value = saved;
    sel.onchange = () => { localSet("factory.voz", sel.value); hint.textContent = sel.value.startsWith("elevenlabs:") ? "⚠ ElevenLabs gasta caracteres de tu plan, también al escuchar la muestra." : "Solo voces de uso comercial. Escúchalas con una frase de tu historia antes de generar."; };
    sel.onchange();
  } catch (e) { hint.textContent = e.message; }
  const showVoz = () => { $("#guVozRow").hidden = $("#guVozHint").hidden = !$("#guVoice").checked || gu.mode === "song" || $("#guMute").checked; };
  $("#guVoice").addEventListener("change", showVoz); $("#guMute").addEventListener("change", showVoz); $$("#guMode button").forEach((b) => b.addEventListener("click", () => setTimeout(showVoz)));
  showVoz();
  // Frases del guion (sin encabezados, dirección de arte ni indicaciones): lo que de verdad dirá la voz.
  const frasesGuion = () => {
    let t = $("#guScript").value;
    const g = t.search(/^\s*\**\s*GUION[^\n]*:?\s*\**\s*$/im); if (g >= 0) t = t.slice(g).replace(/^[^\n]*\n/, "");
    t = t.split(/^\s*\**\s*(INDICACIONES|NOTAS|DIRECCI[ÓO]N DE ARTE)/im)[0];
    return t.split("\n").filter((l) => l.trim() && !/^\s*[-*#>]|^[A-ZÁÉÍÓÚÑ ]{4,}:/.test(l)).join(" ")
      .match(/[^.!?…]+[.!?…]+/g)?.map((x) => x.trim()).filter((x) => x.length >= 15 && x.length <= 220) ?? [];
  };
  $("#guVozRand").onclick = () => {
    const f = frasesGuion();
    if (!f.length) { $("#guScript").focus(); return toast("Primero escribe o pega el guion.", true); }
    const cur = $("#guVozTxt").value; let pick = f[Math.floor(Math.random() * f.length)];
    if (f.length > 1) while (pick === cur) pick = f[Math.floor(Math.random() * f.length)];
    $("#guVozTxt").value = pick;
  };
  $("#guVozPlay").onclick = async () => {
    const b = $("#guVozPlay"), v = sel.value || "";
    if (!v) return toast("Elige una voz de la lista para escucharla.", true);
    if (!$("#guVozTxt").value.trim()) $("#guVozRand").click();
    const texto = $("#guVozTxt").value.trim() || "Había una vez, en la Lima colonial, una historia que nadie se atrevía a contar.";
    const [proveedor, voz] = v.split(":");
    b.disabled = true; b.textContent = "Generando…";
    try { const { url } = await api("/api/voz/muestra", { proveedor, voz, texto }); const a = $("#guVozAudio"); a.src = url; await a.play(); }
    catch (e) { toast(e.message, true); }
    b.disabled = false; b.textContent = "▶ Escuchar";
  };
}
// «Rehacer» desde la galería: el formulario queda con el guion, el estilo y los ajustes de esa película.
async function fillRecreate(p) {
  try {
    const r = await api("/api/film/recreate?path=" + enc(p));
    const set = (id, val) => { const el = $("#" + id); if (el && val != null) el[el.type === "checkbox" ? "checked" : "value"] = val; };
    if (r.client && [...$("#guClient").options].some((o) => o.value === r.client)) set("guClient", r.client);
    set("guScript", r.script); $("#guScript").oninput?.(); set("guName", r.name); set("guLang", r.language);
    set("guFmt", r.vertical ? "v" : "h"); set("guSec", r.seconds); set("guVoice", r.voice); set("guMute", r.mute); set("guNoSubs", r.noSubs);
    if (r.model && [...$("#guModel").options].some((o) => o.value === r.model)) set("guModel", r.model);
    set("guEffort", r.effort);
    if (r.voz && [...$("#guVoz").options].some((o) => o.value === r.voz)) set("guVoz", r.voz);
    const st = gu.data?.styles.find((y) => y.slug === r.style);
    if (st) { gu.style = st.slug; $("#guPick").textContent = st.name; drawGuionStyles(); }
    toast("Listo para rehacer: cambia lo que quieras y pulsa crear");
    $("#guScript").scrollIntoView({ behavior: "smooth", block: "center" });
  } catch (e) { toast(e.message, true); }
}
function drawGuionStyles() {
  const { styles } = gu.data, cats = ["", ...new Set(styles.map((x) => x.category))], box = $("#guCats");
  box.innerHTML = "";
  for (const c of cats) { const b = document.createElement("button"); b.className = "pillbtn" + (gu.cat === c ? " on" : ""); b.textContent = c || "Todos"; b.onclick = () => { gu.cat = c; drawGuionStyles(); }; box.append(b); }
  const grid = $("#guGrid"); grid.innerHTML = "";
  for (const x of styles.filter((y) => !gu.cat || y.category === gu.cat)) {
    const c = document.createElement("button"); c.type = "button"; c.className = "gu-card" + (gu.style === x.slug ? " on" : "");
    c.innerHTML = `<div class="gu-img"></div><b></b><small></small>`;
    if (x.hasPoster) { const im = document.createElement("img"); im.loading = "lazy"; im.alt = ""; im.src = `/api/film/poster?slug=${enc(x.slug)}`; $(".gu-img", c).append(im); }
    $("b", c).textContent = x.name + (x.needsImages ? " ✦" : ""); $("small", c).textContent = x.line;
    c.title = x.needsImages ? "Este estilo necesita un generador de imágenes propio (Codex u otro)" : x.uses.join(" · ");
    c.onclick = () => { gu.style = x.slug; $("#guPick").textContent = x.name; drawGuionStyles(); };
    grid.append(c);
  }
}
// Historia y dirección para aprobar antes de construir. Devuelve el id del trabajo que sigue (construir o rehacer con cambios).
function reviewFilm(r) {
  if (r.stage === "storyboard") return reviewBoard(r);
  $("#guSt").textContent = "Revisa la historia antes de construir";
  $("#guRes").innerHTML = `<div class="card2" style="margin-top:10px"><p class="hint" style="margin:0 0 8px">Esto es lo que va a contar la película, escena por escena. Construirla es lo que más tarda y gasta: si algo no te convence, pídelo ahora.</p>
    <details open style="margin:0 0 10px"><summary class="hint" style="cursor:pointer">📐 Composición de cada escena (Layout Pass): dónde va cada personaje, hacia dónde mira y qué no puede taparse</summary>
      <a href="/api/film/layout?id=${enc(r.id)}" target="_blank" rel="noopener"><img src="/api/film/layout?id=${enc(r.id)}&m=${Date.now()}" alt="" style="width:100%;margin-top:8px;border-radius:8px;background:#f4f1ea" onerror="this.closest('details').hidden=true" /></a></details>
    <pre class="log" id="guReview" style="white-space:pre-wrap;max-height:420px;overflow:auto"></pre>
    <label class="field">¿Qué cambiarías? (opcional)<textarea id="guNotes" rows="3" placeholder="Ej.: más corta, que Lina hable más, quita la escena del sueño, final más claro…"></textarea></label>
    <div class="row"><button class="btn primary" id="guOk" type="button">✅ Aprobar y construir</button><button class="btn" id="guRedo" type="button">✏️ Rehacer con estos cambios</button></div></div>`;
  $("#guReview").textContent = r.review || "(no se pudo leer la dirección)";
  $("#guRes").scrollIntoView({ behavior: "smooth", block: "nearest" });
  return new Promise((done) => {
    const go = async (notes) => {
      if (notes !== null && !notes) { $("#guNotes").focus(); return toast("Escribe qué quieres cambiar.", true); }
      $("#guOk").disabled = $("#guRedo").disabled = true;
      try { const { id } = await api("/api/film/approve", { id: r.id, notes: notes ?? "" }); done(id); }
      catch (e) { toast(e.message, true); $("#guOk").disabled = $("#guRedo").disabled = false; }
    };
    $("#guOk").onclick = () => go(null);
    $("#guRedo").onclick = () => go($("#guNotes").value.trim());
  });
}
