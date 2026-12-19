

// ===================== Marketing (TikTok): publicar un video, cuándo subir y banco de hashtags =====================
const mk = { client: null, data: null, vids: [], sel: 0, tone: "pregunta", lang: "es", timer: 0 };
const MK_DAYS = { dom: 0, lun: 1, mar: 2, mie: 3, mié: 3, jue: 4, vie: 5, sab: 6, sáb: 6 };
const MK_DAYN = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MK_CATS = [["formato", "Del formato", "letras, lyrics…"], ["traduccion", "De traducción", "traduccion…"], ["cancion", "Canción o artista", "nombre del artista…"], ["marca", "De tu marca", "TuCanal…"]];
// «21:00», «sáb 12:00» → { day: null | 0-6, h, m }
function mkParseSlot(t) {
  const m = String(t).trim().toLowerCase().match(/^(?:([a-záéí]{3})[a-z]*\.?\s+)?(\d{1,2})(?::(\d{2}))?$/);
  if (!m) return null;
  const day = m[1] ? MK_DAYS[m[1].normalize("NFC")] ?? MK_DAYS[m[1].normalize("NFD").replace(/[̀-ͯ]/g, "")] : null;
  if (m[1] && day == null) return null;
  const h = Number(m[2]), mi = Number(m[3] ?? 0); if (h > 23 || mi > 59) return null;
  return { day: day ?? null, h, m: mi };
}
const mkFmt = (s) => `${s.day != null ? ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"][s.day] + " " : ""}${String(s.h).padStart(2, "0")}:${String(s.m).padStart(2, "0")}`;
// Los próximos 7 días con sus franjas; la primera futura es «el próximo hueco».
function mkWeek(slots) {
  const now = new Date(), parsed = slots.map(mkParseSlot).filter(Boolean), days = []; let next = null;
  for (let i = 0; i < 7; i++) {
    const d = new Date(now); d.setDate(now.getDate() + i);
    const times = parsed.filter((s) => s.day == null || s.day === d.getDay()).map((s) => ({ ...s, at: new Date(d.getFullYear(), d.getMonth(), d.getDate(), s.h, s.m) })).sort((a, b) => a.at - b.at);
    for (const t of times) if (!next && t.at > now) next = { ...t, i };
    days.push({ d, times });
  }
  return { days, next };
}
function mkChipEditor(box, list, ph, onChange, fmt = (x) => x, norm = (x) => x) {
  const draw = () => {
    box.innerHTML = "";
    list.forEach((t, i) => { const c = document.createElement("span"); c.className = "mk-chip"; c.innerHTML = '<span></span><button type="button" aria-label="Quitar">×</button>'; $("span", c).textContent = fmt(t); $("button", c).onclick = () => { list.splice(i, 1); draw(); onChange(); }; box.append(c); });
    const inp = document.createElement("input"); inp.className = "mk-add"; inp.placeholder = ph; inp.autocomplete = "off";
    const add = () => { const vs = inp.value.split(/[,\n]/).map((x) => x.trim()).filter(Boolean).map(norm).filter(Boolean); if (!vs.length) return; for (const v of vs) if (!list.includes(v)) list.push(v); inp.value = ""; draw(); onChange(); box.querySelector("input").focus(); };
    inp.onkeydown = (e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } else if (e.key === "Backspace" && !inp.value && list.length) { list.pop(); draw(); onChange(); box.querySelector("input").focus(); } };
    inp.onblur = add; box.append(inp);
  };
  draw();
}
async function renderMarketing() {
  const v = $("#v-marketing");
  if (!state.clients.length) { v.innerHTML = '<div class="page-h"><div><span class="eyebrow">TikTok</span><h1>Marketing</h1></div></div><p class="hint">Primero crea un cliente en la pestaña Clientes.</p>'; return; }
  if (!state.videos.length) await loadVideos().catch(() => {});
  mk.client = state.clients.includes(mk.client) ? mk.client : (state.clients.includes(state.client) ? state.client : state.clients[0]);
  v.innerHTML = `<div class="page-h"><div><span class="eyebrow">TikTok</span><h1>Marketing</h1><p class="hint" style="margin:6px 0 0;max-width:620px">Elige un video, escribe su pie con hashtags y súbelo en tu mejor franja. Tus horarios y hashtags se guardan solos.</p></div>
      <div class="row" style="gap:12px;align-items:flex-end"><span class="hint" id="mkSaved"></span><label class="field" style="min-width:190px">Cliente o canal<select id="mkClient">${state.clients.map((c) => `<option${c === mk.client ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label></div></div>
    <section class="card2 mk-hero"><div class="wz-card-h"><h3><span class="mk-n">1</span> Publicar un video</h3><span class="hint" id="mkNext"></span></div>
      <div class="mk-vids" id="mkVids"></div>
      <div class="mk-opts"><div><span class="mk-lbl">Idioma del pie</span><div class="mk-seg" id="mkLang"><button data-v="es">Español</button><button data-v="en">Inglés</button></div></div>
        <div><span class="mk-lbl">Enfoque</span><div class="mk-seg" id="mkTone"><button data-v="pregunta">❓ Pregunta</button><button data-v="emocional">💜 Emocional</button><button data-v="directo">⚡ Directo</button><button data-v="curioso">🔎 Curioso</button></div></div>
        <button class="btn primary big" id="mkGen" type="button">✨ Escribir 3 opciones</button></div>
      <div id="mkOut"></div></section>
    <div class="mk-grid">
      <section class="card2"><div class="wz-card-h"><h3><span class="mk-n">2</span> Cuándo subir</h3></div>
        <p class="mk-next" id="mkWeek"></p>
        <span class="mk-lbl">Tus horarios · escribe <code>21:00</code> o <code>sáb 12:00</code> y pulsa Enter</span><div class="mk-chips" id="mkSlots"></div>
        <div class="mk-presets"><span class="hint">Probar:</span><button type="button" data-p="08:00">Mañana 08:00</button><button type="button" data-p="13:00">Mediodía 13:00</button><button type="button" data-p="21:00">Noche 21:00</button><button type="button" data-p="sáb 12:00">Sáb 12:00</button></div>
        <label class="field" style="margin-top:12px">Zona horaria de tu audiencia<input id="mkTz" placeholder="Ej.: Lima (UTC−5)" /></label>
        </section>
      <section class="card2"><div class="wz-card-h"><h3><span class="mk-n">3</span> Banco de hashtags</h3></div>
        <p class="hint" style="margin:0 0 6px">Usa <b>3 a 5</b> por video, mezclados. Evita #fyp y #viral.</p>
        ${MK_CATS.map(([k, label]) => `<span class="mk-lbl">${label}</span><div class="mk-chips" id="mkH-${k}"></div>`).join("")}</section>
    </div>
    <details class="card2 mk-more"><summary>🧱 Qué publicar y cómo medirlo</summary>
      <div class="mk-pillars"><div><b>60 %</b><span>Estribillo traducido, 15–25 s. Usa «🔥 Sugerir los mejores segundos».</span></div><div><b>20 %</b><span>Frase clave sola, 8–12 s. Se comparte mucho.</span></div><div><b>10 %</b><span>Antes y después: sin subtítulos contra con efectos.</span></div><div><b>10 %</b><span>Serie semanal, ej. «Letra del lunes».</span></div></div>
      <ul class="mk-list"><li><b>Ritmo:</b> 1 video al día durante 30 días (mínimo 5 por semana).</li><li><b>Mide:</b> retención a 3 s (&gt; 60 %), visto completo (&gt; 30 %), compartidos y guardados.</li><li><b>Gancho:</b> la primera palabra clave, grande, desde el primer segundo. <b>Final en bucle:</b> que vuelva al inicio.</li><li><b>Música:</b> si publicas audio comercial, pueden silenciarlo. Sube como borrador y añade el sonido desde la biblioteca de TikTok.</li></ul></details>
    <details class="card2 mk-more"><summary>🏷 Canal y tendencias de la semana</summary>
      <label class="field">Nombre del canal<input id="mkChannel" placeholder="LetraViva" /></label>
      <p class="hint" style="margin:0 0 10px">Ideas: <b>letras.club · LetraViva · VersoFlash · LyricaLab · TuLetra</b>. Corto, sin marcas ni artistas, y libre en TikTok, Instagram y YouTube.</p>
      <p class="hint" style="margin:0 0 10px">Cada lunes, 5 minutos: abre <a href="https://ads.tiktok.com/business/creativecenter" target="_blank" rel="noopener">TikTok Creative Center</a>, mira lo que sube en tu país y anota 2 o 3 cosas.</p>
      <label class="field">Notas de esta semana<textarea id="mkNotes" rows="3" placeholder="Canciones y hashtags que suben…"></textarea></label></details>`;
  const D = () => mk.data;
  const save = () => { clearTimeout(mk.timer); $("#mkSaved").textContent = "Guardando…"; mk.timer = setTimeout(async () => {
    try { await api("/api/marketing", { client: mk.client, slots: D().slots, timezone: $("#mkTz").value, channel: $("#mkChannel").value, notes: $("#mkNotes").value, hashtags: D().hashtags });
      if ($("#mkSaved")) { $("#mkSaved").textContent = "Guardado ✓"; setTimeout(() => $("#mkSaved") && ($("#mkSaved").textContent = ""), 2000); } } catch (e) { toast(e.message, true); } }, 500); };
  const drawWeek = () => {
    const { days, next } = mkWeek(D().slots);
    $("#mkNext").innerHTML = next ? `Próximo hueco: <b>${next.i === 0 ? "hoy" : next.i === 1 ? "mañana" : MK_DAYN[next.at.getDay()]} ${mkFmt({ h: next.h, m: next.m })}</b>` : "";
    const cuando = (d, i) => (i === 0 ? "hoy" : i === 1 ? "mañana" : MK_DAYN[d.getDay()]);
    const prox = days.flatMap(({ d, times }, i) => times.filter((t) => t.at > new Date()).map((t) => `${cuando(d, i)} ${mkFmt({ h: t.h, m: t.m })}`)).slice(0, 6);
    $("#mkWeek").innerHTML = prox.length ? `<span>Próximos huecos:</span> ${prox.join(" · ")}` : "Añade al menos una franja para ver tus próximos huecos.";
  };
  const normSlot = (x) => { const s = mkParseSlot(x); if (!s) { toast(`«${x}» no es una franja válida. Usa 21:00 o sáb 12:00.`, true); return ""; } return mkFmt(s); };
  const normTag = (x) => x.replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "");
  const drawVids = () => {
    const box = $("#mkVids"); box.innerHTML = "";
    if (!mk.vids.length) { box.innerHTML = '<p class="hint" style="margin:0">Este cliente aún no tiene videos. Crea uno en Videoclip o en Reel y vuelve aquí.</p>'; return; }
    mk.sel = Math.min(mk.sel, mk.vids.length - 1);
    mk.vids.forEach((x, i) => { const b = document.createElement("button"); b.type = "button"; b.className = "mk-vid" + (i === mk.sel ? " on" : "");
      b.innerHTML = '<img loading="lazy" alt=""><span></span>'; $("img", b).src = posterUrl(x); $("span", b).textContent = x.name; b.onclick = () => { mk.sel = i; $$(".mk-vid", box).forEach((y, j) => y.classList.toggle("on", j === i)); $("#mkOut").innerHTML = ""; }; box.append(b); });
  };
  const load = async () => {
    const d = await api("/api/marketing?client=" + enc(mk.client)); mk.data = d;
    d.slots = d.slots ?? []; d.hashtags = Object.fromEntries(MK_CATS.map(([k]) => [k, (d.hashtags?.[k] ?? []).map((t) => t.replace(/^#/, ""))]));
    $("#mkTz").value = d.timezone ?? ""; $("#mkChannel").value = d.channel ?? ""; $("#mkNotes").value = d.notes ?? "";
    mkChipEditor($("#mkSlots"), d.slots, "+ franja", () => { drawWeek(); save(); }, (x) => x, normSlot);
    for (const [k, , ph] of MK_CATS) mkChipEditor($("#mkH-" + k), d.hashtags[k], "+ " + ph, save, (x) => "#" + x, normTag);
    mk.vids = state.videos.filter((x) => x.client === mk.client); mk.sel = 0; drawVids(); drawWeek(); $("#mkOut").innerHTML = "";
  };
  $("#mkClient").onchange = () => { mk.client = $("#mkClient").value; load().catch((e) => toast(e.message, true)); };
  for (const id of ["mkTz", "mkChannel", "mkNotes"]) $("#" + id).oninput = () => save();
  $$(".mk-presets button").forEach((b) => (b.onclick = () => { const s = b.dataset.p; if (!D().slots.includes(s)) { D().slots.push(s); mkChipEditor($("#mkSlots"), D().slots, "+ franja", () => { drawWeek(); save(); }, (x) => x, normSlot); drawWeek(); save(); } }));
  const seg = (id, key) => { const box = $("#" + id); const sync = () => $$("button", box).forEach((b) => b.classList.toggle("on", b.dataset.v === mk[key])); $$("button", box).forEach((b) => (b.onclick = () => { mk[key] = b.dataset.v; sync(); })); sync(); };
  seg("mkLang", "lang"); seg("mkTone", "tone");
  const card = (o, i) => {
    const el = document.createElement("div"); el.className = "mk-opt";
    const on = new Set(o.hashtags);
    el.innerHTML = `<div class="mk-opt-h"><b>Opción ${i + 1}</b><span class="hint" data-k="n"></span></div><textarea rows="2" spellcheck="false"></textarea><div class="mk-tags"></div><div class="row" style="gap:8px;margin-top:10px"><button class="btn primary" data-k="all" type="button">Copiar todo</button><button class="btn" data-k="cap" type="button">Solo el pie</button><button class="btn" data-k="tags" type="button">Solo hashtags</button></div>`;
    const ta = $("textarea", el); ta.value = o.caption;
    const full = () => `${ta.value.trim()} ${[...on].join(" ")}`.trim();
    const upd = () => { $('[data-k="n"]', el).textContent = `${ta.value.trim().length} caracteres del pie · ${on.size} hashtags`; };
    const tags = $(".mk-tags", el);
    const all = [...new Set([...o.hashtags, ...Object.values(mk.bank ?? {}).flat()])];
    for (const t of all) { const b = document.createElement("button"); b.type = "button"; b.textContent = t; b.className = on.has(t) ? "on" : ""; b.onclick = () => { on.has(t) ? on.delete(t) : on.add(t); b.classList.toggle("on", on.has(t)); upd(); }; tags.append(b); }
    const copy = async (txt) => { try { await navigator.clipboard.writeText(txt); toast("Copiado"); } catch { toast("No pude copiar: selecciónalo a mano.", true); } };
    $('[data-k="all"]', el).onclick = () => copy(full()); $('[data-k="cap"]', el).onclick = () => copy(ta.value.trim()); $('[data-k="tags"]', el).onclick = () => copy([...on].join(" "));
    ta.oninput = upd; upd(); return el;
  };
  $("#mkGen").onclick = async () => {
    const vid = mk.vids[mk.sel]; if (!vid) return toast("Este cliente aún no tiene videos.", true);
    const btn = $("#mkGen"); btn.disabled = true; btn.textContent = "Escribiendo…"; $("#mkOut").innerHTML = '<p class="hint">Pensando en 3 opciones…</p>';
    try {
      await api("/api/marketing", { client: mk.client, slots: D().slots, timezone: $("#mkTz").value, channel: $("#mkChannel").value, notes: $("#mkNotes").value, hashtags: D().hashtags });
      const r = await api("/api/marketing/caption", { client: mk.client, title: vid.name, detail: vid.track?.title ? `${vid.track.artist ?? ""} ${vid.track.title}` : vid.styleName ?? "", artists: vid.track?.artist ?? "", language: mk.lang, tone: mk.tone, count: 3, model: state.ai?.text });
      mk.bank = r.bank; const out = $("#mkOut"); out.innerHTML = '<div class="mk-opts-grid"></div>';
      r.options.forEach((o, i) => $(".mk-opts-grid", out).append(card(o, i)));
    } catch (e) { $("#mkOut").innerHTML = ""; toast(e.message, true); }
    btn.disabled = false; btn.textContent = "✨ Escribir 3 opciones";
  };
  await load().catch((e) => toast(e.message, true));
}
