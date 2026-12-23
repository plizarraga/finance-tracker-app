import type { Account } from "contract";
import { ApiError } from "../../core/errors/api-error.ts";

export const accountNotFound = () =>
  new ApiError(404, "account_not_found", "Esa cuenta no existe.");

export const accountNameTaken = () =>
  new ApiError(
    409,
    "account_name_taken",
    "Ya tienes una cuenta con ese nombre. Revisa también las archivadas.",
  );

export const openingDateHasMovements = ({ name, openingDate }: Account, newDate: string) => {
  const [from, to] = [openingDate, newDate].toSorted();
  return new ApiError(
    422,
    "opening_date_has_movements",
    `La cuenta «${name}» tiene movimientos desde el ${from} y antes del ${to}: cambiar su apertura alteraría el saldo. Elige una fecha que no deje movimientos en medio.`,
  );
};
