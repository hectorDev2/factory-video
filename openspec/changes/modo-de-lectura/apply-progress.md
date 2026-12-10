# Apply progress: modo-de-lectura

Modo: Strict TDD. Estado: todas las fases completas (1–6). `npm test`: 71/71 pass.

## TDD
| Fase | RED | GREEN |
|---|---|---|
| 1 reading.mjs | tests/reading.test.mjs falló (módulo ausente) | reading.mjs → 13/13 |
| 2 preproduction | 7 fallos nuevos en tests/preproduction.test.mjs | 34/34 |
| 3 prompts | fixtures capturadas ANTES del cambio | igualdad literal byte a byte |

## Archivos
- `reading.mjs` (nuevo): READING_MODES, normReading, readingRules, readingIssues, READING_HELP, READING_INVARIANT.
- `tests/fixtures-reading-literal.json` (nuevo): textos COHERENCIA/FUERA DE CONTEXTO y prompts completos (filmPrompt, directionPrompt) previos al cambio.
- `orchestra.mjs`: se extrajo `directionPrompt` (puro, movimiento sin cambios) y `reviewCriteria`; `writeDirection`/`reviewVideo` aceptan `reading="literal"`, `metaphor=""`.
- `film.mjs`: COHERENCIA desde readingRules; pasa reading/metaphor a director y revisor.
- `preproduction.mjs`: schemas, writeBrief fuerza lectura.modo, bloqueo y caché `reading`, markdown «Lectura»/«equivale a».
- `factory.mjs`, `ui/index.html`, `README.md`.

## Desvíos
- `reviewVideo` completo no se prueba (ffmpeg/Claude): se cubre vía `reviewCriteria` + fixture del texto de offContext.
- UI: campo «Metáfora» visible en metafórico (prellenado con la de la ficha) para enviar `metaphor` explícito.
