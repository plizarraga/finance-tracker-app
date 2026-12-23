import { ApiError } from "../../core/errors/api-error.ts";

export const assistantNotFound = () =>
  new ApiError(404, "assistant_not_found", "Ese asistente no existe.");

export const assistantRevoked = () =>
  new ApiError(
    422,
    "assistant_revoked",
    "Ya está desconectado; para volver a usarlo, conecta otro.",
  );

export const assistantConnected = () =>
  new ApiError(422, "assistant_connected", "Sigue conectado. Desconéctalo antes de eliminarlo.");

export const tokenAlreadyChanged = () =>
  new ApiError(
    409,
    "token_already_changed",
    "El token ya se había cambiado y ese no se puede ver. Vuelve a cambiarlo para tener uno que sirva.",
  );

export const requestKeyUsed = () =>
  new ApiError(
    409,
    "idempotency_key_used",
    "Esa idempotency_key ya se usó con otros datos. Usa una nueva para algo distinto.",
  );

export const changeWasUndone = () =>
  new ApiError(
    409,
    "change_undone",
    "Lo que se guardó con esa idempotency_key ya se deshizo. Para volver a hacerlo usa una clave nueva.",
  );

export const changeNotFound = () =>
  new ApiError(404, "change_not_found", "Ese cambio no existe o no lo hizo este asistente.");

export const changedMovementGone = () =>
  new ApiError(
    409,
    "movement_gone",
    "El movimiento ya se borró en la app: no queda nada que deshacer.",
  );

export const movementChangedLater = () =>
  new ApiError(
    409,
    "movement_changed_later",
    "El movimiento cambió después, así que no se deshace para no pisar ese cambio. Si fue una corrección tuya, deshaz primero esa; si no, la persona lo cambia en la app.",
  );
