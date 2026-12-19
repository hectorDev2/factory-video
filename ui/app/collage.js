

// ===================== Explicativo collage =====================
// Tema → 6 escenas (la IA) → carteles en Flow + movimiento + voz (la fábrica). Tres pasos: El tema · Las escenas · Crear.
const cg = { plan: null, paletas: {}, timer: 0 };
async function renderCollage() {
  const v = $("#v-collage");
  let est; try { est = await api("/api/collage/estado"); } catch (e) { v.innerHTML = `<p class="hint">${esc(e.message)}</p>`; return; }
  cg.paletas = est.paletas;
  v.innerHTML = `<div class="page-h"><div><span class="eyebrow">Crear</span><h1>Explicativo collage</h1><p class="hint" style="margin:6px 0 0;max-width:680px">Un video vertical de <b>carteles de papel recortado</b> con titulares que entran letra a letra, cámara en movimiento, voz, música y subtítulos. Las imágenes salen de Flow (0 créditos) y la voz de tu equipo: sin suscripciones.</p></div></div>
    <section class="card2"><div class="wz-card-h"><h3>1 · El tema</h3></div>
      <label class="field">¿De qué trata el video? <span class="hint">(una idea, un tema o tu guion completo)</span>
        <textarea id="cgTema" rows="7" style="width:100%;resize:vertical" placeholder="Ej.: Por qué en Lima casi no llueve: la corriente de Humboldt, el aire frío y los Andes.&#10;O pega aquí tu guion y la IA lo parte en 6 escenas de 8 segundos."></textarea></label>
      <div class="row" style="margin-top:12px;align-items:center;gap:10px;flex-wrap:wrap"><button class="btn primary big" id="cgPlan" type="button">✨ Preparar las escenas</button><span class="hint" id="cgPlanMsg">La IA arma 6 escenas con gancho, titulares y narración. Tarda menos de un minuto.</span></div>
      <details style="margin-top:14px"><summary style="cursor:pointer">Conexión con Flow</summary>
        <p class="hint" style="margin:10px 0">Los carteles se dibujan en Flow, en el Brave del piloto (con tu sesión de Google). Antes de empezar, comprueba que está listo; si no hay Brave abierto, la fábrica lo abre.</p>
        <div class="row" style="margin:0;align-items:center;gap:10px"><button class="btn" id="cgFlow" type="button">Comprobar Flow</button><span class="hint" id="cgFlowMsg">Aún sin comprobar.</span></div></details></section>
    <section class="card2" style="margin-top:14px"><div class="wz-card-h"><h3>2 · Las escenas</h3></div><div id="cgEsc"><p class="hint" style="margin:0">Primero prepara las escenas en el paso 1.</p></div></section>
    <section class="card2" style="margin-top:14px"><div class="wz-card-h"><h3>3 · Crear</h3></div><div id="cgRun"></div></section>`;
  $("#cgTema").value = cg.tema ?? "";
  $("#cgTema").oninput = () => (cg.tema = $("#cgTema").value);
  $("#cgPlan").onclick = collagePlanear;
  $("#cgFlow").onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true; b.textContent = "Comprobando…"; $("#cgFlowMsg").textContent = "Abriendo y revisando Flow…";
    try { const r = await api("/api/collage/flow"); $("#cgFlowMsg").textContent = r.ok ? "✓ Flow está listo (proyecto abierto en modo Imagen)." : "⚠ " + r.mensaje; } catch (er) { $("#cgFlowMsg").textContent = "⚠ " + er.message; }
    b.disabled = false; b.textContent = "Comprobar Flow";
  };
  if (cg.plan) collageEscenas();
  collageRun(est.job);
}
function collageIr(n) { $("#v-collage .stepper li[data-step='" + n + "']")?.click(); }
async function collagePlanear() {
  const b = $("#cgPlan"), tema = $("#cgTema").value.trim();
  if (tema.length < 8) { toast("Escribe de qué trata el video o pega el guion.", true); $("#cgTema").focus(); return; }
  b.disabled = true; b.textContent = "Armando las escenas…"; $("#cgPlanMsg").textContent = "La IA está escribiendo el gancho, los titulares y la narración…";
  try { cg.plan = (await api("/api/collage/plan", { tema })).plan; cg.pal = cg.pal ?? "ocre"; await collageEscenas(); collageIr(2); toast("Escenas listas: revísalas y cámbialas si quieres"); }
  catch (e) { $("#cgPlanMsg").textContent = "⚠ " + e.message; toast(e.message, true); }
  b.disabled = false; b.textContent = "✨ Preparar las escenas";
}
async function collageEscenas() {
  const box = $("#cgEsc"); if (!box || !cg.plan) return;
  let lista = {}; try { lista = await api("/api/post/list"); } catch {}
  const vz = (x, t) => `<option value="${esc(x)}"${x === (cg.voz ?? "em_santa") ? " selected" : ""}>${esc(t)}</option>`;
  const kok = (lista.voces ?? []).filter((x) => /^e[mf]_/.test(x)), st = (lista.voces ?? []).filter((x) => /^[MF]\d$/.test(x));
  const voces = `<optgroup label="Narradores en español (VoiceStudio)">${kok.map((x) => vz(x, `${x[1] === "m" ? "Hombre" : "Mujer"} · ${x.slice(3)}${x === "em_santa" ? " (recomendada)" : ""}`)).join("")}</optgroup>`
    + ((lista.clones ?? []).length ? `<optgroup label="Tus voces clonadas (no comercial)">${lista.clones.map((c) => vz(c.id, c.nombre)).join("")}</optgroup>` : "")
    + `<optgroup label="Supertonic (local, comercial)">${st.map((x) => vz(x, `${x[0] === "M" ? "Hombre" : "Mujer"} ${x}`)).join("")}</optgroup>`
    + ((lista.kokoro ?? []).length ? `<optgroup label="Más voces de VoiceStudio">${lista.kokoro.map((c) => vz(c.id, c.nombre)).join("")}</optgroup>` : "");
  const pals = Object.entries(cg.paletas).map(([k, p]) => `<button type="button" class="pillbtn${k === cg.pal ? " on" : ""}" data-pal="${k}" style="display:inline-flex;align-items:center;gap:8px"><span style="display:inline-flex">${p.fichas.map((c) => `<i style="width:14px;height:14px;background:${c};border-radius:50%;margin-right:-4px;border:1px solid rgba(0,0,0,.25)"></i>`).join("")}</span>${esc(p.nombre)}</button>`).join(" ");
  box.innerHTML = `<p class="hint" style="margin:0 0 12px">Son <b>6 escenas de 8 s</b> (≈ 48 s + 2 s de cierre). El <b>titular</b> aparece en grande; la <b>narración</b> la dice la voz. Cambia lo que quieras.</p>
    <div class="cg-esc">${cg.plan.escenas.map((e, i) => `<div class="card2" style="margin:0 0 10px;padding:12px" data-i="${i}">
      <b style="font-size:15px;display:block;margin:0 0 6px">Escena ${i + 1}${i === 0 ? " · gancho" : i === cg.plan.escenas.length - 1 ? " · final" : ""}</b>
      <div class="row" style="margin:0 0 8px;align-items:end;gap:10px;flex-wrap:wrap"><label class="field" style="flex:1;min-width:180px">Titular<input data-k="titular" maxlength="26" value="${esc(e.titular)}" /></label>
        <label class="field" style="flex:1;min-width:150px">Etiqueta <span class="hint">(opcional)</span><input data-k="etiqueta" maxlength="24" value="${esc(e.etiqueta)}" /></label></div>
      <label class="field">Narración<textarea data-k="narracion" rows="2" maxlength="220" style="width:100%;resize:vertical">${esc(e.narracion)}</textarea></label>
      <details style="margin-top:6px"><summary style="cursor:pointer" class="hint">Cómo serán los carteles (en inglés, para la IA de imágenes)</summary><textarea data-k="imagen" rows="3" maxlength="900" style="width:100%;resize:vertical;margin-top:6px">${esc(e.imagen)}</textarea><span class="hint">Segunda imagen de la escena (vacío = solo una)</span><textarea data-k="imagen2" rows="3" maxlength="900" style="width:100%;resize:vertical;margin-top:6px">${esc(e.imagen2 ?? "")}</textarea><span class="hint">Figura recortada delante (vacío = sin figura)</span><textarea data-k="recorte" rows="2" maxlength="300" style="width:100%;resize:vertical;margin-top:6px">${esc(e.recorte ?? "")}</textarea></details></div>`).join("")}</div>
    <div class="row" style="margin:6px 0 0"><label class="field" style="flex:1;min-width:240px">Frase de cierre (2 s)<input id="cgCierre" maxlength="60" value="${esc(cg.plan.cierre)}" /></label></div>
    <span class="mk-lbl">Colores del collage</span><div class="row" style="margin:4px 0 12px;gap:8px;flex-wrap:wrap" id="cgPal">${pals}</div>
    <div class="row" style="align-items:end;gap:10px;flex-wrap:wrap"><label class="field" style="flex:1;min-width:240px">Voz del narrador<select id="cgVoz">${voces}</select></label><button class="btn" id="cgOir" type="button">▶ Oír esta voz</button><audio id="cgAud" hidden></audio></div>
    <label class="check"><input type="checkbox" id="cgMus" ${cg.mus === false ? "" : "checked"} /> Música de fondo (generada, baja mientras habla la voz)</label>
    <label class="check"><input type="checkbox" id="cgSub" ${cg.sub === false ? "" : "checked"} /> Subtítulos grabados en el video</label>
    <div class="row" style="margin-top:14px;align-items:center;gap:10px;flex-wrap:wrap"><button class="btn primary big" id="cgCrear" type="button">🎬 Crear el video</button><span class="hint">Son 3 imágenes por escena: cuenta con 20 a 35 minutos. Las imágenes de Flow cuestan 0 créditos.</span></div>`;
  box.oninput = (e) => { const c = e.target.closest("[data-i]"), k = e.target.dataset.k; if (c && k) { const val = k === "titular" || k === "etiqueta" ? e.target.value.toUpperCase() : e.target.value; cg.plan.escenas[+c.dataset.i][k] = val; } if (e.target.id === "cgCierre") cg.plan.cierre = e.target.value.toUpperCase(); if (e.target.id === "cgMus") cg.mus = e.target.checked; if (e.target.id === "cgSub") cg.sub = e.target.checked; };
  $("#cgVoz").onchange = () => (cg.voz = $("#cgVoz").value); cg.voz = $("#cgVoz").value;
  $("#cgPal").onclick = (e) => { const b = e.target.closest("[data-pal]"); if (!b) return; cg.pal = b.dataset.pal; $$("#cgPal [data-pal]").forEach((x) => x.classList.toggle("on", x === b)); };
  $("#cgOir").onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true; b.textContent = "Generando… (las voces clonadas tardan ~40 s)";
    try { const r = await api("/api/post/sample", { voz: $("#cgVoz").value, texto: cg.plan.escenas[0].narracion }); const a = $("#cgAud"); a.src = ppSrc(r.ruta); await a.play(); } catch (er) { toast(er.message, true); }
    b.disabled = false; b.textContent = "▶ Oír esta voz";
  };
  $("#cgCrear").onclick = collageCrear;
}
async function collageCrear() {
  const b = $("#cgCrear"); b.disabled = true; b.textContent = "Empezando…";
  try {
    await api("/api/collage/crear", { plan: cg.plan, voz: $("#cgVoz").value, paleta: cg.pal, musica: $("#cgMus").checked, subtitulos: $("#cgSub").checked });
    collageIr(3); collageRun((await api("/api/collage/estado")).job);
  } catch (e) { toast(e.message, true); }
  b.disabled = false; b.textContent = "🎬 Crear el video";
}
const CG_PASOS = [["carteles", "Dibujar los carteles en Flow"], ["movimiento", "Animar: titulares, cámara y transiciones"], ["voz", "Voz, música y subtítulos"], ["cierre", "Cierre"]];
function collageRun(job) {
  const box = $("#cgRun"); if (!box || state.tab !== "collage") return;
  clearTimeout(cg.timer);
  if (!job) { box.innerHTML = '<p class="hint" style="margin:0">Cuando pulses «Crear el video» en el paso 2, aquí verás cómo avanza.</p>'; return; }
  const orden = CG_PASOS.map((x) => x[0]), actual = orden.indexOf(job.paso);
  const fila = ([id, txt], i) => { const hecho = job.estado === "listo" || i < actual, ahora = job.estado === "en curso" && i === actual; return `<li style="display:flex;gap:10px;align-items:center;padding:5px 0;color:${hecho ? "var(--dim)" : ahora ? "var(--ink)" : "var(--faint)"}"><span style="width:22px;text-align:center">${hecho ? "✓" : ahora ? "⏳" : "○"}</span><span>${esc(txt)}${id === "carteles" && (ahora || hecho) ? ` · ${job.carteles ?? 0}/${job.total ?? 18}` : ""}</span></li>`; };
  const res = job.estado === "listo" ? `<div style="margin-top:14px"><video class="mo-vid" controls playsinline src="/api/output?path=${enc(job.salida)}&m=${job.fin}" style="max-width:300px"></video>
      <p class="row" style="gap:8px;margin:10px 0 0;flex-wrap:wrap"><a class="btn primary" href="/api/output?path=${enc(job.salida)}" download>⬇ Descargar</a>${driveBtn(job.salida)}<button class="btn" type="button" data-go="videos">Ver en Biblioteca</button><button class="btn" type="button" id="cgOtro">＋ Hacer otro</button></p>
      <p class="hint" style="margin:8px 0 0">Está en tu Biblioteca (carpeta <code>output/collage</code>). Revisa las cifras y los datos antes de publicar.</p></div>` : "";
  box.innerHTML = `<p style="margin:0 0 10px"><b>${esc(job.titulo ?? "")}</b></p>
    ${job.estado === "en curso" ? `<div class="progress"><div style="width:${job.pct ?? 0}%"></div></div><p class="hint" style="margin:8px 0">${esc(job.texto ?? "")} · ${job.pct ?? 0} %</p>` : ""}
    <ul style="list-style:none;margin:6px 0 0;padding:0">${CG_PASOS.map(fila).join("")}</ul>
    ${job.estado === "error" ? `<p style="margin:10px 0 0;color:var(--bad,#ff6b6b)">⚠ ${esc(job.error ?? "")}</p><p class="hint" style="margin:4px 0 0">${/Flow/.test(job.error ?? "") ? "Abre el paso 1 → «Conexión con Flow» → «Comprobar Flow» y vuelve a crear: los carteles ya dibujados no se repiten." : "Vuelve a pulsar «Crear el video» en el paso 2: lo que ya estaba hecho no se repite."}</p>` : ""}
    ${job.estado === "en curso" ? `<p class="row" style="margin:12px 0 0;gap:10px;align-items:center"><button class="btn danger" id="cgStop" type="button">✕ Cancelar</button><span class="hint">Mientras se crea, no uses la pestaña de Flow del Brave del piloto.</span></p>` : ""}${res}`;
  $("#cgStop")?.addEventListener("click", async () => { try { await api("/api/collage/cancelar", {}); toast("Cancelando…"); } catch (e) { toast(e.message, true); } });
  $("#cgOtro")?.addEventListener("click", () => { cg.plan = null; cg.tema = ""; renderCollage(); });
  if (job.estado === "en curso") cg.timer = setTimeout(async () => { try { collageRun((await api("/api/collage/estado")).job); } catch { collageRun(job); } }, 2500);
}
