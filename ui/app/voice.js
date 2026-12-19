


// ===================== Clonar voz (ElevenLabs): clonar → locutar un texto o letra → ponerlo a un video =====================
async function renderVoz(videoPath) {
  const v = $("#v-voz");
  const head = `<div class="page-h"><div><span class="eyebrow">Voz</span><h1>Clonar voz</h1><p class="hint" style="margin:6px 0 0;max-width:660px">Clona una voz con tu cuenta de ElevenLabs, haz que diga un texto o la letra de una canción y pónsela a un video que no tenga música o narración.</p></div></div>`;
  v.innerHTML = head + '<p class="hint">Cargando…</p>';
  let d;
  try { [d] = await Promise.all([api("/api/voces"), loadVideos()]); } catch (e) { v.innerHTML = head + '<p class="hint"></p>'; v.lastElementChild.textContent = e.message; return; }
  state.elevenlabs = d.configurado;
  if (state.tab !== "voz") return;
  d.locales ??= [];
  if ((!d.configurado || d.aviso) && !d.locales.length) {
    v.innerHTML = head + `<section class="card2"><div class="wz-card-h"><h3>Conecta tu cuenta de ElevenLabs</h3></div>
      <p class="hint" id="voWarn" style="margin:0 0 10px"></p>
      <p class="hint" style="margin:0 0 10px">Crea una clave en <a href="https://elevenlabs.io/app/settings/api-keys" target="_blank" rel="noopener">elevenlabs.io → API keys</a> con acceso a voces (leer y escribir) y a texto a voz. Se guarda solo en este equipo.</p>
      <div class="row" style="margin:0"><input id="voKey" type="password" placeholder="Pega aquí tu clave" autocomplete="off" style="flex:1" /><button class="btn primary" id="voKeyGo" type="button">Conectar</button></div></section>`;
    $("#voWarn").textContent = d.aviso ? "⚠ " + d.aviso : "";
    $("#voKeyGo").onclick = async () => {
      const key = $("#voKey").value.trim(); if (!key) return toast("Pega tu clave.", true);
      const b = $("#voKeyGo"); b.disabled = true; b.textContent = "Comprobando…";
      try { await api("/api/voces/cuenta", { apiKey: key }); toast("Cuenta conectada"); renderVoz(videoPath); }
      catch (e) { toast(e.message, true); b.disabled = false; b.textContent = "Conectar"; }
    };
    return;
  }
  d.voces = [...d.locales, ...(d.voces ?? [])];
  const loc = d.locales, mias = (d.voces ?? []).filter((x) => x.clonada && !x.local), otras = d.voces.filter((x) => !x.clonada);
  const ops = (l) => l.map((x) => `<option value="${esc(x.id)}">${esc(x.nombre)}</option>`).join("");
  // Primero los videos sin sonido: son los que esperan una voz.
  const vids = [...state.videos].sort((a, b) => a.audio - b.audio || b.mtime - a.mtime);
  v.innerHTML = head + `
    <section class="card2"><div class="wz-card-h"><h3>1 · La voz</h3><span class="hint" id="voAcc"></span><button class="linkbtn" id="voOut" type="button">Desconectar</button></div>
      <div class="row" style="margin:0;align-items:end"><label class="field" style="flex:1;min-width:220px">Voz<select id="voVoz">${loc.length ? `<optgroup label="Clonadas en tu equipo (VoiceStudio)">${ops(loc)}</optgroup>` : ""}${mias.length ? `<optgroup label="Tus voces clonadas">${ops(mias)}</optgroup>` : ""}${otras.length ? `<optgroup label="Otras voces de tu cuenta">${ops(otras)}</optgroup>` : ""}</select></label>
        <button class="btn" id="voHear" type="button">▶ Escuchar muestra</button></div>
      <details style="margin-top:14px"${mias.length ? "" : " open"}><summary style="cursor:pointer">＋ Clonar una voz nueva</summary>
        <div class="row" style="margin:12px 0 0"><label class="field" style="flex:1;min-width:180px">Nombre<input id="voName" maxlength="80" placeholder="Ej.: Mi voz" /></label>
          <label class="field" style="flex:2;min-width:220px">Grabaciones<input id="voFiles" type="file" accept="audio/*,video/*" multiple /></label></div>
        <p class="hint" style="margin:8px 0 0">Lo ideal: de 1 a 2 minutos de una sola persona hablando, sin música ni eco.</p>
        <label class="check"><input type="checkbox" id="voClean" /> Quitar el ruido de fondo (solo si lo hay)</label>
        <label class="check"><input type="checkbox" id="voOk" /> Es mi voz, o tengo permiso de su dueño para clonarla</label>
        <div class="row" style="margin:12px 0 0"><button class="btn primary" id="voClone" type="button">Clonar la voz</button></div></details></section>
    <section class="card2"><div class="wz-card-h"><h3>2 · Lo que dice</h3></div>
      <div class="row" style="margin:0 0 10px;align-items:end"><label class="field" style="flex:1;min-width:220px">Traer la letra o el texto de…<select id="voSrc"><option value="">— lo escribo yo —</option>
        <optgroup label="Canciones">${state.tracks.map((t) => `<option value="t:${esc(t.id)}">${esc(t.artist ? t.artist + " — " : "")}${esc(t.title ?? t.id)}</option>`).join("")}</optgroup>
        <optgroup label="Videos">${vids.filter((x) => x.audio).map((x) => `<option value="v:${esc(x.path)}">${esc(x.name)}</option>`).join("")}</optgroup></select></label>
        <button class="btn" id="voGet" type="button">Traer texto</button></div>
      <textarea id="voText" rows="7" maxlength="${d.maxTexto}" style="width:100%;resize:vertical" placeholder="Escribe lo que dirá la voz."></textarea>
      <p class="hint" style="margin:6px 0 0"><span id="voCount"></span> La voz <b>recita</b> la letra, no la canta.</p>
      <div class="row" style="margin:12px 0 0;align-items:end"><label class="field">Modelo<select id="voModel">${d.modelos.map((m) => `<option value="${esc(m.id)}">${esc(m.label)}</option>`).join("")}</select></label>
        <button class="btn primary" id="voSay" type="button">🎙 Crear el audio</button></div></section>
    <section class="card2"><div class="wz-card-h"><h3>3 · Ponérsela a un video</h3></div><div id="voPut"></div></section>`;
  if (!d.configurado || d.aviso) { $("#voOut").hidden = true; $("#voClone").closest("details").innerHTML = '<summary style="cursor:pointer">＋ Clonar una voz nueva</summary><p class="hint" style="margin:10px 0 0">Las voces locales se crean en VoiceStudio (Voces → perfil clonado, con 10–20 s de audio) y aparecen aquí solas. Para clonar con ElevenLabs, conecta tu cuenta en Ajustes.</p>'; }
  $("#voAcc").textContent = !d.configurado || d.aviso ? "Voces de tu equipo (OmniVoice) · tarda unos 40 s por frase" : d.cuenta ? `${d.cuenta.usados.toLocaleString("es")} de ${d.cuenta.limite.toLocaleString("es")} créditos usados${d.cuenta.puedeClonar ? "" : " · ⚠ tu plan no permite clonar voces"}` : "Cuenta conectada";
  $("#voOut").onclick = async () => { if (!confirm("¿Quitar la clave de ElevenLabs de este equipo?")) return; try { await api("/api/voces/cuenta", { apiKey: "" }); renderVoz(videoPath); } catch (e) { toast(e.message, true); } };
  const voz = () => d.voces.find((x) => x.id === $("#voVoz").value);
  $("#voHear").onclick = () => (voz()?.muestra ? vozPlay(voz().muestra) : toast("Esta voz aún no tiene muestra: crea un audio para oírla."));
  // Botón ocupado mientras dura la tarea; los errores salen como aviso.
  const busy = async (btn, label, fn) => { const old = btn.textContent; btn.disabled = true; btn.textContent = label; try { await fn(); } catch (e) { toast(e.message, true); } btn.disabled = false; btn.textContent = old; };
  if ($("#voClone")) $("#voClone").onclick = (e) => {
    const files = [...$("#voFiles").files];
    if (!$("#voName").value.trim()) return toast("Ponle un nombre a la voz.", true);
    if (!files.length) return toast("Añade al menos una grabación.", true);
    if (!$("#voOk").checked) return toast("Confirma que tienes permiso para clonar esa voz.", true);
    busy(e.currentTarget, "Clonando…", async () => {
      const fd = new FormData(); fd.append("nombre", $("#voName").value); fd.append("permiso", "1"); fd.append("limpiar", $("#voClean").checked ? "1" : "0");
      for (const f of files) fd.append("archivos", f);
      const r = await fetch("/api/voces/clonar", { method: "POST", body: fd }), j = await r.json();
      if (!r.ok) throw new Error(j.error || "no se pudo clonar");
      d.voces.push({ id: j.id, nombre: j.nombre, clonada: true, muestra: null });
      const o = new Option(j.nombre, j.id); $("#voVoz").prepend(o); $("#voVoz").value = j.id;
      $("#voName").value = ""; $("#voFiles").value = ""; $("#voFiles").dispatchEvent(new Event("change")); $("#voOk").checked = false;
      toast(j.verificar ? "Voz creada: ElevenLabs pide verificarla en su web antes de usarla" : "Voz clonada");
    });
  };
  const count = () => ($("#voCount").textContent = `${$("#voText").value.length} / ${d.maxTexto} caracteres.`);
  $("#voText").oninput = count; count();
  $("#voGet").onclick = (e) => {
    const s = $("#voSrc").value; if (!s) return toast("Elige una canción o un video.", true);
    busy(e.currentTarget, "Buscando la letra… (puede tardar unos minutos)", async () => {
      const r = await api("/api/voces/texto", s.startsWith("t:") ? { track: s.slice(2) } : { path: s.slice(2) });
      if (!$("#voText")) return;
      $("#voText").value = r.texto.slice(0, d.maxTexto); count();
      toast(r.texto.length > d.maxTexto ? "El texto era muy largo: se recortó" : r.oficial ? "Letra oficial encontrada" : "Transcrito de lo que se oye: revísalo antes de usarlo");
    });
  };
  $("#voSay").onclick = (e) => {
    if (!$("#voText").value.trim()) return toast("Escribe lo que dirá la voz.", true);
    busy(e.currentTarget, "Creando el audio…", async () => {
      const a = await api("/api/voces/locutar", { texto: $("#voText").value, voz: $("#voVoz").value, nombreVoz: voz()?.nombre, modelo: $("#voModel").value });
      d.audios.unshift(a);
      if (!$("#voPut")) return;
      drawPut(); vozPlay(`/api/voces/audio?id=${enc(a.id)}`); toast("Audio creado");
    });
  };
  function drawPut() {
    const box = $("#voPut"), prev = $("#voVid")?.value ?? videoPath;
    if (!d.audios.length) { box.innerHTML = '<p class="hint" style="margin:0">Crea primero un audio en el paso 2.</p>'; return; }
    if (!vids.length) { box.innerHTML = '<p class="hint" style="margin:0">Aún no hay videos en tu Biblioteca.</p>'; return; }
    box.innerHTML = `<div class="row" style="margin:0;align-items:end"><label class="field" style="flex:1;min-width:240px">Audio<select id="voAud">${d.audios.map((a) => `<option value="${esc(a.id)}">${esc(a.nombreVoz || "Voz")} (${mmss(a.duracion ?? 0)}) · ${esc(String(a.texto ?? "").slice(0, 50))}</option>`).join("")}</select></label>
        <button class="btn" id="voPlay" type="button">▶ Escuchar</button><a class="btn" id="voDl" style="color:var(--ink);text-decoration:none">Descargar</a><button class="btn danger" id="voDel" type="button">Eliminar</button></div>
      <div class="row" style="margin:12px 0 0;align-items:end"><label class="field" style="flex:1;min-width:240px">Video<select id="voVid">${vids.map((x) => `<option value="${esc(x.path)}">${x.audio ? "" : "🔇 sin sonido · "}${esc(x.client ? x.client + " · " : "")}${esc(x.name)} (${mmss(x.duration)})</option>`).join("")}</select></label>
        <label class="field">La voz empieza en (s)<input id="voAt" type="number" min="0" step="0.5" value="0" style="width:110px" /></label></div>
      <label class="check" id="voKeepL"><input type="checkbox" id="voKeep" checked /> Mantener la música del video y bajarla mientras habla la voz</label>
      <div class="row" style="margin:12px 0 0"><button class="btn primary big" id="voGo" type="button">🎬 Poner la voz al video</button><span class="hint">Se guarda como un video nuevo; el original no se toca.</span></div><div id="voRes"></div>`;
    if (vids.some((x) => x.path === prev)) $("#voVid").value = prev;
    const sync = () => { const a = $("#voAud").value; $("#voDl").href = `/api/voces/audio?id=${enc(a)}`; $("#voDl").download = a + ".mp3"; $("#voKeepL").hidden = !vids.find((x) => x.path === $("#voVid").value)?.audio; };
    $("#voAud").onchange = $("#voVid").onchange = sync; sync();
    $("#voPlay").onclick = () => vozPlay($("#voDl").href);
    $("#voDel").onclick = async () => { const id = $("#voAud").value; if (!confirm("¿Eliminar este audio? Los videos que ya lo usan no cambian.")) return; try { vozPlay(); await api("/api/voces/eliminar", { id }); d.audios = d.audios.filter((a) => a.id !== id); drawPut(); } catch (e) { toast(e.message, true); } };
    $("#voGo").onclick = (e) => busy(e.currentTarget, "Uniendo…", async () => {
      const r = await api("/api/voces/asignar", { path: $("#voVid").value, audio: $("#voAud").value, desde: Number($("#voAt").value) || 0, mantener: $("#voKeep").checked });
      await loadVideos(); if (!$("#voRes")) return;
      $("#voRes").innerHTML = `<video class="mo-vid" controls playsinline src="/api/output?path=${enc(r.path)}&m=${Date.now()}"></video><p class="row" style="gap:8px;margin:8px 0 0">${driveBtn(r.path)}</p>${r.ritmo > 1.01 ? `<p class="hint">La voz se aceleró un ${Math.round((r.ritmo - 1) * 100)} % para que cupiera.</p>` : ""}<p class="hint"><button class="linkbtn" data-go="videos">Ver en Videos →</button></p>`;
      toast("Video con voz listo");
    });
  }
  drawPut();
}
// Un solo reproductor: al empezar otro audio, el anterior se calla. Sin dirección, solo para.
function vozPlay(src) { vozPlay.el?.pause(); if (!src) return; vozPlay.el = new Audio(src); vozPlay.el.play().catch(() => toast("No se pudo reproducir", true)); }
