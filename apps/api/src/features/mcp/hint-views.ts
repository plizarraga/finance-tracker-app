import { type ClosingHint, formatMoney, toPesos } from "contract";
import { type Catalog, viewMovement } from "./views.ts";

/** Lo que podría explicar la diferencia. Ninguna se aplica: la persona decide. */
const EXPLANATIONS: Record<ClosingHint["kind"], string> = {
  appeared:
    "Estaba apartado como pendiente y el banco quizá ya lo muestra. Se quita de los pendientes en la app.",
  duplicate: "Estos dos se parecen mucho: quizá uno se registró dos veces.",
  other_account: "Está en otra cuenta y quizá era de esta.",
  in_transit: "El banco quizá aún no lo muestra.",
  yield: "Puede ser un rendimiento que falta registrar.",
};

type YieldHint = Extract<ClosingHint, { kind: "yield" }>;

/** El mismo aviso que da la app. */
const usualNotice = ({ usualCents, unusual }: YieldHint) =>
  usualCents === null
    ? ""
    : ` Suele dar ${formatMoney(usualCents)}${unusual ? ": revisa que no falte algo más antes de registrarlo." : "."}`;

const viewUsual = (hint: YieldHint) => ({
  explanation: EXPLANATIONS.yield + usualNotice(hint),
  usual_income: hint.usualCents === null ? null : toPesos(hint.usualCents),
  unusual: hint.unusual,
});

export const viewHint = (catalog: Catalog, hint: ClosingHint) => ({
  kind: hint.kind,
  explanation: EXPLANATIONS[hint.kind],
  ...(hint.kind === "yield" && viewUsual(hint)),
  ...("movementId" in hint.action && { suspect_movement_id: hint.action.movementId }),
  ...("cents" in hint.action && { missing_income: toPesos(hint.action.cents) }),
  movements: hint.movements.map((movement) => viewMovement(catalog, movement.id, movement)),
});
