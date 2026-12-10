## Exploration: modo de lectura (literal | subjetivo | metaforico | ideal)

### Current State
- **Preproducción** (`preproduction.mjs`): `preproduce()` encadena `STEPS = ["analysis","styles","brief"]` con caché en `films/<client>/<name>/preproduccion.json` (`mergeCache` invalida pasos posteriores; `hash` del material reinicia todo). Sin `step` corre los 3 pasos de una; con `step` reutiliza caché y ejecuta antes lo que falte. Datos fuera de STEPS (`audio`, `declamation`) viven en el nivel superior de la caché.
- **Schemas** estrictos (`additionalProperties:false`, todo `required`): `ANALYSIS_SCHEMA` no sugiere lectura; `FICHA_SCHEMA` no tiene campos de modo ni metáfora. `writeBrief` ya fuerza en código `estilo.slug` (patrón reutilizable para forzar el modo elegido).
- **Reglas de coherencia literales, hardcodeadas en 3 sitios**:
  - `film.mjs` `filmPrompt` (~l.161): "Nada de planos decorativos o simbólicos sueltos, sueños o lugares que el guion no trae".
  - `orchestra.mjs` `writeDirection` (~l.177): "Prohibidos ... símbolos, sueños, objetos, lugares o personajes que el material no trae".
  - `orchestra.mjs` `reviewVideo`: criterio (7) COHERENCIA y la línea "Una escena FUERA DE CONTEXTO es GRAVE ... mete objetos, lugares, símbolos".
- `writeDirection` y `reviewVideo` también los usan `generate.mjs` y `motion-ai.mjs`: cualquier parámetro nuevo debe ser opcional con default literal.
- **Endpoints** (`factory.mjs`): `POST /api/film/preproduce` normaliza `r` (style, declamation...); `POST /api/film` arma `req` (incluye `brief`, `...filmFlags(b)`); no hay `reading`.
- **Checks medidos** que no deben cambiar: `narrationIssues` (frases de voz inventadas) y `textIssues` (texto en pantalla).
- **UI** (`ui/index.html` ~3357–3431): tarjeta Preproducción con botones Preproducir / Re-rankear / Reescribir ficha; `startFilm` (~3620) envía `brief`, `declamation`.
- **Tests**: `tests/preproduction.test.mjs` con `ask` inyectable y `node:test`.

### Affected Areas
- `preproduction.mjs` — sugerencia en análisis, bloqueo antes de la ficha, campos de ficha, markdown, caché del modo.
- `orchestra.mjs` — `writeDirection` y `reviewVideo` reciben `reading` y usan reglas condicionadas.
- `film.mjs` — `filmPrompt` regla COHERENCIA; pasa `req.reading` a dirección y revisión.
- `factory.mjs` — ambos endpoints aceptan/normalizan `reading`.
- `ui/index.html` — selector de modo obligatorio tras el análisis.
- nuevo módulo puro (reglas por modo) + tests.

### Approaches
1. **Solo prompt** (añadir "modo: X" al material) — Pros: mínimo. Cons: las reglas literales siguen prohibiendo símbolos/sueños y contradicen el modo; el revisor marcaría como GRAVE lo que el modo permite. Effort: Low. **Descartado (decisión del usuario).**
2. **Función pura `readingRules(mode)` en módulo propio** que devuelve los textos de regla para obrero, director y revisor; los 3 sitios la consumen; `literal` devuelve exactamente el texto actual. Pros: testeable, una sola fuente de verdad, sin ciclos de import (preproduction ya importa de orchestra). Cons: toca 3 prompts largos. Effort: Medium.
3. **Reglas dentro de `preproduction.mjs`** — Cons: `orchestra.mjs` importaría de `preproduction.mjs`, que importa de `orchestra.mjs` (ciclo ESM). Effort: Medium.

### Recommendation
Enfoque 2: módulo `reading.mjs` puro (modos, normalización, `readingRules`, validación de metáfora), parámetro opcional `reading="literal"` en `writeDirection`/`reviewVideo`, y en `preproduce` un estado "pendiente de lectura" tras `styles` (sin error) hasta que llegue `req.reading`.

### Risks
- Regresión de prompts en `generate.mjs`/`motion-ai.mjs` si el default no es idéntico al texto actual (mitigar con test de igualdad literal).
- `metaforico` deriva en planos decorativos: exigir metáfora + equivalencia por escena en la ficha y validarlo en código.
- Bloqueo de UX: la cadena ya no termina sola; la UI debe dejarlo claro.
- Ficha editada a mano puede borrar la metáfora: el revisor la recibe aparte (`req.metaphor`).

### Ready for Proposal
Sí. Decisiones del usuario cerradas; el único punto abierto es si el selector de modo existe también sin preproducción (por defecto: literal).
