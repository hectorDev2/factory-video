# Proposal: Modo de lectura del video

## Intent

Hoy toda película se lee de forma literal: las reglas de COHERENCIA prohíben símbolos, sueños y lugares que el guion no trae, y el revisor los marca como GRAVES. Poemas, recuerdos o canciones piden otra lectura. El usuario necesita elegir **cómo se lee** el material (literal, subjetivo, metafórico, ideal) y que ese modo **cambie las reglas**, no solo el prompt.

## Scope

### In Scope
- Analista sugiere modo + razón (`ANALYSIS_SCHEMA`).
- `preproduce` se detiene tras `styles` y **no escribe la ficha** hasta que el usuario elija modo (bloqueante); `step:"brief"` lleva el modo; modo cacheado en `preproduccion.json`.
- Ficha con `lectura` (modo, metáfora central) y `equivalente` por escena; validación en código para `metaforico`.
- `readingRules(mode)` pura: reglas de COHERENCIA para `filmPrompt`, `writeDirection` y contexto de `reviewVideo`.
- `POST /api/film` recibe `reading` (y `metaphor`) y los pasa por todo el flujo.
- UI: selector obligatorio de modo con la sugerencia y su razón.

### Out of Scope
- Modo por escena (es uno para todo el video).
- Cambiar `narrationIssues`/`textIssues` u orden del guion.
- Selector de modo en `generate.mjs`/`motion-ai.mjs` (quedan en literal).

## Capabilities

### New Capabilities
- `reading-mode`: modos, normalización, reglas por modo (`readingRules`), invariantes comunes (orden, "se entiende sin subtítulos", sin hechos/frases inventadas) y propagación a dirección y revisión.

### Modified Capabilities
- `film-preproduction`: análisis sugiere modo; la cadena se bloquea antes de la ficha hasta elegir modo; la ficha gana `lectura` y `equivalente` por escena; endpoint acepta `reading`.

## Approach

Módulo puro nuevo `reading.mjs` (sin ciclos: lo importan `orchestra`, `film`, `preproduction`, `factory`). `literal` devuelve exactamente los textos actuales. `writeDirection`/`reviewVideo` ganan `reading="literal"` opcional. `preproduce` devuelve `needsReading:true` (sin error) cuando falta el modo.

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `reading.mjs` | New | Modos, `normReading`, `readingRules`, `readingIssues` |
| `preproduction.mjs` | Modified | Schemas, bloqueo, caché `reading`, markdown |
| `orchestra.mjs` | Modified | COHERENCIA de dirección y revisión por modo |
| `film.mjs` | Modified | `filmPrompt` y paso de `req.reading` |
| `factory.mjs` | Modified | Ambos endpoints normalizan `reading` |
| `ui/index.html` | Modified | Selector de modo bloqueante |
| `tests/reading.test.mjs`, `tests/preproduction.test.mjs` | New/Modified | TDD |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Regresión en `generate`/`motion-ai` | Med | Default literal + test de igualdad de texto |
| Metáfora deriva en planos decorativos | Med | Metáfora + equivalencia por escena obligatorias y validadas |
| Confusión por cadena que se detiene | Low | Mensaje y botón explícitos en UI |

## Rollback Plan

Revertir el commit. Cachés con `reading` son compatibles hacia atrás (campo extra ignorado); `POST /api/film` sin `reading` ya es literal.

## Dependencies

- Change `preproduccion-automatica` archivado (specs `film-preproduction`, `declamation-mode`).

## Success Criteria

- [ ] `readingRules("literal")` es idéntico a los textos actuales; los otros 3 modos cambian COHERENCIA en obrero, director y revisor.
- [ ] Preproducción sin modo devuelve análisis + estilos + sugerencia y **sin ficha**.
- [ ] Ficha `metaforico` sin metáfora o sin equivalencia por escena se marca inválida.
- [ ] `req.reading` llega a `filmPrompt`, `writeDirection` y `reviewVideo`.
- [ ] `npm test` en verde.
