// Parte el guion en escenas respetando su estructura (no «una línea = una escena»):
//  1) si trae encabezados «Escena N», «## Escena N», «Clip N»…, cada encabezado abre una escena y su texto llega hasta el siguiente;
//  2) si no, cada párrafo (separado por línea en blanco) es una escena; 3) y solo si es un bloque de líneas sueltas, cada línea.
// Se descarta la charla de despedida («Si te sirve, puedo preparar…») y, si la numeración vuelve a empezar (varios guiones pegados), se usa el primero.
function flowSplitEscenas(script) {
  const cola = /^\s*(?:[-*_]{3,}\s*$|si te sirve|¿?quieres que|puedo preparar|te puedo|espero que|av[ií]same|dime si|¿?te gustar[ií]a)/i;
  const cab = /^\s*(?:#{1,6}\s*)?(?:\*\*)?\s*(?:escena|scene|clip)\s*0*(\d+)\b/i;
  const lines = String(script).split("\n");
  const heads = []; lines.forEach((l, i) => { const m = cab.exec(l); if (m) heads.push({ i, n: Number(m[1]) }); });
  let aviso = "";
  if (heads.length >= 2) {
    // varios guiones pegados: la numeración vuelve a 1 (o baja) → me quedo con el primero
    let cut = heads.length;
    for (let k = 1; k < heads.length; k++) if (heads[k].n <= heads[k - 1].n) { cut = k; break; }
    if (cut < heads.length) aviso = `Detecté ${heads.filter((h, k) => k === 0 || h.n <= heads[k - 1].n).length} guiones en el texto; usé el primero (${cut} escenas). Pega solo el que quieras para cambiarlo.`;
    const usar = heads.slice(0, cut);
    const out = usar.map((h, k) => {
      const fin = k + 1 < usar.length ? usar[k + 1].i : (heads[cut]?.i ?? lines.length);
      const cuerpo = [];
      for (const l of lines.slice(h.i, fin)) { if (cuerpo.length && cola.test(l)) break; if (l.trim()) cuerpo.push(l.trim().replace(/^#{1,6}\s*/, "").replace(/\*\*/g, "")); }
      return cuerpo.join(" ").slice(0, 1600);
    });
    return { escenas: out, aviso };
  }
  const util = []; for (const l of lines) { if (util.length && cola.test(l)) break; util.push(l); }
  const parrafos = util.join("\n").split(/\n\s*\n/).map((p) => p.split("\n").map((x) => x.trim()).filter(Boolean).join(" ")).filter(Boolean);
  if (parrafos.length >= 2) return { escenas: parrafos.map((p) => p.slice(0, 1600)), aviso };
  return { escenas: util.map((x) => x.trim()).filter(Boolean), aviso };
}
/** Junta trozos consecutivos del guion en `n` escenas de tamaño parecido (por cantidad de texto). */
/** Lo que dice el narrador en una escena: el texto tras «Narración:» (hasta «Imagen:»/«Movimiento:»…); si no hay etiquetas, el texto sin el encabezado «Escena N (tiempo)». */
function flowNarracion(txt) {
  const t = String(txt ?? "").replace(/\s+/g, " ").trim();
  const m = /narraci[oó]n\s*:\s*(.+?)(?=\s(?:imagen|movimiento|animaci[oó]n|prompt|c[aá]mara(?: y animaci[oó]n)?|sonido|m[uú]sica|lugar(?: y luz)?|luz|personajes(?: y vestimenta)?|vestimenta|vestuario|plano|estilo|termina en|transici[oó]n)\s*:|$)/i.exec(t);
  return (m ? m[1] : t.replace(/^(?:escena|scene|clip)\s*\d+\s*(?:\([^)]*\))?\s*[:.\-–—]*\s*/i, "")).trim();
}
function flowAgrupar(trozos, n) {
  if (!(n >= 1) || trozos.length <= n) return trozos;
  const total = trozos.reduce((m, x) => m + x.length, 0), out = []; let acc = [], cum = 0;
  trozos.forEach((t, i) => {
    acc.push(t); cum += t.length;
    const quedan = trozos.length - i - 1, faltan = n - out.length - 1;
    if (out.length < n - 1 && (cum >= (total * (out.length + 1)) / n || quedan === faltan)) { out.push(acc.join(" ")); acc = []; }
  });
  if (acc.length) out.push(acc.join(" "));
  return out;
}
/** Cuántas escenas debe tener el video: la duración (la que fijaste tú, o la detectada del guion) entre lo que dura cada clip. */
function flowEscenasEsperadas() {
  const sec = $("#flowSec"), clip = Number($("#flowClip")?.value) || 8;
  if (sec?.dataset.manual === "1" && Number(sec.value) > 0) return Math.ceil(Number(sec.value) / clip);
  const d = flowDetectar($("#guScript").value);
  return d ? Math.ceil(d.total / d.clip) : 0;
}
function flowBuildScenes(override) {
  const box = $("#flowScenes"); if (!box) return;
  let lines = override;
  if (!Array.isArray(lines)) { const r = flowSplitEscenas($("#guScript").value); lines = r.escenas; const esp = flowEscenasEsperadas(); if (esp > 0 && lines.length > esp) { const antes = lines.length; lines = flowAgrupar(lines, esp); r.aviso = `El guion tenía ${antes} líneas o bloques; por la duración (${esp} clips de ${Number($("#flowClip")?.value) || 8} s) lo agrupé en ${esp} escenas.`; } const sm = $("#flowSummary"); if (sm) sm.textContent = r.aviso || (lines.length > 1 ? `${lines.length} escenas detectadas en el guion.` : ""); }
  const scenes = lines.length ? lines : [""];
  const previous = $$("#flowScenes [data-scene]").map((card) => ({ imgp: $(".flow-imgp", card).value, anip: $(".flow-anip", card).value, meta: $(".flow-meta", card).textContent, image: $(".flow-image", card).files[0], video: $(".flow-video", card).files[0] }));
  box.innerHTML = "";
  scenes.forEach((line, i) => {
    const card = document.createElement("section"); card.className = "gu-idea"; card.dataset.scene = String(i + 1);
    card.innerHTML = `<b>Escena ${String(i + 1).padStart(2, "0")}</b><p class="c"></p><small class="hint flow-meta"></small><label class="field">① Prompt de IMAGEN (pégalo en Flow → generar imagen)<textarea class="flow-imgp" rows="4" placeholder="Pulsa «Generar prompts» arriba, o escríbelo tú"></textarea></label><button class="btn flow-copy" type="button" data-k="img">Copiar imagen</button><label class="field">② Prompt de ANIMACIÓN (Flow → imagen a video, con esa imagen como primer fotograma)<textarea class="flow-anip" rows="3"></textarea></label><button class="btn flow-copy" type="button" data-k="ani">Copiar animación</button><div class="row"><label class="field">Imagen de esta escena<input class="flow-image" type="file" accept="image/*" /></label><label class="field">Video generado en Flow<input class="flow-video" type="file" accept="video/*" /></label></div><span class="hint flow-files"></span>`;
    $(".c", card).textContent = line;
    $(".flow-imgp", card).value = previous[i]?.imgp || ""; $(".flow-anip", card).value = previous[i]?.anip || "";
    $(".flow-meta", card).textContent = previous[i]?.meta || "";
    for (const b of $$(".flow-copy", card)) b.onclick = async () => { const t = $(b.dataset.k === "img" ? ".flow-imgp" : ".flow-anip", card).value; const full = b.dataset.k === "img" && $("#flowBible").value.trim() ? $("#flowBible").value.trim() + "\n" + t : t; try { await navigator.clipboard.writeText(full); toast("Copiado"); } catch { toast("No se pudo copiar; selecciona el texto", true); } };
    for (const [selector, file] of [[".flow-image", previous[i]?.image], [".flow-video", previous[i]?.video]]) if (file) {
      const dt = new DataTransfer(); dt.items.add(file); $(selector, card).files = dt.files;
    }
    const update = () => { $(".flow-files", card).textContent = [$(".flow-image", card).files[0]?.name, $(".flow-video", card).files[0]?.name].filter(Boolean).join(" · ") || "Elegí una imagen y/o un clip para esta escena."; };
    $(".flow-image", card).onchange = update; $(".flow-video", card).onchange = update; update();
    box.append(card);
  });
  const key = `factory.flow.${slug($("#guClient").value)}.${slug($("#guName").value || "proyecto")}`;
  try {
    const saved = JSON.parse(localGet(key) || "null");
    if (saved?.scenes?.length === scenes.length) { $$(".flow-imgp", box).forEach((el, i) => { if (!el.value && saved.scenes[i]?.imagePrompt) el.value = saved.scenes[i].imagePrompt; }); $$(".flow-anip", box).forEach((el, i) => { if (!el.value && saved.scenes[i]?.animationPrompt) el.value = saved.scenes[i].animationPrompt; }); if (saved.bible && !$("#flowBible").value) { $("#flowBible").value = saved.bible; $("#flowBibleBox").hidden = false; } }
  } catch {}
}

// Piloto automático de Flow: manda los prompts (editables) a /api/flow/auto/* y muestra el registro; si se detiene por ti, avisa.
let faTimer = null;
// Panel «Proceso»: lee el registro del piloto y dibuja, escena por escena, la cuenta, los pasos hechos y el actual; luego la posproducción.
function faProceso(st) {
  const box = $("#faProceso"); if (!box) return;
  const L = st.log ?? [], sc = {}, post = []; let cur = null, cuentas = "", plan = "", espera = "", aviso = [];
  const nom = (t) => t.replace(/^\s*·\s*/, "").replace(/…$/, "");
  for (const l of L) {
    let m;
    if ((m = l.match(/Cuentas con sesión: (.*)/))) cuentas = m[1];
    else if ((m = l.match(/^(\d+) clips en el plan · (.*)/))) plan = `${m[1]} escenas en el plan · ${m[2]}`;
    else if ((m = l.match(/^▶ Clip (\d+) .* con la cuenta (\S+)/))) { cur = sc[m[1]] = { n: +m[1], cuenta: m[2], pasos: [], estado: "en curso", avisos: [] }; espera = ""; }
    else if (cur && (m = l.match(/^ {2,}· (.+)$/))) { const n = nom(m[0]); if (!/^clic en/.test(n)) cur.pasos.push(n); }
    else if (cur && (m = l.match(/Playwright: (esperando el video.*|descargando.*|video directo.*|imagen.*|animando.*)/))) { if (/^esperando/.test(m[1])) cur.pasos.push(m[1].replace(/…$/, "")); }
    else if (cur && (m = l.match(/^↻ (Cuenta \S+ sin créditos.*|.*)/))) { cur.avisos.push(m[1].replace(/\.$/, "")); cur.pasos = []; }
    else if ((m = l.match(/^✓ Escena (\d+) lista/)) && sc[m[1]]) sc[m[1]].estado = "lista";
    else if (cur && l.startsWith("⏸")) { cur.estado = "espera"; espera = l.replace(/^⏸\s*/, ""); }
    else if (/Uniendo/.test(l)) post.push(["Unir escenas", "en curso"]);
    else if (/Posproducci/.test(l)) { if (post.length) post[post.length - 1][1] = "listo"; post.push(["Narrador + música", "en curso"]); }
    else if (/Liberé|borré la carpeta temporal/.test(l)) { if (post.length) post[post.length - 1][1] = "listo"; post.push(["Limpiar temporales", "listo"]); }
    else if (/Todas las cuentas están agotadas/.test(l)) aviso.push(l.replace(/^⛔\s*/, ""));
  }
  if (st.final) { for (const p of post) p[1] = "listo"; post.push(["Video final", "listo"]); }
  const hay = L.length > 0 && (Object.keys(sc).length || post.length || plan);
  box.hidden = !hay; if (!hay) return;
  const chip = (t, k) => `<span style="display:inline-block;margin:2px 4px 2px 0;padding:2px 9px;border-radius:999px;font-size:12px;background:${k === "ok" ? "rgba(46,160,67,.22)" : k === "act" ? "rgba(124,92,255,.35)" : "rgba(255,255,255,.07)"}">${k === "ok" ? "✓ " : k === "act" ? "⏳ " : ""}${esc(t)}</span>`;
  const filas = Object.values(sc).sort((a, b) => a.n - b.n).map((e) => {
    const ult = e.pasos.length - 1, activo = st.running && !st.waiting && e.estado === "en curso";
    const ch = e.pasos.map((p, i) => chip(p, e.estado === "lista" || i < ult ? "ok" : activo ? "act" : e.estado === "espera" ? "" : "ok")).join("");
    const et = e.estado === "lista" ? "✅ lista" : e.estado === "espera" ? "⏸ necesita ayuda" : activo ? "en curso" : "detenida";
    return `<div style="margin:8px 0"><b>Escena ${e.n}</b> · cuenta ${esc(e.cuenta)} · <span class="hint">${et}</span><div>${ch}</div>${e.avisos.map((a) => `<div class="hint">↻ ${esc(a)}</div>`).join("")}</div>`;
  }).join("");
  const fp = post.length ? `<div style="margin-top:10px"><b>Posproducción</b><div>${post.map(([t, k]) => chip(t, k === "listo" ? "ok" : "act")).join("")}</div></div>` : "";
  box.innerHTML = `<b>⚙ Proceso</b>${plan ? ` <span class="hint">· ${esc(plan)}</span>` : ""}${cuentas ? `<div class="hint" style="margin-top:4px">👤 ${esc(cuentas)}</div>` : ""}${filas}${fp}${espera ? `<div style="margin-top:8px;color:#f0b429">⏸ ${esc(espera)}</div>` : ""}${aviso.map((a) => `<div style="margin-top:8px;color:#f0b429">⛔ ${esc(a)}</div>`).join("")}`;
}
async function faPoll() {
  const st = await api("/api/flow/auto/status").catch(() => null); if (!st) return;
  const log = $("#faLog"); if (!log) return;
  faProceso(st);
  log.hidden = !st.log.length; log.textContent = st.log.slice(-60).join("\n"); log.scrollTop = log.scrollHeight;
  $("#faStart").disabled = st.running; $("#faStop").hidden = !st.running; $("#faGo").hidden = !st.waiting; $("#faSkip").hidden = !st.waiting;
  // Aviso fijo cuando una pasada termina: qué escena quedó lista y cómo seguir
  const sg = $("#faSig");
  if (sg) {
    const lg = st.log.join("\n"), hecha = [...lg.matchAll(/✓ Clip (\d+)/g)].pop()?.[1], faltan = lg.match(/Faltan (\d+) escena/)?.[1];
    const terminado = !st.running && st.code === 0 && hecha;
    sg.hidden = !terminado;
    if (terminado) sg.innerHTML = st.final
      ? `🎉 <b>Terminado.</b> Las ${hecha} escenas están unidas en el video final (abajo).`
      : `✓ <b>Escena ${hecha} lista y guardada.</b> ${faltan ? `Faltan ${faltan}. ` : ""}El piloto se detuvo a propósito («Una escena por vez»): pulsa <b>${$("#faStart").textContent}</b> cuando quieras seguir con la siguiente.`;
    $("#faStart").style.boxShadow = terminado && !st.final && faltan ? "0 0 0 3px rgba(124,92,255,.6)" : "";
  }
  const fin = st.final, fb = $("#faFinal"); if (fb) { fb.hidden = !fin; if (fin && fb.dataset.k !== fin.archivo) { fb.dataset.k = fin.archivo; fb.innerHTML = `<b>🎞 Video final · ${Math.round(fin.segundos)} s</b><div style="margin-top:6px"><video src="/api/flow/auto/file?p=${enc(fin.archivo)}" controls style="max-height:420px;border-radius:8px"></video></div>`; } }
  const vs = Object.values(st.vistas ?? {}).sort((a, b) => a.clip - b.clip), fu = (p) => "/api/flow/auto/file?p=" + enc(p) + "&t=" + (st.log.length);
  const sig = JSON.stringify(vs);
  if ($("#faVistas").dataset.sig !== sig) { $("#faVistas").dataset.sig = sig;
    $("#faVistas").innerHTML = vs.map((v) => `<div style="width:170px"><div class="hint" style="margin-bottom:4px"><b>Escena ${v.clip}</b> · ${esc(v.estado)}</div>${v.video ? `<video src="${fu(v.video)}" poster="${fu(v.imagen)}" controls loop playsinline style="width:100%;border-radius:8px"></video>` : `<img src="${fu(v.imagen)}" style="width:100%;border-radius:8px" />`}</div>`).join(""); }
  const rv = st.revisar, box = $("#faRev"); box.hidden = !rv;
  if (rv && box.dataset.k !== rv.archivo) {
    box.dataset.k = rv.archivo;
    const u = "/api/flow/auto/file?p=" + enc(rv.archivo) + "&t=" + Date.now();
    $("#faRevT").textContent = `Clip ${rv.clip} · revisa la ${rv.tipo}`;
    $("#faRevM").innerHTML = rv.archivo.endsWith(".mp4") ? `<video src="${u}" controls autoplay loop style="max-height:420px;border-radius:8px"></video>` : `<img src="${u}" style="max-height:420px;border-radius:8px" />`;
  }
  if (st.waiting && document.title[0] !== "⏸") document.title = "⏸ Flow te necesita";
  if (!st.waiting && document.title[0] === "⏸") document.title = "Video Factory";
  if (!st.running && faTimer) { clearInterval(faTimer); faTimer = null; if (st.code != null) toast(st.code === 0 ? `Piloto terminado · ${st.out}` : "El piloto se detuvo con error (mira el registro).", st.code !== 0); }
}
async function faStart() {
  if (![...$$("#flowScenes .flow-imgp")].some((t) => t.value.trim())) { await flowPlan(); }
  const cards = $$("#flowScenes [data-scene]");
  const scenes = cards.map((c, i) => ({ title: $(".c", c)?.textContent.slice(0, 60) || `Escena ${i + 1}`, range: ($(".flow-meta", c)?.textContent.split("·")[0] ?? "").trim(), imagePrompt: $(".flow-imgp", c).value.trim(), animationPrompt: $(".flow-anip", c).value.trim(), narration: flowNarracion($(".c", c)?.textContent) }));
  if (!scenes.some((s) => s.imagePrompt)) return toast("Primero genera los prompts de imagen y animación.", true);
  if (!$("#faImg").checked) {
    const n = scenes.length, rango = $("#faClips").value.trim(), nEj = $("#faUna").checked ? 1 : n;
    if (!confirm(`Voy a generar ${$("#faUna").checked ? "la siguiente escena" : `las ${n} escenas`} de 8 s en Flow, solo, sin pedirte nada por escena.\n\nCosto: ≈ ${nEj * 10} créditos de Flow (10 por escena, Veo 3.1 Lite${rango ? `; clips ${rango}` : ""}). ${$("#faDirecto").checked ? "Modo directo: sin imágenes previas, el bloque base va en cada escena." : "Las imágenes cuestan 0."}\n\nAl final se unen en un solo video y se borran los clips temporales. ¿Empiezo?`)) return;
  }
  try {
    await api("/api/flow/auto/start", { name: $("#guName").value, bible: $("#flowBible").value, scenes, clips: $("#faClips").value.trim(), cuentas: $("#faCuentas").value.trim(), post: { voz: $("#faVoz").checked, musica: $("#faMus").checked, subs: $("#faSub").checked }, soloImagen: $("#faImg").checked, directo: $("#faDirecto").checked && !$("#faImg").checked, pasoAPaso: $("#faPaso").checked, una: $("#faUna").checked, conservar: !$("#faLimpiar").checked, motor: $("#faMotor").value });
    clearInterval(faTimer); faTimer = setInterval(faPoll, 2000); faPoll();
  } catch (e) { toast(e.message, true); }
}

// Duración automática: sale de los tiempos del guion («(0:32–0:40)», «Duración: 42 s»…). Si la escribes tú, esa manda.
function flowDetectar(script) {
  const t = (x) => (x.includes(":") ? x.split(":").reduce((m, v) => m * 60 + Number(v), 0) : Number(x));
  const re = /(\d{1,2}(?::\d{2})?)\s*[–—-]\s*(\d{1,2}(?::\d{2})?)\s*s?\b/g, tramos = [];
  for (const line of String(script).split("\n")) {
    const head = line.slice(0, 80), m = re.exec(head); re.lastIndex = 0;
    if (m && /^\s*(?:#+\s*)?(?:escena\s*)?\d+[.):\s-]/i.test(head) && t(m[2]) > t(m[1])) tramos.push([t(m[1]), t(m[2])]);
  }
  let total = tramos.length >= 2 ? Math.max(...tramos.map((x) => x[1])) : 0;
  const d = String(script).match(/duraci[oó]n[^\d\n]{0,12}(\d+(?:[.,]\d+)?)\s*(min|minutos?|s|seg|segundos?)\b/i);
  if (!total && d) total = Math.round(parseFloat(d[1].replace(",", ".")) * (/^min/i.test(d[2]) ? 60 : 1));
  const largos = [...new Set(tramos.map((x) => x[1] - x[0]))];
  const clip = largos.length === 1 && [4, 6, 8].includes(largos[0]) ? largos[0] : 8;   // escenas iguales de 4/6/8 s → clips de ese largo
  if (total) return { total: Math.max(8, Math.min(180, total)), clip, escenas: tramos.length };
  const palabras = String(script).replace(/[#*_>\-]|\([^)]*\)/g, " ").split(/\s+/).filter(Boolean).length;
  return palabras >= 25 ? { total: Math.max(8, Math.min(180, Math.round(palabras / 2.6 / 8) * 8)), clip: 8, escenas: 0, estimada: true } : null;
}
function flowAutoDuracion(force) {
  const sec = $("#flowSec"), clip = $("#flowClip"), hint = $("#flowSecHint"); if (!sec) return;
  const d = flowDetectar($("#guScript").value);
  if (sec.dataset.manual === "1" && !force) { if (hint) hint.textContent = "fijada por ti"; return; }
  if (!d) { if (hint) hint.textContent = sec.dataset.manual === "1" ? "fijada por ti" : "no detecté tiempos en el guion: escríbela"; return; }
  sec.value = d.total; clip.value = String(d.clip); sec.dataset.manual = "";
  const nEsc = Math.ceil(d.total / d.clip);
  if (hint) hint.textContent = d.estimada ? `≈ estimada por la longitud del texto → ${nEsc} escenas de ${d.clip} s (≈ ${nEsc * 10} créditos)` : `detectada del guion → ${nEsc} escenas de ${d.clip} s (≈ ${nEsc * 10} créditos)`;
}

// Borrador automático: lo que escribes y los prompts de cada escena se guardan solos (en el servidor y en este navegador) y se recuperan al volver.
function flowEstado() {
  const v = (id) => $(id)?.value ?? "";
  return { name: v("#guName"), client: v("#guClient"), lang: v("#guLang"), script: v("#guScript"), sec: v("#flowSec"), secManual: $("#flowSec")?.dataset.manual === "1", clip: v("#flowClip"), bible: v("#flowBible"),
    scenes: $$("#flowScenes [data-scene]").map((c) => ({ text: $(".c", c).textContent, sec: c.dataset.sec ?? "", meta: $(".flow-meta", c).textContent, head: $("b", c).textContent, img: $(".flow-imgp", c).value, ani: $(".flow-anip", c).value })),
    opts: { clips: v("#faClips"), cuentas: v("#faCuentas"), soloImagen: !!$("#faImg")?.checked, paso: !!$("#faPaso")?.checked, una: !!$("#faUna")?.checked, motor: v("#faMotor"), voz: !!$("#faVoz")?.checked, musica: !!$("#faMus")?.checked, subs: !!$("#faSub")?.checked, directo: !!$("#faDirecto")?.checked } };
}
let flowGuardarT = null;
function flowGuardarSoon() { clearTimeout(flowGuardarT); flowGuardarT = setTimeout(flowGuardar, 700); }
async function flowGuardar() {
  const d = flowEstado(); if (!d.script.trim() && !d.scenes.some((s) => s.img || s.ani)) return;
  try { localStorage.setItem("factory.flow.borrador", JSON.stringify(d)); } catch {}
  try { await api("/api/flow/draft", { data: d }); const st = $("#flowDraftSt"); if (st) st.textContent = "💾 borrador guardado " + new Date().toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" }); } catch {}
}
async function flowRestaurar() {
  if (!$("#guScript") || $("#guScript").value.trim()) return;
  let d = null;
  try { d = (await api("/api/flow/draft")).draft; } catch {}
  if (!d) try { d = JSON.parse(localStorage.getItem("factory.flow.borrador") || "null"); } catch {}
  if (!d?.script) return;
  const set = (id, val) => { const e = $(id); if (e && val != null) e.value = val; };
  set("#guName", d.name); set("#guScript", d.script); set("#guLang", d.lang); set("#flowSec", d.sec); set("#flowClip", d.clip); set("#flowBible", d.bible);
  if ($("#flowSec")) $("#flowSec").dataset.manual = d.secManual ? "1" : "";
  if (d.client && $("#guClient") && [...$("#guClient").options].some((o) => o.value === d.client)) $("#guClient").value = d.client;
  if (d.scenes?.length && d.scenes.length !== flowSplitEscenas(d.script).escenas.length) { flowBuildScenes(); toast("El borrador tenía escenas que no coinciden con el guion; las reconstruí a partir del guion."); }
  else if (d.scenes?.length) {
    flowBuildScenes(d.scenes.map((s) => s.text));
    $$("#flowScenes [data-scene]").forEach((c, i) => { const s = d.scenes[i]; if (!s) return; c.dataset.sec = s.sec; $(".flow-imgp", c).value = s.img; $(".flow-anip", c).value = s.ani; $(".flow-meta", c).textContent = s.meta; if (s.head) $("b", c).textContent = s.head; });
    if (d.bible) $("#flowBibleBox").hidden = false;
  }
  const o = d.opts ?? {}; set("#faClips", o.clips); set("#faCuentas", o.cuentas); set("#faMotor", o.motor); if ($("#faVoz") && o.voz != null) { $("#faVoz").checked = !!o.voz; $("#faMus").checked = !!o.musica; $("#faSub").checked = !!o.subs; }
  for (const [id, k] of [["#faImg", "soloImagen"], ["#faPaso", "paso"], ["#faUna", "una"], ["#faDirecto", "directo"]]) if ($(id) && k in o) $(id).checked = !!o[k];
  $("#faUna")?.onchange?.();
  const hace = d.savedAt ? Math.round((Date.now() - d.savedAt) / 60000) : null;
  const st = $("#flowDraftSt"); if (st) st.textContent = `💾 borrador recuperado${hace != null ? ` (de hace ${hace < 90 ? hace + " min" : Math.round(hace / 60) + " h"})` : ""}`;
  toast("Recuperé tu guion y tus prompts.");
}
document.addEventListener("input", (e) => { if (e.target.closest?.("#guFlow, #guScript, #guName")) flowGuardarSoon(); });
document.addEventListener("change", (e) => { if (e.target.closest?.("#guFlow, #guScript, #guName")) flowGuardarSoon(); });
async function flowPlan() {
  const script = $("#guScript").value.trim();
  if (script.length < 20) return toast("Pega el guion arriba primero.", true);
  flowAutoDuracion();
  const btn = $("#flowPlan"), st = $("#flowPlanStatus"); btn.disabled = true; st.textContent = "La IA está preparando los prompts… (1–2 min)";
  try {
    const out = await api("/api/flow/plan", { script, seconds: Number($("#flowSec").value) || 60, clipSeconds: Number($("#flowClip").value) || 8, language: $("#guLang").value || "es" });
    flowBuildScenes(out.scenes.map((s) => s.narration || s.title));
    const cards = $$("#flowScenes [data-scene]");
    out.scenes.forEach((s, i) => { const c = cards[i]; if (!c) return; c.dataset.sec = String(s.seconds); $(".flow-imgp", c).value = s.imagePrompt; $(".flow-anip", c).value = s.animationPrompt; $(".flow-meta", c).textContent = `${s.range} · clip de ${s.seconds} s · ${s.title}`; $("b", c).textContent = `Escena ${String(s.number).padStart(2, "0")} · ${s.range}`; });
    $("#flowBible").value = out.bible; $("#flowBibleBox").hidden = false;
    st.textContent = `Listo: ${out.scenes.length} escenas. Revisa y edita los prompts antes de usarlos en Flow.`;
    flowGuardar();
  } catch (e) { st.textContent = e.message; toast(e.message, true); }
  finally { btn.disabled = false; }
}
async function saveFlowMaterials() {
  const client = $("#guClient").value, name = $("#guName").value.trim() || "historia-flow";
  const cards = $$("#flowScenes [data-scene]");
  if (!client) return toast("Elegí un cliente para guardar los materiales.", true);
  if (!$("#guScript").value.trim()) return toast("Pegá el guion y separá las escenas con líneas o párrafos.", true);
  const folder = `flow-${slug(name).slice(0, 36) || "proyecto"}`, uploaded = [];
  const uploadFile = async (file, slot) => {
    const q = new URLSearchParams({ project: client, slot, file: file.name });
    const res = await fetch(`/api/media/upload?${q}`, { method: "POST", body: file });
    const out = await res.json(); if (!res.ok) throw new Error(out.error || `No se pudo subir ${file.name}`);
    uploaded.push({ file: file.name, slot, url: `/api/media/file?project=${enc(client)}&slot=${enc(slot)}&file=${enc(file.name)}` });
  };
  const btn = $("#flowSave"), status = $("#flowStatus"); btn.disabled = true; status.textContent = "Subiendo archivos…";
  try {
    for (const file of $("#flowRefs").files) await uploadFile(file, `${folder}-referencias`);
    for (const [i, card] of cards.entries()) {
      const slot = `${folder}-escena-${String(i + 1).padStart(2, "0")}`;
      for (const input of [$(".flow-image", card), $(".flow-video", card)]) if (input.files[0]) await uploadFile(input.files[0], slot);
    }
    const scenes = cards.map((card, i) => ({ number: i + 1, script: $(".c", card).textContent, imagePrompt: $(".flow-imgp", card).value.trim(), animationPrompt: $(".flow-anip", card).value.trim(), seconds: Number(card.dataset.sec) || null, slot: `${folder}-escena-${String(i + 1).padStart(2, "0")}` }));
    const key = `factory.flow.${slug(client)}.${slug(name)}`;
    localSet(key, JSON.stringify({ client, name, script: $("#guScript").value, bible: $("#flowBible").value, scenes, uploaded, savedAt: new Date().toISOString() }));
    const handoff = [
      `Uní estos materiales en un video vertical 9:16 para “${name}”.`,
      "Respetá el orden de escenas y el guion; no inventes planos ni cambies la identidad visual.",
      "Usá los videos de cada carpeta de escena; si solo hay imagen, animala con movimiento de cámara sutil. Agregá narración, música y subtítulos legibles, sin texto generado dentro de las imágenes.",
      `Cliente: ${client}. Materiales guardados en media/${client}/`,
      ...scenes.map((s) => `Escena ${s.number}${s.seconds ? ` (${s.seconds} s)` : ""}: ${s.script}\nPrompt de imagen: ${s.imagePrompt || "(sin anotar)"}\nPrompt de animación: ${s.animationPrompt || "(sin anotar)"}\nCarpeta: media/${client}/${s.slot}`),
      ...uploaded.filter((x) => x.slot.endsWith("referencias")).map((x) => `Referencia: media/${client}/${x.slot}/${x.file}`),
      "Exportá MP4 H.264, 1080x1920, con audio normalizado y cortes/transiciones suaves. Revisá continuidad, sincronía y que no haya cuadros negros."
    ].join("\n\n");
    $("#flowHandoff").value = handoff;
    try { await navigator.clipboard.writeText(handoff); status.textContent = `${uploaded.length} archivo(s) guardados. Instrucciones copiadas.`; }
    catch { status.textContent = `${uploaded.length} archivo(s) guardados. Copiá las instrucciones del cuadro.`; }
  } catch (e) { status.textContent = e.message; toast(e.message, true); }
  finally { btn.disabled = false; }
}
