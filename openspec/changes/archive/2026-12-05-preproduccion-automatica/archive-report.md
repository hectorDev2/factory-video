# Archive Report — preproduccion-automatica

Fecha: 2026-12-05. Store: openspec. Cambio archivado en `openspec/changes/archive/2026-12-05-preproduccion-automatica/`.

## Veredicto de verificación
- verify-report.md: **PASS WITH WARNINGS**. Sin hallazgos CRITICAL, por lo que el archivo está permitido.
- Tests: `npm test` 51/51 en verde (según verify-report).

## Hallazgos del verify
- WARNING ui/index.html:3407 (re-ranking sobrescribía `gu.style` pisando una elección manual): **RESUELTO**. Se añadió el flag `gu.manualStyle`, que se activa en los clicks manuales (ui/index.html:3424 y :3559) y se comprueba antes de preseleccionar en la línea 3407 (`step !== "brief" && !gu.manualStyle`). Verificado en código.
- WARNING: escenarios de UI (preselección, elección manual) y "Cortes en gaps/Sin pausas" sin test automatizado. **ABIERTO** (lógica en UI/prompt; queda como verificación manual).
- SUGGESTION factory.mjs:1070 (`duration: Number(b.seconds ?? b.duration)` ambiguo). **ABIERTO**, no bloqueante.

## Pendientes heredados (no bloquean el archivo)
- Verificación manual de UI y endpoint con IA real.
- Calibrar el umbral de `detectDeclamation` (0.6).

## Specs sincronizadas
No existía `openspec/specs/` antes del archivo, así que los deltas se copiaron como specs completas (no hubo merge ni requisitos eliminados).

| Dominio | Acción | Detalle |
|---------|--------|---------|
| film-preproduction | Creado `openspec/specs/film-preproduction/spec.md` | 5 requisitos añadidos |
| declamation-mode | Creado `openspec/specs/declamation-mode/spec.md` | 4 requisitos añadidos |

## Contenido del archivo
- proposal.md, exploration.md, design.md, specs/ (2 dominios), tasks.md (21/21 completas), verify-report.md, state.yaml (verify: done, archive: done).

## Trazabilidad
- Artefactos fuente: `openspec/changes/archive/2026-12-05-preproduccion-automatica/`.
- Specs principales: `openspec/specs/film-preproduction/spec.md`, `openspec/specs/declamation-mode/spec.md`.
- No se tocó código de aplicación. No se hizo commit.
