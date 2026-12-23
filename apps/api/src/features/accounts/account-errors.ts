import { ApiError } from "../../core/errors/api-error.ts";

export const accountNotFound = () =>
  new ApiError(404, "account_not_found", "Esa cuenta no existe.");

export const accountNameTaken = () =>
  new ApiError(
    409,
    "account_name_taken",
    "Ya tienes una cuenta con ese nombre. Revisa también las archivadas.",
  );
