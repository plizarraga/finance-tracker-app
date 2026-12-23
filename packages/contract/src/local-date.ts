/** El día que marca el reloj de quien la llama. En el Worker, ese reloj es UTC. */
export function localDate(at: Date): string {
  const month = String(at.getMonth() + 1).padStart(2, "0");
  return `${at.getFullYear()}-${month}-${String(at.getDate()).padStart(2, "0")}`;
}

export function addDays(date: string, days: number): string {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** Días de calendario de `from` a `to`: negativo si `to` es antes. */
export const daysBetween = (from: string, to: string): number =>
  (Date.parse(to) - Date.parse(from)) / 86_400_000;

/** «12 de diciembre de 2026», para decirla dentro de una frase. */
export const longDate = (date: string): string =>
  new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );

/** Lo más lejos que puede ir un movimiento: un día después del de UTC, para no fallar en ninguna zona horaria. */
export const latestMovementDate = (now: Date): string => addDays(now.toISOString().slice(0, 10), 1);
