import type { ClosingAccount, ClosingHint, Movement } from "contract";

/** Una cuenta sin responder. */
export const makeClosingAccount = (
  accountId: string,
  change: Partial<ClosingAccount> = {},
): ClosingAccount => ({
  accountId,
  answeredCents: null,
  answeredDate: null,
  pendingIds: [],
  reconciledDate: null,
  answerReconciled: false,
  bankCents: null,
  expectedCents: 0,
  differenceCents: null,
  ...change,
});

export const duplicateHint = (first: Movement, second: Movement): ClosingHint => ({
  kind: "duplicate",
  movements: [first, second],
  action: { type: "delete", movementId: second.id },
});

export const otherAccountHint = (
  movement: Movement,
  accountId: string,
  field: "accountId" | "toAccountId" = "accountId",
): ClosingHint => ({
  kind: "other_account",
  movements: [movement],
  action: { type: "move", movementId: movement.id, field, accountId },
});

export const inTransitHint = (movement: Movement): ClosingHint => ({
  kind: "in_transit",
  movements: [movement],
  action: { type: "mark_pending", movementId: movement.id },
});

export const appearedHint = (movement: Movement): ClosingHint => ({
  kind: "appeared",
  movements: [movement],
  action: { type: "unmark_pending", movementId: movement.id },
});

type YieldHint = Extract<ClosingHint, { kind: "yield" }>;
export const yieldHint = (
  action: Pick<YieldHint["action"], "cents" | "accountId"> & Partial<YieldHint["action"]>,
  change: Partial<Pick<YieldHint, "usualCents" | "unusual">> = {},
): ClosingHint => ({
  kind: "yield",
  movements: [],
  action: {
    type: "create_income",
    categoryId: null,
    name: "Rendimiento",
    date: "2026-12-31",
    ...action,
  },
  usualCents: null,
  unusual: false,
  ...change,
});
