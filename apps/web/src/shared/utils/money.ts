import { formatCents } from "contract";

/** «$1,234.50». El negativo lleva el signo menos tipográfico (U+2212), del ancho de una cifra. */
export const formatMoney = (cents: number): string =>
  `${cents < 0 ? "−" : ""}$${formatCents(Math.abs(cents))}`;
