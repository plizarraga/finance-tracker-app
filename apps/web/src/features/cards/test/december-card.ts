import { testId } from "@/test/test-id";
import { buildCaptured, buildPurchase, buildStatement } from "./card.factory.ts";

/** La tarjeta Azul diez días después de su corte del 12 de diciembre, que se paga hasta el 31. */
export const TODAY = "2026-12-22";
export const NOON = new Date(`${TODAY}T12:00:00`);

export const TOMORROW = "2026-12-23";

export const CARD = testId(101);
export const CHECKING = testId(102);
export const CASH = testId(103);
export const OTHER_CARD = testId(104);
export const PAGE = `/cuentas/tarjetas/${CARD}`;

export const TAXI = buildPurchase({
  id: testId(1),
  name: "Taxi",
  cents: 18_000,
  date: "2026-12-12",
});
export const LUNCH = buildPurchase({ id: testId(2), name: "Comida corrida", cents: 9_050 });

/** El banco pide $180.00 menos: lo que costó el taxi. */
export const ASKS_LESS = buildStatement({
  remainingCents: 433_900,
  captured: buildCaptured({
    bankCents: 433_900,
    differenceCents: -18_000,
    candidates: [LUNCH, TAXI],
    suggestedIds: [TAXI.id],
  }),
});
/** El banco pide $100.00 más: falta registrar algo. */
export const ASKS_MORE = buildStatement({
  remainingCents: 461_900,
  captured: buildCaptured({ bankCents: 461_900, differenceCents: 10_000 }),
});
/** Cuadra, y no se ha pagado nada de los $4,339.00. */
export const BALANCED = buildStatement({
  askedCents: 433_900,
  remainingCents: 433_900,
  captured: buildCaptured({ bankCents: 433_900 }),
});
/** Cuadra y ya se pagó completo. */
export const PAID = { ...BALANCED, paidCents: 433_900, remainingCents: 0 };
