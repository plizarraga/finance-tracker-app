/** Mil millones de pesos. Con este tope, sumar decenas de miles de movimientos sigue siendo exacto en JavaScript. */
export const MAX_CENTS = 100_000_000_000;

const AMOUNT = /^(-?)(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d{1,2}))?$/;

/** Lee lo que escribe una persona («1,234.50») sin pasar por decimales. `null` si no es una cantidad. */
export function parseCents(text: string): number | null {
  const [, sign, whole = "", fraction = ""] = AMOUNT.exec(text.replace(/[\s$]/g, "")) ?? [];
  if (!whole && !fraction) return null;
  const cents = Number(whole.replaceAll(",", "")) * 100 + Number(fraction.padEnd(2, "0"));
  if (cents > MAX_CENTS) return null;
  return sign && cents ? -cents : cents;
}

/** «1234.50»: para una máquina, sin separar los miles. */
export const toPesos = (cents: number): string => formatCents(cents).replaceAll(",", "");

/** «1,234.50», sin símbolo de moneda. */
export function formatCents(cents: number): string {
  const digits = String(Math.abs(cents)).padStart(3, "0");
  const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, ",");
  return `${cents < 0 ? "-" : ""}${whole}.${digits.slice(-2)}`;
}

/** «$1,234.50». El negativo lleva el signo menos tipográfico (U+2212), del ancho de una cifra. */
export const formatMoney = (cents: number): string =>
  `${cents < 0 ? "−" : ""}$${formatCents(Math.abs(cents))}`;
