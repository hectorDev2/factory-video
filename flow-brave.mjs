// Motor «Brave real» del piloto de Flow: en vez de abrir un navegador nuevo, lanza el CLI de Claude con --chrome, que maneja TU
// navegador (con tus sesiones y tus cuentas de Google). Cada etapa es una llamada aparte (imagen / animar), así la UI puede
// enseñarte el resultado y esperar tu visto bueno entre una y otra.
//   etapa({ tipo: "imagen" | "animar", ... }) → { ok, ...datos } | { error: "creditos" | "verificacion" | "interfaz", detalle }
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));

const REGLAS = `REGLAS (obligatorias):
- Trabaja SOLO en flow.google.com, y SOLO en UNA pestaña. Primero llama a tabs_context_mcp: si ya hay una pestaña de flow.google.com en tu grupo, REUTILÍZALA (navega en ella); si no, crea una (tabs_create_mcp). NO CIERRES la pestaña de Flow al terminar: déjala abierta.
- No uses otras pestañas ni otros sitios, no compartas, no borres nada, no cambies planes ni pagos. No descargues nada salvo el video que esta tarea te indique (botón de descarga de Flow).
- No inicies sesión ni escribas contraseñas. Si aparece inicio de sesión, captcha o verificación: para y responde {"error":"verificacion"}.
- Si Flow dice que no hay créditos o que alcanzaste el límite: para y responde {"error":"creditos"}.
- El prompt va en UNA SOLA LÍNEA: escríbelo con una sola acción type (sin saltos de línea, ya viene así) y pulsa Return UNA vez al final. Nunca pulses Return antes de terminar de escribir.
- GENERA EXACTAMENTE UNA imagen (x1) por tarea. Nunca envíes el prompt dos veces ni «regeneres» aunque la imagen tarde o no te guste: si tarda, espera (hasta 2 min); si falló, responde {"error":"interfaz"} y deja que el usuario decida. Antes de enviar mira que no haya ya una tarjeta generándose.
- Si un control no existe como se describe, no improvises ni insistas más de 2 veces: responde {"error":"interfaz","detalle":"qué falló"}.
- Tu ÚLTIMA línea debe ser exactamente: RESULTADO: <json en una sola línea>. Nada después.`;

/** La cuenta puede ser «actual» (la que ya está abierta en Flow), un correo (se cambia desde el menú) o un índice authuser. */
const esCorreo = (c) => /@/.test(String(c.cuenta));
const esIndice = (c) => /^\d+$/.test(String(c.cuenta));
const CUENTA = (c) => esCorreo(c)
  ? `CUENTA: empieza en https://flow.google.com/ y abre el menú de la foto de perfil (arriba a la derecha). Si el correo que aparece NO es ${c.cuenta}, pulsa «Cambiar de cuenta» y elige ${c.cuenta} en la lista (si no aparece o pide contraseña: responde {"error":"cuenta","detalle":"${c.cuenta} sin sesión"}). Vuelve a https://flow.google.com/ y cierra el menú con Escape.`
  : esIndice(c)
    ? `CUENTA: empieza en https://flow.google.com/?authuser=${c.cuenta}. Si te lleva a accounts.google.com (ese índice no tiene sesión) NO inicies sesión: responde {"error":"cuenta","detalle":"índice ${c.cuenta} sin sesión"}.`
    : `CUENTA: empieza en https://flow.google.com/ y usa la cuenta que YA está activa (no cambies de cuenta).`;
const abrirProyecto = (c) => (esIndice(c) ? `${c.proyecto}?authuser=${c.cuenta}` : c.proyecto);

const PROMPT_UNA_LINEA = (c) => String(c.prompt).replace(/\s*\n\s*/g, " ");
const RENOMBRAR_COLECCION = (titulo) => `Para renombrar la colección: estando DENTRO de ella, pulsa el menú «⋮» (tres puntos) junto al título de arriba a la izquierda → «Cambiar nombre», selecciona todo (cmd+a), escribe «${titulo}» y pulsa Return. NO uses «Borrar» ni «Ver papelera».`;

export function promptEtapa(c) {
  const tituloProyecto = `Si el proyecto no se llama «${c.titulo}», pon ese título: en la página del proyecto, clic en el título de arriba a la izquierda, cmd+a, escribe el título y Return.`;
  if (c.tipo === "imagen") return `${REGLAS}

TAREA: generar UNA imagen DENTRO DE LA COLECCIÓN del video en Google Flow (cuesta 0 créditos) y devolver sus direcciones.
${CUENTA(c)}
ORGANIZACIÓN: cada video tiene su colección (carpeta de la «Biblioteca», barra lateral izquierda); la imagen y su escena deben quedar en ella.
${c.coleccion
  ? `1. Abre la colección ${c.coleccion}${esIndice(c) ? `?authuser=${c.cuenta}` : ""}. Si el título de arriba a la izquierda no es «${c.tituloColeccion}», renómbrala. ${RENOMBRAR_COLECCION(c.tituloColeccion)}`
  : `1. ${c.proyecto ? `Abre el proyecto ${abrirProyecto(c)}.` : "Pulsa «Proyecto nuevo» y espera a que cargue (la URL pasa a /project/<id>)."} ${tituloProyecto}
   Crea la colección: en la barra lateral, junto a «Biblioteca», pulsa el «+». Aparece «Colección sin título» con el nombre ya seleccionado: escribe «${c.tituloColeccion}» y pulsa Return. Luego haz clic en esa colección de la barra lateral para abrirla: la URL pasa a contener /collection/<id>. Si ya existe una colección con ese nombre, ábrela en lugar de crear otra.`}
   Comprueba que la URL actual contiene /collection/. Guárdala con javascript_tool (window.location.href): es la «coleccion».
2. Abajo hay un cuadro «¿Qué quieres crear?» y a su derecha un botón de ajustes (muestra modelo, formato y «x1»). Ábrelo: elige la pestaña «Imagen», formato 9:16 y x1; ciérralo con Escape. NO uses Video.
3. Haz clic en el cuadro de texto, escribe EXACTAMENTE este prompt y pulsa Return (o el botón de enviar):
<<<
${PROMPT_UNA_LINEA(c)}
>>>
4. Espera a que la tarjeta nueva termine (muestra un porcentaje mientras genera; puede tardar hasta 1 minuto). Comprueba que aparece dentro de la colección y ábrela con un clic.
5. Cuando se vea la imagen grande, toma una captura con computer action=screenshot y save_to_disk=true y anota la ruta que devuelve.
6. Con javascript_tool lee window.location.href (URL de edición de la imagen) y la URL del proyecto (la parte hasta /project/<id>).
Responde: RESULTADO: {"ok":true,"proyecto":"<url del proyecto>","coleccion":"<url de la colección>","imagenUrl":"<url de edición>","captura":"<ruta del png>"}`;

  if (c.tipo === "animar") return `${REGLAS}

TAREA: animar una imagen ya generada en Google Flow y dejar la escena en la colección del video. ESTO GASTA CRÉDITOS (≈10 por clip): el usuario ya lo aprobó, genera UN solo video.
${CUENTA(c)}
Abre ${c.imagenUrl}${esIndice(c) ? ` (con ?authuser=${c.cuenta} si la URL no lo trae)` : ""}. Debe verse la imagen grande con los botones «Editar» y «Animar».
1. Pulsa «Animar» (si está deshabilitado espera unos segundos). Aparece un cuadro «¿Cómo debería moverse esta imagen?» con un botón de ajustes (muestra la calidad y la duración). Ábrelo y comprueba: MODELO = «Veo 3.1 - Lite» (si es otro, elígelo en el menú desplegable de modelos), duración 8 s, cantidad x1. Lee el texto «La generación usará N créditos»: si N es MAYOR que 10, NO generes: responde {"error":"interfaz","detalle":"costo N créditos con el modelo X"}. Cierra el panel con Escape.
2. Escribe en el cuadro EXACTAMENTE este prompt y envíalo (botón de flecha o Return):
<<<
${PROMPT_UNA_LINEA(c)}
>>>
3. Espera a que termine el video (puede tardar 1–5 minutos). Revisa cada ~20 s con una captura reducida (scale 0.4). Máximo 8 minutos.
4. Con javascript_tool obtén la dirección del video: document.querySelector('video')?.currentSrc (o su <source>) y la URL de la página (window.location.href: es la «paginaUrl» del video). Toma una captura final con save_to_disk=true y anota la ruta.
5. ${c.coleccion ? `Abre la colección ${c.coleccion}${esIndice(c) ? `?authuser=${c.cuenta}` : ""} y comprueba que la escena (el video) aparece dentro de ella junto a su imagen; anota si está (enColeccion true/false). No muevas ni borres nada. Después renombra la colección a «${c.tituloColeccion}» (así marca el avance). ${RENOMBRAR_COLECCION(c.tituloColeccion)}` : "No hay colección guardada: pon enColeccion:false."}
Responde: RESULTADO: {"ok":true,"videoSrc":"<url>","paginaUrl":"<url de la página del video>","captura":"<ruta del png>","enColeccion":true}`;
  if (c.tipo === "descargar") return `${REGLAS}

TAREA: descargar un video que YA está generado en Google Flow (no se gasta ningún crédito). El usuario pidió esta descarga como parte del flujo.
${CUENTA(c)}
Abre ${c.paginaUrl}${esIndice(c) ? ` (con ?authuser=${c.cuenta} si la URL no lo trae)` : ""}. Debe verse el video con una línea de tiempo abajo.
1. Arriba a la derecha hay iconos: corazón, compartir, una FLECHA HACIA ABAJO (descargar), papelera. Pulsa SOLO la flecha de descargar (NUNCA la papelera).
2. Aparece un menú con «270p GIF animado», «720p Tamaño original», «1080p» y «4K» (los dos últimos piden «Actualizar»: NO los pulses). Elige «720p Tamaño original». UNA sola vez.
3. Espera 5 segundos. NO cierres la pestaña. No hagas nada más.
Responde: RESULTADO: {"ok":true}`;

  if (c.tipo === "escena") return `${REGLAS}

TAREA: hacer UNA ESCENA completa en Google Flow, de principio a fin y sin pedir nada al usuario: (A) generar su imagen DENTRO de la colección del video (0 créditos), (B) animarla con Veo 3.1 Lite (gasta ≈10 créditos; el usuario ya lo autorizó: UN solo video) y (C) descargar el video. Trabaja todo en la misma pestaña de Flow y déjala abierta.
${CUENTA(c)}
ORGANIZACIÓN: cada video tiene su colección (carpeta de la «Biblioteca», barra lateral izquierda); la imagen y su escena deben quedar en ella.
${c.imagenUrl ? `PARTE A YA HECHA: la imagen de esta escena ya existe (${c.imagenUrl}). NO generes otra imagen: abre esa dirección y ve directo a la PARTE B.` : `PARTE A — IMAGEN
${c.coleccion
  ? `A1. Abre la colección ${c.coleccion}${esIndice(c) ? `?authuser=${c.cuenta}` : ""}. Si el título de arriba a la izquierda no es «${c.tituloColeccion}», renómbrala. ${RENOMBRAR_COLECCION(c.tituloColeccion)}`
  : `A1. ${c.proyecto ? `Abre el proyecto ${abrirProyecto(c)}.` : "Pulsa «Proyecto nuevo» y espera a que cargue (la URL pasa a /project/<id>)."} Si el proyecto no se llama «${c.titulo}», pon ese título (clic en el título de arriba a la izquierda, cmd+a, escribe, Return).
   Crea la colección: en la barra lateral, junto a «Biblioteca», pulsa el «+». Aparece «Colección sin título» con el nombre ya seleccionado: escribe «${c.tituloColeccion}» y pulsa Return. Haz clic en esa colección para abrirla (la URL pasa a contener /collection/<id>). Si ya existe una con ese nombre, ábrela en lugar de crear otra.`}
   Comprueba que la URL contiene /collection/ y guárdala (window.location.href) como «coleccion».
A2. Abajo hay un cuadro «¿Qué quieres crear?» y a su derecha un botón de ajustes. Ábrelo: pestaña «Imagen», formato 9:16, x1; ciérralo con Escape. NO uses Video.
A3. Escribe EXACTAMENTE este prompt (una sola acción type) y pulsa Return UNA vez:
<<<
${String(c.promptImagen).replace(/\s*\n\s*/g, " ")}
>>>
A4. Espera a que la tarjeta nueva termine (muestra un porcentaje; hasta 2 min) y ábrela con un clic. Genera EXACTAMENTE UNA imagen: nunca reenvíes el prompt aunque tarde.
A5. Con la imagen grande a la vista: captura (computer screenshot con save_to_disk=true, anota la ruta) y lee window.location.href: es la «imagenUrl».`}

PARTE B — ANIMAR (con la imagen grande abierta; botones «Editar» y «Animar»)
B1. Pulsa «Animar» (si está deshabilitado, espera unos segundos). Aparece «¿Cómo debería moverse esta imagen?» con un botón de ajustes: comprueba MODELO = «Veo 3.1 - Lite» (si es otro, elígelo en el desplegable), duración 8 s, x1. Lee «La generación usará N créditos»: si N es MAYOR que 10, NO generes: responde {"error":"interfaz","detalle":"costo N créditos"}. Cierra el panel con Escape.
B2. Escribe EXACTAMENTE este prompt y envíalo:
<<<
${String(c.prompt).replace(/\s*\n\s*/g, " ")}
>>>
B3. Espera a que termine el video (1–5 min; revisa cada ~20 s con captura scale 0.4; máximo 8 min). Lee la URL de la página (window.location.href): es la «paginaUrl».
B4. ${c.coleccion || !c.imagenUrl ? `Abre la colección y comprueba que el video aparece junto a su imagen (enColeccion true/false). Renombra la colección a «${c.tituloColeccion}» (marca el avance). ${RENOMBRAR_COLECCION(c.tituloColeccion)} Vuelve a abrir el video (paginaUrl).` : "Sin colección guardada: enColeccion:false."}

PARTE C — DESCARGAR (con el video abierto)
C1. Arriba a la derecha hay: corazón, compartir, una FLECHA HACIA ABAJO (descargar) y papelera. Pulsa SOLO la flecha de descargar (NUNCA la papelera). Elige «720p Tamaño original» UNA sola vez (NO pulses «Actualizar» de 1080p/4K). Espera 8 segundos. NO cierres la pestaña.
Responde: RESULTADO: {"ok":true,"proyecto":"<url del proyecto>","coleccion":"<url de la colección>","imagenUrl":"<url de edición de la imagen>","paginaUrl":"<url de la página del video>","captura":"<ruta del png de la imagen>","enColeccion":true,"descargado":true}`;
  throw new Error("etapa desconocida");
}

/** Lanza `claude -p … --chrome` y devuelve el RESULTADO. `onLinea(texto)` recibe lo que va haciendo. */
export function etapa(c, { onLinea = () => {}, modelo = "sonnet", presupuesto = c.tipo === "escena" ? 6 : 3 } = {}) {
  return new Promise((resolve) => {
    const args = ["-p", promptEtapa(c), "--chrome", "--allowedTools", "mcp__claude-in-chrome__*", "--output-format", "stream-json", "--verbose", "--model", modelo, "--max-budget-usd", String(presupuesto)];
    const ch = spawn("claude", args, { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
    let buf = "", texto = "", fin = null;
    const linea = (l) => {
      let e; try { e = JSON.parse(l); } catch { return; }
      if (e.type === "assistant") for (const b of e.message?.content ?? []) {
        if (b.type === "text" && b.text.trim()) { texto += "\n" + b.text; onLinea("🤖 " + b.text.trim().split("\n")[0].slice(0, 160)); }
        if (b.type === "tool_use") onLinea("   · " + b.name.replace("mcp__claude-in-chrome__", "") + " " + (b.input?.action ?? b.input?.url ?? "").toString().slice(0, 60));
      }
      if (e.type === "result") { fin = e; texto += "\n" + (e.result ?? ""); }
    };
    ch.stdout.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { linea(buf.slice(0, i)); buf = buf.slice(i + 1); } });
    ch.stderr.on("data", (d) => onLinea("stderr: " + String(d).trim().slice(0, 200)));
    const timer = setTimeout(() => ch.kill("SIGTERM"), (c.tipo === "escena" ? 25 : 12) * 60000);
    ch.on("close", () => {
      clearTimeout(timer);
      const m = [...texto.matchAll(/RESULTADO:\s*(\{.*\})/g)].pop();
      if (!m) return resolve({ error: "interfaz", detalle: fin?.is_error ? String(fin.result).slice(0, 200) : "Claude no devolvió RESULTADO (¿está activada la extensión de Claude en Brave?)" });
      try { resolve(JSON.parse(m[1])); } catch { resolve({ error: "interfaz", detalle: "RESULTADO ilegible" }); }
    });
  });
}
