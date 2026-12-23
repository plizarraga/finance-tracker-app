import type { Account, Category } from "contract";
import { ApiError } from "../../core/errors/api-error.ts";

export const movementNotFound = () =>
  new ApiError(404, "movement_not_found", "Ese movimiento no existe.");

export const sameAccount = () =>
  new ApiError(422, "same_account", "Una transferencia necesita dos cuentas distintas.");

export const dateInFuture = () =>
  new ApiError(422, "date_in_future", "La fecha todavía no llega. Elige hoy o un día anterior.");

export const dateBeforeOpening = ({ name, openingDate }: Account) =>
  new ApiError(
    422,
    "date_before_opening",
    `La cuenta «${name}» empieza el ${openingDate}. Elige esa fecha o una posterior.`,
  );

export const movementReadOnly = ({ name, openingDate }: Account) =>
  new ApiError(
    422,
    "movement_read_only",
    `Este movimiento es anterior al ${openingDate}, cuando empieza la cuenta «${name}»: ya no se puede cambiar ni borrar.`,
  );

export const accountArchived = ({ name }: Account) =>
  new ApiError(
    422,
    "account_archived",
    `La cuenta «${name}» está archivada. Restáurala para registrar en ella.`,
  );

export const categoryArchived = ({ name }: Category) =>
  new ApiError(
    422,
    "category_archived",
    `La categoría «${name}» está archivada. Restáurala para usarla.`,
  );

export const categoryKindMismatch = ({ name, kind }: Category) =>
  new ApiError(
    422,
    "category_kind_mismatch",
    `La categoría «${name}» es de ${kind === "expense" ? "gastos" : "ingresos"} y no sirve para este movimiento.`,
  );

/** Algo cambió entre el intento y la revisión de por qué no se guardó. */
export const changedMeanwhile = () =>
  new ApiError(409, "changed_meanwhile", "Algo cambió mientras se guardaba. Vuelve a intentar.");
