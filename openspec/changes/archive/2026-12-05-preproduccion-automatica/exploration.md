## Exploration: preproduccion-automatica

### Current State
- `POST /api/film` (factory.mjs ~1080): recibe `style` obligatorio elegido a mano; con `song` fuerza `voice=false`, `approve=false`, `storyboard=false`.
- `POST /api/film/song-script` (~1052) → `songScript` (song.mjs:66): recorta fragmento (ffmpeg), `transcribe` (parakeet vía `npx hyperframes transcribe`, fallback `whisperWords` de lyrics.mjs), `phrases(words)` agrupa palabras con tiempos, y `askJsonFull(prompt, SCHEMA, "codex:")` devuelve 4–8 escenas {inicio, fin, letra, imagen}. `topic` truncado a 300.
- `POST /api/film/ideas` (~1064) → stories.proposeStories (ya recibe catálogo `filmStyles` sin ✦ y devuelve `style` sugerido por idea, validado contra slugs) + `/api/film/story-script` → writeStoryScript.
- film.mjs: `filmStyles(root)` (L45) une lemo-opuscar (en, category_en, uses, line, film, needsImages por ✦ del README), vendor/animate y styles/ propios. `is3D(root, slug)` (L212). `makeFilm` (L436) llama `writeDirection({material: ... GUION: req.script ...})` (L479). Checks `if (!req.song)` L591–597: deadAir, scale, anatomy, layout (contrato), narración.
- orchestra.mjs: ARCS (L45), PEAKS, HOOKS, SIZES, MOVES, ANGLES, VISIBLE, LINKS (exportados parcialmente: SIZES/MOVES NO se exportan), DIRECTION schema con arc/link/size/move por escena; `varyShots` corrige monotonía en código.
- ai.mjs: `askJsonFull(prompt, schema, spec)` + `repair(schema, v)` + `extractJson` — base para los 3 pasos.
- Detección voz vs música: NO existe. Sólo `silencedetect` en analisis.mjs:62 y film.mjs:390 (deadAir). No hay demucs/VAD en el repo.
- UI (ui/index.html ~3321–3561): modos texto/ideas/canción; `gu.style` se elige manualmente; llamadas en 3391 (ideas), 3423 (song-script), 3561 (film).
- Tests: node:test, sólo tests/anatomy.test.mjs y cartoon.test.mjs (lógica pura).

### Affected Areas
- `song.mjs` — nuevo modo declamación: cortes en pausas de voz (gaps entre `words`), ficha en vez de guion genérico; exportar `phrases`/detector.
- `film.mjs` — consumir ficha como `material`; `req.declamation` reactiva checks L591–597 (excepto narración/voz sintética); helper puro de ranking de estilos (exclusiones).
- `orchestra.mjs` — exportar SIZES/MOVES; ficha → material de `writeDirection`.
- `factory.mjs` — nuevos endpoints (`/api/film/preproduce` o analyst+styles+brief) y relajar `approve/storyboard=false` cuando declamación.
- `stories.mjs` — reutilizar la sugerencia de estilo ya existente o reemplazarla por el STYLE PICKER común.
- `ai.mjs` — sin cambios; nuevos SCHEMAs (ANALYSIS, STYLE_RANK, FICHA).
- `ui/index.html` — paso de preproducción, preselección del top-1 con 3 razones, edición/visor de ficha.
- `tests/` — nuevos tests puros.

### Approaches
1. **Módulo nuevo `preproduction.mjs` con 3 funciones (analyze → pickStyles → writeBrief) + endpoint único** que las encadena; filtros duros y ranking en código puro, IA sólo para clasificar y puntuar.
   - Pros: una costura testeable; reutilizable por los 3 modos; songScript queda como proveedor de transcripción.
   - Cons: endpoint más lento (3 llamadas IA en serie); hay que mantener la UI esperando.
   - Effort: Medium
2. **Extender songScript/proposeStories in situ** con más campos.
   - Pros: menos archivos.
   - Cons: duplica lógica entre modos, songScript ya mezcla ffmpeg+IA; difícil de testear.
   - Effort: Medium
3. **Dejar la preproducción dentro de writeDirection** (Claude hace todo).
   - Pros: cero endpoints nuevos.
   - Cons: estilo no se puede preseleccionar antes de lanzar; contradice "sugerir, no aplicar".
   - Effort: Low

Detección voz hablada vs música:
- a) Heurística sobre la transcripción: densidad de palabras, gaps >0,4 s entre frases, regularidad de beats vs pausas (barato, sin dependencias, testeable).
- b) Energía espectral/`silencedetect` con umbral más bajo (pausas reales = silencio en declamación sin música). Barato, ffmpeg ya presente.
- c) demucs/VAD (pyannote, silero): preciso pero dependencia pesada nueva.
Recomendado: a+b combinados, con override manual en la UI.

### Recommendation
Approach 1: `preproduction.mjs` con `analyzeMaterial`, `rankStyles` (filtros duros puros: personajes→sin estilos diagrama/datos por category/uses; sin generador de imágenes→sin needsImages; is3D como rasgo), `writeBrief` (schema FICHA con enums importados de orchestra.mjs) y `detectDeclamation` + `pauseCuts(words)` puros. Ficha serializada a markdown como `material`. Flag `req.declamation` controla checks y approve/storyboard.

### Risks
- Latencia/coste: 3 llamadas IA extra (o 2 si se fusiona analista+picker).
- Falsos positivos de declamación (rap, canciones habladas) → reactivar checks que fallen; necesita override manual.
- Transcripción con errores sobre texto público conocido: el analista debe marcarlo y preferir el texto literal.
- Catálogo con metadatos pobres (uses/category heterogéneos entre lemo, animate y propios) → exclusiones por categoría frágiles.
- writeDirection ya pide arc/hook/peakEmotion: posible conflicto entre ficha y dirección; la ficha debe declararse "manda".
- UI monolítica (ui/index.html enorme), sin tests E2E.
- narrationIssues no aplica en declamación (no hay voice/lines.tsv): no reactivarlo a ciegas.

### Ready for Proposal
Sí. Decisiones abiertas para el usuario: ¿un endpoint encadenado o tres?, ¿fusionar analista+picker en una sola llamada?, ¿modelo (codex vs claude) por paso?, ¿override manual de "declamación"?
