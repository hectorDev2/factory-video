# Proposal: Preproducción automática (analista → estilo → ficha)

## Intent

Hoy el estilo se elige a mano y la IA directora recibe un guion crudo (o escenas genéricas en canción). Queremos que la fábrica **analice el material, sugiera el estilo y escriba una ficha completa** antes de dirigir, y que una declamación (poema/discurso sobre audio) se trate como voz, no como música.

## Scope

### In Scope
- `preproduction.mjs`: ① `analyzeMaterial` (clasifica), ② `rankStyles` (top 3 con razones; exclusiones duras en código puro: personajes → sin estilos diagrama/datos; sin generador de imágenes → sin ✦), ③ `writeBrief` (ficha: técnico, estilo, audio, historia, reparto, mirada, escenas con texto literal + tiempos + debe verse + acción física + plano/movimiento/enlace, prohibidos).
- Funciones puras testeables: exclusiones, `pauseCuts(words)`, puntaje `detectDeclamation`, `briefToMarkdown`.
- `POST /api/film/preproduce` que encadena ①→②→③, con re-ejecución de un solo paso usando el análisis cacheado.
- Modelo = IA directora elegida en la UI (`guModel`).
- Modo declamación: auto (gaps de transcripción + `silencedetect`) + interruptor manual; corta escenas en pausas de voz y reactiva deadAir/escala/anatomía/contrato + storyboard/aprobar (no `narrationIssues`).
- Ficha → `material` de `writeDirection`; la ficha **manda** sobre arc, hook, peakEmotion, reparto y paleta.
- UI: estilo sugerido **preseleccionado** (nunca se aplica solo), visor/edición de ficha, en los 3 modos (texto, ideas, canción).
- README: subsección «en desarrollo» (hecha en esta fase).

### Out of Scope
- demucs/VAD/separación de voz.
- Tests E2E de UI; refactor de `ui/index.html`.
- Rehacer el catálogo/metadatos de estilos.

## Capabilities

### New Capabilities
- `film-preproduction`: análisis del material, ranking de estilos con exclusiones, ficha y endpoint encadenado/re-ejecutable.
- `declamation-mode`: detección de declamación, cortes en pausas y reactivación de checks.

### Modified Capabilities
- None (no hay specs en `openspec/specs/`).

## Approach

Approach 1 de la exploración: módulo nuevo con IA sólo para clasificar/puntuar/redactar (`askJsonFull` + schemas ANALYSIS, STYLE_RANK, FICHA con enums de `orchestra.mjs`); filtros y cortes en código puro. Strict TDD (`npm test`).

## Affected Areas

| Area | Impact | Description |
|------|--------|-------------|
| `preproduction.mjs` | New | 3 pasos + helpers puros |
| `factory.mjs` | Modified | `/api/film/preproduce`; relajar approve/storyboard con declamación |
| `film.mjs` | Modified | ficha como material; `req.declamation` en checks L591–597 |
| `song.mjs` | Modified | exportar `phrases`/transcripción; cortes en pausas |
| `orchestra.mjs` | Modified | exportar SIZES/MOVES; ficha manda |
| `stories.mjs` | Modified | usar el picker común |
| `ui/index.html` | Modified | paso de preproducción, preselección, toggle |
| `tests/preproduction.test.mjs` | New | tests puros |
| `README.md` | Modified | subsección «en desarrollo» |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| Latencia: 3 llamadas IA en serie | High | Re-ejecución por paso + caché del análisis |
| Falsos positivos de declamación (rap) | Med | Interruptor manual; umbral testeado |
| Metadatos de catálogo heterogéneos | Med | Exclusiones por `category`/`uses`/`needsImages` con tests |
| Conflicto ficha vs dirección | Med | Prompt declara que la ficha manda |

## Rollback Plan

Sin el paso de preproducción `POST /api/film` sigue igual (style manual, sin ficha). Revertir commits; `req.declamation` ausente = comportamiento actual de canción.

## Dependencies

- ffmpeg (`silencedetect`), transcripción existente (parakeet/whisper).

## Success Criteria

- [ ] `npm test` verde con tests de exclusiones, `pauseCuts`, `detectDeclamation`, `briefToMarkdown`.
- [ ] En los 3 modos aparece el estilo sugerido preseleccionado con 3 razones, sin aplicarse solo.
- [ ] Un estilo con personajes nunca sugiere diagrama/datos; sin generador nunca sugiere ✦.
- [ ] Una declamación corta escenas en pausas y pasa por storyboard/aprobación.
