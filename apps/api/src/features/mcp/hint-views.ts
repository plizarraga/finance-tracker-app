import type { ClosingHint } from "contract";
import { type Catalog, toPesos, viewMovement } from "./views.ts";

/** Lo que podría explicar la diferencia. Ninguna se aplica: la persona decide. */
const EXPLANATIONS: Record<ClosingHint["kind"], string> = {
  appeared:
    "Estaba apartado como pendiente y el banco quizá ya lo muestra. Se quita de los pendientes en la app.",
  duplicate: "Estos dos se parecen mucho: quizá uno se registró dos veces.",
  other_account: "Está en otra cuenta y quizá era de esta.",
  in_transit: "El banco quizá todavía no lo muestra.",
  yield: "Puede ser un rendimiento que falta registrar.",
};

export const viewHint = (catalog: Catalog, hint: ClosingHint) => ({
  kind: hint.kind,
  explanation: EXPLANATIONS[hint.kind],
  ...("movementId" in hint.action && { suspect_movement_id: hint.action.movementId }),
  ...("cents" in hint.action && { missing_income: toPesos(hint.action.cents) }),
  movements: hint.movements.map((movement) => viewMovement(catalog, movement.id, movement)),
});
