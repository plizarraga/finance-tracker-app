import { createMarchCard } from "../../cards/test/march-card.ts";
import type { Ledger } from "../../movements/test/ledger.ts";
import { templatesOf } from "../../templates/test/templates-of.ts";

/** Deja a esa persona con los tres avisos para el 1 de abril: el mes por cerrar, una plantilla y una tarjeta. */
export async function prepareAprilFirst(my: Ledger) {
  await templatesOf(my).createMonthly("2026-04-01");
  const card = await createMarchCard(my);
  await card.prepareCaptured(54_321, { today: "2026-03-27", dueDate: "2026-04-01" });
  return card;
}
