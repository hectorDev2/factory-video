# Delta for Film Preproduction

## ADDED Requirements

### Requirement: Sugerencia de modo de lectura

`ANALYSIS_SCHEMA` MUST incluir `readingSuggestion: {mode: enum READING_MODES, reason: string}` (required, estricto). `cache.reading` MUST guardar `{suggested, reason, chosen}`; re-ejecutar `analysis` MUST actualizar `suggested`/`reason` y conservar `chosen`; un hash de material distinto MUST borrarlo.

#### Scenario: Re-análisis conserva elección
- GIVEN `cache.reading.chosen = "ideal"`
- WHEN se re-ejecuta `step:"analysis"`
- THEN `chosen` sigue siendo `"ideal"`

### Requirement: Bloqueo hasta elegir lectura

Sin `step` y sin `req.reading` válido, `preproduce` MUST ejecutar sólo análisis + estilos (2 llamadas IA) y responder `{analysis, styles, brief:null, reading, needsReading:true}` sin error. La ficha MUST escribirse sólo con modo elegido (`req.reading ?? cache.reading.chosen`). `/api/film/preproduce` MUST normalizar `reading` con `normReading(b.reading, null)` (inválido ⇒ sin modo).

#### Scenario: Sin modo se detiene
- GIVEN material nuevo y sin `reading`
- WHEN se llama sin `step`
- THEN `ask` se invoca 2 veces, `brief === null`, `needsReading === true`

#### Scenario: step brief con modo
- GIVEN análisis cacheado y `{step:"brief", reading:"metaforico"}`
- THEN se escribe la ficha, `cache.reading.chosen === "metaforico"`, `needsReading === false`

#### Scenario: Rerun brief usa el modo cacheado
- GIVEN `cache.reading.chosen = "subjetivo"` y `{step:"brief"}` sin `reading`
- THEN la ficha tiene `lectura.modo === "subjetivo"`

#### Scenario: step brief sin modo alguno
- GIVEN caché sin `chosen` y `{step:"brief"}`
- THEN no se llama a `writeBrief`, `brief === null`, `needsReading === true`

### Requirement: Lectura en la ficha

`FICHA_SCHEMA` MUST incluir `lectura: {modo, metafora}` y `escenas[].equivalente` (required, vacío = no aplica). `writeBrief({reading})` MUST forzar en código `ficha.lectura.modo = reading` aunque la IA devuelva otro. La respuesta MUST incluir `readingIssues` (sólo aviso, nunca bloquea).

#### Scenario: Modo forzado
- GIVEN la IA devuelve `lectura.modo:"literal"` y `reading:"ideal"`
- THEN `ficha.lectura.modo === "ideal"`

### Requirement: Selector de lectura en la UI

Tras preproducir, la UI MUST mostrar los 4 modos con el sugerido marcado y su razón, SIN seleccionarlo, y el mensaje «elegí el modo de lectura para escribir la ficha»; el botón «Escribir ficha» MUST estar deshabilitado hasta elegir. `startFilm` MUST enviar `reading`/`metaphor` y MUST bloquear si hubo preproducción sin modo elegido. `readingIssues` MUST mostrarse como aviso.

#### Scenario: Sin elección
- GIVEN preproducción con `needsReading:true`
- THEN no hay modo seleccionado y no se puede escribir ficha ni hacer película

## MODIFIED Requirements

### Requirement: Ficha y serialización a markdown

`writeBrief` MUST producir una ficha con secciones: técnico, estilo, audio, historia, reparto, mirada, lectura (modo, metáfora), escenas (texto literal, tiempos, debe verse, acción física, equivalente, plano/movimiento/enlace con enums de `orchestra.mjs`) y prohibidos. `briefToMarkdown(ficha)` MUST ser pura y determinista y MUST mostrar la sección «Lectura» y «equivale a» por escena cuando `equivalente` no está vacío.
(Previously: sin sección lectura ni equivalente por escena)

#### Scenario: Render completo
- GIVEN una ficha con 2 escenas y una lista de prohibidos
- WHEN se llama `briefToMarkdown`
- THEN el markdown contiene un encabezado por sección en orden fijo, cada escena con su texto literal y tiempos, y los prohibidos como lista

#### Scenario: Secciones vacías
- GIVEN una ficha sin `prohibidos`
- WHEN se renderiza
- THEN no falla y omite (o marca vacía) la sección, siempre igual para la misma entrada

#### Scenario: Lectura metafórica
- GIVEN ficha `metaforico` con metáfora y equivalentes
- THEN contiene «Lectura», la metáfora y «equivale a» en cada escena

### Requirement: Endpoint encadenado y re-ejecutable

`POST /api/film/preproduce` MUST encadenar análisis → ranking → (ficha sólo con modo de lectura elegido) usando `guModel`, y MUST permitir re-ejecutar un solo paso (`step`) reutilizando la caché. Si falta la caché de un paso anterior, MUST ejecutarlo primero (nunca error).
(Previously: la cadena sin `step` siempre escribía la ficha)

#### Scenario: Cadena completa con modo
- GIVEN un material nuevo y `reading:"literal"`
- WHEN se llama sin `step`
- THEN responde `{analysis, styles, brief}` tras 3 llamadas IA

#### Scenario: Re-ejecutar sólo la ficha
- GIVEN un análisis cacheado y modo elegido
- WHEN se llama con `step: "brief"`
- THEN `analyzeMaterial` no se invoca y sólo se regenera la ficha

#### Scenario: Paso sin caché
- GIVEN no hay análisis cacheado
- WHEN se pide `step: "styles"`
- THEN se ejecuta primero el análisis y luego el ranking
