// Vestuario: cada personaje conserva su IDENTIDAD (cuerpo, piel, ojos, pelo, accesorios propios) y cambia de ropa con un nombre.
// La ropa de la ficha base se llama «base»; el resto está en ficha.vestuario[nombre] = { descripcion, outfit, accesorios? }.
import * as F from "./fuente.mjs";

export const vestuarios = (ficha) => ["base", ...Object.keys(ficha.vestuario ?? {})];

/** Ficha con la ropa de `nombre` (y los accesorios de esa ropa añadidos a los propios del personaje). */
export function vestir(ficha, nombre = "base") {
  if (nombre === "base") return ficha;
  if (nombre.includes("/")) return vestirEpoca(ficha, nombre);
  const v = ficha.vestuario?.[nombre];
  if (!v) throw new Error(`${ficha.id ?? "personaje"} no tiene el vestuario «${nombre}» (hay: ${vestuarios(ficha).join(", ")})`);
  const { vestuario, ...resto } = ficha;
  return { ...resto, outfit: { ...(ficha.outfit ?? {}), ...v.outfit }, accessories: [...new Set([...(ficha.accessories ?? []), ...(v.accesorios ?? [])])] };
}

/** «auto»: el primer vestuario sugerido por el clima que el personaje tenga; si ninguno, la ropa base. */
export function vestuarioPara(ficha, clima) {
  const sug = F.climas()[clima]?.ropa ?? [];
  return sug.find((n) => ficha.vestuario?.[n]) ?? "base";
}

// ─── ÉPOCAS: «siglo17/tapada_limena» ───
export const epocas = () => F.epocas();
export const trajesDe = (epoca) => Object.keys(F.epocas()[epoca]?.trajes ?? {});
/** Traje histórico: reemplaza ropa, peinado, accesorios y vello (los modernos como las gafas no viajan al pasado); conserva cuerpo, piel y ojos. */
function vestirEpoca(ficha, nombre) {
  const [e, t] = nombre.split("/"), ep = F.epocas()[e];
  if (!ep) throw new Error(`época «${e}» desconocida (hay: ${Object.keys(F.epocas()).join(", ")})`);
  const tr = ep.trajes?.[t];
  if (!tr) throw new Error(`la época ${e} no tiene el traje «${t}» (hay: ${Object.keys(ep.trajes ?? {}).join(", ")})`);
  const { vestuario, ...resto } = ficha;
  return { ...resto, outfit: { ...(ficha.outfit ?? {}), ...tr.outfit, bottom: tr.outfit.bottom ?? (tr.outfit.top.type === "vestido" ? { type: "falda", color: tr.outfit.top.color } : { type: "pantalon", color: tr.outfit.top.color }) }, hair: { ...ficha.hair, ...(tr.peinado ?? {}) }, accessories: [...(tr.accesorios ?? [])], vello: tr.vello ?? null, rostro: { ...(ficha.rostro ?? {}), ...(tr.rostro ?? {}) } };
}
