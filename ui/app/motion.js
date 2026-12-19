
// ===================== Motion graphics (plantillas animadas del kit Viegas) =====================
const mo = { cat: null, sector: "", tpl: null, timer: null };
async function renderMotion() {
  const v = $("#v-motion");
  v.innerHTML = `<div class="page-h"><div><span class="eyebrow">Animaciones</span><h1>Motion graphics</h1><p class="hint" style="margin:6px 0 0;max-width:640px">Describe lo que quieres anunciar y la IA diseña y anima una pieza a medida de tu marca, con tus fotos, y la revisa antes de entregarla. Si tienes prisa, abajo están las plantillas rápidas.</p></div></div>
    <div id="moWarn"></div>
    <section class="card2 mo-form" id="moAi"><div class="wz-card-h"><h3>✨ Describe tu animación</h3><span class="hint">Claude dirige, la IA la construye en código y se revisa sola</span></div>
      <div class="row"><label class="field">Cliente<select id="maClient"></select></label><label class="field">Nombre de la pieza<input id="maName" placeholder="pollo-a-la-brasa-promo" /></label>
        <label class="field">Formato<select id="maFmt"><option value="9x16">9:16 · Reels / TikTok</option><option value="4x5">4:5 · feed</option><option value="1x1">1:1 · cuadrado</option><option value="16x9">16:9 · horizontal</option></select></label>
        <label class="field">Duración<select id="maSec"><option>8</option><option>10</option><option selected>12</option><option>15</option><option>20</option><option>30</option></select></label></div>
      <label class="field">¿Qué quieres anunciar?<textarea id="maBrief" rows="5" placeholder="Ej.: Promo de fin de semana de Pollería El Corral: 1/4 de pollo a la brasa con papas y ensalada a S/ 18,90. Sábado y domingo de 12 a 10 pm. Delivery por WhatsApp 987 654 321. Tono familiar y apetitoso, usa las fotos del pollo que subí."></textarea></label>
      <div class="row"><label class="field">Inspiración (opcional)<select id="maTpl"><option value="">Ninguna: diseño libre</option></select></label>
        <label class="field">IA directora<select id="maModel"><option value="claude:sonnet">Claude Sonnet · gasta menos</option><option value="claude:opus">Claude Opus · máxima calidad</option></select></label>
        <label class="field">Esfuerzo<select id="maEffort"><option value="medium">Medio</option><option value="high">Alto · más cuidado</option></select></label></div>
      <p class="hint" style="margin:4px 0 10px">Usa automáticamente la ficha del cliente (marca, rubro, llamada a la acción) y sus fotos. Tarda unos 15–30 minutos.</p>
      <div class="row"><button class="btn primary" id="maGo" type="button">✨ Crear con IA</button></div>
      <div id="maRun" hidden><div class="progress"><div id="maBar"></div></div><div class="row" style="margin:8px 0 0"><b id="maSt"></b><span class="hint" id="maTm"></span></div><ul class="act" id="maAct"></ul><div id="maRes"></div></div>
    </section>
    <h3 style="margin:26px 0 4px">Plantillas rápidas <span class="hint" style="font-weight:400">· sin IA, en un minuto</span></h3>
    <div class="chips" id="moSectors"></div><div class="mo-grid" id="moGrid"></div><div id="moForm"></div>`;
  try { mo.cat = await api("/api/motion/catalog"); } catch (e) { v.insertAdjacentHTML("beforeend", `<p class="hint">${esc(e.message)}</p>`); return; }
  if (!mo.cat.status.ready) $("#moWarn").innerHTML = `<section class="card2" style="border-color:var(--warn);margin-bottom:14px"><b>Falta un paso para poder crear videos</b><p class="hint" style="margin:6px 0 0">${esc(mo.cat.status.hint ?? "")}</p></section>`;
  drawMotionList(); if (mo.tpl) openMotion(mo.tpl);
  setupMotionAi();
}
function setupMotionAi() {
  $("#maClient").innerHTML = state.clients.map((c) => `<option${c === state.client ? " selected" : ""}>${esc(c)}</option>`).join("");
  const sel = $("#maTpl");
  for (const [sec, label] of Object.entries(mo.cat.sectores)) {
    const items = mo.cat.items.filter((t) => t.sector === sec); if (!items.length) continue;
    const g = document.createElement("optgroup"); g.label = label;
    for (const t of items) { const o = document.createElement("option"); o.value = t.id; o.textContent = `${t.nombre} — ${t.descripcion}`; g.append(o); }
    sel.append(g);
  }
  $("#maGo").onclick = async () => {
    const brief = $("#maBrief").value.trim();
    if (!$("#maClient").value) return toast("Primero crea un cliente.", true);
    if (brief.length < 20) { $("#maBrief").focus(); return toast("Describe la pieza: qué anuncias, precios, horarios, tono…", true); }
    $("#maGo").disabled = true;
    try {
      const { id } = await api("/api/motion/ia", { client: $("#maClient").value, name: $("#maName").value.trim(), brief, format: $("#maFmt").value, seconds: Number($("#maSec").value), template: $("#maTpl").value, model: $("#maModel").value, effort: $("#maEffort").value });
      const box = $("#maRun"); box.hidden = false; $("#maRes").innerHTML = ""; $("#maBar").style.width = "0"; box.scrollIntoView({ behavior: "smooth", block: "nearest" });
      const r = await pollRun(id, { bar: $("#maBar"), status: $("#maSt"), time: $("#maTm"), act: $("#maAct") });
      $("#maSt").textContent = "¡Animación lista!"; await loadVideos().catch(() => {});
      $("#maRes").innerHTML = `<video class="mo-vid" controls playsinline src="/api/output?path=${enc(r.outputs[0])}&m=${Date.now()}"></video><p class="row" style="gap:8px;margin:8px 0 0">${driveBtn(r.outputs[0])}</p><p class="hint"><button class="linkbtn" data-go="videos">Ver en Videos →</button></p>`;
    } catch (e) { if ($("#maSt")) { $("#maSt").textContent = "No se pudo terminar"; $("#maRes").innerHTML = '<pre class="log"></pre>'; $("#maRes pre").textContent = e.message; } else toast(e.message, true); }
    finally { if ($("#maGo")) $("#maGo").disabled = false; }
  };
}
function drawMotionList() {
  const { sectores, items } = mo.cat, box = $("#moSectors");
  box.innerHTML = "";
  for (const [id, label] of [["", "Todas"], ...Object.entries(sectores)]) {
    const b = document.createElement("button"); b.className = "pillbtn" + (mo.sector === id ? " on" : ""); b.textContent = label;
    b.onclick = () => { mo.sector = id; drawMotionList(); }; box.append(b);
  }
  const grid = $("#moGrid"); grid.innerHTML = "";
  for (const t of items.filter((x) => !mo.sector || x.sector === mo.sector)) {
    const c = document.createElement("button"); c.className = "mo-card" + (mo.tpl === t.id ? " on" : "");
    c.innerHTML = `<span class="hint"></span><b></b><small></small><em></em>`;
    $(".hint", c).textContent = t.sectorNombre; $("b", c).textContent = t.nombre; $("small", c).textContent = t.descripcion;
    $("em", c).textContent = `${t.duracion} s · ${t.formatos.join(" · ")}`;
    c.onclick = () => { mo.tpl = t.id; drawMotionList(); openMotion(t.id); $("#moForm").scrollIntoView({ behavior: "smooth", block: "start" }); };
    grid.append(c);
  }
}
function motionField(key, val) {
  const label = key.replace(/_/g, " "), wrap = document.createElement("label"); wrap.className = "field";
  let inp;
  if (typeof val === "number") { inp = document.createElement("input"); inp.type = "number"; inp.value = val; inp.dataset.kind = "num"; }
  else if (typeof val === "string" && val.length < 70) { inp = document.createElement("input"); inp.value = val; inp.dataset.kind = "str"; }
  else { inp = document.createElement("textarea"); inp.rows = typeof val === "string" ? 3 : 5; inp.value = typeof val === "string" ? val : JSON.stringify(val, null, 1); inp.dataset.kind = typeof val === "string" ? "str" : "json"; }
  inp.dataset.key = key; inp.spellcheck = false;
  wrap.append(label); wrap.append(inp);
  if (inp.dataset.kind === "json") wrap.insertAdjacentHTML("beforeend", `<small class="hint">Lista de datos: cambia solo los textos y números.</small>`);
  return wrap;
}
function openMotion(id) {
  const t = mo.cat.items.find((x) => x.id === id); if (!t) return;
  const box = $("#moForm");
  box.innerHTML = `<section class="card2 mo-form"><div class="wz-card-h"><h3></h3><span class="hint"></span></div>
    <div class="row"><label class="field">Cliente<select id="moClient"></select></label><label class="field">Nombre de la pieza<input id="moName" placeholder="oferta-fin-de-semana" /></label>
      <label class="field">Calidad<select id="moQ"><option value="previa">Rápida · 1080p 30 fps</option><option value="hd">Redes · 1080p 60 fps (más lenta)</option></select></label></div>
    <div class="mo-fields" id="moFields"></div>
    <div class="row" style="margin-top:14px"><button class="btn" id="moPrev" type="button">👁 Vista previa</button><button class="btn primary" id="moGo" type="button">🎬 Crear el video</button><button class="btn danger" id="moStop" type="button" hidden>✕ Cancelar</button><span class="hint" id="moMsg"></span></div>
    <div id="moOut"></div></section>`;
  $("h3", box).textContent = t.nombre; $(".hint", box).textContent = t.descripcion;
  $("#moClient").innerHTML = state.clients.map((c) => `<option${c === state.client ? " selected" : ""}>${esc(c)}</option>`).join("");
  const fields = $("#moFields");
  for (const [k, val] of Object.entries(t.params)) {
    if (k === "formato") {
      const w = document.createElement("label"); w.className = "field"; w.append("formato");
      const sel = document.createElement("select"); sel.dataset.key = k; sel.dataset.kind = "str";
      sel.innerHTML = t.formatos.map((f) => `<option${f === val ? " selected" : ""}>${f}</option>`).join(""); w.append(sel); fields.append(w); continue;
    }
    if (k === "duracion") continue;
    fields.append(motionField(k, val));
  }
  const collect = () => {
    const p = {};
    for (const el of $$("[data-key]", fields)) {
      const k = el.dataset.key, kind = el.dataset.kind;
      if (kind === "num") p[k] = Number(el.value); else if (kind === "json") { try { p[k] = JSON.parse(el.value); } catch { throw new Error(`«${k}» no tiene el formato correcto (revisa comillas y comas).`); } } else p[k] = el.value;
    }
    return p;
  };
  const body = () => { const name = $("#moName").value.trim(); if (!name) { $("#moName").focus(); throw new Error("Ponle un nombre a la pieza."); } if (!$("#moClient").value) throw new Error("Primero crea un cliente."); return { id, client: $("#moClient").value, name, params: collect(), quality: $("#moQ").value }; };
  const run = async (kind) => {
    let b; try { b = body(); } catch (e) { return toast(e.message, true); }
    $("#moPrev").disabled = $("#moGo").disabled = true; $("#moOut").innerHTML = "";
    try { await api(`/api/motion/${kind}`, b); $("#moStop").hidden = false; $("#moStop").onclick = async () => { try { await api("/api/motion/cancel", { client: b.client, name: b.name }); } catch (e) { toast(e.message, true); } }; pollMotion(b, kind); } catch (e) { toast(e.message, true); $("#moPrev").disabled = $("#moGo").disabled = false; }
  };
  $("#moPrev").onclick = () => run("preview"); $("#moGo").onclick = () => run("render");
}
function pollMotion(b, kind) {
  clearInterval(mo.timer); const msg = $("#moMsg"), out = $("#moOut"), t0 = Date.now();
  const done = () => { clearInterval(mo.timer); if ($("#moPrev")) { $("#moPrev").disabled = $("#moGo").disabled = false; $("#moStop").hidden = true; } };
  const tick = async () => {
    let st; try { st = await api(`/api/motion/status?client=${enc(b.client)}&name=${enc(b.name)}`); } catch { return; }
    if (!$("#moMsg")) return clearInterval(mo.timer);
    if (st.status === "trabajando") { const last = (st.log ?? "").trim().split("\n").pop() ?? ""; msg.textContent = `${kind === "preview" ? "Preparando la vista previa" : "Creando el video"}… ${Math.round((Date.now() - t0) / 1000)} s ${last ? "· " + last.slice(0, 70) : ""}`; return; }
    done();
    if (st.status === "cancelado") { done(); msg.textContent = "Cancelado."; return; }
    if (st.status === "falló") { msg.textContent = ""; out.innerHTML = '<pre class="log"></pre>'; $("pre", out).textContent = st.error ?? "No se pudo terminar"; return; }
    if (st.status !== "listo") return;
    if (st.kind === "preview") { msg.textContent = "Así se verá, en 6 momentos de la animación:"; out.innerHTML = `<img class="mo-sheet" alt="Vista previa" src="/api/motion/sheet?client=${enc(b.client)}&name=${enc(b.name)}&id=${enc(b.id)}&t=${Date.now()}" />`; }
    else {
      msg.textContent = "¡Listo! Ya está en Videos."; await loadVideos().catch(() => {});
      out.innerHTML = `<video class="mo-vid" controls playsinline src="/api/output?path=${enc(st.output)}&m=${Date.now()}"></video><p class="row" style="gap:8px;margin:8px 0 0">${driveBtn(st.output)}</p><p class="hint"><button class="linkbtn" data-go="videos">Ver en Videos →</button></p>`;
    }
  };
  mo.timer = setInterval(tick, 2000); tick();
}
