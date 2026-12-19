// Storyboard: un fotograma clave por escena, dibujado con el código de la película. Se aprueba o se piden cambios por panel.
function reviewBoard(r) {
  $("#guSt").textContent = "Revisa el storyboard antes de construir";
  const src = `/api/film/board?id=${enc(r.id)}&m=${Date.now()}`;
  $("#guRes").innerHTML = `<div class="card2" style="margin-top:10px"><p class="hint" style="margin:0 0 8px">Un dibujo por escena, hecho con el mismo código que usará la película. Mira encuadres, tamaños, caras y que la imagen llene la pantalla: corregirlo aquí cuesta mucho menos que después.</p>
    <details open style="margin:0 0 10px"><summary class="hint" style="cursor:pointer">🧍 Hojas de modelo: cada personaje de frente, tres cuartos, perfil y espalda (la referencia de toda la película)</summary>
      <a href="/api/film/modelos?id=${enc(r.id)}" target="_blank" rel="noopener"><img src="/api/film/modelos?id=${enc(r.id)}&m=${Date.now()}" alt="" style="width:100%;margin-top:8px;border-radius:8px;background:#f6f3ec" onerror="this.closest('details').hidden=true" /></a></details>
    <a href="${src}" target="_blank" rel="noopener"><img src="${src}" alt="Storyboard" style="width:100%;border-radius:8px;border:1px solid var(--line, #333)" /></a>
    <label class="field" style="margin-top:10px">¿Qué cambiarías? (opcional; di el número del panel)<textarea id="guNotes" rows="3" placeholder="Ej.: panel 4, Gladys más cerca; panel 9, que se vea la escotilla; panel 12 sin el farol…"></textarea></label>
    <div class="row"><button class="btn primary" id="guOk" type="button">✅ Aprobar y construir</button><button class="btn" id="guRedo" type="button">✏️ Rehacer esos paneles</button></div></div>`;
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
async function startFilm() {
  const script = $("#guScript").value.trim(), name = $("#guName").value.trim();
  if (script.length < 30) { $("#guScript").focus(); return toast("Escribe el guion (al menos un par de frases).", true); }
  if (!gu.style) return toast("Elige un estilo.", true);
  // La pantalla se lee del disco, pero el servidor no: uno sin reiniciar ignoraría la casilla.
  if ($("#guNoSubs").checked && !gu.data.noSubs) return toast("Para hacerla sin subtítulos, reinicia la fábrica y recarga esta página.", true);
  if (!$("#guClient").value) return toast("Primero crea un cliente.", true);
  const x = gu.data.styles.find((y) => y.slug === gu.style);
  if (x.needsImages && !confirm(`«${x.name}» dibuja con un generador de imágenes que tienes que aportar (por ejemplo Codex). ¿Seguir de todos modos?`)) return;
  $("#guGo").disabled = true; $("#guMsg").textContent = "";
  try {
    if (gu.mode === "song" && !gu.songName) { $("#guHear")?.scrollIntoView({ block: "center" }); $("#guGo").disabled = false; return toast("Primero arma el guion con la IA a partir del fragmento.", true); }
    const { id } = await api("/api/film", { client: $("#guClient").value, name: gu.mode === "song" ? gu.songName : (name || x.film), song: gu.mode === "song", style: gu.style, script, language: $("#guLang").value, vertical: $("#guFmt").value === "v", seconds: gu.mode === "song" ? gu.songSec : (Number($("#guSec").value) || 45), voice: $("#guVoice").checked, mute: $("#guMute").checked, noSubs: $("#guNoSubs").checked, voz: $("#guVoz")?.value || undefined, approve: $("#guApprove").checked, storyboard: $("#guApprove").checked && $("#guBoard").checked, model: $("#guModel").value, effort: $("#guEffort").value });
    const box = $("#guRun"); box.hidden = false; $("#guRes").innerHTML = ""; $("#guBar").style.width = "0"; box.scrollIntoView({ behavior: "smooth", block: "nearest" });
    let r = await pollRun(id, { bar: $("#guBar"), status: $("#guSt"), time: $("#guTm"), act: $("#guAct") });
    while (r.status === "por aprobar") {
      const next = await reviewFilm(r);
      $("#guRes").innerHTML = "";
      r = await pollRun(next, { bar: $("#guBar"), status: $("#guSt"), time: $("#guTm"), act: $("#guAct") });
    }
    $("#guSt").textContent = "¡Película lista!"; await loadVideos().catch(() => {});
    const vid = state.videos.find((y) => y.path === r.outputs?.[0]);
    $("#guRes").innerHTML = `<video class="mo-vid" controls playsinline src="/api/output?path=${enc(r.outputs[0])}&m=${Date.now()}" style="width:min(360px,100%)"></video><p class="row" style="gap:8px;margin:8px 0 0">${driveBtn(r.outputs[0])}</p><p class="hint"><button class="linkbtn" data-go="videos">Ver en Videos →</button>${vid ? "" : ""}</p>`;
  } catch (e) { if ($("#guSt")) { $("#guSt").textContent = "No se pudo terminar"; $("#guRes").innerHTML = '<pre class="log"></pre>'; $("#guRes pre").textContent = e.message; } else toast(e.message, true); }
  if ($("#guGo")) $("#guGo").disabled = false;
}
