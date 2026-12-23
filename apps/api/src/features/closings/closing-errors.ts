import { type Account, monthLabel } from "contract";
import { ApiError } from "../../core/errors/api-error.ts";

/** `month` es el último cerrado: el único que se puede reabrir. */
export const monthClosed = (month: string) =>
  new ApiError(
    422,
    "month_closed",
    `${monthLabel(month)} está cerrado, con todo lo anterior. Para cambiar algo de esas fechas, reabre primero ese mes.`,
  );

export const laterMonthClosed = (month: string) =>
  new ApiError(
    422,
    "later_month_closed",
    `${monthLabel(month)} está cerrado, y es posterior. Reabre primero ese mes.`,
  );

export const monthNotFinished = (month: string) =>
  new ApiError(
    422,
    "month_not_finished",
    `${monthLabel(month)} todavía no termina. Ciérralo a partir del día 1 del mes siguiente.`,
  );

export const monthNotStarted = (month: string) =>
  new ApiError(422, "month_not_started", `${monthLabel(month)} todavía no empieza.`);

export const accountsNotReconciled = (names: string[]) =>
  new ApiError(
    422,
    "accounts_not_reconciled",
    `Falta cuadrar: ${names.join(", ")}. Comprueba cuánto hay hoy en cada una y vuelve a cerrar.`,
  );

export const archivedNotInClosing = ({ name }: Account) =>
  new ApiError(
    422,
    "account_archived",
    `La cuenta «${name}» está archivada y no entra en el cierre. Restáurala para comprobarla.`,
  );

export const pendingNotInAccount = () =>
  new ApiError(
    422,
    "pending_not_in_account",
    "Uno de los movimientos marcados como «aún no aparece en el banco» ya no está en esta cuenta. Revisa la lista.",
  );

export const closingNotFound = () =>
  new ApiError(404, "closing_not_found", "Ese mes no se ha cerrado.");
