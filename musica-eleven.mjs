// Canciones originales con Eleven Music (tu cuenta de ElevenLabs): instrumentales, con letra de la IA o con TU letra.
// La licencia depende del plan con el que se crea cada canción (https://elevenlabs.io/music-terms): por eso se anota en su ficha.
import { pedir, cuenta, mal } from "./clonar-voz.mjs";

const MODELO = "music_v2_5";
const VERSO_MIN = 2; // segundos por verso: con menos, la letra no cabe

/** Letra → secciones. Una línea en blanco o un «[Coro]» empieza una sección nueva (máximo 30 versos cada una, límite de la API). */
export function secciones(letra) {
  const out = []; let cur = null;
  for (const raw of String(letra).split(/\r?\n/)) {
    const l = raw.trim(), tag = l.match(/^\[(.{1,100})\]$/);
    if (tag) { cur = { nombre: tag[1], versos: [] }; out.push(cur); continue; }
    if (!l) { if (cur?.versos.length) cur = null; continue; }
    if (l.length > 200) throw mal(`Este verso es demasiado largo (máximo 200 letras): «${l.slice(0, 60)}…»`);
    if (!cur || cur.versos.length >= 30) { cur = { nombre: cur?.nombre ?? "Verse", versos: [] }; out.push(cur); }
    cur.versos.push(l);
  }
  return out;
}

/** Plan de composición: reparte la duración entre las secciones según sus versos (cada una de 3 a 120 s). */
export function plan({ letra, idea, segundos }) {
  const secs = secciones(letra), versos = secs.reduce((n, s) => n + s.versos.length, 0);
  if (!versos) throw mal("Escribe la letra de la canción.");
  const minimo = Math.max(versos * VERSO_MIN, secs.length * 3);
  if (segundos < minimo) throw mal(`Esa letra necesita al menos ${minimo} segundos: alarga la canción o acorta la letra.`);
  const peso = (s) => Math.max(2, s.versos.length), total = secs.reduce((n, s) => n + peso(s), 0);
  const estilos = idea.split(/[,;\n.]+/).map((x) => x.trim()).filter(Boolean).slice(0, 12);
  return { chunks: secs.map((s) => ({
    text: [`[${s.nombre}]`, ...s.versos].join("\n"), positive_styles: estilos, negative_styles: [],
    duration_ms: Math.round(Math.min(120, Math.max(3, (segundos * peso(s)) / total)) * 1000),
  })) };
}

/** voz: "instrumental" | "es" | "en" (la IA escribe la letra) | "letra" (la tuya) → { audio, letra, licencia } */
export async function componer({ idea, voz, letra, segundos }) {
  idea = String(idea ?? "").trim().slice(0, 1500);
  if (idea.length < 3) throw mal("Describe cómo debe sonar la canción.");
  segundos = Math.min(300, Math.max(10, Number(segundos) || 60));
  const propia = voz === "letra";
  const pedido = propia ? { composition_plan: plan({ letra: String(letra ?? "").slice(0, 6000), idea, segundos }) }
    : { music_length_ms: Math.round(segundos * 1000), force_instrumental: !["es", "en"].includes(voz),
        prompt: voz === "es" ? `${idea}\nVocals and lyrics in Spanish.` : voz === "en" ? `${idea}\nVocals and lyrics in English.` : idea };
  // 128 kbps: 192 exige el plan Pro.
  const r = await pedir("/v1/music?output_format=mp3_44100_128", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model_id: MODELO, ...pedido }), ms: 600000 });
  const audio = Buffer.from(await r.arrayBuffer());
  if (audio.length < 1000) throw mal("ElevenLabs no devolvió una canción válida.", 502);
  const c = await cuenta();
  return { audio, letra: propia ? secciones(letra).filter((s) => s.versos.length).map((s) => s.versos.join("\n")).join("\n\n") : null,
    licencia: `Eleven Music, plan ${c?.plan ?? "sin confirmar"} (ver elevenlabs.io/music-terms)` };
}
