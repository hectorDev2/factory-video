
// ===================== Ajustes =====================

// ===================== Estado de la app =====================
// ===================== Reverse: de qué está compuesto un video =====================
const rv = { id: null, timer: null };
const rvUrl = (id, f) => `/api/reverse/file?id=${enc(id)}&f=${enc(f)}`;
const rvT = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

async function renderReverse() {
  const v = $("#v-reverse");
  v.innerHTML = `<div class="page-h"><div><span class="eyebrow">Biblioteca</span><h1>Reverse de video</h1><p class="hint" style="margin:6px 0 0;max-width:660px">Pega un enlace o sube un archivo y mira de qué está hecho: planos, imagen, cámara, voz, música, efectos y texto, y cómo rehacerlo aquí. Tarda varios minutos. La explicación usa tu sesión de Claude.</p></div></div>
    <section class="card2"><form id="rvForm" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
      <input id="rvUrl" placeholder="https://youtube.com/shorts/…" style="flex:1;min-width:260px" />
      <input id="rvFile" type="file" accept=".mp4,.mov,.webm,video/*" />
      <label class="hint"><input type="checkbox" id="rvIA" checked /> Explicar con IA</label>
      <button class="btn" type="submit">Analizar</button></form>
      <div id="rvJob"></div></section>
    <section class="card2" style="margin-top:14px"><div class="wz-card-h"><h3>Videos analizados</h3></div><div id="rvList" style="display:flex;gap:8px;flex-wrap:wrap"></div></section>
    <div id="rvFicha"></div>`;
  $("#rvForm").onsubmit = async (e) => {
    e.preventDefault();
    const file = $("#rvFile").files[0], verIA = $("#rvIA").checked;
    try {
      let origen = $("#rvUrl").value.trim();
      if (file) {
        const r = await (await fetch(`/api/reverse/upload?file=${enc(file.name)}`, { method: "POST", body: file })).json();
        if (r.error) throw new Error(r.error);
        origen = r.origen;
      }
      if (!origen) throw new Error("Pega un enlace o elige un archivo");
      await api("/api/reverse/start", { origen, verIA });
      rvPoll();
    } catch (err) { toast(err.message, true); }
  };
  await rvList(); rvPoll();
  if (rv.id) rvOpen(rv.id);
}

async function rvList() {
  const { items } = await api("/api/reverse/list");
  const box = $("#rvList");
  box.innerHTML = items.length ? items.map((x) => `<button type="button" class="btn" data-rv="${esc(x.id)}">${esc(x.titulo)}</button>`).join("") : `<p class="hint">Todavía no hay ninguno.</p>`;
  box.querySelectorAll("[data-rv]").forEach((b) => (b.onclick = () => rvOpen(b.dataset.rv)));
}

async function rvPoll() {
  clearTimeout(rv.timer);
  const { job } = await api("/api/reverse/status").catch(() => ({}));
  const box = $("#rvJob"); if (!box || !job) return;
  const antes = box.dataset.estado;
  box.dataset.estado = job.estado;
  box.innerHTML = job.estado === "en curso" ? `<p class="hint">Analizando… ${esc(job.paso ?? "")}</p>`
    : job.estado === "error" ? `<pre class="log">${esc(job.error)}</pre>` : "";
  if (job.estado === "en curso") rv.timer = setTimeout(() => state.tab === "reverse" && rvPoll(), 3000);
  else if (antes === "en curso") { await rvList(); if (job.id) rvOpen(job.id); }
}

async function rvOpen(id) {
  let d; try { d = await api(`/api/reverse/ficha?id=${enc(id)}`); } catch (e) { return toast(e.message, true); }
  rv.id = id;
  const m = d.medidas, capas = d.ia?.capas ?? [], que = Object.fromEntries((d.ia?.planos ?? []).map((p) => [p.n, p.que_se_ve]));
  $("#rvFicha").innerHTML = `<section class="card2" style="margin-top:14px">
    <h2 style="margin:0 0 6px">${esc(d.titulo)}</h2><p>${esc(d.ia?.en_una_frase ?? "Sin explicación de la IA todavía.")}</p>
    ${d.ia ? "" : `<button class="btn" type="button" id="rvExplicar">Explicar con IA</button>`}
    <div style="display:flex;gap:16px;flex-wrap:wrap;margin-top:10px">
      ${d.video ? `<video controls preload="metadata" src="${rvUrl(id, "video")}" style="width:220px;border-radius:10px;background:#000"></video>` : ""}
      <table style="border-collapse:collapse;font-size:13px;align-self:flex-start">${m.map(([k, val]) => `<tr><td class="hint" style="padding:3px 14px 3px 0">${esc(k)}</td><td>${esc(val)}</td></tr>`).join("")}</table>
    </div></section>
    ${capas.length ? `<div class="gu-ideas">${capas.map((c) => `<div class="gu-idea"><b>${esc(c.capa)}</b><p>${esc(c.contenido)}</p><p class="hint">Cómo rehacerlo: ${esc(c.como_hacerlo)}</p><small class="hint">Confianza ${esc(c.confianza)}</small></div>`).join("")}</div>` : ""}
    ${d.pistas.length ? `<section class="card2" style="margin-top:14px"><div class="wz-card-h"><h3>Audio separado</h3></div>${d.pistas.map((p) => `<div style="display:flex;gap:10px;align-items:center;margin-bottom:6px"><span style="width:90px">${esc(p.nombre)}</span><audio controls preload="none" src="${rvUrl(id, p.archivo)}"></audio></div>`).join("")}</section>` : ""}
    <section class="card2" style="margin-top:14px"><div class="wz-card-h"><h3>Plano por plano</h3></div><div class="gu-ideas">
      ${d.planos.map((p) => `<div class="gu-idea">${p.foto ? `<img loading="lazy" src="${rvUrl(id, p.foto)}" style="width:100%;height:200px;object-fit:contain;background:#000;border-radius:6px" />` : ""}<b>${p.n} · ${rvT(p.desde)}–${rvT(p.hasta)} (${p.dura.toFixed(1)} s)</b><p>${esc(que[p.n] ?? "")}</p><small class="hint">${esc([p.tipo, p.entra].filter(Boolean).join(" · "))}</small></div>`).join("")}
    </div></section>
    <p style="margin-top:12px">${d.informe ? `<a href="${rvUrl(id, "report.html")}" target="_blank">Abrir el informe completo (en inglés)</a>` : ""}</p>`;
  const b = $("#rvExplicar");
  if (b) b.onclick = async () => { b.disabled = true; b.textContent = "Explicando… (1–2 min)"; try { await api("/api/reverse/explicar", { id }); rvOpen(id); } catch (e) { toast(e.message, true); b.disabled = false; b.textContent = "Explicar con IA"; } };
}
