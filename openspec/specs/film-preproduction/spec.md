# Film Preproduction Specification

## Purpose

Analizar el material (texto, ideas o canción), sugerir un estilo (top 3 con razones) y redactar una ficha completa que alimenta a la IA directora. La IA sólo clasifica, puntúa y redacta; filtros, validación y serialización son código puro.

## Requirements

### Requirement: Exclusiones duras de estilos

`excludeStyles(styles, { hasCharacters, imageGen = false })` MUST filtrar el catálogo en código puro ANTES de pasarlo a `rankStyles`/la IA: si el análisis indica personajes, MUST excluir estilos de diagrama/datos (por `category`/`uses`); si no hay generador de imágenes, MUST excluir estilos con `needsImages` (✦).

#### Scenario: Personajes excluyen diagrama/datos
- GIVEN un catálogo con estilos `diagram`, `data-viz` y `cartoon`, y un análisis con `hasCharacters: true`
- WHEN se aplica el filtro de exclusiones
- THEN el resultado contiene sólo `cartoon`

#### Scenario: Sin generador excluye ✦
- GIVEN un estilo con `needsImages: true` e `imageGen` falso (`!!loadConfig().imageGen`, por defecto `false`)
- WHEN se aplica el filtro
- THEN ese estilo no aparece en los candidatos

#### Scenario: Sin restricciones no excluye nada
- GIVEN `hasCharacters: false` y generador disponible
- WHEN se aplica el filtro
- THEN el catálogo se devuelve completo

### Requirement: Ranking top 3 validado contra el catálogo

El ranking MUST devolver como máximo 3 estilos, cada uno con su razón, y cada `slug` MUST existir entre los candidatos filtrados. Slugs inventados, excluidos o duplicados MUST descartarse.

#### Scenario: Slug inexistente descartado
- GIVEN la IA devuelve `["cartoon","no-existe","cartoon","diagram"]` y `diagram` fue excluido
- WHEN se valida el ranking
- THEN el resultado es `[cartoon]` con su razón

#### Scenario: Más de 3 recortado
- GIVEN la IA devuelve 5 slugs válidos
- WHEN se valida
- THEN se conservan los 3 primeros en orden

### Requirement: Estilo sugerido preseleccionado, nunca aplicado

La UI MUST preseleccionar el primer estilo sugerido en los 3 modos (texto, ideas, canción) mostrando sus razones, y MUST NOT lanzar la producción ni sobrescribir un estilo elegido explícitamente por el usuario.

#### Scenario: Preselección sin aplicar
- GIVEN una preproducción terminada con top 3
- WHEN se muestra el resultado
- THEN el selector de estilo tiene marcado el primero y no se envía `POST /api/film`

#### Scenario: Elección manual respetada
- GIVEN el usuario ya eligió un estilo antes de preproducir
- WHEN llega la sugerencia
- THEN el estilo elegido se mantiene

### Requirement: Ficha y serialización a markdown

`writeBrief` MUST producir una ficha con secciones: técnico, estilo, audio, historia, reparto, mirada, escenas (texto literal, tiempos, debe verse, acción física, plano/movimiento/enlace con enums de `orchestra.mjs`) y prohibidos. `briefToMarkdown(ficha)` MUST ser pura y determinista.

#### Scenario: Render completo
- GIVEN una ficha con 2 escenas y una lista de prohibidos
- WHEN se llama `briefToMarkdown`
- THEN el markdown contiene un encabezado por sección en orden fijo, cada escena con su texto literal y tiempos, y los prohibidos como lista

#### Scenario: Secciones vacías
- GIVEN una ficha sin `prohibidos`
- WHEN se renderiza
- THEN no falla y omite (o marca vacía) la sección, siempre igual para la misma entrada

### Requirement: La ficha manda sobre la dirección

Cuando hay ficha, MUST pasarse como `material` a `writeDirection`, y sus valores de arc, hook, peakEmotion, reparto y paleta MUST prevalecer sobre los defaults de dirección.

#### Scenario: Conflicto resuelto a favor de la ficha
- GIVEN una ficha con `arc: "circular"` y una dirección que propone `arc: "lineal"`
- WHEN se fusionan
- THEN el resultado usa `circular`

#### Scenario: Sin ficha, comportamiento actual
- GIVEN un `POST /api/film` sin ficha
- WHEN se dirige
- THEN el material es el guion como hoy

### Requirement: Endpoint encadenado y re-ejecutable

`POST /api/film/preproduce` MUST encadenar análisis → ranking → ficha usando el modelo `guModel` elegido, y MUST permitir re-ejecutar un solo paso (`step: "analysis" | "styles" | "brief"`) reutilizando la caché sin volver a llamar a los pasos previos. Si falta la caché de un paso anterior, MUST ejecutarlo primero (nunca error).

#### Scenario: Cadena completa
- GIVEN un material nuevo
- WHEN se llama sin `step`
- THEN responde `{analysis, styles, brief}` tras 3 llamadas IA

#### Scenario: Re-ejecutar sólo la ficha
- GIVEN un análisis cacheado para ese material
- WHEN se llama con `step: "brief"`
- THEN `analyzeMaterial` no se invoca y sólo se regenera la ficha

#### Scenario: Paso sin caché
- GIVEN no hay análisis cacheado
- WHEN se pide `step: "styles"`
- THEN se ejecuta primero el análisis y luego el ranking; nunca se rankea sin análisis
