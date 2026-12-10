# Declamation Mode Specification

## Purpose

Tratar una declamación (poema/discurso sobre audio) como voz: cortar escenas en las pausas y reactivar los controles de calidad que hoy se saltan en modo canción.

## Requirements

### Requirement: Detección de declamación por puntaje

`detectDeclamation({words, silences, duration})` MUST ser pura y devolver `{score, isDeclamation, signals}` combinando gaps entre palabras de la transcripción (>0,4 s) y silencios de `silencedetect`. `isDeclamation` MUST ser `score >= umbral` (umbral constante exportada).

#### Scenario: Voz con pausas
- GIVEN palabras con gaps frecuentes >0,4 s y silencios coincidentes
- WHEN se puntúa
- THEN `isDeclamation` es `true`

#### Scenario: Canción/rap continuo
- GIVEN palabras densas sin gaps >0,4 s y sin silencios
- WHEN se puntúa
- THEN `isDeclamation` es `false`

#### Scenario: Entrada vacía
- GIVEN `words: []`
- WHEN se puntúa
- THEN `score` es 0 y no lanza error

### Requirement: Interruptor manual

`req.declamation` explícito (true/false) MUST prevalecer sobre la detección automática.

#### Scenario: Forzado manual
- GIVEN detección `false` y `req.declamation: true`
- WHEN se produce
- THEN se aplica modo declamación

### Requirement: Cortes en pausas de voz

`pauseCuts(words, { minGap = 0.45, minLen = 3, maxLen = 7 })` MUST ser pura y devolver segmentos `[{start,end,text}]` que cubren de 0 al final sin huecos; el límite entre segmentos cae en el punto medio de cada gap ≥ `minGap`; los segmentos < `minLen` se fusionan y los > `maxLen` se parten. Las escenas MUST cortarse en esos límites.

#### Scenario: Cortes en gaps
- GIVEN palabras `[0–1], [1.1–2], [2.8–3.5], [3.6–4]` y `minGap 0.4` (sin límites de longitud)
- WHEN se llama `pauseCuts`
- THEN devuelve 2 segmentos con el límite en `2.4`

#### Scenario: Sin pausas
- GIVEN palabras contiguas
- WHEN se llama
- THEN devuelve un único segmento (sin cortes internos); con `words: []` devuelve `[]`

### Requirement: Reactivación de controles

Con declamación activa, `makeFilm` MUST ejecutar deadAir, escala, anatomía y contrato (layout), y el flujo MUST pasar por storyboard y aprobación; MUST NOT ejecutar `narrationIssues` (la voz es la grabación, no sintética). Sin declamación en canción, el comportamiento MUST ser el actual.

#### Scenario: Checks con declamación
- GIVEN `req.song` y `req.declamation: true`
- WHEN se calculan los checks
- THEN corren deadAir, scale, anatomy y layout, y no corre narrationIssues

#### Scenario: Storyboard y aprobación
- GIVEN declamación activa
- WHEN termina la dirección
- THEN se genera storyboard y se espera aprobación antes de renderizar

#### Scenario: Canción sin declamación
- GIVEN `req.song` sin `declamation`
- WHEN se calculan los checks
- THEN se saltan como hoy
