import type { Account, Category, Movement } from "contract";
import { testId } from "@/test/test-id";

export const makeAccount = (id: string, name: string, change: Partial<Account> = {}): Account => ({
  id,
  name,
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

export const makeCategory = (
  id: string,
  name: string,
  change: Partial<Category> = {},
): Category => ({ id, name, kind: "expense", essential: false, archived: false, ...change });

export const makeMovement = (change: Partial<Movement> = {}): Movement => ({
  id: testId(1),
  type: "expense",
  date: "2026-12-22",
  cents: 84500,
  accountId: testId(101),
  toAccountId: null,
  categoryId: null,
  name: "Despensa",
  note: "",
  source: "app",
  templateId: null,
  templateDueDate: null,
  statementDate: null,
  createdAt: 0,
  updatedAt: 0,
  ...change,
});
