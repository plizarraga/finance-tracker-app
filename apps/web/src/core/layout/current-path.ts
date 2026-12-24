/** Preferencias y Plantillas viven bajo la dirección de otra pantalla: gana la más específica, para no marcar dos. */
export const currentPath = (pathname: string, paths: string[]): string | undefined =>
  paths
    .filter((path) => pathname === path || pathname.startsWith(`${path}/`))
    .toSorted((a, b) => b.length - a.length)[0];
