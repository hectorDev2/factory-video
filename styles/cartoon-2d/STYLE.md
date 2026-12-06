# Cartoon Motion Graphics 2D — Style Prompt

> Dibujos animados vectoriales, limpios y coloridos para Shorts, TikTok y Reels: comedia, divulgación, historias de videojuegos y relatos con personajes. Original: personajes, entornos y paletas genéricos y paramétricos. **Nunca** imites personajes, series, logos ni el arte distintivo de nadie (ni por nombre ni por diseño).

## 1. Esencia

- Ilustración vectorial limpia, **contorno grueso y redondeado** (mismo grosor en todo el cuadro; un poco más fino en lo lejano).
- Personajes de **cabeza grande** (≈ 1/3,8 del alto), torso compacto, miembros flexibles con silueta reconocible.
- **Colores planos** con un **degradado suave** de luz de ambiente (de arriba más claro a abajo más oscuro, ±10 %): nunca degradados chillones ni brillos de plástico.
- Entornos por **capas** (fondo, pared, suelo, atrezo, personajes, efectos y texto) con **perspectiva coherente** (un punto de fuga) y oclusión correcta.
- Jerarquía clara: en 1 s se sabe quién actúa y qué objeto importa.

No es: anime, pixel art, recortes de papel ni 3D. No es una presentación de diapositivas: **algo se mueve en cada fotograma**, y la cámara solo se mueve con un motivo.

## 2. Kit obligatorio (no reconstruyas nada de esto)

Todo está en `cartoon/cartoon.js` (copiado en el proyecto) sobre `anatomy.js` (esqueleto, límites articulares, IK, poses, contactos):

| Necesitas | Usa |
|---|---|
| Personaje | `makeCharacter({ id, headPx, skin, hair: { style, color }, outfit: { top, bottom, shoes }, accessories, proportions })` · peinados `HAIR_STYLES` · ropa `OUTFITS` · accesorios `ACCESSORIES` |
| Dibujarlo | `drawCharacter(ch, sk, { x, y, scale, facing, view: 'frente'|'tres'|'perfil'|'espalda', expression, mouth, blink, look, hands, squash, breathe })` |
| Poses | `ch.pose(POSES.sentado({ seatY }))`, `POSES.caminar({ phase })`, `correr`, `arrodillado`, `apoyado`, `tumbado`, `brazos_cruzados`, `alcanzar`, `sostener`, `trepar`, `sostener_persona` (de `anatomy.js`) · transiciones con `mixPose` / `keyframes(prep, ejec, recup)` |
| Contactos | `solveContacts` y `solveLimb` con los **anchors** del atrezo (`seatY`, `topY`, `screen`, `handle`…) — la mano toca el teclado, el pie el suelo, la pelvis la silla |
| Caras | `EXPRESSIONS` (neutral, feliz, risa, triste, enfado, sorpresa, miedo, pensativo, cansado, pícaro, determinado) sobre la mirada aprobada `MIRADA` |
| Hablar | `visemeAt(lineasDeVoz, t, inicioDeLaLinea)` → `mouth` (lip sync con los .json de `voice/`) |
| Manos | `hands: { L, R }` con `HAND_POSES` (relajada, abierta, puño, señalar, pulgar, sostener, saludo) |
| Animación | `M.inOut/out/back/anticipate/elastic`, `M.ev`, `M.sq` (squash & stretch con volumen), `M.jump`, `M.arc` (trayectorias curvas), `M.breathe`, `M.blink`, `M.shake`, `M.pop`, `M.follow` (pelo y ropa con retraso) |
| Entornos | `room({ tipo: 'dormitorio'|'oficina'|'aula', palette, floorY })`, `street({...})` |
| Atrezo | `prop('escritorio'|'silla'|'computadora'|'portatil'|'telefono'|'cama'|'estanteria'|'lampara'|'planta'|'puerta'|'ventana'|'pizarra', { x, floorY, s, color, palette })` → `{ shapes, anchors }` · **`propScaleFor(personaje, 'silla'|'escritorio'|'cama', escala)`** para que el mueble tenga la talla del personaje (si no, los pies flotan) |
| Efectos y texto | `fx.speedLines`, `fx.burst`, `fx.sparkle`, `fx.emote('!'|'?'|'gota'|'enfado')`, `fx.kinetic(texto, { t, t0 })` |
| Paletas | `PALETTES` (atardecer, menta, noche, aula, oficina, juego) — una por película, o una derivada con el mismo esquema |
| Pintar | `toCanvas(ctx, formas)` en cada fotograma · `toSVG(formas)` para hojas |

Separación: **dirección** (`DIRECCION.md`, contrato de escena) → **escena** (qué entorno, qué atrezo, dónde va cada personaje y cuándo) → **personajes** (`drawCharacter`) → **entorno** (`room`/`street`/`prop`) → **animación** (curvas de `M` en función de `t`). Un archivo por capa; nada de mezclar.

## 2b. Construcción orgánica (figure.js) y Character Lab

- Cada miembro es **un contorno Bézier continuo** (hombro→codo→muñeca, cadera→rodilla→tobillo) con la articulación redondeada; el **torso es una pieza** con los hombros incluidos; la **ropa** cubre tramos de esa misma geometría (manga hasta el codo, pernera, la camiseta tiene la forma del torso). Nada de polígonos sueltos encimados.
- **Manos** por falanges, izquierda y derecha, con la palma naciendo del ancho de la muñeca: `HANDS` (relajada, abierta, puño, señalar, agarrar, pinza, teclear, pulgar, saludo, paz, ofrecer, telefono).
- **Objetos**: `reachObject(personaje, sk, 'R', 'teclado'|'raton'|'taza'|'telefono'|'pomo'|'baranda', anchors.grip, lugar)` — IK hasta el punto de contacto real de la mano; si no llega, dice cuánto acercar al personaje (nunca se estira el brazo).
- **Validación**: `figureIssues(sk)` rechaza el brazo en «Z», manos escondidas, cruces no intencionados de frente y muñecas forzadas. El lado lejano se pinta un tono más oscuro para que la silueta se lea.
- **Sustitución de dibujos para las manos que usan algo** (`holds.js`): cada interacción tiene un dibujo de mano diseñado para ese objeto en tres cuartos algo elevada. Orden: 1) mueble a la medida (`deskTopFor`: tablero a la altura del codo, hombros relajados; `prop('escritorio', { surface })` muestra el tablero); 2) el objeto (`keyboard3q` tumbado con sus teclas, ratón o taza); 3) `holdReach(...)` → el brazo llega por IK a la muñeca del dibujo; 4) `drawCharacter(..., { hands: { R: { hold } } })`.
  - **Ratón**: sobre la mesa, con aire entre la mano y la rodilla; el dorso es una curva continua que lo cubre, el índice sobre el botón (hace clic con `t`) y el pulgar al costado.
  - **Teclado**: dos manos separadas, dorso redondeado y yemas cortas sobre las teclas; el índice sube, pulsa y vuelve.
  - **Taza**: el asa mira a la mano; los dedos pasan por detrás del asa, luego la taza, y encima el dorso y el pulgar.
  - Si una mano no llega, se acerca el objeto. Los px son una comprobación más: el fotograma al tamaño del video tiene que decir «está escribiendo» o «sujeta la taza».
- **Gesto y línea de acción**: toda pose nace de una línea de acción continua pelvis → columna → cabeza (`curve` arquea la columna; `lean` inclina desde la pelvis; `shrug` sube o baja hombros). `postura(pose, { emocion, actividad, t })` suma variaciones pequeñas: triste/cansado se encorva y baja hombros, feliz/sorpresa abre el pecho, miedo sube hombros y retrocede, enfado/determinado avanza, teclear/leer se inclina hacia lo que mira; con `t` respira. El torso sigue la curva de la columna (sin picos en la espalda); la cadera es una pieza de la que salen las piernas, también sentado.
- **Profundidad**: lo lejano es un tono más oscuro, algo más fino y queda detrás (oclusión). **Perspectiva única** (`PERSPECTIVA`): la misma cámara de tres cuartos para el tablero, el teclado, la taza y los asientos.
- **Mirada al objetivo**: los ojos miran solos al punto de contacto de la mano que usa algo, o a `lookAt: { x, y }`.
- **Manos cartoon de cuatro dedos** (pulgar + tres), un poco más pequeñas: menos formas, mejor lectura a tamaño de móvil.
- **Mirada aprobada** (`MIRADA`, heredada por todos los personajes): dos óvalos oscuros pequeños y separados, sin anillos; tamaño y separación en proporción al **ancho de la cara**, así se conserva en primer plano y plano general. Cansancio, sorpresa, enfado o miedo se expresan con **cejas y párpados** (`EXPRESSIONS`), no agrandando el ojo. Las gafas son una montura fina, un solo anillo.
- **Acciones desde el entorno** (`ACCIONES`): `sentarse(cuerpo, u, { seatY })` parte de la altura del asiento y de los apoyos de ambos pies: de pie → anticipación (cadera atrás, pecho adelante) → descenso (caderas y rodillas con las plantas apoyadas) → contacto (la pelvis se detiene en el asiento) → reposo (torso derecho, manos en los muslos). Las longitudes de los miembros no cambian. Nunca se anima una acción mezclando la pose inicial y la final.
- **Character Lab**: `node cartoon/lab.mjs cartoon/characters/<id>.json --out review/lab/<id>` genera giro, manos, poses, expresiones, esqueleto, siluetas, objetos y pruebas de estrés, y solo aprueba si se cumplen todos los criterios. El programador es la prueba de regresión (`tools/cartoon/characters/programador.json`).

## 3. Personajes

- Identidad constante: mismos colores, peinado, ropa y accesorios en TODA la película (una plantilla `makeCharacter` por personaje, definida una vez).
- Proporciones por personaje con `proportions` (más alto, más ancho, niño) sin romper el esqueleto.
- Vistas: `frente`, `tres`, `perfil`, `espalda`. Para mirar a la izquierda usa `facing: -1`, nunca dibujes otro personaje.
- Actuación: la expresión cambia con la emoción de la escena; parpadeo (`M.blink` con semilla distinta por personaje) y respiración siempre; cuando habla, `visemeAt`.

## 4. Movimiento (principios)

- **Anticipación → acción → sobrepaso → recuperación** en todo gesto grande (`M.anticipate`, `M.back`).
- **Squash & stretch** en saltos, sustos y golpes, conservando el volumen (`M.sq`).
- **Trayectorias curvas** (`M.arc`) para manos, objetos lanzados y saltos; nada en línea recta salvo lo mecánico.
- **Movimiento secundario**: pelo, coleta, capucha y ropa siguen al cuerpo con retraso (`M.follow`).
- **Poses clave del paso** (`clavesCaminar`): contacto → abajo (absorbe el peso) → paso (el pie del aire pasa junto al de apoyo) → arriba (impulso). La pelvis gira con la pierna que avanza y los hombros al revés (`pelvisYaw`/`chestYaw`).
- **Ropa como geometría propia**: falda, vestido y faldones de abrigo se construyen SOBRE las piernas (cubren cadera y muslos, nunca se abren como vela) y su bajo se retrasa y se mece con `drawCharacter(..., { ropa: { vx, t } })` (vx = velocidad en px/s). `ropaIssues` lo comprueba.
- **Profundidad 2.5D** (`CAPAS`, `zSide`): lo lejano detrás del torso, lo cercano delante, la ropa sobre lo que cubre, la cabeza sobre la ropa; de frente los dos lados a la par. Zapatos oscuros: el lejano se aclara para que los dos pies se lean. **Giro de cabeza** independiente con `headView` (p. ej. cuerpo de tres cuartos, cara de frente).
- Caminar con `caminar(cuerpo, u, { zancada })`: construido desde el suelo (el pie apoyado queda fijo con talón → planta → punta, el otro avanza en arco; la cadera sube al pasar sobre el pie; brazos a contratiempo). Devuelve `avance` por ciclo: `u = distancia / avance` y el personaje se mueve `distancia × escala`, así no patina. `POSES.caminar` queda solo para compatibilidad.
- Contactos físicos coherentes: lo que se toca, se toca (comprobado con `contactReport`).
- 30 fps, cada fotograma distinto; ease-in/ease-out en todo lo que arranca o para.

## 5. Cámara y lenguaje

- Cada plano comunica UNA idea. Encuadres de móvil: plano medio y primer plano dominan; el protagonista ≥ 35 % del alto.
- Cámara con motivo: empuje lento a la reacción, sacudida en el golpe, paneo para revelar un objeto. Nada de zooms ni giros gratuitos.
- Revelaciones de objeto con `M.pop` y `fx.sparkle`; énfasis con `fx.speedLines` o `fx.burst`; reacciones con `fx.emote`.
- Tipografía animada con `fx.kinetic` (palabra a palabra) para el gancho y las frases clave; dentro de la zona segura.
- Transiciones motivadas (el contrato las nombra): barrido con un objeto, raccord de posición, iris sobre el protagonista, «smash cut» en el golpe.

## 6. Color y luz

- Una paleta de `PALETTES` por película; el acento más fuerte, para lo que importa (el protagonista o el objeto clave).
- Fondo más claro y menos saturado que los personajes; el suelo, más oscuro que la pared.
- Sombra de contacto bajo los pies (`contactShadow` de `rig.js` o una elipse del color del suelo oscurecido).
- Noche / juego: paleta `noche` o `juego` con las pantallas como fuente de luz.

## 7. Control de calidad (antes de renderizar)

1. **Hojas de personaje** (`characterSheet`): 4 vistas por personaje, a la misma escala.
2. **Hoja de expresiones** (`expressionSheet`) y de **bocas** (`mouthSheet`) de cada personaje que hable.
3. **Previsualización de poses** (`poseSheet`) con las que use la película.
4. **Storyboard temporal** (3 fotogramas clave por escena) con `layout.json` y `anatomia.json` medidos.
5. Revisa: silueta legible a 360 px, uniones anatómicas, manos que tocan lo que deben, perspectiva coherente, continuidad de vestuario y color entre planos.

Guarda las hojas en `review/` (`modelos.svg`, `expresiones.svg`, `bocas.svg`, `poses.svg`).

## 8. Lista de comprobación por fotograma

- ¿Se entiende la acción sin subtítulos?
- ¿Contorno del mismo grosor y colores de la paleta?
- ¿Los personajes tocan lo que tocan (suelo, silla, teclado) y nada flota?
- ¿Hay al menos un movimiento vivo (parpadeo, respiración, pelo, efecto)?
- ¿Texto dentro de la zona segura y legible a tamaño de móvil?
- ¿Nada se parece a un personaje o marca existente?
