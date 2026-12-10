# Design: Preproducción automática (analista → estilo → ficha)

## Technical Approach

Módulo nuevo `preproduction.mjs` con un **núcleo puro** (exclusiones, cortes, detector, markdown, fusión con la caché) y **tres envoltorios IA** finos (`askJsonFull` + schema). `POST /api/film/preproduce` los encadena y cachea en `films/<client>/<name>/preproduccion.json`. La ficha viaja como `req.brief` a `POST /api/film` y entra en el `material` de `writeDirection` antes del GUION. `req.declamation` reactiva los checks que hoy apaga `req.song`.

## Architecture Decisions

| Decisión | Alternativas | Elección y por qué |
|---|---|---|
| Endpoints | 3 endpoints (analyze/styles/brief) | **1 endpoint con `step`**: una sola costura de caché; re-ejecutar un paso = `{step:"styles"}` reutiliza el análisis cacheado |
| Analista + ranking | Fusionar en 1 llamada | **Separados**: re-rankear sin re-analizar; las exclusiones duras van ANTES de pasar el catálogo a la IA (la IA nunca ve lo prohibido) |
| Exclusiones | Pedirlas en el prompt | **Código puro** (`excludeStyles`) + re-filtro de la salida IA contra slugs permitidos: testeable y no negociable |
| Modelo | Codex fijo como song-script | **`req.model` (guModel)** para los 3 pasos; song-script sigue con `codex:` (no se toca) |
| Declamación | demucs/VAD | **Heurística pura sobre `words` + `silencedetect`** (ffmpeg ya presente) + override manual; el override siempre gana |
| Ficha en dirección | Reemplazar GUION | **Prepend `FICHA (manda)`** + GUION; la ficha fija arc/hook/peak/reparto/paleta, el GUION sigue siendo la fuente de hechos |
| Estilo | Autoaplicar top-1 | **Preselección en UI**; `POST /api/film` sigue exigiendo `style` explícito |

## Data Flow

```
UI (texto | ideas | canción)
  └─POST /api/film/preproduce {client,name,mode,script|idea|song,model,step?,declamation?}
       ├─ [canción] transcribeFragment (song.mjs) → words + silences
       ├─ ① analyzeMaterial ──→ cache.analysis
       ├─ excludeStyles(filmStyles, analysis, {imageGen}) ─→ ② rankStyles ─→ cache.styles (top3)
       └─ ③ writeBrief(analysis, style, cuts) ─→ cache.brief + briefMd
  ←─ {analysis, styles, brief, briefMd, declamation}
UI: preselecciona styles[0], muestra/edita ficha
  └─POST /api/film {..., style, brief: briefMd, declamation}
       └─ makeFilm → writeDirection(material = NO_SUBS? + hookRule? + FICHA + GUION)
```

## File Changes

| File | Action | Description |
|---|---|---|
| `preproduction.mjs` | Create | Núcleo puro + `analyzeMaterial`/`rankStyles`/`writeBrief` + `preproduce()` orquestador |
| `song.mjs` | Modify | `export phrases`; extraer `cutFragment`/`transcribeFragment(file,start,duration,projectDir,language)` desde `songScript` (sin cambiar su contrato) |
| `orchestra.mjs` | Modify | `export HOOKS, SIZES, MOVES`; línea en prompt: «si el MATERIAL trae FICHA, sus decisiones mandan» |
| `film.mjs` | Modify | material con ficha (L479); guards L591–597; `writeFileSync(FICHA.md)` |
| `factory.mjs` | Modify | ruta `/api/film/preproduce`; `brief`/`declamation` en `/api/film` (L1096) |
| `stories.mjs` | Modify | `proposeStories` recibe catálogo ya pasado por `excludeStyles` |
| `ui/index.html` | Modify | paso «Preproducción» en los 3 modos |
| `tests/preproduction.test.mjs` | Create | tests puros |

## Interfaces / Contracts

```js
// puras
export function excludeStyles(styles, { hasCharacters, imageGen = false }) // → styles[]; quita needsImages si !imageGen; si hasCharacters quita category/uses ~ /diagram|data|datos|chart|infograf|math/i
export function pauseCuts(words, { minGap = 0.45, minLen = 3, maxLen = 7 }) // → [{start,end,text}] cortes en gaps de voz
export function detectDeclamation({ words, silences, duration }) // → { score 0..1, isDeclamation: score>=0.6, signals }
export function briefToMarkdown(brief) // → "# FICHA (manda sobre la dirección)\n..."
export function mergeCache(prev, step, result) // invalida pasos posteriores: analysis→borra styles+brief; styles→borra brief
// IA (askJsonFull(prompt, SCHEMA, model))
export async function analyzeMaterial({ text, words, mode, language, model })
export async function rankStyles({ analysis, styles, model }) // re-filtra slugs ∉ styles; rellena hasta 3 con los primeros permitidos
export async function writeBrief({ analysis, style, cuts, duration, model })
export async function preproduce({ root, req }) // lee/escribe preproduccion.json
```

Schemas (todos `additionalProperties:false`):
- **ANALYSIS**: `{kind: enum[cuento,poema,discurso,cancion,explicativo,anuncio], summary, tone, hasCharacters:boolean, characters[{name,role}], knownText:boolean, literal:string, language, peakEmotion: enum PEAKS, arc: enum ARCS}`
- **STYLE_RANK**: `{top:[{slug, reasons:[string]x3}] (1–3)}`
- **FICHA**: `{tecnico{duracion,formato,idioma}, estilo{slug,porque}, audio{tipo: enum[narracion,cancion,declamacion,mudo], notas}, historia{logline, arc: enum ARCS, hookType: enum HOOKS, peakEmotion: enum PEAKS}, reparto[{name,look}], mirada{palette[3–5],luz,textura}, escenas[{start,end,texto(literal),debeVerse[1–3],accion,size: enum SIZES,move: enum MOVES,link: enum LINKS}], prohibidos[2–8]}`

**`POST /api/film/preproduce`** body `{client,name,mode:"text"|"ideas"|"song", script?, idea?, track?,start?,duration?, language, model, step?: "analysis"|"styles"|"brief", style?, declamation?: true|false|null}` → `{analysis, styles:[{slug,name,reasons}], brief, briefMd, declamation:{auto,score,final}, cachedSteps}`. Sin `step` corre todo; con `step` reutiliza lo anterior de la caché (400 si falta). `style` fuerza el estilo de ③ (la persona eligió otro). Caché: `films/<client>/<name>/preproduccion.json` `{v:1, input hash, analysis, styles, brief, declamation, at}`; si cambia el hash del material se invalida todo.

**`POST /api/film`** (factory.mjs:1096): `brief: String(b.brief??"").slice(0,7000)`, `declamation: !!b.song && !!b.declamation`. Flags: `voice: b.song||b.mute ? false : …` (igual); `approve: (!b.song || declamation) && b.approve!==false`; `storyboard` análogo. `/api/film/approve` no cambia (reenvía `old.req`, que ya trae `brief`/`declamation`).

**film.mjs**: `const recite = !!req.declamation;` material = `${NO_SUBS?}${req.song ? "" : hookRule(req)}${req.brief ? req.brief + "\n\n" : ""}${prevDir…}GUION:…`. Guards: deadAir, scaleIssues, anatomyIssues, layoutIssues → `if (!req.song || recite)`; `narrationIssues` se queda `if (!req.song)`. L~535 `!direction && req.approve && !req.approved && !req.song` → `(!req.song || recite)`. Con declamación, `filmPrompt` añade «cortes en las pausas de voz, no en beats». Se escribe `FICHA.md` junto a `GUION.md`.

## UI (ui/index.html)

- Botón «🔎 Preproducir» en sección 1 (los 3 modos; en canción tras armar guion). Muestra top-3 con 3 razones; `gu.style = styles[0].slug` + marca «sugerido» en `drawGuionStyles` (nunca lanza solo).
- `<textarea id="guBrief">` editable con `briefMd`; botones «↻ re-rankear estilos» (`step:"styles"`) y «↻ reescribir ficha» (`step:"brief", style: gu.style`).
- En canción: checkbox `#guRecite` «Es declamación (voz hablada)» precargado con `declamation.auto`; si on, muestra Revisar/Storyboard. `startFilm` envía `brief` y `declamation`.

## Testing Strategy (strict TDD, `npm test`)

| Unidad | Casos |
|---|---|
| `excludeStyles` | personajes ⇒ sin diagrama/datos (por category y por uses); `!imageGen` ⇒ sin `needsImages`; sin personajes conserva diagramas |
| `rankStyles` re-filtro (con `ask` inyectable) | slug inventado/excluido descartado; relleno hasta 3 |
| `pauseCuts` | corta en gap ≥ minGap; fusiona < minLen; parte > maxLen; cubre 0→fin sin huecos |
| `detectDeclamation` | poema con gaps + silencios ⇒ true; canción densa ⇒ false; rap (denso, sin silencios) ⇒ false |
| `briefToMarkdown` | encabezado «manda», escenas con texto literal y tiempos, prohibidos |
| `mergeCache` | invalidación en cascada; hash distinto ⇒ vacío |

IA y ffmpeg quedan fuera de unit tests: los envoltorios aceptan `ask = askJsonFull` como parámetro para inyectar dobles.

## Migration / Rollout

No migration required. Sin `brief`/`declamation` el flujo actual es idéntico (rollback = revertir).

## Open Questions

- [ ] ¿Existe config de generador de imágenes? Hoy no: `imageGen = !!loadConfig().imageGen` (por defecto false ⇒ ✦ siempre excluidos).
- [ ] Umbral 0.6 de `detectDeclamation`: calibrar con 2–3 audios reales.
