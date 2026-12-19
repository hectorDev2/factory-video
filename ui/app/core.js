
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const state = { tracks: [], templates: [], jobs: [], track: null, peaks: null, start: 0, dur: 6, template: null, playing: false, tab: "inicio", videos: [], runs: [], vClient: null, vNet: "", vSel: new Set(), vSelMode: false };
const audio = new Audio();
audio.preload = "auto";

const fmt = (t) => { t = Math.max(0, t); const m = Math.floor(t / 60); const s = (t - m * 60).toFixed(2).padStart(5, "0"); return `${m}:${s}`; };
const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function toast(msg, err) {
  const t = $("#toast"); t.textContent = msg; t.className = "show" + (err ? " err" : "");
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = ""), err ? 6000 : 2600);
}
async function api(url, data) {
  const res = await fetch(url, data ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) } : undefined);
  const out = await res.json();
  if (!res.ok || out.error) throw new Error(out.error || res.statusText);
  return out;
}
