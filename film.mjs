// Películas por guion con Lemo-Opuscar (vendor/lemo-opuscar): 99 estilos, cada película hecha entera en código por la IA.
// La fábrica solo prepara el encargo (guion + estilo + medidas) y deja que Claude siga las guías de la biblioteca
// (AGENTS.md, DIRECTOR.md, TECHNIQUE.md y el STYLE.md del estilo) dentro de la carpeta films/<cliente>/<nombre>/.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { parseSpec } from "./ai.mjs";
import { planRoles, writeDirection, reviewVideo, writeCaption } from "./orchestra.mjs";
import { vozConfig, vozEstado } from "./voz-tts.mjs";
import { hasBin } from "./bin.mjs";

// Duración de un audio (sin importar song.mjs: ese módulo importa generate.mjs y haría un ciclo).
const probeDuration = (file) => Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file], { encoding: "utf8" }).stdout) || 0;

export const filmTools = (lib) => [
  "Read", "Write", "Edit", "Glob", "Grep", "TodoWrite",
  "Bash(sh:*)", "Bash(bash:*)", "Bash(python3:*)", "Bash(python:*)", "Bash(node:*)", "Bash(npm:*)", "Bash(npx:*)", "Bash(uv:*)", "Bash(ffmpeg:*)", "Bash(ffprobe:*)",
  `Bash(${lib}/.venv/bin/python:*)`, `Bash(${lib}/.venv/bin/python3:*)`, `Bash(${lib}/.venv/bin/pip:*)`, `Bash(${lib}/node_modules/.bin/*:*)`,
  "Bash(cd:*)", "Bash(ls:*)", "Bash(cat:*)", "Bash(mkdir:*)", "Bash(cp:*)", "Bash(mv:*)", "Bash(head:*)", "Bash(tail:*)", "Bash(wc:*)", "Bash(echo:*)", "Bash(pwd:*)", "Bash(which:*)", "Bash(test:*)", "Bash(touch:*)", "Bash(du:*)",
];
export const FILM_TIMEOUT_MS = 100 * 60 * 1000;
const DIRS = (root) => ({ lib: path.join(root, "vendor", "lemo-opuscar"), draw: path.join(root, "vendor", "claude-drawing"), animate: path.join(root, "vendor", "animate") });
// La pintura con código es opcional: si no está instalada, no se le pasa a la IA una carpeta que no existe.
const filmDirs = (root) => Object.values(DIRS(root)).filter((d) => fs.existsSync(d));

// Pintura con código (vendor/claude-drawing, cloveric, MIT): numpy + Pillow, sin API ni cuota. Estilo de Opuscar → [módulo, ejemplo].
const DRAW_MAP = {
  "shadow-puppet": ["shadowpuppet", "shadowpuppet_cuju"], "gilded-illumination": ["illuminated", "illuminated_starchart"],
  "ink-wash": ["inkpaint", "bawansiqian"], "watercolor": ["watercolor", "watercolor_autumn"], "impasto": ["oilpaint", "oil_wheatfield"],
  "colored-pencil": ["colorpencil", "colorpencil_dessert"], "crayon-book": ["crayon", "crayon_picnic"], "crayon-world": ["crayon", "crayon_picnic"],
  "ukiyoe": ["ukiyoe", "ukiyoe_fuji"], "woodcut": ["linocut", "linocut_snowy_village"], "engraving": ["linocut", "linocut_snowy_village"],
  "stained-glass": ["stainedglass", "stainedglass_seasons"], "art-deco": ["artdeco", "artdeco_express"], "bauhaus-shapes": ["bauhaus", "bauhaus_form_colour"],
  "blueprint": ["blueprint", "blueprint_lighthouse"], "chalkboard": ["chalk", "chalk_lesson"], "comic-history": ["comic", "comic_rocket"],
  "pop-art": ["popart", "popart_cat_moods"], "silkscreen-poster": ["popart", "popart_cat_moods"], "risograph": ["editorial", "editorial_ideas"],
  "rubber-hose": ["rubberhose", "rubberhose_morning"], "papercut-red": ["papercut", "papercut_balloons"], "vintage-collage": ["newscollage", "newscollage_curiosity"],
  "halftone-dossier": ["newscollage", "newscollage_curiosity"], "silhouette-rhythm": ["silhouette", "silhouette_family"], "pixel-rpg": ["pixelart", "pixel_rainy_cafe"],
  "lowpoly-island": ["lowpoly", "lowpoly_canyon"], "isometric-picture-book": ["isometric", "isometric_weather_island"], "cel-anime-80s": ["anime", "anime_summer"],
  "thermal-camera": ["thermal", "thermal_kitchen"], "security-xray": ["xray", "xray_luggage"], "one-bit-dither": ["macpaint", "macpaint_garden"],
  "ascii-crt": ["lineprinter", "lineprinter_launch"], "urban-sketch": ["penwash", "penwash_neighbours"], "marker-paper": ["sketchbook", "sketchbook_kite_day"],
  "ipad-sketch": ["sketchbook", "sketchbook_kite_day"], "midcentury-toon": ["cartoon", "cartoon_toaster"], "neon-tubes": ["cyberpunk", "cyberpunk_neon_street"],
};
export const drawFor = (style) => DRAW_MAP[style] ?? null;

export function filmStyles(root) {
  const { lib } = DIRS(root), dir = path.join(lib, "styles");
  if (!fs.existsSync(dir)) return [];
  const out = [];
  // los estilos marcados con ✦ dibujan con un generador de imágenes que la persona tiene que aportar
  let img = new Set(); try { img = new Set(fs.readFileSync(path.join(dir, "README.md"), "utf8").split("\n").filter((l) => l.includes("✦")).map((l) => (l.match(/`([a-z0-9-]+)`/) ?? [])[1])); } catch {}
  for (const slug of fs.readdirSync(dir).filter((d) => !d.startsWith("_") && !d.startsWith("."))) {
    const f = path.join(dir, slug, "style.json");
    if (!fs.existsSync(f)) continue;
    try {
      const j = JSON.parse(fs.readFileSync(f, "utf8"));
      out.push({ slug, name: j.en, cn: j.cn, category: j.category_en, film: j.film, line: j.line, uses: j.uses ?? [], needsImages: img.has(slug), hasPoster: fs.existsSync(path.join(dir, slug, "poster.jpg")) });
    } catch {}
  }
  // Los 7 estilos de cth9191/animate (vendor/animate, MIT): la IA lee su STYLE.md y su kit.js y los dibuja en la película.
  const ad = path.join(DIRS(root).animate, "styles"), ES = { crosshatch: ["Tinta rayada", "Tinta que hierve a 2 fps, rayado y lápiz de color sobre papel crema"], "cut-paper": ["Papel recortado", "Papel rasgado con sombras suaves, crayón y estampados; personajes con caras simples"], isometric: ["Isométrico de línea", "Objetos en isométrico de línea fina sobre blanco, un solo color de acento"], math: ["Matemático (tipo manim)", "Fórmulas y gráficas de colores que se escriben sobre fondo negro"], pixel: ["Pixel art", "Dibujado a baja resolución y ampliado sin suavizar, paleta limitada"], riso: ["Risografía", "Tres tintas con tramas, sobreimpresión y registro desplazado sobre papel crema"], sketchbook: ["Cuaderno de bocetos", "Grafito y un color de acento sobre una página de cuaderno, rotulado a mano"] };
  if (fs.existsSync(ad)) for (const x of fs.readdirSync(ad).filter((d) => fs.existsSync(path.join(ad, d, "STYLE.md")))) {
    const [name, line] = ES[x] ?? [x, ""];
    out.push({ slug: `animate-${x}`, name, cn: "", category: "Animate (cth9191)", film: name, line, uses: ["Explicativos", "Historias cortas", "Cronologías"], needsImages: false, hasPoster: fs.existsSync(path.join(ad, x, "sample.png")) });
  }
  // Estilos propios de la fábrica (styles/<slug>/style.json + STYLE.md + poster.jpg), versionados con el proyecto.
  const own = path.join(root, "styles");
  if (fs.existsSync(own)) for (const slug of fs.readdirSync(own).filter((d) => fs.existsSync(path.join(own, d, "style.json")))) {
    try { const j = JSON.parse(fs.readFileSync(path.join(own, slug, "style.json"), "utf8")); out.push({ slug, name: j.en, cn: j.cn ?? "", category: j.category_en ?? "Fábrica", film: j.film, line: j.line, uses: j.uses ?? [], needsImages: false, hasPoster: fs.existsSync(path.join(own, slug, "poster.jpg")), kit: j.kit ?? null }); } catch {}
  }
  return out.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}
// Carpeta del STYLE.md de un estilo: los de Lemo en su biblioteca; los «animate-…» en vendor/animate.
export const styleDir = (root, slug) => slug.startsWith("animate-") ? path.join(DIRS(root).animate, "styles", slug.slice(8)) : fs.existsSync(path.join(root, "styles", slug, "style.json")) ? path.join(root, "styles", slug) : path.join(DIRS(root).lib, "styles", slug);
const styleDescription = (root, slug) => { try { return fs.readFileSync(path.join(styleDir(root, slug), "STYLE.md"), "utf8"); } catch { return ""; } };
const styleForbidsFaces = (root, slug) => /no faces|no facial features|sin (?:caras|rostros)|sin rasgos faciales/i.test(styleDescription(root, slug));
const stylePriority = (root, req) => {
  const style = styleDescription(root, req.style);
  if (!style) return "";
  const invariants = styleForbidsFaces(root, req.style)
    ? "STYLE.md tiene prioridad absoluta sobre estas instrucciones genéricas: no dibujes caras ni rostros, ojos, bocas ni manos anatómicas con dedos; los brazos sí pueden conectarse como una curva continua, tal como define el estilo. Representa a las personas con su gramática de líneas, formas y movimiento. No agregues sombras, texturas ni detalles de personaje incompatibles. Para un hook usa el gesto, la conexión, un objeto permitido o el pulso/acento propio del estilo."
    : "STYLE.md tiene prioridad sobre recomendaciones genéricas de hook, anatomía, detalle, textura, cámara y paleta. No fuerces elementos que el estilo prohíbe; usa sus recursos nativos para comunicar la acción.";
  return `INVARIANTES DEL ESTILO — PRIORIDAD MÁXIMA\n${invariants}\n`;
};
/** Kit de dibujo que trae el estilo (style.json → kit), p. ej. «cartoon» → tools/cartoon. */
const styleKit = (root, slug) => { try { return JSON.parse(fs.readFileSync(path.join(styleDir(root, slug), "style.json"), "utf8")).kit ?? null; } catch { return null; } };

export function filmStatus(root) {
  const { lib } = DIRS(root);
  const installed = fs.existsSync(path.join(lib, "AGENTS.md"));
  const deps = installed && fs.existsSync(path.join(lib, "node_modules")) && fs.existsSync(path.join(lib, ".venv"));
  const voice = installed && fs.existsSync(path.join(lib, ".venv"));
  const ffmpeg = hasBin("ffmpeg");
  const claude = hasBin("claude");
  const ready = installed && deps && ffmpeg && claude;
  let hint = null;
  if (!installed) hint = "Falta la biblioteca (vendor/lemo-opuscar)";
  else if (!deps) hint = "Faltan sus paquetes de Lemo-Opuscar (node_modules o .venv)";
  else if (!ffmpeg) hint = "Falta FFmpeg en el PATH";
  else if (!claude) hint = "Falta Claude Code en el PATH";
  return { installed, deps, voice, ffmpeg, claude, ready, hint };
}

// «Sin subtítulos» quita todo el texto superpuesto; solo queda el que pertenece a un objeto dibujado (un cartel, un mapa).
const NO_SUBS = "SIN SUBTÍTULOS: ningún texto superpuesto a la imagen ni en los márgenes: ni narración, diálogos o letra, ni versos, citas, frases del guion, intertítulos, títulos o créditos, aunque el guion o DIRECCION.md los mencionen. Solo vale el texto corto que pertenece a un objeto dibujado en la escena (un cartel, la etiqueta de un mapa o de un gráfico).";

export function filmPrompt({ root, req, project }) {
  const { lib } = DIRS(root);
  const size = req.vertical ? "1080×1920 (vertical, usa --size 1080x1920 en las herramientas de render)" : "1920×1080";
  const noFaces = styleForbidsFaces(root, req.style);
  return [
    `Haz una película corta con la biblioteca Lemo-Opuscar, que está en ${lib}.`,
    `Lee primero ${lib}/AGENTS.md (sección Workflow), ${lib}/DIRECTOR.md, ${lib}/TECHNIQUE.md y ${styleDir(root, req.style)}/STYLE.md. El estilo es «${req.styleName}» y es fijo.`,
    styleKit(root, req.style) ? `- Este estilo trae su KIT en ./${styleKit(root, req.style)}/ (personajes, expresiones, bocas, manos, poses, entornos, atrezo, efectos, texto cinético y curvas de animación, sobre anatomy.js): ÚSALO y NO reconstruyas nada de eso; tu trabajo es la escena (qué entorno, qué atrezo, dónde va cada personaje, qué hace y cuándo) y la animación con sus curvas. Antes del storyboard guarda en review/ las hojas del kit de cada personaje: modelos.svg (characterSheet), expresiones.svg, bocas.svg (si habla) y poses.svg. CHARACTER LAB obligatorio: por cada personaje escribe ${styleKit(root, req.style)}/characters/<id>.json (la plantilla de makeCharacter) y ejecuta node ${styleKit(root, req.style)}/lab.mjs ${styleKit(root, req.style)}/characters/<id>.json --out review/lab/<id>: tiene que salir APROBADO (identidad, manos unidas, poses naturales, contacto con objetos, animación sin cruces) ANTES del storyboard; si no, corrige la plantilla, no el fotograma. En la película: toda mano que toca algo (teclado, ratón, taza, teléfono, pomo, baranda) se coloca con reachObject y su pose de mano; los gestos usan HANDS (relajada, abierta, puño, señalar, agarrar, pinza, teclear, pulgar, saludo, paz, ofrecer, telefono); pasa figureIssues en cada fotograma clave; los brazos cruzados se dibujan de frente. SUSTITUCIÓN DE DIBUJOS para las manos que usan algo: coloca PRIMERO el mueble y el objeto (tablero a la altura del codo con deskTopFor(pose sentada) y prop('escritorio', { surface }) para que se vea el tablero; teclado plano con keyboard3q) y después la mano con holdReach(personaje, pose, lado, 'teclado'|'raton'|'taza', objeto, lugar, { t }) y drawCharacter(..., { hands: { R: { hold } } }): el dibujo de la mano ya decide qué dedos se ven y qué queda detrás del objeto; si una mano no llega, acerca el objeto, no estires el brazo. Juzga el contacto en el fotograma al tamaño del video, no solo por los px. GESTO: construye cada pose desde su línea de acción (pelvis → columna → cabeza): la pose de la acción + postura(pose, { emocion, actividad, t }) para que la emoción cambie la silueta (triste/cansado se encorva, sorpresa/miedo hacia atrás con hombros arriba, enfado/determinado hacia delante, teclear/leer inclinado a lo que mira) y respire; no sueltes poses rígidas sin postura. Los ojos miran solos a lo que la mano usa (hold) o pásale lookAt: { x, y } con el objetivo de la acción. Usa PERSPECTIVA (la misma cámara de tres cuartos) para mesas, teclados, tazas y asientos; la cadera descansa en el asiento y las plantas en el suelo. CAMINAR: caminar(cuerpo, u, { zancada }) (no POSES.caminar): u = distancia / avance y el personaje avanza exactamente distancia × escala, así el pie apoyado no patina; pásale a drawCharacter ropa: { vx, t } para que falda y abrigo se muevan, y headView si la cabeza mira a otro lado que el cuerpo. Pasa el Lab a CADA personaje del reparto (también niños, mayores y corpulentos): revisa caminata.svg y diagnostico.svg en review/lab/<id>. MIRADA: no dibujes ojos a mano ni pongas formas encima de los ojos, ni recolorees su blanco; drawCharacter ya usa la mirada aprobada del estilo (MIRADA: óvalos oscuros pequeños y separados, sin anillos) y la emoción va en cejas y párpados (EXPRESSIONS, incl. cansado). ACCIONES: las acciones físicas se construyen desde el entorno, no mezclando dos poses: sentarse = sentarse(cuerpo, u, { seatY: altura del asiento de la silla que dibujas }) con sus 5 momentos (de pie, anticipación, descenso, contacto, reposo) y los pies fijos; respeta lo que DIRECCION.md diga que inicia, se apoya y termina cada acción.` : "",
    req.style.startsWith("animate-") ? `- Este estilo viene de cth9191/animate: su STYLE.md trae las reglas, la paleta, el movimiento y una lista de comprobación por fotograma; su kit.js (${styleDir(root, req.style)}/kit.js) trae cómo se dibuja (lee su cabecera y las funciones que uses). Llévalo al render de Lemo-Opuscar (no uses sus herramientas de Playwright): copia o adapta las funciones de dibujo, con aleatoriedad sembrada (nada de Math.random) y la línea que «hierve» a 2 fotogramas si el estilo lo pide.` : "",
    `Trabaja SOLO dentro de esta carpeta (${project}); la biblioteca es de lectura: nunca construyas dentro de styles/. Los paquetes ya están instalados en ${lib} (Node en node_modules, Python en .venv).`,
    "",
    "ENCARGO (ya está todo decidido: no hagas preguntas, no pidas storyboard, decide tú lo que falte):",
    `- Idioma de ${req.noSubs ? "la voz y de los carteles" : "la voz y de los subtítulos"}: ${req.language === "en" ? "inglés" : "español"}.`,
    req.song ? `- MÚSICA ELEGIDA: el audio ya está en ${req.song.file} (${req.song.seconds} s). Es la banda sonora y es de la persona: úsalo tal cual (no compongas ni reemplaces música, no lo estires ni lo repitas). La película dura EXACTAMENTE ${req.song.seconds} s. Detecta sus beats con las herramientas de la biblioteca y haz que los cortes y los golpes visuales caigan en ellos. ${req.noText ? "Es un VIDEOCLIP: sin narración y SIN NINGÚN TEXTO en pantalla (ni letra, ni títulos, ni subtítulos, ni créditos): la letra se superpone después, así que mantén libre la zona central y evita elementos que compitan con ella. Diseña ESCENARIOS (lugares, mundos, objetos y personajes dibujados) que cuenten la letra y cambien con ella; en TREATMENT.md deja la lista de escenarios con su tramo de tiempo." : req.noSubs ? "Sin narración y sin la letra en pantalla." : "Sin narración: la letra puede aparecer como texto en pantalla (subtítulos animados) según el estilo."} Mezcla solo foley suave por debajo de la música.` : "",
    req.vertical ? "- ZONA SEGURA (vertical; lo de fuera lo tapa TikTok/Reels/Shorts): deja libres 288 px arriba, 422 px abajo, 65 px a la izquierda y 184 px a la derecha. Subtítulos, títulos, caras y la acción clave van DENTRO de ese recuadro (x 65–896, y 288–1498); fuera solo fondo." : "",
    `- Formato: ${size}. Duración ${req.song ? `exacta: ${req.song.seconds}` : `MÁXIMA: ${req.seconds}`} segundos.${req.song ? "" : " Es un tope, no una cuota: si la historia se cuenta en menos, la película dura menos (nunca rellenes con planos lentos para llegar al tiempo)."}`,
    req.song ? "" : PACING(req),
    req.song ? "" : `- ${req.mute ? `SIN AUDIO: película muda. No generes narración, música ni efectos de sonido (no gastes tiempo en audio); todo se cuenta con ${req.noSubs ? "la imagen" : "imagen y texto en pantalla"}.` : req.voice ? `Con narración (voz sintética)${req.noSubs ? "" : " y subtítulos incrustados"}.` : `Sin narración: solo música y efectos${req.noSubs ? "; la historia se cuenta con la imagen" : "; los textos van en pantalla"}.`}`,
    req.noSubs ? `- ${NO_SUBS} Esto manda sobre las guías y el estilo. Si el trabajo previo de esta carpeta los tiene, quítalos y vuelve a renderizar.` : "",
    req.voice && !req.mute && !req.song ? "- VOZ NATURAL (importante, un fallo frecuente es la voz robótica): usa la voz neuronal tal cual la entrega el motor, SIN bajar el tono (pitch +0Hz) y con rate cercano a +0 %. NUNCA estires ni comprimas el audio con atempo/asetrate para que quepa en una escena (déjalo en 1.0): si una frase no cabe, vuelve a sintetizarla con un rate algo mayor en el propio motor (+4 %, +8 %, como máximo +12 %) o acorta el texto o la pausa. Nada de reverb, eco ni efectos sobre la voz; como mucho un highpass suave y un compresor suave. Las pausas entre frases las pone el montaje, no un audio más lento." : "",
    req.song && req.mute ? "- La entrega final va SIN AUDIO (se quita al terminar): la canción solo sirve para el ritmo de los cortes; no hace falta foley." : "",
    req.brand ? `- Marca o cliente: ${req.brand}. Puede aparecer su nombre, sin inventar logos.` : "",
    "- PERSONAJES CON CUERPO DIBUJADOS EN CÓDIGO (si los hay; un fallo frecuente son brazos y piernas desfasados, separados del cuerpo o que no se mueven con naturalidad): usa el esqueleto rig.js que está en esta carpeta (lee su cabecera). Reglas:",
    "  · Hombros, codos, manos, caderas, rodillas y pies salen SIEMPRE de rig.pose(); dibuja cada pieza con bone(a, b) (colgando hacia +y, largo fijo). Prohibido animar extremidades con senos o ángulos sueltos por pieza.",
    "  · Cuando el personaje se desplaza, decide su posición x y pasa distance = recorrido; la marcha sale de ahí y los pies no patinan. Sube y baja gait con suavidad al arrancar y al parar.",
    "  · Las poses clave (alcanzar, agacharse, sentarse, señalar) se mezclan con mixPose(a, b, easing): nunca cambies de pose dentro de un if.",
    "  · La ropa y el tronco se dibujan ENCIMA de la raíz del brazo y de la pierna para tapar la unión; nada de trazo de contorno sobre el hombro. Las piezas de cada lado van en el orden de sk.order (lado lejano detrás).",
    "  · Antes del render final, ejecuta audit() de rig.js en cada escena con personajes que se mueven (con node) y corrige hasta que salga ok. Luego saca una tira de 6 fotogramas seguidos de cada escena con movimiento (ffmpeg -vf fps=12,tile=6x1) y mírala: brazos alternando con las piernas, codos y rodillas doblando hacia su lado, pies apoyados.",
    "  · Si se pide un aire de stop motion o «movimientos imperfectos», consíguelo escalonando el TIEMPO (muestrea t a 12 fps, pose fija durante 2 fotogramas) y con un leve vaivén del personaje entero; nunca con temblores o desfases independientes en cada brazo o pierna.",
    "  · Si el STYLE.md pide piernas o extremidades como péndulos, temblor del títere en la mano o piezas que se balancean en sus remaches, PRIMA esta regla: brazos y piernas siguen rig.pose (al caminar, piernas que dan pasos de verdad, no colgando). El péndulo y el temblor solo van en accesorios (borlas, plumas, mangas sueltas, cola, capa) y como un vaivén pequeño del títere ENTERO.",
    "  · En estilos 3D (three.js) aplica los mismos principios con su esqueleto; en estilos ✦ (imagen generada) no dibujes cuerpos en código.",
    "  · ESCALA COHERENTE: define UNA vez las estaturas con makeCast({id: estatura}) (adulto 1, niño ~0.6) y por cada plano un makeStage({horizonY, refY, refScale}); la escala de cada personaje es SIEMPRE cast.scale(id, stage, pieY). Prohibido poner escalas a mano por escena. Dos adultos en el mismo plano y a la misma profundidad miden lo mismo; el que está más lejos es más pequeño según la perspectiva. Un primer plano se hace acercando la cámara (todo el plano), nunca agrandando a un solo personaje. No mezcles en un mismo plano un personaje en primer plano con otros de cuerpo entero.",
    "  · CÁMARA CERCA (los planos abiertos con personajes diminutos no se entienden en el móvil): el protagonista de cada plano ocupa ≥ 35 % del alto del cuadro, y 55–65 % en primer plano. Como mucho 2 planos generales de presentación en toda la película (márcalos establishing: true en escala.json). Un escenario por escena del tamaño del cuadro; dentro de él la cámara solo acompaña (empuje lento, seguir al personaje) y entre escenarios hay corte o un deslizamiento corto. Nada de un mundo gigante recorrido con zoom de lejos.",
    noFaces ? "  · ESCENAS VIVAS: anima el gesto central y como mucho 1–2 elementos secundarios útiles; conserva el espacio negativo y la regla de una idea por pantalla de STYLE.md. No agregues movimiento ambiental decorativo." : "  · ESCENAS VIVAS: en cada escenario se mueven al menos 6 cosas que cuentan el lugar (llama de vela, humo, hojas, ropa tendida, gente al fondo, agua, polvo), cada una con su ritmo; ningún plano congelado.",
    noFaces ? "  · PERSONAJES DE CALIDAD: conserva exactamente la gramática de figuras que define STYLE.md; no agregues caras, manos, sombras, luces ni detalles de vestuario si el estilo los prohíbe. La claridad sale de la silueta, las curvas, la pose, el movimiento y el acento autorizado." : "  · PERSONAJES DE CALIDAD (se ven en un móvil a pantalla completa): cada función de personaje dibuja por capas: silueta base, UNA sombra propia y UNA luz (rim light del lado de la fuente: vela, luna) en tonos de la paleta, contorno exterior más grueso que las líneas interiores, y detalle de vestuario (pliegues, botones, costuras, textura del estilo). Caras con expresión que cambia con la escena (cejas + boca + párpados: neutra, miedo, ira, sorpresa, pena). Manos con dedos en planos medios y cerca. Movimiento secundario: capa, pluma, pelo, faldón y farol siguen al cuerpo con retraso (springTrack de rig.js), nunca pegados rígidos.",
    "  · ARQUETIPOS RECONOCIBLES: cada criatura se reconoce en 1 s por sus rasgos icónicos, dibujados en TODAS sus apariciones (también en sombra o translúcida) y más grandes en los primeros planos (vampiro: colmillos visibles, piel pálida, sangre en labios, colmillos o en la mordida; diablo: cuernos, cola, ojos encendidos; fantasma: translúcido, sin pies, flota; bruja: sombrero, escoba o caldero; duende: orejas puntiagudas y tamaño pequeño; momia: vendas; hombre lobo: pelaje, hocico y garras; esqueleto: huesos). Una vampira sin colmillos ni sangre parece un fantasma: eso es un error.",
    noFaces ? "  · DETALLES CERCANOS: si hace falta un primer plano, acércate a la acción, la conexión entre figuras o el objeto clave, sin inventar una cara ni romper el lenguaje gráfico del estilo." : "  · PRIMEROS PLANOS DIBUJADOS A SU TAMAÑO: un primer plano NO es el muñeco pequeño ampliado: dibuja esa cabeza/manos con su propia función de detalle (más trazos, textura, ojos con brillo y párpado, arrugas o pestañas según el estilo), coherente con el diseño del reparto.",
    "  · FLUIDEZ: 30 fps (o 24 solo si el STYLE.md lo exige). Personajes y cámara se mueven en CADA fotograma, con muelles o curvas suaves, sin redondear posiciones a píxeles enteros; si el estilo pide línea que «hierve» o animación a 2 fotogramas, eso vale SOLO para el temblor del trazo o la textura, nunca para el desplazamiento de personajes, cámara u objetos. La fábrica mide los fotogramas distintos por segundo y devuelve el trabajo si va a saltos.",
    "  · NITIDEZ: dibuja cada fotograma a 2× (2160×3840 en vertical, ctx.scale(2)) y reduce al tamaño final con ffmpeg -vf scale=1080:1920:flags=lanczos (bordes limpios, sin dientes); si el render se vuelve demasiado lento, 1,5×.",
    "  · CODIFICACIÓN DEL MÁSTER: H.264 -crf 16 -preset slow -profile:v high -pix_fmt yuv420p -r 30 -movflags +faststart (10–16 Mbps en 1080×1920). Nunca -preset ultrafast ni crf alto en el final: TikTok recomprime y un máster pobre queda borroso.",
    "  · PERSONAJES VIVOS: en rig.js usa idle(t, semilla) cuando no caminan (respiración, cabeza, brazos: súmalo a la pose), blink(t, semilla) para parpadear cada ≈3,5 s (semilla distinta por personaje) y contactShadow(escala, alto en el aire) para dibujar la sombra elíptica bajo los pies ANTES del personaje: nadie flota.",
    "  · Si dibujas en SVG con GSAP: nunca animes sendas con transformOrigin ni rotation de GSAP (el eje se desplaza y se despegan cabeza y extremidades) ni tweens de x/y sobre un grupo que ya tiene translate (lo pisa): escribe tú el atributo transform de cada articulación y separa el grupo que coloca del grupo que se anima.",
    "  · ESCALA MEDIDA (obligatorio si hay 2+ personajes en algún plano; la fábrica lo vuelve a comprobar y devuelve el trabajo si falla): en el bucle de dibujo mide la caja REAL de cada personaje dibujado (px del lienzo final: top de la cabeza o sombrero, bottom de los pies, left, right) y escribe escala.json = [{ scene, t, establishing?, actors: [{ id, stature, top, bottom, left, right, background? }] }] con 2 instantes por cada escena con personajes (también las de uno solo: así se mide el tamaño mínimo). Pasa auditShot(actors, { frameH: alto del cuadro }) de rig.js sobre cada entrada y corrige hasta que todo salga ok: en un mismo plano nadie es más de 1,3× más grande que otro (corregida la estatura), y nadie tapa más del 30 % del ancho de otro. Un figurante al fondo lleva background: true y se ve CLARAMENTE lejos (≤ 65 %).",
    "  · PLANOS CLAROS: en cada fotograma se sabe en 1 s quién es el protagonista y qué hace. Como mucho 3 personajes con cuerpo entero; los demás, siluetas al fondo, más pequeñas y apagadas. Los cuerpos no se montan unos sobre otros: deja aire entre ellos (salvo un abrazo o una entrega de objeto, y aun así las caras se ven).",
    "  · ATREZZO QUE CUENTA: un objeto necesario para entender la escena no puede ser una caja vacía o un símbolo genérico. Dibuja la información/función que el guion le asigna y hazla reconocible en móvil (por ejemplo, si una pantalla muestra código, incluye líneas y bloques de código visibles; si un teléfono reproduce el reel, muestra el reel, no solo un botón de play). No inventes texto narrativo que el guion no trae.",
    "  · CARAS: la cabeza se dibuja según faceView(giro): de PERFIL lleva UN solo ojo y la nariz en el contorno; de tres cuartos dos ojos, el lejano más estrecho y pegado al contorno; de FRENTE una cabeza frontal simétrica (nariz al centro) con dos ojos. Nunca dos ojos en una cabeza de perfil: si solo dibujas dos cabezas (frente y perfil), todo giro que no sea frontal usa la de perfil con UN ojo; no añadas un segundo ojo a un contorno de perfil (nariz y boca de lado) aunque faceView diga «three». El cuerpo y la cabeza miran al mismo lado salvo un giro intencionado.",
    "- ANATOMÍA (obligatoria para TODO personaje humanoide, en cualquier estilo; se valida y se devuelve si falla): usa anatomy.js (en esta carpeta; lee su cabecera) y NO dibujes cuerpos con rectángulos ni ángulos sueltos. Por personaje, makeBody({ build: adulto|delgado|robusto|nino|anciano, headPx }) (la estilización del estilo se hace con sus medidas, nunca rompiendo el esqueleto). Cada pose sale de POSES (de_pie, caminar, correr, sentado, arrodillado, apoyado, tumbado, brazos_cruzados, alcanzar, sostener, trepar, sostener_persona) mezcladas con mixPose; toda acción compleja con keyframes(preparación, ejecución, recuperación). solveContacts con los puntos REALES del decorado (suelo, asiento, baranda, otro personaje): nada flota ni atraviesa. La silueta sale de bodyParts (contornos ahusados y orgánicos) y la ropa de garment (prenda separada del cuerpo: camisa, levita, pantalon, falda, habito, capa, velo, sombrero) y se pinta con render(ctx, parts, estilo) — el estilo decide colores, trazo, textura y luz. Primero anatomía, silueta, pose y contacto; las texturas y adornos después, nunca para tapar un defecto. En cada fotograma clave (entrada, accion, salida) de cada escena llama record({ id, scene, t, sk, x, y, scale, facing }) y al final guarda anatomiaDump() en anatomia.json. Guarda también review/anatomia/NN.svg con sheetSVG (esqueleto, silueta, articulaciones, ropa, contactos y final) del fotograma de acción de cada escena con personajes.",
    "- CONTRATO DE ESCENA (DIRECCION.md trae uno por escena; se MIDE y se devuelve si no se cumple): cada sujeto en su posición (x, y = centro de su CARA en fracción del cuadro), con su alto h, profundidad, pose, expresión, mirada (lookAt) y giro (facing); lo que el público debe entender se ve sin subtítulos; las oclusiones prohibidas no ocurren; los pares «nunca se atraviesan» no se tocan; los 3 fotogramas clave (entrada, accion, salida) muestran lo que dice el contrato. Mientras dibujas, mide y guarda layout.json: [{scene, key: \"entrada\"|\"accion\"|\"salida\", t, subjects: [{id, box: [x0,y0,x1,y1], face: [x0,y0,x1,y1] o null, facing: \"izquierda\"|\"derecha\"|\"frente\"|\"espalda\"}], objects: [{id, box}]}] en px del cuadro final, con los ids del contrato (las cajas reales de lo dibujado, no las del contrato).",
    "- CALIDAD DE IMAGEN (lo que más devuelve la revisión):",
    "  · REPARTO: si DIRECCION.md trae «Reparto», empieza dibujando a cada personaje con su propia función (drawDimas(), drawLilit()…) y saca UNA hoja con todos juntos de pie a la misma escala (reparto.png): deben distinguirse en silueta. Luego todas las escenas usan esas funciones; nunca se redibuja un personaje a mano en otra escena.",
    "  · «Debe verse»: cada escena de DIRECCION.md trae lo que TIENE que verse. Antes del render final saca una hoja de contacto con un fotograma a mitad de cada escena (ffmpeg -vf select + tile) y repásala contra esa lista; lo que falte o no se lea, se arregla antes de renderizar. Si algo no sale bien dibujado, cámbialo por un plano más simple que cuente lo mismo, pero que se vea.",
    "  · PALETA estricta: ropa, cielos, fondos y objetos solo con los colores de la mirada de DIRECCION.md (y del STYLE.md). Nada de azules, dorados o rosas que no estén ahí.",
    "  · Dos escenas no repiten el mismo encuadre del mismo personaje; varía la escala del plano.",
    req.noSubs ? "" : "  · SUBTÍTULOS siempre legibles: tamaño grande, contraste fuerte (texto claro con contorno o franja oscura detrás, o al revés) y dentro de la zona segura; nunca tapados por marcos u ornamentos.",
    `  · CIERRE: el último plano es una imagen de la historia (la que pide DIRECCION.md)${req.noSubs ? ", sin título ni créditos" : " con el título y el autor ENCIMA"}; nunca una tarjeta de créditos sobre negro.`,
    ...oficio(root, req),
    ...recursos3d(root, req),
    (() => { const m = drawFor(req.style), d = DIRS(root).draw; if (!m || req.song || !fs.existsSync(path.join(d, "lib", m[0] + ".py"))) return ""; return [
      `- PINTURA CON CÓDIGO (más calidad, sin API ni cuota): en ${d} hay una librería que pinta este estilo con Python (numpy + Pillow). Úsala para los FONDOS, decorados, objetos clave y la imagen del cierre: píntalos como PNG del tamaño del cuadro (o más anchos para paneos) en assets/pintado/ y anima encima (cámara, parallax, luz, partículas). Módulo: lib/${m[0]}.py; ejemplo: examples/${m[1]}.py.`,
      `  · Para no gastar: lee SOLO la cabecera del módulo (head -70 lib/${m[0]}.py), sus firmas (grep -n "def \\|^class" lib/${m[0]}.py) y el ejemplo. NUNCA leas SKILL.md ni docs/ (pesan cientos de KB). Ejecuta con: python3 -I tu_script.py (con sys.path.insert(0, "${d}/lib")).`,
      "  · Pinta cada decorado UNA vez (tarda segundos) y reutilízalo; nada de pintar fotograma a fotograma salvo que el módulo traiga figuras con poses (p. ej. Puppet en shadowpuppet: puedes renderizar 3–6 poses por personaje como sprites PNG y alternarlas a 8–12 fps, estilo stop motion).",
      "  · Adapta la cultura a la HISTORIA: quita lo que el módulo trae por defecto y no pertenece a ella (faroles chinos, caracteres chinos, plumas de ópera en un cuento limeño colonial): usa sus piezas (pantalla, cuero, bordes, patrones) con trajes, sombreros, arquitectura y textos del lugar y la época del guion. Textos en el idioma de la película.",
      "  · Las reglas de escala, reparto y planos cercanos valen igual para lo pintado.",
    ].join("\n"); })(),
    req.song ? "" : "- NARRACIÓN FIEL: la voz dice SOLO frases del GUION (puedes acortarlas, partirlas o pasarlas a 3.ª persona); nunca añadas hechos, personajes, testigos, frases de cierre o moralejas que el guion no trae. La fábrica compara cada frase de voice/lines.tsv con el guion y devuelve las inventadas.",
    "- La película debe seguir este GUION. Cada párrafo o línea es una escena: respeta su orden y su idea, y reparte el tiempo entre ellas. No inventes datos, cifras ni citas que el guion no traiga.",
    "- COHERENCIA: cada plano cuenta un momento del guion (o su consecuencia directa) y quien mira entiende qué pasa sin leerlo. Nada de planos decorativos o simbólicos sueltos, sueños o lugares que el guion no trae; si un recurso visual no se entiende en 1 s, sobra. Los personajes, la casa y los objetos clave se dibujan con la MISMA función/asset en todas las escenas (mismo aspecto). En TREATMENT.md deja la tabla escena → momento del guion → qué se ve.",
    "",
    "GUION:",
    req.script,
    "",
    "Si esta carpeta ya trae trabajo previo (TREATMENT.md, voice/, imágenes, código), NO empieces de cero: revísalo y continúa desde donde quedó.",
    `ENTREGA: deja el video final como ${project}/final.mp4 (H.264${req.mute ? "" : " + AAC"}) y, junto a él, TREATMENT.md${req.noSubs ? " (sin archivo .srt)" : " y los subtítulos .srt"}. Si algo no se puede hacer, hazlo lo mejor posible y explícalo en una línea al final; no te detengas a preguntar.`,
    stylePriority(root, req),
  ].filter(Boolean).join("\n");
}

// Gancho de TikTok: en los 2 primeros segundos se decide si la gente se queda.
const hookRule = (req, root) => [
  "GANCHO (obligatorio, es TikTok: en 2 s se decide si se quedan):",
  styleForbidsFaces(root, req.style) ? "- En el fotograma 0 usa un gancho visual nativo del estilo; no dibujes rostros ni rasgos faciales prohibidos." : "- En el fotograma 0 se ve un ROSTRO en primer plano (ojos, gesto de miedo, sorpresa o amenaza) si la historia tiene personajes: las caras atraen la mirada más que los objetos.",
  "- La escena 1 (de 0 a 3 s como mucho) es un ADELANTO del momento más fuerte de la historia: el conflicto en su punto más tenso o la imagen más llamativa (llamas, el pacto, la amenaza), con movimiento desde el fotograma 0.",
  "- La primera frase de voz es CONCRETA y queda sin resolver: nombra a alguien o algo preciso y deja abierta la respuesta (ni vaga tipo «una historia aterradora», ni que lo cuente todo).",
  "- La primera frase de voz, desde el segundo 0, plantea el conflicto o una pregunta que obliga a seguir mirando («Hubo un hombre que engañó al diablo… con una sola palabra»). Nada de títulos, «Había una vez» lento, presentación del autor ni paisaje tranquilo al inicio.",
  "- NO reveles el giro final en el adelanto: insinúalo. Después del adelanto, la historia arranca desde el principio.",
  req.noSubs ? "" : "- El título y el autor van al final (cierre), nunca en los primeros segundos.",
  "PLANOS (es un móvil vertical): la mayoría planos medios y primeros planos, con el protagonista ocupando ≥ 35 % del alto; como mucho 2 planos generales de presentación en toda la película. Un escenario por escena y como mucho 3 personajes de cuerpo entero en cuadro.",
].filter(Boolean).join("\n");

// Ritmo de reel: lo que más hunde una película corta son los huecos (planos quietos y silencios entre frases).
const PACING = (req) => [
  "- RITMO (obligatorio; se mide automáticamente al final y se devuelve si falla):",
  req.voice && !req.mute ? `  · La voz (narración + diálogos) cubre al menos el 60 % de la película: unas ${Math.round(req.seconds * 1.4)} palabras en total para ${req.seconds} s. Si el guion trae poco texto, escribe más líneas (narración que cuente, no que describa lo que ya se ve) o acorta la película; nunca 10 s de imagen para una frase.` : "",
  "  · Escenas de 3 a 7 s (en vertical, la media cerca de 5 s). Algo nuevo cada 2 s como máximo: corte, gesto, movimiento de cámara, objeto que entra.",
  "  · Entre una frase y la siguiente no pasa más de 1 s de silencio, salvo UNA pausa dramática (máx. 2 s) antes de la revelación. Las escenas se encadenan: la voz de la siguiente puede empezar sobre el final de la anterior.",
  "  · Ningún plano congelado más de 1,5 s (siempre respira algo: cámara, luz, partículas, personaje). Transiciones de 0,3–0,6 s; nada de fundidos a negro entre escenas.",
  `  · El primer segundo ya engancha (acción o imagen fuerte, no un título lento) y el último plano dura como mucho 2,5 s. FINAL EN LO MÁS ALTO: el giro, el susto o la revelación más fuerte cae en los ÚLTIMOS 5 s (es lo que más se recuerda y lo que hace compartir); el título va ENCIMA de ese momento como mucho 1,5 s; nunca terminar en calma, tristeza ni una tarjeta. Esa intensidad sale de la imagen o el sonido sobre el desenlace REAL del guion: nunca quites ni cambies hechos del final para conseguirla. La escena 1 es el ADELANTO que marca DIRECCION.md: cúmplelo tal cual, sin cartel de título${req.noSubs ? "" : " al inicio (el título va al final)"}.`,
  "  · Antes de renderizar, haz la cuenta con los .json de la voz: lista los huecos sin voz mayores de 1 s y ciérralos (mueve líneas, acorta escenas).",
].filter(Boolean).join("\n");

// Escala medida: la fábrica vuelve a pasar auditShot sobre escala.json (lo que de verdad se dibujó).
// Reglas de oficio de cth9191/animate (MIT; copia en vendor/animate): pantalla llena, enlaces con motivo, muelles,
// tamaño de teléfono, un color reservado y lo que delata un video genérico de IA. Más el medidor de texto (textspy.js).
function oficio(root, req) {
  const A = DIRS(root).animate, has = fs.existsSync(A), W = req.vertical ? 1080 : 1920, H = req.vertical ? 1920 : 1080;
  const noFaces = styleForbidsFaces(root, req.style);
  return [
    "- OFICIO (lo que separa un corto cuidado de un video genérico):",
    `  · PANTALLA LLENA: la imagen ocupa TODO el cuadro (${W}×${H}). Nada de un panel cuadrado o una ilustración pequeña con franjas vacías arriba y abajo; si el estilo lleva marco o papel, el marco va al borde del cuadro y la escena lo llena. La escala de los personajes se mide contra el alto del CUADRO, no del panel.`,
    `  · ENLACES: cada escena de DIRECCION.md trae su «Enlace» (por qué se pasa de la anterior a esta); hazlo como dice. shape_morph: el mundo se cierra sobre un objeto a través de una ventana con su forma, sobre el papel liso el contorno se transforma en el de su pareja de la escena siguiente y el mundo nuevo se abre desde ella (objeto ≥ 200 px en el cuadro; ~1,2 s en total)${has ? ` — mira la cabecera de ${A}/kit/morph.js (head -40) y adapta la idea, no copies su motor` : ""}. time_cut: el mismo encuadre con otra luz o cielo. callback: el encuadre exacto de una escena anterior, cambiado. match_position: el protagonista en el mismo punto de la pantalla y el mundo cambia alrededor. slam: el único corte brusco.`,
    "  · MOVIMIENTO CON MUELLES: lo que tiene masa (personajes que se desplazan, objetos que caen o aparecen, la cámara) se mueve con springMove / springTrack de rig.js, no con curvas de aceleración; rebote leve en objetos pequeños, ninguno en texto grande. Todo es función del tiempo (render determinista).",
    "  · ALGO NUEVO cada 2–4 s: un gesto, una revelación, un corte o una reacción. Lo que ya existía antes de una acción está en pantalla desde el primer fotograma del plano; solo anima lo que esa acción produce.",
    "  · UN COLOR RESERVADO para lo que sigue la historia (el protagonista o el objeto clave): no lo gastes en decoración.",
    noFaces ? "  · TAMAÑO DE TELÉFONO: lo que importa mide ≥ 100 px en el cuadro de 1080 de ancho; los subtítulos ≥ 50 px; cada subtítulo dura ≥ 1,25 s en pantalla y como mucho 3,5 palabras por segundo. Incluye al menos un detalle cercano del objeto clave o la acción, nunca ojos o manos que el estilo prohíbe." : "  · TAMAÑO DE TELÉFONO: lo que importa mide ≥ 100 px en el cuadro de 1080 de ancho; los subtítulos ≥ 50 px; cada subtítulo dura ≥ 1,25 s en pantalla y como mucho 3,5 palabras por segundo. Incluye al menos un primerísimo plano (ojos, manos o el objeto clave).",
    "  · PROHIBIDO lo que delata un video genérico de IA: título centrado sobre un degradado, todo apareciendo con fundido, etiquetas o marcos en las esquinas, brillos sobre la interfaz, explosiones de partículas genéricas, un logo como único final.",
    req.noSubs ? "" : "  · TEXTO MEDIDO: si dibujas texto en canvas (subtítulos, carteles, títulos), usa textspy.js (en esta carpeta; lee su cabecera): spyText(ctx) con el contexto del cuadro, y al renderizar llama spyFrame(t) en 2 fotogramas por segundo y guarda spyDump() en review/textos.json. La fábrica comprueba ahí texto cortado por el borde, encimado con otro o fuera de la zona segura, y frases que no son del guion. Si el texto lo dibuja Python (PIL), escribe tú review/textos.json con el mismo formato [{t, s, x0, y0, x1, y1}] (px del cuadro).",
  ].filter(Boolean);
}

// ¿El estilo se rueda en 3D (three.js)? Lo dice su STYLE.md.
export function is3D(root, slug) {
  try { return /three\.js|THREE\.|WebGLRenderer/.test(fs.readFileSync(path.join(styleDir(root, slug), "STYLE.md"), "utf8")); } catch { return false; }
}
// Estilos 3D: luz, materiales y objetos reales y gratis (Poly Haven, CC0) y la hoja de vistas para revisar la escena.
function recursos3d(root, req) {
  if (!is3D(root, req.style)) return [];
  const ph = path.join(root, "tools", "polyhaven.mjs");
  return [
    "- 3D CON RECURSOS REALES (gratis, CC0 de Poly Haven: se pueden usar con clientes sin pedir permiso):",
    `  · Busca y baja con: node ${ph} buscar <hdris|textures|models> "<palabras en inglés>"  y  node ${ph} bajar <id> --out assets  (1k basta para 1080p; queda en assets/polyhaven/<id>/ con su LICENCIA.txt).`,
    "  · LUZ: un HDRI que cuadre con el lugar y la hora (RGBELoader + PMREMGenerator → scene.environment; de fondo solo si el estilo lo permite). MATERIALES: texturas PBR (diffuse + normal GL + roughness, con repeat) en suelos, muros y objetos grandes en vez de colores planos. OBJETOS: modelos glTF (GLTFLoader) para el atrezo (muebles, faroles, barriles…); los personajes siguen dibujándose con rig.js. Pásalos por la paleta y el acabado del STYLE.md (tinte, toon, contorno): que no rompan el estilo.",
    "  · Como mucho 6 recursos por película y nada de 4k (pesa y no se nota). Anótalos en CREDITS: «Recursos 3D: Poly Haven (CC0)» con sus nombres.",
    "  · VISTAS: vistas3d.js (en esta carpeta; lee su cabecera) dibuja la escena desde la cámara y desde 5 ángulos más, encuadrada sola. Antes del render final guarda review/vistas-NN.png de cada decorado (NN = primera escena que lo usa; como mucho 4) y míralas: nada flotando ni atravesando el suelo o las paredes, todo a escala, sin huecos detrás del decorado. La revisión final también las mira.",
  ];
}

const words = (x) => String(x ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
// ¿Cuánto de esta frase sale del texto de referencia? (palabras de 4+ letras; 1 = todas están).
function support(sentence, ref) {
  const w = words(sentence).filter((x) => x.length >= 4);
  if (w.length < 2) return 1;
  return w.filter((x) => ref.has(x) || [...ref].some((r) => r.length >= 5 && x.length >= 5 && (r.startsWith(x.slice(0, 5)) || x.startsWith(r.slice(0, 5))))).length / w.length;
}
const refWords = (script, direction) => new Set(words([script, direction?.title, direction?.logline, ...(direction?.cast ?? []).map((c) => c.name), ...(direction?.scenes ?? []).flatMap((x) => [x.text, ...(x.must ?? [])])].join(" ")));

/** Frases de la narración (voice/lines.tsv) que el guion no trae: Codex a veces inventa una línea de cierre o un testigo. */
export function narrationIssues(project, script) {
  const f = path.join(project, "voice", "lines.tsv");
  if (!script || !fs.existsSync(f)) return [];
  const ref = refWords(script, null), out = [];
  for (const row of fs.readFileSync(f, "utf8").split("\n")) {
    const c = row.split("\t"); if (c.length < 5) continue;
    for (const sen of c.slice(4).join(" ").match(/[^.!?…]+[.!?…]*/g) ?? []) if (support(sen, ref) < 0.5) out.push(`NARRACIÓN · línea ${c[0]}: «${sen.trim()}» no está en el guion. Quítala o cámbiala por una frase del guion (y vuelve a locutar solo esa línea).`);
  }
  return out.slice(0, 5);
}

/** Texto medido (review/textos.json de textspy.js): cortado por el borde, encimado con otro, fuera de la zona segura o inventado. */
export function textIssues(project, { script = "", direction = null, W = 1080, H = 1920, safe = null } = {}) {
  const f = path.join(project, "review", "textos.json");
  if (!fs.existsSync(f)) return ["TEXTO · Falta review/textos.json: mide el texto dibujado con textspy.js (spyText/spyFrame/spyDump) para que se pueda comprobar."];
  let rec = []; try { rec = JSON.parse(fs.readFileSync(f, "utf8")); } catch { return ["TEXTO · review/textos.json no es un JSON válido."]; }
  if (!Array.isArray(rec)) return [];
  const out = [], seen = new Set(), say = (k, msg) => { if (!seen.has(k)) { seen.add(k); out.push(msg); } };
  const q = (s) => `«${String(s).slice(0, 50)}»`;
  const byT = new Map();
  for (const r of rec) {
    if (![r.x0, r.y0, r.x1, r.y1].every(Number.isFinite)) continue;
    if (r.x0 < -2 || r.y0 < -2 || r.x1 > W + 2 || r.y1 > H + 2) say("cut" + r.s, `TEXTO · ${q(r.s)} se sale del cuadro (t=${r.t} s): muévelo o achícalo para que quepa entero.`);
    else if (safe && (r.x0 < safe.left || r.x1 > W - safe.right || r.y0 < safe.top || r.y1 > H - safe.bottom)) say("safe" + r.s, `TEXTO · ${q(r.s)} queda bajo la interfaz de TikTok (t=${r.t} s): llévalo dentro de la zona segura (x ${safe.left}–${W - safe.right}, y ${safe.top}–${H - safe.bottom}).`);
    if (!byT.has(r.t)) byT.set(r.t, []);
    byT.get(r.t).push(r);
  }
  for (const [t, list] of byT) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (a.s === b.s) continue; // contorno + relleno del mismo texto
    const ix = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), iy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    const small = Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0));
    if (ix > 0 && iy > 0 && small > 0 && ix * iy > 0.25 * small) say("ov" + a.s + b.s, `TEXTO · ${q(a.s)} y ${q(b.s)} se pisan (t=${t} s): sepáralos.`);
  }
  const ref = refWords(script, direction);
  for (const s of new Set(rec.map((r) => r.s))) if (words(s).length >= 4 && support(s, ref) < 0.5) say("inv" + s, `TEXTO · ${q(s)} no está en el guion ni en la dirección: quítalo.`);
  return out.slice(0, 8);
}

// Storyboard (cth9191/animate): antes de lo caro, un fotograma clave por escena para que la persona lo apruebe con imágenes.
function boardRule(req, root) {
  const cols = req.vertical ? 6 : 4;
  const noFaces = styleForbidsFaces(root, req.style);
  return [
    "FASE 1 · STORYBOARD. Ahora haz SOLO esto. Todo lo de arriba es el encargo completo, para que prepares las cosas como las usará la película; la película se construye DESPUÉS, cuando la persona apruebe estos dibujos.",
    "- Prepara el proyecto como lo vas a usar (biblioteca, pintura de fondos, rig.js, reparto.png) y escribe el código de dibujo de cada escena de DIRECCION.md: ese código es el de la película.",
    `- STORYBOARD TEMPORAL: por cada escena dibuja sus 3 FOTOGRAMAS CLAVE del contrato (entrada, accion, salida), en sus instantes, a tamaño real (${req.vertical ? "1080×1920" : "1920×1080"}) y con el mismo código que usará la película. Guárdalos como review/storyboard/NN-a.png, NN-b.png y NN-c.png (NN = escena con dos cifras; a = entrada, b = accion, c = salida) y copia el de acción como review/storyboard/NN.png.`,
    noFaces ? "- Mide cada fotograma clave y escribe layout.json (formato del CONTRATO DE ESCENA): la fábrica compara posiciones, siluetas/objetos, oclusiones prohibidas y cruces. No inventes cajas de cara ni miradas para un estilo que no dibuja caras." : "- Mide cada fotograma clave y escribe layout.json (formato del CONTRATO DE ESCENA): la fábrica lo compara con el contrato (posiciones, caras visibles, miradas, oclusiones prohibidas, cruces) y te devuelve lo que falle.",
    `- Arma la hoja review/storyboard.png: una fila de 3 paneles (entrada, accion, salida) por escena y ${req.vertical ? 2 : 1} escena(s) por fila, cada panel de ~240 px de ancho, con el número de escena grande y debajo una línea con lo que pasa y su enlace. Fondo blanco.`,
    noFaces ? "- HOJAS DE MODELO: si el estilo representa personas, muestra sus figuras con la gramática exacta de STYLE.md; no dibujes hojas anatómicas con caras, manos ni rasgos que el estilo prohíbe. Guarda una referencia de silueta/pose si aporta coherencia." : "- HOJAS DE MODELO: antes de los paneles, dibuja cada personaje humanoide del reparto con anatomy.js en sus 4 vistas (frente, tres, perfil, espalda: VIEWS y bodyInView) con su ropa y sus rasgos, a la misma escala, y guarda review/modelos.svg (sheetSVG con layers [\"final\"]) o review/modelos.png. Se aprueban junto al storyboard y son la referencia de TODA la película.",
    "- NO locutes la voz, NO hagas música ni sonido, NO renderices el video.",
    noFaces ? "- Antes de terminar, revisa la hoja contra STYLE.md: la imagen debe respetar su gramática (sin caras ni manos), tener siluetas y acciones legibles, una idea por pantalla, paleta/acento correctos y zona segura." : "- Antes de terminar mira la hoja y corrige lo que falle contra CALIDAD DE IMAGEN y OFICIO (la imagen llena el cuadro, escala, caras de perfil con un ojo, planos claros, paleta, zona segura).",
    req.boardRevise ? `CAMBIOS QUE PIDE LA PERSONA sobre el storyboard anterior (mandan sobre todo lo demás): ${req.boardRevise}\nRehaz solo los paneles afectados (y su código) y vuelve a armar la hoja.` : "",
    "Termina con una línea por panel: número · qué se ve.",
  ].filter(Boolean).join("\n");
}

/**
 * Contrato visual medido: layout.json (lo que de verdad se dibujó en los fotogramas clave) contra direccion.json.
 * layout.json = [{ scene, key: "entrada"|"accion"|"salida", t, subjects: [{ id, box: [x0,y0,x1,y1], face: [x0,y0,x1,y1]|null, facing }], objects: [{ id, box }] }] (px)
 */
export function layoutIssues(project, direction, { W = 1080, H = 1920, vertical = true } = {}) {
  const scenes = direction?.scenes ?? [];
  if (!scenes.some((x) => x.subjects?.length)) return [];
  const f = path.join(project, "layout.json");
  if (!fs.existsSync(f)) return ["CONTRATO · Falta layout.json con las cajas reales de sujetos y caras en los fotogramas clave (entrada, accion, salida) de cada escena."];
  let rec = []; try { rec = JSON.parse(fs.readFileSync(f, "utf8")); } catch { return ["CONTRATO · layout.json no es un JSON válido."]; }
  const out = [], norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  const inter = (a, b) => { const ix = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), iy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]); return ix > 0 && iy > 0 ? ix * iy : 0; };
  const area = (a) => Math.max(1, (a[2] - a[0]) * (a[3] - a[1]));
  for (const fr of Array.isArray(rec) ? rec : []) {
    const sc = scenes[(fr.scene ?? 0) - 1]; if (!sc?.subjects?.length) continue;
    const tag = `Escena ${fr.scene} (${fr.key ?? "?"}, t=${fr.t ?? "?"} s)`;
    const drawn = [...(fr.subjects ?? []), ...(fr.objects ?? [])], find = (id) => drawn.find((d) => norm(d.id) === norm(id));
    for (const p of sc.subjects) {
      const d = find(p.id);
      if (!d) { if (p.kind !== "objeto" && fr.key === "accion") out.push(`CONTRATO · ${tag}: no aparece ${p.id}, que el contrato pide.`); continue; }
      const needFace = p.kind !== "objeto" && !["silueta", "manos"].includes(p.visible) && p.facing !== "espalda";
      if (needFace && !d.face) { out.push(`CONTRATO · ${tag}: la cara de ${p.id} no se ve (el contrato pide ${p.visible}).`); continue; }
      const c = d.face ? [(d.face[0] + d.face[2]) / 2, (d.face[1] + d.face[3]) / 2] : [(d.box[0] + d.box[2]) / 2, (d.box[1] + d.box[3]) / 2];
      if (fr.key === "accion" && (Math.abs(c[0] / W - p.x) > 0.15 || Math.abs(c[1] / H - p.y) > 0.15)) out.push(`CONTRATO · ${tag}: ${p.id} está en (${(c[0] / W).toFixed(2)}, ${(c[1] / H).toFixed(2)}) y el contrato lo pone en (${p.x}, ${p.y}).`);
      if (vertical && d.face && (c[0] / W < 0.07 || c[0] / W > 0.83 || c[1] / H < 0.15 || c[1] / H > 0.78)) out.push(`CONTRATO · ${tag}: la cara de ${p.id} queda donde la app la tapa.`);
      const t = find(p.lookAt), tp = sc.subjects.find((x) => x.id === p.lookAt);
      if (t && tp && ["izquierda", "derecha"].includes(d.facing)) { const tc = (t.box[0] + t.box[2]) / 2; if (Math.abs(tc - c[0]) > 0.08 * W && (tc > c[0]) !== (d.facing === "derecha")) out.push(`CONTRATO · ${tag}: ${p.id} debe mirar a ${p.lookAt} y está girado al otro lado.`); }
    }
    for (const o of sc.occlusions ?? []) {
      if (o.allowed) continue; const a = find(o.front), b = find(o.back); if (!a || !b) continue;
      const tgt = b.face ?? b.box; if (inter(a.box, tgt) > 0.25 * area(tgt)) out.push(`CONTRATO · ${tag}: ${o.front} tapa a ${o.back}, y está prohibido.`);
    }
    for (const [x, y] of sc.noTouch ?? []) { const a = find(x), b = find(y); if (a && b && inter(a.box, b.box) > 0.15 * Math.min(area(a.box), area(b.box))) out.push(`CONTRATO · ${tag}: ${x} y ${y} se atraviesan.`); }
  }
  return [...new Set(out)].slice(0, 10);
}

/** Anatomía grabada (anatomia.json de anatomy.js → record/anatomiaDump): miembros unidos, proporciones constantes, sin
 *  rodillas/codos invertidos, contactos cumplidos y sin cuerpos que se atraviesan (salvo oclusiones permitidas del contrato). */
export async function anatomyIssues(project, direction) {
  const humans = (direction?.cast ?? []).length;
  const f = path.join(project, "anatomia.json");
  if (!fs.existsSync(f)) return humans ? ["ANATOMÍA · Falta anatomia.json: dibuja los personajes con anatomy.js y graba cada fotograma clave con record() (al final, anatomiaDump() en anatomia.json)."] : [];
  let frames = []; try { frames = JSON.parse(fs.readFileSync(f, "utf8")); } catch { return ["ANATOMÍA · anatomia.json no es un JSON válido."]; }
  const { checkRecorded } = await import("./tools/anatomy.js");
  const norm = (x) => String(x ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const allowTouch = (direction?.scenes ?? []).flatMap((sc) => (sc.occlusions ?? []).filter((o) => o.allowed).map((o) => [norm(o.front), norm(o.back)]));
  return checkRecorded((Array.isArray(frames) ? frames : []).map((fr) => ({ ...fr, id: norm(fr.id) })), { allowTouch });
}

export async function scaleIssues(project, direction, frameH = 1920) {
  const castN = Array.isArray(direction?.cast) ? direction.cast.length : 0;
  const file = path.join(project, "escala.json");
  if (!fs.existsSync(file)) return castN >= 1 ? ["ESCALA · No está escala.json con las cajas reales de los personajes: mídelas en el dibujo, pásales auditShot y corrige lo que marque."] : [];
  const { auditShot } = await import("./tools/rig.js");
  let shots = []; try { shots = JSON.parse(fs.readFileSync(file, "utf8")); } catch { return ["ESCALA · escala.json no es un JSON válido."]; }
  const out = [];
  const list = Array.isArray(shots) ? shots : [];
  // Planos generales de presentación (establishing: true): se libran del tamaño mínimo, pero como mucho 2 escenas.
  const est = new Set(list.filter((x) => x.establishing).map((x) => x.scene));
  if (est.size > 2) out.push(`ESCALA · ${est.size} escenas marcadas como plano general (máx. 2): en las demás acerca la cámara para que el protagonista ocupe ≥ 35 % del alto.`);
  for (const sh of list) {
    const r = auditShot(sh.actors ?? [], { frameH: sh.establishing ? 0 : frameH });
    if (!r.ok) out.push(`ESCALA · escena ${sh.scene ?? "?"} (t=${sh.t ?? "?"} s): ${r.issues.join("; ")}`);
  }
  return out.slice(0, 8);
}

// Huecos medidos en el video final: silencios largos y planos congelados (se ignora el último plano).
/** Fluidez y calidad medidas en el máster: imágenes distintas por segundo (a saltos o no) y bitrate. → string[] */
export function smoothIssues(file) {
  const out = [];
  const pr = spawnSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate,bit_rate,height:format=duration,bit_rate", "-of", "json", file], { encoding: "utf8" });
  let v = {}, fmt = {}; try { const j = JSON.parse(pr.stdout); v = j.streams?.[0] ?? {}; fmt = j.format ?? {}; } catch {}
  const [n, d] = String(v.r_frame_rate ?? "24/1").split("/").map(Number), fps = n / (d || 1), dur = Number(fmt.duration) || 0;
  const mbps = (Number(v.bit_rate) || Number(fmt.bit_rate) || 0) / 1e6;
  if (mbps && mbps < 8 && (v.height ?? 1920) >= 1080) out.push(`CALIDAD · El máster va a ${mbps.toFixed(1)} Mbps: TikTok lo recomprime y queda borroso. Vuelve a codificar el final con -crf 16 -preset slow -profile:v high (10–16 Mbps).`);
  // imágenes distintas por segundo en 3 tramos de 10 s (se salta el principio y el final)
  if (dur > 20) {
    const rates = [];
    for (const at of [dur * 0.2, dur * 0.45, dur * 0.7]) {
      const r = spawnSync("ffmpeg", ["-hide_banner", "-ss", at.toFixed(1), "-t", "10", "-i", file, "-vf", "mpdecimate=hi=64*12:lo=64*5:frac=0.33", "-an", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 });
      const m = [...String(r.stderr).matchAll(/frame=\s*(\d+)/g)].pop();
      if (m) rates.push(Number(m[1]) / 10);
    }
    const med = rates.sort((a, b) => a - b)[1] ?? rates[0];
    if (med && med < fps * 0.7) out.push(`MOVIMIENTO · La imagen cambia solo ~${med.toFixed(0)} veces por segundo en un video de ${fps.toFixed(0)} fps: se ve a saltos. Anima personajes, cámara y objetos en cada fotograma (30 fps); el «hervir a 2 fotogramas» del estilo, solo para el trazo o la textura.`);
  }
  return out;
}

export function deadAir(file) {
  const dur = probeDuration(file);
  const run = (vf, af) => spawnSync("ffmpeg", ["-hide_banner", "-i", file, ...(vf ? ["-vf", vf, "-an"] : ["-af", af, "-vn"]), "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 }).stderr ?? "";
  const spans = (txt, a, b) => { const out = [], re = new RegExp(`${a}: ([\\d.]+)[\\s\\S]*?${b}: ([\\d.]+)`, "g"); let m; while ((m = re.exec(txt))) out.push([+m[1], +m[2]]); return out; };
  const freeze = spans(run("freezedetect=n=0.002:d=1.8"), "freeze_start", "freeze_end").filter(([a]) => a < dur - 3);
  const silence = spans(run(null, "silencedetect=n=-38dB:d=2.2"), "silence_start", "silence_end").filter(([a]) => a < dur - 3);
  const f = (x) => x.toFixed(1);
  return { dur, issues: [...freeze.map(([a, b]) => `Plano congelado de ${f(a)} a ${f(b)} s (${f(b - a)} s sin movimiento).`), ...silence.map(([a, b]) => `Silencio de ${f(a)} a ${f(b)} s (${f(b - a)} s sin voz ni sonido).`)] };
}

// «Quitar subtítulos» de una película ya hecha: se trabaja en una copia del proyecto (el original no se toca), la IA borra el
// texto del código y vuelve a renderizar, y al final se pone el audio del video original tal cual.
async function stripFilm({ root, req, update, deps }) {
  const { lib } = DIRS(root);
  const from = path.join(root, "films", req.client, req.strip), original = path.join(root, "output", "film", req.client, `${req.strip}.mp4`);
  const project = path.join(root, "films", req.client, req.name), output = path.join(root, "output", "film", req.client, `${req.name}.mp4`);
  const final = path.join(project, "final.mp4");
  if (!fs.existsSync(original)) throw new Error("No encuentro el video original");
  if (!fs.existsSync(project)) {
    if (!fs.existsSync(from)) throw new Error("No encuentro el proyecto de esa película");
    update({ phase: "Copiando el proyecto de la película", pct: 3 });
    // sin los videos ya renderizados: pesan mucho y un final.mp4 viejo pasaría por resultado nuevo
    const heavy = (f) => f.endsWith(".mp4") && [from, path.join(from, "out")].includes(path.dirname(f));
    fs.cpSync(from, project, { recursive: true, filter: (f) => !heavy(f) });
  }
  const prompt = [
    "Esta carpeta es una copia de una película ya terminada, hecha en código con la biblioteca Lemo-Opuscar (" + lib + ", solo lectura). Tu única tarea es QUITARLE EL TEXTO SUPERPUESTO y volver a renderizarla.",
    "- " + NO_SUBS,
    "- Busca dónde se dibuja ese texto (index.html, film.js, main.js, scenes/, timeline.js…) y elimínalo ahí. Si un script de preparación genera esos datos (por ejemplo prepare.py escribe timeline.js), corrígelo también para que no vuelvan. Quita además las franjas o fondos que solo servían para leer el texto.",
    "- NO cambies nada más: mismas escenas, mismos tiempos, misma duración, mismos fotogramas por segundo y mismo tamaño. No rehagas voz, música ni efectos: el audio original se pone después.",
    "- Trabaja SOLO dentro de " + project + ". Si algún script apunta con una ruta absoluta a " + from + ", cámbiala: esa carpeta no se toca.",
    "- Usa el script de render del proyecto (build.sh o build.ps1). Al terminar, saca fotogramas de los momentos donde había texto y comprueba que ya no está.",
    "Si ya hay trabajo hecho en esta carpeta, continúa desde ahí. No hagas preguntas.",
    "ENTREGA: " + final + " (H.264; puede ir sin audio).",
  ].join("\n");
  const codex = planRoles(req.model).orchestrated && !!deps.runCodex && (!req.resume || !!req.codexResume);
  update({ phase: (codex ? "Codex" : "Claude") + " quita el texto y vuelve a renderizar", pct: 8 });
  const opts = { addDirs: [lib], env: { LEMO_OPUSCAR_HOME: lib }, effort: "medium", pctStep: 0.5, pctCap: 94, timeoutMs: FILM_TIMEOUT_MS };
  const r = codex ? await deps.runCodex(prompt, project, update, { ...opts, model: "" })
    : await deps.runClaude(prompt, project, update, { ...opts, resume: typeof req.resume === "string" ? req.resume : undefined, model: parseSpec(req.model).model || "sonnet", tools: filmTools(lib) });
  const fail = (msg) => Object.assign(new Error(msg), { project: path.relative(root, project), session: r.session, limit: r.limit });
  if (!r.ok) throw fail("La IA no terminó de quitar el texto: " + (r.error ?? "sin detalle"));
  if (!fs.existsSync(final)) throw fail("La IA terminó, pero no dejó el video final (final.mp4)");
  const a = probeDuration(original), b = probeDuration(final);
  if (Math.abs(a - b) > 0.5) throw fail("El video sin texto dura " + b.toFixed(1) + " s y el original " + a.toFixed(1) + " s: el audio quedaría desfasado");
  update({ phase: "Poniendo el audio original", pct: 96 });
  const m = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", final, "-i", original, "-map", "0:v:0", "-map", "1:a:0?", "-c", "copy", "-movflags", "+faststart", output], { encoding: "utf8" });
  if (m.status !== 0) { fs.rmSync(output, { force: true }); throw fail("No pude unir el audio original: " + (m.stderr || m.error?.message || "").trim().split("\n").pop()); }
  return { output, project };
}

export async function makeFilm({ root, req, update, deps }) {
  const startedAt = Date.now();
  const { lib } = DIRS(root);
  const st = filmStatus(root);
  if (!st.ready) throw new Error(st.hint ?? "faltan herramientas para hacer películas");
  if (req.strip) return stripFilm({ root, req, update, deps });
  const project = path.join(root, "films", req.client, req.name);
  const output = path.join(root, "output", "film", req.client, `${req.name}.mp4`);
  fs.mkdirSync(project, { recursive: true });
  fs.writeFileSync(path.join(project, "GUION.md"), req.script);
  // Esqueleto 2.5D con cinemática inversa: evita extremidades desfasadas o separadas del cuerpo (ver tools/rig.js).
  fs.copyFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "tools", "rig.js"), path.join(project, "rig.js"));
  // Esqueleto anatómico compartido (proporciones, restricciones, IK, poses, contornos orgánicos, ropa, contactos, validación).
  fs.copyFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "tools", "anatomy.js"), path.join(project, "anatomy.js"));
  // Medidor del texto que se dibuja en canvas (review/textos.json): la fábrica comprueba cortes, encimados y zona segura.
  fs.copyFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "tools", "textspy.js"), path.join(project, "textspy.js"));
  // Kit compartido del estilo (p. ej. cartoon/cartoon.js para «Cartoon Motion Graphics 2D»): se copia, no se reescribe.
  const kit = styleKit(root, req.style);
  if (kit && fs.existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "tools", kit))) fs.cpSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "tools", kit), path.join(project, kit), { recursive: true });
  if (is3D(root, req.style)) fs.copyFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "tools", "vistas3d.js"), path.join(project, "vistas3d.js"));
  if (req.song) {
    const frag = path.join(project, "music", "fragment.mp3");
    if (!fs.existsSync(frag)) throw new Error("falta el fragmento de la canción: vuelve a armar el guion");
    req.song = { file: frag, seconds: Math.round(probeDuration(frag) * 10) / 10 };
  }
  const step = (phase, pct) => update({ phase, ...(pct != null ? { pct } : {}) });
  step(`La IA dirige la película (estilo ${req.styleName})`, 8);
  const prompt = req.resume ? "Continúa donde lo dejaste: revisa lo que ya hay en esta carpeta (TREATMENT.md, voz, código, renders parciales), termina la película según el encargo original y deja final.mp4. No empieces de cero ni hagas preguntas." : filmPrompt({ root, req, project });
  const roles = planRoles(req.model);
  // Reanudar con Codex (p. ej. tras su límite de uso): misma carpeta, sin rehacer dirección ni voces.
  const codexResume = !!req.codexResume && !!deps.runCodex && fs.existsSync(path.join(project, "ENCARGO.md"));
  const useCodex = roles.orchestrated && !!deps.runCodex && (!req.resume || codexResume);
  let workPrompt = prompt, direction = null;
  if (codexResume) {
    workPrompt = req.fix ? `CORRECCIONES QUE PIDE LA PERSONA sobre la película ya terminada (final.mp4). Lee ENCARGO.md y DIRECCION.md para el contexto y haz SOLO estos cambios, con el mínimo de código, manteniendo todo lo demás igual (historia, voz, música, tiempos, estilo):\n${req.fix}\nCuando termines, vuelve a renderizar y deja la nueva versión en final.mp4. Termina con un resumen de 3 líneas.` : "Este trabajo se interrumpió a medias (límite de uso o corte). Lee ENCARGO.md (el encargo completo) y DIRECCION.md, y revisa lo que ya hay en esta carpeta (TREATMENT.md, voice/, código, renders parciales): NO rehagas lo que ya está hecho (la voz ya está locutada: no la regeneres); continúa desde donde quedó y termina la película dejando final.mp4. Termina con un resumen de 3 líneas.";
    try { direction = JSON.parse(fs.readFileSync(path.join(project, "direccion.json"), "utf8")); } catch { direction = fs.existsSync(path.join(project, "DIRECCION.md")) ? fs.readFileSync(path.join(project, "DIRECCION.md"), "utf8") : null; }
    step(`ChatGPT (Codex) retoma la película · Claude dirige (estilo ${req.styleName})`, 20);
  } else if (useCodex) {
    step("Claude escribe la dirección de la película", 6);
    // Con aprobación: la dirección ya aprobada se reutiliza; si la persona pidió cambios, Claude la reescribe con ellos.
    const approvedDir = req.approved ? (() => { try { return JSON.parse(fs.readFileSync(path.join(project, "direccion.json"), "utf8")); } catch { return null; } })() : null;
    const prevDir = req.revise && fs.existsSync(path.join(project, "DIRECCION.md")) ? fs.readFileSync(path.join(project, "DIRECCION.md"), "utf8") : "";
    direction = approvedDir ?? await writeDirection({ brain: roles.brain, project, kind: `una película de estilo «${req.styleName}»`, material: `${req.noSubs ? NO_SUBS + "\n\n" : ""}${stylePriority(root, req)}\n${req.song ? "" : hookRule(req, root) + "\n\n"}${prevDir ? `DIRECCIÓN ANTERIOR (la persona la revisó y pide cambios; mantén lo que no toca):\n${prevDir}\n\nCAMBIOS QUE PIDE LA PERSONA (mandan sobre todo lo demás):\n${req.revise}\n\n` : ""}GUION:\n${req.script}\n\nEstilo: ${req.styleName}. Formato: ${req.vertical ? "vertical 9:16" : "horizontal 16:9"}. Duración objetivo: ${req.song ? req.song.seconds : req.seconds} s. Idioma: ${req.language === "en" ? "inglés" : "español"}.`, update, duration: req.song ? req.song.seconds : req.seconds, format: req.vertical ? "vertical 9:16" : "horizontal 16:9", safe: req.vertical ? { arriba: 288, abajo: 422, izquierda: 65, derecha: 184 } : null, noSubs: !!req.noSubs });
    if (direction?.scenes) try {
      const { layoutSVG, contractIssues } = await import("./tools/layout.mjs");
      fs.writeFileSync(path.join(project, "layout.svg"), layoutSVG({ ...direction, title: req.title || req.name }, { vertical: req.vertical }));
      const ci = contractIssues(direction, { vertical: req.vertical });
      if (ci.length) { update({ activity: [`📐 Contrato: ${ci.length} detalle(s) de composición que Codex debe resolver`] }); workPrompt += `\n\nERRORES DEL CONTRATO DETECTADOS (resuélvelos al componer, sin cambiar la intención de la escena):\n${ci.map((x) => "- " + x).join("\n")}`; }
    } catch {}
    // Si se pidió aprobar y la dirección no salió (Claude tardó o falló), NO se construye a ciegas: se para y se dice.
    if (!direction && req.approve && !req.approved && !req.song) throw Object.assign(new Error("Claude no pudo escribir la dirección (tardó demasiado o falló). No se construyó nada: vuelve a intentarlo con «Continuar la película»."), { project: path.relative(root, project) });
    // Pausa para que la persona apruebe historia y dirección antes de gastar el render (lo caro).
    if (direction && req.approve && !req.approved) throw Object.assign(new Error("Revisa la historia antes de construir"), { approval: true, project: path.relative(root, project) });
    if (direction) workPrompt += "\n\nLee también DIRECCION.md (el plan de rodaje de Claude, que dirige este trabajo, con las escenas, su cámara y sus transiciones): síguela escena por escena salvo que choque con las guías de la biblioteca. Al final se revisará el resultado contra ese plan.";
    // Voz local: si se eligió VoiceStudio y responde, el obrero usa su herramienta en vez de edge-tts.
    let vc = vozConfig();
    // La voz que eligió la persona al crear la película (con su muestra) manda sobre la de Ajustes.
    const [vp, vv] = String(req.voz ?? "").split(":");
    if (["pockettts", "supertonic", "elevenlabs", "voicestudio"].includes(vp) && /^[A-Za-z0-9_-]{1,40}$/.test(vv ?? "")) vc = { ...vc, proveedor: vp, voz: vv, perfil: vp === "voicestudio" ? vv : undefined };
    // ElevenLabs (tu cuenta): solo si hay clave; si no, Supertonic.
    if (vc.proveedor === "elevenlabs" && req.voice && !req.song) {
      const clon = await import("./clonar-voz.mjs");
      if (clon.configurado()) {
        const here = path.dirname(fileURLToPath(import.meta.url));
        fs.mkdirSync(path.join(project, "voice"), { recursive: true });
        workPrompt += `\n\nVOZ: la narración se locuta con ELEVENLABS (la cuenta de la persona; gasta caracteres de su plan), NO con edge-tts ni Supertonic. Escribe voice/lines.tsv (clave, inicio, fin, rol, texto; separado por tabuladores; inicio y fin son el hueco de la escena) UNA sola vez, revisado (cada línea locutada gasta), y ejecuta:\n  LEMO_PY=${lib}/.venv/bin/python node ${here}/tools/eleven_tts.mjs voice/lines.tsv --out voice --voice ${vc.voz}\nDeja <clave>.wav y <clave>.json como siempre. Las líneas ya locutadas no se repiten; para cambiar una, borra solo su .wav. Si avisa «NO CABE», acorta la pausa de esa escena, no el audio. Pon en CREDITS: «${(await import("./voces.mjs")).creditoVoz("elevenlabs", vc.voz)}»`;
      } else { update?.({ activity: ["⚠ ElevenLabs no está conectado: se usa Supertonic"] }); vc = { ...vc, proveedor: "supertonic", voz: "" }; }
    }
    // Si VoiceStudio no está abierto, mejor Supertonic (local, natural) que caer en edge-tts, que suena robótico.
    if (vc.proveedor === "voicestudio" && req.voice && !req.song) {
      const est = await vozEstado(vc);
      if (!est.ok && (await vozEstado({ ...vc, proveedor: "supertonic" })).ok) {
        update?.({ activity: ["⚠ VoiceStudio no responde: se usa Supertonic 3 (" + est.error + ")"] });
        vc = { ...vc, proveedor: "supertonic" };
      }
    }
    // PocketTTS (Kyutai): binario local, Mac y Windows, uso comercial con crédito (CC-BY-4.0). Si no está, Supertonic.
    if (vc.proveedor === "pockettts" && req.voice && !req.song) {
      const est = await vozEstado(vc);
      if (est.ok) {
        const here = path.dirname(fileURLToPath(import.meta.url));
        fs.mkdirSync(path.join(project, "voice"), { recursive: true });
        workPrompt += `\n\nVOZ: la narración se locuta con POCKETTS (Kyutai, local), NO con edge-tts ni Supertonic. Escribe voice/lines.tsv (clave, inicio, fin, rol, texto; separado por tabuladores; inicio y fin son el hueco de la escena) y ejecuta:\n  LEMO_PY=${lib}/.venv/bin/python FWORDS=${here}/fwords.py node ${here}/tools/pocket_tts.mjs voice/lines.tsv --out voice\nDeja <clave>.wav y <clave>.json ([[inicio, duración, frase], ...]) como siempre. Todo lo dice el narrador con la voz «${vc.voz || "lola"}»: pasa --voices '{"n":"${vc.voz || "lola"}"}' (no clones voces). Las líneas ya locutadas no se rehacen: para cambiar una, borra su .wav. Si avisa «NO CABE», acorta la pausa o el texto de esa línea (nunca estires más el audio). Pon en CREDITS: «${(await import("./voces.mjs")).creditoVoz("pockettts", vc.voz || "lola")}»`;
      } else { update?.({ activity: ["⚠ PocketTTS no está disponible: se usa Supertonic (" + est.error + ")"] }); vc = { ...vc, proveedor: "supertonic" }; }
    }
    if (vc.proveedor === "supertonic" && req.voice && !req.song) {
      const est = await vozEstado(vc);
      if (est.ok) {
        const here = path.dirname(fileURLToPath(import.meta.url));
        fs.mkdirSync(path.join(project, "voice"), { recursive: true });
        fs.copyFileSync(path.join(here, "tools", "supertonic_tts.py"), path.join(project, "voice", "supertonic_tts.py"));
        workPrompt += `\n\nVOZ: la narración se locuta con SUPERTONIC 3 (local, 44,1 kHz), NO con edge-tts. Escribe voice/lines.tsv (clave, inicio, fin, rol, texto; separado por tabuladores; inicio y fin son el hueco de la escena) y ejecuta:\n  SUPERTONIC_HOME=${here}/vendor/supertonic LEMO_PY=${lib}/.venv/bin/python FWORDS=${here}/fwords.py ${here}/vendor/supertonic/.venv/bin/python voice/supertonic_tts.py voice/lines.tsv --voices '{"n":"${/^[MF][1-5]$/.test(vc.voz ?? "") ? vc.voz : "M5"}", ...}' --out voice\nDeja <clave>.wav y <clave>.json ([[inicio, duración, frase], ...]) como siempre. El NARRADOR (rol "n") es siempre ${/^[MF][1-5]$/.test(vc.voz ?? "") ? vc.voz : "M5"}. Para cada personaje elige UNA voz distinta y fija y no la cambies: hombres, demonios, guardias, jueces y criaturas masculinas SIEMPRE con M1…M4; mujeres SIEMPRE con F1…F5 (nunca una voz F para un personaje masculino ni al revés; si el guion no dice el sexo, decídelo por el nombre y el papel y anótalo en voice/lines.tsv). Antes de locutar escribe en voice/VOCES.md la tabla personaje → sexo → voz y compruébala; la protagonista femenina va con F2 (la preferida de la persona). La herramienta acelera sola (hasta speed 1.15, en el propio modelo) cuando una frase no cabe en su hueco: si avisa «NO CABE», acorta la pausa o el texto, nunca estires el audio con atempo. Menciona en CREDITS que la voz es de Supertonic 3 (Supertone Inc., licencia OpenRAIL-M).`;
      } else update?.({ activity: ["⚠ Supertonic no está disponible: se usa la voz de siempre (" + est.error + ")"] });
    }
    if (vc.proveedor === "voicestudio" && req.voice && !req.song) {
      const est = await vozEstado(vc);
      if (est.ok) {
        fs.mkdirSync(path.join(project, "voice"), { recursive: true });
        fs.copyFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "tools", "voicestudio_tts.py"), path.join(project, "voice", "voicestudio_tts.py"));
        workPrompt += `\n\nVOZ: la narración se locuta con VoiceStudio (local), NO con edge-tts. Escribe voice/lines.tsv (clave, inicio, fin, rol, texto; separado por tabuladores) y ejecuta:\n  VOICESTUDIO_URL=${vc.url} ${vc.perfil ? `VOICESTUDIO_PROFILE=${vc.perfil} ` : ""}VOICESTUDIO_VOICE=${vc.voz || "default"} VOICESTUDIO_LANG=${vc.idioma} ${lib}/.venv/bin/python voice/voicestudio_tts.py voice/lines.tsv --out voice\nDeja <clave>.wav y <clave>.json ([[inicio, duración, frase], ...]) como siempre. Si hay varios personajes, pasa --voices '{"rol":"<id de voz>"}' (ids en ${vc.url}/v1/audio/voices). Menciona en CREDITS que la voz es de VoiceStudio.`;
      } else update?.({ activity: ["⚠ VoiceStudio no responde: se usa la voz de siempre (" + est.error + ")"] });
    }
    if (direction && req.approve && req.storyboard && !req.boardApproved && !req.fix) {
      step("Codex dibuja el storyboard: un fotograma por escena", 10);
      const sheet = path.join(project, "review", "storyboard.png");
      fs.rmSync(sheet, { force: true });
      fs.writeFileSync(path.join(project, "ENCARGO.md"), workPrompt);
      const sb = await deps.runCodex(`${workPrompt}\n\n${boardRule(req, root)}`, project, update, { model: "", addDirs: filmDirs(root), env: { LEMO_OPUSCAR_HOME: lib }, effort: "medium", pctStep: 0.25, pctCap: 14, timeoutMs: 45 * 60000 });
      if (!fs.existsSync(sheet)) throw Object.assign(new Error("Codex no dejó el storyboard (review/storyboard.png): " + (sb.error ?? "sin detalle")), { project: path.relative(root, project), limit: sb.limit });
      // El contrato se MIDE antes de enseñarlo: si los fotogramas clave no lo cumplen, Codex los arregla una vez (esfuerzo bajo).
      const li = [...layoutIssues(project, direction, { W: req.vertical ? 1080 : 1920, H: req.vertical ? 1920 : 1080, vertical: req.vertical }), ...(await anatomyIssues(project, direction).catch(() => []))];
      if (li.length) {
        update({ activity: [`📐 El storyboard no cumple el contrato en ${li.length} punto(s): Codex los corrige`] });
        await deps.runCodex(`El storyboard (review/storyboard/) no cumple el CONTRATO DE ESCENA o la ANATOMÍA en esto (medido en layout.json y anatomia.json):\n${li.map((x) => "- " + x).join("\n")}\nCorrige SOLO esos fotogramas clave (y su código), vuelve a medir layout.json y a armar review/storyboard.png. No toques lo demás. Termina con 1 línea por arreglo.`, project, update, { model: "", addDirs: filmDirs(root), env: { LEMO_OPUSCAR_HOME: lib }, effort: "low", pctStep: 0.25, pctCap: 16, timeoutMs: 30 * 60000 });
        const left = [...layoutIssues(project, direction, { W: req.vertical ? 1080 : 1920, H: req.vertical ? 1920 : 1080, vertical: req.vertical }), ...(await anatomyIssues(project, direction).catch(() => []))];
        fs.writeFileSync(path.join(project, "review", "contrato.json"), JSON.stringify({ antes: li, despues: left }, null, 1));
      }
      throw Object.assign(new Error("Revisa el storyboard antes de construir"), { approval: true, stage: "storyboard", project: path.relative(root, project) });
    }
    if (req.boardApproved) workPrompt += "\n\nSTORYBOARD APROBADO por la persona: review/storyboard/ (un panel por escena) y el código que los dibujó. Construye la película SOBRE ese código: cada escena se ve como su panel (mismo encuadre, tamaños, reparto y paleta); no la redibujes desde cero.";
    step(`ChatGPT (Codex) construye la película · Claude dirige (estilo ${req.styleName})`, 8);
  }
  const codexOpts = { model: "", addDirs: filmDirs(root), env: { LEMO_OPUSCAR_HOME: lib }, effort: req.effort === "high" ? "high" : "medium", pctStep: 0.25, pctCap: 94, timeoutMs: FILM_TIMEOUT_MS };
  if (useCodex && !codexResume) fs.writeFileSync(path.join(project, "ENCARGO.md"), workPrompt);
  if (req.fix) codexOpts.effort = "low"; // corrección puntual: menos razonamiento
  let claude = useCodex ? await deps.runCodex(workPrompt, project, update, codexOpts) : null;
  // Un corte de red (Broken pipe, Reconnecting…, stream disconnected) ya no tira la película:
  // se reanuda sobre lo que hay en disco, hasta 2 veces, sin empezar de cero.
  for (let i = 1; useCodex && !claude.ok && !claude.limit && i <= 2 && /reconnect|disconnect|broken pipe|econnreset|etimedout|socket|network|stream|503|502|overloaded/i.test(claude.error ?? ""); i++) {
    update({ activity: [`⚠ Se cortó la conexión con Codex (${String(claude.error).slice(0, 80)}): reanudando sin empezar de cero (intento ${i}/2)`] });
    await new Promise((r) => setTimeout(r, 20000 * i));
    claude = await deps.runCodex("Se cortó la conexión a mitad del trabajo. Lee ENCARGO.md (el encargo completo) y revisa lo que ya hay en esta carpeta (TREATMENT.md, voz, código, renders parciales): NO rehagas lo que ya está hecho; continúa desde donde quedó y termina la película dejando final.mp4. Termina con un resumen de 3 líneas.", project, update, codexOpts);
  }
  if (!claude) claude = await deps.runClaude(prompt, project, update, {
    resume: req.resume || undefined,
    model: parseSpec(req.model).model || "sonnet", tools: filmTools(lib), effort: req.effort === "high" ? "high" : "medium", pctStep: 0.25, pctCap: 94, timeoutMs: FILM_TIMEOUT_MS, addDirs: filmDirs(root), env: { LEMO_OPUSCAR_HOME: lib },
  });
  const fail = (msg) => Object.assign(new Error(msg), { project: path.relative(root, project), session: claude.session, limit: claude.limit });
  // Si se agotó el tiempo (o se cortó) pero el video final ya quedó hecho en este trabajo, se entrega igual.
  const finalDone = (() => { try { const f = path.join(project, "final.mp4"); return fs.statSync(f).mtimeMs > startedAt && probeDuration(f) > 3; } catch { return false; } })();
  if (!claude.ok && finalDone) update({ activity: [`⚠ La IA no cerró a tiempo (${String(claude.error ?? "").slice(0, 60)}), pero final.mp4 ya estaba terminado: se entrega`] });
  if (!claude.ok && !finalDone) throw fail(`La IA no terminó la película: ${claude.error ?? "sin detalle"}`);
  const final = path.join(project, "final.mp4");
  const found = fs.existsSync(final) ? final : fs.readdirSync(project).filter((f) => f.endsWith(".mp4")).map((f) => path.join(project, f))
    .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
  if (!found) throw fail("La IA terminó, pero no dejó el video final (final.mp4)");
  let finalFile = found;
  if (useCodex) {
    // Claude mira unos fotogramas; si ve algo grave, Codex corrige una sola vez.
    try {
      step("Claude revisa la película", 95);
      const rv = await reviewVideo({ runClaude: deps.runClaude, brain: roles.brain, file: found, project, context: `Película estilo «${req.styleName}», ${req.vertical ? "vertical" : "horizontal"}${req.noSubs ? ". Va SIN SUBTÍTULOS a propósito: que no los haya es lo correcto; cualquier frase, verso o título superpuesto es un problema grave" : ""}`, noText: !!req.noText, update, direction, motion: true, script: req.song ? "" : req.script });
      // El ritmo se mide, no se opina: los huecos largos se suman a lo que vio Claude.
      try { const sm = smoothIssues(found); if (sm.length) { update({ activity: [`🎞 Fluidez/calidad: ${sm.length} problema(s) medidos`] }); Object.assign(rv ??= { ok: true, issues: [] }, { ok: false, issues: [...(rv.issues ?? []), ...sm] }); } } catch {}
      if (!req.song) try { const da = deadAir(found); if (da.issues.length) { update({ activity: [`⏱ Ritmo: ${da.issues.length} hueco(s) largos`] }); Object.assign(rv ??= { ok: true, issues: [] }, { ok: false, issues: [...(rv.issues ?? []), ...da.issues.map((x) => `RITMO · ${x} Ciérralo: acorta la escena o adelanta la siguiente línea (la película puede quedar más corta).`)] }); } } catch {}
      if (!req.song) try { const si = await scaleIssues(project, direction, req.vertical ? 1920 : 1080); if (si.length) { update({ activity: [`📏 Escala: ${si.length} plano(s) con personajes desproporcionados o encimados`] }); Object.assign(rv ??= { ok: true, issues: [] }, { ok: false, issues: [...(rv.issues ?? []), ...si] }); } } catch {}
      if (!req.song) try { const ai = await anatomyIssues(project, direction); if (ai.length) { update({ activity: [`🦴 Anatomía: ${ai.length} problema(s) medidos`] }); Object.assign(rv ??= { ok: true, issues: [] }, { ok: false, issues: [...(rv.issues ?? []), ...ai] }); } } catch {}
      if (!req.song) try { const ci = layoutIssues(project, direction, { W: req.vertical ? 1080 : 1920, H: req.vertical ? 1920 : 1080, vertical: req.vertical }); if (ci.length) { update({ activity: [`📐 Contrato: ${ci.length} incumplimiento(s) medidos`] }); Object.assign(rv ??= { ok: true, issues: [] }, { ok: false, issues: [...(rv.issues ?? []), ...ci] }); } } catch {}
      // Texto y narración medidos (no a ojo): cortes, encimados, zona segura y frases que el guion no trae.
      const add = (list, msg) => { if (list.length) { update({ activity: [msg(list.length)] }); Object.assign(rv ??= { ok: true, issues: [] }, { ok: false, issues: [...(rv.issues ?? []), ...list] }); } };
      if (!req.song) try { add(narrationIssues(project, req.script), (n) => `🗣 Narración: ${n} frase(s) que no están en el guion`); } catch {}
      if (!req.noSubs && !req.noText) try { add(textIssues(project, { script: req.script, direction, W: req.vertical ? 1080 : 1920, H: req.vertical ? 1920 : 1080, safe: req.vertical ? { top: 288, bottom: 422, left: 65, right: 184 } : null }), (n) => `🔤 Texto: ${n} problema(s) medidos`); } catch {}
      fs.writeFileSync(path.join(project, "REVISION.json"), JSON.stringify(rv ?? { ok: null }, null, 1));
      // Tras una corrección que pidió la persona no se lanza otra ronda automática de Codex (ella ya revisa): solo se informa.
      if (rv && !rv.ok && rv.issues.length && req.fix) update({ activity: [`📝 La revisión vio ${rv.issues.length} detalle(s) más (en REVISION.json); no se corrigen solos para no gastar`] });
      else if (rv && !rv.ok && rv.issues.length) {
        step("Codex corrige lo que vio Claude", 95);
        const fixStart = Date.now();
        const fix = await deps.runCodex(`Un revisor (el director) comparó la película con DIRECCION.md y vio estos problemas graves (mantén todo lo que ya funciona) (${found}):\n${rv.issues.map((x) => "- " + x).join("\n")}\nCorrígelos con cambios mínimos en el proyecto y vuelve a dejar el video final en ${final}.${req.noText ? " NO añadas texto, letra ni subtítulos: este video va sin texto en pantalla." : req.noSubs ? ` ${NO_SUBS}` : ""} Termina con un resumen de 2 líneas.`, project, update, { model: "", addDirs: filmDirs(root), env: { LEMO_OPUSCAR_HOME: lib }, effort: "low", pctStep: 0, pctCap: 95, timeoutMs: 40 * 60000 });
        const fixedAt = (() => { try { return fs.statSync(final).mtimeMs; } catch { return 0; } })();
        if (fix.ok && fixedAt > fixStart) { finalFile = final; update({ activity: ["✅ Codex corrigió y volvió a renderizar"] }); }
        else {
          // No se calla: la película sale como estaba y queda dicho por qué, para pedir la corrección a mano.
          const why = !fix.ok ? `no terminó (${String(fix.error ?? "sin detalle").slice(0, 120)})` : "terminó pero no volvió a renderizar final.mp4";
          update({ activity: [`⚠ La corrección automática ${why}: la película se guarda sin esos arreglos (pídelos con «Pedir correcciones»)`] });
          try { fs.writeFileSync(path.join(project, "REVISION.json"), JSON.stringify({ ...rv, fixFailed: why }, null, 1)); } catch {}
        }
      }
    } catch (e) { update({ activity: [`⚠ Revisión omitida: ${String(e.message).slice(0, 100)}`] }); }
  }
  step("Guardando la película", 96);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  if (req.mute) {
    // Garantiza el video mudo aunque la IA haya metido audio: se copia la imagen tal cual y se pone una pista de silencio
    // (algunas plataformas y reproductores se llevan mal con MP4 sin pista de audio).
    step("Quitando el audio", 97);
    const tmp = output.replace(/\.mp4$/, ".mute.tmp.mp4");
    const r = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", finalFile, "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
      "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "64k", "-shortest", "-movflags", "+faststart", tmp], { encoding: "utf8" });
    if (r.status !== 0) { fs.rmSync(tmp, { force: true }); throw fail(`No pude quitar el audio: ${(r.stderr || r.error?.message || "").trim().split("\n").pop()}`); }
    fs.renameSync(tmp, output);
  } else fs.copyFileSync(finalFile, output);
  // Sin subtítulos tampoco va el .srt: muchos reproductores lo cargan solos (y podría quedar uno de una versión anterior).
  if (req.noSubs) fs.rmSync(output.replace(/\.mp4$/, ".srt"), { force: true });
  else for (const ext of [".srt"]) { const s = fs.readdirSync(project).find((f) => f.endsWith(ext)); if (s) fs.copyFileSync(path.join(project, s), output.replace(/\.mp4$/, ext)); }
  // Pie para TikTok (conflicto al inicio + pregunta al final). Si falla, la película se entrega igual.
  let caption = null;
  if (!req.song && req.script) try {
    step("Escribiendo el pie para TikTok", 98);
    // Preguntas de los últimos pies (para no repetir el mismo tipo de pregunta video tras video).
    const recent = (() => { try { const d = path.join(root, "output", "film", req.client); return fs.readdirSync(d).filter((f) => f.endsWith(".json")).map((f) => { try { const m = JSON.parse(fs.readFileSync(path.join(d, f), "utf8")); return [fs.statSync(path.join(d, f)).mtimeMs, m.caption?.options?.[0]?.caption ?? ""]; } catch { return [0, ""]; } }).sort((a, b) => b[0] - a[0]).slice(0, 6).map(([, c]) => (c.match(/¿[^?]*\?/g) ?? []).pop()).filter(Boolean); } catch { return []; } })();
    caption = await writeCaption({ brain: roles.brain, title: req.title || req.name, script: req.script, direction, language: req.language, recent });
    if (caption) {
      fs.writeFileSync(output.replace(/\.mp4$/, ".pie.txt"), caption.options.map((o, i) => `Opción ${i + 1}:\n${o.caption}\n${o.hashtags.join(" ")}`).join("\n\n") + "\n");
      update({ activity: [`✍ Pie: ${caption.options[0].caption.slice(0, 90)}`] });
    }
  } catch (e) { update({ activity: [`⚠ Sin pie: ${String(e.message).slice(0, 80)}`] }); }
  return { output, project, caption };
}
