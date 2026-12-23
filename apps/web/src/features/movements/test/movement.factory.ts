import type { Movement } from "contract";
import { testId } from "@/test/test-id";

export const buildMovement = (change: Partial<Movement> = {}): Movement => ({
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
