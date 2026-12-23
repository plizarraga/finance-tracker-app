import { ApiError } from "../../core/errors/api-error.ts";

export const categoryNotFound = () =>
  new ApiError(404, "category_not_found", "Esa categoría no existe.");

export const categoryNameTaken = () =>
  new ApiError(
    409,
    "category_name_taken",
    "Ya tienes una categoría de ese tipo con ese nombre. Revisa también las archivadas.",
  );
