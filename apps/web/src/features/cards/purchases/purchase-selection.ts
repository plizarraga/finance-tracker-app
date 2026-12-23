import type { CardPurchase } from "contract";

export type SelectionStatus =
  | { kind: "balanced" }
  | { kind: "missing" | "exceeded"; cents: number };

/** Lo elegido contra lo que la app tiene de más: solo cuadra al centavo. */
export function selectionStatus(
  candidates: readonly CardPurchase[],
  selectedIds: readonly string[],
  excessCents: number,
): SelectionStatus {
  const left = candidates
    .filter(({ id }) => selectedIds.includes(id))
    .reduce((rest, { cents }) => rest - cents, excessCents);
  if (left === 0) return { kind: "balanced" };
  return { kind: left > 0 ? "missing" : "exceeded", cents: Math.abs(left) };
}
