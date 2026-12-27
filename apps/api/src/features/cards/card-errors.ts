import { type Account, formatMoney, longDate } from "contract";
import { ApiError } from "../../core/errors/api-error.ts";

export const notACreditCard = ({ name }: Account) =>
  new ApiError(422, "not_a_credit_card", `La cuenta «${name}» no es de crédito.`);

export const statementDayNotCredit = () =>
  new ApiError(
    422,
    "statement_day_not_credit",
    "Solo una cuenta de crédito tiene día de corte. Quítalo o cambia el tipo de cuenta.",
  );

export const creditLimitMissing = ({ name }: Account) =>
  new ApiError(
    422,
    "credit_limit_missing",
    `La tarjeta «${name}» no tiene un límite de crédito vigente. Captúralo para saber cuánto se debe.`,
  );

export const statementNotFound = ({ name }: Account, date: string) =>
  new ApiError(
    422,
    "statement_not_found",
    `La tarjeta «${name}» no tiene un corte el ${longDate(date)}.`,
  );

export const statementNotFinished = (date: string) =>
  new ApiError(
    422,
    "statement_not_finished",
    `El corte del ${longDate(date)} aún recibe compras. Captúralo a partir del día siguiente.`,
  );

export const dueDateBeforeStatement = (date: string) =>
  new ApiError(
    422,
    "due_date_before_statement",
    `La fecha límite no puede ser anterior al corte, que es el ${longDate(date)}.`,
  );

export const minimumOverStatement = (bankCents: number) =>
  new ApiError(
    422,
    "minimum_over_statement",
    bankCents > 0
      ? `El pago mínimo no puede pasar de lo que pide el banco, que son ${formatMoney(bankCents)}.`
      : "Si el banco no pide nada, no hay pago mínimo. Quítalo.",
  );

export const purchasesNotInStatement = () =>
  new ApiError(
    422,
    "purchases_not_in_statement",
    "Alguna de esas compras ya no está en ese corte. No se movió ninguna: vuelve a revisarlas.",
  );
