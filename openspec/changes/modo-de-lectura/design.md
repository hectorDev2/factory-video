# Design: Modo de lectura del video

## Technical Approach

Nuevo módulo **puro** `reading.mjs` como única fuente de verdad de los modos y sus reglas. Los tres puntos que hoy hardcodean COHERENCIA literal (`filmPrompt`, `writeDirection`, `reviewVideo`) piden su texto a `readingRules(mode)`. `preproduce` gana un estado "pendiente de lectura": tras `styles` se detiene sin ficha hasta recibir `req.reading`. El modo viaja `UI → /api/film/preproduce (step brief) → ficha` y `UI → /api/film → req.reading → obrero/director/revisor`.

## Architecture Decisions

| Decisión | Alternativas | Elección y por qué |
|---|---|---|
| Dónde viven las reglas | `preproduction.mjs`; inline en cada prompt | **`reading.mjs`**: `orchestra` no puede importar de `preproduction` (ciclo); puro y testeable |
| `literal` | Reescribir el texto | **Texto actual byte a byte**: `generate.mjs`/`motion-ai.mjs` no cambian; test de igualdad |
| Bloqueo sin modo | Error 400; preseleccionar sugerido | **`needsReading:true` sin error**, `brief:null` (decisión del usuario: siempre preguntar) |
| Paso de la cadena | Nuevo STEP "reading" | **Campo de nivel superior** `cache.reading` (como `declamation`): no rompe `STEPS`/`mergeCache` |
| Metáfora para el revisor | Que la lea de la ficha | **`req.metaphor` explícito**: el revisor no ve la ficha y ésta es editable a mano |
| Validación metafórico | Confiar en la IA | **`readingIssues(brief)` pura**: metáfora y `equivalente` por escena no vacíos |

## Data Flow

```
Preproducir ─► analysis (readingSuggestion) ─► styles ─► STOP {needsReading:true, reading:{suggested,reason,chosen:null}}
                                                            │ usuario elige modo (UI)
step:"brief", reading ─► writeBrief(reading) ─► ficha.lectura forzada en código ─► cache.reading.chosen
Hacer película ─► POST /api/film {reading, metaphor, brief}
      req.reading ─► filmPrompt  ─► readingRules(m).film
                 ─► writeDirection(reading) ─► readingRules(m).direction
                 ─► reviewVideo(reading, metaphor) ─► readingRules(m).review / .offContext
```

## File Changes

| File | Action | Description |
|------|--------|-------------|
| `reading.mjs` | Create | `READING_MODES`, `normReading`, `readingRules`, `readingIssues`, `READING_HELP` |
| `preproduction.mjs` | Modify | `ANALYSIS_SCHEMA.readingSuggestion`; `FICHA_SCHEMA.lectura` y `escenas[].equivalente`; `writeBrief({reading})` fuerza `lectura.modo`; `preproduce` bloquea y cachea `reading`; `briefToMarkdown` sección «Lectura» y «equivale a» por escena |
| `orchestra.mjs` | Modify | `writeDirection({reading="literal"})` y `reviewVideo({reading="literal", metaphor=""})` sustituyen las líneas COHERENCIA / FUERA DE CONTEXTO por `readingRules` |
| `film.mjs` | Modify | `filmPrompt` línea ~161 → `readingRules(req.reading).film`; pasa `req.reading`/`req.metaphor` a `writeDirection` y `reviewVideo` |
| `factory.mjs` | Modify | `/api/film/preproduce`: `reading: normReading(b.reading, null)`; `/api/film`: `reading: normReading(b.reading)`, `metaphor: String(b.metaphor ?? "").slice(0,300)` |
| `ui/index.html` | Modify | Selector de 4 modos tras analizar (sugerido marcado con razón, sin seleccionar); botón «Escribir ficha» deshabilitado hasta elegir; `startFilm` envía `reading`/`metaphor` y bloquea si hubo preproducción sin modo |
| `tests/reading.test.mjs` | Create | Unit de `reading.mjs` |
| `tests/preproduction.test.mjs` | Modify | Bloqueo, caché, schemas, markdown |

## Interfaces / Contracts

```js
// reading.mjs
export const READING_MODES = ["literal", "subjetivo", "metaforico", "ideal"];
export const normReading = (m, fallback = "literal") => READING_MODES.includes(m) ? m : fallback;
/** → { film, direction, review, offContext } textos de regla; literal === textos actuales. */
export function readingRules(mode, { metaphor = "" } = {}) {}
/** Ficha → string[] de problemas (metaforico: falta metáfora o equivalente en escena N). */
export function readingIssues(brief) {}
```

Invariante común añadida a los 3 modos no literales (texto en `readingRules`): orden del guion, cada escena se entiende sin subtítulos, sin hechos ni frases habladas/escritas inventadas.

| Modo | Permite | Sigue prohibido |
|---|---|---|
| subjetivo | color, escala y luz deformados por la emoción del personaje | eventos, lugares o símbolos fuera del guion |
| metaforico | símbolos/lugares **solo** si derivan de la metáfora declarada; cada escena = su equivalente | metáforas sueltas, una segunda metáfora |
| ideal | versión embellecida, onírica, sueños y luz irreal | cambiar hechos u orden |

Schemas (estrictos, todo `required`; vacío = no aplica):
- `ANALYSIS_SCHEMA.readingSuggestion: { mode: enum READING_MODES, reason: string }`
- `FICHA_SCHEMA.lectura: { modo: enum, metafora: string }`, `escenas[].equivalente: string`

Caché y respuesta de `preproduce`:
```js
cache.reading = { suggested, reason, chosen }   // chosen: req.reading ?? previo; hash distinto ⇒ se borra
→ { ...actual, reading, needsReading: !chosen && !brief, readingIssues: string[] }
```
Reglas de `preproduce`: sin `step` ⇒ corre `analysis`+`styles`; corre `brief` sólo si `req.reading` válido. `step:"brief"` usa `req.reading ?? cache.reading.chosen`; si ninguno ⇒ no escribe ficha, `needsReading:true`. Re-ejecutar `analysis` actualiza `suggested` pero conserva `chosen`.

## Testing Strategy

| Layer | What to Test | Approach |
|-------|-------------|----------|
| Unit | `readingRules("literal")` igual a los textos actuales; cada modo no literal no contiene la prohibición de sueños/símbolos y sí la invariante común; metaforico incluye la metáfora; `normReading` | `node:test`, strings |
| Unit | `readingIssues`: metaforico sin metáfora/equivalente ⇒ issues; otros modos ⇒ `[]` | fixtures |
| Unit | `preproduce`: sin modo para tras styles (2 llamadas `ask`, `brief:null`); `step:"brief"`+modo escribe ficha con `lectura.modo` forzado; modo cacheado; schemas con nuevos campos | `ask` doble + tmpdir |
| Unit | `briefToMarkdown` muestra «Lectura» y «equivale a» | strings |
| Integration | `filmPrompt({req:{reading:"ideal"}})` sin la frase literal | llamada pura |

## Migration / Rollout

No migration required. Cachés viejas sin `reading` ⇒ `needsReading:true` en el próximo brief. `POST /api/film` sin `reading` ⇒ literal (comportamiento actual).

## Open Questions

- [ ] ¿Selector de modo también sin preproducción (hoy opcional)? Propuesta: no; sin preproducción ⇒ literal.
- [ ] ¿`readingIssues` bloquea la película o sólo avisa en la UI? Propuesta: aviso visible, no bloqueo (la ficha es editable).
