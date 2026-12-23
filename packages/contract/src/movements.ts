export const MOVEMENT_TYPES = ["expense", "income", "transfer", "adjustment"] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export const MOVEMENT_TYPE_LABELS: Record<MovementType, string> = {
  expense: "Gasto",
  income: "Ingreso",
  transfer: "Transferencia",
  adjustment: "Ajuste",
};

/** Lo más largo que admiten el nombre y la nota de un movimiento o de una plantilla. */
export const MAX_NAME_LENGTH = 120;
export const MAX_NOTE_LENGTH = 500;

export const MOVEMENT_PAGE_SIZE = 50;

export const TOTAL_GROUPS = ["none", "month", "category", "account"] as const;
export type TotalGroup = (typeof TOTAL_GROUPS)[number];
