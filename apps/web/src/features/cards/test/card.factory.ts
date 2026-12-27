import type { Card, CardPurchase, CardStatement } from "contract";
import { testId } from "@/test/test-id";

type Captured = NonNullable<CardStatement["captured"]>;

/** Una compra de $100.00, dos días antes del corte de diciembre. */
export const buildPurchase = (
  change: Pick<CardPurchase, "id" | "name"> & Partial<CardPurchase>,
): CardPurchase => ({ date: "2026-12-10", cents: 10_000, ...change });

export const buildStatement = (change: Partial<CardStatement> = {}): CardStatement => ({
  date: "2026-12-12",
  askedCents: 451_900,
  paidCents: 0,
  remainingCents: 451_900,
  overpaidCents: 0,
  afterCents: 391_100,
  suggestedDueDate: "2026-12-31",
  movedPurchases: [],
  captured: null,
  ...change,
});

/** Lo que pidió el banco. Sin diferencia mientras no se diga otra cosa. */
export const buildCaptured = (
  change: Pick<Captured, "bankCents"> & Partial<Captured>,
): Captured => ({
  dueDate: "2026-12-31",
  minimumCents: null,
  differenceCents: 0,
  candidates: [],
  suggestedIds: [],
  ...change,
});

export const buildCard = (change: Partial<Card> = {}): Card => ({
  accountId: testId(101),
  statementDay: 12,
  limitCents: 5_000_000,
  limits: [{ fromDate: "2026-01-01", cents: 5_000_000 }],
  availableCents: 4_157_000,
  owedCents: 843_000,
  currentStatement: buildStatement(),
  nextStatement: { date: "2027-01-12", suggestedDueDate: "2027-01-31" },
  ...change,
});
