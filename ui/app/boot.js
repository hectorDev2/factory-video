
// Si la interfaz o el servidor cambian, avisa para recargar (evita usar una página vieja sin saberlo).
let knownVersion = null;
setInterval(async () => {
  try {
    const v = await api("/api/version"), key = `${v.version}:${v.ui}`;
    if (knownVersion && key !== knownVersion && !$("#updateBar")) {
      document.body.insertAdjacentHTML("afterbegin", '<div id="updateBar">Hay una versión nueva de la interfaz <button onclick="location.reload()">Recargar</button></div>');
    }
    knownVersion ??= key;
  } catch {}
}, 5000);

setInterval(pollRuns, 3000);
function route() {
  const h = location.hash; let m;
  if ((m = h.match(/^#\/cliente\/(.+)$/))) { state.client = decodeURIComponent(m[1]); return go("cliente"); }
  if ((m = h.match(/^#\/(\w+)/)) && VIEWS.includes(m[1])) return go(m[1]);
  const old = new URLSearchParams(h.slice(1));
  if (old.get("c")) { state.client = old.get("c"); return go("cliente"); }
  if (old.has("videos") || old.has("v")) return go("videos");
  go("inicio");
}
// ---------- selectores de imagen y video ----------
const peso = (n) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`);
function filePick(inp) {
  inp.dataset.pick = "1";
  const acepta = inp.accept, que = /audio/.test(acepta) ? (/video/.test(acepta) ? "audios o videos" : inp.multiple ? "audios" : "audio") : /image/.test(acepta) ? (inp.multiple ? "imágenes" : "imagen") : inp.multiple ? "videos" : "video";
  const box = document.createElement("span"); box.className = "filepick";
  box.innerHTML = `<span class="fp-thumb"></span><span class="fp-t"><b></b><small></small></span><button type="button" class="btn fp-x" title="Quitar" aria-label="Quitar">✕</button>`;
  inp.before(box); box.prepend(inp);
  inp.setAttribute("aria-label", `Elegir ${que}`);
  const thumb = $(".fp-thumb", box); let url = null;
  const pintar = () => {
    const files = [...inp.files], f = files[0];
    if (url) URL.revokeObjectURL(url);
    url = f && /^(image|video)\//.test(f.type) ? URL.createObjectURL(f) : null;
    thumb.innerHTML = url ? (f.type.startsWith("image/") ? `<img alt="" src="${url}">` : `<video muted playsinline preload="auto" src="${url}#t=1"></video>`) : f ? "🎵" : "＋";
    $("b", box).textContent = f ? files.map((x) => x.name).join(" · ") : `Elegir ${que}`;
    $("small", box).textContent = f ? `${peso(files.reduce((n, x) => n + x.size, 0))} · clic para cambiar` : "o arrastra aquí";
    $(".fp-x", box).hidden = !f;
  };
  inp.addEventListener("change", pintar);
  inp.addEventListener("dragenter", () => box.classList.add("over"));
  inp.addEventListener("dragleave", () => box.classList.remove("over"));
  inp.addEventListener("drop", (e) => {   // al soltar, el navegador no mira «accept»: se revisa aquí
    box.classList.remove("over"); e.stopPropagation();
    const vale = (f) => acepta.split(",").some((a) => { a = a.trim().toLowerCase(); return a.startsWith(".") ? f.name.toLowerCase().endsWith(a) : a.endsWith("/*") ? f.type.startsWith(a.slice(0, -1)) : f.type === a; });
    const files = [...e.dataTransfer.files];
    if (!files.every(vale) || (!inp.multiple && files.length > 1)) { e.preventDefault(); toast(`Aquí solo va: ${que}`, true); }
  });
  $(".fp-x", box).onclick = (e) => { e.preventDefault(); inp.value = ""; inp.dispatchEvent(new Event("change")); };
  pintar();
}
const filePicks = () => $$('input[type=file]:not([data-pick])').filter((i) => /image|video|audio/.test(i.accept)).forEach(filePick);
new MutationObserver(filePicks).observe(document.body, { childList: true, subtree: true });
filePicks();

load().then(() => { route(); pollRuns(); });
