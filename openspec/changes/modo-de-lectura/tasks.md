# Tasks: Modo de lectura del video

Strict TDD: cada tarea de código = RED (test) → GREEN → REFACTOR.

## Phase 1: reading.mjs puro
- [x] 1.1 RED `tests/reading.test.mjs`: `READING_MODES`, `normReading` (inválido ⇒ literal, fallback null)
- [x] 1.2 RED: fixtures con textos COHERENCIA/FUERA DE CONTEXTO copiados de `film.mjs` (~161), `orchestra.mjs` `writeDirection` y `reviewVideo`; `readingRules("literal")` `===` fixtures
- [x] 1.3 RED: subjetivo/metaforico/ideal con invariante común, sin prohibición literal; metaforico incluye `metaphor`
- [x] 1.4 RED: `readingIssues` (metaforico sin metáfora/equivalente ⇒ avisos; otros ⇒ `[]`)
- [x] 1.5 GREEN: crear `reading.mjs` (`READING_MODES`, `normReading`, `readingRules`, `readingIssues`, `READING_HELP`)

## Phase 2: preproduction.mjs
- [x] 2.1 RED `tests/preproduction.test.mjs`: schemas con `readingSuggestion`, `lectura`, `escenas[].equivalente`
- [x] 2.2 RED: sin step/sin modo ⇒ 2 `ask`, `brief:null`, `needsReading:true`
- [x] 2.3 RED: `step:"brief"`+modo ⇒ ficha con `lectura.modo` forzado; `cache.reading.chosen`; rerun brief sin modo usa cacheado; sin ninguno ⇒ no escribe
- [x] 2.4 RED: re-análisis conserva `chosen`; hash distinto lo borra; respuesta incluye `readingIssues`
- [x] 2.5 RED: `briefToMarkdown` «Lectura» y «equivale a»
- [x] 2.6 GREEN: implementar en `preproduction.mjs`

## Phase 3: orchestra.mjs / film.mjs
- [x] 3.1 RED: prompts de `writeDirection`/`reviewVideo`/`filmPrompt` sin `reading` idénticos a antes (igualdad literal)
- [x] 3.2 RED: `filmPrompt({req:{reading:"ideal"}})` sin frase literal; metaforico con metáfora en revisor
- [x] 3.3 GREEN: `writeDirection({reading="literal"})`, `reviewVideo({reading="literal", metaphor=""})` usan `readingRules`; `film.mjs` pasa `req.reading`/`req.metaphor`

## Phase 4: factory.mjs
- [x] 4.1 `/api/film/preproduce`: `reading: normReading(b.reading, null)`
- [x] 4.2 `/api/film`: `reading: normReading(b.reading)`, `metaphor: String(b.metaphor ?? "").slice(0,300)`

## Phase 5: ui/index.html
- [x] 5.1 Selector de 4 modos tras analizar: sugerido marcado con razón, sin seleccionar; mensaje «elegí el modo de lectura para escribir la ficha»
- [x] 5.2 «Escribir ficha» deshabilitado hasta elegir; envía `step:"brief", reading`
- [x] 5.3 `startFilm` envía `reading`/`metaphor`; bloquea si hubo preproducción sin modo; muestra `readingIssues` como aviso

## Phase 6: Docs
- [x] 6.1 README «🎞 Película por guion» › preproducción: modos, bloqueo, sugerencia, literal por defecto sin preproducción
