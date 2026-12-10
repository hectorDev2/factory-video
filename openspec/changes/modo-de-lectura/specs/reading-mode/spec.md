# Reading Mode Specification

## Purpose

Elegir CÓMO se lee el material (`literal`, `subjetivo`, `metaforico`, `ideal`) y que ese modo cambie las reglas de COHERENCIA de obrero (`filmPrompt`), director (`writeDirection`) y revisor (`reviewVideo`). Módulo puro `reading.mjs`, única fuente de verdad.

## Requirements

### Requirement: Modos y normalización

`READING_MODES` MUST ser `["literal","subjetivo","metaforico","ideal"]`. `normReading(m, fallback="literal")` MUST devolver `m` si es un modo válido y `fallback` en otro caso.

#### Scenario: Modo inválido
- GIVEN `normReading("onirico")`
- THEN devuelve `"literal"`

#### Scenario: Fallback explícito
- GIVEN `normReading(undefined, null)`
- THEN devuelve `null`

### Requirement: Literal byte a byte

`readingRules("literal")` MUST devolver `{film, direction, review, offContext}` cuyos textos sean IDÉNTICOS byte a byte a los textos COHERENCIA / FUERA DE CONTEXTO actuales de `filmPrompt` (film.mjs), `writeDirection` y `reviewVideo` (orchestra.mjs). `generate.mjs` y `motion-ai.mjs` MUST NOT cambiar.

#### Scenario: Igualdad con el texto actual
- GIVEN los textos actuales copiados como fixtures en el test
- WHEN se llama `readingRules("literal")`
- THEN cada campo es `===` a su fixture

#### Scenario: Prompt sin modo
- GIVEN `filmPrompt` / `writeDirection` / `reviewVideo` llamados sin `reading`
- THEN el prompt resultante es idéntico al de antes del cambio

### Requirement: Reglas por modo no literal

Para `subjetivo`, `metaforico` e `ideal`, `readingRules` MUST incluir la invariante común (orden del guion; cada escena se entiende sin subtítulos; sin hechos ni frases habladas/escritas inventadas) y MUST NOT incluir la prohibición literal de sueños/símbolos/lugares ajenos.
- `subjetivo` MUST permitir color, escala y luz deformados por la emoción del personaje y MUST seguir prohibiendo eventos, lugares o símbolos fuera del guion.
- `metaforico` MUST incluir el texto de la metáfora (`{metaphor}`), exigir que cada escena muestre su equivalente y prohibir metáforas sueltas o una segunda metáfora.
- `ideal` MUST permitir versión embellecida/onírica/luz irreal y prohibir cambiar hechos u orden.

#### Scenario: Ideal sin prohibición literal
- GIVEN `readingRules("ideal")`
- THEN ningún campo contiene la frase literal de prohibición y todos contienen la invariante común

#### Scenario: Metafórico con metáfora
- GIVEN `readingRules("metaforico", {metaphor:"la casa es un barco"})`
- THEN `film`, `direction` y `review` contienen `"la casa es un barco"`

#### Scenario: Subjetivo sigue prohibiendo símbolos externos
- GIVEN `readingRules("subjetivo")`
- THEN contiene la prohibición de eventos/lugares/símbolos fuera del guion

### Requirement: Validación metafórica sólo avisa

`readingIssues(brief)` MUST ser pura y devolver `string[]`: en `metaforico`, un aviso si `lectura.metafora` está vacía y uno por escena con `equivalente` vacío; en otros modos MUST devolver `[]`. Los avisos MUST NOT bloquear la ficha ni la película.

#### Scenario: Metafórico incompleto
- GIVEN ficha `metaforico` sin metáfora y escena 2 sin equivalente
- THEN devuelve 2 avisos (metáfora, escena 2)

#### Scenario: Literal
- GIVEN ficha `literal` sin equivalentes
- THEN devuelve `[]`

### Requirement: Propagación a película, dirección y revisión

`filmPrompt` MUST usar `readingRules(req.reading).film`; `film.mjs` MUST pasar `req.reading` y `req.metaphor` a `writeDirection({reading})` y `reviewVideo({reading, metaphor})`, cuyos defaults son `"literal"` y `""`.

#### Scenario: Ideal en el obrero
- GIVEN `filmPrompt({req:{reading:"ideal"}})`
- THEN el prompt no contiene la frase literal y contiene la regla ideal

### Requirement: Endpoint de película

`POST /api/film` MUST aceptar `reading` (normalizado con `normReading`, inválido o ausente ⇒ `literal`) y `metaphor` (string, recortado a 300 caracteres) y pasarlos a `req`. El modo sólo se elige vía preproducción; sin preproducción la película es literal.

#### Scenario: Modo inválido en la API
- GIVEN `POST /api/film {reading:"xx"}`
- THEN `req.reading === "literal"`

#### Scenario: Passthrough
- GIVEN `{reading:"metaforico", metaphor:"M"}`
- THEN `req.reading==="metaforico"` y `req.metaphor==="M"`
