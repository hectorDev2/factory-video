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
const DIRS = (root) => ({ lib: path.join(root, "vendor", "lemo-opuscar"), draw: path.join(root, "vendor", "claude-drawing") });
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
  return out.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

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
  return [
    `Haz una película corta con la biblioteca Lemo-Opuscar, que está en ${lib}.`,
    `Lee primero ${lib}/AGENTS.md (sección Workflow), ${lib}/DIRECTOR.md, ${lib}/TECHNIQUE.md y ${lib}/styles/${req.style}/STYLE.md. El estilo es «${req.styleName}» y es fijo.`,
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
    "  · ESCENAS VIVAS: en cada escenario se mueven al menos 6 cosas que cuentan el lugar (llama de vela, humo, hojas, ropa tendida, gente al fondo, agua, polvo), cada una con su ritmo; ningún plano congelado.",
    "  · PERSONAJES VIVOS: en rig.js usa idle(t, semilla) cuando no caminan (respiración, cabeza, brazos: súmalo a la pose), blink(t, semilla) para parpadear cada ≈3,5 s (semilla distinta por personaje) y contactShadow(escala, alto en el aire) para dibujar la sombra elíptica bajo los pies ANTES del personaje: nadie flota.",
    "  · Si dibujas en SVG con GSAP: nunca animes sendas con transformOrigin ni rotation de GSAP (el eje se desplaza y se despegan cabeza y extremidades) ni tweens de x/y sobre un grupo que ya tiene translate (lo pisa): escribe tú el atributo transform de cada articulación y separa el grupo que coloca del grupo que se anima.",
    "  · ESCALA MEDIDA (obligatorio si hay 2+ personajes en algún plano; la fábrica lo vuelve a comprobar y devuelve el trabajo si falla): en el bucle de dibujo mide la caja REAL de cada personaje dibujado (px del lienzo final: top de la cabeza o sombrero, bottom de los pies, left, right) y escribe escala.json = [{ scene, t, establishing?, actors: [{ id, stature, top, bottom, left, right, background? }] }] con 2 instantes por cada escena con personajes (también las de uno solo: así se mide el tamaño mínimo). Pasa auditShot(actors, { frameH: alto del cuadro }) de rig.js sobre cada entrada y corrige hasta que todo salga ok: en un mismo plano nadie es más de 1,3× más grande que otro (corregida la estatura), y nadie tapa más del 30 % del ancho de otro. Un figurante al fondo lleva background: true y se ve CLARAMENTE lejos (≤ 65 %).",
    "  · PLANOS CLAROS: en cada fotograma se sabe en 1 s quién es el protagonista y qué hace. Como mucho 3 personajes con cuerpo entero; los demás, siluetas al fondo, más pequeñas y apagadas. Los cuerpos no se montan unos sobre otros: deja aire entre ellos (salvo un abrazo o una entrega de objeto, y aun así las caras se ven).",
    "  · CARAS: la cabeza se dibuja según faceView(giro): de PERFIL lleva UN solo ojo y la nariz en el contorno; de tres cuartos dos ojos, el lejano más estrecho y pegado al contorno; de FRENTE una cabeza frontal simétrica (nariz al centro) con dos ojos. Nunca dos ojos en una cabeza de perfil. El cuerpo y la cabeza miran al mismo lado salvo un giro intencionado.",
    "- CALIDAD DE IMAGEN (lo que más devuelve la revisión):",
    "  · REPARTO: si DIRECCION.md trae «Reparto», empieza dibujando a cada personaje con su propia función (drawDimas(), drawLilit()…) y saca UNA hoja con todos juntos de pie a la misma escala (reparto.png): deben distinguirse en silueta. Luego todas las escenas usan esas funciones; nunca se redibuja un personaje a mano en otra escena.",
    "  · «Debe verse»: cada escena de DIRECCION.md trae lo que TIENE que verse. Antes del render final saca una hoja de contacto con un fotograma a mitad de cada escena (ffmpeg -vf select + tile) y repásala contra esa lista; lo que falte o no se lea, se arregla antes de renderizar. Si algo no sale bien dibujado, cámbialo por un plano más simple que cuente lo mismo, pero que se vea.",
    "  · PALETA estricta: ropa, cielos, fondos y objetos solo con los colores de la mirada de DIRECCION.md (y del STYLE.md). Nada de azules, dorados o rosas que no estén ahí.",
    "  · Dos escenas no repiten el mismo encuadre del mismo personaje; varía la escala del plano.",
    req.noSubs ? "" : "  · SUBTÍTULOS siempre legibles: tamaño grande, contraste fuerte (texto claro con contorno o franja oscura detrás, o al revés) y dentro de la zona segura; nunca tapados por marcos u ornamentos.",
    `  · CIERRE: el último plano es una imagen de la historia (la que pide DIRECCION.md)${req.noSubs ? ", sin título ni créditos" : " con el título y el autor ENCIMA"}; nunca una tarjeta de créditos sobre negro.`,
    (() => { const m = drawFor(req.style), d = DIRS(root).draw; if (!m || req.song || !fs.existsSync(path.join(d, "lib", m[0] + ".py"))) return ""; return [
      `- PINTURA CON CÓDIGO (más calidad, sin API ni cuota): en ${d} hay una librería que pinta este estilo con Python (numpy + Pillow). Úsala para los FONDOS, decorados, objetos clave y la imagen del cierre: píntalos como PNG del tamaño del cuadro (o más anchos para paneos) en assets/pintado/ y anima encima (cámara, parallax, luz, partículas). Módulo: lib/${m[0]}.py; ejemplo: examples/${m[1]}.py.`,
      `  · Para no gastar: lee SOLO la cabecera del módulo (head -70 lib/${m[0]}.py), sus firmas (grep -n "def \\|^class" lib/${m[0]}.py) y el ejemplo. NUNCA leas SKILL.md ni docs/ (pesan cientos de KB). Ejecuta con: python3 -I tu_script.py (con sys.path.insert(0, "${d}/lib")).`,
      "  · Pinta cada decorado UNA vez (tarda segundos) y reutilízalo; nada de pintar fotograma a fotograma salvo que el módulo traiga figuras con poses (p. ej. Puppet en shadowpuppet: puedes renderizar 3–6 poses por personaje como sprites PNG y alternarlas a 8–12 fps, estilo stop motion).",
      "  · Adapta la cultura a la HISTORIA: quita lo que el módulo trae por defecto y no pertenece a ella (faroles chinos, caracteres chinos, plumas de ópera en un cuento limeño colonial): usa sus piezas (pantalla, cuero, bordes, patrones) con trajes, sombreros, arquitectura y textos del lugar y la época del guion. Textos en el idioma de la película.",
      "  · Las reglas de escala, reparto y planos cercanos valen igual para lo pintado.",
    ].join("\n"); })(),
    "- La película debe seguir este GUION. Cada párrafo o línea es una escena: respeta su orden y su idea, y reparte el tiempo entre ellas. No inventes datos, cifras ni citas que el guion no traiga.",
    "- COHERENCIA: cada plano cuenta un momento del guion (o su consecuencia directa) y quien mira entiende qué pasa sin leerlo. Nada de planos decorativos o simbólicos sueltos, sueños o lugares que el guion no trae; si un recurso visual no se entiende en 1 s, sobra. Los personajes, la casa y los objetos clave se dibujan con la MISMA función/asset en todas las escenas (mismo aspecto). En TREATMENT.md deja la tabla escena → momento del guion → qué se ve.",
    "",
    "GUION:",
    req.script,
    "",
    "Si esta carpeta ya trae trabajo previo (TREATMENT.md, voice/, imágenes, código), NO empieces de cero: revísalo y continúa desde donde quedó.",
    `ENTREGA: deja el video final como ${project}/final.mp4 (H.264${req.mute ? "" : " + AAC"}) y, junto a él, TREATMENT.md${req.noSubs ? " (sin archivo .srt)" : " y los subtítulos .srt"}. Si algo no se puede hacer, hazlo lo mejor posible y explícalo en una línea al final; no te detengas a preguntar.`,
  ].filter(Boolean).join("\n");
}

// Gancho de TikTok: en los 2 primeros segundos se decide si la gente se queda.
const hookRule = (req) => [
  "GANCHO (obligatorio, es TikTok: en 2 s se decide si se quedan):",
  "- La escena 1 (de 0 a 3 s como mucho) es un ADELANTO del momento más fuerte de la historia: el conflicto en su punto más tenso o la imagen más llamativa (llamas, el pacto, la amenaza), con movimiento desde el fotograma 0.",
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
  `  · El primer segundo ya engancha (acción o imagen fuerte, no un título lento) y el último plano dura como mucho 2,5 s. La escena 1 es el ADELANTO que marca DIRECCION.md: cúmplelo tal cual, sin cartel de título${req.noSubs ? "" : " al inicio (el título va al final)"}.`,
  "  · Antes de renderizar, haz la cuenta con los .json de la voz: lista los huecos sin voz mayores de 1 s y ciérralos (mueve líneas, acorta escenas).",
].filter(Boolean).join("\n");

// Escala medida: la fábrica vuelve a pasar auditShot sobre escala.json (lo que de verdad se dibujó).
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
    direction = approvedDir ?? await writeDirection({ brain: roles.brain, project, kind: `una película de estilo «${req.styleName}»`, material: `${req.noSubs ? NO_SUBS + "\n\n" : ""}${req.song ? "" : hookRule(req) + "\n\n"}${prevDir ? `DIRECCIÓN ANTERIOR (la persona la revisó y pide cambios; mantén lo que no toca):\n${prevDir}\n\nCAMBIOS QUE PIDE LA PERSONA (mandan sobre todo lo demás):\n${req.revise}\n\n` : ""}GUION:\n${req.script}\n\nEstilo: ${req.styleName}. Formato: ${req.vertical ? "vertical 9:16" : "horizontal 16:9"}. Duración objetivo: ${req.song ? req.song.seconds : req.seconds} s. Idioma: ${req.language === "en" ? "inglés" : "español"}.`, update, duration: req.song ? req.song.seconds : req.seconds, format: req.vertical ? "vertical 9:16" : "horizontal 16:9", safe: req.vertical ? { arriba: 288, abajo: 422, izquierda: 65, derecha: 184 } : null, noSubs: !!req.noSubs });
    // Pausa para que la persona apruebe historia y dirección antes de gastar el render (lo caro).
    if (direction && req.approve && !req.approved) throw Object.assign(new Error("Revisa la historia antes de construir"), { approval: true, project: path.relative(root, project) });
    if (direction) workPrompt += "\n\nLee también DIRECCION.md (el plan de rodaje de Claude, que dirige este trabajo, con las escenas, su cámara y sus transiciones): síguela escena por escena salvo que choque con las guías de la biblioteca. Al final se revisará el resultado contra ese plan.";
    // Voz local: si se eligió VoiceStudio y responde, el obrero usa su herramienta en vez de edge-tts.
    let vc = vozConfig();
    // Si VoiceStudio no está abierto, mejor Supertonic (local, natural) que caer en edge-tts, que suena robótico.
    if (vc.proveedor === "voicestudio" && req.voice && !req.song) {
      const est = await vozEstado(vc);
      if (!est.ok && (await vozEstado({ ...vc, proveedor: "supertonic" })).ok) {
        update?.({ activity: ["⚠ VoiceStudio no responde: se usa Supertonic 3 (" + est.error + ")"] });
        vc = { ...vc, proveedor: "supertonic" };
      }
    }
    if (vc.proveedor === "supertonic" && req.voice && !req.song) {
      const est = await vozEstado(vc);
      if (est.ok) {
        const here = path.dirname(fileURLToPath(import.meta.url));
        fs.mkdirSync(path.join(project, "voice"), { recursive: true });
        fs.copyFileSync(path.join(here, "tools", "supertonic_tts.py"), path.join(project, "voice", "supertonic_tts.py"));
        workPrompt += `\n\nVOZ: la narración se locuta con SUPERTONIC 3 (local, 44,1 kHz), NO con edge-tts. Escribe voice/lines.tsv (clave, inicio, fin, rol, texto; separado por tabuladores; inicio y fin son el hueco de la escena) y ejecuta:\n  SUPERTONIC_HOME=${here}/vendor/supertonic LEMO_PY=${lib}/.venv/bin/python FWORDS=${here}/fwords.py ${here}/vendor/supertonic/.venv/bin/python voice/supertonic_tts.py voice/lines.tsv --voices '{"n":"M5", ...}' --out voice\nDeja <clave>.wav y <clave>.json ([[inicio, duración, frase], ...]) como siempre. El NARRADOR (rol "n") es siempre M5. Para cada personaje elige UNA voz distinta y fija y no la cambies: hombres, demonios, guardias, jueces y criaturas masculinas SIEMPRE con M1…M4; mujeres SIEMPRE con F1…F5 (nunca una voz F para un personaje masculino ni al revés; si el guion no dice el sexo, decídelo por el nombre y el papel y anótalo en voice/lines.tsv). Antes de locutar escribe en voice/VOCES.md la tabla personaje → sexo → voz y compruébala; la protagonista femenina va con F2 (la preferida de la persona). La herramienta acelera sola (hasta speed 1.15, en el propio modelo) cuando una frase no cabe en su hueco: si avisa «NO CABE», acorta la pausa o el texto, nunca estires el audio con atempo. Menciona en CREDITS que la voz es de Supertonic 3 (Supertone Inc., licencia OpenRAIL-M).`;
      } else update?.({ activity: ["⚠ Supertonic no está disponible: se usa la voz de siempre (" + est.error + ")"] });
    }
    if (vc.proveedor === "voicestudio" && req.voice && !req.song) {
      const est = await vozEstado(vc);
      if (est.ok) {
        fs.mkdirSync(path.join(project, "voice"), { recursive: true });
        fs.copyFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "tools", "voicestudio_tts.py"), path.join(project, "voice", "voicestudio_tts.py"));
        workPrompt += `\n\nVOZ: la narración se locuta con VoiceStudio (local), NO con edge-tts. Escribe voice/lines.tsv (clave, inicio, fin, rol, texto; separado por tabuladores) y ejecuta:\n  VOICESTUDIO_URL=${vc.url} VOICESTUDIO_VOICE=${vc.voz || "default"} VOICESTUDIO_LANG=${vc.idioma} ${lib}/.venv/bin/python voice/voicestudio_tts.py voice/lines.tsv --out voice\nDeja <clave>.wav y <clave>.json ([[inicio, duración, frase], ...]) como siempre. Si hay varios personajes, pasa --voices '{"rol":"<id de voz>"}' (ids en ${vc.url}/v1/audio/voices). Menciona en CREDITS que la voz es de VoiceStudio.`;
      } else update?.({ activity: ["⚠ VoiceStudio no responde: se usa la voz de siempre (" + est.error + ")"] });
    }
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
      if (!req.song) try { const da = deadAir(found); if (da.issues.length) { update({ activity: [`⏱ Ritmo: ${da.issues.length} hueco(s) largos`] }); Object.assign(rv ??= { ok: true, issues: [] }, { ok: false, issues: [...(rv.issues ?? []), ...da.issues.map((x) => `RITMO · ${x} Ciérralo: acorta la escena o adelanta la siguiente línea (la película puede quedar más corta).`)] }); } } catch {}
      if (!req.song) try { const si = await scaleIssues(project, direction, req.vertical ? 1920 : 1080); if (si.length) { update({ activity: [`📏 Escala: ${si.length} plano(s) con personajes desproporcionados o encimados`] }); Object.assign(rv ??= { ok: true, issues: [] }, { ok: false, issues: [...(rv.issues ?? []), ...si] }); } } catch {}
      fs.writeFileSync(path.join(project, "REVISION.json"), JSON.stringify(rv ?? { ok: null }, null, 1));
      // Tras una corrección que pidió la persona no se lanza otra ronda automática de Codex (ella ya revisa): solo se informa.
      if (rv && !rv.ok && rv.issues.length && req.fix) update({ activity: [`📝 La revisión vio ${rv.issues.length} detalle(s) más (en REVISION.json); no se corrigen solos para no gastar`] });
      else if (rv && !rv.ok && rv.issues.length) {
        step("Codex corrige lo que vio Claude", 95);
        const fix = await deps.runCodex(`Un revisor (el director) comparó la película con DIRECCION.md y vio estos problemas graves (mantén todo lo que ya funciona) (${found}):\n${rv.issues.map((x) => "- " + x).join("\n")}\nCorrígelos con cambios mínimos en el proyecto y vuelve a dejar el video final en ${final}.${req.noText ? " NO añadas texto, letra ni subtítulos: este video va sin texto en pantalla." : req.noSubs ? ` ${NO_SUBS}` : ""} Termina con un resumen de 2 líneas.`, project, update, { model: "", addDirs: filmDirs(root), env: { LEMO_OPUSCAR_HOME: lib }, effort: "low", pctStep: 0, pctCap: 95, timeoutMs: 40 * 60000 });
        if (fix.ok && fs.existsSync(final)) finalFile = final;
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
    caption = await writeCaption({ brain: roles.brain, title: req.title || req.name, script: req.script, direction, language: req.language });
    if (caption) {
      fs.writeFileSync(output.replace(/\.mp4$/, ".pie.txt"), caption.options.map((o, i) => `Opción ${i + 1}:\n${o.caption}\n${o.hashtags.join(" ")}`).join("\n\n") + "\n");
      update({ activity: [`✍ Pie: ${caption.options[0].caption.slice(0, 90)}`] });
    }
  } catch (e) { update({ activity: [`⚠ Sin pie: ${String(e.message).slice(0, 80)}`] }); }
  return { output, project, caption };
}
