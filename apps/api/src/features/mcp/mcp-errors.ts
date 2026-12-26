import { ApiError } from "../../core/errors/api-error.ts";

export const recordingNotAllowed = () =>
  new ApiError(
    403,
    "recording_not_allowed",
    "Este asistente solo puede consultar. La persona le da permiso de registrar en la app.",
  );

export const templateNeedsAmount = (name: string) =>
  new ApiError(
    422,
    "amount_missing",
    `La plantilla «${name}» no tiene monto fijo. Pregunta cuánto fue y mándalo en amount.`,
  );

export const templateWithoutDate = (name: string) =>
  new ApiError(
    422,
    "template_without_date",
    `La plantilla «${name}» no se repite: no tiene una siguiente fecha. Quita for_next_date.`,
  );

export const adjustmentOnlyInApp = () =>
  new ApiError(422, "adjustment_only_in_app", "Los ajustes solo se cambian en la app.");

export const transferHasNoCategory = () =>
  new ApiError(422, "category_not_allowed", "Una transferencia no lleva category_id.");

export const onlyTransferHasDestination = () =>
  new ApiError(422, "destination_not_allowed", "Solo una transferencia lleva to_account_id.");

export const tooManyCalls = () =>
  new ApiError(
    429,
    "too_many_calls",
    "No se hizo esta llamada: van demasiadas en un minuto. No se guardó nada. Espera un minuto y vuelve a intentar.",
  );
