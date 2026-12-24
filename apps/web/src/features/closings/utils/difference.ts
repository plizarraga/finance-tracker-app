import type { Account } from "contract";
import type { BlankCaptureState } from "@/features/templates/template-paths";
import { formatMoney } from "@/shared/utils/money";

/** Lo que puede faltar o sobrar, por tipo de cuenta y por si el banco tiene menos o más. */
const CAUSES = {
  bank: {
    less: "Falta un gasto, o hay un ingreso de más.",
    more: "Falta un ingreso, o hay un gasto de más.",
  },
  credit: {
    less: "Falta una compra, o hay un pago de más.",
    more: "Falta un pago o una devolución, o hay una compra de más.",
  },
};

/** `cents` es banco − app. Con más en el banco no se dice «registraste de más»: puede faltar un ingreso. */
export function differenceText(kind: Account["kind"], cents: number) {
  const causes = CAUSES[kind === "credit" ? "credit" : "bank"];
  const amount = formatMoney(Math.abs(cents));
  return cents < 0
    ? { title: `Faltan ${amount} por registrar`, detail: causes.less }
    : { title: `Hay ${amount} más de lo registrado`, detail: causes.more };
}

/** Mientras un pendiente que ya apareció pueda explicarla: decir que falta registrar algo lo duplicaría. */
export const unexplainedText = (cents: number) => ({
  title: `No cuadra por ${formatMoney(Math.abs(cents))}`,
});

type Missing = Pick<
  NonNullable<BlankCaptureState["start"]>,
  "type" | "cents" | "accountId" | "toAccountId"
>;

/** Con qué abre «Registrar el que falta». */
export function missingMovement(account: Pick<Account, "id" | "kind">, cents: number): Missing {
  const amount = Math.abs(cents);
  if (cents < 0) return { type: "expense", cents: amount, accountId: account.id };
  // Un pago a la tarjeta es transferencia, y de qué cuenta salió no se sabe.
  return account.kind === "credit"
    ? { type: "transfer", cents: amount, accountId: "", toAccountId: account.id }
    : { type: "income", cents: amount, accountId: account.id };
}
