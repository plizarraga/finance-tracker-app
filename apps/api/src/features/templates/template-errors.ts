import { ApiError } from "../../core/errors/api-error.ts";

export const templateNotFound = () =>
  new ApiError(404, "template_not_found", "Esa plantilla no existe.");

export const templateAlreadyRecorded = () =>
  new ApiError(
    409,
    "template_already_recorded",
    "Esa fecha de la plantilla ya está registrada. Búscala en tus movimientos.",
  );
