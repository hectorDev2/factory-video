# Video Factory

Una **fábrica de videos cortos para redes sociales**, hecha para trabajar con varios clientes a la vez. Corre en tu computadora, se maneja desde el navegador y usa [HyperFrames](https://hyperframes.heygen.com) para renderizar y Claude Code para componer y traducir.

| Producto | Qué hace | Cuánto tarda |
|---|---|---|
| 🎬 **Reel con subtítulos** *(producto 1)* | Descargas un video de YouTube, Instagram, TikTok…, eliges el tramo y sale un reel vertical subtitulado con efectos, en español, inglés o ambos | ~5–8 min |
| 🎞️ **Video con música e imágenes** | Con las fotos y clips de un cliente y una canción, Claude monta un video con cortes y transiciones sobre el ritmo | ~8–15 min |
| ✨ **Motion graphics** | 26 plantillas animadas (intro con logo, oferta, reseñas, antes y después…): cambias los textos y sale un MP4 vertical, sin gastar IA | ~1–2 min |
| 🎞 **Película por guion** | Pegas un guion, eliges uno de 99 estilos (acuarela, noticiero, pizarra…) y la IA dirige una película entera hecha en código | 30–60 min |
| 🎶 **Videoclip con letra** | Eliges una canción y un fragmento: fondo animado que late con los beats, letra oficial o la tuya y traducción. También con escenarios de Lemo-Opuscar | ~3–8 min |
| 📥 **Descargas y recorte** | Bajas videos o música de YouTube, TikTok, Instagram… sin cliente, y recortas cualquier video sobre su línea de tiempo | segundos |
| 📣 **Marketing (TikTok)** | Pie con hashtags en 3 opciones, mejores franjas para subir y banco de hashtags | ~15 s |
| 🎵 **Música a medida** | Canciones compuestas por código, o por Claude leyendo la web del cliente. Sin derechos de terceros | ~3–15 s |
| 📦 **Lotes por plantilla** | Plantillas HTML + un JSON = muchos MP4 de una vez, por terminal | segundos por video |

> **Contenido de este documento:** [Casos de uso](#casos-de-uso) · [Requisitos mínimos](#requisitos-mínimos) · [Inicio rápido](#inicio-rápido) · [Reel con subtítulos](#-reel-con-subtítulos) · [Video con música e imágenes](#-video-con-música-e-imágenes) · [Música](#-música) · [Clientes y contenido](#-clientes-y-contenido) · [La interfaz](#la-interfaz) · [Arquitectura](#arquitectura) · [Dónde se guarda todo](#dónde-se-guarda-todo) · [Lotes por plantilla](#-lotes-por-plantilla-terminal) · [Referencia](#referencia) · [Límites y problemas conocidos](#límites-y-problemas-conocidos) · [Música y derechos](#música-y-derechos)

---

## Casos de uso

Qué puede hacer la persona que usa la factory, agrupado por producto. Las herramientas que trabajan detrás de cada caso están en la tabla de [Arquitectura](#qué-hace-cada-archivo).

```mermaid
flowchart TB
  U(["👤 Creador<br/>de contenido"])

  subgraph P1["🎬 Reel con subtítulos"]
    direction TB
    A1(["Traer un video por enlace o búsqueda"])
    A2(["Elegir el tramo escuchándolo"])
    A3(["Subtitular: efecto, idioma y duración"])
    A4(["Descargar el reel vertical"])
    A1 ~~~ A2 ~~~ A3 ~~~ A4
  end

  subgraph P2["🎞️ Video con IA"]
    direction TB
    B1(["Elegir cliente, red social y canción"])
    B2(["Ordenar carpetas y escribir textos"])
    B3(["Ver el plan de cortes"])
    B4(["Generar y editar textos después"])
    B1 ~~~ B2 ~~~ B3 ~~~ B4
  end

  subgraph P3["🎵 Música"]
    direction TB
    C1(["Buscar o descargar una canción"])
    C2(["Componer música a medida del cliente"])
    C3(["Generar una canción por parámetros"])
    C1 ~~~ C2 ~~~ C3
  end

  subgraph P4["👥 Clientes"]
    direction TB
    D1(["Crear un cliente y subir sus carpetas"])
    D2(["Importar su web: capturas, colores, logo"])
    D3(["Seguir procesos y reintentar fallos"])
    D1 ~~~ D2 ~~~ D3
  end

  U --> P1
  U --> P2
  U --> P3
  U --> P4

```

---

## Requisitos mínimos

Lo que necesitas para usar la factory. Está probada en un **Mac con Apple Silicon (macOS 26), 8 GB de RAM y 8 núcleos**; ese es el equipo mínimo que se ha comprobado.

### El equipo

| | Mínimo | Notas |
|---|---|---|
| **Sistema** | **macOS** | Es lo único probado. Usa la papelera de macOS (`~/.Trash`) y `open -R` para «mostrar en Finder». En Linux debería funcionar casi todo, pero no se ha probado; Windows no está soportado |
| **Procesador y RAM** | Apple Silicon, 8 GB | Renderizar abre un Chrome sin ventana. No se ha probado con menos de 8 GB |
| **Disco libre** | **≥ 10 GB** | Las herramientas ocupan ~1 GB (hasta ~2 GB con todos los modelos opcionales); cada video ocupa unos 20–40 MB terminado y 20–60 MB su proyecto editable |
| **Internet** | Sí, siempre | Descargas, Claude, las tipografías de la interfaz y la librería de animación (GSAP), que las composiciones cargan desde internet |

### El software

| Herramienta | Versión probada | Para qué | Cómo instalarla |
|---|---|---|---|
| **Node.js** | ≥ 22 (22.22) | Servidor y herramientas | [nodejs.org](https://nodejs.org) o `brew install node` |
| **Claude Code** (`claude`) | 2.1 | Compone los videos, corrige y traduce los subtítulos, decide la música | [claude.com/claude-code](https://claude.com/claude-code), y **iniciar sesión** una vez con `claude` |
| **ffmpeg** | 9.0 | Corta audio y video | `brew install ffmpeg` |
| **yt-dlp** | 2026.10 | Descarga y búsqueda de videos | `brew install yt-dlp` (YouTube cambia a menudo: mantenlo actualizado) |
| **whisper-cpp** | 1.x | Transcribe la voz | `brew install whisper-cpp` |
| HyperFrames | 0.9.79 (fijada) | Renderiza los videos | Se descarga sola con `npx` (no se instala a mano) |
| *Recomendado:* **Parakeet** | 0.6b v3 | Tiempos de voz más precisos para sincronizar los subtítulos | `npx hyperframes models install parakeet` |
| *Opcional:* Earshot | — | Efectos de sonido generados | `uv tool install "earshot @ git+https://github.com/Leonxlnx/earshot"` |
| *Opcional:* spotDL | — | Bajar canciones de Spotify | `uv tool install spotdl` |

La factory **no instala nada por su cuenta**: si falta una herramienta, la pantalla **Ajustes** te muestra el comando exacto.

### Lo que se descarga la primera vez

| Qué | Tamaño | Cuándo |
|---|---|---|
| Chrome sin ventana de HyperFrames | ~430 MB | Al renderizar o importar una web por primera vez |
| Modelo de voz de Whisper (`small`) | ~470 MB | Al subtitular por primera vez (`small.en` es otro modelo igual de grande, solo si subtitulas en inglés) |
| Parakeet | ~640 MB | Al instalarlo (opcional) |
| Playwright (la «cámara» de los motion graphics) | ~10 MB | `npm install playwright` (usa el Chrome sin ventana de HyperFrames, no descarga otro navegador) |
| Biblioteca Lemo-Opuscar (películas por guion) | ~260 MB de código + ~1,1 GB con sus paquetes, navegador, voz y música | Al clonarla en `vendor/` e instalar sus paquetes (opcional) |

### Cuentas

- **Claude:** una sesión de Claude Code iniciada (con tu suscripción o con una clave de API). **Gasta tu plan**: ver [qué gasta tu plan de Claude](#qué-gasta-tu-plan-de-claude).
- **Otras IAs (opcional):** los subtítulos y la música también pueden usar **ChatGPT (Codex)** o **Gemini** en vez de Claude. Se elige en *Ajustes → Inteligencia artificial* (con botón «Probar esta IA»); la clave de Gemini, si la usas, se guarda en `ai-config.json`, que no se sube a git. **«Video con IA» y «Película por guion» usan Claude como cerebro y Codex como obrero** (ver [Claude dirige, Codex construye](#claude-dirige-codex-construye)); sin Codex lo hace todo Claude.
- **Google Drive (opcional):** para enviar reels a la carpeta `reels-lyrics` instala `brew install rclone` y conecta tu cuenta una vez con `rclone config create factorydrive drive scope=drive` (autorizas en el navegador; la contraseña nunca pasa por la fábrica). Los reels enviados quedan marcados en *Videos* y tienen su propia categoría «☁ En Drive».
- **Junie (opcional, JetBrains):** también se puede elegir para los subtítulos y la música. Necesita una **suscripción activa de JetBrains AI** y su token (de [junie.jetbrains.com/cli](https://junie.jetbrains.com/cli)), que se pega en *Ajustes → Inteligencia artificial → Clave de Junie*. Sin suscripción responde «No active JetBrains AI subscription».
- **TikTok (opcional):** sube reels como **borrador** a la bandeja de tu app de TikTok con la Content Posting API (módulo `tiktok.mjs`). Hace falta registrar una app en TikTok for Developers; mientras no la apruebe, solo sirve con cuentas de prueba (*sandbox*). Las páginas de privacidad y términos que pide TikTok están en `docs/`.
- No hace falta cuenta de HyperFrames ni de YouTube.

### Qué necesita cada producto

| Producto | Node | Claude | ffmpeg | yt-dlp | Whisper / Parakeet | HyperFrames |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| 🎬 Reel con subtítulos | ✅ | ✅ | ✅ | ✅ (si descargas) | ✅ | ✅ |
| 🎞️ Video con música e imágenes | ✅ | ✅ | ✅ | — | — | ✅ |
| ✨ Motion graphics | ✅ | — | ✅ | — | — | — (usa Playwright + Python 3) |
| 🎞 Película por guion | ✅ | ✅ (Sonnet u Opus) | ✅ | — | — | — (usa Lemo-Opuscar) |
| 🎵 Música por parámetros | ✅ | — | ✅ | — | — | — |
| 🎵 Música con Claude | ✅ | ✅ | ✅ | — | — | — |
| 📦 Lotes por plantilla | ✅ | — | ✅ | — | — | ✅ |
| Descargar videos o canciones | ✅ | — | ✅ | ✅ | — | — |

### Cuánto tarda (medido en ese equipo)

| Tarea | Tiempo |
|---|---|
| Reel de ~20 s | 5–8 min en total |
| Reel de 60 s | ~8–10 min |
| Video con música e imágenes (15 s) | 8–15 min |
| Motion graphics (5–9 s) | ~1–2 min |
| Película por guion (~45 s) | 30–60 min |
| Música por parámetros | 2–3 s |
| Música con Claude | ~15 s |
| Render de un video largo | calcula 4–8 s por cada segundo de video; «Borrador» es más rápido |

---

## Inicio rápido

### Instalación

```bash
# 1. Herramientas (macOS con Homebrew)
brew install node ffmpeg yt-dlp whisper-cpp

# 2. Claude Code: instálalo (claude.com/claude-code) y abre una sesión una sola vez
claude

# 3. La factory
git clone https://github.com/hectorDev2/factory-video.git
cd factory-video
```

Para los **motion graphics** añade una sola dependencia: `npm install playwright` (queda en `node_modules/`, fuera de git). El resto no necesita `npm install`.

Opcionales:

```bash
brew install rclone                                   # enviar reels a Google Drive
rclone config create factorydrive drive scope=drive   # autorizas en el navegador, una vez

# Películas por guion (Lemo-Opuscar)
git clone --depth 1 https://github.com/lemomo-ai/lemo-opuscar.git vendor/lemo-opuscar
LEMO_OPUSCAR_HOME=$PWD/vendor/lemo-opuscar sh vendor/lemo-opuscar/plugin/skills/lemo-opuscar/scripts/setup.sh deps voice music

# Pintura con código para fondos y decorados de las películas (numpy + Pillow, sin API)
git clone --depth 1 https://github.com/cloveric/claude-drawing-skill.git vendor/claude-drawing
pip3 install numpy pillow
```

### Arrancar

```bash
npm run ui        # → http://localhost:4600
```

Todo se hace desde ahí. Abre **Ajustes** para comprobar que las herramientas están en verde. La primera vez que subtitules algo, Whisper descarga su modelo de voz (una sola vez).

---

## 🎬 Reel con subtítulos

El producto principal. Menú **Reels**.

```mermaid
sequenceDiagram
  autonumber
  actor U as Tú
  participant UI as Interfaz
  participant S as Servidor
  participant Y as yt-dlp
  participant W as Whisper
  participant C as Claude
  participant H as HyperFrames

  U->>UI: Pega un enlace o busca un video
  UI->>S: Vista previa ligera (480p)
  S->>Y: Descargar copia pequeña
  Y-->>UI: Reproductor para escuchar
  U->>UI: Marca inicio y fin del tramo
  UI->>S: Descargar solo ese tramo (hasta 1080p)
  S->>Y: Cortar con precisión de fotograma
  Y-->>S: clips/video-tramo.mp4
  UI->>U: Se abre «Subtitular el reel»
  U->>UI: Efecto, idioma, red social y duración exacta
  UI->>S: Crear reel
  S->>S: Recortar al formato vertical y separar el audio
  S->>W: Transcribir (Parakeet, con Whisper de respaldo)
  W-->>S: Palabras con inicio y fin
  S->>C: Agrupar en versos, corregir y traducir (1 llamada corta)
  C-->>S: Versos en español e inglés + frases clave
  S->>S: Elegir efecto, lugar y tamaño de cada frase
  S->>H: Comprobar y renderizar
  H-->>UI: output/ia/cliente/reel-nombre.mp4
```

### Cómo se usa

1. **Trae el video.** Elige el cliente donde se guarda, pega el enlace (YouTube, Instagram, TikTok, Facebook, X…) o búscalo por nombre. También puedes usar un video que ya tengas en la carpeta del cliente.
2. **Elige el tramo.** Con **✂ Elegir fragmento** se baja una copia ligera para escucharla en la página; arrastra las dos asas o pulsa «Inicio aquí» / «Fin aquí» mientras suena. El tramo final se baja en buena calidad con el corte exacto.
3. **Subtitula.** Se abre el diálogo con el efecto, color, fuente, posición, idioma en pantalla, destino y duración.
4. **Crea el reel.** El resultado aparece en la misma página, con reproductor, descarga y edición de textos.

### Efectos de subtítulos

| Efecto | Cómo se ve |
|---|---|
| **Dinámico** *(por defecto)* | Cada frase cambia de efecto, lugar, tamaño y color según el ritmo (ver abajo) |
| **Karaoke** | La palabra se llena de color mientras suena |
| **Pastilla TikTok** | Una cápsula de color salta de palabra en palabra |
| **Neón** | Cada palabra se enciende con brillo al decirse |
| **Golpe** | Palabras en mayúsculas que caen con fuerza |
| **Glitch** | Separación de color RGB que tiembla |
| **Cristal líquido (Viegas)** | Tarjeta de vidrio con rebote; las palabras aparecen al cantarse y la clave sale grande en Anton dorado |
| **Impacto (Viegas)** | Sin caja: las palabras se enfocan al cantarse y la clave sale gigante en Anton dorado |
| **Eco** *(automático)* | Para interjecciones repetidas («uh uh uh», «ooh», «na na»): ondas de contorno que se expanden y crecen un 10 % en cada repetición. No se traducen |

El verso va arriba y su traducción debajo. En 9:16 el texto queda dentro de la zona segura de todas las redes (a 672 px del borde inferior y 200 px de los lados).

Cada línea lleva una **placa oscura del tamaño del texto** (36 %) para que se lea sobre cualquier fondo, también sobre videos claros. Si HyperFrames avisa de un contraste justo, es solo un aviso: no impide generar el reel.

### Cómo entran y salen las frases

| Entrada | Salida |
|---|---|
| Subir, desde la izquierda, desde la derecha, zoom con rebote, caída con rebote y **desenfoque** (aparece borrosa y gigante hasta enfocarse) | Desvanecer, **desenfoque**, deslizarse a un lado, encogerse, o **dispersarse** (cada palabra sale volando por su lado) |

Cada efecto tiene sus entradas y salidas por defecto y el modo dinámico las va alternando.

**Palabra clave.** Claude marca en cada frase la palabra más importante o emotiva; esa palabra sale **más grande, de otro color** y con un pequeño salto al decirse. En el modo dinámico se omite en las frases tranquilas, para que las que importan destaquen.

### Modo dinámico: cómo decide cada frase

```mermaid
flowchart TD
  F["Frase con sus tiempos"] --> E["Energía del audio en esa frase<br/>frente al resto del video"]
  F --> V["Velocidad de habla<br/>palabras por segundo"]
  F --> K["¿Claude la marcó como clave?<br/>2 a 4 por video"]
  E & V & K --> S{"Puntuación"}
  S -->|"alta"| H["💥 Grande · centro o alto<br/>golpe, glitch o pastilla<br/>entra con zoom o rebote"]
  S -->|"media"| M["🎯 Tamaño normal · tercio inferior<br/>pastilla, neón o karaoke<br/>entra desde un lado"]
  S -->|"baja"| L["🌙 Algo más pequeña · abajo<br/>karaoke o neón suave<br/>entra subiendo"]
  H & M & L --> R["Nunca se repite el mismo<br/>efecto ni lugar dos veces seguidas"]
```

### Duración exacta

En el diálogo eliges el **destino** y la **duración exacta en segundos** (con atajos de 15, 20, 30, 45, 60, 90 y «Máx.») y desde qué segundo empieza. El máximo sale de la red y de lo que queda de video; la vista previa repite solo ese tramo.

| Red | Tipo | Medidas | Máximo |
|---|---|---|---|
| Instagram | Reels | 1080×1920 | 90 s |
| Instagram | Historias | 1080×1920 | 60 s |
| Instagram | Feed 4:5 / cuadrado | 1080×1350 / 1080×1080 | 60 s |
| Facebook | Reels | 1080×1920 | 90 s |
| Facebook | Historias / Feed 4:5 / cuadrado | 1080×1920 / 1080×1350 / 1080×1080 | 60 s |
| TikTok | Video | 1080×1920 | 60 s |
| YouTube | Shorts | 1080×1920 | 60 s |
| YouTube | Video 16:9 | 1920×1080 | 90 s |

> Un video horizontal pasado a vertical se recorta por el centro: pierde los lados.

### Subtitular un video completo

En el diálogo, el chip **🎞 Video completo** usa todo el video (hasta 30 min), y puedes escribir cualquier duración aunque pase del máximo de la red: te avisa («esa red no lo aceptará en ese formato») pero lo crea. Para transcripciones largas, Claude trabaja **por partes** (~260 palabras cada una, sin cortar una frase), así que el costo crece con la duración. El render también: calcula entre 4 y 8 s por cada segundo de video; con **Calidad: Borrador** va bastante más rápido.

---

## 🎞️ Video con música e imágenes

Menú **Crear**: un asistente de 4 pasos. Con las fotos y clips del cliente y una canción, Claude monta un video con cortes y transiciones que caen sobre el ritmo.

```mermaid
flowchart LR
  P1["① Cliente y formato<br/>cliente, red social,<br/>duración"] --> P2["② Música y beats<br/>canción y fragmento<br/>sobre los beats"]
  P2 --> P3["③ Contenido y ritmo<br/>carpetas ordenables,<br/>textos y plan de cortes"]
  P3 --> P4["④ Revisión y render<br/>calidad, modelo de Claude,<br/>efectos de sonido"]
  P4 --> OUT(["output/ia/cliente/video.mp4"])
```

### Qué pasa por dentro al pulsar «Generar»

```mermaid
flowchart TD
  A["Copiar las carpetas del cliente<br/>en el orden elegido"] --> B["Cortar la canción<br/>fades y volumen −14 LUFS"]
  B --> C["Beats exactos y golpes de energía"]
  C --> D["Plan de cortes:<br/>un corte en cada beat"]
  D --> E["Elegir la transición de cada corte<br/>según qué hace la música ahí"]
  E --> F["Crear los efectos de sonido<br/>y mezclarlos"]
  F --> G["Escribir BRIEF.md"]
  G --> H["Claude Code compone el video<br/>con HyperFrames"]
  H --> I{"hyperframes check"}
  I -->|"sin errores"| J["Renderizar a MP4"]
  I -->|"errores"| H
```

**Plan de cortes previo.** En el paso 3 se calcula, sin gastar Claude, qué imagen entra en cada beat y con qué transición, para que lo veas antes de generar.

**Transiciones según el ritmo.** Cada transición se elige mirando qué hace la canción en ese punto:

| La música en ese corte… | Transición |
|---|---|
| Golpe fuerte | Destello (`flash-through-white`, `editorial-flash-overlay`) o `glitch` |
| Energía alta, primer tiempo del compás | `whip-pan`, `cinematic-zoom` o `glitch` |
| Energía alta, contratiempo | Corte seco |
| Energía media | `whip-pan`, destello o zoom |
| Pasaje calmado | `light-leak` o fundido |

La duración sigue el tempo (más rápida cuanta más energía, nunca más de un tercio de la escena) y no se repite la misma transición dos veces seguidas.

**Efectos de sonido.** Cada transición lleva el suyo, con el golpe justo en el corte: whip-pan → whoosh, glitch → glitch digital, destello → impacto, light-leak → swell, corte seco → golpe, cierre → campanita. Fuentes en este orden: **Earshot** (generados en tu equipo), **Openverse** (grabaciones reales CC0 / CC BY; las CC BY quedan en `assets/SFX-CREDITOS.md`, inclúyelas al publicar) y la biblioteca de HyperFrames (sin red). Si un efecto no se consigue, se omite.

**Editar después.** Todos los textos se corrigen sin volver a gastar Claude (se re-renderiza en ~30 s). El proyecto queda abierto en `projects/<cliente>/<video>/` y se puede editar con `npx hyperframes preview`. Claude solo puede leer y escribir dentro del proyecto y ejecutar `hyperframes`, `node`, `ffprobe` y comandos de archivos; lo que hizo queda en `CLAUDE-RUN.json`.

---

## 🎵 Música

Menú **Música**. Cuatro maneras de tener una canción, y todas terminan en la misma biblioteca.

```mermaid
flowchart LR
  subgraph O["Cómo conseguirla"]
    D["⬇️ Descargar<br/>(solo experimental)"]
    P["🎛️ Generar por parámetros<br/>estilo, tempo, tonalidad, semilla"]
    I["✨ Componer con Claude<br/>a medida del cliente"]
    E["🎤 Eleven Music<br/>cantada o instrumental"]
  end
  D --> L[("Biblioteca<br/>music/")]
  P --> L
  E --> L
  I --> L
  L --> U["Usar en un video<br/>fragmento sobre los beats"]
  U --> V["Video con música e imágenes"]
```

| Origen | Licencia | Beats |
|---|---|---|
| Descargada (spotDL / yt-dlp) | ⚠️ ninguna: solo para probar | detectados |
| Generada por parámetros o con Claude | ✅ propia, sin derechos de terceros | **exactos** (se conocen) |
| Creada con Eleven Music | la de tu plan de ElevenLabs (queda anotada en la canción) | detectados |
| Subida en la carpeta `audio/` de un cliente | la que tú anotes | detectados |

**Generar por parámetros.** Seis estilos (reggaetón, house, trap, lo-fi, chiptune, pop), con tempo, tonalidad, escala, duración y **semilla** (la misma semilla da siempre la misma canción). Tiene intro, subida, drop, pausa, segundo drop y cierre. Por terminal:

```bash
node synth.mjs --styles
node synth.mjs --style house --bpm 124 --key A --scale minor --seed 7 --dur 45 --name "Promo verano"
```

**Componer con Claude.** Eliges el cliente (y, si quieres, qué debe transmitir). Claude lee su web importada, titulares, colores, productos y la red social, y decide estilo, tempo, tonalidad, progresión, groove, timbres y efectos. Es una llamada corta (~15 s) con respuesta validada. El «porqué» queda guardado: un pollo a la brasa salió en dembow a ~98 BPM; un spa de lujo, en lo-fi suave con campanas. Por terminal: `node compose-ai.mjs pedido.json`.

**Cantada o instrumental (Eleven Music).** Describes cómo debe sonar y eliges: sin voz, con letra de la IA o con tu letra. Usa tu cuenta de ElevenLabs (plan de pago) y gasta créditos. La licencia depende del plan: Starter, Creator y Pro son solo para uso individual; las empresas necesitan Scale, Business o Enterprise. Revisa [las condiciones](https://elevenlabs.io/music-terms) antes de publicar para un cliente.

**Buscador único.** Escribe en el buscador de Música: encuentra lo que ya tienes (con «Usar en un video») y, si no está, «Buscar en internet».

---

## ✨ Motion graphics

Menú **Motion**. Usa el kit `motion-graphics-viegas/` (de Viegas Estudio; **no va en este repositorio**: colócalo en la raíz de la fábrica): cada plantilla es una página HTML que se fotografía cuadro a cuadro con Chrome sin ventana y se convierte en MP4 con ffmpeg. **No gasta IA.**

1. Elige una de las **26 plantillas** (por sector: coach, abogado, inmobiliaria, restaurante, fitness, tienda, fotógrafo, educación, eventos y genéricas).
2. Elige cliente y nombre, cambia los textos y cifras (las listas de datos se editan como JSON) y la calidad (rápida 1080p 30 fps, o redes 1080p 60 fps).
3. **Vista previa** (6 cuadros) o **Crear el video**. El MP4 queda en `output/motion/<cliente>/` y sale en **Videos**.

Cada pieza se arma en `motion/<cliente>-<nombre>/` (fuera de git). Si no tienes Google Chrome, usa el navegador sin ventana que ya dejó HyperFrames.

## ✂️ Explicativo collage

De un tema o un guion sale un video vertical de unos 50 s con estilo de papel recortado: 6 escenas con titular animado, narración, música y subtítulos.

1. **El tema:** la IA lo parte en 6 escenas (titular, narración y descripción de las imágenes).
2. **Las escenas:** edita lo que quieras y elige colores y voz.
3. **Crear:** Flow dibuja las imágenes (0 créditos) y el equipo anima, narra y monta el video en `output/collage/`.

Cada escena tiene tres capas propias: el cartel de fondo, una segunda imagen que entra con la segunda frase y una figura recortada delante (`tools/recortar.py` le quita el fondo verde). Deja vacía la segunda imagen o la figura para no usarlas. Necesita el Brave del piloto con Flow en modo Imagen y Pillow (`python3`).

## 🎶 Videoclip con letra

Menú **Videoclip**. Una canción de tu biblioteca + un fragmento = un video vertical con la letra encima.

1. **Canción y fragmento:** elige el tramo sobre la forma de onda (arrastra el bloque o estira los bordes), escúchalo y pide «🔥 Sugerir los mejores segundos».
2. **La letra:** se busca la **oficial** (LRCLIB). Si no existe, o prefieres otra versión, **pega tu propia letra**: se localiza en lo que se oye y, si pegas la canción completa, sirve además de contexto para mejorar la traducción. Sin letra, se transcribe la voz (marcada «sin verificar»).
3. **Estilo:** 14 *moods* (triste, alegre, nocturno…) con fondos, neones y efectos gráficos acordes, y todos los efectos de letra (incluidos Cristal e Impacto del kit Viegas).
4. **Motor:** *Fondo animado* (rápido, determinista) o **Lemo-Opuscar**, que diseña escenarios sin texto en pantalla y los convierte en videoclip (necesita Claude).

Sincronía: tiempos por palabra con faster-whisper (venv de Lemo-Opuscar) y anclas de Parakeet; hay un desfase manual si hace falta afinar.

## 🎙 Clonar voz

En **Crear → Clonar voz**, con tu cuenta de ElevenLabs (la clonación depende de tu plan):

1. **La voz:** conecta tu clave de API y elige una voz de tu cuenta, o clona una nueva con 1 o 2 minutos de grabación. Clona solo tu voz o la de quien te dio permiso.
2. **Lo que dice:** escribe el texto o tráelo de una canción o de un video (letra oficial si existe; si no, transcripción). La voz recita la letra, no la canta.
3. **El video:** elige uno de tu Biblioteca. Si tiene música, puedes conservarla: baja sola mientras habla la voz. Se guarda como un video nuevo.

A ElevenLabs solo se envían las grabaciones de la voz y el texto. La clave queda en `ai-config.json` y los audios en `voces/`, ambos fuera de git.

---

## 📥 Descargas y recorte

- **Descargas:** pega un enlace (YouTube, TikTok, Instagram, Facebook, X), entero o un fragmento, video o solo audio. Se guardan en `downloads/` sin cliente; desde ahí los usas como música o los envías a un cliente.
- **Música desde YouTube:** en la pestaña **Música**, pega un enlace de YouTube y se baja el audio con título y artista a la biblioteca.
- **Recortar:** en cualquier video terminado, botón *Recortar*: tira de fotogramas con dos asas para elegir inicio y fin; se guarda como copia `-recorte`.

## 📣 Marketing

Menú **Marketing**, por cliente. Elige un video, el idioma y un enfoque (pregunta, emocional, directo, curioso) y la IA escribe **3 opciones** de pie con 3–5 hashtags de tu banco, editables y copiables. Muestra los próximos 7 días con tus franjas y el «próximo hueco». Horarios, hashtags, nombre del canal y notas se guardan solos en `media/<cliente>/marketing.json`.

## 🎞 Película por guion

Menú **Guion**. Usa [Lemo-Opuscar](https://github.com/lemomo-ai/lemo-opuscar) (clonado en `vendor/lemo-opuscar/`, licencias por archivo: revísalas antes de usar el resultado comercialmente): **99 estilos** de película hechos enteros en código, sin modelo de video.

1. Pega el guion (cada párrafo o línea es una escena), elige cliente, nombre, idioma, formato (vertical u horizontal), duración, si lleva narración y si va **sin subtítulos** (ningún texto sobre la imagen, salvo el de los objetos dibujados).
2. Elige el **estilo** en la galería. Los marcados con ✦ (Manga Panels, Text Flash Cuts, Comic History Cartoon) necesitan un generador de imágenes propio.
3. Elige la IA directora (**Claude Sonnet**, recomendada con plan Pro, u Opus) y el esfuerzo (medio o alto).
4. La IA sigue las guías de la biblioteca dentro de `films/<cliente>/<nombre>/` y deja `final.mp4` y sus subtítulos `.srt`, que se copian a `output/film/<cliente>/`.

**Cuesta mucho:** 30–60 min y bastante plan (unos 10 M de tokens de Codex por película). Repetir el mismo nombre retoma el trabajo que ya haya en la carpeta.

**Del guion a la película:**

- **💡 Que la IA proponga la historia** (`stories.mjs`): propone 3 historias peruanas reales (fuente, conflicto, giro, frase de gancho y estructura narrativa) y escribe el guion completo con la fórmula que mejor funcionó en TikTok: adelanto del conflicto en 0–3 s → planteamiento → tensión → giro → remate → cierre en bucle con una pregunta al público.
- **Revisar la historia antes de construir** (casilla, encendida por defecto): Claude escribe la dirección y el trabajo queda «Por aprobar». *Aprobar y construir* o *Rehacer con estos cambios*; así no se gasta lo caro en una historia que no convence.
- **Si Codex llega a su límite de uso**, el trabajo se marca «Se retoma HH:MM» y se reanuda solo a esa hora, desde donde quedó.
- **Pie para TikTok automático:** al terminar se escriben 3 pies (abren con el conflicto, no revelan el giro, cierran con una pregunta, 4–5 hashtags sin #fyp). Se guardan en `<video>.pie.txt` y en la ficha de la galería con botón *Copiar*.

**Reglas que sigue la dirección y que se comprueban al final:**

| Regla | Qué pide | Cómo se comprueba |
|---|---|---|
| Gancho | Escena 1 (0–3 s) = adelanto del momento más tenso; título y autor al final | Revisión de Claude (primer fotograma) |
| Ritmo | Duración como tope, voz ≥ 60 %, escenas de 3–7 s, ≤ 1 s de silencio, nada congelado > 1,5 s | `deadAir()`: silencios y planos congelados medidos con ffmpeg |
| Estructura | Arco narrativo, tipo de gancho y de final (`loop_close`) declarados | `DIRECCION.md` |
| Planos | Tamaño y movimiento por escena; dos vecinas nunca iguales; ≤ 2 planos quietos | Se corrige en código (`varyShots`) |
| Reparto | Cada personaje con rasgos que lo distinguen en silueta; una función por personaje | Hoja de reparto + revisión |
| «Debe verse» | 1–3 cosas visibles por escena | Hoja de contacto de Codex + revisión de Claude |
| Escala y claridad | Nadie > 1,3× otro en el mismo plano; nadie tapa > 30 % de otro; protagonista ≥ 35 % del alto; ≤ 2 planos generales; ≤ 3 cuerpos enteros | `escala.json` (cajas reales) + `auditShot` de `tools/rig.js`, que la fábrica vuelve a pasar |
| Personajes vivos | Respiración, parpadeo cada ~3,5 s, sombra de contacto, un solo ojo de perfil | `idle()`, `blink()`, `contactShadow()`, `faceView()` de `tools/rig.js` |
| Zona segura | Libres 288 px arriba, 422 abajo, 65 a la izquierda y 184 a la derecha (TikTok/Reels/Shorts) | Recuadro rojo dibujado en los fotogramas que revisa Claude |
| Paleta y cierre | Solo colores de la paleta; el cierre es una imagen de la historia con el título encima | Revisión de Claude |
| Pantalla llena | La imagen ocupa todo el cuadro: nada de paneles cuadrados con franjas vacías | Vista de móvil (24 fotogramas a 360 px) que revisa Claude |
| Enlaces | Cada escena dice por qué se llega a ella: paso siguiente, mismo sitio, transformación, iris, escala, punto de vista, causa-efecto, salto de tiempo, vuelta atrás o el único golpe | Campo `link` de `DIRECCION.md` |
| Texto | Nada cortado por el borde, encimado con otro, bajo la interfaz de la app ni que no salga del guion | `review/textos.json` de `tools/textspy.js` + `textIssues()` |
| Narración fiel | Cada frase de la voz sale del guion | `narrationIssues()` compara `voice/lines.tsv` con el guion |
| Movimiento | Lo que tiene masa se mueve con muelles | `springMove()` / `springTrack()` de `tools/rig.js` |

**Lo que dice la investigación, aplicado a cada película** (reglas fijas de dirección, encargo y revisión):

| Regla | Por qué |
|---|---|
| Fotograma 0 con un **rostro en primer plano**; primera frase **concreta y sin resolver** | Las caras atraen la atención más que los objetos (Yang et al., *Marketing Science*); la curiosidad sube con preguntas concretas sin respuesta, ni vagas ni explícitas (Loewenstein; metaanálisis de 8.977 titulares) |
| **Emoción final de alta activación** (`peakEmotion`: asombro, inquietud, miedo, indignación, sorpresa o diversión), nunca tristeza o calma | Lo que activa se comparte más; la tristeza se comparte menos (Berger y Milkman, 2012) |
| **El momento más fuerte en los últimos 5 s**, título encima ≤ 1,5 s; la revisión marca los finales que se apagan | Regla del pico y el final (Kahneman): se recuerda lo más intenso y el final |
| Cierre en bucle (`loop_close`) | TikTok cuenta ver el video completo y volver a verlo como señal fuerte de interés |
| Pie con **pregunta de tipo variado** (opinión, dilema, culpa, predicción, experiencia, elección), sin repetir las de los últimos 6 videos | Las preguntas suben los comentarios; repetir siempre la misma cansa |
| Fluidez a 30 fps, dibujo a 2×, máster a 10–16 Mbps, personajes con luz, sombra y expresión | TikTok recomprime: un máster pobre queda borroso; el movimiento a saltos se mide y se devuelve |

**Anatomía compartida (`tools/anatomy.js`):** todo personaje humanoide sale del mismo esqueleto jerárquico (pelvis → columna → cuello → cabeza; hombro → codo → muñeca; cadera → rodilla → tobillo) con proporciones por complexión (adulto, delgado, robusto, niño, anciano), **límites articulares** (codos y rodillas nunca al revés), **IK de dos huesos** con restricciones, una **biblioteca de poses** (de pie, caminar, correr, sentado, arrodillado, apoyado, tumbado, brazos cruzados, alcanzar, sostener, trepar, sostener a otra persona) con claves de preparación → ejecución → recuperación, **contornos orgánicos** ahusados y sin costuras, **ropa separada** del cuerpo (camisa, levita, pantalón, falda, hábito, capa, velo, sombrero) y **contactos** con suelo, asiento, baranda u otro personaje. El estilo solo decide colores, trazo y textura. Cada personaje tiene **hoja de modelo** (frente, tres cuartos, perfil, espalda) que se aprueba con el storyboard; Codex graba `anatomia.json` en cada fotograma clave y la fábrica rechaza miembros despegados, proporciones que cambian, rodillas o codos invertidos, pies que flotan y cuerpos que se atraviesan. Diagnóstico por capas en `review/anatomia/`. Pruebas: `npm test` (incluye regresiones de fallos reales: la cabeza suelta de *La monja de la llave*, rodillas invertidas, pies flotando, cuerpos encimados).

**Estilo propio «Cartoon Motion Graphics 2D»** (`styles/cartoon-2d/`, kit en `tools/cartoon/cartoon.js` sobre `anatomy.js`): dibujos animados vectoriales de contorno grueso y cabezas grandes para comedia, divulgación y gaming. El kit trae personajes por plantilla (peinados, ropa, accesorios, proporciones; vistas de frente, tres cuartos, perfil y espalda), 10 expresiones, bocas para lip sync desde la voz, 7 poses de mano, primitivas de animación (anticipación, sobrepaso, squash & stretch con volumen, salto, trayectorias curvas, respiración, parpadeo, temblor, pop, movimiento secundario), habitaciones con perspectiva (dormitorio, oficina, aula), calle, 12 piezas de atrezo con anclas de contacto y `propScaleFor` para ajustarlas a cada personaje, efectos (líneas de velocidad, estallido, destello, emotes) y texto cinético. Todo devuelve formas que se pintan en Canvas (película) o SVG (hojas de personaje, expresiones, bocas, manos y poses). Codex usa el kit y solo escribe la escena y la animación.

**Personajes cartoon orgánicos y Character Lab** (`tools/cartoon/figure.js`, `tools/cartoon/lab.mjs`): miembros de un solo contorno Bézier con la articulación redondeada (no se pliegan), torso de una pieza con hombros, ropa como capas de la misma geometría, manos por falanges (12 poses, izquierda/derecha, orientación, palma unida a la muñeca), `reachObject` para que la mano toque de verdad teclado, ratón, taza, teléfono, pomo o baranda (o diga cuánto acercarse), y `figureIssues` que rechaza poses forzadas. El Lab genera giro, manos, poses, expresiones, esqueleto, siluetas, objetos y pruebas de estrés por personaje y solo aprueba si pasa todos los criterios; el programador de *El programador que borró el universo* es la regresión (`npm test`).

**Storyboard con dibujos:** después de aprobar la historia, Codex dibuja un fotograma clave por escena con el mismo código que usará la película y lo junta en una hoja numerada. Lo apruebas o pides cambios por número de panel; la película se construye sobre ese código. Sirve para cazar encuadres, escalas, caras o pantallas a medio llenar antes de lo caro. Se quita con la casilla «Storyboard con dibujos».

**3D con recursos reales:** en los 11 estilos que se ruedan con three.js, Codex usa luz (HDRI), texturas y objetos gratis de [Poly Haven](https://polyhaven.com) (CC0: valen para clientes sin pedir permiso) con `tools/polyhaven.mjs`, y revisa cada decorado desde 6 ángulos con `tools/vistas3d.js` (nada flotando, atravesado o fuera de escala); Claude mira esas vistas en la revisión. A mano: `node tools/polyhaven.mjs buscar hdris "night city"` y `node tools/polyhaven.mjs bajar <id> --out carpeta` (caché en `.cache/polyhaven`). Idea tomada de [mcp-for-blender](https://github.com/ahujasid/mcp-for-blender); no se usa su código (GPLv3).

**Gramática y estilos de [animate](https://github.com/cth9191/animate)** (`vendor/animate/`, MIT): los enlaces entre escenas, las reglas de oficio (algo nuevo cada 2–4 s, un color reservado, tamaño de teléfono, lo prohibido por genérico), los muelles, la transformación de una forma en otra (`kit/morph.js`) y 7 estilos más: tinta rayada, papel recortado, isométrico, matemático, pixel art, risografía y cuaderno de bocetos.

**Pintura con código:** en 36 estilos (teatro de sombras, manuscrito iluminado, tinta, acuarela, grabado, collage de periódico…) Codex pinta los fondos, decorados y la imagen del cierre con [claude-drawing](https://github.com/cloveric/claude-drawing-skill) (`vendor/claude-drawing/`, MIT) y anima encima. Lee solo la cabecera del módulo y su ejemplo, nunca su `SKILL.md` de 740 KB.

## 🎥 Piloto de Google Flow

Menú **Flow**. Convierte un guion en un video completo, solo y sin pausas entre escenas: genera cada escena de 8 s en Google Flow con **Veo 3.1 Lite (720p, 10 créditos)**, las descarga, las une, les pone **narrador en español y música** (y subtítulos si quieres) y borra lo temporal. Queda un único `output/flow/<nombre>/<nombre>-final.mp4` vertical de 1080×1920.

1. Escribe el guion con el formato fijo de [`docs/flow/modelo-guion.md`](docs/flow/modelo-guion.md): `## Escena N (m:ss–m:ss)` con Narración, Imagen y Movimiento. Las escenas salen de la duración ÷ 8 s (40 s = 5 escenas).
2. Una sola vez: `node flow-login.mjs` abre un Brave normal con un perfil propio (`.flow-perfil/`, fuera de git); inicia sesión en tus cuentas de Google y deja la ventana abierta. El piloto se conecta a ese Brave con Playwright, sin volver a pedir login.
3. En la pestaña, pulsa **▶ Generar todas las escenas**. Con **Video directo** (marcado por defecto) cada escena lleva el bloque base de estilo y personajes en su prompt, sin imagen previa, y los personajes se mantienen parejos.

Si una cuenta se queda sin créditos (se restablecen cada día a las 12:02 a. m.), crea una colección en la siguiente cuenta y continúa; usa primero la que más créditos tiene (`flow-cuentas.json`, local). Todo el proceso se ve en la interfaz: el panel **⚙ Proceso** (cuenta y paso de cada escena) y el **Centro de procesos** de la campana, con progreso y botón de cancelar.

Guía completa (modos, cuentas y créditos, posproducción, qué hacer si se detiene): [`docs/flow/piloto-flow.md`](docs/flow/piloto-flow.md).

## 🔎 Estudio de canales de éxito

```bash
node estudio.mjs https://www.youtube.com/@CANAL --formato shorts --muestra 40 --top 5
```

Toma los últimos videos del canal, calcula cuánto rinde cada uno frente a la mediana y compara **los mejores con los peores**: cortes por minuto, primer corte, palabras por minuto, color, gancho y cierre. Claude lo resume en patrones con su nivel de confianza y recomendaciones. Queda en `estudios/<canal>/` (fuera de git): `informe.md`, `datos.json` y, por video, `gancho.jpg` (los 8 primeros segundos) y `hoja.jpg`.

Si las recomendaciones te convencen, repite con `--aplicar`: pasan a `estudios/lecciones.json` y el generador de historias y guiones las usa. No gasta créditos de vidIQ; usa una llamada corta a Claude por canal. Solo está probado con YouTube (TikTok no deja listar perfiles con el `yt-dlp` instalado). Si las descargas fallan con error 403, `yt-dlp` está desactualizado: `pip install -U yt-dlp`.

### Análisis a fondo de un video

```bash
node estudio.mjs --fondo https://www.youtube.com/shorts/ID     # o la ruta de un archivo
```

Usa [rea-video](https://github.com/JuneYaooo/rea-video) (Apache-2.0): plano por plano, cómo está hecho, textos en pantalla, voz, música, efectos y cómo rehacerlo. Claude mira los planos con tu sesión (gasta tu plan y no cuenta en el presupuesto de la fábrica); con `--sin-ia` no lo usa y el desglose es mucho más débil. Deja `resumen.md` en español y `report.html` (en inglés) en `estudios/a-fondo/`.

Instalación, una vez (queda en `vendor/`, fuera de git):

```bash
git clone https://github.com/JuneYaooo/rea-video vendor/rea-video && cd vendor/rea-video && git checkout 79840bd
python3.12 -m venv .venv && .venv/bin/pip install -e ".[ocr,asr]"
.venv/bin/pip uninstall -y opencv-python && .venv/bin/pip install --force-reinstall --no-deps "opencv-python-headless>=4.8,<5"
```

**Desde la interfaz:** Biblioteca → **Reverse**. Pega un enlace o sube un archivo y verás las medidas, la explicación en español por capas (con cómo rehacer cada una), el audio separado y el desglose plano por plano. El código está en `reverse.mjs`.

## ☁ Google Drive

En **Videos**, pulsa **☑ Seleccionar**, marca los reels y **☁ Enviar a Drive**. Se suben con `rclone` a una sola carpeta, `reels-lyrics`, con nombre `<cliente>-<reel>.mp4`. Los enviados llevan la insignia **☁ Drive** y tienen su propia categoría en el filtro. El registro vive en `drive-sent.json` (fuera de git). La contraseña de Google nunca pasa por la fábrica: autorizas tú en el navegador.

## 👥 Clientes y contenido

Todo gira alrededor del **cliente activo** (menú de arriba a la izquierda). Cada cliente tiene su ficha y sus carpetas en `media/<cliente>/`.

```mermaid
flowchart TD
  C["👤 Cliente"] --> S["Subir archivos o carpetas<br/>cada subcarpeta se conserva"]
  C --> W["🌐 Importar su web"]
  C --> D["⬇️ Descargar videos por enlace"]
  S --> M[("media/cliente/<br/>items · shots · logo · clips · audio …")]
  W --> M
  D --> M
  W --> J["site.json<br/>colores, tipografías,<br/>titulares y secciones"]
  M --> R["Se usa en los videos"]
  J --> R
  M -->|"carpeta audio/"| L[("Biblioteca de música<br/>a nombre del cliente")]
```

**Importar una web.** Pega la dirección (o `http://localhost:3000`) y la factory la abre en un Chrome sin ventana con medidas de móvil. **Solo lee páginas públicas**: no inicia sesión, no envía formularios, no hace clic y salta `/admin`, `/login`, `/checkout`, `/carrito`, `/api`… Guarda capturas (`shots/`), una grabación haciendo scroll (`recorridos/`), fotos de productos con su nombre (`items/`), el logo (`logo/`) y `site.json`. Al volver a importar solo se reemplazan los archivos `web-*`; lo que subiste tú no se toca.

**Descargar videos.** Funciona con cualquier sitio que entienda `yt-dlp`. Se guarda como MP4 H.264 (hasta 1080p, máx. 700 MB) en `clips/`, con el origen anotado en `.sources.json`. Muestra el avance real, el tiempo transcurrido y se puede cancelar. La factory usa el `yt-dlp` más reciente que encuentre; si YouTube devuelve un 403, actualízalo. Los videos privados no se pueden bajar (no usa tus cuentas).

### Gestionar un cliente

La lista de **Clientes** muestra cada uno con **Abrir · Renombrar · Eliminar**. La ficha tiene arriba su nombre y las acciones («🎬 Crear reel», «🎞️ Video con IA» y «⋯» con renombrar, editar datos y eliminar) y seis pestañas, cada una con solo lo que corresponde:

| Pestaña | Qué muestra |
|---|---|
| **Resumen** | Qué le falta para estar listo (con el botón para resolverlo), lo que está en marcha y sus últimos videos |
| **Contenido** | Sus carpetas y la subida de archivos; descargar videos por enlace |
| **Web** | Importar su web y ver lo que se leyó |
| **Videos** | Los videos terminados |
| **Música** | Sus canciones de marca |
| **Datos** | Un formulario corto: marca, rubro, web, llamada a la acción y notas de estilo |

Lo que guardas en **Datos** (`media/<cliente>/profile.json`) se usa como valor inicial al crear videos (marca, llamada a la acción y notas) y como contexto para la música que compone Claude; lo que escribas a mano en un video no se pisa.

- **Renombrar** cambia la carpeta del cliente y mueve con ella sus videos, sus proyectos y las canciones que lleven su nombre. No se puede si tiene un proceso en marcha ni si ya existe otro cliente con ese nombre.
- **Eliminar** muestra antes qué contiene y deja elegir qué más quitar: sus videos y proyectos (vienen marcados) y sus canciones (no, porque se pueden reutilizar). Todo va a la **papelera de macOS** y se puede recuperar.

---

## La interfaz

Diseño «Obsidian Kinetic», creado en Stitch (las pantallas de referencia están en `stitch_video_factory_ui_redesign/` y el brief en `UX-BRIEF.md`).

```mermaid
flowchart TD
  NAV(["Menú lateral"]) --> I["Inicio<br/>resumen y atajos"]
  NAV --> R["Reels 🎬<br/>producto 1"]
  NAV --> CL["Clientes"]
  NAV --> CR["Crear 🎞️<br/>asistente de 4 pasos"]
  NAV --> V["Videos<br/>galería y editor de textos"]
  NAV --> VC["Videoclip 🎶"]
  NAV --> DL["Descargas"]
  NAV --> MK["Marketing"]
  NAV --> M["Música"]
  NAV --> A["Ajustes<br/>herramientas y valores"]
  CL --> F["Ficha del cliente<br/>Contenido · Web · Videos · Música"]
  TOP(["Barra superior"]) --> B["🔍 Buscar clientes, videos,<br/>canciones o pegar un enlace"]
  TOP --> SW["Cambiar de cliente"]
  TOP --> BELL["🔔 Procesos<br/>en cola, trabajando, fallidos"]
```

---

## Arquitectura

Vista general de la fábrica: tú pides desde la interfaz, Claude dirige, Codex construye, y el render, el audio y las salidas pasan por las herramientas locales.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/arquitectura/fabrica-dark.png">
  <img src="docs/arquitectura/fabrica.png" alt="Diagrama de la fábrica de video: en tu equipo la interfaz Video Factory pide el guion a Claude, que dirige, y Codex construye; HyperFrames renderiza con la voz, ffmpeg monta y Whisper subtitula con la voz aislada por Demucs y la letra oficial de LRCLIB; el resultado se exporta a Google Drive y TikTok" width="100%">
</picture>

<sub>Generado con la skill [stack-diagram](https://github.com/caru-ini/stack-diagram) (MIT). La fuente editable está en [`docs/arquitectura/fabrica.html`](docs/arquitectura/fabrica.html) (ábrela en el navegador; funciona sin internet).</sub>

El detalle de cada flujo, módulo por módulo:

```mermaid
flowchart LR
  UI["🖥️ Navegador<br/>ui/ · HTML, CSS y JS<br/>una sola página"] <-->|"JSON"| API["⚙️ Servidor local<br/>factory.mjs<br/>puerto 4600"]

  API -->|"descargas"| YT["⬇️ yt-dlp"]
  API -->|"importar webs"| SITE["🌐 site.mjs<br/>Chrome sin ventana"]
  API -->|"lanza un proceso<br/>uno a la vez"| RUN["📋 runs/id.json<br/>cola y estado"]
  API --> SYN["🎵 synth.mjs<br/>compose-ai.mjs<br/>música"]

  RUN --> GEN["🎞️ generate.mjs<br/>video con IA"]
  RUN --> LYR["🎬 lyrics.mjs<br/>reels y subtítulos"]

  GEN --> SFX["🔊 sfx.mjs<br/>efectos de sonido"]
  GEN --> CC["🤖 Claude Code"]
  LYR --> CC
  SYN -.->|"solo al componer<br/>con Claude"| CC
  GEN --> HF["🎞️ HyperFrames<br/>composición y render"]
  LYR --> HF
  LYR --> WH["🎙️ whisper-cli"]
  GEN --> FF["🔧 ffmpeg"]
  LYR --> FF
  SYN --> FF
```

**Cada generación es un proceso independiente.** El servidor lanza `generate.mjs` y su estado vive en `runs/<id>.json`; así sobrevive aunque cierres la página. Hay un candado: solo corre uno a la vez y los demás esperan en cola.

```mermaid
stateDiagram-v2
  [*] --> en_cola: se crea
  en_cola --> trabajando: le toca el turno
  trabajando --> listo: MP4 renderizado
  trabajando --> falló: error o límite del plan
  trabajando --> falló: el proceso murió
  falló --> en_cola: Continuar con Claude
  falló --> listo: Renderizar como está
  falló --> [*]: Descartar
  listo --> [*]
```

La interfaz solo muestra como «en proceso» lo que **de verdad está vivo** o quedó a medias: si el proceso murió se marca como fallido, y lo fallido se oculta solo cuando ya existe el video o hay una ejecución más nueva.

### Fichas de video en InsForge

Cada video terminado sube su **ficha** (nombre, tipo, cliente, canción y artista, estilo, duración, control de calidad, licencia de la voz) a la tabla privada `videos` de un proyecto [InsForge](https://insforge.dev). **No se suben** los MP4, ni el guion, ni la letra, ni claves. Se vincula una vez con `npx @insforge/cli login` y `npx @insforge/cli link --project-id <id>`; se enciende o apaga en *Ajustes → Fichas en InsForge*, que también sube las de los videos que ya existían. También se guardan, en tablas privadas del mismo proyecto: los **trabajos** (resumen, sin guiones ni letras), el **uso de IA**, el **catálogo de música** (sin audio), las **publicaciones** (qué subiste, dónde y cuándo) y las **estadísticas de TikTok** (resumen diario y por video; se importan en *Publicar → TikTok*; cada fila se une sola a su video por el título o el pie).

**Técnica de cada video** (`analisis.mjs` → tabla `video_tecnica`, en segundo plano al terminar): lo que decidió la dirección (arco, gancho, final, escenas, planos, movimientos, reparto, paleta), lo medido en el archivo (cortes por minuto, primer corte, % con voz, palabras por minuto, huecos, brillo, saturación, contraste, 5 colores dominantes), la nota de la revisión, los tokens gastados y el pie. Sus fotogramas (gancho, uno por escena, cierre y hoja de contacto) van al bucket privado `fotogramas`. La vista **`analisis_videos`** cruza técnica y público (vistas, % de me gusta, comentarios, compartidos y retención) para ver qué funciona. La carpeta `.insforge/` (con la clave del proyecto) está en `.gitignore`, y el esquema de la tabla está en `migrations/`.

### Qué hace cada archivo

| Archivo | Responsabilidad |
|---|---|
| `factory.mjs` | Servidor, API, descargas, estado de herramientas y comandos de terminal |
| `run-history.mjs` | Lee y resume el historial de ejecuciones de `runs/` |
| `render-queue.mjs` | Ejecuta los renders de plantillas de uno en uno y registra su progreso |
| `generate.mjs` | Video con IA: corta la música, plan de cortes, transiciones, brief, Claude, render |
| `lyrics.mjs` | Reels y subtítulos: transcripción, traducción, modo dinámico, escena y render |
| `collage.mjs` · `collage-motion.mjs` | Explicativo collage: plan, imágenes en Flow, movimiento por capas y montaje |
| `tools/recortar.py` | Quita el fondo liso de las figuras del collage |
| `clip.mjs` | Videoclip con letra: plan visual por mood, fondo animado (`clip/fondo.html`) y motor Lemo |
| `clonar-voz.mjs` | Clonar voces con ElevenLabs, locutar un texto o letra y ponérselo a un video |
| `musica-eleven.mjs` | Canciones originales con Eleven Music (instrumentales, con letra de la IA o con la tuya) |
| `lyricsource.mjs` | Letra oficial (LRCLIB), localizar la letra pegada y alinearla con las palabras oídas |
| `fwords.py` | Tiempos por palabra con faster-whisper |
| `film.mjs` | Película por guion y escenarios de Lemo-Opuscar |
| `flow-auto.mjs` | Piloto de Google Flow: plan, cuentas y créditos, escenas, unir, posproducción y limpieza |
| `flow-pw.mjs` | Motor Playwright (CDP a un Brave normal): proyecto, colección, modo Video, espera y descarga |
| `flow-post.mjs` · `flow-audio.mjs` | Narrador en español, música, mezcla (la voz manda) y subtítulos del video de Flow |
| `flow-login.mjs` · `flow-sesion.mjs` | Iniciar sesión una sola vez en el perfil del piloto y comprobar que sigue viva |
| `orchestra.mjs` | Reparto de roles: Claude escribe la dirección y revisa; Codex construye. Arcos, ganchos, planos y anti-monotonía; pie para TikTok |
| `stories.mjs` | Propone historias y escribe el guion con la fórmula de gancho, giro y remate |
| `tools/rig.js` | Esqueleto de personajes en código: marcha, poses, escala (`makeCast`, `auditShot`), caras de perfil, respiración, parpadeo y sombra |
| `hfcheck.mjs` | `hyperframes check` con reparación automática de fuentes y una ronda de arreglo de la IA |
| `deliver.mjs` | Máster de entrega: H.264 yuv420p, rango TV, BT.709, ≤ 60 fps y faststart (solo toca lo que falta); zonas seguras por red |
| `analisis.mjs` | Mide cada video terminado y sube su técnica y fotogramas a InsForge |
| `motion-ai.mjs` | Motion graphics publicitarios dirigidos por Claude y construidos por Codex |
| `synth.mjs` | Sintetizador de música por código, con beats exactos |
| `compose-ai.mjs` | Claude decide cómo debe sonar la música de un cliente |
| `sfx.mjs` | Efectos de sonido por transición (Earshot, Openverse, biblioteca local) |
| `site.mjs` | Importa una web: capturas, recorridos, colores, logo |
| `ui/index.html` | Estructura de la página y enlaces a estilos y scripts |
| `ui/base.css` · `ui/ux-pro.css` | Estilos base y ajustes visuales |
| `ui/app/*.js` · `ui/ux-pro.js` | Lógica por sección; el segundo script añade iconos y mejoras de accesibilidad |
| `ui-assets.mjs` | Sirve la interfaz, ordena los scripts de la aplicación y detecta cambios para `/api/version` |
| `templates/` | Plantillas HyperFrames para lotes por terminal |

**Cambiar la interfaz.** No hace falta compilar. El servidor concatena los archivos de `ui/app/` en un único script clásico (`/ui/app.js`): comparten ámbito global. Para añadir `ui/app/ejemplo.js`, agrega `"ejemplo"` una sola vez en `appFiles` de `ui-assets.mjs`, después de sus dependencias y antes de `boot`. No añadas otra etiqueta `<script>` al HTML.

**Pruebas.** Ejecuta `npm test`. Para comprobar además la interfaz con datos simulados, ejecuta `node tests/browser/ui-smoke.mjs` con Chromium de Playwright o indica la ruta del ejecutable en `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

**Qué herramienta usa cada parte:**

| Parte | Claude Code | HyperFrames | ffmpeg | Whisper | yt-dlp |
|---|:-:|:-:|:-:|:-:|:-:|
| Reel con subtítulos (`lyrics.mjs`) | ✅ una llamada corta | ✅ render | ✅ | ✅ | ✅ (descarga) |
| Video con IA (`generate.mjs`) | ✅ sesión completa | ✅ composición y render | ✅ | — | — |
| Música (`synth.mjs`, `compose-ai.mjs`) | ✅ solo al «componer con Claude» | — | ✅ | — | ✅ (descargar canciones) |
| Importar una web (`site.mjs`) | — | — (usa su Chrome sin ventana) | ✅ arma el video del recorrido | — | — |

### Qué gasta tu plan de Claude

| Acción | Llamadas a Claude | Costo aproximado |
|---|---|---|
| Plan de cortes | ninguna | gratis |
| Música por parámetros | ninguna | gratis |
| Componer música con Claude | 1 corta, sin herramientas | ~15 s, centavos |
| Subtitular un reel | 1 corta, sin herramientas | ~15 s, centavos |
| Video con música e imágenes | una sesión completa con herramientas | varios minutos, lo más caro |
| Editar textos de un video ya hecho | ninguna | gratis |
| Motion graphics | ninguna | gratis |
| Película por guion | una sesión larga, esfuerzo medio o alto | 30–60 min, lo más caro |

**Estimación por sesión de 5 h con plan Pro** (aproximada; Anthropic no publica los límites exactos): ~20–40 reels, 100+ motion graphics, 3–8 videos con IA (con Sonnet) y 0–1 película. Para ahorrar Claude, usa **Gemini o ChatGPT para los subtítulos y la música** (Ajustes) y motion graphics para el volumen.

### Claude dirige, Codex construye

En los trabajos pesados (**Video con IA** y **Película por guion**) Claude es el **cerebro**: solo hace llamadas cortas. **Codex (ChatGPT)** es el **obrero**: escribe el código, ejecuta comandos y renderiza, que es lo que más plan gasta.

```mermaid
flowchart LR
  A[Brief y material] --> B["🧠 Claude<br/>escribe el plan de rodaje<br/>DIRECCION.md: escenas con tiempos,<br/>cámara y transición"]
  B --> C["🔨 Codex<br/>construye con HyperFrames<br/>y renderiza"]
  C --> D["🧠 Claude<br/>revisa un fotograma por escena<br/>contra el plan (nota 0–10)"]
  D -->|todo bien| E[Video final]
  D -->|problemas graves| F["🔨 Codex<br/>una ronda de corrección"]
  F --> G[Re-render] --> E
```

- **La dirección es un plan de rodaje, no una lista de gustos:** idea y arco emocional, mirada (paleta con hex, tipografía, textura, luz), el gancho del primer segundo, escena por escena con sus segundos, cámara y transición, ritmo, cierre y lo que NO hay que hacer. Se guarda en `DIRECCION.md` (lo lee el obrero) y `direccion.json` (lo usa la revisión).
- **La revisión compara contra ese plan:** mira el primer fotograma, uno por escena y el último, y puntúa gancho, que cada escena sea lo pedido, legibilidad, continuidad, ritmo y cierre. Si hay problemas graves, Codex los corrige en una ronda.
- Los mismos principios de dirección (gancho, una idea por escena, curva de energía, cierre) se aplican al plan visual de los videoclips con fondo animado.
- **Estructura narrativa** (adaptada de [vox-director](https://github.com/Alisa0808/vox-director), MIT): la dirección elige un arco (tres actos, caída y remontada, fábula, desmentir un mito, línea de tiempo; para anuncios problema → solución, antes → después, AIDA), el tipo de gancho y el tipo de final (corte en el remate, llamada corta o bucle). Cada escena declara tamaño de plano y movimiento, y el código impide que dos vecinas se repitan.
- **Codex en modo ahorro:** cada encargo empieza con reglas para gastar menos (pasos grandes, leer cada archivo una vez y por partes, salida corta de los comandos, sin búsquedas innecesarias, un solo render completo al final). Las correcciones van con esfuerzo bajo, y tras una corrección pedida por la persona no se lanza otra ronda automática. `ai-uso.jsonl` guarda por sesión los tokens, los repetidos (caché), los de salida y los pasos.
- **Máster de entrega:** al terminar cualquier trabajo, `deliver.mjs` deja el MP4 como lo espera el móvil (un archivo en rango de color completo o sin etiquetas BT.709 se ve lavado o con negros aplastados en TikTok).
- Si Claude no puede dirigir o revisar, el obrero sigue solo; el video sale igual.
- Se elige en *Ajustes → Obrero* (`codex` por defecto si está conectado, o `claude` para hacerlo todo con Claude).
- *Ajustes → «Usar una cuenta de Codex propia de la fábrica»* guarda el login en `~/.factory-codex`, separado de tu Codex personal (`CODEX_HOME=~/.factory-codex codex login`).
- Las demás tareas (subtítulos, plan del videoclip, música, marketing) son llamadas cortas a JSON y se quedan en Claude.

---

## Dónde se guarda todo

```
factory/
├── media/<cliente>/<carpeta>/     imágenes y videos de cada cliente  (no se sube a git)
│   ├── clips/                     videos descargados + .sources.json
│   └── site.json                  datos de su web importada
├── music/                         canciones + library.json            (solo library.json se sube)
│   ├── _peaks/                    ondas y beats en caché
│   └── _sfx/                      efectos de sonido elegidos
├── projects/<cliente>/<video>/    proyectos HyperFrames editables      (no se sube)
├── output/ia/<cliente>/*.mp4      videos terminados + un .json cada uno (no se sube)
├── voces/                         audios creados con voces clonadas     (no se sube)
├── runs/<id>.json                 estado de cada generación            (no se sube)
├── templates/                     plantillas para lotes
├── jobs/                          archivos de lotes
└── stitch_video_factory_ui_redesign/   pantallas de referencia del diseño
```

`.gitignore` deja fuera `media/`, `projects/`, `output/`, `runs/` y las canciones descargadas: **los videos y fotos de tus clientes no se suben al repositorio.**

---

## 📦 Lotes por plantilla (terminal)

La primera versión de la factory, que sigue funcionando: plantillas HTML parametrizadas + un archivo JSON = un lote de MP4, cada uno con su propia música.

```bash
npm run list                         # plantillas y sus variables
node factory.mjs music               # pistas disponibles
npm run validate -- jobs/ejemplo.json
npm run render   -- jobs/ejemplo.json [--quality draft|looks|delivery] [--concurrency 2]
npm run preview  -- title-card       # Studio para editar la plantilla
npm run new      -- mi-plantilla --from title-card
```

```json
{
  "template": "title-card",
  "quality": "looks",
  "defaults": { "music": "mi-cancion" },
  "rows": [
    { "name": "video-1", "headline": "Hola", "musicStart": 42.5 },
    { "name": "video-2", "headline": "Adiós", "music": "otra-pista", "accent": "#3b82f6" }
  ]
}
```

- `name`: nombre del MP4 (obligatorio y único). `music`: id de una pista de `music/`. `musicStart`: segundo donde entra el video (si falta, se usa el `hook` de `library.json`, o 0).
- Cualquier otra clave debe ser una variable declarada por la plantilla; la factory valida tipos y longitudes antes de renderizar.
- Cada pista se recorta, se le ponen fades y se normaliza a −14 LUFS (el nivel de Instagram, TikTok y YouTube).
- `trailer-delivery` rellena huecos por posición con `"media": "<cliente>"`.
- **Nueva plantilla:** es un proyecto HyperFrames normal. Para que reciba música necesita la variable `music` y un `<audio id="music" data-var-src="music" src="assets/music/silence.m4a">` (mira `templates/title-card/index.html`). Después de editarla: `npx hyperframes check`.

Bajar música de Spotify por terminal (experimental): `node factory.mjs fetch "Daft Punk - One More Time" --hook 60`.

---

## Referencia

### API HTTP (la usa la interfaz)

| Grupo | Endpoints |
|---|---|
| Estado | `GET /api/state` · `GET /api/version` |
| Clientes y archivos | `GET /api/media` · `GET /api/media/file` · `POST /api/media/upload` · `/order` · `/delete` · `/folder` |
| Gestionar clientes | `POST /api/clients` · `GET /api/clients/info` · `GET/POST /api/clients/profile` · `POST /api/clients/rename` · `POST /api/clients/delete` |
| Web del cliente | `POST /api/site/capture` · `GET /api/site/status` · `GET /api/site` |
| Descargas | `GET /api/video/search` · `POST /api/media/ingest` (`preview`, `start`, `end`) · `GET /api/media/ingest/status` · `POST /api/media/ingest/cancel` · `GET /api/media/preview` |
| Reel | `POST /api/lyrics` |
| Video con IA | `POST /api/plan` · `POST /api/generate` · `GET /api/generate/status` · `POST /api/generate/continue` |
| Textos y render | `GET/POST /api/project/texts` · `POST /api/render` · `GET /api/render/status` |
| Procesos | `GET /api/runs` · `POST /api/runs/dismiss` |
| Música | `GET /api/audio` · `/peaks` · `/beats` · `GET /api/search` · `POST /api/download` · `/fetch` · `/music/generate` · `/music/eleven` · `/music/compose` · `/music/upload` · `/hook` |
| Clonar voz | `GET /api/voces` · `/voces/audio` · `POST /api/voces/cuenta` · `/clonar` · `/texto` · `/locutar` · `/asignar` · `/eliminar` |
| IA | `POST /api/ai/config` · `POST /api/ai/test` |
| Motion graphics | `GET /api/motion/catalog` · `POST /api/motion/preview` · `POST /api/motion/render` · `GET /api/motion/status` · `GET /api/motion/sheet` |
| Película por guion | `GET /api/film/styles` · `GET /api/film/poster` · `POST /api/film` |
| Google Drive | `GET /api/drive/status` · `POST /api/drive/upload` |
| TikTok | `GET /api/tiktok/status` · `POST /api/tiktok/app` · `/auth` · `/unlink` · `/schedule` · `/remove` · `/retry` · `GET /api/tiktok/queue` |
| Videos | `GET /api/videos` · `/output` · `/poster` · `POST /api/studio` · `/reveal` |

### Estructura de un `site.json`, de `library.json` y de un video

- `music/library.json`: por canción, `artist`, `hook` (segundo sugerido), `license` y, si es generada, `generated` con estilo, BPM, tonalidad, semilla y el «porqué».
- `output/ia/<cliente>/<video>.json`: cliente, red, canción o fuente, duración y el proyecto asociado; la galería lo usa para filtrar.

---

## Límites y problemas conocidos

- **Sincronía de la letra.** El motor de voz por defecto es **Parakeet** (tiempos por cuadros de 0,08 s, regulares y sin inventar voz en una intro); si no está instalado, usa Whisper, que con música densa puede errar hasta ~1 s palabra por palabra y estirar las primeras palabras. Instala Parakeet una vez con `npx hyperframes models install parakeet` (descarga un modelo). Aun así, revisa el reel con la música puesta: un error sistemático se corrige regenerando.
- **Solo YouTube está probado** para descargas. Instagram, TikTok, Facebook y X dependen de `yt-dlp` y a menudo piden iniciar sesión; si falla, la interfaz muestra el mensaje.
- **Videos horizontales a vertical** se recortan por el centro.
- **Plan de Claude.** Si se agota, la generación falla con la hora de reinicio; lo hecho queda guardado y se puede continuar.
- **Tiempos largos.** Transcripción y render son lo lento (un reel de 20 s tarda unos 5–8 min); el avance se ve en tiempo real y se puede cancelar una descarga.
- **Solo un proceso a la vez.** Los demás esperan en cola.
- **Tipografías:** solo las que trae HyperFrames resuelven por nombre (Inter, Montserrat, Poppins, Outfit, Oswald, Archivo Black, Space Mono, Playfair Display…).

### Si algo falla

| Síntoma | Qué hacer |
|---|---|
| «Falta el programa de transcripción» | `brew install whisper-cpp` |
| Descarga con error 403 | Actualiza yt-dlp (`brew upgrade yt-dlp` o `uv tool upgrade spotdl`) |
| «Se alcanzó el límite de uso de tu plan de Claude» | Espera la hora indicada y pulsa «Continuar con Claude» |
| La página no refleja un cambio | Reinicia con `npm run ui` y recarga |
| Una fila de «En proceso» no desaparece | Pulsa «Descartar» en esa fila |

---

## Música y derechos

Una canción comercial dentro de un MP4 que subes **no** está cubierta por la biblioteca de música de Instagram: esa licencia solo vale para la música que añades *dentro de la app*. Los videos con pistas sin licencia se silencian, se bloquean o reciben reclamaciones.

- Las canciones descargadas se marcan como **experimentales** y cualquier lote que las use deja un aviso.
- Usa música propia, **generada por la factory**, con licencia (Epidemic Sound, Artlist, Musicbed…) o libre de derechos.
- Lo mismo vale para los **videos descargados** de otras personas: descarga solo lo que sea tuyo, del cliente o tenga permiso, y revisa siempre la letra y la traducción antes de publicar.

## Posproducción desde la interfaz

Biblioteca → **Posproducción**: elige un video y cambia la voz del narrador (con prueba antes de montar), el texto y el segundo de cada frase, la música (compuesta, tuya o ninguna), los volúmenes, los subtítulos y los parpadeos. También puedes subir tu propia narración grabada. Cada montaje crea un video y una hoja `.audio.json` nuevos; los anteriores no se tocan. El código está en `posprod.mjs` y la mezcla la hace `flow-audio.mjs`.
