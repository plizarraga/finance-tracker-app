import type { Account } from "contract";

/** Una cuenta de banco abierta en 2024, en ceros. */
export const buildAccount = (change: Pick<Account, "id" | "name"> & Partial<Account>): Account => ({
  kind: "checking",
  openingCents: 0,
  openingDate: "2024-01-01",
  earnsYield: false,
  sortOrder: 0,
  archived: false,
  balanceCents: 0,
  statementDay: null,
  lastReconciledDate: null,
  paymentDueDate: null,
  ...change,
});
