
// ----- lo que se está generando (en la galería) y la insignia del menú -----
async function pollRuns() {
  let runs; try { runs = (await api("/api/runs")).runs; } catch { return; }
  const was = new Set(state.runs.filter(isActive).map((r) => r.id));
  state.runs = runs;
  const finished = runs.filter((r) => was.has(r.id) && r.status === "listo");
  if (finished.length) { toast(`Video listo: ${finished.map((r) => r.name).join(", ")}`); await loadVideos(); refreshVideosView(); }
  const act = runs.filter(isActive).length, bad = visibleRuns().filter((r) => r.status === "falló").length;
  $("#bellTxt").textContent = act ? `${act} en proceso${bad ? ` · ${bad} sin terminar` : ""}` : bad ? `${bad} sin terminar` : "Sin procesos";
  $("#bell").classList.toggle("busy", !!act);
  if (state.tab === "inicio" && $("#sP")) $("#sP").textContent = act;
  drawRuns();
}
function visibleRuns() {
  return state.runs.filter((r) => isActive(r) || (r.status === "falló" && (r.project || r.kind === "lyrics")));
}
function drawRuns() { $$(".runs-box").forEach(drawRunsInto); drawTools(); }
function drawTools() {
  const t = state.tools ?? {}, cards = [];
  for (const [k, label] of [["ffmpeg", "ffmpeg"], ["whisper", "whisper-cpp"], ["ytdlp", "yt-dlp"], ["claude", "Claude Code"]]) if (t[k] && !t[k].ok) cards.push(`<div class="tool-card bad"><b>Falta ${label}</b><code>${esc(t[k].fix)}</code><span class="hint">Ejecútalo en tu terminal y recarga la página.</span></div>`);
  const lim = state.runs.find((r) => r.status === "falló" && r.limit && Date.now() - (r.finishedAt ?? 0) < 5 * 3600e3);
  if (lim) cards.push(`<div class="tool-card"><b>Claude: cuota temporal</b><span class="hint">Tu plan se reinicia ${esc(lim.limit)}. Lo avanzado está guardado.</span></div>`);
  $$(".tool-cards").forEach((b) => (b.innerHTML = cards.join("")));
}
function drawRunsInto(box) {
  const list = visibleRuns().filter((r) => box.id !== "fRuns" || r.client === state.client);
  box.innerHTML = list.length ? "" : '<p class="hint">Sin procesos activos.</p>';
  for (const r of list) {
    const row = document.createElement("div"); row.className = "runrow";
    const bad = r.status === "falló" || r.status === "por aprobar", wait = r.status === "por aprobar";
    const reset = r.limit && Date.now() - (r.finishedAt ?? 0) > 5 * 3600e3;
    row.innerHTML = `<div class="rr-top"><b></b><span class="chip"></span></div>${bad ? '<span class="hint"></span>' : '<div class="progress thin"><div></div></div><span class="hint"></span>'}<div class="rr-actions"></div>`;
    $("b", row).textContent = `${r.client} · ${r.name}`;
    const chip = $(".chip", row);
    chip.textContent = wait ? "Por aprobar" : r.stalled ? "Parece trabado" : r.retryAt && bad ? `Se retoma ${new Date(r.retryAt).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" })}` : bad ? (r.limit ? (reset ? "Listo para continuar" : `Pausado · vuelve ${r.limit.split(" (")[0]}`) : "Sin terminar") : r.status === "en cola" ? "En cola" : `${Math.round(r.pct)}%`;
    chip.classList.add(wait || (r.retryAt && bad) ? "on" : bad ? (r.limit && !reset ? "on" : reset ? "ok" : "bad") : "on");
    if (!bad) $(".progress div", row).style.width = `${r.pct}%`;
    const ago = (t) => { const s = Math.max(0, Math.round((Date.now() - t) / 1000)); return s < 90 ? `${s} s` : `${Math.round(s / 60)} min`; };
    const debug = !bad && r.status === "trabajando" ? `${r.alive ? "🟢 Activo" : "🔴 Sin proceso"}${r.updatedAt ? ` · última señal hace ${ago(r.updatedAt)}` : ""}${r.startedAt ? ` · lleva ${ago(r.startedAt)}` : ""}${r.last ? ` · ${r.last.slice(0, 60)}` : ""}` : "";
    $(".hint", row).textContent = wait ? (r.stage === "storyboard" ? "El storyboard (un dibujo por escena) espera tu visto bueno antes de construir." : "La historia y la dirección esperan tu visto bueno antes de construir.") : r.retryAt && bad ? "Codex llegó a su límite de uso. Lo hecho está guardado y la película se retoma sola a esa hora (con la app abierta)." : bad ? (r.limit ? (reset ? "Tu plan de Claude ya debería haberse reiniciado. Lo hecho está guardado: pulsa «Continuar con Claude»." : "Tu plan de Claude llegó a su límite. Lo hecho está guardado.") : (r.error ?? "")) : r.phase ?? "";
    const acts = $(".rr-actions", row);
    if (debug) row.insertAdjacentHTML("beforeend", '<span class="hint rr-debug"></span>'), ($(".rr-debug", row).textContent = debug);
    if (bad || r.stalled) {
      const mk = (label, fn, primary) => { const b = document.createElement("button"); b.className = "btn" + (primary ? " primary" : ""); b.textContent = label; b.onclick = fn; acts.append(b); };
      if (wait) {
        mk("✅ Aprobar y construir", async () => { try { await api("/api/film/approve", { id: r.id }); toast("Construyendo la película…"); pollRuns(); } catch (e) { toast(e.message, true); } }, true);
        if (r.stage === "storyboard") mk("🖼 Ver el storyboard", () => window.open(`/api/film/board?id=${enc(r.id)}`, "_blank"));
        else mk("👁 Ver la historia", async () => { try { const d = await api("/api/generate/status?id=" + encodeURIComponent(r.id)); const w = window.open("", "_blank"); if (w) { w.document.title = r.name; const pre = w.document.createElement("pre"); pre.style.cssText = "white-space:pre-wrap;font:15px/1.5 system-ui;max-width:760px;margin:24px auto"; pre.textContent = d.review || ""; w.document.body.append(pre); } } catch (e) { toast(e.message, true); } });
        mk("✏️ Pedir cambios", async () => { const sb = r.stage === "storyboard"; const notes = prompt(sb ? "¿Qué cambiarías del storyboard? (di el número del panel)" : "¿Qué cambiarías de la historia?"); if (!notes?.trim()) return; try { await api("/api/film/approve", { id: r.id, notes }); toast(sb ? "Codex rehace esos paneles…" : "Claude rehace la historia…"); pollRuns(); } catch (e) { toast(e.message, true); } });
        mk("Descartar", async () => { try { await api("/api/runs/dismiss", { id: r.id }); pollRuns(); } catch (e) { toast(e.message, true); } });
      } else {
      if (r.canResume) mk("▶ Continuar la película", async () => { try { await api("/api/film/continue", { id: r.id }); toast("Retomando la película…"); pollRuns(); } catch (e) { toast(e.message, true); } }, true);
      if (r.kind !== "lyrics" && r.kind !== "film" && r.kind !== "flow" && bad) mk("Continuar con Claude", async () => { try { await api("/api/generate/continue", { id: r.id, model: localGet("factory.model") ?? "sonnet" }); toast("Claude continúa…"); pollRuns(); } catch (e) { toast(e.message, true); } }, true);
      if (r.kind !== "lyrics" && r.kind !== "film" && r.kind !== "flow" && bad) mk("Renderizar como está", () => renderAsIs(r, false));
      mk("Descartar", async () => { try { await api("/api/runs/dismiss", { id: r.id }); pollRuns(); } catch (e) { toast(e.message, true); } });
      }
    }
    if (!bad) {
      const b = document.createElement("button"); b.className = "btn danger"; b.textContent = r.status === "en cola" ? "✕ Quitar de la cola" : "✕ Cancelar";
      b.onclick = async () => {
        if (!confirm(`¿Cancelar «${r.name}»? Se detiene ahora; lo que ya se hizo queda guardado.`)) return;
        b.disabled = true; b.textContent = "Cancelando…";
        try { await api("/api/runs/cancel", { id: r.id }); toast("Proceso cancelado"); pollRuns(); } catch (e) { toast(e.message, true); b.disabled = false; b.textContent = "✕ Cancelar"; }
      };
      acts.append(b);
    }
    box.append(row);
  }
}
