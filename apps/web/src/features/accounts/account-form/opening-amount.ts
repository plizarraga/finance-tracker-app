import { type Account, formatCents, parseCents } from "contract";

/** En una de crédito, lo que se escribe es lo que se debe: se guarda con el signo contrario. */
const flip = (kind: Account["kind"], cents: number) =>
  kind === "credit" && cents ? -cents : cents;

/** Lo escrito, como se guarda. Vacío es cero; `null`, que no es una cantidad. */
export function openingCentsOf(kind: Account["kind"], text: string): number | null {
  const cents = text.trim() ? parseCents(text) : 0;
  return cents === null ? null : flip(kind, cents);
}

export const openingText = (kind: Account["kind"], cents: number): string =>
  formatCents(flip(kind, cents));
