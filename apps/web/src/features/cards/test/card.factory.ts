import type { Card, CardPurchase, CardStatement } from "contract";
import { testId } from "@/test/test-id";

export const makePurchase = (n: number, change: Partial<CardPurchase> = {}): CardPurchase => ({
  id: testId(n),
  date: "2026-12-10",
  name: `Compra ${n}`,
  cents: 10_000,
  ...change,
});

export const makeStatement = (change: Partial<CardStatement> = {}): CardStatement => ({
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
export const makeCaptured = (
  bankCents: number,
  change: Partial<NonNullable<CardStatement["captured"]>> = {},
): NonNullable<CardStatement["captured"]> => ({
  bankCents,
  dueDate: "2026-12-31",
  differenceCents: 0,
  candidates: [],
  suggestedIds: [],
  ...change,
});

export const makeCard = (change: Partial<Card> = {}): Card => ({
  accountId: testId(101),
  statementDay: 12,
  limitCents: 5_000_000,
  limits: [{ fromDate: "2026-01-01", cents: 5_000_000 }],
  availableCents: 4_157_000,
  owedCents: 843_000,
  currentStatement: makeStatement(),
  nextStatement: { date: "2027-01-12", suggestedDueDate: "2027-01-31" },
  ...change,
});
