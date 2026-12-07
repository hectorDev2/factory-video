# Reglas de movimiento de la fábrica

Se leen antes de construir cualquier motion graphic con IA (`motion-ai.mjs` las pone en el encargo). Se suman a la guía del kit (`motion-graphics-viegas/referencias/`). Si chocan, manda la del formato (en vertical, `reels.md`).
Origen: adaptación propia de las reglas del skill `launch-motion` (videos de lanzamiento de software hechos en código).

## 1. Primero el storyboard
- Sin storyboard no se anima. `STORYBOARD.md` lista las escenas **en orden**, cada una con su rango de tiempo (`0–4 s`), lo que se ve, cómo se mueve y qué hace la cámara.
- Los rangos son contiguos: empiezan en 0, cada escena arranca donde terminó la anterior y la última termina en la duración pedida. La fábrica lo comprueba sola.
- No se reordenan, añaden ni quitan escenas durante la construcción. Si algo no sirve a la historia, se corta en el storyboard.

## 2. La historia
Atención → problema → cómo lo resuelve el producto → remate (marca + llamada a la acción). Una escena que no sirve a uno de esos cuatro pasos se elimina.

## 3. Tiempos
- Lo importante (titular, cifra, estado clave de la interfaz) se queda **al menos 1,5 s** a la vista.
- Los contadores suben en **~1 s** con ease-out. Nunca saltan al valor final en un fotograma.
- Entradas: ~0,5 s con un pequeño rebote (resorte con amortiguación ~14 o `cubic-bezier(0.34, 1.56, 0.64, 1)`).
- Salidas: más rápidas que las entradas (~60 %), con ease-in.
- Cada clic aprieta: escala 1 → 0,96 → 1 en ~0,13 s.

## 4. Movimiento
- Nada se mueve en línea recta ni a velocidad constante.
- El cursor viaja por un arco (curva cuadrática con el punto de control desplazado ~15 % de la distancia), acelera y frena, y se asienta con un rebote mínimo.
- **Nada se detiene del todo:** lo que está quieto sigue con una deriva lenta (escala 1 → 1,02 o ±4 px) y la cámara siempre tiene un micro-empuje.
- Como en After Effects: agrupa lo relacionado bajo un padre y anima el grupo, no cada pieza; cada elemento de un grupo arranca 2–4 fotogramas después del anterior (desfase); la siguiente acción empieza antes de que la anterior termine de asentarse, en su último ~20 % (solape).
- Cámara: un contenedor de cámara por escena. Paneos y zooms siempre con ease-in-out; un paneo de ancho completo dura ≥ 0,8 s.

## 5. Técnica
- Todo se posiciona respecto del **centro** del lienzo, no de los bordes: así la misma escena sirve en 16:9, 9:16 y 1:1.
- Márgenes de seguridad: los titulares quedan al 5 % de cada borde. En 16:9 lo esencial cabe en el cuadrado central de 1080 × 1080; en vertical, la zona segura de `reels.md`.
- La interfaz va en SVG, no en capturas: cuando la cámara se acerca a un botón sigue nítido.
- Las fuentes se cargan antes del primer fotograma (esperar a `document.fonts.ready`). Una tipografía de reemplazo es un fallo.
- Textos, cifras y colores van en un solo archivo de configuración: una revisión del cliente es cambiar una línea.

## 6. Antes de renderizar
- [ ] El storyboard suma exactamente la duración pedida.
- [ ] Ningún texto se pisa con otro en ningún fotograma (revisa los límites entre escenas).
- [ ] Los contadores tardan ~1 s y no saltan.
- [ ] Los elementos repetidos (tarjetas, filas, ✓) entran escalonados, nunca todos a la vez.
- [ ] Cada movimiento de cámara tiene ease y es lo bastante lento para leerse.
- [ ] Nada sale del encuadre salvo que sea una salida intencional.
