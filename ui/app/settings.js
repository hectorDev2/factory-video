
async function renderEstado() {
  const v = $("#v-estado");
  v.innerHTML = `<div class="page-h"><div><span class="eyebrow">Diagnóstico</span><h1>Estado</h1></div><button class="btn" id="stTests" type="button">▶ Correr pruebas</button></div><p class="hint">Cargando…</p>`;
  let d; try { d = await api("/api/estado"); } catch (e) { v.innerHTML += `<p class="hint">${esc(e.message)}</p>`; return; }
  const ago = (t) => { if (!t) return "—"; const m = Math.round((Date.now() - t) / 60000); return m < 90 ? `hace ${m} min` : m < 2880 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} d`; };
  const dot = (ok) => `<i class="${ok ? "dot-ok" : "dot-bad"}"></i>`;
  const tools = Object.entries(d.herramientas ?? {}).map(([k, t]) => `<div class="tool-line">${dot(t.ok)}<b>${esc(k)}</b><span class="hint">${t.ok ? esc(t.version ?? "instalado") : esc(t.fix ?? "falta")}</span></div>`).join("");
  const svc = [
    ["InsForge (base de datos)", d.sync?.active, d.sync?.project?.name ?? (d.sync?.linked ? "apagado" : "sin vincular")],
    ["TikTok", d.tiktok?.linked ?? d.tiktok?.connected, d.tiktok?.user?.name ?? ""],
  ].map(([n, ok, x]) => `<div class="tool-line">${dot(ok)}<b>${n}</b><span class="hint">${esc(x ?? "")}</span></div>`).join("");
  const ia = Object.entries(d.ia.porProveedor).map(([k, o]) => `<div class="tool-line"><b>${esc(k)}</b><span class="hint">${o.llamadas} llamadas · ${o.fallos} fallos${o.usd ? ` · ≈$${o.usd.toFixed(2)}` : ""}</span></div>`).join("");
  const est = { usada: "dot-ok", "sin medir": "dot-ok", "sin usar": "dot-bad", falla: "dot-bad", falta: "dot-bad" };
  const grupo = (rol, titulo) => `<section class="card2"><div class="wz-card-h"><h3>${titulo}</h3></div>${d.funciones.filter((f) => f.rol === rol).map((f) =>
    `<div class="tool-line"><i class="${est[f.estado] ?? "dot-bad"}"></i><b>${esc(f.nombre)}</b><span class="hint">${esc(f.estado)}${f.usos ? ` · ${f.usos} salidas` : ""}${f.fallos ? ` · ${f.fallos} fallos` : ""}${f.ultimo ? ` · ${ago(f.ultimo)}` : ""}${f.nota ? ` · ${esc(f.nota)}` : ""}</span></div>`).join("")}</section>`;
  const r = d.resumen;
  v.innerHTML = `<div class="page-h"><div><span class="eyebrow">Diagnóstico</span><h1>Estado</h1></div><button class="btn" id="stTests" type="button">▶ Correr pruebas</button></div>
    <p class="hint">${d.videos.total} videos en output · ${d.videos.peliculas} en films · ${d.tests.archivos} archivos de pruebas · ${r.sinUsar} funciones sin usar · ${r.fallan} con fallos · IA hoy: ${d.ia.hoy} llamadas</p>
    <div id="stTestOut"></div>
    <div class="set-grid">
      ${grupo("clave", "Funcionalidades clave")}${grupo("util", "Útiles")}${grupo("curiosidad", "Casi inútiles / curiosidades")}
      <section class="card2"><div class="wz-card-h"><h3>Herramientas y servicios</h3></div>${tools}${svc}</section>
      <section class="card2"><div class="wz-card-h"><h3>Uso de IA (${d.ia.total} llamadas)</h3></div>${ia || '<p class="hint">Sin datos.</p>'}</section>
      <section class="card2"><div class="wz-card-h"><h3>Trabajos por tipo</h3></div>${Object.entries(d.runs).map(([k, o]) => `<div class="tool-line"><b>${esc(k)}</b><span class="hint">${o.listo} listos · ${o.fallo} fallidos · ${o.pendiente} pendientes · ${ago(o.last)}</span></div>`).join("")}</section>
    </div>`;
  $("#stTests").onclick = async (e) => {
    const b = e.currentTarget; b.disabled = true; b.textContent = "Corriendo…";
    try {
      const t = await api("/api/estado/tests", {});
      $("#stTestOut").innerHTML = `<div class="card2"><b>${t.ok ? "✅" : "⚠️"} ${t.pasan} pasan · ${t.fallan} fallan · ${t.saltadas} saltadas</b>${t.fallos.map((x) => `<div class="hint">✗ ${esc(x)}</div>`).join("")}</div>`;
    } catch (err) { toast(err.message, true); }
    b.disabled = false; b.textContent = "▶ Correr pruebas";
  };
}

async function renderAjustes() {
  const v = $("#v-ajustes");
  const t = state.tools ?? {};
  const line = (label, k, desc) => `<div class="tool-line"><i class="${t[k]?.ok ? "dot-ok" : "dot-bad"}"></i><b>${label}</b><span class="hint">${desc}</span>${t[k]?.ok ? `<code>${esc(t[k].version ?? "instalado")}</code>` : `<code>${esc(t[k]?.fix ?? "—")}</code>`}</div>`;
  v.innerHTML = `<div class="page-h"><div><span class="eyebrow">Preferencias</span><h1>Ajustes</h1></div></div>
    <div class="set-grid">
      <section class="card2"><div class="wz-card-h"><h3>Inteligencia artificial</h3></div>
        <p class="hint" style="margin:0 0 12px">La IA que corrige y traduce los subtítulos y decide la música. Cada una usa tu sesión en su propia herramienta; no hace falta una clave de API (salvo Gemini sin sesión).</p>
        <label class="field">IA por defecto<select id="aiText">${aiOptionsHtml(state.ai?.text)}</select></label>
        <label class="field" style="margin-top:12px">Quién construye los trabajos pesados<select id="aiWorker"><option value="codex"${state.ai?.worker === "codex" ? " selected" : ""}>Codex (ChatGPT) construye · Claude dirige y revisa</option><option value="claude"${state.ai?.worker === "claude" ? " selected" : ""}>Claude hace todo</option></select></label>
        <p class="hint" style="margin:6px 0 0">Aplica a «Video con IA» y «Película por guion». Claude escribe la dirección y revisa unos fotogramas al final (llamadas cortas); Codex escribe el código y renderiza, que es lo que más gasta.</p>
        <label class="check" style="margin-top:12px"><input type="checkbox" id="aiCodexOwn"${state.ai?.codexHome ? " checked" : ""} /> Usar otra cuenta de Codex solo para la fábrica</label>
        <div id="aiCodexHint" class="hint" style="margin:6px 0 0"></div>
        <div class="row" style="margin:10px 0 0"><button class="btn" id="aiTest" type="button">Probar esta IA</button><span class="hint" id="aiTestOut"></span></div>
        <div class="ailist" id="aiList"></div>
        <label class="field" style="margin-top:14px">Clave de Gemini <small>(opcional: si no tienes sesión de Google en la herramienta)</small>
          <span class="gs-seed"><input id="aiKey" type="password" placeholder="${state.ai?.providers?.find((p) => p.id === "gemini")?.keySet ? "••••••••  (guardada)" : "AIza…"}" autocomplete="off" style="flex:1" /><button class="btn" id="aiKeySave" type="button">Guardar</button><button class="btn" id="aiKeyDel" type="button">Quitar</button></span></label>
        <label class="field" style="margin-top:14px">Clave de Junie <small>(token de junie.jetbrains.com/cli; se guarda solo en tu equipo)</small>
          <span class="gs-seed"><input id="jnKey" type="password" placeholder="${state.ai?.providers?.find((p) => p.id === "junie")?.keySet ? "••••••••  (guardada)" : "perm-…"}" autocomplete="off" style="flex:1" /><button class="btn" id="jnKeySave" type="button">Guardar</button><button class="btn" id="jnKeyDel" type="button">Quitar</button></span></label>
        <p class="hint" style="margin:10px 0 0">«Video con IA» necesita una IA que escriba archivos y ejecute comandos: <b>Claude Code</b> (recomendada) o <b>ChatGPT (Codex)</b> (experimental). Gemini solo responde preguntas cortas por ahora.</p></section>
      <section class="card2"><div class="wz-card-h"><h3>Voz de las películas</h3><span class="hint" id="vzNote"></span></div>
        <p class="hint" style="margin:0 0 12px">Quién locuta la narración. <b>edge-tts</b> usa las voces en línea de Microsoft (lo de siempre). <b>VoiceStudio</b> es una app local y gratis (puerto 3900): sin internet y con voces que puedes elegir o clonar con permiso de su dueño. Revisa la licencia del modelo que uses en VoiceStudio si vas a publicar para clientes.</p>
        <label class="field">Proveedor<select id="vzProv"><option value="edge">edge-tts (Microsoft, en línea)</option><option value="voicestudio">VoiceStudio (local, no comercial)</option><option value="supertonic">Supertonic 3 (local, ligero, comercial)</option><option value="pockettts">PocketTTS · lola (local, comercial con crédito)</option></select></label>
        <div id="vzVs" hidden>
          <label class="field" style="margin-top:10px">Dirección<input id="vzUrl" placeholder="http://127.0.0.1:3900" /></label>
          <label class="field" style="margin-top:10px">Voz<select id="vzVoz"><option value="">La predeterminada</option></select></label>
          <label class="field" style="margin-top:10px">Idioma<input id="vzLang" placeholder="es" style="max-width:90px" /></label>
        </div>
        <div class="row" style="margin:12px 0 0"><button class="btn primary" id="vzSave" type="button">Guardar</button><button class="btn" id="vzTest" type="button">▶ Probar la voz</button><span class="hint" id="vzOut"></span></div>
      </section>
      <section class="card2"><div class="wz-card-h"><h3>Fichas en InsForge</h3><span class="hint" id="syNote"></span></div>
        <p class="hint" style="margin:0 0 12px">Cada video terminado sube su <b>ficha</b> (nombre, tipo, canción, estilo, duración, control de calidad, licencia de la voz) a la tabla privada <code>videos</code> de tu proyecto InsForge, y cada trabajo, el uso de IA y el catálogo de música suben su resumen. <b>No se suben</b> los archivos de video, ni el guion, ni la letra, ni claves.</p>
        <label class="check"><input type="checkbox" id="syOn" /> Subir la ficha de cada video al terminarlo</label>
        <div class="row" style="margin:12px 0 0"><button class="btn" id="syRun" type="button">Subir todo lo que ya tengo (fichas, trabajos, música y uso de IA)</button><span class="hint" id="syOut"></span></div>
      </section>
      <section class="card2"><div class="wz-card-h"><h3>Presupuesto de IA</h3><span class="hint" id="bgNote"></span></div>
        <p class="hint" style="margin:0 0 12px">Topes por día para no gastar de más. Antes de cada llamada la fábrica mira el tope y, si ya se alcanzó, no la lanza y te lo dice. <b>0 = sin tope.</b> Los USD son el «precio de API equivalente» que informa Claude: una medida relativa, no lo que cobra tu plan.</p>
        <div id="bgRows"></div>
        <div class="row" style="margin:12px 0 0"><button class="btn primary" id="bgSave" type="button">Guardar topes</button><button class="btn" id="bgDef" type="button">Valores por defecto</button><span class="hint" id="bgOut"></span></div>
      </section>
      <section class="card2"><div class="wz-card-h"><h3>Herramientas</h3></div>
        ${line("Claude Code", "claude", "compone los videos y la música")}${line("ffmpeg", "ffmpeg", "corta audio y video")}${line("whisper", "whisper", "transcribe la letra")}${line("yt-dlp", "ytdlp", "descarga de enlaces")}
        <div class="tool-line"><i class="${state.sfx?.earshot ? "dot-ok" : "dot-bad"}"></i><b>Earshot</b><span class="hint">efectos de sonido generados</span><code>${state.sfx?.earshot ? "instalado" : "uv tool install earshot"}</code></div>
        <p class="hint" style="margin-top:10px">La factory no instala nada por su cuenta: si falta algo, copia el comando y ejecútalo tú.</p></section>
      <section class="card2"><div class="wz-card-h"><h3>Valores por defecto</h3></div>
        <label class="field">IA que compone «Video con IA»<select id="setModel">${agentOptionsHtml(localGet("factory.model"))}</select></label>
        <label class="field" style="margin-top:12px">Calidad de render<select id="setQ"><option value="draft">Borrador (rápido)</option><option value="looks">Normal</option><option value="delivery">Final (máxima)</option></select></label>
        <label class="check"><input type="checkbox" id="setSfx" /> Efectos de sonido en las transiciones</label>
        <p class="hint" style="margin-top:12px">Se guardan en este navegador.</p></section>
      <section class="card2"><div class="wz-card-h"><h3>Carpetas</h3></div>
        <div class="tool-line"><b>media/</b><span class="hint">imágenes y videos de cada cliente</span></div><div class="tool-line"><b>music/</b><span class="hint">biblioteca de canciones</span></div>
        <div class="tool-line"><b>projects/</b><span class="hint">proyectos HyperFrames, editables</span></div><div class="tool-line"><b>output/</b><span class="hint">videos terminados</span></div></section>
      <section class="card2"><div class="wz-card-h"><h3>Música y derechos</h3></div><p class="hint">Una canción comercial dentro de un video que subes no está cubierta por la biblioteca de música de Instagram. Las pistas descargadas son solo experimentales; usa música propia, generada con código o con licencia.</p></section>
    </div>`;
  const aiList = $("#aiList");
  for (const p of state.ai?.providers ?? []) {
    const d = document.createElement("div"); d.className = "ai-row";
    d.innerHTML = `<i class="${p.ready ? "dot-ok" : p.installed ? "dot-warn" : "dot-bad"}"></i><b></b><span class="hint"></span>`;
    $("b", d).textContent = p.label; $(".hint", d).textContent = p.ready ? `${p.short}: listo` : p.note;
    aiList.append(d);
  }
  const codexHint = () => {
    const own = $("#aiCodexOwn").checked, cx = (state.ai?.providers ?? []).find((p) => p.id === "codex"), cmd = `CODEX_HOME=${state.ai?.codexHomeDefault ?? "~/.factory-codex"} codex login`;
    $("#aiCodexHint").innerHTML = own ? `${cx?.ready ? "✅ Hay una sesión de Codex para la fábrica." : "⚠ Aún no hay sesión en esa cuenta."} Para entrar con otra cuenta, escribe en la barra de este chat de Claude Code (o en una terminal): <code></code> Se abre el navegador, inicias sesión con la cuenta que quieras y listo. Tu Codex normal no se toca.` : "Se usa la misma sesión de Codex que tienes en tu terminal.";
    if (own) $("#aiCodexHint code").textContent = cmd;
  };
  $("#aiWorker").onchange = async () => { try { const r = await api("/api/ai/config", { worker: $("#aiWorker").value }); state.ai = r.ai; toast($("#aiWorker").value === "codex" ? "Codex construye; Claude dirige y revisa" : "Claude hace todo"); } catch (e) { toast(e.message, true); } };
  $("#aiCodexOwn").onchange = async () => { try { const r = await api("/api/ai/config", { codexAccount: $("#aiCodexOwn").checked ? "factory" : "default" }); state.ai = r.ai; codexHint(); } catch (e) { toast(e.message, true); } };
  codexHint();
  $("#aiText").onchange = async () => { try { const r = await api("/api/ai/config", { text: $("#aiText").value }); state.ai = r.ai; toast("IA por defecto guardada"); } catch (e) { toast(e.message, true); } };
  const drawVoz = (d) => {
    const c = d.config; $("#vzProv").value = c.proveedor; $("#vzUrl").value = c.url; $("#vzLang").value = c.idioma;
    $("#vzVs").hidden = c.proveedor !== "voicestudio";
    const sel = $("#vzVoz"); sel.innerHTML = '<option value="">La predeterminada</option>';
    for (const v of d.estado?.voces ?? []) { const o = document.createElement("option"); o.value = v.id; o.textContent = v.nombre; sel.append(o); }
    sel.value = c.voz;
    $("#vzNote").textContent = c.proveedor === "edge" ? "Usando edge-tts" : d.estado?.ok ? `✅ ${({ supertonic: "Supertonic", pockettts: "PocketTTS" })[c.proveedor] ?? "VoiceStudio"} listo (${d.estado.voces.length} voces)` : "⚠ " + (d.estado?.error ?? "");
  };
  const vzBody = () => ({ proveedor: $("#vzProv").value, url: $("#vzUrl").value, voz: $("#vzVoz").value, idioma: $("#vzLang").value });
  try { drawVoz(await api("/api/voz/status")); } catch (e) { $("#vzNote").textContent = e.message; }
  $("#vzProv").onchange = () => ($("#vzVs").hidden = $("#vzProv").value !== "voicestudio");
  $("#vzSave").onclick = async () => { try { drawVoz(await api("/api/voz/config", vzBody())); $("#vzOut").textContent = "✓ Guardado"; setTimeout(() => ($("#vzOut").textContent = ""), 2500); } catch (e) { toast(e.message, true); } };
  $("#vzTest").onclick = async () => {
    const b = $("#vzTest"); b.disabled = true; $("#vzOut").textContent = "Generando…";
    try {
      await api("/api/voz/config", vzBody());
      const r = await api("/api/voz/test", { voz: $("#vzVoz").value });
      $("#vzOut").textContent = `✓ ${(r.ms / 1000).toFixed(1)} s · ${r.palabras} palabras con tiempo${r.aviso ? " (" + r.aviso + ")" : ""}`;
      new Audio("data:audio/mpeg;base64," + r.audio).play().catch(() => {});
    } catch (e) { $("#vzOut").textContent = "✕ " + e.message; }
    b.disabled = false;
  };
  const drawSync = (d) => { $("#syOn").checked = d.enabled; $("#syOn").disabled = !d.linked; $("#syRun").disabled = !d.active; $("#syNote").textContent = !d.linked ? "⚠ No vinculado: ejecuta npx @insforge/cli link" : d.enabled ? `✅ Activo${d.project?.name ? " · " + d.project.name : ""}` : "Desactivado"; };
  try { drawSync(await api("/api/sync/status")); } catch (e) { $("#syNote").textContent = e.message; }
  $("#syOn").onchange = async () => { try { drawSync(await api("/api/sync/config", { enabled: $("#syOn").checked })); } catch (e) { toast(e.message, true); } };
  $("#syRun").onclick = async () => { const b = $("#syRun"); b.disabled = true; $("#syOut").textContent = "Subiendo…"; try { const r = await api("/api/sync/run", {}); const rs = `${r.subidos} fichas · ${r.trabajos} trabajos · ${r.musica} canciones · ${r.uso} usos de IA`; $("#syOut").textContent = r.fallos.length ? `✓ ${rs}; falló: ${r.fallos[0]}` : `✓ ${rs}`; } catch (e) { $("#syOut").textContent = "✕ " + e.message; } b.disabled = false; };
  const drawBudget = (b) => {
    const rows = $("#bgRows"); rows.innerHTML = "";
    for (const f of b.filas.concat([{ clave: "largasPorTrabajo", etiqueta: b.etiquetas.largasPorTrabajo, usado: b.trabajoMasUsado?.sesiones ?? 0, tope: b.limites.largasPorTrabajo, pct: b.limites.largasPorTrabajo > 0 ? Math.min(100, Math.round(((b.trabajoMasUsado?.sesiones ?? 0) / b.limites.largasPorTrabajo) * 100)) : null }])) {
      const r = document.createElement("div"); r.style.cssText = "display:grid;grid-template-columns:1fr 92px;gap:10px;align-items:center;margin:0 0 10px";
      const warn = f.pct != null && f.pct >= 100 ? "var(--err, #ef4444)" : f.pct != null && f.pct >= 80 ? "#f59e0b" : "var(--accent, #8b5cf6)";
      r.innerHTML = `<div><div style="display:flex;justify-content:space-between;font-size:13px"><span></span><b></b></div><div style="height:7px;border-radius:5px;background:rgba(255,255,255,.08);margin-top:5px;overflow:hidden"><i style="display:block;height:100%;width:${f.pct ?? 0}%;background:${warn}"></i></div></div><input type="number" min="0" step="any" data-k="${f.clave}" style="width:92px" />`;
      $("span", r).textContent = f.etiqueta; $("b", r).textContent = f.tope > 0 ? `${f.usado} / ${f.tope}` : `${f.usado} · sin tope`;
      $("input", r).value = f.tope; rows.append(r);
    }
    $("#bgNote").textContent = b.avisos.length ? "⚠ " + b.avisos.join(" · ") : "Hoy, dentro de los topes";
  };
  try { drawBudget(await api("/api/budget")); } catch (e) { $("#bgRows").innerHTML = '<p class="hint"></p>'; $("#bgRows p").textContent = e.message; }
  const saveBudget = async (vals) => { try { const r = await api("/api/ai/config", { limites: vals }); drawBudget(r.budget); $("#bgOut").textContent = "✓ Guardado"; setTimeout(() => ($("#bgOut").textContent = ""), 2500); } catch (e) { toast(e.message, true); } };
  $("#bgSave").onclick = () => { const v = {}; $$("#bgRows input").forEach((i) => (v[i.dataset.k] = Number(i.value) || 0)); saveBudget(v); };
  $("#bgDef").onclick = async () => { const b = await api("/api/budget"); saveBudget(b.porDefecto); };
  $("#aiTest").onclick = async () => {
    const out = $("#aiTestOut"), btn = $("#aiTest"); btn.disabled = true; out.textContent = "Probando…";
    try { const r = await api("/api/ai/test", { spec: $("#aiText").value }); out.textContent = r.ok ? `✓ Responde bien (${(r.ms / 1000).toFixed(1)} s)` : `✕ ${r.error}`; out.style.color = r.ok ? "var(--ok)" : "var(--warn)"; } catch (e) { out.textContent = `✕ ${e.message}`; }
    btn.disabled = false;
  };
  const saveKey = async (v) => { try { const r = await api("/api/ai/config", { geminiKey: v }); state.ai = r.ai; $("#aiKey").value = ""; $("#aiKey").placeholder = v ? "••••••••  (guardada)" : "AIza…"; toast(v ? "Clave de Gemini guardada" : "Clave de Gemini quitada"); } catch (e) { toast(e.message, true); } };
  $("#aiKeySave").onclick = () => { const v = $("#aiKey").value.trim(); if (!v) return toast("Pega la clave primero.", true); saveKey(v); };
  $("#aiKeyDel").onclick = () => saveKey("");
  const saveJn = async (v) => { try { const r = await api("/api/ai/config", { junieKey: v }); state.ai = r.ai; $("#jnKey").value = ""; $("#jnKey").placeholder = v ? "••••••••  (guardada)" : "perm-…"; toast(v ? "Clave de Junie guardada" : "Clave de Junie quitada"); } catch (e) { toast(e.message, true); } };
  $("#jnKeySave").onclick = () => { const v = $("#jnKey").value.trim(); if (!v) return toast("Pega la clave primero.", true); saveJn(v); };
  $("#jnKeyDel").onclick = () => saveJn("");
  $("#setModel").onchange = () => localSet("factory.model", $("#setModel").value);
  $("#setQ").value = localGet("factory.quality") ?? "looks"; $("#setQ").onchange = () => localSet("factory.quality", $("#setQ").value);
  $("#setSfx").checked = localGet("factory.sfx") !== "0"; $("#setSfx").onchange = () => localSet("factory.sfx", $("#setSfx").checked ? "1" : "0");
}
