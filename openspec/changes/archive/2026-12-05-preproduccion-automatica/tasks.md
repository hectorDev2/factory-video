# Tasks: Preproducción automática (analista → estilo → ficha)

> Strict TDD: en cada tarea de lógica, primero el test en `tests/preproduction.test.mjs` (RED), luego el código (GREEN), luego refactor. Runner: `npm test`.

## Decisiones de reconciliación (spec vs design — manda design.md)

- D1 `excludeStyles(styles, { hasCharacters, imageGen = false })`: el flag del generador se llama `imageGen` (no `imageGenerator`); viene de `!!loadConfig().imageGen`, por defecto `false`.
- D2 `pauseCuts(words, { minGap = 0.45, minLen = 3, maxLen = 7 })` devuelve segmentos `[{start,end,text}]`. El límite entre segmentos cae en el PUNTO MEDIO del gap: así se cumple el escenario de la spec (gaps ⇒ corte en 2.4; sin pausas ⇒ un único segmento, es decir, sin cortes internos).
- D3 `step` ∈ `"analysis"|"styles"|"brief"` (no `"styles"|"brief"` solamente).
- D4 Si se pide un `step` y falta la caché del paso anterior, se EJECUTAN primero los pasos que faltan (no 400). Así nunca se rankea sin análisis y la UI no tiene que reintentar. Esto reemplaza el «400 si falta» del design.
- D5 `ask` (por defecto `askJsonFull`) es inyectable en `analyzeMaterial`, `rankStyles`, `writeBrief` y `preproduce` para tests con dobles.

## Fase 1: Núcleo puro de `preproduction.mjs` (TDD)

- [x] 1.1 Crear `tests/preproduction.test.mjs` y `preproduction.mjs` vacío exportando stubs. AC: `npm test` corre y los nuevos tests fallan (RED).
- [x] 1.2 `excludeStyles`. Tests: con `hasCharacters` se quitan estilos con category/uses ~ /diagram|data|datos|chart|infograf|math/i; con `imageGen:false` se quitan los `needsImages`; sin restricciones no se quita nada. AC: tests en verde.
- [x] 1.3 `pauseCuts`. Tests: escenario de la spec (límite en 2.4); palabras contiguas ⇒ 1 segmento; fusiona < minLen; parte > maxLen; cubre 0→fin sin huecos; `[]` ⇒ `[]`. AC: verde.
- [x] 1.4 `detectDeclamation({words, silences, duration})`. Tests: poema con gaps + silencios ⇒ `isDeclamation` true (score ≥ 0.6); canción densa ⇒ false; rap sin silencios ⇒ false; `words: []` ⇒ score 0 sin lanzar error. AC: verde, devuelve `signals`.
- [x] 1.5 `briefToMarkdown`. Tests: encabezado `# FICHA (manda sobre la dirección)`; escenas con tiempos y texto literal; prohibidos; secciones vacías se omiten sin romper. AC: verde.
- [x] 1.6 `mergeCache(prev, step, result)`. Tests: `analysis` borra styles+brief; `styles` borra brief; `brief` conserva todo; hash distinto ⇒ caché vacía. AC: verde.
- [x] 1.7 `rankStyles({analysis, styles, model, ask})` con doble de `ask`. Tests: slug inventado/excluido descartado; >3 recortado a 3; <3 rellenado con los primeros permitidos. AC: verde; la IA solo recibe el catálogo ya filtrado.

## Fase 2: Exports y extracción

- [x] 2.1 `orchestra.mjs`: exportar `HOOKS`, `SIZES`, `MOVES` (y los ARCS/PEAKS/LINKS que usen los schemas) + línea en el prompt de dirección: «si el MATERIAL trae FICHA, sus decisiones mandan». AC: importables desde `preproduction.mjs`; tests existentes en verde.
- [x] 2.2 `song.mjs`: `export phrases`; extraer `cutFragment` y `transcribeFragment(file,start,duration,projectDir,language)` desde `songScript`. AC: `songScript` mantiene firma y salida; `npm test` verde.
- [x] 2.3 `stories.mjs`: `proposeStories` recibe el catálogo pasado por `excludeStyles`. AC: sin cambios de contrato externo.

## Fase 3: Pasos IA y orquestación

- [x] 3.1 Schemas ANALYSIS, STYLE_RANK, FICHA (`additionalProperties:false`, enums de orchestra). AC: test que valida que los enums vienen de orchestra.
- [x] 3.2 `analyzeMaterial` y `writeBrief` con `ask` inyectable; usan `req.model`. AC: test con doble verifica prompt y paso de modelo.
- [x] 3.3 `preproduce({root, req, ask})`: lee/escribe `films/<client>/<name>/preproduccion.json` `{v:1,hash,analysis,styles,brief,declamation,at}`; sin `step` corre todo; con `step` reutiliza caché y ejecuta lo que falte (D4); `style` fuerza el estilo de ③; en canción usa `transcribeFragment` + `silencedetect` + `detectDeclamation`; `declamation.final` = override manual si no es null. AC: test con doble y directorio temporal cubre cadena completa, re-ejecutar `brief`, paso sin caché y override.

## Fase 4: `factory.mjs`

- [x] 4.1 Ruta `POST /api/film/preproduce` → `preproduce`; responde `{analysis, styles, brief, briefMd, declamation:{auto,score,final}, cachedSteps}`; errores de validación ⇒ 400. AC: probada a mano.
- [x] 4.2 `POST /api/film` (~L1096): `brief` (slice 7000), `declamation: !!b.song && !!b.declamation`; `approve` y `storyboard` con `(!b.song || declamation)`. AC: sin brief/declamation el comportamiento es idéntico.

## Fase 5: `film.mjs`

- [x] 5.1 Material de `writeDirection` (~L479): prepend `req.brief` antes de GUION; escribir `FICHA.md` junto a `GUION.md`. AC: sin brief, material idéntico.
- [x] 5.2 `const recite = !!req.declamation`; guards deadAir/scale/anatomy/layout ⇒ `!req.song || recite`; `narrationIssues` sigue `!req.song`; aprobación (~L535) ⇒ `(!req.song || recite)`; `filmPrompt` añade «cortes en las pausas de voz, no en beats». AC: canción sin declamación sin cambios.

## Fase 6: UI (`ui/index.html`)

- [x] 6.1 Botón «🔎 Preproducir» en los 3 modos; top-3 con razones; `gu.style = styles[0].slug` marcado «sugerido» en `drawGuionStyles`, sin lanzar. AC: la elección manual se respeta.
- [x] 6.2 `#guBrief` editable + «↻ re-rankear estilos» (`step:"styles"`) y «↻ reescribir ficha» (`step:"brief", style: gu.style`).
- [x] 6.3 Checkbox `#guRecite` en canción precargado con `declamation.auto`; muestra Revisar/Storyboard; `startFilm` envía `brief` y `declamation`.

## Fase 7: README

- [x] 7.1 En «🎞 Película por guion», reemplazar la subsección «🚧 en desarrollo» por la documentación final (flujo, endpoint, declamación, caché, `imageGen`). AC: sin la marca «en desarrollo».

## Apply progress

- Lote 1 (Fases 1–3): hecho con strict TDD. `tests/preproduction.test.mjs` (23 tests) RED → GREEN; `npm test` 47/47 en verde (24 previos + 23 nuevos).
- Desvíos/precisiones: `mergeCache(prev, step, result, hash)` recibe el hash como 4.º argumento; `preproduce` acepta además `styles`, `listen` e `imageGen` inyectables (tests sin ffmpeg ni catálogo real); la caché guarda `audio {words, silences, duration}` para no re-transcribir al re-ejecutar pasos; con `step` se ejecuta desde el primer paso faltante HASTA el pedido (no los posteriores).
- 2.3: `proposeStories` aplica `excludeStyles(styles, {hasCharacters:true, imageGen})`; hoy `factory.mjs` le pasa `{slug,name}` sin `category/uses`, así que el filtro de diagrama/datos solo tendrá efecto cuando la Fase 4 pase el estilo completo.
- Lote 2 (Fases 4–7): hecho. Strict TDD para la lógica pura extraída a `preproduction.mjs`: `filmFlags(b)` (declamation/approve/storyboard de POST /api/film), `fullChecks(req)` (`!req.song || req.declamation`) y `briefBlock(brief)` (ficha encabezada «manda», vacío sin ficha). 4 tests nuevos RED → GREEN; `npm test` 51/51.
- 4.1: `POST /api/film/preproduce` valida modo/step/canción/guion (400), nombre igual que song-script (misma carpeta de caché), `model` = guModel; responde además `name`. 2.3 cerrado: `/api/film/ideas` pasa `category/uses` al filtro.
- 5.x: `FICHA.md` junto a `GUION.md`; con declamación `filmPrompt` pide cortes en pausas de voz en vez de beats; `narrationIssues` sigue con `!req.song`. Ediciones previas sin commitear (PYTHON, py) preservadas.
- 6.x (verificación manual pendiente): tarjeta «Preproducción» entre guion y estilo; preselección solo al rankear (reescribir ficha no pisa la elección manual); en canción Revisar/Storyboard visibles solo con «Es declamación».
- Pendiente: verificación manual de UI y endpoint con IA real; calibrar umbral 0.6.
