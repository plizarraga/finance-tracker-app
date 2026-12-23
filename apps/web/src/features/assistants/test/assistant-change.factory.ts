import type { AssistantMovementChange, MovementSnapshot } from "contract";
import { testId } from "@/test/test-id";

/** Un gasto de $845.00 en Nómina, como lo dejó el asistente. */
export const buildSnapshot = (change: Partial<MovementSnapshot> = {}): MovementSnapshot => ({
  type: "expense",
  date: "2026-12-22",
  cents: 84500,
  accountId: testId(101),
  toAccountId: null,
  categoryId: testId(201),
  name: "Despensa",
  note: "",
  templateId: null,
  templateDueDate: null,
  statementDate: null,
  ...change,
});

/** Un alta de Claude que no se ha deshecho. */
export const buildAssistantChange = (
  change: Partial<AssistantMovementChange> = {},
): AssistantMovementChange => ({
  id: testId(301),
  assistantId: testId(1),
  assistantName: "Claude",
  action: "create",
  movementId: testId(401),
  before: null,
  after: buildSnapshot(),
  createdAt: new Date(2026, 11, 22, 14, 5).getTime(),
  undoneAt: null,
  ...change,
});
