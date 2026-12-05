// vistas3d.js — hoja de la escena 3D vista desde varios ángulos, encuadrada sola, para revisar lo que la cámara no enseña:
// objetos que flotan o atraviesan el suelo, piezas fuera de escala, huecos detrás del decorado, luces que no llegan.
// Idea de la herramienta `look` de mcp-for-blender (ahujasid); este código es propio. Sirve para three.js.
//
//   import { vistas } from "./vistas3d.js";
//   const hoja = vistas(THREE, renderer, scene, { camera, w: 540, h: 540 });   // → canvas 2D (2×3 vistas con su nombre)
//   // navegador:  const png = hoja.toDataURL("image/png")  → guárdalo como review/vistas-<escena>.png
//   // Node (headless-gl, @napi-rs/canvas…): pásale createCanvas en opts.createCanvas y escribe hoja.toBuffer("image/png")
// Usa el MISMO renderer (no crea contextos WebGL) y lo deja como estaba (tamaño, render target, fondo).

const VIEWS = [
  ["cámara", null],
  ["frente", [0, 0.15, 1]],
  ["lado", [1, 0.15, 0]],
  ["arriba", [0, 1, 0.0001]],
  ["tres cuartos", [0.8, 0.55, 0.8]],
  ["detrás", [0, 0.25, -1]],
];

export function vistas(THREE, renderer, scene, { camera = null, w = 540, h = 540, createCanvas = null, views = VIEWS, cols = 3 } = {}) {
  const box = new THREE.Box3().setFromObject(scene);
  if (box.isEmpty()) throw new Error("vistas3d: la escena está vacía");
  const center = box.getCenter(new THREE.Vector3()), radius = box.getBoundingSphere(new THREE.Sphere()).radius || 1;
  const rows = Math.ceil(views.length / cols), label = 28;
  const make = createCanvas ?? ((W, H) => Object.assign(document.createElement("canvas"), { width: W, height: H }));
  const sheet = make(cols * w, rows * (h + label)), g = sheet.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, sheet.width, sheet.height);
  const prevSize = renderer.getSize(new THREE.Vector2()), prevRatio = renderer.getPixelRatio(), prevTarget = renderer.getRenderTarget();
  renderer.setRenderTarget(null); renderer.setPixelRatio(1); renderer.setSize(w, h, false);
  const cam = new THREE.PerspectiveCamera(35, w / h, radius / 100, radius * 100);
  const dist = radius / Math.sin(THREE.MathUtils.degToRad(35 / 2)) * 1.05;
  views.forEach(([name, dir], i) => {
    if (dir) {
      cam.position.copy(center).add(new THREE.Vector3(...dir).normalize().multiplyScalar(dist));
      cam.up.set(0, 1, 0); cam.lookAt(center); cam.updateProjectionMatrix();
    }
    const c = dir ? cam : camera;
    if (!c) return;
    const prevAspect = c.aspect;
    if (!dir && c.isPerspectiveCamera) { c.aspect = w / h; c.updateProjectionMatrix(); }
    renderer.render(scene, c);
    if (!dir && c.isPerspectiveCamera) { c.aspect = prevAspect; c.updateProjectionMatrix(); }
    const x = (i % cols) * w, y = Math.floor(i / cols) * (h + label);
    g.drawImage(renderer.domElement, 0, 0, w, h, x, y + label, w, h);
    g.fillStyle = "#111"; g.font = "bold 20px sans-serif"; g.fillText(name, x + 8, y + 20);
  });
  renderer.setSize(prevSize.x, prevSize.y, false); renderer.setPixelRatio(prevRatio); renderer.setRenderTarget(prevTarget);
  return sheet;
}
