# Piloto de Google Flow

Genera un video completo a partir de un guion: escenas de 8 s en Google Flow (Veo 3.1 Lite), las une, les pone narrador y música (y subtítulos si quieres) y limpia lo temporal. Todo se lanza y se sigue desde la interfaz (`node factory.mjs ui`, puerto 4600), sin pausas entre escenas.

## Flujo

```
guion (modelo-guion.md)
  → N escenas = duración ÷ 8 s
  → prompts (bloque base + escena + movimiento)
  → por escena, en Flow: abrir proyecto → abrir/crear colección → modo Video
        → prompt → esperar el video (1–5 min) → descargar 720p
  → unir las escenas
  → posproducción: narrador (voz local en español) + música + subtítulos opcionales
  → borrar los clips temporales (queda solo el video final)
```

Salida: `output/flow/<nombre>/<nombre>-final.mp4` (1080×1920). Estado y registro: `output/flow/<nombre>/estado.json` y `registro.json`.

## Formato del guion

Usa siempre `docs/flow/modelo-guion.md`: título, duración, estilo, personajes y luego `## Escena N (m:ss–m:ss)` con **Narración**, **Imagen** y **Movimiento**. El número de escenas sale de la duración (40 s = 5 escenas de 8 s), no del número de párrafos.

## Modos de generación

| Modo | Qué hace | Costo por escena |
|---|---|---|
| **Video directo** (recomendado, casilla marcada) | Sin imagen previa. Cada escena es un video de Veo 3.1 Lite 720p cuyo prompt lleva el bloque base completo (estilo y personajes). Mantiene el aspecto parejo entre escenas. | 10 créditos |
| Con imagen | Una imagen (Nano Banana) por escena y luego se anima. Las imágenes cuestan 0 créditos, pero el estilo y los personajes tienden a variar entre escenas. | 10 créditos |
| Solo imágenes | Solo genera imágenes, sin animar. | 0 |

CLI equivalente: `node flow-auto.mjs docs/flow/<plan>.md --motor pw --directo --voz --musica [--subtitulos]`.

## Navegador y sesión

El piloto usa Playwright conectado por CDP (`127.0.0.1:9333`) a un **Brave normal** con perfil propio `.flow-perfil/` (no se sube a git). Así tus sesiones de Google no se invalidan.

1. Una sola vez: `node flow-login.mjs` abre Brave con ese perfil. Inicia sesión en cada cuenta de Google y **deja la ventana abierta**.
2. `node flow-sesion.mjs` comprueba que la sesión sigue viva.
3. No abras DevTools sobre la pestaña de Flow mientras trabaja: bloquea todos los clics. El piloto la cierra solo si la encuentra.

El piloto usa una sola pestaña de Flow y no la cierra; al terminar solo se desconecta.

## Cuentas y créditos

- Las cuentas se resuelven **por correo** (el número `/u/N` depende del orden de inicio de sesión). El log muestra «👤 Cuentas con sesión».
- Los créditos de Flow se restablecen cada día a las **12:02 a. m.** Una cuenta marcada «sin créditos» se salta hasta el próximo reinicio.
- Al agotarse una cuenta, el piloto crea una colección nueva en la siguiente y continúa. Solo genera lo que falta (no repite escenas ya descargadas).
- **Créditos por cuenta** (archivo local `flow-cuentas.json`, no se sube a git): `{ "correo": { "creditos": N, "actualizado": <ms> } }`. El piloto usa primero la cuenta con más créditos (50 por defecto si no está anotada), descuenta 10 por escena y pone 0 si Flow avisa que se agotó. Un valor con `actualizado` posterior a una marca de «sin créditos» la anula. Ejemplo de uso: avisar que una cuenta recibió créditos extra.
- Cuentas a usar: campo «Cuentas» de la interfaz (correos separados por coma) o `--cuentas`. Vacío = todas las que tengan sesión.

## Posproducción

- **Narrador:** voz Supertonic en español, un tramo por escena a partir de `docs/flow/<plan>.guion.json` (`{ "narracion": [...] }`); se genera desde la narración del guion.
- **Música:** compuesta en tu equipo.
- **Mezcla:** la voz manda (voz 1,5 · música 0,14 · efectos 0,17).
- **Subtítulos:** opcionales, grabados en el video.
- `--posproducir` repite solo esta fase sobre un video ya unido.

## Interfaz

- Casillas: video directo, narrador, música, subtítulos, borrar temporales, una escena por vez, visto bueno por escena, solo imágenes.
- **Panel «⚙ Proceso»:** por escena muestra cuenta y pasos (✓ hechos, ⏳ actual), cambios de cuenta, avisos de ayuda y la posproducción.
- **Campana / Centro de procesos:** el piloto aparece como «Flow · <nombre>» con progreso, fase, último paso, **Cancelar** y, si falla, el motivo y **Descartar**.
- Video final con reproductor, miniaturas por escena y registro de texto.
- El borrador del guion, los prompts y las opciones se guardan solos.

## Si se detiene

El piloto se para y espera cuando algo falla (captura en `temporal/flow/<nombre>/fallo-<paso>.png`):
- **Enter / «Ya lo resolví»:** reintenta la escena. Ojo: en modo directo reintentar vuelve a generar el video (10 créditos); revisa antes en Flow si ya existe.
- **«Saltar cuenta»:** pasa a la siguiente cuenta.
- **Todas las cuentas agotadas:** relanza más tarde; continúa desde la escena pendiente.

## Archivos

| Archivo | Para qué |
|---|---|
| `flow-auto.mjs` | Orquestador: plan, cuentas, escenas, unir, posproducción, limpieza |
| `flow-pw.mjs` | Motor Playwright (CDP a Brave): abrir proyecto/colección, modo Video, esperar, descargar |
| `flow-post.mjs` | Narrador, música y mezcla |
| `flow-audio.mjs` | Voz, música, mezcla con ffmpeg y subtítulos |
| `flow-login.mjs` / `flow-sesion.mjs` | Inicio de sesión una vez / comprobación |
| `factory.mjs` | Servidor de la interfaz y rutas `/api/flow/auto/*` y `/api/runs` |
| `docs/flow/modelo-guion.md` | Formato fijo del guion |

## Cosas a tener en cuenta

- No reinicies el servidor (`node factory.mjs ui`) con un piloto en marcha: mata la corrida.
- No se renombra el proyecto de Flow: el botón «⋮» junto a su título abre un menú con «Borrar».
- Si Flow cambia su interfaz, los pasos fallan con captura en `temporal/`; los selectores están en `flow-pw.mjs`.
