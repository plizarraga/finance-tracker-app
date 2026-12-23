import { faker } from "@faker-js/faker/locale/es_MX";
import type { z } from "zod";
import type { createMovementSchema, updateMovementSchema } from "../movements.schema.ts";

/** Lo que se manda al crear un movimiento. */
export type MovementBody = z.input<typeof createMovementSchema>;
/** Lo que se manda al editarlo. */
export type MovementEditBody = z.input<typeof updateMovementSchema>;

type BodyOf<T extends MovementBody["type"]> = Extract<MovementBody, { type: T }>;
export type ExpenseBody = BodyOf<"expense">;
export type IncomeBody = BodyOf<"income">;
export type TransferBody = BodyOf<"transfer">;
export type AdjustmentBody = BodyOf<"adjustment">;

const common = () => ({
  date: "2026-03-10",
  cents: faker.number.int({ min: 1, max: 100_000 }),
  accountId: faker.string.uuid(),
});

export const buildNewExpense = (change: Partial<ExpenseBody> = {}): ExpenseBody => ({
  type: "expense",
  categoryId: faker.string.uuid(),
  ...common(),
  ...change,
});

export const buildNewIncome = (change: Partial<IncomeBody> = {}): IncomeBody => ({
  type: "income",
  categoryId: faker.string.uuid(),
  ...common(),
  ...change,
});

export const buildNewTransfer = (change: Partial<TransferBody> = {}): TransferBody => ({
  type: "transfer",
  toAccountId: faker.string.uuid(),
  ...common(),
  ...change,
});

export const buildNewAdjustment = (change: Partial<AdjustmentBody> = {}): AdjustmentBody => ({
  type: "adjustment",
  note: faker.lorem.words(3),
  ...common(),
  ...change,
});
