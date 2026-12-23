import { formatCents } from "contract";

/** «$1,234.50». El negativo lleva el signo menos tipográfico (U+2212), del ancho de una cifra. */
export const formatMoney = (cents: number): string =>
  `${cents < 0 ? "−" : ""}$${formatCents(Math.abs(cents))}`;

/** «$300» o «$57.50»: sin los centavos cuando son cero. */
export const shortMoney = (cents: number): string => formatMoney(cents).replace(/\.00$/, "");
