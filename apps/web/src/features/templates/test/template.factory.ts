import type { Template } from "contract";
import { testId } from "@/features/movements/test/movement.factory";

export const makeTemplate = (change: Partial<Template> = {}): Template => ({
  id: testId(301),
  type: "expense",
  name: "Celular",
  cents: 30_000,
  accountId: testId(101),
  toAccountId: null,
  categoryId: testId(201),
  note: "",
  pinned: false,
  lastUsedAt: null,
  repeatMonths: null,
  anchorDay: null,
  nextDate: null,
  ...change,
});
