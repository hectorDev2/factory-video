# Verify Report — preproduccion-automatica

Modo: STRICT TDD (inyectado por orquestador). Store: openspec.

## Evidencia de ejecución
- `npm test`: 51 tests, 51 pass, 0 fail (incluye preproduce cadena/caché/paso sin caché, canción+declamación+override, filmFlags, fullChecks, briefBlock).
- `node --check`: OK en preproduction.mjs, factory.mjs, film.mjs, orchestra.mjs, song.mjs, stories.mjs, tools/cartoon/lab.mjs.
- tasks.md: 21/21 completas.
- README.md: sin "en desarrollo".

## Cumplimiento
- Declamación (puntaje, override manual, reactivación de checks/storyboard/approve, canción sin declamación): cubierto por tests + film.mjs guards via `fullChecks` (film.mjs ~481 y bloque de revisión), `filmFlags` en factory.mjs:1117.
- Cortes en pausas: sólo prompt (film.mjs:109) — no testeable unitariamente.
- Ficha manda: `briefBlock` inyectado en dirección (film.mjs:481) y FICHA.md (film.mjs:447); test cubre.
- Endpoint encadenado/re-ejecutable: factory.mjs:1065-1080 valida `step`; tests cubren caché.
- Ediciones PYTHON/py previas intactas (film.mjs import PYTHON, `Bash(py:*)`, `${PYTHON} -I`). `narrationIssues` sigue con `!req.song` (film.mjs:599).
- Campos UI ↔ endpoint ↔ film coinciden (brief, declamation, approve, storyboard, step, style).

## Hallazgos
- WARNING ui/index.html:3407 — al re-ejecutar análisis o `step:"styles"` se sobreescribe `gu.style` con el top 1, pisando una elección manual previa (escenario "Elección manual respetada"). Sólo se protege `step:"brief"`. No se auto-lanza nada (OK "nunca aplicado").
- WARNING — escenarios de UI (preselección, elección manual) y "Cortes en gaps/Sin pausas" sin test automatizado (lógica en UI/prompt).
- SUGGESTION factory.mjs:1070 — `duration: Number(b.seconds ?? b.duration)` mezcla semánticas; en canción se corrige en 1073, pero es confuso.

## Veredicto
PASS WITH WARNINGS.
