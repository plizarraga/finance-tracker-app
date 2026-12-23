import {
  type AdjustmentBody,
  buildNewAdjustment,
  buildNewExpense,
  buildNewIncome,
  buildNewTransfer,
  type ExpenseBody,
  type IncomeBody,
  type TransferBody,
} from "contract/test";

type LedgerIds = Record<"bank" | "cash" | "food" | "salary", string>;

const DATE = "2026-03-10";

/**
 * Los movimientos de siempre sobre las cuentas del libro. Su fecha y su monto son fijos porque los saldos y las sumas
 * que esperan las pruebas salen de ellos.
 */
export const ledgerMovements = ({ bank, cash, food, salary }: LedgerIds) => ({
  expense: (change: Partial<ExpenseBody> = {}) =>
    buildNewExpense({ date: DATE, cents: 1_000, accountId: bank, categoryId: food, ...change }),
  income: (change: Partial<IncomeBody> = {}) =>
    buildNewIncome({ date: DATE, cents: 5_000, accountId: bank, categoryId: salary, ...change }),
  transfer: (change: Partial<TransferBody> = {}) =>
    buildNewTransfer({
      date: DATE,
      cents: 2_000,
      accountId: bank,
      toAccountId: cash,
      ...change,
    }),
  adjustment: (change: Partial<AdjustmentBody> = {}) =>
    buildNewAdjustment({ date: DATE, cents: -300, accountId: bank, note: "Conteo", ...change }),
});
