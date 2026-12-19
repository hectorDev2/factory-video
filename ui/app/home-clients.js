
// ===================== Inicio =====================
async function renderHome() {
  const v = $("#v-inicio");
  v.innerHTML = `<div class="page-h"><div><span class="eyebrow">Estudio</span><h1>¿Qué creamos hoy?</h1></div><span class="grow"></span><button class="btn" id="hCreate2">Video con música e imágenes</button><button class="cta-big" id="hCreate">🎬 Crear reel con subtítulos</button></div>
    <div class="stats"><button class="stat" type="button" data-go="clientes"><b id="sC">0</b><span>Clientes</span></button><button class="stat" type="button" data-go="videos"><b id="sV">0</b><span>Videos listos</span></button><button class="stat" type="button" data-go="musica"><b id="sM">0</b><span>Canciones</span></button><div class="stat"><b id="sP">0</b><span>En proceso</span></div></div>
    <div class="two"><div><div class="page-h" style="margin-bottom:12px"><h2 class="sec-t">Clientes</h2><span class="grow"></span><button class="linkbtn" data-go="clientes">Ver todos →</button></div><div class="grid-cards" id="hClients"></div></div>
    <div><div class="page-h" style="margin-bottom:12px"><h2 class="sec-t">En proceso</h2></div><div class="runs runs-box"></div></div></div>
    <div class="page-h" style="margin:26px 0 12px"><h2 class="sec-t">Últimos videos</h2><span class="grow"></span><button class="linkbtn" data-go="videos">Ver todos →</button></div><div class="strip2" id="hVids"></div>`;
  $("#hCreate").onclick = () => go("reel"); $("#hCreate2").onclick = () => go("crear");
  $("#sC").textContent = state.clients.length; $("#sM").textContent = state.tracks.length; $("#sP").textContent = state.runs.filter(isActive).length;
  drawRuns();
  const vids = await loadVideos().catch(() => []);
  $("#sV").textContent = vids.length;
  const recent = (vids.some((x) => x.kind === "ia") ? vids.filter((x) => x.kind === "ia") : vids).slice(0, 8);
  if (!recent.length) $("#hVids").innerHTML = '<p class="hint">Aún no hay videos. Crea el primero con el botón de arriba.</p>';
  recent.forEach((x, i) => $("#hVids").append(videoCard(x, () => openModal(recent, i))));
  const box = $("#hClients");
  if (!state.clients.length) box.innerHTML = '<p class="hint">Aún no hay clientes. Crea el primero en Clientes.</p>';
  for (const c of state.clients.slice(0, 6)) box.append(await clientCard(c));
}
async function clientCard(c) {
  const i = await clientInfo(c).catch(() => ({ slots: {}, count: 0, folders: 0 }));
  const b = document.createElement("button"); b.className = "client-card";
  const cover = coverOf(i, c);
  b.innerHTML = `<div class="cover"><span class="av"></span></div><div class="cbody"><b></b><small></small></div>`;
  if (cover) $(".cover", b).style.backgroundImage = `url("${cover}")`;
  $(".av", b).textContent = initials(c); $("b", b).textContent = c;
  const nv = state.videos.filter((v) => v.client === c).length;
  $("small", b).textContent = `${i.count} archivos · ${nv} video${nv === 1 ? "" : "s"}${i.site ? " · " + i.site.host : ""}`;
  b.onclick = () => openClient(c);
  return b;
}

// ===================== Clientes (lista) =====================
async function renderClientsList() {
  const v = $("#v-clientes");
  v.innerHTML = `<div class="page-h"><div><span class="eyebrow">Tu cartera</span><h1>Clientes</h1></div><span class="grow"></span>
    <form class="row" id="clientForm" style="margin:0"><input id="clientName" placeholder="Nombre del cliente, p. ej. corrales" style="min-width:260px" /><button class="btn primary">＋ Nuevo cliente</button></form></div>
    <div class="grid-cards" id="clGrid"></div>`;
  $("#clientForm").onsubmit = async (e) => {
    e.preventDefault();
    const name = slug($("#clientName").value); if (!name) return;
    try { await api("/api/clients", { name }); } catch (err) { return toast(err.message, true); }
    if (!state.clients.includes(name)) { state.clients.push(name); state.clients.sort(); }
    $("#clientName").value = ""; toast(`Cliente «${name}» creado`); openClient(name);
  };
  if (!state.videos.length) await loadVideos().catch(() => {});
  const g = $("#clGrid");
  if (!state.clients.length) g.innerHTML = '<p class="hint">Crea tu primer cliente con el formulario de arriba y suelta su carpeta de imágenes.</p>';
  for (const c of state.clients) {
    const w = document.createElement("div"); w.className = "cc-wrap";
    w.append(await clientCard(c));
    w.insertAdjacentHTML("beforeend", '<div class="cc-actions"><button class="btn" data-a="open">Abrir</button><button class="btn" data-a="rename">Renombrar</button><button class="btn danger" data-a="delete">Eliminar</button></div>');
    w.querySelector(".cc-actions").onclick = (e) => { const a = e.target.closest("button")?.dataset.a; if (a === "open") openClient(c); else if (a === "rename") renameClientDialog(c); else if (a === "delete") deleteClientDialog(c); };
    g.append(w);
  }
}

// ===================== Ficha del cliente =====================
const SUGGESTED = ["shots", "items", "recorridos", "logo", "clips"];
state.fichaTab = "resumen";
async function openClient(name, opts = {}) {
  setClient(name);
  history.replaceState(null, "", "#/cliente/" + enc(name));
  if (opts.tab) state.fichaTab = opts.tab;
  state.ficha = opts;
  if (state.tab !== "cliente") { state.tab = "cliente"; return go("cliente"); }
  return renderFicha(name);
}

async function renderFicha(name) {
  const v = $("#v-cliente");
  if (!name) { v.innerHTML = '<div class="empty">Elige un cliente en el menú de la izquierda o crea uno en Clientes.</div>'; return; }
  const [info, prof] = await Promise.all([clientInfo(name, true), api("/api/clients/profile?name=" + enc(name)).catch(() => ({ profile: {} })), loadVideos().catch(() => [])]);
  const site = info.site, profile = prof.profile ?? {};
  const myVids = state.videos.filter((x) => x.client === name);
  const songs = clientTracks(name);
  const logo = (info.slots.logo ?? [])[0];
  v.innerHTML = `
    <div class="fhead">
      <div class="logo-box sm" id="fLogo"></div>
      <div class="grow"><span class="eyebrow">Cliente</span><h1 id="fName"></h1><div class="tags" id="fTags"></div></div>
      <div class="fhead-actions">
        <button class="btn primary" id="fReel">🎬 Crear reel</button>
        <button class="btn" id="fVideo">🎞️ Video con IA</button>
        <div class="dropmenu"><button class="btn" id="fMore" aria-label="Más acciones">⋯</button>
          <div class="menu right" hidden id="fMoreMenu"><button data-a="rename">✎ Renombrar</button><button data-a="data">📝 Editar sus datos</button><button data-a="delete" class="dangerline">🗑 Eliminar cliente…</button></div></div>
      </div>
    </div>
    <div class="tabs2" id="fTabs"></div>
    <div id="fBody"></div>`;
  const lg = $("#fLogo");
  if (logo) lg.style.backgroundImage = `url("${mediaUrl(name, "logo", logo)}")`; else lg.textContent = initials(name);
  $("#fName").textContent = profile.brand || name;
  const tags = $("#fTags");
  if (profile.brand && profile.brand !== name) tags.insertAdjacentHTML("beforeend", `<span class="chip">${esc(name)}</span>`);
  if (profile.industry) tags.insertAdjacentHTML("beforeend", `<span class="chip">${esc(profile.industry)}</span>`);
  if (site) tags.insertAdjacentHTML("beforeend", `<span class="chip on">${esc(site.host)}</span>`);
  $("#fReel").onclick = () => { setClient(name); go("reel"); };
  $("#fVideo").onclick = () => { setClient(name); go("crear"); };
  $("#fMore").onclick = (e) => { e.stopPropagation(); const m = $("#fMoreMenu"); const open = !m.hidden; closeMenus(); m.hidden = open; };
  $("#fMoreMenu").onclick = (e) => {
    const a = e.target.closest("button")?.dataset.a; if (!a) return; closeMenus();
    if (a === "rename") renameClientDialog(name); else if (a === "delete") deleteClientDialog(name); else fichaTab("datos");
  };
  const tabs = [["resumen", "Resumen", ""], ["contenido", "Contenido", info.count], ["web", "Web", site ? "✓" : ""], ["videos", "Videos", myVids.length], ["musica", "Música", songs.length], ["datos", "Datos", ""]];
  const tb = $("#fTabs");
  for (const [id, label, n] of tabs) {
    const b = document.createElement("button"); b.dataset.t = id; b.className = state.fichaTab === id ? "on" : "";
    b.innerHTML = `<span>${label}</span>${n !== "" && n !== 0 ? `<span class="n">${n}</span>` : ""}`; b.onclick = () => fichaTab(id); tb.append(b);
  }
  if (!tabs.some(([id]) => id === state.fichaTab)) state.fichaTab = "resumen";
  state.fichaData = { name, info, myVids, songs, profile, site };
  fichaTab(state.fichaTab, true);
}
function fichaTab(id, noPush) {
  state.fichaTab = id;
  $$("#fTabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === id));
  const { name, info, myVids, songs } = state.fichaData;
  const body = $("#fBody"); body.innerHTML = "";
  if (id === "resumen") fichaResumen(body);
  else if (id === "contenido") fichaContent(body, name, info, songs);
  else if (id === "web") fichaWeb(body, name, info);
  else if (id === "datos") fichaDatos(body);
  else if (id === "videos") {
    if (!myVids.length) body.innerHTML = '<div class="vempty"><b>Aún no hay videos de este cliente</b>Crea uno con «🎬 Crear reel» o «🎞️ Video con IA».</div>';
    else { const g = document.createElement("div"); g.className = "grid"; myVids.forEach((x, i) => g.append(videoCard(x, () => openModal(myVids, i)))); body.append(g); }
  } else fichaMusic(body, name, songs);
}

// Resumen: lo que falta para crear, lo que está en marcha y lo último hecho. Nada más.
function fichaResumen(body) {
  const { name, info, myVids, songs, profile, site } = state.fichaData;
  const logo = (info.slots.logo ?? [])[0];
  const checks = [
    { ok: info.count >= 3, t: `${info.count} imágenes y clips`, s: info.count >= 3 ? "Listo para montar videos" : "Sube al menos 3 para un video con ritmo", act: info.count >= 3 ? null : ["Subir contenido", "contenido"] },
    { ok: !!logo, t: logo ? "Logo cargado" : "Sin logo", s: logo ? "Se usa en el cierre de los videos" : "Súbelo a la carpeta logo/ (PNG con transparencia)", act: logo ? null : ["Subir logo", "contenido"] },
    { ok: !!site, t: site ? `Web analizada: ${site.host}` : "Web sin analizar", s: site ? "Colores, tipografías y titulares guardados" : "Importa la web para usar su marca", act: site ? null : ["Importar web", "web"] },
    { ok: songs.length > 0, t: songs.length ? `${songs.length} canción${songs.length === 1 ? "" : "es"} de marca` : "Sin música de marca", s: songs.length ? "Con beats exactos para los cortes" : "Compón una con IA a partir de su web", act: songs.length ? null : ["Crear música", "musica"] },
  ];
  const done = checks.filter((x) => x.ok).length;
  const running = state.runs.filter((r) => r.client === name && isActive(r));
  body.innerHTML = `
    ${done < 4 ? `<section class="card2"><div class="wz-card-h"><h3>Para dejarlo listo</h3><span class="chip on">${done} de 4</span></div><div class="progress"><div style="width:${done * 25}%"></div></div><div class="checklist" id="fCheck"></div></section>` : '<section class="card2 okcard"><b>✓ Todo listo para crear</b><span class="hint">Contenido, logo, web y música de marca.</span></section>'}
    ${running.length ? '<section class="card2" style="margin-top:16px"><div class="wz-card-h"><h3>En proceso</h3></div><div class="runs runs-box" id="fRuns"></div></section>' : ""}
    ${profile.brand || profile.industry || profile.cta || profile.notes ? `<section class="card2" style="margin-top:16px"><div class="wz-card-h"><h3>Datos</h3><button class="linkbtn" id="fEditData">Editar</button></div><dl class="kv">${[["Marca", profile.brand], ["Rubro", profile.industry], ["Llamada a la acción", profile.cta], ["Notas de estilo", profile.notes]].filter(([, x]) => x).map(([k, x]) => `<div><dt>${k}</dt><dd>${esc(x)}</dd></div>`).join("")}</dl></section>` : ""}
    <div class="page-h" style="margin:22px 0 12px"><h2 class="sec-t">Últimos videos</h2><span class="grow"></span>${myVids.length > 6 ? '<button class="linkbtn" id="fAllVids">Ver todos →</button>' : ""}</div>
    <div class="strip2" id="fLast"></div>`;
  const ck = $("#fCheck");
  for (const x of ck ? checks : []) {
    const d = document.createElement("div"); d.className = "ck" + (x.ok ? " ok" : "");
    d.innerHTML = `<i>${x.ok ? "✓" : ""}</i><div><b></b><small></small></div>`; $("b", d).textContent = x.t; $("small", d).textContent = x.s;
    if (x.act) { const b = document.createElement("button"); b.className = "btn"; b.textContent = x.act[0]; b.onclick = () => (x.act[1] === "musica" ? (go("musica"), setTimeout(() => $("#gaClient") && ($("#gaClient").value = name), 60)) : fichaTab(x.act[1])); $("div", d).append(b); }
    ck.append(d);
  }
  $("#fEditData")?.addEventListener("click", () => fichaTab("datos"));
  $("#fAllVids")?.addEventListener("click", () => fichaTab("videos"));
  const last = $("#fLast");
  if (!myVids.length) last.innerHTML = '<p class="hint">Todavía no hay videos de este cliente.</p>';
  myVids.slice(0, 6).forEach((x, i) => last.append(videoCard(x, () => openModal(myVids, i))));
  drawRuns();
}

// Datos del cliente: un formulario corto. Lo que se guarda aquí es el valor inicial al crear videos y música.
function fichaDatos(body) {
  const { name, profile } = state.fichaData;
  body.innerHTML = `<form class="card2" id="pfForm"><div class="wz-card-h"><h3>Datos del cliente</h3></div>
      <p class="hint" style="margin:0 0 14px">Lo que escribas aquí se usa como valor inicial al crear videos y música de este cliente.</p>
      <div class="form-grid">
        <label class="field">Marca <small>cómo se escribe en los videos</small><input id="pfBrand" placeholder="${esc(name)}" /></label>
        <label class="field">Rubro o giro <small>ayuda a Claude a elegir el tono</small><input id="pfIndustry" placeholder="Ej.: pollería, spa, tienda de ropa" /></label>
        <label class="field">Dirección web<input id="pfWeb" placeholder="https://…" /></label>
        <label class="field">Llamada a la acción habitual<input id="pfCta" placeholder="Pide ahora · tienda.com" /></label>
        <label class="field full">Notas de estilo para Claude<textarea id="pfNotes" rows="3" placeholder="Ej.: colores rojo y amarillo, tono familiar, destacar la parrilla"></textarea></label>
      </div>
      <div class="row" style="margin:14px 0 0"><button class="btn primary">Guardar datos</button><span class="hint" id="pfOk"></span></div></form>
    <section class="card2 dangerzone" style="margin-top:16px"><div class="wz-card-h"><h3>Nombre y eliminación</h3></div>
      <div class="dz-row"><div><b>Nombre del cliente: <code>${esc(name)}</code></b><small>Es el nombre de su carpeta. Al cambiarlo se renombran también sus videos, proyectos y canciones.</small></div><button class="btn" id="pfRename" type="button">✎ Renombrar</button></div>
      <div class="dz-row"><div><b>Eliminar este cliente</b><small>Se mueve a la papelera de macOS: puedes recuperarlo. Antes verás qué contiene.</small></div><button class="btn danger" id="pfDel" type="button">🗑 Eliminar…</button></div></section>`;
  const set = { pfBrand: profile.brand, pfIndustry: profile.industry, pfWeb: profile.web, pfCta: profile.cta, pfNotes: profile.notes };
  for (const [id, val] of Object.entries(set)) $("#" + id).value = val ?? "";
  $("#pfForm").onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await api("/api/clients/profile", { name, brand: $("#pfBrand").value, industry: $("#pfIndustry").value, web: $("#pfWeb").value, cta: $("#pfCta").value, notes: $("#pfNotes").value });
      state.fichaData.profile = r.profile; $("#pfOk").textContent = "✓ Guardado"; setTimeout(() => ($("#pfOk") && ($("#pfOk").textContent = "")), 2500);
      $("#fName").textContent = r.profile.brand || name;
    } catch (err) { toast(err.message, true); }
  };
  $("#pfRename").onclick = () => renameClientDialog(name);
  $("#pfDel").onclick = () => deleteClientDialog(name);
}

function fichaMusic(body, name, songs) {
  body.innerHTML = `<div class="card2"><div class="wz-card-h"><h3>Canciones de marca</h3><span class="hint">Con beats exactos para sincronizar los cortes</span><button class="btn violet-solid" id="fcMk">✨ Crear música con IA para ${esc(name)}</button></div><div id="fcList"></div></div>`;
  $("#fcMk").onclick = () => { go("musica"); setTimeout(() => { if ($("#gaClient")) $("#gaClient").value = name; $("#gaHint")?.focus(); }, 60); };
  const l = $("#fcList");
  if (!songs.length) l.innerHTML = '<p class="hint">Aún no hay música de este cliente. Compón una con IA o sube audio a su carpeta <code>audio/</code>.</p>';
  songs.forEach((t) => l.append(songRow(t)));
}
const previewAudio = new Audio();
function songRow(t) {
  const d = document.createElement("div"); d.className = "songrow";
  d.innerHTML = `<button class="pbtn" title="Escuchar">▶</button><div class="st"><b></b><small></small></div><button class="btn">Usar en un video</button>`;
  $("b", d).textContent = t.title ?? t.id;
  $("small", d).textContent = [t.generated ? `${t.generated.style} · ${t.generated.bpm} BPM · ${t.generated.key}` : t.artist, fmt(t.duration).slice(0, -3)].filter(Boolean).join(" · ");
  const p = $(".pbtn", d);
  p.onclick = () => { if (previewAudio.dataset.id === t.id && !previewAudio.paused) { previewAudio.pause(); p.textContent = "▶"; p.classList.remove("on"); return; } $$(".pbtn.on").forEach((x) => { x.textContent = "▶"; x.classList.remove("on"); }); previewAudio.src = "/api/audio?id=" + enc(t.id); previewAudio.dataset.id = t.id; previewAudio.currentTime = t.hook ?? 0; previewAudio.play(); p.textContent = "❚❚"; p.classList.add("on"); };
  $(".btn", d).onclick = () => useTrack(t.id);
  return d;
}
previewAudio.onended = () => $$(".pbtn.on").forEach((x) => { x.textContent = "▶"; x.classList.remove("on"); });
async function useTrack(id) { previewAudio.pause(); await selectTrack(id); go("crear"); showStep(state.client ? 2 : 1); }

function fichaWeb(body, name, info) {
  const site = info.site;
  body.innerHTML = `<section class="card2 webcard"><div class="wz-card-h"><h3>Web del cliente</h3></div>
    <p class="hint">Pega la dirección de la web (o <code>http://localhost:3000</code> si la tienes corriendo). La factory la abre como un móvil, saca capturas, <b>graba un recorrido haciendo scroll</b> y toma colores, tipografías, logo y fotos de productos. Solo lee páginas públicas: no inicia sesión ni envía formularios.</p>
    <form class="row" id="siteForm" style="margin:0"><input id="siteUrl" placeholder="https://tu-web.com" style="flex:1;min-width:220px" /><label class="hint"><input type="checkbox" id="siteRec" checked style="width:auto" /> grabar recorridos</label><button class="btn primary" id="siteBtn">${site ? "Volver a capturar" : "Importar de la web"}</button></form>
    <div id="siteProg" hidden><div class="progress"><div id="siteBar"></div></div><b class="hint" id="sitePhase"></b></div>
    <div id="siteInfo"></div></section>`;
  bindSite(name, site);
  if (!site) { const u = state.fichaData?.profile?.web; if (u && !$("#siteUrl").value) $("#siteUrl").value = u; }
}

function fichaContent(body, name, info, songs) {
  const have = info.slots;
  const folders = [...new Set([...Object.keys(have), ...SUGGESTED])].filter((f) => !f.startsWith("."));
  body.innerHTML = `
    <div class="toolbar">
      <div class="dropmenu"><button class="btn violet-solid" id="addBtn">＋ Añadir contenido ⌄</button>
        <div class="menu" hidden id="addMenu"><button data-a="files">Subir archivos…</button><button data-a="dir">Subir una carpeta…</button><button data-a="web">Importar de la web</button><button data-a="dl">Descargar un video por enlace</button><button data-a="folder">Crear carpeta…</button></div></div>
      <div class="seg2"><button data-m="cards" class="${state.fview !== "list" ? "on" : ""}" title="Carpetas">▦</button><button data-m="list" class="${state.fview === "list" ? "on" : ""}" title="Todo el contenido">☰</button></div>
      <form class="row" id="newFolder" hidden style="margin:0"><input id="folderName" placeholder="Nueva carpeta, p. ej. promociones" /><button class="btn">Crear carpeta</button></form>
      <span class="hint grow"></span>
    </div>
    <div id="dlCard" hidden></div>
    <div class="dropbanner" id="dropAll"><span class="ic">✦</span><div><b>Arrastra archivos o carpetas aquí</b><span class="hint">Cada subcarpeta se guarda con su nombre; <code>audio/</code> va a la música del cliente.</span></div><span class="grow"></span><button class="btn" type="button">Explorar</button></div>
    <div class="folder-cards" id="fCards"></div>
    <div id="slots"></div>
    <section class="card2" id="fSongs"></section>`;
  const menu = $("#addMenu");
  $("#addBtn").onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; };
  menu.onclick = (e) => {
    const a = e.target.closest("button")?.dataset.a; if (!a) return; menu.hidden = true;
    if (a === "files") pickFiles(null, false); else if (a === "dir") pickFiles(null, true); else if (a === "web") fichaTab("web");
    else if (a === "dl") showDl(name); else if (a === "folder") { $("#newFolder").hidden = false; $("#folderName").focus(); }
  };
  $$(".seg2 button", body).forEach((b) => (b.onclick = () => { state.fview = b.dataset.m; state.openFolder = null; fichaTab("contenido"); }));
  $("#newFolder").onsubmit = async (e) => { e.preventDefault(); const f = slug($("#folderName").value); if (!f) return; await api("/api/media/folder", { project: name, folder: f }); openClient(name); };
  bindDrop($("#dropAll"), null);
  $("#dropAll .btn").onclick = (e) => { e.stopPropagation(); pickFiles(null, true); };
  const cards = $("#fCards");
  if (state.fview === "list") cards.hidden = true;
  else for (const f of folders) {
    const files = have[f] ?? [], first = files.find((x) => !/\.(mp4|mov|webm|svg)$/i.test(x)), vid = files.find((x) => /\.(mp4|mov|webm)$/i.test(x));
    const b = document.createElement("button"); b.className = "fcard" + (state.openFolder === f ? " on" : "");
    b.innerHTML = `<div class="fh"><b></b><small></small></div><div class="fcover"><span class="tagc"></span></div><div class="ff"><span></span><span></span></div>`;
    $("b", b).textContent = `${f}/`; $("small", b).textContent = `${files.length} item${files.length === 1 ? "" : "s"}`;
    const cv = $(".fcover", b);
    if (first) cv.style.backgroundImage = `url("${mediaUrl(name, f, first)}")`;
    else if (vid) cv.insertAdjacentHTML("afterbegin", `<video muted preload="metadata" src="${mediaUrl(name, f, vid)}#t=0.1"></video>`);
    else cv.insertAdjacentHTML("beforeend", '<span class="hint" style="display:grid;place-items:center;height:100%">Vacía · suelta archivos</span>');
    const nv = files.filter((x) => /\.(mp4|mov|webm)$/i.test(x)).length, ni = files.length - nv;
    $(".tagc", b).textContent = nv && !ni ? "VIDEO" : nv ? "FOTOS + VIDEO" : f === "logo" ? "LOGO" : "FOTOS"; if (nv) $(".tagc", b).classList.add("v");
    if (!files.length) $(".tagc", b).hidden = true;
    const sp = $$(".ff span", b); sp[0].textContent = `${ni} foto${ni === 1 ? "" : "s"}${nv ? ` · ${nv} video${nv === 1 ? "" : "s"}` : ""}`; sp[1].textContent = f === "logo" ? "marca" : "";
    b.onclick = () => { state.openFolder = state.openFolder === f ? null : f; fichaTab("contenido"); setTimeout(() => $("#slots")?.scrollIntoView({ behavior: "smooth", block: "start" }), 30); };
    cards.append(b);
  }
  const show = state.fview === "list" ? folders : state.openFolder ? [state.openFolder] : [];
  renderSlots(name, have, show);
  const sg = $("#fSongs");
  sg.innerHTML = `<div class="wz-card-h"><h3>Canciones de marca</h3><span class="hint">Sincronización por beats configurada para ${esc(name)}</span><button class="linkbtn" data-go="musica">Administrar música →</button></div><div id="fsl"></div>`;
  if (!songs.length) $("#fsl").innerHTML = '<p class="hint">Aún sin música de marca. Compón una con IA desde Música.</p>';
  songs.slice(0, 3).forEach((t) => $("#fsl").append(songRow(t)));
  if (state.ficha?.dl) { showDl(name, state.ficha.dl); state.ficha = {}; }
}

function showDl(name, url, opts = {}) {
  const box = opts.box ?? $("#dlCard"); box.hidden = false;
  $$("#v-cliente #dlCard, #v-reel #rDl").forEach((b) => { if (b !== box) b.innerHTML = ""; });
  box.innerHTML = `<section class="card2 webcard"><div class="wz-card-h"><h3>Descargar un video por enlace</h3>${opts.noClose ? "" : '<button class="linkbtn" id="dlClose">Cerrar</button>'}</div>
    <p class="hint">Pega el enlace de un video de YouTube, Instagram, TikTok, Facebook o X, o búscalo. ${opts.standalone ? "Se guarda en <code>downloads/</code>, sin cliente" : "Se guarda en <code>clips/</code> de este cliente"} (máx. 1080p) y puedes elegir solo un tramo. Descarga solo lo que sea tuyo, del cliente o tenga permiso.</p>
    ${opts.standalone ? '<label class="hint" style="display:flex;gap:8px;align-items:center;margin:0 0 8px"><input type="checkbox" id="dlAudio" style="width:auto" /> Solo el audio (m4a), para usarlo como música</label>' : ""}
    <form class="row" id="dlForm" style="margin:0"><input id="dlUrl" placeholder="https://www.youtube.com/watch?v=…" style="flex:1;min-width:220px"><button class="btn primary" id="dlBtn">Descargar todo</button><button class="btn" id="dlPick" type="button">✂ Elegir fragmento</button></form>
    <form class="row" id="dlSearch" style="margin:8px 0 0"><input id="dlQ" placeholder="…o busca un video: p. ej. «bad bunny tití me preguntó»" style="flex:1;min-width:220px"><button class="btn">Buscar</button></form>
    <div id="dlPicker" class="picker" hidden>
      <div class="pk-title"><b id="pkTitle"></b><span class="hint" id="pkInfo"></span></div>
      <video id="pkVideo" controls playsinline preload="auto"></video>
      <div class="pk-range"><div class="pk-sel" id="pkSel"></div><input type="range" id="pkA" min="0" max="1" step="0.1" value="0" /><input type="range" id="pkB" min="0" max="1" step="0.1" value="1" /></div>
      <div class="row pk-row"><button class="btn" id="pkSetA" type="button">⇤ Inicio aquí</button><b class="tnum" id="pkTimes"></b><button class="btn" id="pkSetB" type="button">Fin aquí ⇥</button><label class="hint"><input type="checkbox" id="pkLoop" checked style="width:auto" /> repetir el tramo</label></div>
      <div class="row pk-row"><button class="btn" id="pkPlay" type="button">▶ Escuchar el tramo</button><button class="btn primary" id="pkGo" type="button">Descargar fragmento</button><button class="btn" id="pkCancel" type="button">Cancelar</button></div>
    </div>
    <div id="dlResults" class="dl-results"></div>
    <div id="dlProg" hidden><div class="progress"><div id="dlBar"></div></div><div class="row" style="margin:6px 0 0;gap:10px"><b class="hint" id="dlPhase"></b><button class="linkbtn" id="dlCancel" type="button">Cancelar</button></div></div></section>`;
  if ($("#dlClose")) $("#dlClose").onclick = () => (box.hidden = true);
  bindDownload(name, opts);
  if (url) { $("#dlUrl").value = url; }
  $("#dlUrl").focus(); box.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
