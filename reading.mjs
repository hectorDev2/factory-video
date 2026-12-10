// Modo de lectura: CÓMO se lee el material (literal, subjetivo, metafórico, ideal).
// Única fuente de verdad de las reglas de COHERENCIA de obrero (filmPrompt), director (writeDirection) y revisor (reviewVideo).
// Puro: sin IA ni disco. «literal» devuelve, byte a byte, los textos de siempre.

export const READING_MODES = ["literal", "subjetivo", "metaforico", "ideal"];
export const normReading = (m, fallback = "literal") => (READING_MODES.includes(m) ? m : fallback);

export const READING_HELP = {
  literal: "Se ve lo que el guion cuenta, tal cual: sin sueños, símbolos ni lugares que no trae.",
  subjetivo: "Se ve como lo siente el personaje: la emoción deforma color, escala y luz, sin inventar hechos.",
  metaforico: "Una sola metáfora declarada guía todo: cada escena muestra su equivalente dentro de ella.",
  ideal: "La versión embellecida u onírica de la historia: luz irreal y sueños, con los mismos hechos y orden.",
};

/** Lo que vale en cualquier modo que no sea literal. */
export const READING_INVARIANT = "Se respeta el orden del guion; cada escena se entiende sin subtítulos; no se inventan hechos ni frases habladas o escritas.";

// Textos actuales (no tocar: generate.mjs y motion-ai.mjs dependen de que literal no cambie).
const LITERAL = {
  film: "- COHERENCIA: cada plano cuenta un momento del guion (o su consecuencia directa) y quien mira entiende qué pasa sin leerlo. Nada de planos decorativos o simbólicos sueltos, sueños o lugares que el guion no trae; si un recurso visual no se entiende en 1 s, sobra. Los personajes, la casa y los objetos clave se dibujan con la MISMA función/asset en todas las escenas (mismo aspecto). En TREATMENT.md deja la tabla escena → momento del guion → qué se ve.",
  direction: "- COHERENCIA (lo que más estropea un video): cada escena cuenta un momento del material o su consecuencia directa, en orden, y quien mira entiende qué pasa sin leer el guion. Prohibidos los planos sueltos o decorativos: símbolos, sueños, objetos, lugares o personajes que el material no trae o que no se explican en la escena anterior o siguiente. Los mismos personajes, lugares y objetos se ven igual de una escena a otra.",
  review: "(7) COHERENCIA: viendo los fotogramas en orden se entiende la historia; cada escena pertenece a su momento del guion; los personajes, lugares y objetos se ven igual de una escena a otra.",
  offContext: "Una escena FUERA DE CONTEXTO es GRAVE (va a issues): no se entiende por qué está ahí, no corresponde a su momento del guion, mete objetos, lugares, símbolos o personajes que la historia no trae, o un personaje cambia de aspecto. El arreglo es rehacerla para que muestre su momento del guion con los mismos personajes y lugar.",
};

// Qué permite y qué prohíbe cada modo no literal (se añade a la invariante común).
function modeRule(mode, metaphor) {
  if (mode === "subjetivo") return {
    allow: "Lectura SUBJETIVA: el color, la escala y la luz se deforman según la emoción del personaje en cada momento (el miedo agranda las sombras, la alegría satura).",
    ban: "Siguen prohibidos los eventos, lugares o símbolos fuera del guion.",
  };
  if (mode === "metaforico") return {
    allow: `Lectura METAFÓRICA con UNA sola metáfora: «${metaphor || "(sin declarar)"}». Cada escena muestra su equivalente dentro de esa metáfora; los símbolos o lugares solo valen si derivan de ella.`,
    ban: "Prohibidas las metáforas sueltas y una segunda metáfora.",
  };
  return {
    allow: "Lectura IDEAL: la versión embellecida u onírica de la historia; se permiten sueños y luz irreal.",
    ban: "Prohibido cambiar los hechos o su orden.",
  };
}

/** → { film, direction, review, offContext } textos de regla; literal === textos actuales. */
export function readingRules(mode, { metaphor = "" } = {}) {
  const m = normReading(mode);
  if (m === "literal") return { ...LITERAL };
  const { allow, ban } = modeRule(m, String(metaphor ?? "").trim());
  const core = `${allow} ${READING_INVARIANT} ${ban}`;
  return {
    film: `- COHERENCIA: cada plano cuenta un momento del guion y quien mira entiende qué pasa sin leerlo. ${core} Los personajes, la casa y los objetos clave se dibujan con la MISMA función/asset en todas las escenas (mismo aspecto). En TREATMENT.md deja la tabla escena → momento del guion → qué se ve.`,
    direction: `- COHERENCIA (lo que más estropea un video): cada escena cuenta un momento del material, en orden.${m === "metaforico" ? " Por escena indica su equivalente en la metáfora." : ""} ${core} Los mismos personajes, lugares y objetos se ven igual de una escena a otra.`,
    review: `(7) COHERENCIA: viendo los fotogramas en orden se entiende la historia; cada escena pertenece a su momento del guion; ${core}`,
    offContext: `Una escena FUERA DE CONTEXTO es GRAVE (va a issues): no se entiende por qué está ahí, no corresponde a su momento del guion o rompe la lectura elegida. ${core} El arreglo es rehacerla para que muestre su momento del guion con los mismos personajes.`,
  };
}

/** Ficha → string[] de avisos (solo metafórico: falta la metáfora o el equivalente de una escena). Nunca bloquea. */
export function readingIssues(brief) {
  if (brief?.lectura?.modo !== "metaforico") return [];
  const out = [];
  if (!String(brief.lectura.metafora ?? "").trim()) out.push("Lectura metafórica sin metáfora declarada.");
  (brief.escenas ?? []).forEach((s, i) => { if (!String(s?.equivalente ?? "").trim()) out.push(`Escena ${i + 1}: falta su equivalente en la metáfora.`); });
  return out;
}
