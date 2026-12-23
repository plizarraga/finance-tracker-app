import { formatCents, parseCents } from "contract";

/** «$1,234.50». El negativo lleva el signo menos tipográfico (U+2212), del ancho de una cifra. */
export const formatMoney = (cents: number): string =>
  `${cents < 0 ? "−" : ""}$${formatCents(Math.abs(cents))}`;

/** «$300» o «$57.50»: sin los centavos cuando son cero. */
export const shortMoney = (cents: number): string => formatMoney(cents).replace(/\.00$/, "");

/** Un monto en un campo de texto: sin él, vacío. */
export const amountText = (cents: number | null): string =>
  cents === null ? "" : formatCents(cents);

/** Para `validate`: un monto escrito, mayor que cero. */
export const isAmount = (text: string): true | string =>
  (parseCents(text) ?? 0) > 0 || "Escribe una cantidad, como 1,250.50.";
