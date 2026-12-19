
// Pulido de UX: iconos SVG en vez de emojis, anuncios para lector de pantalla y página actual en el menú.
(() => {
  const S = (d) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const ICONS = {
    clap: S('<path d="M4 9h16v10a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="m4 9 2.5-5 3 1L7 9M11 6l3 1-2.5 2M15.5 7.5 20 9"/>'),
    film: S('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>'),
    spark: S('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>'),
    cloud: S('<path d="M7 18a4 4 0 0 1-.6-7.96A6 6 0 0 1 18 9.5a4.2 4.2 0 0 1-.5 8.5z"/>'),
    music: S('<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>'),
    mic: S('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>'),
    up: S('<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>'),
    repeat: S('<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>'),
    ok: S('<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>'),
    image: S('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m21 16-5-5-9 9"/>'),
    pencil: S('<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/>'),
    help: S('<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7M12 17h.01"/>'),
    heart: S('<path d="M12 20s-7-4.4-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.6-9 9-9 9z"/>'),
    zap: S('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'),
    search: S('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
    bulb: S('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>'),
    cam: S('<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>'),
    warn: S('<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>'),
    book: S('<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M8 7h7"/>'),
    trash: S('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>'),
    save: S('<path d="M5 3h11l4 4v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M8 3v5h7V3M8 21v-7h8v7"/>'),
    cut: S('<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/>'),
    head: S('<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="7" rx="1.5"/><rect x="17" y="14" width="4" height="7" rx="1.5"/>'),
    tool: S('<path d="M14.7 6.3a4 4 0 0 0 5 5L21 12.6 12.6 21a2.1 2.1 0 0 1-3-3L18 9.6z"/><path d="m15 5 4 4"/>'),
    sliders: S('<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'),
    eye: S('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    tag: S('<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>'),
    pen: S('<path d="M3 21l3-1 13-13a2.1 2.1 0 0 0-3-3L3 17z"/><path d="m14 6 4 4"/>'),
  };
  const MAP = { "🎬": "clap", "🎞": "film", "✨": "spark", "☁": "cloud", "🎵": "music", "🎙": "mic", "📤": "up", "🔁": "repeat", "✅": "ok", "🖼": "image", "✏": "pencil", "✎": "pencil", "📝": "pencil", "❓": "help", "💜": "heart", "⚡": "zap", "🔎": "search", "💡": "bulb", "🎥": "cam", "⚠": "warn", "✍": "pen", "📖": "book", "🗑": "trash", "💾": "save", "✂": "cut", "🎧": "head", "🎤": "mic", "🎶": "music", "🛠": "tool", "🎛": "sliders", "👁": "eye", "🏷": "tag" };
  const st = document.createElement("style");
  st.textContent = Object.entries(ICONS).map(([k, v]) => `.ic[data-i="${k}"]{--m:url("data:image/svg+xml,${encodeURIComponent(v)}")}`).join("\n");
  document.head.append(st);
  const RE = new RegExp(`(${Object.keys(MAP).join("|")})\\uFE0F?`, "gu");
  const RT = new RegExp(RE.source, "u");
  const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "OPTION", "TITLE", "INPUT", "SELECT", "NOSCRIPT"]);
  function convert(root) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: (n) => { const p = n.parentElement; return !p || SKIP.has(p.tagName) || p.classList.contains("ic") || p.isContentEditable || !RT.test(n.data) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; } });
    RE.lastIndex = 0;
    const nodes = []; while (w.nextNode()) nodes.push(w.currentNode);
    for (const n of nodes) {
      RE.lastIndex = 0; const frag = document.createDocumentFragment(); let last = 0, m; const t = n.data;
      while ((m = RE.exec(t))) {
        if (m.index > last) frag.append(t.slice(last, m.index));
        const s = document.createElement("span"); s.className = "ic"; s.dataset.i = MAP[m[1]]; s.setAttribute("aria-hidden", "true"); s.textContent = m[0]; frag.append(s);
        last = m.index + m[0].length;
      }
      if (last < t.length) frag.append(t.slice(last));
      n.replaceWith(frag);
    }
  }
  let pend = new Set(), raf = 0;
  const flush = () => { raf = 0; const items = [...pend]; pend = new Set(); for (const el of items) if (el.isConnected) convert(el); };
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === "characterData") { const p = m.target.parentElement; if (p && !p.classList.contains("ic")) pend.add(p); }
      else for (const n of m.addedNodes) { if (n.nodeType === 1 && !n.classList?.contains("ic")) pend.add(n); else if (n.nodeType === 3 && n.parentElement && !n.parentElement.classList.contains("ic")) pend.add(n.parentElement); }
    }
    if (pend.size && !raf) raf = requestAnimationFrame(flush);
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
  convert(document.body);

  // Lectores de pantalla: avisos del toast y página actual del menú.
  const t = document.getElementById("toast"); if (t) { t.setAttribute("role", "status"); t.setAttribute("aria-live", "polite"); }
  const nav = document.querySelector(".nav2");
  const mark = () => nav?.querySelectorAll("button").forEach((b) => (b.classList.contains("on") ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  if (nav) { new MutationObserver(mark).observe(nav, { attributes: true, subtree: true, attributeFilter: ["class"] }); mark(); }
  // Enlace para saltar el menú con teclado.
  const sk = document.createElement("a"); sk.className = "skip"; sk.href = "#main"; sk.textContent = "Saltar al contenido";
  sk.onclick = (e) => { e.preventDefault(); const m = document.getElementById("main"); m.setAttribute("tabindex", "-1"); m.focus(); };
  document.body.prepend(sk);
  // Indicadores de carga: barra superior mientras hay peticiones y rueda en el botón que las lanzó.
  const bar = document.createElement("div"); bar.id = "ux-bar"; bar.setAttribute("role", "progressbar"); bar.setAttribute("aria-label", "Cargando"); bar.hidden = true; document.body.prepend(bar);
  let busy = 0, lastBtn = null, barT = 0;
  addEventListener("click", (e) => { lastBtn = e.target.closest("button.btn, button.primary, button.big"); }, true);
  const f0 = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = String(input?.url ?? input), poll = /\/api\/(status|post\/status|runs|estado|reverse\/status|film\/runs)/.test(url);
    const post = (init?.method ?? input?.method ?? "GET").toUpperCase() !== "GET", btn = post && !poll ? lastBtn : null;
    if (!poll) { busy++; clearTimeout(barT); barT = setTimeout(() => { if (busy) bar.hidden = false; }, 250); }
    if (btn && !btn.classList.contains("is-loading")) { btn.classList.add("is-loading"); btn.setAttribute("aria-busy", "true"); }
    const fin = () => { if (!poll && --busy <= 0) { busy = 0; clearTimeout(barT); bar.hidden = true; } if (btn) { btn.classList.remove("is-loading"); btn.removeAttribute("aria-busy"); } };
    return f0(input, init).finally(fin);
  };
  // Procesos por pasos: las pantallas con tarjetas numeradas («1 · …», «2 · …») muestran un paso a la vez.
  const STEP_VIEWS = ["guion", "clip", "voz", "collage"], stepNow = {};
  const stepify = (view) => {
    const sec = document.getElementById("v-" + view); if (!sec || sec.hidden) return;
    const num = /^\s*\d+\s*[·.]\s*/;
    const cards = [...sec.children].filter((e) => e.matches("section.card2") && num.test(e.querySelector("h3")?.textContent ?? ""));
    const old = sec.querySelector(":scope > .st-wrap"), key = cards.map((c) => c.querySelector("h3").textContent).join("|");
    if (cards.length < 2) { old?.remove(); sec.querySelector(":scope > .st-nav")?.remove(); return; }
    if (old && old.dataset.key === key && cards.every((c) => c.isConnected)) return;
    old?.remove(); sec.querySelector(":scope > .st-nav")?.remove();
    const names = cards.map((c) => c.querySelector("h3").textContent.replace(num, "").trim());
    const wrap = document.createElement("div"); wrap.className = "st-wrap"; wrap.dataset.key = key;
    wrap.innerHTML = `<ol class="stepper">${names.map((n, i) => `${i ? '<li class="sep"></li>' : ""}<li data-step="${i + 1}" tabindex="0" role="button"><i>${i + 1}</i><span></span></li>`).join("")}</ol>`;
    wrap.querySelectorAll("li[data-step] span").forEach((s, i) => (s.textContent = names[i]));
    const nav = document.createElement("div"); nav.className = "st-nav";
    nav.innerHTML = '<button class="btn" type="button" data-a="prev">← Atrás</button><span class="grow"></span><button class="btn primary" type="button" data-a="next"></button>';
    const anchor = sec.querySelector(":scope > .chips") ?? sec.querySelector(":scope > .page-h");
    (anchor ?? cards[0]).after(wrap); cards.at(-1).after(nav);
    const extras = [...sec.children].filter((e) => e.matches("section.card2") && !cards.includes(e));
    const show = (n) => {
      n = Math.max(1, Math.min(cards.length, n)); stepNow[view] = n;
      cards.forEach((c, i) => c.classList.toggle("st-hide", i + 1 !== n));
      extras.forEach((c) => c.classList.toggle("st-hide", n !== 1));
      wrap.querySelectorAll("li[data-step]").forEach((li) => { const i = +li.dataset.step; li.classList.toggle("on", i === n); li.classList.toggle("done", i < n); li.setAttribute("aria-current", i === n ? "step" : "false"); });
      nav.querySelector('[data-a="prev"]').hidden = n === 1;
      const nx = nav.querySelector('[data-a="next"]'); nx.hidden = n === cards.length; nx.textContent = `Siguiente: ${names[n] ?? ""} →`;
    };
    wrap.onclick = (e) => { const li = e.target.closest("li[data-step]"); if (li) { show(+li.dataset.step); wrap.scrollIntoView({ block: "start", behavior: "smooth" }); } };
    wrap.onkeydown = (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches("li[data-step]")) { e.preventDefault(); e.target.click(); } };
    nav.onclick = (e) => { const a = e.target.closest("[data-a]")?.dataset.a; if (a) { show((stepNow[view] ?? 1) + (a === "next" ? 1 : -1)); wrap.scrollIntoView({ block: "start", behavior: "smooth" }); } };
    show(stepNow[view] ?? 1);
  };
  for (const v of STEP_VIEWS) {
    const sec = document.getElementById("v-" + v); if (!sec) continue;
    let r = 0; new MutationObserver(() => { if (!r) r = requestAnimationFrame(() => { r = 0; stepify(v); }); }).observe(sec, { childList: true, attributes: true, attributeFilter: ["hidden"] });
    stepify(v);
  }
  // Ronda 2: estado de botones/pestañas para lectores, título por pantalla y atajo de búsqueda.
  const main = document.getElementById("main");
  const sync = () => {
    main?.querySelectorAll(".pillbtn, .mk-seg button").forEach((b) => b.setAttribute("aria-pressed", b.classList.contains("on")));
    main?.querySelectorAll(".subtabs").forEach((t) => { t.setAttribute("role", "tablist"); t.querySelectorAll("button").forEach((b) => { b.setAttribute("role", "tab"); b.setAttribute("aria-selected", b.classList.contains("on")); }); });
    const on = nav?.querySelector("button.on"); const h = main?.querySelector(".view:not([hidden]) h1")?.textContent?.trim();
    document.title = [h || on?.textContent.trim(), "Video Factory"].filter(Boolean).join(" · ");
  };
  let sr = 0; const later = () => { if (!sr) sr = requestAnimationFrame(() => { sr = 0; sync(); }); };
  if (main) { new MutationObserver(later).observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden"] }); sync(); }
  const q = document.getElementById("gQ");
  if (q) {
    const k = document.createElement("kbd"); k.textContent = /Mac/.test(navigator.platform) ? "⌘K" : "Ctrl K"; q.parentElement.append(k);
    addEventListener("keydown", (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
      if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") || (e.key === "/" && !typing)) { e.preventDefault(); q.focus(); q.select(); }
      else if (e.key === "Escape" && document.activeElement === q) q.blur();
    });
  }
})();
