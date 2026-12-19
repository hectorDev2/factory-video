


// «Video con IA» necesita un agente que escriba archivos: Claude Code o ChatGPT (Codex).
const agentOptions = () => (state.ai?.options ?? []).filter((o) => /^(claude|codex):/.test(o.value)).map((o) => ({ ...o, label: o.value.startsWith("codex:") ? `${o.label} · experimental` : o.label }));
const normSpec = (v) => (!v ? "claude:sonnet" : v.includes(":") ? v : `claude:${v}`);
const agentOptionsHtml = (selected) => { const want = normSpec(selected), list = agentOptions(), pick = list.some((o) => o.value === want) ? want : list[0]?.value; return list.map((o) => `<option value="${esc(o.value)}"${o.value === pick ? " selected" : ""}>${esc(o.label)}</option>`).join(""); };
const aiLabel = (m) => { const [p, ...r] = normSpec(m).split(":"), model = r.join(":"); return `${{ claude: "Claude", codex: "ChatGPT", gemini: "Gemini" }[p] ?? p}${model ? " " + model[0].toUpperCase() + model.slice(1) : ""}`; };

// ===================== IA elegible (Claude, ChatGPT, Gemini) =====================
const aiOptionsHtml = (selected) => (state.ai?.options ?? []).map((o) => `<option value="${esc(o.value)}"${o.value === selected ? " selected" : ""}>${esc(o.label)}</option>`).join("");
const aiDefault = () => { const t = state.ai?.text; return state.ai?.options?.some((o) => o.value === t) ? t : state.ai?.options?.[0]?.value ?? "claude:sonnet"; };
