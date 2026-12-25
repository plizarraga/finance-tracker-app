import { SETTINGS_PATH } from "@/features/settings/settings-path";

/** Preferencias y Plantillas viven bajo la dirección de otra pantalla: gana la más específica, para no marcar dos. */
export function currentPath(pathname: string, paths: string[]): string | undefined {
  // Lo que está en «/tu» también es de la pestaña Tú.
  const path = pathname.replace(/^\/tu(?=\/|$)/, SETTINGS_PATH);
  return paths
    .filter((one) => path === one || path.startsWith(`${one}/`))
    .toSorted((a, b) => b.length - a.length)[0];
}
