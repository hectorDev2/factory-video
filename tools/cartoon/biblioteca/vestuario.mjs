// Vestuario: cada personaje conserva su IDENTIDAD (cuerpo, piel, ojos, pelo, accesorios propios) y cambia de ropa con un nombre.
// La ropa de la ficha base se llama «base»; el resto está en ficha.vestuario[nombre] = { descripcion, outfit, accesorios? }.
import * as F from "./fuente.mjs";

export const vestuarios = (ficha) => ["base", ...Object.keys(ficha.vestuario ?? {})];

/** Ficha con la ropa de `nombre` (y los accesorios de esa ropa añadidos a los propios del personaje). */
export function vestir(ficha, nombre = "base") {
  if (nombre === "base") return ficha;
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
